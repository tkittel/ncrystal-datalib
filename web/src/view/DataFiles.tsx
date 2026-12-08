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
import type { Engine } from '../engine/api';
import { dataNames } from '../model/materials';
import { firstLines, ncmatSpans } from '../model/ncmat';
import { CopyButton } from './CopyButton';

// Long files are cut off after this many lines, until all are asked for.
const maxLines = 1000;

// The data which a cfg-string is built on, in full.
export function DataFiles({ engine, cfg }: { engine: Engine; cfg: string }) {
  const names = useMemo(() => dataNames(cfg), [cfg]);
  return (
    <>
      {names.map((name) => (
        <DataFile key={name} engine={engine} name={name} />
      ))}
    </>
  );
}

// One data file, which is only fetched when it is opened.
function DataFile({ engine, name }: { engine: Engine; name: string }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState<string>();
  const [error, setError] = useState<string>();
  const [all, setAll] = useState(false);

  useEffect(() => {
    if (!open || text !== undefined) return;
    const abort = new AbortController();
    engine.dataText(name, abort.signal).then(
      (res) => abort.signal.aborted || setText(res),
      (e: Error) => abort.signal.aborted || setError(e.message),
    );
    return () => abort.abort();
  }, [engine, name, open, text]);

  const shown = useMemo(() => {
    if (text === undefined) return undefined;
    const { text: first, total } = firstLines(text, all ? Infinity : maxLines);
    return { spans: ncmatSpans(first), total, cut: first !== text };
  }, [text, all]);

  return (
    <details
      data-testid="datafile"
      onToggle={(ev) => setOpen(ev.currentTarget.open)}
    >
      <summary>Data of {name}</summary>
      <p class="hint">
        The data in the{' '}
        <a href="https://github.com/mctools/ncrystal/blob/main/docs/ncmat_doc.md">
          NCMAT format
        </a>{' '}
        of NCrystal, in full: sections start with @, and comments with #.
      </p>
      {error && <p class="status" data-state="error">{`Error: ${error}`}</p>}
      {text === undefined && !error && <p class="status">Fetching...</p>}
      {text !== undefined && shown && (
        <>
          <CopyButton text={text} what="data" />
          <pre class="ncmat" data-testid="ncmat">
            {shown.spans.map((span, i) =>
              span.kind === 'data' ? (
                span.text
              ) : (
                <span key={i} class={span.kind}>
                  {span.text}
                </span>
              ),
            )}
          </pre>
          {shown.cut && (
            <p>
              Only the first {maxLines} of {shown.total} lines are shown.{' '}
              <button type="button" onClick={() => setAll(true)}>
                Show all
              </button>
            </p>
          )}
        </>
      )}
    </details>
  );
}
