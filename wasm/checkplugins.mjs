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
// The JSON file tells whether each plugin has code, and where its data files
// are: { <name of plugin>: { code: <bool>, files: { <name of file>: <path> } } }.
//
// The plugins named are switched on, in the order given. Then, with --test,
// the test functions which each of those with code came with are run. Without it,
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
    const path = files[plugin]?.files[file];
    return path ? readFileSync(path, 'utf8') : null;
  },
});
mod._ncrystal_sethaltonerror(0);
mod._ncrystal_setquietonerror(1);

function fail(what, msg = mod.UTF8ToString(mod._ncweb_error()) || '?') {
  console.error(`checkplugins: ${what} failed: ${msg}`);
  process.exit(1);
}

// NCrystal JSON query (items of type number[] are passed as input arrays),
// failing on errors.
function query(items) {
  const parts = items.map((item) => {
    if (typeof item === 'string') return item;
    const buf = mod._malloc(item.length * 8);
    mod.HEAPF64.set(item, buf / 8);
    const ptr = mod._ncrystal_jsonquery_inputarray(buf, item.length);
    mod._free(buf);
    const placeholder = mod.UTF8ToString(ptr);
    mod._ncrystal_dealloc_string(ptr);
    return placeholder;
  });
  const qptr = mod.stringToNewUTF8(['noexcept', ...parts].join('\x07'));
  const rptr = mod._ncrystal_jsonquery(qptr);
  mod._free(qptr);
  const res = JSON.parse(mod.UTF8ToString(rptr));
  mod._ncrystal_dealloc_string(rptr);
  if (res.error) fail('A calculation with these plugins', res.error.message);
  return res.result;
}

for (const name of plugins) {
  const nameptr = mod.stringToNewUTF8(name);
  const filesptr = mod.stringToNewUTF8(
    Object.keys(files[name]?.files ?? {}).join('\n'),
  );
  if (files[name]?.code && !mod._ncweb_has_plugin(nameptr))
    fail(`Finding plugin ${name}`, 'its code is not in the module');
  if (!mod._ncweb_plugin(nameptr, filesptr)) fail(`Plugin ${name}`);
  mod._free(nameptr);
  mod._free(filesptr);
}

if (test) {
  for (const name of plugins.filter((p) => files[p]?.code)) {
    const nameptr = mod.stringToNewUTF8(name);
    const n = mod._ncweb_plugin_test(nameptr);
    mod._free(nameptr);
    if (n < 0) fail(`A test function of plugin ${name}`);
    console.log(`checkplugins: ${name} passed its ${n} test functions`);
  }
} else {
  // Cross sections of aluminium at 2 and 5 Aa:
  const cfg = query(['createhandle', 'matcfg', 'RAWDATA', 'stdlib::Al_sg225.ncmat']);
  const sc = query(['createhandle', 'scatter', cfg]);
  const scatter = query([
    'processhandle',
    sc,
    'xsect',
    [0.0818 / 2 ** 2, 0.0818 / 5 ** 2],
  ]);
  query(['handle', 'release', sc]);
  query(['handle', 'release', cfg]);
  if (!scatter.every((xs) => Number.isFinite(xs) && xs > 0)) {
    console.error(`checkplugins: unexpected cross sections: ${scatter}`);
    process.exit(1);
  }
  console.log(`checkplugins: fine with ${plugins.length} plugins`);
}
