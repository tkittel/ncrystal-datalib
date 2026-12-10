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

// The engine core on the WebAssembly module, for tests in Node (the module
// must have been built with wasm/build.py first).

import { readFileSync } from 'node:fs';
import type { BuildInfo } from './api';
import { Core } from './core';
import createModule from './generated/ncrystal.mjs';

const generated = new URL('./generated/', import.meta.url);

export const testBuildInfo: BuildInfo = JSON.parse(
  readFileSync(new URL('buildinfo.json', generated), 'utf8'),
);

type ModuleOptions = Omit<
  NonNullable<Parameters<typeof createModule>[0]>,
  'wasmBinary'
>;

export function testModule(options: ModuleOptions = {}) {
  return createModule({
    ...options,
    wasmBinary: readFileSync(new URL('ncrystal.wasm', generated)),
  });
}

export async function testCore(
  options: ModuleOptions = {},
  buildInfo = testBuildInfo,
): Promise<Core> {
  return new Core(await testModule(options), buildInfo);
}
