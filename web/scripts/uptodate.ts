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

// What the scripts of this folder share.

import { readdirSync, readFileSync, statSync, utimesSync } from 'node:fs';
import type { Core } from '../src/engine/core';
import { testCore } from '../src/engine/testcore';

// A new core which can use plugins, with their data files.
export function pluginCore(): Promise<Core> {
  const plugins = new URL('../public/plugins/', import.meta.url);
  return testCore({
    pluginData: (plugin: string, file: string) =>
      readFileSync(new URL(`${plugin}/${file}`, plugins), 'utf8'),
    // (NCrystal warns of some data files)
    print: () => {},
    printErr: () => {},
  });
}

function mtime(u: URL): number | undefined {
  const stat = statSync(u, { throwIfNoEntry: false });
  if (!stat?.isDirectory()) return stat?.mtimeMs;
  const dir = u.href.endsWith('/') ? u : new URL(`${u.href}/`);
  return Math.max(
    0,
    ...readdirSync(dir, { withFileTypes: true })
      .filter((e) => !(e.isDirectory() && e.name === 'generated'))
      .map(
        (e) =>
          mtime(new URL(e.isDirectory() ? `${e.name}/` : e.name, dir)) ?? 0,
      ),
  );
}

const outdated: URL[] = [];
process.on('exit', () => {
  const start = performance.timeOrigin;
  for (const out of outdated)
    if ((mtime(out) ?? 0) > start) utimesSync(out, start / 1000, start / 1000);
});

// Whether a file written at build time is newer than all it is made from
// (in folders: all files in them, but those of folders named "generated",
// which hold what is written). If not, the caller writes it, and it then gets
// the time at which the script was started, so that what is edited meanwhile
// counts as newer.
export function upToDate(out: URL, inputs: URL[]): boolean {
  const written = mtime(out);
  if (written && inputs.every((u) => (mtime(u) ?? Infinity) < written))
    return true;
  outdated.push(out);
  return false;
}
