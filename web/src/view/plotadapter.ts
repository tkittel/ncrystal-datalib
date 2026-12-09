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

import type { Config, Data, Layout, LayoutAxis } from 'plotly.js';
import { colourPosition } from '../model/colourscale';
import { fieldColours, fieldImage } from '../model/fieldimage';
import type { Axis, Field, PlotSpec } from '../model/plot';
import type { Theme } from './theme';

// Colours of plots on light and on dark pages. The curves take theirs in
// order: first that of text, then hues of which neighbours can be told
// apart also with impaired colour vision. A field goes from the first to
// the last of its colours with increasing value: from close to the colour
// of the page to far from it, through many hues, so that small steps in
// value can be told apart. Curves on a field have an outline in the colour
// of the page, which keeps them visible on any of its colours.
const palettes = {
  light: {
    text: '#1c1f23',
    grid: '#e4e6ea',
    axis: '#b6bcc5',
    legend: 'rgba(245,246,248,0.8)',
    // Inside the axes, which are framed:
    area: '#f5f6f8',
    frame: '#8f96a0',
    field: [
      '#f7f4c9',
      '#cfe58a',
      '#7fcf8a',
      '#2fb5a0',
      '#2590c2',
      '#3f66c9',
      '#5a3fae',
      '#4a1b78',
      '#1d0733',
    ],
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
    legend: 'rgba(29,33,39,0.8)',
    area: '#1d2127',
    frame: '#5d6570',
    field: [
      '#131a3a',
      '#33206e',
      '#6a2391',
      '#a5298a',
      '#d9456a',
      '#f2793f',
      '#f8b23b',
      '#f4e36c',
      '#fcfbe1',
    ],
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
let plotly:
  | Promise<typeof import('plotly.js-basic-dist-min').default>
  | undefined;
function loadPlotly() {
  // (a failed load is tried again the next time)
  plotly ??= import('plotly.js-basic-dist-min').then(
    (m) => m.default,
    (e) => {
      plotly = undefined;
      throw e;
    },
  );
  return plotly;
}

function axisLayout(axis: Axis, theme: Theme): Partial<LayoutAxis> {
  const { grid, axis: line, frame } = palettes[theme];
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
    zerolinecolor: line,
    // (a frame all round, with ticks inside, as usual in physics)
    showline: true,
    linecolor: frame,
    mirror: 'ticks',
    ticks: 'inside',
    tickcolor: frame,
    ...(axis.scale === 'log' ? { dtick: decades < 2 ? 'D2' : 1 } : {}),
    ...(range ? { range } : {}),
  };
}

// Number of colours which the fields are drawn with.
const nfieldColours = 256;

// The colours of fields in small steps: three numbers each (red, green,
// blue, 0 to 255).
function fieldPalette(theme: Theme): number[] {
  const stops = palettes[theme].field.map((hex) =>
    [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)),
  );
  const n = nfieldColours;
  return Array.from({ length: n }, (_, i) => {
    const pos = (i / (n - 1)) * (stops.length - 1);
    const k = Math.min(Math.floor(pos), stops.length - 2);
    const [from = [], to = []] = [stops[k], stops[k + 1]];
    return [0, 1, 2].map((c) =>
      Math.round((from[c] ?? 0) + (pos - k) * ((to[c] ?? 0) - (from[c] ?? 0))),
    );
  }).flat();
}

// A trace which draws nothing, but brings the scale of the colours of a
// field, with labels at the values which the field names.
function colourScale(field: Field, theme: Theme): Data {
  const stops = palettes[theme].field;
  const { levels, ticks } = field.scale;
  return {
    type: 'scatter',
    mode: 'markers',
    x: [null],
    y: [null],
    showlegend: false,
    hoverinfo: 'skip',
    marker: {
      color: [0],
      cmin: 0,
      cmax: 1,
      colorscale: stops.map((c, i) => [i / (stops.length - 1), c]),
      showscale: true,
      colorbar: {
        title: { text: field.label, side: 'right' },
        tickvals: ticks.map((t) => colourPosition(levels, t.value)),
        ticktext: ticks.map((t) => t.label),
        outlinewidth: 1,
        outlinecolor: palettes[theme].frame,
        thickness: 16,
      },
    },
  } as Data;
}

// Fields are drawn as pictures behind the plot area, for the part of the
// plot in view: what is needed to draw them again when that changes.
interface FieldState {
  field?: Field;
  // The numbers of the colours of its grid points.
  numbers?: Int16Array;
  theme: Theme;
  // The view which the picture was last drawn for.
  drawn?: string;
}
const fieldStates = new WeakMap<HTMLElement, FieldState>();

type PlotElement = HTMLElement & {
  layout: Partial<Layout>;
  on(
    event: 'plotly_relayout',
    handler: (change: Record<string, unknown>) => void,
  ): void;
};

// The views zoomed from, so that the reader can go back one step at a time
// (the plot library only goes back all the way). A view is the ranges of
// the axes. Drawing the plot anew forgets them.
interface ZoomState {
  // The view shown, those before it, and the first one.
  current?: unknown[];
  first?: unknown[];
  earlier: unknown[][];
  // Called with the number of steps back there are, and the view shown.
  onChange?: (steps: number, view: PlotRanges) => void;
  // Set while going back, which is not a step of its own.
  restoring: boolean;
}
const zoomStates = new WeakMap<HTMLElement, ZoomState>();

// The ranges of the axes shown, as [lo, hi] of x and of y, in the units of
// the data.
export type PlotRanges = [[number, number], [number, number]];

function shownView(el: PlotElement): PlotRanges {
  const { xaxis, yaxis } = el.layout;
  const ends = (a: typeof xaxis): [number, number] => {
    const [lo, hi] = (a?.range ?? []).map(Number);
    const v = (e: number | undefined) =>
      e === undefined ? Number.NaN : a?.type === 'log' ? 10 ** e : e;
    return [v(lo), v(hi)];
  };
  return [ends(xaxis), ends(yaxis)];
}

function viewOf(el: PlotElement): unknown[] {
  const { xaxis, yaxis } = el.layout;
  return [[...(xaxis?.range ?? [])], [...(yaxis?.range ?? [])]];
}

function followZoom(el: PlotElement, change: Record<string, unknown>): void {
  const state = zoomStates.get(el);
  if (!state) return;
  const zoomed = Object.keys(change).some((k) =>
    /^[xy]axis\.(range|autorange)/.test(k),
  );
  if (!zoomed) return;
  if (!state.restoring && state.current) state.earlier.push(state.current);
  state.restoring = false;
  state.current = viewOf(el);
  state.onChange?.(state.earlier.length, shownView(el));
}

// Goes back to the view the plot was drawn with, forgetting the zooming.
export async function resetView(el: HTMLElement): Promise<void> {
  const state = zoomStates.get(el);
  const view = state?.first as [unknown[], unknown[]] | undefined;
  if (!state || !view || !state.earlier.length) return;
  state.earlier = [];
  state.restoring = true;
  await (await loadPlotly()).relayout(el, {
    'xaxis.range': view[0],
    'yaxis.range': view[1],
  } as never);
}

// Goes back to the view shown before the last zoom, if any.
export async function zoomBack(el: HTMLElement): Promise<void> {
  const state = zoomStates.get(el);
  const view = state?.earlier.pop() as [unknown[], unknown[]] | undefined;
  if (!state || !view) return;
  state.restoring = true;
  await (await loadPlotly()).relayout(el, {
    'xaxis.range': view[0],
    'yaxis.range': view[1],
  } as never);
}

async function drawField(el: PlotElement): Promise<void> {
  const state = fieldStates.get(el);
  const { xaxis, yaxis } = el.layout;
  const [x0, x1] = (xaxis?.range ?? []).map(Number);
  const [y0, y1] = (yaxis?.range ?? []).map(Number);
  if (!state?.field) return;
  if (x0 === undefined || x1 === undefined) return;
  if (y0 === undefined || y1 === undefined) return;
  const width = Math.max(1, Math.min(1200, el.clientWidth));
  const height = Math.max(1, Math.min(900, el.clientHeight));
  const view = [x0, x1, y0, y1, width, height, state.theme].join(' ');
  if (view === state.drawn) return;
  state.drawn = view;
  state.numbers ??= fieldColours(state.field, nfieldColours);
  const rgba = fieldImage(
    state.field,
    state.numbers,
    {
      x: [x0, x1],
      y: [y0, y1],
      xlog: xaxis?.type === 'log',
      ylog: yaxis?.type === 'log',
    },
    width,
    height,
    fieldPalette(state.theme),
  );
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const picture = new ImageData(width, height);
  picture.data.set(rgba);
  canvas.getContext('2d')?.putImageData(picture, 0, 0);
  // The picture fills the plot area:
  const image = {
    source: canvas.toDataURL(),
    xref: 'paper',
    yref: 'paper',
    x: 0,
    y: 1,
    sizex: 1,
    sizey: 1,
    sizing: 'stretch',
    layer: 'below',
  };
  await (await loadPlotly()).relayout(el, { images: [image] } as never);
}

// The drawing under way in each element, if any. Plotly fails when a plot
// is removed in the middle of that, so removal waits for it.
const drawing = new WeakMap<HTMLElement, Promise<void>>();

// Draws the plot in the element, replacing any earlier plot there.
// onZoom is told how many steps back to earlier views there are (see
// zoomBack), and the ranges shown, when drawn and whenever they change.
export function drawPlot(
  el: HTMLElement,
  spec: PlotSpec,
  theme: Theme,
  onZoom?: (steps: number, view: PlotRanges) => void,
): Promise<void> {
  const done = (drawing.get(el) ?? Promise.resolve())
    .catch(() => {})
    .then(() => draw(el, spec, theme, onZoom));
  drawing.set(el, done);
  return done;
}

async function draw(
  el: HTMLElement,
  spec: PlotSpec,
  theme: Theme,
  onZoom?: (steps: number, view: PlotRanges) => void,
): Promise<void> {
  const palette = palettes[theme];
  const colours = palette.curves;
  const width = spec.field ? 2 : 1.5;
  const traces: Data[] = spec.curves.flatMap((c, i): Data[] => {
    const nth = typeof c.colour === 'number' ? c.colour : i;
    const colour =
      c.colour === 'ink'
        ? palette.text
        : typeof c.colour === 'string'
          ? c.colour
          : colours[nth % colours.length];
    const fill = c.style === 'fill';
    const line = {
      width: fill ? 0 : width,
      ...(c.style === 'steps' || fill ? { shape: 'hv' as const } : {}),
      ...(c.style === 'dashes' ? { dash: 'dash' as const } : {}),
    };
    const after = spec.curves[i - 1]?.style === 'fill';
    const trace: Data = {
      type: 'scatter',
      name: c.label,
      x: c.x as number[],
      y: c.y as number[],
      ...(c.style === 'points'
        ? {
            mode: 'markers',
            marker: { color: colour, size: 5, opacity: 0.6 },
          }
        : { mode: 'lines', line: { ...line, color: colour } }),
      ...(spec.small
        ? { hovertemplate: '%{fullData.name}<extra></extra>' }
        : {}),
      ...(fill
        ? { fill: after ? 'tonexty' : 'tozeroy', fillcolor: colour }
        : {}),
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
    if (!spec.field || c.style === 'points') return [trace];
    // The outline is the same line again, wider and below:
    const outline: Data = {
      type: 'scatter',
      mode: 'lines',
      x: c.x as number[],
      y: c.y as number[],
      line: { ...line, width: width + 3, color: palette.area },
      showlegend: false,
      hoverinfo: 'skip',
    };
    return [outline, trace];
  });
  if (spec.field) traces.push(colourScale(spec.field, theme));
  const layout: Partial<Layout> = {
    title: { text: spec.title, ...(spec.small && { font: { size: 13 } }) },
    xaxis: { ...axisLayout(spec.x, theme), fixedrange: !!spec.small },
    yaxis: { ...axisLayout(spec.y, theme), fixedrange: !!spec.small },
    margin: spec.small ? { t: 30, r: 10, l: 60, b: 45 } : { t: 50, r: 20 },
    // (the page shows through around the axes)
    paper_bgcolor: 'rgba(0,0,0,0)',
    plot_bgcolor: palette.area,
    font: { color: palette.text },
    ...(spec.small
      ? { showlegend: false, hovermode: 'closest' as const, dragmode: false }
      : spec.legend === 'beside'
        ? {}
        : spec.legend === 'below'
          ? { legend: { orientation: 'h', x: 0, y: -0.2, yanchor: 'top' } }
          : {
              legend: {
                x: 1,
                xanchor: 'right',
                y: 1,
                bgcolor: palette.legend,
              },
            }),
  };
  const config: Partial<Config> = spec.small
    ? { displayModeBar: false, doubleClick: false, scrollZoom: false }
    : { displaylogo: false };
  await (await loadPlotly()).react(el, traces, layout, config);
  // The field is drawn now, and again whenever the view changes (which
  // also happens when the picture itself is put in):
  const plot = el as PlotElement;
  if (!zoomStates.has(el))
    plot.on('plotly_relayout', (c) => followZoom(plot, c));
  zoomStates.set(el, {
    current: viewOf(plot),
    first: viewOf(plot),
    earlier: [],
    onChange: onZoom,
    restoring: false,
  });
  onZoom?.(0, shownView(plot));
  if (spec.field && !fieldStates.has(el))
    plot.on('plotly_relayout', () => drawField(plot));
  if (spec.field || fieldStates.has(el)) {
    fieldStates.set(el, { field: spec.field, theme });
    await drawField(plot);
  }
}

// Fits the plot in the element (if any) to the size of the element.
export async function resizePlot(el: HTMLElement): Promise<void> {
  const lib = await loadPlotly();
  if (el.offsetWidth > 0 && el.classList.contains('js-plotly-plot'))
    lib.Plots.resize(el);
}

// Releases what a plot in the element uses.
export async function removePlot(el: HTMLElement): Promise<void> {
  await drawing.get(el)?.catch(() => {});
  fieldStates.delete(el);
  zoomStates.delete(el);
  (await loadPlotly()).purge(el);
}
