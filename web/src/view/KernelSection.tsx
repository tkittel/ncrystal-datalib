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
import type { Engine, Kernel, MaterialInfo } from '../engine/api';
import {
  defaultEnergies,
  type KernelColours,
  kernelColours,
  kernelEntries,
  kernelPlot,
  parseEnergies,
  type SampledEnergy,
  sampledGrid,
  sampledPlot,
} from '../model/kernelplot';
import { dataNames, quoted } from '../model/materials';
import { formatNumber } from '../model/matinfo';
import { customSections } from '../model/ncmat';
import { pluginsOfCfg } from '../model/plugins';
import { PlotView } from './PlotView';

interface Props {
  engine: Engine;
  // The material (or phase) and its cfg-string.
  cfg: string;
  info: MaterialInfo;
}

// The scattering kernels of a material, one kind of atom at a time.
export function KernelSection({ engine, cfg, info }: Props) {
  const entries = useMemo(() => kernelEntries(info), [info]);
  const [chosen, setChosen] = useState(0);
  // (other materials can have other energies at first)
  const temperature = info.temperature ?? 293.15;
  const energiesAtFirst = defaultEnergies(temperature).join(', ');
  const [energyText, setEnergyText] = useState(energiesAtFirst);
  useEffect(() => setEnergyText(energiesAtFirst), [energiesAtFirst]);
  const [logAlpha, setLogAlpha] = useState(false);
  const [whole, setWhole] = useState(false);
  const [trimmed, setTrimmed] = useState(true);
  const [colours, setColours] = useState<KernelColours>('log10');
  // What is shown: NCrystal's table of a kind of atom, or scatterings
  // sampled with the physics in use (at first for materials of plugins,
  // which can have physics of their own).
  const fromPlugin = pluginsOfCfg(cfg).length > 0;
  const [sampling, setSampling] = useState(fromPlugin);
  useEffect(() => setSampling(fromPlugin), [fromPlugin]);
  // (sampled kernels are noisy, so fewer powers of ten suit them)
  useEffect(() => setColours(sampling ? 'log3' : 'log10'), [sampling]);
  const [elastic, setElastic] = useState(false);
  const [many, setMany] = useState(false);
  // The results, or why there are none, with what they are of:
  const [sampled, setSampled] = useState<{
    key: string;
    samples?: SampledEnergy[];
    error?: string;
  }>();
  const [result, setResult] = useState<{
    key: string;
    kernel?: Kernel;
    error?: string;
  }>();
  // Sections of the data with data for plugins, which can scatter in ways
  // which the kernel does not show:
  const [custom, setCustom] = useState<string[]>([]);
  const [customError, setCustomError] = useState<string>();
  const entry = entries[Math.min(chosen, entries.length - 1)];
  const index = entry?.index;
  const key = `${index} ${cfg}`;

  useEffect(() => {
    if (index === undefined || sampling) return;
    const abort = new AbortController();
    const done = (r: { kernel?: Kernel; error?: string }) =>
      abort.signal.aborted || setResult({ key, ...r });
    engine.kernel(cfg, index, abort.signal).then(
      (kernel) => done({ kernel }),
      (e: Error) => done({ error: e.message }),
    );
    return () => abort.abort();
    // (cfg and index are in the key)
  }, [engine, key, sampling]);

  useEffect(() => {
    const abort = new AbortController();
    setCustom([]);
    setCustomError(undefined);
    // (the standard library has no such sections)
    const names = dataNames(cfg).filter((n) => !n.startsWith('stdlib::'));
    Promise.all(names.map((n) => engine.dataText(n, abort.signal))).then(
      (texts) =>
        abort.signal.aborted || setCustom(texts.flatMap(customSections)),
      (e: Error) => abort.signal.aborted || setCustomError(e.message),
    );
    return () => abort.abort();
  }, [engine, cfg]);

  // (sampling starts once the typing of energies pauses, as it can not be
  // stopped once started)
  const [settledText, setSettledText] = useState(energyText);
  useEffect(() => {
    const t = setTimeout(() => setSettledText(energyText), 600);
    return () => clearTimeout(t);
  }, [energyText]);
  const energies = parseEnergies(settledText);
  const perEnergy = many ? 1e6 : 1e5;
  // (elastic scatterings are left out afterwards, so that the material is
  // the same as elsewhere, which plugins can be slow to set up)
  const sampledKey = `${cfg} ${energies.join()} ${perEnergy}`;
  useEffect(() => {
    if (!sampling) return;
    const abort = new AbortController();
    const { signal } = abort;
    (async () => {
      const samples: SampledEnergy[] = [];
      for (const energy of energies) {
        const ekin = energy / 1000;
        const xs = await engine.crossSections(
          cfg,
          Float64Array.of(ekin),
          signal,
        );
        const s = await engine.sampleScatterings(cfg, ekin, perEnergy, signal);
        samples.push({ energy, xs: xs.scatter[0] ?? 0, ...s });
      }
      return samples;
    })().then(
      (samples) => signal.aborted || setSampled({ key: sampledKey, samples }),
      (e: Error) =>
        signal.aborted || setSampled({ key: sampledKey, error: e.message }),
    );
    return () => abort.abort();
    // (energies and the rest are in the key)
  }, [engine, sampling, sampledKey]);

  const spec = useMemo(() => {
    if (sampling) {
      if (sampled?.key !== sampledKey || !sampled.samples) return undefined;
      return sampledPlot(
        sampled.samples,
        temperature,
        elastic,
        `Sampled scatterings in ${quoted(cfg)}`,
        colours,
      );
    }
    const atom = index === undefined ? undefined : info.dynamics[index];
    if (!result?.kernel || !atom || result.key !== key) return undefined;
    return kernelPlot(result.kernel, atom, `${atom.label} in ${quoted(cfg)}`, {
      energies: parseEnergies(energyText),
      logAlpha,
      colours,
      whole,
      trimmed,
    });
  }, [
    sampling,
    sampled,
    sampledKey,
    elastic,
    result,
    key,
    info,
    index,
    cfg,
    energyText,
    logAlpha,
    colours,
    whole,
    trimmed,
  ]);

  if (!entry) return null;
  const current = sampling
    ? sampled?.key === sampledKey && sampled
    : result?.key === key && result;
  const error = current ? current.error : undefined;
  const kernel = result?.key === key ? result.kernel : undefined;
  return (
    <div class="kernel" data-testid="kernel">
      <h3>Scattering kernels</h3>
      <p class="hint">
        The kernel S(α,β) describes the inelastic scattering on a kind of atom.
        A neutron going from energy E to E′ at the scattering angle θ has β =
        (E′−E)/kT and α = (E + E′ − 2√(EE′) cos θ)/kT. Note that this α is
        without the mass of the atom, which other definitions divide by. Each
        curve encloses what neutrons of one energy can reach, with forward
        scattering on its low-α side and backward scattering on the other.
        {!sampling &&
          ' The dashed line shows scattering on a free atom at rest.'}{' '}
        At first the plot shows what neutrons of the highest energy given can
        reach, which can be much less than the whole table, and only where
        S(α,β) is large enough to have a colour. Drag in the plot to look
        closer.
      </p>
      <div class="options">
        <label>
          Show{' '}
          <select
            value={sampling ? 'sampled' : 'table'}
            onChange={(ev) => setSampling(ev.currentTarget.value === 'sampled')}
            data-testid="kernel-source"
          >
            <option value="table">
              NCrystal's table, for one kind of atom
            </option>
            <option value="sampled">
              Sampled scatterings, with the physics in use
            </option>
          </select>
        </label>
      </div>
      {sampling && (
        <p class="hint">
          NCrystal samples {many ? 'a million' : 'a hundred thousand'}{' '}
          scatterings of neutrons of each energy, with the physics in use,
          including that of plugins. How densely they fall in (α,β) gives
          σS(α,β), with σ the bound scattering cross section, summed over the
          kinds of atoms (barn per atom). Where several energies reach, their
          results are averaged. It is noisy, and coarser than the table.
        </p>
      )}
      {custom.length > 0 && (
        <p class="notice" data-testid="kernel-custom">
          The data of this material also has data for a plugin (
          {custom.join(', ')}). With it, a plugin can calculate scattering in
          its own way, which NCrystal's table (made from the @DYNINFO sections)
          does not show. The sampled scatterings show what is used.
        </p>
      )}
      <div class="options">
        {!sampling && entries.length > 1 && (
          <label>
            Atom{' '}
            <select
              value={entry.index}
              onChange={(ev) =>
                setChosen(
                  entries.findIndex(
                    (e) => e.index === Number(ev.currentTarget.value),
                  ),
                )
              }
            >
              {entries.map((e) => (
                <option key={e.index} value={e.index}>
                  {e.label}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          Neutron energies (meV){' '}
          <input
            spellcheck={false}
            value={energyText}
            onInput={(ev) => setEnergyText(ev.currentTarget.value)}
          />
        </label>
        {sampling && (
          <>
            <label>
              <input
                type="checkbox"
                checked={elastic}
                onChange={(ev) => setElastic(ev.currentTarget.checked)}
              />
              Elastic scattering
            </label>
            <label>
              <input
                type="checkbox"
                checked={many}
                onChange={(ev) => setMany(ev.currentTarget.checked)}
              />
              Ten times more scatterings (slower)
            </label>
          </>
        )}
        {!sampling && (
          <>
            <label>
              <input
                type="checkbox"
                checked={logAlpha}
                onChange={(ev) => setLogAlpha(ev.currentTarget.checked)}
              />
              Logarithmic α axis
            </label>
            <label>
              <input
                type="checkbox"
                checked={whole}
                onChange={(ev) => setWhole(ev.currentTarget.checked)}
              />
              Whole table
            </label>
            <label title="Untick to show the whole range, also where the values are below the lowest colour">
              <input
                type="checkbox"
                checked={trimmed}
                onChange={(ev) => setTrimmed(ev.currentTarget.checked)}
              />
              Only where it has colour
            </label>
          </>
        )}
        <label>
          Colours{' '}
          <select
            value={colours}
            onChange={(ev) =>
              setColours(ev.currentTarget.value as KernelColours)
            }
          >
            {kernelColours.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p class="hint">{kernelColours.find((c) => c.id === colours)?.note}</p>
      {error && <p class="status" data-state="error">{`Error: ${error}`}</p>}
      {customError && (
        <p class="status" data-state="error">
          {`Error reading the data file: ${customError}`}
        </p>
      )}
      {!error && <PlotView spec={spec} testid="kernel-plot" />}
      {spec && sampling && (
        <p class="hint" data-testid="kernel-grid">
          On a grid of {sampledGrid[0]} by {sampledGrid[1]} cells, for{' '}
          {formatNumber(temperature, 6)} K. Cells which no scattering fell in
          are left blank.
        </p>
      )}
      {spec && !sampling && kernel && (
        <p class="hint" data-testid="kernel-grid">
          Tabulated at {kernel.alpha.length} values of α and{' '}
          {kernel.beta.length} of β, for {formatNumber(kernel.temperature, 6)}{' '}
          K. Each point of the table is shown as it is, without smoothing: the
          area nearest to it has its colour. Points with the value zero, or
          below the lowest colour, are left blank. The colours are fitted to the
          part shown at first.
        </p>
      )}
    </div>
  );
}
