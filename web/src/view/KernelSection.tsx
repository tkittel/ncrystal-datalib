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
  type KernelColours,
  kernelColours,
  kernelEntries,
  kernelPlot,
  parseEnergies,
} from '../model/kernelplot';
import { formatNumber } from '../model/matinfo';
import { PlotView } from './PlotView';

// Neutron energies (meV) of which the reach is shown at first.
const defaultEnergies = '1, 25.3, 200, 1000';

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
  const [energyText, setEnergyText] = useState(defaultEnergies);
  const [logAlpha, setLogAlpha] = useState(false);
  const [colours, setColours] = useState<KernelColours>('rank');
  // The kernel, with what it is of:
  const [result, setResult] = useState<{ key: string; kernel: Kernel }>();
  const [error, setError] = useState<string>();
  const entry = entries[Math.min(chosen, entries.length - 1)];
  const index = entry?.index;
  const key = `${index} ${cfg}`;

  useEffect(() => {
    if (index === undefined) return;
    const abort = new AbortController();
    engine.kernel(cfg, index, abort.signal).then(
      (kernel) => {
        if (abort.signal.aborted) return;
        setResult({ key: `${index} ${cfg}`, kernel });
        setError(undefined);
      },
      (e: Error) => abort.signal.aborted || setError(e.message),
    );
    return () => abort.abort();
  }, [engine, cfg, index]);

  const spec = useMemo(() => {
    const atom = index === undefined ? undefined : info.dynamics[index];
    if (!result || !atom || result.key !== key) return undefined;
    return kernelPlot(result.kernel, atom, `${atom.label} in ${cfg}`, {
      energies: parseEnergies(energyText),
      logAlpha,
      colours,
    });
  }, [result, key, info, index, cfg, energyText, logAlpha, colours]);

  if (!entry) return null;
  const { kernel } = result ?? {};
  return (
    <div class="kernel" data-testid="kernel">
      <h3>Scattering kernels</h3>
      <p class="hint">
        The kernel S(α,β) from which NCrystal calculates the inelastic
        scattering on a kind of atom. A neutron going from energy E to E′ at the
        scattering angle θ has β = (E′−E)/kT and α = (E + E′ − 2√(EE′) cos
        θ)/kT. Note that this α is without the mass of the atom, which other
        definitions divide by. Each curve encloses what neutrons of one energy
        can reach, with forward scattering on its low-α side and backward
        scattering on the other. The dashed line shows scattering on a free atom
        at rest. Drag in the plot to look closer.
      </p>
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
      {error && <p class="status" data-state="error">{`Error: ${error}`}</p>}
      {!spec && !error && <p class="status">Calculating...</p>}
      {spec && kernel && (
        <>
          <PlotView spec={spec} testid="kernel-plot" />
          <p class="hint" data-testid="kernel-grid">
            Tabulated at {kernel.alpha.length} values of α and{' '}
            {kernel.beta.length} of β, for {formatNumber(kernel.temperature, 6)}{' '}
            K. Each point of the table is shown in its colour, and those with
            values of zero, or below what the colours cover, are left empty.
          </p>
        </>
      )}
    </div>
  );
}
