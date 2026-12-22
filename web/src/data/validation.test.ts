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
// NCrystal (materials must exist), and its curves written by
// scripts/validationcurves.ts (all cfg-strings must work).

import { readdirSync, readFileSync } from 'node:fs';
import { beforeAll, expect, test } from 'vitest';
import type { Core } from '../engine/core';
import { testCore } from '../engine/testcore';
import type { SiteCurves, SitePlots, ValidationIndex } from './validation';

const datadir = new URL('../../public/validation/', import.meta.url);
const curvesdir = new URL('../../public/validationcurves/', import.meta.url);
const readJson = (name: string, dir = datadir) =>
  JSON.parse(readFileSync(new URL(name, dir), 'utf8'));
let core: Core;

beforeAll(async () => {
  core = await testCore();
});

test('index lists the files', () => {
  const files = readdirSync(datadir).filter((f) => f !== 'index.json');
  const { materials: index, summaries }: ValidationIndex =
    readJson('index.json');
  expect(index.length).toBeGreaterThan(0);
  expect(files.sort()).toEqual(index.map((m) => `${m}.json`).sort());
  // (summaries only of those, with text, and the release written for)
  for (const [name, s] of Object.entries(summaries)) {
    expect(index).toContain(name);
    expect(s.paragraphs.length).toBeGreaterThan(0);
    expect(s.ncrystal).toMatch(/^\d+\.\d+\.\d+$/);
  }
});

test('each data set has its source and terms', () => {
  for (const material of readJson('index.json').materials as string[]) {
    const data: SitePlots = readJson(`${material}.json`);
    for (const plot of data.plots)
      for (const { source: src } of plot.datasets) {
        expect(src.terms.label).toBeTruthy();
        // (a licence, a personal communication, or a publication)
        expect(
          src.terms.url ?? src.terms.by ?? src.publications[0]?.text,
        ).toBeTruthy();
      }
  }
});

test('materials and curves are valid', () => {
  const known = new Set(core.listMaterials().map((m) => m.name));
  for (const material of readJson('index.json').materials as string[]) {
    expect(known, material).toContain(material);
    const data: SitePlots = readJson(`${material}.json`);
    expect(data.material).toBe(material);
    const curves: SiteCurves = readJson(`${material}.json`, curvesdir);
    expect(curves.plots.length).toBe(data.plots.length);
    data.plots.forEach((plot, i) => {
      const made = curves.plots[i]?.curves ?? [];
      // (in plots of each kind of atom, a curve for each)
      expect([...new Set(made.map((c) => c.cfg))]).toEqual([
        ...plot.cfgs,
        ...plot.extra_cfgs,
      ]);
      for (const c of made) {
        expect(c.y.length, c.cfg).toBe(c.x.length);
        expect(c.y.length, c.cfg).toBeGreaterThan(10);
      }
    });
  }
});
