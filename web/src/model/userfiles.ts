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

// The name under which a file of the given name and text is made available
// to NCrystal, which tells the format by the extension of the name (one of
// the given ones, without the dot): without characters which have a meaning
// in cfg-strings, and with an extension. Undefined if it is not a data file
// in the NCMAT format nor has one of the other extensions.
export function dataFileName(
  filename: string,
  text: string,
  extensions: string[],
): string | undefined {
  const base = filename.trim().replace(/[^A-Za-z0-9_.+-]/g, '_');
  const name = base.replace(/^[.+-]+/, '') || 'file';
  const ext = /\.([^.]+)$/.exec(name)?.[1] ?? '';
  const stem = ext ? name.slice(0, -ext.length - 1) : name;
  if (looksLikeNcmat(text))
    return ext.toLowerCase() === 'ncmat' ? `${stem}.ncmat` : `${name}.ncmat`;
  const known = ext.toLowerCase();
  return known !== 'ncmat' && extensions.includes(known)
    ? `${stem}.${known}`
    : undefined;
}

// Whether a text looks like a data file in the NCMAT format.
export function looksLikeNcmat(text: string): boolean {
  return /^NCMAT\s*v\d/.test(text);
}
