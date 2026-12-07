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
import type { Theme } from './theme';

// Colours of plots on light and on dark pages. The curves take theirs in
// order: first that of text, then hues of which neighbours can be told
// apart also with impaired colour vision.
const palettes = {
  light: {
    text: '#1c1f23',
    grid: '#e4e6ea',
    axis: '#b6bcc5',
    legend: 'rgba(255,255,255,0.7)',
    curves: [
      '#222222',
      '#257de0',
      '#f47230',
      '#00b894',
      '#f2a600',
      '#ee7fac',
      '#008a17',
      '#6a4ce2',
      '#ec4647',
      '#17becf',
      '#8c564b',
      '#003f8c',
      '#7f7f7f',
      '#8c0046',
    ],
  },
  dark: {
    text: '#e4e7eb',
    grid: '#2c3138',
    axis: '#4a515c',
    legend: 'rgba(21,24,28,0.7)',
    curves: [
      '#e6e6e6',
      '#338ced',
      '#e76624',
      '#00a888',
      '#d28e05',
      '#e24d8b',
      '#0aac23',
      '#9887ef',
      '#eb6263',
      '#22b8d6',
      '#b5836f',
      '#7fb2f5',
      '#c9a27a',
      '#c26bd6',
    ],
  },
};

// Plotly is large, so it is only loaded when the first plot is drawn.
let plotly: Promise<typeof import('plotly.js-basic-dist-min').default>;
function loadPlotly() {
  plotly ??= import('plotly.js-basic-dist-min').then((m) => m.default);
  return plotly;
}

function axisLayout(axis: Axis, theme: Theme): Partial<LayoutAxis> {
  const { grid, axis: line } = palettes[theme];
  // Plotly wants the range of a logarithmic axis as exponents. It chooses
  // the limits which are null.
  const log = axis.scale === 'log';
  const range = axis.range?.map((v) => (v !== null && log ? Math.log10(v) : v));
  const [lo, hi] = range ?? [];
  // Logarithmic axes get labels at powers of ten only, unless the range is
  // known to be short, where there are also labels at 2 and 5 times those:
  const decades =
    typeof lo === 'number' && typeof hi === 'number' ? hi - lo : 2;
  return {
    title: { text: axis.label },
    type: axis.scale,
    exponentformat: 'power',
    gridcolor: grid,
    linecolor: line,
    zerolinecolor: line,
    ...(axis.scale === 'log' ? { dtick: decades < 2 ? 'D2' : 1 } : {}),
    ...(range ? { range } : {}),
  };
}

// Draws the plot in the element, replacing any earlier plot there.
export async function drawPlot(
  el: HTMLElement,
  spec: PlotSpec,
  theme: Theme,
): Promise<void> {
  const palette = palettes[theme];
  const colours = palette.curves;
  const traces: Data[] = spec.curves.map((c, i) => {
    const colour = colours[i % colours.length];
    return {
      type: 'scatter',
      name: c.label,
      x: c.x as number[],
      y: c.y as number[],
      ...(c.style === 'points'
        ? {
            mode: 'markers',
            marker: { color: colour, size: 5, opacity: 0.6 },
          }
        : {
            mode: 'lines',
            line: {
              color: colour,
              width: 1.5,
              ...(c.style === 'steps' ? { shape: 'hv' as const } : {}),
            },
          }),
      ...(c.yerr
        ? {
            error_y: {
              type: 'data' as const,
              array: c.yerr as number[],
              thickness: 0.8,
              width: 0,
            },
          }
        : {}),
    };
  });
  const layout: Partial<Layout> = {
    title: { text: spec.title },
    xaxis: axisLayout(spec.x, theme),
    yaxis: axisLayout(spec.y, theme),
    margin: { t: 50, r: 20 },
    // (the page shows through)
    paper_bgcolor: 'rgba(0,0,0,0)',
    plot_bgcolor: 'rgba(0,0,0,0)',
    font: { color: palette.text },
    ...(spec.legend === 'beside'
      ? {}
      : {
          legend: {
            x: 1,
            xanchor: 'right',
            y: 1,
            bgcolor: palette.legend,
          },
        }),
  };
  const config = { displaylogo: false };
  await (await loadPlotly()).react(el, traces, layout, config);
}

// Fits the plot in the element (if any) to the size of the element.
export async function resizePlot(el: HTMLElement): Promise<void> {
  const lib = await loadPlotly();
  if (el.offsetWidth > 0 && el.classList.contains('js-plotly-plot'))
    lib.Plots.resize(el);
}

// Releases what a plot in the element uses.
export async function removePlot(el: HTMLElement): Promise<void> {
  (await loadPlotly()).purge(el);
}
