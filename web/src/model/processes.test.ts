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

import { expect, test } from 'vitest';
import type { ProcessDescription } from '../engine/api';
import { domainText, processDetails } from './processes';

test('energy ranges of processes', () => {
  expect(domainText([0, Number.POSITIVE_INFINITY])).toBe('');
  expect(domainText([0, 0.5])).toBe('for energies below 0.5 eV');
  expect(domainText([1e-5, 0.5])).toBe('for energies from 1×10⁻⁵ to 0.5 eV');
  expect(domainText([0.01, Number.POSITIVE_INFINITY])).toBe(
    'for energies above 0.01 eV',
  );
});

test('what processes tell of themselves', () => {
  const p: ProcessDescription = {
    name: 'ProcComposition',
    materialType: 'Solid',
    processType: 'Scatter',
    oriented: false,
    domain: [0, Number.POSITIVE_INFINITY],
    null: false,
    details: { summarystr: '2 components, isotropic' },
    components: [],
  };
  expect(processDetails(p)).toEqual({
    summary: '2 components, isotropic',
    rest: '',
  });
  expect(processDetails({ ...p, details: { a: 1 } })).toEqual({
    summary: '',
    rest: '{\n  "a": 1\n}',
  });
});
