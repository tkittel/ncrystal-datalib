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

import { readFileSync } from 'node:fs';
import { expect, type Locator } from '@playwright/test';

// What the module was built from (NCrystal's CI has only its example
// plugins, and builds from local sources):
export const buildInfo: {
  repo: string | null;
  plugins: { name: string; problem: string | null }[];
} = JSON.parse(
  readFileSync(
    new URL('../src/engine/generated/buildinfo.json', import.meta.url),
    'utf8',
  ),
);
export const hasPlugin = (name: string) =>
  buildInfo.plugins.some((p) => p.name === name && !p.problem);

// Plots and the unit cell count their drawings in data-drawn. Tests wait for
// a drawing, or for one more after an action, never for exact counts (which
// would tie them to how often the page happens to draw).

const drawings = async (l: Locator) =>
  Number((await l.getAttribute('data-drawn')) ?? 0);

export async function drawn(l: Locator) {
  await expect.poll(() => drawings(l)).toBeGreaterThan(0);
}

export async function redrawn(l: Locator, action: () => Promise<unknown>) {
  await drawn(l);
  const before = await drawings(l);
  await action();
  await expect.poll(() => drawings(l)).toBeGreaterThan(before);
}

// Parts of a plot drawn by the plot library, by its own class names (kept
// here, so that a new version of it which changes them touches only this):
export const plotParts = (plot: Locator) => ({
  area: plot.locator('.nsewdrag').first(),
  xTicks: plot.locator('.xtick'),
  colourBar: plot.locator('.colorbar'),
  picture: plot.locator('image'),
});
