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

// What the search of the material list knows about a material beyond its
// name and comments: facts from loading it (written at build time, see
// scripts/searchindex.ts), and conditions on them which can be typed.

import { elementOf } from '../data/radii';
import type { SearchFacts } from '../data/searchindex';
import type { BrowsedInfo } from '../engine/api';
import { crystalSystem } from './matinfo';

export function searchFacts(info: BrowsedInfo): SearchFacts {
  const atoms = info.composition.flatMap(([z, isotopes]) =>
    isotopes.map(([a]) => atomLabel(z, a)),
  );
  const state = info.stateofmatter.toLowerCase();
  return {
    state:
      (['solid', 'liquid', 'gas'] as const).find((s) => s === state) ??
      'unknown',
    crystal: info.crystalline,
    atoms,
    ...(info.spacegroup ? { spacegroup: info.spacegroup } : {}),
    phases: info.nphases,
  };
}

// As NCrystal names atoms: "Al", "B10", "D" (A = 0 for natural elements).
function atomLabel(z: number, a: number): string {
  if (z === 1 && (a === 2 || a === 3)) return a === 2 ? 'D' : 'T';
  const symbol = elements[z - 1]?.[0] ?? `Z${z}`;
  return a ? `${symbol}${a}` : symbol;
}

// Conditions on what is known of a material, typed in the search as
// key:value: "is:crystal" (a crystalline material), "is:amorphous" (a
// solid which is not), "is:solid", "is:liquid", "is:gas",
// "is:multiphase", "is:element" (of one element), "system:cubic" (and the
// other crystal systems), "sg:225", and "has:B" (an element or isotope, by
// symbol or name: "has:B10", "has:D", "has:boron").
export interface Condition {
  key: 'is' | 'system' | 'sg' | 'has';
  value: string;
}

const kinds = [
  'crystal',
  'amorphous',
  'solid',
  'liquid',
  'gas',
  'multiphase',
  'element',
];
const systems = [
  'triclinic',
  'monoclinic',
  'orthorhombic',
  'tetragonal',
  'trigonal',
  'hexagonal',
  'cubic',
];

// What a search asks for: words to find in the text (lower case), and
// conditions. Unknown values of the keys are given back as typed, so that
// they can be pointed out (other words with colons are text, as in
// "stdlib::Al").
export function parseSearch(search: string): {
  words: string[];
  conditions: Condition[];
  unknown: string[];
} {
  const words: string[] = [];
  const conditions: Condition[] = [];
  const unknown: string[] = [];
  for (const token of search.split(/\s+/).filter(Boolean)) {
    const m = /^(is|system|sg|has):(.*)$/i.exec(token);
    const key = m?.[1]?.toLowerCase() as Condition['key'] | undefined;
    const typed = m?.[2] ?? '';
    if (!key) {
      words.push(token.toLowerCase());
      continue;
    }
    const value = conditionValue(key, typed);
    if (value === undefined) unknown.push(token);
    else conditions.push({ key, value });
  }
  return { words, conditions, unknown };
}

// The value of a condition as compared (an atom by its symbol), if known.
function conditionValue(key: Condition['key'], typed: string) {
  const v = typed.toLowerCase();
  if (key === 'is') return kinds.includes(v) ? v : undefined;
  if (key === 'system') return systems.includes(v) ? v : undefined;
  if (key === 'sg')
    return /^\d+$/.test(v) && +v >= 1 && +v <= 230 ? String(+v) : undefined;
  return atomSymbol(v);
}

// The spellings of a word (in lower case), if the name of an element.
export const spellings = (word: string): string[] =>
  Object.values(names).find((ns) => ns.includes(word)) ?? [word];

// The symbol of an element or isotope, typed in any case, or by the name
// of the element ("al", "b10", "d", "boron").
function atomSymbol(typed: string): string | undefined {
  for (const [symbol, ns] of Object.entries(names))
    if (symbol.toLowerCase() === typed || ns.includes(typed)) return symbol;
  if (typed === 'h2') return 'D';
  if (typed === 'h3') return 'T';
  const m = /^([a-z]{1,2})(\d+)$/.exec(typed);
  const element = m && atomSymbol(m[1] ?? '');
  return element && elementOf(element) === element
    ? `${element}${m?.[2]}`
    : undefined;
}

// Whether a material meets a condition.
export function meets(f: SearchFacts, c: Condition): boolean {
  if (c.key === 'is') {
    if (c.value === 'crystal') return f.crystal;
    if (c.value === 'amorphous') return f.state === 'solid' && !f.crystal;
    if (c.value === 'multiphase') return f.phases > 1;
    if (c.value === 'element')
      return new Set(f.atoms.map((a) => elementOf(a) ?? a)).size === 1;
    return f.state === c.value;
  }
  if (c.key === 'system')
    return (
      !!f.spacegroup && crystalSystem(f.spacegroup).toLowerCase() === c.value
    );
  if (c.key === 'sg') return String(f.spacegroup ?? '') === c.value;
  return f.atoms.some((a) => a === c.value || elementOf(a) === c.value);
}

// What the keys take, for pointing out unknown values.
const or = (values: string[]) =>
  `${values.slice(0, -1).join(', ')} or ${values.at(-1)}`;
export const conditionHelp =
  `is: ${or(kinds)}; system: ${or(systems)}; sg: a space group number; ` +
  'has: an element or isotope (B, B10, D or boron).';

// The elements by atomic number: symbol, then names (other spellings in
// use too).
const elements: string[][] = (
  'H hydrogen,He helium,Li lithium,Be beryllium,B boron,C carbon,' +
  'N nitrogen,O oxygen,F fluorine,Ne neon,Na sodium,Mg magnesium,' +
  'Al aluminium aluminum,Si silicon,P phosphorus,S sulfur sulphur,' +
  'Cl chlorine,Ar argon,K potassium,Ca calcium,Sc scandium,Ti titanium,' +
  'V vanadium,Cr chromium,Mn manganese,Fe iron,Co cobalt,Ni nickel,' +
  'Cu copper,Zn zinc,Ga gallium,Ge germanium,As arsenic,Se selenium,' +
  'Br bromine,Kr krypton,Rb rubidium,Sr strontium,Y yttrium,' +
  'Zr zirconium,Nb niobium,Mo molybdenum,Tc technetium,Ru ruthenium,' +
  'Rh rhodium,Pd palladium,Ag silver,Cd cadmium,In indium,Sn tin,' +
  'Sb antimony,Te tellurium,I iodine,Xe xenon,Cs caesium cesium,' +
  'Ba barium,La lanthanum,Ce cerium,Pr praseodymium,Nd neodymium,' +
  'Pm promethium,Sm samarium,Eu europium,Gd gadolinium,Tb terbium,' +
  'Dy dysprosium,Ho holmium,Er erbium,Tm thulium,Yb ytterbium,' +
  'Lu lutetium,Hf hafnium,Ta tantalum,W tungsten,Re rhenium,Os osmium,' +
  'Ir iridium,Pt platinum,Au gold,Hg mercury,Tl thallium,Pb lead,' +
  'Bi bismuth,Po polonium,At astatine,Rn radon,Fr francium,Ra radium,' +
  'Ac actinium,Th thorium,Pa protactinium,U uranium,Np neptunium,' +
  'Pu plutonium,Am americium,Cm curium,Bk berkelium,Cf californium'
)
  .split(',')
  .map((e) => e.split(' '));

const names: Record<string, string[]> = {
  ...Object.fromEntries(elements.map(([symbol = '', ...n]) => [symbol, n])),
  D: ['deuterium'],
  T: ['tritium'],
};

// Forms composing materials (rather than taking them from a data file),
// which a search offers before what it finds: a gas mixture where it asks
// for gases or finds any, and a solid from a formula where it asks for a
// non-crystalline one. Both where it finds nothing.
export type ComposeOffer = 'gasmix' | 'solid';
export function composeOffers(
  search: string,
  found: (SearchFacts | undefined)[],
): ComposeOffer[] {
  const { words, conditions } = parseSearch(search);
  if (!words.length && !conditions.length) return [];
  if (!found.length) return ['gasmix', 'solid'];
  const asked = (value: string) =>
    conditions.some((c) => c.key === 'is' && c.value === value);
  const offers: ComposeOffer[] = [];
  if (
    asked('gas') ||
    words.some((w) => /^(gas(es|eous|mix)?|air|vapou?r)$/.test(w)) ||
    found.some((f) => f?.state === 'gas')
  )
    offers.push('gasmix');
  if (
    asked('amorphous') ||
    words.some((w) => /^(amorphous|glass(es|y)?|non-?crystalline)$/.test(w))
  )
    offers.push('solid');
  return offers;
}
