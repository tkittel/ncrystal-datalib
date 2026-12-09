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
  comparisonPlot,
  componentCfg,
  noAxisChoices,
  splitCommon,
  withAxisChoices,
  xsEnergyGrid,
  xsPlot,
} from './xsplot';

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
  // (wavelengths above 12 Å, at 12.8 Å here, do not set the range)
  const long = {
    ekin: Float64Array.of(0.0005, 0.01),
    scatter: Float64Array.of(100, 2),
    absorption: Float64Array.of(0, 0),
  };
  expect(xsPlot(long, 'wavelength', 'title').y.range?.[1]).toBeCloseTo(
    1.05 * 2,
    12,
  );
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

test('what cfg-strings have in common', () => {
  expect(
    splitCommon(['A.ncmat', 'A.ncmat;temp=100K', ' A.ncmat ; temp=600K;']),
  ).toEqual({ common: 'A.ncmat', rest: ['', 'temp=100K', 'temp=600K'] });
  expect(
    splitCommon(['A.ncmat;bragg=0;temp=20', 'A.ncmat;temp=30;bragg=0']),
  ).toEqual({ common: 'A.ncmat;bragg=0', rest: ['temp=20', 'temp=30'] });
  expect(splitCommon(['A.ncmat;temp=20', 'B.ncmat;temp=20'])).toEqual({
    common: 'temp=20',
    rest: ['A.ncmat', 'B.ncmat'],
  });
  // Semicolons inside phases do not split:
  expect(
    splitCommon(['phases<0.5*A.ncmat;temp=20&0.5*B.ncmat>', 'A.ncmat;temp=20']),
  ).toEqual({
    common: '',
    rest: ['phases<0.5*A.ncmat;temp=20&0.5*B.ncmat>', 'A.ncmat;temp=20'],
  });
  expect(splitCommon(['A.ncmat'])).toEqual({ common: 'A.ncmat', rest: [''] });
});

test('plot comparing cfg-strings', () => {
  const ekin = Float64Array.of(0.01, 1);
  const curves = [
    {
      cfg: 'A.ncmat',
      xs: {
        ekin,
        scatter: Float64Array.of(2, 3),
        absorption: Float64Array.of(0.5, 0.05),
      },
    },
    {
      cfg: 'A.ncmat;temp=100K',
      xs: {
        ekin,
        scatter: Float64Array.of(1, 4),
        absorption: Float64Array.of(0.5, 0.05),
      },
    },
  ];
  const scatter = comparisonPlot(curves, 'energy', 'scatter');
  expect(scatter.title).toBe('A.ncmat: scattering cross section');
  expect(scatter.y.label).toBe('Scattering cross section (barn per atom)');
  expect(scatter.curves.map((c) => c.label)).toEqual([
    'no further parameters',
    'temp=100K',
  ]);
  expect(Array.from(scatter.curves[1]?.y ?? [])).toEqual([1, 4]);
  expect(scatter.legend).toBe('inside');

  const total = comparisonPlot(curves, 'wavelength', 'total');
  expect(Array.from(total.curves[0]?.y ?? [])).toEqual([2.5, 3.05]);
  expect(total.curves[0]?.x[1]).toBeCloseTo(0.28601, 5);
  // The range covers all curves:
  expect(total.y.range?.[1]).toBeCloseTo(1.05 * 4.05, 12);
});

test('axes as chosen', () => {
  const spec = {
    title: 't',
    x: {
      label: 'x',
      scale: 'linear' as const,
      range: [0, 12] as [number, number],
    },
    y: { label: 'y', scale: 'linear' as const },
    curves: [],
  };
  expect(withAxisChoices(spec, noAxisChoices)).toBe(spec);
  // A range at first goes with its scale, and a logarithmic axis can not
  // have ends at or below zero:
  const log = withAxisChoices(spec, { x: { scale: 'log' }, y: {} });
  expect(log.x).toEqual({ label: 'x', scale: 'log' });
  const ranged = withAxisChoices(spec, {
    x: { scale: 'log', range: [0, 5] },
    y: { range: [null, 3] },
  });
  expect(ranged.x).toEqual({ label: 'x', scale: 'log', range: [null, 5] });
  expect(ranged.y).toEqual({ label: 'y', scale: 'linear', range: [null, 3] });
});
