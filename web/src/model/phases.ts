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
// "phases<0.7*A.ncmat&0.3*B.ncmat;temp=200K>", with the fraction of the
// volume which each phase takes up.

import { splitCfg } from './cfgparams';

export interface Phase {
  cfg: string;
  // As typed (a number, or empty while not given).
  fraction: string;
}

// The cfg-string of the phases, or what is wrong with them.
export function phasesCfg(
  phases: Phase[],
): { cfg: string } | { problem: string } {
  if (phases.length < 2) return { problem: 'At least two phases are needed.' };
  for (const [i, p] of phases.entries()) {
    const n = i + 1;
    const cfg = p.cfg.trim();
    if (!cfg) return { problem: `Phase ${n} has no cfg-string.` };
    if (/[<>&]/.test(cfg))
      return { problem: `Phase ${n} can not itself have phases.` };
    const f = Number(p.fraction);
    if (p.fraction.trim() === '' || !(f > 0 && f <= 1))
      return { problem: `Phase ${n} needs a fraction above 0 and at most 1.` };
  }
  const sum = phases.reduce((s, p) => s + Number(p.fraction), 0);
  if (Math.abs(sum - 1) > 1e-6)
    return {
      problem: `The fractions add up to ${Number(sum.toPrecision(6))}, not 1.`,
    };
  const parts = phases.map((p) => `${Number(p.fraction)}*${p.cfg.trim()}`);
  return { cfg: `phases<${parts.join('&')}>` };
}

// The phases of a cfg-string, if it has phases. Parameters after the
// phases, which apply to all of them, are given to each.
export function splitPhases(cfg: string): Phase[] | undefined {
  const [data = '', ...params] = splitCfg(cfg.trim());
  const inner = /^phases\s*<(.*)>$/s.exec(data.trim())?.[1];
  if (inner === undefined) return undefined;
  const after = params.map((p) => p.trim()).filter(Boolean);
  return inner.split('&').map((part) => {
    const star = part.indexOf('*');
    const own = part.slice(star + 1).trim();
    return {
      cfg: [own, ...after].join(';'),
      fraction: part.slice(0, star).trim(),
    };
  });
}

// The fractions made to add up to 1: those not given share what the others
// leave (if they leave anything), and otherwise all are scaled.
export function fillFractions(phases: Phase[]): Phase[] {
  const given = (p: Phase) => Number(p.fraction) > 0;
  const sum = phases.filter(given).reduce((s, p) => s + Number(p.fraction), 0);
  const open = phases.filter((p) => !given(p)).length;
  const round = (x: number) => String(Number(x.toPrecision(6)));
  if (open && sum < 1)
    return phases.map((p) =>
      given(p) ? p : { ...p, fraction: round((1 - sum) / open) },
    );
  if (!sum) return phases;
  // (the last takes what the rounding of the others leaves)
  const scaled = phases.map((p) =>
    given(p) ? Number(round(Number(p.fraction) / sum)) : 0,
  );
  let lastGiven = scaled.length - 1;
  while (lastGiven > 0 && !scaled[lastGiven]) lastGiven--;
  const others = scaled.reduce((s, f, i) => (i === lastGiven ? s : s + f), 0);
  return phases.map((p, i) => ({
    ...p,
    fraction: i === lastGiven ? round(1 - others) : String(scaled[i]),
  }));
}
