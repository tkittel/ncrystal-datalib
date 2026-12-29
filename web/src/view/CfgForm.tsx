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
import type { Engine } from '../engine/api';
import { unquoted } from '../model/materials';
import { editablePhases, type Phase } from '../model/phases';
import { CopyButton } from './CopyButton';
import { useEngineCall } from './useengine';

interface Props {
  // Tells whether the cfg-string typed has phases.
  engine: Engine;
  // The cfg-string shown, if any, and how to show another.
  cfg?: string;
  onCfg: (cfg: string | undefined) => void;
  // Adds a phase, or starts again with the phases of a cfg-string.
  onAddPhase: (phase: Phase) => void;
  onEditPhases: (phases: Phase[], params: string) => void;
}

// The cfg-string, which can be edited and then shown.
export function CfgForm(props: Props) {
  const { engine, cfg, onCfg, onAddPhase, onEditPhases } = props;
  const [draft, setDraft] = useState(cfg ?? '');
  useEffect(() => setDraft(cfg ?? ''), [cfg]);
  const { value: tokens } = useEngineCall(
    !!draft.trim() && ((signal) => engine.tokeniseCfg(unquoted(draft), signal)),
    [engine, draft],
  );
  const phases = tokens && editablePhases(tokens);
  return (
    <form
      class="cfg"
      onSubmit={(ev) => {
        ev.preventDefault();
        onCfg(unquoted(draft) || undefined);
      }}
    >
      <label for="cfg">cfg-string</label>
      <input
        id="cfg"
        data-testid="cfg-input"
        spellcheck={false}
        autocomplete="off"
        value={draft}
        placeholder="choose a material, or type e.g. Al_sg225.ncmat;temp=200K"
        onInput={(ev) => setDraft(ev.currentTarget.value)}
      />
      <button type="submit">Show</button>
      <CopyButton text={draft} />
      {phases ? (
        <button
          type="button"
          onClick={() => onEditPhases(phases.phases, phases.params)}
        >
          Edit the phases
        </button>
      ) : (
        <button
          type="button"
          title="Add the cfg-string to a material of several phases"
          disabled={!draft.trim()}
          onClick={() => onAddPhase({ cfg: unquoted(draft), fraction: '0' })}
        >
          Add as a phase
        </button>
      )}
    </form>
  );
}
