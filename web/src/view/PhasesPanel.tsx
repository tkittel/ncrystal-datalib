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

import { fillFractions, type Phase, phasesCfg } from '../model/phases';
import { CopyButton } from './CopyButton';

interface Props {
  phases: Phase[];
  onPhases: (phases: Phase[]) => void;
  // Called with the cfg-string of all phases together.
  onShow: (cfg: string) => void;
}

// Puts together a material of several phases, from cfg-strings made
// anywhere on the page.
export function PhasesPanel({ phases, onPhases, onShow }: Props) {
  const result = phasesCfg(phases);
  const change = (i: number, p: Partial<Phase>) =>
    onPhases(phases.map((q, j) => (i === j ? { ...q, ...p } : q)));
  return (
    <section class="phases" data-testid="phases">
      <h3>Phases</h3>
      <p class="hint">
        A material of several phases, each taking up a fraction of the volume.
        Add more with "Add as a phase" above, from a cfg-string made anywhere on
        the page.
      </p>
      <table>
        <thead>
          <tr>
            <th>cfg-string</th>
            <th>Volume fraction</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {phases.map((p, i) => (
            <tr key={i} class={Number(p.fraction) > 0 ? undefined : 'unused'}>
              <td class="wide">
                <input
                  aria-label={`cfg-string of phase ${i + 1}`}
                  spellcheck={false}
                  autocomplete="off"
                  value={p.cfg}
                  onInput={(ev) => change(i, { cfg: ev.currentTarget.value })}
                />
              </td>
              <td>
                <input
                  class="fraction"
                  aria-label={`volume fraction of phase ${i + 1}`}
                  inputMode="decimal"
                  value={p.fraction}
                  onInput={(ev) =>
                    change(i, { fraction: ev.currentTarget.value })
                  }
                />
              </td>
              <td>
                <button
                  type="button"
                  onClick={() => onPhases(phases.filter((_, j) => j !== i))}
                >
                  Remove
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {'cfg' in result ? (
        <p data-testid="phases-cfg">
          <code>{result.cfg}</code>
        </p>
      ) : (
        <p class="hint" data-testid="phases-problem">
          {result.problem}
        </p>
      )}
      <div class="buttons">
        <button
          type="button"
          disabled={'cfg' in result}
          onClick={() => onPhases(fillFractions(phases))}
        >
          Make the fractions add up to 1
        </button>
        <button
          type="button"
          disabled={!('cfg' in result)}
          onClick={() => 'cfg' in result && onShow(result.cfg)}
        >
          Show
        </button>
        {'cfg' in result && <CopyButton text={result.cfg} />}
        <button type="button" onClick={() => onPhases([])}>
          Remove all
        </button>
      </div>
    </section>
  );
}
