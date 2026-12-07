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

export interface Axis {
  label: string;
  scale: 'linear' | 'log';
  // Initially shown range. Where it is missing or null, it follows the data.
  range?: [number | null, number | null];
}

export interface Curve {
  label: string;
  x: ArrayLike<number>;
  y: ArrayLike<number>;
  // Uncertainties of the y values (for points).
  yerr?: ArrayLike<number>;
  // With steps, each y value holds from its x value to the next one.
  // Values which are not numbers (NaN) interrupt a line.
  style: 'line' | 'dashes' | 'points' | 'steps';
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
  // The values which the colours span, on a logarithmic scale. Smaller
  // values get no colour, and larger ones the last colour.
  range: [number, number];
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
}
