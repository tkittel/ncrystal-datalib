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

import type { Theme } from './theme';

// Colours of plots on light and on dark pages. The curves take theirs in
// order: first that of text, then hues of which neighbours can be told
// apart also with impaired colour vision. A field goes from the first to
// the last of its colours with increasing value: from close to the colour
// of the page to far from it, through many hues, so that small steps in
// value can be told apart. Curves on a field have an outline in the colour
// of the page, which keeps them visible on any of its colours.
export const palettes = {
  light: {
    text: '#1c1f23',
    grid: '#e4e6ea',
    axis: '#b6bcc5',
    legend: 'rgba(245,246,248,0.8)',
    // Inside the axes, which are framed:
    area: '#f5f6f8',
    frame: '#8f96a0',
    field: [
      '#f7f4c9',
      '#cfe58a',
      '#7fcf8a',
      '#2fb5a0',
      '#2590c2',
      '#3f66c9',
      '#5a3fae',
      '#4a1b78',
      '#1d0733',
    ],
    curves: [
      '#222222',
      '#257de0',
      '#f47230',
      '#00b894',
      '#f2a600',
      '#ee7fac',
      '#008a17',
      '#6a4ce2',
      '#ec4647',
      '#17becf',
      '#8c564b',
      '#003f8c',
      '#7f7f7f',
      '#8c0046',
    ],
  },
  dark: {
    text: '#e4e7eb',
    grid: '#2c3138',
    axis: '#4a515c',
    legend: 'rgba(29,33,39,0.8)',
    area: '#1d2127',
    frame: '#5d6570',
    field: [
      '#131a3a',
      '#33206e',
      '#6a2391',
      '#a5298a',
      '#d9456a',
      '#f2793f',
      '#f8b23b',
      '#f4e36c',
      '#fcfbe1',
    ],
    curves: [
      '#e6e6e6',
      '#338ced',
      '#e76624',
      '#00a888',
      '#d28e05',
      '#e24d8b',
      '#0aac23',
      '#9887ef',
      '#eb6263',
      '#22b8d6',
      '#b5836f',
      '#7fb2f5',
      '#c9a27a',
      '#c26bd6',
    ],
  },
};

// The colour of a curve, the nth of its plot (see Curve).
export function curveColour(
  colour: string | number | undefined,
  nth: number,
  theme: Theme,
): string {
  const { text, curves } = palettes[theme];
  if (colour === 'ink') return text;
  if (colour === 'muted') return palettes[theme].frame;
  if (typeof colour === 'string') return colour;
  return curves[(colour ?? nth) % curves.length] ?? text;
}
