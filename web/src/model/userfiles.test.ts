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
import { dataFileName } from './userfiles';

test('names of data files', () => {
  const name = (f: string) => dataFileName(f, ['ncmat', 'cif', 'nxs']);
  expect(name('My_Al-2.ncmat')).toBe('My_Al-2.ncmat');
  expect(name('my file (1).NCMAT')).toBe('my_file__1_.NCMAT');
  expect(name('stdlib::Al.ncmat')).toBe('stdlib__Al.ncmat');
  expect(name('Al.CIF')).toBe('Al.CIF');
  expect(name('x y.nxs')).toBe('x_y.nxs');
  // Only files with a file extension which NCrystal reads:
  expect(name('data.txt')).toBeUndefined();
  expect(name('data;temp=5K.txt')).toBeUndefined();
  expect(name('ncmat')).toBeUndefined();
  expect(name('.ncmat')).toBeUndefined();
  expect(name(' ')).toBeUndefined();
});
