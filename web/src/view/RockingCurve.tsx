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

import { useMemo, useState } from 'preact/hooks';
import type { Engine } from '../engine/api';
import { quoted } from '../model/materials';
import {
  braggAngle,
  facingCfg,
  mosaicity,
  parseHkl,
  planesCfg,
  primaryPlanes,
  rockingAngles,
  rockingNeutrons,
  rockingPlot,
} from '../model/rocking';
import { OrientedNote } from './OrientedNote';
import { PlotView } from './PlotView';
import { useEngineCall } from './useengine';

// What is shown at first of a cfg-string: its mosaicity and lattice planes.
// None unless it is of a single crystal with a known structure.
async function setup(engine: Engine, cfg: string, signal: AbortSignal) {
  const [decoded, info] = await Promise.all([
    engine.decodeCfg(cfg, signal),
    engine.materialInfo(cfg, { maxPlanes: 1 }, signal),
  ]);
  const mos = mosaicity(decoded);
  const hkl = primaryPlanes(decoded) ?? info.planes?.first[0]?.hkl;
  return mos && hkl && info.structure
    ? { mos, hkl, data: decoded.dataName }
    : 'none';
}

// The cross sections of a single crystal against the angle of incidence on
// lattice planes to be chosen.
export function RockingCurve({ engine, cfg }: { engine: Engine; cfg: string }) {
  const { value: crystal } = useEngineCall(
    (signal) => setup(engine, cfg, signal),
    [engine, cfg],
  );
  // (as typed, until a cfg-string suggests other planes)
  const [typed, setTyped] = useState({ text: '', suggested: '' });
  const [wlText, setWlText] = useState('1.8');
  const known = crystal !== 'none' ? crystal : undefined;
  const suggested = known?.hkl.join(' ') ?? '';
  const hklText =
    suggested && typed.suggested === suggested ? typed.text : suggested;
  const hkl = parseHkl(hklText);
  const wl = Number(wlText);
  const wlValid = wlText.trim() !== '' && Number.isFinite(wl) && wl > 0;
  const key = hkl?.join(' ');
  const { value: found, error } = useEngineCall(
    !!known &&
      !!hkl &&
      wlValid &&
      (async (signal) => {
        const d = await engine.dspacing(cfg, hkl, signal);
        const bragg = braggAngle(wl, d);
        if (bragg === undefined) return { d };
        const angles = rockingAngles(bragg, known.mos);
        const { ekin, directions } = rockingNeutrons(angles, wl);
        const facing = facingCfg(cfg, hkl);
        const [all, planes] = await Promise.all(
          [facing, planesCfg(facing, d)].map((c) =>
            engine.orientedCrossSections(c, ekin, directions, signal),
          ),
        );
        if (!all || !planes) return { d };
        const curve = { angles, all, planes: planes.scatter };
        const title = `Planes (${key}) of ${quoted(known.data)} at ${wl} Å`;
        return { d, plot: rockingPlot(curve, hkl, title) };
      }),
    [engine, cfg, known, key, wl, wlValid],
    // (the last plot stays until the next one)
    true,
  );
  const plot = useMemo(() => found?.plot, [found]);
  if (crystal === 'none') return <OrientedNote />;
  return (
    <section class="kernel rocking" data-testid="rocking">
      <h2>Rocking curve</h2>
      <p class="hint">
        Of the crystal turned so that the normal of the lattice planes is along
        the z-axis (in place of dir1 and dir2), around the Bragg angle.
      </p>
      <div class="options">
        <label>
          Lattice planes (h k l){' '}
          <input
            spellcheck={false}
            value={hklText}
            aria-invalid={!!known && !hkl}
            onInput={(e) =>
              setTyped({ text: e.currentTarget.value, suggested })
            }
          />
        </label>
        <label>
          Neutron wavelength (Å){' '}
          <input
            spellcheck={false}
            inputMode="decimal"
            value={wlText}
            aria-invalid={!wlValid}
            onInput={(e) => setWlText(e.currentTarget.value)}
          />
        </label>
      </div>
      {known && !hkl && (
        <p class="status" data-state="error">
          The planes must be three whole numbers, like 1 1 1.
        </p>
      )}
      {!wlValid && (
        <p class="status" data-state="error">
          The wavelength must be a number above zero.
        </p>
      )}
      {error && (
        <p class="status" data-state="error">
          {error}
        </p>
      )}
      {found && !plot && (
        <p class="hint" data-testid="no-bragg">
          {`No Bragg diffraction by these planes above ${(2 * found.d).toFixed(3)} Å (2d).`}
        </p>
      )}
      {(plot || !found) && !error && (
        <PlotView spec={plot} testid="rocking-plot" />
      )}
    </section>
  );
}
