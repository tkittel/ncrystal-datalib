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

// Writes src/engine/generated/thumbnails.json: the small pictures on the
// cards of the landing page (see model/thumbnail.ts), by the name of each
// card. Run by run.mjs, and only when what they are made from changed.

import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import type { MaterialValidation } from '../src/data/validation';
import { testCore } from '../src/engine/testcore';
import { unitCellScene } from '../src/model/matinfo';
import { miniMCPlot } from '../src/model/minimc';
import {
  cellThumbnail,
  plotThumbnail,
  type Thumbnail,
} from '../src/model/thumbnail';
import { wl2ekin } from '../src/model/units';
import {
  validationGrid,
  validationPlotSpec,
} from '../src/model/validationplot';
import { comparisonPlot, xsEnergyGrid } from '../src/model/xsplot';
import { upToDate } from './uptodate';

const web = new URL('../', import.meta.url);
const generated = new URL('src/engine/generated/', web);
const out = new URL('thumbnails.json', generated);
const model = new URL('src/model/', web);
const validation = new URL('public/validation/Al_sg225.ncmat.json', web);
const inputs = [
  new URL('ncrystal.wasm', generated),
  new URL('scripts/thumbnails.ts', web),
  validation,
  ...readdirSync(model).map((f) => new URL(f, model)),
];

// Size of the pictures (CSS pixels).
const [width, height] = [96, 60];

if (upToDate(out, inputs)) {
  console.log('thumbnails: up to date');
} else {
  const core = await testCore({ print: () => {}, printErr: () => {} });
  // (by wavelength, where Bragg edges are easy to see)
  const grid = xsEnergyGrid(wl2ekin(12.5), wl2ekin(0.2), 1500);
  const compare = (cfgs: string[]) =>
    plotThumbnail(
      comparisonPlot(
        cfgs.map((cfg) => ({ cfg, xs: core.crossSections(cfg, grid) })),
        'wavelength',
        'total',
      ),
      width,
      height,
    );
  const al = 'stdlib::Al_sg225.ncmat';
  const corundum = 'stdlib::Al2O3_sg167_Corundum.ncmat';

  const thumbnails: Record<string, Thumbnail> = {};
  thumbnails.library = compare(
    ['Be_sg194', 'Fe_sg229_Iron-alpha', 'Cu_sg225', 'Ni_sg225'].map(
      (name) => `stdlib::${name}.ncmat`,
    ),
  );
  thumbnails.params = compare(
    ['20K', '293.15K', '600K'].map((t) => `${al};temp=${t}`),
  );
  const scene = unitCellScene(core.materialInfo(corundum, { maxPlanes: 0 }));
  if (scene) thumbnails.structure = cellThumbnail(scene, width, height);
  const { plots } = JSON.parse(
    readFileSync(validation, 'utf8'),
  ) as MaterialValidation;
  const plot = plots[0];
  if (plot) {
    const ekin = validationGrid(plot);
    const curves = plot.cfgs.map((cfg) => ({
      cfg,
      xs: core.crossSections(cfg, ekin),
    }));
    thumbnails.validation = plotThumbnail(
      validationPlotSpec(al, plot, curves),
      width,
      height,
    );
  }
  thumbnails.compose = compare([
    al,
    corundum,
    `phases<0.95*${al}&0.05*${corundum}>`,
  ]);
  const result = core.miniMC(al, '1e5 times', ['theta']);
  const tally = result.tallies[0];
  if (tally)
    thumbnails.sim = plotThumbnail(
      miniMCPlot(result, tally, true),
      width,
      height,
    );
  writeFileSync(out, `${JSON.stringify(thumbnails)}\n`);
  const size = Math.round(JSON.stringify(thumbnails).length / 1024);
  console.log(`thumbnails: ${Object.keys(thumbnails).length} (${size} kB)`);
}
