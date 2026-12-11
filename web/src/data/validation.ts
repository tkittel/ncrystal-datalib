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
// the cached measurements in 3rdparty/.

// A publication of a measured data set: as written in its library (e.g.
// "J,PR,70,154,1946" in EXFOR), its DOI if known, and a note.
export interface Publication {
  text: string;
  doi: string | null;
  note: string;
}

// The basis on which a data set is shown (one of a list known to the
// tooling): a licence (with its text at url, stated at stated_at), the
// citation of the publication, or a personal communication (by, in year,
// which can also be noted besides the others).
export interface Basis {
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
  label: string;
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
  basis: Basis;
}

// Measured total cross sections (barn per atom) at neutron energies (eV),
// for a sample at the given temperature (K), if known.
export interface DataSeries {
  temperature: number | null;
  ekin: number[];
  xs: number[];
  xs_err: number[] | null;
}

export interface Dataset {
  // The key of its DataSource in loadDataSources().
  key: string;
  label: string;
  note: string;
  // What the published values were divided by, to get values per atom.
  divide_by: number;
  series: DataSeries[];
}

// Comparison of NCrystal cross sections for some cfg-strings with
// measurements. The limits are those of the axes at first (energy in eV,
// cross section in barn), where given.
export interface ValidationPlot {
  kind: 'total_xs';
  cfgs: string[];
  comment: string;
  xmin: number | null;
  xmax: number | null;
  ymin: number | null;
  ymax: number | null;
  datasets: Dataset[];
}

export interface MaterialValidation {
  material: string;
  plots: ValidationPlot[];
}

async function load<T>(name: string): Promise<T> {
  const url = `${import.meta.env.BASE_URL}validation/${name}.json`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not load ${url}`);
  return response.json();
}

// Names of the materials which have validation plots.
export async function loadValidationIndex(): Promise<string[]> {
  return (await load<{ materials: string[] }>('index')).materials;
}

export function loadValidation(material: string): Promise<MaterialValidation> {
  return load(encodeURIComponent(material));
}

// Where each data set of the plots comes from, by its key.
export function loadDataSources(): Promise<Record<string, DataSource>> {
  return load('datasets');
}
