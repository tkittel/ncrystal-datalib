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
import { composeOffers, factWords, matchesFact, searchFacts } from './search';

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

test('words for the facts', () => {
  const heavyWater = factWords(searchFacts(browsed));
  for (const w of ['liquid', 'deuterium', 'hydrogen', 'd', 'h', 'oxygen'])
    expect(heavyWater).toContain(w);
  expect(heavyWater).not.toContain('crystal');
  const al: SearchFacts = {
    state: 'solid',
    crystal: true,
    atoms: ['Al'],
    spacegroup: 225,
    phases: 1,
  };
  const words = factWords(al);
  for (const w of ['crystal', 'cubic', 'sg225', 'aluminium', 'aluminum'])
    expect(words).toContain(w);
  expect(words).toContain('element');
  expect(words).not.toContain('amorphous');
  const { spacegroup, ...noSpacegroup } = al;
  const glass = factWords({
    ...noSpacegroup,
    crystal: false,
    atoms: ['Si', 'O'],
  });
  expect(glass).toContain('amorphous');
  expect(glass).not.toContain('element');
});

test('typed words match words for facts, or their start', () => {
  expect(matchesFact('cubic', 'cubic')).toBe(true);
  expect(matchesFact('deut', 'deuterium')).toBe(true);
  // (short words only as a whole, so "al" is not "aluminium")
  expect(matchesFact('al', 'aluminium')).toBe(false);
  expect(matchesFact('crystals', 'crystal')).toBe(false);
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
});
