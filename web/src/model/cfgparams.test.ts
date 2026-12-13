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
import type { CfgParam } from '../engine/api';
import type { Core } from '../engine/core';
import { testCore } from '../engine/testcore';
import {
  arrangeParams,
  cfgText,
  combined,
  combinedValue,
  decodedValue,
  isEnabled,
  luxLevels,
  setParams,
  setsPseudo,
  splitDescription,
  typedValue,
  usesCif,
  withParam,
} from './cfgparams';

let core: Core;

beforeAll(async () => {
  core = await testCore();
});

const param = (name: string, type: string, defaultValue: string | null) =>
  ({ name, type, units: null, defaultValue, description: '' }) as CfgParam;

test('parameters of cfg-strings', () => {
  const set = (cfg: string) => [...setParams(core.tokeniseCfg(cfg))];
  expect(set('Al_sg225.ncmat')).toEqual([]);
  // (as written, the last of repeated ones)
  expect(set('Al_sg225.ncmat;temp=20C;bragg=0;mos=1deg;temp=30')).toEqual([
    ['bragg', '0'],
    ['mos', '1deg'],
    ['temp', '30'],
  ]);
  // Of several phases, those of the material as a whole:
  expect(
    set(
      'phases<0.5*Al_sg225.ncmat;vdoslux=1&0.5*Cu_sg225.ncmat>;temp=300;density=2gcm3',
    ),
  ).toEqual([
    ['temp', '300'],
    ['density', '2gcm3'],
  ]);
});

test('changing parameters', () => {
  const changed = (cfg: string, name?: string, value?: string | null) => {
    const t = core.tokeniseCfg(cfg);
    return cfgText(name === undefined ? t : withParam(t, name, value ?? null));
  };
  const cfgs = [
    'Al_sg225.ncmat',
    'stdlib::Al_sg225.ncmat;coh_elas=0;temp=200;dcutoffup=inf;mos=1deg',
    'Al_sg225.ncmat;dir1=@crys_hkl:1,1,1@lab:0,0,1;' +
      'dir2=@crys:0,0,1@lab:1,0,0;lcaxis=@dir1;rot=0,1,0:30deg',
    'Al_sg225.ncmat;lcaxis=@lab:0,1,0;density=0.05perAa3;phasechoice=0',
    'phases<0.7*Al_sg225.ncmat;vdoslux=1&0.3*Cu_sg225.ncmat;density=0.9x>;' +
      'temp=300;density=2gcm3;phasechoice=1',
    'freegas::Ar/1.5kgm3;temp=250',
    'gasmix::air/2bar;density=0.5x',
  ];
  // Nothing changed, the same cfg-string:
  for (const cfg of cfgs) expect(changed(cfg)).toBe(cfg);
  const cfg = 'Al_sg225.ncmat;coh_elas=0;temp=200';
  expect(changed(cfg, 'temp', '20C')).toBe(
    'Al_sg225.ncmat;coh_elas=0;temp=20C',
  );
  expect(changed(cfg, 'vdoslux', '5')).toBe(
    'Al_sg225.ncmat;coh_elas=0;temp=200;vdoslux=5',
  );
  expect(changed(cfg, 'coh_elas', null)).toBe('Al_sg225.ncmat;temp=200');
  expect(changed('Al_sg225.ncmat', 'temp', null)).toBe('Al_sg225.ncmat');
  const phases = 'phases<0.5*Al_sg225.ncmat&0.5*Cu_sg225.ncmat;temp=20>';
  expect(changed(phases, 'temp', '5')).toBe(`${phases};temp=5`);
  expect(changed(`${phases};temp=5`, 'temp', null)).toBe(phases);
  expect(changed(phases, 'phasechoice', '1')).toBe(`${phases};phasechoice=1`);
  // (NCrystal takes -1 for dcutoff, as 0, but not -2)
  const dcutoff = (v: string) =>
    core.decodeCfg(changed(cfg, 'dcutoff', v)).params.dcutoff;
  expect(dcutoff('-1')).toBe(0);
  expect(() => dcutoff('-2')).toThrow(/dcutoff/);
});

test('pseudo parameters', () => {
  const groups = core.cfgParams();
  const sets = (cfg: string) => setsPseudo(core.tokeniseCfg(cfg), groups);
  expect(sets('Al_sg225.ncmat;bragg=0')).toBe(true);
  expect(sets('Al_sg225.ncmat;coh_elas=0;temp=20C')).toBe(false);
  expect(sets('phases<0.5*Al_sg225.ncmat;elas=0&0.5*Cu_sg225.ncmat>')).toBe(
    false,
  );
  expect(sets('phases<0.5*Al_sg225.ncmat&0.5*Cu_sg225.ncmat>;elas=0')).toBe(
    true,
  );
  // (not shown, as those they set are)
  const names = arrangeParams(groups, false, new Map()).flatMap((g) =>
    g.params.map((p) => p.name),
  );
  expect(names).toContain('coh_elas');
  expect(names).not.toContain('bragg');
});

test('lux, shown as the parameters it sets', () => {
  const groups = core.cfgParams();
  const byName = new Map(
    groups.flatMap((g) => g.params).map((p) => [p.name, p]),
  );
  const lux = arrangeParams(groups, false, new Map())
    .flatMap((g) => g.params)
    .find((p) => p.name === 'lux');
  expect(lux?.defaultValue).toBe('3');
  expect(luxLevels.map((l) => l.value)).toContain(lux?.defaultValue);
  const parts = (combined.lux ?? []).flatMap((n) => byName.get(n) ?? []);
  expect(parts.map((p) => p.name)).toEqual(['elaslux', 'vdoslux', 'knllux']);
  const shown = (cfg: string) => combinedValue(core.decodeCfg(cfg), parts);
  expect(shown('Al_sg225.ncmat')).toEqual({ value: '3' });
  expect(shown('Al_sg225.ncmat;lux=5')).toEqual({ value: '5' });
  expect(shown('Al_sg225.ncmat;lux=5;vdoslux=2')).toEqual({
    text: 'elaslux=5;vdoslux=2;knllux=5',
  });
  const phases = 'phases<0.5*Al_sg225.ncmat&0.5*Cu_sg225.ncmat>';
  expect(shown(`${phases};lux=1`)).toEqual({ value: '1' });
  expect(shown('phases<0.5*Al_sg225.ncmat;lux=1&0.5*Cu_sg225.ncmat>')).toEqual({
    text: 'differs between phases',
  });
  const vdoslux = byName.get('vdoslux');
  if (vdoslux)
    expect(decodedValue(core.decodeCfg('Al_sg225.ncmat;lux=5'), vdoslux)).toBe(
      '5',
    );
  // (it is not normalised away, and replaces those it sets)
  const t = core.tokeniseCfg('Al_sg225.ncmat;vdoslux=1;elaslux=2;temp=20');
  expect(setsPseudo(core.tokeniseCfg('Al_sg225.ncmat;lux=4'), groups)).toBe(
    false,
  );
  expect(cfgText(withParam(t, 'lux', '4'))).toBe(
    'Al_sg225.ncmat;temp=20;lux=4',
  );
  expect(cfgText(withParam(t, 'lux', null))).toBe('Al_sg225.ncmat;temp=20');
});

test('CIF data', () => {
  core.registerData('my.cif', 'not read yet');
  expect(usesCif(core.decodeCfg('my.cif'))).toBe(true);
  expect(usesCif(core.decodeCfg('Al_sg225.ncmat'))).toBe(false);
  expect(usesCif(core.decodeCfg('phases<0.5*Al_sg225.ncmat&0.5*my.cif>'))).toBe(
    true,
  );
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
  const shown = (cif: boolean, set = new Map<string, string>()) =>
    arrangeParams(groups, cif, set).map((g) => [
      g.title,
      g.open,
      g.params.map((p) => p.name),
    ]);
  expect(shown(false)).toEqual([
    ['Common', true, ['temp']],
    ['Physics components included', true, ['coh_elas']],
    ['For experts', false, ['infofactory']],
    ['Other', false, ['newparam']],
  ]);
  // (the parameters of CIF files only for those, or when one is set)
  expect(shown(true).at(-2)).toEqual(['CIF files', false, ['cif.block']]);
  expect(shown(false, new Map([['cif.block', 'x']])).at(-2)?.[0]).toBe(
    'CIF files',
  );
});
