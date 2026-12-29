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
//                         (--test | --start=<file>) [<name of plugin> ...]
//
// The JSON file tells whether each plugin has code, and where its data files
// are: { <name of plugin>: { code: <bool>, files: { <name of file>: <path> } } }.
//
// The plugins named are switched on, in the order given. Then, with --test,
// the test functions which each of those with code came with are run, and
// each data file of the last plugin named must load, with scattering
// components (as by comp=...) which add up to the total scattering (by
// NCrystal's ["util","scatcomps","check",...] query, as NCrystal's own
// checks of plugins do), and an absorption process, at lux=1 to save time.
// The time taken by each data file is shown. With --start, NCrystal must
// still work for that material of its standard data library: plugins take
// part in how all materials are set up, so a faulty one can break those too.
// Ends with success if all of that went well, and else with a last line
// "checkplugins: ..." on stderr which tells why not. A plugin
// which fails here would otherwise fail in the browsers of those who use
// the website.

import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const [modulePath, filesPath, option, ...plugins] = process.argv.slice(2);
const startFile = option?.match(/^--start=(.+)$/)?.[1];
if (!startFile && option !== '--test') throw new Error('Wrong arguments');
const files = JSON.parse(readFileSync(filesPath, 'utf8'));

function end(msg) {
  console.error(`checkplugins: ${msg.replace(/\s+/g, ' ').trim()}`);
  process.exit(1);
}

// What is being done, for when it crashes (e.g. on a trap of WebAssembly).
let doing = 'Starting the module';
process.on('uncaughtException', (e) => {
  console.error(e);
  // (exceptions of C++ have no message)
  end(`${doing} crashed: ${e?.message || e?.name || e}`);
});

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
  end(`${what} failed: ${msg}`);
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
    fail(
      `A calculation${plugins.length ? ' with these plugins' : ''}`,
      res.error.message,
    );
  return res.error ? { error: res.error.message } : res.result;
}

// Runs a function for each data file of a plugin (with its key), showing
// the time taken.
function eachFile(name, fn) {
  for (const file of Object.keys(files[name]?.files ?? {})) {
    const key = `plugins::${name}/${file}`;
    const start = performance.now();
    doing = `Checking ${key}`;
    fn(key);
    const seconds = ((performance.now() - start) / 1000).toFixed(1);
    console.log(`checkplugins: ${key} took ${seconds} s`);
  }
}

for (const name of plugins) {
  doing = `Plugin ${name}`;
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

if (option === '--test') {
  for (const name of plugins.filter((p) => files[p]?.code)) {
    doing = `A test function of plugin ${name}`;
    const nameptr = mod.stringToNewUTF8(name);
    const n = mod._ncweb_plugin_test(nameptr);
    mod._free(nameptr);
    if (n < 0) fail(`A test function of plugin ${name}`);
    console.log(`checkplugins: ${name} passed its ${n} test functions`);
  }
  const name = plugins.at(-1);
  eachFile(name, (key) => {
    const cfgstr = `${key};lux=1`;
    const r = query(['util', 'scatcomps', 'check', cfgstr], [], false);
    if (r.error) fail(`Loading ${key}`, r.error);
    if (!r.ok)
      fail(
        `Components of ${key}`,
        `they add up to ${r.ekin
          .map(
            (e, i) =>
              `${r.sum[i].toPrecision(4)} barn, not ${r.total[i].toPrecision(4)} barn, at ${e} eV`,
          )
          .join('; ')}`,
      );
    const cfg = query(['createhandle', 'matcfg', cfgstr], [], false);
    if (cfg.error) fail(`Loading ${key}`, cfg.error);
    const abs = query(['createhandle', 'absorption', cfg], [], false);
    if (abs.error) fail(`Absorption of ${key}`, abs.error);
    query(['handle', 'release', abs]);
    query(['handle', 'release', cfg]);
  });
  console.log(`checkplugins: the data files of ${name} load`);
} else {
  // Cross sections at 2 and 5 Aa:
  doing = `A calculation for ${startFile}`;
  const cfg = query(['createhandle', 'matcfg', `stdlib::${startFile}`]);
  const sc = query(['createhandle', 'scatter', cfg]);
  const scatter = query(
    ['processhandle', sc, 'xsect'],
    [[0.0818 / 2 ** 2, 0.0818 / 5 ** 2]],
  );
  query(['handle', 'release', sc]);
  query(['handle', 'release', cfg]);
  if (
    !scatter.every(
      (xs) => Number.isFinite(xs) && (xs > 0 || startFile === 'void.ncmat'),
    )
  ) {
    end(`unexpected cross sections: ${scatter}`);
  }
  console.log(`checkplugins: fine with ${plugins.length} plugins`);
}
