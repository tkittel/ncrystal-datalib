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

// Light and dark colours. The page follows the setting of the system,
// unless one of the two is chosen. A choice is only remembered while the
// browser tab is open, so that each visit starts with the colours of the
// system. The style sheet takes the colours from the data-theme attribute
// of the document.

import { useEffect, useState } from 'preact/hooks';

export type Theme = 'light' | 'dark';
export type ThemeChoice = Theme | 'system';

const storageKey = 'theme';
const darkSystem = matchMedia('(prefers-color-scheme: dark)');
const listeners = new Set<() => void>();

function readChoice(): ThemeChoice {
  // (storage can be unavailable, e.g. when cookies are blocked)
  try {
    // (earlier versions remembered the choice for good)
    localStorage.removeItem(storageKey);
    const stored = sessionStorage.getItem(storageKey);
    if (stored === 'light' || stored === 'dark') return stored;
  } catch {}
  return 'system';
}

let choice = readChoice();

function current(): Theme {
  if (choice !== 'system') return choice;
  return darkSystem.matches ? 'dark' : 'light';
}

function apply() {
  document.documentElement.dataset.theme = current();
  for (const listener of listeners) listener();
}

darkSystem.addEventListener('change', apply);
apply();

export function setThemeChoice(next: ThemeChoice): void {
  choice = next;
  try {
    if (next === 'system') sessionStorage.removeItem(storageKey);
    else sessionStorage.setItem(storageKey, next);
  } catch {}
  apply();
}

// The colours in use and the choice made, kept up to date.
export function useTheme(): { theme: Theme; choice: ThemeChoice } {
  const [state, setState] = useState({ theme: current(), choice });
  useEffect(() => {
    const update = () => setState({ theme: current(), choice });
    listeners.add(update);
    update();
    return () => {
      listeners.delete(update);
    };
  }, []);
  return state;
}
