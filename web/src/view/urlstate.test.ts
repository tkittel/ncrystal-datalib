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
import { formatHash, parseHash, type UrlState } from './urlstate';

test('the state survives the address', () => {
  const states: UrlState[] = [
    {
      view: 'overview',
      kept: [],
      plugins: [],
      phases: [],
      phaseParams: '',
      phasesByMass: false,
      xvar: 'energy',
      axes: { x: {}, y: {} },
    },
    {
      cfg: 'gasmix::0.7xCO2+0.3xAr/1.5bar;temp=50C',
      view: 'composition',
      kept: ['Al_sg225.ncmat; temp=10K', 'a%b#c'],
      plugins: ['DummyPlugin', 'GraphiticData'],
      phases: [
        { fraction: '0.25', cfg: 'phases<0.5*A.ncmat&0.5*B.ncmat>' },
        { fraction: '', cfg: 'C.ncmat; dcutoff=0.5' },
      ],
      phaseParams: 'temp=20C;density=2gcm3',
      phasesByMass: true,
      xvar: 'wavelength',
      axes: {
        x: { scale: 'linear', range: [0.001, null] },
        y: { range: [1, 1e3] },
      },
    },
    {
      cfg: 'Al_sg225.ncmat',
      view: 'validation',
      kept: [],
      plugins: [],
      phases: [],
      phaseParams: '',
      phasesByMass: false,
      xvar: 'energy',
      axes: { x: {}, y: {} },
      sources: 1,
    },
  ];
  for (const state of states)
    expect(parseHash(formatHash(state))).toEqual(state);
  // (bare for the page as at first)
  expect(formatHash(states[0] as UrlState)).toBe('');
});

test('addresses written by hand', () => {
  // ("+" is not a space here, and unknown views are the default one)
  expect(parseHash('cfg=gasmix::0.7xCO2+0.3xAr&view=nosuch')).toMatchObject({
    cfg: 'gasmix::0.7xCO2+0.3xAr',
    view: 'overview',
  });
  expect(parseHash('cfg=Al.ncmat&view=info').view).toBe('composition');
  // (ends of ranges which are not numbers follow the data)
  expect(parseHash('xscale=log&xrange=x,5&yscale=no&yrange=,').axes).toEqual({
    x: { scale: 'log', range: [null, 5] },
    y: {},
  });
});
