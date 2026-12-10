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

import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

const version = JSON.parse(
  readFileSync(new URL('../dist/version.json', import.meta.url), 'utf8'),
);

test('the build published is told', () => {
  expect(version.commit).toMatch(/^[0-9a-f]{40}$/);
  expect(version.build).toMatch(/^[0-9a-f-]{36}$/);
});

test('a page of an earlier build loads again, once', async ({ page }) => {
  // As when the site was published again after the page was loaded: its
  // files are gone, and another build is published (here of the same
  // commit, as by the scheduled builds).
  await page.route('**/assets/worker-*.js', (route) =>
    route.fulfill({ status: 404 }),
  );
  await page.route('**/version.json', (route) =>
    route.fulfill({ json: { commit: version.commit, build: 'other' } }),
  );
  let loads = 0;
  page.on('load', () => loads++);
  await page.goto('./');
  // It loads again, and then tells the error (here, as the files are still
  // missing):
  await expect(
    page
      .locator('.status[data-state="error"]', {
        hasText: 'NCrystal could not be started',
      })
      .first(),
  ).toBeVisible();
  expect(loads).toBe(2);
  expect(await page.evaluate(() => sessionStorage.getItem('reloadedfor'))).toBe(
    'other',
  );
});

test('a failure in the build published is told at once', async ({ page }) => {
  await page.route('**/assets/worker-*.js', (route) =>
    route.fulfill({ status: 404 }),
  );
  let loads = 0;
  page.on('load', () => loads++);
  await page.goto('./');
  await expect(
    page
      .locator('.status[data-state="error"]', {
        hasText: 'NCrystal could not be started',
      })
      .first(),
  ).toBeVisible();
  expect(loads).toBe(1);
});
