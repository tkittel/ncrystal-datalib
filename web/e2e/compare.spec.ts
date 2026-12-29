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
import { drawn, plotParts, redrawn } from './helpers';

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
  // (named by the parameters as NCrystal decodes them)
  await expect(plot).toContainText('temp=600');
  await expect(plot).toContainText('no further parameters');
  await expect(plot).toContainText(
    '"stdlib::Al_sg225.ncmat": total cross section',
  );
  await expect(plot).not.toContainText('Coherent elastic scattering');
  await page.getByLabel('Include absorption').uncheck();
  await expect(plot).toContainText('scattering cross section');
  await expect(page.getByTestId('pending')).toHaveCount(0);

  // The curves kept are in the address:
  await keep.click();
  await expect(kept).toHaveCount(2);
  await expect(page).toHaveURL(
    /&keep=stdlib%3A%3AAl_sg225\.ncmat&keep=stdlib%3A%3AAl_sg225\.ncmat%3Btemp%3D600K$/,
  );
  await page.reload();
  await expect(kept).toHaveCount(2);
  await expect(plot).toContainText('temp=600');

  // Curves can be hidden for a while:
  const shown = kept.last().getByRole('checkbox');
  await shown.uncheck();
  await expect(plot).not.toContainText('temp=600');
  await expect(plot).toContainText('no further parameters');
  await shown.check();
  await expect(plot).toContainText('temp=600');

  // Dropping them brings back the plot of the one cfg-string:
  await kept.first().getByRole('button', { name: 'Drop' }).click();
  await expect(kept).toHaveCount(1);
  await expect(plot).toContainText('Coherent elastic scattering');
  await page.getByRole('button', { name: 'Drop all' }).click();
  await expect(kept).toHaveCount(0);
});

test('scales and ranges of the axes can be chosen', async ({ page }) => {
  await page.goto('./#cfg=stdlib%3A%3AAl_sg225.ncmat&view=xs');
  const plot = page.getByTestId('xs-plot');
  await drawn(plot);
  const controls = page.getByTestId('plot-controls');
  const reset = controls.getByRole('button', { name: 'Reset axes' });
  await expect(reset).toBeDisabled();
  // At first against energy, on logarithmic axes:
  await expect(controls.getByLabel('energy')).toBeChecked();
  await expect(controls.getByLabel('log x')).toBeChecked();
  await expect(controls.getByLabel('log y')).toBeChecked();
  // The fields show the ranges shown:
  await redrawn(plot, () => controls.getByLabel('wavelength').check());
  await expect(page).toHaveURL(/&xvar=wavelength$/);
  await expect(controls.getByLabel('x from')).toHaveValue('0');
  await expect(controls.getByLabel('x to')).toHaveValue('12');

  // Choices go into the address, and survive it:
  await redrawn(plot, () => controls.getByLabel('log y').check());
  await expect(page).toHaveURL(/&xvar=wavelength&yscale=log$/);
  const to = controls.getByLabel('x to');
  await to.fill('5');
  await redrawn(plot, () => to.press('Enter'));
  await expect(page).toHaveURL(/&xvar=wavelength&xrange=0%2C5&yscale=log$/);
  await page.reload();
  await drawn(plot);
  await expect(controls.getByLabel('x to')).toHaveValue('5');
  await expect(controls.getByLabel('log y')).toBeChecked();

  // A choice after zooming is shown, rather than the zoomed part:
  const box = await plotParts(plot).area.boundingBox();
  if (!box) throw new Error('no plot');
  const at = (f: number) => [box.x + f * box.width, box.y + f * box.height];
  const [x0 = 0, y0 = 0] = at(0.3);
  const [x1 = 0, y1 = 0] = at(0.6);
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  await page.mouse.move(x1, y1, { steps: 5 });
  await page.mouse.up();
  await expect(controls.getByLabel('x to')).not.toHaveValue('5');
  await redrawn(plot, () => controls.getByLabel('log y').uncheck());
  await redrawn(plot, () => controls.getByLabel('log y').check());
  await expect(controls.getByLabel('x to')).toHaveValue('5');

  // Numbers a logarithmic axis cannot have are refused:
  const from = controls.getByLabel('y from');
  await from.fill('-1');
  await from.press('Enter');
  await expect(from).toHaveAttribute('aria-invalid', 'true');
  await expect(page).toHaveURL(/&xrange=0%2C5&yscale=log$/);

  // Reset, also of what is plotted against:
  await reset.click();
  await expect(page).toHaveURL(/view=xs$/);
  await expect(controls.getByLabel('energy')).toBeChecked();
  await expect(reset).toBeDisabled();
  // (and changing what is plotted against starts the axes anew)
  await controls.getByLabel('log y').uncheck();
  await expect(page).toHaveURL(/view=xs&yscale=linear$/);
  await controls.getByLabel('wavelength').check();
  await expect(page).toHaveURL(/view=xs&xvar=wavelength$/);
});
