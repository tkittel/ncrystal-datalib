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

// Pictures of the fields of plots (see Field in plot.ts).

import { colourPosition } from './colourscale';
import type { Field } from './plot';

// The part of a plot in view: the ranges of its axes, left to right and
// bottom to top. For a logarithmic axis, these are the base 10 logarithms.
export interface PlotWindow {
  x: [number, number];
  y: [number, number];
  xlog: boolean;
  ylog: boolean;
}

// For each of n pixels along an axis in view from lo to hi, the index of
// the grid point which its centre is closest to, or -1 if it is outside of
// the grid (whose edge points reach half a step out, as all others).
function nearest(
  grid: ArrayLike<number>,
  n: number,
  lo: number,
  hi: number,
  log: boolean,
): Int32Array {
  const res = new Int32Array(n).fill(-1);
  const last = grid.length - 1;
  if (last < 0) return res;
  const half = (i: number, j: number) =>
    last > 0 ? ((grid[j] as number) - (grid[i] as number)) / 2 : 0;
  const first = (grid[0] as number) - half(0, 1);
  const end = (grid[last] as number) + half(last - 1, last);
  for (let p = 0; p < n; p++) {
    const u = lo + ((hi - lo) * (p + 0.5)) / n;
    const v = log ? 10 ** u : u;
    if (!(v >= first && v <= end)) continue;
    // The last grid point which is not above v, by bisection:
    let i = 0;
    let j = last;
    while (j - i > 1) {
      const mid = (i + j) >> 1;
      if ((grid[mid] as number) <= v) i = mid;
      else j = mid;
    }
    res[p] = v - (grid[i] as number) <= (grid[j] as number) - v ? i : j;
  }
  return res;
}

// The number of the colour of each grid point of a field (in the order of
// its values), out of the given number of colours, or -1 for no colour.
export function fieldColours(field: Field, ncolours: number): Int16Array {
  const { levels } = field.scale;
  const n = field.values.length;
  const res = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    const pos = colourPosition(levels, field.values[i] as number);
    res[i] = pos < 0 ? -1 : Math.round(pos * (ncolours - 1));
  }
  return res;
}

// The picture of a field for a part of the plot, of the given size in
// pixels: four numbers for each pixel (red, green, blue and opacity, 0 to
// 255), in rows from the top. Each pixel shows the nearest grid point, of
// which the numbers of the colours are given (see fieldColours), with three
// numbers for each of the colours. It is left transparent outside of the
// grid and where there is no colour.
export function fieldImage(
  field: Field,
  numbers: Int16Array,
  view: PlotWindow,
  width: number,
  height: number,
  colours: ArrayLike<number>,
): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(4 * width * height);
  const nx = field.x.length;
  const columns = nearest(field.x, width, view.x[0], view.x[1], view.xlog);
  const rows = nearest(field.y, height, view.y[1], view.y[0], view.ylog);
  for (let row = 0; row < height; row++) {
    const j = rows[row] as number;
    if (j < 0) continue;
    for (let col = 0; col < width; col++) {
      const i = columns[col] as number;
      if (i < 0) continue;
      const c = numbers[j * nx + i] as number;
      if (c < 0) continue;
      const out = 4 * (row * width + col);
      rgba[out] = colours[3 * c] as number;
      rgba[out + 1] = colours[3 * c + 1] as number;
      rgba[out + 2] = colours[3 * c + 2] as number;
      rgba[out + 3] = 255;
    }
  }
  return rgba;
}
