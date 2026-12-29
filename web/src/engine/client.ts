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

import type { Engine, EngineCalls, StoppableEngine } from './api';
import type { Request, Response } from './handler';
import { TaskQueue } from './taskqueue';

interface Pending {
  resolve: (result: never) => void;
  reject: (error: Error) => void;
  // What was asked, to ask again if the worker is started anew (unless
  // the caller has given up by then).
  request: Request;
  signal?: AbortSignal;
  // Whether it was asked again as the memory was full.
  retried?: boolean;
}

// (registerData too, so that files are there for normaliseCfg and
// decodeCfg, which read them)
const quickCalls: (keyof EngineCalls)[] = [
  'registerData',
  'buildInfo',
  'listMaterials',
  'elements',
  'cfgParams',
  'normaliseCfg',
  'decodeCfg',
  'tokeniseCfg',
];

// The data files registered, which all engines get: those in use, each
// with its call registering a file, and those created later.
const registered = new Map<string, string>();
const registering = new Set<StoppableEngine['registerData']>();

// The plugins in use, which is the same for all engines. Plugins cannot be
// switched off in NCrystal, so when they change each engine starts its
// worker anew (the functions here do that).
let plugins: string[] = [];
const restarting = new Set<() => void>();

// The data files of plugins are next to the page:
const pluginsUrl = () => new URL('plugins/', document.baseURI).href;

// Id of the request setting up the plugins, which every worker gets first.
const pluginsId = -1;

// Called when a worker could not be started, before that is reported: true
// if the page deals with it (e.g. by loading again).
let startFailure: () => Promise<boolean> = async () => false;
export function onStartFailure(fn: () => Promise<boolean>): void {
  startFailure = fn;
}

export function createEngine(): StoppableEngine {
  const pending = new Map<number, Pending>();
  const queue = new TaskQueue();
  let nextId = 0;

  // Whether the plugins could be switched on in the worker (an error
  // naming those which could not):
  let pluginsReady: Promise<void> = Promise.resolve();
  // Why the worker failed as a whole, if it did (later calls then fail too):
  let broken: Error | undefined;
  const failAll = (error: Error) => {
    for (const p of pending.values()) p.reject(error);
    pending.clear();
  };
  // (settles the set-up of plugins in the current worker)
  let ready: (error?: string) => void = () => {};
  // Workers replaced in a row without any answer given (a set-up which
  // makes NCrystal fail each time must not be tried for ever):
  let restarts = 0;
  const start = () => {
    const worker = new Worker(new URL('./worker.ts', import.meta.url), {
      type: 'module',
    });
    // (a worker replaced since gives no more answers)
    const current = () => worker === live;
    pluginsReady = new Promise((resolve, reject) => {
      ready = (error) => (error ? reject(new Error(error)) : resolve());
    });
    // (unhandled until someone asks)
    pluginsReady.catch(() => {});
    // The worker failed as a whole (e.g. the module could not be loaded):
    let gaveUp = false;
    const failed = async (error: Error) => {
      if (gaveUp || !current()) return;
      gaveUp = true;
      if ((await startFailure()) || !current()) return;
      broken = error;
      ready(error.message);
      failAll(error);
    };
    worker.onmessage = (ev: MessageEvent<Response>) => {
      if (!current()) return;
      const { id } = ev.data;
      const error = ev.data.ok ? undefined : ev.data.error;
      const full = !ev.data.ok && ev.data.fatal === 'memory';
      if (id === pluginsId) ready(error);
      else if (full && pending.has(id) && !pending.get(id)?.retried) {
        // (what fills the memory is mostly of earlier requests, so this is
        // asked once more, of the new worker)
        (pending.get(id) as Pending).retried = true;
      } else {
        const p = pending.get(id);
        pending.delete(id);
        if (ev.data.ok) p?.resolve(ev.data.result as never);
        else if (p) p.reject(new Error(error));
        else console.error(`NCrystal could not be set up: ${error}`);
      }
      // (the set-up does not count: it is done in each new worker)
      if (ev.data.ok && id >= 0) restarts = 0;
      if (ev.data.ok || !ev.data.fatal) return;
      // (what else was asked is asked again of a new worker, which gets
      // the same set-up)
      if (ev.data.fatal === 'start')
        failed(new Error(`NCrystal could not be started: ${error}`));
      else if (restarts++ < 3) restart();
      else failed(new Error(`NCrystal failed again and again: ${error}`));
    };
    broken = undefined;
    // (without a message if a file could not be loaded)
    worker.onerror = (ev: ErrorEvent) =>
      failed(
        new Error(
          `NCrystal could not be started: ${ev.message || 'its files could not be loaded'}`,
        ),
      );
    // Before anything else, it gets the plugins and data files in use, and
    // then what was asked of the worker before it and not yet answered:
    const setUp = (id: number, method: keyof EngineCalls, args: unknown[]) =>
      worker.postMessage({ id, method, args, pluginsUrl: pluginsUrl() });
    setUp(pluginsId, 'usePlugins', [plugins]);
    for (const [name, text] of registered)
      setUp(-2, 'registerData', [name, text]);
    for (const [id, p] of pending) {
      if (!p.signal?.aborted) worker.postMessage(p.request);
      else {
        pending.delete(id);
        p.reject(new DOMException('The request was cancelled', 'AbortError'));
      }
    }
    return worker;
  };
  let live: Worker | undefined;
  live = start();
  const restart = () => {
    live?.terminate();
    // (whoever waited for the plugins of the worker replaced gets the
    // answer of the new one)
    const before = ready;
    live = start();
    pluginsReady.then(
      () => before(),
      (e: Error) => before(e.message),
    );
  };
  restarting.add(restart);

  // Requests are sent to the worker one at a time, so that those still
  // waiting here can be cancelled. Those which take no time go first, as
  // they should not wait for long calculations.
  const call = <K extends keyof EngineCalls>(method: K): StoppableEngine[K] =>
    ((...args: unknown[]) => {
      const signal =
        args.at(-1) instanceof AbortSignal
          ? (args.pop() as AbortSignal)
          : undefined;
      const send = () =>
        new Promise((resolve, reject) => {
          if (broken) return reject(broken);
          const request: Request = { id: nextId++, method, args };
          pending.set(request.id, { resolve, reject, request, signal });
          live?.postMessage(request);
        });
      const quick = quickCalls.includes(method);
      return queue.add(send, signal, quick);
    }) as StoppableEngine[K];

  const register = call('registerData');
  registering.add(register);

  return {
    buildInfo: call('buildInfo'),
    listMaterials: call('listMaterials'),
    crossSections: call('crossSections'),
    orientedCrossSections: call('orientedCrossSections'),
    dump: call('dump'),
    process: call('process'),
    usePlugins: async (names) => {
      const wanted = [...new Set(names)].sort();
      if (wanted.join() !== plugins.join()) {
        plugins = wanted;
        for (const r of restarting) r();
      }
      return pluginsReady;
    },
    materialInfo: call('materialInfo'),
    registerData: async (name, text, signal) => {
      const before = registered.get(name);
      registered.set(name, text);
      const others = [...registering].filter((r) => r !== register);
      for (const other of others) other(name, text).catch(() => {});
      try {
        await register(name, text, signal);
      } catch (e) {
        // (workers still have the file before, which later ones get too)
        if (registered.get(name) === text) {
          if (before === undefined) registered.delete(name);
          else registered.set(name, before);
        }
        throw e;
      }
    },
    unregisterData: (name) => {
      if (registered.delete(name)) for (const r of restarting) r();
    },
    dataText: call('dataText'),
    planeIndices: call('planeIndices'),
    dspacing: call('dspacing'),
    kernel: call('kernel'),
    sampleScatterings: call('sampleScatterings'),
    elements: call('elements'),
    cfgParams: call('cfgParams'),
    normaliseCfg: call('normaliseCfg'),
    decodeCfg: call('decodeCfg'),
    tokeniseCfg: call('tokeniseCfg'),
    materialId: call('materialId'),
    warnings: call('warnings'),
    miniMC: call('miniMC'),
    stop: () => {
      registering.delete(register);
      restarting.delete(restart);
      live?.terminate();
      live = undefined;
      const stopped = new DOMException(
        'The calculation was stopped',
        'AbortError',
      );
      // (later calls fail at once)
      broken = stopped;
      ready(stopped.message);
      queue.clear(stopped);
      failAll(stopped);
    },
  };
}

// An engine which sets up the physics of materials (which some plugins take
// long to do) in a worker of its own, so that other calls need not wait.
// (Plugins and registered files are shared by all engines anyway.)
export function createSplitEngine(): Engine {
  const quick = createEngine();
  const physics = createEngine();
  return {
    ...quick,
    crossSections: physics.crossSections,
    orientedCrossSections: physics.orientedCrossSections,
    sampleScatterings: physics.sampleScatterings,
    // (making the processes, as for cross sections)
    warnings: physics.warnings,
    process: physics.process,
  };
}
