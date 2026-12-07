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
import {
  colourPosition,
  linearScale,
  logScale,
  powerOfTen,
  rankScale,
} from './colourscale';

test('position of a value among the levels', () => {
  const levels = [1, 2, 4, 8, 16];
  expect(colourPosition(levels, 0.5)).toBe(-1);
  expect(colourPosition(levels, Number.NaN)).toBe(-1);
  expect(colourPosition(levels, 1)).toBe(0);
  expect(colourPosition(levels, 3)).toBeCloseTo(0.375);
  expect(colourPosition(levels, 4)).toBe(0.5);
  expect(colourPosition(levels, 16)).toBe(1);
  expect(colourPosition(levels, 1e9)).toBe(1);
  expect(colourPosition([3], 3)).toBe(1);
});

test('powers of ten', () => {
  expect(powerOfTen(0)).toBe('10⁰');
  expect(powerOfTen(-12)).toBe('10⁻¹²');
  expect(powerOfTen(305)).toBe('10³⁰⁵');
});

// A thousand values from 0 to 4.99, twice each.
const values = Float64Array.from({ length: 1000 }, (_, i) => (i % 500) / 100);

test('logarithmic scale', () => {
  const { levels, ticks } = logScale(values, 4);
  expect(levels).toHaveLength(256);
  expect(levels[0]).toBe(1e-3);
  expect(levels.at(-1)).toBe(10);
  expect(colourPosition(levels, 0.1)).toBeCloseTo(0.5);
  expect(ticks.map((t) => t.label)).toEqual([
    '10¹',
    '10⁰',
    '10⁻¹',
    '10⁻²',
    '10⁻³',
  ]);
  // A few values far above the rest do not move it, but are told of:
  const peaked = values.map((v, i) => (i < 5 ? 1e6 : v));
  const scale = logScale(peaked, 4);
  expect(scale.levels.at(-1)).toBe(10);
  expect(scale.ticks[0]).toEqual({ value: 10, label: '≥ 10¹' });
  // Labels keep apart:
  expect(logScale(values, 100).ticks.length).toBeLessThan(20);
});

test('linear scale', () => {
  const { levels, ticks } = linearScale(values);
  expect(levels.at(-1)).toBe(4.99);
  expect(colourPosition(levels, 0)).toBe(-1);
  expect(colourPosition(levels, 1e-300)).toBeCloseTo(0);
  expect(colourPosition(levels, 2.495)).toBeCloseTo(0.5);
  expect(ticks.map((t) => t.label)).toEqual(['4', '3', '2', '1', '0']);
  // Far larger values than most are cut off:
  const peaked = values.map((v, i) => (i < 5 ? 1e6 : v));
  const scale = linearScale(peaked);
  expect(scale.levels.at(-1)).toBeCloseTo(9, 1);
  expect(scale.ticks[0]?.label).toBe('8');
});

test('scale by rank', () => {
  // Values over many magnitudes, in equal numbers per decade:
  const wide = Float64Array.from({ length: 4000 }, (_, i) => 10 ** (-i / 100));
  const { levels, ticks } = rankScale([...wide, 0, 0]);
  expect(levels.length).toBeGreaterThan(200);
  expect(levels.every((l, i) => i === 0 || l > (levels[i - 1] ?? 0))).toBe(
    true,
  );
  expect(levels[0]).toBeCloseTo(10 ** -39.99, 45);
  // Each decade has the same share of the colours:
  expect(colourPosition(levels, 1e-20)).toBeCloseTo(0.5, 1);
  expect(colourPosition(levels, 1e-10)).toBeCloseTo(0.75, 1);
  expect(ticks.length).toBeGreaterThan(5);
  // Equal values share a level:
  expect(rankScale([1, 1, 1, 2]).levels).toEqual([1, 2]);
});
