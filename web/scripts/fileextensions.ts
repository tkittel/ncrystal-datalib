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

// Writes the file extensions which NCrystal reads,
// and those which each plugin adds, to fileextensions.json.

import { writeFileSync } from 'node:fs';
import type { FileExtensions } from '../src/data/fileextensions';
import { testCore } from '../src/engine/testcore';
import { usablePlugins } from '../src/model/plugins';
import { upToDate } from './uptodate';

const web = new URL('../', import.meta.url);
const generated = new URL('src/engine/generated/', web);
const out = new URL('fileextensions.json', generated);
const inputs = [
  new URL('ncrystal.wasm', generated),
  new URL('buildinfo.json', generated),
  // (all code, as it is run)
  new URL('scripts/', web),
  new URL('src/', web),
];
if (upToDate(out, inputs)) {
  console.log('fileextensions: up to date');
} else {
  // (a core for each plugin, as plugins can not be switched off again)
  const start = () => testCore({ print: () => {}, printErr: () => {} });
  const core = await start();
  const result: FileExtensions = { base: core.fileExtensions(), plugins: {} };
  const plugins = core.buildInfo().plugins;
  for (const p of plugins.filter((p) => !p.problem)) {
    const own = await start();
    try {
      own.usePlugins(usablePlugins(plugins, [p.name]));
    } catch (e) {
      console.warn(`fileextensions: ${e instanceof Error ? e.message : e}`);
      continue;
    }
    const added = own.fileExtensions().filter((x) => !result.base.includes(x));
    if (added.length) result.plugins[p.name] = added;
  }
  writeFileSync(out, `${JSON.stringify(result)}\n`);
  console.log(
    `fileextensions: ${[...result.base, ...Object.values(result.plugins).flat()].join(', ')}`,
  );
}
