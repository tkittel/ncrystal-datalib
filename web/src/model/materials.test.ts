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
import {
  dataNames,
  groupMaterials,
  libraryCfg,
  libraryName,
  type MaterialGroup,
  searchesForGas,
  searchMaterials,
  withoutStdlib,
} from './materials';

const entries = [
  { name: 'Al_sg225.ncmat', description: 'Aluminium (Al, fcc)', comments: [] },
  {
    name: 'Al2O3_sg167_Corundum.ncmat',
    description: 'Corundum',
    comments: ['', 'Corundum', '  Also known as sapphire. ', 'Not beryllium.'],
  },
  { name: 'Be_sg194.ncmat', description: 'Beryllium', comments: [] },
];
const names = (search: string) =>
  searchMaterials(entries, search).map((e) => e.entry.name);

test('empty search keeps all', () => {
  expect(names('  ')).toHaveLength(3);
});

test('words must all match, in name, description or comments', () => {
  expect(names('al')).toEqual(['Al_sg225.ncmat', 'Al2O3_sg167_Corundum.ncmat']);
  expect(names('AL fcc')).toEqual(['Al_sg225.ncmat']);
  expect(names('beryllium sg194')).toEqual(['Be_sg194.ncmat']);
  expect(names('nosuch')).toEqual([]);
  expect(names('al nosuch')).toEqual([]);
});

test('matches in comments come last, and are shown', () => {
  expect(searchMaterials(entries, 'Sapphire')).toEqual([
    { entry: entries[1], context: 'Also known as sapphire.' },
  ]);
  expect(searchMaterials(entries, 'beryllium')).toEqual([
    { entry: entries[2] },
    { entry: entries[1], context: 'Not beryllium.' },
  ]);
  // A match in the name counts more than one in the description:
  expect(names('corundum al')[0]).toBe('Al2O3_sg167_Corundum.ncmat');
  expect(searchMaterials(entries, 'corundum')[0]?.context).toBeUndefined();
});

test('searches for gases', () => {
  expect(searchesForGas('helium gas')).toBe(true);
  expect(searchesForGas('Air')).toBe(true);
  expect(searchesForGas('water vapour')).toBe(true);
  expect(searchesForGas('GaSe')).toBe(false);
  expect(searchesForGas('AgAs fair')).toBe(false);
});

test('cfg-strings of library files', () => {
  expect(libraryCfg('Al_sg225.ncmat')).toBe('stdlib::Al_sg225.ncmat');
  expect(libraryCfg('plugins::WaterData/H2O_T300K.ncmat')).toBe(
    'plugins::WaterData/H2O_T300K.ncmat',
  );
  expect(libraryName('plugins::WaterData/H2O_T300K.ncmat;temp=300K')).toBe(
    'plugins::WaterData/H2O_T300K.ncmat',
  );
  expect(libraryName('stdlib::Al_sg225.ncmat;temp=20C')).toBe('Al_sg225.ncmat');
  expect(libraryName(' Al_sg225.ncmat ; temp=20C')).toBe('Al_sg225.ncmat');
  expect(libraryName('solid::Al/2.7gcm3')).toBe('solid::Al/2.7gcm3');
  expect(withoutStdlib(' stdlib::Be_sg194.ncmat;bragg=0')).toBe(
    'Be_sg194.ncmat;bragg=0',
  );
  expect(withoutStdlib('Be_sg194.ncmat')).toBe('Be_sg194.ncmat');
});

test('names of the data of a cfg-string', () => {
  expect(dataNames('stdlib::Al_sg225.ncmat;temp=20C')).toEqual([
    'stdlib::Al_sg225.ncmat',
  ]);
  expect(dataNames(' solid::Al/2.7gcm3 ')).toEqual(['solid::Al/2.7gcm3']);
  expect(
    dataNames(
      'phases<0.1*Al_sg225.ncmat;temp=5K&0.9*Be_sg194.ncmat>;dcutoff=1',
    ),
  ).toEqual(['Al_sg225.ncmat', 'Be_sg194.ncmat']);
  expect(dataNames('phases<0.5*void.ncmat&0.5*void.ncmat>')).toEqual([
    'void.ncmat',
  ]);
});

test('materials are grouped by where they are from', () => {
  const entry = (name: string, plugin?: string) => ({
    entry: {
      name,
      description: '',
      comments: [],
      ...(plugin ? { plugin } : {}),
    },
  });
  const lib = entry('stdlib::A.ncmat');
  const found = [
    lib,
    entry('plugins::P/x.ncmat', 'P'),
    entry('plugins::Q/y.ncmat', 'Q'),
    entry('plugins::P/z.ncmat', 'P'),
  ];
  const names = (g: MaterialGroup) => g.found.map((f) => f.entry.name);
  const groups = groupMaterials(found, false);
  expect(groups.map((g) => g.plugin)).toEqual(['P', 'Q', undefined]);
  expect(groups.map(names)).toEqual([
    ['plugins::P/x.ncmat', 'plugins::P/z.ncmat'],
    ['plugins::Q/y.ncmat'],
    ['stdlib::A.ncmat'],
  ]);
  expect(groupMaterials(found, true)).toEqual([{ found }]);
  expect(groupMaterials([lib], false)).toEqual([{ found: [lib] }]);
});
