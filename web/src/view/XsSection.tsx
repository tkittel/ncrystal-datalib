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
import type { CrossSections, Engine } from '../engine/api';
import { quoted } from '../model/materials';
import {
  type CfgXs,
  comparisonPlot,
  type ScatterComponent,
  type XsQuantity,
  type XVar,
  xsPlot,
  xsQuantities,
} from '../model/xsplot';
import { CopyButton } from './CopyButton';
import { ekinGrid } from './crosssections';
import { PlotView } from './PlotView';

// How the cross sections are plotted.
export interface XsOptions {
  xvar: XVar;
  // The cross section shown when comparing cfg-strings.
  quantity: XsQuantity;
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
  // The cfg-strings whose curves are kept for comparison.
  kept: string[];
  onKept: (kept: string[]) => void;
  // Makes a cfg-string the one shown on the page.
  onSelect: (cfg: string) => void;
  options: XsOptions;
  onOptions: (options: XsOptions) => void;
}

// Cross sections of a cfg-string: its total, scattering and absorption
// cross sections with the parts of the scattering, or, when curves are
// kept, one cross section compared between cfg-strings.
export function XsSection(props: Props) {
  const { engine, cfg, xs, components, kept, options } = props;
  const [others, setOthers] = useState<CfgXs[]>([]);
  const [error, setError] = useState<string>();
  // Results so far, so that changes to the list cost no new calculations:
  const cache = useRef(new Map<string, CrossSections>());
  if (xs) cache.current.set(cfg, xs);

  useEffect(() => {
    const abort = new AbortController();
    const known = cache.current;
    Promise.all(
      kept.map(async (k) => {
        const res =
          known.get(k) ??
          (await engine.crossSections(k, ekinGrid, abort.signal));
        known.set(k, res);
        return { cfg: k, xs: res };
      }),
    ).then(
      (res) => {
        if (abort.signal.aborted) return;
        setOthers(res);
        setError(undefined);
      },
      (e: Error) => abort.signal.aborted || setError(e.message),
    );
    return () => abort.abort();
  }, [engine, kept]);

  // The curves to compare: those kept, and the one of the page.
  const curves = useMemo(() => {
    const ready = others.filter((o) => kept.includes(o.cfg));
    return kept.includes(cfg) || !xs ? ready : [...ready, { cfg, xs }];
  }, [others, kept, cfg, xs]);
  const comparing = kept.some((k) => k !== cfg);
  const { xvar, quantity } = options;
  const single = useMemo(
    () => xs && xsPlot(xs, xvar, quoted(cfg), components),
    [xs, xvar, cfg, components],
  );
  const comparison = useMemo(
    () =>
      comparing && curves.length
        ? comparisonPlot(curves, xvar, quantity)
        : undefined,
    [comparing, curves, xvar, quantity],
  );
  const plot = comparing ? comparison : single;

  return (
    <>
      <div class="compare" data-testid="compare">
        <button
          type="button"
          data-testid="keep"
          disabled={kept.includes(cfg)}
          onClick={() => props.onKept([...kept, cfg])}
        >
          Keep this curve
        </button>
        {kept.length === 0 ? (
          <span class="hint">
            To compare curves, keep the one shown and then change the
            cfg-string, for instance its temperature.
          </span>
        ) : (
          <button type="button" onClick={() => props.onKept([])}>
            Drop all
          </button>
        )}
        <ul data-testid="kept">
          {kept.map((k) => (
            <li key={k}>
              <button
                type="button"
                class={k === cfg ? 'entry selected' : 'entry'}
                title="Show this cfg-string"
                onClick={() => props.onSelect(k)}
              >
                {quoted(k)}
              </button>
              <CopyButton text={k} />
              <button
                type="button"
                title="Drop this curve"
                onClick={() => props.onKept(kept.filter((o) => o !== k))}
              >
                Drop
              </button>
            </li>
          ))}
        </ul>
      </div>
      {error && <p class="status" data-state="error">{`Error: ${error}`}</p>}
      {!error && kept.some((k) => !others.some((o) => o.cfg === k)) && (
        <p class="status">Calculating the curves kept...</p>
      )}
      <XVarChoice
        value={options.xvar}
        onChange={(xvar) => props.onOptions({ ...options, xvar })}
      />
      {comparing && (
        <fieldset class="xvar">
          <legend>Cross section</legend>
          {xsQuantities.map((q) => (
            <label key={q.quantity}>
              <input
                type="radio"
                name="quantity"
                checked={options.quantity === q.quantity}
                onChange={() =>
                  props.onOptions({ ...options, quantity: q.quantity })
                }
              />
              {q.label.toLowerCase()}
            </label>
          ))}
        </fieldset>
      )}
      <PlotView
        spec={plot}
        testid="xs-plot"
        partial={!comparing && !props.complete}
      />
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
