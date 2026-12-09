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

import { expect, test } from 'vitest';
import { TaskQueue } from './taskqueue';

// A task which finishes when its release function is called.
function gate(log: string[], name: string) {
  let release = () => {};
  const run = () =>
    new Promise<string>((resolve) => {
      log.push(`start ${name}`);
      release = () => resolve(name);
    });
  return { run, release: () => release() };
}

// Lets the queue go on after a task has finished.
const settle = () => new Promise((resolve) => setTimeout(resolve));

test('tasks run one at a time, in order', async () => {
  const queue = new TaskQueue();
  const log: string[] = [];
  const a = gate(log, 'a');
  const b = gate(log, 'b');
  const pa = queue.add(a.run);
  const pb = queue.add(b.run);
  expect(log).toEqual(['start a']);
  a.release();
  expect(await pa).toBe('a');
  await settle();
  expect(log).toEqual(['start a', 'start b']);
  b.release();
  expect(await pb).toBe('b');
});

test('a failing task does not stop the queue', async () => {
  const queue = new TaskQueue();
  const failed = queue.add(() => Promise.reject(new Error('oops')));
  const ok = queue.add(() => Promise.resolve(1));
  await expect(failed).rejects.toThrow('oops');
  expect(await ok).toBe(1);
});

test('waiting tasks can be cancelled', async () => {
  const queue = new TaskQueue();
  const log: string[] = [];
  const a = gate(log, 'a');
  const b = gate(log, 'b');
  const c = gate(log, 'c');
  const abort = new AbortController();
  const pa = queue.add(a.run, abort.signal);
  const pb = queue.add(b.run, abort.signal);
  const pc = queue.add(c.run);
  abort.abort();
  // The waiting task is dropped, but not the one which has started:
  await expect(pb).rejects.toThrow('cancelled');
  a.release();
  expect(await pa).toBe('a');
  await settle();
  expect(log).toEqual(['start a', 'start c']);
  c.release();
  await pc;
  // Nothing is started for a signal which is already aborted:
  await expect(queue.add(b.run, abort.signal)).rejects.toThrow('cancelled');
  expect(log).toEqual(['start a', 'start c']);
});

test('a task can go before those waiting', async () => {
  const queue = new TaskQueue();
  const log: string[] = [];
  const [a, b, c] = ['a', 'b', 'c'].map((name) => gate(log, name));
  queue.add(a?.run as never);
  queue.add(b?.run as never);
  queue.add(c?.run as never, undefined, true);
  for (const g of [a, c, b]) {
    await settle();
    g?.release();
  }
  await settle();
  expect(log).toEqual(['start a', 'start c', 'start b']);
});

test('the tasks waiting can be dropped', async () => {
  const queue = new TaskQueue();
  const log: string[] = [];
  const [a, b] = ['a', 'b'].map((name) => gate(log, name));
  const pa = queue.add(a?.run as never);
  const pb = queue.add(b?.run as never);
  await settle();
  queue.clear(new Error('stopped'));
  await expect(pb).rejects.toThrow('stopped');
  a?.release();
  await pa;
  await settle();
  expect(log).toEqual(['start a']);
});

test('tasks going first keep their order among themselves', async () => {
  const queue = new TaskQueue();
  const log: string[] = [];
  const [a, b, c, d] = ['a', 'b', 'c', 'd'].map((name) => gate(log, name));
  queue.add(a?.run as never);
  queue.add(b?.run as never);
  queue.add(c?.run as never, undefined, true);
  queue.add(d?.run as never, undefined, true);
  for (const g of [a, c, d, b]) {
    await settle();
    g?.release();
  }
  await settle();
  expect(log).toEqual(['start a', 'start c', 'start d', 'start b']);
});
