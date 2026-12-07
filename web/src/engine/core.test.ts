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

// Tests of the engine calls, directly on the WebAssembly module (which must
// have been built with wasm/build.py first).

import { readFileSync } from 'node:fs';
import { beforeAll, expect, test } from 'vitest';
import { Core } from './core';
import createModule from './generated/ncrystal.mjs';

const generated = new URL('./generated/', import.meta.url);
let core: Core;

beforeAll(async () => {
  const mod = await createModule({
    wasmBinary: readFileSync(new URL('ncrystal.wasm', generated)),
  });
  const info = readFileSync(new URL('buildinfo.json', generated), 'utf8');
  core = new Core(mod, JSON.parse(info));
});

test('build info', () => {
  expect(core.buildInfo().version).toMatch(/^\d+\.\d+\.\d+$/);
});

test('list of materials', () => {
  const entries = core.listMaterials();
  expect(entries.length).toBeGreaterThan(100);
  const al = entries.find((e) => e.name === 'Al_sg225.ncmat');
  expect(al?.description).toMatch(/^Aluminium/);
});

test('cross sections', () => {
  const ekin = Float64Array.of(1e-4, 0.0253, 1);
  const xs = core.crossSections('Al_sg225.ncmat;temp=20C', ekin);
  expect(xs.ekin).toBe(ekin);
  expect(xs.scatter).toHaveLength(3);
  // Aluminium: absorption is 0.231 barn at 0.0253 eV, and falls as 1/v:
  expect(xs.absorption[1]).toBeCloseTo(0.231, 3);
  expect(xs.absorption[2]).toBeCloseTo(0.231 * Math.sqrt(0.0253), 4);
  // Below the Bragg threshold and far above it:
  expect(xs.scatter[0]).toBeLessThan(0.7);
  expect(xs.scatter[2]).toBeGreaterThan(1.2);
  expect(xs.scatter[2]).toBeLessThan(1.6);
});

test('dump', () => {
  expect(core.dump('Al_sg225.ncmat')).toContain('Data source: Al_sg225.ncmat');
});

test('errors', () => {
  const ekin = Float64Array.of(1);
  expect(() => core.crossSections('nosuchfile.ncmat', ekin)).toThrow(
    /nosuchfile\.ncmat/,
  );
  expect(() => core.dump('Al_sg225.ncmat;nosuchpar=1')).toThrow(/nosuchpar/);
  // Still usable after errors:
  expect(core.dump('Al_sg225.ncmat')).toContain(
    'Composition (by mole): 100% Al',
  );
});
