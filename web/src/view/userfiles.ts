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

// The data files which the user has brought along. They are kept in the
// browser (where its storage has room for them), so that they are still
// there the next time, and made available to NCrystal.

import { useEffect, useState } from 'preact/hooks';
import type { Engine } from '../engine/api';

export interface UserFile {
  name: string;
  text: string;
}

const storageKey = 'userfiles';
const listeners = new Set<() => void>();

function read(): UserFile[] {
  // (storage can be unavailable, e.g. when cookies are blocked)
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '');
    if (Array.isArray(stored))
      return stored.filter(
        (f): f is UserFile =>
          typeof f?.name === 'string' && typeof f?.text === 'string',
      );
  } catch {}
  return [];
}

let files = read();
// Whether all files are in the storage of the browser, and how often the
// files have changed.
let kept = true;
let version = 0;
// Problems with files kept from earlier visits.
let failed: string[] = [];

function notify() {
  for (const listener of listeners) listener();
}

function changed(next: UserFile[]) {
  files = next;
  version++;
  try {
    localStorage.setItem(storageKey, JSON.stringify(files));
    kept = true;
  } catch {
    kept = false;
  }
  notify();
}

// Makes the files kept from earlier visits available to NCrystal.
export function restoreUserFiles(engine: Engine): void {
  for (const f of files)
    engine.registerData(f.name, f.text).catch((e: Error) => {
      failed = [...failed, `${f.name} could not be used again: ${e.message}`];
      notify();
    });
}

// Adds a file, in place of any earlier one of that name.
export async function addUserFile(
  engine: Engine,
  file: UserFile,
): Promise<void> {
  await engine.registerData(file.name, file.text);
  changed([...files.filter((f) => f.name !== file.name), file]);
}

// Forgets a file. NCrystal still has it until the page is loaded again.
export function removeUserFile(name: string): void {
  changed(files.filter((f) => f.name !== name));
}

// The files, whether they will all still be there the next time, a
// number which changes whenever they do, and problems with kept files.
export function useUserFiles(): {
  files: UserFile[];
  kept: boolean;
  version: number;
  failed: string[];
} {
  const [state, setState] = useState({ files, kept, version, failed });
  useEffect(() => {
    const update = () => setState({ files, kept, version, failed });
    listeners.add(update);
    update();
    return () => {
      listeners.delete(update);
    };
  }, []);
  return state;
}
