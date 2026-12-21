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

import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { type Phase, phaseText } from '../model/phases';
import {
  type AxisChoice,
  type AxisChoices,
  defaultXVar,
  type XVar,
} from '../model/xsplot';

// What is shown is kept in the address of the page (after the #), so that
// links to it can be shared: the cfg-string, which view of it, the
// cfg-strings whose curves are kept for comparison, the plugins in use, and
// the phases being put together (as "fraction*cfg", by volume unless
// phasesby=mass, with the parameters of the material as a whole as
// phaseparams), and how cross sections are plotted (against what, and the
// scales and ranges of the axes chosen, as xscale=log and xrange=lo,hi with
// an end left empty to follow the data). Only what differs from what the page shows at first is
// written, so the address stays bare until something is chosen.

export const views = [
  'overview',
  'xs',
  'validation',
  'composition',
  'structure',
  'dynamics',
  'sim',
  'data',
  'objects',
  // (not of a material: pages shown without a cfg-string)
  'recipes',
  'about',
] as const;
export type View = (typeof views)[number];
export const pages: readonly View[] = ['recipes', 'about'];
export const defaultView: View = 'overview';

export interface UrlState {
  cfg?: string;
  view: View;
  kept: string[];
  // Names of the plugins in use.
  plugins: string[];
  phases: Phase[];
  // Parameters of the material of the phases as a whole, as written in a
  // cfg-string.
  phaseParams: string;
  phasesByMass: boolean;
  xvar: XVar;
  axes: AxisChoices;
  // The validation plot (counted from 0) whose measured data are shown in
  // detail, in place of the plots.
  sources?: number;
}

function parseAxis(scale: string | null, range: string | null): AxisChoice {
  const ends = (range ?? '')
    .split(',')
    .map((t) => (t.trim() && Number.isFinite(Number(t)) ? Number(t) : null));
  const [lo = null, hi = null] = ends;
  return {
    ...(scale === 'log' || scale === 'linear' ? { scale } : {}),
    ...(lo !== null || hi !== null ? { range: [lo, hi] } : {}),
  };
}

function writeAxis(params: URLSearchParams, name: string, a: AxisChoice) {
  if (a.scale) params.set(`${name}scale`, a.scale);
  if (a.range)
    params.set(`${name}range`, a.range.map((v) => v ?? '').join(','));
}

// The state in the part of an address after the #.
export function parseHash(hash: string): UrlState {
  // (a "+" typed by hand, as in gasmix cfg-strings, is meant as such, not
  // as a space)
  const params = new URLSearchParams(hash.replaceAll('+', '%2B'));
  // ('info' is the name of the composition before it had subpages)
  const asked = params.get('view')?.replace(/^info$/, 'composition');
  const view = views.find((v) => v === asked) ?? defaultView;
  const cfg = params.get('cfg');
  const rest = {
    view,
    kept: params.getAll('keep'),
    plugins: params.getAll('plugin'),
    phases: params.getAll('phase').map(phaseFromText),
    phaseParams: params.get('phaseparams') ?? '',
    phasesByMass: params.get('phasesby') === 'mass',
    xvar:
      (['energy', 'wavelength'] as const).find(
        (v) => v === params.get('xvar'),
      ) ?? defaultXVar,
    axes: {
      x: parseAxis(params.get('xscale'), params.get('xrange')),
      y: parseAxis(params.get('yscale'), params.get('yrange')),
    },
  } as const;
  const sources = Number(params.get('sources') ?? Number.NaN);
  const withSources =
    view === 'validation' && Number.isInteger(sources) && sources >= 0
      ? { ...rest, sources }
      : rest;
  return cfg ? { cfg, ...withSources } : withSources;
}

const readUrl = () => parseHash(location.hash.slice(1));

// The part of the address after the # (empty for the page as at first).
export function formatHash(state: UrlState): string {
  const params = new URLSearchParams();
  if (state.cfg) params.set('cfg', state.cfg);
  if (state.view !== defaultView) params.set('view', state.view);
  for (const k of state.kept) params.append('keep', k);
  for (const p of state.plugins) params.append('plugin', p);
  for (const p of state.phases) params.append('phase', phaseText(p));
  if (state.phaseParams) params.set('phaseparams', state.phaseParams);
  if (state.phasesByMass) params.set('phasesby', 'mass');
  if (state.view === 'validation' && state.sources !== undefined)
    params.set('sources', String(state.sources));
  // (plots are only shown of a cfg-string, but are kept for the next one)
  if (state.cfg) {
    if (state.xvar !== defaultXVar) params.set('xvar', state.xvar);
    writeAxis(params, 'x', state.axes.x);
    writeAxis(params, 'y', state.axes.y);
  }
  // (a space as %20, since a "+" is read as itself)
  return params.toString().replaceAll('+', '%20');
}

// No cfg-string is given when the page shows how to use it. Changes of
// what is shown get an entry in the history of the browser; edits of the
// phases and of the curves kept replace the entry, so that the back button
// does not step through them keystroke by keystroke.
function writeUrl(state: UrlState): void {
  const now = readUrl();
  if (same(now, state)) return;
  const moved =
    now.cfg !== state.cfg ||
    now.view !== state.view ||
    now.sources !== state.sources ||
    !sameList(now.plugins, state.plugins);
  const hash = formatHash(state);
  // (setting location.hash to '' would leave a bare # behind)
  const url = location.pathname + location.search + (hash && `#${hash}`);
  if (moved) history.pushState(null, '', url);
  else history.replaceState(null, '', url);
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
    axes:
      JSON.stringify(now.axes) === JSON.stringify(next.axes)
        ? now.axes
        : next.axes,
  };
}

const same = (a: UrlState, b: UrlState) => {
  const m = merge(a, b);
  return (
    a.cfg === b.cfg &&
    a.view === b.view &&
    a.phasesByMass === b.phasesByMass &&
    a.phaseParams === b.phaseParams &&
    a.xvar === b.xvar &&
    m.axes === a.axes &&
    m.kept === a.kept &&
    m.plugins === a.plugins &&
    a.sources === b.sources &&
    m.phases === a.phases
  );
};

// The state in the page address, which follows changes of the address
// (e.g. by the back button of the browser), and a function changing it.
export function useUrlState(): [UrlState, (change: Partial<UrlState>) => void] {
  // States read from the address, not to be written back (the address may
  // have moved on by the time they are rendered, after several steps back,
  // or before the page has started).
  const fromUrl = useRef(new WeakSet<UrlState>());
  const [state, setState] = useState(() => {
    const first = readUrl();
    fromUrl.current.add(first);
    return first;
  });
  useEffect(() => {
    const onHashChange = () =>
      setState((now) => {
        const read = readUrl();
        if (same(now, read)) return now;
        const next = merge(now, read);
        fromUrl.current.add(next);
        return next;
      });
    addEventListener('hashchange', onHashChange);
    // (the address may have changed before this listened)
    onHashChange();
    return () => removeEventListener('hashchange', onHashChange);
  }, []);
  useEffect(() => {
    if (!fromUrl.current.has(state)) writeUrl(state);
  }, [state]);
  const change = useCallback(
    (c: Partial<UrlState>) => setState((now) => ({ ...now, ...c })),
    [],
  );
  return [state, change];
}

// A phase as written in the address by phaseText: the fraction (as typed)
// up to the first "*".
function phaseFromText(text: string): Phase {
  const star = text.indexOf('*');
  return star < 0
    ? { fraction: '', cfg: text.trim() }
    : {
        fraction: text.slice(0, star).trim(),
        cfg: text.slice(star + 1).trim(),
      };
}
