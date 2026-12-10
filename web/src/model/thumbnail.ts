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

// Small pictures of plots and unit cells, for the cards of the landing
// page: made at build time, they are kept as SVG paths in a box of the
// given size, without axes, labels or anything else to read.

import { elementPlace, lastElement } from './periodictable';
import type { PlotSpec } from './plot';
import { type CellScene, initialRotation, projectScene } from './unitcell';

export type Mark =
  // (colours as in curves of plots)
  | { type: 'line'; d: string; colour: string | number; dashed?: boolean }
  | { type: 'fill'; d: string; colour: string | number }
  // (drawn as dots at the points of the path)
  | { type: 'points'; d: string; colour: string | number }
  | { type: 'atom'; x: number; y: number; r: number; kind: number }
  | { type: 'edges'; d: string; axis: boolean }
  // (a cell of a table, from faint (0) to full (1))
  | { type: 'cell'; x: number; y: number; w: number; h: number; shade: number };

export interface Thumbnail {
  width: number;
  height: number;
  marks: Mark[];
  // Whether it is a plot, with lines for its axes.
  axes?: boolean;
}

type Point = [number, number];

// Positions are rounded to this (pixels), and lines drop points which
// stray less than it from them.
const precision = 0.2;

const fmt = (v: number) => `${+v.toFixed(1)}`;

function path(points: Point[], close = false): string {
  const d = points
    .map(([x, y], i) => `${i ? 'L' : 'M'}${fmt(x)} ${fmt(y)}`)
    .join('');
  return close ? `${d}Z` : d;
}

// The line simplified, keeping its shape to within the precision.
function simplify(points: Point[]): Point[] {
  if (points.length < 3) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length) {
    const [i, j] = stack.pop() ?? [0, 0];
    const [ax, ay] = points[i] ?? [0, 0];
    const [bx, by] = points[j] ?? [0, 0];
    const length = Math.hypot(bx - ax, by - ay);
    let [worst, at] = [0, -1];
    for (let k = i + 1; k < j; k++) {
      const [px, py] = points[k] ?? [0, 0];
      const off = length
        ? Math.abs((bx - ax) * (ay - py) - (ax - px) * (by - ay)) / length
        : Math.hypot(px - ax, py - ay);
      if (off > worst) [worst, at] = [off, k];
    }
    if (worst > precision) {
      keep[at] = 1;
      stack.push([i, at], [at, j]);
    }
  }
  return points.filter((_, k) => keep[k]);
}

// The range of an axis: as given, or else that of the values (positive
// ones only, on a logarithmic axis).
function axisRange(
  given: [number | null, number | null] | undefined,
  values: ArrayLike<number>[],
  log: boolean,
): [number, number] {
  let [lo, hi] = [Infinity, -Infinity];
  for (const vs of values)
    for (let i = 0; i < vs.length; i++) {
      const v = vs[i] ?? Number.NaN;
      if (Number.isFinite(v) && (!log || v > 0)) {
        lo = Math.min(lo, v);
        hi = Math.max(hi, v);
      }
    }
  return [given?.[0] ?? lo, given?.[1] ?? hi];
}

function scale(
  [lo, hi]: [number, number],
  log: boolean,
  from: number,
  to: number,
) {
  const f = log ? Math.log10 : (v: number) => v;
  const [a, b] = [f(lo), f(hi)];
  return (v: number) => from + ((to - from) * (f(v) - a)) / (b - a || 1);
}

export function plotThumbnail(
  spec: PlotSpec,
  width: number,
  height: number,
): Thumbnail {
  const logx = spec.x.scale === 'log';
  const logy = spec.y.scale === 'log';
  const xr = axisRange(
    spec.x.range,
    spec.curves.map((c) => c.x),
    logx,
  );
  const yr = axisRange(
    spec.y.range,
    spec.curves.map((c) => c.y),
    logy,
  );
  // (a margin keeps lines at the edges whole)
  const sx = scale(xr, logx, 1, width - 1);
  const sy = scale(yr, logy, height - 1, 1);
  const clamp = (v: number, lo: number, hi: number) =>
    Math.min(hi, Math.max(lo, v));
  const at = (x: number, y: number): Point | null => {
    if (!(logx ? x > 0 : Number.isFinite(x)) || Number.isNaN(y)) return null;
    // (zero on a logarithmic axis is at its bottom, and beyond)
    const py = logy && !(y > 0) ? height + 1 : sy(y);
    if (!Number.isFinite(py)) return null;
    return [sx(x), clamp(py, -1, height + 1)];
  };
  const inside = ([x, y]: Point) =>
    x >= 0 && x <= width && y >= 0 && y <= height;

  const marks: Mark[] = [];
  // The top of the last fill, which the next one is drawn down to.
  let below: Point[] | undefined;
  spec.curves.forEach((c, i) => {
    const colour = c.colour ?? i;
    const n = Math.min(c.x.length, c.y.length);
    const raw = Array.from({ length: n }, (_, k) =>
      at(c.x[k] ?? Number.NaN, c.y[k] ?? Number.NaN),
    );
    if (c.style === 'points') {
      const shown = raw.filter((p): p is Point => !!p && inside(p));
      // (one dot per spot)
      const seen = new Set<string>();
      const dots = shown.filter(([x, y]) => {
        const key = `${Math.round(x / precision)},${Math.round(y / precision)}`;
        return !seen.has(key) && !!seen.add(key);
      });
      if (dots.length)
        marks.push({
          type: 'points',
          d: dots.map(([x, y]) => `M${fmt(x)} ${fmt(y)}h0`).join(''),
          colour,
        });
      return;
    }
    if (c.style === 'steps' || c.style === 'fill') {
      // Each value holds up to the next x value.
      const top: Point[] = [];
      for (let k = 0; k + 1 < n; k++) {
        const [p, q] = [raw[k], raw[k + 1]];
        if (p && q) top.push(p, [q[0], p[1]]);
      }
      if (c.style === 'steps') {
        marks.push({ type: 'line', d: path(simplify(top)), colour });
        return;
      }
      const base: Point[] = below
        ? [...below].reverse()
        : [
            [top.at(-1)?.[0] ?? 0, height + 1],
            [top[0]?.[0] ?? 0, height + 1],
          ];
      below = top;
      marks.push({
        type: 'fill',
        d: path([...simplify(top), ...simplify(base)], true),
        colour,
      });
      return;
    }
    // Lines, interrupted where values are missing.
    const pieces: Point[][] = [[]];
    for (const p of raw)
      if (p) pieces.at(-1)?.push(p);
      else if (pieces.at(-1)?.length) pieces.push([]);
    const d = pieces
      .filter((p) => p.length > 1)
      .map((p) => path(simplify(p)))
      .join('');
    if (d)
      marks.push({
        type: 'line',
        d,
        colour,
        ...(c.style === 'dashes' && { dashed: true }),
      });
  });
  return { width, height, marks, axes: true };
}

// The unit cell as at first in its own view, as large as it fits, without
// the names of the axes (too small to read).
export function cellThumbnail(
  scene: CellScene,
  width: number,
  height: number,
): Thumbnail {
  const sprites = projectScene(scene, initialRotation(), width, height);
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  const extend = (x: number, y: number, r = 0) => {
    [x0, y0] = [Math.min(x0, x - r), Math.min(y0, y - r)];
    [x1, y1] = [Math.max(x1, x + r), Math.max(y1, y + r)];
  };
  for (const s of sprites)
    if (s.type === 'atom') extend(s.x, s.y, s.r);
    else if (s.type === 'line') {
      extend(s.x1, s.y1);
      extend(s.x2, s.y2);
    }
  // (a tall cell in a wide box is turned on its side)
  const [w, h] = [x1 - x0, y1 - y0];
  const side = (h - w) * (width - height) > 0;
  const f = side
    ? Math.min((width - 2) / h, (height - 2) / w)
    : Math.min((width - 2) / w, (height - 2) / h);
  const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2];
  const place = (x: number, y: number): Point =>
    side
      ? [width / 2 - f * (y - cy), height / 2 + f * (x - cx)]
      : [width / 2 + f * (x - cx), height / 2 + f * (y - cy)];
  const round = (v: number) => +v.toFixed(1);
  const marks: Mark[] = [];
  for (const s of sprites) {
    if (s.type === 'atom') {
      const [x, y] = place(s.x, s.y);
      marks.push({
        type: 'atom',
        x: round(x),
        y: round(y),
        r: round(f * s.r),
        kind: s.kind,
      });
    } else if (s.type === 'line') {
      const d = path([place(s.x1, s.y1), place(s.x2, s.y2)]);
      // (pieces drawn one after the other go in one path)
      const last = marks.at(-1);
      if (last?.type === 'edges' && last.axis === s.axis) last.d += d;
      else marks.push({ type: 'edges', d, axis: s.axis });
    }
  }
  return { width, height, marks };
}

// The periodic table, with the elements shaded by a number for each, by
// atomic number (such as of the materials which have them; on a
// logarithmic scale).
export function elementsThumbnail(
  numbers: Record<number, number>,
  width: number,
  height: number,
): Thumbnail {
  const most = Math.max(1, ...Object.values(numbers));
  // (18 columns, and 9 rows with half a row between the main table and
  // the two rows below it)
  const [w, h] = [width / 18, height / 9.5];
  const round = (v: number) => +v.toFixed(2);
  const marks: Mark[] = Array.from({ length: lastElement }, (_, k) => {
    const { row, column } = elementPlace(k + 1);
    const n = numbers[k + 1] ?? 0;
    return {
      type: 'cell',
      x: round(column * w),
      y: round((row < 7 ? row : row + 0.5) * h),
      w: round(w - 0.6),
      h: round(h - 0.6),
      shade: n > 0 ? round(Math.log1p(n) / Math.log1p(most)) : 0,
    };
  });
  return { width, height, marks };
}

// Atoms drawn as in unit cells (positions and radii in pixels).
export interface Disc {
  x: number;
  y: number;
  r: number;
  kind: number;
}
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

// Pseudo-random numbers in [0,1), the same each time for the same seed (a
// linear congruential generator: enough for pictures which look random).
export function randomNumbers(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

// Molecules (atoms relative to their centre) scattered in a box without
// overlapping, each turned by a random angle. With fill, the molecules are
// used again and again until no more fit; otherwise it is an error if one
// does not fit.
export function scatter(
  molecules: Disc[][],
  box: Box,
  random: () => number,
  { gap = 1, fill = false } = {},
): Disc[] {
  const placed: { x: number; y: number; r: number }[] = [];
  const discs: Disc[] = [];
  for (let i = 0, failures = 0; fill || i < molecules.length; ) {
    const atoms = molecules[i % molecules.length] ?? [];
    // (the radius of a circle around the molecule)
    const r = Math.max(...atoms.map((a) => Math.hypot(a.x, a.y) + a.r));
    const x = box.x + r + random() * (box.width - 2 * r);
    const y = box.y + r + random() * (box.height - 2 * r);
    if (placed.some((p) => Math.hypot(p.x - x, p.y - y) < p.r + r + gap)) {
      if (++failures < (fill ? 5000 : 200)) continue;
      if (fill) break;
      throw new Error('No room for all the molecules');
    }
    failures = 0;
    ++i;
    placed.push({ x, y, r });
    const turn = 2 * Math.PI * random();
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    for (const a of atoms)
      discs.push({
        ...a,
        x: x + c * a.x - s * a.y,
        y: y + s * a.x + c * a.y,
      });
  }
  return discs;
}

// Atoms on a square lattice turned by an angle (radians), with the kind of
// atom chosen by (i + j) for lattice site (i, j): those which lie wholly in
// the box and where inside(x, y) holds.
export function lattice(
  box: Box,
  spacing: number,
  angle: number,
  r: number,
  kindOf: (n: number) => number,
  inside: (x: number, y: number) => boolean = () => true,
): Disc[] {
  const [cx, cy] = [box.x + box.width / 2, box.y + box.height / 2];
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  const n = Math.ceil(Math.hypot(box.width, box.height) / spacing / 2);
  const discs: Disc[] = [];
  for (let i = -n; i <= n; ++i)
    for (let j = -n; j <= n; ++j) {
      const x = cx + spacing * (c * i - s * j);
      const y = cy + spacing * (s * i + c * j);
      if (
        x - r >= box.x &&
        x + r <= box.x + box.width &&
        y - r >= box.y &&
        y + r <= box.y + box.height &&
        inside(x, y)
      )
        discs.push({ x, y, r, kind: kindOf(i + j) });
    }
  return discs;
}

export function atomsThumbnail(
  discs: Disc[],
  width: number,
  height: number,
): Thumbnail {
  const round = (v: number) => +v.toFixed(1);
  const marks: Mark[] = discs.map((d) => ({
    type: 'atom',
    x: round(d.x),
    y: round(d.y),
    r: round(d.r),
    kind: d.kind,
  }));
  return { width, height, marks };
}
