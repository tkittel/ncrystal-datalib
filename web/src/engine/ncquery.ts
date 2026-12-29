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

// Access to NCrystal through its JSON queries, on top of the WebAssembly
// module: passing strings and arrays in and out, errors as exceptions, and
// query handles. Knows nothing of the queries themselves.

import type { NCWebModule } from './generated/ncrystal.mjs';

// Array of numbers passed to a query (for the few queries taking arrays).
export type QueryArray = Float64Array | readonly number[];

// Error reported by NCrystal, with its type (e.g. "BadInput").
export class NCrystalError extends Error {
  constructor(
    readonly type: string,
    message: string,
  ) {
    super(message);
    this.name = 'NCrystalError';
  }
}

const arrayPrefix = '__ncrystal__dblarray::';

export class NCQuery {
  readonly #mod: NCWebModule;

  constructor(mod: NCWebModule) {
    this.#mod = mod;
    // Errors are reported to the caller, not printed or fatal:
    mod._ncrystal_sethaltonerror(0);
    mod._ncrystal_setquietonerror(1);
  }

  // Runs a query (items of any characters, plus arrays for the queries
  // taking them) and gives its decoded result, with large arrays as
  // Float64Array. Errors are thrown as NCrystalError.
  query(items: readonly string[], arrays: readonly QueryArray[] = []): unknown {
    const text = this.#call(['noexcept', ...items], arrays);
    const res = JSON.parse(text, (_key, value) =>
      typeof value === 'string' && value.startsWith(arrayPrefix)
        ? this.#takeArray(value)
        : value,
    ) as { result?: unknown; error?: { type: string; message: string } };
    if (res.error) throw new NCrystalError(res.error.type, res.error.message);
    return res.result;
  }

  // Creates a query handle with ["createhandle",TYPE,...ARGS], to be released
  // by the caller (see Handle.release, and withHandles).
  createHandle(type: string, ...args: string[]): Handle {
    const id = this.query(['createhandle', type, ...args]) as string;
    return new Handle(this, handleKind(type), id);
  }

  // Calls fn with a scope in which handles are made, and releases them all
  // when fn returns or throws (fn must not be async). A trap while
  // releasing them is told over the error of fn.
  withHandles<T>(fn: (scope: HandleScope) => T): T {
    const scope = new HandleScope(this);
    let result: T;
    try {
      result = fn(scope);
    } catch (e) {
      // (the error of fn is the one to tell)
      try {
        scope.release();
      } catch (r) {
        if (isTrap(r)) throw r;
      }
      throw e;
    }
    scope.release();
    return result;
  }

  // The array of a placeholder "__ncrystal__dblarray::<key>::<size>" (which
  // NCrystal gives once).
  #takeArray(placeholder: string): Float64Array {
    const rest = placeholder.slice(arrayPrefix.length);
    const sep = rest.lastIndexOf('::');
    const n = Number(rest.slice(sep + 2));
    if (sep < 0 || !Number.isSafeInteger(n) || n < 0)
      throw new Error(`Invalid array placeholder: ${placeholder}`);
    const buf = this.#alloc(n * 8);
    try {
      this.#fillArray(rest.slice(0, sep), buf);
      return this.#mod.HEAPF64.slice(buf / 8, buf / 8 + n);
    } finally {
      this.#mod._free(buf);
    }
  }

  #fillArray(key: string, buf: number): void {
    const mod = this.#mod;
    const ptr = this.#string(key);
    try {
      mod._ncrystal_fill_jsonarray(ptr, buf);
    } finally {
      mod._free(ptr);
    }
    this.#check();
  }

  // Calls ncrystal_query with copies of the items (as UTF-8) and arrays in
  // the memory of the module, and gives its result (with large arrays as
  // placeholders).
  #call(items: readonly string[], arrays: readonly QueryArray[]): string {
    const mod = this.#mod;
    const ptrs: number[] = [];
    const alloc = (nbytes: number) => {
      const ptr = this.#alloc(Math.max(nbytes, 1));
      ptrs.push(ptr);
      return ptr;
    };
    try {
      const strs = items.map((item) => {
        const n = mod.lengthBytesUTF8(item);
        const ptr = alloc(n + 1);
        mod.stringToUTF8(item, ptr, n + 1);
        return [ptr, n] as const;
      });
      const arrs = arrays.map((a) => {
        const ptr = alloc(a.length * 8);
        mod.HEAPF64.set(a, ptr / 8);
        return [ptr, a.length] as const;
      });
      // Pointers and sizes (32 bit in the module) of items, then of arrays:
      const table = alloc(8 * (strs.length + arrs.length));
      const words = [
        ...strs.map(([ptr]) => ptr),
        ...strs.map(([, n]) => n),
        ...arrs.map(([ptr]) => ptr),
        ...arrs.map(([, n]) => n),
      ];
      mod.HEAPU32.set(words, table / 4);
      const at = (i: number) => table + 4 * i;
      const ns = strs.length;
      const na = arrs.length;
      return this.#takeString(
        mod._ncrystal_query(
          at(0),
          at(ns),
          ns,
          at(2 * ns),
          at(2 * ns + na),
          na,
          1,
        ),
      );
    } finally {
      for (const ptr of ptrs) mod._free(ptr);
    }
  }

  // Converts and releases a string returned by NCrystal (0 means error).
  #takeString(ptr: number): string {
    this.#check();
    if (!ptr) throw new Error('Unknown NCrystal error');
    try {
      return this.#mod.UTF8ToString(ptr);
    } finally {
      this.#mod._ncrystal_dealloc_string(ptr);
    }
  }

  // Throws the error which an NCrystal C function reported, if any.
  #check(): void {
    const mod = this.#mod;
    if (!mod._ncrystal_error()) return;
    const msg = mod.UTF8ToString(mod._ncrystal_lasterror());
    mod._ncrystal_clearerror();
    throw new NCrystalError('Error', msg);
  }

  #string(str: string): number {
    const ptr = this.#mod.stringToNewUTF8(str);
    if (!ptr) throw new OutOfMemory();
    return ptr;
  }

  // Memory of the module (which gives 0 when it has no more).
  #alloc(nbytes: number): number {
    const ptr = this.#mod._malloc(nbytes);
    if (!ptr && nbytes > 0) throw new OutOfMemory();
    return ptr;
  }
}

// The query key prefix ("<kind>handle") of handles of a type.
function handleKind(type: string): string {
  return type === 'scatter' || type === 'absorption' ? 'process' : type;
}

// A query handle: an object in NCrystal which queries refer to by its id.
export class Handle {
  #released = false;

  constructor(
    readonly nc: NCQuery,
    // As in the query key "<kind>handle" (e.g. "info", "process", "rng"):
    readonly kind: string,
    readonly id: string,
  ) {}

  // The query ["<kind>handle",ID,...ITEMS].
  query(...items: string[]): unknown {
    return this.nc.query([`${this.kind}handle`, this.id, ...items]);
  }

  // The same, with arrays for the queries taking them.
  queryWith(arrays: readonly QueryArray[], ...items: string[]): unknown {
    return this.nc.query([`${this.kind}handle`, this.id, ...items], arrays);
  }

  release(): void {
    if (this.#released) return;
    this.#released = true;
    this.nc.query(['handle', 'release', this.id]);
  }
}

// Handles which are released together (see NCQuery.withHandles).
export class HandleScope {
  readonly #handles: Handle[] = [];

  constructor(readonly nc: NCQuery) {}

  create(type: string, ...args: string[]): Handle {
    return this.#add(this.nc.createHandle(type, ...args));
  }

  // A handle whose id a query gave (e.g. "phasehandle", "clone").
  adopt(kind: string, id: unknown): Handle {
    return this.#add(new Handle(this.nc, kind, id as string));
  }

  // Releases all handles (the last made first).
  release(): void {
    const errors: unknown[] = [];
    for (const h of this.#handles.splice(0).reverse()) {
      try {
        h.release();
      } catch (e) {
        errors.push(e);
      }
    }
    if (errors.length) throw errors.find(isTrap) ?? errors[0];
  }

  #add(h: Handle): Handle {
    this.#handles.push(h);
    return h;
  }
}

// Whether the memory of the module is full.
export function isOutOfMemory(e: unknown): boolean {
  return (
    (e instanceof NCrystalError && e.type === 'std::bad_alloc') ||
    e instanceof OutOfMemory
  );
}

export class OutOfMemory extends Error {
  constructor() {
    super('Out of memory');
  }
}

// Whether the module stopped in the middle of a call (a trap, a C++
// exception reaching JavaScript, or a stack overflow), after which its
// state cannot be trusted.
export function isTrap(e: unknown): boolean {
  return (
    e instanceof WebAssembly.RuntimeError ||
    (typeof WebAssembly.Exception === 'function' &&
      e instanceof WebAssembly.Exception) ||
    // (Firefox has an InternalError for it)
    (e instanceof Error &&
      ['RangeError', 'InternalError'].includes(e.name) &&
      /call stack|too much recursion/i.test(e.message))
  );
}
