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
import type { Dataset } from '../data/validation';
import type { Core } from '../engine/core';
import { testCore } from '../engine/testcore';
import {
  curves,
  debyeTemp,
  madeOfData,
  oldCurves,
  type SitePlot,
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
  note: '',
  quantity: 'total_xs',
  divide_by: 1,
  element,
  gamma: null,
  gamma_reference: '',
  gamma_reason: '',
  extra: false,
  source: {} as Dataset['source'],
  series: [{ temperature: null, extra: false, x, y, y_err }],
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
  xmin: kind === 'heat_capacity' || kind === 'msd' ? 10 : null,
  xmax: kind === 'heat_capacity' || kind === 'msd' ? 400 : null,
  ymin: null,
  ymax: null,
  datasets,
});

test('apparent Debye temperatures, where meaningful', () => {
  // (the Debye model with 338 K gives 1.8 kB at 100 K)
  expect(debyeTemp(core, 100, 1.8)).toBeCloseTo(338.06, 1);
  // Near the classical limit only without the check of sensitivity, and
  // never beyond it:
  expect(debyeTemp(core, 400, 2.9)).toBeNull();
  expect(debyeTemp(core, 400, 2.9, false)).toBeGreaterThan(0);
  expect(debyeTemp(core, 400, 3.1, false)).toBeNull();
  expect(debyeTemp(core, 400, 0, false)).toBeNull();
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
