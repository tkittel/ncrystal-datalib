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

// What the site is, and the licences of what it is made of and passes on.

import { licences } from '../data/licences';
import type { BuildInfo } from '../engine/api';

const ncrystal = 'https://github.com/mctools/ncrystal';
const links = [
  ['Documentation', 'https://mctools.github.io/ncrystal/'],
  ['Wiki', `${ncrystal}/wiki`],
  ['Source code', ncrystal],
  ['Issues', `${ncrystal}/issues`],
  ['Questions', `${ncrystal}/discussions/categories/q-a`],
] as const;

export function About({ info }: { info?: BuildInfo }) {
  const plugins = (info?.plugins ?? []).filter((p) => !p.problem);
  return (
    <section class="about-page" data-testid="about">
      <h2>About</h2>
      <p class="lead">
        NCrystal is a library for thermal neutron transport in crystals and
        other materials, used in Monte Carlo simulations. Materials are chosen
        with cfg-strings, from its standard data library or from other data
        files. This site runs NCrystal itself in the browser (compiled to
        WebAssembly), so what it shows for a cfg-string is what NCrystal gives
        for it. It also shows the validation of the standard data library
        against measurements.
      </p>
      <ul class="links" data-testid="about-links">
        {links.map(([label, href]) => (
          <li key={label}>
            <a href={href} target="_blank" rel="noreferrer">
              {label}
            </a>
          </li>
        ))}
      </ul>

      <h3>This site</h3>
      <p>
        {__SITE_REPO__ ? (
          <a href={__SITE_REPO__} target="_blank" rel="noreferrer">
            Source code
          </a>
        ) : (
          'Source code'
        )}{' '}
        under the Apache-2.0 licence, but for the measured data (below).
        {info && ` NCrystal ${info.version}.`}
      </p>

      <h3>Software</h3>
      <ul class="licences" data-testid="licences">
        {licences.map((l) => (
          <li key={l.name}>
            <a href={l.url} target="_blank" rel="noreferrer">
              {l.name}
            </a>{' '}
            {l.version}: {l.licence}
            <details>
              <summary>Licence text</summary>
              <pre>{l.text}</pre>
            </details>
          </li>
        ))}
      </ul>
      {plugins.length > 0 && (
        <>
          <h3>Plugins</h3>
          <ul class="licences" data-testid="plugin-licences">
            {plugins.map((p) => (
              <li key={p.name}>
                <a href={p.repo} target="_blank" rel="noreferrer">
                  {p.name}
                </a>
                :{' '}
                <a
                  href={`plugins/${p.name}/LICENSE`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Licence
                </a>
              </li>
            ))}
          </ul>
        </>
      )}

      <h3>Data</h3>
      <p>
        The standard data library is part of NCrystal. The measured data in the
        validation plots are not covered by the licences above: the source and
        terms of each data set are given with its plot.
      </p>
    </section>
  );
}
