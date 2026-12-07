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

// Gives the website access to NCrystal, running in a worker.

import type { EngineCalls, StoppableEngine } from './api';
import { TaskQueue } from './taskqueue';
import type { Request, Response } from './worker';

interface Pending {
  resolve: (result: never) => void;
  reject: (error: Error) => void;
}

const quickCalls: (keyof EngineCalls)[] = [
  'buildInfo',
  'listMaterials',
  'cfgParams',
  'normaliseCfg',
];

// The data files registered, which all engines get: those in use, each
// with its call registering a file, and those created later.
const registered = new Map<string, string>();
const registering = new Set<StoppableEngine['registerData']>();

export function createEngine(): StoppableEngine {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), {
    type: 'module',
  });
  const pending = new Map<number, Pending>();
  const queue = new TaskQueue();
  let nextId = 0;

  worker.onmessage = (ev: MessageEvent<Response>) => {
    const p = pending.get(ev.data.id);
    pending.delete(ev.data.id);
    if (!p) return;
    if (ev.data.ok) p.resolve(ev.data.result as never);
    else p.reject(new Error(ev.data.error));
  };
  const failAll = (error: Error) => {
    for (const p of pending.values()) p.reject(error);
    pending.clear();
  };
  worker.onerror = (ev) => {
    // The worker failed as a whole (e.g. the module could not be loaded).
    failAll(new Error(ev.message || 'NCrystal could not be started'));
  };

  // Requests are sent to the worker one at a time, so that those still
  // waiting here can be cancelled. Those which take no time go first, as
  // they should not wait for long calculations.
  const call = <K extends keyof EngineCalls>(method: K): StoppableEngine[K] =>
    ((...args: unknown[]) => {
      const signal =
        args.at(-1) instanceof AbortSignal ? args.pop() : undefined;
      const send = () =>
        new Promise((resolve, reject) => {
          const id = nextId++;
          pending.set(id, { resolve, reject });
          worker.postMessage({ id, method, args } satisfies Request);
        });
      const quick = quickCalls.includes(method);
      return queue.add(send, signal as AbortSignal | undefined, quick);
    }) as StoppableEngine[K];

  const register = call('registerData');
  for (const [name, text] of registered) register(name, text).catch(() => {});
  registering.add(register);

  return {
    buildInfo: call('buildInfo'),
    listMaterials: call('listMaterials'),
    crossSections: call('crossSections'),
    dump: call('dump'),
    materialInfo: call('materialInfo'),
    registerData: async (name, text, signal) => {
      registered.set(name, text);
      const others = [...registering].filter((r) => r !== register);
      for (const other of others) other(name, text).catch(() => {});
      await register(name, text, signal);
    },
    dataText: call('dataText'),
    planeIndices: call('planeIndices'),
    kernel: call('kernel'),
    cfgParams: call('cfgParams'),
    normaliseCfg: call('normaliseCfg'),
    miniMC: call('miniMC'),
    stop: () => {
      registering.delete(register);
      worker.terminate();
      failAll(new DOMException('The calculation was stopped', 'AbortError'));
    },
  };
}
