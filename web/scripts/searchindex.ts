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

// Writes src/engine/generated/searchindex.json: what the search of the
// material list knows of each material of the standard data library and of
// the plugins, as NCrystal finds on loading it (see model/search.ts). Run by
// run.mjs, and only when the module or this code changed since.

import { readFileSync, writeFileSync } from 'node:fs';
import type { SearchFacts } from '../src/data/searchindex';
import type { BrowsedEntry } from '../src/engine/api';
import { testCore } from '../src/engine/testcore';
import { usablePlugins } from '../src/model/plugins';
import { searchFacts } from '../src/model/search';
import { upToDate } from './uptodate';

const web = new URL('../', import.meta.url);
const generated = new URL('src/engine/generated/', web);
const out = new URL('searchindex.json', generated);
const inputs = [
  new URL('ncrystal.wasm', generated),
  new URL('buildinfo.json', generated),
  // (all code, as it is run)
  new URL('scripts/', web),
  new URL('src/', web),
];
if (upToDate(out, inputs)) {
  console.log('searchindex: up to date');
} else {
  // Each plugin in a module of its own, and the library in one without
  // plugins, so that no plugin can change what is found of the others.
  const start = () =>
    testCore({
      pluginData: (plugin: string, file: string) =>
        readFileSync(new URL(`public/plugins/${plugin}/${file}`, web), 'utf8'),
      // (NCrystal warns of some data files)
      print: () => {},
      printErr: () => {},
    });
  const index: Record<string, SearchFacts> = {};
  const add = (entries: BrowsedEntry[]) => {
    for (const e of entries) {
      if (e.hidden) continue;
      // (as named in the list of materials)
      const name = e.fullkey.replace(/^stdlib::/, '');
      if (e.info) index[name] = searchFacts(e.info);
      else console.warn(`searchindex: ${name} left out: ${e.error}`);
    }
  };
  const core = await start();
  add(core.browse('stdlib'));
  // Each plugin in a core of its own, with only the plugins it needs, so
  // that one plugin can not change what is told of the files of others.
  const plugins = core.buildInfo().plugins;
  for (const p of plugins.filter((p) => !p.problem)) {
    const own = await start();
    // (the build keeps only plugins which can be switched on)
    own.usePlugins(usablePlugins(plugins, [p.name]));
    const prefix = `plugins::${p.name}/`;
    const found = own
      .browse('plugins')
      .filter((e) => e.fullkey.startsWith(prefix));
    const keys = new Set(found.map((e) => e.fullkey));
    const missing = p.files.filter((f) => !keys.has(prefix + f.name));
    if (missing.length)
      throw new Error(
        `searchindex: NCrystal does not list ${missing.map((f) => prefix + f.name).join(', ')}`,
      );
    add(found);
  }
  writeFileSync(out, `${JSON.stringify(index)}\n`);
  console.log(`searchindex: ${Object.keys(index).length} materials`);
}
