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

import { expect, test } from '@playwright/test';

test('the About page lists the licences, also on a phone', async ({ page }) => {
  await page.goto('./#cfg=stdlib::Al_sg225.ncmat');
  await page.getByTestId('about-link').click();
  await expect(page).toHaveURL(/#view=about$/);
  const about = page.getByTestId('about');
  await expect(about.getByTestId('about-links')).toContainText('Documentation');
  const licences = about.getByTestId('licences');
  for (const name of ['NCrystal', 'Emscripten', 'preact', 'plotly.js'])
    await expect(licences).toContainText(name);
  const text = licences.locator('details').first();
  await expect(text.locator('pre')).toBeHidden();
  await text.locator('summary').click();
  await expect(text.locator('pre')).toContainText('Apache License');

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(about).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
});
