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

// The data of a validation plot in detail: where each data set (measured
// or not, phonon spectra from which curves are made, and data files from
// elsewhere) comes from, and the terms under which it is shown here.

import type { ComponentChildren } from 'preact';
import type {
  DataFile,
  DataSource,
  Dataset,
  Quantity,
  Terms,
  VDOSData,
} from '../data/validation';
import {
  datasetTemperatures,
  gdosLabel,
  soundVelocity,
  vdosOfLabel,
  withCalculated,
} from '../model/validationplot';

interface Props {
  material: string;
  // The plot (counted from 0), of how many, its data sets, phonon spectra,
  // and the data files of the material from elsewhere.
  index: number;
  count: number;
  datasets: Dataset[];
  vdos?: VDOSData[];
  datafiles?: DataFile[];
  // The address of the plots.
  back: string;
}

const issues = 'https://github.com/mctools/ncrystal/issues';

export function PlotSources({
  material,
  index,
  count,
  datasets,
  vdos = [],
  datafiles = [],
  back,
}: Props) {
  return (
    <section class="plotsources" data-testid="plotsources">
      <p>
        <a href={back}>Back to the plots</a>
      </p>
      <h2>
        Data in {count > 1 ? `plot ${index + 1} of ${count}` : 'the plot'} of{' '}
        {material}
      </h2>
      {datasets.map((d) => (
        <Details key={`${d.source.library}-${d.source.id}`} dataset={d} />
      ))}
      {vdos.map((v) => (
        <Entry
          key={`vdos-${v.source.id}-${v.element}`}
          title={withCalculated(v)}
          src={v.source}
          calculated={v.calculated}
        >
          {row(
            'Use',
            `Phonon spectrum of ${v.element}, from which curves are made.`,
          )}
        </Entry>
      ))}
      {datafiles.map((f) => {
        const use = row(
          'Use',
          <>
            {link(
              `${import.meta.env.BASE_URL}validation/${f.name}`,
              'Data file',
            )}{' '}
            whose curves are shown: {f.reason}
          </>,
        );
        const title = `${f.label} (data file)`;
        return f.source ? (
          <Entry
            key={`file-${f.name}`}
            title={title}
            src={f.source}
            calculated={null}
          >
            {use}
          </Entry>
        ) : (
          <div key={`file-${f.name}`} class="dataset" data-testid="dataset">
            <h3>{title}</h3>
            <dl>
              {use}
              {row('Origin', 'This repository, under its licence.')}
            </dl>
          </div>
        );
      })}
      <div class="smallprint">
        <h3>Terms of use</h3>
        <p>
          Experimental and reference data used for modelling and validation are
          reproduced here for scientific purposes. NCrystal claims no ownership
          of these data, and they are not covered by the Apache 2.0 licence of
          NCrystal and of this website. Each data set is reproduced under the
          terms stated for it above: a licence, the citation of the publication
          its values come from, or a personal communication from one of its
          authors. Please cite the original source, and consult it for any terms
          governing reuse.
        </p>
        <p>
          The data are provided as is, without warranty of any kind. Values may
          have been digitised or processed from the original publications, and
          may contain errors introduced in that process. All values were
          reformatted, and converted to the units of the plot. Refer to the
          original sources for authoritative values.
        </p>
        <p>
          If you are a rights holder and have concerns about the inclusion of
          any data, please{' '}
          <a href={issues} target="_blank" rel="noreferrer">
            open an issue
          </a>
          , and we will review it promptly.
        </p>
      </div>
    </section>
  );
}

function link(url: string, text: string) {
  return (
    <a href={url} target="_blank" rel="noreferrer">
      {text}
    </a>
  );
}

const row = (label: string, content: ComponentChildren) => (
  <>
    <dt>{label}</dt>
    <dd>{content}</dd>
  </>
);

// Where data comes from (with the rows given), and its terms.
function Entry({
  title,
  src,
  calculated,
  children,
}: {
  title: string;
  src: DataSource;
  calculated: string | null;
  children?: ComponentChildren;
}) {
  return (
    <div class="dataset" data-testid="dataset">
      <h3>{title}</h3>
      <dl>
        {calculated && row('Calculated', 'Values which are not measured.')}
        {children}
        {row(
          'Authors',
          <>
            {src.authors.join(', ')}
            {src.title && <>: &ldquo;{src.title}&rdquo;</>}
          </>,
        )}
        {src.publications.map((p) =>
          row(
            'Publication',
            <>
              {p.text}
              {p.doi && (
                <> ({link(`https://doi.org/${p.doi}`, `doi:${p.doi}`)})</>
              )}
              {p.note && ` [${p.note}]`}
            </>,
          ),
        )}
        {src.library === 'EXFOR' &&
          src.url &&
          row(
            'EXFOR',
            <>
              {link(src.url, `EXFOR ${src.id}`)}, entry last updated{' '}
              {src.updated}, of the EXFOR library maintained by the
              International Network of Nuclear Reaction Data Centres (NRDC) and
              published by the IAEA Nuclear Data Section.
            </>,
          )}
        {src.origin && row('Origin', src.origin)}
        {row('Terms', <TermsText terms={src.terms} />)}
      </dl>
    </div>
  );
}

function Details({ dataset }: { dataset: Dataset }) {
  const temps = datasetTemperatures(dataset);
  const gdos = [
    ...new Set(
      dataset.series.flatMap((s) => (s.gdos ? gdosLabel(s.gdos) : [])),
    ),
  ];
  return (
    <Entry
      title={withCalculated(dataset)}
      src={dataset.source}
      calculated={dataset.calculated}
    >
      {dataset.note && row('Note', dataset.note)}
      {dataset.line && row('Drawn as a line', dataset.line_reason)}
      {dataset.branch_reason &&
        row('Labels of branches', dataset.branch_reason)}
      {dataset.vdos_of &&
        row('Phonon spectra', vdosOfLabel(dataset).replace('VDOS of ', ''))}
      {temps &&
        row(dataset.series.length > 1 ? 'Temperatures' : 'Temperature', temps)}
      {dataset.divide_by !== 1 &&
        row(
          'Per atom',
          `Published values divided by ${dataset.divide_by} to get values per atom.`,
        )}
      {dataset.target && row('Target', dataset.target)}
      {dataset.element && row('Atoms', dataset.element)}
      {gdos.length > 0 && row('Compared with', gdos.join('; '))}
      {dataset.quantity === 'sound_velocity' &&
        row(
          'Sound velocities',
          dataset.series
            .map((s) =>
              [s.branch, s.direction, s.method, soundVelocity(s)]
                .filter(Boolean)
                .join(' '),
            )
            .join('; '),
        )}
      {conversions[dataset.quantity] &&
        row('Converted', conversions[dataset.quantity])}
      {(dataset.quantity === 'heat_capacity' ||
        dataset.quantity === 'entropy') &&
        row('Electronic contribution', <Gamma dataset={dataset} />)}
    </Entry>
  );
}

// How measured values were converted to those of the plots (besides values
// per atom).
const conversions: Partial<Record<Quantity, string>> = {
  heat_capacity:
    'Divided by the gas constant R, to get heat capacities per atom in units of the Boltzmann constant.',
  entropy:
    'Divided by the gas constant R, to get entropies per atom in units of the Boltzmann constant.',
  debye_waller_b:
    'Debye–Waller factors B converted to mean squared displacements along a direction, with B = 8π²⟨u²⟩.',
  dos: 'Scaled to the area of the curve of NCrystal over the energies measured.',
  gdos: 'Scaled to the area of the curve of NCrystal over the energies measured.',
  sound_velocity:
    'Drawn as E = ħvq, with q from the lattice of the material at the end of the direction.',
};

function Gamma({ dataset }: { dataset: Dataset }) {
  const { gamma, gamma_reference: ref, gamma_reason: reason } = dataset;
  const why = reason && ` ${reason}`;
  const source = ref && (
    <>
      {' '}
      (γ from{' '}
      {link(ref.startsWith('http') ? ref : `https://doi.org/${ref}`, ref)})
    </>
  );
  if (!gamma) return <>Not subtracted.{why}</>;
  const [lo, hi] = gamma;
  if (!hi) return <>None (γ = 0).{why}</>;
  return (
    <>
      γT subtracted, with γ from {lo} to {hi} J/(K² mol) (half the range in the
      uncertainties){source}.{why}
    </>
  );
}

function TermsText({ terms }: { terms: Terms }) {
  const told = terms.by && (
    <>
      Personal communication from {terms.by}
      {terms.year && ` (${terms.year})`}.
    </>
  );
  if (terms.url)
    return (
      <>
        Licence: {link(terms.url, terms.label)}
        {terms.stated_at && (
          <>, as stated at {link(terms.stated_at, terms.stated_at)}</>
        )}
        . {told}
      </>
    );
  return told || <>{terms.label} cited above.</>;
}
