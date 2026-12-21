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

import type { Dataset, ValidationPlot } from '../data/validation';
import type { DecodedCfg, MaterialInfo } from '../engine/api';
import { quoted } from './materials';
import type { Curve, PlotSpec } from './plot';
import { wl2ekin } from './units';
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

// The temperatures of the series of a data set, e.g. "293, 573 and 673 K"
// ("" if none is known).
export function datasetTemperatures(dataset: Dataset): string {
  const ts = dataset.series
    .map((s) => s.temperature)
    .filter((t): t is number => t !== null)
    .map((t) => temperatureLabel(t).replace(' K', ''));
  const last = ts.pop();
  if (last === undefined) return '';
  return `${ts.length ? `${ts.join(', ')} and ` : ''}${last} K`;
}

// The label of a data set as a whole, e.g. "A.Author et al. (1960), 77 and
// 300 K".
export function datasetLabel(dataset: Dataset): string {
  return [dataset.label, datasetTemperatures(dataset), dataset.note]
    .filter(Boolean)
    .join(', ');
}

// Labels of the series of a data set, e.g. "A.Author et al. (1960), 300 K".
export function seriesLabels(dataset: Dataset): string[] {
  return dataset.series.map((s) =>
    [
      dataset.label,
      s.temperature === null ? '' : temperatureLabel(s.temperature),
      dataset.note,
    ]
      .filter(Boolean)
      .join(', '),
  );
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

// The plot of a comparison: a line per curve of the plot and points per
// measured series, on logarithmic axes, without the extra ones unless all
// are asked for. Curves of previous versions of the data file, if asked
// for, have the colours of their curves, but are dashed, thinner and below
// the others. A curve of the cfg-string shown on the page (on another
// grid), if given, is dashed. When all curves of the plot give
// temperatures, measurements at a known temperature have the colour of the
// line shown nearest to it. Colours follow the curves and series, whichever
// are shown.
export function validationPlotSpec(
  material: string,
  plot: ValidationPlot,
  all: boolean,
  shown?: CfgXs,
  old = false,
): PlotSpec {
  const extra = new Set(plot.extra_cfgs);
  const own = plot.curves
    .map((c, i) => ({ ...c, colour: i }))
    .filter((c) => all || !extra.has(c.cfg));
  const lines: Curve[] = own.map((c) => ({
    label: quoted(c.cfg),
    x: c.ekin,
    y: c.xs,
    style: 'line',
    colour: c.colour,
  }));
  if (old)
    plot.old_curves.forEach((c, i) => {
      const cfg = plot.curves[i]?.cfg ?? '';
      if (c && (all || !extra.has(cfg)))
        lines.push({
          label: `${quoted(cfg)} (old)`,
          x: c.ekin,
          y: c.xs,
          style: 'dashes',
          colour: i,
          below: true,
          thin: true,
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
  const byTemperature =
    plot.curves.length > 1 && plot.curves.every((c) => c.temperature !== null);
  const nearest = (t: number) => {
    let best: (typeof own)[number] | undefined;
    for (const c of own)
      if (
        c.temperature !== null &&
        (!best ||
          Math.abs(c.temperature - t) <
            Math.abs((best.temperature as number) - t))
      )
        best = c;
    return best?.colour;
  };
  let next = plot.curves.length + 1;
  const points: Curve[] = plot.datasets.flatMap((dataset) => {
    const labels = seriesLabels(dataset);
    return dataset.series.flatMap((s, i) => {
      const colour =
        (byTemperature && s.temperature !== null
          ? nearest(s.temperature)
          : undefined) ?? next;
      next++;
      if (!all && (dataset.extra || s.extra)) return [];
      return [
        {
          label: labels[i] ?? dataset.label,
          x: s.ekin,
          y: s.xs,
          ...(s.xs_err ? { yerr: s.xs_err } : {}),
          style: 'points' as const,
          colour,
        },
      ];
    });
  });
  const curves = [...lines, ...points];
  const xrange: [number, number] = [
    plot.xmin ?? defaultRange[0],
    plot.xmax ?? defaultRange[1],
  ];
  const yrange = logRangeY(curves, xrange);
  return {
    title: `${material}: ${plot.title || `${kindLabels[plot.kind].toLowerCase()} compared with measurements`}`,
    x: { label: 'Neutron energy (eV)', scale: 'log', range: xrange },
    y: {
      label: 'Total cross section (barn per atom)',
      scale: 'log',
      range: [plot.ymin ?? yrange[0], plot.ymax ?? yrange[1]],
    },
    curves,
    legend: 'beside',
  };
}

// The kinds of plots, as named on the site.
export const kindLabels: Record<ValidationPlot['kind'], string> = {
  total_xs: 'Total cross section',
};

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
  if (plot.title) return `${kindLabels[plot.kind]}: ${plot.title}`;
  const n = plot.cfgs.length;
  const sets = [
    ...new Set(plot.datasets.filter((d) => !d.extra).map((d) => d.label)),
  ];
  const named =
    sets.length > 3 ? [...sets.slice(0, 2), `${sets.length - 2} more`] : sets;
  return `${kindLabels[plot.kind]}: ${n} curve${n > 1 ? 's' : ''}${named.length ? `, data of ${listed(named)}` : ''}`;
}

// Whether a plot has curves of previous versions of the data file.
export const hasOld = (plot: ValidationPlot): boolean =>
  plot.old_curves.some((c) => c !== null);

// Whether a plot has extra curves or measurements, shown on request.
export function hasExtras(plot: ValidationPlot): boolean {
  return (
    plot.extra_cfgs.length > 0 ||
    plot.datasets.some((d) => d.extra || d.series.some((s) => s.extra))
  );
}
