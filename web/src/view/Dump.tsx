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

import { useEffect, useState } from 'preact/hooks';
import type { DumpVerbosity, Engine } from '../engine/api';
import { firstLines } from '../model/ncmat';
import { CopyButton } from './CopyButton';

// Long descriptions are cut off after this many lines, until all are asked
// for.
const maxLines = 2000;

const levels: { verbosity: DumpVerbosity; label: string }[] = [
  { verbosity: 0, label: 'Long lists shortened' },
  { verbosity: 1, label: 'Long lists less shortened' },
  { verbosity: 2, label: 'Everything' },
];

// The description of a material as printed by NCrystal, which is only
// fetched when it is opened.
export function Dump({ engine, cfg }: { engine: Engine; cfg: string }) {
  const [open, setOpen] = useState(false);
  const [verbosity, setVerbosity] = useState<DumpVerbosity>(0);
  const [dump, setDump] = useState<{
    text: string;
    verbosity: DumpVerbosity;
  }>();
  const [error, setError] = useState<string>();
  const [all, setAll] = useState(false);

  useEffect(() => {
    if (!open) return;
    const abort = new AbortController();
    engine.dump(cfg, verbosity, abort.signal).then(
      (text) => {
        if (abort.signal.aborted) return;
        setDump({ text, verbosity });
        setError(undefined);
        setAll(false);
      },
      (e: Error) => abort.signal.aborted || setError(e.message),
    );
    return () => abort.abort();
  }, [engine, cfg, open, verbosity]);

  const shown = dump && firstLines(dump.text, all ? Infinity : maxLines);

  return (
    <details onToggle={(ev) => setOpen(ev.currentTarget.open)}>
      <summary>Full description by NCrystal</summary>
      <p class="hint">
        As printed by the command <code>nctool --dump</code>, which shortens
        long lists unless it is asked for more.
      </p>
      <label class="option">
        Detail{' '}
        <select
          value={verbosity}
          onChange={(ev) =>
            setVerbosity(Number(ev.currentTarget.value) as DumpVerbosity)
          }
        >
          {levels.map((l) => (
            <option key={l.verbosity} value={l.verbosity}>
              {l.label}
            </option>
          ))}
        </select>
      </label>
      {error && <p class="status" data-state="error">{`Error: ${error}`}</p>}
      {!dump && !error && <p class="status">Calculating...</p>}
      {dump && shown && (
        <>
          <CopyButton text={dump.text} what="description" />
          <pre data-testid="dump" data-verbosity={dump.verbosity}>
            {shown.text}
          </pre>
          {shown.text !== dump.text && (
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
