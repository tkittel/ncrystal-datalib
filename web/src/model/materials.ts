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

// An entry found by a search. If some of the words searched for are only
// in the comments of the data file, the first line having one is given.
export interface FoundMaterial {
  entry: MaterialEntry;
  context?: string;
}

// How much a word counts by where it is found: the further up, the better.
const foundIn = { name: 100, description: 10, comments: 1 };

// The entries containing all words of the search text (ignoring case), in
// their name, their description, or the comments of the data file. Those
// with the words in their name come first, then those with them in the
// description, each in the order given.
export function searchMaterials(
  entries: MaterialEntry[],
  search: string,
): FoundMaterial[] {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return entries.map((entry) => ({ entry }));
  const found: (FoundMaterial & { score: number })[] = [];
  for (const entry of entries) {
    const name = entry.name.toLowerCase();
    const description = entry.description.toLowerCase();
    let score = 0;
    let context: string | undefined;
    for (const word of words) {
      if (name.includes(word)) score += foundIn.name;
      else if (description.includes(word)) score += foundIn.description;
      else {
        const line = entry.comments.find((c) => c.toLowerCase().includes(word));
        if (line === undefined) {
          score = 0;
          break;
        }
        score += foundIn.comments;
        context ??= line.trim();
      }
    }
    if (score > 0)
      found.push({ entry, score, ...(context ? { context } : {}) });
  }
  // (sorting keeps the order of entries with equal scores)
  return found
    .sort((a, b) => b.score - a.score)
    .map(({ score, ...rest }) => rest);
}

// Whether a search text is about gases, which are composed from formulas
// rather than taken from the list (apart from a few examples there).
export function searchesForGas(search: string): boolean {
  const words = search.toLowerCase().split(/\s+/);
  return words.some((w) => /^(gas(es|mix)?|air|vapou?r)$/.test(w));
}

// In cfg-strings, data files of the standard data library are marked with
// this prefix. Files with those names from elsewhere are then not used
// instead (which matters where cfg-strings are copied to other places).
const stdlibPrefix = 'stdlib::';

// The cfg-string of an entry in the list of materials: a data file in the
// standard data library, or one which already tells where it is from (as
// the data files of plugins do).
export function libraryCfg(name: string): string {
  return name.includes('::') ? name : stdlibPrefix + name;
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

// A heading of the list of materials, and the entries under it.
export interface MaterialGroup {
  // The plugin whose data files these are, if not the standard library.
  plugin?: string;
  found: FoundMaterial[];
}

// The list of materials in groups: first the data files of each plugin in
// use, in the order of the plugins, then the standard data library. Search
// results are not grouped, as they are in order of rank.
export function groupMaterials(
  found: FoundMaterial[],
  searching: boolean,
): MaterialGroup[] {
  if (searching) return [{ found }];
  const groups = new Map<string | undefined, FoundMaterial[]>();
  for (const f of found) {
    const list = groups.get(f.entry.plugin) ?? [];
    list.push(f);
    groups.set(f.entry.plugin, list);
  }
  const plugins = [...groups.keys()].filter((p) => p !== undefined);
  return [...plugins, undefined].flatMap((plugin) => {
    const list = groups.get(plugin);
    return list ? [{ ...(plugin ? { plugin } : {}), found: list }] : [];
  });
}
