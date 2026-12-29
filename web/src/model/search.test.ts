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
import type { SearchFacts } from '../data/searchindex';
import { composeOffers, meets, parseSearch, searchFacts } from './search';

const browsed = {
  composition: [
    [1, [[2, 1]]],
    [8, [[0, 0.5]]],
  ] as [number, [number, number][]][],
  stateofmatter: 'Liquid',
  crystalline: false,
  spacegroup: null,
  nphases: 1,
};

test('facts from what NCrystal finds', () => {
  expect(searchFacts(browsed)).toEqual({
    state: 'liquid',
    crystal: false,
    atoms: ['D', 'O'],
    phases: 1,
  });
  expect(
    searchFacts({
      ...browsed,
      composition: [
        [
          5,
          [
            [0, 0.2],
            [10, 0.8],
          ],
        ],
      ],
      stateofmatter: 'Solid',
      crystalline: true,
      spacegroup: 166,
    }),
  ).toEqual({
    state: 'solid',
    crystal: true,
    atoms: ['B', 'B10'],
    spacegroup: 166,
    phases: 1,
  });
});

test('conditions typed in the search', () => {
  expect(parseSearch('Al is:Crystal  has:b10 stdlib::x sg:7 has:d')).toEqual({
    words: ['al', 'stdlib::x'],
    conditions: [
      { key: 'is', value: 'crystal' },
      { key: 'has', value: 'B10' },
      { key: 'sg', value: '7' },
      { key: 'has', value: 'D' },
    ],
    unknown: [],
  });
  expect(parseSearch('is:crystl sg:231 has:Xx has:boron').unknown).toEqual([
    'is:crystl',
    'sg:231',
    'has:Xx',
  ]);
});

test('materials meeting conditions', () => {
  const heavyWater = searchFacts(browsed);
  const al: SearchFacts = {
    state: 'solid',
    crystal: true,
    atoms: ['Al'],
    spacegroup: 225,
    phases: 1,
  };
  const { spacegroup, ...glassy } = al;
  const glass: SearchFacts = { ...glassy, crystal: false, atoms: ['Si', 'O'] };
  const ok = (f: SearchFacts, search: string) =>
    parseSearch(search).conditions.every((c) => meets(f, c));
  expect(
    ok(heavyWater, 'is:liquid has:D has:H2 has:H has:hydrogen has:O'),
  ).toBe(true);
  for (const s of ['is:crystal', 'is:solid', 'has:H10'])
    expect(ok(heavyWater, s)).toBe(false);
  expect(ok(al, 'is:crystal is:element system:cubic sg:225 has:Al')).toBe(true);
  for (const s of ['is:amorphous', 'is:multiphase', 'sg:194', 'has:Si'])
    expect(ok(al, s)).toBe(false);
  expect(ok(glass, 'is:amorphous is:solid has:Si')).toBe(true);
  expect(ok(glass, 'is:crystal')).toBe(false);
  expect(ok(glass, 'is:element')).toBe(false);
  // (crystals without a single space group, as of several phases)
  const clathrate: SearchFacts = { ...glassy, atoms: ['O', 'D'], phases: 2 };
  expect(ok(clathrate, 'is:crystal is:multiphase')).toBe(true);
  expect(ok(clathrate, 'is:amorphous')).toBe(false);
  expect(ok(al, 'sg:0225')).toBe(true);
});

test('forms offered by searches', () => {
  const gas: SearchFacts = {
    state: 'gas',
    crystal: false,
    atoms: ['He'],
    phases: 1,
  };
  expect(composeOffers('', [])).toEqual([]);
  expect(composeOffers('nosuch', [])).toEqual(['gasmix', 'solid']);
  expect(composeOffers('helium', [gas])).toEqual(['gasmix']);
  expect(composeOffers('Air', [undefined])).toEqual(['gasmix']);
  expect(composeOffers('GaSe', [undefined])).toEqual([]);
  expect(composeOffers('glass', [undefined])).toEqual(['solid']);
  expect(composeOffers('is:gas', [undefined])).toEqual(['gasmix']);
  expect(composeOffers('is:amorphous', [undefined])).toEqual(['solid']);
});
