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

// The measured data of a validation plot in detail: where each data set
// comes from, and the terms under which it is shown here.

import type { ComponentChildren } from 'preact';
import type { Dataset, Terms } from '../data/validation';
import { datasetTemperatures } from '../model/validationplot';

interface Props {
  material: string;
  // The plot (counted from 0), of how many, and its data sets.
  index: number;
  count: number;
  datasets: Dataset[];
  // The address of the plots.
  back: string;
}

const forum = 'https://github.com/mctools/ncrystal/discussions';

export function PlotSources({ material, index, count, datasets, back }: Props) {
  return (
    <section class="plotsources" data-testid="plotsources">
      <p>
        <a href={back}>Back to the plots</a>
      </p>
      <h2>
        Measured data in{' '}
        {count > 1 ? `plot ${index + 1} of ${count}` : 'the plot'} of {material}
      </h2>
      {datasets.map((d) => (
        <Details key={`${d.source.library}-${d.source.id}`} dataset={d} />
      ))}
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
          reformatted, and converted to eV and barn per atom. Refer to the
          original sources for authoritative values.
        </p>
        <p>
          If you are a rights holder and have concerns about the inclusion of
          any data, please open a request in the{' '}
          <a href={forum} target="_blank" rel="noreferrer">
            Discussions forum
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

function Details({ dataset }: { dataset: Dataset }) {
  const src = dataset.source;
  const temps = datasetTemperatures(dataset);
  const row = (label: string, content: ComponentChildren) => (
    <>
      <dt>{label}</dt>
      <dd>{content}</dd>
    </>
  );
  return (
    <div class="dataset" data-testid="dataset">
      <h3>{dataset.label}</h3>
      <dl>
        {dataset.note && row('Note', dataset.note)}
        {temps &&
          row(
            dataset.series.length > 1 ? 'Temperatures' : 'Temperature',
            temps,
          )}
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
        {dataset.divide_by !== 1 &&
          row(
            'Per atom',
            `Published values divided by ${dataset.divide_by} to get values per atom.`,
          )}
        {row('Terms', <TermsText terms={src.terms} />)}
      </dl>
    </div>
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
