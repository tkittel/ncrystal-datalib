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
// scripts/searchindex.ts), and plain words for them which people may type.

import { elementOf } from '../data/radii';
import type { SearchFacts } from '../data/searchindex';
import type { BrowsedInfo } from '../engine/api';
import { crystalSystem } from './matinfo';

export function searchFacts(info: BrowsedInfo): SearchFacts {
  const atoms = info.composition.flatMap(([z, isotopes]) =>
    isotopes.map(([a]) => atomLabel(z, a)),
  );
  return {
    state: info.stateofmatter.toLowerCase() as SearchFacts['state'],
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

// Words for kinds of materials. A crystal is a material with a space group.
const stateWords = {
  solid: ['solid', 'solids'],
  liquid: ['liquid', 'liquids', 'fluid'],
  gas: ['gas', 'gases', 'gaseous'],
};
const crystalWords = ['crystal', 'crystals', 'crystalline'];
const amorphousWords = ['amorphous', 'non-crystalline', 'noncrystalline'];
const multiphaseWords = ['multiphase', 'phases'];
const elementWords = ['element', 'elements'];
const systemWords = [
  'triclinic',
  'monoclinic',
  'orthorhombic',
  'tetragonal',
  'trigonal',
  'hexagonal',
  'cubic',
];

// The words for the facts, in lower case.
export function factWords(f: SearchFacts): string[] {
  const words: string[] = f.state === 'unknown' ? [] : [...stateWords[f.state]];
  if (f.spacegroup) {
    const system = crystalSystem(f.spacegroup).toLowerCase();
    words.push(...crystalWords, system, `sg${f.spacegroup}`);
    words.push(`sg-${f.spacegroup}`);
  } else if (f.state === 'solid') words.push(...amorphousWords, 'glass');
  if (f.phases > 1) words.push(...multiphaseWords);
  const kinds = new Set(f.atoms.map((a) => elementOf(a) ?? a));
  if (kinds.size === 1) words.push(...elementWords);
  for (const a of f.atoms) {
    words.push(a.toLowerCase(), ...(names[a] ?? []));
    const e = elementOf(a);
    if (e && e !== a) words.push(e.toLowerCase(), ...(names[e] ?? []));
  }
  return [...new Set(words)];
}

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

// Words which, typed as a whole, ask for a kind of material (a state of
// matter, a crystal system, materials with an element, ...) rather than for
// text: they are not looked for in descriptions and comments, where they
// would also be found in other uses ("crystal" in "NCrystal").
const categoryWords = new Set([
  ...Object.values(stateWords).flat(),
  ...crystalWords,
  ...amorphousWords,
  ...multiphaseWords,
  ...elementWords,
  ...systemWords,
  ...Object.values(names).flat(),
]);
export const isCategoryWord = (word: string) => categoryWords.has(word);

// Whether a word typed in the search matches a word for the facts: the
// same, or for longer words the start of it ("cryst", "deuter").
export function matchesFact(typed: string, fact: string): boolean {
  return fact === typed || (typed.length >= 4 && fact.startsWith(typed));
}

// Forms composing materials (rather than taking them from a data file),
// which a search offers before what it finds: a gas mixture where it asks
// for gases or finds any, and a solid from a formula where it asks for a
// non-crystalline one. Both where it finds nothing.
export type ComposeOffer = 'gasmix' | 'solid';
export function composeOffers(
  search: string,
  found: (SearchFacts | undefined)[],
): ComposeOffer[] {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  if (!found.length) return ['gasmix', 'solid'];
  const offers: ComposeOffer[] = [];
  if (
    words.some((w) => /^(gas(es|eous|mix)?|air|vapou?r)$/.test(w)) ||
    found.some((f) => f?.state === 'gas')
  )
    offers.push('gasmix');
  if (words.some((w) => /^(amorphous|glass(es|y)?|non-?crystalline)$/.test(w)))
    offers.push('solid');
  return offers;
}
