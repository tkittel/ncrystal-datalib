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
import { examples, recipeGroups } from './recipes';

let core: Core;

beforeAll(async () => {
  core = await testCore();
});

const recipes = recipeGroups.flatMap((g) => g.recipes);

test.each([...recipes, ...examples].map((r) => [r.label, r.cfg]))(
  '%s',
  (_, cfg) => {
    expect(core.dump(cfg, 0)).toMatch(/\S/);
  },
);

test('cfg-strings and labels are not repeated', () => {
  expect(new Set(recipes.map((r) => r.cfg)).size).toBe(recipes.length);
  expect(new Set(recipes.map((r) => r.label)).size).toBe(recipes.length);
});
