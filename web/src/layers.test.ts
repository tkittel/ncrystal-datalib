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

// The layers of the sources only depend downwards: view on model, data,
// engine (and assets); model on data and engine; data only on engine.

import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const below: Record<string, string[]> = {
  engine: [],
  data: ['engine'],
  model: ['data', 'engine'],
  view: ['model', 'data', 'engine', 'assets'],
};

test('layers only depend downwards', () => {
  const src = new URL('./', import.meta.url);
  const wrong: string[] = [];
  for (const [layer, allowed] of Object.entries(below))
    for (const f of readdirSync(new URL(`${layer}/`, src))) {
      if (!/\.tsx?$/.test(f)) continue;
      const text = readFileSync(new URL(`${layer}/${f}`, src), 'utf8');
      for (const [, to] of text.matchAll(/from '\.\.\/(\w+)\//g))
        if (to && !allowed.includes(to)) wrong.push(`${layer}/${f} -> ${to}`);
    }
  expect(wrong).toEqual([]);
});
