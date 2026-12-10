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

// Editing the parameters of a cfg-string. This works on cfg-strings in the
// standard form of NCrystal (see normaliseCfg of the engine), and leaves all
// knowledge of names, values and units to NCrystal: changed cfg-strings are
// to be brought to standard form again, which also checks them.

import type { CfgParam, CfgParamGroup } from '../engine/api';

// A cfg-string in standard form, split up: the data part (a file name or
// similar, or several phases), and the parameters set after it.
export interface ParsedCfg {
  data: string;
  params: Map<string, string>;
}

// The parts of a cfg-string between its semicolons: the data part, and
// then the parameters.
export function splitCfg(cfg: string): string[] {
  // Semicolons inside the brackets of "phases<...>" belong to the phases:
  const items: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i <= cfg.length; i++) {
    const ch = cfg[i];
    if (ch === '<') depth++;
    else if (ch === '>') depth--;
    else if (ch === undefined || (ch === ';' && depth === 0)) {
      items.push(cfg.slice(start, i));
      start = i + 1;
    }
  }
  return items;
}

export function parseCfg(normalised: string): ParsedCfg {
  const items = splitCfg(normalised);
  const params = new Map<string, string>();
  for (const item of items.slice(1)) {
    const i = item.indexOf('=');
    if (i > 0) params.set(item.slice(0, i), item.slice(i + 1));
  }
  return { data: items[0] ?? '', params };
}

// The cfg-string with a parameter set to a value, or no longer set (null).
// The result is not in standard form.
export function withParam(
  normalised: string,
  name: string,
  value: string | null,
): string {
  const { data, params } = parseCfg(normalised);
  params.delete(name);
  if (value !== null) params.set(name, value);
  return [data, ...[...params].map(([k, v]) => `${k}=${v}`)].join(';');
}

// The parameters which can be edited: all but the "pseudo" ones, which are
// only other ways of setting those.
export function editableGroups(groups: CfgParamGroup[]): CfgParamGroup[] {
  return groups
    .map((g) => ({ ...g, params: g.params.filter((p) => p.type !== 'pseudo') }))
    .filter((g) => g.params.length > 0);
}

// The parameters as shown: in groups by what they are for (names and
// descriptions are NCrystal's), with a note after some names and a text for
// some default values. Parameters not named here go in "Other", so that new
// ones are shown too. The parameters of CIF files only for those (or when
// one is set).
export interface ParamGroup {
  title: string;
  open: boolean;
  params: CfgParam[];
}
const layout: { title: string; open?: boolean; names: string[] }[] = [
  { title: 'Common', open: true, names: ['temp', 'dcutoff'] },
  {
    title: 'Physics components included',
    open: true,
    names: ['coh_elas', 'incoh_elas', 'inelas', 'sans'],
  },
  {
    title: 'Single crystals',
    names: [
      'mos',
      'dir1',
      'dir2',
      'dirtol',
      'rot',
      'mosprec',
      'sccutoff',
      'lcaxis',
      'lcmode',
    ],
  },
  {
    title: 'Changing the material',
    names: ['density', 'strain', 'atomdb', 'dcutoffup'],
  },
  { title: 'Inelastic precision/speed', names: ['vdoslux', 'knllux'] },
  {
    title: 'For experts',
    names: ['infofactory', 'scatfactory', 'absnfactory', 'phasechoice'],
  },
];
export const paramNotes: Record<string, string> = {
  coh_elas: 'incl. Bragg diffraction',
};
// Parameters which are also switched on and off with a box: the value
// set to switch off, and all values which mean off.
export const switches: Record<string, { off: string; offValues: string[] }> = {
  inelas: { off: '0', offValues: ['0', 'none', 'false', 'sterile'] },
};
export const defaultTexts: Record<string, string> = {
  temp: 'from the material',
  dcutoff: 'automatic',
};
const isCif = (data: string) => /(\.cif$|^(codid|mpid)::)/i.test(data);

export function arrangeParams(
  groups: CfgParamGroup[],
  data: string,
  set: Map<string, string>,
): ParamGroup[] {
  const all = groups.flatMap((g) => g.params);
  const byName = new Map(all.map((p) => [p.name, p]));
  const placed = new Set(layout.flatMap((g) => g.names));
  const cif = all.filter((p) => p.name.startsWith('cif.'));
  const result: ParamGroup[] = layout.map((g) => ({
    title: g.title,
    open: g.open ?? false,
    params: g.names.flatMap((n) => byName.get(n) ?? []),
  }));
  if (isCif(data) || cif.some((p) => set.has(p.name)))
    result.push({ title: 'CIF files', open: false, params: cif });
  result.push({
    title: 'Other',
    open: false,
    params: all.filter((p) => !placed.has(p.name) && !cif.includes(p)),
  });
  return result.filter((g) => g.params.length > 0);
}

// The value to set for the text typed for a parameter: null (not set) if
// it is empty or the default value.
export function typedValue(param: CfgParam, text: string): string | null {
  const value = text.trim();
  return value === '' || value === param.defaultValue ? null : value;
}

// Whether a boolean parameter is enabled, given its value (if set).
export function isEnabled(param: CfgParam, value: string | undefined): boolean {
  return (value ?? param.defaultValue) === '1';
}

// A description split into its first sentence and the rest.
export function splitDescription(text: string): [string, string] {
  const i = text.search(/\.\s/);
  return i < 0 ? [text, ''] : [text.slice(0, i + 1), text.slice(i + 1).trim()];
}
