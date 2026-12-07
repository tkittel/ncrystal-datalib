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
import { componentCfg, xsEnergyGrid, xsPlot } from './xsplot';

test('energy grid', () => {
  const grid = xsEnergyGrid(1e-5, 10, 7);
  expect(grid.length).toBe(7);
  expect(grid[0]).toBeCloseTo(1e-5, 15);
  expect(grid[3]).toBeCloseTo(1e-2, 12);
  expect(grid[6]).toBeCloseTo(10, 10);
});

test('plot of cross sections', () => {
  const xs = {
    ekin: Float64Array.of(0.01, 1),
    scatter: Float64Array.of(2, 3),
    absorption: Float64Array.of(0.5, 0.05),
  };
  const byEnergy = xsPlot(xs, 'energy', 'title');
  expect(byEnergy.x.scale).toBe('log');
  expect(byEnergy.curves.map((c) => c.label)).toEqual([
    'Total',
    'Scattering',
    'Absorption',
  ]);
  expect(Array.from(byEnergy.curves[0]?.y ?? [])).toEqual([2.5, 3.05]);
  expect(byEnergy.curves[0]?.x).toBe(xs.ekin);

  const byWavelength = xsPlot(xs, 'wavelength', 'title');
  expect(byWavelength.x.scale).toBe('linear');
  expect(byWavelength.y.range?.[1]).toBeCloseTo(1.05 * 3.05, 12);
  expect(byWavelength.curves[0]?.x[1]).toBeCloseTo(0.28601, 5);
});

test('parts of the scattering', () => {
  expect(componentCfg(' Al_sg225.ncmat;temp=20C; ', 'inelas')).toBe(
    'Al_sg225.ncmat;temp=20C;comp=inelas',
  );
  const xs = {
    ekin: Float64Array.of(0.01, 1),
    scatter: Float64Array.of(2, 3),
    absorption: Float64Array.of(0.5, 0.05),
  };
  const plot = xsPlot(xs, 'energy', 'title', [
    { label: 'Part A', scatter: Float64Array.of(0, 3) },
    { label: 'Part B', scatter: Float64Array.of(0, 0) },
  ]);
  // Parts which are zero everywhere are left out:
  expect(plot.curves.map((c) => c.label)).toEqual([
    'Total',
    'Scattering',
    'Absorption',
    'Part A',
  ]);
  expect(Array.from(plot.curves[3]?.y ?? [])).toEqual([0, 3]);
});
