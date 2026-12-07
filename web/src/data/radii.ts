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

// The covalent radii of the elements, from 3rdparty/wikidata/. They serve
// to draw atoms in sizes which tell them apart, and for nothing else.

import table from '../../../3rdparty/wikidata/covalent_radii.json';

const radii: Record<string, number> = table.radii;

// The element symbol for the label of an atom in NCrystal, which can also
// name an isotope (like "Li6", or "D" for deuterium), or undefined for
// other labels.
export function elementOf(label: string): string | undefined {
  const symbol = /^([A-Z][a-z]?)\d*$/.exec(label)?.[1];
  if (symbol === 'D' || symbol === 'T') return 'H';
  return symbol !== undefined && symbol in radii ? symbol : undefined;
}

// The covalent radius (angstrom) of the atoms with a label, or undefined
// if the label does not name an element with a known radius.
export function covalentRadius(label: string): number | undefined {
  const pm = radii[elementOf(label) ?? ''];
  return pm === undefined ? undefined : pm / 100;
}
