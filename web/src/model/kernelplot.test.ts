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
  energiesValid,
  type KernelPlotOptions,
  kernelEntries,
  kernelPlot,
  kinematicCurve,
  parseEnergies,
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
  expect(['', '1, 5,', '1 x', '0'].map(energiesValid)).toEqual([
    true,
    true,
    false,
    false,
  ]);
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

test('energies shown at first', () => {
  expect(defaultEnergies(293.15)).toEqual([1, 25.3, 200, 1000]);
  expect(defaultEnergies(1.3).every((e) => e <= 10)).toBe(true);
  // (multiples of kT, which is 1.7 meV at 20 K)
  expect(defaultEnergies(20)).toEqual([2, 7, 20, 70]);
});
