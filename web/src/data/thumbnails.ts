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

// The small pictures on the cards of the landing page, by card. Written at
// build time by scripts/thumbnails.ts.

import made from '../engine/generated/thumbnails.json';

// (made in model/thumbnail.ts)
export type Mark =
  // (colours as in curves of plots)
  | { type: 'line'; d: string; colour: string | number; dashed?: boolean }
  | { type: 'fill'; d: string; colour: string | number }
  // (drawn as dots at the points of the path)
  | { type: 'points'; d: string; colour: string | number }
  | { type: 'atom'; x: number; y: number; r: number; kind: number }
  | { type: 'edges'; d: string; axis: boolean }
  // (a cell of a table, from faint (0) to full (1))
  | { type: 'cell'; x: number; y: number; w: number; h: number; shade: number };

export interface Thumbnail {
  width: number;
  height: number;
  marks: Mark[];
  // Whether it is a plot, with lines for its axes.
  axes?: boolean;
}

export const thumbnails = made as Record<string, Thumbnail>;
