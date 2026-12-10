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

import { useEffect, useRef, useState } from 'preact/hooks';
import type { CfgParam, CfgParamGroup, Engine } from '../engine/api';
import {
  arrangeParams,
  defaultTexts,
  editableGroups,
  isEnabled,
  paramNotes,
  parseCfg,
  splitDescription,
  switches,
  typedValue,
  withParam,
} from '../model/cfgparams';

interface Props {
  engine: Engine;
  // The cfg-string currently shown on the page.
  cfg: string;
  onChange: (cfg: string) => void;
  // Whether to show the parameters at first.
  open?: boolean;
}

// The parameters of the cfg-string, with their documentation from NCrystal.
// Changing one gives a new cfg-string.
export function CfgParams({ engine, cfg, onChange, open }: Props) {
  const [groups, setGroups] = useState<CfgParamGroup[]>([]);
  const [groupsError, setGroupsError] = useState<string>();
  // The cfg-string in standard form (if it is valid), with the cfg-string
  // it is of:
  const [norm, setNorm] = useState<{ cfg: string; text?: string }>();
  // (for answers which come after the cfg-string changed)
  const cfgNow = useRef(cfg);
  cfgNow.current = cfg;
  // The edits of parameters, one after the other:
  const edits = useRef<Promise<string | undefined>>(undefined);
  // The parameter last changed, and what was wrong with its value:
  const [problem, setProblem] = useState<{ name: string; message: string }>();

  useEffect(() => {
    engine.cfgParams().then(
      (g) => setGroups(editableGroups(g)),
      (e: Error) => setGroupsError(e.message),
    );
  }, [engine]);

  useEffect(() => {
    const abort = new AbortController();
    setProblem(undefined);
    engine.normaliseCfg(cfg, abort.signal).then(
      (text) => abort.signal.aborted || setNorm({ cfg, text }),
      () => abort.signal.aborted || setNorm({ cfg }),
    );
    return () => abort.abort();
  }, [engine, cfg]);

  if (groupsError)
    return (
      <p class="status" data-state="error">
        Could not get the parameters of cfg-strings from NCrystal: {groupsError}
      </p>
    );
  const normalised = norm?.text;
  if (normalised === undefined) return null;
  const { data, params } = parseCfg(normalised);

  // (only for the cfg-string shown, not one before it; an edit made before
  // the answer to the one before starts from that answer)
  const change = (name: string, value: string | null) => {
    if (norm?.cfg !== cfg) return;
    const start = cfg;
    const before = edits.current ?? Promise.resolve(undefined);
    edits.current = before.then(async (last) => {
      // (from the result of the edit before, unless the cfg-string was
      // changed elsewhere meanwhile)
      const now = cfgNow.current;
      const from = now === last ? last : now === start ? normalised : undefined;
      if (from === undefined) return last;
      if ((parseCfg(from).params.get(name) ?? null) === value) return from;
      try {
        const next = await engine.normaliseCfg(withParam(from, name, value));
        if (cfgNow.current !== now) return last;
        setProblem(undefined);
        setNorm({ cfg: next, text: next });
        cfgNow.current = next;
        onChange(next);
        return next;
      } catch (e) {
        if (cfgNow.current === now)
          setProblem({ name, message: (e as Error).message });
        return from;
      }
    });
  };

  return (
    <details class="params" data-testid="cfg-params" open={open}>
      <summary>
        Parameters
        {params.size > 0 && ` (${params.size} changed)`}
      </summary>
      <p class="hint">
        The parameters which can follow the name of the data in a cfg-string.
        Empty fields have their default values.
      </p>
      {arrangeParams(groups, data, params).map((group) => (
        <details key={group.title} class="group" open={group.open}>
          <summary>{group.title}</summary>
          {group.params.map((p) => (
            <ParamRow
              key={`${p.name}=${params.get(p.name)}`}
              param={p}
              value={params.get(p.name)}
              problem={problem?.name === p.name ? problem.message : undefined}
              onChange={(value) => change(p.name, value)}
            />
          ))}
        </details>
      ))}
    </details>
  );
}

interface RowProps {
  param: CfgParam;
  // The value in the cfg-string, if the parameter is set there.
  value: string | undefined;
  problem: string | undefined;
  onChange: (value: string | null) => void;
}

function ParamRow({ param, value, problem, onChange }: RowProps) {
  const [draft, setDraft] = useState(value ?? '');
  const [first, rest] = splitDescription(param.description);
  const id = `param-${param.name}`;
  const flag = param.type === 'boolean';
  const enabled = isEnabled(param, value);
  const toggle = switches[param.name];
  const on = !toggle?.offValues.includes(value ?? '');
  const field = (
    <input
      id={toggle ? `${id}-value` : id}
      aria-label={toggle ? `${param.name} value` : undefined}
      spellcheck={false}
      autocomplete="off"
      disabled={!on}
      placeholder={
        defaultTexts[param.name] ?? (param.defaultValue || 'not set')
      }
      value={on ? draft : ''}
      onInput={(ev) => setDraft(ev.currentTarget.value)}
      onBlur={() => onChange(typedValue(param, draft))}
      onKeyDown={(ev) => {
        if (ev.key === 'Enter') onChange(typedValue(param, draft));
      }}
    />
  );

  return (
    <div class="param" data-set={value !== undefined}>
      <label for={id}>
        <code>{param.name}</code>
        {paramNotes[param.name] && (
          <span class="param-note"> ({paramNotes[param.name]})</span>
        )}
      </label>
      {flag ? (
        <input
          id={id}
          type="checkbox"
          checked={enabled}
          onChange={(ev) =>
            onChange(typedValue(param, ev.currentTarget.checked ? '1' : '0'))
          }
        />
      ) : toggle ? (
        <span class="switch">
          <input
            id={id}
            type="checkbox"
            checked={on}
            onChange={(ev) =>
              onChange(ev.currentTarget.checked ? null : toggle.off)
            }
          />
          {field}
        </span>
      ) : (
        field
      )}
      {value !== undefined && (
        <button
          type="button"
          title="Back to the default value"
          onClick={() => onChange(null)}
        >
          Reset
        </button>
      )}
      <div class="about">
        {problem && <p class="problem">{problem}</p>}
        {rest ? (
          <details>
            <summary>{first}</summary>
            {rest}
          </details>
        ) : (
          first
        )}
        {param.units && <p>Units: {param.units}.</p>}
      </div>
    </div>
  );
}
