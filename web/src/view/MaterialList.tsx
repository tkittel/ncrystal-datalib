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

import { useMemo, useState } from 'preact/hooks';
import type { MaterialEntry } from '../engine/api';
import {
  groupMaterials,
  searchesForGas,
  searchMaterials,
} from '../model/materials';
import { pluginFileName } from '../model/plugins';

interface Props {
  materials: MaterialEntry[];
  // Name of the entry to highlight, if any.
  selected: string | undefined;
  // Names of the entries which have validation plots.
  validated: Set<string>;
  onSelect: (name: string) => void;
  // Called to go where materials are composed instead.
  onCompose: () => void;
}

// Searchable list of the materials in the standard data library, and of
// the data files of the plugins in use.
export function MaterialList({
  materials,
  selected,
  validated,
  onSelect,
  onCompose,
}: Props) {
  const [search, setSearch] = useState('');
  const shown = useMemo(
    () => searchMaterials(materials, search),
    [materials, search],
  );
  const groups = groupMaterials(shown, search.trim() !== '');
  // (headings only when there is more than the standard library)
  const headed = groups.length > 1;
  return (
    <nav class="materials">
      <input
        type="search"
        placeholder="Search materials"
        aria-label="Search materials"
        value={search}
        onInput={(ev) => setSearch(ev.currentTarget.value)}
      />
      <p class="count">
        {shown.length} of {materials.length} materials
      </p>
      {(searchesForGas(search) || shown.length === 0) && (
        <p class="pointer" data-testid="compose-pointer">
          {shown.length === 0
            ? 'Materials which are not in the list can often be defined from' +
              ' their chemical formula and density.'
            : 'Gases and their mixtures can be defined for any composition,' +
              ' pressure and temperature.'}{' '}
          <button type="button" onClick={onCompose}>
            Compose a material
          </button>
        </p>
      )}
      <ul data-testid="material-list">
        {groups.flatMap((g) => [
          ...(headed
            ? [
                <li key={`group ${g.plugin ?? ''}`} class="group">
                  {g.plugin ? (
                    <>
                      Plugin {g.plugin} <code>plugins::{g.plugin}/</code>
                    </>
                  ) : (
                    <>
                      Standard data library <code>stdlib::</code>
                    </>
                  )}
                </li>,
              ]
            : []),
          ...g.found.map(({ entry: m, context }) => (
            <li key={m.name}>
              <button
                type="button"
                class={m.name === selected ? 'entry selected' : 'entry'}
                onClick={() => onSelect(m.name)}
              >
                <span class="name">
                  {pluginFileName(m.name)}
                  {m.plugin && (
                    <span class="badge" title={`From the plugin ${m.plugin}`}>
                      {m.plugin}
                    </span>
                  )}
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
          )),
        ])}
      </ul>
    </nav>
  );
}
