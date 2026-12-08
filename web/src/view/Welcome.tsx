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

// What the page shows on arrival, before a material is chosen: what the
// site is, and how to use it.

// Materials to start from, as cfg-strings.
const examples = [
  { label: 'Aluminium', cfg: 'stdlib::Al_sg225.ncmat' },
  { label: 'Aluminium at 600 K', cfg: 'stdlib::Al_sg225.ncmat;temp=600K' },
  { label: 'Light water', cfg: 'stdlib::LiquidWaterH2O_T293.6K.ncmat' },
  { label: 'Polyethylene', cfg: 'stdlib::Polyethylene_CH2.ncmat' },
  { label: 'Alpha iron', cfg: 'stdlib::Fe_sg229_Iron-alpha.ncmat' },
  { label: 'Humid air', cfg: 'gasmix::air/0.5relhumidity' },
];

interface Props {
  // The version of NCrystal, once known.
  version?: string;
  // Shows a material, by its cfg-string.
  onSelect: (cfg: string) => void;
}

export function Welcome({ version, onSelect }: Props) {
  return (
    <section class="welcome" data-testid="welcome">
      <h2>Neutron scattering in the materials of NCrystal</h2>
      <p>
        This site shows the materials of the standard data library of{' '}
        <a href="https://mctools.github.io/ncrystal/">NCrystal</a>, a library
        for the transport of thermal and cold neutrons in crystals and other
        materials. NCrystal itself runs in your browser
        {version ? ` (version ${version})` : ''}: all that is shown is
        calculated here and now, by the same code as in simulations, and nothing
        you enter leaves your computer.
      </p>

      <h3>Start with an example</h3>
      <div class="examples">
        {examples.map((e) => (
          <button
            key={e.cfg}
            type="button"
            title={e.cfg}
            onClick={() => onSelect(e.cfg)}
          >
            {e.label}
          </button>
        ))}
      </div>

      <h3>How to use it</h3>
      <ul>
        <li>
          <strong>Choose a material</strong> from the list on the left. The
          search looks in the names of the data files and in their notes, so
          formulas and other names (such as "plexiglass") are found too.
        </li>
        <li>
          <strong>A material is given by a cfg-string</strong>, shown at the
          top: the name of a data file, followed by parameters such as the
          temperature (<code>Al_sg225.ncmat;temp=200K</code>). Edit it directly,
          or open "Parameters" for all parameters with their explanations. A
          cfg-string gives the same material in any program using NCrystal, such
          as McStas, Geant4 or OpenMC.
        </li>
        <li>
          <strong>Views of the material</strong>, in the row of tabs:
          <ul>
            <li>Overview: cross sections and main properties.</li>
            <li>
              Cross sections: also curves of several cfg-strings compared, for
              instance at different temperatures.
            </li>
            <li>
              Validation: total cross sections compared with measurements, for
              the materials where these are at hand.
            </li>
            <li>
              Information: composition, crystal structure with the unit cell in
              3D, lattice planes, phonon spectra, scattering kernels, and the
              data file itself.
            </li>
            <li>
              Simulation: neutrons sent at a sample of the material (NCrystal's
              MiniMC), and what comes out.
            </li>
          </ul>
        </li>
        <li>
          <strong>More materials</strong>, in the tabs on the left: "Compose"
          makes gas mixtures (at any pressure, temperature and humidity),
          amorphous solids and free gases from a chemical formula, "Own files"
          lets you try NCMAT files of your own (they stay in your browser), and
          "Plugins" adds the materials and physics of NCrystal plugins.
        </li>
        <li>
          <strong>Share what you see:</strong> the address of the page describes
          it, so it can be bookmarked or sent to colleagues.
        </li>
      </ul>

      <p class="hint">
        More about NCrystal, how to install it and use it in simulations:{' '}
        <a href="https://mctools.github.io/ncrystal/">its home page</a> and{' '}
        <a href="https://github.com/mctools/ncrystal">its source code</a>.
      </p>
    </section>
  );
}
