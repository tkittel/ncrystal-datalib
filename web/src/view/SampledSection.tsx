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

import { useEffect, useMemo, useState } from 'preact/hooks';
import type { Engine } from '../engine/api';
import { defaultEnergies, type KernelColours } from '../model/kernelplot';
import { quoted } from '../model/materials';
import { formatNumber } from '../model/matinfo';
import {
  type ElasticShown,
  type KernelAxes,
  type Sampled,
  sampledGrid,
  sampledPlot,
  sampledSpectra,
} from '../model/sampled';
import { isOriented } from './crosssections';
import { alphaBeta, ColourChoice } from './KernelSection';
import { OrientedNote } from './OrientedNote';
import { PlotView } from './PlotView';
import { useEngineCall } from './useengine';

interface Props {
  engine: Engine;
  cfg: string;
}

// Single scatterings sampled with the physics in use (also that of plugins),
// of neutrons of one energy.
export function SampledSection({ engine, cfg }: Props) {
  // (of the material, for the units of alpha and beta: undefined until
  // known, null if not known)
  const material = useEngineCall(
    (signal) =>
      engine
        .materialInfo(cfg, { maxPlanes: 0 }, signal)
        .then((info) => info.temperature),
    [engine, cfg],
    true,
  );
  const materialTemperature = material.error ? null : material.value;
  const temperature = materialTemperature ?? 293.15;
  // (alpha and beta need a single temperature, which a material whose
  // phases are at different temperatures does not have)
  const [axesKind, setAxesKind] = useState<KernelAxes['kind']>('qomega');
  const axes = useMemo<KernelAxes>(
    () =>
      axesKind === 'alphabeta' && materialTemperature != null
        ? { kind: 'alphabeta', temperature: materialTemperature }
        : { kind: 'qomega' },
    [axesKind, materialTemperature],
  );
  const ab = axes.kind === 'alphabeta';
  // (a thermal energy, as for the kernels)
  const energyAtFirst = String(defaultEnergies(temperature)[1]);
  const [energyText, setEnergyText] = useState(energyAtFirst);
  useEffect(() => setEnergyText(energyAtFirst), [energyAtFirst]);
  const [colours, setColours] = useState<KernelColours>('log3');
  const [elastic, setElastic] = useState<ElasticShown>('none');
  // (the number of scatterings sampled, as a power of ten)
  const [nexp, setNexp] = useState(5);
  // (sampling starts once the typing pauses, as it cannot be stopped once
  // started; an energy which is not valid keeps the last valid one, so that
  // its plots stay, and the page with them)
  const [settledText, setSettledText] = useState(energyText);
  useEffect(() => {
    const t = setTimeout(() => setSettledText(energyText), 600);
    return () => clearTimeout(t);
  }, [energyText]);
  const typed = Number(settledText);
  const valid = Number.isFinite(typed) && typed > 0;
  const [energy, setEnergy] = useState(Number(energyAtFirst));
  useEffect(() => {
    if (valid) setEnergy(typed);
  }, [valid, typed]);
  const n = 10 ** nexp;
  // (elastic scatterings are left out afterwards, so that the material is
  // the same as elsewhere, which plugins can be slow to set up)
  const key = `${cfg} ${energy} ${n}`;
  const { value: found, error } = useEngineCall(
    materialTemperature !== undefined &&
      ((signal) => {
        const ekin = energy / 1000;
        return Promise.all([
          engine.crossSections(cfg, Float64Array.of(ekin), signal),
          engine.sampleScatterings(cfg, ekin, n, signal),
        ]).then(
          ([xs, found]): Sampled => ({
            energy,
            ekin,
            xs: xs.scatter[0] ?? 0,
            ...found,
          }),
          async (e) => {
            if (await isOriented(engine, cfg, signal))
              return 'oriented' as const;
            throw e;
          },
        );
      }),
    [engine, key],
  );
  const s = found === 'oriented' ? undefined : found;
  const title = `${s?.energy} meV neutrons in ${quoted(cfg)}`;
  const kernel = useMemo(
    () =>
      s && {
        ...sampledPlot(s, axes, elastic, title, colours),
        // (other elastic scatterings or colours keep the zoom)
        keepZoom: `${key} ${axes.kind}`,
      },
    [s, axes, elastic, title, colours, key],
  );
  const spectra = useMemo(
    () => s && sampledSpectra(s, elastic !== 'none'),
    [s, elastic],
  );
  return (
    <section class="kernel sampled" data-testid="sampled">
      <h2>Single scatterings</h2>
      <p class="hint">
        {power(nexp)} scatterings of neutrons of one energy, sampled with the
        physics in use. Their density gives σS, per atom.{ab && ` ${alphaBeta}`}
      </p>
      <div class="options">
        <label>
          Neutron energy (meV){' '}
          <input
            spellcheck={false}
            value={energyText}
            onInput={(ev) => setEnergyText(ev.currentTarget.value)}
          />
        </label>
        <label>
          Axes{' '}
          <select
            value={axes.kind}
            onChange={(ev) =>
              setAxesKind(ev.currentTarget.value as KernelAxes['kind'])
            }
          >
            <option value="qomega">S(q,ω)</option>
            <option value="alphabeta" disabled={materialTemperature === null}>
              S(α,β)
            </option>
          </select>
        </label>
        <label>
          Elastic scattering{' '}
          <select
            value={elastic}
            onChange={(ev) =>
              setElastic(ev.currentTarget.value as ElasticShown)
            }
          >
            <option value="none">left out</option>
            <option value="shown">shown</option>
            <option value="smeared">smeared (for visibility)</option>
          </select>
        </label>
        <label>
          Scatterings sampled{' '}
          <select
            value={nexp}
            onChange={(ev) => setNexp(Number(ev.currentTarget.value))}
          >
            {[5, 6, 7].map((e) => (
              <option key={e} value={e}>
                {power(e)}
              </option>
            ))}
          </select>
        </label>
        <ColourChoice value={colours} onChange={setColours} />
      </div>
      {materialTemperature === null && (
        <p class="hint" data-testid="no-alphabeta">
          No S(α,β): the material has no single temperature.
        </p>
      )}
      {!valid && (
        <p class="status" data-state="error">
          The energy must be a number above zero.
        </p>
      )}
      {error && <p class="status" data-state="error">{`Error: ${error}`}</p>}
      {found === 'oriented' && <OrientedNote />}
      {!error && found !== 'oriented' && (
        <>
          <PlotView spec={kernel} testid="sampled-kernel" />
          {kernel && (
            <p class="hint" data-testid="sampled-grid">
              Grid of {sampledGrid[0]} by {sampledGrid[1]} cells over the part
              shown, with sparse cells averaged with their neighbours.
              {ab && ` At ${formatNumber(axes.temperature, 6)} K.`}
            </p>
          )}
          <div class="spectra">
            <PlotView spec={spectra?.energy} testid="sampled-energy" />
            <PlotView spec={spectra?.angle} testid="sampled-angle" />
          </div>
        </>
      )}
    </section>
  );
}

// 10 to the power e, as written (e.g. "10⁶").
function power(e: number): string {
  const sup = '⁰¹²³⁴⁵⁶⁷⁸⁹';
  return `10${[...String(e)].map((d) => sup[Number(d)]).join('')}`;
}
