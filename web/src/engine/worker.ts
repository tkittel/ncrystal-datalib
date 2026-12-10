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
import { isTrap } from './ncquery';

export interface Request {
  id: number;
  method: keyof EngineCalls;
  args: unknown[];
  // Address of the directory with the data files of plugins. Requests
  // which may switch plugins on must give it.
  pluginsUrl?: string;
}

// A failure which leaves the worker of no further use is fatal: "start" if
// NCrystal could not be loaded, "state" if its memory can no longer be
// trusted (after a trap of the module).
export type Response =
  | { id: number; ok: true; result: unknown }
  | { id: number; ok: false; error: string; fatal?: 'start' | 'state' };

let pluginsUrl: string | undefined;

// Fetches a data file of a plugin when NCrystal needs it. NCrystal can not
// wait for an answer in the usual way, so the request holds up the worker
// (which is allowed in workers, and harmless there).
function pluginData(plugin: string, file: string): string | null {
  if (!pluginsUrl) return null;
  const path = [plugin, file].map(encodeURIComponent).join('/');
  // (nothing may be thrown into NCrystal's C++, which would not catch it)
  try {
    const request = new XMLHttpRequest();
    request.open('GET', pluginsUrl + path, false);
    request.send();
    return request.status === 200 ? request.responseText : null;
  } catch {
    return null;
  }
}

const core = createModule({ locateFile: () => wasmUrl, pluginData }).then(
  (mod) => new Core(mod, buildInfo),
);

self.onmessage = async (ev: MessageEvent<Request>) => {
  const { id, method, args } = ev.data;
  pluginsUrl = ev.data.pluginsUrl ?? pluginsUrl;
  let response: Response;
  let started: Core;
  try {
    started = await core;
  } catch (e) {
    self.postMessage({ id, ok: false, error: message(e), fatal: 'start' });
    self.close();
    return;
  }
  try {
    const fn = started[method] as (...a: unknown[]) => unknown;
    response = { id, ok: true, result: fn.apply(started, args) };
  } catch (e) {
    response = { id, ok: false, error: message(e) };
    if (isTrap(e)) response.fatal = 'state';
  }
  try {
    // (arrays are moved, not copied: they can be large)
    self.postMessage(response, { transfer: buffers(response) });
  } catch (e) {
    self.postMessage({ id, ok: false, error: message(e) });
  }
  if (!response.ok && response.fatal) self.close();
};

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

// The buffers of the typed arrays in a result (each once).
function buffers(value: unknown, found = new Set<ArrayBuffer>()) {
  if (ArrayBuffer.isView(value)) {
    if (value.buffer instanceof ArrayBuffer) found.add(value.buffer);
  } else if (value && typeof value === 'object')
    for (const v of Object.values(value)) buffers(v, found);
  return [...found];
}
