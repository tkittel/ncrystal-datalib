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

import { type ComponentChildren, Fragment } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { searchIndex } from '../data/searchindex';
import type { MaterialEntry } from '../engine/api';
import { type FoundMaterial, searchMaterials } from '../model/materials';
import {
  type ComposeOffer,
  composeOffers,
  conditionHelp,
  parseSearch,
} from '../model/search';

interface Props {
  materials: MaterialEntry[];
  // Name of the entry to highlight, if any.
  selected: string | undefined;
  // Names of the entries which have validation plots.
  validated: Set<string>;
  onSelect: (name: string) => void;
  // The data files of all plugins which can be used, which searches also
  // find, and the call choosing one (which puts its plugin to use).
  fromPlugins: MaterialEntry[];
  onSelectPlugin: (entry: MaterialEntry) => void;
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

// Conditions to try, added to the search by a click.
const examples = [
  'is:crystal',
  'is:amorphous',
  'is:liquid',
  'is:gas',
  'system:cubic',
  'sg:225',
  'has:D',
];

const known = (e: MaterialEntry) => searchIndex[e.name];

// A search with a condition added (unless it is there already).
const added = (search: string, condition: string) =>
  search.split(/\s+/).includes(condition)
    ? search
    : `${search.trim()} ${condition}`.trim();

// Searchable list of the materials in the standard data library.
export function MaterialList({
  materials,
  selected,
  validated,
  onSelect,
  onCompose,
  fromPlugins,
  onSelectPlugin,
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
  // (only for searches)
  const ofPlugins = useMemo(
    () => (search.trim() ? searchMaterials(fromPlugins, search, known) : []),
    [fromPlugins, search],
  );
  const { unknown } = parseSearch(search);
  // (none while the list is still being loaded)
  const offered = materials.length
    ? composeOffers(
        search,
        [...shown, ...ofPlugins].map((f) => searchIndex[f.entry.name]),
      )
    : [];
  const entry = (
    { entry: m, context }: FoundMaterial,
    select: () => void,
    badge?: ComponentChildren,
  ) => (
    <li key={m.name}>
      <button
        type="button"
        class={m.name === selected ? 'entry selected' : 'entry'}
        onClick={select}
      >
        <span class="name">
          {m.plugin ? m.name.slice(m.name.lastIndexOf('/') + 1) : m.name}
          {badge}
        </span>
        <span class="description">{m.description}</span>
        {context && (
          <span class="context" title="From the notes in the data file">
            {context}
          </span>
        )}
      </button>
    </li>
  );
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
        {ofPlugins.length > 0 && `, and ${ofPlugins.length} of plugins`}
      </p>
      <p class="examples">
        Try:{' '}
        {examples.map((w, i) => (
          <Fragment key={w}>
            {i > 0 && ', '}
            <button
              type="button"
              class="link"
              title="Add this to the search"
              onClick={() => {
                setSearch(added(search, w));
                field.current?.focus();
              }}
            >
              {w}
            </button>
          </Fragment>
        ))}
      </p>
      {unknown.length > 0 && (
        <p class="unknown" data-testid="search-unknown">
          Not understood: {unknown.join(' ')}. The conditions are{' '}
          {conditionHelp}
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
        {shown.map((f) =>
          entry(
            f,
            () => onSelect(f.entry.name),
            validated.has(f.entry.name) && (
              <span class="badge" title="Has validation plots">
                validation
              </span>
            ),
          ),
        )}
        {ofPlugins.length > 0 && (
          <li class="group" data-testid="from-plugins">
            Data files of plugins (choosing one puts its plugin to use):
          </li>
        )}
        {ofPlugins.map((f) =>
          entry(
            f,
            () => onSelectPlugin(f.entry),
            <span class="badge">plugin {f.entry.plugin}</span>,
          ),
        )}
      </ul>
    </nav>
  );
}
