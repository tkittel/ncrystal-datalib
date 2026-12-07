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
import { filterMaterials } from './materials';

const entries = [
  { name: 'Al_sg225.ncmat', description: 'Aluminium (Al, fcc)', comments: [] },
  { name: 'Al2O3_sg167_Corundum.ncmat', description: 'Corundum', comments: [] },
  { name: 'Be_sg194.ncmat', description: 'Beryllium', comments: [] },
];
const names = (search: string) =>
  filterMaterials(entries, search).map((e) => e.name);

test('empty search keeps all', () => {
  expect(names('  ')).toHaveLength(3);
});

test('words must all match, in name or description', () => {
  expect(names('al')).toEqual(['Al_sg225.ncmat', 'Al2O3_sg167_Corundum.ncmat']);
  expect(names('AL fcc')).toEqual(['Al_sg225.ncmat']);
  expect(names('beryllium sg194')).toEqual(['Be_sg194.ncmat']);
  expect(names('nosuch')).toEqual([]);
});
