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

// The entries in the list of materials, and their cfg-strings.

import type { MaterialEntry } from '../engine/api';
import { splitCfg } from './cfgparams';

// The entries containing all words of the search text (ignoring case), in
// their name or description.
export function filterMaterials(
  entries: MaterialEntry[],
  search: string,
): MaterialEntry[] {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return entries;
  return entries.filter((e) => {
    const text = `${e.name} ${e.description}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
}

// In cfg-strings, data files of the standard data library are marked with
// this prefix. Files with those names from elsewhere are then not used
// instead (which matters where cfg-strings are copied to other places).
const stdlibPrefix = 'stdlib::';

// The cfg-string of a data file in the standard data library.
export function libraryCfg(name: string): string {
  return stdlibPrefix + name;
}

// The cfg-string without the prefix of the standard data library.
export function withoutStdlib(cfg: string): string {
  const trimmed = cfg.trim();
  return trimmed.startsWith(stdlibPrefix)
    ? trimmed.slice(stdlibPrefix.length)
    : trimmed;
}

// The name of the data file of a cfg-string, as in the list of materials
// (for cfg-strings which are not of several phases or otherwise composed).
export function libraryName(cfg: string): string {
  return withoutStdlib(cfg.split(';')[0] ?? '').trim();
}

// The names of the data which a cfg-string is built on (data files or the
// like): one, or those of its phases if it is of the form "phases<...>".
export function dataNames(cfg: string): string[] {
  const data = (splitCfg(cfg)[0] ?? '').trim();
  const phases = /^phases\s*<(.*)>$/s.exec(data)?.[1];
  // The phases are separated by "&", and each is "fraction*cfg-string":
  const names = phases
    ? phases.split('&').map((phase) => {
        const cfgstr = phase.slice(phase.indexOf('*') + 1);
        return (cfgstr.split(';')[0] ?? '').trim();
      })
    : [data];
  return [...new Set(names.filter(Boolean))];
}
