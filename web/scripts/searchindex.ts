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
// searchindex.mjs, and only when the module or this code changed since.

import { readFileSync, statSync, writeFileSync } from 'node:fs';
import type { SearchFacts } from '../src/data/searchindex';
import { testCore } from '../src/engine/testcore';
import { searchFacts } from '../src/model/search';

const web = new URL('../', import.meta.url);
const generated = new URL('src/engine/generated/', web);
const out = new URL('searchindex.json', generated);
const inputs = [
  new URL('ncrystal.wasm', generated),
  new URL('buildinfo.json', generated),
  new URL('scripts/searchindex.ts', web),
  new URL('src/model/search.ts', web),
];
const mtime = (u: URL) => statSync(u, { throwIfNoEntry: false })?.mtimeMs;
const written = mtime(out);
if (written && inputs.every((u) => (mtime(u) ?? Infinity) < written)) {
  console.log('searchindex: up to date');
} else {
  const core = await testCore({
    pluginData: (plugin: string, file: string) =>
      readFileSync(new URL(`public/plugins/${plugin}/${file}`, web), 'utf8'),
    // (NCrystal warns of some data files)
    print: () => {},
    printErr: () => {},
  });
  const plugins = core.buildInfo().plugins.filter((p) => !p.problem);
  try {
    core.usePlugins(plugins.map((p) => p.name));
  } catch (e) {
    console.warn(`searchindex: ${e instanceof Error ? e.message : e}`);
  }
  const index: Record<string, SearchFacts> = {};
  // (a module built without plugins has no source "plugins")
  for (const source of plugins.length ? ['stdlib', 'plugins'] : ['stdlib']) {
    for (const e of core.browse(source)) {
      if (e.hidden) continue;
      // (as named in the list of materials)
      const name = e.fullkey.replace(/^stdlib::/, '');
      if (e.info) index[name] = searchFacts(e.info);
      else console.warn(`searchindex: ${name} left out: ${e.error}`);
    }
  }
  writeFileSync(out, `${JSON.stringify(index)}\n`);
  console.log(`searchindex: ${Object.keys(index).length} materials`);
}
