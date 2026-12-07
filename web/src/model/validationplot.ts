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
import type { CrossSections } from '../engine/api';
import type { Curve, PlotSpec } from './plot';
import { xsEnergyGrid } from './xsplot';

// Energy range (eV) shown if a plot does not give one:
const defaultRange: [number, number] = [1e-5, 10];

// NCrystal cross sections for a cfg-string.
export interface CfgCurve {
  cfg: string;
  xs: CrossSections;
}

// Neutron energies (eV) at which to calculate the cross sections of a plot.
export function validationGrid(plot: ValidationPlot): Float64Array {
  return xsEnergyGrid(
    Math.min(plot.xmin ?? defaultRange[0], defaultRange[0]),
    Math.max(plot.xmax ?? defaultRange[1], defaultRange[1]),
  );
}

// A temperature for a label: whole kelvin, or one decimal if below 100 K.
function temperatureLabel(kelvin: number): string {
  return `${+kelvin.toFixed(kelvin < 100 ? 1 : 0)} K`;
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

// The plot of a comparison: a line per cfg-string and points per measured
// series, on logarithmic axes.
export function validationPlotSpec(
  material: string,
  plot: ValidationPlot,
  curves: CfgCurve[],
): PlotSpec {
  const lines: Curve[] = curves.map(({ cfg, xs }) => ({
    label: cfg,
    x: xs.ekin,
    y: xs.scatter.map((v, i) => v + (xs.absorption[i] ?? 0)),
    style: 'line',
  }));
  const points: Curve[] = plot.datasets.flatMap((dataset) => {
    const labels = seriesLabels(dataset);
    return dataset.series.map((s, i) => ({
      label: labels[i] ?? dataset.label,
      x: s.ekin,
      y: s.xs,
      ...(s.xs_err ? { yerr: s.xs_err } : {}),
      style: 'points' as const,
    }));
  });
  return {
    title: `${material}: total cross section compared with measurements`,
    x: {
      label: 'Neutron energy (eV)',
      scale: 'log',
      range: [plot.xmin ?? defaultRange[0], plot.xmax ?? defaultRange[1]],
    },
    y: {
      label: 'Total cross section (barn per atom)',
      scale: 'log',
      range: [plot.ymin, plot.ymax],
    },
    curves: [...lines, ...points],
    legend: 'beside',
  };
}
