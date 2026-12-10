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

import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import type {
  CrossSections,
  Engine,
  MaterialEntry,
  MaterialInfo,
} from '../engine/api';
import { materialTitle, quoted } from '../model/materials';
import {
  composition,
  dynamicsSummary,
  formatPercent,
  keyFacts,
  structureSummary,
  unitCellScene,
} from '../model/matinfo';
import type { CellScene } from '../model/unitcell';
import { type ScatterComponent, type XVar, xsPlot } from '../model/xsplot';
import { PlotView } from './PlotView';
import { kindRgb, UnitCellView } from './UnitCellView';
import type { View } from './urlstate';
import { XVarChoice } from './XsSection';

interface Props {
  engine: Engine;
  cfg: string;
  // The cross sections of the cfg-string, with the parts of the scattering
  // (while being calculated, no cross sections and fewer parts).
  xs: CrossSections | undefined;
  components: ScatterComponent[];
  // Whether all parts of the scattering are among them.
  complete: boolean;
  xvar: XVar;
  onXVar: (xvar: XVar) => void;
  // The entry of the data file in the library, if the cfg-string has one.
  entry: MaterialEntry | undefined;
  // Whether there are validation plots for the material.
  validation: boolean;
  // The address of another view of the material.
  href: (view: View) => string;
}

// What is shown first: the main facts of a material, its cross sections
// and its unit cell, with links to the views which show more.
export function OverviewSection(props: Props) {
  const { engine, cfg, xs, components, xvar, entry, href } = props;
  // (with the cfg-string it is of, so that nothing of the material before
  // is shown, while the plot stays to be drawn again)
  const [result, setResult] = useState<{
    cfg: string;
    info?: MaterialInfo;
    error?: string;
  }>();

  useEffect(() => {
    const abort = new AbortController();
    const done = (r: { info?: MaterialInfo; error?: string }) =>
      abort.signal.aborted || setResult({ cfg, ...r });
    engine.materialInfo(cfg, { maxPlanes: 0 }, abort.signal).then(
      (info) => done({ info }),
      (e: Error) => done({ error: e.message }),
    );
    return () => abort.abort();
  }, [engine, cfg]);
  const { info, error } = result?.cfg === cfg ? result : {};
  const plot = useMemo(
    // (the cfg-string is shown above, so a long one is cut short here)
    () =>
      xs && {
        ...xsPlot(
          xs,
          xvar,
          quoted(cfg.length > 40 ? `${cfg.slice(0, 38)}…` : cfg),
          components,
        ),
        small: true,
      },
    [xs, xvar, cfg, components],
  );
  // (of the material, or else of its first phase which is a crystal)
  const scene = useMemo(() => {
    if (!info) return null;
    for (const i of [info, ...info.phases.map((p) => p.info)]) {
      const s = unitCellScene(i);
      if (s) return s;
    }
    return null;
  }, [info]);
  const structure = info && structureSummary(info);
  const dynamics = info && dynamicsSummary(info);

  return (
    <section class="overview" data-testid="overview">
      <div class="hero">
        <div class="hero-text">
          <h2>
            {(entry && materialTitle(entry.comments)) ||
              'Material of a cfg-string'}
          </h2>
          {error && (
            <p class="status" data-state="error">{`Error: ${error}`}</p>
          )}
          {info && <Facts info={info} />}
          {info && <AtomShares info={info} cell={scene} />}
          <nav class="cards" aria-label="More about the material">
            <Card view="composition" title="Composition" href={href}>
              Atoms with their masses, scattering lengths and cross sections.
            </Card>
            {/* (nothing to see of a material without a structure) */}
            {(!info || structure) && (
              <Card view="structure" title="Structure" href={href}>
                {structure ?? 'The unit cell and lattice planes.'}
              </Card>
            )}
            <Card view="dynamics" title="Dynamics" href={href}>
              {dynamics ?? 'Phonon spectra and scattering kernels.'}
            </Card>
            {props.validation && (
              <Card view="validation" title="Validation" href={href}>
                Total cross sections compared with measurements.
              </Card>
            )}
            <Card view="sim" title="Simulation" href={href}>
              A beam of neutrons on a sample of the material, with MiniMC.
            </Card>
            <Card view="data" title="Data file" href={href}>
              {entry
                ? `${entry.name}, with notes on the sources of its data.`
                : 'The data the cfg-string is built on.'}
            </Card>
            <Card view="objects" title="Loaded objects" href={href}>
              The Info, Scatter and Absorption objects of NCrystal, with the
              processes of the physics.
            </Card>
          </nav>
        </div>
        <div class="hero-side">
          {scene && (
            <figure class="hero-cell">
              <UnitCellView scene={scene} crystal={[]} compact />
              <figcaption>
                <a href={href('structure')}>Unit cell in 3D</a>
                {info?.phases.length ? ' (of a phase)' : ''}: drag to turn it.
              </figcaption>
            </figure>
          )}
          <div class="xs-card">
            <div class="card-head">
              <h3>
                <a href={href('xs')}>Cross sections</a>
              </h3>
              <XVarChoice value={xvar} onChange={props.onXVar} />
            </div>
            {/* (all of the plot leads to the larger one) */}
            <a
              class="xs-link"
              href={href('xs')}
              title="The cross sections in a larger plot"
            >
              <PlotView
                spec={plot}
                testid="xs-plot"
                partial={!props.complete}
              />
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}

function Card(props: {
  view: View;
  title: string;
  href: (view: View) => string;
  children: ComponentChildren;
}) {
  return (
    <a class="card" href={props.href(props.view)}>
      <strong>{props.title}</strong>
      <span>{props.children}</span>
    </a>
  );
}

// The main numbers, as tiles.
function Facts({ info }: { info: MaterialInfo }) {
  return (
    <dl class="facts" data-testid="facts">
      {keyFacts(info).map((f) => (
        <div key={f.label} title={f.note}>
          <dt>{f.label}</dt>
          <dd>{f.value}</dd>
        </div>
      ))}
    </dl>
  );
}

// The shares of the atoms, as a bar (in the colours of the unit cell).
function AtomShares(props: { info: MaterialInfo; cell: CellScene | null }) {
  const atoms = composition(props.info);
  const kinds = props.cell?.kinds.map((k) => k.label) ?? [];
  for (const a of atoms) if (!kinds.includes(a.label)) kinds.push(a.label);
  const colour = (label: string) =>
    `rgb(${kindRgb(kinds.indexOf(label)).join(' ')})`;
  return (
    <div class="shares">
      <div class="bar" aria-hidden="true">
        {atoms.map((a) => (
          <span
            key={a.label}
            style={{ flexGrow: a.fraction, background: colour(a.label) }}
          />
        ))}
      </div>
      <ul data-testid="shares">
        {atoms.map((a) => (
          <li key={a.label}>
            <span class="swatch" style={{ background: colour(a.label) }} />
            {a.label} {formatPercent(a.fraction)}
          </li>
        ))}
      </ul>
      <p class="note">Shares of the number of atoms.</p>
    </div>
  );
}
