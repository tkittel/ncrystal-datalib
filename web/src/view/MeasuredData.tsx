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

// Where the measured data of the validation plots come from, and on which
// basis they are shown here.

import {
  type Basis,
  type DataSource,
  loadDataSources,
} from '../data/validation';
import { useEngineCall } from './useengine';

interface Props {
  // Keys of the data sets to show (all if empty), and the address of the
  // page with all of them.
  keys: string[];
  allHref: string;
}

const forum = 'https://github.com/mctools/ncrystal/discussions';
const exforDictionary = 'https://github.com/IAEA-NDS/exfor_dictionary';

export function MeasuredData({ keys, allHref }: Props) {
  const { value: sources, error } = useEngineCall(loadDataSources, []);
  const shown = Object.entries(sources ?? {}).filter(
    ([k]) => !keys.length || keys.includes(k),
  );
  return (
    <section class="measured" data-testid="measured">
      <h2>Measured data</h2>
      <p>
        Experimental and reference data used for modelling and validation are
        reproduced here for scientific purposes. NCrystal claims no ownership of
        these data, and they are not covered by the Apache 2.0 licence of
        NCrystal and of this website. Each data set is reproduced on the basis
        stated for it below: a licence, the citation of the publication its
        values come from, or a personal communication from one of its authors.
        Please cite the original source, and consult it for any terms governing
        reuse.
      </p>
      <p>
        The data are provided as is, without warranty of any kind. Values may
        have been digitised or processed from the original publications, and may
        contain errors introduced in that process. All values were reformatted,
        and in the plots converted to eV and barn per atom. Refer to the
        original sources for authoritative values.
      </p>
      <p>
        If you are a rights holder and have concerns about the inclusion of any
        data, please open a request in the{' '}
        <a href={forum} target="_blank" rel="noreferrer">
          Discussions forum
        </a>
        , and we will review it promptly.
      </p>
      {error && <p class="status" data-state="error">{`Error: ${error}`}</p>}
      {keys.length > 0 && sources && (
        <p>
          The data of one plot. <a href={allHref}>All measured data</a>
        </p>
      )}
      {shown.map(([key, src]) => (
        <Source key={key} src={src} />
      ))}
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

function Source({ src }: { src: DataSource }) {
  const exfor = src.library === 'EXFOR';
  return (
    <div class="dataset" data-testid="dataset">
      <h3>{src.label}</h3>
      <p>
        {src.authors.join(', ')}
        {src.title && `: "${src.title}"`}
      </p>
      {src.publications.length > 0 && (
        <ul>
          {src.publications.map((p) => (
            <li key={p.text}>
              {p.text}
              {p.doi && (
                <> ({link(`https://doi.org/${p.doi}`, `doi:${p.doi}`)})</>
              )}
              {p.note && ` [${p.note}]`}
            </li>
          ))}
        </ul>
      )}
      {exfor && src.url && (
        <p>
          From {link(src.url, `EXFOR ${src.id}`)}, entry last updated{' '}
          {src.updated}, of the EXFOR library maintained by the International
          Network of Nuclear Reaction Data Centres (NRDC) and published by the
          IAEA Nuclear Data Section. Names of journals and conferences in the
          references are from the {link(exforDictionary, 'EXFOR dictionary')}{' '}
          (MIT licence).
        </p>
      )}
      {src.origin && <p>{src.origin}</p>}
      <p>
        <BasisText basis={src.basis} />
      </p>
    </div>
  );
}

function BasisText({ basis }: { basis: Basis }) {
  const told = basis.by && (
    <>
      Personal communication from {basis.by}
      {basis.year && ` (${basis.year})`}.
    </>
  );
  if (basis.url)
    return (
      <>
        Licence: {link(basis.url, basis.label)}
        {basis.stated_at && (
          <>, as stated at {link(basis.stated_at, basis.stated_at)}</>
        )}
        . {told}
      </>
    );
  return told || <>{basis.label} cited above.</>;
}
