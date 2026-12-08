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

// Tests of plugins, directly on the WebAssembly module (which must have been
// built with wasm/build.py first). Each test has a module of its own, as
// plugins can not be switched off. Only the example plugins of NCrystal
// itself are used, as others may be missing from a build.

import { existsSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import type { BuildInfo, PluginInfo } from './api';
import { Core } from './core';
import createModule from './generated/ncrystal.mjs';

const generated = new URL('./generated/', import.meta.url);
const pluginsDir = new URL('../../public/plugins/', import.meta.url);
const info: BuildInfo = JSON.parse(
  readFileSync(new URL('buildinfo.json', generated), 'utf8'),
);

const asked: string[] = [];
async function makeCore(): Promise<Core> {
  const mod = await createModule({
    wasmBinary: readFileSync(new URL('ncrystal.wasm', generated)),
    pluginData: (plugin, file) => {
      asked.push(`${plugin}/${file}`);
      const path = new URL(`${plugin}/${file}`, pluginsDir);
      return existsSync(path) ? readFileSync(path, 'utf8') : null;
    },
  });
  return new Core(mod, info);
}

const ekin = Float64Array.of(0.0818 / 2 ** 2, 0.0818 / 5 ** 2);
const somefile = 'plugins::DummyPlugin/somefile.ncmat';
const dummy = 'plugins::DummyDataPlugin/dummy.ncmat';

test('the build knows the plugins of the database', () => {
  const names = info.plugins.map((p) => p.name);
  expect(names).toContain('DummyPlugin');
  expect(names).toContain('DummyDataPlugin');
  for (const p of info.plugins) {
    expect(p.description, p.name).not.toBe('');
    expect(p.repo, p.name).toMatch(/^https:\/\/github\.com\//);
    // One which can not be used tells why, and has nothing to offer:
    if (p.problem) expect(p.code || p.files.length > 0, p.name).toBe(false);
    else expect(p.code || p.files.length > 0, p.name).toBe(true);
    for (const f of p.files)
      expect(existsSync(new URL(`${p.name}/${f.name}`, pluginsDir))).toBe(true);
  }
  const example = info.plugins.find((p) => p.name === 'DummyPlugin');
  expect(example?.code).toBe(true);
  expect(example?.files.map((f) => f.name)).toEqual(['somefile.ncmat']);
});

test('without plugins, their data and physics are not there', async () => {
  const core = await makeCore();
  expect(core.listMaterials().some((e) => e.plugin)).toBe(false);
  expect(() => core.crossSections(dummy, ekin)).toThrow(/dummy\.ncmat/);
  expect(() => core.crossSections(somefile, ekin)).toThrow(/somefile\.ncmat/);
});

test('a plugin with data only', async () => {
  const core = await makeCore();
  const before = core.listMaterials();
  core.usePlugins(['DummyDataPlugin']);
  const entries = core.listMaterials();
  expect(entries.length).toBe(before.length + 1);
  const entry = entries.find((e) => e.plugin);
  expect(entry?.name).toBe(dummy);
  expect(entry?.plugin).toBe('DummyDataPlugin');
  expect(entry?.description).toMatch(/example/);
  // The data is only fetched once it is needed:
  expect(asked).not.toContain('DummyDataPlugin/dummy.ncmat');
  expect(core.crossSections(dummy, ekin).scatter[0]).toBeGreaterThan(0);
  expect(asked).toContain('DummyDataPlugin/dummy.ncmat');
  expect(core.dataText(dummy)).toMatch(/^NCMAT/);
  expect(core.dump(dummy, 0)).toContain('Data source: plugins::DummyData');
  // Only the files of the plugin can be had this way:
  expect(() => core.dataText('plugins::DummyDataPlugin/LICENSE')).toThrow();
  expect(() => core.crossSections(somefile, ekin)).toThrow(/somefile/);
});

test('a plugin with code', async () => {
  const core = await makeCore();
  core.usePlugins(['DummyPlugin']);
  expect(core.listMaterials().filter((e) => e.plugin)).toHaveLength(1);
  // The physics of the example: 6 barn of incoherent elastic scattering
  // below 4 Aa, and none above.
  const xs = core.crossSections(`${somefile};comp=incoh_elas`, ekin);
  expect(xs.scatter[0]).toBeCloseTo(6, 10);
  expect(xs.scatter[1]).toBe(0);
});

test('plugins are added, but can not be dropped', async () => {
  const core = await makeCore();
  core.usePlugins([]);
  core.usePlugins(['DummyPlugin']);
  core.usePlugins(['DummyDataPlugin', 'DummyPlugin']);
  core.usePlugins(['DummyDataPlugin', 'DummyPlugin']);
  expect(core.listMaterials().filter((e) => e.plugin)).toHaveLength(2);
  expect(() => core.usePlugins(['DummyPlugin'])).toThrow(/DummyDataPlugin/);
  expect(() => core.usePlugins([])).toThrow(/can not be dropped/);
  // Those which are not known or can not be used are passed over:
  const unusable = info.plugins.filter((p) => p.problem).map((p) => p.name);
  const all = ['DummyDataPlugin', 'DummyPlugin', 'NoSuchPlugin', ...unusable];
  core.usePlugins(all);
  expect(core.listMaterials().filter((e) => e.plugin)).toHaveLength(2);
});

test('a plugin which fails does not keep others from being used', async () => {
  // (the build leaves out plugins which do not start, so one is made up
  // here: the module does not have its code, and its data can not be had)
  const broken = {
    ...(info.plugins.find((p) => p.name === 'DummyPlugin') as PluginInfo),
    name: 'Bad::Name',
  };
  const mod = await createModule({
    wasmBinary: readFileSync(new URL('ncrystal.wasm', generated)),
  });
  const plugins = [broken, ...info.plugins];
  const core = new Core(mod, { ...info, plugins });
  expect(() => core.usePlugins(['Bad::Name', 'DummyDataPlugin'])).toThrow(
    /could not be switched on: Bad::Name/,
  );
  const used = core.listMaterials().flatMap((e) => e.plugin ?? []);
  expect(used).toEqual(['DummyDataPlugin']);
});

test('all plugins which were built can be used together', async () => {
  const core = await makeCore();
  const usable = info.plugins.filter((p) => !p.problem);
  core.usePlugins(usable.map((p) => p.name));
  const entries = core.listMaterials().filter((e) => e.plugin);
  const nfiles = usable.reduce((n, p) => n + p.files.length, 0);
  expect(entries).toHaveLength(nfiles);
  // The standard library still works as before:
  const plain = await makeCore();
  const al = (c: Core) => c.crossSections('Al_sg225.ncmat', ekin).scatter;
  expect(Array.from(al(core))).toEqual(Array.from(al(plain)));
});
