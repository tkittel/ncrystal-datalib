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
import { customSections, firstLines, ncmatSpans } from './ncmat';

const text = [
  'NCMAT v7 # the version',
  '# A comment',
  '@CELL',
  '  cubic 4.05 # in angstrom',
  '@ATOMPOSITIONS',
  '  Al 0 0 0',
  '',
].join('\n');

test('the spans give the text again', () => {
  const spans = ncmatSpans(text);
  expect(spans.map((s) => s.text).join('')).toBe(text);
});

test('headings, comments and data are told apart', () => {
  const spans = ncmatSpans(text);
  const of = (kind: string) =>
    spans.filter((s) => s.kind === kind).map((s) => s.text);
  expect(of('heading')).toEqual(['NCMAT v7 ', '@CELL', '@ATOMPOSITIONS']);
  expect(of('comment')).toEqual([
    '# the version',
    '# A comment',
    '# in angstrom',
  ]);
  expect(of('data')).toContain('\n  Al 0 0 0\n');
});

test('neighbouring stretches of a kind are joined', () => {
  const spans = ncmatSpans('NCMAT v7\n@CELL\n1 2\n3 4\n');
  expect(spans.map((s) => s.kind)).toEqual([
    'heading',
    'data',
    'heading',
    'data',
  ]);
});

test('first lines', () => {
  expect(firstLines('a\nb\nc\n', 2)).toEqual({ text: 'a\nb\n', total: 3 });
  expect(firstLines('a\nb\n', 2)).toEqual({ text: 'a\nb\n', total: 2 });
  expect(firstLines('a', 2)).toEqual({ text: 'a', total: 1 });
});

test('custom sections', () => {
  const text =
    'NCMAT v7\n# @CUSTOM_NOT\n@DENSITY\n 1 g_per_cm3\n@CUSTOM_ABC\n 1\n';
  expect(customSections(text)).toEqual(['@CUSTOM_ABC']);
  expect(customSections('NCMAT v7\n')).toEqual([]);
});
