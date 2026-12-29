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
import { fileExtensions } from '../data/fileextensions';
import { type DataFileSummary, loadValidationIndex } from '../data/validation';
import type {
  BuildInfo,
  DecodedCfg,
  Engine,
  MaterialEntry,
  StoppableEngine,
} from '../engine/api';
import { libraryCfg, libraryName } from '../model/materials';
import { hasDynamics, structureSummary } from '../model/matinfo';
import { pluginEntries, pluginsOfCfg, usablePlugins } from '../model/plugins';
import { noAxisChoices } from '../model/xsplot';
import { About } from './About';
import { BuildContext } from './buildcontext';
import { CfgForm } from './CfgForm';
import { CfgParams } from './CfgParams';
import { type ComposeKind, Composer } from './Composer';
import { useCrossSections } from './crosssections';
import { Header } from './Header';
import { type InfoPart, InfoSection } from './InfoSection';
import { MaterialList } from './MaterialList';
import { MaterialSummary } from './MaterialSummary';
import { MiniMCSection } from './MiniMCSection';
import { ObjectsSection } from './ObjectsSection';
import { OverviewSection } from './OverviewSection';
import { PhasesPanel } from './PhasesPanel';
import {
  MaterialWarnings,
  MissingPlugins,
  PluginFailure,
  PluginWarning,
} from './PluginNotices';
import { Plugins } from './Plugins';
import { Recipes } from './Recipes';
import { SampledSection } from './SampledSection';
import { panelProps, Tabs, tabId } from './Tabs';
import { UserFiles } from './UserFiles';
import {
  defaultView,
  formatHash,
  pages,
  useUrlState,
  type View,
} from './urlstate';
import { useEngineCall } from './useengine';
import { type UserFile, useUserFiles } from './userfiles';
import { ValidationSection } from './ValidationSection';
import { Welcome } from './Welcome';
import { type XsOptions, XsSection } from './XsSection';

// What the side of the page offers for choosing a material.
const tabs = [
  { value: 'library', label: 'Data library' },
  { value: 'compose', label: 'Compose' },
  { value: 'plugins', label: 'Plugins' },
  { value: 'files', label: 'Upload' },
] as const;
type Tab = (typeof tabs)[number]['value'];

const siteTitle = document.title;

const infoParts: InfoPart[] = ['composition', 'structure', 'dynamics', 'data'];

const mainViews: { value: View; label: string }[] = [
  { value: 'overview', label: 'Overview' },
  { value: 'xs', label: 'Cross sections' },
  { value: 'validation', label: 'Validation' },
  { value: 'composition', label: 'Composition' },
  { value: 'structure', label: 'Structure' },
  { value: 'dynamics', label: 'Dynamics' },
  { value: 'sim', label: 'Simulation' },
  { value: 'data', label: 'Data file' },
  { value: 'objects', label: 'Loaded objects' },
];

interface Props {
  engine: Engine;
  // Makes another engine, for calculations which should not hold up others.
  createEngine: () => StoppableEngine;
}

// The entry of the list of materials for the data file of a decoded
// cfg-string, unless a file of the user takes its place.
function libraryEntry(
  materials: MaterialEntry[],
  userFiles: UserFile[],
  cfg: DecodedCfg | undefined,
): MaterialEntry | undefined {
  if (!cfg || ownFile(userFiles, cfg)) return undefined;
  const name = libraryName(cfg);
  return materials.find((m) => m.name === name);
}

// Whether the data file of a decoded cfg-string is one of the user's.
function ownFile(userFiles: UserFile[], cfg: DecodedCfg): boolean {
  return !cfg.phases.length && userFiles.some((f) => f.name === cfg.dataName);
}

export function App({ engine, createEngine }: Props) {
  const [info, setInfo] = useState<BuildInfo>();
  const [materials, setMaterials] = useState<MaterialEntry[]>([]);
  const [validated, setValidated] = useState(new Set<string>());
  const [summaries, setSummaries] = useState<Record<string, DataFileSummary>>(
    {},
  );
  // (no cfg-string at first: the page then shows how to use it)
  const [url, setUrl] = useUrlState();
  const { cfg, view, kept, plugins, phases, phaseParams, phasesByMass } = url;
  // (a page such as the recipes is left for the material chosen)
  const setCfg = (c: string | undefined) =>
    setUrl(
      pages.includes(view)
        ? { cfg: c, view: defaultView }
        : { cfg: c, sources: undefined },
    );
  // The address of the validation plots, or of the measured data of one.
  const validationHref = (plot?: number) => {
    const { sources: _, ...rest } = url;
    return `#${formatHash({ ...rest, view: 'validation', ...(plot === undefined ? {} : { sources: plot }) })}`;
  };
  // (what is plotted against, and the axes, are in the address)
  const [absorption, setAbsorption] = useState(true);
  const xsOptions: XsOptions = {
    xvar: url.xvar,
    absorption,
    axes: url.axes,
  };
  const setXsOptions = (o: XsOptions) => {
    setAbsorption(o.absorption);
    setUrl({ xvar: o.xvar, axes: o.axes });
  };
  const [tab, setTab] = useState<Tab>('library');
  // Shows a tab of the side, which can be out of sight (on phones):
  const side = useRef<HTMLElement>(null);
  const showTab = (t: Tab) => {
    setTab(t);
    const top = side.current?.getBoundingClientRect().top ?? 0;
    if (top < 0 || top > window.innerHeight)
      side.current?.scrollIntoView({ block: 'start' });
  };
  // Counts the requests to put the focus on the search for materials:
  const [searchFocus, setSearchFocus] = useState(0);
  // The plugin last asked to be shown under Plugins (counted, so that the
  // same one can be asked for again):
  const [pluginShown, setPluginShown] = useState<{ name: string; n: number }>();
  // The form of the composer asked for from the list of materials:
  const [composeAsked, setComposeAsked] = useState<{
    kind: ComposeKind;
    n: number;
  }>();
  // Whether the parameters of the cfg-string are shown at first:
  const [paramsOpen, setParamsOpen] = useState(false);
  const [pluginError, setPluginError] = useState<string>();
  // What could not be loaded at the start:
  const [startError, setStartError] = useState<string>();
  const failed = (what: string) => (e: Error) =>
    setStartError(`Could not load ${what}: ${e.message}`);
  // Results are calculated again when the user's own data files change,
  // as a file can take the place of one with the same name, and when the
  // plugins in use change, which can add both physics and data files:
  const { version: filesVersion, files: userFiles } = useUserFiles();
  const pluginsUsed = plugins.join(' ');
  const dataVersion = `${filesVersion} ${pluginsUsed}`;

  // (This comes before all else which is asked of the engine here. What
  // the views inside have asked already is asked again by the engine.)
  useEffect(() => {
    const names = pluginsUsed ? pluginsUsed.split(' ') : [];
    // (only the answer for the plugins now in use)
    let current = true;
    engine.usePlugins(names).then(
      () => current && setPluginError(undefined),
      (e: Error) => current && setPluginError(e.message),
    );
    return () => {
      current = false;
    };
  }, [engine, pluginsUsed]);

  useEffect(() => {
    engine.listMaterials().then(setMaterials, failed('the list of materials'));
    engine.buildInfo().then(setInfo, failed('the version of NCrystal'));
    loadValidationIndex().then((index) => {
      setValidated(new Set(index.materials));
      setSummaries(index.summaries);
    }, failed('the validation plots'));
  }, [engine]);

  // (the data files of plugins are listed with the plugins instead, and
  // found by searches, whether their plugin is in use or not)
  const pluginMaterials = useMemo(
    () => pluginEntries(info?.plugins ?? []),
    [info],
  );
  // The cfg-string as NCrystal decodes it, and the data file of it (if it is
  // not a more complex one), by its name in the library (the decoded one
  // before stays meanwhile, so that the views stay):
  const decodedCall = useEngineCall(
    !!cfg && ((signal) => engine.decodeCfg(cfg, signal)),
    [engine, cfg, dataVersion],
    true,
  );
  const decoded = decodedCall.value;
  const material = (decoded && libraryName(decoded)) ?? '';
  useEffect(() => {
    document.title = cfg ? `${cfg} - ${siteTitle}` : siteTitle;
  }, [cfg]);
  // The views on offer, of which the first is shown if the one asked for
  // is not among them:
  // (not for a file of the user with the name of one in the library)
  const own = !!decoded && ownFile(userFiles, decoded);
  const hasValidation = !own && validated.has(material);
  const summary = own ? undefined : summaries[material];
  // (offered until known)
  const { value: matInfo } = useEngineCall(
    !!cfg && ((signal) => engine.materialInfo(cfg, { maxPlanes: 0 }, signal)),
    [engine, cfg, dataVersion],
    true,
  );
  const hasStructure = !matInfo || structureSummary(matInfo) !== undefined;
  const dynamic = !matInfo || hasDynamics(matInfo);
  const offered = mainViews.filter(
    (v) =>
      (v.value !== 'validation' || hasValidation) &&
      (v.value !== 'structure' || hasStructure) &&
      (v.value !== 'dynamics' || dynamic),
  );
  const current = offered.some((v) => v.value === view) ? view : defaultView;

  // The plugins whose data the cfg-string uses, and those of them which are
  // not in use: then nothing can be shown but that.
  const { value: tokens } = useEngineCall(
    !!cfg && ((signal) => engine.tokeniseCfg(cfg, signal)),
    [engine, cfg],
  );
  const cfgPlugins = cfg
    ? pluginsOfCfg(
        tokens,
        decodedCall.busy ? undefined : decoded,
        (info?.plugins ?? []).map((p) => p.name),
        fileExtensions.plugins,
      )
    : [];
  const missing = cfgPlugins.filter((p) => !plugins.includes(p));
  const active = missing.length ? undefined : cfg;

  // Cross sections, for the views which show them (the others need not
  // wait for them):
  const xs = useCrossSections(
    engine,
    active,
    dataVersion,
    current === 'overview' || current === 'xs',
  );
  const state = xs.busy ? 'busy' : xs.error ? 'error' : 'done';
  const { value: warnings } = useEngineCall(
    !!active && ((signal) => engine.warnings(active, signal)),
    [engine, active, dataVersion],
  );
  // The cfg-string for the views, unless it is known to be bad:
  const usable = active && !xs.error ? active : undefined;
  const xsProps = {
    engine,
    cfg: usable ?? '',
    xs: xs.xs,
    components: xs.components,
    complete: xs.complete,
    oriented: xs.oriented,
  };

  return (
    <BuildContext.Provider value={info}>
      <Header
        info={info}
        onHome={() => setUrl({ cfg: undefined, view: defaultView })}
      />
      <aside class="sidebar" ref={side}>
        <Tabs prefix="side" tabs={[...tabs]} selected={tab} onSelect={setTab} />
        {/* (all kept, so that what was typed in them stays) */}
        <div {...panelProps('side', 'library')} hidden={tab !== 'library'}>
          <MaterialList
            materials={materials}
            selected={material}
            validated={validated}
            onSelect={(name) => setCfg(libraryCfg(name))}
            fromPlugins={pluginMaterials}
            onSelectPlugin={(e) =>
              setUrl({
                cfg: e.name,
                plugins: usablePlugins(info?.plugins ?? [], [
                  ...plugins,
                  e.plugin ?? '',
                ]),
              })
            }
            onCompose={(kind) => {
              showTab('compose');
              setComposeAsked((a) => ({ kind, n: (a?.n ?? 0) + 1 }));
            }}
            focusSearch={searchFocus}
          />
        </div>
        <div {...panelProps('side', 'compose')} hidden={tab !== 'compose'}>
          <Composer engine={engine} onSelect={setCfg} asked={composeAsked} />
        </div>
        <div {...panelProps('side', 'files')} hidden={tab !== 'files'}>
          <UserFiles engine={engine} selected={material} onSelect={setCfg} />
        </div>
        <div {...panelProps('side', 'plugins')} hidden={tab !== 'plugins'}>
          <Plugins
            plugins={info?.plugins}
            used={plugins}
            onUse={(names) => setUrl({ plugins: names })}
            selected={material}
            onSelect={setCfg}
            shown={pluginShown}
          />
        </div>
      </aside>
      <main>
        {/* (the cfg-string and all shown of it, framed together) */}
        <div class={active ? 'cfgbox' : undefined} data-testid="cfgbox">
          <CfgForm
            engine={engine}
            {...(cfg && { cfg })}
            onCfg={setCfg}
            onAddPhase={(p) => setUrl({ phases: [...phases, p] })}
            onEditPhases={(ps, params) =>
              setUrl({ phases: ps, phaseParams: params, phasesByMass: false })
            }
          />
          {phases.length > 0 && (
            <PhasesPanel
              key={dataVersion}
              engine={engine}
              phases={phases}
              onPhases={(ps) =>
                setUrl({ phases: ps, ...(!ps.length && { phaseParams: '' }) })
              }
              params={phaseParams}
              onParams={(params) => setUrl({ phaseParams: params })}
              byMass={phasesByMass}
              onByMass={(byMass) => setUrl({ phasesByMass: byMass })}
              onShow={setCfg}
            />
          )}
          {pluginError && <PluginFailure error={pluginError} />}
          {!cfg && view === 'recipes' && <Recipes onSelect={setCfg} />}
          {!cfg && view === 'about' && <About info={info} />}
          {!cfg && !pages.includes(view) && (
            <Welcome
              version={info?.version}
              onSelect={(c) => {
                // (examples show the parameters closed, also after a card
                // which opened them)
                setParamsOpen(false);
                setCfg(c);
              }}
              onGo={(go) => {
                if ('page' in go) {
                  setUrl({ view: go.page });
                  return;
                }
                if ('tab' in go) {
                  showTab(go.tab);
                  if (go.tab === 'library') setSearchFocus((n) => n + 1);
                  return;
                }
                setParamsOpen(go.params ?? false);
                setUrl({ cfg: go.cfg, view: go.view ?? defaultView });
              }}
            />
          )}
          {cfg && missing.length > 0 && (
            <MissingPlugins
              missing={missing}
              available={usablePlugins(
                info?.plugins ?? [],
                (info?.plugins ?? []).map((p) => p.name),
              )}
              onEnable={(names) =>
                setUrl({
                  plugins: usablePlugins(info?.plugins ?? [], [
                    ...plugins,
                    ...names,
                  ]),
                })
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
          {active && summary && <MaterialSummary summary={summary} />}
          {active && (
            <Tabs
              prefix="view"
              class="tabs views"
              tabs={offered}
              selected={current}
              onSelect={(v) => setUrl({ view: v, sources: undefined })}
              panel="view-panel"
            />
          )}
          {active && cfgPlugins.length > 0 && (
            <PluginWarning
              plugins={cfgPlugins}
              onShow={(name) => {
                showTab('plugins');
                setPluginShown((n) => ({ name, n: (n?.n ?? 0) + 1 }));
              }}
            />
          )}
          {active && warnings && warnings.length > 0 && (
            <MaterialWarnings warnings={warnings} />
          )}
          {startError && (
            <p class="status" data-state="error">
              {startError}
            </p>
          )}
          <p
            class="status"
            data-testid="status"
            data-state={state}
            role={state === 'error' ? 'alert' : 'status'}
          >
            {state === 'error' && `Error: ${xs.error}`}
            {state === 'error' &&
              xs.error?.startsWith('Could not find data') &&
              ' (names are case-sensitive; the list of materials shows those of the data library)'}
            {xs.partsError &&
              `Parts of the scattering not shown: ${xs.partsError}`}
          </p>
          <div
            id="view-panel"
            role="tabpanel"
            aria-labelledby={tabId('view', current)}
          >
            {usable && current === 'overview' && (
              <OverviewSection
                key={dataVersion}
                {...xsProps}
                entry={libraryEntry(materials, userFiles, decoded)}
                validation={hasValidation}
                href={(v: View) => `#${formatHash({ ...url, view: v })}`}
                xvar={xsOptions.xvar}
                onXVar={(xvar) => setUrl({ xvar, axes: noAxisChoices })}
              />
            )}
            {usable && current === 'xs' && (
              <XsSection
                key={dataVersion}
                {...xsProps}
                kept={kept}
                onKept={(k) => setUrl({ kept: k })}
                onSelect={setCfg}
                options={xsOptions}
                onOptions={setXsOptions}
              />
            )}
            {/* Kept when not shown, so that its results stay: */}
            {usable && (
              <div hidden={current !== 'sim'}>
                <MiniMCSection
                  key={dataVersion}
                  cfg={usable}
                  shown={current === 'sim'}
                  createEngine={createEngine}
                />
              </div>
            )}
            {usable && current === 'sim' && (
              <SampledSection
                key={`${dataVersion} ${usable}`}
                engine={engine}
                cfg={usable}
              />
            )}
            {usable && current === 'validation' && (
              <ValidationSection
                key={dataVersion}
                engine={engine}
                material={material}
                cfg={usable}
                sources={url.sources}
                href={validationHref}
              />
            )}
            {usable && current === 'objects' && (
              <ObjectsSection
                key={`${dataVersion} ${usable}`}
                engine={engine}
                cfg={usable}
              />
            )}
            {usable && infoParts.includes(current as InfoPart) && (
              <InfoSection
                key={`${dataVersion} ${usable}`}
                engine={engine}
                cfg={usable}
                part={current as InfoPart}
                entry={libraryEntry(materials, userFiles, decoded)}
              />
            )}
          </div>
        </div>
      </main>
    </BuildContext.Provider>
  );
}
