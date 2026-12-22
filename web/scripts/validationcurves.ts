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
// plots in public/validation/, a file per material (see data/validation.ts),
// with what is made from the measured data with NCrystal (the scales of
// densities of states, apparent Debye temperatures, and curves from phonon
// spectra), and the curves of other data files of the materials (written
// to public/validation/ as well). Run by run.mjs,
// and for each material only when the module, the code or its plots changed
// since. Any failure of NCrystal stops the build.

import {
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import type { SiteCurves, SitePlots } from '../src/data/validation';
import type { BuildInfo } from '../src/engine/api';
import type { Core } from '../src/engine/core';
import { testCore } from '../src/engine/testcore';
import {
  checkVDOSOf,
  curves,
  madeOfData,
  oldCurves,
  swappedCurves,
  vdosCurves,
} from '../src/model/validationcurves';
import { upToDate } from './uptodate';

// Stops the build with a message (without a trace of the code).
function fail(message: string): never {
  console.error(`ERROR: ${message}`);
  process.exit(1);
}

const web = new URL('../', import.meta.url);
const generated = new URL('src/engine/generated/', web);
const plotsDir = new URL('public/validation/', web);
const outDir = new URL('public/validationcurves/', web);
const oldDir = new URL('old/', generated);
const inputs = [
  new URL('ncrystal.wasm', generated),
  new URL('buildinfo.json', generated),
  // (the code run)
  new URL('scripts/', web),
  new URL('src/data/', web),
  new URL('src/engine/', web),
  new URL('src/model/', web),
];

const info = JSON.parse(
  readFileSync(new URL('buildinfo.json', generated), 'utf8'),
) as BuildInfo;
const old = info.stdlib_old ?? [];
// (previous versions of data files, in builds with them)
if (old.length) inputs.push(oldDir);
const { materials } = JSON.parse(
  readFileSync(new URL('index.json', plotsDir), 'utf8'),
) as { materials: string[] };
const names = new Set(materials.map((m) => `${m}.json`));
const lacking = old.filter((m) => !materials.includes(m));
if (lacking.length)
  fail(
    `Previous versions given of data files without validation plots: ${lacking.join(', ')}`,
  );
mkdirSync(outDir, { recursive: true });
for (const name of readdirSync(outDir))
  if (!names.has(name)) rmSync(new URL(name, outDir), { recursive: true });
let core: Core | undefined;
const registered = new Set<string>();
let made = 0;
for (const name of names) {
  const plots = new URL(name, plotsDir);
  const out = new URL(name, outDir);
  const site = JSON.parse(readFileSync(plots, 'utf8')) as SitePlots;
  const datafiles = site.datafiles.map((d) => new URL(d.name, plotsDir));
  if (upToDate(out, [...inputs, plots, ...datafiles])) continue;
  // (NCrystal warns of some data files)
  core ??= await testCore({ print: () => {}, printErr: () => {} });
  const c = core;
  const material = site.material;
  // (a data file can be of several materials)
  site.datafiles.forEach((d, i) => {
    if (registered.has(d.name)) return;
    c.registerData(d.name, readFileSync(datafiles[i] as URL, 'utf8'));
    registered.add(d.name);
  });
  if (old.includes(material))
    c.registerData(
      `old/${material}`,
      readFileSync(new URL(material, oldDir), 'utf8'),
    );
  const make = (): SiteCurves => ({
    plots: site.plots.map((p) => {
      const cfgs = [...p.cfgs, ...p.extra_cfgs];
      const all = cfgs.flatMap((cfg) => curves(c, p, cfg));
      const data = madeOfData(c, material, p, all);
      checkVDOSOf(c, material, p);
      return {
        curves: all,
        ...(old.includes(material)
          ? { old_curves: oldCurves(c, material, p, cfgs, all) }
          : {}),
        ...(p.from_vdos.length
          ? {
              vdos_curves: p.from_vdos.map((f) =>
                vdosCurves(c, material, p, f),
              ),
            }
          : {}),
        ...(site.datafiles.length
          ? {
              datafile_curves: site.datafiles.map((d) =>
                swappedCurves(c, material, p, cfgs, all, d.name),
              ),
            }
          : {}),
        ...(data.some((d) => d.some((s) => Object.keys(s).length))
          ? { datasets: data }
          : {}),
      };
    }),
  });
  let result: SiteCurves;
  try {
    result = make();
  } catch (e) {
    fail(e instanceof Error ? e.message : String(e));
  }
  writeFileSync(out, `${JSON.stringify(result)}\n`);
  made++;
}
console.log(
  made ? `validationcurves: ${made} materials` : 'validationcurves: up to date',
);
