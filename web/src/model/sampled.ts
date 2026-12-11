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
import { kBoltzmann, wl2ekin } from './units';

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
  x: Float64Array;
  y: Float64Array;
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

// The axes of a kernel: alpha and beta (which need the temperature of the
// material), or momentum transfer q (1/Aa) and energy transfer hbar omega
// (meV, lost by the neutron).
export type KernelAxes =
  | { kind: 'alphabeta'; temperature: number }
  | { kind: 'qomega' };

// hbar^2 / 2 m of the neutron (meV Aa^2): E = C k^2.
const hbarSqOver2m = (1000 * wl2ekin(1)) / (4 * Math.PI ** 2);

// The coordinates of the scatterings in a kernel, and what goes with them:
// the range of the whole kernel, the kinematic limit, the edges of what is
// possible (for smearing), and the factor turning the density of the
// scatterings (per unit of both coordinates) into the value shown.
interface Coords {
  x: Float64Array;
  y: Float64Array;
  whole: [Range, Range];
  reaches: (x: number, y: number) => boolean;
  possibleX: (x: number) => boolean;
  possibleY: (y: number) => boolean;
  value: (x: number) => number;
}

function coords(s: Sampled, axes: KernelAxes): Coords {
  const n = s.mu.length;
  const x = new Float64Array(n);
  const y = new Float64Array(n);
  if (axes.kind === 'alphabeta') {
    // The scatterings fall in (alpha, beta) with density
    // kT sigma_b S / (4 E sigma) (sigma_b S summed over the kinds of atoms,
    // in barn per atom).
    const kT = 1000 * kBoltzmann * axes.temperature;
    const e = s.energy / kT;
    let bmax = 0;
    for (let i = 0; i < n; i++) {
      const ef = (s.ekinFinal[i] ?? 0) / (kT / 1000);
      x[i] = e + ef - 2 * Math.sqrt(e * ef) * (s.mu[i] ?? 0);
      y[i] = ef - e;
      bmax = Math.max(bmax, y[i] ?? 0);
    }
    const amax = (Math.sqrt(e) + Math.sqrt(e + bmax)) ** 2 || 1;
    return {
      x,
      y,
      whole: [
        [0, amax],
        [-e, bmax],
      ],
      reaches: (a, b) => reaches(e, a, b),
      possibleX: (a) => a > 0,
      possibleY: (b) => b > -e,
      value: () => 4 * e * s.xs,
    };
  }
  // In (q, hbar omega), the density is hbar^2 q sigma_b S(q,omega) /
  // (4 m E sigma), whatever the temperature.
  const E = s.energy;
  const ki = Math.sqrt(E / hbarSqOver2m);
  let efmax = E;
  for (let i = 0; i < n; i++) {
    const ef = 1000 * (s.ekinFinal[i] ?? 0);
    x[i] = Math.sqrt(
      Math.max(
        0,
        (E + ef - 2 * Math.sqrt(E * ef) * (s.mu[i] ?? 0)) / hbarSqOver2m,
      ),
    );
    y[i] = E - ef;
    efmax = Math.max(efmax, ef);
  }
  const qmax = ki + Math.sqrt(efmax / hbarSqOver2m);
  return {
    x,
    y,
    whole: [
      [0, qmax],
      [E - efmax, E],
    ],
    reaches: (q, w) => {
      if (w > E) return false;
      const kf = Math.sqrt((E - w) / hbarSqOver2m);
      return Math.abs(ki - kf) <= q && q <= ki + kf;
    },
    possibleX: (q) => q > 0,
    possibleY: (w) => w < E,
    value: (q) => (2 * E * s.xs) / (hbarSqOver2m * q),
  };
}

// The kernel as estimated from sampled scatterings, on a grid of nx x ny
// cells: of the whole of it, or of any other part (regrid), for more detail
// where a plot is zoomed into. A cell's value is the density of the
// scatterings in it times the factor of the axes (see coords).
export function sampledKernel(
  s: Sampled,
  axes: KernelAxes,
  elastic: ElasticShown = 'shown',
  grid: readonly [number, number] = sampledGrid,
): KernelGrid & { regrid: (x: Range, y: Range) => KernelGrid } {
  const n = s.mu.length;
  const c = coords(s, axes);
  const [[wx0, wx1], [wy0, wy1]] = c.whole;
  const regrid = ([x0, x1]: Range, [y0, y1]: Range): KernelGrid => {
    const [nx, ny] = grid;
    const [dx, dy] = [(x1 - x0) / nx || 1, (y1 - y0) / ny || 1];
    const x = Float64Array.from({ length: nx }, (_, i) => x0 + (i + 0.5) * dx);
    const y = Float64Array.from({ length: ny }, (_, j) => y0 + (j + 0.5) * dy);
    const counts = new Float64Array(nx * ny);
    if (!(s.energy > 0 && s.xs > 0 && n)) return { x, y, values: counts };
    // (when smeared, on a grid with margins, from which scatterings just
    // outside are smeared in)
    const smeared = elastic === 'smeared';
    const [wx, wy] = [
      (smearWidth * (wx1 - wx0)) / nx / dx,
      (smearWidth * (wy1 - wy0)) / ny / dy,
    ];
    const [mx, my] = smeared ? [Math.ceil(3 * wx), Math.ceil(3 * wy)] : [0, 0];
    const [px, py] = [nx + 2 * mx, ny + 2 * my];
    const elasticCounts = new Float64Array(px * py);
    for (let i = 0; i < n; i++) {
      const el = isElastic(s, i);
      if (el && elastic === 'none') continue;
      const ix = Math.floor(((c.x[i] ?? 0) - x0) / dx);
      const yi = c.y[i] ?? 0;
      // (the highest value is on the upper edge)
      const jy = yi === y1 ? ny - 1 : Math.floor((yi - y0) / dy);
      if (el) {
        const [ie, je] = [ix + mx, jy + my];
        if (ie >= 0 && ie < px && je >= 0 && je < py)
          elasticCounts[je * px + ie] = (elasticCounts[je * px + ie] ?? 0) + 1;
      } else if (ix >= 0 && ix < nx && jy >= 0 && jy < ny)
        counts[jy * nx + ix] = (counts[jy * nx + ix] ?? 0) + 1;
    }
    const spread = smeared
      ? smear(
          elasticCounts,
          px,
          py,
          [wx, wy],
          (i) => c.possibleX(x0 + (i - mx + 0.5) * dx),
          (j) => c.possibleY(y0 + (j - my + 0.5) * dy),
        )
      : elasticCounts;
    const shown = new Float64Array(nx * ny);
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++)
        shown[j * nx + i] = spread[(j + my) * px + i + mx] ?? 0;
    // (a cell is reached by its centre, or as it has counts, which are never
    // to be lost)
    const reached = new Uint8Array(nx * ny);
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const at = j * nx + i;
        reached[at] =
          counts[at] || shown[at] || c.reaches(x[i] ?? 0, y[j] ?? 0) ? 1 : 0;
      }
    const values = pooled(counts, shown, reached, n * dx * dy, nx);
    for (let at = 0; at < values.length; at++)
      values[at] = (values[at] ?? 0) * c.value(x[at % nx] ?? 0);
    return { x, y, values };
  };
  return { ...regrid([wx0, wx1], [wy0, wy1]), regrid };
}

// The part of a grid which holds all but a small share of the sum of its
// values (the rest being sparse tails of the sampling), from alpha = 0,
// with a bin to spare on each side.
function mainPart({ x: alpha, y: beta, values }: KernelGrid): [Range, Range] {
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
  axes: KernelAxes,
  elastic: ElasticShown,
  title: string,
  colours: KernelColours,
): PlotSpec {
  const all = sampledKernel(s, axes, elastic);
  const [xRange, yRange] = mainPart(all);
  const { x, y, values } = all.regrid(xRange, yRange);
  // (the curve goes on beyond the part shown at first)
  const dx = (all.x[1] ?? 1) - (all.x[0] ?? 0);
  const dy = (all.y[1] ?? 1) - (all.y[0] ?? 0);
  const [xmax, ymin, ymax] = [
    (all.x.at(-1) ?? 1) + dx / 2,
    (all.y[0] ?? -1) - dy / 2,
    (all.y.at(-1) ?? 1) + dy / 2,
  ];
  const ab = axes.kind === 'alphabeta';
  // (in units of kT, or of the neutron energy for q and omega)
  const kT = ab ? 1000 * kBoltzmann * axes.temperature : s.energy;
  const curve = ab
    ? kinematicCurve(s.energy / kT, {
        alphaMax: xmax,
        betaMin: ymin,
        betaMax: ymax,
      })
    : kinematicCurve(1, {
        alphaMax: (xmax * xmax * hbarSqOver2m) / kT,
        betaMin: -ymax / kT,
        betaMax: -ymin / kT,
      });
  const curveX = ab
    ? curve.alpha
    : curve.alpha.map((a) => Math.sqrt((a * kT) / hbarSqOver2m));
  const curveY = ab ? curve.beta : curve.beta.map((b) => -b * kT);
  return {
    title,
    x: {
      label: ab ? 'α' : 'q (Å⁻¹)',
      scale: 'linear',
      range: xRange,
    },
    y: { label: ab ? 'β' : 'ħω (meV)', scale: 'linear', range: yRange },
    curves: [{ label: 'Kinematic limit', x: curveX, y: curveY, style: 'line' }],
    field: {
      label: ab ? 'σ S(α,β) (barn)' : 'σ S(q,ω) (barn/meV)',
      x,
      y,
      values,
      scale: colourScale(values, colours),
      regrid: (rx, ry) => {
        const { x, y, values } = all.regrid(rx, ry);
        return { x, y, values };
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
