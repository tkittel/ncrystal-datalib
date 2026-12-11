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

// Checks the validation data written by "ncdatalibtool sitedata" against
// NCrystal: materials must exist and cfg-strings must be valid.

import { readdirSync, readFileSync } from 'node:fs';
import { beforeAll, expect, test } from 'vitest';
import type { Core } from '../engine/core';
import { testCore } from '../engine/testcore';
import type { DataSource, MaterialValidation } from './validation';

const datadir = new URL('../../public/validation/', import.meta.url);
const readJson = (name: string) =>
  JSON.parse(readFileSync(new URL(name, datadir), 'utf8'));
let core: Core;

beforeAll(async () => {
  core = await testCore();
});

const own = ['index.json', 'datasets.json'];

test('index lists the files', () => {
  const files = readdirSync(datadir).filter((f) => !own.includes(f));
  const index: string[] = readJson('index.json').materials;
  expect(index.length).toBeGreaterThan(0);
  expect(files.sort()).toEqual(index.map((m) => `${m}.json`).sort());
});

test('each data set of the plots has its source and basis', () => {
  const sources: Record<string, DataSource> = readJson('datasets.json');
  const used = new Set<string>();
  for (const material of readJson('index.json').materials as string[]) {
    const data: MaterialValidation = readJson(`${material}.json`);
    for (const plot of data.plots)
      for (const d of plot.datasets) used.add(d.key);
  }
  expect([...used].sort()).toEqual(Object.keys(sources).sort());
  for (const src of Object.values(sources)) {
    expect(src.basis.label).toBeTruthy();
    // (a licence, a personal communication, or a publication)
    expect(
      src.basis.url ?? src.basis.by ?? src.publications[0]?.text,
    ).toBeTruthy();
  }
});

test('materials and cfg-strings are valid', () => {
  const known = new Set(core.listMaterials().map((m) => m.name));
  for (const material of readJson('index.json').materials as string[]) {
    expect(known, material).toContain(material);
    const data: MaterialValidation = readJson(`${material}.json`);
    expect(data.material).toBe(material);
    for (const plot of data.plots)
      for (const cfg of plot.cfgs)
        expect(() => core.dump(cfg, 0), cfg).not.toThrow();
  }
});
