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

import { useState } from 'preact/hooks';
import { fileExtensions } from '../data/fileextensions';
import type { Engine } from '../engine/api';
import { dataFileName } from '../model/userfiles';
import { NcmatFormat } from './NcmatFormat';
import { addUserFile, removeUserFile, useUserFiles } from './userfiles';

interface Props {
  engine: Engine;
  // Name of the file to highlight, if any.
  selected: string | undefined;
  onSelect: (name: string) => void;
}

// The extensions of the names of data files which NCrystal reads, also with
// plugins, and the other formats than NCMAT, as told to users.
const allExtensions = [
  ...fileExtensions.base,
  ...Object.values(fileExtensions.plugins).flat(),
];
const otherFormats = [
  ...fileExtensions.base.filter((x) => x !== 'ncmat').map((x) => `.${x}`),
  ...Object.entries(fileExtensions.plugins).flatMap(([p, xs]) =>
    xs.map((x) => `.${x} (with the plugin ${p})`),
  ),
].join(', ');

// Data files of the user's own: adding them, and choosing among them.
export function UserFiles({ engine, selected, onSelect }: Props) {
  const { files, kept, failed } = useUserFiles();
  const [problems, setProblems] = useState<string[]>([]);

  const add = async (chosen: File[]) => {
    const failed: string[] = [];
    let last: string | undefined;
    for (const file of chosen) {
      const text = await file.text();
      const name = dataFileName(file.name, text, allExtensions);
      if (!name) {
        failed.push(
          `${file.name} is neither in the NCMAT format nor named as a file of another format (${otherFormats}).`,
        );
        continue;
      }
      try {
        await addUserFile(engine, { name, text });
        last = name;
      } catch (e) {
        failed.push(`${file.name}: ${e instanceof Error ? e.message : e}`);
      }
    }
    setProblems(failed);
    if (last) onSelect(last);
  };

  return (
    <div class="userfiles">
      <p class="hint">
        Use data files of your own, in the <NcmatFormat /> of NCrystal, or in
        another format it reads, which it tells by the end of the name:{' '}
        {otherFormats}. They stay in this browser and are not sent anywhere.
      </p>
      <label class="add">
        Add files{' '}
        <input
          type="file"
          multiple
          accept={[...allExtensions.map((x) => `.${x}`), 'text/plain'].join()}
          data-testid="userfile-input"
          onChange={(ev) => {
            const input = ev.currentTarget;
            add([...(input.files ?? [])]).finally(() => {
              input.value = '';
            });
          }}
        />
      </label>
      {[...failed, ...problems].map((p) => (
        <p key={p} class="status" data-state="error">
          {p}
        </p>
      ))}
      {!kept && (
        <p class="hint">
          The files take up more room than the browser offers for keeping them,
          so they must be added again the next time.
        </p>
      )}
      <ul data-testid="userfile-list">
        {files.map((f) => (
          <li key={f.name}>
            <button
              type="button"
              class={f.name === selected ? 'entry selected' : 'entry'}
              onClick={() => onSelect(f.name)}
            >
              <span class="name">{f.name}</span>
            </button>
            <button
              type="button"
              class="remove"
              aria-label={`Remove ${f.name}`}
              onClick={() => removeUserFile(f.name)}
            >
              Remove
            </button>
          </li>
        ))}
      </ul>
      {files.length > 0 && (
        <p class="hint">
          A file is used in cfg-strings by its name here. A file with the name
          of one in the data library is used in its place, except where the
          cfg-string asks for the library with <code>stdlib::</code>.
        </p>
      )}
    </div>
  );
}
