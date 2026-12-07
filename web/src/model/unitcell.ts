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

// Drawing of the unit cell of a crystal with its atoms, as seen from any
// side: what there is to draw, and where it ends up on the screen.

export type Vec3 = [number, number, number];

// The cell: lengths in angstrom, angles in degrees.
export interface Cell {
  a: number;
  b: number;
  c: number;
  alpha: number;
  beta: number;
  gamma: number;
}

// The atoms of one kind, with their positions in the cell as fractions of
// the cell axes.
export interface CellAtoms {
  label: string;
  positions: Vec3[];
}

const add = (u: Vec3, v: Vec3): Vec3 => [u[0] + v[0], u[1] + v[1], u[2] + v[2]];
const sub = (u: Vec3, v: Vec3): Vec3 => [u[0] - v[0], u[1] - v[1], u[2] - v[2]];
const mul = (u: Vec3, f: number): Vec3 => [u[0] * f, u[1] * f, u[2] * f];
const dot = (u: Vec3, v: Vec3) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
const norm = (u: Vec3) => Math.sqrt(dot(u, u));
const cross = (u: Vec3, v: Vec3): Vec3 => [
  u[1] * v[2] - u[2] * v[1],
  u[2] * v[0] - u[0] * v[2],
  u[0] * v[1] - u[1] * v[0],
];

// The axes of the cell as vectors (angstrom), with a along x and b in the
// xy-plane.
export function cellAxes(cell: Cell): [Vec3, Vec3, Vec3] {
  const rad = Math.PI / 180;
  const cosa = Math.cos(cell.alpha * rad);
  const cosb = Math.cos(cell.beta * rad);
  const cosg = Math.cos(cell.gamma * rad);
  const sing = Math.sin(cell.gamma * rad);
  const cy = (cosa - cosb * cosg) / sing;
  const cz = Math.sqrt(Math.max(0, 1 - cosb * cosb - cy * cy));
  return [
    [cell.a, 0, 0],
    [cell.b * cosg, cell.b * sing, 0],
    [cell.c * cosb, cell.c * cy, cell.c * cz],
  ];
}

// What to draw. Positions are in angstrom, relative to the centre of the
// cell.
export interface CellScene {
  // The kinds of atoms, with the number of each in the cell.
  kinds: { label: string; count: number }[];
  // The atoms drawn, each with the index of its kind. Those on the faces,
  // edges and corners of the cell are shared with the neighbouring cells,
  // and are drawn at all such places of this cell.
  atoms: { kind: number; position: Vec3 }[];
  // The 12 edges of the cell. Those along the cell axes (from their common
  // corner) are marked with the name of the axis.
  edges: { from: Vec3; to: Vec3; axis?: 'a' | 'b' | 'c' }[];
  // Radius of the spheres drawn for atoms. This is set by the smallest
  // distance between atoms, and is thus not the size of any atom.
  radius: number;
  // Radius of a sphere around the centre which holds everything.
  size: number;
}

// Positions closer than this to a boundary of the cell (as a fraction of
// the axis) are taken to be on it.
const onBoundary = 1e-6;

export function cellScene(cell: Cell, atoms: CellAtoms[]): CellScene {
  const axes = cellAxes(cell);
  const [a, b, c] = axes;
  const place = (f: Vec3): Vec3 =>
    add(add(mul(a, f[0] - 0.5), mul(b, f[1] - 0.5)), mul(c, f[2] - 0.5));

  const drawn: CellScene['atoms'] = [];
  atoms.forEach((kind, k) => {
    for (const pos of kind.positions) {
      // Each coordinate within [0,1), and also at 1 if it is at 0:
      const options = pos.map((x) => {
        const w = x - Math.floor(x);
        const w0 = w > 1 - onBoundary ? 0 : w;
        return w0 < onBoundary ? [0, 1] : [w0];
      });
      for (const x of options[0] ?? [])
        for (const y of options[1] ?? [])
          for (const z of options[2] ?? [])
            drawn.push({ kind: k, position: place([x, y, z]) });
    }
  });

  // Spheres are kept well apart: both those drawn, and those of an atom
  // and its copies in the neighbouring cells.
  let dmin = Math.min(cell.a, cell.b, cell.c);
  for (let i = 0; i < drawn.length; i++)
    for (let j = 0; j < i; j++) {
      const p = drawn[i]?.position;
      const q = drawn[j]?.position;
      if (p && q) dmin = Math.min(dmin, norm(sub(p, q)));
    }
  const radius = Math.min(0.8, Math.max(0.15, 0.22 * dmin));

  const corner = (i: number, j: number, k: number) => place([i, j, k]);
  const edges: CellScene['edges'] = [];
  const names = ['a', 'b', 'c'] as const;
  for (const axis of [0, 1, 2] as const)
    for (const u of [0, 1])
      for (const v of [0, 1]) {
        const from: Vec3 = [0, 0, 0];
        from[(axis + 1) % 3] = u;
        from[(axis + 2) % 3] = v;
        const to: Vec3 = [...from];
        to[axis] = 1;
        edges.push({
          from: corner(...from),
          to: corner(...to),
          ...(u === 0 && v === 0 ? { axis: names[axis] } : {}),
        });
      }
  const reach = Math.max(
    ...[0, 1].flatMap((i) =>
      [0, 1].flatMap((j) => [0, 1].map((k) => norm(corner(i, j, k)))),
    ),
  );
  return {
    kinds: atoms.map((k) => ({ label: k.label, count: k.positions.length })),
    atoms: drawn,
    edges,
    radius,
    size: reach + radius,
  };
}

// How the scene is turned: the rows are the directions, in the scene, of
// the screen's x axis (to the right), y axis (upwards) and of the line
// towards the viewer.
export type Rotation = [Vec3, Vec3, Vec3];

// The cell seen with c upwards, a towards the viewer and b to the right,
// turned a little so that all three show.
export function initialRotation(): Rotation {
  return turn(
    [
      [0, 1, 0],
      [0, 0, 1],
      [1, 0, 0],
    ],
    -0.45,
    0.3,
  );
}

// The rotation after turning the scene further, by angles (radians) around
// the upwards axis of the screen (which brings what faces the viewer to the
// right) and then around its axis to the right (which brings it down).
export function turn(
  rotation: Rotation,
  aroundUp: number,
  aroundRight: number,
): Rotation {
  const [x, y, z] = rotation;
  const cu = Math.cos(aroundUp);
  const su = Math.sin(aroundUp);
  const x1 = add(mul(x, cu), mul(z, su));
  const z1 = add(mul(x, -su), mul(z, cu));
  const cr = Math.cos(aroundRight);
  const sr = Math.sin(aroundRight);
  const y2 = add(mul(y, cr), mul(z1, -sr));
  // Kept orthonormal, so that rounding errors do not build up:
  const ex = mul(x1, 1 / norm(x1));
  const ez0 = cross(ex, y2);
  const ez = mul(ez0, 1 / norm(ez0));
  return [ex, cross(ez, ex), ez];
}

// Something to draw on the screen (in pixels, y downwards). Depth is the
// distance towards the viewer from the centre of the scene (angstrom).
export type Sprite = { depth: number } & (
  | { type: 'atom'; kind: number; x: number; y: number; r: number }
  | {
      type: 'line';
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      axis: boolean;
    }
  | { type: 'label'; text: string; x: number; y: number }
);

// The scene as seen on a screen of the given size, in the order to draw it:
// from the farthest to the nearest, so that what is in front covers what is
// behind, and then the names of the axes. Lines are cut into pieces for
// this. Without zoom (1), the scene fits on the screen however it is turned.
export function projectScene(
  scene: CellScene,
  rotation: Rotation,
  width: number,
  height: number,
  zoom = 1,
): Sprite[] {
  // Seen from a distance, with a little perspective:
  const distance = 5 * scene.size;
  const nearest = distance / (distance - scene.size);
  const fit = (0.5 * Math.min(width, height)) / (1.2 * nearest * scene.size);
  const scale = zoom * fit;
  const see = (p: Vec3) => {
    const depth = dot(rotation[2], p);
    const f = (scale * distance) / (distance - depth);
    return {
      x: width / 2 + f * dot(rotation[0], p),
      y: height / 2 - f * dot(rotation[1], p),
      f,
      depth,
    };
  };

  const sprites: Sprite[] = scene.atoms.map(({ kind, position }) => {
    const { x, y, f, depth } = see(position);
    return { type: 'atom', kind, x, y, r: f * scene.radius, depth };
  });
  const pieces = 16;
  for (const { from, to, axis } of scene.edges) {
    const step = mul(sub(to, from), 1 / pieces);
    for (let i = 0; i < pieces; i++) {
      const p = see(add(from, mul(step, i)));
      const q = see(add(from, mul(step, i + 1)));
      sprites.push({
        type: 'line',
        x1: p.x,
        y1: p.y,
        x2: q.x,
        y2: q.y,
        axis: axis !== undefined,
        depth: (p.depth + q.depth) / 2,
      });
    }
    if (axis) {
      // The name of the axis goes beyond its end, clear of an atom there:
      const along = mul(step, 1 / norm(step));
      const beyond = scene.radius + 0.07 * scene.size;
      const { x, y, depth } = see(add(to, mul(along, beyond)));
      sprites.push({ type: 'label', text: axis, x, y, depth });
    }
  }
  // (names are drawn last, so that they can always be read)
  const order = (s: Sprite) => (s.type === 'label' ? 1 : 0);
  return sprites.sort((s, t) => order(s) - order(t) || s.depth - t.depth);
}

// The colour for a kind of atom, as the angle of its hue (degrees). The
// kinds of a material get hues far apart.
export function kindHue(kind: number): number {
  return (215 + kind * 137.5) % 360;
}
