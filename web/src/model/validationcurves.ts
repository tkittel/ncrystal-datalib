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

// The curves of NCrystal in the validation plots, and what is made from the
// measured data with NCrystal (the scales of densities of states, and
// apparent Debye temperatures), when the site is built (see
// scripts/validationcurves.ts). Any failure is an error.

import {
  type DataSeries,
  type Dataset,
  type DebyePoints,
  type FromVDOS,
  type GDOSParams,
  isThermoKind,
  type MadeOfSeries,
  type SitePlots,
  type ThermoKind,
  type ValidationCurve,
} from '../data/validation';
import type { AtomThermo, SiteUij } from '../engine/api';
import type { Core } from '../engine/core';
import { cfgText, withDataName, withParam } from './cfgparams';
import { quoted } from './materials';
import {
  areaBetween,
  braggEdges,
  cfgTemperature,
  gdosLabel,
  linearGrid,
  thinned,
  uijLabel,
  validationEnergies,
} from './validationplot';
import { totalXs } from './xsplot';

export type SitePlot = SitePlots['plots'][number];

// Points just below and above the first Bragg edges are added to the grid,
// and points dropped where lines between the others are within a relative
// tolerance.
const edges = 50;
const tolerance = 1e-3;
// The temperatures of curves against the temperature: as many evenly on a
// logarithmic and on a linear scale, merged, so that the curves are smooth
// on both (and not more, as NCrystal takes some time for each).
const temperatures = 40;
export function temperatureGrid(lo: number, hi: number): number[] {
  const log = linearGrid(Math.log(lo), Math.log(hi), temperatures).map(
    Math.exp,
  );
  const all = [...log, ...linearGrid(lo, hi, temperatures)].sort(
    (a, b) => a - b,
  );
  // (without points closer to the one before than a tenth of both steps)
  const steps = temperatures - 1;
  const [linStep, logStep] = [(hi - lo) / steps, Math.log(hi / lo) / steps];
  return all.filter((t, i) => {
    const before = all[i - 1];
    return (
      before === undefined ||
      t - before > linStep / 10 ||
      Math.log(t / before) > logStep / 10
    );
  });
}
// The number of points of neutron-weighted densities of states.
const gdosPoints = 600;
// The number of points of densities of states below the first tabulated
// one.
const lowPoints = 30;
// Apparent Debye temperatures are only given where a relative change of the
// heat capacity changes them by at most this many times as much: near the
// classical limit, small differences give large ones (at about half the
// Debye temperature, a 1% change of the heat capacity changes it by 3%).
const debyeSensitivity = 3;

const sig = (v: number, digits: number) => +v.toPrecision(digits);

// (what is wrong with the plots, rather than a failure of NCrystal)
class PlotError extends Error {}

function fail(message: string): never {
  throw new PlotError(message);
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

// The apparent Debye temperature of a heat capacity or entropy (per atom,
// in units of the Boltzmann constant) at a temperature (K), or null if there
// is none (heat capacities are below 3, and entropies above 0). With
// sensitive, also null where it is too sensitive to the value (see
// debyeSensitivity).
export function debyeTemp(
  core: Core,
  kind: ThermoKind,
  t: number,
  value: number,
  sensitive = true,
): number | null {
  const step = 1.01;
  const top = kind === 'heat_capacity' ? 3 : Infinity;
  if (!(value > 0 && value * (sensitive ? step : 1) < top)) return null;
  const of = (v: number) =>
    kind === 'heat_capacity'
      ? core.debyeTempFromCv(t, v)
      : core.debyeTempFromEntropy(t, v);
  const td = of(value);
  if (!sensitive) return td;
  const changed = of(value * step);
  return Math.abs(Math.log(td / changed)) <= debyeSensitivity * Math.log(step)
    ? td
    : null;
}

// The sites and components of the anisotropic displacements of the data of
// a plot (one of each).
function uijOfData(plot: SitePlot): DataSeries[] {
  const all = plot.datasets.flatMap((d) => d.series);
  return all.filter(
    (s, i) => all.findIndex((o) => uijLabel(o) === uijLabel(s)) === i,
  );
}

// The parameters of the neutron-weighted densities of states of the data of
// a plot (one of each).
function gdosOfData(plot: SitePlot): GDOSParams[] {
  const all = plot.datasets.flatMap((d) =>
    d.series.flatMap((s) => s.gdos ?? []),
  );
  return all.filter(
    (g, i) => all.findIndex((o) => gdosLabel(o) === gdosLabel(g)) === i,
  );
}

const uijComponents = ['U11', 'U22', 'U33', 'U12', 'U13', 'U23'];

// The index of the site of anisotropic displacements of the data in the
// sites of a material, and that of the position of the data among those of
// the site (the first, the representative one, if not given), or what is
// wrong.
function siteAt(sites: SiteUij[], s: DataSeries): [number, number] | string {
  const near = (a: number, b: number) =>
    Math.abs(a - b - Math.round(a - b)) < 1e-4;
  const of = sites
    .map((site, i) => ({ site, i }))
    .filter(
      ({ site }) =>
        site.label === s.site &&
        (!s.position ||
          site.positions.some((p) =>
            p.every((v, k) => near(v, s.position?.[k] ?? 0)),
          )),
    );
  const [found, another] = of;
  if (!found) return `no site of ${uijLabel(s).replace(/ \S+$/, '')}`;
  if (another) return `several sites of ${s.site}: give "position"`;
  const { site, i } = found;
  if (site.uij.some((u) => !u)) return `no uij for ${s.site} in the data file`;
  const at = s.position
    ? site.positions.findIndex((p) =>
        p.every((v, k) => near(v, s.position?.[k] ?? 0)),
      )
    : 0;
  return [i, at];
}

// The values of a heat capacity or entropy plot of a kind of atom.
const thermoValues = (
  kind: ThermoKind,
  a: Pick<AtomThermo, 'cv' | 'entropy'>,
) => (kind === 'heat_capacity' ? a.cv : a.entropy);

// A curve of a heat capacity or entropy plot, of values per atom of the
// material at temperatures.
function thermoCurve(
  core: Core,
  kind: ThermoKind,
  ts: number[],
  values: number[],
): Pick<ValidationCurve, 'x' | 'y' | 'debye'> {
  return {
    x: ts.map((t) => sig(t, 6)),
    y: values.map((v) => sig(v, 6)),
    debye: ts.map((t, i) => {
      const td = debyeTemp(core, kind, t, values[i] as number);
      return td === null ? null : sig(td, 6);
    }),
  };
}

// The curves of a cfg-string in a plot (one for each kind of atom in plots
// of each). With partial, those of sites without uij are left out.
export function curves(
  core: Core,
  plot: SitePlot,
  cfg: string,
  partial = false,
): ValidationCurve[] {
  try {
    const temperature = cfgTemperature(core.decodeCfg(cfg)) ?? null;
    const curve = { cfg, element: null, temperature };
    const temps = () => temperatureGrid(plot.xmin ?? 0, plot.xmax ?? 0);
    switch (plot.kind) {
      case 'total_xs': {
        const info = core.materialInfo(cfg, { maxPlanes: edges });
        const ekin = validationEnergies(plot, braggEdges(info, edges));
        const xs = totalXs(core.crossSections(cfg, ekin));
        const keep = thinned(ekin, xs, tolerance);
        // (enough digits to keep the points at Bragg edges apart)
        return [
          {
            ...curve,
            x: keep.map((i) => sig(ekin[i] as number, 10)),
            y: keep.map((i) => sig(xs[i] as number, 6)),
          },
        ];
      }
      case 'heat_capacity':
      case 'entropy': {
        const kind = plot.kind;
        const ts = temps();
        const atoms = core.atomThermo(cfg, ts);
        const values = ts.map((_, i) =>
          atoms.reduce(
            (sum, a) => sum + a.fraction * (thermoValues(kind, a)[i] ?? 0),
            0,
          ),
        );
        return [{ ...curve, ...thermoCurve(core, kind, ts, values) }];
      }
      case 'msd': {
        const ts = temps();
        return core.atomThermo(cfg, ts).map((a) => ({
          ...curve,
          element: a.label,
          x: ts.map((t) => sig(t, 6)),
          y: a.msd.map((m) => sig(m, 6)),
        }));
      }
      case 'vdos': {
        const atoms = core.atomVDOS(cfg);
        // Those of all atoms as weighted in the data (in meV, with unit
        // area, up to where their broadening ends):
        const top = 1000 * Math.max(0, ...atoms.flatMap((a) => a.energy));
        const weighted = gdosOfData(plot).map((g) => {
          const end = top + 1.5 * Math.max(0, g.fwhm[0] + g.fwhm[1] * top);
          const x = linearGrid(0, end, gdosPoints);
          const y = core.gdos(
            cfg,
            x.map((e) => e / 1000),
            g.xs,
            [g.fwhm[0] / 1000, g.fwhm[1]],
            [g.q[0], 1000 * g.q[1]],
          );
          return {
            ...curve,
            element: gdosLabel(g),
            x: x.map((e) => sig(e, 6)),
            y: y.map((d) => sig(d / 1000, 6)),
          };
        });
        // Those of each kind of atom, unless all data is of all atoms:
        if (weighted.length && plot.datasets.every((d) => !d.element))
          return weighted;
        // (in meV, with unit area, with the density below the first
        // tabulated point as NCrystal takes it, proportional to the square
        // of the energy: see the NCMAT format)
        const each = atoms.map((a) => {
          const [e0 = 0, d0 = 0] = [a.energy[0], a.density[0]];
          const below = linearGrid(0, e0, lowPoints).slice(0, -1);
          const x = [...below, ...a.energy].map((e) => 1000 * e);
          const y = [...below.map((e) => d0 * (e / e0) ** 2), ...a.density];
          const area = areaBetween(x, y, -Infinity, Infinity);
          return {
            ...curve,
            element: a.label,
            x: x.map((e) => sig(e, 6)),
            y: y.map((d) => sig(d / area, 6)),
            tabulated: below.length,
          };
        });
        return [...each, ...weighted];
      }
      case 'uij': {
        const ts = temps();
        const tokens = core.tokeniseCfg(cfg);
        const sites = core.siteUij(
          ts.map((t) => cfgText(withParam(tokens, 'temp', `${t}K`))),
        );
        return uijOfData(plot).flatMap((s) => {
          const found = siteAt(sites, s);
          if (typeof found === 'string')
            return partial ? [] : fail(`${quoted(cfg)}: ${found}`);
          const [i, at] = found;
          const k = uijComponents.indexOf(s.component ?? '');
          return {
            ...curve,
            element: uijLabel(s),
            x: ts.map((t) => sig(t, 6)),
            y: (sites[i]?.uij ?? []).map((u) =>
              sig(u?.[at]?.[k] ?? Number.NaN, 6),
            ),
          };
        });
      }
      case 'dispersion':
        return [];
    }
  } catch (e) {
    if (e instanceof PlotError) throw e;
    return fail(`NCrystal fails for ${quoted(cfg)}: ${message(e)}`);
  }
}

// Checks that the cfg-strings which calculated phonon dispersions of a plot
// are tied to have phonon spectra.
export function checkVDOSOf(core: Core, material: string, plot: SitePlot) {
  for (const d of plot.datasets) {
    const cfg = d.vdos_of?.cfg;
    if (cfg === undefined) continue;
    let found: number;
    try {
      found = core.atomVDOS(cfg).length;
    } catch (e) {
      return fail(`NCrystal fails for ${quoted(cfg)}: ${message(e)}`);
    }
    if (!found)
      fail(`${material}: no phonon spectra in ${quoted(cfg)} (of ${d.label})`);
  }
}

// What is made from the measured data of a plot (see DataSeries), given its
// curves.
export function madeOfData(
  core: Core,
  material: string,
  plot: SitePlot,
  made: ValidationCurve[],
): MadeOfSeries[][] {
  const first = plot.cfgs[0];
  const atomCurve = (element: string | null) =>
    made.find((c) => c.cfg === first && c.element === element) ??
    fail(
      `${material}: data of ${element}, which is not in ${quoted(first ?? '')}`,
    );
  const ofSeries = (d: Dataset, s: DataSeries): MadeOfSeries => {
    switch (plot.kind) {
      case 'msd':
        atomCurve(d.element);
        return {};
      case 'uij':
        atomCurve(uijLabel(s));
        return {};
      case 'dispersion':
        return d.quantity === 'sound_velocity'
          ? { qunit: directionUnit(core, material, plot, s) }
          : {};
      case 'vdos': {
        const c = atomCurve(s.gdos ? gdosLabel(s.gdos) : d.element);
        const [lo, hi] = [s.x[0] ?? 0, s.x.at(-1) ?? 0];
        const area = areaBetween(s.x, s.y, lo, hi);
        if (!(area > 0))
          fail(`${material}: no positive area of the data of ${d.label}`);
        return { scale: sig(areaBetween(c.x, c.y, lo, hi) / area, 6) };
      }
      case 'heat_capacity':
      case 'entropy': {
        const kind = plot.kind;
        const debye: DebyePoints = { y: [], low: [], high: [] };
        s.x.forEach((t, i) => {
          const [v, err] = [s.y[i] as number, s.y_err?.[i] ?? 0];
          const td = debyeTemp(core, kind, t, v);
          // (a larger value has a lower Debye temperature)
          const low = debyeTemp(core, kind, t, v + err, false);
          const high = debyeTemp(core, kind, t, v - err, false);
          const ok = td !== null && low !== null && high !== null;
          debye.y.push(ok ? sig(td, 6) : null);
          debye.low.push(ok ? sig(low, 6) : null);
          debye.high.push(ok ? sig(high, 6) : null);
        });
        return { debye };
      }
      case 'total_xs':
        return {};
    }
  };
  return plot.datasets.map((d) => d.series.map((s) => ofSeries(d, s)));
}

// The length (1/Å) of the wave vector at a reduced wave vector of 1 along
// the direction of a sound velocity: 2π/d of the planes of the smallest
// whole multiple of its vector (reciprocal lattice units), divided by that
// multiple.
function directionUnit(
  core: Core,
  material: string,
  plot: SitePlot,
  s: DataSeries,
): number {
  const end = plot.direction_vectors[s.direction ?? ''] ?? [0, 0, 0];
  for (let m = 1; m <= 24; m++) {
    const hkl = end.map((v) => v * m);
    if (hkl.every((v) => Math.abs(v - Math.round(v)) < 1e-6)) {
      const whole = hkl.map(Math.round) as [number, number, number];
      try {
        const d = core.dspacing(`stdlib::${material}`, whole);
        return sig((2 * Math.PI) / (d * m), 6);
      } catch (e) {
        return fail(
          `${material}: NCrystal fails for the d-spacing of (${whole.join(', ')}): ${message(e)}`,
        );
      }
    }
  }
  return fail(
    `${material}: no whole multiple of the vector of ${s.direction}: ${end.join(', ')}`,
  );
}

// The curves of another data file (with the given data name) for those of
// a plot which are of the data file of the material (with its name swapped,
// as NCrystal splits the cfg-string), else null (as for uij it does not
// have).
export function swappedCurves(
  core: Core,
  material: string,
  plot: SitePlot,
  cfgs: string[],
  made: ValidationCurve[],
  dataName: string,
): (ValidationCurve | null)[] {
  const swapped = new Map<string, ValidationCurve[]>();
  for (const cfg of cfgs) {
    const tokens = core.tokeniseCfg(cfg);
    if (!tokens.phases.length && core.decodeCfg(cfg).textDataName === material)
      swapped.set(
        cfg,
        curves(core, plot, withDataName(tokens, dataName), true),
      );
  }
  return made.map(
    (c) => swapped.get(c.cfg)?.find((o) => o.element === c.element) ?? null,
  );
}

// The curves of the previous version of the data file of a material (see
// swappedCurves).
export function oldCurves(
  core: Core,
  material: string,
  plot: SitePlot,
  cfgs: string[],
  made: ValidationCurve[],
): (ValidationCurve | null)[] {
  return swappedCurves(core, material, plot, cfgs, made, `old/${material}`);
}

// The curves made from phonon spectra of a plot of heat capacities or
// entropies (one, of all atoms weighted by their fractions in the material)
// or of mean squared displacements (one for each kind of atom).
export function vdosCurves(
  core: Core,
  material: string,
  plot: SitePlot,
  set: FromVDOS,
): ValidationCurve[] {
  const ts = temperatureGrid(plot.xmin ?? 0, plot.xmax ?? 0);
  const x = ts.map((t) => sig(t, 6));
  const atoms = core.atomThermo(plot.cfgs[0] ?? '', [ts[0] ?? 1]);
  const labels = set.parts.map((v) => v.label).join(', ');
  const thermo = set.parts.map((v) => {
    const atom =
      atoms.find((a) => a.label === v.element) ??
      fail(`${material}: phonon spectrum of ${v.element}, which it has not`);
    try {
      const energies = v.x.map((e) => e / 1000);
      return { atom, ...core.vdosThermo(energies, v.y, atom.mass, ts) };
    } catch (e) {
      return fail(
        `${material}: NCrystal fails for the phonon spectrum of ${v.label}: ${message(e)}`,
      );
    }
  });
  const curve = { cfg: '', temperature: null, x };
  const kind = plot.kind;
  if (!isThermoKind(kind))
    return thermo.map((t) => ({
      ...curve,
      element: t.atom.label,
      y: t.msd.map((m) => sig(m, 6)),
    }));
  const lacking = atoms.filter((a) => !thermo.some((t) => t.atom === a));
  if (lacking.length)
    fail(
      `${material}: no phonon spectrum of ${lacking.map((a) => a.label).join(', ')} with those of ${labels}`,
    );
  const values = ts.map((_, i) =>
    thermo.reduce(
      (sum, t) => sum + t.atom.fraction * (thermoValues(kind, t)[i] ?? 0),
      0,
    ),
  );
  return [
    {
      ...curve,
      element: null,
      ...thermoCurve(core, kind, ts, values),
    },
  ];
}
