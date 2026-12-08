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
  {
    label: 'Aluminium + 5% corundum',
    cfg: 'phases<0.95*stdlib::Al_sg225.ncmat&0.05*stdlib::Al2O3_sg167_Corundum.ncmat>',
  },
];

// What can be done, in short.
const features = [
  {
    title: 'Find a material',
    text: 'Search the list on the left by file name, formula or other names (such as "plexiglass").',
  },
  {
    title: 'Use it anywhere',
    text: 'A material is a cfg-string, which works in McStas, Geant4, OpenMC and any other program using NCrystal.',
  },
  {
    title: 'Look closely',
    text: 'Cross sections, crystal structure in 3D, lattice planes, phonons, scattering kernels and simulations.',
  },
  {
    title: 'Compare and validate',
    text: 'Curves of several cfg-strings in one plot, and cross sections compared with measurements.',
  },
  {
    title: 'Make new materials',
    text: 'Gas mixtures and more from a formula ("Compose"), and mixtures of phases ("Add as a phase").',
  },
  {
    title: 'Bring your own',
    text: 'NCMAT files of your own (they stay in your browser), and the plugins of NCrystal.',
  },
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
      <p class="lead">
        The materials of{' '}
        <a href="https://mctools.github.io/ncrystal/">NCrystal</a>, the library
        for thermal and cold neutrons in crystals and other materials. NCrystal
        runs here in your browser{version ? ` (version ${version})` : ''}, with
        the same code as in simulations, and nothing you enter leaves your
        computer.
      </p>

      <h3>Start with an example</h3>
      <div class="examples">
        {examples.map((e) => (
          <button
            key={e.cfg}
            type="button"
            class="example"
            aria-label={e.label}
            title={e.cfg}
            onClick={() => onSelect(e.cfg)}
          >
            {e.label}
          </button>
        ))}
      </div>

      <h3>How to use it</h3>
      <div class="features">
        {features.map((f) => (
          <div key={f.title} class="feature">
            <strong>{f.title}</strong>
            <p>{f.text}</p>
          </div>
        ))}
      </div>

      <p class="hint">
        The address of the page describes what it shows, so it can be bookmarked
        or shared. More about NCrystal:{' '}
        <a href="https://mctools.github.io/ncrystal/">its home page</a> and{' '}
        <a href="https://github.com/mctools/ncrystal">its source code</a>.
      </p>
    </section>
  );
}
