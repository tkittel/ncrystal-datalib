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

import { useEffect, useRef, useState } from 'preact/hooks';
import type { PluginInfo } from '../engine/api';
import { libraryName, quoted } from '../model/materials';
import {
  pluginDataCfg,
  pluginOffer,
  pluginSourceUrl,
  shownOrder,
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
  // Plugins not in use whose description was asked for:
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  // (each request once, also if it comes before the list)
  const done = useRef(0);
  useEffect(() => {
    if (!asked || asked.n === done.current) return;
    const item = [...(list.current?.children ?? [])].find(
      (li) => li.getAttribute('data-plugin') === asked.name,
    );
    if (!item) return;
    done.current = asked.n;
    setOpened((o) => new Set(o).add(asked.name));
    item.scrollIntoView({ block: 'nearest' });
    item.querySelector('input')?.focus();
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
        Plugins are developed outside NCrystal and provide additional physics or
        data files.
        {example && (
          <>
            {' '}
            Their data files are named as in{' '}
            <code class="example">{quoted(example)}</code>.
          </>
        )}
      </p>
      <ul data-testid="plugin-list" ref={list}>
        {shownOrder(plugins).map((p) => (
          <li
            key={p.name}
            data-plugin={p.name}
            class={p.problem ? 'unusable' : undefined}
          >
            <div class="head">
              <label class="use">
                <input
                  type="checkbox"
                  checked={usable.includes(p.name)}
                  disabled={!!p.problem}
                  onChange={() => toggle(p.name)}
                />
                <span class="name">{p.name}</span>
              </label>
              <span class="offer">
                {p.problem ? 'can not be used here' : pluginOffer(p)}
                {!p.problem &&
                  p.needs.length > 0 &&
                  `, needs ${p.needs.join(', ')}`}
              </span>
            </div>
            {(usable.includes(p.name) || p.problem || opened.has(p.name)) && (
              <div class="more" data-testid="plugin-more">
                {p.problem && <p class="problem">{p.problem}.</p>}
                {p.needs.length > 0 && !p.problem && (
                  <p class="description">
                    Needs {p.needs.length === 1 ? 'the plugin' : 'the plugins'}{' '}
                    {p.needs.join(', ')}, which{' '}
                    {p.needs.length === 1 ? 'is' : 'are'} switched on with it.
                  </p>
                )}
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
                          title={
                            f.comments.find((c) => c.trim()) ?? quoted(fcfg)
                          }
                          onClick={() => onSelect(fcfg)}
                        >
                          {f.name}
                        </button>
                      );
                    })}
                  </div>
                )}
                {textWithLinks(p.description).map((par, i) => (
                  <p key={i} class="description">
                    {par.map((part, j) =>
                      part.url ? (
                        <a
                          key={j}
                          href={part.url}
                          target="_blank"
                          rel="noopener"
                        >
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
                    Sources
                    {p.commit && ` at commit ${p.commit.slice(0, 7)}`}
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
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
