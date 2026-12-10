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
  type Sampled,
  sampledGrid,
  sampledPlot,
  sampledSpectra,
} from '../model/sampled';
import { alphaBeta, ColourChoice } from './KernelSection';
import { PlotView } from './PlotView';

interface Props {
  engine: Engine;
  cfg: string;
}

// Single scatterings sampled with the physics in use (also that of plugins),
// of neutrons of one energy.
export function SampledSection({ engine, cfg }: Props) {
  // (of the material, for the units of alpha and beta)
  const [materialTemperature, setTemperature] = useState<number | null>();
  useEffect(() => {
    const abort = new AbortController();
    engine.materialInfo(cfg, { maxPlanes: 0 }, abort.signal).then(
      (info) => setTemperature(info.temperature),
      () => setTemperature(null),
    );
    return () => abort.abort();
  }, [engine, cfg]);
  const temperature = materialTemperature ?? 293.15;
  // (a thermal energy, as for the kernels)
  const energyAtFirst = String(defaultEnergies(temperature)[1]);
  const [energyText, setEnergyText] = useState(energyAtFirst);
  useEffect(() => setEnergyText(energyAtFirst), [energyAtFirst]);
  const [colours, setColours] = useState<KernelColours>('log3');
  const [elastic, setElastic] = useState<ElasticShown>('none');
  // (the number of scatterings sampled, as a power of ten)
  const [nexp, setNexp] = useState(5);
  const [sampled, setSampled] = useState<{
    key: string;
    sampled?: Sampled;
    error?: string;
  }>();

  // (sampling starts once the typing pauses, as it can not be stopped once
  // started)
  const [settledText, setSettledText] = useState(energyText);
  useEffect(() => {
    const t = setTimeout(() => setSettledText(energyText), 600);
    return () => clearTimeout(t);
  }, [energyText]);
  const energy = Number(settledText);
  const valid = Number.isFinite(energy) && energy > 0;
  const n = 10 ** nexp;
  // (elastic scatterings are left out afterwards, so that the material is
  // the same as elsewhere, which plugins can be slow to set up)
  const key = `${cfg} ${energy} ${n}`;
  useEffect(() => {
    if (!valid || materialTemperature === undefined) return;
    const abort = new AbortController();
    const { signal } = abort;
    const ekin = energy / 1000;
    Promise.all([
      engine.crossSections(cfg, Float64Array.of(ekin), signal),
      engine.sampleScatterings(cfg, ekin, n, signal),
    ]).then(
      ([xs, s]) =>
        signal.aborted ||
        setSampled({
          key,
          sampled: { energy, ekin, xs: xs.scatter[0] ?? 0, ...s },
        }),
      (e: Error) => signal.aborted || setSampled({ key, error: e.message }),
    );
    return () => abort.abort();
    // (the energy and the rest are in the key)
  }, [engine, key, valid, materialTemperature === undefined]);

  const current = sampled?.key === key ? sampled : undefined;
  const s = current?.sampled;
  const title = `${s?.energy} meV neutrons in ${quoted(cfg)}`;
  const kernel = useMemo(
    () =>
      s && {
        ...sampledPlot(s, temperature, elastic, title, colours),
        // (other elastic scatterings or colours keep the zoom)
        keepZoom: key,
      },
    [s, temperature, elastic, title, colours, key],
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
        physics in use. Their density in (α,β) gives σS(α,β), per atom.{' '}
        {alphaBeta}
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
      {!valid && (
        <p class="status" data-state="error">
          The energy must be a number above zero.
        </p>
      )}
      {current?.error && (
        <p class="status" data-state="error">{`Error: ${current.error}`}</p>
      )}
      {valid && !current?.error && (
        <>
          <PlotView spec={kernel} testid="sampled-kernel" />
          {kernel && (
            <p class="hint" data-testid="sampled-grid">
              Grid of {sampledGrid[0]} by {sampledGrid[1]} cells over the part
              shown, with sparse cells averaged with their neighbours. At{' '}
              {formatNumber(temperature, 6)} K.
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
