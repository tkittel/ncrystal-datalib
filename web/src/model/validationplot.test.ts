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
import type { ValidationPlot } from '../data/validation';
import type { Core } from '../engine/core';
import { testCore } from '../engine/testcore';
import {
  atDefaultTemperature,
  atDefaultTemperatures,
  cfgTemperature,
  datasetLabel,
  logRangeY,
  seriesLabels,
  validationGrid,
  validationPlotSpec,
} from './validationplot';

let core: Core;

beforeAll(async () => {
  core = await testCore();
});

const plot: ValidationPlot = {
  kind: 'total_xs',
  cfgs: ['X.ncmat', 'X.ncmat;temp=100K'],
  comment: '',
  xmin: 1e-7,
  xmax: 1,
  ymin: null,
  ymax: 50,
  default_temperatures: null,
  datasets: [
    {
      label: 'A.Author et al. (1960)',
      note: 'powder',
      divide_by: 1,
      source: {
        library: 'EXFOR',
        id: '12345002',
        title: 'Title',
        authors: ['A.Author', 'B.Author'],
        year: '1960',
        publications: [{ text: 'Phys. Rev. 1, 2 (1960)', doi: null, note: '' }],
        updated: '2000-01-01',
        url: 'https://example.org/',
        origin: '',
        terms: {
          id: 'CC-BY-4.0',
          label: 'CC BY 4.0',
          url: 'https://creativecommons.org/licenses/by/4.0/',
          stated_at: 'https://example.org/',
          by: null,
          year: null,
        },
      },
      series: [
        { temperature: 77.35, ekin: [0.01], xs: [2], xs_err: [0.1] },
        { temperature: 293.15, ekin: [0.02], xs: [3], xs_err: null },
      ],
    },
  ],
};

test('grid covers both the default and the requested range', () => {
  const grid = validationGrid(plot);
  expect(grid[0]).toBeCloseTo(1e-7, 18);
  expect(grid.at(-1)).toBeCloseTo(10, 10);
});

test('labels of series', () => {
  expect(seriesLabels(plot.datasets[0] as never)).toEqual([
    'A.Author et al. (1960), 77.3 K, powder',
    'A.Author et al. (1960), 293 K, powder',
  ]);
  expect(datasetLabel(plot.datasets[0] as never)).toBe(
    'A.Author et al. (1960), 77.3 and 293 K, powder',
  );
});

test('plot with lines for cfg-strings and points for measurements', () => {
  const xs = {
    ekin: Float64Array.of(0.01, 1),
    scatter: Float64Array.of(2, 3),
    absorption: Float64Array.of(0.5, 0.05),
  };
  const spec = validationPlotSpec('X.ncmat', plot, [{ cfg: 'X.ncmat', xs }]);
  expect(spec.x.range).toEqual([1e-7, 1]);
  // Without a requested limit, the y-axis follows the values shown, and not
  // their uncertainties:
  expect(spec.y.range?.[0]).toBeCloseTo(2 / 1.1, 10);
  expect(spec.y.range?.[1]).toBe(50);
  expect(spec.curves.map((c) => c.style)).toEqual(['line', 'points', 'points']);
  expect(Array.from(spec.curves[0]?.y ?? [])).toEqual([2.5, 3.05]);
  expect(spec.curves[1]?.yerr).toEqual([0.1]);
  expect(spec.curves[2]?.yerr).toBeUndefined();
});

test('range of a logarithmic y-axis', () => {
  const curve = (x: number[], y: number[]) => ({
    label: '',
    x,
    y,
    yerr: y.map(() => 100),
    style: 'points' as const,
  });
  // Values at x-values outside the range, and those which are not positive,
  // are left out:
  const curves = [curve([0.5, 1, 2, 30], [1e-9, 1, 0, 1e9]), curve([3], [1e4])];
  const [low, high] = logRangeY(curves, [1, 10]);
  expect(low).toBeCloseTo(1 / 1e4 ** 0.05, 10);
  expect(high).toBeCloseTo(1e4 * 1e4 ** 0.05, 6);
  expect(logRangeY(curves, [100, 200])).toEqual([null, null]);
});

test('temperatures of cfg-strings', () => {
  const t = (cfg: string) => cfgTemperature(core.decodeCfg(cfg));
  const al = 'Al_sg225.ncmat';
  expect(t(`${al};temp=200`)).toBe(200);
  expect(t(`${al};temp = 200K ;dcutoff=0.5`)).toBe(200);
  expect(t(`${al};temp=20C`)).toBeCloseTo(293.15);
  expect(t(`${al};temp=70F`)).toBeCloseTo(294.261);
  expect(t(`${al};temp=100K;temp=200K`)).toBe(200);
  expect(t(`phases<0.5*${al}&0.5*Cu_sg225.ncmat>;temp=50`)).toBe(50);
  for (const none of [
    `${al};temp=-1`,
    `${al};dcutoff=0.5`,
    al,
    `phases<0.5*${al};temp=50&0.5*Cu_sg225.ncmat>`,
  ])
    expect(t(none)).toBeUndefined();
});

test('default temperatures of a plot', () => {
  expect(atDefaultTemperature(plot as never, 77)).toBe(true);
  const some = { ...plot, default_temperatures: [293] } as never;
  expect(atDefaultTemperature(some, 293.6)).toBe(true);
  expect(atDefaultTemperature(some, 77.3)).toBe(false);
  expect(atDefaultTemperature(some, null)).toBe(true);
  expect(
    atDefaultTemperatures(some).datasets[0]?.series.map((s) => s.temperature),
  ).toEqual([293.15]);
});
