////////////////////////////////////////////////////////////////////////////////
//                                                                            //
//  This file is part of NCrystal (see https://mctools.github.io/ncrystal/)   //
//                                                                            //
//  Copyright 2015-2026 NCrystal developers                                   //
//                                                                            //
//  Licensed under the Apache License, Version 2.0 (the "License");           //
//  you may not use this file except in compliance with the License.          //
//  You may obtain a copy of the License at                                   //
//                                                                            //
//      http://www.apache.org/licenses/LICENSE-2.0                            //
//                                                                            //
//  Unless required by applicable law or agreed to in writing, software       //
//  distributed under the License is distributed on an "AS IS" BASIS,         //
//  WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.  //
//  See the License for the specific language governing permissions and       //
//  limitations under the License.                                            //
//                                                                            //
////////////////////////////////////////////////////////////////////////////////

// Implementation of the engine calls on top of the WebAssembly module. Used
// in the worker, and directly in unit tests.

import type {
  AtomData,
  BrowsedEntry,
  BuildInfo,
  CfgParamGroup,
  CrossSections,
  CrystalStructure,
  DumpVerbosity,
  Dynamics,
  EngineCalls,
  Histogram,
  Kernel,
  MaterialEntry,
  MaterialInfo,
  MaterialInfoOptions,
  MiniMCResult,
  ProcessDescription,
  Scatterings,
} from './api';
import type { NCWebModule } from './generated/ncrystal.mjs';

// Entry of the "browsedb" JSON query (only the fields used here).
interface BrowseEntry {
  name: string;
  hidden: boolean;
  comments: string[];
}

// Results of the "mmc" JSON queries (only the fields used here).
interface RawHist {
  stats: { integral: number; minfilled: number; maxfilled: number };
  bindata: {
    xmin: number;
    xmax: number;
    content: number[];
    errorsq?: number[] | null;
  };
}
interface RawMiniMC {
  input: {
    geom: { cfgstr: string; decoded: { short_description: string } };
    src: { cfgstr: string; metadata: { energy_description: string } };
  };
  output: {
    tally: Record<
      string,
      { total: RawHist; breakdown?: Record<string, RawHist> }
    >;
    metadata: { provided: { weight: number }; tallied: { weight: number } };
  };
}
// Result of the "matcfg doc" JSON query (only the fields used here).
interface RawCfgDoc {
  group_description: string;
  parameters: {
    name: string;
    type: string;
    allowed_input_units?: string | null;
    default_value_str?: string;
    description: string;
  }[];
}
interface RawTallyDoc {
  hists: Record<string, { short_descr: string; unit: string }>;
}

// Result of the "matcfg decode" JSON query (only the fields used here).
interface RawDecodedCfg {
  ismultiphase: boolean;
  // Fractions and cfg-strings of the phases (if there are several):
  phases?: [number, RawDecodedCfg][];
  // The phases selected with "phasechoice" parameters, outermost first:
  phasechoices: number[];
  // Name, value, and whether it was set, of each parameter:
  allpars?: [string, unknown, boolean][];
}

// Results of the "info" JSON queries (only the fields used here).
interface RawBasic {
  stateofmatter: string;
  temperature: number | null;
  density: number;
  numberdensity: number;
  sld: number;
  xsect_absorption: number;
  xsect_free: number;
}
interface RawComponent {
  fraction: number;
  // The name used in the material (missing if it has several phases), and
  // the name of the element or isotope.
  displaylabel: string | null;
  label: string;
  mass: number;
  cohsl: number;
  incohxs: number;
  absxs: number;
}
interface RawStructure {
  spacegroup: number;
  spacegroup_setting: string | null;
  a: number;
  b: number;
  c: number;
  alpha: number;
  beta: number;
  gamma: number;
  volume: number;
  n_atoms_average: number;
}
interface RawAtomInfo {
  displaylabel: string;
  n_positions: number;
  debyetemp: number | null;
  msd: number | null;
}
interface RawSite {
  position: [number, number, number];
  multiplicity: number;
}
interface RawSitePositions {
  sites: { label: string; positions: [number, number, number][] }[];
}
interface RawDynInfo {
  displaylabel: string;
  fraction: number;
  type: string;
  debyetemp?: number;
  // Phonon spectrum as in the data (empty if not available):
  vdos_orig_egrid?: number[];
  vdos_orig_density?: number[];
}
interface RawHKL {
  nhkl: number;
  // h, k, l, multiplicity, d-spacing and squared structure factor:
  list: [number, number, number, number, number, number][];
}

const statesOfMatter = ['solid', 'liquid', 'gas'] as const;

function dynamics(raw: RawDynInfo): Dynamics {
  switch (raw.type) {
    case 'vdos': {
      const egrid = raw.vdos_orig_egrid ?? [];
      const density = raw.vdos_orig_density ?? [];
      const n = density.length;
      // The energies are those of all points, or the first and the last:
      const [e0 = 0, e1 = 0] = egrid;
      const energy =
        egrid.length === n
          ? egrid
          : density.map((_, i) => e0 + ((e1 - e0) * i) / Math.max(n - 1, 1));
      return { model: 'vdos', energy, density };
    }
    case 'vdosdebye':
      return raw.debyetemp
        ? { model: 'vdosdebye', debyeTemp: raw.debyetemp }
        : { model: 'other' };
    case 'freegas':
    case 'scatknl':
    case 'sterile':
      return { model: raw.type };
    default:
      return { model: 'other' };
  }
}

function histogram({ bindata }: RawHist): Histogram {
  const { xmin, xmax, content, errorsq } = bindata;
  return { xmin, xmax, content, errors: errorsq?.map(Math.sqrt) ?? null };
}

export class Core implements EngineCalls {
  readonly #mod: NCWebModule;
  readonly #buildInfo: BuildInfo;
  #tallyDoc?: RawTallyDoc;
  // Names of the plugins switched on.
  readonly #plugins = new Set<string>();

  constructor(mod: NCWebModule, buildInfo: BuildInfo) {
    this.#mod = mod;
    this.#buildInfo = buildInfo;
    mod._ncweb_init();
  }

  buildInfo(): BuildInfo {
    return {
      ...this.#buildInfo,
      version: this.#mod.UTF8ToString(this.#mod._ncweb_version()),
    };
  }

  listMaterials(): MaterialEntry[] {
    const entries = this.#query(['util', 'browsedb', 'stdlib', 'cheap']);
    const describe = (comments: string[]) =>
      comments.find((line) => line.trim())?.trim() ?? '';
    const stdlib = (entries as BrowseEntry[])
      .filter((e) => !e.hidden)
      .map((e) => ({
        name: e.name,
        description: describe(e.comments),
        comments: e.comments,
      }));
    // The data files of plugins are not read for this (some are large):
    // what the build noted of them is enough.
    const ofPlugins = this.#buildInfo.plugins
      .filter((p) => this.#plugins.has(p.name))
      .flatMap((p) =>
        p.files.map((f) => ({
          name: `plugins::${p.name}/${f.name}`,
          description: describe(f.comments),
          comments: f.comments,
          plugin: p.name,
        })),
      );
    return [...stdlib, ...ofPlugins];
  }

  // What NCrystal finds on loading each entry of a source of data files
  // (slow: for use at build time).
  browse(source: string): BrowsedEntry[] {
    return this.#query(['util', 'browsedb', source]) as BrowsedEntry[];
  }

  usePlugins(names: string[]): void {
    const dropped = [...this.#plugins].find((name) => !names.includes(name));
    if (dropped)
      throw new Error(`Plugin ${dropped} is in use and can not be dropped`);
    // In the order of the database, whatever the order asked for:
    const wanted = this.#buildInfo.plugins.filter(
      (p) => names.includes(p.name) && !p.problem,
    );
    // One which fails does not keep the others from being switched on:
    const failed: string[] = [];
    for (const p of wanted) {
      if (this.#plugins.has(p.name)) continue;
      const files = p.files.map((f) => f.name).join('\n');
      try {
        this.#withString(p.name, (nameptr) =>
          this.#withString(files, (filesptr) => {
            // (the module and what the build noted could be out of step)
            if (p.code && !this.#mod._ncweb_has_plugin(nameptr))
              throw new Error('its code is not in the module');
            if (!this.#mod._ncweb_plugin(nameptr, filesptr))
              throw this.#error();
          }),
        );
        this.#plugins.add(p.name);
      } catch (e) {
        failed.push(`${p.name} (${e instanceof Error ? e.message : e})`);
      }
    }
    if (failed.length)
      throw new Error(`Plugins could not be switched on: ${failed.join(', ')}`);
  }

  crossSections(cfgstr: string, ekin: Float64Array): CrossSections {
    const mod = this.#mod;
    const n = ekin.length;
    return this.#withString(cfgstr, (cfgptr) => {
      // One buffer for the three arrays (ekin, scatter, absorption):
      const buf = this.#alloc(3 * n * 8);
      try {
        const i0 = buf / 8;
        mod.HEAPF64.set(ekin, i0);
        const ok = mod._ncweb_xsect(
          cfgptr,
          n,
          buf,
          buf + n * 8,
          buf + 2 * n * 8,
        );
        if (!ok) throw this.#error();
        const heap = mod.HEAPF64;
        return {
          ekin,
          scatter: heap.slice(i0 + n, i0 + 2 * n),
          absorption: heap.slice(i0 + 2 * n, i0 + 3 * n),
        };
      } finally {
        mod._free(buf);
      }
    });
  }

  dump(cfgstr: string, verbosity: DumpVerbosity): string {
    return this.#withString(cfgstr, (cfgptr) =>
      this.#takeString(this.#mod._ncweb_dump(cfgptr, verbosity)),
    );
  }

  process(cfgstr: string, kind: 'scatter' | 'absorption'): ProcessDescription {
    const text = this.#withString(cfgstr, (cfgptr) =>
      this.#takeString(
        this.#mod._ncweb_process(cfgptr, kind === 'absorption' ? 1 : 0),
      ),
    );
    return processDescription(JSON.parse(text) as RawProcess);
  }

  materialInfo(cfgstr: string, options: MaterialInfoOptions): MaterialInfo {
    return this.#materialInfo(cfgstr, options, true);
  }

  // The phases of a material are only looked into if withPhases is set.
  #materialInfo(
    cfgstr: string,
    options: MaterialInfoOptions,
    withPhases: boolean,
  ): MaterialInfo {
    const query = (key: string, ...args: string[]) =>
      this.#query(['info', key, cfgstr, ...args]);
    const basic = query('basic') as RawBasic;
    const fractions = query('phases') as number[];
    const single = fractions.length === 0;
    // A phase is selected by adding a parameter to the cfg-string:
    const phaseCfg = (i: number) => `${cfgstr};phasechoice=${i}`;
    // Atoms go by the names used for them in the material, where there
    // are such (e.g. "D" rather than "H2"). A material with several
    // phases has none itself, so those of its phases are used:
    const names = new Map<string, string>();
    for (const i of fractions.keys()) {
      const raw = this.#query(['info', 'composition', phaseCfg(i)]);
      for (const c of raw as RawComponent[])
        if (c.displaylabel) names.set(c.label, c.displaylabel);
    }
    const atomData = (c: RawComponent): AtomData => ({
      label: c.displaylabel ?? names.get(c.label) ?? c.label,
      mass: c.mass,
      cohsl: c.cohsl,
      incxs: c.incohxs,
      absxs: c.absxs,
    });
    const composition = (query('composition') as RawComponent[]).map((c) => ({
      ...atomData(c),
      fraction: c.fraction,
    }));
    const atom = (label: string): AtomData => {
      const { fraction, ...data } = composition.find(
        (c) => c.label === label,
      ) ?? { label, mass: 0, cohsl: 0, incxs: 0, absxs: 0, fraction: 0 };
      return data;
    };
    const general = {
      state:
        statesOfMatter.find((s) => s === basic.stateofmatter.toLowerCase()) ??
        'unknown',
      temperature: basic.temperature,
      density: basic.density,
      numberDensity: basic.numberdensity,
      sld: basic.sld,
      xsAbsorption: basic.xsect_absorption,
      xsFree: basic.xsect_free,
      composition,
      phases: withPhases
        ? fractions.map((fraction, i) => ({
            fraction,
            info: this.#materialInfo(phaseCfg(i), options, false),
          }))
        : [],
    } as const;
    if (!single)
      return {
        ...general,
        structure: null,
        atoms: [],
        planes: null,
        braggThreshold: null,
        dynamics: [],
      };
    const structure = query('structure') as RawStructure | null;
    const atominfos = (query('atominfos') as RawAtomInfo[] | null) ?? [];
    const dyninfos = query('dyninfos') as RawDynInfo[];
    // At least one family of planes, since it gives the Bragg threshold:
    const hkl = query(
      'hkl',
      String(Math.max(1, options.maxPlanes)),
    ) as RawHKL | null;
    const dmax = hkl?.list[0]?.[4];
    const positions = structure && this.#positions(cfgstr, structure);
    return {
      ...general,
      structure: structure && {
        spacegroup: structure.spacegroup,
        setting: structure.spacegroup_setting,
        ...this.#spaceGroup(structure.spacegroup_setting),
        a: structure.a,
        b: structure.b,
        c: structure.c,
        alpha: structure.alpha,
        beta: structure.beta,
        gamma: structure.gamma,
        volume: structure.volume,
        atomsPerCell: structure.n_atoms_average,
      },
      atoms: atominfos.map((a, i) => ({
        ...atom(a.displaylabel),
        count: a.n_positions,
        debyeTemp: a.debyetemp,
        msd: a.msd,
        positions: positions?.[i]?.positions ?? null,
        sites: positions?.[i]?.sites ?? null,
      })),
      planes: hkl && {
        total: hkl.nhkl,
        first: hkl.list.slice(0, options.maxPlanes).map((p) => ({
          hkl: [p[0], p[1], p[2]],
          multiplicity: p[3],
          dspacing: p[4],
          fsquared: p[5],
        })),
      },
      braggThreshold: dmax === undefined ? null : 2 * dmax,
      dynamics: dyninfos.map((d) => ({
        ...atom(d.displaylabel),
        fraction: d.fraction,
        dynamics: dynamics(d),
      })),
    };
  }

  // The positions in the unit cell of each kind of atom (in the order of the
  // "atominfos" query), as fractions of the cell axes, or null if unknown.
  // NCrystal gives one position for each set of positions related by the
  // symmetry of the space group, from which it can also give all of them.
  #positions(
    cfgstr: string,
    cell: RawStructure,
  ): { positions: [number, number, number][]; sites: number[] }[] | null {
    const raw = this.#query(['info', 'sites', cfgstr]);
    const sites = raw as (RawSite[] | null)[] | null;
    if (!sites) return null;
    const complete = sites.map((s) => s ?? []);
    if (complete.some((s) => s.length === 0)) return null;
    // Nothing to do without symmetry:
    if (complete.every((s) => s.every((site) => site.multiplicity === 1)))
      return complete.map((s) => ({
        positions: s.map((site) => site.position),
        sites: s.map((_, j) => j),
      }));
    if (!cell.spacegroup_setting) return null;
    const entries = complete.flatMap((s, i) =>
      s.map((site) => [`k${i}`, ...site.position].join(',')),
    );
    const expanded = this.#query([
      'sgsym',
      'positions',
      'strict',
      cell.spacegroup_setting,
      'strict',
      'RAWDATA',
      [cell.a, cell.b, cell.c, cell.alpha, cell.beta, cell.gamma].join(','),
      'RAWDATA',
      entries.join('@'),
    ]) as RawSitePositions;
    return complete.map((_, i) => {
      const own = expanded.sites.filter((site) => site.label === `k${i}`);
      return {
        positions: own.flatMap((site) => site.positions),
        sites: own.flatMap((site, j) => site.positions.map(() => j)),
      };
    });
  }

  // Hermann-Mauguin symbol and symmetry of a space group setting.
  #spaceGroup(
    setting: string | null,
  ): Pick<CrystalStructure, 'symbol' | 'symmetry'> {
    if (!setting) return { symbol: null, symmetry: null };
    const sg = this.#query(['sgsym', 'info', 'strict', setting]) as {
      hm: string;
      hall: string;
      order: number;
      centrosymmetric: boolean;
    };
    return {
      symbol: sg.hm,
      symmetry: {
        hall: sg.hall,
        operations: sg.order,
        centrosymmetric: sg.centrosymmetric,
      },
    };
  }

  registerData(name: string, text: string): void {
    this.#withString(name, (nameptr) =>
      this.#withString(text, (textptr) => {
        if (!this.#mod._ncweb_register(nameptr, textptr)) throw this.#error();
      }),
    );
  }

  dataText(name: string): string {
    return this.#withString(name, (ptr) =>
      this.#staticString(this.#mod._ncweb_textdata(ptr)),
    );
  }

  planeIndices(cfgstr: string, family: number): [number, number, number][] {
    return this.#withString(cfgstr, (ptr) =>
      JSON.parse(this.#staticString(this.#mod._ncweb_hklindices(ptr, family))),
    );
  }

  sampleScatterings(cfgstr: string, ekin: number, n: number): Scatterings {
    const mod = this.#mod;
    return this.#withString(cfgstr, (cfgptr) => {
      const buf = this.#alloc(2 * n * 8);
      try {
        if (!mod._ncweb_sample(cfgptr, ekin, n, 12345, buf, buf + n * 8))
          throw this.#error();
        const heap = mod.HEAPF64;
        const i0 = buf / 8;
        return {
          ekinFinal: heap.slice(i0, i0 + n),
          mu: heap.slice(i0 + n, i0 + 2 * n),
        };
      } finally {
        mod._free(buf);
      }
    });
  }

  kernel(cfgstr: string, index: number): Kernel {
    const mod = this.#mod;
    const vdoslux = this.#vdoslux(cfgstr);
    return this.#withString(cfgstr, (cfgptr) => {
      // The sizes are asked for first, and then the arrays:
      const meta = this.#alloc(3 * 8);
      let buf = 0;
      try {
        if (!mod._ncweb_kernel(cfgptr, index, vdoslux, meta, 0, 0, 0))
          throw this.#error();
        const [na = 0, nb = 0, temperature = 0] = mod.HEAPF64.subarray(
          meta / 8,
          meta / 8 + 3,
        );
        buf = this.#alloc((na + nb + na * nb) * 8);
        const ok = mod._ncweb_kernel(
          cfgptr,
          index,
          vdoslux,
          meta,
          buf,
          buf + na * 8,
          buf + (na + nb) * 8,
        );
        if (!ok) throw this.#error();
        const heap = mod.HEAPF64;
        const i0 = buf / 8;
        return {
          temperature,
          alpha: heap.slice(i0, i0 + na),
          beta: heap.slice(i0 + na, i0 + na + nb),
          sab: heap.slice(i0 + na + nb, i0 + na + nb + na * nb),
        };
      } finally {
        mod._free(buf);
        mod._free(meta);
      }
    });
  }

  // The value of the vdoslux parameter for a cfg-string, or for the phase
  // which it selects.
  #vdoslux(cfgstr: string): number {
    let cfg = this.#query(['matcfg', 'decode', cfgstr]) as RawDecodedCfg;
    const choices = [...cfg.phasechoices];
    while (cfg.ismultiphase) {
      const phase = cfg.phases?.[choices.shift() ?? -1]?.[1];
      if (!phase) break;
      cfg = phase;
    }
    const value = cfg.allpars?.find(([name]) => name === 'vdoslux')?.[1];
    // (the default value, where there is none: NCrystal then gives an error)
    return typeof value === 'number' ? value : 3;
  }

  elements(): { z: number; symbol: string }[] {
    const db = this.#query(['util', 'atomdb']) as {
      Z: number;
      element: string | null;
      natural: boolean;
    }[];
    return db.flatMap((e) =>
      e.natural && e.element ? { z: e.Z, symbol: e.element } : [],
    );
  }

  cfgParams(): CfgParamGroup[] {
    const doc = this.#query(['matcfg', 'doc', 'json']) as RawCfgDoc[];
    return doc.map((group) => ({
      title: group.group_description,
      params: group.parameters.map((p) => ({
        name: p.name,
        type: p.type,
        units: p.allowed_input_units ?? null,
        defaultValue: p.default_value_str ?? null,
        description: p.description,
      })),
    }));
  }

  normaliseCfg(cfgstr: string): string {
    return this.#query(['matcfg', 'normalise', cfgstr]) as string;
  }

  miniMC(cfgstr: string, scenario: string, tallies: string[]): MiniMCResult {
    this.#tallyDoc ??= this.#query(['mmc', 'cfgdoc', 'tally']) as RawTallyDoc;
    const doc = this.#tallyDoc.hists;
    const enginecfg = `tally=${tallies.join(',')}`;
    const raw = this.#query(['mmc', 'run', cfgstr, scenario, enginecfg]);
    const { input, output } = raw as RawMiniMC;
    return {
      cfgstr,
      scenario,
      geomcfg: input.geom.cfgstr,
      srccfg: input.src.cfgstr,
      geometry: input.geom.decoded.short_description,
      energy: input.src.metadata.energy_description,
      sent: output.metadata.provided.weight,
      leaving: output.metadata.tallied.weight,
      tallies: tallies.flatMap((name) => {
        const tally = output.tally[name];
        if (!tally) return [];
        const { integral, minfilled, maxfilled } = tally.total.stats;
        return {
          name,
          description: doc[name]?.short_descr ?? name,
          unit: doc[name]?.unit ?? '',
          filled: integral > 0 ? [minfilled, maxfilled] : null,
          total: histogram(tally.total),
          parts: Object.entries(tally.breakdown ?? {}).map(([part, h]) => ({
            name: part,
            sum: h.stats.integral,
            hist: histogram(h),
          })),
        };
      }),
    };
  }

  // NCrystal JSON query, returning the decoded result.
  #query(items: string[]): unknown {
    if (items.some((item) => item.includes('\x07')))
      throw new Error('Invalid character in query');
    return this.#withString(items.join('\x07'), (ptr) =>
      JSON.parse(this.#takeString(this.#mod._ncweb_query(ptr))),
    );
  }

  // Memory of the module (which gives 0 when it has no more, instead of
  // failing).
  #alloc(nbytes: number): number {
    const ptr = this.#mod._malloc(nbytes);
    if (!ptr && nbytes > 0) throw new Error('Out of memory');
    return ptr;
  }

  // Calls fn with a pointer to a temporary copy of str.
  #withString<T>(str: string, fn: (ptr: number) => T): T {
    const ptr = this.#mod.stringToNewUTF8(str);
    if (!ptr) throw new Error('Out of memory');
    try {
      return fn(ptr);
    } finally {
      this.#mod._free(ptr);
    }
  }

  // Converts and releases a string returned by the module (0 means error).
  #takeString(ptr: number): string {
    if (!ptr) throw this.#error();
    try {
      return this.#mod.UTF8ToString(ptr);
    } finally {
      this.#mod._ncweb_free(ptr);
    }
  }

  // Converts a string returned by the module which stays its own (0 means
  // error).
  #staticString(ptr: number): string {
    if (!ptr) throw this.#error();
    return this.#mod.UTF8ToString(ptr);
  }

  #error(): Error {
    return new Error(this.#mod.UTF8ToString(this.#mod._ncweb_error()));
  }
}

// A process as ncrystal_dbg_process gives it.
interface RawProcess {
  name: string;
  materialType: string;
  processType: string;
  isOriented: boolean;
  domain: [number, number];
  isNull: boolean;
  specific?: { components?: [number, RawProcess][] } & Record<string, unknown>;
}

function processDescription(raw: RawProcess): ProcessDescription {
  const { components = [], ...details } = raw.specific ?? {};
  return {
    name: raw.name,
    materialType: raw.materialType,
    processType: raw.processType,
    oriented: raw.isOriented,
    // (NCrystal writes infinity as 1.0e99999, which JSON.parse reads as such)
    domain: raw.domain,
    null: raw.isNull,
    details,
    components: components.map(([scale, p]) => ({
      scale,
      process: processDescription(p),
    })),
  };
}
