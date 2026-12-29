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

import type { Config, Dash, Data, Layout, LayoutAxis, Shape } from 'plotly.js';
import { colourPosition } from '../model/colourscale';
import { fieldColours, fieldImage } from '../model/fieldimage';
import {
  type Axis,
  type Curve,
  type Field,
  type PlotSpec,
  wrapText,
} from '../model/plot';
import { curveColour, palettes } from './plotcolours';
import type { Theme } from './theme';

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
    ...(axis.ticks
      ? { tickvals: axis.ticks.at, ticktext: axis.ticks.labels, ticks: '' }
      : {}),
  };
}

// Lines across the plot at the marks of the x-axis.
function markLines(axis: Axis, colour: string): Partial<Shape>[] {
  return (axis.marks ?? []).map((x) => ({
    type: 'line',
    xref: 'x',
    yref: 'paper',
    x0: x,
    x1: x,
    y0: 0,
    y1: 1,
    line: { color: colour, width: 1 },
    layer: 'below',
  }));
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
  data?: Data[];
  on(
    event: 'plotly_relayout',
    handler: (change: Record<string, unknown>) => void,
  ): void;
  on(
    event: 'plotly_hover' | 'plotly_click',
    handler: (e: { points?: { curveNumber: number }[] }) => void,
  ): void;
  on(event: 'plotly_unhover' | 'plotly_doubleclick', handler: () => void): void;
};

// Highlighting of curves (see Curve.highlight): the key of each trace, the
// keys highlighted on a click and shown now, and when (ms) a double click
// cleared that.
interface HighlightState {
  keys: (string | undefined)[];
  kept?: string;
  shown?: string;
  cleared?: number;
}
const highlights = new WeakMap<HTMLElement, HighlightState>();

// Greys out the traces other than those with the key (none: all shown).
async function highlight(el: HTMLElement, key: string | undefined) {
  const state = highlights.get(el);
  if (!state || state.shown === key) return;
  state.shown = key;
  const opacity = state.keys.map((k) =>
    key === undefined || k === undefined || k === key ? 1 : 0.15,
  );
  await (await loadPlotly()).restyle(el, { opacity } as never);
}

function followHighlights(plot: PlotElement) {
  const keyOf = (e: { points?: { curveNumber: number }[] }) => {
    const i = e.points?.[0]?.curveNumber;
    return i === undefined ? undefined : highlights.get(plot)?.keys[i];
  };
  plot.on('plotly_hover', (e) => {
    const key = keyOf(e);
    if (key !== undefined) highlight(plot, key);
  });
  plot.on('plotly_unhover', () => highlight(plot, highlights.get(plot)?.kept));
  plot.on('plotly_click', (e) => {
    const state = highlights.get(plot);
    const key = keyOf(e);
    // (a double click on a point also gives a click, after it)
    const late = performance.now() - (state?.cleared ?? -1e9) < 100;
    if (!state || key === undefined || late) return;
    state.kept = state.kept === key ? undefined : key;
    highlight(plot, state.kept ?? key);
  });
  plot.on('plotly_doubleclick', () => {
    const state = highlights.get(plot);
    if (state) {
      state.kept = undefined;
      state.cleared = performance.now();
    }
    highlight(plot, undefined);
  });
}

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
  // The number of changes of view under way which go back, which are not
  // steps of their own (several when going back quickly).
  restoring: number;
  keepZoom?: string;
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
  if (state.restoring) state.restoring--;
  else if (state.current) state.earlier.push(state.current);
  state.current = viewOf(el);
  state.onChange?.(state.earlier.length, shownView(el));
}

// Goes back to the view the plot was drawn with, forgetting the zooming.
export async function resetView(el: HTMLElement): Promise<void> {
  const state = zoomStates.get(el);
  const view = state?.first as [unknown[], unknown[]] | undefined;
  if (!state || !view || !state.earlier.length) return;
  state.earlier = [];
  state.restoring++;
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
  state.restoring++;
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
  const lin = (a: typeof xaxis, v: number) => (a?.type === 'log' ? 10 ** v : v);
  const field = state.field.regrid
    ? {
        ...state.field,
        ...state.field.regrid(
          [lin(xaxis, x0), lin(xaxis, x1)],
          [lin(yaxis, y0), lin(yaxis, y1)],
        ),
      }
    : state.field;
  // (colours of a field drawn anew in detail are found each time)
  if (field === state.field)
    state.numbers ??= fieldColours(field, nfieldColours);
  const numbers =
    field === state.field && state.numbers
      ? state.numbers
      : fieldColours(field, nfieldColours);
  const rgba = fieldImage(
    field,
    numbers,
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

// Font size (px) of the free lines at the top of a legend (legendRoom).
const legendRoomFont = 16;

// Narrower plots (px) have a legend asked for beside them below them.
const besideMinWidth = 600;
// The same for a legend inside, where it would cover the curves.
const insideMinWidth = 500;

const touch = () => matchMedia('(pointer: coarse)').matches;

// The font of texts (Plotly's), and the sizes (px) of titles, in plots and
// small ones, and of legends.
const textFont = '"Open Sans", verdana, arial, sans-serif';
const titleSize = { plot: 17, small: 13 };
const legendSize = 12;

// Room (px) beside the entries of a legend below a plot: the left margin
// of the plot, and the symbols and gaps of the entries.
const legendSpare = 80 + 50;

// The texts of the plots in elements, for wrapping them again when resized:
// the title, whether small, and the names of the curves (of the traces, in
// their order) if in a legend below the plot.
const texts = new WeakMap<
  HTMLElement,
  { title: string; small: boolean; names?: (string | undefined)[] }
>();

let measuring: CanvasRenderingContext2D | null | undefined;

// A text in lines of at most a width (px), in a font size (px).
function wrapped(text: string, width: number, size: number): string[] {
  measuring ??= document.createElement('canvas').getContext('2d');
  const ctx = measuring;
  if (!ctx) return [text];
  ctx.font = `${size}px ${textFont}`;
  return wrapText(text, width, (t) => ctx.measureText(t).width);
}

// The names of curves in a legend below a plot, in lines which fit it.
function legendNames(
  el: HTMLElement,
  names: (string | undefined)[],
): (string | undefined)[] {
  return names.map((n) =>
    n === undefined
      ? n
      : wrapped(n, el.clientWidth - legendSpare, legendSize).join('<br>'),
  );
}

// The title of a plot in lines which fit its width, and the margin above
// the plot for them.
function titleLayout(el: HTMLElement): Partial<Layout> {
  const { title: text, small } = texts.get(el) ?? { title: '', small: false };
  const size = small ? titleSize.small : titleSize.plot;
  const lines = wrapped(text, el.clientWidth - 20, size);
  const more = Math.max(0, lines.length - 1) * Math.ceil(1.3 * size);
  // (the mode bar, which always shows on touch screens, goes above it)
  const bar = !small && touch();
  return {
    title: {
      text: lines.join('<br>'),
      font: { size },
      // (just above the plot, however many lines)
      ...(!small && {
        yref: 'paper',
        y: 1,
        yanchor: 'bottom',
        pad: { b: 12 + more },
      }),
    },
    margin: small
      ? { t: 30 + more, r: 10, l: 60, b: 45 }
      : { t: (bar ? 75 : 50) + more, r: 20 },
  };
}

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

// The dashes of lines of the styles which have them.
const dashes: Partial<Record<Curve['style'], Dash>> = {
  dashes: 'dash',
  dots: 'dot',
  dashdots: 'dashdot',
  longdashes: 'longdash',
  longdashdots: 'longdashdot',
};

async function draw(
  el: HTMLElement,
  spec: PlotSpec,
  theme: Theme,
  onZoom?: (steps: number, view: PlotRanges) => void,
): Promise<void> {
  const palette = palettes[theme];
  const width = spec.field ? 2 : 1.5;
  // Curves below the others are drawn first. (not with zorder, with which
  // a second zoom by dragging goes elsewhere than dragged)
  const below = spec.curves.flatMap((c, i) => (c.below ? [i] : []));
  const perCurve = spec.curves.map((c, i): Data[] => {
    const colour = curveColour(c.colour, i, theme);
    const fill = c.style === 'fill';
    const line = {
      width: fill ? 0 : c.thin ? width - 0.5 : width,
      ...(c.style === 'steps' || fill ? { shape: 'hv' as const } : {}),
      ...(dashes[c.style] ? { dash: dashes[c.style] } : {}),
    };
    const after = spec.curves[i - 1]?.style === 'fill';
    const trace: Data = {
      type: 'scatter',
      name: c.label,
      // (curves drawn first, to be below, keep their place in the legend)
      ...(below.length ? { legendrank: i + 1 } : {}),
      ...(c.unlisted ? { showlegend: false } : {}),
      ...(c.group ? { legendgroup: c.group } : {}),
      x: c.x as number[],
      y: c.y as number[],
      ...(c.style === 'points' || c.style === 'openpoints'
        ? {
            mode: 'markers',
            marker:
              c.style === 'points'
                ? { color: colour, size: 5, opacity: 0.6 }
                : { color: colour, size: 7, symbol: 'circle-open' },
          }
        : { mode: 'lines', line: { ...line, color: colour } }),
      ...(spec.small
        ? { hovertemplate: '%{fullData.name}<extra></extra>' }
        : c.hovertexts
          ? { text: c.hovertexts, hovertemplate: '%{text}<extra></extra>' }
          : {}),
      ...(fill
        ? { fill: after ? 'tonexty' : 'tozeroy', fillcolor: colour }
        : {}),
      ...(c.yerr
        ? {
            error_y: {
              type: 'data' as const,
              array: c.yerr as number[],
              ...(c.yerrBelow
                ? { symmetric: false, arrayminus: c.yerrBelow as number[] }
                : {}),
              thickness: 0.8,
              width: 0,
            },
          }
        : {}),
    };
    if (!spec.field || c.style === 'points' || c.style === 'openpoints')
      return [trace];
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
  const traces: Data[] = [
    ...below.flatMap((i) => perCurve[i] ?? []),
    ...perCurve.filter((_, i) => !below.includes(i)).flat(),
  ];
  // (the curve of each trace)
  const curveOf = [
    ...below.flatMap((i) => (perCurve[i] ?? []).map(() => i)),
    ...perCurve.flatMap((d, i) => (below.includes(i) ? [] : d.map(() => i))),
  ];
  if (spec.field) traces.push(colourScale(spec.field, theme));
  const narrow =
    el.clientWidth <
    (spec.legend === 'beside' ? besideMinWidth : insideMinWidth);
  const legend = narrow ? 'below' : spec.legend;
  // (lines left free in the title of the legend)
  const room = spec.legendRoom
    ? {
        text: Array(spec.legendRoom).fill('&nbsp;').join('<br>'),
        font: { size: legendRoomFont },
      }
    : undefined;
  const names = legend === 'below' ? traces.map((t) => t.name) : undefined;
  texts.set(el, { title: spec.title, small: !!spec.small, names });
  if (names)
    legendNames(el, names).forEach((n, i) => {
      const t = traces[i];
      if (t && n !== undefined) t.name = n;
    });
  const layout: Partial<Layout> = {
    ...titleLayout(el),
    xaxis: { ...axisLayout(spec.x, theme), fixedrange: !!spec.small },
    yaxis: { ...axisLayout(spec.y, theme), fixedrange: !!spec.small },
    shapes: markLines(spec.x, palette.frame),
    // (the page shows through around the axes)
    paper_bgcolor: 'rgba(0,0,0,0)',
    plot_bgcolor: palette.area,
    font: { color: palette.text },
    // (the whole name of a curve on hovering, e.g. with its temperature)
    hoverlabel: { namelength: -1 },
    // (a legend with controls is shown also for a single curve)
    ...(!spec.small && spec.legendRoom && { showlegend: true }),
    ...(spec.small
      ? { showlegend: false, hovermode: 'closest' as const, dragmode: false }
      : legend === 'beside'
        ? room && { legend: { title: room } }
        : legend === 'below'
          ? {
              legend: {
                orientation: 'h',
                x: 0,
                // (moved under the title of the x-axis when drawn)
                y: -0.2,
                yanchor: 'top',
                ...(room && { title: { ...room, side: 'top' } }),
              },
            }
          : {
              legend: {
                x: 1,
                xanchor: 'right',
                y: 1,
                bgcolor: palette.legend,
                ...(room && { title: room }),
              },
            }),
  };
  const config: Partial<Config> = spec.small
    ? { displayModeBar: false, doubleClick: false, scrollZoom: false }
    : { displaylogo: false };
  // On touch screens, a swipe over a plot scrolls the page: zooming is
  // then chosen in the mode bar.
  if (!spec.small && touch()) layout.dragmode = false;
  const kept = zoomStates.get(el);
  // (only a view zoomed to: otherwise the new plot is shown as a whole)
  const keep =
    !!spec.keepZoom &&
    kept?.keepZoom === spec.keepZoom &&
    kept.earlier.length > 0;
  if (keep && kept?.current) {
    const [x, y] = kept.current as [unknown[], unknown[]];
    layout.xaxis = { ...layout.xaxis, range: x, autorange: false };
    layout.yaxis = { ...layout.yaxis, range: y, autorange: false };
  }
  await (await loadPlotly()).react(el, traces, layout, config);
  await legendUnderAxis(el);
  // (a curve highlighted on a click stays so, if still there)
  const keys = curveOf.map((i) => spec.curves[i]?.highlight);
  if (!highlights.has(el)) followHighlights(el as PlotElement);
  const pinned = highlights.get(el)?.kept;
  const still =
    pinned !== undefined && keys.includes(pinned) ? pinned : undefined;
  highlights.set(el, { keys, kept: still });
  if (still !== undefined) await highlight(el, still);
  // The field is drawn now, and again whenever the view changes (which
  // also happens when the picture itself is put in):
  const plot = el as PlotElement;
  if (!zoomStates.has(el))
    plot.on('plotly_relayout', (c) => followZoom(plot, c));
  const state: ZoomState =
    keep && kept
      ? { ...kept, onChange: onZoom }
      : {
          current: viewOf(plot),
          first: viewOf(plot),
          earlier: [],
          onChange: onZoom,
          restoring: 0,
          ...(spec.keepZoom && { keepZoom: spec.keepZoom }),
        };
  zoomStates.set(el, state);
  onZoom?.(state.earlier.length, shownView(plot));
  if (spec.field && !fieldStates.has(el))
    plot.on('plotly_relayout', () => drawField(plot));
  if (spec.field || fieldStates.has(el)) {
    fieldStates.set(el, { field: spec.field, theme });
    await drawField(plot);
  }
}

// Where the free lines at the top of the legend of a plot are, relative to
// a box around it (undefined without a legend).
export function legendRoomAt(
  el: HTMLElement,
  box: HTMLElement,
): { left: number; top: number } | undefined {
  const legend = el.querySelector('g.legend')?.getBoundingClientRect();
  if (!legend) return undefined;
  const at = box.getBoundingClientRect();
  return { left: legend.left - at.left, top: legend.top - at.top };
}

// Moves a legend below a plot just under the title of its x-axis (its
// position is relative to the height of the plot area, which changes with
// the space the legend takes).
async function legendUnderAxis(el: HTMLElement): Promise<void> {
  // (none once the plot is removed)
  const legend = (el as Partial<PlotElement>).layout?.legend;
  if (legend?.orientation !== 'h') return;
  const lib = await loadPlotly();
  for (let i = 0; i < 3; i++) {
    const area = el.querySelector('.nsewdrag')?.getBoundingClientRect();
    const title = el.querySelector('.g-xtitle')?.getBoundingClientRect();
    if (!area?.height || !title) return;
    const y = -(title.bottom - area.bottom + 8) / area.height;
    if (Math.abs(y - (legend.y ?? 0)) < 0.005) return;
    legend.y = y;
    await lib.relayout(el, { 'legend.y': y } as never);
  }
}

// Fits the plot in the element (if any) to the size of the element.
export async function resizePlot(el: HTMLElement): Promise<void> {
  const lib = await loadPlotly();
  if (el.offsetWidth > 0 && el.classList.contains('js-plotly-plot')) {
    const title = titleLayout(el);
    if (title.title?.text !== (el as PlotElement).layout.title?.text)
      await lib.relayout(el, title as never);
    const names = texts.get(el)?.names;
    const data = (el as PlotElement).data;
    if (names && data) {
      const now = legendNames(el, names);
      const changed = now.flatMap((n, i) =>
        n !== undefined && n !== data[i]?.name ? [i] : [],
      );
      if (changed.length)
        await lib.restyle(
          el,
          { name: changed.map((i) => now[i]) } as never,
          changed,
        );
    }
    await lib.Plots.resize(el);
    await legendUnderAxis(el);
  }
}

// Releases what a plot in the element uses.
export async function removePlot(el: HTMLElement): Promise<void> {
  await drawing.get(el)?.catch(() => {});
  fieldStates.delete(el);
  zoomStates.delete(el);
  (await loadPlotly()).purge(el);
}
