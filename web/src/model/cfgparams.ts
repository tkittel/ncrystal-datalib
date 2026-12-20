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
  CfgDoc,
  CfgParam,
  CfgParamGroup,
  CfgTokens,
  DecodedCfg,
  LuxuryLevels,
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

// The cfg-string of the parts of one with another name of the data.
export const withDataName = (t: CfgTokens, dataName: string): string =>
  cfgText({ ...t, dataName });

// The parts of a cfg-string with a parameter set to a value (where it was,
// or last), or no longer set (null). For several phases, it is one of those
// after the phases, which are those of the material as a whole. Those named
// in replaces are no longer set (for lux, those it sets).
export function withParam(
  t: CfgTokens,
  name: string,
  value: string | null,
  replaces: string[] = [],
): CfgTokens {
  const params: Params = t.params.flatMap(([k, v]): Params => {
    if (replaces.includes(k)) return [];
    if (k !== name) return [[k, v]];
    return value === null ? [] : [[k, value]];
  });
  if (value !== null && !t.params.some(([k]) => k === name))
    params.push([name, value]);
  return { ...t, params };
}

const sameValue = <T>(values: T[]) =>
  values.every((v) => v === values[0]) ? values[0] : undefined;

// The levels offered for lux, with NCrystal's descriptions.
export const luxOptions = (luxury: LuxuryLevels) =>
  luxury.levels.map((l) => ({
    value: String(l.level),
    label:
      `${l.level}: ${l.precision} precision (cost: ${l.cost.toLowerCase()})` +
      (l.forGeneralUse ? '' : ' [⚠ not for general use]'),
    special: !l.forGeneralUse,
  }));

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

// The value of lux as NCrystal decodes a cfg-string (for several phases, if
// the same in all), or else the values of those it sets as text.
export function luxValue(
  cfg: DecodedCfg,
  parts: CfgParam[],
): { value: string } | { text: string } {
  const lux = sameValue(
    cfg.phases.length ? cfg.phases.map((p) => p.cfg.lux) : [cfg.lux],
  );
  if (lux !== undefined && lux !== null) return { value: String(lux) };
  const values = parts.map((p) => decodedValue(cfg, p));
  if (values.some((v) => v === undefined))
    return { text: 'differs between phases' };
  return { text: parts.map((p, i) => `${p.name}=${values[i]}`).join(';') };
}

// The parameters set (for several phases, after the phases), by name, as
// written.
export const setParams = (t: CfgTokens): Map<string, string> =>
  new Map(t.params);

const isPseudo = (p: CfgParam) => p.type === 'pseudo' && p.name !== 'lux';

// Whether "pseudo" parameters are set (after the phases, for several), as
// those set others, which only NCrystal knows (normalising the cfg-string
// sets those instead). Not lux, which is shown.
export const setsPseudo = (t: CfgTokens, groups: CfgParamGroup[]): boolean => {
  const pseudo = new Set(
    groups.flatMap((g) => g.params.filter(isPseudo).map((p) => p.name)),
  );
  return t.params.some(([k]) => pseudo.has(k));
};

// The formats of the data of a decoded cfg-string (e.g. "cif").
export const dataTypes = (cfg: DecodedCfg): string[] =>
  cfg.phases.length
    ? cfg.phases.flatMap((p) => dataTypes(p.cfg))
    : [cfg.textDataType];

// The parameters as shown: in groups (the first without a title), with a
// note after some names and a text for some default values. Names and
// descriptions are NCrystal's. Not the "pseudo" ones (other ways of setting
// the others) but lux. The parameters of the data of some formats only for
// data in those formats (or when one is set).
export interface ParamGroup {
  title: string;
  open: boolean;
  params: CfgParam[];
}
const layout: { title: string; open?: boolean; names: string[] }[] = [
  { title: '', open: true, names: ['temp', 'lux', 'density'] },
  {
    title: 'Physics components',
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
  { title: 'Atom data', names: ['atomdb'] },
  {
    title: 'Advanced',
    names: [
      'elaslux',
      'vdoslux',
      'knllux',
      'dcutoff',
      'dcutoffup',
      'strain',
      'phasechoice',
      'infofactory',
      'scatfactory',
      'absnfactory',
    ],
  },
];
const formats = [
  { prefix: 'cif.', type: 'cif', title: 'CIF data' },
  { prefix: 'nxs.', type: 'nxs', title: 'NXS data' },
];
// The parameters of NCrystal which are not in the layout above, and the
// names there which are not parameters of NCrystal.
export function unplacedParams(groups: CfgParamGroup[]): string[] {
  const names = groups
    .flatMap((g) => g.params)
    .filter((p) => !isPseudo(p))
    .map((p) => p.name);
  const placed = layout.flatMap((g) => g.names);
  return [
    ...names.filter(
      (n) =>
        !placed.includes(n) && !formats.some((f) => n.startsWith(f.prefix)),
    ),
    ...placed.filter((n) => !names.includes(n)),
  ];
}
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
  doc: CfgDoc,
  types: string[],
  set: Map<string, string>,
): ParamGroup[] {
  const all = doc.groups.flatMap((g) => g.params).filter((p) => !isPseudo(p));
  const byName = new Map(all.map((p) => [p.name, p]));
  const lux = byName.get('lux');
  if (lux)
    byName.set('lux', {
      ...lux,
      defaultValue: String(doc.luxury.defaultLevel),
    });
  const result: ParamGroup[] = layout.map((g) => ({
    title: g.title,
    open: g.open ?? false,
    params: g.names.flatMap((n) => byName.get(n) ?? []),
  }));
  for (const f of formats) {
    const params = all.filter((p) => p.name.startsWith(f.prefix));
    if (types.includes(f.type) || params.some((p) => set.has(p.name)))
      result.push({ title: f.title, open: false, params });
  }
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
