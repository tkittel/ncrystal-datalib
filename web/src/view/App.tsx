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
import { loadValidationIndex } from '../data/validation';
import type {
  BuildInfo,
  CrossSections,
  Engine,
  MaterialEntry,
  StoppableEngine,
} from '../engine/api';
import {
  componentCfg,
  type ScatterComponent,
  scatterComponents,
  type XVar,
  xsEnergyGrid,
  xsPlot,
} from '../model/xsplot';
import { CfgParams } from './CfgParams';
import { Composer } from './Composer';
import { InfoSection } from './InfoSection';
import { MaterialList } from './MaterialList';
import { MiniMCSection } from './MiniMCSection';
import { PlotView } from './PlotView';
import { readUrl, type View, writeUrl } from './urlstate';
import { ValidationSection } from './ValidationSection';

const defaultCfg = 'Al_sg225.ncmat';
const ekinGrid = xsEnergyGrid();

const mainViews: { view: View; label: string }[] = [
  { view: 'xs', label: 'Cross sections' },
  { view: 'sim', label: 'Simulation' },
  { view: 'validation', label: 'Validation' },
  { view: 'info', label: 'Information' },
];

// Results for a cfg-string.
interface Shown {
  cfg: string;
  xs: CrossSections;
  components: ScatterComponent[];
  dump: string;
}

interface Props {
  engine: Engine;
  // Makes another engine, for calculations which should not hold up others.
  createEngine: () => StoppableEngine;
}

export function App({ engine, createEngine }: Props) {
  const [info, setInfo] = useState<BuildInfo>();
  const [materials, setMaterials] = useState<MaterialEntry[]>([]);
  const [validated, setValidated] = useState(new Set<string>());
  const [cfg, setCfg] = useState(() => readUrl().cfg ?? defaultCfg);
  const [view, setView] = useState<View>(() => readUrl().view);
  const [draft, setDraft] = useState(cfg);
  const [xvar, setXvar] = useState<XVar>('wavelength');
  const [tab, setTab] = useState<'library' | 'compose'>('library');
  // The latest results stay shown while new ones are calculated:
  const [shown, setShown] = useState<Shown>();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string>();

  useEffect(() => {
    engine.buildInfo().then(setInfo);
    engine.listMaterials().then(setMaterials);
    loadValidationIndex().then((names) => setValidated(new Set(names)));
    const onHashChange = () => {
      setCfg(readUrl().cfg ?? defaultCfg);
      setView(readUrl().view);
    };
    addEventListener('hashchange', onHashChange);
    return () => removeEventListener('hashchange', onHashChange);
  }, [engine]);

  useEffect(() => {
    const abort = new AbortController();
    setDraft(cfg);
    setBusy(true);
    // The parts of the scattering cost little once the total is known:
    const components = scatterComponents.map(async ({ comp, label }) => {
      const c = componentCfg(cfg, comp);
      const xs = await engine.crossSections(c, ekinGrid, abort.signal);
      return { label, scatter: xs.scatter };
    });
    Promise.all([
      engine.crossSections(cfg, ekinGrid, abort.signal),
      engine.dump(cfg, abort.signal),
      Promise.all(components),
    ])
      .then(
        ([xs, dump, components]) => ({
          shown: { cfg, xs, components, dump },
          error: undefined,
        }),
        (e: Error) => ({ shown: undefined, error: e.message }),
      )
      .then((res) => {
        if (abort.signal.aborted) return;
        setShown(res.shown);
        setError(res.error);
        setBusy(false);
      });
    return () => abort.abort();
  }, [engine, cfg]);

  const plot = useMemo(
    () => shown && xsPlot(shown.xs, xvar, shown.cfg, shown.components),
    [shown, xvar],
  );
  const state = busy ? 'busy' : error ? 'error' : 'done';
  // The data file of the cfg-string (if it is not a more complex one):
  const material = cfg.split(';')[0]?.trim();
  // The views on offer, of which the first is shown if the one asked for
  // is not among them:
  const hasValidation = material !== undefined && validated.has(material);
  const offered = mainViews.filter(
    (v) => v.view !== 'validation' || hasValidation,
  );
  const current = offered.some((v) => v.view === view) ? view : 'xs';

  useEffect(() => writeUrl(cfg, view), [cfg, view]);

  return (
    <>
      <header>
        <h1>NCrystal data library</h1>
        <p data-testid="buildinfo">
          Early preview.
          {info && ` NCrystal ${info.version}`}
          {info?.commit && ` (${info.commit.slice(0, 8)})`}
          {info?.patches.length ? ', with changes not yet in NCrystal' : ''}
        </p>
      </header>
      <aside class="sidebar">
        <div class="tabs" role="tablist">
          {(['library', 'compose'] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
            >
              {t === 'library' ? 'Data library' : 'Compose'}
            </button>
          ))}
        </div>
        {tab === 'library' ? (
          <MaterialList
            materials={materials}
            selected={material}
            validated={validated}
            onSelect={setCfg}
          />
        ) : (
          <Composer onSelect={setCfg} />
        )}
      </aside>
      <main>
        <form
          class="cfg"
          onSubmit={(ev) => {
            ev.preventDefault();
            setCfg(draft.trim() || defaultCfg);
          }}
        >
          <label for="cfg">cfg-string</label>
          <input
            id="cfg"
            data-testid="cfg-input"
            spellcheck={false}
            autocomplete="off"
            value={draft}
            onInput={(ev) => setDraft(ev.currentTarget.value)}
          />
          <button type="submit">Show</button>
        </form>
        <CfgParams engine={engine} cfg={cfg} onChange={setCfg} />
        <div class="tabs views" role="tablist">
          {offered.map((v) => (
            <button
              key={v.view}
              type="button"
              role="tab"
              aria-selected={current === v.view}
              onClick={() => setView(v.view)}
            >
              {v.label}
            </button>
          ))}
        </div>
        <p class="status" data-testid="status" data-state={state}>
          {state === 'busy' && 'Calculating...'}
          {state === 'error' && `Error: ${error}`}
        </p>
        {current === 'xs' && (
          <>
            <fieldset class="xvar">
              <legend>Plot cross sections against</legend>
              {(['wavelength', 'energy'] as const).map((v) => (
                <label key={v}>
                  <input
                    type="radio"
                    name="xvar"
                    checked={xvar === v}
                    onChange={() => setXvar(v)}
                  />
                  {v}
                </label>
              ))}
            </fieldset>
            {plot && <PlotView spec={plot} testid="xs-plot" />}
          </>
        )}
        {/* Kept when not shown, so that its results stay: */}
        {shown && (
          <div hidden={current !== 'sim'}>
            <MiniMCSection cfg={shown.cfg} createEngine={createEngine} />
          </div>
        )}
        {shown && current === 'validation' && material && (
          <ValidationSection
            engine={engine}
            material={material}
            cfg={shown.cfg}
          />
        )}
        {shown && current === 'info' && (
          <InfoSection
            engine={engine}
            cfg={shown.cfg}
            entry={materials.find(
              (m) => m.name === shown.cfg.split(';')[0]?.trim(),
            )}
            dump={shown.dump}
          />
        )}
      </main>
    </>
  );
}
