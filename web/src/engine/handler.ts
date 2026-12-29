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

// Answers the requests sent to the worker in which NCrystal runs (apart from
// worker.ts, so that tests can run it in the same thread).

import type { EngineCalls } from './api';
import type { Core } from './core';
import { isOutOfMemory, isTrap } from './ncquery';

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
// trusted (after a trap of the module), and "memory" if that is full (it
// never shrinks, and NCrystal keeps the last objects made).
export type Response =
  | { id: number; ok: true; result: unknown }
  | {
      id: number;
      ok: false;
      error: string;
      fatal?: 'start' | 'state' | 'memory';
    };

// The function answering requests with core. After a fatal failure it calls
// close.
export function requestHandler(
  core: Promise<Core>,
  post: (response: Response, transfer: ArrayBuffer[]) => void,
  close: () => void,
): (request: Request) => Promise<void> {
  return async ({ id, method, args }) => {
    let response: Response;
    let started: Core;
    try {
      started = await core;
    } catch (e) {
      post({ id, ok: false, error: message(e), fatal: 'start' }, []);
      close();
      return;
    }
    try {
      const fn = started[method] as (...a: unknown[]) => unknown;
      response = { id, ok: true, result: fn.apply(started, args) };
    } catch (e) {
      response = { id, ok: false, error: message(e) };
      if (isTrap(e)) response.fatal = 'state';
      else if (isOutOfMemory(e)) {
        response.fatal = 'memory';
        response.error = 'NCrystal ran out of memory';
      }
    }
    try {
      // (arrays are moved, not copied: they can be large)
      post(response, buffers(response));
    } catch (e) {
      post({ id, ok: false, error: message(e) }, []);
    }
    if (!response.ok && response.fatal) close();
  };
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

// The buffers of the typed arrays in a result (each once).
function buffers(value: unknown, found = new Set<ArrayBuffer>()) {
  if (ArrayBuffer.isView(value)) {
    if (value.buffer instanceof ArrayBuffer) found.add(value.buffer);
  } else if (value && typeof value === 'object')
    for (const v of Object.values(value)) buffers(v, found);
  return [...found];
}
