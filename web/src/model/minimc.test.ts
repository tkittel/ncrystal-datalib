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
import type { MiniMCResult, MiniMCTally } from '../engine/api';
import {
  miniMCCommand,
  miniMCPlot,
  miniMCSummary,
  quantityLabel,
  scenarioString,
  withAngstrom,
} from './minimc';

const hist = (content: number[], errors: number[] | null = null) => ({
  xmin: 0,
  xmax: 20,
  content,
  errors,
});
const tally: MiniMCTally = {
  name: 'l',
  description: 'wavelength',
  unit: 'Aa',
  filled: [10, 14],
  total: hist([0, 0, 70, 20, 0], [0, 0, 8, 4, 0]),
  parts: [
    { name: 'NOSCAT', sum: 70, hist: hist([0, 0, 70, 0, 0]) },
    { name: 'SINGLESCAT_ELAS', sum: 20, hist: hist([0, 0, 0, 20, 0]) },
    { name: 'SOMETHING_NEW', sum: 0, hist: hist([0, 0, 0, 0, 0]) },
    { name: 'MULTISCAT_OTHER', sum: 5, hist: hist([0, 0, 0, 5, 0]) },
  ],
};
const result: MiniMCResult = {
  cfgstr: "X.ncmat;comp=o'neill",
  scenario: '1.8Aa on 5mm sphere 1e5 times',
  geomcfg: 'sphere;r=0.005',
  srccfg: 'constant;wl=1.8',
  geometry: 'sphere with radius 5mm',
  energy: '1.8Aa',
  sent: 100,
  leaving: 90,
  tallies: [tally],
};

test('scenario strings', () => {
  expect(scenarioString('', '1e5')).toBe('1e5 times');
  expect(scenarioString('"1.8Aa"', '1e5')).toBe('1.8Aa 1e5 times');
  expect(scenarioString(' 1.8Aa on 1cm slab ', '1e6')).toBe(
    '1.8Aa on 1cm slab 1e6 times',
  );
});

test('texts', () => {
  expect(withAngstrom('1.80000001Aa and 1/Aa, but not Aaa')).toBe(
    '1.8 Å and 1/Å, but not Aaa',
  );
  expect(quantityLabel(tally)).toBe('Wavelength (Å)');
  expect(quantityLabel({ ...tally, unit: '' })).toBe('Wavelength');
});

test('summary', () => {
  const summary = miniMCSummary(result);
  expect(summary?.unscattered).toBeCloseTo(0.7, 12);
  expect(summary?.scattered).toBeCloseTo(0.2, 12);
  expect(summary?.absorbed).toBeCloseTo(0.1, 12);
  expect(miniMCSummary({ ...result, tallies: [] })).toBeNull();
});

test('plot', () => {
  const spec = miniMCPlot(result, tally, true);
  expect(spec.title).toBe(
    '"X.ncmat;comp=o\'neill": 1.8 Å neutrons on a sphere with radius 5mm',
  );
  expect(spec.x.label).toBe('Wavelength (Å)');
  expect(spec.y).toMatchObject({ scale: 'log', range: [10, 140] });
  expect(miniMCPlot(result, tally, false).y.scale).toBe('linear');
  // At most six decades are shown at first:
  const low = { ...tally, total: hist([1e-9, 0, 70, 20, 0]) };
  expect(miniMCPlot(result, low, true).y.range?.[0]).toBeCloseTo(35e-6, 12);
  // The range with neutrons, and a margin of a bin and a bit:
  expect(spec.x.range?.[0]).toBeCloseTo(5.8, 12);
  expect(spec.x.range?.[1]).toBeCloseTo(18.2, 12);
  // Never beyond the bins:
  const all = miniMCPlot(result, { ...tally, filled: [0, 20] }, true);
  expect(all.x.range).toEqual([0, 20]);

  // The parts stacked from the bottom, as in ncrystal_minimc, with the
  // total on top as points:
  expect(spec.curves.map((c) => c.label)).toEqual([
    'Scattered several times, not always elastically (5 %)',
    'Scattered once, elastically (20 %)',
    'Not scattered (70 %)',
    'All neutrons leaving the sample',
  ]);
  expect(spec.curves.map((c) => c.style)).toEqual([
    'fill',
    'fill',
    'fill',
    'points',
  ]);
  // Steps have a point at each bin edge, each stacked on those below:
  expect(spec.curves[0]?.x).toEqual([0, 4, 8, 12, 16, 20]);
  expect(spec.curves[1]?.y).toEqual([0, 0, 0, 25, 0, 0]);
  expect(spec.curves[2]?.y).toEqual([0, 0, 70, 25, 0, 0]);
  expect(spec.curves[3]).toMatchObject({
    x: [2, 6, 10, 14, 18],
    y: [0, 0, 70, 20, 0],
    yerr: [0, 0, 8, 4, 0],
  });
});

test('command line', () => {
  expect(miniMCCommand(result, tally)).toBe(
    "ncrystal_minimc 'X.ncmat;comp=o'\\''neill' '1.8Aa on 5mm sphere 1e5 times' --tally=l",
  );
});
