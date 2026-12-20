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

import { useMemo, useState } from 'preact/hooks';
import {
  type Dataset,
  loadValidation,
  type ValidationPlot,
} from '../data/validation';
import type { Engine } from '../engine/api';
import { quoted } from '../model/materials';
import {
  datasetLabel,
  hasExtras,
  hasOld,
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
  // The cfg-string currently shown on the page (for the same material).
  cfg: string;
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
  sources,
  href,
}: Props) {
  const { value: data, error } = useEngineCall(
    () => loadValidation(material),
    [material],
  );
  const [morePlots, setMorePlots] = useState(false);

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
        measurements (points).
      </p>
      {error && <p class="status" data-state="error">{`Error: ${error}`}</p>}
      {data?.plots.map(
        (plot, i) =>
          (morePlots || !plot.extra) && (
            <ComparisonPlot
              key={`${data.material}-${i}`}
              engine={engine}
              material={data.material}
              plot={plot}
              cfg={cfg}
              details={href(i)}
            />
          ),
      )}
      {data?.plots.some((p) => p.extra) && (
        <label class="check">
          <input
            type="checkbox"
            checked={morePlots}
            onChange={(e) => setMorePlots(e.currentTarget.checked)}
          />
          Show more plots
        </label>
      )}
    </section>
  );
}

interface PlotProps {
  engine: Engine;
  material: string;
  plot: ValidationPlot;
  cfg: string;
  // The address of the measured data of the plot in detail.
  details: string;
}

// One comparison plot, with the list of its data sources. On request, the
// cfg-string currently shown on the page is included where it is not one of
// the plot, so that the effect of changing it can be seen.
function ComparisonPlot({ engine, material, plot, cfg, details }: PlotProps) {
  // Whether the cfg-string shown is of the same material as one of the
  // plot, as NCrystal makes the same material object for both (unknown at
  // first):
  const { value: known } = useEngineCall(
    async (signal) => {
      const id = (c: string) =>
        engine.materialId(c, signal).catch(() => undefined);
      const [shown, ...ids] = await Promise.all(
        [cfg, ...plot.cfgs, ...plot.extra_cfgs].map(id),
      );
      return shown !== undefined && ids.includes(shown);
    },
    [engine, plot, cfg],
  );
  const [current, setCurrent] = useState(false);
  const grid = useMemo(() => validationGrid(plot), [plot]);
  const { value: extra, error: extraError } = useEngineCall(
    current &&
      known === false &&
      (async (signal) => ({
        cfg,
        xs: await engine.crossSections(cfg, grid, signal),
      })),
    [engine, grid, cfg],
  );
  const [all, setAll] = useState(false);
  const [old, setOld] = useState(true);
  const checks = [
    hasOld(plot) && (
      <label key="old" class="check">
        <input
          type="checkbox"
          checked={old}
          onChange={(e) => setOld(e.currentTarget.checked)}
        />
        Show old curves
      </label>
    ),
    known === false && (
      <label key="current" class="check">
        <input
          type="checkbox"
          checked={current}
          onChange={(e) => setCurrent(e.currentTarget.checked)}
        />
        Show current cfg-string
      </label>
    ),
    hasExtras(plot) && (
      <label key="all" class="check">
        <input
          type="checkbox"
          checked={all}
          onChange={(e) => setAll(e.currentTarget.checked)}
        />
        Show more data sets
      </label>
    ),
  ].filter(Boolean);
  const spec = useMemo(
    () => ({
      ...validationPlotSpec(material, plot, all, extra, old),
      legendRoom: checks.length,
    }),
    [material, plot, all, extra, old, checks.length],
  );
  const errors = [
    ...plot.curves.flatMap((c) =>
      c.error ? [`Error in ${quoted(c.cfg)}: ${c.error}`] : [],
    ),
    ...(current && extraError
      ? [`Error in ${quoted(cfg)}: ${extraError}`]
      : []),
  ];

  return (
    <div class="comparison" data-testid="comparison">
      {errors.map((e) => (
        <p key={e} class="status" data-state="error">
          {e}
        </p>
      ))}
      <PlotView
        spec={spec}
        testid="validation-plot"
        legendControls={checks.length > 0 && checks}
      />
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
      <strong>{datasetLabel(dataset)}</strong>: {src.authors.join(', ')}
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
