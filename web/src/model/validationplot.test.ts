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
import type {
  DataFile,
  DataSeries,
  Dataset,
  GDOSParams,
  ValidationPlot,
  VDOSData,
} from '../data/validation';
import type { Core } from '../engine/core';
import { testCore } from '../engine/testcore';
import {
  areaBetween,
  braggEdges,
  cfgTemperature,
  datasetLabel,
  gdosLabel,
  hasExtras,
  hasOld,
  linearGrid,
  logRangeY,
  plotSummary,
  seriesLabels,
  thinned,
  validationEnergies,
  validationGrid,
  validationPlotSpec,
  withoutDebye,
} from './validationplot';

let core: Core;

beforeAll(async () => {
  core = await testCore();
});

const curve = (cfg: string, temperature: number | null, xs: number[]) => ({
  cfg,
  element: null,
  temperature,
  x: [0.01, 1],
  y: xs,
});

const plot: ValidationPlot = {
  kind: 'total_xs',
  title: '',
  cfgs: ['X.ncmat'],
  extra_cfgs: ['X.ncmat;temp=100K'],
  comment: '',
  xmin: 1e-7,
  xmax: 1,
  ymin: null,
  ymax: 50,
  curves: [
    curve('X.ncmat', null, [2.5, 3.05]),
    curve('X.ncmat;temp=100K', 100, [2, 3]),
  ],
  old_curves: [],
  from_vdos: [],
  no_data_reason: '',
  directions: [],
  direction_vectors: {},
  vdos_curves: [],
  datafile_curves: [],
  datasets: [
    {
      label: 'A.Author et al. (1960)',
      target: null,
      calculated: null,
      line: false,
      line_reason: '',
      vdos_of: null,
      branch_reason: '',
      note: 'powder',
      quantity: 'total_xs',
      divide_by: 1,
      element: null,
      gamma: null,
      gamma_reference: '',
      gamma_reason: '',
      extra: false,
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
        {
          temperature: 77.35,
          direction: null,
          branch: null,
          method: null,
          site: null,
          position: null,
          component: null,
          gdos: null,
          extra: false,
          x: [0.01],
          y: [2],
          y_err: [0.1],
        },
        {
          temperature: 293.15,
          direction: null,
          branch: null,
          method: null,
          site: null,
          position: null,
          component: null,
          gdos: null,
          extra: true,
          x: [0.02],
          y: [3],
          y_err: null,
        },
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

test('one line per plot', () => {
  expect(plotSummary(plot)).toBe(
    'Total cross section: 1 curve, data of A.Author et al. (1960)',
  );
  const set = plot.datasets[0] as Dataset;
  const many: ValidationPlot = {
    ...plot,
    cfgs: ['A', 'B'],
    datasets: ['A (1)', 'B (2)', 'B (2)', 'C (3)', 'D (4)', 'E (5)'].map(
      (label, i) => ({ ...set, label, extra: i === 5 }),
    ),
  };
  // (the same label once, and extra data sets left out)
  expect(plotSummary(many)).toBe(
    'Total cross section: 2 curves, data of A (1), B (2) and 2 more',
  );
  expect(plotSummary({ ...plot, datasets: [] })).toBe(
    'Total cross section: 1 curve',
  );
  expect(plotSummary({ ...plot, title: 'Powders' })).toBe(
    'Total cross section: Powders',
  );
  expect(
    validationPlotSpec('X.ncmat', { ...plot, title: 'Powders' }, false).title,
  ).toBe('X.ncmat: Powders');
});

test('plot with lines for cfg-strings and points for measurements', () => {
  const spec = validationPlotSpec('X.ncmat', plot, false);
  expect(spec.x.range).toEqual([1e-7, 1]);
  // Without a requested limit, the y-axis follows the values shown, and not
  // their uncertainties:
  expect(spec.y.range?.[0]).toBeCloseTo(2 / 1.1, 10);
  expect(spec.y.range?.[1]).toBe(50);
  // (without the extra curve and series)
  expect(spec.curves.map((c) => c.style)).toEqual(['line', 'points']);
  expect(Array.from(spec.curves[0]?.y ?? [])).toEqual([2.5, 3.05]);
  expect(spec.curves[1]?.yerr).toEqual([0.1]);
  expect(hasExtras(plot)).toBe(true);

  // All, with that of the page, and colours which follow the curves:
  const xs = {
    ekin: Float64Array.of(0.01, 1),
    scatter: Float64Array.of(2, 3),
    absorption: Float64Array.of(0.5, 0.05),
  };
  const all = validationPlotSpec('X.ncmat', plot, true, {
    cfg: 'X.ncmat;temp=5K',
    xs,
  });
  expect(all.curves.map((c) => [c.style, c.colour])).toEqual([
    ['line', 0],
    ['line', 1],
    ['dashes', 2],
    ['points', 3],
    ['points', 4],
  ]);
  expect(Array.from(all.curves[2]?.y ?? [])).toEqual([2.5, 3.05]);
  expect(all.curves[4]?.yerr).toBeUndefined();
});

test('curves of the previous version of the data file', () => {
  const withOld: ValidationPlot = {
    ...plot,
    old_curves: [curve('old/X', null, [2.4, 3]), curve('old/Y', 100, [1, 2])],
  };
  expect(hasOld(plot)).toBe(false);
  expect(hasOld(withOld)).toBe(true);
  expect(hasOld({ ...plot, old_curves: [null, null] })).toBe(false);
  const shown = (all: boolean, old: boolean) =>
    validationPlotSpec('X.ncmat', withOld, all, undefined, old).curves.map(
      (c) => [c.label, c.style, c.colour, c.below ?? false, c.thin ?? false],
    );
  // (labelled by the curve they are the old ones of, in its colour, and
  // extra ones with them)
  expect(shown(false, true)).toEqual([
    ['"X.ncmat"', 'line', 0, false, false],
    ['"X.ncmat" (old)', 'dashes', 0, true, true],
    ['A.Author et al. (1960), 77.3 K, powder', 'points', 3, false, false],
  ]);
  expect(shown(true, true).map((c) => c[0])).toEqual([
    '"X.ncmat"',
    '"X.ncmat;temp=100K"',
    '"X.ncmat" (old)',
    '"X.ncmat;temp=100K" (old)',
    'A.Author et al. (1960), 77.3 K, powder',
    'A.Author et al. (1960), 293 K, powder',
  ]);
  expect(shown(true, false)).toEqual(
    validationPlotSpec('X.ncmat', plot, true).curves.map((c) => [
      c.label,
      c.style,
      c.colour,
      false,
      false,
    ]),
  );
  // (none where a curve is not of the data file of the material)
  expect(
    validationPlotSpec(
      'X.ncmat',
      { ...withOld, old_curves: [null, curve('old/Y', 100, [1, 2])] },
      false,
      undefined,
      true,
    ).curves.map((c) => c.label),
  ).toEqual(['"X.ncmat"', 'A.Author et al. (1960), 77.3 K, powder']);
});

test('measurements have colours apart from those of the curves', () => {
  const temps: ValidationPlot = {
    ...plot,
    curves: [curve('A', 300, [1, 1]), curve('B', 100, [1, 1])],
    extra_cfgs: ['B'],
  };
  const colours = (all: boolean) =>
    validationPlotSpec('X', temps, all)
      .curves.filter((c) => c.style === 'points')
      .map((c) => c.colour);
  expect(colours(true)).toEqual([3, 4]);
  expect(colours(false)).toEqual([3]);
});

test('energies with points at Bragg edges', () => {
  const info = core.materialInfo('Al_sg225.ncmat', { maxPlanes: 5 });
  const edges = braggEdges(info, 3);
  expect(edges).toHaveLength(3);
  // (the first at the Bragg threshold, then increasing)
  expect(edges[0]).toBeCloseTo(
    0.081804209605 / (info.braggThreshold ?? 0) ** 2,
    12,
  );
  expect([...edges].sort((a, b) => a - b)).toEqual(edges);
  const e = validationEnergies(plot, [...edges, 1e3]);
  expect(e.length).toBe(validationGrid(plot).length + 6);
  expect([...e].sort((a, b) => a - b)).toEqual([...e]);
  const at = e.findIndex((v) => v > (edges[0] as number) * 0.99999);
  expect((e[at + 1] ?? 0) / (e[at] ?? 1)).toBeCloseTo(1 + 2e-7, 12);
});

test('points of curves which can be dropped', () => {
  // A power law and a step, on logarithmic axes:
  const x = [1, 2, 3, 4, 4, 5, 6];
  const y = [1, 4, 9, 16, 32, 50, 72];
  expect(thinned(x, y, 1e-9)).toEqual([0, 3, 4, 6]);
  expect(thinned([1, 2, 3], [1, 0, 1], 1e-9)).toEqual([0, 1, 2]);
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

test('grids and areas', () => {
  expect(linearGrid(10, 20, 3)).toEqual([10, 15, 20]);
  // (straight lines between the points, also in part)
  expect(areaBetween([0, 1, 2], [0, 2, 2], -1, 5)).toBe(3);
  expect(areaBetween([0, 1, 2], [0, 2, 2], 0.5, 1.5)).toBe(1.75);
});

// A heat capacity plot (with made-up values).
const heat: ValidationPlot = {
  ...plot,
  kind: 'heat_capacity',
  cfgs: ['X.ncmat'],
  extra_cfgs: [],
  xmin: 10,
  xmax: 300,
  ymax: null,
  curves: [
    {
      ...curve('X.ncmat', null, [1, 2.5]),
      x: [100, 300],
      debye: [400, null],
    },
  ],
  datasets: [
    {
      ...(plot.datasets[0] as Dataset),
      quantity: 'heat_capacity',
      gamma: [0.001, 0.002],
      series: [
        {
          temperature: null,
          direction: null,
          branch: null,
          method: null,
          site: null,
          position: null,
          component: null,
          gdos: null,
          extra: false,
          x: [100, 290],
          y: [1.1, 2.9],
          y_err: [0.1, 0.1],
          debye: { y: [390, null], low: [380, null], high: [410, null] },
        },
      ],
    },
  ],
};

test('heat capacities, and apparent Debye temperatures', () => {
  const spec = validationPlotSpec('X.ncmat', heat, false);
  expect(spec.title).toBe('X.ncmat: heat capacity compared with measurements');
  expect(spec.x).toEqual({
    label: 'Temperature (K)',
    scale: 'log',
    range: [10, 300],
  });
  expect(spec.y.scale).toBe('log');
  expect(spec.curves.map((c) => c.label)).toEqual([
    '"X.ncmat"',
    'A.Author et al. (1960), powder, electronic γT subtracted',
  ]);
  expect(Array.from(spec.curves[1]?.y ?? [])).toEqual([1.1, 2.9]);

  const debye = validationPlotSpec(
    'X.ncmat',
    heat,
    false,
    undefined,
    false,
    true,
  );
  expect(debye.y.label).toBe('Apparent Debye temperature (K)');
  expect(debye.y.scale).toBe('linear');
  const [line, points] = debye.curves;
  // (gaps where there is none)
  expect(Array.from(line?.y ?? [])).toEqual([400, Number.NaN]);
  expect(Array.from(points?.y ?? [])).toEqual([390, Number.NaN]);
  expect(Array.from(points?.yerr ?? [])).toEqual([20, Number.NaN]);
  expect(Array.from(points?.yerrBelow ?? [])).toEqual([10, Number.NaN]);
  expect(withoutDebye(heat, false)).toBe(1);
});

test('entropies, as heat capacities', () => {
  const entropy: ValidationPlot = {
    ...heat,
    kind: 'entropy',
    datasets: heat.datasets.map((d) => ({ ...d, quantity: 'entropy' })),
  };
  const spec = validationPlotSpec('X.ncmat', entropy, false);
  expect(spec.title).toBe('X.ncmat: entropy compared with measurements');
  expect(spec.y).toMatchObject({
    label: 'Entropy per atom (k<sub>B</sub>)',
    scale: 'log',
  });
  expect(spec.curves[1]?.label).toMatch(/electronic γT subtracted$/);
  const debye = validationPlotSpec(
    'X.ncmat',
    entropy,
    false,
    undefined,
    false,
    true,
  );
  expect(debye.y.label).toBe('Apparent Debye temperature (K)');
  expect(Array.from(debye.curves[1]?.y ?? [])).toEqual([390, Number.NaN]);
});

test('curves and measurements of each kind of atom', () => {
  const msd: ValidationPlot = {
    ...plot,
    kind: 'msd',
    cfgs: ['X.ncmat'],
    extra_cfgs: [],
    curves: [
      { ...curve('X.ncmat', null, [1, 2]), element: 'O' },
      { ...curve('X.ncmat', null, [1, 2]), element: 'Al' },
    ],
    datasets: [
      {
        ...(plot.datasets[0] as Dataset),
        quantity: 'debye_waller_b',
        element: 'Al',
        series: [
          {
            temperature: null,
            direction: null,
            branch: null,
            method: null,
            site: null,
            position: null,
            component: null,
            gdos: null,
            extra: false,
            x: [100],
            y: [1],
            y_err: null,
          },
        ],
      },
    ],
  };
  const spec = validationPlotSpec('X.ncmat', msd, false);
  expect(spec.curves.map((c) => [c.label, c.colour])).toEqual([
    ['"X.ncmat" O', 0],
    ['"X.ncmat" Al', 1],
    ['A.Author et al. (1960), Al, powder', 3],
  ]);
  expect(spec.y.label).toBe('Mean squared displacement (Å²)');
});

test('labels of neutron-weighted densities of states', () => {
  const label = (fwhm: [number, number], q: [number, number]) =>
    gdosLabel({ xs: 'incoherent', fwhm, q });
  expect(label([0, 0], [0, 0])).toBe('GDOS (incoherent)');
  expect(label([1.5, 0], [0, 0.1])).toBe(
    'GDOS (incoherent, FWHM 1.5 meV, Q 0.1E Å⁻¹)',
  );
  expect(label([3, -0.02], [4, 0])).toBe(
    'GDOS (incoherent, FWHM 3 − 0.02E meV, Q 4 Å⁻¹)',
  );
});

test('parameters of neutron-weighted densities of states, if several', () => {
  const set = plot.datasets[0] as Dataset;
  const one = { xs: 'total' as const, fwhm: [2, 0], q: [0, 0] } as GDOSParams;
  const other: GDOSParams = { ...one, xs: 'incoherent' };
  const labels = (params: GDOSParams[]) =>
    validationPlotSpec(
      'X.ncmat',
      {
        ...plot,
        kind: 'vdos',
        cfgs: ['X.ncmat'],
        extra_cfgs: [],
        curves: params.map((g) => ({
          ...curve('X.ncmat', null, [1, 2]),
          element: gdosLabel(g),
        })),
        datasets: params.map((gdos) => ({
          ...set,
          quantity: 'gdos',
          note: '',
          series: set.series
            .slice(0, 1)
            .map((s) => ({ ...s, temperature: null, extra: false, gdos })),
        })),
      },
      false,
    ).curves.map((c) => c.label);
  expect(labels([one])).toEqual([
    '"X.ncmat" GDOS',
    'A.Author et al. (1960), GDOS',
  ]);
  expect(labels([one, other])).toEqual([
    '"X.ncmat" GDOS (total, FWHM 2 meV)',
    '"X.ncmat" GDOS (incoherent, FWHM 2 meV)',
    'A.Author et al. (1960), GDOS (total, FWHM 2 meV)',
    'A.Author et al. (1960), GDOS (incoherent, FWHM 2 meV)',
  ]);
});

test('measured densities of states are scaled', () => {
  const vdos: ValidationPlot = {
    ...plot,
    kind: 'vdos',
    cfgs: ['X.ncmat'],
    extra_cfgs: [],
    xmin: null,
    xmax: null,
    ymax: null,
    curves: [{ ...curve('X.ncmat', null, [1, 2]), element: 'Al' }],
    datasets: [
      {
        ...(plot.datasets[0] as Dataset),
        quantity: 'dos',
        element: 'Al',
        series: [
          {
            temperature: null,
            direction: null,
            branch: null,
            method: null,
            site: null,
            position: null,
            component: null,
            gdos: null,
            extra: false,
            x: [10, 20],
            y: [4, 6],
            y_err: [1, 1],
            scale: 0.5,
          },
        ],
      },
    ],
  };
  const spec = validationPlotSpec('X.ncmat', vdos, false);
  expect(spec.x.label).toBe('Phonon energy (meV)');
  // (below the first tabulated point, thin, dashed and not in the legend)
  const split = validationPlotSpec(
    'X.ncmat',
    {
      ...vdos,
      curves: [
        {
          ...curve('X.ncmat', null, [0, 1, 2]),
          x: [1, 2, 3],
          element: 'Al',
          tabulated: 1,
        },
      ],
    },
    false,
  ).curves;
  expect(
    split.slice(0, 2).map((c) => [Array.from(c.x), c.style, c.unlisted]),
  ).toEqual([
    [[2, 3], 'line', undefined],
    [[1, 2], 'dashes', true],
  ]);
  expect(spec.x.range).toEqual([null, null]);
  expect(Array.from(spec.curves[1]?.y ?? [])).toEqual([2, 3]);
  expect(Array.from(spec.curves[1]?.yerr ?? [])).toEqual([0.5, 0.5]);
});

test('calculated data, curves of data files and from phonon spectra', () => {
  const msd: ValidationPlot = {
    ...plot,
    kind: 'msd',
    cfgs: ['X.ncmat'],
    extra_cfgs: [],
    curves: [
      { ...curve('X.ncmat', null, [1, 2]), element: 'O' },
      { ...curve('X.ncmat', null, [1, 2]), element: 'Al' },
    ],
    datasets: [
      {
        ...(plot.datasets[0] as Dataset),
        calculated: 'calculated, EVAL',
        quantity: 'msd',
        element: 'Al',
        series: [
          {
            temperature: null,
            direction: null,
            branch: null,
            method: null,
            site: null,
            position: null,
            component: null,
            gdos: null,
            extra: false,
            x: [100],
            y: [1],
            y_err: null,
          },
        ],
      },
    ],
    from_vdos: [
      {
        extra: false,
        parts: [
          {
            element: 'Al',
            label: 'B.Other (2001)',
            calculated: 'calculated',
          } as VDOSData,
        ],
      },
    ],
    vdos_curves: [[{ ...curve('', null, [1, 2]), element: 'Al' }]],
    datafile_curves: [
      [curve('datafiles/F.ncmat', null, [1, 2]), null],
      [curve('literature/x.ncmat', null, [1, 2]), null],
    ],
  };
  const files = [
    { name: 'datafiles/F.ncmat', label: 'DFT', extra: false },
    { name: 'literature/x.ncmat', label: 'Other', extra: true },
  ] as DataFile[];
  const spec = validationPlotSpec(
    'X.ncmat',
    msd,
    false,
    undefined,
    false,
    false,
    files,
  );
  expect(spec.curves.map((c) => [c.label, c.style, c.colour])).toEqual([
    ['"X.ncmat" O', 'line', 0],
    ['"X.ncmat" Al', 'line', 1],
    // (in the colour of the curve it goes with)
    ['DFT (data file) "X.ncmat" O', 'dots', 0],
    // (in the colour of the curve of its kind of atom)
    ['From VDOS of B.Other (2001) (calculated) Al', 'dashes', 1],
    // (data in colours apart from those of curves; values which are not
    // measured as open points)
    ['A.Author et al. (1960) (calculated, EVAL), Al, powder', 'openpoints', 3],
  ]);
  expect(spec.curves[2]?.below).toBe(true);
  // (extra ones on request)
  expect(hasExtras(msd)).toBe(false);
  expect(hasExtras(msd, files)).toBe(true);
  const all = validationPlotSpec(
    'X.ncmat',
    {
      ...msd,
      from_vdos: [
        {
          ...(msd.from_vdos[0] as ValidationPlot['from_vdos'][number]),
          extra: true,
        },
      ],
    },
    true,
    undefined,
    false,
    false,
    files,
  );
  // (each data file in a style of its own)
  expect(
    all.curves.find((c) => c.label === 'Other (data file) "X.ncmat" O')?.style,
  ).toBe('dashdots');
  expect(
    validationPlotSpec(
      'X.ncmat',
      {
        ...msd,
        from_vdos: [
          {
            ...(msd.from_vdos[0] as ValidationPlot['from_vdos'][number]),
            extra: true,
          },
        ],
      },
      false,
    ).curves.some((c) => c.label.startsWith('From VDOS')),
  ).toBe(false);
});

test('phonon spectra without measured data', () => {
  const spec = validationPlotSpec(
    'X.ncmat',
    {
      ...plot,
      kind: 'vdos',
      datasets: [],
      no_data_reason: 'None tabulated.',
      directions: [],
      direction_vectors: {},
    },
    false,
  );
  expect(spec.title).toBe('X.ncmat: phonon density of states');
});

test('calculated values as a line where marked so', () => {
  const style = (line: boolean) =>
    validationPlotSpec(
      'X',
      {
        ...plot,
        datasets: [
          {
            ...(plot.datasets[0] as Dataset),
            calculated: 'calculated',
            line,
          },
        ],
      },
      false,
    ).curves.at(-1)?.style;
  expect(style(false)).toBe('openpoints');
  expect(style(true)).toBe('dots');
});

test('phonon dispersions along a path of directions', () => {
  const [base] = plot.datasets as [Dataset];
  const along = (
    direction: string,
    x: number[],
    y: number[],
    branch: string | null = null,
  ) => ({
    temperature: 20,
    direction,
    branch,
    method: null,
    site: null,
    position: null,
    component: null,
    gdos: null,
    extra: false,
    x,
    y,
    y_err: null,
  });
  const p: ValidationPlot = {
    ...plot,
    kind: 'dispersion',
    cfgs: [],
    extra_cfgs: [],
    curves: [],
    xmin: null,
    xmax: null,
    ymax: null,
    directions: ['G-Z', 'Z-F'],
    direction_vectors: {},
    datasets: [
      { ...base, series: [along('G-Z', [0, 0.5], [0, 10])] },
      {
        ...base,
        label: 'B (2020)',
        calculated: 'calculated',
        line: true,
        vdos_of: { cfg: 'X.ncmat', datafile: null },
        series: [
          along('Z-F', [0, 0.25], [10, 12], 'S1 1'),
          along('G-Z', [0], [1]),
        ],
      },
    ],
  };
  const spec = validationPlotSpec('X', p, false);
  expect(spec.title).toBe('X: phonon dispersion');
  expect(spec.x.range).toEqual([-0.015, 0.765]);
  expect(spec.x.ticks).toEqual({ at: [0.25, 0.625], labels: ['G-Z', 'Z-F'] });
  expect(spec.x.marks).toEqual([0.5]);
  const [a, b, c] = spec.curves;
  expect(a?.x).toEqual([0, 0.5]);
  expect(b?.x).toEqual([0.5, 0.75]);
  // (a colour and one legend entry for each data set)
  // (each temperature once)
  expect(b?.label).toBe(
    'B (2020) (calculated), 20 K, powder, VDOS of "X.ncmat"',
  );
  // (calculated branches thin solid lines, below the measured points)
  expect([b?.style, b?.thin, b?.below, b?.colour, b?.group]).toEqual([
    'line',
    true,
    true,
    c?.colour,
    c?.group,
  ]);
  expect(b?.unlisted).toBe(false);
  expect([a?.below, a?.style]).toEqual([undefined, 'points']);
  // (highlighted by branch, where labelled, else by series)
  expect([a?.highlight, b?.highlight, c?.highlight]).toEqual([
    'series 0 0',
    'branch S1 1',
    'series 1 1',
  ]);
  expect(b?.hovertexts?.[1]).toBe(
    'B (2020) (calculated), 20 K, powder<br>S1 1, Z-F: ξ = 0.25, 12 meV',
  );
  expect(spec.legend).toBe('below');
  expect(c?.unlisted).toBe(true);
  expect(a?.colour).not.toBe(b?.colour);
  expect(plotSummary(p)).toBe(
    'Phonon dispersion: data of A.Author et al. (1960) and B (2020)',
  );
  // Energies at the zone centre at the start of the path, and sound
  // velocities as lines from the start of their direction over a quarter of
  // it (ħv = 6 meV Å, 2 1/Å at the end of Z-F: 12 meV per unit of ξ; Z-F
  // half a unit long, without other data):
  const zone = {
    ...base,
    series: [{ ...along('Gamma', [0], [7], 'Eg'), method: 'Raman' }],
  };
  const velocity: Dataset = {
    ...base,
    quantity: 'sound_velocity',
    series: [{ ...along('Z-F', [], [6], 'LA'), y_err: [0.1], qunit: 2 }],
  };
  const [g, v] = validationPlotSpec(
    'X',
    {
      ...p,
      datasets: [zone, velocity],
    },
    false,
  ).curves;
  expect([g?.x, g?.y]).toEqual([[0], [7]]);
  expect(g?.hovertexts?.[0]).toContain('Eg, Gamma, Raman');
  expect(v?.x).toEqual([0.5, 0.625]);
  expect(v?.y?.[1]).toBeCloseTo(1.5);
  expect(v?.style).toBe('line');
  expect(v?.hovertexts?.[0]).toContain('LA, Z-F: v = 912 ± 15 m/s');
});

test('anisotropic displacements: a site and component for each series', () => {
  const [base] = plot.datasets as [Dataset];
  const [s] = base.series as [DataSeries];
  const p: ValidationPlot = {
    ...plot,
    kind: 'uij',
    datasets: [
      {
        ...base,
        quantity: 'uij',
        series: [
          { ...s, temperature: null, site: 'F', component: 'U33' },
          {
            ...s,
            temperature: null,
            site: 'O',
            position: [0.1, 0.2, 0.3],
            component: 'U12',
          },
        ],
      },
    ],
  };
  const spec = validationPlotSpec('X', p, false);
  expect(spec.y.label).toBe('U<sub>ij</sub> (Å²)');
  const labels = spec.curves.map((c) => c.label);
  expect(labels).toContain('A.Author et al. (1960), F U33, powder');
  expect(labels).toContain(
    'A.Author et al. (1960), O (0.1, 0.2, 0.3) U12, powder',
  );
});
