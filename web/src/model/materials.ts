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

import type { SearchFacts } from '../data/searchindex';
import type { DecodedCfg, MaterialEntry } from '../engine/api';
import { meets, parseSearch, spellings } from './search';

// An entry found by a search. If some of the words searched for are only
// in the comments of the data file, the first line having one is given.
export interface FoundMaterial {
  entry: MaterialEntry;
  context?: string;
}

// How much a word counts by where it is found: the further up, the better.
const foundIn = { name: 100, description: 10, comments: 1 };

// The entries which meet the conditions of the search text (see
// parseSearch), and contain all its other words (ignoring case) in their
// name, their description, or the comments of the data file. Those with the
// words in their name come first, and so on, each in the order given.
// Entries of which nothing is known meet no conditions.
export function searchMaterials(
  entries: MaterialEntry[],
  search: string,
  facts: (entry: MaterialEntry) => SearchFacts | undefined = () => undefined,
): FoundMaterial[] {
  const { words, conditions } = parseSearch(search);
  const found: (FoundMaterial & { score: number })[] = [];
  for (const entry of entries) {
    if (conditions.length) {
      const known = facts(entry);
      if (!known || !conditions.every((c) => meets(known, c))) continue;
    }
    const name = entry.name.toLowerCase();
    const description = entry.description.toLowerCase();
    let score = 1;
    let context: string | undefined;
    for (const word of words) {
      const within = (t: string) => spellings(word).some((w) => t.includes(w));
      if (within(name)) score += foundIn.name;
      else if (within(description)) score += foundIn.description;
      else {
        const line = entry.comments.find((c) => within(c.toLowerCase()));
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

// The name of the data of a decoded cfg-string as in the list of materials
// (or as named by the user's files, or as typed), unless it has several
// phases.
export function libraryName(cfg: DecodedCfg): string | undefined {
  if (cfg.phases.length) return undefined;
  return cfg.dataName === libraryCfg(cfg.textDataName)
    ? cfg.textDataName
    : cfg.dataName;
}

// The names of the data which a decoded cfg-string is built on (data files
// or the like): one, or those of its phases.
export function dataNames(cfg: DecodedCfg): string[] {
  const names = cfg.phases.length
    ? cfg.phases.map((p) => p.cfg.dataName)
    : [cfg.dataName];
  return [...new Set(names)];
}

// The title of a data file: the first sentence of its comments, which can go
// on over a few lines.
export function materialTitle(comments: string[]): string {
  const lines = comments.map((l) => l.trim());
  const first = lines.findIndex((l) => l);
  let title = lines[first] ?? '';
  for (const line of lines.slice(first + 1, first + 3)) {
    if (!line || !/[,(]$/.test(title)) break;
    title += ` ${line}`;
  }
  return title.replace(/[.,:;]$/, '');
}

// A cfg-string as shown in texts: in quotes, which tell that it is a string
// to be used as is elsewhere.
export function quoted(cfg: string): string {
  return `"${cfg}"`;
}

// The text typed, without such quotes around it.
export const unquoted = (text: string) =>
  text
    .trim()
    .replace(/^"([^"]*)"$/, '$1')
    .trim();
