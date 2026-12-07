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

// Draws plot descriptions with the Plotly library. This is the only file
// using Plotly, so that it can be replaced by another plot library here.

import type { Data, Layout, LayoutAxis } from 'plotly.js';
import type { Axis, PlotSpec } from '../model/plot';

const colours = ['#222222', '#1f77b4', '#d62728', '#2ca02c', '#ff7f0e'];

// Plotly is large, so it is only loaded when the first plot is drawn.
let plotly: Promise<typeof import('plotly.js-basic-dist-min').default>;
function loadPlotly() {
  plotly ??= import('plotly.js-basic-dist-min').then((m) => m.default);
  return plotly;
}

function axisLayout(axis: Axis): Partial<LayoutAxis> {
  // Plotly wants the range of a logarithmic axis as exponents.
  const range =
    axis.range && axis.scale === 'log'
      ? axis.range.map(Math.log10)
      : axis.range;
  return {
    title: { text: axis.label },
    type: axis.scale,
    exponentformat: 'power',
    // Labels at powers of ten only, on logarithmic axes:
    ...(axis.scale === 'log' ? { dtick: 1 } : {}),
    ...(range ? { range } : {}),
  };
}

// Draws the plot in the element, replacing any earlier plot there.
export async function drawPlot(el: HTMLElement, spec: PlotSpec): Promise<void> {
  const traces: Data[] = spec.curves.map((c, i) => ({
    type: 'scatter',
    name: c.label,
    x: c.x as number[],
    y: c.y as number[],
    mode: c.style === 'line' ? 'lines' : 'markers',
    line: { color: colours[i % colours.length], width: 1.5 },
    marker: { color: colours[i % colours.length] },
  }));
  const layout: Partial<Layout> = {
    title: { text: spec.title },
    xaxis: axisLayout(spec.x),
    yaxis: axisLayout(spec.y),
    margin: { t: 50, r: 20 },
    legend: { x: 1, xanchor: 'right', y: 1 },
  };
  const config = { responsive: true, displaylogo: false };
  await (await loadPlotly()).react(el, traces, layout, config);
}

// Releases what a plot in the element uses.
export async function removePlot(el: HTMLElement): Promise<void> {
  (await loadPlotly()).purge(el);
}
