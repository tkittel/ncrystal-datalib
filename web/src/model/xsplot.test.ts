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
  cfgParts,
  comparisonPlot,
  componentCfg,
  noAxisChoices,
  splitCommon,
  withAxisChoices,
  xsEnergyGrid,
  xsPlot,
} from './xsplot';

let core: Core;

beforeAll(async () => {
  core = await testCore();
});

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
  expect(byEnergy.curves.map((c) => c.label)).toEqual(['Total', 'Absorption']);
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
  // Without absorption: the total is the scattering, and the range is
  // from it
  const scattering = xsPlot(xs, 'wavelength', 'title', [], false);
  expect(scattering.curves.map((c) => [c.label, c.colour])).toEqual([
    ['Total', 8],
  ]);
  expect(Array.from(scattering.curves[0]?.y ?? [])).toEqual([2, 3]);
  expect(scattering.y.range?.[1]).toBeCloseTo(1.05 * 3, 12);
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
    'Absorption',
    'Part A',
  ]);
  expect(Array.from(plot.curves[2]?.y ?? [])).toEqual([0, 3]);
});

// (of normalised cfg-strings, as the plots compare them)
const tokens = (cfg: string) => core.tokeniseCfg(core.normaliseCfg(cfg));

test('what cfg-strings have in common', () => {
  const split = (cfgs: string[]) =>
    splitCommon(cfgs.map((c) => cfgParts(tokens(c))));
  const al = 'Al_sg225.ncmat';
  expect(split([al, `${al};temp=100K`, ` ${al} ; temp=600K;`])).toEqual({
    common: al,
    rest: ['', 'temp=100', 'temp=600'],
  });
  expect(split([`${al};bragg=0;temp=20`, `${al};temp=30;bragg=0`])).toEqual({
    common: `${al};coh_elas=0`,
    rest: ['temp=20', 'temp=30'],
  });
  expect(split([`${al};temp=20`, 'Cu_sg225.ncmat;temp=20'])).toEqual({
    common: 'temp=20',
    rest: [al, 'Cu_sg225.ncmat'],
  });
  // Phases are not taken apart:
  const phases = `phases<0.5*${al};temp=20&0.5*Cu_sg225.ncmat>`;
  expect(split([` ${phases} `, `${al};temp=20`])).toEqual({
    common: '',
    rest: [phases, `${al};temp=20`],
  });
  expect(split([al])).toEqual({ common: al, rest: [''] });
});

test('plot comparing cfg-strings', () => {
  const ekin = Float64Array.of(0.01, 1);
  const curves = [
    {
      cfg: 'Al_sg225.ncmat',
      xs: {
        ekin,
        scatter: Float64Array.of(2, 3),
        absorption: Float64Array.of(0.5, 0.05),
      },
    },
    {
      cfg: 'Al_sg225.ncmat;temp=100K',
      xs: {
        ekin,
        scatter: Float64Array.of(1, 4),
        absorption: Float64Array.of(0.5, 0.05),
      },
    },
  ];
  const scatter = comparisonPlot(
    curves.map((c) => ({ ...c, tokens: tokens(c.cfg) })),
    'energy',
    false,
  );
  expect(scatter.title).toBe('"Al_sg225.ncmat": scattering cross section');
  expect(scatter.y.label).toBe('Scattering cross section (barn per atom)');
  expect(scatter.curves.map((c) => c.label)).toEqual([
    'no further parameters',
    '"temp=100"',
  ]);
  expect(Array.from(scatter.curves[1]?.y ?? [])).toEqual([1, 4]);
  expect(scatter.legend).toBe('inside');

  const total = comparisonPlot(
    curves.map((c) => ({ ...c, tokens: tokens(c.cfg) })),
    'wavelength',
    true,
  );
  expect(Array.from(total.curves[0]?.y ?? [])).toEqual([2.5, 3.05]);
  expect(total.curves[0]?.x[1]).toBeCloseTo(0.28601, 5);
  // The range covers all curves:
  expect(total.y.range?.[1]).toBeCloseTo(1.05 * 4.05, 12);

  // Hidden curves are left out, still naming the others, which keep their
  // colours:
  const some = comparisonPlot(
    curves.map((c, i) => ({
      ...c,
      tokens: tokens(c.cfg),
      colour: i + 3,
      hidden: i === 0,
    })),
    'energy',
    true,
  );
  expect(some.curves.map((c) => [c.label, c.colour])).toEqual([
    ['"temp=100"', 4],
  ]);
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
  // A range at first goes with its scale, and a logarithmic axis cannot
  // have ends at or below zero:
  const log = withAxisChoices(spec, { x: { scale: 'log' }, y: {} });
  expect(log.x).toEqual({ label: 'x', scale: 'log' });
  const ranged = withAxisChoices(spec, {
    x: { scale: 'log', range: [0, 5] },
    y: { range: [null, 3] },
  });
  expect(ranged.x).toEqual({ label: 'x', scale: 'log', range: [null, 5] });
  expect(ranged.y).toEqual({ label: 'y', scale: 'linear', range: [null, 3] });
  // Ends which would turn an axis round follow the data:
  const curve = { label: 'c', x: [1, 10], y: [2, 20], style: 'line' as const };
  const turned = withAxisChoices(
    { ...spec, curves: [curve], keepZoom: 'k' },
    { x: { range: [100, null] }, y: { range: [5, 1] } },
  );
  expect(turned.x.range).toEqual([null, null]);
  expect(turned.y.range).toEqual([null, null]);
  // A zoom is not kept across a choice:
  expect(turned.keepZoom).not.toBe('k');
});
