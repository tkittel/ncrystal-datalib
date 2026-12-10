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
import { elementPlaces } from './periodictable';

test('places of elements in the periodic table', () => {
  const at = (s: string) => {
    const p = elementPlaces.find((e) => e.symbol === s);
    return p && [p.row, p.column];
  };
  expect(elementPlaces).toHaveLength(118);
  expect(at('H')).toEqual([0, 0]);
  expect(at('He')).toEqual([0, 17]);
  expect(at('B')).toEqual([1, 12]);
  expect(at('Ar')).toEqual([2, 17]);
  expect(at('Fe')).toEqual([3, 7]);
  expect(at('Ba')).toEqual([5, 1]);
  expect(at('La')).toEqual([7, 2]);
  expect(at('Lu')).toEqual([7, 16]);
  expect(at('Hf')).toEqual([5, 3]);
  expect(at('U')).toEqual([8, 5]);
  expect(at('Og')).toEqual([6, 17]);
});
