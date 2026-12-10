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
import { fieldColours, fieldImage, type PlotWindow } from './fieldimage';
import type { Field } from './plot';

// Two colours, for the lowest and the highest value:
const colours = [10, 20, 30, 200, 210, 220];
const lowest = [10, 20, 30, 255];
const highest = [200, 210, 220, 255];
const none = [0, 0, 0, 0];

// At x = 1 and 3: the values 1 and 1000 at y = 0, and values without a
// colour at y = 10.
const field: Field = {
  label: 'f',
  x: [1, 3],
  y: [0, 10],
  values: [1, 1000, 1e-9, 0],
  scale: { levels: [1, 1000], ticks: [] },
};

// The pixels of a picture of the field with the given width, row by row.
function pixels(view: Partial<PlotWindow>, width: number, f = field) {
  const window: PlotWindow = {
    x: [0, 4],
    y: [0, 10],
    xlog: false,
    ylog: false,
    ...view,
  };
  const height = 2;
  const numbers = fieldColours(f, 2);
  const rgba = fieldImage(f, numbers, window, width, height, colours);
  return Array.from({ length: height }, (_, row) =>
    Array.from({ length: width }, (_, col) => {
      const i = 4 * (row * width + col);
      return [...rgba.slice(i, i + 4)];
    }),
  );
}

test('each pixel shows the nearest grid point', () => {
  // Pixels are at x = 0.5, 1.5, 2.5 and 3.5, as the edge points reach half
  // a step out. The bottom row is nearest to y = 0, and the top row to y = 10:
  expect(pixels({}, 4)).toEqual([
    [none, none, none, none],
    [lowest, lowest, highest, highest],
  ]);
  // Further out, at x = -2.5 and 6.5, there is nothing:
  expect(pixels({ x: [-4, 8] }, 4)[1]).toEqual([none, lowest, highest, none]);
});

test('logarithmic axes', () => {
  // In view from x = 1 to 100, where the grid ends at 3: pixels are at
  // x = 1.8 (nearest to 1), 5.6, 18 and 56 (outside).
  const rows = pixels({ x: [0, 2], xlog: true }, 4);
  expect(rows[1]).toEqual([lowest, none, none, none]);
  expect(pixels({ x: [0.1, 0.5], xlog: true }, 2)[1]).toEqual([
    lowest,
    highest,
  ]);
});

test('colours follow the levels of the scale', () => {
  const scale = { levels: [1, 10, 100], ticks: [] };
  const numbers = fieldColours({ ...field, scale }, 5);
  // (the value 1000 is above the levels, and 1e-9 and 0 are below)
  expect([...numbers]).toEqual([0, 4, -1, -1]);
  const more = { ...field, values: [1, 5.5, 10, 55] };
  expect([...fieldColours({ ...more, scale }, 5)]).toEqual([0, 1, 2, 3]);
});
