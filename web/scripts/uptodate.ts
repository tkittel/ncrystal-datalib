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

// Whether a file written at build time is newer than all it is made from
// (in folders: all files in them, but those of folders named "generated",
// which hold what is written).

import { readdirSync, statSync } from 'node:fs';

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

export function upToDate(out: URL, inputs: URL[]): boolean {
  const written = mtime(out);
  return !!written && inputs.every((u) => (mtime(u) ?? Infinity) < written);
}
