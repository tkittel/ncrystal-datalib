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

import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { MiniMCResult, StoppableEngine } from '../engine/api';
import {
  miniMCCommand,
  miniMCPlot,
  miniMCQuantities,
  miniMCSummary,
  type NeutronCount,
  neutronCounts,
  percent,
  quantityLabel,
  scenarioExamples,
  scenarioString,
  withAngstrom,
} from '../model/minimc';
import { CopyButton } from './CopyButton';
import { PlotView } from './PlotView';

interface Props {
  // The cfg-string currently shown on the page.
  cfg: string;
  // Whether the section is shown (it is kept when not, for its result).
  shown: boolean;
  // Simulations can take long, so they run in an engine of their own, which
  // is made when first needed.
  createEngine: () => StoppableEngine;
}

const countLabels: Record<NeutronCount, string> = {
  '1e5': '100 000',
  '1e6': '1 million (slower)',
  '1e7': '10 million (slow)',
};

// Simulation of neutrons sent onto a sample of the material, with NCrystal's
// MiniMC. It runs when first shown for a material, with the scenario chosen
// automatically, and then when asked for. Its result stays until the next
// run.
export function MiniMCSection({ cfg, shown, createEngine }: Props) {
  const [scenario, setScenario] = useState('');
  const [count, setCount] = useState<NeutronCount>('1e5');
  const [quantity, setQuantity] = useState(miniMCQuantities[0]);
  const [logy, setLogy] = useState(true);
  const [result, setResult] = useState<MiniMCResult>();
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string>();
  const engine = useRef<StoppableEngine | undefined>(undefined);

  const stop = () => {
    engine.current?.stop();
    engine.current = undefined;
  };
  const run = () => {
    engine.current ??= createEngine();
    setRunning(true);
    setError(undefined);
    engine.current
      .miniMC(cfg, scenarioString(scenario, count), miniMCQuantities)
      .then(setResult, (e: Error) => {
        if (e.name !== 'AbortError')
          setError(e.message.replace(` ${count} times`, ''));
      })
      .finally(() => setRunning(false));
  };

  // A simulation of another material is of no use, and neither is one for
  // a page which is no longer shown:
  useEffect(() => {
    setResult(undefined);
    setError(undefined);
    return stop;
  }, [cfg]);
  const ranFor = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!shown || ranFor.current === cfg) return;
    ranFor.current = cfg;
    run();
  }, [shown, cfg]);

  const tally =
    result?.tallies.find((t) => t.name === quantity) ?? result?.tallies[0];
  const spec = useMemo(
    () => result && tally && miniMCPlot(result, tally, logy),
    [result, tally, logy],
  );
  const summary = result && miniMCSummary(result);

  return (
    <section class="minimc" data-testid="minimc">
      <h2>Simulated experiment</h2>
      <p class="intro">
        NCrystal's MiniMC sends a beam of neutrons onto a sample of the
        material, and counts the neutrons leaving it. Unlike the cross sections,
        this includes neutrons scattering several times in the sample, and the
        beam weakening on its way through.
      </p>
      <form
        class="scenario"
        onSubmit={(ev) => {
          ev.preventDefault();
          if (!running) run();
        }}
      >
        <label for="scenario">Scenario</label>
        <input
          id="scenario"
          data-testid="scenario-input"
          list="scenario-examples"
          placeholder="chosen automatically"
          spellcheck={false}
          autocomplete="off"
          value={scenario}
          onInput={(ev) => setScenario(ev.currentTarget.value)}
        />
        <datalist id="scenario-examples">
          {scenarioExamples.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
        <label for="neutrons">Neutrons</label>
        <select
          id="neutrons"
          value={count}
          onChange={(ev) => setCount(ev.currentTarget.value as NeutronCount)}
        >
          {neutronCounts.map((c) => (
            <option key={c} value={c}>
              {countLabels[c]}
            </option>
          ))}
        </select>
        {/* The keys keep these apart: if the button clicked to stop became
            the one for running, that click would also start a simulation. */}
        {running ? (
          <button key="stop" type="button" onClick={stop}>
            Stop
          </button>
        ) : (
          <button key="run" type="submit">
            Run simulation
          </button>
        )}
      </form>
      <p class="hint">
        A scenario gives the neutron energy or wavelength, and then the sample:
        its diameter or thickness, and "sphere" or "slab". Examples:{' '}
        {scenarioExamples.map((s, i) => (
          <span key={s}>
            {i > 0 && ', '}
            <code>{s}</code>
          </span>
        ))}
        . Here "pencil" is for a thin beam hitting the centre of the sample
        (otherwise the beam covers the sample), "BT" is the Bragg threshold of
        the material, and "mfp" is the mean free path between scatterings. If
        left empty, an energy of interest for the material is used, on a sphere
        with a diameter of one mean free path.
      </p>
      <p
        class="status"
        data-testid="minimc-status"
        data-state={running ? 'busy' : error ? 'error' : 'done'}
        role={error ? 'alert' : 'status'}
      >
        {running && 'Simulating...'}
        {!running && error && `Error: ${error}`}
      </p>
      {result && (
        <>
          <p data-testid="minimc-summary">
            {withAngstrom(result.energy)} neutrons on a {result.geometry}
            {summary &&
              `: ${percent(summary.unscattered)} left the sample without ` +
                `being scattered, ${percent(summary.scattered)} left it ` +
                `after being scattered, and ${percent(summary.absorbed)} ` +
                'were absorbed'}
            .
          </p>
          <div class="plotchoice">
            <label for="quantity">Show</label>
            <select
              id="quantity"
              value={tally?.name}
              onChange={(ev) => setQuantity(ev.currentTarget.value)}
            >
              {result.tallies.map((t) => (
                <option key={t.name} value={t.name}>
                  {quantityLabel(t)}
                </option>
              ))}
            </select>
            <label>
              <input
                type="checkbox"
                checked={logy}
                onChange={(ev) => setLogy(ev.currentTarget.checked)}
              />
              logarithmic scale
            </label>
          </div>
          {spec && <PlotView spec={spec} testid="minimc-plot" />}
          {tally && (
            <div class="command">
              <p class="hint">
                The same simulation on your own computer, with NCrystal:
              </p>
              <code data-testid="minimc-command">
                {miniMCCommand(result, tally)}
              </code>
              <CopyButton text={miniMCCommand(result, tally)} what="command" />
            </div>
          )}
        </>
      )}
    </section>
  );
}
