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

// Cfg-strings for what users often need, to look at or to copy.

import { quoted } from '../model/materials';
import { recipeGroups } from '../model/recipes';
import { CopyButton } from './CopyButton';

interface Props {
  // Shows a material, by its cfg-string.
  onSelect: (cfg: string) => void;
}

export function Recipes({ onSelect }: Props) {
  return (
    <section class="recipes" data-testid="recipes">
      <h2>Recipes</h2>
      <p class="lead">
        Cfg-strings for materials which are often needed. Choose one to look at
        it here, or copy it for your simulation. Most can be adapted: change the
        temperature, density, pressure or isotopes in the cfg-string, or in
        "Parameters" once it is shown.
      </p>
      {recipeGroups.map((g) => (
        <div key={g.title} class="recipe-group">
          <h3>{g.title}</h3>
          {g.intro && <p class="hint">{g.intro}</p>}
          <ul>
            {g.recipes.map((r) => (
              <li key={r.cfg}>
                <button
                  type="button"
                  class="recipe"
                  onClick={() => onSelect(r.cfg)}
                >
                  <strong>{r.label}</strong>
                  <code>{quoted(r.cfg)}</code>
                  {r.note && <span class="note">{r.note}</span>}
                </button>
                <CopyButton text={r.cfg} />
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
