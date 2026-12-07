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
// links to it can be shared: the cfg-string, which view of it, and the
// cfg-strings whose curves are kept for comparison.

export const views = ['xs', 'sim', 'validation', 'info'] as const;
export type View = (typeof views)[number];

export interface UrlState {
  cfg?: string;
  view: View;
  kept: string[];
}

export function readUrl(): UrlState {
  const params = new URLSearchParams(location.hash.slice(1));
  const view = views.find((v) => v === params.get('view')) ?? 'xs';
  const cfg = params.get('cfg');
  const kept = params.getAll('keep');
  return cfg ? { cfg, view, kept } : { view, kept };
}

export function writeUrl(cfg: string, view: View, kept: string[]): void {
  const now = readUrl();
  if (now.cfg === cfg && now.view === view && sameList(now.kept, kept)) return;
  const params = new URLSearchParams({ cfg });
  if (view !== 'xs') params.set('view', view);
  for (const k of kept) params.append('keep', k);
  location.hash = params.toString();
}

export function sameList(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}
