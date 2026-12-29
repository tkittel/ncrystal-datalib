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

// MiniMC simulations: what to ask for, and how to show the results.

import type { Histogram, MiniMCResult, MiniMCTally } from '../engine/api';
import { quoted, unquoted } from './materials';
import { formatNumber } from './matinfo';
import type { Curve, PlotSpec } from './plot';

// The quantities offered, by their names in NCrystal: scattering angle,
// scattering vector, energy loss, energy, wavelength, cosine of the
// scattering angle, and number of scatterings.
export const miniMCQuantities = ['theta', 'q', 'de', 'e', 'l', 'mu', 'nscat'];

// Numbers of neutrons to simulate (in the form used in scenarios).
export const neutronCounts = ['1e5', '1e6', '1e7'] as const;
export type NeutronCount = (typeof neutronCounts)[number];

// Scenarios offered as examples.
export const scenarioExamples = [
  '1.8Aa pencil on 1cm sphere',
  '25meV on 2mm sphere',
  '4Aa on 5mm slab',
  '0.8BT on 1mfp sphere',
];

// The scenario for NCrystal: a scenario typed by the user (empty for an
// automatic choice), with the number of neutrons added.
export function scenarioString(scenario: string, count: NeutronCount): string {
  return `${unquoted(scenario)} ${count} times`.trim();
}

// Texts from NCrystal write the unit angstrom as "Aa", right after values
// (with all their digits).
export function withAngstrom(text: string): string {
  return text
    .replace(/(\d[\d.]*(?:e[+-]?\d+)?)Aa\b/g, (_, v) => {
      return `${formatNumber(Number(v))} Å`;
    })
    .replace(/Aa\b/g, 'Å');
}

// The parts of the neutrons leaving the sample, from the bottom of the
// stack drawn to its top, with colours as in NCrystal's ncrystal_minimc.
const parts = [
  {
    name: 'MULTISCAT_OTHER',
    label: 'Scattered several times, not always elastically',
    colour: 'orange',
  },
  {
    name: 'SINGLESCAT_INELAS',
    label: 'Scattered once, inelastically',
    colour: 'orangered',
  },
  {
    name: 'MULTISCAT_PUREELAS',
    label: 'Scattered several times, always elastically',
    colour: 'lightblue',
  },
  {
    name: 'SINGLESCAT_ELAS',
    label: 'Scattered once, elastically',
    colour: 'blue',
  },
  { name: 'NOSCAT', label: 'Not scattered', colour: 'green' },
];

// Label of a quantity, e.g. "Scattering angle (degree)".
export function quantityLabel(tally: MiniMCTally): string {
  const d = tally.description;
  const unit = tally.unit && ` (${withAngstrom(tally.unit)})`;
  return `${d.charAt(0).toUpperCase()}${d.slice(1)}${unit}`;
}

// What happened to the neutrons sent onto the sample, as fractions of them.
export interface MiniMCSummary {
  unscattered: number;
  scattered: number;
  absorbed: number;
}

export function miniMCSummary(result: MiniMCResult): MiniMCSummary | null {
  const noscat = result.tallies[0]?.parts.find((p) => p.name === 'NOSCAT');
  if (!noscat || !(result.sent > 0)) return null;
  // Fractions are estimates, which could end slightly below zero:
  const fraction = (v: number) => Math.max(0, v / result.sent);
  return {
    unscattered: fraction(noscat.sum),
    scattered: fraction(result.leaving - noscat.sum),
    absorbed: fraction(result.sent - result.leaving),
  };
}

// Bin edges of a histogram.
function edges({ xmin, xmax, content }: Histogram): number[] {
  const n = content.length;
  return Array.from(
    { length: n + 1 },
    (_, i) => xmin + ((xmax - xmin) * i) / n,
  );
}

// Contents as steps, with a point at each bin edge.
const steps = (content: number[]) => [...content, content.at(-1) ?? 0];

// A share as a percentage, e.g. "12.3 %".
export const percent = (fraction: number) =>
  `${+(100 * fraction).toPrecision(fraction < 0.1 ? 2 : 3)} %`;

// Range of a logarithmic axis for bin contents: up to six decades below
// the highest bin (a few neutrons of very low weight can be far below).
function logRange(content: number[]): [number, number] | [null, null] {
  const max = Math.max(...content);
  if (!(max > 0)) return [null, null];
  const min = Math.min(...content.filter((v) => v > 0));
  return [Math.max(min, max * 1e-6) / 2, max * 2];
}

// Plot of a quantity: the total and its parts. At first, the range with
// neutrons is shown (the bins of some quantities extend far beyond it).
export function miniMCPlot(
  result: MiniMCResult,
  tally: MiniMCTally,
  logy = true,
): PlotSpec {
  const { xmin, xmax } = tally.total;
  const [lo, hi] = tally.filled ?? [xmin, xmax];
  const margin = 0.05 * (hi - lo) + (xmax - xmin) / tally.total.content.length;
  const sample = `${withAngstrom(result.energy)} neutrons on a ${result.geometry}`;
  return {
    title: `${quoted(result.cfgstr)}: ${sample}`,
    x: {
      label: quantityLabel(tally),
      scale: 'linear',
      range: [Math.max(xmin, lo - margin), Math.min(xmax, hi + margin)],
    },
    y: {
      label: 'Neutrons per bin',
      scale: logy ? 'log' : 'linear',
      ...(logy ? { range: logRange(tally.total.content) } : {}),
    },
    curves: [...stack(result, tally), total(tally)],
    legend: 'beside',
  };
}

// The parts, stacked as filled areas (each drawn from the top of the one
// below it).
function stack(result: MiniMCResult, tally: MiniMCTally): Curve[] {
  const x = edges(tally.total);
  let top = tally.total.content.map(() => 0);
  // (parts which NCrystal may add later go on top, in grey)
  const known = new Set(parts.map((p) => p.name));
  const others = tally.parts
    .filter((p) => !known.has(p.name))
    .map((p) => ({ name: p.name, label: p.name, colour: 'grey' }));
  return [...parts, ...others].flatMap(({ name, label, colour }) => {
    const part = tally.parts.find((p) => p.name === name);
    if (!part || !(part.sum > 0)) return [];
    top = top.map((v, i) => v + (part.hist.content[i] ?? 0));
    return {
      label: `${label} (${percent(part.sum / result.sent)})`,
      x,
      y: steps(top),
      style: 'fill' as const,
      colour,
    };
  });
}

// All neutrons leaving, as points with their uncertainties.
function total(tally: MiniMCTally): Curve {
  const h = tally.total;
  const x = edges(h);
  return {
    label: 'All neutrons leaving the sample',
    x: h.content.map((_, i) => ((x[i] ?? 0) + (x[i + 1] ?? 0)) / 2),
    y: h.content,
    ...(h.errors && { yerr: h.errors }),
    style: 'points',
    colour: 'ink',
  };
}

// The same simulation with NCrystal's command-line tool, which plots the
// quantity shown.
export function miniMCCommand(result: MiniMCResult, tally: MiniMCTally) {
  const quote = (s: string) => `'${s.replaceAll("'", "'\\''")}'`;
  return `ncrystal_minimc ${quote(result.cfgstr)} ${quote(result.scenario)} --tally=${tally.name}`;
}
