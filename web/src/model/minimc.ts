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
  return `${scenario.trim()} ${count} times`.trim();
}

// Texts from NCrystal write the unit angstrom as "Aa".
export function withAngstrom(text: string): string {
  return text.replace(/Aa\b/g, 'Å');
}

const partLabels: Record<string, string> = {
  NOSCAT: 'Not scattered',
  SINGLESCAT_ELAS: 'Scattered once, elastically',
  SINGLESCAT_INELAS: 'Scattered once, inelastically',
  MULTISCAT_PUREELAS: 'Scattered several times, always elastically',
  MULTISCAT_OTHER: 'Scattered several times, not always elastically',
};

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

// A histogram as a curve of steps, with a point at each bin edge.
function steps(label: string, { xmin, xmax, content }: Histogram): Curve {
  const n = content.length;
  return {
    label,
    x: Array.from({ length: n + 1 }, (_, i) => xmin + ((xmax - xmin) * i) / n),
    y: [...content, content[n - 1] ?? 0],
    style: 'steps',
  };
}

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
  logy: boolean,
): PlotSpec {
  const { xmin, xmax } = tally.total;
  const [lo, hi] = tally.filled ?? [xmin, xmax];
  const margin = 0.05 * (hi - lo) + (xmax - xmin) / tally.total.content.length;
  const sample = `${withAngstrom(result.energy)} neutrons on a ${result.geometry}`;
  return {
    title: `${result.cfgstr}: ${sample}`,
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
    curves: [
      steps('All neutrons leaving the sample', tally.total),
      ...tally.parts.map((p) => steps(partLabels[p.name] ?? p.name, p.hist)),
    ],
    legend: 'beside',
  };
}
