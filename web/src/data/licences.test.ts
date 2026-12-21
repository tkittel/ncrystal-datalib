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
import { describe, expect, it } from 'vitest';
import { licences } from './licences';

describe('licences', () => {
  it('lists NCrystal, Emscripten and the packages used, with texts', () => {
    const own = JSON.parse(
      readFileSync(new URL('../../package.json', import.meta.url), 'utf8'),
    );
    const names = licences.map((l) => l.name);
    for (const n of [
      'NCrystal',
      'Emscripten',
      ...Object.keys(own.dependencies),
    ])
      expect(names).toContain(n);
    for (const l of licences) {
      expect(l.licence).toBeTruthy();
      expect(l.text).toMatch(/licen[cs]e/i);
      expect(l.url).toMatch(/^https:\/\//);
    }
  });
});
