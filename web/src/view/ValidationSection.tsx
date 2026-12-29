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
  type DataFile,
  type DataSource,
  isThermoKind,
  loadValidation,
  type ValidationPlot,
} from '../data/validation';
import type { Engine } from '../engine/api';
import { quoted } from '../model/materials';
import {
  datasetLabel,
  hasExtras,
  hasOld,
  notAboveZero,
  plotSummary,
  validationGrid,
  validationPlotSpec,
  withCalculated,
  withoutDebye,
} from '../model/validationplot';
import { PlotGuide } from './PlotGuide';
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

  const detailed = sources === undefined ? undefined : data?.plots[sources];
  if (data && detailed && sources !== undefined)
    return (
      <PlotSources
        material={data.material}
        index={sources}
        count={data.plots.length}
        datasets={detailed.datasets}
        vdos={detailed.from_vdos.flatMap((f) => f.parts)}
        datafiles={data.datafiles}
        back={href()}
      />
    );
  return (
    <section class="validation" data-testid="validation">
      <h2>Validation against measurements</h2>
      {error && <p class="status" data-state="error">{`Error: ${error}`}</p>}
      {data && data.plots.length > 1 && (
        <ol class="overview" data-testid="validation-overview">
          {data.plots.map((plot, i) => (
            <li key={`${data.material}-${i}`}>
              <button
                type="button"
                class="link"
                onClick={() =>
                  document
                    .getElementById(plotId(i))
                    ?.scrollIntoView({ block: 'start' })
                }
              >
                {plotSummary(plot)}
              </button>
            </li>
          ))}
        </ol>
      )}
      {data?.plots.map((plot, i) => (
        <ComparisonPlot
          key={`${data.material}-${i}`}
          id={plotId(i)}
          engine={engine}
          material={data.material}
          plot={plot}
          datafiles={data.datafiles}
          cfg={cfg}
          details={href(i)}
        />
      ))}
    </section>
  );
}

// (the element of a plot, for the overview)
const plotId = (i: number) => `validation-plot-${i + 1}`;

interface PlotProps {
  id: string;
  engine: Engine;
  material: string;
  plot: ValidationPlot;
  // (of the material)
  datafiles: DataFile[];
  cfg: string;
  // The address of the data of the plot in detail.
  details: string;
}

// One comparison plot, with the list of its data sources and the guide to
// its kind, both folded. On request, the cfg-string currently shown on the
// page is included where it is not one of the plot, so that the effect of
// changing it can be seen.
function ComparisonPlot({
  id,
  engine,
  material,
  plot,
  datafiles,
  cfg,
  details,
}: PlotProps) {
  // Whether the cfg-string shown is of the same material as one of the
  // plot, as NCrystal makes the same material object for both (unknown at
  // first). (only cross sections are calculated on the page)
  const { value: known } = useEngineCall(
    plot.kind === 'total_xs' &&
      (async (signal) => {
        const id = (c: string) =>
          engine.materialId(c, signal).catch(() => undefined);
        const [shown, ...ids] = await Promise.all(
          [cfg, ...plot.cfgs, ...plot.extra_cfgs].map(id),
        );
        return shown !== undefined && ids.includes(shown);
      }),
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
  const [debye, setDebye] = useState(false);
  const checks = [
    isThermoKind(plot.kind) && (
      <label key="debye" class="check">
        <input
          type="checkbox"
          checked={debye}
          onChange={(e) => setDebye(e.currentTarget.checked)}
        />
        Show apparent Debye temperature
      </label>
    ),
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
    hasExtras(plot, datafiles) && (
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
      ...validationPlotSpec(material, plot, all, extra, old, debye, datafiles),
      legendRoom: checks.length,
    }),
    [material, plot, all, extra, old, debye, datafiles, checks.length],
  );
  const offAxis = debye ? 0 : notAboveZero(plot, all);
  const leftOut = debye ? withoutDebye(plot, all) : 0;
  const sources: SourceProps[] = [
    ...plot.datasets.map((d) => ({
      key: `${d.source.library}-${d.source.id}`,
      label: datasetLabel(d),
      src: d.source,
      divideBy: d.divide_by,
    })),
    ...plot.from_vdos
      .flatMap((f) => f.parts)
      .map((v) => ({
        key: `vdos-${v.source.id}-${v.element}`,
        label: `${withCalculated(v)}, phonon spectrum of ${v.element}`,
        src: v.source,
      })),
    ...datafiles.map((f) => ({
      key: `file-${f.name}`,
      label: `${f.label} (data file)`,
      src: f.source,
      file: f,
    })),
  ];
  return (
    <div class={`comparison ${plot.kind}`} id={id} data-testid="comparison">
      {current && extraError && (
        <p class="status" data-state="error">
          {`Error in ${quoted(cfg)}: ${extraError}`}
        </p>
      )}
      <PlotView
        spec={spec}
        testid="validation-plot"
        legendControls={checks.length > 0 && checks}
      />
      {plot.kind === 'heat_capacity' && (
        <p class="comment" data-testid="heat-capacity-note">
          Curves: harmonic C<sub>V</sub> from the VDOS. Points: measured C
          <sub>P</sub>. Expected to match from where electronic (and magnetic)
          contributions are negligible up to about the Debye temperature; above
          it, C<sub>P</sub> exceeds C<sub>V</sub>.
        </p>
      )}
      {leftOut > 0 && (
        <p class="comment" data-testid="debye-left-out">
          {leftOut} measured point{leftOut > 1 ? 's' : ''} without a meaningful
          apparent Debye temperature {leftOut > 1 ? 'are' : 'is'} not shown (see
          the guide).
        </p>
      )}
      {offAxis > 0 && (
        <p class="comment" data-testid="not-above-zero">
          {offAxis} measured point{offAxis > 1 ? 's' : ''} ≤ 0 not shown on
          logarithmic axes.
        </p>
      )}
      {plot.no_data_reason && (
        <p class="comment" data-testid="no-data">
          No measured data: {plot.no_data_reason}
        </p>
      )}
      {plot.comment && <p class="comment">Note: {plot.comment}</p>}
      {sources.length > 0 && (
        <details class="sources" data-testid="plot-sources">
          <summary>Data sources ({sources.length})</summary>
          <ul class="sources">
            {sources.map((item) => (
              <li key={item.key}>
                <Source {...item} />
              </li>
            ))}
          </ul>
          <p class="sources">
            <a href={details}>More details about the data sources.</a>
          </p>
        </details>
      )}
      <PlotGuide kind={plot.kind} />
    </div>
  );
}

interface SourceProps {
  key: string;
  label: string;
  // (null for data files of this repository)
  src: DataSource | null;
  divideBy?: number;
  file?: DataFile;
}

// Where data comes from.
function Source({ label, src, divideBy = 1, file }: SourceProps) {
  const reason = file && (
    <>
      {' '}
      {file.reason}{' '}
      <a href={`${import.meta.env.BASE_URL}validation/${file.name}`}>
        Data file
      </a>
      {src ? '.' : ' of this repository.'}
    </>
  );
  if (!src)
    return (
      <>
        <strong>{label}</strong>:{reason}
      </>
    );
  const doi = src.publications[0]?.doi;
  const link =
    src.library === 'EXFOR'
      ? `EXFOR ${src.id}`
      : doi
        ? `doi:${doi}`
        : 'publication';
  return (
    <>
      <strong>{label}</strong>: {src.authors.join(', ')}
      {src.title && `, "${src.title}"`}
      {src.publications[0] && ` (${src.publications[0].text})`}.{' '}
      {src.url && (
        <a href={src.url} target="_blank" rel="noreferrer">
          {link}
        </a>
      )}
      {src.updated && ` (entry last updated ${src.updated})`}
      {src.url && '.'}
      {divideBy !== 1 &&
        ` Values were divided by ${divideBy} to get values per atom.`}
      {reason}
    </>
  );
}
