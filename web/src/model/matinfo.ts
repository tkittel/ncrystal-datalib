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

// What to show about the properties of a material.

import { covalentRadius } from '../data/radii';
import type { CrystalStructure, Dynamics, MaterialInfo } from '../engine/api';
import type { Curve, PlotSpec } from './plot';
import { type Cell, type CellScene, cellScene } from './unitcell';
import { kBoltzmann, wl2ekin } from './units';

const superscripts = '⁰¹²³⁴⁵⁶⁷⁸⁹';

// A number with at most the given number of significant digits, small ones
// as 1.2×10⁻⁵.
export function formatNumber(x: number, digits = 5): string {
  const rounded = Number(x.toPrecision(digits));
  if (rounded === 0 || Math.abs(rounded) >= 1e-3) return rounded.toString();
  const [mantissa, exponent] = rounded.toExponential().split('e');
  const power = [...String(Math.abs(Number(exponent)))]
    .map((d) => superscripts[Number(d)])
    .join('');
  return `${mantissa}×10⁻${power}`;
}

export function formatPercent(fraction: number): string {
  return `${formatNumber(100 * fraction, 4)} %`;
}

// The kinds of atoms of a material, without those which are only there in
// name (as in the empty phase of a porous material).
export function composition(info: MaterialInfo): MaterialInfo['composition'] {
  return info.composition.filter((c) => c.fraction > 1e-30);
}

// Whether this is empty space, as the phase standing for the pores of a
// porous material (which NCrystal gives a vanishing density).
export function isVoid(info: MaterialInfo): boolean {
  return info.density < 1e-100;
}

// A property with its value, and a note where the name needs explaining.
export interface InfoRow {
  label: string;
  value: string;
  note?: string;
}

export function stateLabel(info: MaterialInfo): string {
  if (info.phases.length) return `${info.phases.length} phases`;
  if (info.state === 'solid')
    return info.structure ? 'Solid (crystal)' : 'Solid';
  return { liquid: 'Liquid', gas: 'Gas', unknown: 'Unknown' }[info.state];
}

// Values with their names, with equal ones together: "a = b = 2 Å", "c = 3 Å".
function namedValues(names: string[], values: number[], unit: string) {
  const groups = new Map<number, string[]>();
  values.forEach((v, i) => {
    groups.set(v, [...(groups.get(v) ?? []), names[i] ?? '']);
  });
  return [...groups].map(
    ([v, n]) => `${n.join(' = ')} = ${formatNumber(v, 8)}${unit}`,
  );
}

// The lengths and angles of a unit cell, as "a = b = 4.05 Å" and the like.
function cellParameters(cell: Cell): string[] {
  const { a, b, c, alpha, beta, gamma } = cell;
  return [
    ...namedValues(['a', 'b', 'c'], [a, b, c], ' Å'),
    ...namedValues(['α', 'β', 'γ'], [alpha, beta, gamma], '°'),
  ];
}

// The space group, as "R -3 c (number 167)".
function spaceGroupText({ spacegroup, symbol }: CrystalStructure): string {
  const number = `number ${spacegroup}`;
  return symbol ? `${symbol.split(':')[0]} (${number})` : number;
}

const systems: [number, string][] = [
  [2, 'Triclinic'],
  [15, 'Monoclinic'],
  [74, 'Orthorhombic'],
  [142, 'Tetragonal'],
  [167, 'Trigonal'],
  [194, 'Hexagonal'],
  [230, 'Cubic'],
];

// The crystal system of a space group (1-230).
export function crystalSystem(spacegroup: number): string {
  return systems.find(([last]) => spacegroup <= last)?.[1] ?? '';
}

// Centring of the lattice, by the first letter of the symbol.
const centrings: Record<string, string> = {
  P: 'primitive',
  I: 'body-centred',
  F: 'face-centred',
  A: 'base-centred',
  B: 'base-centred',
  C: 'base-centred',
  R: 'rhombohedral',
};

// What a setting changes from the standard one, by the code after the
// colon (as in "167:h").
function settingText(code: string): string {
  if (code === 'h') return 'hexagonal axes';
  if (code === 'r') return 'rhombohedral axes';
  if (code === '1' || code === '2') return `origin choice ${code}`;
  const mono = /^(-?)([abc])([123]?)$/.exec(code);
  if (mono) {
    const [, minus, axis, choice] = mono;
    const cell = choice ? `, cell choice ${choice}` : '';
    return `unique axis ${minus}${axis}${cell}`;
  }
  return `axes in the order ${code}`;
}

const cellContents = (s: CrystalStructure) =>
  `${formatNumber(s.atomsPerCell)} atoms in ${formatNumber(s.volume)} Å³`;

// About the crystal: its symmetry and its unit cell.
export function crystalRows(s: CrystalStructure): InfoRow[] {
  const system = crystalSystem(s.spacegroup);
  const centring = s.symbol && centrings[s.symbol[0] ?? ''];
  const rows: InfoRow[] = [
    {
      label: 'Crystal system',
      value: centring ? `${system}, ${centring} lattice` : system,
    },
    { label: 'Space group', value: spaceGroupText(s) },
  ];
  const code = s.setting?.split(':')[1];
  if (code)
    rows.push({
      label: 'Setting',
      value: `${s.setting} (${settingText(code)})`,
      note: 'Space groups can be described with other choices of axes or origin.',
    });
  if (s.symmetry)
    rows.push({
      label: 'Symmetry',
      value:
        `${s.symmetry.operations} operations` +
        (s.symmetry.centrosymmetric ? ', with an inversion centre' : ''),
      note:
        'Operations which turn the crystal into itself, counted in one cell.' +
        ` Hall symbol: ${s.symmetry.hall}`,
    });
  rows.push(
    { label: 'Cell', value: cellParameters(s).join('\n') },
    { label: 'Cell contents', value: cellContents(s) },
  );
  return rows;
}

// The main properties, with the crystal structure unless it is shown
// elsewhere (by crystalRows).
export function summaryRows(info: MaterialInfo, crystal = true): InfoRow[] {
  const rows: InfoRow[] = [{ label: 'State', value: stateLabel(info) }];
  const add = (label: string, value: string, note?: string) =>
    rows.push({ label, value, note });
  const { temperature, structure, braggThreshold } = info;
  if (temperature !== null) {
    const celsius = formatNumber(temperature - 273.15);
    add('Temperature', `${formatNumber(temperature)} K (${celsius} °C)`);
  }
  add('Density', `${formatNumber(info.density)} g/cm³`);
  add('Number density', `${formatNumber(info.numberDensity)} atoms/Å³`);
  const atoms = composition(info);
  add(
    'Composition',
    atoms.length === 1
      ? (atoms[0]?.label ?? '')
      : atoms.map((c) => `${c.label} ${formatPercent(c.fraction)}`).join(', '),
    atoms.length === 1 ? undefined : 'Shares of the number of atoms.',
  );
  add(
    'Absorption cross section',
    `${formatNumber(info.xsAbsorption)} barn per atom`,
    'For neutrons at 2200 m/s (25.3 meV). It is proportional to the wavelength.',
  );
  add(
    'Free scattering cross section',
    `${formatNumber(info.xsFree)} barn per atom`,
    'The scattering cross section of unbound atoms at rest, which is' +
      ' approached at high neutron energies.',
  );
  add('Scattering length density', `${formatNumber(info.sld)} × 10⁻⁶ Å⁻²`);
  if (structure && crystal) {
    add('Space group', spaceGroupText(structure));
    add('Unit cell', cellParameters(structure).join(', '));
    add('Unit cell contents', cellContents(structure));
  }
  if (braggThreshold !== null) {
    const mev = formatNumber(1000 * wl2ekin(braggThreshold));
    add(
      'Bragg threshold',
      `${formatNumber(braggThreshold)} Å (${mev} meV)`,
      'Neutrons of longer wavelength (lower energy) are not Bragg diffracted.',
    );
  }
  return rows;
}

function dynamicsLabel(dyn: Dynamics): string {
  switch (dyn.model) {
    case 'vdos':
      return 'phonon spectrum';
    case 'vdosdebye':
      return `Debye model (${formatNumber(dyn.debyeTemp, 4)} K)`;
    case 'freegas':
      return 'free gas model';
    case 'scatknl':
      return 'tabulated S(α,β)';
    case 'sterile':
      return 'none';
    case 'other':
      return 'other';
  }
}

// A kind of atom, with what is known about it in the material.
export interface AtomRow {
  label: string;
  fraction: number;
  mass: number;
  cohsl: number;
  incxs: number;
  absxs: number;
  // In crystals: number in the unit cell, Debye temperature (K), and mean
  // squared displacement (square angstrom).
  count: number | null;
  debyeTemp: number | null;
  msd: number | null;
  // What the inelastic scattering is calculated from (empty if not known).
  inelastic: string;
}

export function atomRows(info: MaterialInfo): AtomRow[] {
  return composition(info).map((c) => {
    const atom = info.atoms.find((a) => a.label === c.label);
    const dyn = info.dynamics.find((d) => d.label === c.label);
    return {
      label: c.label,
      fraction: c.fraction,
      mass: c.mass,
      cohsl: c.cohsl,
      incxs: c.incxs,
      absxs: c.absxs,
      count: atom?.count ?? null,
      debyeTemp: atom?.debyeTemp ?? null,
      msd: atom?.msd ?? null,
      inelastic: dyn ? dynamicsLabel(dyn.dynamics) : '',
    };
  });
}

// A phonon spectrum (energies in eV) as a curve against energy in meV,
// with unit area. Below the first point, the density is proportional to the
// energy squared, as NCrystal assumes.
function vdosCurve(label: string, energy: number[], density: number[]): Curve {
  const e0 = 1000 * (energy[0] ?? 0);
  const d0 = density[0] ?? 0;
  const nlow = e0 > 0 ? 10 : 0;
  const x = Array.from({ length: nlow }, (_, i) => (e0 * i) / nlow);
  const y = x.map((e) => d0 * (e / e0) ** 2);
  let area = (d0 * e0) / 3;
  energy.forEach((e, i) => {
    x.push(1000 * e);
    y.push(density[i] ?? 0);
    if (i > 0)
      area +=
        500 *
        (e - (energy[i - 1] ?? e)) *
        ((density[i] ?? 0) + (density[i - 1] ?? 0));
  });
  return { label, x, y: y.map((v) => v / area), style: 'line' };
}

// The phonon spectrum of the Debye model, likewise.
function debyeCurve(label: string, debyeTemp: number): Curve {
  const emax = 1000 * kBoltzmann * debyeTemp;
  const n = 40;
  const x = Array.from({ length: n + 1 }, (_, i) => (emax * i) / n);
  const y = x.map((e) => (3 * e * e) / emax ** 3);
  return { label, x: [...x, emax], y: [...y, 0], style: 'line' };
}

// Whether the inelastic scattering of any atom comes from a phonon
// spectrum, in the data or from the Debye model.
export function hasVdos(info: MaterialInfo): boolean {
  return info.dynamics.some(
    ({ dynamics }) =>
      dynamics.model === 'vdos' || dynamics.model === 'vdosdebye',
  );
}

// The phonon spectra of the atoms of a material, if there are any to show.
export function vdosPlot(info: MaterialInfo, title: string): PlotSpec | null {
  const curves = info.dynamics.flatMap(({ label, dynamics: dyn }) => {
    if (dyn.model === 'vdos')
      return dyn.energy.length ? vdosCurve(label, dyn.energy, dyn.density) : [];
    if (dyn.model === 'vdosdebye')
      return debyeCurve(`${label} (Debye model)`, dyn.debyeTemp);
    return [];
  });
  if (!curves.length) return null;
  return {
    title,
    x: { label: 'Phonon energy (meV)', scale: 'linear' },
    y: { label: 'Density of states (1/meV)', scale: 'linear' },
    curves,
  };
}

// Radius (angstrom) for atoms without a known one.
const typicalRadius = 1.2;

// What to draw for the unit cell of a crystal, if the positions of all its
// atoms are known. Sizes follow the covalent radii of the atoms.
export function unitCellScene(info: MaterialInfo): CellScene | null {
  if (!info.structure || info.atoms.length === 0) return null;
  const kinds = info.atoms.flatMap(({ label, positions, sites }) =>
    positions
      ? {
          label,
          radius: covalentRadius(label) ?? typicalRadius,
          positions,
          ...(sites && { sites }),
        }
      : [],
  );
  if (kinds.length !== info.atoms.length) return null;
  return cellScene(info.structure, kinds);
}

// The main facts about a material, in short, for its overview.
export function keyFacts(info: MaterialInfo): InfoRow[] {
  const rows: InfoRow[] = [{ label: 'State', value: stateLabel(info) }];
  if (info.temperature !== null)
    rows.push({
      label: 'Temperature',
      value: `${formatNumber(info.temperature)} K`,
    });
  rows.push({
    label: 'Density',
    value: `${formatNumber(info.density, 4)} g/cm³`,
  });
  if (info.braggThreshold !== null)
    rows.push({
      label: 'Bragg threshold',
      value: `${formatNumber(info.braggThreshold, 4)} Å`,
      note: 'Neutrons of longer wavelength are not Bragg diffracted.',
    });
  rows.push(
    {
      label: 'Absorption',
      value: `${formatNumber(info.xsAbsorption, 4)} b`,
      note: 'Cross section per atom, at 2200 m/s (25.3 meV).',
    },
    {
      label: 'Free scattering',
      value: `${formatNumber(info.xsFree, 4)} b`,
      note: 'Cross section per atom of unbound atoms at rest, approached at high energies.',
    },
  );
  return rows;
}

// The crystal structure in one line, if the material (or a phase of it) is
// a crystal.
export function structureSummary(info: MaterialInfo): string | undefined {
  const s = info.structure;
  if (s) {
    const system = crystalRows(s)[0]?.value ?? '';
    const planes = info.planes
      ? `, ${info.planes.total} families of lattice planes`
      : '';
    return `${system}, ${spaceGroupText(s)}, ${cellContents(s)}${planes}.`;
  }
  const crystals = info.phases.filter((p) => p.info.structure).length;
  if (crystals)
    return `${crystals} of the ${info.phases.length} phases are crystals.`;
}

// What the inelastic scattering is calculated from, in one line.
export function dynamicsSummary(info: MaterialInfo): string | undefined {
  const all = [info, ...info.phases.map((p) => p.info)].flatMap(
    (i) => i.dynamics,
  );
  const byModel = new Map<string, string[]>();
  for (const d of all) {
    if (d.dynamics.model === 'sterile') continue;
    const model = dynamicsLabel(d.dynamics);
    const labels = byModel.get(model) ?? [];
    if (!labels.includes(d.label)) labels.push(d.label);
    byModel.set(model, labels);
  }
  if (!byModel.size) return;
  const parts = [...byModel].map(([m, l]) => `${l.join(', ')}: ${m}`);
  return `Inelastic scattering from ${parts.join('; ')}.`;
}
