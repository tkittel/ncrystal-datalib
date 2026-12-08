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
import { drawn } from './helpers';

test('cfg-strings can be copied', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('./#cfg=stdlib%3A%3ABe_sg194.ncmat%3Btemp%3D100K');
  await drawn(page.getByTestId('xs-plot'));
  const copy = page.locator('form.cfg').getByTestId('copy');
  await copy.click();
  await expect(copy).toHaveText('Copied');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    'stdlib::Be_sg194.ncmat;temp=100K',
  );
  await expect(copy).toHaveText('Copy');
});

test('curves of several cfg-strings can be compared', async ({ page }) => {
  await page.goto('./#cfg=stdlib%3A%3AAl_sg225.ncmat');
  const plot = page.getByTestId('xs-plot');
  const cfg = page.getByTestId('cfg-input');
  const keep = page.getByTestId('keep');
  const kept = page.getByTestId('kept').getByRole('listitem');
  await page.getByRole('tab', { name: 'Cross sections' }).click();
  await expect(plot).toContainText('Coherent elastic scattering');

  // Keep the curve, and change the temperature:
  await keep.click();
  await expect(keep).toBeDisabled();
  await expect(kept).toHaveCount(1);
  await expect(plot).toContainText('Coherent elastic scattering');
  await cfg.fill('stdlib::Al_sg225.ncmat;temp=600K');
  await cfg.press('Enter');
  await expect(plot).toContainText('temp=600K');
  await expect(plot).toContainText('no further parameters');
  await expect(plot).toContainText(
    'stdlib::Al_sg225.ncmat: scattering cross section',
  );
  await expect(plot).not.toContainText('Coherent elastic scattering');
  await page.getByLabel('total').check();
  await expect(plot).toContainText('total cross section');

  // The curves kept are in the address:
  await keep.click();
  await expect(kept).toHaveCount(2);
  await expect(page).toHaveURL(
    /&keep=stdlib%3A%3AAl_sg225\.ncmat&keep=stdlib%3A%3AAl_sg225\.ncmat%3Btemp%3D600K$/,
  );
  await page.reload();
  await expect(kept).toHaveCount(2);
  await expect(plot).toContainText('temp=600K');

  // Dropping them brings back the plot of the one cfg-string:
  await kept.first().getByRole('button', { name: 'Drop' }).click();
  await expect(kept).toHaveCount(1);
  await expect(plot).toContainText('Coherent elastic scattering');
  await page.getByRole('button', { name: 'Drop all' }).click();
  await expect(kept).toHaveCount(0);
});
