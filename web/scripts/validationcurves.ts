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

// Writes public/validationcurves/: the NCrystal curves of the validation
// plots in public/validation/, a file per material (see data/validation.ts).
// Run by run.mjs, and for each material only when the module, the code or
// its plots changed since.

import {
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import type {
  SiteCurves,
  SitePlots,
  ValidationCurve,
} from '../src/data/validation';
import type { Core } from '../src/engine/core';
import { testCore } from '../src/engine/testcore';
import {
  braggEdges,
  cfgTemperature,
  thinned,
  validationEnergies,
} from '../src/model/validationplot';
import { totalXs } from '../src/model/xsplot';
import { upToDate } from './uptodate';

const web = new URL('../', import.meta.url);
const generated = new URL('src/engine/generated/', web);
const plotsDir = new URL('public/validation/', web);
const outDir = new URL('public/validationcurves/', web);
const inputs = [
  new URL('ncrystal.wasm', generated),
  new URL('buildinfo.json', generated),
  // (the code run)
  new URL('scripts/', web),
  new URL('src/data/', web),
  new URL('src/engine/', web),
  new URL('src/model/', web),
];

// Points just below and above the first Bragg edges are added to the grid,
// and points dropped where lines between the others are within a relative
// tolerance.
const edges = 50;
const tolerance = 1e-3;

const sig = (v: number, digits: number) => +v.toPrecision(digits);

function curve(
  core: Core,
  plot: SitePlots['plots'][number],
  cfg: string,
): ValidationCurve {
  try {
    const info = core.materialInfo(cfg, { maxPlanes: edges });
    const ekin = validationEnergies(plot, braggEdges(info, edges));
    const xs = totalXs(core.crossSections(cfg, ekin));
    const keep = thinned(ekin, xs, tolerance);
    return {
      cfg,
      error: null,
      temperature: cfgTemperature(core.decodeCfg(cfg)) ?? null,
      // (enough digits to keep the points at Bragg edges apart)
      ekin: keep.map((i) => sig(ekin[i] as number, 10)),
      xs: keep.map((i) => sig(xs[i] as number, 6)),
    };
  } catch (e) {
    return {
      cfg,
      error: e instanceof Error ? e.message : String(e),
      temperature: null,
      ekin: [],
      xs: [],
    };
  }
}

const { materials } = JSON.parse(
  readFileSync(new URL('index.json', plotsDir), 'utf8'),
) as { materials: string[] };
const names = new Set(materials.map((m) => `${m}.json`));
mkdirSync(outDir, { recursive: true });
for (const name of readdirSync(outDir))
  if (!names.has(name)) rmSync(new URL(name, outDir), { recursive: true });
let core: Core | undefined;
let made = 0;
for (const name of names) {
  const plots = new URL(name, plotsDir);
  const out = new URL(name, outDir);
  if (upToDate(out, [...inputs, plots])) continue;
  // (NCrystal warns of some data files)
  core ??= await testCore({ print: () => {}, printErr: () => {} });
  const site = JSON.parse(readFileSync(plots, 'utf8')) as SitePlots;
  const result: SiteCurves = {
    plots: site.plots.map((p) => ({
      curves: [...p.cfgs, ...p.extra_cfgs].map((c) =>
        curve(core as Core, p, c),
      ),
    })),
  };
  writeFileSync(out, `${JSON.stringify(result)}\n`);
  made++;
}
console.log(
  made ? `validationcurves: ${made} materials` : 'validationcurves: up to date',
);
