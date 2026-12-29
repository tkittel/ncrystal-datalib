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

// Plots of scattering kernels, S(alpha,beta), with the kinematic limits for
// given neutron energies.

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

export function colourScale(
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

// Whether all of the text is used.
export const energiesValid = (text: string) =>
  parseEnergies(text).length === text.split(/[\s,;]+/).filter(Boolean).length;

// The kinematic limit in a kernel: alpha and beta along it, for a neutron
// energy of e (in units of kT). It runs from the largest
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

// Neutron energies (meV) of which the kinematic limits are shown at first,
// for a kernel at the given temperature (K): the usual ones, but lower ones
// for cold materials, whose kernels have their features far within the
// kinematic limits of the usual ones.
export function defaultEnergies(temperature: number): number[] {
  if (temperature >= 50) return [1, 25.3, 200, 1000];
  // Rounded multiples of kT:
  const kT = 1000 * kBoltzmann * temperature;
  return [1, 4, 10, 40].map((f) => Number((f * kT).toPrecision(1)));
}

export interface KernelPlotOptions {
  // Neutron energies (meV) to show the kinematic limits of.
  energies: number[];
  // Whether alpha is on a logarithmic axis.
  logAlpha: boolean;
  colours: KernelColours;
  // Whether to show the whole table, or only the part with colour within the
  // kinematic limit for the highest of the energies (if any are given).
  whole: boolean;
}

interface KernelPart {
  alphaMax: number;
  betaMin: number;
  betaMax: number;
}

// The part of a kernel within the kinematic limit for neutrons of energy e
// (in units of kT), and within the limits of the kernel (undefined if none).
function limitPart(e: number, limits: KernelPart): KernelPart | undefined {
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
      ? limitPart(highest / (1000 * kT), limits)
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
