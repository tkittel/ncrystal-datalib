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

// A text passed to a query as an input text (any characters, no copy into the
// query string), where the query accepts one.
export class InputText {
  constructor(readonly text: string) {}
}

// Query item: a string, an input array of numbers, or an input text.
export type QueryItem = string | Float64Array | readonly number[] | InputText;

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

  // Runs a JSON query and gives its decoded result, with large arrays as
  // Float64Array. Errors are thrown as NCrystalError.
  query(items: readonly QueryItem[]): unknown {
    // (the separator of items, and the end of a C string, which would
    // cut it short into another query)
    for (const item of items)
      if (
        typeof item === 'string' &&
        (item.includes('\x07') || item.includes('\0'))
      )
        throw new Error('Invalid character in query');
    // (large arrays then come as placeholders; this also drops any left
    // over from a failed query)
    this.#fillArray('on', 0);
    const parts = items.map((item) => this.#item(item));
    const text = this.#call(['noexcept', ...parts].join('\x07'));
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
  createHandle(type: string, ...args: QueryItem[]): Handle {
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

  // The query item as a string: input arrays and texts become placeholders.
  #item(item: QueryItem): string {
    if (typeof item === 'string') return item;
    const mod = this.#mod;
    if (item instanceof InputText) {
      const n = mod.lengthBytesUTF8(item.text);
      const buf = this.#alloc(n + 1);
      try {
        mod.stringToUTF8(item.text, buf, n + 1);
        return this.#takeString(mod._ncrystal_jsonquery_inputtext(buf, n));
      } finally {
        mod._free(buf);
      }
    }
    const buf = this.#alloc(item.length * 8);
    try {
      mod.HEAPF64.set(item, buf / 8);
      return this.#takeString(
        mod._ncrystal_jsonquery_inputarray(buf, item.length),
      );
    } finally {
      mod._free(buf);
    }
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

  #call(query: string): string {
    const ptr = this.#string(query);
    try {
      return this.#takeString(this.#mod._ncrystal_jsonquery(ptr));
    } finally {
      this.#mod._free(ptr);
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
    if (!ptr) throw new Error('Out of memory');
    return ptr;
  }

  // Memory of the module (which gives 0 when it has no more).
  #alloc(nbytes: number): number {
    const ptr = this.#mod._malloc(nbytes);
    if (!ptr && nbytes > 0) throw new Error('Out of memory');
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
  query(...items: QueryItem[]): unknown {
    return this.nc.query([`${this.kind}handle`, this.id, ...items]);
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

  create(type: string, ...args: QueryItem[]): Handle {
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

// Whether the module stopped in the middle of a call (a trap, a C++
// exception reaching JavaScript, or a stack overflow), after which its
// state can not be trusted.
export function isTrap(e: unknown): boolean {
  return (
    e instanceof WebAssembly.RuntimeError ||
    (typeof WebAssembly.Exception === 'function' &&
      e instanceof WebAssembly.Exception) ||
    (e instanceof RangeError && /call stack/i.test(e.message))
  );
}
