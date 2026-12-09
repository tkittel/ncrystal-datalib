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

import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type { Engine } from '../engine/api';
import {
  type DensityUnit,
  densityUnits,
  formulaElements,
  freeGasCfg,
  type GasMixSpec,
  gasMixCfg,
  type PressureUnit,
  pressureUnits,
  type Quantity,
  solidCfg,
  type TemperatureUnit,
  temperatureUnits,
  type Vibration,
} from '../model/compose';
import { quoted } from '../model/materials';

const kinds = {
  gasmix: 'Gas mixture',
  solid: 'Amorphous solid',
  freegas: 'Free gas',
} as const;
export type ComposeKind = keyof typeof kinds;

interface Props {
  // Checks the composed materials.
  engine: Engine;
  // Called with the cfg-string of the composed material.
  onSelect: (cfg: string) => void;
  // The form to show, when asked for from elsewhere (each time n changes).
  asked?: { kind: ComposeKind; n: number };
}

// Forms for materials which NCrystal composes from a chemical formula and a
// few numbers, rather than from a data file.
export function Composer(props: Props) {
  const [kind, setKind] = useState<ComposeKind>('gasmix');
  const { asked } = props;
  useEffect(() => {
    if (asked) setKind(asked.kind);
  }, [asked]);
  return (
    <div class="composer" data-testid="composer">
      <p class="hint">
        Materials without a data file: NCrystal composes these from a chemical
        formula and a few numbers. For a material of several phases, use "Add as
        a phase" next to the cfg-string.
      </p>
      <fieldset class="choice">
        {Object.entries(kinds).map(([k, label]) => (
          <label key={k}>
            <input
              type="radio"
              name="compose-kind"
              checked={kind === k}
              onChange={() => setKind(k as ComposeKind)}
            />
            {label}
          </label>
        ))}
      </fieldset>
      {kind === 'gasmix' && <GasMixForm {...props} />}
      {kind === 'solid' && <SolidForm {...props} />}
      {kind === 'freegas' && (
        <FreeGasForm {...props} onGasMix={() => setKind('gasmix')} />
      )}
    </div>
  );
}

// A number typed by the user (NaN if it is not one).
function num(text: string): number {
  return text.trim() ? Number(text) : Number.NaN;
}

// A value with unit, if a value was typed.
function quantity<U extends string>(
  text: string,
  unit: U,
): Quantity<U> | undefined {
  return text.trim() ? { value: num(text), unit } : undefined;
}

interface FieldProps {
  label: string;
  value: string;
  onInput: (value: string) => void;
  placeholder?: string;
  children?: ComponentChildren;
}

// A labelled text field, optionally followed by e.g. a choice of unit.
function Field({ label, value, onInput, placeholder, children }: FieldProps) {
  return (
    <label class="field">
      <span>{label}</span>
      <input
        spellcheck={false}
        autocomplete="off"
        value={value}
        placeholder={placeholder}
        onInput={(ev) => onInput(ev.currentTarget.value)}
      />
      {children}
    </label>
  );
}

interface UnitProps<U extends string> {
  units: Record<U, string> | readonly U[];
  value: U;
  onChange: (unit: U) => void;
}

function UnitChoice<U extends string>({
  units,
  value,
  onChange,
}: UnitProps<U>) {
  const entries: [string, string][] = Array.isArray(units)
    ? units.map((u) => [u, u])
    : Object.entries(units);
  return (
    <select
      aria-label="unit"
      value={value}
      onChange={(ev) => onChange(ev.currentTarget.value as U)}
    >
      {entries.map(([unit, label]) => (
        <option key={unit} value={unit}>
          {label}
        </option>
      ))}
    </select>
  );
}

// The composed cfg-string (or what is wrong), and the button to show it.
// The forms catch the usual mistakes, and NCrystal then has the last word:
// the material can only be shown once NCrystal has set it up.
function Result({
  engine,
  compose,
  onSelect,
}: Props & { compose: () => string }) {
  let cfg: string | undefined;
  let problem: string | undefined;
  try {
    cfg = compose();
  } catch (e) {
    problem = (e as Error).message;
  }
  // What NCrystal said of which cfg-string: undefined if it is fine.
  const [checked, setChecked] = useState<{ cfg: string; problem?: string }>();
  useEffect(() => {
    if (!cfg) return;
    const abort = new AbortController();
    const options = { maxPlanes: 0 };
    engine.materialInfo(cfg, options, abort.signal).then(
      () => abort.signal.aborted || setChecked({ cfg }),
      (e: Error) =>
        abort.signal.aborted || setChecked({ cfg, problem: e.message }),
    );
    return () => abort.abort();
  }, [engine, cfg]);
  const verdict = cfg && checked?.cfg === cfg ? checked : undefined;
  if (verdict?.problem) problem = `NCrystal can not use it: ${verdict.problem}`;
  const ready = verdict && !verdict.problem;
  return (
    <div class="result">
      {cfg && <code data-testid="composed-cfg">{quoted(cfg)}</code>}
      {problem && <p class="problem">{problem}</p>}
      {cfg && !verdict && <p class="hint">Checking...</p>}
      <button
        type="button"
        disabled={!ready}
        onClick={() => ready && cfg && onSelect(cfg)}
      >
        Show this material
      </button>
    </div>
  );
}

// What is typed for the vibrations of the atoms (of one or all elements).
interface VibrationInput {
  byMsd: boolean;
  debye: string;
  msd: string;
  at: string;
}

const noVibrationInput: VibrationInput = {
  byMsd: false,
  debye: '',
  msd: '',
  at: '',
};

// The vibration typed, if any.
function vibrationOf(v: VibrationInput): Vibration | undefined {
  if (v.byMsd)
    return v.msd.trim() || v.at.trim()
      ? { msd: num(v.msd), at: num(v.at) }
      : undefined;
  return v.debye.trim() ? { debyeTemperature: num(v.debye) } : undefined;
}

// Inputs for a Debye temperature or an msd. The name tells the radio
// buttons of one element from those of another.
function VibrationFields({
  name,
  value,
  onChange,
}: {
  name: string;
  value: VibrationInput;
  onChange: (value: VibrationInput) => void;
}) {
  const set = (change: Partial<VibrationInput>) =>
    onChange({ ...value, ...change });
  return (
    <>
      <fieldset class="choice">
        <label>
          <input
            type="radio"
            name={name}
            checked={!value.byMsd}
            onChange={() => set({ byMsd: false })}
          />
          Debye temperature
        </label>
        <label>
          <input
            type="radio"
            name={name}
            checked={value.byMsd}
            onChange={() => set({ byMsd: true })}
          />
          Mean-squared displacement (msd)
        </label>
      </fieldset>
      {value.byMsd ? (
        <>
          <Field
            label="msd (Å²)"
            value={value.msd}
            onInput={(msd) => set({ msd })}
            placeholder="0.015"
          />
          <Field
            label="at temperature (K)"
            value={value.at}
            onInput={(at) => set({ at })}
            placeholder="300"
          />
        </>
      ) : (
        <Field
          label="Debye temperature (K)"
          value={value.debye}
          onInput={(debye) => set({ debye })}
          placeholder="300"
        />
      )}
    </>
  );
}

function SolidForm({ engine, onSelect }: Props) {
  // (a strong absorber, where the structure hardly matters)
  const [formula, setFormula] = useState('Gd2O3');
  const [density, setDensity] = useState('7.07');
  const [unit, setUnit] = useState<DensityUnit>('gcm3');
  const [vibrations, setVibrations] = useState(false);
  const [perElement, setPerElement] = useState(false);
  const [all, setAll] = useState(noVibrationInput);
  const [each, setEach] = useState<Record<string, VibrationInput>>({});
  const [temp, setTemp] = useState('');
  const [tempUnit, setTempUnit] = useState<TemperatureUnit>('K');
  const elements = formulaElements(formula);
  const elementVibrations: Record<string, Vibration> = {};
  for (const el of elements) {
    const v = each[el] && vibrationOf(each[el]);
    if (v) elementVibrations[el] = v;
  }
  return (
    <>
      <p class="hint">
        A solid without crystal structure (so without Bragg diffraction). Use it
        where the structure hardly matters, such as for strong absorbers, and
        prefer a data file of the library where there is one.
      </p>
      <Field label="Chemical formula" value={formula} onInput={setFormula} />
      <Field label="Density" value={density} onInput={setDensity}>
        <UnitChoice units={densityUnits} value={unit} onChange={setUnit} />
      </Field>
      <Field
        label="Temperature"
        value={temp}
        onInput={setTemp}
        placeholder={tempUnit === 'K' ? '293.15' : '20'}
      >
        <UnitChoice
          units={temperatureUnits}
          value={tempUnit}
          onChange={setTempUnit}
        />
      </Field>
      <details
        class="vibrations"
        open={vibrations}
        onToggle={(ev) => setVibrations(ev.currentTarget.open)}
      >
        <summary>Atom vibrations (optional)</summary>
        <p class="hint">
          A Debye temperature or a mean-squared displacement (msd, the same as
          Uiso in CIF files) describes how the atoms vibrate. Without one,
          NCrystal uses a Debye temperature of 300 K.
        </p>
        <fieldset class="choice">
          <label>
            <input
              type="radio"
              name="solid-vibrations-of"
              checked={!perElement}
              onChange={() => setPerElement(false)}
            />
            All elements alike
          </label>
          <label>
            <input
              type="radio"
              name="solid-vibrations-of"
              checked={perElement}
              onChange={() => setPerElement(true)}
            />
            Each element separately
          </label>
        </fieldset>
        {perElement ? (
          elements.map((el) => (
            <fieldset
              key={el}
              class="element-vibrations"
              data-testid={`vibrations-${el}`}
            >
              <legend>{el}</legend>
              <VibrationFields
                name={`solid-vibrations-${el}`}
                value={each[el] ?? noVibrationInput}
                onChange={(v) => setEach({ ...each, [el]: v })}
              />
            </fieldset>
          ))
        ) : (
          <VibrationFields
            name="solid-vibrations"
            value={all}
            onChange={setAll}
          />
        )}
      </details>
      <Result
        engine={engine}
        onSelect={onSelect}
        compose={() => {
          const v = vibrations && !perElement ? vibrationOf(all) : undefined;
          return solidCfg({
            formula,
            density: { value: num(density), unit },
            ...(v ? { vibration: v } : {}),
            ...(vibrations && perElement ? { elementVibrations } : {}),
            temperature: quantity(temp, tempUnit),
          });
        }}
      />
    </>
  );
}

function FreeGasForm({
  engine,
  onSelect,
  onGasMix,
}: Props & { onGasMix: () => void }) {
  const [formula, setFormula] = useState('He');
  const [density, setDensity] = useState('0.17');
  const [unit, setUnit] = useState<DensityUnit>('kgm3');
  const [temp, setTemp] = useState('');
  const [tempUnit, setTempUnit] = useState<TemperatureUnit>('K');
  return (
    <>
      <div class="warning" data-testid="freegas-warning">
        <p>
          Most users want a gas mixture instead: it takes the gases with their
          pressure and temperature, and works out the density. A free gas needs
          the density given, and is mostly for tests.
        </p>
        <button type="button" class="enable" onClick={onGasMix}>
          Use a gas mixture
        </button>
      </div>
      <p class="hint">
        Atoms moving freely, without any bonds between them, at a density of
        your choice.
      </p>
      <Field label="Chemical formula" value={formula} onInput={setFormula} />
      <Field label="Density" value={density} onInput={setDensity}>
        <UnitChoice units={densityUnits} value={unit} onChange={setUnit} />
      </Field>
      <Field
        label="Temperature"
        value={temp}
        onInput={setTemp}
        placeholder={tempUnit === 'K' ? '293.15' : '20'}
      >
        <UnitChoice
          units={temperatureUnits}
          value={tempUnit}
          onChange={setTempUnit}
        />
      </Field>
      <Result
        engine={engine}
        onSelect={onSelect}
        compose={() =>
          freeGasCfg({
            formula,
            density: { value: num(density), unit },
            temperature: quantity(temp, tempUnit),
          })
        }
      />
    </>
  );
}

// A component of the mixture, as typed.
interface GasRow {
  formula: string;
  fraction: string;
}

const air: GasRow[] = [{ formula: 'air', fraction: '1' }];

function GasMixForm({ engine, onSelect }: Props) {
  const [rows, setRows] = useState<GasRow[]>(air);
  const [fractions, setFractions] = useState<GasMixSpec['fractions']>('molar');
  const [pressure, setPressure] = useState('');
  const [pressureUnit, setPressureUnit] = useState<PressureUnit>('atm');
  const [temp, setTemp] = useState('');
  const [tempUnit, setTempUnit] = useState<TemperatureUnit>('K');
  const [humidity, setHumidity] = useState('');
  const setRow = (i: number, change: Partial<GasRow>) =>
    setRows(rows.map((r, j) => (j === i ? { ...r, ...change } : r)));
  return (
    <>
      <p class="hint">
        A mixture of gases at a given pressure and temperature, with the density
        of an ideal gas. Give each component by the formula of its molecule
        (e.g. CO2) and its fraction. Dry air ("air") is a ready-made mixture,
        which can only be used on its own.
      </p>
      {rows.map((row, i) => (
        <div class="gas" key={i}>
          <input
            aria-label="Component"
            spellcheck={false}
            autocomplete="off"
            value={row.formula}
            placeholder="formula"
            onInput={(ev) => setRow(i, { formula: ev.currentTarget.value })}
          />
          {rows.length > 1 && (
            <>
              <input
                aria-label="Fraction"
                autocomplete="off"
                value={row.fraction}
                placeholder="fraction"
                onInput={(ev) =>
                  setRow(i, { fraction: ev.currentTarget.value })
                }
              />
              <button
                type="button"
                aria-label="Remove component"
                onClick={() => setRows(rows.filter((_, j) => j !== i))}
              >
                ×
              </button>
            </>
          )}
        </div>
      ))}
      <div class="actions">
        <button
          type="button"
          onClick={() => setRows([...rows, { formula: '', fraction: '' }])}
        >
          Add a component
        </button>
        <button type="button" onClick={() => setRows(air)}>
          Dry air
        </button>
      </div>
      {rows.length > 1 && (
        <fieldset class="choice">
          <legend>Fractions are by</legend>
          {(['molar', 'mass'] as const).map((f) => (
            <label key={f}>
              <input
                type="radio"
                name="fractions"
                checked={fractions === f}
                onChange={() => setFractions(f)}
              />
              {f === 'molar' ? 'number of molecules' : 'mass'}
            </label>
          ))}
        </fieldset>
      )}
      <Field
        label="Pressure"
        value={pressure}
        onInput={setPressure}
        placeholder="1"
      >
        <UnitChoice
          units={pressureUnits}
          value={pressureUnit}
          onChange={setPressureUnit}
        />
      </Field>
      <Field
        label="Temperature"
        value={temp}
        onInput={setTemp}
        placeholder={tempUnit === 'K' ? '293.15' : '20'}
      >
        <UnitChoice
          units={temperatureUnits}
          value={tempUnit}
          onChange={setTempUnit}
        />
      </Field>
      <Field
        label="Relative humidity (%)"
        value={humidity}
        onInput={setHumidity}
        placeholder="0"
      />
      <Result
        engine={engine}
        onSelect={onSelect}
        compose={() =>
          gasMixCfg({
            components: rows.map((r) => ({
              formula: r.formula,
              fraction: num(r.fraction),
            })),
            fractions,
            pressure: quantity(pressure, pressureUnit),
            temperature: quantity(temp, tempUnit),
            ...(humidity.trim()
              ? { relativeHumidity: num(humidity) / 100 }
              : {}),
          })
        }
      />
    </>
  );
}
