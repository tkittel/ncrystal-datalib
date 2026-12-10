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
import { elementPlace, lastElement } from './periodictable';

test('places of elements in the periodic table', () => {
  const at = (z: number) => {
    const p = elementPlace(z);
    return [p.row, p.column];
  };
  expect(lastElement).toBe(118);
  expect(at(1)).toEqual([0, 0]); // H
  expect(at(2)).toEqual([0, 17]); // He
  expect(at(5)).toEqual([1, 12]); // B
  expect(at(18)).toEqual([2, 17]); // Ar
  expect(at(26)).toEqual([3, 7]); // Fe
  expect(at(56)).toEqual([5, 1]); // Ba
  expect(at(57)).toEqual([7, 2]); // La
  expect(at(71)).toEqual([7, 16]); // Lu
  expect(at(72)).toEqual([5, 3]); // Hf
  expect(at(92)).toEqual([8, 5]); // U
  expect(at(118)).toEqual([6, 17]); // Og
});
