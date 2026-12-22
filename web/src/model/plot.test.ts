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
import { wrapText } from './plot';

// (every character as wide)
const wrap = (text: string, width: number) =>
  wrapText(text, width, (t) => t.length);

test('texts are wrapped at spaces, then within long words', () => {
  expect(wrap('short', 10)).toEqual(['short']);
  expect(wrap('aa bb cc dd', 5)).toEqual(['aa bb', 'cc dd']);
  expect(wrap('"stdlib::Al_sg225.ncmat;temp=77K": x', 12)).toEqual([
    '"stdlib::Al_',
    'sg225.ncmat;',
    'temp=77K": x',
  ]);
  // (not within numbers)
  expect(wrap('a;bb=0.4;c', 7)).toEqual(['a;', 'bb=0.4;', 'c']);
  // (anywhere, where nothing else helps)
  expect(wrap('abcdefgh ij', 3)).toEqual(['abc', 'def', 'gh', 'ij']);
  expect(wrap('', 3)).toEqual([]);
});
