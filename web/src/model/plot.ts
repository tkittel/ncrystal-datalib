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

// Description of a plot as plain data, independent of any plot library.

import type { ColourScale } from './colourscale';

export interface Axis {
  label: string;
  scale: 'linear' | 'log';
  // Initially shown range. Where it is missing or null, it follows the data.
  range?: [number | null, number | null];
  // Labels at given values only (else numbers, as usual).
  ticks?: { at: number[]; labels: string[] };
  // Values marked by lines across the plot (e.g. bounds of parts of it).
  marks?: number[];
}

export interface Curve {
  label: string;
  x: ArrayLike<number>;
  y: ArrayLike<number>;
  // Uncertainties of the y values (for points): above them, and below them
  // where different.
  yerr?: ArrayLike<number>;
  yerrBelow?: ArrayLike<number>;
  // With steps, each y value holds from its x value to the next one, and a
  // fill is steps with the area down to the curve before it (or to zero, for
  // the first) filled. Values which are not numbers (NaN) interrupt a line.
  style:
    | 'line'
    | 'dashes'
    | 'dots'
    | 'dashdots'
    | 'longdashes'
    | 'longdashdots'
    | 'points'
    | 'openpoints'
    | 'steps'
    | 'fill';
  // A CSS colour, "ink" for that of the text, "muted" for a grey, or the
  // number of a colour in the order in which curves take them by default.
  colour?: string | number;
  // Whether drawn below the others (else in their order).
  below?: boolean;
  // Whether drawn with a thinner line than the others.
  thin?: boolean;
  // Whether left out of the legend (e.g. for a part of another curve).
  unlisted?: boolean;
  // Curves of the same group are shown and hidden together from the legend.
  group?: string;
  // Where given: pointing at the curve highlights it, and all curves with
  // the same key (the others are greyed out), and a click keeps that.
  highlight?: string;
  // Shown on pointing at each point (else its values).
  hovertexts?: string[];
}

// Values on a grid of points, shown by colours behind the curves.
export interface Field {
  // What the values are, for the scale of the colours.
  label: string;
  // The grid: increasing values along both axes.
  x: ArrayLike<number>;
  y: ArrayLike<number>;
  // The value at x[i] and y[j] is values[j * x.length + i].
  values: ArrayLike<number>;
  // How the values are given colours.
  scale: ColourScale;
  // The values on a grid over a part of the plot (ranges of x and y), for
  // more detail where it is zoomed into. The scale stays the same.
  regrid?: (
    x: [number, number],
    y: [number, number],
  ) => Pick<Field, 'x' | 'y' | 'values'>;
}

export interface PlotSpec {
  title: string;
  x: Axis;
  y: Axis;
  curves: Curve[];
  field?: Field;
  // Where the legend goes: in a corner of the plot area (the default),
  // beside it, which suits plots with many curves, or below it.
  legend?: 'inside' | 'beside' | 'below';
  // Lines left free at the top of a legend beside the plot, for controls
  // placed there by the page.
  legendRoom?: number;
  // A small plot: a smaller title, no legend (pointing at a curve names
  // it instead), and no zooming (a click on it can lead on).
  small?: boolean;
  // A plot drawn in place of one with the same keepZoom keeps the part
  // zoomed to, if any, and the steps of zooming back.
  keepZoom?: string;
}

// A text in lines of at most the given width (as measured), for titles:
// broken at spaces, words still too long also after ";", "/", "_", ":" and
// "." (not in numbers), and parts of them still too long anywhere.
export function wrapText(
  text: string,
  width: number,
  measure: (text: string) => number,
): string[] {
  const lines: string[] = [];
  let line = '';
  const put = (unit: string, sep: string) => {
    const joined = line ? `${line}${sep}${unit}` : unit;
    if (!line || measure(joined) <= width) line = joined;
    else {
      lines.push(line);
      line = unit;
    }
  };
  const fits = (t: string) => measure(t) <= width;
  for (const word of text.split(' ')) {
    if (fits(word)) {
      put(word, ' ');
      continue;
    }
    let sep = ' ';
    for (const part of word.split(/(?<=[;/_:]|\.(?!\d))/))
      for (const unit of fits(part) ? [part] : [...part]) {
        put(unit, sep);
        sep = '';
      }
  }
  if (line) lines.push(line);
  return lines;
}
