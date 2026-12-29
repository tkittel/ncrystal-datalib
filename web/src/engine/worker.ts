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

import { Core } from './core';
import buildInfo from './generated/buildinfo.json';
import createModule from './generated/ncrystal.mjs';
import wasmUrl from './generated/ncrystal.wasm?url';
import { type Request, requestHandler } from './handler';

let pluginsUrl: string | undefined;

// Fetches a data file of a plugin when NCrystal needs it. NCrystal cannot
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

const answer = requestHandler(
  core,
  (response, transfer) => self.postMessage(response, { transfer }),
  () => self.close(),
);

self.onmessage = (ev: MessageEvent<Request>) => {
  pluginsUrl = ev.data.pluginsUrl ?? pluginsUrl;
  answer(ev.data);
};
