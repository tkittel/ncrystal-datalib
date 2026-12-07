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

interface Props {
  // The text to copy.
  text: string;
  // What the text is, for the description of the button.
  what?: string;
}

// Button which copies a text (by default a cfg-string) to the clipboard.
export function CopyButton({ text, what = 'cfg-string' }: Props) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');

  useEffect(() => {
    if (state === 'idle') return;
    const timer = setTimeout(() => setState('idle'), 1500);
    return () => clearTimeout(timer);
  }, [state]);

  const copy = () => {
    // Browsers only offer the clipboard to pages served securely:
    const done = navigator.clipboard?.writeText(text) ?? Promise.reject();
    done.then(
      () => setState('copied'),
      () => setState('failed'),
    );
  };
  return (
    <button
      type="button"
      class="copy"
      title={`Copy the ${what} to the clipboard`}
      data-testid="copy"
      onClick={copy}
    >
      {state === 'idle' ? 'Copy' : state === 'copied' ? 'Copied' : 'Not copied'}
    </button>
  );
}
