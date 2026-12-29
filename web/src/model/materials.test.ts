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

import { beforeAll, expect, test } from 'vitest';
import type { SearchFacts } from '../data/searchindex';
import type { Core } from '../engine/core';
import { testCore } from '../engine/testcore';
import {
  dataNames,
  libraryCfg,
  libraryName,
  materialTitle,
  searchMaterials,
} from './materials';

let core: Core;

beforeAll(async () => {
  core = await testCore();
});

const entries = [
  { name: 'Al_sg225.ncmat', description: 'Aluminium (Al, fcc)', comments: [] },
  {
    name: 'Al2O3_sg167_Corundum.ncmat',
    description: 'Corundum',
    comments: ['', 'Corundum', '  Also known as sapphire. ', 'Not a foil.'],
  },
  { name: 'Be_sg194.ncmat', description: 'Beryllium foil', comments: [] },
];
const names = (search: string) =>
  searchMaterials(entries, search).map((e) => e.entry.name);

test('empty search keeps all', () => {
  expect(names('  ')).toHaveLength(3);
});

test('words must all match, in name, description or comments', () => {
  expect(names('al')).toEqual(['Al_sg225.ncmat', 'Al2O3_sg167_Corundum.ncmat']);
  // (the names of elements in all their spellings)
  expect(names('aluminum')).toEqual(['Al_sg225.ncmat']);
  expect(names('AL fcc')).toEqual(['Al_sg225.ncmat']);
  expect(names('foil sg194')).toEqual(['Be_sg194.ncmat']);
  expect(names('nosuch')).toEqual([]);
  expect(names('al nosuch')).toEqual([]);
  // (a match in the name goes before one in the description)
  const mentions = { name: 'X.ncmat', description: 'Like Al', comments: [] };
  expect(
    searchMaterials([mentions, ...entries], 'al').map((e) => e.entry.name),
  ).toEqual(['Al_sg225.ncmat', 'Al2O3_sg167_Corundum.ncmat', 'X.ncmat']);
});

test('matches in comments come last, and are shown', () => {
  expect(searchMaterials(entries, 'Sapphire')).toEqual([
    { entry: entries[1], context: 'Also known as sapphire.' },
  ]);
  expect(searchMaterials(entries, 'foil')).toEqual([
    { entry: entries[2] },
    { entry: entries[1], context: 'Not a foil.' },
  ]);
  // A match in the name counts more than one in the description:
  expect(names('corundum al')[0]).toBe('Al2O3_sg167_Corundum.ncmat');
  expect(searchMaterials(entries, 'corundum')[0]?.context).toBeUndefined();
});

test('cfg-strings of library files', () => {
  expect(libraryCfg('Al_sg225.ncmat')).toBe('stdlib::Al_sg225.ncmat');
  expect(libraryCfg('plugins::WaterData/H2O_T300K.ncmat')).toBe(
    'plugins::WaterData/H2O_T300K.ncmat',
  );
  const name = (cfg: string) => libraryName(core.decodeCfg(cfg));
  expect(name('stdlib::Al_sg225.ncmat;temp=20C')).toBe('Al_sg225.ncmat');
  expect(name(' Al_sg225.ncmat ; temp=20C')).toBe('Al_sg225.ncmat');
  expect(name('solid::Al/2.7gcm3')).toBe('solid::Al/2.7gcm3');
  expect(name('phases<0.5*Al_sg225.ncmat&0.5*Cu_sg225.ncmat>')).toBe(undefined);
  // (of a plugin, as NCrystal decodes it where the plugin is in use)
  const plugin = 'plugins::WaterData/H2O_T300K.ncmat';
  expect(
    libraryName({
      ...core.decodeCfg('Al_sg225.ncmat'),
      dataName: plugin,
      textDataName: 'WaterData/H2O_T300K.ncmat',
    }),
  ).toBe(plugin);
});

test('names of the data of a cfg-string', () => {
  const names = (cfg: string) => dataNames(core.decodeCfg(cfg));
  expect(names('stdlib::Al_sg225.ncmat;temp=20C')).toEqual([
    'stdlib::Al_sg225.ncmat',
  ]);
  expect(names(' solid::Al/2.7gcm3 ')).toEqual(['solid::Al/2.7gcm3']);
  expect(
    names('phases<0.1*Al_sg225.ncmat;temp=5K&0.9*Be_sg194.ncmat>;dcutoff=1'),
  ).toEqual(['Al_sg225.ncmat', 'Be_sg194.ncmat']);
  expect(names('phases<0.5*Al_sg225.ncmat&0.5*Al_sg225.ncmat>')).toEqual([
    'Al_sg225.ncmat',
  ]);
});

test('titles of data files', () => {
  expect(materialTitle(['', ' Aluminium (Al, fcc).', 'More.'])).toBe(
    'Aluminium (Al, fcc)',
  );
  expect(
    materialTitle(['Water based on kernels by J. Doe,', 'adjusted.', 'More']),
  ).toBe('Water based on kernels by J. Doe, adjusted');
  expect(materialTitle([])).toBe('');
});

test('conditions on what is known of materials', () => {
  const known: Record<string, SearchFacts> = {
    'Al_sg225.ncmat': {
      state: 'solid',
      crystal: true,
      atoms: ['Al'],
      spacegroup: 225,
      phases: 1,
    },
    'Be_sg194.ncmat': {
      state: 'solid',
      crystal: true,
      atoms: ['Be'],
      spacegroup: 194,
      phases: 1,
    },
  };
  const found = (search: string) =>
    searchMaterials(entries, search, (e) => known[e.name]).map(
      (e) => e.entry.name,
    );
  expect(found('system:cubic')).toEqual(['Al_sg225.ncmat']);
  expect(found('is:crystal')).toEqual(['Al_sg225.ncmat', 'Be_sg194.ncmat']);
  expect(found('IS:Crystal sg:194')).toEqual(['Be_sg194.ncmat']);
  expect(found('has:aluminium')).toEqual(['Al_sg225.ncmat']);
  // (with words of text, and entries of which nothing is known meet none)
  expect(found('is:crystal foil')).toEqual(['Be_sg194.ncmat']);
  expect(found('corundum')).toEqual(['Al2O3_sg167_Corundum.ncmat']);
  expect(found('is:crystal corundum')).toEqual([]);
  // Plain words are text, also those which are the values of conditions:
  expect(found('cubic')).toEqual([]);
});
