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
import {
  type Dataset,
  loadValidation,
  type ValidationPlot,
} from '../data/validation';
import type { Engine } from '../engine/api';
import { quoted, withoutStdlib } from '../model/materials';
import {
  seriesLabels,
  validationGrid,
  validationPlotSpec,
} from '../model/validationplot';
import { PlotSources } from './PlotSources';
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
  // The plot (counted from 0) whose measured data are shown in detail in
  // place of the plots, if any, and the address of that view (or of the
  // plots, for undefined).
  sources?: number;
  href: (plot?: number) => string;
}

// The validation plots of a material.
export function ValidationSection({
  engine,
  material,
  cfg,
  own,
  sources,
  href,
}: Props) {
  const { value: data, error } = useEngineCall(
    () => loadValidation(material),
    [material],
  );

  const detailed = sources === undefined ? undefined : data?.plots[sources];
  if (data && detailed && sources !== undefined)
    return (
      <PlotSources
        material={data.material}
        index={sources}
        count={data.plots.length}
        datasets={detailed.datasets}
        back={href()}
      />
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
          details={href(i)}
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
  // The address of the measured data of the plot in detail.
  details: string;
}

// One comparison plot, with the list of its data sources. In addition to
// the cfg-strings of the plot, the one currently shown on the page is
// included, so that the effect of changing it can be seen.
function ComparisonPlot({
  engine,
  material,
  plot,
  cfg,
  own,
  details,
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
      <ul class="sources">
        {plot.datasets.map((dataset) => (
          <li key={`${dataset.source.library}-${dataset.source.id}`}>
            <Source dataset={dataset} />
          </li>
        ))}
      </ul>
      <p class="sources">
        <a href={details}>More details about the data sources.</a>
      </p>
    </div>
  );
}

// Where a data set comes from.
function Source({ dataset }: { dataset: Dataset }) {
  const src = dataset.source;
  const doi = src.publications[0]?.doi;
  const link =
    src.library === 'EXFOR'
      ? `EXFOR ${src.id}`
      : doi
        ? `doi:${doi}`
        : 'publication';
  return (
    <>
      <strong>{seriesLabels(dataset).join('; ')}</strong>:{' '}
      {src.authors.join(', ')}
      {src.title && `, "${src.title}"`}
      {src.publications[0] && ` (${src.publications[0].text})`}.{' '}
      {src.url && (
        <a href={src.url} target="_blank" rel="noreferrer">
          {link}
        </a>
      )}
      {src.updated && ` (entry last updated ${src.updated})`}
      {src.url && '.'}
      {dataset.divide_by !== 1 &&
        ` Values were divided by ${dataset.divide_by} to get cross sections per atom.`}
    </>
  );
}
