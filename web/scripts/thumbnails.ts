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

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { covalentRadius, elementOf } from '../src/data/radii';
import type { SearchFacts } from '../src/data/searchindex';
import {
  type SiteCurves,
  type SitePlots,
  withCurves,
} from '../src/data/validation';
import { testCore } from '../src/engine/testcore';
import { unitCellScene } from '../src/model/matinfo';
import { miniMCPlot } from '../src/model/minimc';
import {
  atomsThumbnail,
  cellThumbnail,
  elementsThumbnail,
  lattice,
  plotThumbnail,
  randomNumbers,
  scatter,
  type Thumbnail,
} from '../src/model/thumbnail';
import { wl2ekin } from '../src/model/units';
import { validationPlotSpec } from '../src/model/validationplot';
import { comparisonPlot, xsEnergyGrid } from '../src/model/xsplot';
import { upToDate } from './uptodate';

const web = new URL('../', import.meta.url);
const generated = new URL('src/engine/generated/', web);
const out = new URL('thumbnails.json', generated);
const validation = new URL('public/validation/Al_sg225.ncmat.json', web);
const validationCurves = new URL(
  'public/validationcurves/Al_sg225.ncmat.json',
  web,
);
const index = new URL('searchindex.json', generated);
const inputs = [
  new URL('ncrystal.wasm', generated),
  // (all code, as it is run)
  new URL('scripts/', web),
  new URL('src/', web),
  index,
  // (of Al, in builds with it)
  ...[validation, validationCurves].filter((u) => existsSync(u)),
  new URL('3rdparty/wikidata/covalent_radii.json', new URL('../', web)),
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
        cfgs.map((cfg) => ({
          cfg,
          xs: core.crossSections(cfg, grid),
          tokens: core.tokeniseCfg(core.normaliseCfg(cfg)),
        })),
        'wavelength',
        true,
      ),
      width,
      height,
    );
  // (builds with only some data files may lack these, and then the
  // pictures made of them)
  const al = 'stdlib::Al_sg225.ncmat';
  const corundum = 'stdlib::Al2O3_sg167_Corundum.ncmat';
  // (the search index names those of the library without "stdlib::")
  const inBuild = (name: string) =>
    name.replace(/^stdlib::/, '') in searchIndex;
  const hasAl = inBuild(al);
  const cell = [corundum, al].find(inBuild);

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
  if (hasAl)
    thumbnails.params = compare(
      ['20K', '293.15K', '600K'].map((t) => `${al};temp=${t}`),
    );
  const scene =
    cell && unitCellScene(core.materialInfo(cell, { maxPlanes: 0 }));
  if (scene) thumbnails.structure = cellThumbnail(scene, width, height);
  const read = <T>(u: URL) => JSON.parse(readFileSync(u, 'utf8')) as T;
  const plot =
    hasAl &&
    withCurves(read<SitePlots>(validation), read<SiteCurves>(validationCurves))
      .plots[0];
  if (plot)
    thumbnails.validation = plotThumbnail(
      validationPlotSpec(al, plot, false),
      width,
      height,
    );
  // What can be composed, side by side: a gas mixture (molecules of
  // humid air: N2, O2, H2O, Ar) and an amorphous solid (two kinds of atoms
  // in no order). (positions in pixels, at 5 pixels per angstrom for the
  // molecules, from their bond lengths and the angle of water; colours by
  // kind as in unit cells, oxygen alike in all)
  const at = (label: string, x: number, y: number, kind: number) => ({
    x: 5 * x,
    y: 5 * y,
    r: 5 * (covalentRadius(label) ?? 1),
    kind,
  });
  const n2 = [at('N', -0.55, 0, 0), at('N', 0.55, 0, 0)];
  const o2 = [at('O', -0.6, 0, 1), at('O', 0.6, 0, 1)];
  const h2o = [
    at('O', 0, 0, 1),
    at('H', -0.76, 0.59, 2),
    at('H', 0.76, 0.59, 2),
  ];
  const ar = [at('Ar', 0, 0, 3)];
  const half = (width - 4) / 2;
  const random = randomNumbers(7);
  const solid = [{ x: 0, y: 0, r: 2.6, kind: 4 }];
  const oxygen = [{ x: 0, y: 0, r: 1.8, kind: 1 }];
  thumbnails.compose = atomsThumbnail(
    [
      ...scatter(
        [ar, h2o, o2, ...Array<typeof n2>(4).fill(n2)],
        { x: 0, y: 0, width: half, height },
        random,
      ),
      ...scatter(
        [solid, oxygen, oxygen],
        { x: width - half, y: 0, width: half, height },
        random,
        { gap: 0.15, fill: true },
      ),
    ],
    width,
    height,
  );
  // Grains of two crystals, for the phases panel:
  const grains = { x: 0, y: 0, width: height, height };
  // (the boundary between the grains, a slanted line through the middle)
  const side = (x: number, y: number) =>
    y - height / 2 - 0.5 * (x - height / 2);
  thumbnails.phases = atomsThumbnail(
    [
      ...lattice(
        grains,
        5.5,
        0.3,
        2.4,
        () => 5,
        (x, y) => side(x, y) < -2,
      ),
      ...lattice(
        grains,
        4.2,
        -0.5,
        1.8,
        (n) => (n % 2 ? 1 : 6),
        (x, y) => side(x, y) > 2,
      ),
    ],
    height,
    height,
  );
  const result = hasAl ? core.miniMC(al, '1e5 times', ['theta']) : undefined;
  const tally = result?.tallies[0];
  if (result && tally) {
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
