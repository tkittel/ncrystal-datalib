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

// The ways to give colours to the values of a kernel.
export const kernelColours = [
  { id: 'rank', label: 'the same number of table points for each colour' },
  { id: 'log10', label: 'logarithmic, over 10 powers of ten' },
  { id: 'log30', label: 'logarithmic, over 30 powers of ten' },
  { id: 'linear', label: 'linear' },
] as const;
export type KernelColours = (typeof kernelColours)[number]['id'];

function colourScale(sab: Float64Array, colours: KernelColours): ColourScale {
  switch (colours) {
    case 'rank':
      return rankScale(sab);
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
  npoints = 600,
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

export interface KernelPlotOptions {
  // Neutron energies (meV) to show the reach of.
  energies: number[];
  // Whether alpha is on a logarithmic axis.
  logAlpha: boolean;
  colours: KernelColours;
}

// The plot of a kernel of a kind of atom with the given mass (u).
export function kernelPlot(
  kernel: Kernel,
  atom: { label: string; mass: number },
  title: string,
  options: KernelPlotOptions,
): PlotSpec {
  const { alpha, beta, sab } = kernel;
  const kT = kBoltzmann * kernel.temperature;
  const alphaMax = alpha.at(-1) ?? 1;
  const betaMin = beta[0] ?? -1;
  const betaMax = beta.at(-1) ?? 1;
  // A logarithmic axis starts at the lowest alpha above zero:
  const alphaMin = options.logAlpha ? (alpha.find((a) => a > 0) ?? 1) : 0;
  const limits = { alphaMax, betaMin, betaMax };
  // Scattering on a free atom at rest gives beta = -alpha/A, with A the
  // mass of the atom in units of the neutron mass:
  const massRatio = atom.mass / neutronMass;
  const n = 200;
  const recoil = Array.from({ length: n + 1 }, (_, i) =>
    options.logAlpha
      ? alphaMin * (alphaMax / alphaMin) ** (i / n)
      : (alphaMax * i) / n,
  ).filter((a) => -a / massRatio >= betaMin);
  const curves: Curve[] = [
    {
      label: 'Free atom at rest',
      x: recoil,
      y: recoil.map((a) => -a / massRatio),
      style: 'dashes',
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
      values: sab,
      scale: colourScale(sab, options.colours),
    },
    legend: 'below',
  };
}
