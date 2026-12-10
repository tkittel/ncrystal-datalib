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

import { thumbnails } from '../data/thumbnails';
import { quoted } from '../model/materials';
import { ThumbnailView } from './Thumbnail';
import type { View } from './urlstate';

// Materials to start from, as cfg-strings.
const examples = [
  { label: 'Aluminium', cfg: 'stdlib::Al_sg225.ncmat' },
  { label: 'Aluminium at 600 K', cfg: 'stdlib::Al_sg225.ncmat;temp=600K' },
  { label: 'Light water', cfg: 'stdlib::LiquidWaterH2O_T293.6K.ncmat' },
  { label: 'Polyethylene', cfg: 'stdlib::Polyethylene_CH2.ncmat' },
  { label: 'Alpha iron', cfg: 'stdlib::Fe_sg229_Iron-alpha.ncmat' },
  { label: 'Humid air', cfg: 'gasmix::air/0.5relhumidity' },
  {
    label: 'Aluminium + 5 vol.% corundum',
    cfg: 'phases<0.95*stdlib::Al_sg225.ncmat&0.05*stdlib::Al2O3_sg167_Corundum.ncmat>',
  },
];

// What can be done, in short, and where each shows itself. Each has a
// small picture (see scripts/thumbnails.ts) by its name.
const features: { name: string; title: string; text: string; go: Go }[] = [
  {
    name: 'library',
    title: 'Find a material',
    text: 'Search by name, formula, elements, or words such as "liquid" or "cubic".',
    go: { tab: 'library' },
  },
  {
    name: 'params',
    title: 'Tune its cfg-string',
    text: 'Set the temperature and other parameters, with explanations.',
    go: { cfg: 'stdlib::Al_sg225.ncmat;temp=200K', params: true },
  },
  {
    name: 'structure',
    title: 'Look closely',
    text: 'Composition, 3D crystal structure, lattice planes, phonons, scattering kernels.',
    go: { cfg: 'stdlib::Al2O3_sg167_Corundum.ncmat', view: 'structure' },
  },
  {
    name: 'validation',
    title: 'Compare and validate',
    text: 'Cross sections against measurements, or of several cfg-strings in one plot.',
    go: { cfg: 'stdlib::Al_sg225.ncmat', view: 'validation' },
  },
  {
    name: 'compose',
    title: 'Make new materials',
    text: 'Gas mixtures and more from a formula, and mixtures of phases.',
    go: { tab: 'compose' },
  },
  {
    name: 'sim',
    title: 'Simulate',
    text: 'Send neutrons through a sample, and see where they go.',
    go: { cfg: 'stdlib::Al_sg225.ncmat', view: 'sim' },
  },
];

// Where a card leads: a material (in one of its views, or with its
// parameters open), a tab on the left, or another page.
export type Go =
  | { cfg: string; view?: View; params?: boolean }
  | { tab: 'library' | 'compose' }
  | { page: 'recipes' };

interface Props {
  // The version of NCrystal, once known.
  version?: string;
  // Shows a material, by its cfg-string.
  onSelect: (cfg: string) => void;
  onGo: (go: Go) => void;
}

export function Welcome({ version, onSelect, onGo }: Props) {
  return (
    <section class="welcome" data-testid="welcome">
      <h2>Neutron scattering in the materials of NCrystal</h2>
      <p class="lead">
        Explore the materials of{' '}
        <a href="https://github.com/mctools/ncrystal">NCrystal</a>, and design
        the cfg-string of the material you need (its data and parameters, such
        as <code>"Al_sg225.ncmat;temp=200K"</code>): it can be used as is in
        McStas, Geant4, OpenMC and all other simulations with NCrystal (with the
        same plugins and files of your own, if it uses any). NCrystal
        {version ? ` ${version}` : ''} runs here in your browser, and nothing
        you enter leaves your computer.
      </p>

      <h3>Start with an example</h3>
      <div class="examples">
        {examples.map((e) => (
          <button
            key={e.cfg}
            type="button"
            class="example"
            aria-label={e.label}
            title={quoted(e.cfg)}
            onClick={() => onSelect(e.cfg)}
          >
            {e.label}
          </button>
        ))}
        <button
          type="button"
          class="example more"
          onClick={() => onGo({ page: 'recipes' })}
        >
          More in the recipes…
        </button>
      </div>

      <h3>How to use it</h3>
      <div class="features">
        {features.map((f) => {
          const thumbnail = thumbnails[f.name];
          return (
            <button
              key={f.title}
              type="button"
              class="feature"
              onClick={() => onGo(f.go)}
            >
              {thumbnail && <ThumbnailView thumbnail={thumbnail} />}
              <strong>{f.title}</strong>
              <span class="feature-text">{f.text}</span>
            </button>
          );
        })}
      </div>

      <p class="hint">
        The address of the page describes what it shows, so it can be bookmarked
        or shared. More about NCrystal:{' '}
        <a href="https://github.com/mctools/ncrystal">its home page</a>.
        Questions about NCrystal:{' '}
        <a href="https://github.com/mctools/ncrystal/discussions">
          its discussions
        </a>
        . Problems with NCrystal or this page:{' '}
        <a href="https://github.com/mctools/ncrystal/issues">its issues</a>.
      </p>
    </section>
  );
}
