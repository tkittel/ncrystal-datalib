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

import { Fragment } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { searchIndex } from '../data/searchindex';
import type { MaterialEntry } from '../engine/api';
import { searchMaterials } from '../model/materials';
import { type ComposeOffer, composeOffers, factWords } from '../model/search';

interface Props {
  materials: MaterialEntry[];
  // Name of the entry to highlight, if any.
  selected: string | undefined;
  // Names of the entries which have validation plots.
  validated: Set<string>;
  onSelect: (name: string) => void;
  // Called to go to a form composing a material instead.
  onCompose: (kind: ComposeOffer) => void;
  // The search field gets the focus when this changes (from 0).
  focusSearch?: number;
}

// Offered before what a search finds:
const offers: Record<ComposeOffer, { title: string; text: string }> = {
  gasmix: {
    title: 'Gas mixture of your choice',
    text: 'Any gases, at any pressure and temperature, made by NCrystal from their formulas.',
  },
  solid: {
    title: 'Non-crystalline solid of your choice',
    text: 'Any chemical formula and density (such as a glass), made by NCrystal.',
  },
};

// Searches to try, shown while the search field is empty.
const examples = ['liquid', 'gas', 'amorphous', 'cubic', 'deuterium'];

// The words for what is known of each entry (none for unknown ones).
const knownWords = new Map(
  Object.entries(searchIndex).map(([name, f]) => [name, factWords(f)]),
);
const known = (e: MaterialEntry) => knownWords.get(e.name) ?? [];

// Searchable list of the materials in the standard data library.
export function MaterialList({
  materials,
  selected,
  validated,
  onSelect,
  onCompose,
  focusSearch = 0,
}: Props) {
  const [search, setSearch] = useState('');
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (focusSearch) field.current?.focus();
  }, [focusSearch]);
  const shown = useMemo(
    () => searchMaterials(materials, search, known),
    [materials, search],
  );
  // (none while the list is still being loaded)
  const offered = materials.length
    ? composeOffers(
        search,
        shown.map((f) => searchIndex[f.entry.name]),
      )
    : [];
  return (
    <nav class="materials">
      <input
        ref={field}
        type="search"
        placeholder="Search materials"
        aria-label="Search materials"
        value={search}
        onInput={(ev) => setSearch(ev.currentTarget.value)}
      />
      <p class="count">
        {shown.length} of {materials.length} materials
      </p>
      {!search.trim() && (
        <p class="examples">
          Try:{' '}
          {examples.map((w, i) => (
            <Fragment key={w}>
              {i > 0 && ', '}
              <button type="button" class="link" onClick={() => setSearch(w)}>
                {w}
              </button>
            </Fragment>
          ))}
        </p>
      )}
      <ul data-testid="material-list">
        {offered.map((kind) => (
          <li key={kind}>
            <button
              type="button"
              class="entry offer"
              data-testid={`offer-${kind}`}
              onClick={() => onCompose(kind)}
            >
              <span class="name">{offers[kind].title} →</span>
              <span class="description">{offers[kind].text}</span>
            </button>
          </li>
        ))}
        {shown.map(({ entry: m, context }) => (
          <li key={m.name}>
            <button
              type="button"
              class={m.name === selected ? 'entry selected' : 'entry'}
              onClick={() => onSelect(m.name)}
            >
              <span class="name">
                {m.name}
                {validated.has(m.name) && (
                  <span class="badge" title="Has validation plots">
                    validation
                  </span>
                )}
              </span>
              <span class="description">{m.description}</span>
              {context && (
                <span class="context" title="From the notes in the data file">
                  {context}
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
