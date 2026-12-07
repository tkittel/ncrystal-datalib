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

// The NCrystal features used by the website. The rest of the code only knows
// NCrystal through the Engine interface below.

// An entry in the NCrystal standard data library.
export interface MaterialEntry {
  name: string;
  // First line of the comments at the top of the data.
  description: string;
  comments: string[];
}

// Cross sections in barn per atom, at the given neutron energies in eV.
export interface CrossSections {
  ekin: Float64Array;
  scatter: Float64Array;
  absorption: Float64Array;
}

// What the NCrystal module was built from.
export interface BuildInfo {
  version: string;
  repo: string | null;
  ref: string | null;
  commit: string | null;
  emscripten: string;
}

// The calls, as they are carried out next to the NCrystal module. Errors
// from NCrystal (e.g. for a bad cfg-string) are thrown as Error objects.
export interface EngineCalls {
  buildInfo(): BuildInfo;
  listMaterials(): MaterialEntry[];
  // For non-oriented materials only.
  crossSections(cfgstr: string, ekin: Float64Array): CrossSections;
  // Text describing the material, like the output of "nctool --dump".
  dump(cfgstr: string): string;
}

// The same calls as seen by the website, where NCrystal runs in a worker
// which carries them out one at a time. A call which is no longer needed can
// be cancelled with the signal, so that it does not delay later calls: if
// it has not started yet, it fails with an "AbortError".
export type Engine = {
  [K in keyof EngineCalls]: (
    ...args: [...Parameters<EngineCalls[K]>, signal?: AbortSignal]
  ) => Promise<ReturnType<EngineCalls[K]>>;
};
