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
import type { CrossSections, Engine } from '../engine/api';
import { partsAddUp, scatterParts } from '../model/scatterparts';
import {
  type ScatterComponent,
  scatterComponents,
  xsEnergyGrid,
} from '../model/xsplot';

export const ekinGrid = xsEnergyGrid();

export interface XsResults {
  // Of the cfg-string, once known (the latest stays while new ones are
  // calculated, unless the cfg-string is gone):
  xs?: CrossSections;
  // The parts of the scattering found so far, and whether that is all
  // there will be:
  components: ScatterComponent[];
  complete: boolean;
  busy: boolean;
  // Whether there are none as they depend on the direction of the neutrons:
  oriented: boolean;
  // Why there are no cross sections, or why some part is missing.
  error?: string;
  partsError?: string;
}

// Whether the scattering of a cfg-string depends on the direction of the
// neutrons, as asked when its cross sections could not be calculated.
export const isOriented = (
  engine: Engine,
  cfg: string,
  signal?: AbortSignal,
): Promise<boolean> =>
  engine.process(cfg, 'scatter', signal).then(
    (p) => p.oriented,
    () => false,
  );

// Cross sections of a cfg-string, when needed. Plugins can take long to set
// up a material, and the engine does one thing at a time, so the parts of
// the scattering come after the total (each part is a material of its own
// to NCrystal). They are calculated again when version changes (the data
// files and plugins in use). When not needed, the cfg-string is only
// checked.
export function useCrossSections(
  engine: Engine,
  cfg: string | undefined,
  version: string,
  needed: boolean,
): XsResults {
  const key = `${cfg} ${version}`;
  const [total, setTotal] = useState<{ key: string; xs: CrossSections }>();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string>();
  const [orientedKey, setOrientedKey] = useState<string>();
  // The last results found (also when what is shown went elsewhere since),
  // which are not calculated again:
  const lastTotal = useRef<{ key: string; xs: CrossSections }>(undefined);
  useEffect(() => {
    if (!cfg) {
      setTotal(undefined);
      setError(undefined);
      setBusy(false);
      return;
    }
    if (!needed) {
      // (the cfg-string is still checked, which is quick, so that a bad one
      // is reported in every view)
      const abort = new AbortController();
      setError(undefined);
      setBusy(false);
      engine
        .normaliseCfg(cfg, abort.signal)
        .catch((e: Error) => abort.signal.aborted || setError(e.message));
      return () => abort.abort();
    }
    setError(undefined);
    if (lastTotal.current?.key === key) {
      setTotal(lastTotal.current);
      setBusy(false);
      return;
    }
    const abort = new AbortController();
    setBusy(true);
    engine.crossSections(cfg, ekinGrid, abort.signal).then(
      (xs) => {
        if (abort.signal.aborted) return;
        lastTotal.current = { key, xs };
        setTotal(lastTotal.current);
        setBusy(false);
      },
      async (e: Error) => {
        const oriented =
          !abort.signal.aborted &&
          (await isOriented(engine, cfg, abort.signal));
        if (abort.signal.aborted) return;
        if (oriented) setOrientedKey(key);
        else setError(e.message);
        setBusy(false);
      },
    );
    return () => abort.abort();
  }, [engine, cfg, key, needed]);

  const [parts, setParts] = useState<{
    key: string;
    list: ScatterComponent[];
    error?: string;
  }>();
  const lastParts = useRef<typeof parts>(undefined);
  const known = total?.key === key;
  useEffect(() => {
    if (!cfg || !known || !needed) return;
    if (lastParts.current?.key === key) return setParts(lastParts.current);
    const abort = new AbortController();
    const list: ScatterComponent[] = [];
    const done = (error?: string) => {
      lastParts.current = { key, list, ...(error && { error }) };
      setParts(lastParts.current);
    };
    (async () => {
      const xs = (c: string) => engine.crossSections(c, ekinGrid, abort.signal);
      for await (const part of scatterParts(cfg, xs)) {
        list.push(part);
        if (!abort.signal.aborted) setParts({ key, list: [...list] });
      }
      done();
    })().catch((e: Error) => abort.signal.aborted || done(e.message));
    return () => abort.abort();
  }, [engine, cfg, key, known, needed]);

  const mine = parts?.key === key ? parts : undefined;
  const found = mine?.list ?? [];
  const all = found.length === scatterComponents.length;
  // (parts which are not those of the material are not shown)
  const wrong = all && known && !partsAddUp(total.xs.scatter, found);
  const partsError = mine?.error ?? (wrong ? 'they do not add up to it' : '');
  return {
    ...(known && { xs: total.xs }),
    components: wrong ? [] : found,
    complete: all || !!mine?.error,
    busy,
    oriented: orientedKey === key,
    ...(error && { error }),
    ...(partsError && { partsError }),
  };
}
