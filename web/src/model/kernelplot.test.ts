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
import type { Kernel, MaterialInfo } from '../engine/api';
import { logScale, rankScale } from './colourscale';
import {
  defaultEnergies,
  type KernelPlotOptions,
  kernelEntries,
  kernelPlot,
  kinematicCurve,
  parseEnergies,
  sampledKernel,
  sampledPlot,
} from './kernelplot';
import { kBoltzmann, neutronMass } from './units';

test('entries with kernels', () => {
  const dynamics = [
    { label: 'H', dynamics: { model: 'scatknl' } },
    { label: 'O', dynamics: { model: 'freegas' } },
    { label: 'Al', dynamics: { model: 'vdosdebye', debyeTemp: 400 } },
  ];
  expect(kernelEntries({ dynamics } as MaterialInfo)).toEqual([
    { index: 0, label: 'H' },
    { index: 2, label: 'Al' },
  ]);
});

test('energies typed', () => {
  expect(parseEnergies('1, 25.3;200  1e3')).toEqual([1, 25.3, 200, 1000]);
  expect(parseEnergies('0, -1, x, 5,')).toEqual([5]);
  expect(parseEnergies('')).toEqual([]);
  // (at most 8)
  expect(parseEnergies('1 2 3 4 5 6 7 8 9')).toHaveLength(8);
});

test('kinematic curve', () => {
  const e = 2;
  const limits = { alphaMax: 1000, betaMin: -1000, betaMax: 7 };
  const { alpha, beta } = kinematicCurve(e, limits, 601);
  // From backward to forward scattering at the largest beta, where the
  // final energy is 9 (in units of kT):
  expect(beta[0]).toBeCloseTo(7);
  expect(alpha[0]).toBeCloseTo((3 + Math.SQRT2) ** 2);
  expect(beta.at(-1)).toBeCloseTo(7);
  expect(alpha.at(-1)).toBeCloseTo((3 - Math.SQRT2) ** 2);
  // In the middle the neutron has given up all of its energy:
  expect(beta[300]).toBeCloseTo(-e);
  expect(alpha[300]).toBeCloseTo(e);
  // All points are at scattering angles of 0 or 180 degrees:
  alpha.forEach((a, i) => {
    const final = e + (beta[i] ?? 0);
    const mu = (e + final - a) / (2 * Math.sqrt(e * final));
    if (final > 1e-6) expect(Math.abs(mu)).toBeCloseTo(1);
  });
});

test('kinematic curve within the limits of the kernel', () => {
  const limits = { alphaMax: 10, betaMin: -1, betaMax: 7 };
  const { alpha, beta } = kinematicCurve(2, limits, 601);
  expect(alpha[0]).toBeNaN();
  expect(beta[300]).toBeNaN();
  const inside = alpha.filter((a) => !Number.isNaN(a));
  expect(inside.length).toBeGreaterThan(100);
  expect(Math.max(...inside)).toBeLessThanOrEqual(10);
  const lowest = Math.min(...beta.filter((b) => !Number.isNaN(b)));
  expect(lowest).toBeGreaterThanOrEqual(-1);
});

const kernel: Kernel = {
  temperature: 300,
  alpha: Float64Array.of(0, 0.5, 40),
  beta: Float64Array.of(-20, 0, 5),
  sab: Float64Array.of(0, 1e-3, 1e-20, 0.1, 2, 1e-5, 0, 0.3, 1e-4),
};

test('plot of a kernel', () => {
  const kT = 1000 * kBoltzmann * 300;
  const options: KernelPlotOptions = {
    energies: [kT, 4 * kT],
    logAlpha: false,
    colours: 'log10',
    whole: true,
  };
  const atom = { label: 'Al', mass: 10 * neutronMass };
  const spec = kernelPlot(kernel, atom, 'title', options);
  expect(spec.x).toEqual({ label: 'α', scale: 'linear', range: [0, 40] });
  expect(spec.y.range).toEqual([-20, 5]);
  expect(spec.field?.scale).toEqual(logScale(kernel.sab, 10));
  const ranked = kernelPlot(kernel, atom, 'title', {
    ...options,
    colours: 'rank',
  });
  expect(ranked.field?.scale).toEqual(rankScale(kernel.sab));
  expect(spec.curves.map((c) => c.style)).toEqual(['dashes', 'line', 'line']);
  // The curve of neutrons with E = kT passes alpha = 1 at beta = -1:
  const first = spec.curves[1];
  const lowest = Array.from(first?.y ?? []).reduce((a, b) => Math.min(a, b));
  expect(lowest).toBeCloseTo(-1, 3);
  // A free atom at rest takes up alpha/A of energy:
  const recoil = spec.curves[0];
  expect(recoil?.x[0]).toBe(0);
  expect(Array.from(recoil?.y ?? []).at(-1)).toBeCloseTo(-4);
});

test('plot of a kernel with logarithmic alpha', () => {
  const atom = { label: 'Al', mass: 10 * neutronMass };
  const options: KernelPlotOptions = {
    energies: [],
    logAlpha: true,
    colours: 'linear',
    whole: false,
  };
  const spec = kernelPlot(kernel, atom, 'title', options);
  expect(spec.x).toEqual({ label: 'α', scale: 'log', range: [0.5, 40] });
  expect(spec.curves[0]?.x[0]).toBeCloseTo(0.5);
  expect(spec.curves).toHaveLength(1);
});

test('plot of the part of a kernel which neutrons reach', () => {
  const kT = 1000 * kBoltzmann * 300;
  const atom = { label: 'Al', mass: 10 * neutronMass };
  const spec = kernelPlot(kernel, atom, 'title', {
    energies: [kT, 4 * kT],
    logAlpha: false,
    colours: 'log10',
    whole: false,
  });
  // Neutrons of 4 kT reach alpha = (3 + 2)^2 at beta = 5 (the end of the
  // table), and lose at most 4 kT:
  expect(spec.x.range?.[1]).toBeCloseTo(25, 1);
  expect(spec.y.range?.[0]).toBeCloseTo(-4, 6);
  expect(spec.y.range?.[1]).toBeCloseTo(5, 6);
  // The colours are fitted to the points in that part:
  expect(spec.field?.scale).toEqual(logScale([0.1, 2, 0, 0.3], 10));
  // ... but the line of the free atom goes on beyond it:
  expect(Array.from(spec.curves[0]?.x ?? []).at(-1)).toBeCloseTo(40);
});

test('plot of a kernel where it has colour', () => {
  const atom = { label: 'Al', mass: 10 * neutronMass };
  // Only alpha 0-1 at beta 0 have values (the edges of the table are a
  // point further out):
  const narrow = kernelPlot(
    {
      temperature: 300,
      alpha: Float64Array.of(0, 1, 2, 3),
      beta: Float64Array.of(-2, -1, 0, 1, 2),
      sab: Float64Array.from({ length: 20 }, (_, k) =>
        k % 4 <= 1 && Math.floor(k / 4) === 2 ? 1 : 0,
      ),
    },
    atom,
    'title',
    {
      energies: [],
      logAlpha: false,
      colours: 'log10',
      whole: false,
    },
  );
  expect(narrow.x.range).toEqual([0, 2]);
  expect(narrow.y.range).toEqual([-1, 1]);
});

test('sampled kernels of several energies, and elastic scatterings', () => {
  const temperature = 1 / (1000 * kBoltzmann);
  // Two samplings of the same energy, of 10 and 30 scatterings, all at
  // (alpha, beta) = (25, 0): their counts are added up.
  const est = sampledKernel(
    [
      {
        energy: 10,
        xs: 2,
        ekinFinal: new Float64Array(10).fill(0.01),
        mu: new Float64Array(10).fill(-0.25),
      },
      {
        energy: 10,
        xs: 2,
        ekinFinal: new Float64Array(30).fill(0.01),
        mu: new Float64Array(30).fill(-0.25),
      },
    ],
    temperature,
    'shown',
    [4, 5],
  );
  // (40 counts, expecting (10 + 30) * 20 / 80 per unit of sigma S)
  expect(est.values[4 * 4 + 2]).toBeCloseTo((4 * 10 * 2) / 20);
  // Smeared, they spread around that bin, keeping their sum:
  const smeared = sampledKernel(
    [
      {
        energy: 10,
        xs: 2,
        ekinFinal: new Float64Array(10).fill(0.01),
        mu: new Float64Array(10).fill(-0.25),
      },
    ],
    temperature,
    'smeared',
    [40, 50],
  );
  const values = Array.from(smeared.values);
  expect(values.filter((v) => v > 0).length).toBeGreaterThan(10);
  // (bins of 1 by 0.2, apart from what falls beyond the reach or the grid)
  const sum = values.reduce((a, b) => a + b) * 1 * 0.2;
  expect(sum).toBeGreaterThan(0.5 * 4 * 10 * 2);
  expect(sum).toBeLessThan(4 * 10 * 2 + 1e-9);
});

test('sampled kernels are shown where they are large', () => {
  const temperature = 1 / (1000 * kBoltzmann);
  const spec = sampledPlot(
    [
      {
        energy: 10,
        xs: 2,
        ekinFinal: new Float64Array(10).fill(0.01),
        mu: new Float64Array(10).fill(-0.25),
      },
    ],
    temperature,
    'shown',
    'title',
    'log10',
  );
  // All at alpha = 25 and beta = 0, in a reach up to alpha = 40 and
  // beta from -10 to 0:
  const [a0, a1] = spec.x.range ?? [];
  const [b0, b1] = spec.y.range ?? [];
  expect(a0).toBe(0);
  expect(a1).toBeGreaterThan(25);
  expect(a1).toBeLessThan(26);
  expect(b0).toBeGreaterThan(-1);
  expect(b1).toBeCloseTo(0, 6);
});

test('energies shown at first', () => {
  expect(defaultEnergies(293.15)).toEqual([1, 25.3, 200, 1000]);
  expect(defaultEnergies(1.3).every((e) => e <= 10)).toBe(true);
  // (multiples of kT, which is 1.7 meV at 20 K)
  expect(defaultEnergies(20)).toEqual([2, 7, 20, 70]);
});

test('kernel from sampled scatterings', () => {
  // With kT = 1 meV, neutrons of 10 meV scattered without change of energy
  // with cos(theta) = -1/4, so at alpha = 25 and beta = 0:
  const temperature = 1 / (1000 * kBoltzmann);
  const n = 50;
  const est = sampledKernel(
    [
      {
        energy: 10,
        xs: 2,
        ekinFinal: new Float64Array(n).fill(0.01),
        mu: new Float64Array(n).fill(-0.25),
      },
    ],
    temperature,
    'shown',
    [4, 5],
  );
  // The part reached (alpha up to 40, beta from -10 to 0) in bins of 10 by 2:
  expect(Array.from(est.alpha, (a) => Number(a.toFixed(9)))).toEqual([
    5, 15, 25, 35,
  ]);
  expect(est.beta[0]).toBeCloseTo(-9);
  expect(est.beta[4]).toBeCloseTo(-1);
  // All in one bin, where sigma S = 4 (E/kT) sigma / (bin area):
  const values = Array.from(est.values);
  expect(values[4 * 4 + 2]).toBeCloseTo((4 * 10 * 2) / (10 * 2));
  expect(values.filter((v) => v > 0)).toHaveLength(1);
  // Again on a grid of the part around it, in bins of 2.5 by 0.5:
  const zoomed = est.regrid([20, 30], [-1, 1.5]);
  expect(zoomed.alpha[2]).toBeCloseTo(26.25);
  expect(zoomed.beta[2]).toBeCloseTo(0.25);
  expect(zoomed.values[2 * 4 + 2]).toBeCloseTo((4 * 10 * 2) / (2.5 * 0.5));
  expect(Array.from(zoomed.values).filter((v) => v > 0)).toHaveLength(1);
  // These keep their energy, so they are elastic:
  const none = sampledKernel(
    [{ energy: 10, xs: 2, ekinFinal: [0.01], mu: [-0.25] }],
    temperature,
    'none',
    [4, 5],
  );
  expect(Array.from(none.values).every((v) => v === 0)).toBe(true);
});
