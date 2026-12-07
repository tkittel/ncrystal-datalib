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

// Counts in bins of equal width between xmin and xmax.
export interface Histogram {
  xmin: number;
  xmax: number;
  content: number[];
}

// A quantity of the neutrons leaving the sample in a simulation.
export interface MiniMCTally {
  // Name in NCrystal (e.g. "theta"), with a description and unit for it.
  name: string;
  description: string;
  unit: string;
  // The range of values found, or null if there are none.
  filled: [number, number] | null;
  total: Histogram;
  // The parts of the total, by what happened to the neutrons in the sample
  // (named as in NCrystal, e.g. "SINGLESCAT_ELAS"), and their sums.
  parts: { name: string; sum: number; hist: Histogram }[];
}

// Result of a MiniMC simulation, in which neutrons are sent onto a sample.
export interface MiniMCResult {
  cfgstr: string;
  // The sample and the neutrons sent, as chosen by the scenario: MiniMC
  // cfg-strings, and descriptions like "sphere with radius 5mm" and "1.8Aa".
  geomcfg: string;
  srccfg: string;
  geometry: string;
  energy: string;
  // Numbers of neutrons sent, and of those leaving the sample:
  sent: number;
  leaving: number;
  tallies: MiniMCTally[];
}

// A parameter of cfg-strings, as documented by NCrystal.
export interface CfgParam {
  name: string;
  // Kind of value, e.g. "boolean" or "floating point number". Those of type
  // "pseudo" are other ways of setting the actual parameters.
  type: string;
  // Units accepted in values (e.g. "K [default], C, F"), if any.
  units: string | null;
  // The default value as written in a cfg-string, if there is one.
  defaultValue: string | null;
  description: string;
}

export interface CfgParamGroup {
  title: string;
  params: CfgParam[];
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
  // Documentation of the parameters of cfg-strings.
  cfgParams(): CfgParamGroup[];
  // The cfg-string in the standard form of NCrystal: one value for each
  // parameter set, with standard names and units, in a fixed order.
  normaliseCfg(cfgstr: string): string;
  // MiniMC simulation of a scenario (e.g. "1.8Aa pencil on 1cm sphere", see
  // the NCrystal documentation), counting the given quantities.
  miniMC(cfgstr: string, scenario: string, tallies: string[]): MiniMCResult;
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

// An engine with a worker of its own, which can be stopped in the middle of
// a long calculation: unfinished calls then fail with an "AbortError", and
// the engine can no longer be used.
export interface StoppableEngine extends Engine {
  stop(): void;
}
