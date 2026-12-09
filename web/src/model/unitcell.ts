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

// The atoms of one kind, with their radius (angstrom) and their positions
// in the cell as fractions of the cell axes, with the site of each if
// known (see MaterialInfo).
export interface CellAtoms {
  label: string;
  radius: number;
  positions: Vec3[];
  sites?: number[];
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

// The normal of the lattice planes with the given Miller indices (a unit
// vector, in the frame of cellAxes), and the distance between the planes
// (angstrom).
export function latticePlanes(
  cell: Cell,
  hkl: Vec3,
): { normal: Vec3; dspacing: number } {
  const [a, b, c] = cellAxes(cell);
  const volume = dot(a, cross(b, c));
  // The vectors of the reciprocal lattice (without factors of 2 pi):
  const reciprocal = [cross(b, c), cross(c, a), cross(a, b)].map((v) =>
    mul(v, 1 / volume),
  );
  const g = reciprocal.reduce<Vec3>(
    (sum, v, i) => add(sum, mul(v, hkl[i] ?? 0)),
    [0, 0, 0],
  );
  const length = norm(g);
  return { normal: mul(g, 1 / length), dspacing: 1 / length };
}

// A lattice plane with the given Miller indices, where it cuts the cell
// near its middle: the plane h u + k v + l w = n (u, v, w: fractions of
// the cell axes) with n the whole number nearest to the middle of the
// values in the cell (a face of the cell for planes such as 1 0 0). Its
// corners, in order around it, in the frame of the scenes (see cellScene).
export function planeInCell(cell: Cell, hkl: Vec3): Vec3[] {
  const [a, b, c] = cellAxes(cell);
  const place = (f: Vec3): Vec3 =>
    add(add(mul(a, f[0] - 0.5), mul(b, f[1] - 0.5)), mul(c, f[2] - 0.5));
  const corners: Vec3[] = [];
  for (const u of [0, 1])
    for (const v of [0, 1]) for (const w of [0, 1]) corners.push([u, v, w]);
  const values = corners.map((f) => dot(hkl, f));
  const n = Math.round((Math.min(...values) + Math.max(...values)) / 2);
  // Where the plane meets the edges of the cell (both ends of an edge in
  // it):
  const points: Vec3[] = [];
  for (const [i, p] of corners.entries())
    for (const [j, q] of corners.entries()) {
      const along = [0, 1, 2].filter((k) => p[k] !== q[k]);
      if (along.length !== 1 || i > j) continue;
      const vp = (values[i] ?? 0) - n;
      const vq = (values[j] ?? 0) - n;
      if (vp * vq > 0 || vp === vq) {
        if (vp === 0 && vq === 0) points.push(place(p), place(q));
        continue;
      }
      const t = vp / (vp - vq);
      points.push(place(add(p, mul(sub(q, p), t))));
    }
  const corner: Vec3[] = [];
  for (const p of points)
    if (!corner.some((q) => norm(sub(p, q)) < 1e-9)) corner.push(p);
  if (corner.length < 3) return [];
  // In order of the angle around their middle:
  const middle = mul(
    corner.reduce<Vec3>((s, p) => add(s, p), [0, 0, 0]),
    1 / corner.length,
  );
  const { normal } = latticePlanes(cell, hkl);
  const e1 = sub(corner[0] ?? middle, middle);
  const e2 = cross(normal, e1);
  const angle = (p: Vec3) => {
    const d = sub(p, middle);
    return Math.atan2(dot(d, e2), dot(d, e1));
  };
  return corner.sort((p, q) => angle(p) - angle(q));
}

// What to draw. Positions are in angstrom, relative to the centre of the
// cell.
export interface CellScene {
  // The kinds of atoms, with the number of each in the cell, the number of
  // positions of each site (if the sites are known), and the radius of the
  // spheres drawn for them: a share of the radius of the atoms, the same for
  // all kinds, which keeps the spheres apart.
  kinds: { label: string; count: number; radius: number; sites: number[] }[];
  // The atoms drawn, each with the index of its kind, its site (-1 if not
  // known) and its position in the cell as fractions of the cell axes. Those
  // on the faces, edges and corners of the cell are shared with the
  // neighbouring cells. They are drawn at all such places of this cell, each
  // time as the part of the sphere inside the cell: cuts holds, for each face
  // which the atom is on, the direction from that face into the cell (unit
  // vectors).
  atoms: {
    kind: number;
    site: number;
    frac: Vec3;
    position: Vec3;
    cuts: Vec3[];
  }[];
  // The edges of the cell, apart from where they run inside atoms (those
  // are cut along them). The edges along the cell axes, from their common
  // corner, are marked.
  edges: { from: Vec3; to: Vec3; axis: boolean }[];
  // The cell axes: where they end, and their directions (unit vectors).
  axes: { name: 'a' | 'b' | 'c'; end: Vec3; direction: Vec3 }[];
  // Radius of a sphere around the centre which holds everything.
  size: number;
  cell: Cell;
}

// Positions closer than this to a boundary of the cell (as a fraction of
// the axis) are taken to be on it.
const onBoundary = 1e-6;

// Spheres have this share of the radius of their atoms, unless they would
// then take up more than the other share of the distance between two atoms.
const sphereShare = 0.5;
const fill = 0.5;

export function cellScene(cell: Cell, atoms: CellAtoms[]): CellScene {
  const axes = cellAxes(cell);
  const [a, b, c] = axes;
  const place = (f: Vec3): Vec3 =>
    add(add(mul(a, f[0] - 0.5), mul(b, f[1] - 0.5)), mul(c, f[2] - 0.5));
  // The directions into the cell from its faces through the origin:
  const inward = [cross(b, c), cross(c, a), cross(a, b)].map((n, i) =>
    mul(n, Math.sign(dot(n, axes[i] ?? n)) / norm(n)),
  );

  // Fractional coordinates are exactly 0 or 1 on the boundary, and never
  // so inside.
  const drawn: CellScene['atoms'] = [];
  atoms.forEach((kind, k) => {
    for (const [n, pos] of kind.positions.entries()) {
      const site = kind.sites?.[n] ?? -1;
      // Each coordinate within [0,1), and also at 1 if it is at 0:
      const inCell = pos.map((x) => {
        const w = x - Math.floor(x);
        return w > 1 - onBoundary || w < onBoundary ? 0 : w;
      }) as Vec3;
      const options = inCell.map((w) => (w === 0 ? [0, 1] : [w]));
      for (const x of options[0] ?? [])
        for (const y of options[1] ?? [])
          for (const z of options[2] ?? []) {
            const frac: Vec3 = [x, y, z];
            const cuts = inward.flatMap((n, i) =>
              frac[i] === 0 ? [n] : frac[i] === 1 ? [mul(n, -1)] : [],
            );
            drawn.push({
              kind: k,
              site,
              frac,
              position: place(frac),
              cuts,
            });
          }
    }
  });

  // Spheres are kept apart: both those drawn, and those of an atom and its
  // copies in the neighbouring cells.
  const weights = atoms.map((k) => Math.max(k.radius, 1e-99));
  const largest = Math.max(...weights);
  let scale = Math.min(
    sphereShare,
    (fill * Math.min(cell.a, cell.b, cell.c)) / (2 * largest),
  );
  for (let i = 0; i < drawn.length; i++)
    for (let j = 0; j < i; j++) {
      const p = drawn[i];
      const q = drawn[j];
      if (!p || !q) continue;
      const w = (weights[p.kind] ?? 0) + (weights[q.kind] ?? 0);
      scale = Math.min(scale, (fill * norm(sub(p.position, q.position))) / w);
    }
  const radii = weights.map((w) => scale * w);

  const edges: CellScene['edges'] = [];
  for (const axis of [0, 1, 2] as const) {
    const [j, k] = [(axis + 1) % 3, (axis + 2) % 3] as [number, number];
    const length = norm(axes[axis]);
    for (const u of [0, 1])
      for (const v of [0, 1]) {
        const at = (t: number) => {
          const frac: Vec3 = [0, 0, 0];
          frac[axis] = t;
          frac[j] = u;
          frac[k] = v;
          return place(frac);
        };
        // The stretches inside atoms on the edge are left out:
        const inside = drawn
          .filter((d) => d.frac[j] === u && d.frac[k] === v)
          .map((d) => {
            const half = (radii[d.kind] ?? 0) / length;
            return [d.frac[axis] - half, d.frac[axis] + half] as const;
          })
          .sort((p, q) => p[0] - q[0]);
        let start = 0;
        const keep = (to: number) => {
          if (to > start)
            edges.push({ from: at(start), to: at(to), axis: u + v === 0 });
        };
        for (const [lo, hi] of inside) {
          keep(Math.min(lo, 1));
          start = Math.max(start, hi);
        }
        keep(1);
      }
  }
  const corners = [0, 1].flatMap((i) =>
    [0, 1].flatMap((j) => [0, 1].map((k) => place([i, j, k]))),
  );
  const names = ['a', 'b', 'c'] as const;
  return {
    kinds: atoms.map((k, i) => ({
      label: k.label,
      count: k.positions.length,
      radius: radii[i] ?? 0,
      sites: (k.sites ?? []).reduce<number[]>((n, s) => {
        n[s] = (n[s] ?? 0) + 1;
        return n;
      }, []),
    })),
    atoms: drawn,
    edges,
    axes: axes.map((axis, i) => {
      const frac: Vec3 = [0, 0, 0];
      frac[i] = 1;
      return {
        name: names[i] ?? 'a',
        end: place(frac),
        direction: mul(axis, 1 / norm(axis)),
      };
    }),
    size: Math.max(...corners.map(norm)) + Math.max(...radii, 0),
    cell,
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
// distance towards the viewer from the centre of the scene (angstrom). The
// cuts of an atom are given with respect to the screen as seen at the atom:
// x to the right, y upwards and z towards the viewer. An atom has the
// index of the atom in the scene, and whether it is on the site picked
// (ringed) or on another while one is picked (faint).
export type Sprite = { depth: number } & (
  | {
      type: 'atom';
      atom: number;
      ringed: boolean;
      faint: boolean;
      kind: number;
      x: number;
      y: number;
      r: number;
      cuts: Vec3[];
    }
  | {
      type: 'line';
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      axis: boolean;
    }
  | { type: 'label'; text: string; x: number; y: number }
  | { type: 'plane'; points: { x: number; y: number }[] }
);

// How a scene is looked at.
export interface SceneView {
  // Enlargement (1 if absent): without it, the scene fits on the screen
  // however it is turned.
  zoom?: number;
  // Without perspective, what is farther away does not look smaller, and
  // parallel lines stay parallel.
  orthographic?: boolean;
  // Kinds of atoms (indices) which are not shown.
  hidden?: ReadonlySet<number>;
  // A site picked, whose atoms get rings while the others fade.
  picked?: { kind: number; site: number };
  // A plane shown, by its corners (see planeInCell).
  plane?: Vec3[];
}

// The scene as seen on a screen of the given size, in the order to draw it:
// from the farthest to the nearest, so that what is in front covers what is
// behind, and then the names of the axes. Lines are cut into pieces for
// this. With a plane, what is behind it is drawn before it, and the rest
// after it (atoms by their centres, those in the plane after it).
export function projectScene(
  scene: CellScene,
  rotation: Rotation,
  width: number,
  height: number,
  view: SceneView = {},
): Sprite[] {
  const { zoom = 1, orthographic = false, hidden, picked, plane } = view;
  // Seen from a distance, with a little perspective. The size at the
  // centre of the scene is the same without perspective:
  const distance = 5 * scene.size;
  const nearest = distance / (distance - scene.size);
  const fit = (0.5 * Math.min(width, height)) / (1.2 * nearest * scene.size);
  const scale = zoom * fit;
  const turned = (p: Vec3): Vec3 => [
    dot(rotation[0], p),
    dot(rotation[1], p),
    dot(rotation[2], p),
  ];
  const see = (p: Vec3) => {
    const [px, py, depth] = turned(p);
    const f = orthographic ? scale : (scale * distance) / (distance - depth);
    return { x: width / 2 + f * px, y: height / 2 - f * py, f, depth };
  };

  const shown = scene.atoms.flatMap((a, atom) =>
    hidden?.has(a.kind) ? [] : { ...a, atom },
  );
  const sprites: Sprite[] = shown.map(
    ({ atom, kind, site, position, cuts }) => {
      const { x, y, f, depth } = see(position);
      const r = f * (scene.kinds[kind]?.radius ?? 0);
      const ringed = picked?.kind === kind && picked.site === site;
      const faint = !!picked && !ringed;
      const common = {
        type: 'atom',
        atom,
        ringed,
        faint,
        kind,
        x,
        y,
        r,
        depth,
      } as const;
      if (!cuts.length) return { ...common, cuts };
      // With perspective, the line of sight differs from atom to atom:
      const [px, py, pz] = turned(position);
      const toViewer: Vec3 = orthographic
        ? [0, 0, 1]
        : [-px, -py, distance - pz];
      const ez = mul(toViewer, 1 / norm(toViewer));
      const ex0 = sub([1, 0, 0], mul(ez, ez[0]));
      const ex = mul(ex0, 1 / norm(ex0));
      const ey = cross(ez, ex);
      const local = cuts.map((m): Vec3 => {
        const t = turned(m);
        return [dot(t, ex), dot(t, ey), dot(t, ez)];
      });
      return { ...common, cuts: local };
    },
  );
  const pieceLength = scene.size / 8;
  // (where the pieces of lines are, for the side of a plane they are on)
  const lineMiddles = new Map<Sprite, Vec3>();
  for (const { from, to, axis } of scene.edges) {
    const pieces = Math.max(1, Math.ceil(norm(sub(to, from)) / pieceLength));
    const step = mul(sub(to, from), 1 / pieces);
    for (let i = 0; i < pieces; i++) {
      const p = see(add(from, mul(step, i)));
      const q = see(add(from, mul(step, i + 1)));
      const line: Sprite = {
        type: 'line',
        x1: p.x,
        y1: p.y,
        x2: q.x,
        y2: q.y,
        axis,
        depth: (p.depth + q.depth) / 2,
      };
      sprites.push(line);
      lineMiddles.set(line, add(from, mul(step, i + 0.5)));
    }
  }
  // The name of an axis goes beyond its end, clear of an atom there:
  const beyond =
    Math.max(...scene.kinds.map((k) => k.radius), 0) + 0.07 * scene.size;
  for (const { name, end, direction } of scene.axes) {
    const { x, y, depth } = see(add(end, mul(direction, beyond)));
    sprites.push({ type: 'label', text: name, x, y, depth });
  }
  // The side of the plane of each sprite: 0 behind, 2 in front.
  const side = new Map<Sprite, number>();
  const [p0, p1, p2] = plane ?? [];
  if (plane && p0 && p1 && p2) {
    const normal = turned(cross(sub(p1, p0), sub(p2, p0)));
    const origin = turned(p0);
    const eye: Vec3 = orthographic ? add(origin, [0, 0, 1]) : [0, 0, distance];
    const viewer = Math.sign(dot(normal, sub(eye, origin)));
    const tolerance = 1e-9 * norm(normal) * scene.size;
    const sideOf = (p: Vec3) =>
      dot(normal, sub(turned(p), origin)) * viewer >= -tolerance ? 2 : 0;
    for (const s of sprites)
      if (s.type === 'atom') {
        const atom = scene.atoms[s.atom];
        if (atom) side.set(s, sideOf(atom.position));
      }
    lineMiddles.forEach((m, s) => {
      side.set(s, sideOf(m));
    });
    const points = plane.map((p) => {
      const { x, y } = see(p);
      return { x, y };
    });
    const planeSprite: Sprite = { type: 'plane', points, depth: 0 };
    side.set(planeSprite, 1);
    sprites.push(planeSprite);
  }
  // (names are drawn last, so that they can always be read)
  const order = (s: Sprite) => (s.type === 'label' ? 3 : (side.get(s) ?? 0));
  return sprites.sort((s, t) => order(s) - order(t) || s.depth - t.depth);
}

// The atom (index in the scene) seen at a point on the screen, if any: the
// nearest of those whose disc holds the point.
export function atomAt(sprites: Sprite[], x: number, y: number) {
  let found: number | undefined;
  for (const s of sprites)
    if (s.type === 'atom' && Math.hypot(s.x - x, s.y - y) <= s.r)
      found = s.atom;
  return found;
}

// What is seen of an atom at a point of its disc on the screen.
export const Seen = { nothing: 0, sphere: 1, cut: 2, crease: 3 } as const;

// Looks at a sphere of unit radius, of which only the part on the inner
// side of each cut is there (planes through the centre, given by their
// directions inwards), at the point (u, v) of its disc: u to the right, v
// upwards. The result tells what is seen: nothing, the surface of the
// sphere, the flat face of a cut, or a crease: where two such faces meet,
// to within the given distance. The direction which the surface seen faces
// is written to normal (z towards the viewer).
export function seeCutSphere(
  u: number,
  v: number,
  cuts: Vec3[],
  crease: number,
  normal: Vec3,
): number {
  const h2 = 1 - u * u - v * v;
  if (h2 <= 0) return Seen.nothing;
  // Along the line of sight, what is there lies between two heights:
  let top = Math.sqrt(h2);
  let bottom = -top;
  let face = -1;
  for (let i = 0; i < cuts.length; i++) {
    const m = cuts[i] as Vec3;
    const s = m[0] * u + m[1] * v;
    if (m[2] > 1e-9) bottom = Math.max(bottom, -s / m[2]);
    else if (m[2] < -1e-9) {
      const t = -s / m[2];
      if (t < top) {
        top = t;
        face = i;
      }
    } else if (s < 0) return Seen.nothing;
  }
  if (top < bottom) return Seen.nothing;
  if (face < 0) {
    normal[0] = u;
    normal[1] = v;
    normal[2] = top;
    return Seen.sphere;
  }
  const m = cuts[face] as Vec3;
  normal[0] = -m[0];
  normal[1] = -m[1];
  normal[2] = -m[2];
  for (let i = 0; i < cuts.length; i++) {
    const o = cuts[i] as Vec3;
    if (i !== face && o[0] * u + o[1] * v + o[2] * top < crease)
      return Seen.crease;
  }
  return Seen.cut;
}

// The colour for a kind of atom, as the angle of its hue (degrees). The
// kinds of a material get hues far apart.
export function kindHue(kind: number): number {
  return (215 + kind * 137.5) % 360;
}
