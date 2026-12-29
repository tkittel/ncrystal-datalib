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

import { beforeAll, expect, test } from 'vitest';
import type { Dataset, ValidationCurve, VDOSData } from '../data/validation';
import type { Core } from '../engine/core';
import { testCore } from '../engine/testcore';
import {
  checkVDOSOf,
  curves,
  debyeTemp,
  madeOfData,
  oldCurves,
  type SitePlot,
  swappedCurves,
  temperatureGrid,
  vdosCurves,
} from './validationcurves';
import { areaBetween } from './validationplot';

let core: Core;

beforeAll(async () => {
  core = await testCore({ print: () => {}, printErr: () => {} });
});

const al = 'stdlib::Al_sg225.ncmat';
const corundum = 'stdlib::Al2O3_sg167_Corundum.ncmat';

// Measured data (made up for the tests) of a plot.
const dataset = (
  element: string | null,
  x: number[],
  y: number[],
  y_err: number[] | null = null,
): Dataset => ({
  label: 'A.Author (2000)',
  target: null,
  calculated: null,
  line: false,
  line_reason: '',
  vdos_of: null,
  branch_reason: '',
  note: '',
  quantity: 'total_xs',
  divide_by: 1,
  element,
  gamma: null,
  gamma_reference: '',
  gamma_reason: '',
  extra: false,
  source: {} as Dataset['source'],
  series: [
    {
      temperature: null,
      direction: null,
      branch: null,
      method: null,
      site: null,
      position: null,
      component: null,
      gdos: null,
      extra: false,
      x,
      y,
      y_err,
    },
  ],
});

const plot = (
  kind: SitePlot['kind'],
  cfgs: string[],
  datasets: Dataset[] = [],
): SitePlot => ({
  kind,
  title: '',
  cfgs,
  extra_cfgs: [],
  comment: '',
  xmin: ['heat_capacity', 'entropy', 'msd', 'uij'].includes(kind) ? 10 : null,
  xmax: ['heat_capacity', 'entropy', 'msd', 'uij'].includes(kind) ? 400 : null,
  ymin: null,
  ymax: null,
  datasets,
  from_vdos: [],
  no_data_reason: '',
  directions: [],
  direction_vectors: {},
});

test('apparent Debye temperatures, where meaningful', () => {
  // (the Debye model with 338 K gives 1.8 kB at 100 K)
  const cv = 'heat_capacity';
  expect(debyeTemp(core, cv, 100, 1.8)).toBeCloseTo(338.06, 1);
  // Near the classical limit only without the check of sensitivity, and
  // never beyond it:
  expect(debyeTemp(core, cv, 400, 2.9)).toBeNull();
  expect(debyeTemp(core, cv, 400, 2.9, false)).toBeGreaterThan(0);
  expect(debyeTemp(core, cv, 400, 3.1, false)).toBeNull();
  expect(debyeTemp(core, cv, 400, 0, false)).toBeNull();
  // Entropies: those above 0, and not far above the Debye temperature
  // (where it changes by about a third of the entropy per relative change
  // of the entropy):
  const s = 'entropy';
  const td = debyeTemp(core, s, 300, 3.4);
  expect(td).toBeGreaterThan(300);
  expect(td).toBeLessThan(500);
  expect(debyeTemp(core, s, 300, 10)).toBeNull();
  expect(debyeTemp(core, s, 300, 10, false)).toBeGreaterThan(0);
  expect(debyeTemp(core, s, 300, 0, false)).toBeNull();
  expect(debyeTemp(core, s, 300, -1, false)).toBeNull();
});

test('heat capacity curves, with Debye temperatures of the data', () => {
  const p = plot(
    'heat_capacity',
    [al],
    [dataset(null, [50, 100, 390], [0.5, 1.5, 2.95], [0.05, 0.05, 0.05])],
  );
  const [c, ...rest] = curves(core, p, al);
  expect(rest).toEqual([]);
  expect(c?.element).toBeNull();
  expect(c?.x[0]).toBe(10);
  expect(c?.x.at(-1)).toBe(400);
  const at = (t: number) => c?.y[c.x.findIndex((x) => x >= t)] ?? 0;
  expect(at(300)).toBeGreaterThan(2.6);
  expect(at(300)).toBeLessThan(2.9);
  // (Debye temperatures only up to about half of themselves)
  expect(c?.debye?.[0]).toBeGreaterThan(0);
  expect(c?.debye?.at(-1)).toBeNull();
  const made = madeOfData(core, 'Al_sg225.ncmat', p, [c as never])[0]?.[0];
  const d = made?.debye;
  expect(d?.y[0]).toBeGreaterThan(0);
  expect(d?.low[0]).toBeLessThan(d?.y[0] as number);
  expect(d?.high[0]).toBeGreaterThan(d?.y[0] as number);
  expect(d?.y[2]).toBeNull();
}, 30000);

test('entropy curves, with Debye temperatures of the data', () => {
  const p = plot('entropy', [al], [dataset(null, [298.15], [3.4], [0.1])]);
  const [c, ...rest] = curves(core, p, al);
  expect(rest).toEqual([]);
  expect(c?.element).toBeNull();
  const at = (t: number) => c?.y[c.x.findIndex((x) => x >= t)] ?? 0;
  expect(at(300)).toBeGreaterThan(3.2);
  expect(at(300)).toBeLessThan(3.6);
  // (of the same atoms as the heat capacity, with Debye temperatures all
  // the way)
  const [h] = curves(core, plot('heat_capacity', [al]), al);
  expect(c?.x).toEqual(h?.x);
  expect(c?.debye?.every((d) => d !== null && d > 0)).toBe(true);
  const made = madeOfData(core, 'Al_sg225.ncmat', p, [c as never])[0]?.[0];
  const d = made?.debye;
  expect(d?.y[0]).toBeGreaterThan(300);
  expect(d?.low[0]).toBeLessThan(d?.y[0] as number);
  expect(d?.high[0]).toBeGreaterThan(d?.y[0] as number);
}, 30000);

test('curves for each kind of atom', () => {
  const made = curves(core, plot('msd', [corundum]), corundum);
  expect(made.map((c) => c.element)).toEqual(['O', 'Al']);
  // (displacements grow with the temperature)
  for (const c of made)
    expect(c.y.at(-1) as number).toBeGreaterThan(c.y[0] as number);
  const p = plot('msd', [corundum], [dataset('Fe', [100], [0.01])]);
  expect(() => madeOfData(core, 'X', p, made)).toThrow(
    /data of Fe, which is not in/,
  );
}, 30000);

test('densities of states, with measured ones scaled to them', () => {
  const [c] = curves(core, plot('vdos', [al]), al);
  if (!c) throw new Error('no curve');
  expect(c.element).toBe('Al');
  expect(areaBetween(c.x, c.y, -Infinity, Infinity)).toBeCloseTo(1, 6);
  // (from zero, as the square of the energy below the first tabulated
  // point, at the start of the tabulated density)
  const n = c.tabulated ?? 0;
  expect(n).toBeGreaterThan(10);
  expect([c.x[0], c.y[0]]).toEqual([0, 0]);
  const [e0, d0] = [c.x[n] as number, c.y[n] as number];
  expect(e0).toBeCloseTo(4.85, 1);
  const [e, d] = [c.x[n >> 1] as number, c.y[n >> 1] as number];
  expect(d / d0).toBeCloseTo((e / e0) ** 2, 4);
  // (twice the curve, between 10 and 30 meV)
  const x = [10, 15, 20, 25, 30];
  const y = x.map((e) => {
    const i = c.x.findIndex((v) => v >= e);
    return 2 * (c.y[i] as number);
  });
  const p = plot('vdos', [al], [dataset('Al', x, y)]);
  const made = madeOfData(core, 'Al_sg225.ncmat', p, [c])[0]?.[0];
  expect(made?.scale).toBeGreaterThan(0.4);
  expect(made?.scale).toBeLessThan(0.6);
});

test('neutron-weighted densities of states, with the parameters of the data', () => {
  const g = {
    xs: 'total' as const,
    fwhm: [2, 0.02] as [number, number],
    q: [3, 0.05] as [number, number],
  };
  const x = Array.from({ length: 40 }, (_, i) => 5 + 2 * i);
  const weighted = (gdos: typeof g, y: number[]): Dataset => {
    const d = dataset(null, x, y);
    return { ...d, series: d.series.map((s) => ({ ...s, gdos })) };
  };
  const flat = x.map(() => 1);
  const p = plot('vdos', [corundum], [weighted(g, flat), weighted(g, flat)]);
  const made = curves(core, p, corundum);
  // (one curve, of all atoms)
  expect(made.map((c) => c.element)).toEqual([
    'GDOS (total, FWHM 2 + 0.02E meV, Q 3 + 0.05E Å⁻¹)',
  ]);
  const [c] = made;
  if (!c) throw new Error('no curve');
  expect(areaBetween(c.x, c.y, -Infinity, Infinity)).toBeCloseTo(1, 4);
  // (down to nearly nothing at the end, and as NCrystal gives it, in its
  // units)
  expect(c.y.at(-1)).toBeLessThan(0.01 * Math.max(...c.y));
  const ratio = core
    .gdos(corundum, [0.03, 0.06], 'total', [0.002, 0.02], [3, 50])
    .reduce((a, b) => b / a);
  const at = (e: number) => areaBetween(c.x, c.y, e - 0.01, e + 0.01) / 0.02;
  expect(at(60) / at(30)).toBeCloseTo(ratio, 2);
  // Data is scaled to the area of its curve:
  const half = plot(
    'vdos',
    [corundum],
    [
      weighted(
        g,
        x.map((e) => 0.5 * at(e)),
      ),
    ],
  );
  expect(
    madeOfData(core, 'X', half, curves(core, half, corundum))[0]?.[0]?.scale,
  ).toBeCloseTo(2, 1);
  // With data of a kind of atom also the curves of each:
  const both = plot(
    'vdos',
    [corundum],
    [dataset('Al', x, flat), weighted(g, flat)],
  );
  expect(curves(core, both, corundum).map((c) => c.element)).toEqual([
    'O',
    'Al',
    made[0]?.element,
  ]);
});

test('failures of NCrystal are errors', () => {
  expect(() =>
    curves(core, plot('heat_capacity', ['gasmix::He']), 'gasmix::He'),
  ).toThrow(/NCrystal fails for "gasmix::He": .*no VDOS/);
});

test('old curves go with the curves of their kind of atom', () => {
  const text = core.dataText(corundum);
  core.registerData('old/Al2O3_sg167_Corundum.ncmat', text);
  const p = plot('msd', [corundum]);
  const made = curves(core, p, corundum);
  const old = oldCurves(
    core,
    'Al2O3_sg167_Corundum.ncmat',
    p,
    [corundum],
    made,
  );
  expect(old.map((c) => c?.element)).toEqual(['O', 'Al']);
  expect(old[0]?.y).toEqual(made[0]?.y);
}, 30000);

test('curves from phonon spectra given as data', () => {
  // (that of the data file, in meV, gives the same curves)
  const [a] = core.atomVDOS(al);
  if (!a) throw new Error('no VDOS');
  const part: VDOSData = {
    element: 'Al',
    label: 'A.Author (2000)',
    calculated: 'calculated',
    source: {} as VDOSData['source'],
    x: a.energy.map((e) => 1000 * e),
    y: a.density,
  };
  const set = { extra: false, parts: [part] };
  for (const kind of ['msd', 'heat_capacity', 'entropy'] as const) {
    const p = plot(kind, [al]);
    const [c, ...rest] = vdosCurves(core, 'Al_sg225.ncmat', p, set);
    const [own] = curves(core, p, al);
    expect(rest).toEqual([]);
    expect(c?.cfg).toBe('');
    expect(c?.element).toBe(kind === 'msd' ? 'Al' : null);
    expect(c?.x).toEqual(own?.x);
    c?.y.forEach((y, i) => {
      expect(y).toBeCloseTo(own?.y[i] as number, 3);
    });
  }
  // A heat capacity needs those of all atoms, of the material:
  const p = plot('heat_capacity', [corundum]);
  const ofAl = { extra: false, parts: [part] };
  expect(() => vdosCurves(core, 'X', p, ofAl)).toThrow(
    /X: no phonon spectrum of O with those of A.Author/,
  );
  const ofFe = { extra: false, parts: [{ ...part, element: 'Fe' }] };
  expect(() => vdosCurves(core, 'X', p, ofFe)).toThrow(
    /X: phonon spectrum of Fe, which it has not/,
  );
  const bad = { extra: false, parts: [{ ...part, x: [-1, 2], y: [1, 1] }] };
  expect(() => vdosCurves(core, 'X', plot('msd', [al]), bad)).toThrow(
    /X: NCrystal fails for the phonon spectrum of A.Author/,
  );
}, 90000);

test('curves of other data files, for those of the material', () => {
  core.registerData('datafiles/Al_other.ncmat', core.dataText(al));
  const other = 'stdlib::Si_sg227.ncmat';
  const p = plot('total_xs', [al, other]);
  const made = [...curves(core, p, al), ...curves(core, p, other)];
  const [ofAl, ofSi] = swappedCurves(
    core,
    'Al_sg225.ncmat',
    p,
    [al, other],
    made,
    'datafiles/Al_other.ncmat',
  );
  expect(ofAl?.y).toEqual(made[0]?.y);
  expect(ofAl?.cfg).toBe('datafiles/Al_other.ncmat');
  expect(ofSi).toBeNull();
}, 30000);

const mgf2 = 'MgF2_sg136_MagnesiumFlouride.ncmat';

// Series of anisotropic displacements (made up) of a site and component.
const uijData = (site: string, component: string): Dataset => {
  const d = dataset(null, [10, 300], [0.004, 0.008]);
  return {
    ...d,
    quantity: 'uij',
    series: d.series.map((s) => ({ ...s, site, component })),
  };
};

test('anisotropic displacements of sites', () => {
  // (MgF2 with uij added: U11 = U22, U33 and U12 for both sites)
  const text = core
    .dataText(`stdlib::${mgf2}`)
    .replace('Mg 0 0 0', 'Mg 0 0 0 uij 0.01 0.01 0.02 0.001 0 0')
    .replace(
      'F .1972 .8028 1/2',
      'F .1972 .8028 1/2 uij 0.01 0.01 0.005 0.003 0 0',
    );
  core.registerData('test/MgF2_uij.ncmat', text);
  const cfg = 'test/MgF2_uij.ncmat';
  const p = plot(
    'uij',
    [cfg],
    [
      uijData('F', 'U11'),
      uijData('F', 'U33'),
      uijData('Mg', 'U33'),
      uijData('F', 'U11'),
    ],
  );
  const made = curves(core, p, cfg);
  expect(made.map((c) => c.element)).toEqual(['F U11', 'F U33', 'Mg U33']);
  const [u11, u33, mg] = made.map((c) => c.y);
  // (the shapes as given, scaled with temperature)
  u11?.forEach((v, i) => {
    expect((u33?.[i] ?? 0) / v).toBeCloseTo(0.5, 4);
  });
  expect(u11?.at(-1) ?? 0).toBeGreaterThan(u11?.[0] ?? 0);
  expect(mg?.at(-1) ?? 0).toBeGreaterThan(0);
  expect(() => madeOfData(core, mgf2, p, made)).not.toThrow();
  // (a site with a position of it, also a position of the same site)
  const at = (position: [number, number, number]) => {
    const d = uijData('F', 'U11');
    return { ...d, series: d.series.map((s) => ({ ...s, position })) };
  };
  // (the tensor at that position: U12 changes sign at (x, x, 0))
  const [mirrored] = curves(
    core,
    plot(
      'uij',
      [cfg],
      [
        {
          ...at([0.3028, 0.3028, 0]),
          series: at([0.3028, 0.3028, 0]).series.map((s) => ({
            ...s,
            component: 'U12',
          })),
        },
      ],
    ),
    cfg,
  );
  const [u12] = curves(
    core,
    plot('uij', [cfg], [{ ...uijData('F', 'U12') }]),
    cfg,
  );
  mirrored?.y.forEach((v, i) => {
    expect(v).toBeCloseTo(-(u12?.y[i] ?? 0), 6);
  });
  expect(u12?.y[0]).toBeGreaterThan(0);
  // Sites which are not there, or without uij, fail:
  expect(() =>
    curves(core, plot('uij', [cfg], [at([0.1, 0.2, 0.3])]), cfg),
  ).toThrow(/no site of F/);
  expect(() =>
    curves(core, plot('uij', [cfg], [uijData('Ca', 'U11')]), cfg),
  ).toThrow(/no site of Ca/);
  const std = `stdlib::${mgf2}`;
  // (but give no curves of another data file in place of this one)
  const own = plot('uij', [mgf2], [uijData('F', 'U11')]);
  const some = { ...(made[0] as ValidationCurve), cfg: mgf2 };
  expect(swappedCurves(core, mgf2, own, [mgf2], [some], std)).toEqual([null]);
  expect(swappedCurves(core, mgf2, own, [mgf2], [some], cfg)[0]?.element).toBe(
    'F U11',
  );
  // (sites of other materials do not go together)
  expect(() => core.siteUij([std, 'stdlib::Al_sg225.ncmat'])).toThrow(
    /differ in the sites/,
  );
  expect(() =>
    curves(core, plot('uij', [std], [uijData('F', 'U11')]), std),
  ).toThrow(/no uij for F/);
}, 30000);

test('phonon spectra which calculated dispersions are tied to', () => {
  const of = (cfg: string) => {
    const d = { ...dataset(null, [], []), vdos_of: { cfg, datafile: null } };
    return () => checkVDOSOf(core, 'X', plot('dispersion', [], [d]));
  };
  expect(of('Al_sg225.ncmat')).not.toThrow();
  expect(of('gasmix::He')).toThrow(/gasmix::He/);
});

test('lengths of the wave vectors per unit of the reduced wave vector', () => {
  const d = dataset(null, [], [6.6]);
  const v = {
    ...d,
    quantity: 'sound_velocity' as const,
    series: d.series.map((s) => ({ ...s, direction: 'Gamma-Z' })),
  };
  const p = {
    ...plot(
      'dispersion',
      [],
      [
        v,
        { ...v, series: v.series.map((s) => ({ ...s, direction: 'Gamma-M' })) },
      ],
    ),
    directions: ['Gamma-Z', 'Gamma-M'],
    direction_vectors: {
      'Gamma-Z': [0, 0, 1] as [number, number, number],
      'Gamma-M': [0.5, 0.5, 0] as [number, number, number],
    },
  };
  // (c = 3.0159 Å and a = 4.6213 Å: 2π/c and π√2/a)
  const [z, m] = madeOfData(core, mgf2, p, []).map((d) => d[0]);
  expect(z?.qunit).toBeCloseTo((2 * Math.PI) / 3.0159, 4);
  expect(m?.qunit).toBeCloseTo((Math.PI * Math.SQRT2) / 4.6213, 4);
});

test('temperatures dense enough on linear and logarithmic axes', () => {
  const ts = temperatureGrid(10, 400);
  expect(ts[0]).toBe(10);
  expect(ts.at(-1)).toBeCloseTo(400, 6);
  const steps = ts.slice(1).map((t, i) => t - (ts[i] as number));
  // (increasing, by about at most a linear step and a logarithmic one,
  // where close points were merged)
  expect(Math.min(...steps)).toBeGreaterThan(0);
  expect(Math.max(...steps)).toBeLessThanOrEqual(1.1 * (390 / 39));
  ts.slice(1).forEach((t, i) => {
    expect(Math.log(t / (ts[i] as number))).toBeLessThanOrEqual(
      1.1 * (Math.log(40) / 39),
    );
  });
  expect(ts.length).toBeLessThan(80);
});
