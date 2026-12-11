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

import { beforeAll, expect, test } from 'vitest';
import type { PluginInfo } from '../engine/api';
import type { Core } from '../engine/core';
import { testCore } from '../engine/testcore';
import {
  formatSize,
  pluginEntries,
  pluginOffer,
  pluginSourceUrl,
  pluginsOfCfg,
  shownOrder,
  textWithLinks,
  usablePlugins,
  withoutPlugin,
} from './plugins';

let core: Core;

beforeAll(async () => {
  core = await testCore();
});

const plugin = (over: Partial<PluginInfo>): PluginInfo => ({
  name: 'Some',
  description: 'Something.',
  repo: 'https://github.com/someone/some',
  subdir: null,
  commit: null,
  code: false,
  files: [],
  licence: false,
  needs: [],
  problem: null,
  ...over,
});
const file = (name: string, size: number) => ({ name, size, comments: [] });

test('where the sources of a plugin are', () => {
  expect(pluginSourceUrl(plugin({}))).toBe('https://github.com/someone/some');
  expect(pluginSourceUrl(plugin({ commit: 'abc123' }))).toBe(
    'https://github.com/someone/some/tree/abc123',
  );
  expect(pluginSourceUrl(plugin({ commit: 'abc123', subdir: 'a/b' }))).toBe(
    'https://github.com/someone/some/tree/abc123/a/b',
  );
  // (a directory alone does not tell where, as branches have other names)
  expect(pluginSourceUrl(plugin({ subdir: 'a/b' }))).toBe(
    'https://github.com/someone/some',
  );
});

test('sizes for reading', () => {
  expect(formatSize(203)).toBe('203 bytes');
  expect(formatSize(1234)).toBe('1.2 kB');
  expect(formatSize(54_993_533)).toBe('55 MB');
  expect(formatSize(999_600)).toBe('1.0 MB');
  expect(formatSize(3_200_000_000)).toBe('3.2 GB');
});

test('what a plugin offers', () => {
  expect(pluginOffer(plugin({ code: true }))).toBe('physics');
  expect(pluginOffer(plugin({ files: [file('a.ncmat', 2000)] }))).toBe(
    '1 file, 2.0 kB',
  );
  const files = [file('a.ncmat', 2000), file('b.ncmat', 30_000_000)];
  expect(pluginOffer(plugin({ code: true, files }))).toBe(
    'physics, 2 files, 30 MB',
  );
});

test('addresses in texts become links', () => {
  expect(textWithLinks('Plain text.')).toEqual([[{ text: 'Plain text.' }]]);
  const pars = textWithLinks(
    'Models are described in\nN. N., et al. (https://doi.org/10.1/a.b).\n\n' +
      'See https://example.org/x, or ask.',
  );
  expect(pars).toHaveLength(2);
  expect(pars[0]?.[1]).toEqual({
    text: 'https://doi.org/10.1/a.b',
    url: 'https://doi.org/10.1/a.b',
  });
  expect(pars[0]?.[2]).toEqual({ text: ').' });
  expect(pars[1]?.map((p) => p.text).join('')).toBe(
    'See https://example.org/x, or ask.',
  );
  expect(pars[1]?.[1]?.url).toBe('https://example.org/x');
});

test('only plugins which can be used are', () => {
  const all = [
    plugin({ name: 'A' }),
    plugin({ name: 'B', problem: 'Does not compile' }),
    plugin({ name: 'C' }),
  ];
  expect(usablePlugins(all, ['C', 'B', 'A', 'Unknown'])).toEqual(['A', 'C']);
  expect(usablePlugins(all, [])).toEqual([]);
});

test('plugins needed by others', () => {
  const all = [
    plugin({ name: 'A' }),
    plugin({ name: 'B', needs: ['A'] }),
    plugin({ name: 'C', needs: ['B'] }),
    plugin({ name: 'D' }),
  ];
  expect(usablePlugins(all, ['C'])).toEqual(['A', 'B', 'C']);
  expect(usablePlugins(all, ['B', 'D'])).toEqual(['A', 'B', 'D']);
  expect(withoutPlugin(all, ['A', 'B', 'C', 'D'], 'A')).toEqual(['D']);
  expect(withoutPlugin(all, ['A', 'B', 'C', 'D'], 'C')).toEqual([
    'A',
    'B',
    'D',
  ]);
});

test('plugins of a cfg-string', () => {
  // (data names as NCrystal tokenises them, data types as it decodes them
  // where the plugins are in use)
  const al = core.decodeCfg('Al_sg225.ncmat');
  const plugins = ['A', 'AB', 'B'];
  const of = (cfg: string, textDataType = 'ncmat', ext = {}) =>
    pluginsOfCfg(core.tokeniseCfg(cfg), { ...al, textDataType }, plugins, ext);
  expect(of('plugins::A/x.ncmat')).toEqual(['A']);
  expect(
    of('phases<0.5*plugins::A/x.ncmat&0.5*plugins::AB/y.ncmat>;temp=20'),
  ).toEqual(['A', 'AB']);
  expect(of('Al_sg225.ncmat')).toEqual([]);
  // Plugins which read the data by its format:
  const extensions = { B: ['nxs'] };
  expect(of('my.nxs', 'nxs', extensions)).toEqual(['B']);
  expect(of('plugins::A/x.nxs', 'nxs', extensions)).toEqual(['A', 'B']);
  expect(of('my.ncmat', 'ncmat', extensions)).toEqual([]);
  expect(
    pluginsOfCfg(
      undefined,
      {
        ...al,
        phases: [
          { fraction: 0.5, cfg: al },
          { fraction: 0.5, cfg: { ...al, textDataType: 'nxs' } },
        ],
      },
      plugins,
      extensions,
    ),
  ).toEqual(['B']);
  // Data files of plugins not in use, which NCrystal can not decode:
  const cfg = 'phases<0.5*Al_sg225.ncmat&0.5*plugins::AB/y.ncmat>';
  expect(pluginsOfCfg(core.tokeniseCfg(cfg), undefined, plugins)).toEqual([
    'AB',
  ]);
});

test('data files of plugins as entries of the list of materials', () => {
  const water = plugin({
    name: 'WaterData',
    files: [{ name: 'H2O.ncmat', size: 1, comments: ['', ' Water ', 'more'] }],
  });
  const broken = plugin({
    name: 'Broken',
    files: [file('x.ncmat', 1)],
    problem: 'It did not compile',
  });
  expect(pluginEntries([water, broken])).toEqual([
    {
      name: 'plugins::WaterData/H2O.ncmat',
      description: 'Water',
      comments: ['', ' Water ', 'more'],
      plugin: 'WaterData',
    },
  ]);
});

test('example plugins are shown last', () => {
  const names = ['DummyPlugin', 'B', 'mydummydata', 'A'];
  const shown = shownOrder(names.map((name) => plugin({ name })));
  expect(shown.map((p) => p.name)).toEqual([
    'B',
    'A',
    'DummyPlugin',
    'mydummydata',
  ]);
});
