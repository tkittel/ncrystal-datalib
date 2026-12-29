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

// Tests of the engine of the page, with workers which run the module in the
// same thread (the module must have been built with wasm/build.py first).

import { beforeAll, expect, test } from 'vitest';
import { type Request, type Response, requestHandler } from './handler';
import { NCrystalError } from './ncquery';
import { testCore } from './testcore';

// A worker answering one request at a time, in a later task, and keeping
// a log of what it was asked.
class FakeWorker {
  static started: FakeWorker[] = [];
  // A method whose call traps, as a module whose memory is broken:
  static trap = '';
  // A method which runs out of memory, for its next nfull calls:
  static full = '';
  static nfull = 0;
  log: string[] = [];
  onmessage?: (ev: { data: Response }) => void;
  onerror?: (ev: { message: string }) => void;
  #chain = Promise.resolve();
  #terminated = false;
  // (the calls of the module are watched, and trap where asked for)
  #answer = requestHandler(
    testCore().then(
      (core) =>
        new Proxy(core, {
          get: (target, method: string) => {
            // (awaiting it asks for "then")
            const fn = target[method as keyof typeof target] as unknown;
            if (typeof fn !== 'function') return fn;
            return (...args: unknown[]) => {
              if (method === FakeWorker.trap)
                throw new WebAssembly.RuntimeError('trap');
              if (method === FakeWorker.full && FakeWorker.nfull-- > 0)
                throw new NCrystalError('std::bad_alloc', 'memory error');
              return fn.apply(target, args);
            };
          },
        }),
    ),
    (data, transfer) => {
      const sent = structuredClone(data, { transfer });
      setTimeout(() => this.#terminated || this.onmessage?.({ data: sent }));
    },
    () => {
      this.closed = true;
    },
  );
  closed = false;
  constructor() {
    FakeWorker.started.push(this);
  }
  postMessage(request: Request) {
    this.log.push(request.method);
    this.#chain = this.#chain.then(async () => {
      if (!this.closed && !this.#terminated) await this.#answer(request);
    });
  }
  terminate() {
    this.#terminated = true;
  }
}

let client: typeof import('./client');
let text = '';
beforeAll(async () => {
  Object.assign(globalThis, {
    Worker: FakeWorker,
    document: { baseURI: 'http://localhost/' },
  });
  client = await import('./client');
  text = (await testCore()).dataText('stdlib::Al_sg225.ncmat');
});

const grid = Float64Array.from(
  { length: 300 },
  (_, i) => 1e-5 * 1e6 ** (i / 299),
);

test('quick calls do not go before the files they need', async () => {
  const engine = client.createEngine();
  engine.registerData('first.ncmat', text);
  engine.registerData('second.ncmat', text);
  // (normaliseCfg reads the file)
  await expect(engine.normaliseCfg('second.ncmat;temp=200K')).resolves.toMatch(
    /second\.ncmat;temp=200K?/,
  );
  engine.stop();
});

test('a new worker does not do what was given up', async () => {
  const engine = client.createEngine();
  const abort = new AbortController();
  const xs = engine.crossSections('Al_sg225.ncmat', grid, abort.signal);
  abort.abort();
  // (the plugins change, so the worker is started anew)
  const ready = engine.usePlugins(['DummyPlugin']);
  await expect(xs).rejects.toThrow(/cancelled/);
  await ready;
  expect(FakeWorker.started.at(-1)?.log).not.toContain('crossSections');
  await engine.usePlugins([]);
  engine.stop();
});

test('a stopped engine fails the calls waiting', async () => {
  const engine = client.createEngine();
  const running = engine.crossSections('Al_sg225.ncmat', grid);
  const waiting = engine.crossSections('Mg_sg194.ncmat', grid);
  engine.stop();
  await expect(running).rejects.toThrow(/stopped/);
  await expect(waiting).rejects.toThrow(/stopped/);
});

test('a stopped engine fails later calls at once', async () => {
  const engine = client.createEngine();
  engine.stop();
  await expect(engine.dump('Al_sg225.ncmat', 0)).rejects.toThrow(/stopped/);
});

test('a worker whose module failed is replaced', async () => {
  const engine = client.createEngine();
  const before = FakeWorker.started.length;
  FakeWorker.trap = 'dump';
  const failing = engine.dump('Al_sg225.ncmat', 0);
  const after = engine.normaliseCfg('Al_sg225.ncmat;temp=200K');
  await expect(failing).rejects.toThrow(/trap/);
  FakeWorker.trap = '';
  await expect(after).resolves.toMatch(/temp=200/);
  expect(FakeWorker.started.length).toBe(before + 1);
  engine.stop();
});

test('a worker failing in its set-up is not replaced for ever', async () => {
  FakeWorker.trap = 'usePlugins';
  const before = FakeWorker.started.length;
  const engine = client.createEngine();
  await expect(engine.normaliseCfg('Al_sg225.ncmat')).rejects.toThrow(
    /again and again/,
  );
  FakeWorker.trap = '';
  expect(FakeWorker.started.length - before).toBe(4);
  engine.stop();
});

test('nor is one failing on a data file', async () => {
  const engine = client.createEngine();
  await engine.registerData('traps.ncmat', text);
  FakeWorker.trap = 'registerData';
  const before = FakeWorker.started.length;
  // (a new worker, which gets the file)
  await engine.usePlugins(['DummyPlugin']).catch(() => {});
  await expect(engine.normaliseCfg('Al_sg225.ncmat')).rejects.toThrow(
    /again and again/,
  );
  FakeWorker.trap = '';
  expect(FakeWorker.started.length - before).toBeLessThan(6);
  engine.unregisterData('traps.ncmat');
  await engine.usePlugins([]);
  engine.stop();
});

test('a worker whose memory is full is replaced', async () => {
  const engine = client.createEngine();
  const before = FakeWorker.started.length;
  FakeWorker.full = 'dump';
  // (what was asked is asked once more)
  FakeWorker.nfull = 1;
  await expect(engine.dump('Al_sg225.ncmat', 0)).resolves.toContain('Al');
  expect(FakeWorker.started.length).toBe(before + 1);
  FakeWorker.nfull = 2;
  await expect(engine.dump('Al_sg225.ncmat', 0)).rejects.toThrow(
    /ran out of memory/,
  );
  await expect(engine.dump('Al_sg225.ncmat', 0)).resolves.toContain('Al');
  engine.stop();
});

test('data files replaced, turned down, and taken away again', async () => {
  const engine = client.createEngine();
  const name = 'mine.ncmat';
  const other = text.replace(/^(\s*cubic).*$/m, '$1 5');
  expect(other).not.toBe(text);
  await engine.registerData(name, other);
  await expect(engine.registerData(name, 'NCMAT\0')).rejects.toThrow();
  // (a new worker gets the last good one)
  const later = client.createEngine();
  await expect(later.dataText(name)).resolves.toBe(other);
  engine.unregisterData(name);
  await expect(later.dataText(name)).rejects.toThrow(/mine/);
  await expect(engine.dataText(name)).rejects.toThrow(/mine/);
  engine.stop();
  later.stop();
});
