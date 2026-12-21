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

test('validation plots compare with measured data', async ({ page }) => {
  await page.goto('./');
  const list = page.getByTestId('material-list');
  await page.getByLabel('Search materials').fill('Al_sg225');
  await expect(list.getByRole('button').first()).toContainText('validation');

  // A material with measured data, at a temperature not in its plots:
  await page.goto('./#cfg=Al_sg225.ncmat%3Btemp%3D250K');
  const section = page.getByTestId('validation');
  const tab = page.getByRole('tab', { name: 'Validation' });
  await expect(section).toHaveCount(0);
  await tab.click();
  await expect(page).toHaveURL(/view=validation$/);
  const plot = section.getByTestId('validation-plot').first();
  await drawn(plot);
  await expect(plot).toContainText('Total cross section (barn per atom)');
  // (the cfg-string of the page only on request)
  await expect(plot).not.toContainText('Al_sg225.ncmat;temp=250K');
  await section.getByLabel('Show current cfg-string').first().check();
  await expect(plot).toContainText('Al_sg225.ncmat;temp=250K');

  // An overview, of all plots, with a line each which leads to its plot:
  const overview = section.getByTestId('validation-overview');
  const comparisons = section.getByTestId('comparison');
  await expect(overview.getByRole('listitem')).toHaveCount(
    await comparisons.count(),
  );
  await expect(overview.getByRole('listitem').first()).toHaveText(
    /^Total cross section: \d+ curves?, data of /,
  );
  await overview.getByRole('button').last().click();
  await expect(comparisons.last()).toBeInViewport();

  // The data sources and the guide, folded:
  const sources = section.getByTestId('plot-sources').first();
  const source = sources.getByRole('link', { name: /^EXFOR \d{8}$/ }).first();
  await expect(sources.locator('summary')).toHaveText(/^Data sources \(\d+\)$/);
  await expect(source).toBeHidden();
  await sources.locator('summary').click();
  await expect(source).toHaveAttribute('href', /exfor_json/);
  const guide = section.getByTestId('plot-guide').first();
  await expect(guide.getByText('What it tests')).toBeHidden();
  await guide.getByText('Guide').click();
  await expect(guide.getByText('What it tests')).toBeVisible();

  // The data of a plot in detail, with the terms of their use:
  await section
    .getByRole('link', { name: 'More details about the data sources.' })
    .first()
    .click();
  await expect(page).toHaveURL(/view=validation&sources=0$/);
  const details = page.getByTestId('plotsources');
  await expect(details.getByRole('heading', { level: 2 })).toHaveText(
    /^Measured data in (the plot|plot 1 of \d+) of Al_sg225.ncmat$/,
  );
  await expect(details.getByTestId('dataset').first()).toBeVisible();
  await expect(
    details.getByRole('link', { name: /^EXFOR \d{8}$/ }).first(),
  ).toHaveAttribute('href', /exfor_json/);
  await expect(
    details.getByRole('link', { name: 'CC BY 4.0' }).first(),
  ).toHaveAttribute('href', /creativecommons.org\/licenses\/by\/4.0/);
  await expect(
    details.getByRole('link', { name: 'open an issue' }),
  ).toHaveAttribute('href', /github.com\/mctools\/ncrystal\/issues/);
  await details.getByRole('link', { name: 'Back to the plots' }).click();
  await expect(page).toHaveURL(/view=validation$/);
  await drawn(plot);

  // A licence, and a personal communication from an author:
  await page.goto(
    './#cfg=MgH2_sg136_MagnesiumHydride.ncmat&view=validation&sources=0',
  );
  await expect(details).toContainText('CC BY-SA 4.0');
  await expect(details).toContainText(
    'Personal communication from J.I. Márquez Damián (2026)',
  );
  await expect(details).toContainText('Published values divided by 3');

  // Materials without measured data have no such view:
  await page.goto('./#cfg=C_sg227_Diamond.ncmat&view=validation');
  await expect(page.getByTestId('xs-plot')).toContainText('Diamond');
  await expect(tab).toHaveCount(0);
  await expect(section).toHaveCount(0);
});

test('extra curves and measurements are shown on request', async ({ page }) => {
  await page.goto('./#cfg=Fe_sg229_Iron-alpha.ncmat&view=validation');
  const box = page.getByLabel('Show more data sets');
  const plot = page
    .getByTestId('comparison')
    .filter({ has: box })
    .getByTestId('validation-plot');
  await drawn(plot);
  await expect(plot).toContainText('temp=773K');
  await expect(plot).toContainText('Sato et al. (2023), 773 K');
  await expect(plot).not.toContainText('temp=573K');
  await expect(plot).not.toContainText('573 K');
  await box.check();
  await expect(plot).toContainText('temp=573K');
  await expect(plot).toContainText('Sato et al. (2023), 573 K');
  await box.uncheck();
  await expect(plot).not.toContainText('temp=573K');
});
