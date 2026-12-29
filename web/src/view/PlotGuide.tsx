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
import { isThermoKind, type ValidationPlot } from '../data/validation';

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
        Both axes are logarithmic. Data sets and curves marked as extra are
        shown with "Show more data sets".
      </p>
    </>
  ),
  heat_capacity: (
    <>
      <h4>What is shown</h4>
      <p>
        The heat capacity per atom against temperature, in units of the
        Boltzmann constant k<sub>B</sub> (3 is the classical limit). Lines:
        NCrystal, the heat capacity at constant volume (C<sub>V</sub>) of
        harmonic phonons, from the phonon density of states (VDOS) of each kind
        of atom, weighted by its fraction. Points: measured heat capacities at
        constant pressure (C<sub>P</sub>), divided by the gas constant R to get
        values per atom.
      </p>
      <h4>What it tests</h4>
      <p>
        The phonon spectra of the data file, which also decide the inelastic
        scattering and how cross sections change with temperature. Low
        temperatures test the phonons of the lowest energies, higher ones all
        phonons.
      </p>
      <h4>Where curves and data should agree</h4>
      <p>
        From where electronic and magnetic contributions are negligible up to
        about the Debye temperature. In metals, the conduction electrons add γT
        at low temperatures (γ: the Sommerfeld coefficient). Where γ is given,
        γT was subtracted from the measured values, with the uncertainty of γ in
        the error bars. Magnetic ordering adds peaks. Above about the Debye
        temperature, C<sub>P</sub> exceeds C<sub>V</sub> (by thermal expansion),
        and anharmonic effects, which the curves leave out, grow. The phonon
        spectrum of a data file is often that at one temperature.
      </p>
      <h4>Apparent Debye temperature</h4>
      <p>
        The Debye temperature for which the Debye model gives the same heat
        capacity at that temperature. A material as in the Debye model would
        give a horizontal line: the view shows how a spectrum differs from that
        model, and differences which the heat capacities compress. It is only
        shown where a 1&nbsp;% change of the heat capacity changes it by at most
        3&nbsp;% (up to about half the Debye temperature): towards the classical
        limit, small differences give large ones. Measured points without an
        apparent Debye temperature over all of their error bar are left out.
      </p>
      <h4>Reading the plot</h4>
      <p>
        Both axes are logarithmic at first, as the heat capacity changes over
        orders of magnitude at low temperatures.
      </p>
    </>
  ),
  entropy: (
    <>
      <h4>What is shown</h4>
      <p>
        The entropy per atom against temperature, in units of the Boltzmann
        constant k<sub>B</sub>. Lines: NCrystal, the entropy of harmonic
        phonons, from the phonon density of states (VDOS) of each kind of atom,
        weighted by its fraction. Points: measured entropies, divided by the gas
        constant R to get values per atom.
      </p>
      <h4>What it tests</h4>
      <p>
        The phonon spectra of the data file, as the heat capacity does, but also
        at temperatures where the heat capacity is near its classical limit and
        no longer tells spectra apart.
      </p>
      <h4>Where curves and data should agree</h4>
      <p>
        Where electronic and magnetic contributions are negligible. Where γ is
        given, γT (the electronic entropy) was subtracted from the measured
        values, with the uncertainty of γ in the error bars. The phonon spectrum
        of a data file is often that at one temperature, and best compared with
        entropies at that temperature.
      </p>
      <h4>Apparent Debye temperature</h4>
      <p>
        The Debye temperature for which the Debye model gives the same entropy
        at that temperature. It is only shown where a 1&nbsp;% change of the
        entropy changes it by at most 3&nbsp;%. Measured points without an
        apparent Debye temperature over all of their error bar are left out.
      </p>
      <h4>Reading the plot</h4>
      <p>
        Both axes are logarithmic at first, as the entropy changes over orders
        of magnitude at low temperatures.
      </p>
    </>
  ),
  msd: (
    <>
      <h4>What is shown</h4>
      <p>
        The mean squared displacement of each kind of atom along a direction (⟨u
        <sub>x</sub>
        <sup>2</sup>⟩) against temperature. Lines: NCrystal, from the phonon
        density of states (VDOS) of each kind of atom. Points: measured values,
        where given as Debye–Waller factors converted with B = 8π
        <sup>2</sup>⟨u<sub>x</sub>
        <sup>2</sup>⟩.
      </p>
      <h4>What it tests</h4>
      <p>
        The phonon spectra of the data file, and in particular the phonons of
        the lowest energies, which move atoms the most. The displacements decide
        how Bragg diffraction weakens with temperature (the Debye–Waller
        factor), and the balance of elastic and inelastic scattering.
      </p>
      <h4>Where curves and data should agree</h4>
      <p>
        Where the motion of the atoms is harmonic: anharmonic effects increase
        the displacements at high temperatures. Values from diffraction can
        include static disorder of the sample and errors of the structure
        refinement, and are often uncertain by 10&nbsp;% or more. At the lowest
        temperatures, the displacements approach those of the zero-point motion,
        not zero.
      </p>
      <h4>Reading the plot</h4>
      <p>
        A curve for each kind of atom, named in the legend, as are the kinds of
        atom of the measurements.
      </p>
    </>
  ),
  vdos: (
    <>
      <h4>What is shown</h4>
      <p>
        The phonon density of states (VDOS) of each kind of atom, as NCrystal
        uses it, with unit area. Points: measured densities of states, scaled to
        the same area as their curve over the energies measured.
      </p>
      <h4>What it tests</h4>
      <p>Directly the input of the inelastic scattering of the data file.</p>
      <h4>Where curves and data should agree</h4>
      <p>
        Neutron-weighted densities of states (GDOS) are compared with the same
        from NCrystal: the kinds of atoms weighted by their scattering cross
        sections (total or incoherent) over their masses, with the resolution
        (FWHM) of the measurement and the Debye–Waller factors at its momentum
        transfer Q, but without contributions of several phonons. Only the
        shapes are compared.
      </p>
      <h4>Reading the plot</h4>
      <p>
        Arbitrary units. A curve for each kind of atom, named in the legend, as
        are the kinds of atom of the measurements. Thin dashed parts: below the
        first tabulated energy of the data file, where NCrystal takes the
        density to grow as the square of the energy.
      </p>
    </>
  ),
  dispersion: (
    <>
      <h4>What is shown</h4>
      <p>
        Phonon energies against the reduced wave vector along directions of the
        crystal, one direction after the other. Data only: NCrystal does not use
        dispersion relations. Points: measured, e.g. by inelastic neutron
        scattering. Calculated branches are marked with the phonon spectra
        (VDOS) which come from the same calculation, of a cfg-string or a data
        file. Energies of modes at the zone centre (Γ, e.g. from Raman or IR
        spectra) are at the start of the path. Sound velocities v (e.g. from
        elastic constants) are short lines from Γ, E = ħvq, the slopes of the
        acoustic branches.
      </p>
      <h4>What it tests</h4>
      <p>
        The calculations behind the phonon spectra of data files: a calculation
        whose branches match the measured ones supports its spectra.
      </p>
      <h4>Reading the plot</h4>
      <p>
        Each part of the x-axis is a direction, named below it, with the reduced
        wave vector from 0 at its left. A legend entry for each data set.
        Pointing at points or a branch highlights them, and those with the same
        label of the branch, if given; a click keeps that, and a double click
        shows all again.
      </p>
    </>
  ),
  uij: (
    <>
      <h4>What is shown</h4>
      <p>
        Anisotropic displacements U<sub>ij</sub> of sites against temperature,
        as in CIF files (relative to the normalised reciprocal axes). Lines:
        NCrystal, from the shape given for the site in the data file, scaled to
        the mean squared displacement from the phonon spectrum (VDOS) of its
        atoms. Points: measured values.
      </p>
      <h4>What it tests</h4>
      <p>
        The shapes of the displacements in the data file, and the phonon spectra
        which scale them.
      </p>
      <h4>Where curves and data should agree</h4>
      <p>
        As for mean squared displacements: where the motion is harmonic, and
        within the uncertainties of structure refinements, which can include
        static disorder.
      </p>
      <h4>Reading the plot</h4>
      <p>
        A curve for each site and component of the data, named in the legend, as
        are the measured series.
      </p>
    </>
  ),
};

export function PlotGuide({ kind }: { kind: ValidationPlot['kind'] }) {
  return (
    <details class="guide" data-testid="plot-guide">
      <summary>Guide</summary>
      {guides[kind]}
      <p>
        Open circles marked "(calculated)" are values which are not measured
        (e.g. from other codes or evaluations), or dotted lines where they are
        dense and without noise. Thin lines in other dash styles: NCrystal with
        other data files of the material (see "Data sources"), a style for each,
        in the colours of the curves they go with.
        {(isThermoKind(kind) || kind === 'msd') &&
          ' Dashed lines "From VDOS of": NCrystal with the measured or calculated phonon spectrum named.'}
      </p>
    </details>
  );
}
