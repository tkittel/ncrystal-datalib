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

// Scatterings sampled by NCrystal at one neutron energy, shown as a kernel
// in (alpha, beta) and as distributions of the energy transfer and of the
// scattering angle.

import { colourScale, type KernelColours, kinematicCurve } from './kernelplot';
import type { Curve, PlotSpec } from './plot';
import { kBoltzmann } from './units';

// Scatterings of neutrons of one energy (meV), with the scattering cross
// section (barn per atom) at that energy. NCrystal sampled them for ekin, the
// same energy in eV exactly as given to it (elastic ones keep it).
export interface Sampled {
  energy: number;
  ekin: number;
  xs: number;
  ekinFinal: ArrayLike<number>;
  mu: ArrayLike<number>;
}

// Elastic scatterings keep the energy, so in a kernel they all fall on beta
// = 0: they can be left out (they still count in the cross section), or
// smeared over a few cells, which makes them easier to see.
export type ElasticShown = 'none' | 'shown' | 'smeared';

// Whether a scattering is elastic.
function isElastic(s: Sampled, i: number): boolean {
  return s.ekinFinal[i] === s.ekin;
}

// Size of the grid of sampled kernels (alpha by beta).
export const sampledGrid = [200, 160] as const;

export interface KernelGrid {
  alpha: Float64Array;
  beta: Float64Array;
  values: Float64Array;
}

type Range = [number, number];

// Whether (alpha, beta) is within the kinematic limit for neutrons of energy e
// (all in units of kT).
function reaches(e: number, alpha: number, beta: number): boolean {
  if (beta < -e) return false;
  const [r, rf] = [Math.sqrt(e), Math.sqrt(e + beta)];
  return (r - rf) ** 2 <= alpha && alpha <= (r + rf) ** 2;
}

// Spreads counts on a grid of na x nb cells with gaussians, of the given
// widths in cells along each axis. Of each cell's counts, none is lost to
// cells which are not valid (beyond the edges of what is possible).
function smear(
  counts: Float64Array,
  na: number,
  nb: number,
  [wa, wb]: [number, number],
  validA: (i: number) => boolean,
  validB: (j: number) => boolean,
): Float64Array {
  const along = (
    from: Float64Array,
    width: number,
    step: number,
    n: number,
    valid: (q: number) => boolean,
  ) => {
    const reach = Math.ceil(3 * width);
    const weights = Array.from({ length: 2 * reach + 1 }, (_, k) =>
      Math.exp(-0.5 * ((k - reach) / width) ** 2),
    );
    const to = new Float64Array(from.length);
    from.forEach((v, at) => {
      if (!v) return;
      const pos = Math.floor(at / step) % n;
      const on = (k: number) => {
        const q = pos + k - reach;
        return q >= 0 && q < n && valid(q);
      };
      const total = weights.reduce((sum, w, k) => (on(k) ? sum + w : sum), 0);
      if (!total) return;
      weights.forEach((w, k) => {
        if (!on(k)) return;
        const t = at + (k - reach) * step;
        to[t] = (to[t] ?? 0) + (v * w) / total;
      });
    });
    return to;
  };
  return along(along(counts, wa, 1, na, validA), wb, na, nb, validB);
}

// The width of the smeared elastic scattering, in cells of the grid of the
// whole kernel (the same whatever part of it is shown).
const smearWidth = 0.7;

// The least number of scatterings behind each value of a sampled kernel,
// and how many cells to each side may be pooled to get them.
const pooledCounts = 25;
const pooledReach = 6;

// The kernel in each cell within the kinematic limit, with the counts of each
// cell spread over the square of cells around it, as small as holds enough
// counts: single cells would show the noise of a few counts where the kernel
// is small (one count where a tenth is expected gives ten times the true
// value, none gives zero). Elastic counts lie on a line, so they are not
// pooled. Each reached cell expects perS counts per unit of sigma_b S.
function pooled(
  counts: Float64Array,
  elastic: ArrayLike<number>,
  reached: Uint8Array,
  perS: number,
  na: number,
): Float64Array {
  const nb = counts.length / na;
  // Sums over the cells below and left of each corner:
  const sums = (v: ArrayLike<number>) => {
    const s = new Float64Array((na + 1) * (nb + 1));
    for (let j = 0; j < nb; j++)
      for (let i = 0; i < na; i++)
        s[(j + 1) * (na + 1) + i + 1] =
          (v[j * na + i] ?? 0) +
          (s[j * (na + 1) + i + 1] ?? 0) +
          (s[(j + 1) * (na + 1) + i] ?? 0) -
          (s[j * (na + 1) + i] ?? 0);
    return s;
  };
  const [sc, sr] = [sums(counts), sums(reached)];
  const within = (s: Float64Array, i: number, j: number, r: number) => {
    const [i0, i1] = [Math.max(0, i - r), Math.min(na, i + r + 1)];
    const [j0, j1] = [Math.max(0, j - r), Math.min(nb, j + r + 1)];
    return (
      (s[j1 * (na + 1) + i1] ?? 0) -
      (s[j0 * (na + 1) + i1] ?? 0) -
      (s[j1 * (na + 1) + i0] ?? 0) +
      (s[j0 * (na + 1) + i0] ?? 0)
    );
  };
  // (each cell spreads its counts over its square, so that none is counted
  // twice)
  const values = new Float64Array(counts.length);
  for (let at = 0; at < values.length; at++)
    if (reached[at]) values[at] = (elastic[at] ?? 0) / perS;
  for (let j = 0; j < nb; j++)
    for (let i = 0; i < na; i++) {
      const c = counts[j * na + i] ?? 0;
      if (!c) continue;
      let r = 0;
      while (r < pooledReach && within(sc, i, j, r) < pooledCounts) r++;
      const share = c / (within(sr, i, j, r) * perS);
      for (let jj = Math.max(0, j - r); jj < Math.min(nb, j + r + 1); jj++)
        for (let ii = Math.max(0, i - r); ii < Math.min(na, i + r + 1); ii++)
          if (reached[jj * na + ii])
            values[jj * na + ii] = (values[jj * na + ii] ?? 0) + share;
    }
  return values;
}

// The kernel as estimated from sampled scatterings, for a material at the
// given temperature (K), on a grid of na x nb cells: of the part within the kinematic limit, or
// of any other part (regrid), for more detail where a plot is zoomed into.
// The scatterings fall in (alpha, beta) with density p = kT sigma_b S / (4 E
// sigma), so a cell expects N p da db = sigma_b S / w of N scatterings, with
// w = 4 (E/kT) sigma / (N da db) (sigma_b S summed over the kinds of atoms,
// in barn per atom).
export function sampledKernel(
  s: Sampled,
  temperature: number,
  elastic: ElasticShown = 'shown',
  grid: readonly [number, number] = sampledGrid,
): KernelGrid & { regrid: (alpha: Range, beta: Range) => KernelGrid } {
  const kT = 1000 * kBoltzmann * temperature;
  const e = s.energy / kT;
  const n = s.mu.length;
  const a = new Float64Array(n);
  const b = new Float64Array(n);
  let bmax = 0;
  for (let i = 0; i < n; i++) {
    const ef = (s.ekinFinal[i] ?? 0) / (kT / 1000);
    a[i] = e + ef - 2 * Math.sqrt(e * ef) * (s.mu[i] ?? 0);
    b[i] = ef - e;
    bmax = Math.max(bmax, b[i] ?? 0);
  }
  // (the whole kernel: all within the kinematic limit)
  const amax = (Math.sqrt(e) + Math.sqrt(e + bmax)) ** 2 || 1;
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
    // (when smeared, on a grid with margins, from which scatterings just
    // outside are smeared in)
    const smeared = elastic === 'smeared';
    const [wa, wb] = [
      (smearWidth * amax) / na / da,
      (smearWidth * (bmax + e)) / nb / db,
    ];
    const [ma, mb] = smeared ? [Math.ceil(3 * wa), Math.ceil(3 * wb)] : [0, 0];
    const [pa, pb] = [na + 2 * ma, nb + 2 * mb];
    const elasticCounts = new Float64Array(pa * pb);
    const reached = new Uint8Array(na * nb);
    if (!(e > 0 && s.xs > 0 && n)) return { alpha, beta, values: counts };
    for (let i = 0; i < n; i++) {
      const el = isElastic(s, i);
      if (el && elastic === 'none') continue;
      const ia = Math.floor(((a[i] ?? 0) - a0) / da);
      const bi = b[i] ?? 0;
      // (the highest value is on the upper edge)
      const jb = bi === b1 ? nb - 1 : Math.floor((bi - b0) / db);
      if (el) {
        const [ie, je] = [ia + ma, jb + mb];
        if (ie >= 0 && ie < pa && je >= 0 && je < pb)
          elasticCounts[je * pa + ie] = (elasticCounts[je * pa + ie] ?? 0) + 1;
      } else if (ia >= 0 && ia < na && jb >= 0 && jb < nb)
        counts[jb * na + ia] = (counts[jb * na + ia] ?? 0) + 1;
    }
    const spread = smeared
      ? smear(
          elasticCounts,
          pa,
          pb,
          [wa, wb],
          (i) => a0 + (i - ma + 0.5) * da > 0,
          (j) => b0 + (j - mb + 0.5) * db > -e,
        )
      : elasticCounts;
    const shown = new Float64Array(na * nb);
    for (let j = 0; j < nb; j++)
      for (let i = 0; i < na; i++)
        shown[j * na + i] = spread[(j + mb) * pa + i + ma] ?? 0;
    // (a cell is reached by its centre, or as it has counts, which are never
    // to be lost)
    for (let j = 0; j < nb; j++)
      for (let i = 0; i < na; i++) {
        const at = j * na + i;
        reached[at] =
          counts[at] || shown[at] || reaches(e, alpha[i] ?? 0, beta[j] ?? 0)
            ? 1
            : 0;
      }
    const perS = (n * da * db) / (4 * e * s.xs);
    return {
      alpha,
      beta,
      values: pooled(counts, shown, reached, perS, na),
    };
  };
  return { ...regrid([0, amax], [-e, bmax]), regrid };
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
// first of its main part, with the kinematic limit.
export function sampledPlot(
  s: Sampled,
  temperature: number,
  elastic: ElasticShown,
  title: string,
  colours: KernelColours,
): PlotSpec {
  const all = sampledKernel(s, temperature, elastic);
  const [alphaRange, betaRange] = mainPart(all);
  const { alpha, beta, values } = all.regrid(alphaRange, betaRange);
  const kT = 1000 * kBoltzmann * temperature;
  // (the curve goes on beyond the part shown at first)
  const da = (all.alpha[1] ?? 1) - (all.alpha[0] ?? 0);
  const db = (all.beta[1] ?? 1) - (all.beta[0] ?? 0);
  const curve = kinematicCurve(s.energy / kT, {
    alphaMax: (all.alpha.at(-1) ?? 1) + da / 2,
    betaMin: (all.beta[0] ?? -1) - db / 2,
    betaMax: (all.beta.at(-1) ?? 1) + db / 2,
  });
  return {
    title,
    x: { label: 'α', scale: 'linear', range: alphaRange },
    y: { label: 'β', scale: 'linear', range: betaRange },
    curves: [
      {
        label: 'Kinematic limit',
        x: curve.alpha,
        y: curve.beta,
        style: 'line',
      },
    ],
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

// Number of bins of the distributions.
export const spectrumBins = 200;

// A histogram of the given values as a cross section per unit of them: the
// share of the scatterings in each bin, times sigma, over the width of the
// bin. Only the values for which keep is true are counted (out of all n).
function histogram(
  values: (i: number) => number,
  keep: (i: number) => boolean,
  n: number,
  xs: number,
  [x0, x1]: Range,
  label: string,
): Curve {
  const width = (x1 - x0) / spectrumBins || 1;
  const counts = new Float64Array(spectrumBins);
  for (let i = 0; i < n; i++) {
    if (!keep(i)) continue;
    const v = values(i);
    // (the highest value is on the upper edge)
    const k = v === x1 ? spectrumBins - 1 : Math.floor((v - x0) / width);
    if (k >= 0 && k < spectrumBins) counts[k] = (counts[k] ?? 0) + 1;
  }
  const y = Array.from(counts, (c) => (xs * c) / (n * width));
  // (steps: each value holds up to the next edge)
  return {
    label,
    x: Array.from({ length: spectrumBins + 1 }, (_, k) => x0 + k * width),
    y: [...y, y.at(-1) ?? 0],
    style: 'steps',
  };
}

// The range of all but a small share of the values at each end, and zero.
function mainRange(values: Float64Array): Range {
  // (numeric sort of a typed array: fast also for 10⁷ values)
  const sorted = values.slice().sort();
  const at = (q: number) =>
    sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? 0;
  const [lo, hi] = [Math.min(0, at(5e-4)), Math.max(0, at(1 - 5e-4))];
  return hi > lo ? [lo, hi] : [lo - 1, hi + 1];
}

// The distributions of the energy transfer (meV) and of the cosine of the
// scattering angle of sampled scatterings, as cross sections per unit of them.
export function sampledSpectra(
  s: Sampled,
  withElastic: boolean,
): { energy: PlotSpec; angle: PlotSpec } {
  const n = s.mu.length;
  const keep = (i: number) => withElastic || !isElastic(s, i);
  const de = (i: number) => 1000 * (s.ekinFinal[i] ?? 0) - s.energy;
  const kept = new Float64Array(n);
  let m = 0;
  for (let i = 0; i < n; i++) if (keep(i)) kept[m++] = de(i);
  const deRange = mainRange(kept.subarray(0, m));
  return {
    energy: {
      title: 'Energy transfer',
      x: { label: 'E′ − E (meV)', scale: 'linear', range: deRange },
      y: { label: 'dσ/dE′ (barn/meV)', scale: 'log' },
      curves: [
        histogram(de, keep, n, s.xs, deRange, `${s.energy} meV neutrons`),
      ],
    },
    angle: {
      title: 'Scattering angle',
      x: { label: 'cos θ', scale: 'linear', range: [-1, 1] },
      y: { label: 'dσ/dcos θ (barn)', scale: 'linear' },
      curves: [
        histogram(
          (i) => s.mu[i] ?? 0,
          keep,
          n,
          s.xs,
          [-1, 1],
          `${s.energy} meV neutrons`,
        ),
      ],
    },
  };
}
