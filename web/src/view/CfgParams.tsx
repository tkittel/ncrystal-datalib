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
import type {
  CfgDoc,
  CfgParam,
  CfgTokens,
  DecodedCfg,
  Engine,
} from '../engine/api';
import {
  arrangeParams,
  cfgText,
  dataTypes,
  decodedValue,
  defaultTexts,
  isEnabled,
  luxOptions,
  luxValue,
  paramNotes,
  setParams,
  setsPseudo,
  splitDescription,
  switches,
  typedValue,
  withParam,
} from '../model/cfgparams';
import { quoted } from '../model/materials';

interface Props {
  engine: Engine;
  // The cfg-string currently shown on the page.
  cfg: string;
  onChange: (cfg: string) => void;
  // Whether to show the parameters at first.
  open?: boolean;
}

// What the fields show: a cfg-string, its parts as written (as NCrystal
// normalises it, if it sets "pseudo" parameters), and as NCrystal decodes
// it.
interface Shown {
  cfg: string;
  tokens: CfgTokens;
  decoded: DecodedCfg;
}

// The parameters of the cfg-string, with their documentation from NCrystal.
// Changing one sets it in the cfg-string to the value typed, once NCrystal
// accepts it.
export function CfgParams({ engine, cfg, onChange, open }: Props) {
  const [doc, setDoc] = useState<CfgDoc>();
  const [groupsError, setGroupsError] = useState<string>();
  const [shown, setShown] = useState<Shown>();
  // The last made (shown at the next drawing), and the cfg-string now (for
  // answers which come after it changed):
  const latest = useRef<Shown>(undefined);
  const cfgNow = useRef(cfg);
  cfgNow.current = cfg;
  // (changes one after the other, each from what the one before made)
  const changes = useRef(Promise.resolve());
  // The parameter last changed, and what was wrong with its value:
  const [problem, setProblem] = useState<{ name: string; message: string }>();

  useEffect(() => {
    engine.cfgParams().then(
      (d) => setDoc(d),
      (e: Error) => setGroupsError(e.message),
    );
  }, [engine]);

  useEffect(() => {
    // (nothing new for the cfg-string made here)
    if (latest.current?.cfg === cfg) return;
    const abort = new AbortController();
    setProblem(undefined);
    const show = (s: Shown | undefined) => {
      if (abort.signal.aborted) return;
      latest.current = s;
      setShown(s);
    };
    const { signal } = abort;
    const tokensOf = async () => {
      const [tokens, docs] = await Promise.all([
        engine.tokeniseCfg(cfg, signal),
        engine.cfgParams(),
      ]);
      if (!setsPseudo(tokens, docs.groups)) return tokens;
      return engine.tokeniseCfg(await engine.normaliseCfg(cfg, signal), signal);
    };
    Promise.all([tokensOf(), engine.decodeCfg(cfg, signal)]).then(
      ([tokens, decoded]) => show({ cfg, tokens, decoded }),
      () => show(undefined),
    );
    return () => abort.abort();
  }, [engine, cfg]);

  if (groupsError)
    return (
      <p class="status" data-state="error">
        Could not get the parameters of cfg-strings from NCrystal: {groupsError}
      </p>
    );
  if (!shown || !doc) return null;
  const luxParts = doc.luxury.params;
  const params = setParams(shown.tokens);

  const change = (name: string, value: string | null) => {
    changes.current = changes.current.then(async () => {
      const from = latest.current;
      if (!from || from.cfg !== cfgNow.current) return;
      const tokens = withParam(
        from.tokens,
        name,
        value,
        name === 'lux' ? luxParts : [],
      );
      const next = cfgText(tokens);
      try {
        // (NCrystal checks it)
        const decoded = await engine.decodeCfg(next);
        if (cfgNow.current !== from.cfg) return;
        latest.current = { cfg: next, tokens, decoded };
        cfgNow.current = next;
        setProblem(undefined);
        setShown(latest.current);
        if (next !== from.cfg) onChange(next);
      } catch (e) {
        if (cfgNow.current === from.cfg)
          setProblem({ name, message: (e as Error).message });
      }
    });
  };

  const arranged = arrangeParams(doc, dataTypes(shown.decoded), params);
  const byName = new Map(
    doc.groups.flatMap((g) => g.params).map((p) => [p.name, p]),
  );
  const row = (p: CfgParam) => (
    <ParamRow
      key={p.name}
      param={p}
      value={params.get(p.name)}
      decoded={
        luxParts.includes(p.name) || p.type === 'boolean'
          ? decodedValue(shown.decoded, p)
          : undefined
      }
      lux={
        p.name === 'lux'
          ? {
              shown: luxValue(
                shown.decoded,
                luxParts.flatMap((n) => byName.get(n) ?? []),
              ),
              options: luxOptions(doc.luxury),
            }
          : undefined
      }
      problem={problem?.name === p.name ? problem.message : undefined}
      onChange={(value) => change(p.name, value)}
    />
  );

  return (
    <details class="params" data-testid="cfg-params" open={open}>
      <summary>
        Parameters
        {params.size > 0 && ` (${params.size} changed)`}
      </summary>
      <p class="hint">
        {shown.tokens.phases.length
          ? 'The parameters which can follow the phases in a cfg-string, for the material as a whole.'
          : 'The parameters which can follow the name of the data in a cfg-string.'}{' '}
        Empty fields have their default values.
      </p>
      {arranged.map((group) =>
        group.title ? (
          <details key={group.title} class="group" open={group.open}>
            <summary>{group.title}</summary>
            {group.params.map(row)}
          </details>
        ) : (
          <div key="" class="group">
            {group.params.map(row)}
          </div>
        ),
      )}
    </details>
  );
}

interface RowProps {
  param: CfgParam;
  // The value in the cfg-string, if the parameter is set there.
  value: string | undefined;
  // The value NCrystal decodes, for those set by others (shown when not
  // set itself) and for boolean ones.
  decoded?: string | undefined;
  // For lux: the value NCrystal decodes (or the values it sets as text),
  // and the levels offered.
  lux?: LuxProps | undefined;
  problem: string | undefined;
  onChange: (value: string | null) => void;
}

function ParamRow({ param, value, decoded, lux, problem, onChange }: RowProps) {
  const [draft, setDraft] = useState(value ?? '');
  useEffect(() => setDraft(value ?? ''), [value]);
  // (leaving a field as it was changes nothing)
  const commit = () =>
    (draft !== (value ?? '') || problem) && onChange(typedValue(param, draft));
  const [first, rest] = splitDescription(param.description);
  const id = `param-${param.name}`;
  const flag = param.type === 'boolean';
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
        decoded ?? defaultTexts[param.name] ?? (param.defaultValue || 'not set')
      }
      value={on ? draft : ''}
      onInput={(ev) => setDraft(ev.currentTarget.value)}
      onBlur={commit}
      onKeyDown={(ev) => {
        if (ev.key === 'Enter') commit();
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
      {lux ? (
        <LuxChoice id={id} param={param} {...lux} onChange={onChange} />
      ) : flag ? (
        <input
          id={id}
          type="checkbox"
          checked={isEnabled(decoded)}
          // (where the phases differ)
          indeterminate={decoded === undefined}
          onChange={(ev) => {
            const v = ev.currentTarget.checked ? '1' : '0';
            // (one which the phases set is set for all of them)
            onChange(value === undefined ? v : typedValue(param, v));
          }}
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

interface LuxProps {
  shown: { value: string } | { text: string };
  options: ReturnType<typeof luxOptions>;
}

function LuxChoice({
  id,
  param,
  shown,
  options,
  onChange,
}: LuxProps & {
  id: string;
  param: CfgParam;
  onChange: (value: string | null) => void;
}) {
  const value = 'value' in shown ? shown.value : '';
  const special = options.find((l) => l.value === value)?.special;
  return (
    <span class="lux" data-special={special}>
      <select
        id={id}
        value={value}
        onChange={(ev) => onChange(typedValue(param, ev.currentTarget.value))}
      >
        {'text' in shown && <option value="">{quoted(shown.text)}</option>}
        {options.map((l) => (
          <option key={l.value} value={l.value}>
            {l.label}
          </option>
        ))}
      </select>
    </span>
  );
}
