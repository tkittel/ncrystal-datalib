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

// A page loaded before the site was published again asks for files which are
// gone (their names change with each build). When loading fails, the page
// compares its build with that published (version.json, written by the
// build) and reloads itself if they differ.

const storageKey = 'reloadedfor';

// Whether the page is being reloaded, as a newer build is published.
export async function reloadIfStale(): Promise<boolean> {
  if (!__SITE_COMMIT__) return false;
  try {
    const res = await fetch('version.json', { cache: 'no-store' });
    if (!res.ok) return false;
    const { commit } = (await res.json()) as { commit?: unknown };
    if (typeof commit !== 'string' || commit === __SITE_COMMIT__) return false;
    // Once per build, so that it can never loop:
    if (sessionStorage.getItem(storageKey) === commit) return false;
    sessionStorage.setItem(storageKey, commit);
  } catch {
    // (offline, or storage unavailable)
    return false;
  }
  location.reload();
  return true;
}
