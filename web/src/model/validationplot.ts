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
import type { DecodedCfg } from '../engine/api';
import { quoted } from './materials';
import type { Curve, PlotSpec } from './plot';
import { type CfgXs, totalXs, xsEnergyGrid } from './xsplot';

// Energy range (eV) shown if a plot does not give one:
const defaultRange: [number, number] = [1e-5, 10];

// Neutron energies (eV) at which to calculate the cross sections of a plot.
export function validationGrid(plot: ValidationPlot): Float64Array {
  return xsEnergyGrid(
    Math.min(plot.xmin ?? defaultRange[0], defaultRange[0]),
    Math.max(plot.xmax ?? defaultRange[1], defaultRange[1]),
  );
}

// Whether a temperature (K) is among the default temperatures of a plot
// (unknown ones are).
export function atDefaultTemperature(
  plot: ValidationPlot,
  temperature: number | null | undefined,
): boolean {
  const defaults = plot.default_temperatures;
  return (
    !defaults ||
    temperature === null ||
    temperature === undefined ||
    defaults.some((t) => Math.abs(t - temperature) < 1)
  );
}

// The plot with only the measurements at its default temperatures.
export function atDefaultTemperatures(plot: ValidationPlot): ValidationPlot {
  return {
    ...plot,
    datasets: plot.datasets.map((d) => ({
      ...d,
      series: d.series.filter((s) => atDefaultTemperature(plot, s.temperature)),
    })),
  };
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

// The plot of a comparison: a line per cfg-string and points per measured
// series, on logarithmic axes. The cfg-string shown on the page, if added
// to those of the plot, is dashed. When all cfg-strings of the plot give
// temperatures, measurements at a known temperature have the colour of the
// line nearest to it (temperatures as cfgTemperature gives them).
export function validationPlotSpec(
  material: string,
  plot: ValidationPlot,
  curves: (CfgXs & { temperature?: number | undefined })[],
  shown?: string,
): PlotSpec {
  const lines: Curve[] = curves.map(({ cfg, xs }, i) => ({
    label: quoted(cfg),
    x: xs.ekin,
    y: totalXs(xs),
    style: cfg === shown ? 'dashes' : 'line',
    colour: i,
  }));
  const temps = curves.map(({ cfg, temperature }) =>
    cfg === shown ? undefined : temperature,
  );
  const own = curves.filter(({ cfg }) => cfg !== shown).length;
  const byTemperature =
    own > 1 && temps.filter((t) => t !== undefined).length === own;
  const nearest = (t: number) => {
    let best = 0;
    temps.forEach((u, i) => {
      const b = temps[best];
      if (
        u !== undefined &&
        (b === undefined || Math.abs(u - t) < Math.abs(b - t))
      )
        best = i;
    });
    return best;
  };
  let next = lines.length;
  const points: Curve[] = plot.datasets.flatMap((dataset) => {
    const labels = seriesLabels(dataset);
    return dataset.series.map((s, i) => ({
      label: labels[i] ?? dataset.label,
      x: s.ekin,
      y: s.xs,
      ...(s.xs_err ? { yerr: s.xs_err } : {}),
      style: 'points' as const,
      colour:
        byTemperature && s.temperature !== null
          ? nearest(s.temperature)
          : next++,
    }));
  });
  const all = [...lines, ...points];
  const xrange: [number, number] = [
    plot.xmin ?? defaultRange[0],
    plot.xmax ?? defaultRange[1],
  ];
  const yrange = logRangeY(all, xrange);
  return {
    title: `${material}: total cross section compared with measurements`,
    x: { label: 'Neutron energy (eV)', scale: 'log', range: xrange },
    y: {
      label: 'Total cross section (barn per atom)',
      scale: 'log',
      range: [plot.ymin ?? yrange[0], plot.ymax ?? yrange[1]],
    },
    curves: all,
    legend: 'beside',
  };
}
