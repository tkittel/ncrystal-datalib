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
import { dataFileName, looksLikeNcmat } from './userfiles';

test('names of data files', () => {
  const ncmat = 'NCMAT v7\n';
  const name = (f: string, text = ncmat) =>
    dataFileName(f, text, ['ncmat', 'cif', 'nxs']);
  expect(name('My_Al-2.ncmat')).toBe('My_Al-2.ncmat');
  expect(name('my file (1).NCMAT')).toBe('my_file__1_.ncmat');
  expect(name('data;temp=5K.txt')).toBe('data_temp_5K.txt.ncmat');
  expect(name('stdlib::Al.ncmat')).toBe('stdlib__Al.ncmat');
  expect(name('.hidden')).toBe('hidden.ncmat');
  expect(name(' ')).toBe('file.ncmat');
  // Other formats, by the extension:
  expect(name('Al.CIF', 'data_global\n')).toBe('Al.cif');
  expect(name('x y.nxs', '[x]\n')).toBe('x_y.nxs');
  expect(name('notes.txt', 'Hello')).toBeUndefined();
  expect(name('fake.ncmat', 'Hello')).toBeUndefined();
});

test('recognising the format', () => {
  expect(looksLikeNcmat('NCMAT v7\n@CELL\n')).toBe(true);
  expect(looksLikeNcmat('NCMAT   v2 # old\n')).toBe(true);
  expect(looksLikeNcmat('data_global\n_cell_length_a 4\n')).toBe(false);
  expect(looksLikeNcmat('')).toBe(false);
});
