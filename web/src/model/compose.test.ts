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
  formulaElements,
  formulaProblem,
  freeGasCfg,
  type GasMixSpec,
  gasMixCfg,
  solidCfg,
} from './compose';

let core: Core;

beforeAll(async () => {
  core = await testCore();
});

const air: GasMixSpec = {
  components: [{ formula: 'air', fraction: 1 }],
  fractions: 'molar',
};
const mix: GasMixSpec = {
  components: [
    { formula: 'CO2', fraction: 0.7 },
    { formula: 'Ar', fraction: 0.3 },
  ],
  fractions: 'molar',
};

// The composed cfg-strings, with what the NCrystal description of the
// resulting material must contain.
const cases: [string, string, RegExp][] = [
  [
    solidCfg({ formula: 'B4C', density: { value: 2.52, unit: 'gcm3' } }),
    'solid::B4C/2.52gcm3',
    /2\.52\d* g\/cm3/,
  ],
  [
    solidCfg({
      formula: ' Al2O3 ',
      density: { value: 3900, unit: 'kgm3' },
      vibration: { debyeTemperature: 500 },
      temperature: { value: 20, unit: 'C' },
    }),
    'solid::Al2O3/3900kgm3/TDebye500K;temp=20C',
    /293\.15/,
  ],
  [
    solidCfg({
      formula: 'SiO2',
      density: { value: 2.2, unit: 'gcm3' },
      vibration: { msd: 0.015, at: 300 },
    }),
    'solid::SiO2/2.2gcm3/msd0.015at300K',
    /2\.2\d* g\/cm3/,
  ],
  [
    solidCfg({
      formula: 'Al2O3',
      density: { value: 4, unit: 'gcm3' },
      elementVibrations: {
        Al: { msd: 0.004, at: 20 },
        O: { debyeTemperature: 1000 },
      },
    }),
    'solid::Al2O3/4gcm3/msd0.004at20K_Al/TDebye1000K_O',
    /4\d* g\/cm3/,
  ],
  [
    freeGasCfg({
      formula: 'Ar',
      density: { value: 0.06, unit: 'perAa3' },
      temperature: { value: 80, unit: 'K' },
    }),
    'freegas::Ar/0.06perAa3;temp=80K',
    /Temperature\s*: 80 kelvin/,
  ],
  [gasMixCfg(air), 'gasmix::air', /Gas/],
  [
    gasMixCfg({
      ...air,
      pressure: { value: 900, unit: 'hPa' },
      temperature: { value: -10, unit: 'C' },
      relativeHumidity: 0.5,
    }),
    'gasmix::air/900hPa/-10C/0.5relhumidity',
    /263\.15/,
  ],
  [gasMixCfg(mix), 'gasmix::0.7xCO2+0.3xAr', /Gas/],
  [
    gasMixCfg({
      ...mix,
      fractions: 'mass',
      pressure: { value: 1.5, unit: 'atm' },
      temperature: { value: 250, unit: 'K' },
    }),
    'gasmix::0.7xCO2+0.3xAr/massfractions/1.5atm/250K',
    /250 kelvin/,
  ],
];

test.each(cases)('%s', (cfg, expected, described) => {
  expect(cfg).toBe(expected);
  expect(core.dump(cfg, 0)).toMatch(described);
});

test('invalid specifications', () => {
  const density = { value: 1, unit: 'gcm3' } as const;
  expect(formulaProblem('CO2')).toBeUndefined();
  expect(formulaProblem('')).toMatch(/needed/);
  expect(formulaProblem('C;temp=1')).toMatch(/Invalid/);
  expect(() => solidCfg({ formula: 'Al/2', density })).toThrow(/formula/);
  expect(() =>
    solidCfg({ formula: 'Al', density: { value: 0, unit: 'gcm3' } }),
  ).toThrow(/density/);
  expect(() =>
    solidCfg({
      formula: 'Al',
      density,
      vibration: { debyeTemperature: Number.NaN },
    }),
  ).toThrow(/Debye/);
  expect(() =>
    solidCfg({
      formula: 'Al',
      density,
      elementVibrations: { Al: { msd: 0.01, at: Number.NaN } },
    }),
  ).toThrow(/temperature of the msd of Al/);
  expect(() =>
    solidCfg({
      formula: 'Al',
      density,
      vibration: { debyeTemperature: 400 },
      elementVibrations: { Al: { msd: 0.01, at: 300 } },
    }),
  ).toThrow(/not both/);
  expect(formulaElements('Gd2O3')).toEqual(['Gd', 'O']);
  expect(formulaElements('CH3CH2OH')).toEqual(['C', 'H', 'O']);
  expect(() =>
    freeGasCfg({
      formula: 'Ar',
      density,
      temperature: { value: 0, unit: 'K' },
    }),
  ).toThrow(/temperature/);
  expect(() => gasMixCfg({ ...mix, components: [] })).toThrow(/one component/);
  expect(() =>
    gasMixCfg({
      ...mix,
      components: [
        { formula: 'air', fraction: 0.8 },
        { formula: 'CO2', fraction: 0.2 },
      ],
    }),
  ).toThrow(/Air can only be used on its own/);
  expect(() =>
    gasMixCfg({
      ...mix,
      components: [
        { formula: 'CO2', fraction: 0.7 },
        { formula: 'Ar', fraction: 0.4 },
      ],
    }),
  ).toThrow(/add up to 1/);
  // (sums which are 1 but for rounding)
  expect(
    gasMixCfg({
      ...mix,
      components: [
        { formula: 'CO2', fraction: 0.1 },
        { formula: 'Ar', fraction: 0.2 },
        { formula: 'He', fraction: 0.7 },
      ],
    }),
  ).toBe('gasmix::0.1xCO2+0.2xAr+0.7xHe');
  expect(() =>
    gasMixCfg({
      ...mix,
      components: [
        { formula: 'CO2', fraction: 0.7 },
        { formula: 'Ar', fraction: -1 },
      ],
    }),
  ).toThrow(/fraction of Ar/);
  expect(() => gasMixCfg({ ...air, relativeHumidity: 2 })).toThrow(/humidity/);
  expect(() =>
    gasMixCfg({ ...air, pressure: { value: 0, unit: 'bar' } }),
  ).toThrow(/pressure/);
});
