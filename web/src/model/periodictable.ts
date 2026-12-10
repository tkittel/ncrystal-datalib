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

// Where the elements are in the periodic table, by atomic number.

// Atomic numbers at which the periods start (and where an eighth would).
const periodStarts = [1, 3, 11, 19, 37, 55, 87, 119];

// The highest atomic number of the table.
export const lastElement = (periodStarts.at(-1) ?? 1) - 1;

// The row and column (from 0) of an element in a table of 18 columns,
// with the lanthanides and actinides in rows 7 and 8 below the others.
export function elementPlace(z: number): { row: number; column: number } {
  const period = periodStarts.findIndex((s) => s > z) - 1;
  const i = z - (periodStarts[period] ?? 1);
  const place = (row: number, column: number) => ({ row, column });
  if (period === 0) return place(0, i ? 17 : 0);
  if (period <= 2) return place(period, i < 2 ? i : i + 10);
  if (period <= 4 || i < 2) return place(period, i);
  if (i < 17) return place(period + 2, i);
  return place(period, i - 14);
}
