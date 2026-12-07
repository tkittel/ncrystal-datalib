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
// links to it can be shared: the cfg-string, and which view of it.

export const views = ['xs', 'sim', 'validation', 'info'] as const;
export type View = (typeof views)[number];

export interface UrlState {
  cfg?: string;
  view: View;
}

export function readUrl(): UrlState {
  const params = new URLSearchParams(location.hash.slice(1));
  const view = views.find((v) => v === params.get('view')) ?? 'xs';
  const cfg = params.get('cfg');
  return cfg ? { cfg, view } : { view };
}

export function writeUrl(cfg: string, view: View): void {
  const now = readUrl();
  if (now.cfg === cfg && now.view === view) return;
  const params = new URLSearchParams({ cfg });
  if (view !== 'xs') params.set('view', view);
  location.hash = params.toString();
}
