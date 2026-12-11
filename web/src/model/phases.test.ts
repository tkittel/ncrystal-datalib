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
import type { Core } from '../engine/core';
import { testCore } from '../engine/testcore';
import {
  densitiesWanted,
  editablePhases,
  fillFractions,
  phaseChoice,
  phasesCfg,
  usedCfgs,
} from './phases';

let core: Core;

beforeAll(async () => {
  core = await testCore();
});

const al = 'Al_sg225.ncmat';
const cu = 'Cu_sg225.ncmat;temp=200K';

test('cfg-string of phases', () => {
  expect(
    phasesCfg([
      { cfg: al, fraction: '0.7' },
      { cfg: ` ${cu} `, fraction: '.30' },
    ]),
  ).toEqual({ cfg: `phases<0.7*${al}&0.3*${cu}>` });
  // (as NCrystal tells)
  const nested = new Set([`phases<1*${al}>`]);
  const problem = (phases: { cfg: string; fraction: string }[]) =>
    'problem' in phasesCfg(phases, '', undefined, nested)
      ? phasesCfg(phases, '', undefined, nested)
      : undefined;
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
  const nested = new Set([`phases<1*${al}>`]);
  expect(densitiesWanted(phases, new Set([al]), nested)).toEqual([cu]);
  expect(usedCfgs(phases)).toEqual([al, cu, `phases<1*${al}>`]);
});

test('fractions by mass', () => {
  const phases = [
    { cfg: al, fraction: '0.5' },
    { cfg: cu, fraction: '0.5' },
  ];
  const densities = new Map<string, number | string>([[al, 2]]);
  expect(phasesCfg(phases, '', densities)).toEqual({
    problem: 'Finding the densities of the phases...',
  });
  // (equal masses take up volumes in the inverse ratio of the densities)
  densities.set(cu, 6);
  expect(phasesCfg(phases, '', densities)).toEqual({
    cfg: `phases<0.75*${al}&0.25*${cu}>`,
  });
  densities.set(cu, 7);
  expect(phasesCfg(phases, '', densities)).toEqual({
    cfg: `phases<0.777778*${al}&0.222222*${cu}>`,
  });
  densities.set(cu, 'Unknown material');
  expect(phasesCfg(phases, '', densities)).toEqual({
    problem: 'Phase 2: Unknown material',
  });
});

test('phases of a cfg-string', () => {
  const phases = (cfg: string) => editablePhases(core.tokeniseCfg(cfg));
  // (as written, with the parameters of the material as a whole apart)
  expect(phases(`phases<0.7*${al}&0.3*${cu}>;vdoslux=2;temp=20C`)).toEqual({
    phases: [
      { cfg: al, fraction: '0.7' },
      { cfg: cu, fraction: '0.3' },
    ],
    params: 'vdoslux=2;temp=20C',
  });
  expect(phases(al)).toBeUndefined();
  expect(phaseChoice(al, 1)).toBe(`${al};phasechoice=1`);
});

test('parameters of the material as a whole', () => {
  const phases = [
    { cfg: al, fraction: '0.5' },
    { cfg: cu, fraction: '0.5' },
  ];
  expect(phasesCfg(phases, ' temp=20C;density=2gcm3 ')).toEqual({
    cfg: `phases<0.5*${al}&0.5*${cu}>;temp=20C;density=2gcm3`,
  });
  expect(phasesCfg([{ cfg: cu, fraction: '1' }], 'temp=20C')).toEqual({
    cfg: `${cu};temp=20C`,
  });
  // (back as edited)
  const { cfg } = phasesCfg(phases, 'temp=20C') as { cfg: string };
  expect(editablePhases(core.tokeniseCfg(cfg))).toEqual({
    phases,
    params: 'temp=20C',
  });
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
  expect(fractions(['2', 'abc', '-0.2', '2'])).toEqual([
    '0.5',
    'abc',
    '-0.2',
    '0.5',
  ]);
});

test('filled fractions are accepted', () => {
  const phase = (fraction: string) => ({ cfg: 'Al_sg225.ncmat', fraction });
  for (const fractions of [
    ['', '', ''],
    ['', '', '', '', '', ''],
    ['0.5', '', '', ''],
    ['1', '2', '4'],
    ['0.000001', '3', '0'],
  ]) {
    const filled = fillFractions(fractions.map(phase));
    expect(phasesCfg(filled), fractions.join()).toHaveProperty('cfg');
  }
});

test('phases need a cfg-string', () => {
  expect(phasesCfg([{ cfg: ' ', fraction: '1' }])).toEqual({
    problem: 'Phase 1 has no cfg-string.',
  });
});
