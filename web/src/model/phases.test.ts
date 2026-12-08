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
  densitiesWanted,
  fillFractions,
  parsePhase,
  phaseChoice,
  phasesCfg,
  phaseText,
  splitPhases,
} from './phases';

const al = 'Al_sg225.ncmat';
const cu = 'Cu_sg225.ncmat;temp=200K';

test('cfg-string of phases', () => {
  expect(
    phasesCfg([
      { cfg: al, fraction: '0.7' },
      { cfg: ` ${cu} `, fraction: '.30' },
    ]),
  ).toEqual({ cfg: `phases<0.7*${al}&0.3*${cu}>` });
  const problem = (phases: { cfg: string; fraction: string }[]) =>
    'problem' in phasesCfg(phases) ? phasesCfg(phases) : undefined;
  // (phases of fraction 0 are left out, a single one is the cfg-string)
  expect(
    phasesCfg([
      { cfg: al, fraction: '0' },
      { cfg: '', fraction: '0' },
      { cfg: cu, fraction: '1' },
    ]),
  ).toEqual({ cfg: cu });
  expect(
    phasesCfg([
      { cfg: al, fraction: '0.5' },
      { cfg: `phases<1*${al}>`, fraction: '0' },
      { cfg: cu, fraction: '0.5' },
    ]),
  ).toEqual({ cfg: `phases<0.5*${al}&0.5*${cu}>` });
  expect(problem([{ cfg: al, fraction: '0' }])).toEqual({
    problem: 'No phase has a fraction above 0.',
  });
  expect(
    problem([
      { cfg: al, fraction: '0.5' },
      { cfg: al, fraction: '0.4' },
    ]),
  ).toEqual({ problem: 'The fractions add up to 0.9, not 1.' });
  expect(
    problem([
      { cfg: al, fraction: '' },
      { cfg: al, fraction: '1' },
    ]),
  ).toEqual({ problem: 'Phase 1 needs a fraction from 0 to 1.' });
  expect(
    problem([
      { cfg: `phases<1*${al}>`, fraction: '0.5' },
      { cfg: al, fraction: '0.5' },
    ]),
  ).toEqual({ problem: 'Phase 1 can not itself have phases.' });
});

test('densities wanted for fractions by mass', () => {
  const phases = [
    { cfg: al, fraction: '0.5' },
    { cfg: cu, fraction: '0.5' },
    { cfg: 'Fe_sg229_Iron-alpha.ncmat', fraction: '0' },
    { cfg: `phases<1*${al}>`, fraction: '0.5' },
  ];
  expect(densitiesWanted(phases, new Set([al]))).toEqual([cu]);
});

test('fractions by mass', () => {
  const phases = [
    { cfg: al, fraction: '0.5' },
    { cfg: cu, fraction: '0.5' },
  ];
  const densities = new Map<string, number | string>([[al, 2]]);
  expect(phasesCfg(phases, densities)).toEqual({
    problem: 'Finding the densities of the phases...',
  });
  // (equal masses take up volumes in the inverse ratio of the densities)
  densities.set(cu, 6);
  expect(phasesCfg(phases, densities)).toEqual({
    cfg: `phases<0.75*${al}&0.25*${cu}>`,
  });
  densities.set(cu, 7);
  expect(phasesCfg(phases, densities)).toEqual({
    cfg: `phases<0.777778*${al}&0.222222*${cu}>`,
  });
  densities.set(cu, 'Unknown material');
  expect(phasesCfg(phases, densities)).toEqual({
    problem: 'Phase 2: Unknown material',
  });
});

test('phases of a cfg-string', () => {
  expect(splitPhases(`phases<0.7*${al}&0.3*${cu}>;temp=100K`)).toEqual([
    { cfg: `${al};temp=100K`, fraction: '0.7' },
    { cfg: `${cu};temp=100K`, fraction: '0.3' },
  ]);
  expect(splitPhases(al)).toBeUndefined();
  // (a phase typed without a fraction keeps its cfg-string whole)
  expect(splitPhases(`phases<${al}&0.5*${cu}>`)?.[0]).toEqual({
    cfg: al,
    fraction: '',
  });
  expect(parsePhase(phaseText({ cfg: cu, fraction: '0.3' }))).toEqual({
    cfg: cu,
    fraction: '0.3',
  });
  expect(phaseChoice(al, 1)).toBe(`${al};phasechoice=1`);
});

test('fractions made to add up to 1', () => {
  const fractions = (f: string[]) =>
    fillFractions(f.map((fraction) => ({ cfg: al, fraction }))).map(
      (p) => p.fraction,
    );
  expect(fractions(['0.5', '', ''])).toEqual(['0.5', '0.25', '0.25']);
  expect(fractions(['2', '1', '1'])).toEqual(['0.5', '0.25', '0.25']);
  expect(fractions(['1', '1', '1'])).toEqual([
    '0.333333',
    '0.333333',
    '0.333334',
  ]);
  expect(fractions(['', ''])).toEqual(['0.5', '0.5']);
  expect(fractions(['2', '0', '2'])).toEqual(['0.5', '0', '0.5']);
  expect(fractions(['0.5', '0', ''])).toEqual(['0.5', '0', '0.5']);
});
