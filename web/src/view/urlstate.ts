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

import { useCallback, useEffect, useState } from 'preact/hooks';
import { type Phase, parsePhase, phaseText } from '../model/phases';

// What is shown is kept in the address of the page (after the #), so that
// links to it can be shared: the cfg-string, which view of it, the
// cfg-strings whose curves are kept for comparison, the plugins in use, and
// the phases being put together (as "fraction*cfg", by volume unless
// phasesby=mass). Only what differs from what the page shows at first is
// written, so the address stays bare until something is chosen.

export const views = ['overview', 'xs', 'validation', 'info', 'sim'] as const;
export type View = (typeof views)[number];
export const defaultView: View = 'overview';

export interface UrlState {
  cfg?: string;
  view: View;
  kept: string[];
  // Names of the plugins in use.
  plugins: string[];
  phases: Phase[];
  phasesByMass: boolean;
}

export function readUrl(): UrlState {
  const params = new URLSearchParams(location.hash.slice(1));
  const view = views.find((v) => v === params.get('view')) ?? defaultView;
  const cfg = params.get('cfg');
  const rest = {
    view,
    kept: params.getAll('keep'),
    plugins: params.getAll('plugin'),
    phases: params.getAll('phase').map(parsePhase),
    phasesByMass: params.get('phasesby') === 'mass',
  };
  return cfg ? { cfg, ...rest } : rest;
}

// No cfg-string is given when the page shows how to use it.
function writeUrl(state: UrlState): void {
  if (same(readUrl(), state)) return;
  const params = new URLSearchParams();
  if (state.cfg) params.set('cfg', state.cfg);
  if (state.view !== defaultView) params.set('view', state.view);
  for (const k of state.kept) params.append('keep', k);
  for (const p of state.plugins) params.append('plugin', p);
  for (const p of state.phases) params.append('phase', phaseText(p));
  if (state.phasesByMass) params.set('phasesby', 'mass');
  const hash = params.toString();
  if (hash) location.hash = hash;
  // (setting location.hash to '' would leave a bare # behind)
  else history.pushState(null, '', location.pathname + location.search);
}

const sameList = (a: string[], b: string[]) =>
  a.length === b.length && a.every((v, i) => v === b[i]);

// Lists which are the same are kept as they are, so that what depends on
// them is not calculated again.
function merge(now: UrlState, next: UrlState): UrlState {
  const keep = (a: string[], b: string[]) => (sameList(a, b) ? a : b);
  const texts = (p: Phase[]) => p.map(phaseText);
  return {
    ...next,
    kept: keep(now.kept, next.kept),
    plugins: keep(now.plugins, next.plugins),
    phases: sameList(texts(now.phases), texts(next.phases))
      ? now.phases
      : next.phases,
  };
}

const same = (a: UrlState, b: UrlState) => {
  const m = merge(a, b);
  return (
    a.cfg === b.cfg &&
    a.view === b.view &&
    a.phasesByMass === b.phasesByMass &&
    m.kept === a.kept &&
    m.plugins === a.plugins &&
    m.phases === a.phases
  );
};

// The state in the page address, which follows changes of the address
// (e.g. by the back button of the browser), and a function changing it.
export function useUrlState(): [UrlState, (change: Partial<UrlState>) => void] {
  const [state, setState] = useState(readUrl);
  useEffect(() => {
    const onHashChange = () => setState((now) => merge(now, readUrl()));
    addEventListener('hashchange', onHashChange);
    return () => removeEventListener('hashchange', onHashChange);
  }, []);
  useEffect(() => writeUrl(state), [state]);
  const change = useCallback(
    (c: Partial<UrlState>) => setState((now) => ({ ...now, ...c })),
    [],
  );
  return [state, change];
}
