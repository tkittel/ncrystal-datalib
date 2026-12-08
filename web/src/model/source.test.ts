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
import { ncrystalFileUrl } from './source';

test('links to files in the NCrystal sources', () => {
  const doc = 'docs/ncmat_doc.md';
  const release = {
    version: '5.0.0',
    repo: 'https://github.com/mctools/ncrystal.git',
    ref: 'v5.0.0',
    commit: 'abc123',
  };
  expect(ncrystalFileUrl(release, doc)).toBe(
    'https://github.com/mctools/ncrystal/blob/v5.0.0/docs/ncmat_doc.md',
  );
  const devel = { ...release, repo: 'https://github.com/x/y', ref: 'dev' };
  expect(ncrystalFileUrl(devel, doc)).toBe(
    'https://github.com/x/y/blob/abc123/docs/ncmat_doc.md',
  );
  expect(ncrystalFileUrl(undefined, doc)).toBe(
    'https://github.com/mctools/ncrystal/blob/main/docs/ncmat_doc.md',
  );
});
