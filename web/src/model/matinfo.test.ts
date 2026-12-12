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

import { expect, test } from 'vitest';
import type { AtomData, MaterialInfo } from '../engine/api';
import {
  atomRows,
  composition,
  crystalRows,
  dynamicsSummary,
  formatNumber,
  formatPercent,
  hasVdos,
  isVoid,
  keyFacts,
  structureSummary,
  summaryRows,
  unitCellScene,
  vdosPlot,
} from './matinfo';

const atom = (label: string): AtomData => ({
  label,
  mass: 10,
  cohsl: 5,
  incxs: 0.1,
  absxs: 0.2,
});
const gas: MaterialInfo = {
  state: 'gas',
  temperature: 293.15,
  density: 0.001,
  numberDensity: 2.5e-5,
  sld: 0.0012345678,
  xsAbsorption: 0.2,
  xsFree: 4,
  composition: [{ ...atom('X'), fraction: 1 }],
  phases: [],
  structure: null,
  atoms: [],
  planes: null,
  braggThreshold: null,
  dynamics: [{ ...atom('X'), fraction: 1, dynamics: { model: 'freegas' } }],
};
const crystal: MaterialInfo = {
  ...gas,
  state: 'solid',
  composition: [
    { ...atom('X'), fraction: 0.25 },
    { ...atom('Y'), fraction: 0.75 },
  ],
  structure: {
    spacegroup: 167,
    setting: '167:h',
    symbol: 'R -3 c:h',
    symmetry: { hall: '-R 3 2"c', operations: 36, centrosymmetric: true },
    a: 4.5,
    b: 4.5,
    c: 13,
    alpha: 90,
    beta: 90,
    gamma: 120,
    volume: 228,
    atomsPerCell: 8,
  },
  atoms: [
    {
      ...atom('X'),
      count: 2,
      debyeTemp: 400,
      msd: 0.005,
      positions: [
        [0, 0, 0],
        [0.5, 0.5, 0.5],
      ],
      sites: [0, 0],
    },
    {
      ...atom('Y'),
      count: 6,
      debyeTemp: null,
      msd: null,
      positions: null,
      sites: null,
    },
  ],
  braggThreshold: 4,
  dynamics: [
    {
      ...atom('X'),
      fraction: 0.25,
      dynamics: {
        model: 'vdos',
        energy: [0.01, 0.02, 0.03],
        density: [1, 2, 0],
      },
    },
    {
      ...atom('Y'),
      fraction: 0.75,
      dynamics: { model: 'vdosdebye', debyeTemp: 300 },
    },
  ],
};

const value = (info: MaterialInfo, label: string) =>
  summaryRows(info).find((row) => row.label === label)?.value;

test('formatting of numbers', () => {
  expect(formatNumber(2.69864556469194)).toBe('2.6986');
  expect(formatNumber(4.04958, 8)).toBe('4.04958');
  expect(formatNumber(90)).toBe('90');
  expect(formatNumber(1.23456e-5)).toBe('1.2346×10⁻⁵');
  expect(formatNumber(-2e-12)).toBe('-2×10⁻¹²');
  expect(formatNumber(1.2e25)).toBe('1.2×10²⁵');
  expect(formatNumber(Number.NaN)).toBe('NaN');
  expect(formatPercent(2 / 3)).toBe('66.67 %');
});

test('summary of a gas', () => {
  expect(summaryRows(gas).map((row) => row.label)).toEqual([
    'State',
    'Temperature',
    'Density',
    'Number density',
    'Composition',
    'Absorption cross section',
    'Free scattering cross section',
    'Scattering length density',
  ]);
  expect(value(gas, 'State')).toBe('Gas');
  expect(value(gas, 'Temperature')).toBe('293.15 K (20 °C)');
  expect(value(gas, 'Composition')).toBe('X');
  expect(value(gas, 'Scattering length density')).toBe('0.0012346 × 10⁻⁶ Å⁻²');
});

test('summary of a crystal', () => {
  expect(value(crystal, 'State')).toBe('Solid (crystal)');
  expect(value(crystal, 'Composition')).toBe('X 25 %, Y 75 %');
  expect(value(crystal, 'Space group')).toBe('R -3 c (number 167)');
  expect(value(crystal, 'Unit cell')).toBe(
    'a = b = 4.5 Å, c = 13 Å, α = β = 90°, γ = 120°',
  );
  expect(value(crystal, 'Unit cell contents')).toBe('8 atoms in 228 Å³');
  // 4 Å is 5.1128 meV:
  expect(value(crystal, 'Bragg threshold')).toBe('4 Å (5.1128 meV)');
});

test('materials with several phases', () => {
  const empty = {
    ...gas,
    density: 1e-200,
    composition: [{ ...atom('H'), fraction: 1 }],
  };
  const porous: MaterialInfo = {
    ...gas,
    state: 'unknown',
    composition: [
      { ...atom('H'), fraction: 1e-200 },
      { ...atom('X'), fraction: 1 },
    ],
    phases: [
      { fraction: 0.8, info: crystal },
      { fraction: 0.2, info: empty },
    ],
    dynamics: [],
  };
  expect(value(porous, 'State')).toBe('2 phases');
  expect(composition(porous).map((c) => c.label)).toEqual(['X']);
  expect(vdosPlot(porous, 'title')).toBeNull();
  expect(porous.phases.map((p) => isVoid(p.info))).toEqual([false, true]);
});

test('table of atoms', () => {
  expect(atomRows(gas)).toEqual([
    {
      ...atom('X'),
      fraction: 1,
      count: null,
      debyeTemp: null,
      msd: null,
      inelastic: 'free gas model',
    },
  ]);
  expect(atomRows(crystal)).toMatchObject([
    { label: 'X', count: 2, debyeTemp: 400, inelastic: 'phonon spectrum' },
    { label: 'Y', count: 6, msd: null, inelastic: 'Debye model (300 K)' },
  ]);
});

// Area below a curve, by the trapezoidal rule.
function area(x: ArrayLike<number>, y: ArrayLike<number>): number {
  let sum = 0;
  for (let i = 1; i < x.length; ++i)
    sum +=
      0.5 * ((x[i] ?? 0) - (x[i - 1] ?? 0)) * ((y[i] ?? 0) + (y[i - 1] ?? 0));
  return sum;
}

test('phonon spectra', () => {
  expect(vdosPlot(gas, 'title')).toBeNull();
  expect(hasVdos(gas)).toBe(false);
  expect(hasVdos(crystal)).toBe(true);
  // A spectrum which is not available in the form asked for:
  const [x0] = crystal.dynamics;
  if (!x0) throw new Error('Dynamics are missing');
  const missing: MaterialInfo = {
    ...crystal,
    dynamics: [{ ...x0, dynamics: { model: 'vdos', energy: [], density: [] } }],
  };
  expect(hasVdos(missing)).toBe(true);
  expect(vdosPlot(missing, 'title')).toBeNull();
  const plot = vdosPlot(crystal, 'title');
  expect(plot?.curves.map((c) => c.label)).toEqual(['X', 'Y (Debye model)']);
  const [x, y] = plot?.curves ?? [];
  if (!x || !y) throw new Error('Curves are missing');
  // Starts at zero, and reaches the given points (in meV) by a parabola:
  expect(x.x[0]).toBe(0);
  expect(x.y[0]).toBe(0);
  expect(Array.from(x.x).slice(-3)).toEqual([10, 20, 30]);
  expect((x.y[5] ?? 0) / (x.y[10] ?? 1)).toBeCloseTo(0.25, 10);
  expect((x.y[10] ?? 0) / (x.y[11] ?? 1)).toBeCloseTo(0.5, 10);
  expect(area(x.x, x.y)).toBeCloseTo(1, 2);
  // The Debye model ends at the energy of the Debye temperature:
  expect(y.x[y.x.length - 1]).toBeCloseTo(25.852, 3);
  expect(y.y[y.y.length - 1]).toBe(0);
  expect(area(y.x, y.y)).toBeCloseTo(1, 2);
});

test('scene of the unit cell', () => {
  expect(unitCellScene(gas)).toBeNull();
  // Not without the positions of all atoms:
  expect(unitCellScene(crystal)).toBeNull();
  const [x] = crystal.atoms;
  if (!x) throw new Error('No atoms');
  const scene = unitCellScene({ ...crystal, atoms: [x] });
  expect(scene?.kinds).toMatchObject([{ label: 'X', count: 2 }]);
  expect(scene?.atoms).toHaveLength(9);
});

test('the crystal beside its unit cell', () => {
  const structure = crystal.structure;
  if (!structure) throw new Error('no structure');
  const rows = crystalRows(structure);
  expect(rows.map((r) => [r.label, r.value])).toEqual([
    ['Crystal system', 'Trigonal, rhombohedral lattice'],
    ['Space group', 'R -3 c (number 167)'],
    ['Setting', '167:h (hexagonal axes)'],
    ['Symmetry', '36 operations, with an inversion centre'],
    ['Cell', 'a = b = 4.5 Å\nc = 13 Å\nα = β = 90°\nγ = 120°'],
    ['Cell contents', '8 atoms in 228 Å³'],
  ]);
  const setting = (setting: string) =>
    crystalRows({ ...structure, setting }).find((r) => r.label === 'Setting')
      ?.value;
  expect(setting('14:b1')).toBe('14:b1 (unique axis b, cell choice 1)');
  expect(setting('227:2')).toBe('227:2 (origin choice 2)');
  expect(setting('62:cab')).toBe('62:cab (axes in the order cab)');
  expect(setting('225')).toBeUndefined();
});

test('overview of a material', () => {
  expect(keyFacts(crystal).map((f) => `${f.label}: ${f.value}`)).toEqual([
    'State: Solid (crystal)',
    'Temperature: 293.15 K',
    'Density: 0.001 g/cm³',
    'Bragg threshold: 4 Å',
    'Absorption: 0.2 b',
    'Free scattering: 4 b',
  ]);
  expect(structureSummary(crystal)).toBe(
    'Trigonal, rhombohedral lattice, R -3 c (number 167), 8 atoms in 228 Å³.',
  );
  // (a space group which is not known, given as 0 by NCrystal)
  const unknown = {
    ...crystal,
    structure: crystal.structure && {
      ...crystal.structure,
      spacegroup: null,
      setting: null,
      symbol: null,
      symmetry: null,
    },
  };
  expect(structureSummary(unknown)).toBe('8 atoms in 228 Å³.');
  expect(crystalRows(unknown.structure as never).map((r) => r.label)).toEqual([
    'Cell',
    'Cell contents',
  ]);
  expect(structureSummary(gas)).toBeUndefined();
  const mixed = {
    ...gas,
    phases: [
      { fraction: 0.5, info: crystal },
      { fraction: 0.5, info: gas },
    ],
  };
  expect(structureSummary(mixed)).toBe('1 of the 2 phases are crystals.');
  expect(dynamicsSummary(crystal)).toBe(
    'Inelastic scattering from X: phonon spectrum; Y: Debye model (300 K).',
  );
  expect(dynamicsSummary(mixed)).toBe(
    'Inelastic scattering from X: free gas model; X: phonon spectrum;' +
      ' Y: Debye model (300 K).',
  );
});
