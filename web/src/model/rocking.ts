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

import type { CrossSections, DecodedCfg } from '../engine/api';
import type { PlotSpec } from './plot';
import { wl2ekin } from './units';
import { componentCfg, totalXs, xsColours } from './xsplot';

// Rocking curves: cross sections of a single crystal against the angle of
// incidence on a set of its lattice planes, for neutrons of one wavelength.

export type Hkl = [number, number, number];

const degree = Math.PI / 180;

// Miller indices as typed: three whole numbers, not all zero, separated by
// spaces or commas. Undefined for anything else.
export function parseHkl(text: string): Hkl | undefined {
  const parts = text.trim().split(/[\s,]+/);
  const [h, k, l] = parts.map((p) =>
    /^[+-]?\d{1,3}$/.test(p) ? Number(p) : Number.NaN,
  );
  if (parts.length !== 3 || h === undefined || k === undefined) return;
  if (l === undefined || Number.isNaN(h + k + l) || !(h || k || l)) return;
  return [h, k, l];
}

// The mosaicity (FWHM, radian) of a cfg-string for a single crystal
// (undefined for others, also where only some phases are single crystals).
export function mosaicity(cfg: DecodedCfg): number | undefined {
  const { mos } = cfg.params;
  return typeof mos === 'number' && !cfg.phases.length ? mos : undefined;
}

// The planes which the cfg-string itself puts along its first direction, if
// it names them by their indices.
export function primaryPlanes(cfg: DecodedCfg): Hkl | undefined {
  const dir = cfg.params.dir1 as
    | { basis?: string; crystal?: number[] }
    | undefined;
  return dir?.basis === 'hkl'
    ? parseHkl(`${dir.crystal?.join(' ')}`)
    : undefined;
}

// The cfg-string with the crystal turned so that the normal of the planes is
// along the z-axis. How it is turned about that is left to NCrystal.
export function facingCfg(cfg: string, [h, k, l]: Hkl): string {
  // (any other normal: these two are only parallel if all are along c*)
  const other = h || k ? '0,0,1' : '1,0,0';
  return (
    `${cfg.trim().replace(/;+$/, '')};dir1=@crys_hkl:${h},${k},${l}@lab:0,0,1` +
    `;dir2=@crys_hkl:${other}@lab:1,0,0;dirtol=180deg`
  );
}

// The cfg-string for Bragg diffraction by planes of one d-spacing only.
export const planesCfg = (cfg: string, d: number): string =>
  `${componentCfg(cfg, 'bragg')};dcutoff=${0.999 * d};dcutoffup=${1.001 * d}`;

// The Bragg angle (degrees), if there is one: up to a wavelength of 2d.
export function braggAngle(wl: number, d: number): number | undefined {
  const s = wl / (2 * d);
  return s <= 1 ? Math.asin(s) / degree : undefined;
}

// The angles of incidence (degrees) of a rocking curve: around the Bragg
// angle, to several mosaicities (radian) on both sides.
export function rockingAngles(bragg: number, mos: number, n = 601) {
  const half = (6 * mos) / degree;
  const lo = Math.max(0, bragg - half);
  const hi = Math.min(90, bragg + half);
  return Float64Array.from(
    { length: n },
    (_, i) => lo + ((hi - lo) * i) / (n - 1),
  );
}

// Neutrons of one wavelength at these angles to planes facing the z-axis.
export function rockingNeutrons(angles: Float64Array, wl: number) {
  const directions: [Float64Array, Float64Array, Float64Array] = [
    angles.map((a) => Math.cos(a * degree)),
    angles.map(() => 0),
    angles.map((a) => -Math.sin(a * degree)),
  ];
  return { ekin: angles.map(() => wl2ekin(wl)), directions };
}

export interface RockingCurve {
  angles: Float64Array;
  // With all physics, and the Bragg diffraction by the planes only:
  all: CrossSections;
  planes: Float64Array;
}

export function rockingPlot(
  curve: RockingCurve,
  hkl: Hkl,
  title: string,
): PlotSpec {
  const line = (label: string, y: Float64Array, colour: number) =>
    ({ label, x: curve.angles, y, style: 'line', colour }) as const;
  return {
    title,
    x: { label: 'Angle of incidence on the planes (°)', scale: 'linear' },
    y: { label: 'Cross section (barn per atom)', scale: 'linear' },
    curves: [
      line('Total', totalXs(curve.all), xsColours.total),
      line('Absorption', curve.all.absorption, xsColours.absorption),
      line('Scattering', curve.all.scatter, 0),
      line(`Bragg diffraction, (${hkl.join(' ')})`, curve.planes, 1),
    ],
  };
}
