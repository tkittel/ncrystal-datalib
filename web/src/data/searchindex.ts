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

// Facts about the materials of the standard data library and of the
// plugins, for the search of the material list, by entry name. Written at
// build time by scripts/searchindex.ts (with model/search.ts).

import type { MaterialInfo } from '../engine/api';
import index from '../engine/generated/searchindex.json';

export interface SearchFacts {
  state: MaterialInfo['state'];
  // Whether it is (or has) a crystal.
  crystal: boolean;
  // The atoms as named in the material (e.g. "Al", "D" or "B10").
  atoms: string[];
  // For a single crystal: its space group.
  spacegroup?: number;
  phases: number;
}

export const searchIndex: Record<string, SearchFacts> = index as Record<
  string,
  SearchFacts
>;
