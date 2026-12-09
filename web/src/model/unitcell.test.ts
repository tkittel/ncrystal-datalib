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
  atomAt,
  cellAxes,
  cellScene,
  initialRotation,
  kindHue,
  latticePlanes,
  planeInCell,
  projectScene,
  Seen,
  type Sprite,
  seeCutSphere,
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
  const scene = cellScene(cubic, [
    { label: 'Al', radius: 1.5, positions: fcc },
  ]);
  // Nearest neighbours are half a face diagonal apart, which is too close
  // for spheres of half the radius of the atoms:
  const radius = 0.25 * 4 * Math.SQRT1_2;
  expect(scene.kinds).toMatchObject([{ label: 'Al', count: 4 }]);
  expect(scene.kinds[0]?.radius).toBeCloseTo(radius, 12);
  expect(scene.size).toBeCloseTo(2 * Math.sqrt(3) + radius, 12);
  // 8 corners and 6 faces:
  expect(scene.atoms).toHaveLength(14);
  expectVec(scene.atoms[0]?.position, [-2, -2, -2]);
  // Only the parts inside the cell are there: an eighth at a corner, and
  // a half on a face.
  const [corner, opposite] = [scene.atoms[0], scene.atoms[7]];
  expect(corner?.cuts).toHaveLength(3);
  expectVec(corner?.cuts[0], [1, 0, 0]);
  expectVec(corner?.cuts[1], [0, 1, 0]);
  expectVec(corner?.cuts[2], [0, 0, 1]);
  expectVec(opposite?.position, [2, 2, 2]);
  expectVec(opposite?.cuts[0], [-1, 0, 0]);
  const face = scene.atoms[8];
  expectVec(face?.position, [-2, 0, 0]);
  expect(face?.cuts).toHaveLength(1);
  expectVec(face?.cuts[0], [1, 0, 0]);

  // The edges stop at the atoms on the corners:
  expect(scene.edges).toHaveLength(12);
  expect(scene.edges.filter((e) => e.axis)).toHaveLength(3);
  expectVec(scene.edges[0]?.from, [-2 + radius, -2, -2]);
  expectVec(scene.edges[0]?.to, [2 - radius, -2, -2]);
  expect(scene.axes.map((x) => x.name)).toEqual(['a', 'b', 'c']);
  expectVec(scene.axes[1]?.end, [-2, 2, -2]);
  expectVec(scene.axes[1]?.direction, [0, 1, 0]);
});

test('atoms inside the cell are drawn once, and whole', () => {
  const scene = cellScene(cubic, [
    { label: 'Cs', radius: 2.4, positions: [[0.5, 0.5, 0.5]] },
    // Positions outside the cell, or within rounding of its boundary:
    { label: 'Cl', radius: 1, positions: [[1.25, -0.25, 0.999999999]] },
  ]);
  expect(scene.atoms.map((a) => a.kind)).toEqual([0, 1, 1]);
  expectVec(scene.atoms[0]?.position, [0, 0, 0]);
  expectVec(scene.atoms[1]?.position, [-1, 1, -2]);
  expectVec(scene.atoms[2]?.position, [-1, 1, 2]);
  expect(scene.atoms.map((a) => a.cuts.length)).toEqual([0, 1, 1]);
  expectVec(scene.atoms[2]?.cuts[0], [0, 0, -1]);
  // No atoms on the edges:
  expect(scene.edges).toHaveLength(12);
  expectVec(scene.edges[0]?.to, [2, -2, -2]);
});

test('larger atoms are drawn larger, and none touch', () => {
  const cell = { ...cubic, a: 3, b: 3, c: 3 };
  const atoms = [
    { label: 'U', radius: 1.8, positions: [[0, 0, 0]] as Vec3[] },
    { label: 'H', radius: 0.3, positions: [[0.5, 0.5, 0.5]] as Vec3[] },
    { label: 'O', radius: 0.6, positions: [[0.5, 0, 0]] as Vec3[] },
  ];
  const scene = cellScene(cell, atoms);
  const [u, h, o] = scene.kinds.map((k) => k.radius);
  if (!u || !h || !o) throw new Error('No radii');
  expect(u / h).toBeCloseTo(6, 12);
  expect(o / h).toBeCloseTo(2, 12);
  // U and O are closest, 1.5 apart:
  expect(u + o).toBeCloseTo(0.5 * 1.5, 12);
  // An atom on an edge splits it:
  expect(scene.edges).toHaveLength(12 + 4);
  expectVec(scene.edges[0]?.from, [-1.5 + u, -1.5, -1.5]);
  expectVec(scene.edges[0]?.to, [-o, -1.5, -1.5]);
  expectVec(scene.edges[1]?.from, [o, -1.5, -1.5]);

  // With room enough, spheres have half the radius of their atoms:
  const big = { ...cubic, a: 20, b: 20, c: 20 };
  expect(cellScene(big, atoms).kinds.map((k) => k.radius)).toEqual([
    0.9, 0.15, 0.3,
  ]);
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
  const scene = cellScene(cubic, [
    { label: 'Al', radius: 1.5, positions: fcc },
  ]);
  const sprites = projectScene(scene, initialRotation(), 400, 300);
  const atoms = sprites.flatMap((s) => (s.type === 'atom' ? s : []));
  expect(atoms).toHaveLength(14);
  expect(sprites.filter((s) => s.type === 'line').length).toBeGreaterThan(50);
  expect(
    sprites.flatMap((s) => (s.type === 'label' ? s.text : [])).sort(),
  ).toEqual(['a', 'b', 'c']);
  // From far to near, with the names last, and all of it on the screen:
  expect(sprites.slice(-3).every((s) => s.type === 'label')).toBe(true);
  const solid = sprites.slice(0, -3);
  for (let i = 1; i < solid.length; i++)
    expect(solid[i]?.depth).toBeGreaterThanOrEqual(solid[i - 1]?.depth ?? 0);
  for (const s of sprites) {
    if (s.type === 'line' || s.type === 'plane') continue;
    const r = s.type === 'atom' ? s.r : 0;
    expect(s.x - r).toBeGreaterThan(0);
    expect(s.x + r).toBeLessThan(400);
    expect(s.y - r).toBeGreaterThan(0);
    expect(s.y + r).toBeLessThan(300);
  }
  // Nearer atoms look larger:
  expect(atoms.at(-1)?.r).toBeGreaterThan(atoms[0]?.r ?? 0);
  // Cuts are unit vectors as seen on the screen. The nearest corner is cut
  // by the three faces towards the viewer, and the farthest by those away:
  for (const a of atoms)
    for (const m of a.cuts) expect(Math.hypot(...m)).toBeCloseTo(1, 12);
  expect(atoms.at(-1)?.cuts.map((m) => m[2] < 0)).toEqual([true, true, true]);
  expect(atoms[0]?.cuts.map((m) => m[2] > 0)).toEqual([true, true, true]);
  // Zooming is about the centre of the screen:
  const zoomed = projectScene(scene, initialRotation(), 400, 300, { zoom: 2 });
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

test('the scene without perspective, and with kinds of atoms hidden', () => {
  const scene = cellScene(cubic, [
    { label: 'Na', radius: 1.2, positions: fcc },
    { label: 'Cl', radius: 0.8, positions: [[0.5, 0.5, 0.5]] },
  ]);
  const atomsOf = (sprites: ReturnType<typeof projectScene>) =>
    sprites.flatMap((s) => (s.type === 'atom' ? s : []));
  const rotation = initialRotation();
  const flat = projectScene(scene, rotation, 400, 300, { orthographic: true });
  const atoms = atomsOf(flat);
  expect(atoms).toHaveLength(15);
  // Atoms of a kind all look the same size, however far away, and the one
  // at the centre looks the same as with perspective:
  const radii = (kind: number) =>
    atoms.filter((a) => a.kind === kind).map((a) => a.r);
  expect(Math.max(...radii(0))).toBeCloseTo(Math.min(...radii(0)), 10);
  const centre = (sprites: ReturnType<typeof projectScene>) =>
    atomsOf(sprites).find((a) => a.kind === 1);
  const withPerspective = projectScene(scene, rotation, 400, 300);
  expect(centre(flat)?.r).toBeCloseTo(centre(withPerspective)?.r ?? 0, 10);
  // Parallel edges stay parallel, as seen in the pieces of their lines:
  const slopes = new Set(
    flat.flatMap((s) =>
      s.type === 'line' && !s.axis
        ? (Math.atan2(s.y2 - s.y1, s.x2 - s.x1) + Math.PI).toFixed(6)
        : [],
    ),
  );
  expect(slopes.size).toBeLessThanOrEqual(6);
  // All cuts are seen along the same line of sight:
  const cuts = (sprites: ReturnType<typeof projectScene>) =>
    atomsOf(sprites)
      .filter((a) => a.cuts.length === 1)
      .map((a) => Math.abs(a.cuts[0]?.[2] ?? 0).toFixed(6));
  expect(new Set(cuts(flat)).size).toBe(3);
  expect(new Set(cuts(withPerspective)).size).toBeGreaterThan(3);

  // Hidden kinds are left out, and nothing else changes:
  const hidden = new Set([0]);
  const few = projectScene(scene, rotation, 400, 300, { hidden });
  expect(atomsOf(few).map((a) => a.kind)).toEqual([1]);
  expect(few.length).toBe(withPerspective.length - 14);
  expect(centre(few)).toEqual(centre(withPerspective));
  const none = projectScene(scene, rotation, 400, 300, {
    hidden: new Set([0, 1]),
  });
  expect(atomsOf(none)).toHaveLength(0);
  expect(none.filter((s) => s.type === 'label')).toHaveLength(3);
});

test('what is seen of a cut sphere', () => {
  const normal: Vec3 = [0, 0, 0];
  const see = (u: number, v: number, cuts: Vec3[]) =>
    seeCutSphere(u, v, cuts, 0.05, normal);
  // A whole sphere:
  expect(see(0, 0, [])).toBe(Seen.sphere);
  expect(normal).toEqual([0, 0, 1]);
  expect(see(0.6, 0, [])).toBe(Seen.sphere);
  expectVec(normal, [0.6, 0, 0.8]);
  expect(see(0.8, 0.7, [])).toBe(Seen.nothing);

  // The right half, seen from the side: nothing to the left.
  const right: Vec3 = [1, 0, 0];
  expect(see(0.5, 0.2, [right])).toBe(Seen.sphere);
  expect(see(-0.5, 0.2, [right])).toBe(Seen.nothing);
  // The far half: its flat face is seen, all over the disc.
  const far: Vec3 = [0, 0, -1];
  expect(see(-0.5, 0.2, [far])).toBe(Seen.cut);
  expectVec(normal, [0, 0, 1]);
  // The near half looks like the whole sphere:
  expect(see(-0.5, 0.2, [[0, 0, 1]])).toBe(Seen.sphere);
  // A half tilted away from the viewer: its face is seen on one side, and
  // the sphere beyond the face on the other.
  const tilted: Vec3 = [Math.SQRT1_2, 0, -Math.SQRT1_2];
  expect(see(-0.5, 0, [tilted])).toBe(Seen.cut);
  expectVec(normal, [-Math.SQRT1_2, 0, Math.SQRT1_2]);
  expect(see(0.9, 0, [tilted])).toBe(Seen.sphere);
  expect(see(-0.9, 0, [tilted])).toBe(Seen.nothing);

  // A quarter, with both faces towards the viewer: the crease between
  // them runs up the middle.
  const left: Vec3 = [-Math.SQRT1_2, 0, -Math.SQRT1_2];
  expect(see(-0.3, 0.5, [tilted, left])).toBe(Seen.cut);
  expectVec(normal, [-Math.SQRT1_2, 0, Math.SQRT1_2]);
  expect(see(0.3, 0.5, [tilted, left])).toBe(Seen.cut);
  expectVec(normal, [Math.SQRT1_2, 0, Math.SQRT1_2]);
  expect(see(0.01, 0.5, [tilted, left])).toBe(Seen.crease);
  // Its opposite quarter hides the crease behind the sphere:
  const opposite = [tilted, left].map((m): Vec3 => [-m[0], -m[1], -m[2]]);
  expect(see(0.01, 0.5, opposite)).toBe(Seen.sphere);
  // An eighth of which nothing is there along the line of sight:
  expect(see(0.5, 0.5, [right, [-1, 0, 0]])).toBe(Seen.nothing);
});

test('colours of the kinds of atoms differ', () => {
  const hues = [0, 1, 2, 3, 4, 5].map(kindHue);
  for (const [i, h] of hues.entries())
    for (const g of hues.slice(0, i)) {
      const d = Math.abs(h - g);
      expect(Math.min(d, 360 - d)).toBeGreaterThan(25);
    }
});

test('normals and spacings of lattice planes', () => {
  const cubic = { a: 4, b: 4, c: 4, alpha: 90, beta: 90, gamma: 90 };
  const p111 = latticePlanes(cubic, [1, 1, 1]);
  expectVec(p111.normal, [
    1 / Math.sqrt(3),
    1 / Math.sqrt(3),
    1 / Math.sqrt(3),
  ]);
  expect(p111.dspacing).toBeCloseTo(4 / Math.sqrt(3));
  expectVec(latticePlanes(cubic, [0, -2, 0]).normal, [0, -1, 0]);
  expect(latticePlanes(cubic, [0, -2, 0]).dspacing).toBeCloseTo(2);
  // Hexagonal: (1 0 0) planes are spaced by a sqrt(3)/2, and their normal
  // is at a right angle to b and c.
  const hexagonal = { a: 3, b: 3, c: 5, alpha: 90, beta: 90, gamma: 120 };
  const p100 = latticePlanes(hexagonal, [1, 0, 0]);
  expect(p100.dspacing).toBeCloseTo((3 * Math.sqrt(3)) / 2);
  expectVec(p100.normal, [Math.sqrt(3) / 2, 0.5, 0]);
  expectVec(latticePlanes(hexagonal, [0, 0, 2]).normal, [0, 0, 1]);
});

test('the atom at a point is the nearest one drawn there', () => {
  const atom = (atom: number, x: number, depth: number): Sprite => ({
    type: 'atom',
    atom,
    ringed: false,
    faint: false,
    kind: 0,
    x,
    y: 0,
    r: 2,
    cuts: [],
    depth,
  });
  // (drawn from far to near)
  const sprites = [atom(0, 0, 2), atom(1, 1, 1)];
  expect(atomAt(sprites, 0, 0)).toBe(1);
  expect(atomAt(sprites, -1.5, 0)).toBe(0);
  expect(atomAt(sprites, 5, 0)).toBeUndefined();
});

test('lattice planes in the cell', () => {
  // Through the middle where there is one, else a face:
  const x = (corners: Vec3[]) => corners.map((p) => p[0]);
  const square = planeInCell(cubic, [2, 0, 0]);
  expect(square).toHaveLength(4);
  for (const v of x(square)) expect(v).toBeCloseTo(0, 12);
  for (const v of x(planeInCell(cubic, [1, 0, 0])))
    expect(v).toBeCloseTo(2, 12);
  expect(planeInCell(cubic, [1, 1, 1])).toHaveLength(3);
  // (a diagonal plane, through edges along c)
  const diagonal = planeInCell(cubic, [1, -1, 0]);
  expect(diagonal).toHaveLength(4);
  for (const p of diagonal) expect(p[0]).toBeCloseTo(p[1], 12);
  // The corners go round the plane, so its edges do not cross:
  const [p, q, r, s] = diagonal;
  if (!p || !q || !r || !s) throw new Error('corners');
  const d = (u: Vec3, v: Vec3) =>
    Math.hypot(u[0] - v[0], u[1] - v[1], u[2] - v[2]);
  expect(d(p, r)).toBeGreaterThan(d(p, q));
  expect(d(p, r)).toBeGreaterThan(d(p, s));
});

test('a plane covers what is behind it', () => {
  const scene = cellScene(cubic, [
    { label: 'Al', radius: 1.5, positions: fcc },
  ]);
  const plane = planeInCell(cubic, [2, 0, 0]);
  const sprites = projectScene(scene, initialRotation(), 400, 300, { plane });
  const at = sprites.findIndex((s) => s.type === 'plane');
  expect(at).toBeGreaterThan(0);
  // (atoms on the side of the viewer, or in the plane, come after it)
  const after = sprites.slice(at + 1).filter((s) => s.type === 'atom');
  const before = sprites.slice(0, at).filter((s) => s.type === 'atom');
  expect(after.length).toBeGreaterThan(0);
  expect(before.length).toBeGreaterThan(0);
  const frac = (s: Sprite) =>
    s.type === 'atom' ? (scene.atoms[s.atom]?.frac[0] ?? -1) : -1;
  const inPlane = sprites.filter((s) => frac(s) === 0.5);
  for (const s of inPlane) expect(sprites.indexOf(s)).toBeGreaterThan(at);
});
