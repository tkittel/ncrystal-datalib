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

test('browse materials, plot cross sections, report errors', async ({
  page,
}) => {
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') problems.push(m.text());
  });

  // The default material is shown at first:
  await page.goto('./');
  const plot = page.getByTestId('xs-plot');
  const cfg = page.getByTestId('cfg-input');
  await expect(plot).toHaveAttribute('data-drawn', '1');
  await expect(plot).toContainText('Total');
  await expect(page.getByTestId('buildinfo')).toContainText(
    /NCrystal \d+\.\d+\.\d+/,
  );
  const items = page.getByTestId('material-list').getByRole('button');
  expect(await items.count()).toBeGreaterThan(100);

  // Find and select a material:
  await page.getByLabel('Search materials').fill('corundum');
  await expect(items).toHaveCount(1);
  await items.click();
  await expect(cfg).toHaveValue('Al2O3_sg167_Corundum.ncmat');
  await expect(plot).toHaveAttribute('data-drawn', '2');
  await expect(plot).toContainText('Al2O3_sg167_Corundum.ncmat');
  await expect(page).toHaveURL(/#cfg=Al2O3_sg167_Corundum\.ncmat$/);

  // Edit the cfg-string:
  await cfg.fill('Al_sg225.ncmat;temp=10C');
  await cfg.press('Enter');
  await expect(plot).toHaveAttribute('data-drawn', '3');
  await page.getByText('Material information').click();
  await expect(page.getByTestId('dump')).toContainText('283.15');

  // Switch between wavelength and energy:
  await page.getByLabel('energy').check();
  await expect(plot).toContainText('Neutron energy (eV)');

  // A bad cfg-string gives an error message:
  await cfg.fill('nosuchfile.ncmat');
  await cfg.press('Enter');
  const status = page.getByTestId('status');
  await expect(status).toHaveAttribute('data-state', 'error');
  await expect(status).toContainText('nosuchfile.ncmat');

  expect(problems).toEqual([]);
});

test('the cfg-string can be given in the address', async ({ page }) => {
  await page.goto('./#cfg=Be_sg194.ncmat%3Btemp%3D100K');
  await expect(page.getByTestId('cfg-input')).toHaveValue(
    'Be_sg194.ncmat;temp=100K',
  );
  await expect(page.getByTestId('xs-plot')).toContainText(
    'Be_sg194.ncmat;temp=100K',
  );
});

test('validation plots compare with measured data', async ({ page }) => {
  await page.goto('./');
  const list = page.getByTestId('material-list');
  await page.getByLabel('Search materials').fill('Al_sg225');
  await expect(list.getByRole('button')).toContainText('validation');

  // A material with measured data, at a temperature not in its plots:
  await page.goto('./#cfg=Al_sg225.ncmat%3Btemp%3D250K');
  const section = page.getByTestId('validation');
  const plot = section.getByTestId('validation-plot').first();
  await expect(plot).toHaveAttribute('data-drawn', '1');
  await expect(plot).toContainText('Al_sg225.ncmat;temp=250K');
  await expect(plot).toContainText('Total cross section (barn per atom)');
  const source = section.getByRole('link', { name: /^EXFOR \d{8}$/ }).first();
  await expect(source).toHaveAttribute('href', /exfor_json/);
  await expect(section).toContainText('CC BY 4.0');

  // Materials without measured data have no such section:
  await page.goto('./#cfg=C_sg227_Diamond.ncmat');
  await expect(page.getByTestId('xs-plot')).toContainText('Diamond');
  await expect(section).toHaveCount(0);
});
