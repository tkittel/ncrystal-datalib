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

// Links to the sources of NCrystal, for the documents in them.

import type { BuildInfo } from '../engine/api';

const upstream = 'https://github.com/mctools/ncrystal';

// A file in the NCrystal sources used: at the tag of the release, or else
// (for a development version) at the commit built.
export function ncrystalFileUrl(
  info: Pick<BuildInfo, 'version' | 'repo' | 'ref' | 'commit'> | undefined,
  path: string,
): string {
  if (!info) return `${upstream}/blob/main/${path}`;
  const tag = `v${info.version}`;
  if (info.ref !== tag && info.repo && info.commit)
    return `${info.repo.replace(/\.git$/, '')}/blob/${info.commit}/${path}`;
  return `${upstream}/blob/${tag}/${path}`;
}
