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

// The validation data of the website: files written to public/validation/
// by "ncdatalibtool sitedata", from the definitions in validation/ and
// the cached measurements in 3rdparty/, and the NCrystal curves of their
// plots, written to public/validationcurves/ by
// scripts/validationcurves.ts.

// A publication of a measured data set: as written in its library (e.g.
// "J,PR,70,154,1946" in EXFOR), its DOI if known, and a note.
export interface Publication {
  text: string;
  doi: string | null;
  note: string;
}

// The terms under which a data set is shown (one of a list known to the
// tooling): a licence (with its text at url, stated at stated_at), the
// citation of the publication, or a personal communication (by, in year,
// which can also be noted besides the others).
export interface Terms {
  id: string;
  label: string;
  url: string | null;
  stated_at: string | null;
  by: string | null;
  year: number | null;
}

// Where a measured data set comes from.
export interface DataSource {
  library: string;
  id: string;
  title: string;
  authors: string[];
  year: string | null;
  publications: Publication[];
  // When the entry in the library was last changed (null if not from a
  // library).
  updated: string | null;
  // The data in its library, or the publication (null if none).
  url: string | null;
  // How the values were obtained, for data which is not from a library
  // (otherwise empty).
  origin: string;
  terms: Terms;
}

// The kinds of plots, by what they show against what, as NCrystal gives it:
// - total_xs: total cross sections (barn per atom) against neutron energies
//   (eV);
// - heat_capacity: heat capacities at constant volume (per atom, in units of
//   the Boltzmann constant) against temperatures (K), compared with measured
//   ones at constant pressure;
// - entropy: harmonic entropies (per atom, in units of the Boltzmann
//   constant) against temperatures (K);
// - msd: mean squared displacements of each kind of atom along a direction
//   (square angstrom) against temperatures (K);
// - vdos: the phonon spectrum of each kind of atom, or that of all atoms as
//   weighted in neutron scattering (arbitrary units), against energies
//   (meV);
// - dispersion: data only, phonon energies (meV) against the reduced wave
//   vector along directions (see ValidationPlot), with energies at the zone
//   centre and sound velocities;
// - uij: anisotropic displacements of sites by component (square angstrom)
//   against temperatures (K).
export type PlotKind =
  | 'total_xs'
  | 'heat_capacity'
  | 'entropy'
  | 'msd'
  | 'vdos'
  | 'dispersion'
  | 'uij';

// The kinds of plots of thermodynamic quantities, with apparent Debye
// temperatures.
export type ThermoKind = 'heat_capacity' | 'entropy';
export const isThermoKind = (kind: PlotKind): kind is ThermoKind =>
  kind === 'heat_capacity' || kind === 'entropy';

// The measured data of the quantities of plots (see
// devel/pypath/ncdatalib/literature.py).
export type Quantity =
  | 'total_xs'
  | 'heat_capacity'
  | 'entropy'
  | 'msd'
  | 'debye_waller_b'
  | 'dos'
  | 'gdos'
  | 'dispersion'
  | 'sound_velocity'
  | 'uij';

// The apparent Debye temperatures (K) of measured heat capacities or
// entropies: of the
// value and of the ends of its uncertainty (null where there is none which
// is meaningful, see scripts/validationcurves.ts).
export interface DebyePoints {
  y: (number | null)[];
  low: (number | null)[];
  high: (number | null)[];
}

// What a neutron-weighted density of states (GDOS) is calculated with: the
// kind of cross section weighting the atoms, and the FWHM of the energy
// resolution (meV) and the momentum transfer (1/Å), each as [a, b] for
// a + bE at energy E (meV).
export interface GDOSParams {
  xs: 'total' | 'incoherent';
  fwhm: [number, number];
  q: [number, number];
}

// Measured values (y, with uncertainties if known) at points x, in the units
// of the plot (converted from those published), for a sample at the given
// temperature (K), if known and not the variable. Extra ones are shown on
// request. Made when the site is built, if the plot needs them: the factor
// by which a density of states is scaled to the area of that of NCrystal,
// the apparent Debye temperatures of heat capacities and entropies, and
// the length (1/Å) of the wave vector at the end of the direction of a sound
// velocity. Sound velocities have one value, ħ times the velocity (meV Å),
// and no x.
export interface DataSeries {
  temperature: number | null;
  // Phonon dispersions only (else null): the direction of the wave vector
  // ("Gamma" at the zone centre), the label of the branch, if of one with a
  // label, and how energies at the zone centre or sound velocities were
  // obtained, if given.
  direction: string | null;
  branch: string | null;
  method: string | null;
  // Anisotropic displacements only (else null): the site (a label of atoms,
  // with a position of it if given) and the component (e.g. "U11").
  site: string | null;
  position: [number, number, number] | null;
  component: string | null;
  // Neutron-weighted densities of states only (else null).
  gdos: GDOSParams | null;
  extra: boolean;
  x: number[];
  y: number[];
  y_err: number[] | null;
  scale?: number;
  debye?: DebyePoints;
  qunit?: number;
}

export interface Dataset {
  label: string;
  // The target if of a single isotope (e.g. "Ba-138"), which is not the
  // material as found in nature.
  target: string | null;
  // For values which are not measured: e.g. "calculated", or with the code
  // of EXFOR ("calculated, EVAL").
  calculated: string | null;
  // Whether calculated values are drawn as a line (else as points), and
  // why.
  line: boolean;
  line_reason: string;
  // Calculated phonon dispersions: the cfg-string whose phonon spectra come
  // from the same calculation, with the label of its data file if of one.
  vdos_of: { cfg: string; datafile: string | null } | null;
  // Calculated phonon dispersions with labels of branches: how their match
  // to the published labels was checked (else "").
  branch_reason: string;
  note: string;
  quantity: Quantity;
  // What the published values were divided by, to get values per atom.
  divide_by: number;
  // The kind of atom whose data it is, in plots of each kind of atom.
  element: string | null;
  // Heat capacities: the range of the electronic coefficient (J/(K^2 mol),
  // as published) whose contribution was subtracted (half the range in the
  // uncertainties), with where it comes from, or why it was not given.
  gamma: [number, number] | null;
  gamma_reference: string;
  gamma_reason: string;
  extra: boolean;
  source: DataSource;
  series: DataSeries[];
}

// A curve of NCrystal for a cfg-string (and for one kind of atom, in plots
// of each, or a site and component in uij plots, see uijLabel, or the
// parameters of a neutron-weighted density of states, see gdosLabel), in the
// units of the plot, with the temperature (K) set in the
// cfg-string, if it sets one (see cfgTemperature). For heat capacities and
// entropies, the apparent Debye temperatures (K), where meaningful.
export interface ValidationCurve {
  cfg: string;
  element: string | null;
  temperature: number | null;
  x: number[];
  y: number[];
  debye?: (number | null)[];
  // For densities of states: the index of the first tabulated point (those
  // before it are of the density NCrystal takes below it, proportional to
  // the square of the energy).
  tabulated?: number;
}

// A phonon spectrum (measured or calculated) of the atoms of a kind
// (element), at energies x (meV).
export interface VDOSData {
  element: string;
  label: string;
  calculated: string | null;
  source: DataSource;
  x: number[];
  y: number[];
}

// Phonon spectra from which NCrystal makes curves in a plot of heat
// capacities (one of each kind of atom, for one curve) or of mean squared
// displacements (a curve for each).
export interface FromVDOS {
  extra: boolean;
  parts: VDOSData[];
}

// A data file of the material whose curves are shown in its plots: its data
// name on the site (also the path of the file in public/validation/), and
// where it comes from if not from us.
export interface DataFile {
  name: string;
  label: string;
  reason: string;
  extra: boolean;
  source: DataSource | null;
}

// Comparison of NCrystal curves for some cfg-strings with measurements. The
// limits are those of the axes at first, in the units of the plot, where
// given (required in plots against temperatures, whose curves cover that
// range). Extra curves (of extra_cfgs) and data sets are shown on request.
export interface ValidationPlot {
  kind: PlotKind;
  // ("" if none)
  title: string;
  cfgs: string[];
  extra_cfgs: string[];
  comment: string;
  xmin: number | null;
  xmax: number | null;
  ymin: number | null;
  ymax: number | null;
  datasets: Dataset[];
  // Why there are no data sets (only in "vdos" plots, else "").
  no_data_reason: string;
  // Phonon dispersions: the directions of the wave vector, in the order
  // drawn, one after the other along the x-axis (a path), and the ends of
  // those with sound velocities (reciprocal lattice units).
  directions: string[];
  direction_vectors: Record<string, [number, number, number]>;
  // Of cfgs and extra_cfgs, in that order (in plots of each kind of atom,
  // for each kind in turn).
  curves: ValidationCurve[];
  // In builds with previous versions of data files (wasm/build.py --old):
  // the curves of those, for each of curves (null where it is not of the
  // data file of the material), else empty.
  old_curves: (ValidationCurve | null)[];
  from_vdos: FromVDOS[];
  // For each of from_vdos (with cfg "").
  vdos_curves: ValidationCurve[][];
  // For each data file of the material, as old_curves.
  datafile_curves: (ValidationCurve | null)[][];
}

export interface MaterialValidation {
  material: string;
  datafiles: DataFile[];
  plots: ValidationPlot[];
}

type Made = 'curves' | 'old_curves' | 'vdos_curves' | 'datafile_curves';

// The files of a material: its plots, and their curves.
export type SitePlots = {
  material: string;
  datafiles: DataFile[];
  plots: Omit<ValidationPlot, Made>[];
};
// (with what is made for each series of each data set, see DataSeries)
export type MadeOfSeries = Pick<DataSeries, 'scale' | 'debye' | 'qunit'>;
export type SiteCurves = {
  plots: ({
    curves: ValidationCurve[];
    datasets?: MadeOfSeries[][];
  } & Partial<Pick<ValidationPlot, Exclude<Made, 'curves'>>>)[];
};

export function withCurves(
  site: SitePlots,
  curves: SiteCurves,
): MaterialValidation {
  return {
    material: site.material,
    datafiles: site.datafiles,
    plots: site.plots.map((p, i) => {
      const made = curves.plots[i];
      if (!made) throw new Error(`No curves for a plot of ${site.material}`);
      return {
        ...p,
        datasets: p.datasets.map((d, j) => ({
          ...d,
          series: d.series.map((s, k) => ({
            ...s,
            ...made.datasets?.[j]?.[k],
          })),
        })),
        curves: made.curves,
        old_curves: made.old_curves ?? [],
        vdos_curves: made.vdos_curves ?? [],
        datafile_curves: made.datafile_curves ?? [],
      };
    }),
  };
}

async function load<T>(name: string, folder = 'validation'): Promise<T> {
  const url = `${import.meta.env.BASE_URL}${folder}/${name}.json`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not load ${url}`);
  return response.json();
}

// A short summary of a data file (its paragraphs), with the NCrystal
// release it was written for.
export interface DataFileSummary {
  paragraphs: string[];
  ncrystal: string;
}

// Names of the materials which have validation plots, and the summaries of
// those which have one.
export interface ValidationIndex {
  materials: string[];
  summaries: Record<string, DataFileSummary>;
}

export async function loadValidationIndex(): Promise<ValidationIndex> {
  return load<ValidationIndex>('index');
}

export async function loadValidation(
  material: string,
): Promise<MaterialValidation> {
  const name = encodeURIComponent(material);
  const [site, curves] = await Promise.all([
    load<SitePlots>(name),
    load<SiteCurves>(name, 'validationcurves'),
  ]);
  return withCurves(site, curves);
}
