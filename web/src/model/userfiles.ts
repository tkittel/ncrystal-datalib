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

// Data files which users bring along.

// The name under which a file is made available to NCrystal: its name,
// without characters which have a meaning in cfg-strings. Undefined if its
// file extension (in any case, as NCrystal ignores it) is not one of the given
// ones (without the dot).
export function dataFileName(
  filename: string,
  extensions: string[],
): string | undefined {
  const base = filename.trim().replace(/[^A-Za-z0-9_.+-]/g, '_');
  const name = base.replace(/^[.+-]+/, '');
  const ext = /\.([^.]+)$/.exec(name)?.[1]?.toLowerCase();
  return ext && extensions.includes(ext) ? name : undefined;
}
