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
  AtomThermo,
  AtomVDOS,
  BrowsedEntry,
  BuildInfo,
  CfgDoc,
  CfgTokens,
  CrossSections,
  CrystalStructure,
  DecodedCfg,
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
  SiteUij,
} from './api';
import type { NCWebModule } from './generated/ncrystal.mjs';
import {
  type Handle,
  type HandleScope,
  isOutOfMemory,
  isTrap,
  NCQuery,
  OutOfMemory,
} from './ncquery';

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
    content: ArrayLike<number>;
    errorsq?: ArrayLike<number> | null;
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
  luxury_levels: {
    intro: string;
    general_remark: string;
    reference_sentence: string;
    default_level: number;
    vars: string[];
    levels: {
      lvl: number;
      precision_descr: string;
      cost_descr: string;
      is_generaluser: boolean;
    }[];
  };
  groups: RawCfgGroup[];
}
interface RawCfgGroup {
  group_description: string;
  parameters: {
    name: string;
    type: string;
    allowed_input_units?: string | null;
    default_value_str?: string;
    description: string;
  }[];
}
// Result of the "matcfg decode" JSON query (only the fields used here).
interface RawMatCfg {
  ismultiphase: boolean;
  data_name?: string;
  textdata_name?: string;
  textdata_type?: string;
  textdata_uid?: string;
  pars?: [string, unknown][];
  phases?: [number, RawMatCfg][];
  phasechoices: number[];
  density: DecodedCfg['density'];
  derived?: { lux?: { value: number } } | null;
}
// Result of the "matcfg tokenise" JSON query.
interface RawTokens {
  dataname?: string;
  params: [string, string][];
  phases?: { fraction: string; dataname: string; params: [string, string][] }[];
}
interface RawTallyDoc {
  hists: Record<string, { short_descr: string; unit: string }>;
}

// Results of the Info queries (only the fields used here).
interface RawBasic {
  // Volume fractions of the phases (null for a single phase):
  phases: number[] | null;
  density: number;
  numberdensity: number;
}
interface RawBulk {
  stateofmatter: string;
  temperature: number | null;
  sld: number;
  xsect_absorption: number;
  xsect_free: number;
}
interface RawComponent {
  fraction: number;
  // Entry in "atomdatatable", and index of the atom in the material (null
  // if it has several phases):
  atomdataidx: number;
  atomindex: number | null;
}
interface RawAtomDataTable {
  entries: {
    mass: number;
    cohsl_fm: number;
    incxs: number;
    absxs: number;
    // Name of the element or isotope:
    description: string;
  }[];
  // Name used in the material for each atom:
  atomindices: { label: string; atomdataidx: number }[];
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
  atomindex: number;
  npositions: number;
  debyetemp: number | null;
  msd: number | null;
}
interface RawSite {
  position: [number, number, number];
  multiplicity: number;
  uij: number[] | null;
}
interface RawSitePositions {
  sites: { label: string; positions: [number, number, number][] }[];
}
interface RawDynInfo {
  atomindex: number;
  fraction: number;
  type: string;
  debyetemp: number | null;
}
// Result of the "analyse" queries of phonon spectra (only the fields used
// here).
interface VDOSAnalysis {
  msd: number;
  cv: number;
  entropy: number;
}
interface RawVDOS {
  egrid: Float64Array;
  density: Float64Array;
}
interface RawHKL {
  ngroups: number;
  // h, k, l, multiplicity, d-spacing and squared structure factor of each
  // family of planes:
  groups: Float64Array;
}

const statesOfMatter = ['solid', 'liquid', 'gas'] as const;

function dynamics(raw: RawDynInfo, vdos: RawVDOS | null): Dynamics {
  switch (raw.type) {
    case 'vdos': {
      const egrid = Array.from(vdos?.egrid ?? []);
      const density = Array.from(vdos?.density ?? []);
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
  return {
    xmin,
    xmax,
    content: Array.from(content),
    errors: errorsq ? Array.from(errorsq, Math.sqrt) : null,
  };
}

export class Core implements EngineCalls {
  readonly #mod: NCWebModule;
  readonly #nc: NCQuery;
  readonly #buildInfo: BuildInfo;
  #tallyDoc?: RawTallyDoc;
  // Names of the plugins switched on.
  readonly #plugins = new Set<string>();

  constructor(mod: NCWebModule, buildInfo: BuildInfo) {
    this.#mod = mod;
    this.#nc = new NCQuery(mod);
    this.#buildInfo = buildInfo;
  }

  buildInfo(): BuildInfo {
    const { str } = this.#query(['version']) as { str: string };
    return { ...this.#buildInfo, version: str };
  }

  // The data files of the standard library (those of plugins are known from
  // the build: model/plugins.ts).
  listMaterials(): MaterialEntry[] {
    const entries = this.#query(['util', 'browsedb', 'stdlib', 'cheap']);
    const describe = (comments: string[]) =>
      comments.find((line) => line.trim())?.trim() ?? '';
    return (entries as BrowseEntry[]).map((e) => ({
      name: e.name,
      description: describe(e.comments),
      comments: e.comments,
    }));
  }

  // The names of the plugins in use.
  pluginsInUse(): string[] {
    return [...this.#plugins];
  }

  // What NCrystal finds on loading each entry of a source of data files
  // (slow: for use at build time).
  browse(source: string): BrowsedEntry[] {
    return this.#query(['util', 'browsedb', source]) as BrowsedEntry[];
  }

  usePlugins(names: string[]): void {
    const dropped = [...this.#plugins].find((name) => !names.includes(name));
    if (dropped)
      throw new Error(`Plugin ${dropped} is in use and cannot be dropped`);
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
              throw new Error(this.#mod.UTF8ToString(this.#mod._ncweb_error()));
          }),
        );
        this.#plugins.add(p.name);
      } catch (e) {
        if (isTrap(e) || isOutOfMemory(e)) throw e;
        failed.push(`${p.name} (${e instanceof Error ? e.message : e})`);
      }
    }
    if (failed.length)
      throw new Error(`Plugins could not be switched on: ${failed.join(', ')}`);
  }

  crossSections(cfgstr: string, ekin: Float64Array): CrossSections {
    return this.#crossSections(cfgstr, ekin, 'xsect');
  }

  orientedCrossSections(
    cfgstr: string,
    ekin: Float64Array,
    directions: [Float64Array, Float64Array, Float64Array],
  ): CrossSections {
    return this.#crossSections(cfgstr, ekin, 'xsectoriented', directions);
  }

  #crossSections(
    cfgstr: string,
    ekin: Float64Array,
    key: string,
    directions: Float64Array[] = [],
  ): CrossSections {
    return this.#nc.withHandles((scope) => {
      const cfg = this.#cfg(scope, cfgstr);
      const xsect = (kind: string) =>
        scope
          .create(kind, cfg.id)
          .queryWith([ekin, ...directions], key) as Float64Array;
      return {
        ekin,
        scatter: xsect('scatter'),
        absorption: xsect('absorption'),
      };
    });
  }

  dump(cfgstr: string, verbosity: DumpVerbosity): string {
    return this.#nc.withHandles(
      (scope) =>
        this.#info(scope, cfgstr).query('dump', String(verbosity)) as string,
    );
  }

  process(cfgstr: string, kind: 'scatter' | 'absorption'): ProcessDescription {
    return this.#nc.withHandles((scope) => {
      const p = scope.create(kind, this.#cfg(scope, cfgstr).id);
      const { details } = p.query('describe') as { details: RawProcess };
      return processDescription(details);
    });
  }

  materialInfo(cfgstr: string, options: MaterialInfoOptions): MaterialInfo {
    return this.#nc.withHandles((scope) =>
      this.#materialInfo(scope, this.#info(scope, cfgstr), options, true),
    );
  }

  // The phases of a material are only looked into if withPhases is set.
  #materialInfo(
    scope: HandleScope,
    info: Handle,
    options: MaterialInfoOptions,
    withPhases: boolean,
  ): MaterialInfo {
    const query = (...items: string[]) => info.query(...items);
    const basic = query('basic') as RawBasic;
    const bulk = query('bulk') as RawBulk;
    const fractions = basic.phases ?? [];
    const phases = fractions.map((_, i) =>
      scope.adopt('info', info.query('phasehandle', String(i)) as string),
    );
    const table = query('atomdatatable') as RawAtomDataTable;
    // Atoms go by the names used for them in the material, where there
    // are such (e.g. "D" rather than "H2"). A material with several
    // phases has none itself, so those of its phases are used:
    const names = new Map<string, string>();
    for (const phase of phases) {
      const t = phase.query('atomdatatable') as RawAtomDataTable;
      for (const a of t.atomindices) {
        const e = t.entries[a.atomdataidx];
        if (e) names.set(e.description, a.label);
      }
    }
    const atomData = (atomdataidx: number, atomindex: number | null) => {
      const e = table.entries[atomdataidx];
      if (!e) throw new Error('Invalid atom data index');
      const label =
        atomindex === null
          ? (names.get(e.description) ?? e.description)
          : (table.atomindices[atomindex]?.label ?? e.description);
      return {
        label,
        mass: e.mass,
        cohsl: e.cohsl_fm,
        incxs: e.incxs,
        absxs: e.absxs,
      } satisfies AtomData;
    };
    const composition = (query('composition') as RawComponent[]).map((c) => ({
      ...atomData(c.atomdataidx, c.atomindex),
      fraction: c.fraction,
    }));
    const atom = (atomindex: number): AtomData => {
      const idx = table.atomindices[atomindex]?.atomdataidx;
      if (idx === undefined) throw new Error('Invalid atom index');
      return atomData(idx, atomindex);
    };
    const general = {
      state: statesOfMatter.find((s) => s === bulk.stateofmatter) ?? 'unknown',
      temperature: bulk.temperature,
      density: basic.density,
      numberDensity: basic.numberdensity,
      sld: bulk.sld,
      xsAbsorption: bulk.xsect_absorption,
      xsFree: bulk.xsect_free,
      composition,
      phases: withPhases
        ? fractions.map((fraction, i) => ({
            fraction,
            // (phases has an entry for each fraction)
            info: this.#materialInfo(
              scope,
              phases[i] as Handle,
              options,
              false,
            ),
          }))
        : [],
    } as const;
    if (basic.phases)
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
      '0',
      String(Math.max(1, options.maxPlanes)),
    ) as RawHKL | null;
    const groups = hkl?.groups ?? new Float64Array();
    const nfirst = Math.min(options.maxPlanes, groups.length / 6);
    const dmax = groups.length >= 6 ? groups[4] : undefined;
    const positions = structure && this.#positions(info, structure);
    return {
      ...general,
      structure: structure && {
        // (0 if not known)
        spacegroup: structure.spacegroup || null,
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
        ...atom(a.atomindex),
        count: a.npositions,
        debyeTemp: a.debyetemp,
        msd: a.msd,
        positions: positions?.[i]?.positions ?? null,
        sites: positions?.[i]?.sites ?? null,
      })),
      planes: hkl && {
        total: hkl.ngroups,
        first: Array.from({ length: nfirst }, (_, i) => {
          const g = groups.subarray(6 * i, 6 * i + 6);
          return {
            hkl: [g[0], g[1], g[2]] as [number, number, number],
            multiplicity: g[3] as number,
            dspacing: g[4] as number,
            fsquared: g[5] as number,
          };
        }),
      },
      braggThreshold: dmax === undefined ? null : 2 * dmax,
      dynamics: dyninfos.map((d, i) => ({
        ...atom(d.atomindex),
        fraction: d.fraction,
        dynamics: dynamics(
          d,
          d.type === 'vdos'
            ? (query('vdos', String(i), 'input') as RawVDOS)
            : null,
        ),
      })),
    };
  }

  // The positions in the unit cell of each kind of atom (in the order of the
  // "atominfos" query), as fractions of the cell axes, or null if unknown.
  // NCrystal gives one position for each set of positions related by the
  // symmetry of the space group (the sites), from which it can also give all
  // of them.
  #positions(
    info: Handle,
    cell: RawStructure,
  ): { positions: [number, number, number][]; sites: number[] }[] | null {
    const sites = info.query('sites') as (RawSite[] | null)[] | null;
    if (!sites) return null;
    const complete = sites.map((s) => s ?? []);
    // Without sites (data without symmetry), each position in the cell is
    // a site of its own:
    if (complete.some((s) => s.length === 0))
      return sites.map((_, i) => {
        const flat = info.query('atompositions', String(i)) as Float64Array;
        return {
          positions: Array.from({ length: flat.length / 3 }, (_, j) => [
            flat[3 * j] ?? 0,
            flat[3 * j + 1] ?? 0,
            flat[3 * j + 2] ?? 0,
          ]),
          sites: Array.from({ length: flat.length / 3 }, (_, j) => j),
        };
      });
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
      [cell.a, cell.b, cell.c, cell.alpha, cell.beta, cell.gamma].join(','),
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

  // Not with the name of a data file of the standard library, as NCrystal
  // would then use it in place of that.
  registerData(name: string, text: string): void {
    if (this.listMaterials().some((m) => m.name === name))
      throw new Error(
        `the standard library has a data file named ${name}: rename yours`,
      );
    this.#query(['textdata', 'register', name, text]);
  }

  dataText(name: string): string {
    const { content } = this.#query(['textdata', name]) as {
      content: string;
    };
    return content;
  }

  // The indices (h, k, l) of the planes of a family (one of each pair of
  // opposite ones), or none if the material or family does not have them.
  planeIndices(cfgstr: string, family: number): [number, number, number][] {
    return this.#nc.withHandles((scope) => {
      const info = this.#info(scope, cfgstr);
      const hklinfo = info.query('hklinfo') as { infotype: string } | null;
      if (!['symeqvgroup', 'explicithkls'].includes(hklinfo?.infotype ?? ''))
        return [];
      const { ngroups } = info.query('hkl', '0', '0') as RawHKL;
      if (!(family < ngroups)) return [];
      const v = info.query('hklindices', String(family), '1') as Float64Array;
      return Array.from({ length: v.length / 3 }, (_, i) => [
        v[3 * i] as number,
        v[3 * i + 1] as number,
        v[3 * i + 2] as number,
      ]);
    });
  }

  sampleScatterings(cfgstr: string, ekin: number, n: number): Scatterings {
    return this.#nc.withHandles((scope) => {
      const scatter = scope.create('scatter', this.#cfg(scope, cfgstr).id);
      const rng = scope.create('rng', '12345');
      const raw = scatter.query('sample', rng.id, String(ekin), String(n)) as {
        ekin: Float64Array;
        mu: Float64Array;
      };
      return { ekinFinal: raw.ekin, mu: raw.mu };
    });
  }

  kernel(cfgstr: string, index: number): Kernel {
    return this.#nc.withHandles((scope) => {
      const info = this.#info(scope, cfgstr);
      // (vdoslux "": that of the cfg-string; no maximum energy, no scaling of
      // phonon orders)
      const raw = info.query('kernel', String(index), '', '0', '') as {
        alpha: Float64Array;
        beta: Float64Array;
        sab: Float64Array;
      };
      // (materials with a kernel always have a temperature)
      const { temperature } = info.query('bulk') as RawBulk;
      return {
        temperature: temperature ?? Number.NaN,
        alpha: raw.alpha,
        beta: raw.beta,
        sab: raw.sab,
      };
    });
  }

  // (for the validation plots, made when the site is built)
  // Fails if the motion of an atom is not modelled by a phonon spectrum.
  atomThermo(cfgstr: string, temperatures: number[]): AtomThermo[] {
    return this.#nc.withHandles((scope) => {
      const info = this.#info(scope, cfgstr);
      const atoms = this.#materialInfo(scope, info, { maxPlanes: 1 }, false);
      const temps = temperatures.map(String);
      return atoms.dynamics.map((d, i) => {
        const results = info.query(
          'vdos',
          String(i),
          'analyse',
          ...temps,
        ) as VDOSAnalysis[];
        return {
          label: d.label,
          fraction: d.fraction,
          mass: d.mass,
          msd: results.map((r) => r.msd),
          cv: results.map((r) => r.cv),
          entropy: results.map((r) => r.entropy),
        };
      });
    });
  }

  // The sites of the atoms of each kind in a crystal (none if not known),
  // with their anisotropic displacements for each of some cfg-strings of
  // it (e.g. at other temperatures), whose sites are those of the first.
  siteUij(cfgstrs: string[]): SiteUij[] {
    return this.#nc.withHandles((scope) => {
      const info = this.#info(scope, cfgstrs[0] ?? '');
      const atoms = this.#materialInfo(scope, info, { maxPlanes: 1 }, false);
      const cell = info.query('structure') as RawStructure | null;
      const expanded = cfgstrs.map((c) =>
        this.#nc.withHandles((inner) => {
          const sites = this.#info(inner, c).query('sites') as
            | (RawSite[] | null)[]
            | null;
          return (sites ?? []).map((s) => this.#orbits(cell, s ?? []));
        }),
      );
      const shape = (e: (typeof expanded)[number]) =>
        JSON.stringify(e.map((sites) => sites.map((s) => s.positions)));
      if (new Set(expanded.map(shape)).size > 1)
        throw new Error('The cfg-strings differ in the sites of the atoms');
      return atoms.atoms.flatMap((a, i) =>
        (expanded[0]?.[i] ?? []).map((first, j) => ({
          label: a.label,
          positions: first.positions,
          uij: expanded.map((e) => e[i]?.[j]?.uijs ?? null),
        })),
      );
    });
  }

  // The positions of each of the sites of a kind of atom, and its uij at
  // each of them (symmetry images, from NCrystal), if it has uij.
  #orbits(
    cell: RawStructure | null,
    sites: RawSite[],
  ): { positions: [number, number, number][]; uijs: number[][] | null }[] {
    const setting = cell?.spacegroup_setting;
    if (!cell || !setting)
      return sites.map((s) => ({
        positions: [s.position],
        uijs: s.uij && [s.uij],
      }));
    const entries = sites.map((s, j) =>
      [`s${j}`, ...s.position, ...(s.uij ?? [])].join(','),
    );
    const res = this.#query([
      'sgsym',
      'positions',
      'strict',
      setting,
      'strict',
      [cell.a, cell.b, cell.c, cell.alpha, cell.beta, cell.gamma].join(','),
      entries.join('@'),
    ]) as {
      sites: {
        label: string;
        positions: [number, number, number][];
        uijs: number[][] | null;
      }[];
    };
    return sites.map((_, j) => {
      const own = res.sites.filter((s) => s.label === `s${j}`);
      return {
        positions: own.flatMap((s) => s.positions),
        uijs: own.every((s) => s.uijs)
          ? own.flatMap((s) => s.uijs ?? [])
          : null,
      };
    });
  }

  // The d-spacing (Å) of the planes (h, k, l) of a crystal.
  dspacing(cfgstr: string, hkl: [number, number, number]): number {
    return this.#nc.withHandles(
      (scope) =>
        this.#info(scope, cfgstr).query(
          'dspacing',
          ...hkl.map(String),
        ) as number,
    );
  }

  // (as atomThermo) Fails for atoms without a phonon spectrum given in the
  // data.
  atomVDOS(cfgstr: string): AtomVDOS[] {
    return this.#nc.withHandles((scope) => {
      const info = this.#info(scope, cfgstr);
      const atoms = this.#materialInfo(scope, info, { maxPlanes: 1 }, false);
      return atoms.dynamics.map((d, i) => {
        const raw = info.query('vdos', String(i), 'regularised') as RawVDOS;
        const [e0 = 0, e1 = 0] = raw.egrid;
        const n = raw.density.length;
        return {
          label: d.label,
          fraction: d.fraction,
          energy: Array.from(
            raw.density,
            (_, j) => e0 + ((e1 - e0) * j) / Math.max(n - 1, 1),
          ),
          density: Array.from(raw.density),
        };
      });
    });
  }

  // The mean squared displacements, heat capacities and entropies (as
  // atomThermo) of
  // atoms of a mass (u) with a phonon spectrum (densities at energies in eV,
  // as for the "vdos" entries of data files) at temperatures (K).
  vdosThermo(
    energy: number[],
    density: number[],
    mass: number,
    temperatures: number[],
  ): Pick<AtomThermo, 'msd' | 'cv' | 'entropy'> {
    const results = temperatures.map(
      (t) =>
        this.#nc.query(
          ['vdos', 'analyse', String(mass), String(t)],
          [Float64Array.from(energy), Float64Array.from(density)],
        ) as VDOSAnalysis,
    );
    return {
      msd: results.map((r) => r.msd),
      cv: results.map((r) => r.cv),
      entropy: results.map((r) => r.entropy),
    };
  }

  // The Debye temperature (K) of the Debye model with the given heat
  // capacity at constant volume (per atom, in units of the Boltzmann
  // constant, between 0 and 3) at a temperature (K).
  debyeTempFromCv(temperature: number, cv: number): number {
    return this.#query([
      'vdos',
      'debyetfromcv',
      String(temperature),
      String(cv),
    ]) as number;
  }

  // The Debye temperature (K) of the Debye model with the given harmonic
  // entropy (per atom, in units of the Boltzmann constant, above 0) at a
  // temperature (K).
  debyeTempFromEntropy(temperature: number, entropy: number): number {
    return this.#query([
      'vdos',
      'debyetfromentropy',
      String(temperature),
      String(entropy),
    ]) as number;
  }

  // Neutron-weighted VDOS of a single phase material at increasing energies
  // (eV), normalised to unit area over them: weights by the "total" or
  // "incoherent" bound cross sections, broadened by a Gaussian with FWHM
  // fwhm[0]+fwhm[1]·E (eV), with exp(-msd·Q²) for Q = q[0]+q[1]·E (1/Å; none
  // if both are 0).
  gdos(
    cfgstr: string,
    energies: number[],
    xs: 'total' | 'incoherent',
    fwhm: [number, number],
    q: [number, number],
  ): number[] {
    return this.#nc.query(
      ['vdos', 'gdos', cfgstr, xs, ...[...fwhm, ...q].map(String)],
      [Float64Array.from(energies)],
    ) as number[];
  }

  elements(): string[] {
    return this.#query(['util', 'elements']) as string[];
  }

  // The file extensions which NCrystal reads (without
  // the dot), with those of the plugins switched on.
  fileExtensions(): string[] {
    return this.#query(['util', 'fileextensions']) as string[];
  }

  cfgParams(): CfgDoc {
    const doc = this.#query(['matcfg', 'doc', 'json']) as RawCfgDoc;
    const lux = doc.luxury_levels;
    return {
      groups: doc.groups.map((group) => ({
        title: group.group_description,
        params: group.parameters.map((p) => ({
          name: p.name,
          type: p.type,
          units: p.allowed_input_units ?? null,
          defaultValue: p.default_value_str ?? null,
          description: p.description,
        })),
      })),
      luxury: {
        intro: lux.intro,
        generalRemark: lux.general_remark,
        referenceSentence: lux.reference_sentence,
        defaultLevel: lux.default_level,
        params: lux.vars,
        levels: lux.levels.map((l) => ({
          level: l.lvl,
          precision: l.precision_descr,
          cost: l.cost_descr,
          forGeneralUse: l.is_generaluser,
        })),
      },
    };
  }

  normaliseCfg(cfgstr: string): string {
    return this.#query(['matcfg', 'normalise', cfgstr]) as string;
  }

  decodeCfg(cfgstr: string): DecodedCfg {
    return decodedCfg(this.#query(['matcfg', 'decode', cfgstr]) as RawMatCfg);
  }

  tokeniseCfg(cfgstr: string): CfgTokens {
    const raw = this.#query([
      'matcfg',
      'tokenise',
      cfgstr,
      'override',
    ]) as RawTokens;
    return {
      dataName: raw.dataname ?? '',
      params: raw.params,
      phases: (raw.phases ?? []).map((p) => ({
        fraction: p.fraction,
        dataName: p.dataname,
        params: p.params,
      })),
    };
  }

  materialId(cfgstr: string): string {
    return this.#nc.withHandles((scope) => {
      const { uid } = this.#info(scope, cfgstr).query('basic') as {
        uid: number | string;
      };
      return String(uid);
    });
  }

  warnings(cfgstr: string): string[] {
    return this.#nc.withHandles((scope) => {
      const cfg = this.#cfg(scope, cfgstr);
      const all = [scope.create('info', cfg.id)];
      for (const kind of ['scatter', 'absorption'])
        all.push(scope.create(kind, cfg.id));
      return [...new Set(all.flatMap((h) => h.query('warnings') as string[]))];
    });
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

  #query(items: string[]): unknown {
    return this.#nc.query(items);
  }

  // Handle of the MatCfg of a cfg-string.
  #cfg(scope: HandleScope, cfgstr: string): Handle {
    return scope.create('matcfg', cfgstr);
  }

  // Handle of the Info object of a cfg-string.
  #info(scope: HandleScope, cfgstr: string): Handle {
    return scope.create('info', this.#cfg(scope, cfgstr).id);
  }

  // Calls fn with a pointer to a temporary copy of str.
  #withString<T>(str: string, fn: (ptr: number) => T): T {
    const ptr = this.#mod.stringToNewUTF8(str);
    if (!ptr) throw new OutOfMemory();
    try {
      return fn(ptr);
    } finally {
      this.#mod._free(ptr);
    }
  }
}
function decodedCfg(raw: RawMatCfg): DecodedCfg {
  return {
    dataName: raw.data_name ?? '',
    textDataName: raw.textdata_name ?? '',
    textDataType: raw.textdata_type ?? '',
    textDataUid: raw.textdata_uid ?? '',
    params: Object.fromEntries(raw.pars ?? []),
    phases: (raw.phases ?? []).map(([fraction, p]) => ({
      fraction,
      cfg: decodedCfg(p),
    })),
    phaseChoices: raw.phasechoices,
    density: raw.density,
    lux: raw.derived?.lux?.value ?? null,
  };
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
