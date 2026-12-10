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

// Plots of scattering kernels, S(alpha,beta), with the parts of them which
// neutrons of given energies can reach.

import type { Kernel, MaterialInfo } from '../engine/api';
import {
  type ColourScale,
  linearScale,
  logScale,
  rankScale,
} from './colourscale';
import type { Curve, PlotSpec } from './plot';
import { kBoltzmann, neutronMass } from './units';

// The ways to give colours to the values of a kernel, with what they show
// best.
export const kernelColours = [
  {
    id: 'log3',
    label: 'logarithmic, 3 powers of ten',
    note:
      'Each power of ten gets the same share of the colours. Shows where the' +
      ' kernel is largest, such as the sharp lines of excitations.',
  },
  {
    id: 'log10',
    label: 'logarithmic, 10 powers of ten',
    note: 'Each power of ten gets the same share of the colours.',
  },
  {
    id: 'log30',
    label: 'logarithmic, 30 powers of ten',
    note: 'Also shows the faint outskirts of the kernel.',
  },
  {
    id: 'linear',
    label: 'linear',
    note: 'Shows only the largest values, in proportion to each other.',
  },
  {
    id: 'rank',
    label: 'spread over the table',
    note:
      'Each colour is given to equally many points of the table, from the' +
      ' smallest values to the largest. This shows detail at all magnitudes,' +
      ' but steps in colour are not steps of equal size in value.',
  },
] as const;
export type KernelColours = (typeof kernelColours)[number]['id'];

function colourScale(
  sab: ArrayLike<number>,
  colours: KernelColours,
): ColourScale {
  switch (colours) {
    case 'rank':
      return rankScale(sab);
    case 'log3':
      return logScale(sab, 3);
    case 'log10':
      return logScale(sab, 10);
    case 'log30':
      return logScale(sab, 30);
    case 'linear':
      return linearScale(sab);
  }
}

// The entries in the dynamics of a material which have a kernel, by their
// positions there.
export function kernelEntries(
  info: MaterialInfo,
): { index: number; label: string }[] {
  return info.dynamics.flatMap(({ label, dynamics }, index) =>
    ['vdos', 'vdosdebye', 'scatknl'].includes(dynamics.model)
      ? { index, label }
      : [],
  );
}

// The numbers in a text, where they are separated by commas or spaces:
// those which can be neutron energies, and only the first few.
export function parseEnergies(text: string): number[] {
  return text
    .split(/[\s,;]+/)
    .filter(Boolean)
    .map(Number)
    .filter((e) => Number.isFinite(e) && e > 0)
    .slice(0, 8);
}

// The edge of what a neutron can reach in a kernel: alpha and beta along
// it, for a neutron energy of e (in units of kT). It runs from the largest
// beta at backward scattering, by the lowest beta there is (-e, where the
// neutron gives up all of its energy), to the largest beta at forward
// scattering. Points beyond the given limits of the kernel are left out
// (as NaN).
export function kinematicCurve(
  e: number,
  limits: { alphaMax: number; betaMin: number; betaMax: number },
  npoints = 4000,
): { alpha: number[]; beta: number[] } {
  // With t the square root of the final energy, taken as negative for
  // backward scattering: alpha = (t - sqrt(e))^2 and beta = t^2 - e.
  const root = Math.sqrt(e);
  const tmax = Math.sqrt(Math.max(0, e + limits.betaMax));
  const alpha: number[] = [];
  const beta: number[] = [];
  for (let i = 0; i < npoints; i++) {
    const t = tmax * ((2 * i) / (npoints - 1) - 1);
    const a = (t - root) ** 2;
    const b = t * t - e;
    const inside = a <= limits.alphaMax && b >= limits.betaMin;
    alpha.push(inside ? a : Number.NaN);
    beta.push(inside ? b : Number.NaN);
  }
  return { alpha, beta };
}

// Neutron energies (meV) of which the reach is shown at first, for a kernel
// at the given temperature (K): the usual ones, but lower ones for cold
// materials, as the usual ones reach far beyond where their kernels have
// their features.
export function defaultEnergies(temperature: number): number[] {
  if (temperature >= 50) return [1, 25.3, 200, 1000];
  // Rounded multiples of kT:
  const kT = 1000 * kBoltzmann * temperature;
  return [1, 4, 10, 40].map((f) => Number((f * kT).toPrecision(1)));
}

export interface KernelPlotOptions {
  // Neutron energies (meV) to show the reach of.
  energies: number[];
  // Whether alpha is on a logarithmic axis.
  logAlpha: boolean;
  colours: KernelColours;
  // Whether to show the whole table, or only the part with colour which
  // neutrons of the highest of the energies can reach (if any are given).
  whole: boolean;
}

interface KernelPart {
  alphaMax: number;
  betaMin: number;
  betaMax: number;
}

// The part of a kernel which neutrons of energy e (in units of kT) can
// reach, within the limits of the kernel (undefined if none).
function reachPart(e: number, limits: KernelPart): KernelPart | undefined {
  const curve = kinematicCurve(e, limits);
  const alpha = curve.alpha.filter((a) => !Number.isNaN(a));
  const beta = curve.beta.filter((b) => !Number.isNaN(b));
  if (!alpha.length) return undefined;
  return {
    alphaMax: Math.max(...alpha),
    betaMin: Math.max(limits.betaMin, -e),
    betaMax: Math.max(...beta),
  };
}

// The plot of a kernel of a kind of atom with the given mass (u).
export function kernelPlot(
  kernel: Kernel,
  atom: { label: string; mass: number },
  title: string,
  options: KernelPlotOptions,
): PlotSpec {
  const { alpha, beta } = kernel;
  const kT = kBoltzmann * kernel.temperature;
  const limits = {
    alphaMax: alpha.at(-1) ?? 1,
    betaMin: beta[0] ?? -1,
    betaMax: beta.at(-1) ?? 1,
  };
  const highest = Math.max(0, ...options.energies);
  const shown =
    (!options.whole && highest > 0
      ? reachPart(highest / (1000 * kT), limits)
      : undefined) ?? limits;
  // (fitted to what is shown, as the rest can be very different)
  const scale = colourScale(valuesWithin(kernel, shown), options.colours);
  const { alphaMax, betaMin, betaMax } = options.whole
    ? shown
    : coloured(kernel, shown, scale.levels[0] ?? 0);
  // A logarithmic axis starts at the lowest alpha above zero:
  const alphaMin = options.logAlpha ? (alpha.find((a) => a > 0) ?? 1) : 0;
  // Scattering on a free atom at rest gives beta = -alpha/A, with A the
  // mass of the atom in units of the neutron mass:
  const massRatio = atom.mass / neutronMass;
  const n = 200;
  const recoil = Array.from({ length: n + 1 }, (_, i) =>
    options.logAlpha
      ? alphaMin * (limits.alphaMax / alphaMin) ** (i / n)
      : (limits.alphaMax * i) / n,
  ).filter((a) => -a / massRatio >= limits.betaMin);
  const curves: Curve[] = [
    {
      label: 'Free atom at rest',
      x: recoil,
      y: recoil.map((a) => -a / massRatio),
      style: 'dashes',
      colour: 'ink',
    },
  ];
  for (const energy of options.energies) {
    const curve = kinematicCurve(energy / (1000 * kT), limits);
    curves.push({
      label: `${energy} meV`,
      x: curve.alpha,
      y: curve.beta,
      style: 'line',
    });
  }
  return {
    title,
    x: {
      label: 'α',
      scale: options.logAlpha ? 'log' : 'linear',
      range: [alphaMin, alphaMax],
    },
    y: { label: 'β', scale: 'linear', range: [betaMin, betaMax] },
    curves,
    field: {
      label: 'S(α,β)',
      x: alpha,
      y: beta,
      values: kernel.sab,
      scale,
    },
    legend: 'below',
  };
}

// The part of the given one where the kernel has values from the given one
// on, with a margin of a point of the table (the part itself if none).
function coloured(
  kernel: Kernel,
  part: KernelPart,
  lowest: number,
): KernelPart {
  const { alpha, beta, sab } = kernel;
  let [i1, j0, j1] = [-1, beta.length, -1];
  beta.forEach((b, j) => {
    if (b < part.betaMin || b > part.betaMax) return;
    alpha.forEach((a, i) => {
      if (a > part.alphaMax || !((sab[j * alpha.length + i] ?? 0) >= lowest))
        return;
      i1 = Math.max(i1, i);
      j0 = Math.min(j0, j);
      j1 = Math.max(j1, j);
    });
  });
  if (i1 < 0) return part;
  return {
    alphaMax: Math.min(part.alphaMax, alpha[i1 + 1] ?? part.alphaMax),
    betaMin: Math.max(part.betaMin, beta[j0 - 1] ?? part.betaMin),
    betaMax: Math.min(part.betaMax, beta[j1 + 1] ?? part.betaMax),
  };
}

// The values of a kernel at the points of its table within the given part.
function valuesWithin(kernel: Kernel, part: KernelPart): number[] {
  const { alpha, beta, sab } = kernel;
  const values: number[] = [];
  beta.forEach((b, j) => {
    if (b < part.betaMin || b > part.betaMax) return;
    alpha.forEach((a, i) => {
      if (a <= part.alphaMax) values.push(sab[j * alpha.length + i] ?? 0);
    });
  });
  return values;
}

// Scatterings sampled by NCrystal, of neutrons of one energy (meV), with the
// scattering cross section (barn per atom) at that energy. NCrystal samples
// them for an energy in eV of energy / 1000.
export interface SampledEnergy {
  energy: number;
  xs: number;
  ekinFinal: ArrayLike<number>;
  mu: ArrayLike<number>;
}

// Whether neutrons of energy e can reach (alpha, beta) (all in units of kT).
function reaches(e: number, alpha: number, beta: number): boolean {
  if (beta < -e) return false;
  const [r, rf] = [Math.sqrt(e), Math.sqrt(e + beta)];
  return (r - rf) ** 2 <= alpha && alpha <= (r + rf) ** 2;
}

// The kernel as estimated from sampled scatterings, for a material at the
// given temperature (K), on a grid of na x nb bins: of the part which the
// highest energy reaches, or of any other part (regrid), for more detail
// where a plot is zoomed into. At a neutron energy E, the scatterings fall
// in (alpha, beta) with density p = kT sigma_b S / (4 E sigma), so a bin
// expects N p da db = sigma_b S / w of N scatterings, with w = 4 (E/kT)
// sigma / (N da db) (sigma_b S summed over the kinds of atoms, in barn per
// atom). Where several energies reach a bin, their counts are added up and
// divided by the sum of their 1/w: this weighs each by how many scatterings
// it puts there, so that the result does not change at the edges of their
// reach (as a plain mean of estimates does, where one energy has far fewer
// counts). Elastic scatterings keep the energy, so they all fall on beta =
// 0; they can be left out (they still count in N), or smeared over a few
// bins, which makes them easier to see.
export type ElasticShown = 'none' | 'shown' | 'smeared';

// Size of the grid of sampled kernels (alpha by beta).
export const sampledGrid = [200, 160] as const;

export interface KernelGrid {
  alpha: Float64Array;
  beta: Float64Array;
  values: Float64Array;
}

type Range = [number, number];

// Spreads counts on a grid of na x nb bins over a few bins around each.
function smear(counts: Float64Array, na: number, nb: number): Float64Array {
  // (just enough to be seen)
  const width = 0.7;
  const reach = 2;
  const weights = Array.from({ length: 2 * reach + 1 }, (_, k) =>
    Math.exp(-0.5 * ((k - reach) / width) ** 2),
  );
  const total = weights.reduce((x, y) => x + y);
  const along = (from: Float64Array, step: number, n: number) => {
    const to = new Float64Array(from.length);
    from.forEach((v, at) => {
      if (!v) return;
      const pos = Math.floor(at / step) % n;
      weights.forEach((w, k) => {
        const q = pos + k - reach;
        if (q >= 0 && q < n) {
          const t = at + (k - reach) * step;
          to[t] = (to[t] ?? 0) + (v * w) / total;
        }
      });
    });
    return to;
  };
  return along(along(counts, 1, na), na, nb);
}

export function sampledKernel(
  samples: SampledEnergy[],
  temperature: number,
  elastic: ElasticShown = 'shown',
  grid: readonly [number, number] = sampledGrid,
): KernelGrid & { regrid: (alpha: Range, beta: Range) => KernelGrid } {
  const kT = 1000 * kBoltzmann * temperature;
  const es = samples.map((s) => s.energy / kT);
  const emax = Math.max(0, ...es);
  let bmax = 0;
  const points = samples.map((s, k) => {
    const e = es[k] ?? 0;
    const n = s.mu.length;
    const a = new Float64Array(n);
    const b = new Float64Array(n);
    const kept = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      kept[i] = s.ekinFinal[i] === s.energy / 1000 ? 1 : 0;
      const ef = (s.ekinFinal[i] ?? 0) / (kT / 1000);
      a[i] = e + ef - 2 * Math.sqrt(e * ef) * (s.mu[i] ?? 0);
      b[i] = ef - e;
      bmax = Math.max(bmax, b[i] ?? 0);
    }
    return { a, b, kept };
  });
  const regrid = ([a0, a1]: Range, [b0, b1]: Range): KernelGrid => {
    const [na, nb] = grid;
    const [da, db] = [(a1 - a0) / na || 1, (b1 - b0) / nb || 1];
    const alpha = Float64Array.from(
      { length: na },
      (_, i) => a0 + (i + 0.5) * da,
    );
    const beta = Float64Array.from(
      { length: nb },
      (_, j) => b0 + (j + 0.5) * db,
    );
    const counts = new Float64Array(na * nb);
    const expected = new Float64Array(na * nb);
    samples.forEach((s, k) => {
      const e = es[k] ?? 0;
      const { a, b, kept } = points[k] ?? {
        a: [],
        b: [],
        kept: new Uint8Array(),
      };
      if (!(e > 0 && s.xs > 0 && a.length)) return;
      const hist = new Float64Array(na * nb);
      const elasticHist = new Float64Array(na * nb);
      for (let i = 0; i < a.length; i++) {
        if (kept[i] && elastic === 'none') continue;
        const ia = Math.floor(((a[i] ?? 0) - a0) / da);
        const bi = b[i] ?? 0;
        // (the highest value is on the upper edge)
        const jb = bi === b1 ? nb - 1 : Math.floor((bi - b0) / db);
        if (ia >= 0 && ia < na && jb >= 0 && jb < nb) {
          const into = kept[i] && elastic === 'smeared' ? elasticHist : hist;
          const at = jb * na + ia;
          into[at] = (into[at] ?? 0) + 1;
        }
      }
      const spread = elastic === 'smeared' ? smear(elasticHist, na, nb) : [];
      const perS = (a.length * da * db) / (4 * e * s.xs);
      for (let j = 0; j < nb; j++)
        for (let i = 0; i < na; i++)
          if (reaches(e, alpha[i] ?? 0, beta[j] ?? 0)) {
            const at = j * na + i;
            counts[at] =
              (counts[at] ?? 0) + (hist[at] ?? 0) + (spread[at] ?? 0);
            expected[at] = (expected[at] ?? 0) + perS;
          }
    });
    const values = counts.map((c, i) =>
      expected[i] ? c / (expected[i] ?? 1) : 0,
    );
    return { alpha, beta, values };
  };
  const amax = (Math.sqrt(emax) + Math.sqrt(emax + bmax)) ** 2 || 1;
  return { ...regrid([0, amax], [-emax, bmax]), regrid };
}

// The part of a grid which holds all but a small share of the sum of its
// values (the rest being sparse tails of the sampling), from alpha = 0,
// with a bin to spare on each side.
function mainPart({ alpha, beta, values }: KernelGrid): [Range, Range] {
  const [na, nb] = [alpha.length, beta.length];
  const byAlpha = new Float64Array(na);
  const byBeta = new Float64Array(nb);
  values.forEach((v, at) => {
    byAlpha[at % na] = (byAlpha[at % na] ?? 0) + v;
    byBeta[Math.floor(at / na)] = (byBeta[Math.floor(at / na)] ?? 0) + v;
  });
  const total = byAlpha.reduce((x, y) => x + y, 0);
  const da = (alpha[1] ?? 1) - (alpha[0] ?? 0);
  const db = (beta[1] ?? 1) - (beta[0] ?? 0);
  const full: [Range, Range] = [
    [0, (alpha.at(-1) ?? 1) + da / 2],
    [(beta[0] ?? -1) - db / 2, (beta.at(-1) ?? 1) + db / 2],
  ];
  if (!(total > 0)) return full;
  const left = 1e-3 * total;
  // The first index from which the sum reaches the share:
  const upTo = (sums: Float64Array, share: number) => {
    let sum = 0;
    for (const [i, v] of sums.entries()) {
      sum += v;
      if (sum > share) return i;
    }
    return sums.length - 1;
  };
  const reversed = (sums: Float64Array) => sums.slice().reverse();
  const ia = na - 1 - upTo(reversed(byAlpha), left / 2);
  const jb0 = upTo(byBeta, left / 4);
  const jb1 = nb - 1 - upTo(reversed(byBeta), left / 4);
  return [
    [0, Math.min(full[0][1], (alpha[ia] ?? 0) + 1.5 * da)],
    [
      Math.max(full[1][0], (beta[jb0] ?? 0) - 1.5 * db),
      Math.min(full[1][1], (beta[jb1] ?? 0) + 1.5 * db),
    ],
  ];
}

// The plot of a kernel estimated from sampled scatterings (see above), at
// first of its main part.
export function sampledPlot(
  samples: SampledEnergy[],
  temperature: number,
  elastic: ElasticShown,
  title: string,
  colours: KernelColours,
): PlotSpec {
  const all = sampledKernel(samples, temperature, elastic);
  const [alphaRange, betaRange] = mainPart(all);
  const { alpha, beta, values } = all.regrid(alphaRange, betaRange);
  const kT = 1000 * kBoltzmann * temperature;
  // (the curves go on beyond the part shown at first)
  const da = (all.alpha[1] ?? 1) - (all.alpha[0] ?? 0);
  const db = (all.beta[1] ?? 1) - (all.beta[0] ?? 0);
  const limits = {
    alphaMax: (all.alpha.at(-1) ?? 1) + da / 2,
    betaMin: (all.beta[0] ?? -1) - db / 2,
    betaMax: (all.beta.at(-1) ?? 1) + db / 2,
  };
  const curves: Curve[] = samples.map((s) => {
    const curve = kinematicCurve(s.energy / kT, limits);
    return {
      label: `${s.energy} meV`,
      x: curve.alpha,
      y: curve.beta,
      style: 'line',
    };
  });
  return {
    title,
    x: { label: 'α', scale: 'linear', range: alphaRange },
    y: { label: 'β', scale: 'linear', range: betaRange },
    curves,
    field: {
      label: 'σ S(α,β) (barn)',
      x: alpha,
      y: beta,
      values,
      scale: colourScale(values, colours),
      regrid: (x, y) => {
        const { alpha, beta, values } = all.regrid(x, y);
        return { x: alpha, y: beta, values };
      },
    },
    legend: 'below',
  };
}
