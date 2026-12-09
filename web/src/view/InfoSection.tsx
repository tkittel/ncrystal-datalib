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

import { Fragment } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import type {
  CrystalStructure,
  Engine,
  MaterialEntry,
  MaterialInfo,
} from '../engine/api';
import { quoted } from '../model/materials';
import {
  atomRows,
  crystalRows,
  formatNumber,
  formatPercent,
  hasVdos,
  isVoid,
  summaryRows,
  unitCellScene,
  vdosPlot,
} from '../model/matinfo';
import { phaseChoice } from '../model/phases';
import { latticePlanes, type Vec3 } from '../model/unitcell';
import { CopyButton } from './CopyButton';
import { DataFiles } from './DataFiles';
import { KernelSection } from './KernelSection';
import { PlotView } from './PlotView';
import { UnitCellView } from './UnitCellView';

// Number of families of lattice planes to list.
const maxPlanes = 100;

// The subpages of what is known about a material.
export type InfoPart = 'composition' | 'structure' | 'dynamics' | 'data';

interface Props {
  engine: Engine;
  cfg: string;
  part: InfoPart;
  // The entry of the data file in the library, if the cfg-string has one.
  entry?: MaterialEntry;
}

// What is known about a material, one subpage of it.
export function InfoSection({ engine, cfg, part, entry }: Props) {
  const [info, setInfo] = useState<MaterialInfo>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    if (part === 'data') return;
    const abort = new AbortController();
    const options = { maxPlanes: part === 'structure' ? maxPlanes : 0 };
    engine.materialInfo(cfg, options, abort.signal).then(
      (res) => {
        if (abort.signal.aborted) return;
        setInfo(res);
        setError(undefined);
      },
      (e: Error) => abort.signal.aborted || setError(e.message),
    );
    return () => abort.abort();
  }, [engine, cfg, part]);

  if (part === 'data')
    return (
      <section class="info" data-testid="info">
        {entry && (
          <>
            <h3>Notes in the data file</h3>
            <p class="hint">
              The comments at the top of {entry.name}, which describe the
              material and give the sources of the data.
            </p>
            <pre data-testid="comments">{entry.comments.join('\n')}</pre>
          </>
        )}
        <DataFiles engine={engine} cfg={cfg} />
      </section>
    );
  return (
    <section class="info" data-testid="info">
      {error && <p class="status" data-state="error">{`Error: ${error}`}</p>}
      {!info && !error && <p class="status">Calculating...</p>}
      {info && <Material engine={engine} info={info} cfg={cfg} part={part} />}
    </section>
  );
}

interface MaterialProps {
  engine: Engine;
  info: MaterialInfo;
  // The cfg-string of the material (or of the phase).
  cfg: string;
  part: Exclude<InfoPart, 'data'>;
}

// A subpage of the properties of a material, or of one of its phases.
function Material({ engine, info, cfg, part }: MaterialProps) {
  const scene = useMemo(() => unitCellScene(info), [info]);
  // The lattice plane shown in the cell (forgotten with the material):
  const [shown, setShown] = useState<{ cfg: string; hkl: Vec3 }>();
  const plane = shown?.cfg === cfg ? shown.hkl : undefined;
  const show = (hkl: Vec3 | undefined) => setShown(hkl && { cfg, hkl });
  return (
    <>
      {part === 'composition' && <Composition info={info} />}
      {part === 'structure' && (
        <>
          {scene && (
            <>
              <h3>Unit cell</h3>
              <p class="hint">
                <strong>Drag</strong> to turn it, <strong>click an atom</strong>{' '}
                to mark all atoms of its site. Atoms on the boundary are cut to
                the cell, and the spheres are drawn smaller than the atoms.
                {info.planes &&
                  ' Select lattice planes below to see one in the cell.'}
              </p>
              <UnitCellView
                scene={scene}
                plane={plane}
                crystal={info.structure ? crystalRows(info.structure) : []}
              />
            </>
          )}
          {info.planes && info.structure && (
            <Planes
              engine={engine}
              cfg={cfg}
              planes={info.planes}
              cell={info.structure}
              shown={plane}
              onShow={show}
            />
          )}
          {!scene && !info.planes && info.phases.length === 0 && (
            <p class="hint" data-testid="no-structure">
              This material is not a crystal, so it has no unit cell or lattice
              planes.
            </p>
          )}
        </>
      )}
      {part === 'dynamics' && (
        <>
          <Vdos info={info} cfg={cfg} />
          <KernelSection engine={engine} cfg={cfg} info={info} />
        </>
      )}

      {info.phases.map((phase, i) => (
        <section class="phase" key={i} data-testid="phase">
          <h2>
            Phase {i + 1}: {formatPercent(phase.fraction)} of the volume
          </h2>
          {isVoid(phase.info) ? (
            <p>Empty space.</p>
          ) : (
            <>
              <p class="phasecfg">
                On its own: <code>{quoted(phaseChoice(cfg, i))}</code>
                <CopyButton text={phaseChoice(cfg, i)} />
              </p>
              <Material
                engine={engine}
                info={phase.info}
                cfg={phaseChoice(cfg, i)}
                part={part}
              />
            </>
          )}
        </section>
      ))}
    </>
  );
}

// The main properties and the kinds of atoms.
function Composition({ info }: { info: MaterialInfo }) {
  const atoms = useMemo(() => atomRows(info), [info]);
  const inCrystal = atoms.some((a) => a.count !== null);
  const optional = (x: number | null, digits?: number) =>
    x === null ? '' : formatNumber(x, digits);
  if (info.phases.length > 0) return <Properties info={info} />;
  return (
    <>
      <Properties info={info} />
      <h3>Atoms</h3>
      <div class="scroll">
        <table data-testid="atoms">
          <thead>
            <tr>
              <th>Atom</th>
              <th>Share of atoms</th>
              <th>Mass (u)</th>
              <th>Coherent scattering length (fm)</th>
              <th>Incoherent cross section (barn)</th>
              <th>Absorption cross section at 2200 m/s (barn)</th>
              {inCrystal && (
                <>
                  <th>In unit cell</th>
                  <th>Debye temperature (K)</th>
                  <th title="Of the thermal motion, along one direction">
                    Mean squared displacement (Å²)
                  </th>
                </>
              )}
              {info.dynamics.length > 0 && <th>Inelastic scattering from</th>}
            </tr>
          </thead>
          <tbody>
            {atoms.map((a) => (
              <tr key={a.label}>
                <th scope="row">{a.label}</th>
                <td>{formatPercent(a.fraction)}</td>
                <td>{formatNumber(a.mass, 7)}</td>
                <td>{formatNumber(a.cohsl)}</td>
                <td>{formatNumber(a.incxs)}</td>
                <td>{formatNumber(a.absxs)}</td>
                {inCrystal && (
                  <>
                    <td>{optional(a.count)}</td>
                    <td>{optional(a.debyeTemp, 4)}</td>
                    <td>{optional(a.msd, 4)}</td>
                  </>
                )}
                {info.dynamics.length > 0 && <td>{a.inelastic}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

// The phonon spectra, if the material has any.
function Vdos({ info, cfg }: { info: MaterialInfo; cfg: string }) {
  const spec = useMemo(() => vdosPlot(info, quoted(cfg)), [info, cfg]);
  if (!hasVdos(info)) return null;
  return (
    <>
      <h3>Phonon spectra</h3>
      <p class="hint">
        The density of vibrational states of each kind of atom (also known as
        VDOS), from which the inelastic scattering is calculated. Each curve is
        shown with unit area.
      </p>
      {spec ? (
        <PlotView spec={spec} testid="vdos-plot" />
      ) : (
        <p class="hint">
          The data does not include the curves in their original form.
        </p>
      )}
    </>
  );
}

// The main properties of a material, as a table (with the crystal
// structure unless it is shown elsewhere).
export function Properties({
  info,
  crystal = true,
}: {
  info: MaterialInfo;
  crystal?: boolean;
}) {
  return (
    <table class="properties" data-testid="properties">
      <tbody>
        {summaryRows(info, crystal).map((row) => (
          <tr key={row.label}>
            <th scope="row">{row.label}</th>
            <td>
              {row.value}
              {row.note && <span class="note">{row.note}</span>}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

interface PlanesProps {
  engine: Engine;
  cfg: string;
  planes: NonNullable<MaterialInfo['planes']>;
  cell: CrystalStructure;
  // The plane shown in the unit cell.
  shown: Vec3 | undefined;
  onShow: (hkl: Vec3 | undefined) => void;
}

function Planes({ engine, cfg, planes, cell, shown, onShow }: PlanesProps) {
  const { total, first } = planes;
  // The family of which the planes are listed (its position in the list):
  const [open, setOpen] = useState<number>();
  return (
    <>
      <h3>Lattice planes</h3>
      <p class="hint">
        {total > first.length
          ? `The ${first.length} families of lattice planes with the largest` +
            ` spacings, of the ${total} which NCrystal uses.`
          : `The ${total} families of lattice planes which NCrystal uses.`}{' '}
        A family with spacing d diffracts neutrons of wavelengths up to 2d,
        which gives an edge in the cross section there. The height of the edge
        grows with the number of planes in the family, with the squared
        structure factor F², and with d. Select a family to list its planes, and
        to see one of them in the unit cell.
      </p>
      <div class="scroll planes">
        <table data-testid="planes">
          <thead>
            <tr>
              <th>h k l</th>
              <th>Spacing d (Å)</th>
              <th>Bragg edge 2d (Å)</th>
              <th>Planes in family</th>
              <th>F² (barn)</th>
            </tr>
          </thead>
          <tbody>
            {first.map((p, i) => (
              <Fragment key={p.hkl.join(' ')}>
                <tr>
                  <th scope="row">
                    <button
                      type="button"
                      class="family"
                      aria-expanded={open === i}
                      title="List the planes of this family, and show one in the unit cell"
                      onClick={() => {
                        setOpen(open === i ? undefined : i);
                        onShow(open === i ? undefined : p.hkl);
                      }}
                    >
                      {p.hkl.join(' ')}
                    </button>
                  </th>
                  <td>{formatNumber(p.dspacing, 6)}</td>
                  <td>{formatNumber(2 * p.dspacing, 6)}</td>
                  <td>{p.multiplicity}</td>
                  <td>{formatNumber(p.fsquared)}</td>
                </tr>
                {open === i && (
                  <tr class="members">
                    <td colSpan={5}>
                      <Family
                        engine={engine}
                        cfg={cfg}
                        index={i}
                        cell={cell}
                        shown={shown}
                        onShow={onShow}
                      />
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

interface FamilyProps {
  engine: Engine;
  cfg: string;
  // The position of the family in the list of the material.
  index: number;
  cell: CrystalStructure;
  shown: Vec3 | undefined;
  onShow: (hkl: Vec3) => void;
}

// The planes of a family, with their normals.
function Family({ engine, cfg, index, cell, shown, onShow }: FamilyProps) {
  const [members, setMembers] = useState<[number, number, number][]>();
  const [error, setError] = useState<string>();
  useEffect(() => {
    const abort = new AbortController();
    engine.planeIndices(cfg, index, abort.signal).then(
      (res) => abort.signal.aborted || setMembers(res),
      (e: Error) => abort.signal.aborted || setError(e.message),
    );
    return () => abort.abort();
  }, [engine, cfg, index]);
  if (error)
    return <p class="status" data-state="error">{`Error: ${error}`}</p>;
  if (!members) return <p class="status">Fetching...</p>;
  if (!members.length) return <p>NCrystal does not list the planes here.</p>;
  return (
    <>
      <p class="hint">
        Half of the {2 * members.length} planes of the family: the others are
        their opposites, (−h −k −l), with opposite normals. The normals are unit
        vectors along x, y and z, where x is along the cell axis a, and y in the
        plane of a and b. Select one to see it in the unit cell.
      </p>
      <table data-testid="family">
        <thead>
          <tr>
            <th>h k l</th>
            <th>Normal (x, y, z)</th>
          </tr>
        </thead>
        <tbody>
          {members.map((hkl) => (
            <tr key={hkl.join(' ')}>
              <th scope="row">
                <button
                  type="button"
                  class="family"
                  aria-pressed={shown?.join(' ') === hkl.join(' ')}
                  title="Show this plane in the unit cell"
                  onClick={() => onShow(hkl)}
                >
                  {hkl.join(' ')}
                </button>
              </th>
              <td>
                {latticePlanes(cell, hkl)
                  .normal.map((v) => (Math.abs(v) < 5e-7 ? 0 : v).toFixed(6))
                  .join(', ')}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
