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

// How the values of a field are given colours (see Field in plot.ts): the
// levels at which the colour changes, and which values to label.

export interface ColourTick {
  value: number;
  label: string;
}

export interface ColourScale {
  // Increasing values. Those below the first get no colour, and those from
  // levels[i] up to the next level get colour number i of as many colours
  // as there are levels (so those from the last level on get the last).
  levels: number[];
  ticks: ColourTick[];
}

// Number of levels of the scales made here.
const nlevels = 256;

// Labels are kept apart by this share of the scale.
const tickGap = 0.06;

// The position of a value among the levels: -1 below the first, and
// otherwise from 0 (at the first) to 1 (from the last on).
export function colourPosition(
  levels: ArrayLike<number>,
  value: number,
): number {
  const last = levels.length - 1;
  if (!(value >= (levels[0] as number))) return -1;
  if (last === 0 || value >= (levels[last] as number)) return 1;
  // The last level which is not above the value, by bisection:
  let i = 0;
  let j = last;
  while (j - i > 1) {
    const mid = (i + j) >> 1;
    if ((levels[mid] as number) <= value) i = mid;
    else j = mid;
  }
  const from = levels[i] as number;
  return (i + (value - from) / ((levels[j] as number) - from)) / last;
}

const superscripts = '⁰¹²³⁴⁵⁶⁷⁸⁹';

// A power of ten, written as such.
export function powerOfTen(exponent: number): string {
  const digits = [...String(Math.abs(exponent))].map(
    (d) => superscripts[Number(d)],
  );
  return `10${exponent < 0 ? '⁻' : ''}${digits.join('')}`;
}

// Of the values offered (in decreasing order), those to label on a scale
// with the given levels: all within it which keep apart from each other.
function spacedTicks(levels: number[], offered: ColourTick[]): ColourTick[] {
  const ticks: ColourTick[] = [];
  let previous = Number.POSITIVE_INFINITY;
  for (const tick of offered) {
    const pos = colourPosition(levels, tick.value);
    if (pos < 0 || tick.value > (levels.at(-1) ?? 0)) continue;
    if (previous - pos < tickGap) continue;
    ticks.push(tick);
    previous = pos;
  }
  return ticks;
}

// The powers of ten within the levels, as values to label.
function decadeTicks(levels: number[]): ColourTick[] {
  const top = Math.floor(Math.log10(levels.at(-1) ?? 1) + 1e-9);
  const bottom = Math.ceil(Math.log10(levels[0] ?? 1) - 1e-9);
  const offered: ColourTick[] = [];
  for (let e = top; e >= bottom && offered.length < 1000; e--)
    offered.push({ value: 10 ** e, label: powerOfTen(e) });
  return spacedTicks(levels, offered);
}

// Marks the label at the top of the scale, if there are values beyond it.
function markTop(scale: ColourScale, largest: number): ColourScale {
  const top = scale.levels.at(-1) ?? 0;
  return {
    levels: scale.levels,
    ticks: scale.ticks.map((t) =>
      t.value >= top && largest > top ? { ...t, label: `≥ ${t.label}` } : t,
    ),
  };
}

// The values above zero, sorted.
function sortedPositive(values: ArrayLike<number>): Float64Array {
  return Float64Array.from(values)
    .filter((v) => v > 0)
    .sort();
}

// The value below which the given share of the sorted values lies.
function quantile(sorted: Float64Array, share: number): number {
  const i = Math.floor(share * sorted.length);
  return sorted[Math.min(i, sorted.length - 1)] ?? 1;
}

// A scale following the logarithm of the values, over the given number of
// powers of ten. It ends at the power of ten above most values (all but a
// hundredth of those above zero): a few values can be far larger than the
// rest.
export function logScale(
  values: ArrayLike<number>,
  decades: number,
): ColourScale {
  const sorted = sortedPositive(values);
  const top = Math.ceil(Math.log10(quantile(sorted, 0.99)));
  const levels = Array.from(
    { length: nlevels },
    (_, i) => 10 ** (top - decades * (1 - i / (nlevels - 1))),
  );
  // (exact powers of ten at both ends)
  levels[0] = 10 ** (top - decades);
  levels[nlevels - 1] = 10 ** top;
  const scale = { levels, ticks: decadeTicks(levels) };
  return markTop(scale, sorted.at(-1) ?? 0);
}

// A scale following the values themselves, from zero. It ends at the
// largest value, unless that is far above most values (more than four times
// the value which nine tenths of them are below): then at twice that value.
export function linearScale(values: ArrayLike<number>): ColourScale {
  const sorted = sortedPositive(values);
  const largest = sorted.at(-1) ?? 1;
  const most = quantile(sorted, 0.9);
  const top = largest > 4 * most ? 2 * most : largest;
  // Zero itself gets no colour:
  const levels = Array.from({ length: nlevels }, (_, i) =>
    i === 0 ? Number.MIN_VALUE : (top * i) / (nlevels - 1),
  );
  // Labels at round numbers: 1, 2 or 5 times a power of ten apart.
  const rough = top / 6;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = power * ([1, 2, 5].find((f) => f * power >= rough) ?? 10);
  const offered: ColourTick[] = [];
  for (let k = Math.floor(top / step + 1e-9); k >= 0; k--) {
    const value = k * step;
    offered.push({ value, label: String(Number(value.toPrecision(6))) });
  }
  // (the label of zero is at the bottom of the scale)
  const ticks = offered.map((t) =>
    t.value === 0 ? { ...t, value: Number.MIN_VALUE } : t,
  );
  return markTop({ levels, ticks: spacedTicks(levels, ticks) }, largest);
}

// A scale which gives each colour to the same number of values (those
// above zero): the levels are at equal steps in the rank of the values. It
// shows detail at all magnitudes, at the price of an uneven scale.
export function rankScale(values: ArrayLike<number>): ColourScale {
  const sorted = sortedPositive(values);
  const levels: number[] = [];
  for (let i = 0; i < nlevels; i++) {
    const level = quantile(sorted, i / nlevels);
    if (!(level <= (levels.at(-1) ?? 0))) levels.push(level);
  }
  return { levels, ticks: decadeTicks(levels) };
}
