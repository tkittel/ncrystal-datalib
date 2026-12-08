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
import logoLight from '../assets/ncrystal-logo-compact.svg';
import logoDark from '../assets/ncrystal-logo-compact-dark.svg';
import { loadValidationIndex } from '../data/validation';
import type {
  BuildInfo,
  CrossSections,
  Engine,
  MaterialEntry,
  StoppableEngine,
} from '../engine/api';
import { libraryCfg, libraryName } from '../model/materials';
import { type Phase, splitPhases } from '../model/phases';
import { pluginsOfCfg, usablePlugins } from '../model/plugins';
import {
  componentCfg,
  type ScatterComponent,
  scatterComponents,
  xsEnergyGrid,
} from '../model/xsplot';
import { CfgParams } from './CfgParams';
import { Composer } from './Composer';
import { CopyButton } from './CopyButton';
import { InfoSection } from './InfoSection';
import { MaterialList } from './MaterialList';
import { MiniMCSection } from './MiniMCSection';
import { BuildContext } from './NcmatFormat';
import { OverviewSection } from './OverviewSection';
import { PhasesPanel } from './PhasesPanel';
import { Plugins } from './Plugins';
import { setThemeChoice, type ThemeChoice, useTheme } from './theme';
import { UserFiles } from './UserFiles';
import {
  defaultView,
  readUrl,
  sameList,
  type View,
  writeUrl,
} from './urlstate';
import { useUserFiles } from './userfiles';
import { ValidationSection } from './ValidationSection';
import { Welcome } from './Welcome';
import { type XsOptions, XsSection } from './XsSection';

const ekinGrid = xsEnergyGrid();

// What the side of the page offers for choosing a material.
const tabs = [
  { tab: 'library', label: 'Data library' },
  { tab: 'compose', label: 'Compose' },
  { tab: 'files', label: 'Own files' },
  { tab: 'plugins', label: 'Plugins' },
] as const;
type Tab = (typeof tabs)[number]['tab'];

const mainViews: { view: View; label: string }[] = [
  { view: 'overview', label: 'Overview' },
  { view: 'xs', label: 'Cross sections' },
  { view: 'validation', label: 'Validation' },
  { view: 'info', label: 'Information' },
  { view: 'sim', label: 'Simulation' },
];

// Results for a cfg-string.
interface Shown {
  // What it was calculated for (the cfg-string and dataVersion):
  key: string;
  cfg: string;
  xs: CrossSections;
}

interface Props {
  engine: Engine;
  // Makes another engine, for calculations which should not hold up others.
  createEngine: () => StoppableEngine;
}

// Phases are kept in the page address as "fraction*cfg":
const phaseUrl = (p: Phase) => `${p.fraction}*${p.cfg}`;
function urlPhase(text: string): Phase {
  const star = text.indexOf('*');
  if (star < 0) return { fraction: '', cfg: text };
  return { fraction: text.slice(0, star), cfg: text.slice(star + 1) };
}

export function App({ engine, createEngine }: Props) {
  const [info, setInfo] = useState<BuildInfo>();
  const [materials, setMaterials] = useState<MaterialEntry[]>([]);
  const [validated, setValidated] = useState(new Set<string>());
  // (none at first: the page then shows how to use it)
  const [cfg, setCfg] = useState<string | undefined>(() => readUrl().cfg);
  const [view, setView] = useState<View>(() => readUrl().view);
  const [kept, setKept] = useState(() => readUrl().kept);
  const [plugins, setPlugins] = useState(() => readUrl().plugins);
  const [phases, setPhases] = useState(() => readUrl().phases.map(urlPhase));
  const [phasesByMass, setPhasesByMass] = useState(
    () => readUrl().phasesByMass,
  );
  const [draft, setDraft] = useState(cfg ?? '');
  const [xsOptions, setXsOptions] = useState<XsOptions>({
    xvar: 'wavelength',
    quantity: 'scatter',
  });
  const [tab, setTab] = useState<Tab>('library');
  // Whether the parameters of the cfg-string are shown at first:
  const [paramsOpen, setParamsOpen] = useState(false);
  // Whether the plugins in use changed since the cfg-string did, which
  // calculates the material shown anew:
  const [pluginsChanged, setPluginsChanged] = useState(false);
  // The latest results stay shown while new ones are calculated:
  const [shown, setShown] = useState<Shown>();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string>();
  const { theme, choice } = useTheme();
  // Results are calculated again when the user's own data files change,
  // as a file can take the place of one with the same name:
  // ... and when the plugins in use change, which can add both physics
  // and data files:
  const { version: filesVersion } = useUserFiles();
  const pluginsUsed = plugins.join(' ');
  const dataVersion = `${filesVersion} ${pluginsUsed}`;

  // (This comes before all else which is asked of the engine here. What
  // the views inside have asked already is asked again by the engine.)
  useEffect(() => {
    const names = pluginsUsed ? pluginsUsed.split(' ') : [];
    engine.usePlugins(names);
    engine.listMaterials().then(setMaterials);
  }, [engine, pluginsUsed]);

  useEffect(() => {
    engine.buildInfo().then(setInfo);
    loadValidationIndex().then((names) => setValidated(new Set(names)));
    const onHashChange = () => {
      const url = readUrl();
      setCfg(url.cfg);
      setView(url.view);
      setKept((now) => (sameList(now, url.kept) ? now : url.kept));
      setPlugins((now) => (sameList(now, url.plugins) ? now : url.plugins));
      setPhases((now) =>
        sameList(now.map(phaseUrl), url.phases)
          ? now
          : url.phases.map(urlPhase),
      );
      setPhasesByMass(url.phasesByMass);
    };
    addEventListener('hashchange', onHashChange);
    return () => removeEventListener('hashchange', onHashChange);
  }, [engine]);

  useEffect(() => setPluginsChanged(false), [cfg]);

  useEffect(() => setDraft(cfg ?? ''), [cfg]);

  const state = busy ? 'busy' : error ? 'error' : 'done';
  // (the data files of plugins are listed with the plugins instead)
  const libraryMaterials = useMemo(
    () => materials.filter((m) => !m.plugin),
    [materials],
  );
  // The data file of the cfg-string (if it is not a more complex one), by
  // its name in the library:
  const material = cfg ? libraryName(cfg) : '';
  // The views on offer, of which the first is shown if the one asked for
  // is not among them:
  const hasValidation = validated.has(material);
  const offered = mainViews.filter(
    (v) => v.view !== 'validation' || hasValidation,
  );
  const current = offered.some((v) => v.view === view) ? view : defaultView;

  // Cross sections, for the views which show them. Plugins can take long to
  // set up a material, and the engine does one thing at a time, so the
  // other views do not wait for them, and the parts of the scattering come
  // after the total (each part is a material of its own to NCrystal).
  // The plugins whose data the cfg-string uses, and those of them which are
  // not in use: then nothing can be shown but that.
  const cfgPlugins = cfg ? pluginsOfCfg(cfg) : [];
  const missing = cfgPlugins.filter((p) => !plugins.includes(p));
  const active = missing.length ? undefined : cfg;

  const needXs = current === 'overview' || current === 'xs';
  const xsKey = `${active} ${dataVersion}`;
  const shownKey = useRef('');
  useEffect(() => {
    if (!active || !needXs) {
      if (!active) setShown(undefined);
      setError(undefined);
      setBusy(false);
      return;
    }
    if (shownKey.current === xsKey) return;
    const abort = new AbortController();
    setBusy(true);
    engine.crossSections(active, ekinGrid, abort.signal).then(
      (xs) => {
        if (abort.signal.aborted) return;
        shownKey.current = xsKey;
        setShown({ key: xsKey, cfg: active, xs });
        setError(undefined);
        setBusy(false);
      },
      (e: Error) => {
        if (abort.signal.aborted) return;
        setShown(undefined);
        setError(e.message);
        setBusy(false);
      },
    );
    return () => abort.abort();
  }, [engine, active, xsKey, needXs]);

  const [parts, setParts] = useState<{
    key: string;
    list: ScatterComponent[];
  }>();
  const partsKey = useRef('');
  const shownCfg = shown?.key === xsKey ? shown.cfg : undefined;
  useEffect(() => {
    if (!shownCfg || !needXs || partsKey.current === xsKey) return;
    const abort = new AbortController();
    (async () => {
      const list: ScatterComponent[] = [];
      for (const { comp, label } of scatterComponents) {
        const c = componentCfg(shownCfg, comp);
        const xs = await engine.crossSections(c, ekinGrid, abort.signal);
        list.push({ label, scatter: xs.scatter });
        if (!abort.signal.aborted) setParts({ key: xsKey, list: [...list] });
      }
      partsKey.current = xsKey;
    })().catch(() => {});
    return () => abort.abort();
  }, [engine, shownCfg, xsKey, needXs]);
  const components = parts?.key === xsKey ? parts.list : [];
  // The cfg-string for the views, unless it is known to be bad, and its
  // cross sections once known:
  const usable = active && !error ? active : undefined;
  const xs = shown?.key === xsKey ? shown.xs : undefined;

  useEffect(
    () =>
      writeUrl(cfg, view, kept, plugins, phases.map(phaseUrl), phasesByMass),
    [cfg, view, kept, plugins, phases, phasesByMass],
  );
  const draftPhases = splitPhases(draft);

  return (
    <BuildContext.Provider value={info}>
      <header>
        <h1>
          <a
            href="./"
            title="Back to the start"
            onClick={(ev) => {
              ev.preventDefault();
              setCfg(undefined);
              setView(defaultView);
            }}
          >
            <img src={theme === 'dark' ? logoDark : logoLight} alt="NCrystal" />{' '}
            data library
          </a>
        </h1>
        <p data-testid="buildinfo">
          Early preview
          {__SITE_COMMIT__ && (
            <>
              , version{' '}
              {__SITE_REPO__ ? (
                <a
                  href={`${__SITE_REPO__}/commit/${__SITE_COMMIT__}`}
                  data-testid="site-commit"
                >
                  {__SITE_COMMIT__.slice(0, 7)}
                </a>
              ) : (
                <span data-testid="site-commit">
                  {__SITE_COMMIT__.slice(0, 7)}
                </span>
              )}
            </>
          )}
          .{info && ` NCrystal ${info.version}`}
          {info?.commit && ` (${info.commit.slice(0, 8)})`}
          {info?.patches.length ? ', with changes not yet in NCrystal' : ''}
        </p>
        <select
          aria-label="Colours of the page"
          value={choice}
          onChange={(ev) =>
            setThemeChoice(ev.currentTarget.value as ThemeChoice)
          }
        >
          <option value="system">Colours of the system</option>
          <option value="light">Light</option>
          <option value="dark">Dark</option>
        </select>
      </header>
      <aside class="sidebar">
        <div class="tabs" role="tablist">
          {tabs.map((t) => (
            <button
              key={t.tab}
              type="button"
              role="tab"
              aria-selected={tab === t.tab}
              onClick={() => setTab(t.tab)}
            >
              {t.label}
            </button>
          ))}
        </div>
        {tab === 'library' ? (
          <MaterialList
            materials={libraryMaterials}
            selected={material}
            validated={validated}
            onSelect={(name) => setCfg(libraryCfg(name))}
            onCompose={() => setTab('compose')}
          />
        ) : tab === 'compose' ? (
          <Composer engine={engine} onSelect={setCfg} />
        ) : tab === 'files' ? (
          <UserFiles engine={engine} selected={material} onSelect={setCfg} />
        ) : (
          <Plugins
            plugins={info?.plugins}
            used={plugins}
            onUse={(names) => {
              setPlugins(names);
              setPluginsChanged(true);
            }}
            cfg={cfg}
            onSelect={setCfg}
          />
        )}
      </aside>
      <main>
        <form
          class="cfg"
          onSubmit={(ev) => {
            ev.preventDefault();
            setCfg(draft.trim() || undefined);
          }}
        >
          <label for="cfg">cfg-string</label>
          <input
            id="cfg"
            data-testid="cfg-input"
            spellcheck={false}
            autocomplete="off"
            value={draft}
            placeholder="choose a material, or type e.g. Al_sg225.ncmat;temp=200K"
            onInput={(ev) => setDraft(ev.currentTarget.value)}
          />
          <button type="submit">Show</button>
          <CopyButton text={draft} />
          {draftPhases ? (
            <button
              type="button"
              onClick={() => {
                setPhases(draftPhases);
                setPhasesByMass(false);
              }}
            >
              Edit the phases
            </button>
          ) : (
            <button
              type="button"
              title="Add the cfg-string to a material of several phases"
              disabled={!draft.trim()}
              onClick={() =>
                setPhases([...phases, { cfg: draft.trim(), fraction: '0' }])
              }
            >
              Add as a phase
            </button>
          )}
        </form>
        {phases.length > 0 && (
          <PhasesPanel
            engine={engine}
            phases={phases}
            onPhases={setPhases}
            byMass={phasesByMass}
            onByMass={setPhasesByMass}
            onShow={setCfg}
          />
        )}
        {!cfg && (
          <Welcome
            version={info?.version}
            onSelect={setCfg}
            onGo={(go) => {
              if ('tab' in go) {
                setTab(go.tab);
                if (go.tab === 'library')
                  document
                    .querySelector<HTMLInputElement>('nav.materials input')
                    ?.focus();
                return;
              }
              setView(go.view ?? defaultView);
              setParamsOpen(go.params ?? false);
              setCfg(go.cfg);
            }}
          />
        )}
        {cfg && missing.length > 0 && (
          <MissingPlugins
            missing={missing}
            available={(info?.plugins ?? [])
              .filter((p) => !p.problem)
              .map((p) => p.name)}
            onEnable={(names) =>
              setPlugins(
                usablePlugins(info?.plugins ?? [], [...plugins, ...names]),
              )
            }
          />
        )}
        {active && (
          <CfgParams
            engine={engine}
            cfg={active}
            onChange={setCfg}
            open={paramsOpen}
          />
        )}
        {active && (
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
        )}
        {active && cfgPlugins.length > 0 && (
          <p class="warning" data-testid="plugin-warning">
            <strong>Warning:</strong> this material needs the plugin
            {cfgPlugins.length > 1 ? 's ' : ' '}
            {cfgPlugins.join(', ')}, which{' '}
            {cfgPlugins.length > 1 ? 'are' : 'is'} not part of NCrystal itself.
          </p>
        )}
        {active && pluginsChanged && (
          <p class="notice" data-testid="plugins-changed">
            The plugins in use have changed, so the material below was
            calculated again (plugins can change the physics of any material).
            It is still the material of the cfg-string above. To see the data
            files of a plugin, choose them under the plugin in the Plugins tab.
          </p>
        )}
        <p class="status" data-testid="status" data-state={state}>
          {state === 'error' && `Error: ${error}`}
        </p>
        {usable && current === 'overview' && (
          <OverviewSection
            key={dataVersion}
            engine={engine}
            cfg={usable}
            xs={xs}
            components={components}
            complete={components.length === scatterComponents.length}
            xvar={xsOptions.xvar}
            onXVar={(xvar) => setXsOptions({ ...xsOptions, xvar })}
          />
        )}
        {usable && current === 'xs' && (
          <XsSection
            key={dataVersion}
            engine={engine}
            ekin={ekinGrid}
            cfg={usable}
            xs={xs}
            components={components}
            complete={components.length === scatterComponents.length}
            kept={kept}
            onKept={setKept}
            onSelect={setCfg}
            options={xsOptions}
            onOptions={setXsOptions}
          />
        )}
        {/* Kept when not shown, so that its results stay: */}
        {usable && (
          <div hidden={current !== 'sim'}>
            <MiniMCSection cfg={usable} createEngine={createEngine} />
          </div>
        )}
        {usable && current === 'validation' && (
          <ValidationSection
            key={dataVersion}
            engine={engine}
            material={material}
            cfg={usable}
          />
        )}
        {usable && current === 'info' && (
          <InfoSection
            key={dataVersion}
            engine={engine}
            cfg={usable}
            entry={materials.find((m) => m.name === libraryName(usable))}
          />
        )}
      </main>
    </BuildContext.Provider>
  );
}

// What is shown for a cfg-string with data of plugins which are not in use
// (which can be all there is to tell, as NCrystal would only fail).
function MissingPlugins(props: {
  missing: string[];
  // The plugins which can be used on this site.
  available: string[];
  // Called with the plugins to put to use.
  onEnable: (names: string[]) => void;
}) {
  const { missing, available } = props;
  const unavailable = missing.filter((p) => !available.includes(p));
  const plural = missing.length > 1;
  const enable = missing.filter((p) => available.includes(p));
  return (
    <div class="warning" data-testid="missing-plugins">
      <p>
        This cfg-string uses data of the plugin{plural ? 's' : ''}{' '}
        <strong>{missing.join(', ')}</strong>, which {plural ? 'are' : 'is'} not
        in use.{' '}
        {unavailable.length > 0 &&
          `This site can not use ${unavailable.join(', ')}.`}
      </p>
      {enable.length > 0 && (
        <button
          type="button"
          class="enable"
          onClick={() => props.onEnable(enable)}
        >
          Enable {enable.join(', ')}
        </button>
      )}
    </div>
  );
}
