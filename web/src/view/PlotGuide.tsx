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

// The guide to a kind of validation plot: what it shows, what it tests,
// where curves and measurements should agree, and how to read it. Written
// once per kind, for any plot of it.

import type { ComponentChildren } from 'preact';
import type { ValidationPlot } from '../data/validation';

const guides: Record<ValidationPlot['kind'], ComponentChildren> = {
  total_xs: (
    <>
      <h4>What is shown</h4>
      <p>
        The total cross section per atom (all scattering plus absorption)
        against neutron energy. Lines: NCrystal, for the cfg-strings named in
        the legend. Points: transmission measurements, with their published
        uncertainties where given.
      </p>
      <h4>What it tests</h4>
      <p>
        Most of what the data file describes: the crystal structure (through the
        Bragg edges), the atomic motion and its dependence on temperature
        (through the inelastic and incoherent scattering), and the absorption.
      </p>
      <h4>Where curves and data should agree</h4>
      <p>
        At thermal and cold neutron energies, from below the last Bragg edge up
        to about 1 eV. Above that, the cross section approaches its free-atom
        value, and resonances, which NCrystal does not model, can appear.
      </p>
      <p>
        Differences can come from the sample rather than the data file: texture
        and extinction change the heights of Bragg edges, and small-angle
        scattering (from grains, pores or voids) and impurities raise the cross
        section, in particular at the lowest energies. The resolution of a
        measurement smears the edges.
      </p>
      <h4>Reading the plot</h4>
      <p>
        Both axes are logarithmic. Measurements have the colour of the curve
        nearest to them in temperature, where the curves differ in temperature.
        Data sets and curves marked as extra are shown with "Show more data
        sets".
      </p>
    </>
  ),
};

export function PlotGuide({ kind }: { kind: ValidationPlot['kind'] }) {
  return (
    <details class="guide" data-testid="plot-guide">
      <summary>Guide</summary>
      {guides[kind]}
    </details>
  );
}
