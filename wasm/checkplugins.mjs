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
//                         [--test|--components] [<name of plugin> ...]
//
// The JSON file tells whether each plugin has code, and where its data files
// are: { <name of plugin>: { code: <bool>, files: { <name of file>: <path> } } }.
//
// The plugins named are switched on, in the order given. Then, with --test,
// the test functions which each of those with code came with are run. With
// --components, the scattering components (as by comp=...) of each data file
// of the last plugin named, which NCrystal can read on its own, must add up
// to the total scattering. Without either, NCrystal must still work for a
// material of its standard data library:
// plugins take part in how all materials are set up, so a faulty one can
// break those too. Ends with success if all of that went well. A plugin
// which fails here would otherwise fail in the browsers of those who use
// the website.

import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const [modulePath, filesPath, ...rest] = process.argv.slice(2);
if (!modulePath || !filesPath) throw new Error('Too few arguments');
const mode = rest[0]?.startsWith('--') ? rest[0] : null;
if (![null, '--test', '--components'].includes(mode))
  throw new Error(`Unknown option ${mode}`);
const plugins = mode ? rest.slice(1) : rest;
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

// NCrystal query (strings, plus arrays of numbers for the queries taking
// them), failing on errors (or giving them, with failOnError false).
function query(items, arrays = [], failOnError = true) {
  const all = ['noexcept', ...items];
  const ptrs = [];
  const alloc = (n) => {
    const p = mod._malloc(Math.max(n, 1));
    ptrs.push(p);
    return p;
  };
  const strs = all.map((s) => {
    const n = mod.lengthBytesUTF8(s);
    const p = alloc(n + 1);
    mod.stringToUTF8(s, p, n + 1);
    return [p, n];
  });
  const arrs = arrays.map((a) => {
    const p = alloc(a.length * 8);
    mod.HEAPF64.set(a, p / 8);
    return [p, a.length];
  });
  const table = alloc(8 * (strs.length + arrs.length));
  mod.HEAPU32.set(
    [strs, arrs].flatMap((l) => [...l.map((e) => e[0]), ...l.map((e) => e[1])]),
    table / 4,
  );
  const ns = strs.length;
  const rptr = mod._ncrystal_query(
    table,
    table + 4 * ns,
    ns,
    table + 8 * ns,
    table + 8 * ns + 4 * arrs.length,
    arrs.length,
    0,
  );
  for (const p of ptrs) mod._free(p);
  const res = JSON.parse(mod.UTF8ToString(rptr));
  mod._ncrystal_dealloc_string(rptr);
  if (res.error && failOnError)
    fail('A calculation with these plugins', res.error.message);
  return res.error ? { error: res.error.message } : res.result;
}

// Scattering cross sections (barn) at energies (eV), or an error message.
function crossSections(cfgstr, ekin) {
  const cfg = query(['createhandle', 'matcfg', cfgstr], [], false);
  if (cfg.error) return cfg.error;
  const sc = query(['createhandle', 'scatter', cfg], [], false);
  const xs = sc.error
    ? sc.error
    : query(['processhandle', sc, 'xsect'], [ekin], false);
  if (!sc.error) query(['handle', 'release', sc]);
  query(['handle', 'release', cfg]);
  return xs.error ?? xs;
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

if (mode === '--test') {
  for (const name of plugins.filter((p) => files[p]?.code)) {
    const nameptr = mod.stringToNewUTF8(name);
    const n = mod._ncweb_plugin_test(nameptr);
    mod._free(nameptr);
    if (n < 0) fail(`A test function of plugin ${name}`);
    console.log(`checkplugins: ${name} passed its ${n} test functions`);
  }
} else if (mode === '--components') {
  const name = plugins.at(-1);
  const ekin = [0.001, 0.0253, 0.1, 1];
  const comps = ['coh_elas', 'incoh_elas', 'inelas', 'sans'];
  for (const file of Object.keys(files[name]?.files ?? {})) {
    const key = `plugins::${name}/${file}`;
    const total = crossSections(key, ekin);
    // (data files which NCrystal can not read on their own are for code)
    if (typeof total === 'string') continue;
    const parts = {};
    for (const comp of comps) {
      const xs = crossSections(`${key};comp=${comp}`, ekin);
      if (typeof xs === 'string') fail(`Component ${comp} of ${key}`, xs);
      parts[comp] = xs;
    }
    ekin.forEach((e, i) => {
      const sum = comps.reduce((acc, c) => acc + parts[c][i], 0);
      if (Math.abs(sum - total[i]) > 1e-5 * total[i] + 1e-9)
        fail(
          `Components of ${key}`,
          `at ${e} eV they add up to ${sum.toPrecision(4)} barn, not ${total[i].toPrecision(4)} barn`,
        );
    });
  }
  console.log(`checkplugins: the components of ${name} add up`);
} else {
  // Cross sections of aluminium at 2 and 5 Aa:
  const cfg = query(['createhandle', 'matcfg', 'stdlib::Al_sg225.ncmat']);
  const sc = query(['createhandle', 'scatter', cfg]);
  const scatter = query(
    ['processhandle', sc, 'xsect'],
    [[0.0818 / 2 ** 2, 0.0818 / 5 ** 2]],
  );
  query(['handle', 'release', sc]);
  query(['handle', 'release', cfg]);
  if (!scatter.every((xs) => Number.isFinite(xs) && xs > 0)) {
    console.error(`checkplugins: unexpected cross sections: ${scatter}`);
    process.exit(1);
  }
  console.log(`checkplugins: fine with ${plugins.length} plugins`);
}
