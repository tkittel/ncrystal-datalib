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

// The objects which NCrystal loads for a material: its Info object, and the
// physics processes set up from it.

import { useEffect, useState } from 'preact/hooks';
import type { Engine, ProcessDescription } from '../engine/api';
import { formatNumber } from '../model/matinfo';
import { domainText, processDetails } from '../model/processes';
import { Dump } from './Dump';

const kinds = [
  { kind: 'scatter', title: 'Scatter' },
  { kind: 'absorption', title: 'Absorption' },
] as const;

export function ObjectsSection({
  engine,
  cfg,
}: {
  engine: Engine;
  cfg: string;
}) {
  return (
    <section class="info objects" data-testid="objects">
      <p class="hint">
        From a cfg-string NCrystal loads an Info object with the data of the
        material, and from that a Scatter and an Absorption object, which hold
        the physics. These are the objects used in simulations.
      </p>
      {kinds.map((k) => (
        <Process key={k.kind} engine={engine} cfg={cfg} {...k} />
      ))}
      <Dump engine={engine} cfg={cfg} />
    </section>
  );
}

function Process(props: {
  engine: Engine;
  cfg: string;
  kind: 'scatter' | 'absorption';
  title: string;
}) {
  const { engine, cfg, kind } = props;
  const [result, setResult] = useState<{
    process?: ProcessDescription;
    error?: string;
  }>();
  useEffect(() => {
    const abort = new AbortController();
    setResult(undefined);
    engine.process(cfg, kind, abort.signal).then(
      (process) => abort.signal.aborted || setResult({ process }),
      (e: Error) => abort.signal.aborted || setResult({ error: e.message }),
    );
    return () => abort.abort();
  }, [engine, cfg, kind]);
  return (
    <>
      <h3>{props.title}</h3>
      <p class="hint">
        {kind === 'scatter'
          ? 'The physics of scattering, made up of processes for its parts.'
          : 'The physics of absorption.'}{' '}
        Factors show how much a part is scaled by, and "details" what a process
        tells of itself.
      </p>
      {result?.error && (
        <p class="status" data-state="error">{`Error: ${result.error}`}</p>
      )}
      {!result && <p class="status">Calculating...</p>}
      {result?.process && (
        <ul class="processes" data-testid={`process-${kind}`}>
          <Node process={result.process} scale={1} />
        </ul>
      )}
    </>
  );
}

function Node({
  process,
  scale,
}: {
  process: ProcessDescription;
  scale: number;
}) {
  const { summary, rest } = processDetails(process);
  const domain = domainText(process.domain);
  const notes = [
    summary,
    domain,
    process.oriented && 'oriented',
    process.null && 'zero',
  ].filter(Boolean);
  return (
    <li>
      {scale !== 1 && <span class="scale">{formatNumber(scale)} × </span>}
      <strong>{process.name}</strong>
      {notes.length > 0 && <span class="note"> ({notes.join(', ')})</span>}
      {rest && (
        <details>
          <summary>details</summary>
          <pre>{rest}</pre>
        </details>
      )}
      {process.components.length > 0 && (
        <ul>
          {process.components.map((c, i) => (
            <Node key={i} process={c.process} scale={c.scale} />
          ))}
        </ul>
      )}
    </li>
  );
}
