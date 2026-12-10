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

// Changes made while answers to earlier ones are still coming.

test('a cfg-string with spaces in the address', async ({ page }) => {
  await page.goto('./');
  const input = page.getByTestId('cfg-input');
  await input.fill('Al_sg225.ncmat; temp=10K');
  await input.press('Enter');
  await expect(page).toHaveURL(/temp/);
  await page.reload();
  await expect(input).toHaveValue('Al_sg225.ncmat; temp=10K');
});

test('another cfg-string while a simulation runs', async ({ page }) => {
  await page.goto('./#cfg=Al_sg225.ncmat&view=sim');
  const section = page.getByTestId('minimc');
  await expect(section.getByTestId('minimc-command')).toBeVisible();
  await section.getByTestId('scenario-input').fill('1.8Aa on 1m slab');
  await section.getByLabel('Neutrons').selectOption('1e7');
  await section.getByRole('button', { name: 'Run simulation' }).click();
  await expect(section.getByRole('button', { name: 'Stop' })).toBeVisible();
  const input = page.getByTestId('cfg-input');
  await input.fill('Al_sg225.ncmat;temp=100K');
  await input.press('Enter');
  // (the new one runs, and can be stopped)
  await expect(section.getByRole('button', { name: 'Stop' })).toBeVisible();
  await expect(section.getByTestId('minimc-status')).not.toHaveAttribute(
    'data-state',
    'done',
  );
});

test('parameters changed one right after the other', async ({ page }) => {
  await page.goto('./#cfg=Al_sg225.ncmat');
  const panel = page.getByTestId('cfg-params');
  await panel.locator('summary').first().click();
  await panel.getByLabel('temp', { exact: true }).fill('20C');
  const coh = panel.getByLabel('coh_elas (incl. Bragg diffraction)');
  await coh.click();
  const input = page.getByTestId('cfg-input');
  await expect(input).toHaveValue(/temp=293\.15/);
  await expect(input).toHaveValue(/coh_elas=0/);
  await expect(coh).not.toBeChecked();
});

test('lattice planes after the composition', async ({ page }) => {
  await page.goto('./#cfg=Al_sg225.ncmat&view=composition');
  await expect(page.getByTestId('properties')).toBeVisible();
  await page.getByRole('tab', { name: 'Structure' }).click();
  // (never the planes of the composition, which has none listed)
  const planes = page.getByText(/families of lattice planes/);
  await expect(planes).toContainText('The 100 families');
});
