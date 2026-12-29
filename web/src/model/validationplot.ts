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

// Validation plots: NCrystal cross sections compared with measurements.

import type {
  DataFile,
  DataSeries,
  Dataset,
  GDOSParams,
  PlotKind,
  ValidationCurve,
  ValidationPlot,
} from '../data/validation';
import type { DecodedCfg, MaterialInfo } from '../engine/api';
import { quoted } from './materials';
import type { Curve, PlotSpec } from './plot';
import { hbar, wl2ekin } from './units';
import { type CfgXs, totalXs, xsEnergyGrid } from './xsplot';

// Energy range (eV) shown if a plot does not give one:
const defaultRange: [number, number] = [1e-5, 10];

// (axis limits as in ValidationPlot)
type Range = Pick<ValidationPlot, 'xmin' | 'xmax'>;

// Neutron energies (eV) at which to calculate the cross sections of a plot.
export function validationGrid(plot: Range): Float64Array {
  return xsEnergyGrid(
    Math.min(plot.xmin ?? defaultRange[0], defaultRange[0]),
    Math.max(plot.xmax ?? defaultRange[1], defaultRange[1]),
  );
}

// Energies (eV) of the Bragg edges of a material at the longest
// wavelengths, at most n (for materials with phases, of all phases).
export function braggEdges(info: MaterialInfo, n: number): number[] {
  const dspacings = [info, ...info.phases.map((p) => p.info)].flatMap(
    (i) => i.planes?.first.map((p) => p.dspacing) ?? [],
  );
  return [...new Set(dspacings)]
    .sort((a, b) => b - a)
    .slice(0, n)
    .map((d) => wl2ekin(2 * d));
}

// The energies of the grid of a plot, with points just below and above
// each Bragg edge (energies) in it, in increasing order.
export function validationEnergies(plot: Range, edges: number[]): Float64Array {
  const grid = validationGrid(plot);
  const [lo, hi] = [grid[0] ?? 0, grid.at(-1) ?? 0];
  const near = edges
    .filter((e) => e > lo && e < hi)
    .flatMap((e) => [e * (1 - 1e-7), e * (1 + 1e-7)]);
  return Float64Array.from([...grid, ...near]).sort();
}

// The indices of the points of a curve to keep, such that straight lines
// between them on logarithmic axes are within a relative tolerance of the
// others. Points with values which are not positive are all kept.
export function thinned(
  x: ArrayLike<number>,
  y: ArrayLike<number>,
  tol: number,
): number[] {
  const n = x.length;
  const lx = (i: number) => Math.log(x[i] as number);
  const ly = (i: number) => Math.log(y[i] as number);
  const positive = (i: number) => (y[i] as number) > 0 && (x[i] as number) > 0;
  // Whether all points between a and b are near the line from a to b:
  const fits = (a: number, b: number) => {
    for (let i = a + 1; i < b; i++) {
      const f = (lx(i) - lx(a)) / (lx(b) - lx(a));
      if (Math.abs(ly(a) + f * (ly(b) - ly(a)) - ly(i)) > tol) return false;
    }
    return true;
  };
  const keep: number[] = [];
  let a = 0;
  while (a < n) {
    keep.push(a);
    let b = a + 1;
    if (positive(a))
      while (
        b + 1 < n &&
        positive(b + 1) &&
        lx(b + 1) > lx(a) &&
        fits(a, b + 1)
      )
        b++;
    a = b;
  }
  return keep;
}

// A temperature for a label: whole kelvin, or one decimal if below 100 K.
function temperatureLabel(kelvin: number): string {
  return `${+kelvin.toFixed(kelvin < 100 ? 1 : 0)} K`;
}

// The temperatures of the series of a data set (without the extra ones
// unless all are asked for), e.g. "293, 573 and 673 K" ("" if none is known).
export function datasetTemperatures(dataset: Dataset, all = true): string {
  const ts = [
    ...new Set(
      dataset.series
        .filter((s) => all || !s.extra)
        .map((s) => s.temperature)
        .filter((t): t is number => t !== null)
        .map((t) => temperatureLabel(t).replace(' K', '')),
    ),
  ];
  const last = ts.pop();
  if (last === undefined) return '';
  return `${ts.length ? `${ts.join(', ')} and ` : ''}${last} K`;
}

// The label of a data set as a whole, e.g. "A.Author et al. (1960), 77 and
// 300 K".
export function datasetLabel(dataset: Dataset, all = true): string {
  return [
    withCalculated(dataset),
    dataset.target,
    datasetTemperatures(dataset, all),
    dataset.note,
  ]
    .filter(Boolean)
    .join(', ');
}

// The label of data, noting values which are not measured, e.g. "A.Author
// (1960) (calculated)".
export function withCalculated(d: {
  label: string;
  calculated: string | null;
}): string {
  return d.calculated ? `${d.label} (${d.calculated})` : d.label;
}

// A site and component of anisotropic displacements, e.g. "F U11" (with the
// position of the site, if given).
export function uijLabel(s: {
  site: string | null;
  position: [number, number, number] | null;
  component: string | null;
}): string {
  const at = s.position ? ` (${s.position.join(', ')})` : '';
  return `${s.site ?? ''}${at} ${s.component ?? ''}`;
}

// The parameters of a neutron-weighted density of states, e.g. "GDOS
// (total, FWHM 1.5 + 0.02E meV, Q 4 Å⁻¹)", without those which are 0.
export function gdosLabel({ xs, fwhm, q }: GDOSParams): string {
  const linear = (name: string, [a, b]: [number, number], unit: string) => {
    if (!a && !b) return '';
    const slope = `${Math.abs(b)}E`;
    const text = !b
      ? `${a}`
      : a
        ? `${a} ${b < 0 ? '−' : '+'} ${slope}`
        : `${b < 0 ? '−' : ''}${slope}`;
    return `${name} ${text} ${unit}`;
  };
  const parts = [xs, linear('FWHM', fwhm, 'meV'), linear('Q', q, 'Å⁻¹')];
  return `GDOS (${parts.filter(Boolean).join(', ')})`;
}

// Labels of the series of a data set, e.g. "A.Author et al. (1960), 300 K",
// with the target or kind of atom where given, and whether an electronic
// contribution was subtracted.
export function seriesLabels(dataset: Dataset, label = gdosLabel): string[] {
  return dataset.series.map((s) =>
    [
      withCalculated(dataset),
      dataset.target ?? '',
      dataset.element ?? '',
      s.site === null ? '' : uijLabel(s),
      s.gdos ? label(s.gdos) : '',
      s.temperature === null ? '' : temperatureLabel(s.temperature),
      dataset.note,
      dataset.gamma?.[1] ? 'electronic γT subtracted' : '',
    ]
      .filter(Boolean)
      .join(', '),
  );
}

// n temperatures (or other values) evenly from lo to hi.
export function linearGrid(lo: number, hi: number, n: number): number[] {
  return Array.from({ length: n }, (_, i) => lo + ((hi - lo) * i) / (n - 1));
}

// The area below a curve (straight lines between its points, increasing in
// x) from x = lo to x = hi.
export function areaBetween(
  x: ArrayLike<number>,
  y: ArrayLike<number>,
  lo: number,
  hi: number,
): number {
  let area = 0;
  for (let i = 0; i + 1 < x.length; i++) {
    const [x0, x1] = [x[i] as number, x[i + 1] as number];
    const [y0, y1] = [y[i] as number, y[i + 1] as number];
    const [a, b] = [Math.max(x0, lo), Math.min(x1, hi)];
    if (!(b > a)) continue;
    const at = (v: number) => y0 + ((y1 - y0) * (v - x0)) / (x1 - x0);
    area += 0.5 * (at(a) + at(b)) * (b - a);
  }
  return area;
}

// Range of a logarithmic y-axis showing the values of all curves at
// x-values in a range, with a small margin. Uncertainties are left out, since
// their bars can reach zero, which is infinitely far away on such an axis.
export function logRangeY(
  curves: Curve[],
  [xlow, xhigh]: [number, number],
): [number, number] | [null, null] {
  let low = Infinity;
  let high = 0;
  for (const { x, y } of curves) {
    for (let i = 0; i < y.length; i++) {
      const [xi, yi] = [x[i] ?? Number.NaN, y[i] ?? 0];
      if (xi >= xlow && xi <= xhigh && yi > 0) {
        low = Math.min(low, yi);
        high = Math.max(high, yi);
      }
    }
  }
  if (high === 0) return [null, null];
  const margin = Math.max(1.1, (high / low) ** 0.05);
  return [low / margin, high * margin];
}

// The temperature (K) set in a decoded cfg-string, if one is (the same in
// all phases; one not above 0 K is not one).
export function cfgTemperature(cfg: DecodedCfg): number | undefined {
  const temps = cfg.phases.length
    ? cfg.phases.map((p) => p.cfg.params.temp)
    : [cfg.params.temp];
  const t = temps[0];
  return typeof t === 'number' && t > 0 && temps.every((u) => u === t)
    ? t
    : undefined;
}

// The kinds of plots: as named on the site, and their axes.
const kinds: Record<
  PlotKind,
  { name: string; x: string; y: string; scale: 'log' | 'linear' }
> = {
  total_xs: {
    name: 'Total cross section',
    x: 'Neutron energy (eV)',
    y: 'Total cross section (barn per atom)',
    scale: 'log',
  },
  heat_capacity: {
    name: 'Heat capacity',
    x: 'Temperature (K)',
    y: 'Heat capacity per atom (k<sub>B</sub>)',
    scale: 'log',
  },
  entropy: {
    name: 'Entropy',
    x: 'Temperature (K)',
    y: 'Entropy per atom (k<sub>B</sub>)',
    scale: 'log',
  },
  msd: {
    name: 'Mean squared displacement',
    x: 'Temperature (K)',
    y: 'Mean squared displacement (Å²)',
    scale: 'linear',
  },
  vdos: {
    name: 'Phonon density of states',
    x: 'Phonon energy (meV)',
    y: 'Density of states (arbitrary units)',
    scale: 'linear',
  },
  dispersion: {
    name: 'Phonon dispersion',
    x: 'Reduced wave vector',
    y: 'Phonon energy (meV)',
    scale: 'linear',
  },
  uij: {
    name: 'Anisotropic displacement',
    x: 'Temperature (K)',
    y: 'U<sub>ij</sub> (Å²)',
    scale: 'linear',
  },
};

// The directions of a plot of phonon dispersions one after the other: where
// each starts on the x-axis, each as long as its largest reduced wave
// vector in the data (of all data sets, so that it stays in place), or
// half a unit for one with sound velocities only.
export function dispersionPath(plot: ValidationPlot): {
  start: Map<string, number>;
  end: number;
} {
  const start = new Map<string, number>();
  let end = 0;
  for (const dir of plot.directions) {
    start.set(dir, end);
    end +=
      Math.max(
        0,
        ...plot.datasets.flatMap((d) =>
          d.series.filter((s) => s.direction === dir).flatMap((s) => s.x),
        ),
      ) || 0.5;
  }
  return { start, end };
}

// The sound velocity of a series (given as ħ times it, in meV Å) with its
// uncertainty, e.g. "4210 ± 30 m/s".
export function soundVelocity(s: Pick<DataSeries, 'y' | 'y_err'>): string {
  const speed = (v = 0) => (v * 1e-10) / hbar;
  const err = s.y_err ? ` ± ${+speed(s.y_err[0]).toPrecision(2)}` : '';
  return `${Math.round(speed(s.y[0]))}${err} m/s`;
}

export function vdosOfLabel(dataset: Dataset): string {
  const v = dataset.vdos_of;
  if (!v) return '';
  return `VDOS of ${v.datafile === null ? quoted(v.cfg) : `${v.datafile} (data file)`}`;
}

// The styles of the curves of other data files, in turn.
const datafileStyles: Curve['style'][] = [
  'dots',
  'dashdots',
  'longdashes',
  'longdashdots',
];

// (of the apparent Debye temperatures of heat capacity and entropy plots)
const debyeAxis = 'Apparent Debye temperature (K)';

// The values of an array, with NaN for null (which interrupts a line).
const withGaps = (values: (number | null)[]) =>
  values.map((v) => v ?? Number.NaN);

// The plot of a comparison: a line per curve of the plot and points per
// measured series, without the extra ones unless all are asked for. Curves
// of previous versions of the data file, if asked for, have the colours of
// their curves, but are dashed, thinner and below the others. A curve of the
// cfg-string shown on the page (on another grid), if given, is dashed. When
// all curves of the plot give temperatures, measurements at a known
// temperature have the colour of the line shown nearest to it, and in plots
// of each kind of atom, that of the (first) curve of their kind. Colours
// follow the curves and series, whichever are shown. Heat capacities can be
// shown as apparent Debye temperatures (where these are meaningful).
export function validationPlotSpec(
  material: string,
  plot: ValidationPlot,
  all: boolean,
  shown?: CfgXs,
  old = false,
  debye = false,
  datafiles: DataFile[] = [],
): PlotSpec {
  const extra = new Set(plot.extra_cfgs);
  const own = plot.curves
    .map((c, i) => ({ ...c, colour: i }))
    .filter((c) => all || !extra.has(c.cfg));
  // (neutron-weighted densities of states without their parameters, unless
  // there are several: these are given with the sources)
  const weighted = new Set(
    plot.datasets.flatMap((d) =>
      d.series.flatMap((s) => (s.gdos ? gdosLabel(s.gdos) : [])),
    ),
  );
  const gdos = (g: GDOSParams) => (weighted.size > 1 ? gdosLabel(g) : 'GDOS');
  const kindOf = (c: ValidationCurve) =>
    c.element && weighted.size === 1 && weighted.has(c.element)
      ? 'GDOS'
      : c.element;
  const label = (c: ValidationCurve, cfg: string) =>
    `${quoted(cfg)}${c.element ? ` ${kindOf(c)}` : ''}`;
  const curveY = (c: ValidationCurve) =>
    debye ? withGaps(c.debye ?? []) : c.y;
  // (densities of states below the first tabulated point thin and dashed)
  const lines: Curve[] = own.flatMap((c): Curve[] => {
    const line: Curve = {
      label: label(c, c.cfg),
      x: c.x,
      y: curveY(c),
      style: 'line',
      colour: c.colour,
    };
    const n = c.tabulated;
    if (!n) return [line];
    const y = curveY(c);
    return [
      { ...line, x: c.x.slice(n), y: y.slice(n) },
      {
        ...line,
        x: c.x.slice(0, n + 1),
        y: y.slice(0, n + 1),
        style: 'dashes',
        thin: true,
        unlisted: true,
      },
    ];
  });
  if (old)
    plot.old_curves.forEach((c, i) => {
      const curve = plot.curves[i];
      if (c && curve && (all || !extra.has(curve.cfg)))
        lines.push({
          label: `${label(curve, curve.cfg)} (old)`,
          x: c.x,
          y: curveY(c),
          style: 'dashes',
          colour: i,
          below: true,
          thin: true,
        });
    });
  // Of other data files, and from phonon spectra:
  const oneCurve = own.length === 1;
  // (each data file in a style of its own, its curves in the colours of
  // those of the material they go with)
  plot.datafile_curves.forEach((made, j) => {
    const file = datafiles[j];
    if (!file || (!all && file.extra)) return;
    made.forEach((c, i) => {
      const curve = plot.curves[i];
      if (c && curve && (all || !extra.has(curve.cfg)))
        lines.push({
          label: `${file.label} (data file)${oneCurve ? '' : ` ${label(curve, curve.cfg)}`}`,
          x: c.x,
          y: curveY(c),
          style: datafileStyles[j % datafileStyles.length] ?? 'dots',
          colour: i,
          below: true,
          thin: true,
        });
    });
  });
  let next = plot.curves.length + 1;
  plot.vdos_curves.forEach((made, j) => {
    const set = plot.from_vdos[j];
    if (!set || (!all && set.extra)) return;
    const names = [...new Set(set.parts.map(withCalculated))].join(', ');
    for (const c of made)
      lines.push({
        label: `From VDOS of ${names}${c.element ? ` ${c.element}` : ''}`,
        x: c.x,
        y: curveY(c),
        style: 'dashes',
        colour:
          own.find((o) => c.element !== null && o.element === c.element)
            ?.colour ?? next++,
      });
  });
  if (shown)
    lines.push({
      label: quoted(shown.cfg),
      x: shown.xs.ekin,
      y: totalXs(shown.xs),
      style: 'dashes',
      colour: plot.curves.length,
    });
  // (phonon dispersions: the directions one after the other, a colour and
  // a legend entry for each data set)
  const path = plot.kind === 'dispersion' ? dispersionPath(plot) : undefined;
  const points: Curve[] = plot.datasets.flatMap((dataset, j) => {
    const labels = seriesLabels(dataset, gdos);
    const setColour = next;
    let listed = false;
    // (values which are not measured as open points, or as lines where
    // marked so)
    const style: Curve['style'] = dataset.calculated
      ? dataset.line
        ? 'dots'
        : 'openpoints'
      : 'points';
    return dataset.series.flatMap((s, i): Curve[] => {
      // (data in colours apart from those of curves)
      const colour = path ? setColour : next++;
      if (path && i === 0) next++;
      if (!all && (dataset.extra || s.extra)) return [];
      if (path) {
        // (energies at the zone centre at the start of the path)
        const x0 = path.start.get(s.direction ?? '') ?? 0;
        const unlisted = listed;
        listed = true;
        const label = [datasetLabel(dataset, all), vdosOfLabel(dataset)]
          .filter(Boolean)
          .join(', ');
        const own = datasetLabel({ ...dataset, series: [s] });
        const where = [s.branch, s.direction, s.method]
          .filter(Boolean)
          .join(', ');
        const highlight = s.branch ? `branch ${s.branch}` : `series ${j} ${i}`;
        if (dataset.quantity === 'sound_velocity') {
          // (a line from the zone centre over a quarter of the direction,
          // E = ħvq)
          const length =
            Math.min(
              path.end,
              ...plot.directions
                .map((d) => path.start.get(d) ?? 0)
                .filter((v) => v > x0),
            ) - x0;
          const xi = [0, 0.25 * length];
          if (s.qunit === undefined)
            throw new Error(`No wave vector along ${s.direction}`);
          const slope = (s.y[0] ?? 0) * s.qunit;
          return [
            {
              label,
              x: xi.map((v) => x0 + v),
              y: xi.map((v) => slope * v),
              style: dataset.calculated ? 'dots' : 'line',
              colour,
              group: `set${j}`,
              unlisted,
              highlight,
              hovertexts: xi.map(
                () => `${own}<br>${where}: v = ${soundVelocity(s)}`,
              ),
            },
          ];
        }
        // (calculated branches thin and below the measured points, and
        // series of a branch with a label highlighted together)
        return [
          {
            label,
            x: s.x.map((v) => x0 + v),
            y: s.y,
            ...(s.y_err ? { yerr: s.y_err } : {}),
            style: style === 'dots' ? 'line' : style,
            colour,
            group: `set${j}`,
            unlisted,
            ...(dataset.calculated ? { thin: true, below: true } : {}),
            highlight,
            hovertexts: s.x.map(
              (xi, k) =>
                `${own}<br>${where}: ξ = ${+xi.toPrecision(4)}, ${+(s.y[k] ?? 0).toPrecision(4)} meV`,
            ),
          },
        ];
      }
      const name = labels[i] ?? dataset.label;
      if (debye) {
        const d = s.debye ?? { y: [], low: [], high: [] };
        const y = withGaps(d.y);
        return [
          {
            label: name,
            x: s.x,
            y,
            ...(s.y_err
              ? {
                  yerr: y.map((v, j) => (d.high[j] ?? v) - v),
                  yerrBelow: y.map((v, j) => v - (d.low[j] ?? v)),
                }
              : {}),
            style,
            colour,
          },
        ];
      }
      const scale = s.scale ?? 1;
      return [
        {
          label: name,
          x: s.x,
          y: scale === 1 ? s.y : s.y.map((v) => v * scale),
          ...(s.y_err
            ? { yerr: scale === 1 ? s.y_err : s.y_err.map((v) => v * scale) }
            : {}),
          style,
          colour,
        },
      ];
    });
  });
  const curves = [...lines, ...points];
  const axes = kinds[plot.kind];
  const xrange: [number | null, number | null] =
    axes.scale === 'log'
      ? [plot.xmin ?? defaultRange[0], plot.xmax ?? defaultRange[1]]
      : [plot.xmin, plot.xmax];
  const yrange =
    axes.scale === 'log'
      ? logRangeY(curves, xrange as [number, number])
      : [null, null];
  const x: PlotSpec['x'] = path
    ? {
        label: axes.x,
        scale: 'linear',
        // (points at the ends not cut)
        range: [-0.02 * path.end, 1.02 * path.end],
        ticks: {
          at: plot.directions.map((d) => {
            const x0 = path.start.get(d) ?? 0;
            const x1 = plot.directions
              .map((e) => path.start.get(e) ?? 0)
              .concat(path.end)
              .find((v) => v > x0);
            return 0.5 * (x0 + (x1 ?? x0));
          }),
          labels: plot.directions,
        },
        marks: plot.directions.slice(1).map((d) => path.start.get(d) ?? 0),
      }
    : { label: axes.x, scale: axes.scale, range: xrange };
  return {
    title: `${material}: ${plot.title || `${kinds[plot.kind].name.toLowerCase()}${plot.datasets.some((d) => !d.calculated) && !path ? ' compared with measurements' : ''}`}`,
    x,
    y: {
      label: debye ? debyeAxis : axes.y,
      scale: debye ? 'linear' : axes.scale,
      range: debye
        ? [null, null]
        : [plot.ymin ?? yrange[0], plot.ymax ?? yrange[1]],
    },
    curves,
    legend: path ? 'below' : 'beside',
  };
}

// The number of measured points of a heat capacity or entropy plot (those
// shown, or all) without a meaningful apparent Debye temperature.
export function withoutDebye(plot: ValidationPlot, all: boolean): number {
  return plot.datasets
    .flatMap((d) => d.series.filter((s) => all || !(d.extra || s.extra)))
    .reduce(
      (n, s) => n + (s.debye?.y ?? []).filter((v) => v === null).length,
      0,
    );
}

// The number of points (of those shown, or all) without a place on
// logarithmic axes, their values not being above zero.
export function notAboveZero(plot: ValidationPlot, all: boolean): number {
  if (kinds[plot.kind].scale !== 'log') return 0;
  return plot.datasets
    .flatMap((d) => d.series.filter((s) => all || !(d.extra || s.extra)))
    .reduce((n, s) => n + s.y.filter((v) => !(v > 0)).length, 0);
}

// "A", "A and B" or "A, B and C".
function listed(items: string[]): string {
  const last = items.at(-1) ?? '';
  return items.length > 1
    ? `${items.slice(0, -1).join(', ')} and ${last}`
    : last;
}

// One line telling a plot apart from the others of a material: its kind
// and title, or without a title, its curves and measured data shown at first.
export function plotSummary(plot: ValidationPlot): string {
  if (plot.title) return `${kinds[plot.kind].name}: ${plot.title}`;
  const n = plot.cfgs.length;
  const sets = [
    ...new Set(plot.datasets.filter((d) => !d.extra).map((d) => d.label)),
  ];
  const named =
    sets.length > 3 ? [...sets.slice(0, 2), `${sets.length - 2} more`] : sets;
  const parts = [
    n ? `${n} curve${n > 1 ? 's' : ''}` : '',
    named.length ? `data of ${listed(named)}` : '',
  ].filter(Boolean);
  return `${kinds[plot.kind].name}: ${parts.join(', ')}`;
}

// Whether a plot has curves of previous versions of the data file.
export const hasOld = (plot: ValidationPlot): boolean =>
  plot.old_curves.some((c) => c !== null);

// Whether a plot has extra curves or data, shown on request (also of the
// data files of the material).
export function hasExtras(
  plot: ValidationPlot,
  datafiles: DataFile[] = [],
): boolean {
  return (
    plot.extra_cfgs.length > 0 ||
    plot.datasets.some((d) => d.extra || d.series.some((s) => s.extra)) ||
    plot.from_vdos.some((f) => f.extra) ||
    datafiles.some((d) => d.extra)
  );
}
