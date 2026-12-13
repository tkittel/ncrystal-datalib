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

// Editing the parameters of a cfg-string. NCrystal splits cfg-strings into
// their parts as written (see tokeniseCfg of the engine), and changed ones
// are written here from those parts, to be checked by NCrystal.

import type {
  CfgParam,
  CfgParamGroup,
  CfgTokens,
  DecodedCfg,
} from '../engine/api';

type Params = CfgTokens['params'];

const paramsText = (params: Params) =>
  params.map(([k, v]) => `${k}=${v}`).join(';');

const joined = (...parts: string[]) => parts.filter(Boolean).join(';');

// The cfg-string of its parts.
export function cfgText(t: CfgTokens): string {
  if (!t.phases.length) return joined(t.dataName, paramsText(t.params));
  const phases = t.phases
    .map((p) => `${p.fraction}*${joined(p.dataName, paramsText(p.params))}`)
    .join('&');
  return joined(`phases<${phases}>`, paramsText(t.params));
}

// The parts of a cfg-string with a parameter set to a value (where it was,
// or last), or no longer set (null). For several phases, it is one of those
// after the phases, which are those of the material as a whole.
export function withParam(
  t: CfgTokens,
  name: string,
  value: string | null,
): CfgTokens {
  // (a "pseudo" parameter shown replaces those it sets)
  const parts = combined[name] ?? [];
  const params: Params = t.params.flatMap(([k, v]): Params => {
    if (parts.includes(k)) return [];
    if (k !== name) return [[k, v]];
    return value === null ? [] : [[k, value]];
  });
  if (value !== null && !t.params.some(([k]) => k === name))
    params.push([name, value]);
  return { ...t, params };
}

// The "pseudo" parameters shown, which set all of the parameters named to
// one value. Their values shown are those NCrystal decodes.
export const combined: Record<string, string[]> = {
  lux: ['elaslux', 'vdoslux', 'knllux'],
};
const sameValue = (values: (string | null | undefined)[]) =>
  values.every((v) => v === values[0]) ? (values[0] ?? undefined) : undefined;

// The levels offered for lux (the labels are provisional; 0 and 6 are not
// meant for ordinary use).
export const luxLevels: { value: string; label: string; special: boolean }[] = [
  { value: '0', label: '0: tests only', special: true },
  { value: '1', label: '1: faster', special: false },
  { value: '2', label: '2', special: false },
  { value: '3', label: '3: default', special: false },
  { value: '4', label: '4', special: false },
  { value: '5', label: '5: more precise', special: false },
  { value: '6', label: '6: reference only', special: true },
];

// The value of a parameter as NCrystal decodes a cfg-string (for several
// phases, if the same in all), as text, or the default value.
export function decodedValue(
  cfg: DecodedCfg,
  param: CfgParam,
): string | undefined {
  const values = (cfg.phases.length ? cfg.phases.map((p) => p.cfg) : [cfg]).map(
    (c) =>
      c.params[param.name] === undefined
        ? (param.defaultValue ?? undefined)
        : String(c.params[param.name]),
  );
  return sameValue(values);
}

// The value of a "pseudo" parameter shown: the one value of those it sets,
// or else those values (for several phases, if the same in all).
export function combinedValue(
  cfg: DecodedCfg,
  parts: CfgParam[],
): { value: string } | { text: string } {
  const values = parts.map((p) => decodedValue(cfg, p));
  const value = sameValue(values);
  if (value !== undefined) return { value };
  if (values.some((v) => v === undefined))
    return { text: 'differs between phases' };
  return { text: parts.map((p, i) => `${p.name}=${values[i]}`).join(';') };
}

// The parameters set (for several phases, after the phases), by name, as
// written.
export const setParams = (t: CfgTokens): Map<string, string> =>
  new Map(t.params);

const isPseudo = (p: CfgParam) => p.type === 'pseudo';

// Whether "pseudo" parameters are set (after the phases, for several), as
// those set others, which only NCrystal knows (normalising the cfg-string
// sets those instead). Not those shown (combined).
export const setsPseudo = (t: CfgTokens, groups: CfgParamGroup[]): boolean => {
  const pseudo = new Set(
    groups.flatMap((g) =>
      g.params
        .filter((p) => isPseudo(p) && !combined[p.name])
        .map((p) => p.name),
    ),
  );
  return t.params.some(([k]) => pseudo.has(k));
};

// Whether a decoded cfg-string uses CIF data.
export const usesCif = (cfg: DecodedCfg): boolean =>
  cfg.textDataType === 'cif' || cfg.phases.some((p) => usesCif(p.cfg));

// The parameters as shown: in groups by what they are for (names and
// descriptions are NCrystal's), with a note after some names and a text for
// some default values. Parameters not named here go in "Other", so that new
// ones are shown too. The parameters of CIF files only for those (or when
// one is set). Not the "pseudo" ones (other ways of setting the others).
export interface ParamGroup {
  title: string;
  open: boolean;
  params: CfgParam[];
}
const layout: { title: string; open?: boolean; names: string[] }[] = [
  { title: 'Common', open: true, names: ['temp', 'lux'] },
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
  {
    title: 'Precision/speed',
    names: ['elaslux', 'vdoslux', 'knllux', 'dcutoff'],
  },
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
export function arrangeParams(
  groups: CfgParamGroup[],
  cif: boolean,
  set: Map<string, string>,
): ParamGroup[] {
  const all = groups.flatMap((g) => g.params).filter((p) => !isPseudo(p));
  const byName = new Map(all.map((p) => [p.name, p]));
  for (const [name, parts] of Object.entries(combined)) {
    const p = groups.flatMap((g) => g.params).find((q) => q.name === name);
    const of = parts.map((n) => byName.get(n));
    if (p && of.every((q) => q))
      byName.set(name, {
        ...p,
        defaultValue: sameValue(of.map((q) => q?.defaultValue)) ?? null,
      });
  }
  const placed = new Set(layout.flatMap((g) => g.names));
  const cifParams = all.filter((p) => p.name.startsWith('cif.'));
  const result: ParamGroup[] = layout.map((g) => ({
    title: g.title,
    open: g.open ?? false,
    params: g.names.flatMap((n) => byName.get(n) ?? []),
  }));
  if (cif || cifParams.some((p) => set.has(p.name)))
    result.push({ title: 'CIF files', open: false, params: cifParams });
  result.push({
    title: 'Other',
    open: false,
    params: all.filter((p) => !placed.has(p.name) && !cifParams.includes(p)),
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
