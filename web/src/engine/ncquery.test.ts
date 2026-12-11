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

// Tests of the access to NCrystal's JSON queries, and that the engine calls
// release all query handles they make.

import { beforeAll, expect, test } from 'vitest';
import { Core } from './core';
import { isTrap, NCQuery, NCrystalError } from './ncquery';
import { testBuildInfo, testModule } from './testcore';

let nc: NCQuery;
let core: Core;

beforeAll(async () => {
  const mod = await testModule();
  nc = new NCQuery(mod);
  core = new Core(mod, testBuildInfo);
});

const count = () => nc.query(['handle', 'count']) as number;

test('errors', () => {
  expect(() => nc.query(['nosuchquery'])).toThrow(NCrystalError);
  expect(() => nc.query(['nosuchquery'])).toThrow(/nosuchquery/);
  expect(() => nc.createHandle('matcfg', 'nosuchfile.ncmat')).toThrow(
    /nosuchfile/,
  );
  expect(() =>
    nc.query(['matcfg', 'normalise', 'stdlib::Al_sg225.ncmat\0;temp=x']),
  ).toThrow(NCrystalError);
  // (and works on afterwards)
  expect(nc.query(['version'])).toHaveProperty('str');
});

test('handles', () => {
  const n0 = count();
  const cfg = nc.createHandle('matcfg', 'stdlib::Al_sg225.ncmat');
  const info = nc.createHandle('info', cfg.id);
  expect(count()).toBe(n0 + 2);
  expect((info.query('bulk') as { stateofmatter: string }).stateofmatter).toBe(
    'solid',
  );
  info.release();
  info.release();
  cfg.release();
  expect(count()).toBe(n0);
  expect(() => info.query('bulk')).toThrow(NCrystalError);
});

test('handle scopes', () => {
  const n0 = count();
  const phases = 'phases<0.3*Al_sg225.ncmat&0.7*Be_sg194.ncmat>';
  const fractions = nc.withHandles((scope) => {
    const cfg = scope.create('matcfg', phases);
    const info = scope.create('info', cfg.id);
    const { phases: fr } = info.query('basic') as { phases: number[] };
    const phase = scope.adopt('info', info.query('phasehandle', '1'));
    expect(phase.query('basic')).toHaveProperty('phases', null);
    expect(count()).toBe(n0 + 3);
    return fr;
  });
  expect(fractions).toEqual([0.3, 0.7]);
  expect(count()).toBe(n0);
  // Also when the function throws:
  expect(() =>
    nc.withHandles((scope) => {
      scope.create('matcfg', 'stdlib::Al_sg225.ncmat');
      throw new Error('stop');
    }),
  ).toThrow('stop');
  expect(count()).toBe(n0);
});

test('arrays', () => {
  nc.withHandles((scope) => {
    const cfg = scope.create('matcfg', 'stdlib::Al_sg225.ncmat');
    const scatter = scope.create('scatter', cfg.id);
    // Larger than any limit on the length of query strings:
    const n = 300000;
    const ekin = Float64Array.from({ length: n }, (_, i) => 1e-3 + i * 1e-7);
    const xs = scatter.queryWith([ekin], 'xsect') as Float64Array;
    expect(xs).toBeInstanceOf(Float64Array);
    expect(xs).toHaveLength(n);
    expect(xs.every((x) => x > 0)).toBe(true);
    // Plain arrays too:
    const first = scatter.queryWith(
      [[ekin[0] ?? 0, 1]],
      'xsect',
    ) as Float64Array;
    expect(first).toHaveLength(2);
    expect(first[0]).toBe(xs[0]);
  });
});

test('items of any characters', () => {
  // (lengths in bytes of UTF-8)
  const items = ['plain', 'a\x07b', '-dash', 'nul\0inside', 'äøå', ''];
  const res = nc.query(['test', 'inputtext', ...items]) as [number, string][];
  expect(res.map(([n]) => n)).toEqual([5, 3, 5, 10, 6, 0]);
  expect(res[4]?.[1]).toBe('äøå');
  const text = 'NCMAT v7\n# äøå \x07\n@DENSITY\n  1 g_per_cm3\n';
  nc.query(['textdata', 'register', 'inputtext.ncmat', text]);
  const { content } = nc.query(['textdata', 'inputtext.ncmat']) as {
    content: string;
  };
  expect(content).toBe(text);
});

test('arrays for queries not taking them', () => {
  expect(() => nc.query(['version'], [[1]])).toThrow(/does not take arrays/);
});

test('engine calls release their handles', () => {
  const n0 = count();
  const cfg = 'stdlib::Al_sg225.ncmat';
  const phases = 'phases<0.5*Al_sg225.ncmat&0.5*Be_sg194.ncmat>';
  core.materialInfo(cfg, { maxPlanes: 5 });
  core.materialInfo(phases, { maxPlanes: 5 });
  core.crossSections(cfg, new Float64Array([0.025]));
  core.dump(cfg, 0);
  core.process(cfg, 'scatter');
  core.planeIndices(cfg, 0);
  core.sampleScatterings(cfg, 0.025, 10);
  core.kernel(cfg, 0);
  expect(() =>
    core.materialInfo('nosuchfile.ncmat', { maxPlanes: 5 }),
  ).toThrow();
  expect(() => core.kernel(cfg, 99)).toThrow();
  expect(count()).toBe(n0);
});

test('traps of the module', () => {
  expect(isTrap(new WebAssembly.RuntimeError('unreachable'))).toBe(true);
  expect(isTrap(new RangeError('Maximum call stack size exceeded'))).toBe(true);
  expect(isTrap(new RangeError('Invalid array length'))).toBe(false);
  expect(isTrap(new Error('No such file'))).toBe(false);
});
