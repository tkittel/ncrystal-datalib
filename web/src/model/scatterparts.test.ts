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

import { beforeAll, expect, test } from 'vitest';
import type { Core } from '../engine/core';
import { testCore } from '../engine/testcore';
import { partsAddUp, scatterParts } from './scatterparts';
import {
  type ScatterComponent,
  scatterComponents,
  xsEnergyGrid,
} from './xsplot';

let core: Core;

beforeAll(async () => {
  core = await testCore();
});

const grid = xsEnergyGrid();

async function parts(cfg: string, asked: string[] = []) {
  const found: ScatterComponent[] = [];
  for await (const p of scatterParts(cfg, async (c) => {
    asked.push(c);
    return core.crossSections(c, grid);
  }))
    found.push(p);
  return found;
}

test('the parts add up to the scattering, one after the other', async () => {
  const cfg = 'stdlib::Al_sg225.ncmat;temp=200K';
  const asked: string[] = [];
  const found = await parts(cfg, asked);
  expect(found.map((p) => p.label)).toEqual(
    scatterComponents.map((c) => c.label),
  );
  expect(asked).toEqual(scatterComponents.map((c) => `${cfg};comp=${c.comp}`));
  const total = core.crossSections(cfg, grid).scatter;
  expect(partsAddUp(total, found)).toBe(true);
  // (not so with one part twice)
  expect(partsAddUp(total, [...found, found[0] as ScatterComponent])).toBe(
    false,
  );
  expect(partsAddUp(total, found.slice(1))).toBe(false);
});

test('a part which fails ends the parts', async () => {
  const found: ScatterComponent[] = [];
  const failing = scatterParts('Al_sg225.ncmat', async (c) => {
    if (c.endsWith('incoh_elas')) throw new Error('no');
    return core.crossSections(c, grid);
  });
  await expect(
    (async () => {
      for await (const p of failing) found.push(p);
    })(),
  ).rejects.toThrow('no');
  expect(found).toHaveLength(1);
});
