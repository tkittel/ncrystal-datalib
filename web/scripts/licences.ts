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

// Writes licences.json: the licences of the software which the website is
// made of and passes on, with their texts. That is NCrystal and Emscripten's
// runtime (their texts written by wasm/build.py), and the packages which go
// into the website (the dependencies in package.json, and theirs). The build
// fails for a bundled package not listed (see vite.config.ts).

import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import type { Licence } from '../src/data/licences';
import type { BuildInfo } from '../src/engine/api';

const web = new URL('../', import.meta.url);
const generated = new URL('src/engine/generated/', web);
const read = (u: URL) => readFileSync(u, 'utf8');
const json = <T>(u: URL): T => JSON.parse(read(u));

function fail(msg: string): never {
  console.error(`ERROR: ${msg}`);
  process.exit(1);
}

interface Package {
  name: string;
  version: string;
  license?: string;
  homepage?: string;
  repository?: string | { url: string };
  dependencies?: Record<string, string>;
}

function packageUrl(p: Package): string {
  const repo =
    typeof p.repository === 'string' ? p.repository : p.repository?.url;
  const url = p.homepage ?? repo?.replace(/^git\+/, '').replace(/\.git$/, '');
  return url ?? `https://www.npmjs.com/package/${p.name}`;
}

// The packages used by the website, and those they use.
function packages(names: string[], found = new Map<string, Licence>()) {
  for (const name of names) {
    if (found.has(name)) continue;
    const dir = new URL(`node_modules/${name}/`, web);
    const p = json<Package>(new URL('package.json', dir));
    const file = readdirSync(dir).find((f) => /^licen[cs]e(\.|$)/i.test(f));
    if (!p.license || !file)
      fail(`The package ${name} states no licence, or has no licence file.`);
    found.set(name, {
      name,
      version: p.version,
      licence: p.license,
      url: packageUrl(p),
      text: read(new URL(file, dir)).trim(),
    });
    packages(Object.keys(p.dependencies ?? {}), found);
  }
  return found;
}

const info = json<BuildInfo>(new URL('buildinfo.json', generated));
const built = (name: string) => {
  try {
    return read(new URL(`licences/${name}`, generated)).trim();
  } catch {
    fail(`No licence of ${name}: build the module again (wasm/build.py).`);
  }
};
const own = json<Package>(new URL('package.json', web));
const licences: Licence[] = [
  {
    name: 'NCrystal',
    version: info.version,
    licence: 'Apache-2.0',
    url: 'https://github.com/mctools/ncrystal',
    text: built('NCrystal'),
  },
  {
    name: 'Emscripten',
    version: info.emscripten,
    licence: 'MIT OR NCSA',
    url: 'https://emscripten.org',
    text: built('Emscripten'),
  },
  ...packages(Object.keys(own.dependencies ?? {})).values(),
];
writeFileSync(
  new URL('licences.json', generated),
  `${JSON.stringify(licences, null, 1)}\n`,
);
console.log(`licences: ${licences.map((l) => l.name).join(', ')}`);
