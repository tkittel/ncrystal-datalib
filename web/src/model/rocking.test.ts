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
  braggAngle,
  facingCfg,
  type Hkl,
  mosaicity,
  parseHkl,
  planesCfg,
  primaryPlanes,
  rockingAngles,
  rockingNeutrons,
  rockingPlot,
} from './rocking';

let core: Core;
beforeAll(async () => {
  core = await testCore();
});

const ge511 =
  'stdlib::Ge_sg227.ncmat;mos=20arcmin;dir1=@crys_hkl:5,1,1@lab:0,0,1;dir2=@crys_hkl:0,-1,1@lab:0,1,0';

function curve(cfg: string, hkl: Hkl, wl: number) {
  const d = core.dspacing(cfg, hkl);
  const bragg = braggAngle(wl, d) ?? Number.NaN;
  const mos = mosaicity(core.decodeCfg(cfg)) ?? Number.NaN;
  const angles = rockingAngles(bragg, mos);
  const { ekin, directions } = rockingNeutrons(angles, wl);
  const facing = facingCfg(cfg, hkl);
  const xs = (c: string) => core.orientedCrossSections(c, ekin, directions);
  return {
    bragg,
    angles,
    all: xs(facing),
    planes: xs(planesCfg(facing, d)).scatter,
  };
}

test('Miller indices as typed', () => {
  expect(parseHkl('5 1 1')).toEqual([5, 1, 1]);
  expect(parseHkl(' 0, -1,1 ')).toEqual([0, -1, 1]);
  for (const bad of ['', '1 1', '1 1 1 1', '0 0 0', '1.5 0 0', '1 a 0', '111'])
    expect(parseHkl(bad)).toBeUndefined();
});

test('what a cfg-string says of a crystal', () => {
  const cfg = core.decodeCfg(ge511);
  expect(mosaicity(cfg)).toBeCloseTo((Math.PI / 180) * (20 / 60), 10);
  expect(primaryPlanes(cfg)).toEqual([5, 1, 1]);
  const powder = core.decodeCfg('stdlib::Ge_sg227.ncmat');
  expect(mosaicity(powder)).toBeUndefined();
  expect(primaryPlanes(powder)).toBeUndefined();
  // A direction not given by planes:
  const other = core.decodeCfg(ge511.replace('crys_hkl:5', 'crys:5'));
  expect(primaryPlanes(other)).toBeUndefined();
});

test('angles', () => {
  expect(braggAngle(2, 2)).toBeCloseTo(30);
  expect(braggAngle(4, 2)).toBeCloseTo(90);
  expect(braggAngle(4.1, 2)).toBeUndefined();
  // Never below 0 or above 90 degrees:
  expect(rockingAngles(0.1, 0.01)[0]).toBe(0);
  expect(rockingAngles(89.9, 0.01).at(-1)).toBe(90);
});

test.each([
  ['stdlib::Ge_sg227.ncmat', [1, 1, 1], 1.8],
  ['stdlib::C_sg194_pyrolytic_graphite.ncmat', [0, 0, 2], 2.4],
] as [string, Hkl, number][])('rocking curve of %s', (data, hkl, wl) => {
  const cfg = `${data};mos=0.3deg;dir1=@crys:1,0,0@lab:0,0,1;dir2=@crys:0,1,0@lab:0,1,0;dirtol=180deg`;
  const { bragg, angles, all, planes } = curve(cfg, hkl, wl);
  const peak = planes.indexOf(Math.max(...planes));
  expect(Math.abs((angles[peak] ?? 0) - bragg)).toBeLessThan(0.05);
  // The planes are among all, and nothing is left at the ends:
  planes.forEach((v, i) => {
    expect(all.scatter[i]).toBeGreaterThanOrEqual(v * (1 - 1e-9));
  });
  expect(planes[0]).toBe(0);
  expect(planes.at(-1)).toBe(0);
  // The integral over the angle is that of the kinematic theory:
  // wl^3 F^2 / (V sin(2 theta)), here per atom
  const info = core.materialInfo(cfg, { maxPlanes: 20 });
  const f2 = info.planes?.first.find(
    (p) => p.hkl.join() === hkl.join(),
  )?.fsquared;
  const { volume = Number.NaN, atomsPerCell = Number.NaN } =
    info.structure ?? {};
  const step = (((angles[1] ?? 0) - (angles[0] ?? 0)) * Math.PI) / 180;
  const integral = planes.reduce((sum, v) => sum + v * step, 0);
  const expected =
    (wl ** 3 * (f2 ?? Number.NaN)) /
    (volume * atomsPerCell * Math.sin((2 * bragg * Math.PI) / 180));
  expect(integral / expected).toBeCloseTo(1, 2);
});

test('any planes can be chosen', () => {
  for (const hkl of [
    [1, 0, 0],
    [0, 0, 2],
    [0, 2, 0],
    [-1, 1, 3],
  ] as Hkl[])
    expect(() => curve(ge511, hkl, 0.8)).not.toThrow();
});

test('plot', () => {
  const plot = rockingPlot(curve(ge511, [5, 1, 1], 1.8), [5, 1, 1], 'title');
  expect(plot.curves.map((c) => c.label)).toEqual([
    'Total',
    'Absorption',
    'Scattering',
    'Bragg diffraction, (5 1 1)',
  ]);
});
