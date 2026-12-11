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

import { useEffect, useState } from 'preact/hooks';
import { thumbnails } from '../data/thumbnails';
import type { Engine } from '../engine/api';
import { quoted } from '../model/materials';
import {
  densitiesWanted,
  fillFractions,
  type Phase,
  phasesCfg,
  usedCfgs,
} from '../model/phases';
import { CopyButton } from './CopyButton';
import { ThumbnailView } from './Thumbnail';
import { useEngineCall } from './useengine';

interface Props {
  // Finds the densities of the phases.
  engine: Engine;
  phases: Phase[];
  onPhases: (phases: Phase[]) => void;
  // Parameters of the material as a whole, as written in a cfg-string.
  params: string;
  onParams: (params: string) => void;
  // Whether the fractions are by mass rather than by volume.
  byMass: boolean;
  onByMass: (byMass: boolean) => void;
  // Called with the cfg-string of all phases together.
  onShow: (cfg: string) => void;
}

// Puts together a material of several phases, from cfg-strings made
// anywhere on the page.
export function PhasesPanel(props: Props) {
  const { engine, phases, onPhases, params, byMass, onShow } = props;
  // The densities (g/cm3) of the phases, or why there is none:
  const [densities, setDensities] = useState(
    () => new Map<string, number | string>(),
  );
  // The cfg-strings used which have phases themselves, as NCrystal tells
  // (the others stay meanwhile):
  const used = usedCfgs(phases).join('\n');
  const { value: nested } = useEngineCall(
    async (signal) => {
      const cfgs = used ? used.split('\n') : [];
      const multi = await Promise.all(
        cfgs.map((c) =>
          engine.decodeCfg(c, signal).then(
            (d) => d.phases.length > 0,
            () => false,
          ),
        ),
      );
      return new Set(cfgs.filter((_, i) => multi[i]));
    },
    [engine, used],
    true,
  );
  // (found one at a time, as each can take a while)
  const next = byMass
    ? densitiesWanted(phases, densities, nested)[0]
    : undefined;
  useEffect(() => {
    if (next === undefined) return;
    const abort = new AbortController();
    const found = (v: number | string) =>
      abort.signal.aborted || setDensities((d) => new Map(d).set(next, v));
    engine.materialInfo(next, { maxPlanes: 0 }, abort.signal).then(
      (info) => found(info.density),
      (e: Error) => found(e.message),
    );
    return () => abort.abort();
  }, [engine, next]);
  const result = phasesCfg(
    phases,
    params,
    byMass ? densities : undefined,
    nested,
  );
  const change = (i: number, p: Partial<Phase>) =>
    onPhases(phases.map((q, j) => (i === j ? { ...q, ...p } : q)));
  return (
    <section class="phases" data-testid="phases">
      {thumbnails.phases && <ThumbnailView thumbnail={thumbnails.phases} />}
      <h3>Phases</h3>
      <p class="hint">
        A material of several phases, each taking up a fraction of the volume
        (or of the mass). Add more with "Add as a phase" above, from a
        cfg-string made anywhere on the page, or with "Add a phase" or
        "Duplicate" here. Phases with a fraction of 0 are left out.
      </p>
      <label class="option">
        <input
          type="checkbox"
          checked={byMass}
          onChange={(ev) => props.onByMass(ev.currentTarget.checked)}
        />
        Fractions by mass (default is by volume)
      </label>
      <table>
        <thead>
          <tr>
            <th>cfg-string</th>
            <th>{byMass ? 'Mass fraction' : 'Volume fraction'}</th>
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
                  aria-label={`fraction of phase ${i + 1}`}
                  inputMode="decimal"
                  value={p.fraction}
                  onInput={(ev) =>
                    change(i, { fraction: ev.currentTarget.value })
                  }
                />
              </td>
              <td class="row-buttons">
                <button
                  type="button"
                  title="Add a copy of this phase below it, with a fraction of 0"
                  onClick={() =>
                    onPhases([
                      ...phases.slice(0, i + 1),
                      { ...p, fraction: '0' },
                      ...phases.slice(i + 1),
                    ])
                  }
                >
                  Duplicate
                </button>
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
      <label class="option wide">
        Parameters of the material as a whole{' '}
        <input
          aria-label="parameters of the material as a whole"
          spellcheck={false}
          autocomplete="off"
          placeholder="e.g. temp=200K;density=2gcm3"
          value={params}
          onInput={(ev) => props.onParams(ev.currentTarget.value)}
        />
      </label>
      {'cfg' in result ? (
        <p data-testid="phases-cfg">
          <code>{quoted(result.cfg)}</code>
        </p>
      ) : (
        <p class="hint" data-testid="phases-problem">
          {result.problem}
        </p>
      )}
      <div class="buttons">
        <button
          type="button"
          onClick={() => onPhases([...phases, { cfg: '', fraction: '0' }])}
        >
          Add a phase
        </button>
        <button
          type="button"
          disabled={'cfg' in result}
          onClick={() => onPhases(fillFractions(phases))}
        >
          Rescale fractions so they add up to 1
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
