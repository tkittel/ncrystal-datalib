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

// Cross section plots.

import type { CrossSections } from '../engine/api';
import type { PlotSpec } from './plot';
import { ekin2wl } from './units';

export type XVar = 'energy' | 'wavelength';

// Neutron energies (eV) at which cross sections are plotted: n points
// from lo to hi, evenly spaced on a logarithmic scale (and thus also dense
// enough in wavelength to show Bragg edges).
export function xsEnergyGrid(lo = 1e-5, hi = 10, n = 3000): Float64Array {
  const loglo = Math.log(lo);
  const loghi = Math.log(hi);
  return Float64Array.from({ length: n }, (_, i) =>
    Math.exp(loglo + ((loghi - loglo) * i) / (n - 1)),
  );
}

// The parts of the scattering cross section which NCrystal can calculate
// separately, by their names in the cfg parameter "comp".
export const scatterComponents = [
  { comp: 'coh_elas', label: 'Coherent elastic scattering' },
  { comp: 'incoh_elas', label: 'Incoherent elastic scattering' },
  { comp: 'inelas', label: 'Inelastic scattering' },
  { comp: 'sans', label: 'Small-angle scattering (SANS)' },
] as const;

// The cfg-string for one part of the scattering of a cfg-string. Parts
// which are disabled in that cfg-string stay disabled.
export function componentCfg(cfg: string, comp: string): string {
  return `${cfg.trim().replace(/;+$/, '')};comp=${comp}`;
}

// The scattering cross section of a part (barn per atom).
export interface ScatterComponent {
  label: string;
  scatter: Float64Array;
}

// Plot of total, scattering and absorption cross sections, against either
// neutron energy (logarithmic axes) or wavelength (linear axes). The parts
// of the scattering are included, except for those which are zero.
export function xsPlot(
  xs: CrossSections,
  xvar: XVar,
  title: string,
  components: ScatterComponent[] = [],
): PlotSpec {
  const byEnergy = xvar === 'energy';
  const x = byEnergy ? xs.ekin : xs.ekin.map(ekin2wl);
  const total = xs.scatter.map((v, i) => v + (xs.absorption[i] ?? 0));
  const ylabel = 'Cross section (barn per atom)';
  // By wavelength, the grid extends to very long wavelengths, so only a
  // range of typical interest is shown at first:
  const wlmax = 12;
  const ymax = total.reduce(
    (m, v, i) => ((x[i] ?? 0) <= wlmax ? Math.max(m, v) : m),
    0,
  );
  return {
    title,
    x: byEnergy
      ? { label: 'Neutron energy (eV)', scale: 'log' }
      : { label: 'Neutron wavelength (Å)', scale: 'linear', range: [0, wlmax] },
    y: byEnergy
      ? { label: ylabel, scale: 'log' }
      : { label: ylabel, scale: 'linear', range: [0, 1.05 * ymax] },
    curves: [
      { label: 'Total', x, y: total, style: 'line' },
      { label: 'Scattering', x, y: xs.scatter, style: 'line' },
      { label: 'Absorption', x, y: xs.absorption, style: 'line' },
      ...components
        .filter((c) => c.scatter.some((v) => v > 0))
        .map((c) => ({
          label: c.label,
          x,
          y: c.scatter,
          style: 'line' as const,
        })),
    ],
  };
}
