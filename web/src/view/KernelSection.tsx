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
} from '../model/kernelplot';
import { dataNames, quoted } from '../model/materials';
import { formatNumber } from '../model/matinfo';
import { customSections } from '../model/ncmat';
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
  const [colours, setColours] = useState<KernelColours>('log10');
  // The result, or why there is none, with what it is of:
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
    if (index === undefined) return;
    const abort = new AbortController();
    const done = (r: { kernel?: Kernel; error?: string }) =>
      abort.signal.aborted || setResult({ key, ...r });
    engine.kernel(cfg, index, abort.signal).then(
      (kernel) => done({ kernel }),
      (e: Error) => done({ error: e.message }),
    );
    return () => abort.abort();
    // (cfg and index are in the key)
  }, [engine, key]);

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

  const spec = useMemo(() => {
    const atom = index === undefined ? undefined : info.dynamics[index];
    if (!result?.kernel || !atom || result.key !== key) return undefined;
    return {
      ...kernelPlot(result.kernel, atom, `${atom.label} in ${quoted(cfg)}`, {
        energies: parseEnergies(energyText),
        logAlpha,
        colours,
        whole,
      }),
      keepZoom: `${key} ${energyText} ${logAlpha} ${whole}`,
    };
  }, [result, key, info, index, cfg, energyText, logAlpha, colours, whole]);

  if (!entry) return null;
  const error = result?.key === key ? result.error : undefined;
  const kernel = result?.key === key ? result.kernel : undefined;
  return (
    <div class="kernel" data-testid="kernel">
      <h3>Scattering kernels</h3>
      <p class="hint">
        S(α,β) describes inelastic scattering on a kind of atom. {alphaBeta}{' '}
        Each curve encloses what neutrons of one energy can reach: forward
        scattering at low α, backward at high α. The dashed line is a free atom
        at rest. Drag in the plot to zoom.
      </p>
      {custom.length > 0 && (
        <p class="notice" data-testid="kernel-custom">
          The data of this material also has data for a plugin (
          {custom.join(', ')}). With it, a plugin can calculate scattering in
          its own way, which the tabulated kernel does not show. The sampled
          scatterings below show what is used.
        </p>
      )}
      <div class="options">
        {entries.length > 1 && (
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
        <ColourChoice value={colours} onChange={setColours} />
      </div>
      <p class="hint">{kernelColours.find((c) => c.id === colours)?.note}</p>
      {error && <p class="status" data-state="error">{`Error: ${error}`}</p>}
      {customError && (
        <p class="status" data-state="error">
          {`Error reading the data file: ${customError}`}
        </p>
      )}
      {!error && <PlotView spec={spec} testid="kernel-plot" />}
      {spec && kernel && (
        <p class="hint" data-testid="kernel-grid">
          Tabulated at {kernel.alpha.length} values of α and{' '}
          {kernel.beta.length} of β, for {formatNumber(kernel.temperature, 6)}{' '}
          K, shown without smoothing. Zeros and values below the lowest colour
          are blank. The colours fit the part shown at first.
        </p>
      )}
    </div>
  );
}

// What alpha and beta are.
export const alphaBeta =
  'A neutron going from energy E to E′ at angle θ has β = (E′−E)/kT and' +
  ' α = (E + E′ − 2√(EE′) cos θ)/kT (this α is not divided by the mass of' +
  ' the atom).';

// A choice of the scale of colours of a kernel.
export function ColourChoice({
  value,
  onChange,
}: {
  value: KernelColours;
  onChange: (c: KernelColours) => void;
}) {
  return (
    <label>
      Colours{' '}
      <select
        value={value}
        onChange={(ev) => onChange(ev.currentTarget.value as KernelColours)}
      >
        {kernelColours.map((c) => (
          <option key={c.id} value={c.id}>
            {c.label}
          </option>
        ))}
      </select>
    </label>
  );
}
