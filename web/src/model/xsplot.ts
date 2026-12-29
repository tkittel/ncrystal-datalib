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

// Cross section plots.

import type { CfgTokens, CrossSections } from '../engine/api';
import { cfgText } from './cfgparams';
import { quoted } from './materials';
import type { Axis, PlotSpec } from './plot';
import { ekin2wl } from './units';

export type XVar = 'energy' | 'wavelength';
// (energy, as in most data and codes of neutron physics)
export const defaultXVar: XVar = 'energy';

// Neutron energies (eV) at which cross sections are plotted: n points
// from lo to hi, evenly spaced on a logarithmic scale (and thus also dense
// enough in wavelength to show Bragg edges).
export function xsEnergyGrid(lo = 1e-5, hi = 10, n = 3000): Float64Array {
  const loglo = Math.log(lo);
  const loghi = Math.log(hi);
  return Float64Array.from({ length: n }, (_, i) =>
    Math.exp(loglo + ((loghi - loglo) * i) / (n - 1)),
  );
}

// The parts of the scattering cross section which NCrystal can calculate
// separately, by their names in the cfg parameter "comp".
// (colours as in the plots of NCrystal's nctool: numbers of the colours of
// curves, which are blue, orange, green and pink)
export const scatterComponents = [
  { comp: 'coh_elas', label: 'Coherent elastic scattering', colour: 1 },
  { comp: 'incoh_elas', label: 'Incoherent elastic scattering', colour: 2 },
  { comp: 'inelas', label: 'Inelastic scattering', colour: 6 },
  { comp: 'sans', label: 'Small-angle scattering (SANS)', colour: 5 },
] as const;

// Colours of the other curves, as in nctool: total red, absorption purple.
export const xsColours = { total: 8, absorption: 7 };

// The cfg-string for one part of the scattering of a cfg-string. Parts
// which are disabled in that cfg-string stay disabled.
export function componentCfg(cfg: string, comp: string): string {
  return `${cfg.trim().replace(/;+$/, '')};comp=${comp}`;
}

// The scattering cross section of a part (barn per atom).
export interface ScatterComponent {
  label: string;
  scatter: Float64Array;
}

// Axes for cross sections against either neutron energy (logarithmic axes)
// or wavelength (linear axes), given the x values and the curves.
function xsAxes(
  xvar: XVar,
  x: ArrayLike<number>,
  curves: ArrayLike<number>[],
  ylabel: string,
): Pick<PlotSpec, 'x' | 'y'> {
  if (xvar === 'energy')
    return {
      x: { label: 'Neutron energy (eV)', scale: 'log' },
      y: { label: ylabel, scale: 'log' },
    };
  // By wavelength, the grid extends to very long wavelengths, so only a
  // range of typical interest is shown at first:
  const wlmax = 12;
  let ymax = 0;
  for (const y of curves)
    for (let i = 0; i < y.length; i++)
      if ((x[i] ?? 0) <= wlmax) ymax = Math.max(ymax, y[i] ?? 0);
  return {
    x: { label: 'Neutron wavelength (Å)', scale: 'linear', range: [0, wlmax] },
    y: { label: ylabel, scale: 'linear', range: [0, 1.05 * ymax] },
  };
}

// What the reader chose for an axis, in place of what a plot has at first:
// its scale, and the range shown (null for an end following the data).
export interface AxisChoice {
  scale?: Axis['scale'];
  range?: [number | null, number | null];
}
export interface AxisChoices {
  x: AxisChoice;
  y: AxisChoice;
}
export const noAxisChoices: AxisChoices = { x: {}, y: {} };

export const hasAxisChoices = (c: AxisChoices) =>
  [c.x, c.y].some((a) => a.scale || a.range);

// An axis as chosen. Its range at first is only kept with its scale, and
// ends a logarithmic axis cannot have follow the data.
function chosenAxis(
  axis: Axis,
  choice: AxisChoice,
  values: ArrayLike<number>[],
): Axis {
  const scale = choice.scale ?? axis.scale;
  const range = choice.range ?? (scale === axis.scale ? axis.range : undefined);
  const end = (v: number | null) =>
    v === null || !Number.isFinite(v) || (scale === 'log' && v <= 0) ? null : v;
  const { range: _, ...rest } = axis;
  if (!range) return { ...rest, scale };
  let [lo, hi] = [end(range[0]), end(range[1])];
  // (an end beyond all values, or the other end, would turn the axis round)
  let [min, max] = [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
  for (const vs of values)
    for (let i = 0; i < vs.length; i++) {
      const v = end(vs[i] ?? null);
      if (v !== null) [min, max] = [Math.min(min, v), Math.max(max, v)];
    }
  if (lo !== null && hi !== null && lo >= hi) lo = hi = null;
  else if (min <= max) {
    if (lo !== null && hi === null && lo >= max) lo = null;
    else if (hi !== null && lo === null && hi <= min) hi = null;
  }
  return { ...rest, scale, range: [lo, hi] };
}

// A plot with the axes as chosen. The zoom is not kept across a new choice.
export function withAxisChoices(spec: PlotSpec, c: AxisChoices): PlotSpec {
  if (!hasAxisChoices(c)) return spec;
  return {
    ...spec,
    x: chosenAxis(
      spec.x,
      c.x,
      spec.curves.map((v) => v.x),
    ),
    y: chosenAxis(
      spec.y,
      c.y,
      spec.curves.map((v) => v.y),
    ),
    ...(spec.keepZoom && {
      keepZoom: `${spec.keepZoom} ${JSON.stringify(c)}`,
    }),
  };
}

function xValues(xs: CrossSections, xvar: XVar): Float64Array {
  return xvar === 'energy' ? xs.ekin : xs.ekin.map(ekin2wl);
}

export function totalXs(xs: CrossSections): Float64Array {
  return xs.scatter.map((v, i) => v + (xs.absorption[i] ?? 0));
}

// Plot of the total and absorption cross sections, against either neutron
// energy or wavelength, or without absorption of the total scattering. The
// parts of the scattering are included, except for those which are zero.
export function xsPlot(
  xs: CrossSections,
  xvar: XVar,
  title: string,
  components: ScatterComponent[] = [],
  absorption = true,
): PlotSpec {
  const x = xValues(xs, xvar);
  const total = totalXs(xs);
  // (each with its own colour, whichever are shown)
  const line = (label: string, y: Float64Array, colour: number) =>
    ({ label, x, y, style: 'line', colour }) as const;
  return {
    title,
    ...xsAxes(
      xvar,
      x,
      [absorption ? total : xs.scatter],
      'Cross section (barn per atom)',
    ),
    curves: [
      ...(absorption
        ? [
            line('Total', total, xsColours.total),
            line('Absorption', xs.absorption, xsColours.absorption),
          ]
        : [line('Total', xs.scatter, xsColours.total)]),
      ...components.flatMap((c, i) =>
        c.scatter.some((v) => v > 0)
          ? [
              line(
                c.label,
                c.scatter,
                scatterComponents.find((s) => s.label === c.label)?.colour ??
                  9 + i,
              ),
            ]
          : [],
      ),
    ],
  };
}

// The parts of a cfg-string which are compared (from its parts as written,
// best of its standard form, so that the same values are written alike):
// the name of its data, or its phases, and its parameters.
export function cfgParts(t: CfgTokens): string[] {
  const params = t.params.map(([k, v]) => `${k}=${v}`);
  return [cfgText({ ...t, params: [] }), ...params];
}

// What lists of parts have in common (the parts found in all of them), and
// the rest of each. Without anything in common, the rests are all parts.
export function splitCommon(parts: string[][]): {
  common: string;
  rest: string[];
} {
  const shared = (parts[0] ?? []).filter((p) =>
    parts.every((other) => other.includes(p)),
  );
  return {
    common: shared.join(';'),
    rest: parts.map((ps) => ps.filter((p) => !shared.includes(p)).join(';')),
  };
}

// The cross sections of a cfg-string.
export interface CfgXs {
  cfg: string;
  xs: CrossSections;
}

// Plot comparing the total cross section (or, without absorption, the
// scattering one) between cfg-strings. What the cfg-strings have in common
// goes in the title, so that the curves are named by their differences.
// Hidden curves are left out, but still count for the names. Each curve has
// its colour, if given (so that it stays the same as others come and go).
export function comparisonPlot(
  curves: (CfgXs & { tokens: CfgTokens; colour?: number; hidden?: boolean })[],
  xvar: XVar,
  absorption: boolean,
): PlotSpec {
  const { common, rest } = splitCommon(curves.map((c) => cfgParts(c.tokens)));
  const what = absorption ? 'Total cross section' : 'Scattering cross section';
  const lines = curves.flatMap(({ xs, colour, hidden }, i) =>
    hidden
      ? []
      : [
          {
            label: rest[i] ? quoted(rest[i]) : 'no further parameters',
            x: xValues(xs, xvar),
            y: absorption ? totalXs(xs) : xs.scatter,
            style: 'line' as const,
            colour: colour ?? i,
          },
        ],
  );
  return {
    title: common ? `${quoted(common)}: ${what.toLowerCase()}` : what,
    ...xsAxes(
      xvar,
      lines[0]?.x ?? [],
      lines.map((l) => l.y),
      `${what} (barn per atom)`,
    ),
    curves: lines,
    // Long names would cover the curves:
    legend: lines.some((l) => l.label.length > 30) ? 'beside' : 'inside',
  };
}
