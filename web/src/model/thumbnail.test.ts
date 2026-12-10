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
import type { PlotSpec } from './plot';
import {
  atomsThumbnail,
  cellThumbnail,
  elementsThumbnail,
  lattice,
  plotThumbnail,
  randomNumbers,
  scatter,
} from './thumbnail';
import { cellScene } from './unitcell';

const spec = (curves: PlotSpec['curves'], log = false): PlotSpec => ({
  title: '',
  x: { label: '', scale: log ? 'log' : 'linear' },
  y: { label: '', scale: log ? 'log' : 'linear' },
  curves,
});

test('lines fill the box, and straight runs keep only their ends', () => {
  const x = Array.from({ length: 101 }, (_, i) => i);
  const t = plotThumbnail(
    spec([{ label: '', x, y: x, style: 'line' }]),
    100,
    50,
  );
  expect(t.marks).toEqual([{ type: 'line', d: 'M1 49L99 1', colour: 0 }]);
});

test('log axes, gaps, points and colours', () => {
  const t = plotThumbnail(
    spec(
      [
        { label: '', x: [1, 10, 100], y: [1, Number.NaN, 100], style: 'line' },
        { label: '', x: [1, 10, 100], y: [1, 10, 100], style: 'line' },
        {
          label: '',
          x: [10, 10],
          y: [10, 10],
          style: 'points',
          colour: 'ink',
        },
      ],
      true,
    ),
    10,
    10,
  );
  // (the line with a gap has no piece of two points left)
  expect(t.marks).toEqual([
    { type: 'line', d: 'M1 9L9 1', colour: 1 },
    { type: 'points', d: 'M5 5h0', colour: 'ink' },
  ]);
});

test('fills reach down to the fill before them', () => {
  const x = [0, 1, 2];
  const t = plotThumbnail(
    spec([
      { label: '', x, y: [1, 1, 1], style: 'fill' },
      { label: '', x, y: [2, 2, 2], style: 'fill' },
    ]),
    10,
    10,
  );
  expect(t.marks.map((m) => m.type === 'fill' && m.d)).toEqual([
    'M1 9L9 9L9 11L1 11Z',
    'M1 1L9 1L9 9L1 9Z',
  ]);
});

test('unit cells fill the box, tall ones turned on their side', () => {
  const tall = cellScene(
    { a: 2, b: 2, c: 10, alpha: 90, beta: 90, gamma: 90 },
    [{ label: 'X', radius: 0.5, positions: [[0.5, 0.5, 0.5]] }],
  );
  const t = cellThumbnail(tall, 100, 50);
  const xs = t.marks.flatMap((m) =>
    m.type === 'edges'
      ? [...m.d.matchAll(/[ML](-?[\d.]+) /g)].map((r) => Number(r[1]))
      : [],
  );
  expect(Math.min(...xs)).toBeLessThan(5);
  expect(Math.max(...xs)).toBeGreaterThan(95);
  expect(t.marks.filter((m) => m.type === 'atom')).toHaveLength(1);
});

test('the elements in the periodic table, shaded', () => {
  const t = elementsThumbnail({ 1: 9, 118: 1 }, 18, 9.5);
  const cells = t.marks.flatMap((m) => (m.type === 'cell' ? m : []));
  expect(cells).toHaveLength(118);
  expect(cells[0]).toMatchObject({ x: 0, y: 0, shade: 1 });
  expect(cells[1]).toMatchObject({ x: 17, shade: 0 });
  expect(cells[117]).toMatchObject({ x: 17, y: 6, shade: 0.3 });
  // (the lanthanides below, after a gap)
  expect(cells[56]).toMatchObject({ x: 2, y: 7.5 });
});

test('molecules and lattices of atoms', () => {
  const two = [-2, 2].map((x) => ({ x, y: 0, r: 2, kind: 1 }));
  const box = { x: 10, y: 0, width: 40, height: 20 };
  const atoms = scatter([two, two, two], box, randomNumbers(1));
  expect(atoms).toHaveLength(6);
  // (inside the box, and the molecules apart)
  for (const a of atoms) {
    expect(a.x - a.r).toBeGreaterThanOrEqual(10 - 1e-9);
    expect(a.y + a.r).toBeLessThanOrEqual(20 + 1e-9);
  }
  const centres = [0, 2, 4].map((i) => {
    const [a, b] = [atoms[i], atoms[i + 1]];
    return {
      x: ((a?.x ?? 0) + (b?.x ?? 0)) / 2,
      y: ((a?.y ?? 0) + (b?.y ?? 0)) / 2,
    };
  });
  centres.forEach((p, i) => {
    for (const q of centres.slice(i + 1))
      expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeGreaterThan(8);
  });
  // (the same each time, an error if they do not fit, or as many as fit)
  expect(scatter([two, two, two], box, randomNumbers(1))).toEqual(atoms);
  expect(() => scatter(Array(20).fill(two), box, randomNumbers(1))).toThrow();
  const full = scatter([two], box, randomNumbers(1), { fill: true });
  expect(full.length).toBeGreaterThan(6);
  // A lattice, of alternating kinds:
  const grid = lattice({ x: 0, y: 0, width: 10, height: 10 }, 4, 0, 1, (n) =>
    n % 2 ? 1 : 0,
  );
  expect(grid.map((d) => [d.x, d.y, d.kind])).toContainEqual([5, 5, 0]);
  expect(grid.map((d) => [d.x, d.y, d.kind])).toContainEqual([1, 5, 1]);
  expect(grid).toHaveLength(9);
  expect(atomsThumbnail(grid, 10, 10).marks[0]).toMatchObject({ type: 'atom' });
});
