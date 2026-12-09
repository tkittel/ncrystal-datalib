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

// Descriptions of the physics processes of a material, for showing.

import type { ProcessDescription } from '../engine/api';
import { formatNumber } from './matinfo';

// The range of energies of a process, unless it is all of them.
export function domainText(domain: ProcessDescription['domain']): string {
  const [lo, hi] = domain;
  if (lo <= 0 && hi === Number.POSITIVE_INFINITY) return '';
  if (hi === Number.POSITIVE_INFINITY)
    return `for energies above ${formatNumber(lo)} eV`;
  if (lo <= 0) return `for energies below ${formatNumber(hi)} eV`;
  return `for energies from ${formatNumber(lo)} to ${formatNumber(hi)} eV`;
}

// The summary a process gives of itself, and the rest of what it tells, as
// indented JSON (empty if nothing).
export function processDetails(p: ProcessDescription): {
  summary: string;
  rest: string;
} {
  const { summarystr, ...rest } = p.details;
  return {
    summary: typeof summarystr === 'string' ? summarystr : '',
    rest: Object.keys(rest).length ? JSON.stringify(rest, null, 2) : '',
  };
}
