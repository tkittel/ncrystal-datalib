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
import { covalentRadius, elementOf } from './radii';

test('elements of atom labels', () => {
  expect(elementOf('Al')).toBe('Al');
  expect(elementOf('O')).toBe('O');
  expect(elementOf('Li6')).toBe('Li');
  expect(elementOf('B10')).toBe('B');
  expect(elementOf('D')).toBe('H');
  expect(elementOf('T')).toBe('H');
  expect(elementOf('H2')).toBe('H');
  expect(elementOf('Xx')).toBeUndefined();
  expect(elementOf('al')).toBeUndefined();
  expect(elementOf('Mix1')).toBeUndefined();
});

test('covalent radii', () => {
  expect(covalentRadius('H')).toBeCloseTo(0.31, 10);
  expect(covalentRadius('D')).toBe(covalentRadius('H'));
  expect(covalentRadius('U')).toBeGreaterThan(1.5);
  expect(covalentRadius('Xx')).toBeUndefined();
  // Hydrogen is the smallest but for helium, and all are of atomic size:
  for (const z of ['Li', 'C', 'O', 'Al', 'Fe', 'Pb', 'Cs']) {
    const r = covalentRadius(z) ?? 0;
    expect(r).toBeGreaterThan(0.31);
    expect(r).toBeLessThan(2.6);
  }
});
