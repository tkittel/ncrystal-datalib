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

import { useEffect, useRef } from 'preact/hooks';
import type { PluginInfo } from '../engine/api';
import { libraryName, quoted } from '../model/materials';
import {
  pluginDataCfg,
  pluginOffer,
  pluginSourceUrl,
  textWithLinks,
  usablePlugins,
  withoutPlugin,
} from '../model/plugins';

interface Props {
  // All plugins known, or nothing while that is not known yet.
  plugins: PluginInfo[] | undefined;
  // Names of those in use.
  used: string[];
  onUse: (names: string[]) => void;
  // The cfg-string shown, if any, and how to show another.
  cfg?: string;
  onSelect: (cfg: string) => void;
  // A plugin to bring into view, with what is told about it opened.
  shown?: { name: string; n: number };
}

// The plugins of NCrystal, each of which can be put to use or not. The data
// files of those in use are listed with them, to be shown from there:
// putting a plugin to use does not by itself change the material shown.
export function Plugins(props: Props) {
  const { plugins, used, onUse, cfg, onSelect, shown: asked } = props;
  const list = useRef<HTMLUListElement>(null);
  // (each request once, also if it comes before the list)
  const done = useRef(0);
  useEffect(() => {
    if (!asked || asked.n === done.current) return;
    const item = [...(list.current?.children ?? [])].find(
      (li) => li.getAttribute('data-plugin') === asked.name,
    );
    const about = item?.querySelector('details');
    if (!item || !about) return;
    done.current = asked.n;
    about.open = true;
    item.scrollIntoView({ block: 'nearest' });
    about.querySelector('summary')?.focus();
  }, [asked, plugins]);
  const shown = cfg ? libraryName(cfg) : undefined;
  if (!plugins) return <p class="status">Loading...</p>;
  const usable = usablePlugins(plugins, used);
  const toggle = (name: string) =>
    onUse(
      usable.includes(name)
        ? withoutPlugin(plugins, usable, name)
        : usablePlugins(plugins, [...usable, name]),
    );
  // A data file of a plugin in use, as it is named in cfg-strings:
  const withFiles = plugins.find(
    (p) => usable.includes(p.name) && p.files.length > 0,
  );
  const example =
    withFiles && pluginDataCfg(withFiles.name, withFiles.files[0]?.name ?? '');

  return (
    <div class="plugins">
      <p class="hint">
        Plugins add physics or data files to NCrystal. They are made and looked
        after by their authors, not as part of NCrystal: those here are the ones
        in the list of plugins which NCrystal keeps. The plugins in use are part
        of the address of the page.
      </p>
      {example && (
        <p class="hint">
          In cfg-strings, the data files of plugins carry the name of the
          plugin, as in:
          <code class="example">{quoted(example)}</code>
        </p>
      )}
      <ul data-testid="plugin-list" ref={list}>
        {plugins.map((p) => (
          <li
            key={p.name}
            data-plugin={p.name}
            class={p.problem ? 'unusable' : undefined}
          >
            <label class="use">
              <input
                type="checkbox"
                checked={usable.includes(p.name)}
                disabled={!!p.problem}
                onChange={() => toggle(p.name)}
              />
              <span class="name">{p.name}</span>
            </label>
            <p class="offer">
              {p.problem
                ? `Can not be used here. ${p.problem}.`
                : pluginOffer(p)}
              {!p.problem &&
                p.needs.length > 0 &&
                `. Needs ${p.needs.length === 1 ? 'the plugin' : 'the plugins'} ${p.needs.join(', ')}, which ${p.needs.length === 1 ? 'is' : 'are'} switched on with it.`}
              {p.commit && (
                <>
                  {' · '}
                  <a
                    class="commit"
                    href={pluginSourceUrl(p)}
                    target="_blank"
                    rel="noopener"
                    title="The git commit of the plugin used here"
                  >
                    commit {p.commit.slice(0, 7)}
                  </a>
                </>
              )}
            </p>
            {usable.includes(p.name) && p.files.length > 0 && (
              <div class="files" data-testid="plugin-files">
                <span>Show one of its data files:</span>
                {p.files.map((f) => {
                  const fcfg = pluginDataCfg(p.name, f.name);
                  return (
                    <button
                      key={f.name}
                      type="button"
                      class={fcfg === shown ? 'entry selected' : 'entry'}
                      title={f.comments.find((c) => c.trim()) ?? quoted(fcfg)}
                      onClick={() => onSelect(fcfg)}
                    >
                      {f.name}
                    </button>
                  );
                })}
              </div>
            )}
            <details class="about">
              <summary>About</summary>
              {textWithLinks(p.description).map((par, i) => (
                <p key={i} class="description">
                  {par.map((part, j) =>
                    part.url ? (
                      <a key={j} href={part.url} target="_blank" rel="noopener">
                        {part.text}
                      </a>
                    ) : (
                      part.text
                    ),
                  )}
                </p>
              ))}
              <p class="source">
                <a href={pluginSourceUrl(p)} target="_blank" rel="noopener">
                  Sources{p.commit && ` at commit ${p.commit.slice(0, 7)}`}
                </a>
                {p.licence && (
                  <>
                    {' · '}
                    <a
                      href={`plugins/${p.name}/LICENSE`}
                      target="_blank"
                      rel="noopener"
                    >
                      Licence
                    </a>
                  </>
                )}
              </p>
            </details>
          </li>
        ))}
      </ul>
    </div>
  );
}
