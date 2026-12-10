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
import type { CfgParam } from '../engine/api';
import {
  arrangeParams,
  editableGroups,
  isEnabled,
  parseCfg,
  splitDescription,
  typedValue,
  withParam,
} from './cfgparams';

const param = (name: string, type: string, defaultValue: string | null) =>
  ({ name, type, units: null, defaultValue, description: '' }) as CfgParam;

test('parsing cfg-strings in standard form', () => {
  expect(parseCfg('Al_sg225.ncmat')).toEqual({
    data: 'Al_sg225.ncmat',
    params: new Map(),
  });
  const cfg = parseCfg('Al_sg225.ncmat;dir1=@crys_hkl:1,1,1@lab:0,0,1;temp=20');
  expect(cfg.data).toBe('Al_sg225.ncmat');
  expect([...cfg.params]).toEqual([
    ['dir1', '@crys_hkl:1,1,1@lab:0,0,1'],
    ['temp', '20'],
  ]);
  // Parameters of single phases are part of the data:
  const phases = parseCfg('phases<0.5*A.ncmat;temp=20&0.5*B.ncmat>;temp=300');
  expect(phases.data).toBe('phases<0.5*A.ncmat;temp=20&0.5*B.ncmat>');
  expect([...phases.params]).toEqual([['temp', '300']]);
  expect(parseCfg('gasmix::air/2bar;density=0.5x').data).toBe(
    'gasmix::air/2bar',
  );
});

test('changing parameters', () => {
  const cfg = 'A.ncmat;coh_elas=0;temp=200';
  expect(withParam(cfg, 'temp', '20C')).toBe('A.ncmat;coh_elas=0;temp=20C');
  expect(withParam(cfg, 'vdoslux', '5')).toBe(
    'A.ncmat;coh_elas=0;temp=200;vdoslux=5',
  );
  expect(withParam(cfg, 'coh_elas', null)).toBe('A.ncmat;temp=200');
  expect(withParam('A.ncmat', 'temp', null)).toBe('A.ncmat');
  expect(withParam('phases<0.5*A.ncmat&0.5*B.ncmat>', 'temp', '5')).toBe(
    'phases<0.5*A.ncmat&0.5*B.ncmat>;temp=5',
  );
});

test('editable parameters', () => {
  const groups = editableGroups([
    {
      title: 'G1',
      params: [param('a', 'boolean', '1'), param('b', 'pseudo', null)],
    },
    { title: 'G2', params: [param('c', 'pseudo', null)] },
  ]);
  expect(groups.map((g) => [g.title, g.params.map((p) => p.name)])).toEqual([
    ['G1', ['a']],
  ]);
});

test('values', () => {
  const temp = param('temp', 'floating point number', '-1');
  expect(typedValue(temp, ' 20C ')).toBe('20C');
  expect(typedValue(temp, '  ')).toBeNull();
  expect(typedValue(temp, '-1')).toBeNull();
  const flag = param('coh_elas', 'boolean', '1');
  expect(isEnabled(flag, undefined)).toBe(true);
  expect(isEnabled(flag, '0')).toBe(false);
  expect(isEnabled(param('x', 'boolean', '0'), undefined)).toBe(false);
});

test('descriptions', () => {
  expect(splitDescription('One sentence.')).toEqual(['One sentence.', '']);
  expect(splitDescription('Value of 1.5 here. More text. And more.')).toEqual([
    'Value of 1.5 here.',
    'More text. And more.',
  ]);
});

test('parameters arranged in groups', () => {
  const groups = [
    {
      title: 'Base',
      params: ['temp', 'infofactory', 'cif.block', 'newparam'].map((n) =>
        param(n, 'string', null),
      ),
    },
    { title: 'Scatter', params: [param('coh_elas', 'boolean', '1')] },
  ];
  const shown = (data: string, set = new Map<string, string>()) =>
    arrangeParams(groups, data, set).map((g) => [
      g.title,
      g.open,
      g.params.map((p) => p.name),
    ]);
  expect(shown('Al_sg225.ncmat')).toEqual([
    ['Common', true, ['temp']],
    ['Physics components included', true, ['coh_elas']],
    ['For experts', false, ['infofactory']],
    ['Other', false, ['newparam']],
  ]);
  // (the parameters of CIF files only for those, or when one is set)
  expect(shown('my.CIF').at(-2)).toEqual(['CIF files', false, ['cif.block']]);
  expect(shown('codid::9008460').at(-2)?.[0]).toBe('CIF files');
  expect(shown('A.ncmat', new Map([['cif.block', 'x']])).at(-2)?.[0]).toBe(
    'CIF files',
  );
});
