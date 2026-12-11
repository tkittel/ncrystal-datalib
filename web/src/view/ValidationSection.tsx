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

import { useMemo } from 'preact/hooks';
import { loadValidation, type ValidationPlot } from '../data/validation';
import type { Engine } from '../engine/api';
import { quoted, withoutStdlib } from '../model/materials';
import { validationGrid, validationPlotSpec } from '../model/validationplot';
import { PlotView } from './PlotView';
import { useEngineCall } from './useengine';

interface Props {
  engine: Engine;
  // Name of a material with validation plots.
  material: string;
  // The cfg-string currently shown on the page (for the same material), and
  // whether it is of a file of the user (in place of the library's).
  cfg: string;
  own: boolean;
  // The address of the page about the given measured data sets.
  dataHref: (keys: string[]) => string;
}

// The validation plots of a material.
export function ValidationSection({
  engine,
  material,
  cfg,
  own,
  dataHref,
}: Props) {
  const { value: data, error } = useEngineCall(
    () => loadValidation(material),
    [material],
  );

  return (
    <section class="validation" data-testid="validation">
      <h2>Validation against measurements</h2>
      <p class="hint">
        Each plot compares the total cross sections of NCrystal (lines) with
        measurements (points). The cfg-string shown above is added as a dashed
        line where it is not one of the plot's own, so that the effect of
        changing it can be seen.
      </p>
      {error && <p class="status" data-state="error">{`Error: ${error}`}</p>}
      {data?.plots.map((plot, i) => (
        <ComparisonPlot
          key={`${data.material}-${i}`}
          engine={engine}
          material={data.material}
          plot={plot}
          cfg={cfg}
          own={own}
          dataHref={dataHref}
        />
      ))}
    </section>
  );
}

interface PlotProps {
  engine: Engine;
  material: string;
  plot: ValidationPlot;
  cfg: string;
  own: boolean;
  dataHref: (keys: string[]) => string;
}

// One comparison plot, with a link to where its data come from. In addition to
// the cfg-strings of the plot, the one currently shown on the page is
// included, so that the effect of changing it can be seen.
function ComparisonPlot({
  engine,
  material,
  plot,
  cfg,
  own,
  dataHref,
}: PlotProps) {
  // (the same cfg-string with and without the prefix of the library is
  // one curve, unless the file is the user's)
  const known = plot.cfgs.some((c) =>
    own ? c.trim() === cfg.trim() : withoutStdlib(c) === withoutStdlib(cfg),
  );
  const grid = useMemo(() => validationGrid(plot), [plot]);
  // (each on its own: the measured data are shown even if a curve fails)
  const curvesOf = async (cfgs: string[], signal: AbortSignal) => {
    const res = await Promise.allSettled(
      cfgs.map(async (c) => ({
        cfg: c,
        xs: await engine.crossSections(c, grid, signal),
      })),
    );
    return {
      curves: res.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : [])),
      errors: res.flatMap((r, i) =>
        r.status === 'rejected'
          ? [
              `Error in ${quoted(cfgs[i] as string)}: ${(r.reason as Error).message}`,
            ]
          : [],
      ),
    };
  };
  // The curves of the plot are not made again when the cfg-string changes:
  const { value: mine } = useEngineCall(
    (signal) => curvesOf(plot.cfgs, signal),
    [engine, grid],
  );
  const { value: extra } = useEngineCall(
    !known && ((signal) => curvesOf([cfg], signal)),
    [engine, grid, cfg],
  );
  // (the curves of the plot and the measured data stay while that of the
  // page is made)
  const curves = useMemo(
    () => mine && [...mine.curves, ...(extra?.curves ?? [])],
    [mine, extra],
  );
  const errors = [...(mine?.errors ?? []), ...(extra?.errors ?? [])];

  const spec = useMemo(
    () =>
      curves &&
      validationPlotSpec(material, plot, curves, known ? undefined : cfg),
    [material, plot, curves, known, cfg],
  );

  return (
    <div class="comparison">
      {errors.map((e) => (
        <p key={e} class="status" data-state="error">
          {e}
        </p>
      ))}
      <PlotView spec={spec} testid="validation-plot" />
      {plot.comment && <p class="comment">Note: {plot.comment}</p>}
      <p class="sources">
        <a href={dataHref(plot.datasets.map((d) => d.key))}>Data sources</a>
        {plot.datasets
          .filter((d) => d.divide_by !== 1)
          .map(
            (d) => ` · ${d.label}: published values divided by ${d.divide_by}`,
          )
          .join('')}
      </p>
    </div>
  );
}
