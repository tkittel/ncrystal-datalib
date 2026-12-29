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
  dataTypes,
  decodedValue,
  isEnabled,
  luxOptions,
  luxValue,
  setParams,
  setsPseudo,
  splitDescription,
  typedValue,
  unplacedParams,
  withDataName,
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
  // Another name of the data, with the same parameters:
  expect(
    withDataName(
      core.tokeniseCfg('stdlib::Al_sg225.ncmat;temp=77K;bragg=0'),
      'old/Al_sg225.ncmat',
    ),
  ).toBe('old/Al_sg225.ncmat;temp=77K;bragg=0');
  // (NCrystal takes -1 for dcutoff, as 0, but not -2)
  const dcutoff = (v: string) =>
    core.decodeCfg(changed(cfg, 'dcutoff', v)).params.dcutoff;
  expect(dcutoff('-1')).toBe(0);
  expect(() => dcutoff('-2')).toThrow(/dcutoff/);
});

test('pseudo parameters', () => {
  const doc = core.cfgParams();
  const sets = (cfg: string) => setsPseudo(core.tokeniseCfg(cfg), doc.groups);
  expect(sets('Al_sg225.ncmat;bragg=0')).toBe(true);
  expect(sets('Al_sg225.ncmat;coh_elas=0;temp=20C')).toBe(false);
  expect(sets('phases<0.5*Al_sg225.ncmat;elas=0&0.5*Cu_sg225.ncmat>')).toBe(
    false,
  );
  expect(sets('phases<0.5*Al_sg225.ncmat&0.5*Cu_sg225.ncmat>;elas=0')).toBe(
    true,
  );
  // (not shown, as those they set are)
  const names = arrangeParams(doc, [], new Map()).flatMap((g) =>
    g.params.map((p) => p.name),
  );
  expect(names).toContain('coh_elas');
  expect(names).not.toContain('bragg');
  expect(names).not.toContain('comp');
});

test('all parameters of NCrystal are placed', () => {
  expect(unplacedParams(core.cfgParams().groups)).toEqual([]);
});

test('lux, shown as the parameters it sets', () => {
  const doc = core.cfgParams();
  const byName = new Map(
    doc.groups.flatMap((g) => g.params).map((p) => [p.name, p]),
  );
  const lux = arrangeParams(doc, [], new Map())
    .flatMap((g) => g.params)
    .find((p) => p.name === 'lux');
  expect(lux?.defaultValue).toBe('3');
  const options = luxOptions(doc.luxury);
  expect(options.map((o) => o.value)).toEqual([
    '0',
    '1',
    '2',
    '3',
    '4',
    '5',
    '6',
  ]);
  expect(options[0]?.label).toMatch(
    /^0: \S.* precision \(cost: [a-z].*\) \[⚠ not for general use\]$/,
  );
  expect(options[3]?.label).toMatch(/^3: \S.* precision \(cost: [a-z].*\)$/);
  expect(options.map((o) => o.special)).toEqual([
    true,
    false,
    false,
    false,
    false,
    false,
    true,
  ]);
  const parts = doc.luxury.params.flatMap((n) => byName.get(n) ?? []);
  expect(parts.map((p) => p.name)).toEqual(['elaslux', 'vdoslux', 'knllux']);
  const shown = (cfg: string) => luxValue(core.decodeCfg(cfg), parts);
  expect(shown('Al_sg225.ncmat')).toEqual({ value: '3' });
  expect(shown('Al_sg225.ncmat;lux=5')).toEqual({ value: '5' });
  expect(shown('Al_sg225.ncmat;elaslux=2;vdoslux=2;knllux=2')).toEqual({
    value: '2',
  });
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
  expect(setsPseudo(core.tokeniseCfg('Al_sg225.ncmat;lux=4'), doc.groups)).toBe(
    false,
  );
  expect(cfgText(withParam(t, 'lux', '4', doc.luxury.params))).toBe(
    'Al_sg225.ncmat;temp=20;lux=4',
  );
  expect(cfgText(withParam(t, 'lux', null, doc.luxury.params))).toBe(
    'Al_sg225.ncmat;temp=20',
  );
});

test('formats of the data', () => {
  core.registerData('my.cif', 'not read yet');
  expect(dataTypes(core.decodeCfg('my.cif'))).toEqual(['cif']);
  expect(dataTypes(core.decodeCfg('Al_sg225.ncmat'))).toEqual(['ncmat']);
  expect(
    dataTypes(core.decodeCfg('phases<0.5*Al_sg225.ncmat&0.5*my.cif>')),
  ).toEqual(['ncmat', 'cif']);
});

test('values', () => {
  const temp = param('temp', 'floating point number', '-1');
  expect(typedValue(temp, ' 20C ')).toBe('20C');
  expect(typedValue(temp, '  ')).toBeNull();
  expect(typedValue(temp, '-1')).toBeNull();
  const flag = param('coh_elas', 'boolean', '1');
  const enabled = (cfg: string) =>
    isEnabled(decodedValue(core.decodeCfg(cfg), flag));
  expect(enabled('Al_sg225.ncmat')).toBe(true);
  for (const v of ['1', 'true'])
    expect(enabled(`Al_sg225.ncmat;coh_elas=${v}`)).toBe(true);
  for (const v of ['0', 'false'])
    expect(enabled(`Al_sg225.ncmat;coh_elas=${v}`)).toBe(false);
});

test('descriptions', () => {
  expect(splitDescription('One sentence.')).toEqual(['One sentence.', '']);
  expect(splitDescription('Value of 1.5 here. More text. And more.')).toEqual([
    'Value of 1.5 here.',
    'More text. And more.',
  ]);
});

test('parameters arranged in groups', () => {
  const doc = core.cfgParams();
  const shown = (types: string[], set = new Map<string, string>()) =>
    arrangeParams(doc, types, set).map((g) => [
      g.title,
      g.open,
      g.params.map((p) => p.name),
    ]);
  expect(shown(['ncmat'])).toEqual([
    ['', true, ['temp', 'lux', 'density']],
    ['Physics components', true, ['coh_elas', 'incoh_elas', 'inelas', 'sans']],
    [
      'Single crystals',
      false,
      [
        'mos',
        'dir1',
        'dir2',
        'dirtol',
        'rot',
        'mosprec',
        'sccutoff',
        'lcaxis',
        'lcmode',
      ],
    ],
    ['Atom data', false, ['atomdb']],
    [
      'Advanced',
      false,
      [
        'elaslux',
        'vdoslux',
        'knllux',
        'dcutoff',
        'dcutoffup',
        'strain',
        'phasechoice',
        'infofactory',
        'scatfactory',
        'absnfactory',
      ],
    ],
  ]);
  // (the parameters of data in some formats only for those, or when one is
  // set)
  expect(shown(['cif']).at(-1)?.slice(0, 2)).toEqual(['CIF data', false]);
  expect(shown(['ncmat', 'nxs']).at(-1)).toEqual([
    'NXS data',
    false,
    ['nxs.ignore_atomdata'],
  ]);
  expect(shown([], new Map([['cif.block', 'x']])).at(-1)?.[0]).toBe('CIF data');
});
