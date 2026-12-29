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

import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { CfgTokens, CrossSections, Engine } from '../engine/api';
import { quoted } from '../model/materials';
import type { Axis } from '../model/plot';
import {
  type AxisChoice,
  type AxisChoices,
  type CfgXs,
  comparisonPlot,
  defaultXVar,
  hasAxisChoices,
  noAxisChoices,
  type ScatterComponent,
  withAxisChoices,
  type XVar,
  xsPlot,
} from '../model/xsplot';
import { CopyButton } from './CopyButton';
import { ekinGrid } from './crosssections';
import { PlotView } from './PlotView';
import type { PlotRanges } from './plotadapter';
import { RockingCurve } from './RockingCurve';
import { useEngineCall } from './useengine';

// How the cross sections are plotted.
export interface XsOptions {
  xvar: XVar;
  // Whether absorption is included (when comparing, whether the total cross
  // sections are compared rather than the scattering ones).
  absorption: boolean;
  // The scales and ranges of the axes, where chosen.
  axes: AxisChoices;
}

interface Props {
  engine: Engine;
  // The cfg-string currently shown on the page, with its results.
  cfg: string;
  // (undefined while being calculated)
  xs: CrossSections | undefined;
  components: ScatterComponent[];
  // Whether all parts of the scattering are among them.
  complete: boolean;
  // Whether the cross sections depend on the direction of the neutrons.
  oriented: boolean;
  // The cfg-strings whose curves are kept for comparison.
  kept: string[];
  onKept: (kept: string[]) => void;
  // Makes a cfg-string the one shown on the page.
  onSelect: (cfg: string) => void;
  options: XsOptions;
  onOptions: (options: XsOptions) => void;
}

type Compared = CfgXs & { tokens: CfgTokens };

// The parts of the standard form of a cfg-string, which are compared.
const standardParts = async (
  engine: Engine,
  cfg: string,
  signal?: AbortSignal,
): Promise<CfgTokens> =>
  engine.tokeniseCfg(await engine.normaliseCfg(cfg, signal), signal);

// Cross sections of a cfg-string: its total, scattering and absorption
// cross sections with the parts of the scattering, or, when curves are
// kept, one cross section compared between cfg-strings.
export function XsSection(props: Props) {
  const { engine, cfg, xs, components, kept, options } = props;
  // Results so far, so that changes to the list cost no new calculations:
  const cache = useRef(new Map<string, CrossSections>());
  if (xs) cache.current.set(cfg, xs);
  // The results for the curves kept, each as soon as it is ready (one which
  // fails hides no other), for the engine they are of:
  const [results, setResults] = useState({
    engine,
    of: new Map<string, Compared | { error: string }>(),
  });
  // (each cancelled when dropped, and all with the view)
  const started = useRef({ engine, of: new Map<string, AbortController>() });
  useEffect(
    () => () => {
      for (const a of started.current.of.values()) a.abort();
      started.current.of.clear();
    },
    [engine],
  );
  useEffect(() => {
    if (started.current.engine !== engine)
      started.current = { engine, of: new Map() };
    const { of } = started.current;
    for (const [k, a] of of)
      if (!kept.includes(k)) {
        a.abort();
        of.delete(k);
      }
    for (const k of kept) {
      if (of.has(k)) continue;
      const abort = new AbortController();
      of.set(k, abort);
      const done = (r: Compared | { error: string }) =>
        abort.signal.aborted ||
        setResults((now) => {
          const of = now.engine === engine ? now.of : new Map();
          return { engine, of: new Map(of).set(k, r) };
        });
      Promise.all([
        cache.current.get(k) ?? engine.crossSections(k, ekinGrid, abort.signal),
        standardParts(engine, k, abort.signal),
      ]).then(
        ([res, tokens]) => {
          cache.current.set(k, res);
          done({ cfg: k, xs: res, tokens });
        },
        (e: Error) => done({ error: e.message }),
      );
    }
  }, [engine, kept]);
  const { others, errors } = useMemo(() => {
    const known = results.engine === engine ? results.of : new Map();
    const of = (k: string) => known.get(k);
    return {
      others: kept.flatMap((k) => {
        const r = of(k);
        return r && 'cfg' in r ? [r] : [];
      }),
      errors: kept.flatMap((k) => {
        const r = of(k);
        return r && 'error' in r ? [{ cfg: k, message: r.error }] : [];
      }),
    };
  }, [results, engine, kept]);

  const { value: tokens } = useEngineCall(
    (signal) => standardParts(engine, cfg, signal),
    [engine, cfg],
  );

  // The curves to compare: those kept, and the one of the page.
  const curves = useMemo(() => {
    const ready = others.filter((o) => kept.includes(o.cfg));
    return kept.includes(cfg) || !xs || !tokens
      ? ready
      : [...ready, { cfg, xs, tokens }];
  }, [others, kept, cfg, xs, tokens]);
  const comparing = kept.some((k) => k !== cfg);
  // The curves kept which are hidden for now:
  const [hidden, setHidden] = useState<string[]>([]);
  const { xvar, absorption, axes } = options;
  // The curves kept which are still being calculated:
  const pending = kept.filter(
    (k) => !others.some((o) => o.cfg === k) && !errors.some((e) => e.cfg === k),
  );
  const [ranges, setRanges] = useState<PlotRanges>();
  const single = useMemo(
    () =>
      xs && {
        ...xsPlot(xs, xvar, quoted(cfg), components, absorption),
        legendRoom: 1,
        // (the view stays when absorption is included or not)
        keepZoom: `${cfg} ${xvar}`,
      },
    [xs, xvar, cfg, components, absorption],
  );
  const comparison = useMemo(
    () =>
      comparing && curves.length
        ? {
            ...comparisonPlot(
              curves.map((c) => ({
                ...c,
                colour: kept.includes(c.cfg)
                  ? kept.indexOf(c.cfg)
                  : kept.length,
                hidden: hidden.includes(c.cfg),
              })),
              xvar,
              absorption,
            ),
            legendRoom: pending.length ? 2 : 1,
            keepZoom: `compare ${xvar}`,
          }
        : undefined,
    [comparing, curves, kept, hidden, xvar, absorption, pending.length],
  );
  const plot = useMemo(() => {
    const p = comparing ? comparison : single;
    return p && withAxisChoices(p, axes);
  }, [comparing, comparison, single, axes]);

  return (
    <>
      <div class="compare" data-testid="compare">
        <button
          type="button"
          data-testid="keep"
          disabled={kept.includes(cfg) || props.oriented}
          onClick={() => props.onKept([...kept, cfg])}
        >
          Keep cfg-string for comparison
        </button>
        {kept.length === 0 ? (
          <span class="hint">
            Then change the cfg-string (e.g. its temperature) to compare the
            two.
          </span>
        ) : (
          <button type="button" onClick={() => props.onKept([])}>
            Drop all
          </button>
        )}
        <ul data-testid="kept">
          {kept.map((k) => (
            <li key={k}>
              <input
                type="checkbox"
                aria-label={`Show the curve of ${quoted(k)}`}
                checked={!hidden.includes(k)}
                onChange={(e) =>
                  setHidden(
                    e.currentTarget.checked
                      ? hidden.filter((h) => h !== k)
                      : [...hidden, k],
                  )
                }
              />
              <button
                type="button"
                class={k === cfg ? 'entry selected' : 'entry'}
                data-pending={pending.includes(k)}
                title="Show this cfg-string"
                onClick={() => props.onSelect(k)}
              >
                {quoted(k)}
              </button>
              <span class="keptactions">
                <CopyButton text={k} />
                <button
                  type="button"
                  title="Drop this curve"
                  onClick={() => props.onKept(kept.filter((o) => o !== k))}
                >
                  Drop
                </button>
              </span>
            </li>
          ))}
        </ul>
      </div>
      {errors.map((e) => (
        <p key={e.cfg} class="status" data-state="error">
          {`Error in ${quoted(e.cfg)}: ${e.message}`}
        </p>
      ))}
      {props.oriented && <RockingCurve engine={engine} cfg={cfg} />}
      {(comparing || !props.oriented) && (
        <PlotView
          spec={plot}
          testid="xs-plot"
          partial={comparing ? pending.length > 0 : !props.complete}
          legendControls={
            <>
              {comparing && pending.length > 0 && (
                <span class="pending" data-testid="pending">
                  {`Calculating ${pending.length} more...`}
                </span>
              )}
              <label class="check">
                <input
                  type="checkbox"
                  checked={absorption}
                  onChange={(e) =>
                    props.onOptions({
                      ...options,
                      absorption: e.currentTarget.checked,
                    })
                  }
                />
                Include absorption
              </label>
            </>
          }
          onRanges={setRanges}
          changed={hasAxisChoices(axes) || xvar !== defaultXVar}
          onReset={() =>
            props.onOptions({
              ...options,
              xvar: defaultXVar,
              axes: noAxisChoices,
            })
          }
          controls={
            plot && (
              <>
                <XVarChoice
                  value={options.xvar}
                  onChange={(xvar) =>
                    props.onOptions({ ...options, xvar, axes: noAxisChoices })
                  }
                />
                <AxesControls
                  x={plot.x}
                  y={plot.y}
                  ranges={ranges}
                  choices={axes}
                  onChange={(a) => props.onOptions({ ...options, axes: a })}
                />
              </>
            )
          }
        />
      )}
    </>
  );
}

// The choice of what cross sections are plotted against.
export function XVarChoice({
  value,
  onChange,
}: {
  value: XVar;
  onChange: (xvar: XVar) => void;
}) {
  return (
    <fieldset class="xvar">
      <legend>Plot against</legend>
      {(['wavelength', 'energy'] as const).map((v) => (
        <label key={v}>
          <input
            type="radio"
            name="xvar"
            checked={value === v}
            onChange={() => onChange(v)}
          />
          {v}
        </label>
      ))}
    </fieldset>
  );
}

// A number as shown in a field: short, but enough for a range.
function fieldNumber(v: number | undefined): string {
  if (v === undefined || !Number.isFinite(v)) return '';
  const a = Math.abs(v);
  return a && (a < 1e-3 || a >= 1e5)
    ? v
        .toExponential(3)
        .replace(/\.?0+e/, 'e')
        .replace('e+', 'e')
    : String(Number(v.toPrecision(4)));
}

// A field for an end of the range of an axis, which shows the end shown
// until something else is typed. Empty means fitting it to the curves.
function RangeEnd(props: {
  label: string;
  shown: number | undefined;
  log: boolean;
  onEnd: (v: number | null) => void;
}) {
  const { shown } = props;
  const [text, setText] = useState(fieldNumber(shown));
  const [bad, setBad] = useState(false);
  useEffect(() => {
    setText(fieldNumber(shown));
    setBad(false);
  }, [shown]);
  const commit = () => {
    const t = text.trim();
    const v = Number(t);
    const ok = !t || (Number.isFinite(v) && !(props.log && v <= 0));
    setBad(!ok);
    if (ok) props.onEnd(t ? v : null);
  };
  return (
    <input
      type="text"
      inputMode="decimal"
      aria-label={props.label}
      value={text}
      aria-invalid={bad}
      title={`${props.log ? 'A number above zero' : 'A number'} (clear it to fit this end to the curves)`}
      onInput={(e) => setText(e.currentTarget.value)}
      onChange={commit}
    />
  );
}

// The range of an axis, as two fields.
function AxisRange(props: {
  name: 'x' | 'y';
  axis: Axis;
  shown: [number, number] | undefined;
  choice: AxisChoice;
  onChange: (c: AxisChoice) => void;
}) {
  const { name, axis, shown, choice } = props;
  // A typed end goes with the other end as shown, which is then kept too.
  const setEnd = (i: 0 | 1, v: number | null) => {
    const range: [number | null, number | null] = [
      shown?.[0] ?? null,
      shown?.[1] ?? null,
    ];
    range[i] = v;
    if (range[0] !== null && range[1] !== null && range[0] >= range[1])
      range[1 - i] = null;
    props.onChange({ ...choice, range });
  };
  const log = axis.scale === 'log';
  return (
    <span class="range" data-testid={`range-${name}`}>
      {name}
      <RangeEnd
        label={`${name} from`}
        shown={shown?.[0]}
        log={log}
        onEnd={(v) => setEnd(0, v)}
      />
      –
      <RangeEnd
        label={`${name} to`}
        shown={shown?.[1]}
        log={log}
        onEnd={(v) => setEnd(1, v)}
      />
    </span>
  );
}

// Small controls of the axes, under the plot: logarithmic or not, and the
// ranges, whose fields show the ranges shown (also after zooming).
function AxesControls(props: {
  x: Axis;
  y: Axis;
  ranges: PlotRanges | undefined;
  choices: AxisChoices;
  onChange: (c: AxisChoices) => void;
}) {
  const { choices, ranges } = props;
  const axes = [
    { name: 'x', axis: props.x, shown: ranges?.[0] },
    { name: 'y', axis: props.y, shown: ranges?.[1] },
  ] as const;
  return (
    <>
      {axes.map(({ name, axis }) => (
        <label key={name} class="check">
          <input
            type="checkbox"
            checked={axis.scale === 'log'}
            onChange={(e) =>
              props.onChange({
                ...choices,
                [name]: { scale: e.currentTarget.checked ? 'log' : 'linear' },
              })
            }
          />
          log {name}
        </label>
      ))}
      {axes.map(({ name, axis, shown }) => (
        <AxisRange
          key={name}
          name={name}
          axis={axis}
          shown={shown}
          choice={choices[name]}
          onChange={(c) => props.onChange({ ...choices, [name]: c })}
        />
      ))}
    </>
  );
}
