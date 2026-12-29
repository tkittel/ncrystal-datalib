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
import { drawn, redrawn } from './helpers';

test('recipes lead to materials, and back', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'More in the recipes…' }).click();
  await expect(page).toHaveURL(/#view=recipes$/);
  const recipes = page.getByTestId('recipes');
  await expect(recipes).toContainText('Gases for detectors');
  await recipes.getByRole('button', { name: /^Helium-3 at 10 bar/ }).click();
  await expect(page.getByTestId('cfg-input')).toHaveValue(
    'gasmix::He/10bar/25C/He_is_He3',
  );
  await expect(page).not.toHaveURL(/view=recipes/);
  await expect(page.getByTestId('status')).toHaveAttribute(
    'data-state',
    'done',
  );
  await page.goBack();
  await expect(recipes).toBeVisible();

  // Single crystals, whose cross sections depend on the direction:
  await recipes
    .getByRole('button', { name: /graphite/i })
    .first()
    .click();
  await expect(page.getByTestId('oriented')).toBeVisible();
  await expect(page.getByTestId('unitcell-preview')).toBeVisible();
  await page.goBack();
  await expect(recipes).toBeVisible();

  // On a phone:
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./');
  await page.goto('./#view=recipes');
  await expect(recipes).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
});

test('rocking curves of single crystals', async ({ page }) => {
  const cfg =
    'stdlib::Ge_sg227.ncmat;mos=20arcmin;dir1=@crys_hkl:5,1,1@lab:0,0,1;dir2=@crys_hkl:0,-1,1@lab:0,1,0';
  // (on a phone, where nothing may be out of reach)
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`./#cfg=${encodeURIComponent(cfg)}&view=xs`);
  const plot = page.getByTestId('rocking-plot');
  await drawn(plot);
  // The planes are those of the cfg-string, until others are typed:
  const planes = page.getByLabel(/Lattice planes/);
  const wavelength = page.getByLabel(/Neutron wavelength/);
  await expect(planes).toHaveValue('5 1 1');
  await expect(plot).toContainText('Bragg diffraction, (5 1 1)');
  await redrawn(plot, () => planes.fill('1 1 1'));
  await expect(plot).toContainText('Bragg diffraction, (1 1 1)');
  await redrawn(plot, () => wavelength.fill('4'));
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
  // No diffraction beyond twice the d-spacing (3.266 Å):
  await wavelength.fill('7');
  await expect(page.getByTestId('no-bragg')).toContainText('6.533');
  await expect(plot).toHaveCount(0);
  await wavelength.fill('1.8');
  await drawn(plot);
  const rocking = page.getByTestId('rocking');
  await planes.fill('1 1');
  await expect(rocking).toContainText('three whole numbers');
});
