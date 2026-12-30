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

// Tests of the engine calls, directly on the WebAssembly module (which must
// have been built with wasm/build.py first).

import { beforeAll, expect, test } from 'vitest';
import type { Core } from './core';
import { testCore } from './testcore';

let core: Core;

beforeAll(async () => {
  core = await testCore();
});

test('build info', () => {
  expect(core.buildInfo().version).toMatch(/^\d+\.\d+\.\d+$/);
});

test('list of materials', () => {
  const entries = core.listMaterials();
  expect(entries.length).toBeGreaterThan(100);
  const al = entries.find((e) => e.name === 'Al_sg225.ncmat');
  expect(al?.description).toMatch(/^Aluminium/);
});

test('cross sections', () => {
  const ekin = Float64Array.of(1e-4, 0.0253, 1);
  const xs = core.crossSections('Al_sg225.ncmat;temp=20C', ekin);
  expect(xs.ekin).toBe(ekin);
  expect(xs.scatter).toHaveLength(3);
  // Aluminium: absorption is 0.231 barn at 0.0253 eV, and falls as 1/v:
  expect(xs.absorption[1]).toBeCloseTo(0.231, 3);
  expect(xs.absorption[2]).toBeCloseTo(0.231 * Math.sqrt(0.0253), 4);
  // Below the Bragg threshold and far above it:
  expect(xs.scatter[0]).toBeLessThan(0.7);
  expect(xs.scatter[2]).toBeGreaterThan(1.2);
  expect(xs.scatter[2]).toBeLessThan(1.6);
});

test('cross sections for directions', () => {
  const ekin = Float64Array.of(0.0253, 0.0253);
  const along = (x: number[], y: number[], z: number[]) =>
    [x, y, z].map((v) => Float64Array.from(v)) as [
      Float64Array,
      Float64Array,
      Float64Array,
    ];
  const directions = along([1, 0], [0, 0], [0, -1]);
  // The direction makes no difference to a powder:
  const powder = 'Al_sg225.ncmat';
  expect(core.orientedCrossSections(powder, ekin, directions)).toEqual(
    core.crossSections(powder, ekin),
  );
  // (single crystals: see rocking.test.ts)
  const crystal = `${powder};mos=1deg;dir1=@crys_hkl:1,1,1@lab:0,0,1;dir2=@crys_hkl:1,-1,0@lab:1,0,0`;
  expect(() => core.crossSections(crystal, ekin)).toThrow();
  const xs = core.orientedCrossSections(crystal, ekin, directions);
  expect(xs.scatter[0]).toBeGreaterThan(0);
  expect(core.dspacing(powder, [1, 1, 1])).toBeCloseTo(2.338, 3);
});

test('parts of the scattering cross section', () => {
  // The cfg parameter "comp" selects parts, which add up to the total:
  const ekin = Float64Array.of(1e-4, 0.0253, 1);
  const scatter = (cfg: string) => core.crossSections(cfg, ekin).scatter;
  const total = scatter('Al_sg225.ncmat');
  const parts = ['coh_elas', 'incoh_elas', 'inelas', 'sans'].map((comp) =>
    scatter(`Al_sg225.ncmat;comp=${comp}`),
  );
  total.forEach((v, i) => {
    expect(parts.reduce((sum, p) => sum + (p[i] ?? 0), 0)).toBeCloseTo(v, 12);
  });
  // No Bragg diffraction below the Bragg threshold, and no SANS model:
  expect(parts[0]?.[0]).toBe(0);
  expect(parts[0]?.[1]).toBeGreaterThan(1);
  expect(Array.from(parts[3] ?? [])).toEqual([0, 0, 0]);
  // A part disabled in the cfg-string stays disabled:
  expect(scatter('Al_sg225.ncmat;bragg=0;comp=coh_elas')[1]).toBe(0);
});

test('dump', () => {
  const short = core.dump('Al_sg225.ncmat', 0);
  expect(short).toContain('Data source: Al_sg225.ncmat');
  // More is told when asked for, until no planes are left out:
  expect(short).toContain('left out for brevity');
  const longer = core.dump('Al_sg225.ncmat', 1);
  const full = core.dump('Al_sg225.ncmat', 2);
  expect(longer.length).toBeGreaterThan(short.length);
  expect(full.length).toBeGreaterThan(longer.length);
  expect(full).not.toContain('left out for brevity');
});

const options = { maxPlanes: 10 };
// (for tests which load every file of the library, slow on small machines)
const libraryTimeout = 60_000;

test(
  'browse',
  () => {
    const al = core
      .browse('stdlib')
      .find((e) => e.fullkey === 'stdlib::Al_sg225.ncmat');
    expect(al?.info).toMatchObject({
      composition: [[13, [[0, 1]]]],
      stateofmatter: 'Solid',
      crystalline: true,
      spacegroup: 225,
      nphases: 1,
    });
    // Natural hydrogen next to deuterium (which the browse query once failed
    // on):
    core.registerData(
      'hd.ncmat',
      'NCMAT v7\n@STATEOFMATTER\n gas\n@DENSITY\n 0.5 kg_per_m3\n' +
        '@DYNINFO\n element H\n fraction 1/4\n type freegas\n' +
        '@DYNINFO\n element D\n fraction 3/4\n type freegas\n',
    );
    const hd = core
      .browse('virtual')
      .find((e) => e.fullkey === 'virtual::hd.ncmat');
    expect(hd?.error).toBeUndefined();
    expect(hd?.info?.composition).toEqual([
      [
        1,
        [
          [0, 0.25],
          [2, 0.75],
        ],
      ],
    ]);
    expect(hd?.info?.crystalline).toBe(false);
  },
  libraryTimeout,
);

test('processes', () => {
  const scatter = core.process('stdlib::Al_sg225.ncmat', 'scatter');
  expect(scatter.name).toBe('ProcComposition');
  expect(scatter.processType).toBe('Scatter');
  expect(scatter.domain).toEqual([0, Number.POSITIVE_INFINITY]);
  const parts = scatter.components.map((c) => c.process);
  expect(parts.map((p) => p.name)).toContain('PowderBragg');
  // (Bragg diffraction from the threshold 4.676 Å, i.e. 3.7413 meV, on)
  const bragg = parts.find((p) => p.name === 'PowderBragg');
  expect(bragg?.domain[0]).toBeCloseTo(0.0037413, 6);
  expect(bragg?.details.nhkl).toBeGreaterThan(100);
  const abs = core.process('stdlib::Al_sg225.ncmat', 'absorption');
  expect(abs.processType).toBe('Absorption');
  expect(abs.components).toEqual([]);
  expect(scatter).toMatchObject({ oriented: false, null: false });
  expect(scatter.materialType).toBe('Isotropic');
  expect(abs.details.sigma_abs).toBeCloseTo(0.231);
  expect(() => core.process('nosuchfile.ncmat', 'scatter')).toThrow();
});

test('material information', () => {
  const al = core.materialInfo('Al_sg225.ncmat', { ...options, maxPlanes: 3 });
  expect(al.state).toBe('solid');
  expect(al.temperature).toBeCloseTo(293.15, 6);
  expect(al.density).toBeCloseTo(2.6986, 3);
  expect(al.xsAbsorption).toBeCloseTo(0.231, 6);
  expect(al.composition).toMatchObject([{ label: 'Al', fraction: 1 }]);
  const [aldata] = al.composition;
  expect(aldata?.mass).toBeCloseTo(26.98, 2);
  expect(aldata?.cohsl).toBeCloseTo(3.449, 3);
  expect(aldata?.incxs).toBeCloseTo(0.0082, 4);
  expect(aldata?.absxs).toBeCloseTo(0.231, 3);
  expect(al.structure).toMatchObject({
    spacegroup: 225,
    setting: '225',
    symbol: 'F m -3 m',
    symmetry: { hall: '-F 4 2 3', operations: 192, centrosymmetric: true },
    atomsPerCell: 4,
  });
  const corundum = core.materialInfo('Al2O3_sg167_Corundum.ncmat', options);
  expect(corundum.structure).toMatchObject({
    setting: '167:h',
    symbol: 'R -3 c:h',
    symmetry: { operations: 36 },
  });
  expect(al.structure?.a).toBeCloseTo(4.04958, 5);
  expect(al.structure?.volume).toBeCloseTo(4.04958 ** 3, 3);
  expect(al.atoms).toMatchObject([{ label: 'Al', count: 4 }]);
  expect(al.atoms[0]?.debyeTemp).toBeGreaterThan(300);
  expect(al.atoms[0]?.positions?.map((p) => p.join(' ')).sort()).toEqual([
    '0 0 0',
    '0 0.5 0.5',
    '0.5 0 0.5',
    '0.5 0.5 0',
  ]);
  // The planes with the largest d-spacing are (111), with a/sqrt(3):
  expect(al.planes?.total).toBeGreaterThan(100);
  expect(al.planes?.first).toHaveLength(3);
  expect(al.planes?.first[0]).toMatchObject({
    hkl: [1, 1, 1],
    multiplicity: 8,
  });
  expect(al.planes?.first[0]?.dspacing).toBeCloseTo(4.04958 / Math.sqrt(3), 5);
  expect(al.planes?.first[0]?.fsquared).toBeGreaterThan(0);
  expect(al.numberDensity).toBeCloseTo(4 / 4.04958 ** 3, 6);
  // (bound scattering of 1.503 barn, as of free atoms of mass 26.98)
  expect(al.xsFree).toBeCloseTo(1.503 * (26.98 / 27.98) ** 2, 2);
  // (b = 3.449 fm, and 1 fm/Å³ is 10 × 10⁻⁶ Å⁻²)
  expect(al.sld).toBeCloseTo(al.numberDensity * 3.449 * 10, 2);
  expect(al.atoms[0]?.msd).toBeGreaterThan(0);
  expect(al.braggThreshold).toBeCloseTo((2 * 4.04958) / Math.sqrt(3), 5);
  const [dyn] = al.dynamics;
  if (dyn?.dynamics.model !== 'vdos') throw new Error('No phonon spectrum');
  expect(dyn.dynamics.energy).toHaveLength(dyn.dynamics.density.length);
  expect(dyn.dynamics.energy.at(-1)).toBeCloseTo(0.0398, 3);
  expect(al.phases).toEqual([]);

  // Without planes listed, their number and the Bragg threshold are known:
  const none = core.materialInfo('Al_sg225.ncmat', { maxPlanes: 0 });
  expect(none.planes).toEqual({ total: al.planes?.total, first: [] });
  expect(none.braggThreshold).toBe(al.braggThreshold);
});

test('positions of the atoms in the unit cell', () => {
  const cfg = 'stdlib::Al2O3_sg167_Corundum.ncmat';
  const { atoms, structure } = core.materialInfo(cfg, options);
  expect(structure?.setting).toBe('167:h');
  // (in corundum, each kind has one site, whose positions the symmetry of
  // the space group relates)
  expect(atoms.map((a) => new Set(a.sites))).toEqual([
    new Set([0]),
    new Set([0]),
  ]);
  expect(atoms.map((a) => [a.label, a.count, a.positions?.length])).toEqual([
    ['O', 18, 18],
    ['Al', 12, 12],
  ]);
  // All different, and within the cell:
  const all = atoms.flatMap((a) => a.positions ?? []);
  expect(new Set(all.map((p) => p.join(' '))).size).toBe(30);
  for (const p of all)
    for (const x of p) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
});

test('positions in cells without symmetry to apply', () => {
  // (each site of TlBr has a single position)
  const { atoms } = core.materialInfo(
    'TlBr_sg221_ThaliumBromide.ncmat',
    options,
  );
  expect(atoms.map((a) => [a.label, a.positions])).toEqual(
    expect.arrayContaining([
      ['Tl', [[0, 0, 0]]],
      ['Br', [[0.5, 0.5, 0.5]]],
    ]),
  );
});

test('positions in cells without a space group', () => {
  core.registerData(
    'nosg.ncmat',
    [
      'NCMAT v7',
      '@CELL',
      '  cubic 4',
      '@ATOMPOSITIONS',
      '  Al 0 0 0',
      '  Al 0.5 0.5 0',
      '  Al 0.5 0 0.5',
      '  Al 0 0.5 0.5',
      '@DEBYETEMPERATURE',
      '  Al 400',
      '',
    ].join('\n'),
  );
  const info = core.materialInfo('nosg.ncmat', options);
  expect(info.structure?.spacegroup).toBeNull();
  const [al] = info.atoms;
  expect(info.atoms.length).toBe(1);
  // (each position a site of its own)
  expect(al?.sites).toEqual([0, 1, 2, 3]);
  expect(al?.positions?.map((p) => p.join(' ')).sort()).toEqual([
    '0 0 0',
    '0 0.5 0.5',
    '0.5 0 0.5',
    '0.5 0.5 0',
  ]);
});

// Everything read from NCrystal is there: no field went missing.
test(
  'results are complete',
  () => {
    const check = (x: unknown, path: string): void => {
      expect(x, path).not.toBeUndefined();
      if (typeof x === 'number' && !Number.isFinite(x))
        expect(x === Number.POSITIVE_INFINITY, path).toBe(true);
      else if (Array.isArray(x) || ArrayBuffer.isView(x))
        for (const [i, y] of Array.from(x as ArrayLike<unknown>).entries())
          check(y, `${path}[${i}]`);
      else if (x && typeof x === 'object')
        for (const [k, y] of Object.entries(x)) check(y, `${path}.${k}`);
    };
    for (const cfg of [
      'Al_sg225.ncmat',
      'LiquidHeavyWaterD2O_T293.6K.ncmat',
      'gasmix::He/2bar',
      'phases<0.8*Al_sg225.ncmat&0.2*Fe_sg229_Iron-alpha.ncmat>',
    ]) {
      check(core.materialInfo(cfg, options), cfg);
      check(core.process(cfg, 'scatter'), cfg);
      check(core.process(cfg, 'absorption'), cfg);
    }
    check(core.listMaterials(), 'list');
    check(core.browse('stdlib'), 'browse');
  },
  libraryTimeout,
);

test('information on other kinds of materials', () => {
  const d2o = core.materialInfo('LiquidHeavyWaterD2O_T293.6K.ncmat', options);
  expect(d2o.state).toBe('liquid');
  expect(d2o.structure).toBeNull();
  expect(d2o.planes).toBeNull();
  expect(d2o.braggThreshold).toBeNull();
  expect(d2o.composition.map((c) => c.label)).toEqual(['D', 'O']);
  expect(d2o.composition[0]?.fraction).toBeCloseTo(2 / 3, 10);
  expect(d2o.dynamics.map((d) => d.dynamics.model)).toEqual([
    'scatknl',
    'scatknl',
  ]);
  expect(d2o.dynamics.map((d) => d.label)).toEqual(['D', 'O']);
  expect(d2o.dynamics[0]?.fraction).toBeCloseTo(2 / 3, 10);
  expect(d2o.dynamics[1]?.fraction).toBeCloseTo(1 / 3, 10);

  const gas = core.materialInfo('gasmix::He/2bar', options);
  expect(gas.state).toBe('gas');
  expect(gas.dynamics).toMatchObject([{ dynamics: { model: 'freegas' } }]);

  const mix = core.materialInfo(
    'phases<0.8*Al_sg225.ncmat&0.2*Fe_sg229_Iron-alpha.ncmat>',
    options,
  );
  expect(mix.structure).toBeNull();
  expect(mix.dynamics).toEqual([]);
  expect(mix.composition.map((c) => c.label)).toEqual(['Al', 'Fe']);
  expect(mix.phases.map((p) => p.fraction)).toEqual([0.8, 0.2]);
  expect(mix.phases[1]?.info.structure?.spacegroup).toBe(229);
  expect(mix.phases[1]?.info.phases).toEqual([]);
  // Atoms are named as in the phases:
  const heavy = core.materialInfo(
    'phases<0.5*LiquidHeavyWaterD2O_T293.6K.ncmat&0.5*Al_sg225.ncmat>',
    options,
  );
  expect(heavy.composition.map((c) => c.label).sort()).toEqual([
    'Al',
    'D',
    'O',
  ]);

  // A Debye model of the phonons:
  core.registerData(
    'debye.ncmat',
    'NCMAT v4\n@CELL\n cubic 4.04958\n@SPACEGROUP\n 225\n' +
      '@ATOMPOSITIONS\n Al 0 0 0\n Al 0 1/2 1/2\n Al 1/2 0 1/2\n' +
      ' Al 1/2 1/2 0\n@DEBYETEMPERATURE\n Al 410.4\n',
  );
  expect(core.materialInfo('debye.ncmat', options).dynamics).toMatchObject([
    { dynamics: { model: 'vdosdebye', debyeTemp: 410.4 } },
  ]);

  expect(() => core.materialInfo('nosuchfile.ncmat', options)).toThrow(
    /nosuchfile/,
  );
});

// The harmonic entropy per atom (kB) of the Debye model at a temperature
// (K), by a midpoint sum over energies in units of the Debye energy.
function debyeEntropy(debyeTemp: number, t: number): number {
  const n = 20000;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n;
    const x = (u * debyeTemp) / t;
    sum += 3 * u * u * (x / Math.expm1(x) - Math.log(-Math.expm1(-x)));
  }
  return (3 * sum) / n;
}

test('thermal properties from phonon spectra', () => {
  const temps = [20, 100, 300];
  const [al, ...rest] = core.atomThermo('Al_sg225.ncmat', temps);
  if (!al) throw new Error('no atom');
  expect(rest).toEqual([]);
  expect([al.label, al.fraction]).toEqual(['Al', 1]);
  // (all grow with the temperature, heat capacities towards 3)
  for (const v of [al.msd, al.cv, al.entropy]) {
    expect(v).toHaveLength(3);
    expect(v[0]).toBeGreaterThan(0);
    expect(v[2]).toBeGreaterThan(v[1] as number);
  }
  expect(al.cv[2]).toBeGreaterThan(2.6);
  expect(al.cv[2]).toBeLessThan(3);
  // (Al: about 28.3 J/(K mol) at 298 K, i.e. 3.4 kB per atom)
  expect(al.entropy[2]).toBeGreaterThan(3.2);
  expect(al.entropy[2]).toBeLessThan(3.6);
  // The same from the phonon spectrum given as arrays:
  const [v] = core.atomVDOS('Al_sg225.ncmat');
  if (!v) throw new Error('no VDOS');
  const given = core.vdosThermo(v.energy, v.density, al.mass, temps);
  for (const key of ['msd', 'cv', 'entropy'] as const)
    given[key].forEach((g, i) => {
      expect(g).toBeCloseTo(al[key][i] as number, 3);
    });
});

test('Debye temperatures of heat capacities and entropies', () => {
  // (the Debye model with 338 K gives 1.8 kB at 100 K)
  expect(core.debyeTempFromCv(100, 1.8)).toBeCloseTo(338.06, 1);
  for (const [td, t] of [
    [400, 50],
    [400, 300],
    [100, 1000],
  ] as const)
    expect(core.debyeTempFromEntropy(t, debyeEntropy(td, t))).toBeCloseTo(
      td,
      2,
    );
  expect(() => core.debyeTempFromEntropy(300, 0)).toThrow(/BadInput|entropy/i);
});

test('neutron-weighted VDOS', () => {
  const energies = Array.from({ length: 241 }, (_, i) => 0.0005 * i);
  const area = (y: number[]) =>
    y.slice(1).reduce((a, v, i) => a + 0.25e-3 * (v + (y[i] as number)), 0);
  const al = 'stdlib::Al_sg225.ncmat';
  const al2o3 = 'stdlib::Al2O3_sg167_Corundum.ncmat';
  const plain = core.gdos(al, energies, 'total', [0, 0], [0, 0]);
  expect(plain).toHaveLength(energies.length);
  expect(area(plain)).toBeCloseTo(1, 10);
  expect(plain[0] as number).toBe(0);
  // (one kind of atom: neither weights nor a constant Q change the shape)
  const same = core.gdos(al, energies, 'incoherent', [0, 0], [5, 0]);
  same.forEach((v, i) => {
    expect(v).toBeCloseTo(plain[i] as number, 8);
  });
  // (Q growing with E lowers the curve at high E)
  const dw = core.gdos(al, energies, 'total', [0, 0], [0, 100]);
  expect((dw[70] as number) / (dw[20] as number)).toBeLessThan(
    (plain[70] as number) / (plain[20] as number),
  );
  // (weights matter with two kinds of atoms)
  const tot = core.gdos(al2o3, energies, 'total', [0, 0], [0, 0]);
  const inc = core.gdos(al2o3, energies, 'incoherent', [0, 0], [0, 0]);
  expect(
    Math.abs((tot[60] as number) / (inc[60] as number) - 1),
  ).toBeGreaterThan(0.1);
  // (broadening smooths the curve, keeping its area)
  const wide = core.gdos(al2o3, energies, 'total', [0.004, 0.05], [0, 0]);
  expect(area(wide)).toBeCloseTo(1, 10);
  const peak = (y: number[]) => Math.max(...y);
  expect(peak(wide)).toBeLessThan(peak(tot));
  expect(() =>
    core.gdos('stdlib::He_Gas_STP.ncmat', energies, 'total', [0, 0], [0, 0]),
  ).toThrow(/BadInput|VDOS/);
});

test('elements', () => {
  const elements = core.elements();
  expect(elements).toHaveLength(118);
  expect(elements[0]).toBe('H');
  expect(elements.indexOf('Al') + 1).toBe(13);
  expect(elements.indexOf('Po') + 1).toBe(84); // (no data in NCrystal)
  expect(elements.at(-1)).toBe('Og');
});

test('file extensions', () => {
  expect(core.fileExtensions()).toEqual(
    expect.arrayContaining(['ncmat', 'cif', 'laz', 'lau']),
  );
});

test('parameters of cfg-strings', () => {
  const doc = core.cfgParams();
  expect(doc.groups[0]?.title).toBe('Base parameters');
  const params = doc.groups.flatMap((g) => g.params);
  const find = (name: string) => params.find((p) => p.name === name);
  expect(find('temp')).toMatchObject({
    type: 'floating point number',
    units: 'K [default], C, F',
    defaultValue: '-1',
  });
  expect(find('temp')?.description).toMatch(/^Temperature of material/);
  expect(find('coh_elas')).toMatchObject({
    type: 'boolean',
    units: null,
    defaultValue: '1',
  });
  expect(find('inelas')?.defaultValue).toBe('auto');
  expect(find('bragg')).toMatchObject({ type: 'pseudo', defaultValue: null });
  expect(find('density')?.type).toBe('special');
  expect(find('lux')?.type).toBe('pseudo');
  const lux = doc.luxury;
  expect(lux.params).toEqual(['elaslux', 'vdoslux', 'knllux']);
  expect(lux.defaultLevel).toBe(3);
  expect(lux.levels.map((l) => l.level)).toEqual([0, 1, 2, 3, 4, 5, 6]);
  expect(lux.levels.map((l) => l.forGeneralUse)).toEqual([
    false,
    true,
    true,
    true,
    true,
    true,
    false,
  ]);
  for (const l of lux.levels) {
    expect(l.precision).toMatch(/^[A-Z]/);
    expect(l.cost).toMatch(/^[A-Z]/);
  }
  for (const text of [lux.intro, lux.generalRemark, lux.referenceSentence])
    expect(text.length).toBeGreaterThan(10);
});

test('cfg-strings in standard form', () => {
  const norm = (cfg: string) => core.normaliseCfg(cfg);
  expect(norm(' Al_sg225.ncmat ; temp = 20C;bragg=0')).toBe(
    'Al_sg225.ncmat;coh_elas=0;temp=293.15',
  );
  // The last value of a parameter is used, also if it is the default:
  expect(norm('Al_sg225.ncmat;temp=100K;temp=200K')).toBe(
    'Al_sg225.ncmat;temp=200',
  );
  expect(norm('Al_sg225.ncmat;vdoslux=5;vdoslux=3')).toBe(
    'Al_sg225.ncmat;vdoslux=3',
  );
  // Parameters after several phases apply to all of them:
  expect(norm('phases<0.5*Al_sg225.ncmat&0.5*Be_sg194.ncmat>;temp=300K')).toBe(
    'phases<0.5*Al_sg225.ncmat&0.5*Be_sg194.ncmat>;temp=300',
  );
  expect(norm('Al_sg225.ncmat;density=2.0gcm3;temp=300K')).toBe(
    'Al_sg225.ncmat;temp=300;density=2gcm3',
  );
  expect(() => norm('Al_sg225.ncmat;temp=abc')).toThrow(/temp/);
});

test('cfg-strings decoded', () => {
  const unset = { type: 'scalefactor', value: 1 };
  const al = {
    dataName: 'Al_sg225.ncmat',
    textDataName: 'Al_sg225.ncmat',
    textDataType: 'ncmat',
    textDataUid: expect.any(String),
    params: {},
    phases: [],
    phaseChoices: [],
    density: unset,
    // (all parameters taking a luxury level have the same)
    lux: 3,
  };
  expect(core.decodeCfg('Al_sg225.ncmat')).toEqual(al);
  expect(core.decodeCfg('Al_sg225.ncmat;lux=5').lux).toBe(5);
  expect(core.decodeCfg('Al_sg225.ncmat;lux=5;vdoslux=2').lux).toBeNull();
  // (for several phases, that of each)
  const phases = core.decodeCfg(
    'phases<0.5*Al_sg225.ncmat;lux=1&0.5*Cu_sg225.ncmat>;knllux=2',
  );
  expect(phases.lux).toBeNull();
  expect(phases.phases.map((p) => p.cfg.lux)).toEqual([null, null]);
  expect(
    core
      .decodeCfg('phases<0.5*Al_sg225.ncmat;lux=1&0.5*Cu_sg225.ncmat>')
      .phases.map((p) => p.cfg.lux),
  ).toEqual([1, 3]);
  // The same data has the same id:
  const uid = (cfg: string) => core.decodeCfg(cfg).textDataUid;
  expect(uid('stdlib::Al_sg225.ncmat;temp=20')).toBe(uid('Al_sg225.ncmat'));
  expect(uid('Cu_sg225.ncmat')).not.toBe(uid('Al_sg225.ncmat'));

  // Values in the default units, in the order of NCrystal, the last one
  // given if set more than once; pseudo-parameters set others:
  const cfg =
    ' stdlib::Al_sg225.ncmat ; temp=20C;bragg=0;mos=1deg;inelas=0;' +
    'dir1=@crys_hkl:1,1,1@lab:0,0,1;dir2=@crys:0,0,1@lab:1,0,0;' +
    'lcaxis=0,0,1;rot=0,1,0:0.5;dcutoffup=inf;vdoslux=5;vdoslux=2;' +
    'density=2gcm3;phasechoice=0';
  const decoded = core.decodeCfg(cfg);
  expect(decoded).toEqual({
    ...al,
    dataName: 'stdlib::Al_sg225.ncmat',
    params: {
      coh_elas: false,
      dcutoffup: Infinity,
      dir1: { basis: 'hkl', crystal: [1, 1, 1], lab: [0, 0, 1] },
      dir2: { basis: 'cartesian', crystal: [0, 0, 1], lab: [1, 0, 0] },
      inelas: '0',
      lcaxis: { form: 'cartesian', axis: [0, 0, 1] },
      mos: expect.closeTo(Math.PI / 180, 15),
      rot: { axis: [0, 1, 0], angle: 0.5 },
      temp: expect.closeTo(293.15, 10),
      vdoslux: 2,
    },
    phaseChoices: [0],
    density: { type: 'density_gcm3', value: 2 },
    lux: null,
  });
  expect(Object.keys(decoded.params)).toEqual([
    'coh_elas',
    'dcutoffup',
    'dir1',
    'dir2',
    'inelas',
    'lcaxis',
    'mos',
    'rot',
    'temp',
    'vdoslux',
  ]);
  expect(
    core.decodeCfg('Al_sg225.ncmat;lcaxis=@crys_hkl:0,0,1;density=0.5x').params,
  ).toEqual({ lcaxis: { form: 'hkl', axis: [0, 0, 1] } });
  expect(
    core.decodeCfg('Al_sg225.ncmat;density=0.05perAa3;cif.block=x').density,
  ).toEqual({ type: 'numberdensity_perAa3', value: 0.05 });

  // Several phases: parameters after them are given to each phase (taking
  // the place of their own), but density and phasechoice:
  expect(
    core.decodeCfg(
      'phases<0.7*Al_sg225.ncmat;temp=20;vdoslux=1&0.3*stdlib::Cu_sg225.ncmat>;' +
        'temp=100K;density=0.9x;phasechoice=1',
    ),
  ).toEqual({
    dataName: '',
    textDataName: '',
    textDataType: '',
    textDataUid: '',
    params: {},
    phases: [
      {
        fraction: 0.7,
        cfg: { ...al, params: { temp: 100, vdoslux: 1 }, lux: null },
      },
      {
        fraction: 0.3,
        cfg: {
          ...al,
          dataName: 'stdlib::Cu_sg225.ncmat',
          textDataName: 'Cu_sg225.ncmat',
          params: { temp: 100 },
        },
      },
    ],
    phaseChoices: [1],
    density: { type: 'scalefactor', value: 0.9 },
    lux: null,
  });

  // Composed materials, whose data NCrystal makes:
  const gas = core.decodeCfg('freegas::Ar/1.5kgm3;temp=250K');
  expect(gas).toEqual({
    ...al,
    dataName: 'freegas::Ar/1.5kgm3',
    textDataName: 'Ar/1.5kgm3',
    params: { temp: 250 },
  });
  const air = core.decodeCfg('gasmix::air/2bar;density=0.5x');
  expect(air).toMatchObject({
    dataName: 'gasmix::air/2bar',
    textDataType: 'ncmat',
    params: {},
    density: { type: 'scalefactor', value: 0.5 },
  });
  expect(air.textDataName).toMatch(/^0\.78\d*xN2\+0\.209\d*xO2\+.*\/2bar$/);
  expect(core.decodeCfg('solid::Al/2.7gcm3').textDataName).toBe('Al/2.7gcm3');

  expect(() => core.decodeCfg('Al_sg225.ncmat;temp=abc')).toThrow(/temp/);
  expect(() => core.decodeCfg('nosuchfile.ncmat')).toThrow(/nosuchfile/);
});

test('cfg-strings tokenised', () => {
  // (without loading the data, values as written, the last of repeated
  // parameters)
  expect(
    core.tokeniseCfg('nosuch.ncmat; temp = 20C ;bragg=0;temp=30;nosuch=1'),
  ).toEqual({
    dataName: 'nosuch.ncmat',
    params: [
      ['bragg', '0'],
      ['temp', '30'],
      ['nosuch', '1'],
    ],
    phases: [],
  });
  expect(
    core.tokeniseCfg(
      'phases<0.7*Al_sg225.ncmat;temp=20&0.3*plugins::X/y.ncmat>;density=2gcm3',
    ),
  ).toEqual({
    dataName: '',
    params: [['density', '2gcm3']],
    phases: [
      { fraction: '0.7', dataName: 'Al_sg225.ncmat', params: [['temp', '20']] },
      { fraction: '0.3', dataName: 'plugins::X/y.ncmat', params: [] },
    ],
  });
});

test('identity of materials', () => {
  // (the same when NCrystal makes the same material object for both)
  const same = (a: string, b: string) =>
    core.materialId(a) === core.materialId(b);
  const al = 'stdlib::Al_sg225.ncmat';
  expect(same(al, ` ${al} `)).toBe(true);
  expect(same(`${al};temp=20C`, `${al};temp=293.15`)).toBe(true);
  expect(same(`${al};bragg=0`, `${al};coh_elas=0`)).toBe(true);
  expect(same(al, `${al};temp=20C`)).toBe(false);
  expect(same(al, 'stdlib::Cu_sg225.ncmat')).toBe(false);
  const phases = `phases<0.5*${al}&0.5*stdlib::Cu_sg225.ncmat>`;
  expect(same(phases, phases.replace('0.5*', '0.50*'))).toBe(true);
  expect(same(phases, `${phases};temp=300`)).toBe(false);
  // (a file of the user's in place of the library's is other data)
  core.registerData('own.ncmat', core.dataText(al));
  expect(same(al, 'own.ncmat')).toBe(false);
});

test('warnings of materials', () => {
  // (an atom slightly off its symmetric position)
  const ncmat = (dev: string) =>
    'NCMAT v7\n@CELL\n  cubic 4.05\n@SPACEGROUP\n  225\n@ATOMPOSITIONS\n' +
    `  Al 0 0 0\n  Al 0 0.5 0.5\n  Al 0.5 0 0.5\n  Al 0.5 0.5 ${dev}\n` +
    '@DEBYETEMPERATURE\n  Al 410\n';
  core.registerData('warnA.ncmat', ncmat('0.001'));
  core.registerData('warnB.ncmat', ncmat('0.002'));
  const deviations = (cfgstr: string) =>
    core.warnings(cfgstr).map((w) => w.match(/same type: (\S+)/)?.[1] ?? w);
  expect(core.warnings('stdlib::Al_sg225.ncmat')).toEqual([]);
  expect(deviations('warnA.ncmat')).toEqual(['0.002']);
  // (also when the material was made before)
  expect(deviations('warnA.ncmat')).toEqual(['0.002']);
  expect(deviations('warnA.ncmat;temp=200')).toEqual(['0.002']);
  expect(deviations('phases<0.5*warnA.ncmat&0.5*warnB.ncmat>')).toEqual([
    '0.002',
    '0.004',
  ]);
});

test('MiniMC simulation', () => {
  const run = () =>
    core.miniMC('Al_sg225.ncmat', '1.8Aa pencil on 1cm sphere 1e4 times', [
      'theta',
      'de',
    ]);
  const res = run();
  expect(res.geometry).toBe('sphere with radius 5mm');
  expect(res.energy).toBe('1.8Aa');
  expect(res.geomcfg).toBe('sphere;r=0.005');
  expect(res.srccfg).toContain('wl=1.8');
  expect(res.sent).toBe(1e4);
  // Some neutrons are absorbed:
  expect(res.leaving / res.sent).toBeGreaterThan(0.95);
  expect(res.leaving / res.sent).toBeLessThan(1);

  expect(res.tallies.map((t) => t.name)).toEqual(['theta', 'de']);
  const theta = res.tallies[0];
  expect(theta).toMatchObject({
    description: 'scattering angle',
    unit: 'degree',
  });
  expect(theta?.total).toMatchObject({ xmin: 0, xmax: 180 });
  expect(theta?.filled?.[0]).toBe(0);
  expect(theta?.filled?.[1]).toBeGreaterThan(90);
  // The parts add up to the total, in which most neutrons were not
  // scattered (and thus are in the first bin):
  const sum = (v: number[]) => v.reduce((a, b) => a + b, 0);
  const parts = theta?.parts ?? [];
  expect(parts.map((p) => p.name)).toContain('SINGLESCAT_ELAS');
  expect(sum(parts.map((p) => p.sum))).toBeCloseTo(res.leaving, 6);
  expect(sum(theta?.total.content ?? [])).toBeCloseTo(res.leaving, 6);
  // (with the statistical errors of the bins)
  expect(theta?.total.errors).toHaveLength(theta?.total.content.length ?? -1);
  expect(theta?.total.errors?.[0]).toBeGreaterThan(0);
  const noscat = parts.find((p) => p.name === 'NOSCAT');
  expect(noscat?.hist.content[0]).toBeCloseTo(noscat?.sum ?? 0, 6);
  expect((noscat?.sum ?? 0) / res.sent).toBeGreaterThan(0.8);

  // The same simulation gives the same result:
  expect(run()).toEqual(res);
  // The scenario can be left to NCrystal:
  expect(core.miniMC('Al_sg225.ncmat', '1e3 times', []).geometry).toMatch(
    /^sphere with radius/,
  );
  expect(() => core.miniMC('Al_sg225.ncmat', 'nonsense', ['theta'])).toThrow(
    /scenario|nonsense/i,
  );
  expect(() => core.miniMC('Al_sg225.ncmat', '', ['nosuch'])).toThrow(/nosuch/);
});

test('errors', () => {
  const ekin = Float64Array.of(1);
  expect(() => core.crossSections('nosuchfile.ncmat', ekin)).toThrow(
    /nosuchfile\.ncmat/,
  );
  expect(() => core.dump('Al_sg225.ncmat;nosuchpar=1', 0)).toThrow(/nosuchpar/);
  // Still usable after errors:
  expect(core.dump('Al_sg225.ncmat', 0)).toContain(
    'Composition (by mole): 100% Al',
  );
});

test('text of data files', () => {
  const text = core.dataText('stdlib::Al_sg225.ncmat');
  expect(text).toMatch(/^NCMAT v\d+\n/);
  expect(text).toContain('\n@CELL\n');
  // Also for data which NCrystal makes up from the name:
  expect(core.dataText('solid::Al/2.7gcm3')).toContain('@DENSITY');
  expect(() => core.dataText('nosuchfile.ncmat')).toThrow(/nosuchfile/);
});

test('planes of a family', () => {
  const cfg = 'stdlib::Al_sg225.ncmat';
  const info = core.materialInfo(cfg, { maxPlanes: 4 });
  info.planes?.first.forEach((family, i) => {
    const members = core.planeIndices(cfg, i);
    // One of each pair of opposite planes:
    expect(members).toHaveLength(family.multiplicity / 2);
    const sorted = (hkl: number[]) => hkl.map(Math.abs).sort((a, b) => b - a);
    for (const hkl of members) expect(sorted(hkl)).toEqual(sorted(family.hkl));
    expect(new Set(members.map(String)).size).toBe(members.length);
  });
  expect(core.planeIndices(cfg, 100000)).toEqual([]);
});

test('scattering kernel', () => {
  const kernel = core.kernel('stdlib::Al_sg225.ncmat;temp=250K', 0);
  const { alpha, beta, sab } = kernel;
  expect(kernel.temperature).toBe(250);
  expect(alpha.length).toBeGreaterThan(10);
  expect(beta.length).toBeGreaterThan(10);
  expect(sab).toHaveLength(alpha.length * beta.length);
  expect(alpha.every((a, i) => i === 0 || a > (alpha[i - 1] ?? 0))).toBe(true);
  expect(beta.every((b, i) => i === 0 || b > (beta[i - 1] ?? 0))).toBe(true);
  expect(beta[0]).toBeLessThan(0);
  expect(sab.every((s) => s >= 0)).toBe(true);
  expect(sab.some((s) => s > 0)).toBe(true);
  // The grid depends on the vdoslux parameter:
  const coarse = core.kernel('stdlib::Al_sg225.ncmat;vdoslux=1', 0);
  expect(coarse.alpha.length).toBeLessThan(alpha.length);
  // Also for a phase of a material, with parameters set for it or for all:
  const phases = 'phases<0.5*Al_sg225.ncmat;vdoslux=1&0.5*Be_sg194.ncmat>';
  const al = core.kernel(`${phases};phasechoice=0`, 0);
  expect(al.alpha).toHaveLength(coarse.alpha.length);
  const be = core.kernel(`${phases};phasechoice=1`, 0);
  expect(be.alpha).toHaveLength(alpha.length);
  expect(() => core.kernel(phases, 0)).toThrow(/multi-phase/);
  // Oxygen in water is modelled as a free gas, without a kernel:
  const water = 'stdlib::LiquidWaterH2O_T293.6K.ncmat';
  expect(core.kernel(water, 0).temperature).toBeCloseTo(293.6);
  expect(() => core.kernel(water, 1)).toThrow(/has no kernel/);
  expect(() => core.kernel(water, 7)).toThrow(/Invalid dynamic info index/);
});

test('data files can be registered', () => {
  const text = core.dataText('stdlib::Al_sg225.ncmat');
  expect(() => core.dataText('mine.ncmat')).toThrow(/mine/);
  core.registerData('mine.ncmat', text);
  expect(core.dataText('mine.ncmat')).toBe(text);
  const options = { maxPlanes: 1 };
  expect(core.materialInfo('mine.ncmat', options).structure?.a).toBeCloseTo(
    4.04958,
  );
  // A file of the same name takes its place:
  core.registerData('mine.ncmat', text.replace(/cubic\s+[\d.]+/, 'cubic 5'));
  expect(core.materialInfo('mine.ncmat', options).structure?.a).toBe(5);
  // But not of those of the standard library:
  expect(() => core.registerData('Al_sg225.ncmat', text)).toThrow(
    /rename yours/,
  );
});

test('sampled scatterings', () => {
  const cfg = 'stdlib::Al_sg225.ncmat;elas=0';
  const { ekinFinal, mu } = core.sampleScatterings(cfg, 0.0253, 1000);
  expect(ekinFinal.length).toBe(1000);
  expect(mu.length).toBe(1000);
  expect(Math.min(...mu)).toBeGreaterThanOrEqual(-1);
  expect(Math.max(...mu)).toBeLessThanOrEqual(1);
  expect(Math.min(...ekinFinal)).toBeGreaterThan(0);
  // (inelastic only, so the energy changes)
  expect(ekinFinal.every((e) => e !== 0.0253)).toBe(true);
  // The same each time:
  expect(core.sampleScatterings(cfg, 0.0253, 1000).mu).toEqual(mu);
  expect(() => core.sampleScatterings('nosuch.ncmat', 0.0253, 10)).toThrow();
});

test('errors show forbidden characters', () => {
  expect(() => core.decodeCfg('Al_sg225.ncmat;temp=20°C')).toThrow(
    /Forbidden character "°" \(U\+00B0\).*temp=20°C$/,
  );
});
