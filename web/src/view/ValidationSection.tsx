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

import { useEffect, useMemo, useState } from 'preact/hooks';
import {
  type Dataset,
  loadValidation,
  type MaterialValidation,
  type ValidationPlot,
} from '../data/validation';
import type { Engine } from '../engine/api';
import { quoted, withoutStdlib } from '../model/materials';
import {
  seriesLabels,
  validationGrid,
  validationPlotSpec,
} from '../model/validationplot';
import type { CfgXs } from '../model/xsplot';
import { PlotView } from './PlotView';

interface Props {
  engine: Engine;
  // Name of a material with validation plots.
  material: string;
  // The cfg-string currently shown on the page (for the same material), and
  // whether it is of a file of the user (in place of the library's).
  cfg: string;
  own: boolean;
}

// The validation plots of a material.
export function ValidationSection({ engine, material, cfg, own }: Props) {
  const [data, setData] = useState<MaterialValidation>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    let stale = false;
    setData(undefined);
    setError(undefined);
    loadValidation(material).then(
      (d) => stale || setData(d),
      (e: Error) => stale || setError(e.message),
    );
    return () => {
      stale = true;
    };
  }, [material]);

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
        />
      ))}
      {data?.plots.some((p) => p.datasets.some(fromExfor)) && (
        <p class="attribution">
          Measured data with an EXFOR link are from the EXFOR library,
          maintained by the International Network of Nuclear Reaction Data
          Centres (NRDC) and published by the IAEA Nuclear Data Section under
          the CC BY 4.0 licence. Values were converted to eV and barn per atom.
        </p>
      )}
    </section>
  );
}

interface PlotProps {
  engine: Engine;
  material: string;
  plot: ValidationPlot;
  cfg: string;
  own: boolean;
}

// One comparison plot, with the list of its data sources. In addition to
// the cfg-strings of the plot, the one currently shown on the page is
// included, so that the effect of changing it can be seen.
function ComparisonPlot({ engine, material, plot, cfg, own }: PlotProps) {
  // (with the cfg-string they are for)
  const [result, setResult] = useState<{
    cfg: string;
    curves: CfgXs[];
    errors: string[];
  }>();

  // (the same cfg-string with and without the prefix of the library is
  // one curve, unless the file is the user's)
  const known = plot.cfgs.some((c) =>
    own ? c.trim() === cfg.trim() : withoutStdlib(c) === withoutStdlib(cfg),
  );
  useEffect(() => {
    const abort = new AbortController();
    const grid = validationGrid(plot);
    const cfgs = known ? plot.cfgs : [...plot.cfgs, cfg];
    // (each on its own: the measured data are shown even if a curve fails)
    Promise.allSettled(
      cfgs.map(async (c) => ({
        cfg: c,
        xs: await engine.crossSections(c, grid, abort.signal),
      })),
    ).then((res) => {
      if (abort.signal.aborted) return;
      setResult({
        cfg,
        curves: res.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : [])),
        errors: res.flatMap((r, i) =>
          r.status === 'rejected'
            ? [
                `Error in ${quoted(cfgs[i] as string)}: ${(r.reason as Error).message}`,
              ]
            : [],
        ),
      });
    });
    return () => abort.abort();
  }, [engine, plot, cfg, known]);
  const { curves, errors = [] } = result?.cfg === cfg ? result : {};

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
    </div>
  );
}

function fromExfor(dataset: Dataset): boolean {
  return dataset.source.library === 'EXFOR';
}

// Where a data set comes from.
function Source({ dataset }: { dataset: Dataset }) {
  const src = dataset.source;
  const link = fromExfor(dataset)
    ? `EXFOR ${src.id}`
    : src.doi
      ? `doi:${src.doi}`
      : 'publication';
  return (
    <>
      <strong>{seriesLabels(dataset).join('; ')}</strong>:{' '}
      {src.authors.join(', ')}
      {src.title && `, "${src.title}"`} ({src.reference}).{' '}
      <a href={src.url} target="_blank" rel="noreferrer">
        {link}
      </a>
      {src.updated && ` (entry last updated ${src.updated})`}. {src.origin}
      {dataset.divide_by !== 1 &&
        ` Values were divided by ${dataset.divide_by} to get cross sections per atom.`}
    </>
  );
}
