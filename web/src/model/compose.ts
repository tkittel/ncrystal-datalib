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

// Cfg-strings for materials which are not data files, but are composed on
// demand by NCrystal from a chemical formula and a few numbers: gas
// mixtures (gasmix::), amorphous solids (solid::) and free gases
// (freegas::).

export const densityUnits = {
  gcm3: 'g/cm³',
  kgm3: 'kg/m³',
  perAa3: 'atoms/Å³',
} as const;
export type DensityUnit = keyof typeof densityUnits;

export const pressureUnits = [
  'atm',
  'bar',
  'mbar',
  'kPa',
  'hPa',
  'Pa',
] as const;
export type PressureUnit = (typeof pressureUnits)[number];

export const temperatureUnits = { K: 'K', C: '°C' } as const;
export type TemperatureUnit = keyof typeof temperatureUnits;

export interface Quantity<Unit extends string> {
  value: number;
  unit: Unit;
}

// How the atoms of a solid vibrate: a Debye temperature (K), or a
// mean squared displacement (msd, Å²) at a temperature (K).
export type Vibration =
  | { debyeTemperature: number }
  | { msd: number; at: number };

// A solid without crystal structure, e.g. Al2O3 at 3.9 g/cm³. The vibrations
// are given for all elements alike, or for each element (by its symbol), or
// left to NCrystal's default.
export interface SolidSpec {
  formula: string;
  density: Quantity<DensityUnit>;
  vibration?: Vibration;
  elementVibrations?: Record<string, Vibration>;
  temperature?: Quantity<TemperatureUnit>;
}

// A gas of independent atoms, with a given density.
export interface FreeGasSpec {
  formula: string;
  density: Quantity<DensityUnit>;
  temperature?: Quantity<TemperatureUnit>;
}

export interface GasComponent {
  // Formula of a molecule (e.g. CO2), or "air" (only as the sole component).
  formula: string;
  fraction: number;
}

// A mixture of ideal gases, with fractions by number of molecules ('molar')
// or by mass. Pressure and temperature are 1 atm and 293.15 K if not given.
export interface GasMixSpec {
  components: GasComponent[];
  fractions: 'molar' | 'mass';
  pressure?: Quantity<PressureUnit>;
  temperature?: Quantity<TemperatureUnit>;
  // Water vapour content, as a fraction (0-1) of the saturated amount.
  relativeHumidity?: number;
}

// Describes what is wrong with a chemical formula, if anything. NCrystal
// does the real check: this only catches what would garble a cfg-string.
export function formulaProblem(formula: string): string | undefined {
  if (!formula) return 'A chemical formula is needed';
  if (!/^[A-Za-z0-9]+$/.test(formula))
    return `Invalid chemical formula: "${formula}"`;
  return undefined;
}

// The element symbols in a chemical formula, in order of appearance.
export function formulaElements(formula: string): string[] {
  return [...new Set(formula.match(/[A-Z][a-z]?/g) ?? [])];
}

function positive(value: number, what: string): void {
  if (!(Number.isFinite(value) && value > 0))
    throw new Error(`${what} must be a positive number`);
}

function formula(text: string): string {
  const problem = formulaProblem(text.trim());
  if (problem) throw new Error(problem);
  return text.trim();
}

function density(q: Quantity<DensityUnit>): string {
  positive(q.value, 'The density');
  return `${q.value}${q.unit}`;
}

function temperature(q: Quantity<TemperatureUnit>): string {
  if (!Number.isFinite(q.value) || (q.unit === 'K' && q.value <= 0))
    throw new Error('Invalid temperature');
  return `${q.value}${q.unit}`;
}

function withTemp(cfg: string, q?: Quantity<TemperatureUnit>): string {
  return q ? `${cfg};temp=${temperature(q)}` : cfg;
}

// These throw an Error with a message for the user, if the specification
// is invalid.

export function solidCfg(spec: SolidSpec): string {
  let cfg = `solid::${formula(spec.formula)}/${density(spec.density)}`;
  const each = Object.entries(spec.elementVibrations ?? {});
  if (spec.vibration && each.length > 0)
    throw new Error(
      'Give the vibrations for all elements alike or for each, not both',
    );
  if (spec.vibration) cfg += vibration(spec.vibration);
  for (const [element, v] of each) cfg += vibration(v, element);
  return withTemp(cfg, spec.temperature);
}

function vibration(v: Vibration, element?: string): string {
  const of = element ? ` of ${element}` : '';
  const suffix = element ? `_${element}` : '';
  if ('debyeTemperature' in v) {
    positive(v.debyeTemperature, `The Debye temperature${of}`);
    return `/TDebye${v.debyeTemperature}K${suffix}`;
  }
  positive(v.msd, `The msd${of}`);
  positive(v.at, `The temperature of the msd${of}`);
  return `/msd${v.msd}at${v.at}K${suffix}`;
}

export function freeGasCfg(spec: FreeGasSpec): string {
  const cfg = `freegas::${formula(spec.formula)}/${density(spec.density)}`;
  return withTemp(cfg, spec.temperature);
}

export function gasMixCfg(spec: GasMixSpec): string {
  const [first, ...more] = spec.components;
  if (!first) throw new Error('At least one component is needed');
  let cfg = 'gasmix::';
  if (more.length === 0) {
    cfg += formula(first.formula);
  } else {
    if (spec.components.some((c) => c.formula.trim().toLowerCase() === 'air'))
      throw new Error(
        'Air can only be used on its own. To mix it with other gases,' +
          ' give its components instead (mainly N2, O2 and Ar).',
      );
    cfg += spec.components
      .map((c) => {
        positive(
          c.fraction,
          `The fraction of ${c.formula || 'each component'}`,
        );
        return `${c.fraction}x${formula(c.formula)}`;
      })
      .join('+');
    // (as tolerant as NCrystal)
    const sum = spec.components.reduce((s, c) => s + c.fraction, 0);
    if (Math.abs(sum - 1) > 1e-6)
      throw new Error(`The fractions must add up to 1, not ${sum}`);
    if (spec.fractions === 'mass') cfg += '/massfractions';
  }
  if (spec.pressure) {
    positive(spec.pressure.value, 'The pressure');
    cfg += `/${spec.pressure.value}${spec.pressure.unit}`;
  }
  if (spec.temperature) cfg += `/${temperature(spec.temperature)}`;
  const humidity = spec.relativeHumidity ?? 0;
  if (!(humidity >= 0 && humidity <= 1))
    throw new Error('The relative humidity must be from 0 to 100 %');
  if (humidity > 0) cfg += `/${humidity}relhumidity`;
  return cfg;
}
