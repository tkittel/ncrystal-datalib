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
import { filterMaterials } from '../model/materials';

interface Props {
  materials: MaterialEntry[];
  // Name of the entry to highlight, if any.
  selected: string | undefined;
  // Names of the entries which have validation plots.
  validated: Set<string>;
  onSelect: (name: string) => void;
}

// Searchable list of the materials in the standard data library.
export function MaterialList({
  materials,
  selected,
  validated,
  onSelect,
}: Props) {
  const [search, setSearch] = useState('');
  const shown = useMemo(
    () => filterMaterials(materials, search),
    [materials, search],
  );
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
      <ul data-testid="material-list">
        {shown.map((m) => (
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
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
