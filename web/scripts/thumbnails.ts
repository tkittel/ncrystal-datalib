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
import { covalentRadius, elementOf } from '../src/data/radii';
import type { SearchFacts } from '../src/data/searchindex';
import type { MaterialValidation } from '../src/data/validation';
import { testCore } from '../src/engine/testcore';
import { unitCellScene } from '../src/model/matinfo';
import { miniMCPlot } from '../src/model/minimc';
import {
  cellThumbnail,
  elementsThumbnail,
  moleculesThumbnail,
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
const index = new URL('searchindex.json', generated);
const inputs = [
  new URL('ncrystal.wasm', generated),
  new URL('scripts/thumbnails.ts', web),
  validation,
  index,
  new URL('3rdparty/wikidata/covalent_radii.json', new URL('../', web)),
  ...readdirSync(model).map((f) => new URL(f, model)),
];

// Size of the pictures (CSS pixels).
const [width, height] = [96, 60];

if (upToDate(out, inputs)) {
  console.log('thumbnails: up to date');
} else {
  const core = await testCore({ print: () => {}, printErr: () => {} });
  const searchIndex = JSON.parse(readFileSync(index, 'utf8')) as Record<
    string,
    SearchFacts
  >;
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
  // The elements of the library, by the number of its materials with them
  // (atomic numbers as NCrystal knows them):
  const z = new Map(core.elements().map((symbol, i) => [symbol, i + 1]));
  const numbers: Record<number, number> = {};
  for (const [name, facts] of Object.entries(searchIndex))
    if (!name.startsWith('plugins::'))
      for (const e of new Set(facts.atoms.map(elementOf))) {
        const n = z.get(e ?? '');
        if (n) numbers[n] = (numbers[n] ?? 0) + 1;
      }
  thumbnails.library = elementsThumbnail(numbers, width, height);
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
  // Molecules of humid air, in about the numbers of the gas mixture
  // "gasmix::air/0.5relhumidity" (positions in angstrom, from the bond
  // lengths and the angle of water):
  const kinds = ['N', 'O', 'H', 'Ar'];
  const molecule = (...atoms: [string, number, number][]) => ({
    atoms: atoms.map(([label, x, y]) => ({
      x,
      y,
      r: covalentRadius(label) ?? 1,
      kind: kinds.indexOf(label),
    })),
  });
  const n2 = molecule(['N', -0.55, 0], ['N', 0.55, 0]);
  const o2 = molecule(['O', -0.6, 0], ['O', 0.6, 0]);
  const h2o = molecule(['O', 0, 0], ['H', -0.76, 0.59], ['H', 0.76, 0.59]);
  const ar = molecule(['Ar', 0, 0]);
  thumbnails.compose = moleculesThumbnail(
    [ar, h2o, o2, o2, o2, ...Array<typeof n2>(9).fill(n2)],
    5,
    width,
    height,
  );
  const result = core.miniMC(al, '1e5 times', ['theta']);
  const tally = result.tallies[0];
  if (tally) {
    const spec = miniMCPlot(result, tally, true);
    // (the total as a line in the colour of text, which shows the narrow
    // peaks of Bragg diffraction on any page)
    const curves = spec.curves.map((c) =>
      c.style === 'points' ? { ...c, style: 'line' as const } : c,
    );
    thumbnails.sim = plotThumbnail({ ...spec, curves }, width, height);
  }
  writeFileSync(out, `${JSON.stringify(thumbnails)}\n`);
  const size = Math.round(JSON.stringify(thumbnails).length / 1024);
  console.log(`thumbnails: ${Object.keys(thumbnails).length} (${size} kB)`);
}
