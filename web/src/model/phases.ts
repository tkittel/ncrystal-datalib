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

// Materials of several phases, as NCrystal writes them in a cfg-string:
// "phases<0.7*A.ncmat&0.3*B.ncmat;temp=200K>;density=2gcm3", with the
// fraction of the volume which each phase takes up, and parameters of the
// material as a whole after the phases.

import type { CfgTokens } from '../engine/api';
import { cfgText } from './cfgparams';

export interface Phase {
  cfg: string;
  // As typed (a number, or empty while not given; 0 leaves the phase out).
  fraction: string;
}

// The cfg-string of the phases, or what is wrong with them. Phases with a
// fraction of 0 are left out (so several can be tried in turn), and a
// single phase left is the cfg-string itself. With densities (g/cm3, or why
// there is none, by cfg-string), the fractions are by mass and are turned
// into the fractions by volume which NCrystal takes. Those of nested are
// known to have phases themselves. The parameters of the material as a
// whole (params, as written in a cfg-string) follow.
export function phasesCfg(
  phases: Phase[],
  params = '',
  densities?: Map<string, number | string>,
  nested: ReadonlySet<string> = new Set(),
): { cfg: string } | { problem: string } {
  for (const [i, p] of phases.entries()) {
    const f = Number(p.fraction);
    if (p.fraction.trim() === '' || !(f >= 0 && f <= 1))
      return { problem: `Phase ${i + 1} needs a fraction from 0 to 1.` };
    if (!f) continue;
    const cfg = p.cfg.trim();
    if (!cfg) return { problem: `Phase ${i + 1} has no cfg-string.` };
    if (nested.has(cfg))
      return { problem: `Phase ${i + 1} can not itself have phases.` };
    const density = densities?.get(cfg);
    if (typeof density === 'string')
      return { problem: `Phase ${i + 1}: ${density}` };
  }
  const used = phases.filter((p) => Number(p.fraction) > 0);
  if (!used.length) return { problem: 'No phase has a fraction above 0.' };
  const sum = used.reduce((s, p) => s + Number(p.fraction), 0);
  if (Math.abs(sum - 1) > 1e-6)
    return {
      problem: `The fractions add up to ${Number(sum.toPrecision(9))}, not 1.`,
    };
  const after = (cfg: string) =>
    params.trim() ? `${cfg};${params.trim()}` : cfg;
  if (used.length === 1) return { cfg: after(used[0]?.cfg.trim() ?? '') };
  let fractions = used.map((p) => Number(p.fraction));
  if (densities) {
    const rho = used.map((p) => densities.get(p.cfg.trim()));
    if (rho.some((d) => typeof d !== 'number'))
      return { problem: 'Finding the densities of the phases...' };
    const volumes = fractions.map((m, i) => m / Number(rho[i]));
    fractions = scaledToOne(volumes);
  }
  const parts = used.map((p, i) => `${fractions[i]}*${p.cfg.trim()}`);
  return { cfg: after(`phases<${parts.join('&')}>`) };
}

const round = (x: number) => Number(x.toPrecision(6));

// Positive numbers adding up to total, rounded to 6 significant digits but
// the largest (the last of equals), which takes what the rounding of the
// others leaves (so that its share of the rounding is the smallest).
function withRemainder(values: number[], total: number): number[] {
  const largest = values.lastIndexOf(Math.max(...values));
  const rounded = values.map(round);
  const others = rounded.reduce((s, v, i) => (i === largest ? s : s + v), 0);
  rounded[largest] = Number((total - others).toPrecision(12));
  return rounded;
}

// Positive numbers scaled to add up to 1.
function scaledToOne(values: number[]): number[] {
  const sum = values.reduce((s, v) => s + v, 0);
  return withRemainder(
    values.map((v) => v / sum),
    1,
  );
}

// A phase as NCrystal writes it, "fraction*cfg" (also in the page address).
export const phaseText = (p: Phase) => `${p.fraction}*${p.cfg}`;

// The phases of a cfg-string (from its parts as written), and the
// parameters of the material as a whole, if it has phases.
export function editablePhases(
  t: CfgTokens,
): { phases: Phase[]; params: string } | undefined {
  if (!t.phases.length) return undefined;
  return {
    phases: t.phases.map((p) => ({
      cfg: cfgText({ dataName: p.dataName, params: p.params, phases: [] }),
      fraction: p.fraction,
    })),
    params: cfgText({ dataName: '', params: t.params, phases: [] }),
  };
}

// The cfg-string of one phase of a material of several phases, by its index.
export const phaseChoice = (cfg: string, phase: number) =>
  `${cfg};phasechoice=${phase}`;

// The cfg-strings of the phases used whose density is wanted (for fractions
// by mass) and not yet known.
export function densitiesWanted(
  phases: Phase[],
  known: { has: (cfg: string) => boolean },
  nested: ReadonlySet<string> = new Set(),
): string[] {
  return usedCfgs(phases).filter((c) => !nested.has(c) && !known.has(c));
}

// The cfg-strings of the phases used.
export const usedCfgs = (phases: Phase[]): string[] =>
  phases
    .filter((p) => Number(p.fraction) > 0)
    .map((p) => p.cfg.trim())
    .filter(Boolean);

// The fractions made to add up to 1: those not given (empty) share what the
// others leave (if they leave anything), and otherwise all are scaled.
// Those of 0 stay 0, and those which are no number stay as they are (to be
// pointed out).
export function fillFractions(phases: Phase[]): Phase[] {
  const given = (p: Phase) => Number(p.fraction) > 0;
  const sum = phases.filter(given).reduce((s, p) => s + Number(p.fraction), 0);
  const empty = (p: Phase) => p.fraction.trim() === '';
  const open = phases.filter(empty).length;
  if (open && sum < 1) {
    const shares = withRemainder(Array(open).fill((1 - sum) / open), 1 - sum);
    let k = 0;
    return phases.map((p) =>
      empty(p) ? { ...p, fraction: String(shares[k++]) } : p,
    );
  }
  if (!sum) return phases;
  const scaled = scaledToOne(
    phases.filter(given).map((p) => Number(p.fraction)),
  );
  let k = 0;
  return phases.map((p) => ({
    ...p,
    fraction: given(p)
      ? String(scaled[k++])
      : empty(p) || Number(p.fraction) === 0
        ? '0'
        : p.fraction,
  }));
}
