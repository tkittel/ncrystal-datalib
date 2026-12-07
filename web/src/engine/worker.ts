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

// The worker in which NCrystal runs. It answers the requests sent by
// client.ts.

import type { EngineCalls } from './api';
import { Core } from './core';
import buildInfo from './generated/buildinfo.json';
import createModule from './generated/ncrystal.mjs';
import wasmUrl from './generated/ncrystal.wasm?url';

export interface Request {
  id: number;
  method: keyof EngineCalls;
  args: unknown[];
  // Address of the directory with the data files of plugins. Requests
  // which may switch plugins on must give it.
  pluginsUrl?: string;
}

export type Response =
  | { id: number; ok: true; result: unknown }
  | { id: number; ok: false; error: string };

let pluginsUrl: string | undefined;

// Fetches a data file of a plugin when NCrystal needs it. NCrystal can not
// wait for an answer in the usual way, so the request holds up the worker
// (which is allowed in workers, and harmless there).
function pluginData(plugin: string, file: string): string | null {
  if (!pluginsUrl) return null;
  const path = [plugin, file].map(encodeURIComponent).join('/');
  const request = new XMLHttpRequest();
  request.open('GET', pluginsUrl + path, false);
  try {
    request.send();
  } catch {
    return null;
  }
  return request.status === 200 ? request.responseText : null;
}

const core = createModule({ locateFile: () => wasmUrl, pluginData }).then(
  (mod) => new Core(mod, buildInfo),
);

self.onmessage = async (ev: MessageEvent<Request>) => {
  const { id, method, args } = ev.data;
  pluginsUrl = ev.data.pluginsUrl ?? pluginsUrl;
  let response: Response;
  try {
    const fn = (await core)[method] as (...a: unknown[]) => unknown;
    response = { id, ok: true, result: fn.apply(await core, args) };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    response = { id, ok: false, error };
  }
  self.postMessage(response);
};
