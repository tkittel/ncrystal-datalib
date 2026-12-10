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

export interface EngineCall<T> {
  value?: T;
  error?: string;
  // Whether the answer is still to come.
  busy: boolean;
}

// The answer to call (usually of the engine), which is made again when deps
// change (as for useEffect), and not at all while call is false. Answers to
// calls made before are ignored (and their signals aborted). With keep, the
// last value stays until the next answer.
export function useEngineCall<T>(
  call: false | ((signal: AbortSignal) => Promise<T>),
  deps: readonly unknown[],
  keep = false,
): EngineCall<T> {
  const [res, setRes] = useState<{
    deps: readonly unknown[];
    value?: T;
    error?: string;
  }>();
  useEffect(() => {
    if (!call) return;
    const abort = new AbortController();
    const done = (r: { value?: T; error?: string }) =>
      abort.signal.aborted || setRes({ deps, ...r });
    call(abort.signal).then(
      (value) => done({ value }),
      (e: Error) => done({ error: e.message }),
    );
    return () => abort.abort();
  }, [!call, ...deps]);
  const mine =
    call &&
    res?.deps.length === deps.length &&
    res.deps.every((d, i) => Object.is(d, deps[i]))
      ? res
      : undefined;
  return {
    value: mine ? mine.value : keep ? res?.value : undefined,
    error: mine?.error,
    busy: !!call && !mine,
  };
}
