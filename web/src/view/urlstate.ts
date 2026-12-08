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

// What is shown is kept in the address of the page (after the #), so that
// links to it can be shared: the cfg-string, which view of it, the
// cfg-strings whose curves are kept for comparison, the plugins in use, and
// the phases being put together (as "fraction*cfg", by volume unless
// phasesby=mass).
// Only what differs from what the page shows at first is written, so the
// address stays bare until something is chosen.

export const views = ['overview', 'xs', 'validation', 'info', 'sim'] as const;
export type View = (typeof views)[number];
export const defaultView: View = 'overview';

export interface UrlState {
  cfg?: string;
  view: View;
  kept: string[];
  // Names of the plugins in use.
  plugins: string[];
  phases: string[];
  phasesByMass: boolean;
}

export function readUrl(): UrlState {
  const params = new URLSearchParams(location.hash.slice(1));
  const view = views.find((v) => v === params.get('view')) ?? defaultView;
  const cfg = params.get('cfg');
  const kept = params.getAll('keep');
  const plugins = params.getAll('plugin');
  const phases = params.getAll('phase');
  const phasesByMass = params.get('phasesby') === 'mass';
  const rest = { view, kept, plugins, phases, phasesByMass };
  return cfg ? { cfg, ...rest } : rest;
}

// No cfg-string is given when the page shows how to use it.
export function writeUrl(
  cfg: string | undefined,
  view: View,
  kept: string[],
  plugins: string[],
  phases: string[],
  phasesByMass: boolean,
): void {
  const now = readUrl();
  if (
    now.cfg === cfg &&
    now.view === view &&
    sameList(now.kept, kept) &&
    sameList(now.plugins, plugins) &&
    sameList(now.phases, phases) &&
    now.phasesByMass === phasesByMass
  )
    return;
  const params = new URLSearchParams();
  if (cfg) params.set('cfg', cfg);
  if (view !== defaultView) params.set('view', view);
  for (const k of kept) params.append('keep', k);
  for (const p of plugins) params.append('plugin', p);
  for (const p of phases) params.append('phase', p);
  if (phasesByMass) params.set('phasesby', 'mass');
  const hash = params.toString();
  if (hash) location.hash = hash;
  // (setting location.hash to '' would leave a bare # behind)
  else history.pushState(null, '', location.pathname + location.search);
}

export function sameList(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}
