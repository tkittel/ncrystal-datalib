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

// Carries out tasks one at a time, in the order they were added (except
// for those asked to go first).

interface Task {
  run: () => Promise<unknown>;
  resolve: (result: never) => void;
  reject: (error: Error) => void;
  first: boolean;
  // Stops listening for its cancellation (once it no longer waits).
  forget: () => void;
}

export class TaskQueue {
  readonly #waiting: Task[] = [];
  #busy = false;

  // Adds a task, returning its result. If the signal is aborted before the
  // task has started, the task is dropped and the result is an "AbortError".
  // With first, the task goes before those waiting which were not added
  // with first (among themselves, they keep their order).
  add<T>(
    run: () => Promise<T>,
    signal?: AbortSignal,
    first = false,
  ): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const cancelled = () =>
        reject(new DOMException('The request was cancelled', 'AbortError'));
      if (signal?.aborted) return cancelled();
      const abort = () => {
        const i = this.#waiting.indexOf(task);
        if (i < 0) return;
        this.#waiting.splice(i, 1);
        cancelled();
      };
      const forget = () => signal?.removeEventListener('abort', abort);
      const task: Task = { run, resolve, reject, first, forget };
      signal?.addEventListener('abort', abort, { once: true });
      const later = first ? this.#waiting.findIndex((t) => !t.first) : -1;
      this.#waiting.splice(later < 0 ? this.#waiting.length : later, 0, task);
      this.#next();
    });
  }

  // Drops the tasks waiting, which fail with the error.
  clear(error: Error): void {
    for (const task of this.#waiting.splice(0)) {
      task.forget();
      task.reject(error);
    }
  }

  #next(): void {
    if (this.#busy) return;
    const task = this.#waiting.shift();
    if (!task) return;
    task.forget();
    this.#busy = true;
    task
      .run()
      .then(task.resolve as (result: unknown) => void, task.reject)
      .finally(() => {
        this.#busy = false;
        this.#next();
      });
  }
}
