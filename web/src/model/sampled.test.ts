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

import { expect, test } from 'vitest';
import { testCore } from '../engine/testcore';
import {
  type Sampled,
  sampledKernel,
  sampledPlot,
  sampledSpectra,
} from './sampled';
import { kBoltzmann } from './units';

// With kT = 1 meV, neutrons of 10 meV scattered n times without change of
// energy with cos(theta) = -1/4, so at alpha = 25 and beta = 0:
const temperature = 1 / (1000 * kBoltzmann);
const atOnePoint = (n: number): Sampled => ({
  energy: 10,
  ekin: 0.01,
  xs: 2,
  ekinFinal: new Float64Array(n).fill(0.01),
  mu: new Float64Array(n).fill(-0.25),
});

test('kernel from sampled scatterings', () => {
  const est = sampledKernel(
    atOnePoint(50),
    { kind: 'alphabeta', temperature: temperature },
    'shown',
    [4, 5],
  );
  // The part within the kinematic limit (alpha up to 40, beta from -10 to 0) in cells of 10 by 2:
  expect(Array.from(est.x, (a) => Number(a.toFixed(9)))).toEqual([
    5, 15, 25, 35,
  ]);
  expect(est.y[0]).toBeCloseTo(-9);
  expect(est.y[4]).toBeCloseTo(-1);
  // All in one cell, where sigma S = 4 (E/kT) sigma / (cell area):
  const values = Array.from(est.values);
  expect(values[4 * 4 + 2]).toBeCloseTo((4 * 10 * 2) / (10 * 2));
  // (elastic ones are not pooled with the cells around them)
  expect(values.filter((v) => v > 0)).toHaveLength(1);
  // Again on a grid of the part around it, in cells of 2.5 by 0.5:
  const zoomed = est.regrid([20, 30], [-1, 1.5]);
  expect(zoomed.x[2]).toBeCloseTo(26.25);
  expect(zoomed.y[2]).toBeCloseTo(0.25);
  expect(zoomed.values[2 * 4 + 2]).toBeCloseTo((4 * 10 * 2) / (2.5 * 0.5));
  // These keep their energy, so they are elastic:
  const none = sampledKernel(
    atOnePoint(1),
    { kind: 'alphabeta', temperature: temperature },
    'none',
    [4, 5],
  );
  expect(Array.from(none.values).every((v) => v === 0)).toBe(true);
  // Smeared, they spread around that cell, keeping their sum:
  const smeared = sampledKernel(
    atOnePoint(10),
    { kind: 'alphabeta', temperature: temperature },
    'smeared',
    [40, 50],
  );
  const spread = Array.from(smeared.values);
  expect(spread.filter((v) => v > 0).length).toBeGreaterThan(10);
  // (cells of 1 by 0.2, apart from what falls beyond the kinematic limit or the grid)
  const sum = spread.reduce((a, b) => a + b) * 1 * 0.2;
  expect(sum).toBeGreaterThan(0.5 * 4 * 10 * 2);
  expect(sum).toBeLessThan(4 * 10 * 2 + 1e-9);
});

test('cells with few inelastic scatterings are pooled', () => {
  // Losing 1 meV at cos(theta) = 1/2: alpha = 10 + 9 - 9.49 and beta = -1.
  const one = (n: number): Sampled => ({
    ...atOnePoint(n),
    ekinFinal: new Float64Array(n).fill(0.009),
    mu: new Float64Array(n).fill(0.5),
  });
  // Enough of them, in one cell (of 10 by 2, the first of the top row):
  const many = sampledKernel(
    one(100),
    { kind: 'alphabeta', temperature: temperature },
    'none',
    [4, 5],
  );
  const area = 10 * 2;
  expect(many.values[4 * 4]).toBeCloseTo((4 * 10 * 2) / area);
  // A single one is pooled with all cells around it within the kinematic limit (all of the
  // grid here), which all get the same value:
  const single = sampledKernel(
    one(1),
    { kind: 'alphabeta', temperature: temperature },
    'none',
    [4, 5],
  );
  const values = Array.from(single.values).filter((v) => v > 0);
  expect(values.length).toBeGreaterThan(5);
  expect(Math.min(...values)).toBeCloseTo(Math.max(...values));
  expect(values.length * (values[0] ?? 0)).toBeCloseTo((4 * 10 * 2) / area);
});

test('sampled kernels are shown where they are large', () => {
  const spec = sampledPlot(
    atOnePoint(10),
    { kind: 'alphabeta', temperature },
    'shown',
    'title',
    'log10',
  );
  // All at alpha = 25 and beta = 0, within a kinematic limit up to alpha = 40 and
  // beta from -10 to 0:
  const [a0, a1] = spec.x.range ?? [];
  const [b0, b1] = spec.y.range ?? [];
  expect(a0).toBe(0);
  expect(a1).toBeGreaterThan(25);
  expect(a1).toBeLessThan(26);
  expect(b0).toBeGreaterThan(-1);
  expect(b1).toBeCloseTo(0, 6);
  expect(spec.curves).toHaveLength(1);
});

test('distributions of energy and angle', () => {
  // Half of them elastic at cos(theta) = -1/4, half losing 4 meV at 1/2:
  const s: Sampled = {
    energy: 10,
    ekin: 0.01,
    xs: 2,
    ekinFinal: [0.01, 0.006, 0.01, 0.006],
    mu: [-0.25, 0.5, -0.25, 0.5],
  };
  const integral = (c: { x: ArrayLike<number>; y: ArrayLike<number> }) => {
    let sum = 0;
    for (let k = 0; k + 1 < c.x.length; k++)
      sum += (c.y[k] ?? 0) * ((c.x[k + 1] ?? 0) - (c.x[k] ?? 0));
    return sum;
  };
  const all = sampledSpectra(s, true);
  const [de, mu] = [all.energy.curves[0], all.angle.curves[0]];
  if (!de || !mu) throw new Error('no curves');
  // (summing up to the cross section)
  expect(integral(de)).toBeCloseTo(2);
  expect(integral(mu)).toBeCloseTo(2);
  expect(all.energy.x.range).toEqual([-4, 0]);
  // Without the elastic ones, half of it:
  const inelastic = sampledSpectra(s, false);
  expect(integral(inelastic.angle.curves[0] ?? de)).toBeCloseTo(1);
});

test('sampled kernels keep the cross section', async () => {
  // The kernel integrates to 4 (E/kT) sigma / sigma_b, also where the
  // kinematic limit is narrow compared with the cells (cold neutrons):
  // (and with the elastic scattering of a crystal, as such or smeared)
  const core = await testCore();
  const cases = [
    ['stdlib::LiquidWaterH2O_T293.6K.ncmat', 293.6, 'none'],
    ['stdlib::Al_sg225.ncmat', 293.15, 'shown'],
    ['stdlib::Al_sg225.ncmat', 293.15, 'smeared'],
  ] as const;
  for (const [cfg, temp, elastic] of cases)
    for (const energy of [2, 25.3]) {
      const xs = core.crossSections(cfg, Float64Array.of(energy / 1000))
        .scatter[0] as number;
      const s = core.sampleScatterings(cfg, energy / 1000, 1e5);
      const {
        x: alpha,
        y: beta,
        values,
      } = sampledKernel(
        { energy, ekin: energy / 1000, xs, ...s },
        { kind: 'alphabeta', temperature: temp },
        elastic,
      );
      const da = (alpha[1] ?? 0) - (alpha[0] ?? 0);
      const db = (beta[1] ?? 0) - (beta[0] ?? 0);
      const e = energy / (1000 * kBoltzmann * temp);
      const sum = values.reduce((x, y) => x + y, 0);
      expect((sum * da * db) / (4 * e * xs), `${cfg} ${elastic}`).toBeCloseTo(
        1,
        6,
      );
    }
}, 20000);

test('the smeared elastic scattering does not change when zoomed into', async () => {
  const core = await testCore();
  const cfg = 'stdlib::Al_sg225.ncmat';
  const energy = 2;
  const xs = core.crossSections(cfg, Float64Array.of(energy / 1000))
    .scatter[0] as number;
  const s = core.sampleScatterings(cfg, energy / 1000, 1e5);
  const k = sampledKernel(
    { energy, ekin: energy / 1000, xs, ...s },
    { kind: 'alphabeta', temperature: 293.15 },
    'smeared',
  );
  // The values of the row of cells holding beta = 0, summed over alpha, of
  // the whole kernel and of a part with much smaller cells:
  const atZero = ({
    x: alpha,
    y: beta,
    values,
  }: ReturnType<typeof k.regrid>) => {
    const db = (beta[1] ?? 0) - (beta[0] ?? 0);
    const j = Math.floor(0.5 - (beta[0] ?? 0) / db);
    const da = (alpha[1] ?? 0) - (alpha[0] ?? 0);
    let sum = 0;
    for (let i = 0; i < alpha.length; i++)
      sum += (values[j * alpha.length + i] ?? 0) * da;
    return sum;
  };
  const amax = k.x.at(-1) as number;
  const db = (k.y[1] ?? 0) - (k.y[0] ?? 0);
  const part = k.regrid([0, amax * 1.01], [-3 * db, 3 * db]);
  expect(atZero(part) / atZero(k)).toBeCloseTo(1, 1);
});

test('sampled kernels in q and omega keep the cross section', async () => {
  // The kernel integrates to sigma as C q dq domega / 2E, with E = C k^2:
  const C = 2.072124;
  const core = await testCore();
  const cfgs = [
    'stdlib::LiquidWaterH2O_T293.6K.ncmat',
    'stdlib::Al_sg225.ncmat',
  ];
  for (const cfg of cfgs)
    for (const energy of [2, 25.3]) {
      const xs = core.crossSections(cfg, Float64Array.of(energy / 1000))
        .scatter[0] as number;
      const s = core.sampleScatterings(cfg, energy / 1000, 1e5);
      const { x, y, values } = sampledKernel(
        { energy, ekin: energy / 1000, xs, ...s },
        { kind: 'qomega' },
        'smeared',
      );
      const dq = (x[1] ?? 0) - (x[0] ?? 0);
      const dw = (y[1] ?? 0) - (y[0] ?? 0);
      let sum = 0;
      for (const [at, v] of values.entries())
        sum += v * (x[at % x.length] ?? 0) * dq * dw;
      expect((sum * C) / (2 * energy) / xs, cfg).toBeCloseTo(1, 4);
    }
});
