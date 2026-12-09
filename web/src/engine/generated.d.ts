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

// Types of the files written by wasm/build.py to the generated/ directory.

declare module '*/generated/ncrystal.mjs' {
  // The functions of wasm/ncweb.c (pointers are numbers), and helpers from
  // Emscripten.
  export interface NCWebModule {
    _malloc(nbytes: number): number;
    _free(ptr: number): void;
    _ncweb_init(): void;
    _ncweb_error(): number;
    _ncweb_free(str: number): void;
    _ncweb_version(): number;
    _ncweb_query(query: number): number;
    _ncweb_dump(cfgstr: number, verbosity: number): number;
    _ncweb_process(cfgstr: number, absorption: number): number;
    _ncweb_xsect(
      cfgstr: number,
      n: number,
      ekin: number,
      scat: number,
      absn: number,
    ): number;
    _ncweb_sample(
      cfgstr: number,
      ekin: number,
      n: number,
      seed: number,
      ekinFinal: number,
      mu: number,
    ): number;
    _ncweb_textdata(name: number): number;
    _ncweb_register(name: number, data: number): number;
    _ncweb_hklindices(cfgstr: number, idx: number): number;
    _ncweb_kernel(
      cfgstr: number,
      idyninfo: number,
      vdoslux: number,
      meta: number,
      alpha: number,
      beta: number,
      sab: number,
    ): number;
    _ncweb_has_plugin(name: number): number;
    _ncweb_plugin(name: number, files: number): number;
    _ncweb_plugin_test(name: number): number;
    UTF8ToString(ptr: number): string;
    stringToNewUTF8(str: string): number;
    // Must be looked up anew after each call, since it is replaced when the
    // memory grows.
    HEAPF64: Float64Array;
  }
  export default function createModule(options?: {
    locateFile?: (path: string) => string;
    wasmBinary?: ArrayBufferView | ArrayBuffer;
    // Gives the text of a data file of a plugin, or null if it can not be
    // had. It is called when NCrystal needs the file, and must answer at
    // once.
    pluginData?: (plugin: string, file: string) => string | null;
    // Where messages of NCrystal go (standard output and error).
    print?: (text: string) => void;
    printErr?: (text: string) => void;
  }): Promise<NCWebModule>;
}

declare module '*/generated/buildinfo.json' {
  const info: import('./api').BuildInfo;
  export default info;
}
