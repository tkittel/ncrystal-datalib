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
  cellAxes,
  cellScene,
  initialRotation,
  kindHue,
  projectScene,
  turn,
  type Vec3,
} from './unitcell';

const cubic = { a: 4, b: 4, c: 4, alpha: 90, beta: 90, gamma: 90 };
const fcc: Vec3[] = [
  [0, 0, 0],
  [0, 0.5, 0.5],
  [0.5, 0, 0.5],
  [0.5, 0.5, 0],
];

// Checks a vector, allowing for rounding errors.
function expectVec(v: Vec3 | undefined, expected: Vec3) {
  expect(v).toBeDefined();
  for (const i of [0, 1, 2] as const)
    expect(v?.[i]).toBeCloseTo(expected[i], 12);
}

test('axes of the cell', () => {
  const [a, b, c] = cellAxes({ ...cubic, c: 6, gamma: 120 });
  expect(a).toEqual([4, 0, 0]);
  expect(b[0]).toBeCloseTo(-2, 12);
  expect(b[1]).toBeCloseTo(4 * Math.sin(Math.PI / 3), 12);
  expect(c[0]).toBeCloseTo(0, 12);
  expect(c[1]).toBeCloseTo(0, 12);
  expect(c[2]).toBeCloseTo(6, 12);

  // The lengths and angles are those asked for:
  const cell = { a: 3, b: 4, c: 5, alpha: 70, beta: 80, gamma: 100 };
  const axes = cellAxes(cell);
  const dot = (u: Vec3, v: Vec3) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  const angle = (u: Vec3, v: Vec3) =>
    (Math.acos(dot(u, v) / Math.sqrt(dot(u, u) * dot(v, v))) * 180) / Math.PI;
  expect(Math.sqrt(dot(axes[2], axes[2]))).toBeCloseTo(5, 12);
  expect(angle(axes[1], axes[2])).toBeCloseTo(70, 10);
  expect(angle(axes[0], axes[2])).toBeCloseTo(80, 10);
  expect(angle(axes[0], axes[1])).toBeCloseTo(100, 10);
});

test('atoms on the boundary of the cell are drawn at each place', () => {
  const scene = cellScene(cubic, [{ label: 'Al', positions: fcc }]);
  expect(scene.kinds).toEqual([{ label: 'Al', count: 4 }]);
  // 8 corners and 6 faces:
  expect(scene.atoms).toHaveLength(14);
  expectVec(scene.atoms[0]?.position, [-2, -2, -2]);
  // Nearest neighbours are half a face diagonal apart:
  expect(scene.radius).toBeCloseTo(0.22 * 4 * Math.SQRT1_2, 12);
  expect(scene.size).toBeCloseTo(2 * Math.sqrt(3) + scene.radius, 12);
  expect(scene.edges).toHaveLength(12);
  expect(scene.edges.flatMap((e) => e.axis ?? [])).toEqual(['a', 'b', 'c']);
  expectVec(scene.edges[0]?.from, [-2, -2, -2]);
  expectVec(scene.edges[0]?.to, [2, -2, -2]);
});

test('atoms inside the cell are drawn once', () => {
  const scene = cellScene(cubic, [
    { label: 'Cs', positions: [[0.5, 0.5, 0.5]] },
    // Positions outside the cell, or within rounding of its boundary:
    { label: 'Cl', positions: [[1.25, -0.25, 0.999999999]] },
  ]);
  expect(scene.atoms.map((a) => a.kind)).toEqual([0, 1, 1]);
  expectVec(scene.atoms[0]?.position, [0, 0, 0]);
  expectVec(scene.atoms[1]?.position, [-1, 1, -2]);
  expectVec(scene.atoms[2]?.position, [-1, 1, 2]);
});

test('turning the scene', () => {
  const start = initialRotation();
  const turned = turn(start, 0.3, -1.2);
  const dot = (u: Vec3, v: Vec3) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  for (const i of [0, 1, 2] as const)
    for (const j of [0, 1, 2] as const)
      expect(dot(turned[i], turned[j])).toBeCloseTo(i === j ? 1 : 0, 12);
  // A quarter turn around the upwards axis brings what faced the viewer
  // to the right:
  const quarter = turn(
    [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ],
    Math.PI / 2,
    0,
  );
  expect(dot(quarter[0], [0, 0, 1])).toBeCloseTo(1, 12);
  expect(dot(quarter[1], [0, 1, 0])).toBeCloseTo(1, 12);
});

test('the scene on the screen', () => {
  const scene = cellScene(cubic, [{ label: 'Al', positions: fcc }]);
  const sprites = projectScene(scene, initialRotation(), 400, 300);
  expect(sprites.filter((s) => s.type === 'atom')).toHaveLength(14);
  expect(sprites.filter((s) => s.type === 'line')).toHaveLength(12 * 16);
  expect(
    sprites.flatMap((s) => (s.type === 'label' ? s.text : [])).sort(),
  ).toEqual(['a', 'b', 'c']);
  // From far to near, with the names last, and all of it on the screen:
  expect(sprites.slice(-3).every((s) => s.type === 'label')).toBe(true);
  const solid = sprites.slice(0, -3);
  for (let i = 1; i < solid.length; i++)
    expect(solid[i]?.depth).toBeGreaterThanOrEqual(solid[i - 1]?.depth ?? 0);
  for (const s of sprites) {
    if (s.type === 'line') continue;
    const r = s.type === 'atom' ? s.r : 0;
    expect(s.x - r).toBeGreaterThan(0);
    expect(s.x + r).toBeLessThan(400);
    expect(s.y - r).toBeGreaterThan(0);
    expect(s.y + r).toBeLessThan(300);
  }
  // Nearer atoms look larger:
  const atoms = sprites.flatMap((s) => (s.type === 'atom' ? s : []));
  expect(atoms.at(-1)?.r).toBeGreaterThan(atoms[0]?.r ?? 0);
  // Zooming is about the centre of the screen:
  const zoomed = projectScene(scene, initialRotation(), 400, 300, 2);
  const near = atoms.at(-1);
  const big = zoomed.flatMap((s) => (s.type === 'atom' ? s : [])).at(-1);
  if (!near || !big) throw new Error('No atoms');
  expect(big.r).toBeCloseTo(2 * near.r, 10);
  expect(big.x - 200).toBeCloseTo(2 * (near.x - 200), 10);
  // With c upwards at first:
  const label = (text: string) =>
    sprites.find((s) => s.type === 'label' && s.text === text) as {
      x: number;
      y: number;
    };
  expect(label('c').y).toBeLessThan(label('a').y);
  expect(label('b').x).toBeGreaterThan(label('a').x);
});

test('colours of the kinds of atoms differ', () => {
  const hues = [0, 1, 2, 3, 4, 5].map(kindHue);
  for (const [i, h] of hues.entries())
    for (const g of hues.slice(0, i)) {
      const d = Math.abs(h - g);
      expect(Math.min(d, 360 - d)).toBeGreaterThan(25);
    }
});
