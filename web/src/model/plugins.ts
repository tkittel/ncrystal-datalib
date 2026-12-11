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

// What is told about the plugins of NCrystal.

import type {
  CfgTokens,
  DecodedCfg,
  MaterialEntry,
  PluginInfo,
} from '../engine/api';

// Where the sources of a plugin can be read: at the commit which was built,
// if that is known.
export function pluginSourceUrl(plugin: PluginInfo): string {
  if (!plugin.commit) return plugin.repo;
  const subdir = plugin.subdir ? `/${plugin.subdir}` : '';
  return `${plugin.repo}/tree/${plugin.commit}${subdir}`;
}

// A size in bytes, for reading.
export function formatSize(bytes: number): string {
  if (bytes < 1000) return `${bytes} bytes`;
  const units = ['kB', 'MB', 'GB'];
  let value = bytes / 1000;
  let i = 0;
  while (value >= 999.5 && i < units.length - 1) {
    value /= 1000;
    i++;
  }
  return `${value < 9.95 ? value.toFixed(1) : value.toFixed(0)} ${units[i]}`;
}

// What a plugin offers, in a few words.
export function pluginOffer(plugin: PluginInfo): string {
  const n = plugin.files.length;
  const size = plugin.files.reduce((sum, f) => sum + f.size, 0);
  const files = `${n} file${n === 1 ? '' : 's'}, ${formatSize(size)}`;
  if (!n) return plugin.code ? 'physics' : 'nothing';
  return plugin.code ? `physics, ${files}` : files;
}

// A piece of a text: plain, or an address to link to.
export interface TextPart {
  text: string;
  url?: string;
}

// The paragraphs of a text (separated by empty lines), each cut into
// pieces at the addresses in it. Punctuation after an address is not part
// of it.
export function textWithLinks(text: string): TextPart[][] {
  return text
    .split(/\n\s*\n/)
    .filter((par) => par.trim())
    .map((par) => {
      const parts: TextPart[] = [];
      let last = 0;
      for (const m of par.matchAll(/https?:\/\/[^\s<>"]+/g)) {
        const url = m[0].replace(/[).,;:]+$/, '');
        if (m.index > last) parts.push({ text: par.slice(last, m.index) });
        parts.push({ text: url, url });
        last = m.index + url.length;
      }
      if (last < par.length) parts.push({ text: par.slice(last) });
      return parts;
    });
}

// The names of plugins asked for which can be used, with the plugins they
// need, in the order of the list of plugins.
export function usablePlugins(all: PluginInfo[], asked: string[]): string[] {
  const ok = new Map(all.filter((p) => !p.problem).map((p) => [p.name, p]));
  const wanted = new Set(asked.filter((n) => ok.has(n)));
  for (const n of wanted)
    for (const m of ok.get(n)?.needs ?? []) if (ok.has(m)) wanted.add(m);
  return [...ok.keys()].filter((n) => wanted.has(n));
}

// The plugins in use without a plugin, and without those which need it.
export function withoutPlugin(
  all: PluginInfo[],
  used: string[],
  name: string,
): string[] {
  const gone = new Set([name]);
  let more = true;
  while (more) {
    more = false;
    for (const p of all)
      if (!gone.has(p.name) && p.needs.some((n) => gone.has(n))) {
        gone.add(p.name);
        more = true;
      }
  }
  return used.filter((n) => !gone.has(n));
}

// The cfg-string of a data file of a plugin.
export function pluginDataCfg(plugin: string, file: string): string {
  return `plugins::${plugin}/${file}`;
}

// The plugins (of those named) whose data files a cfg-string uses (from its
// parts as written, which NCrystal gives without loading anything, also for
// data files of plugins not in use), and those which read its data by its
// format (by the file extensions which they add, by plugin), from the
// cfg-string as NCrystal decodes it (if it can).
export function pluginsOfCfg(
  tokens: CfgTokens | undefined,
  decoded: DecodedCfg | undefined,
  plugins: string[],
  extensions: Record<string, string[]> = {},
): string[] {
  const names = tokens
    ? [tokens.dataName, ...tokens.phases.map((p) => p.dataName)]
    : [];
  const types = decoded
    ? decoded.phases.length
      ? decoded.phases.map((p) => p.cfg.textDataType)
      : [decoded.textDataType]
    : [];
  const found = [
    ...names.flatMap((n) =>
      plugins.filter((p) => n.startsWith(pluginDataCfg(p, ''))),
    ),
    ...Object.keys(extensions).filter((p) =>
      types.some((t) => extensions[p]?.includes(t)),
    ),
  ];
  return [...new Set(found)];
}

// The plugins in the order shown: any with "dummy" in the lower-cased name
// (the examples of NCrystal) last.
export function shownOrder(plugins: PluginInfo[]): PluginInfo[] {
  const dummy = (p: PluginInfo) => p.name.toLowerCase().includes('dummy');
  return [...plugins.filter((p) => !dummy(p)), ...plugins.filter(dummy)];
}

// The data files of the plugins which can be used, as entries of the list
// of materials, whether the plugins are in use or not.
export function pluginEntries(plugins: PluginInfo[]): MaterialEntry[] {
  return shownOrder(plugins)
    .filter((p) => !p.problem)
    .flatMap((p) =>
      p.files.map((f) => ({
        name: pluginDataCfg(p.name, f.name),
        description: f.comments.find((c) => c.trim())?.trim() ?? '',
        comments: f.comments,
        plugin: p.name,
      })),
    );
}
