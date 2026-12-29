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

// An entry in the NCrystal standard data library, or a data file of a
// plugin in use.
export interface MaterialEntry {
  // For a data file of a plugin: "plugins::<plugin>/<file>".
  name: string;
  // First line of the comments at the top of the data.
  description: string;
  comments: string[];
  // The plugin which the data file belongs to, if any.
  plugin?: string;
}

// An entry of a source of data files (e.g. "stdlib" or "plugins") with
// what NCrystal finds on loading it, or why it could not be loaded.
export interface BrowsedEntry {
  // E.g. "stdlib::Al_sg225.ncmat".
  fullkey: string;
  hidden: boolean;
  info?: BrowsedInfo;
  error?: string;
}

// Of a loaded material (only the fields used here).
export interface BrowsedInfo {
  // (Z, [(A, fraction), ...]), with A = 0 for natural elements.
  composition: [number, [number, number][]][];
  stateofmatter: string;
  crystalline: boolean;
  spacegroup: number | null;
  nphases: number;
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
  // Changes to NCrystal which the build applied to these sources.
  patches: string[];
  // The plugins in the plugin database of NCrystal.
  plugins: PluginInfo[];
  // For a build with only some data files of the standard data library
  // (wasm/build.py --only): those, else null (also absent in older builds).
  stdlib_only?: string[] | null;
  // Of those, the files whose previous versions give curves in the
  // validation plots (wasm/build.py --old), else null.
  stdlib_old?: string[] | null;
}

// A data file of a plugin.
export interface PluginFile {
  name: string;
  // In bytes.
  size: number;
  // The comments at the top of the data.
  comments: string[];
}

// A plugin of NCrystal: code which adds physics, data files, or both.
export interface PluginInfo {
  name: string;
  description: string;
  // Where its sources were fetched from.
  repo: string;
  subdir: string | null;
  commit: string | null;
  // Whether it has code (which is then in the module).
  code: boolean;
  files: PluginFile[];
  // Whether its licence is with its data files (as the file LICENSE).
  licence: boolean;
  // The other plugins it needs, which are switched on along with it.
  needs: string[];
  // Why it cannot be used, if so (e.g. its code did not compile).
  problem: string | null;
}

// Counts in bins of equal width between xmin and xmax.
export interface Histogram {
  xmin: number;
  xmax: number;
  content: number[];
  // Uncertainties of the contents, if known.
  errors: number[] | null;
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
  // As given to NCrystal (also for its command-line tool ncrystal_minimc).
  scenario: string;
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

// A kind of atom in a material: a natural element, an isotope, or a mixture
// of those.
export interface AtomData {
  // The name used for it in the material, e.g. "Al" or "D".
  label: string;
  // Mass (amu), coherent scattering length (fm), incoherent scattering cross
  // section (barn), and absorption cross section at 2200 m/s (barn).
  mass: number;
  cohsl: number;
  incxs: number;
  absxs: number;
}

// The unit cell of a crystal: lengths in angstrom, angles in degrees.
export interface CrystalStructure {
  // Number of the space group (1-230), if known. If known, also the setting
  // used (e.g. "167:h"), its Hermann-Mauguin symbol (e.g. "R -3 c:h"), and
  // its symmetry: Hall symbol, number of operations (with centring), and
  // whether it has an inversion centre.
  spacegroup: number | null;
  setting: string | null;
  symbol: string | null;
  symmetry: {
    hall: string;
    operations: number;
    centrosymmetric: boolean;
  } | null;
  a: number;
  b: number;
  c: number;
  alpha: number;
  beta: number;
  gamma: number;
  volume: number;
  // Average number of atoms in the cell.
  atomsPerCell: number;
}

// A family of equivalent lattice planes.
export interface LatticePlanes {
  hkl: [number, number, number];
  // Number of planes in the family.
  multiplicity: number;
  // Distance between planes (angstrom), and squared structure factor (barn).
  dspacing: number;
  fsquared: number;
}

// How the motion of a kind of atom is modelled, which decides its inelastic
// scattering.
export type Dynamics =
  // As in a gas of free atoms.
  | { model: 'freegas' }
  // From a phonon spectrum (also known as density of states, or VDOS): the
  // density at the given energies (eV), in arbitrary units. Empty if the
  // curve asked for is not available.
  | { model: 'vdos'; energy: number[]; density: number[] }
  // From the idealised phonon spectrum of the Debye model, with the given
  // Debye temperature (K).
  | { model: 'vdosdebye'; debyeTemp: number }
  // From a tabulated scattering kernel, S(alpha,beta).
  | { model: 'scatknl' }
  // No inelastic scattering.
  | { model: 'sterile' }
  | { model: 'other' };

export interface MaterialInfoOptions {
  // The largest number of families of lattice planes to list.
  maxPlanes: number;
}

// Thermal properties of a kind of atom in a material, from its phonon
// spectrum (that of the data, or that of the Debye model), at temperatures
// (K) asked for: the mean squared displacement along a direction (square
// angstrom), the heat capacity at constant volume and the harmonic entropy
// (both per atom, in units of the Boltzmann constant).
export interface AtomThermo {
  label: string;
  // Of all atoms of the material.
  fraction: number;
  // (u)
  mass: number;
  msd: number[];
  cv: number[];
  entropy: number[];
}

// The positions of a site of the atoms of a kind (fractions of the cell
// axes), and its anisotropic displacements at each of them (U11, U22, U33,
// U12, U13, U23 in square angstrom, as in CIF files: relative to the
// normalised reciprocal axes), for each of some cfg-strings (null if not
// given).
export interface SiteUij {
  label: string;
  positions: [number, number, number][];
  uij: (number[][] | null)[];
}

// The phonon spectrum (VDOS) of a kind of atom in a material, as NCrystal
// uses it: the density (arbitrary units) at energies (eV).
export interface AtomVDOS {
  label: string;
  fraction: number;
  energy: number[];
  density: number[];
}

// Properties of a material.
export interface MaterialInfo {
  state: 'solid' | 'liquid' | 'gas' | 'unknown';
  // Kelvin.
  temperature: number | null;
  // g/cm3 and atoms per cubic angstrom:
  density: number;
  numberDensity: number;
  // Scattering length density (1e-6 per square angstrom).
  sld: number;
  // Per atom, in barn: the absorption cross section at 2200 m/s, and the
  // scattering cross section of free atoms (the limit at high energies).
  xsAbsorption: number;
  xsFree: number;
  // The kinds of atoms, with the fractions of all atoms which they make up.
  composition: (AtomData & { fraction: number })[];
  // The phases of a material with several of them, with their fractions of
  // the volume. Such a material has none of the properties below itself,
  // and its phases do not list phases of their own.
  phases: { fraction: number; info: MaterialInfo }[];
  // For crystals:
  structure: CrystalStructure | null;
  // The kinds of atoms in the unit cell: their number, and if known their
  // Debye temperature (K), mean squared displacement (square angstrom), and
  // positions in the cell (as fractions of the cell axes), with the site
  // of each: positions of the same site (numbered from 0 for each kind)
  // are related by the symmetry of the space group.
  atoms: (AtomData & {
    count: number;
    debyeTemp: number | null;
    msd: number | null;
    positions: [number, number, number][] | null;
    sites: number[] | null;
  })[];
  // The lattice planes found, ordered by decreasing d-spacing: the number of
  // families, and the first of them.
  planes: { total: number; first: LatticePlanes[] } | null;
  // The longest wavelength (angstrom) with Bragg diffraction.
  braggThreshold: number | null;
  dynamics: (AtomData & { fraction: number; dynamics: Dynamics })[];
}

// The scattering kernel S(alpha,beta) of a kind of atom, tabulated at the
// given values of alpha and beta. These are the transfers of momentum and
// energy in units of kT, as NCrystal defines them (alpha without the mass of
// the atom): for a neutron going from energy E to E' at a scattering angle
// theta, alpha = (E + E' - 2 sqrt(E E') cos(theta)) / kT, beta = (E'-E) / kT.
export interface Kernel {
  // Of the material (kelvin).
  temperature: number;
  alpha: Float64Array;
  beta: Float64Array;
  // The value at alpha[i] and beta[j] is sab[j * alpha.length + i].
  sab: Float64Array;
}

// Scatterings sampled by NCrystal, of neutrons of one energy.
export interface Scatterings {
  // Final energies (eV) and cosines of the scattering angles.
  ekinFinal: Float64Array;
  mu: Float64Array;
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

// The "luxury" levels of NCrystal, which several parameters take (params)
// to trade precision for computational cost, with texts explaining them.
export interface LuxuryLevels {
  intro: string;
  generalRemark: string;
  // The sentence ending the descriptions of the parameters taking them.
  referenceSentence: string;
  defaultLevel: number;
  params: string[];
  levels: {
    level: number;
    precision: string;
    cost: string;
    // Whether meant for general use (else e.g. for tests only).
    forGeneralUse: boolean;
  }[];
}

// Documentation of the parameters of cfg-strings.
export interface CfgDoc {
  groups: CfgParamGroup[];
  luxury: LuxuryLevels;
}

// A cfg-string as NCrystal decodes it.
export interface DecodedCfg {
  // Of a single phase (empty for several phases): the name of the data as in
  // the cfg-string (e.g. "stdlib::Al_sg225.ncmat"), and of the data found
  // (e.g. "Al_sg225.ncmat"), its format (e.g. "ncmat"), and an id which is
  // the same for the same data (in one engine).
  dataName: string;
  textDataName: string;
  textDataType: string;
  textDataUid: string;
  // The parameters set (in the order of NCrystal), with values as NCrystal
  // gives them in JSON, in the default units (e.g. kelvin, radian). Empty
  // for several phases: those after the phases are among those of each.
  params: Record<string, unknown>;
  // The phases with their fractions of the volume (none for a single phase).
  phases: { fraction: number; cfg: DecodedCfg }[];
  // The phases chosen with "phasechoice", in turn.
  phaseChoices: number[];
  // As set with "density": a factor, in g/cm3, or in atoms per cubic
  // angstrom.
  density: {
    type: 'scalefactor' | 'density_gcm3' | 'numberdensity_perAa3';
    value: number;
  };
  // Of a single phase: the luxury level, if all parameters taking one have
  // the same (see LuxuryLevels).
  lux: number | null;
}

// The parts of a cfg-string as written, as NCrystal splits it without
// reading anything ("tokenise"): a repeated parameter only with its last
// value. Parameters are [name, value] in the order written; for several
// phases, params are those after the phases.
export interface CfgTokens {
  // Empty for several phases.
  dataName: string;
  params: [string, string][];
  phases: { fraction: string; dataName: string; params: [string, string][] }[];
}

// How much of long lists the description of a material gives: 0 shortens
// them, 1 less so, and 2 gives all of them.
export type DumpVerbosity = 0 | 1 | 2;

// A physics process of a material (its scattering or its absorption), as
// NCrystal describes it: a tree of processes, each with a name and the
// range of neutron energies (eV) where it is not zero.
export interface ProcessDescription {
  name: string;
  // E.g. "Solid" and "Scatter":
  materialType: string;
  processType: string;
  oriented: boolean;
  domain: [number, number];
  // Whether it is zero everywhere.
  null: boolean;
  // What the process tells of itself besides its components (whatever the
  // physics in it chooses to tell, also that of plugins).
  details: Record<string, unknown>;
  // Of a process made up of others, those with the factors they are scaled
  // by (none for others).
  components: { scale: number; process: ProcessDescription }[];
}

// The calls, as they are carried out next to the NCrystal module. Errors
// from NCrystal (e.g. for a bad cfg-string) are thrown as Error objects.
export interface EngineCalls {
  buildInfo(): BuildInfo;
  listMaterials(): MaterialEntry[];
  // For non-oriented materials only.
  crossSections(cfgstr: string, ekin: Float64Array): CrossSections;
  // The same for neutrons with directions in the laboratory (arrays of the
  // x, y and z of vectors, each as long as ekin), for any material.
  orientedCrossSections(
    cfgstr: string,
    ekin: Float64Array,
    directions: [Float64Array, Float64Array, Float64Array],
  ): CrossSections;
  // Text describing the material, like the output of "nctool --dump".
  dump(cfgstr: string, verbosity: DumpVerbosity): string;
  // The scattering or absorption process of the material.
  process(cfgstr: string, kind: 'scatter' | 'absorption'): ProcessDescription;
  // Switches on the plugins named, which must be all that are wanted from
  // now on. Names of plugins which are not known or cannot be used are
  // passed over. If some fail to switch on, the others still are, and then
  // an error names those which failed. A plugin which is on cannot be
  // switched off: that needs a new start of NCrystal. (The engine of
  // client.ts does this as needed, and for all engines at once.)
  usePlugins(names: string[]): void;
  // Properties of the material.
  materialInfo(cfgstr: string, options: MaterialInfoOptions): MaterialInfo;
  // Makes a text available as a data file of the given name, for use in
  // cfg-strings, in place of any earlier one of that name. Engines share
  // these files: all of them get it, also those created later.
  registerData(name: string, text: string): void;
  // The contents of a data file (or of what NCrystal uses in place of one,
  // for names like "solid::Al/2.7gcm3"). The name is as in a cfg-string,
  // without parameters.
  dataText(name: string): string;
  // The Miller indices of the planes in a family of lattice planes, of which
  // family is the position in the list of the material. Only one of (h,k,l)
  // and (-h,-k,-l) is given. Empty if the planes are not known.
  planeIndices(cfgstr: string, family: number): [number, number, number][];
  // The d-spacing (angstrom) of the planes (h, k, l) of a crystal.
  dspacing(cfgstr: string, hkl: [number, number, number]): number;
  // The scattering kernel of an entry in the dynamics of the material (index
  // is its position there), as NCrystal uses it. An error if the inelastic
  // scattering of the entry does not come from a kernel.
  kernel(cfgstr: string, index: number): Kernel;
  // Scatterings of n neutrons of energy ekin (eV) in a non-oriented
  // material, sampled with the physics in use (also that of plugins). The
  // same each time for the same arguments.
  sampleScatterings(cfgstr: string, ekin: number, n: number): Scatterings;
  // The symbols of all elements, in order of atomic number (from 1).
  elements(): string[];
  // Documentation of the parameters of cfg-strings.
  cfgParams(): CfgDoc;
  // The cfg-string in the standard form of NCrystal: one value for each
  // parameter set, with standard names and units, in a fixed order.
  normaliseCfg(cfgstr: string): string;
  // The cfg-string as NCrystal reads it (which loads its data).
  decodeCfg(cfgstr: string): DecodedCfg;
  // The parts of a cfg-string as written (loads nothing).
  tokeniseCfg(cfgstr: string): CfgTokens;
  // An id of the material of a cfg-string, the same for cfg-strings which
  // give the same material (that of NCrystal's Info object).
  materialId(cfgstr: string): string;
  // The warnings of NCrystal on making the material and its scattering and
  // absorption processes (also when they were made earlier).
  warnings(cfgstr: string): string[];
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
} & {
  // Takes a data file registered away again, from all engines (which start
  // their workers anew for that, as NCrystal cannot forget a file).
  unregisterData(name: string): void;
};

// An engine with a worker of its own, which can be stopped in the middle of
// a long calculation: unfinished calls then fail with an "AbortError", and
// the engine can no longer be used.
export interface StoppableEngine extends Engine {
  stop(): void;
}
