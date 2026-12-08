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

// Tries out the WebAssembly module with plugins switched on, for build.py:
//
//   node checkplugins.mjs <path to ncrystal.mjs> <path to JSON file>
//                         [--test] [<name of plugin> ...]
//
// The JSON file tells where the data files of the plugins are:
// { <name of plugin>: { <name of file>: <path> } }.
//
// The plugins named are switched on, in the order given. Then, with --test,
// the test functions which each of them came with are run. Without it,
// NCrystal must still work for a material of its standard data library:
// plugins take part in how all materials are set up, so a faulty one can
// break those too. Ends with success if all of that went well. A plugin
// which fails here would otherwise fail in the browsers of those who use
// the website.

import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const [modulePath, filesPath, ...rest] = process.argv.slice(2);
if (!modulePath || !filesPath) throw new Error('Too few arguments');
const test = rest[0] === '--test';
const plugins = test ? rest.slice(1) : rest;
const files = JSON.parse(readFileSync(filesPath, 'utf8'));

const { default: createModule } = await import(pathToFileURL(modulePath).href);
const mod = await createModule({
  pluginData: (plugin, file) => {
    const path = files[plugin]?.[file];
    return path ? readFileSync(path, 'utf8') : null;
  },
});
mod._ncweb_init();

function fail(what) {
  const msg = mod.UTF8ToString(mod._ncweb_error());
  console.error(`checkplugins: ${what} failed: ${msg}`);
  process.exit(1);
}

for (const name of plugins) {
  const nameptr = mod.stringToNewUTF8(name);
  const filesptr = mod.stringToNewUTF8(
    Object.keys(files[name] ?? {}).join('\n'),
  );
  if (!mod._ncweb_has_plugin(nameptr)) fail(`Finding plugin ${name}`);
  if (!mod._ncweb_plugin(nameptr, filesptr)) fail(`Plugin ${name}`);
  mod._free(nameptr);
  mod._free(filesptr);
}

if (test) {
  for (const name of plugins) {
    const nameptr = mod.stringToNewUTF8(name);
    const n = mod._ncweb_plugin_test(nameptr);
    mod._free(nameptr);
    if (n < 0) fail(`A test function of plugin ${name}`);
    console.log(`checkplugins: ${name} passed its ${n} test functions`);
  }
} else {
  // Cross sections of aluminium at 2 and 5 Aa:
  const n = 2;
  const cfgptr = mod.stringToNewUTF8('stdlib::Al_sg225.ncmat');
  const buf = mod._malloc(3 * n * 8);
  mod.HEAPF64.set([0.0818 / 2 ** 2, 0.0818 / 5 ** 2], buf / 8);
  if (!mod._ncweb_xsect(cfgptr, n, buf, buf + n * 8, buf + 2 * n * 8))
    fail('A calculation with these plugins');
  const scatter = mod.HEAPF64.slice(buf / 8 + n, buf / 8 + 2 * n);
  if (!scatter.every((xs) => Number.isFinite(xs) && xs > 0)) {
    console.error(`checkplugins: unexpected cross sections: ${scatter}`);
    process.exit(1);
  }
  console.log(`checkplugins: fine with ${plugins.length} plugins`);
}
