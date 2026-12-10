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

test('kernels, planes of a family, and data files, in subpages', async ({
  page,
}) => {
  await page.goto('./#cfg=stdlib%3A%3AAl_sg225.ncmat&view=dynamics');
  const tab = (name: string) => page.getByRole('tab', { name });

  // The table of a kind of atom, as a picture behind the curves:
  const kernel = page.getByTestId('kernel-plot');
  const parts = plotParts(kernel);
  const back = page
    .getByTestId('kernel')
    .getByRole('button', { name: 'Zoom out a step' });
  const zoom = async (plot: typeof kernel, f0: number, f1: number) => {
    await plot.scrollIntoViewIfNeeded();
    const box = await plotParts(plot).area.boundingBox();
    if (!box) throw new Error('No plot area');
    await page.mouse.move(box.x + f0 * box.width, box.y + f0 * box.height);
    await page.mouse.down();
    await page.mouse.move(box.x + f1 * box.width, box.y + f1 * box.height, {
      steps: 5,
    });
    await page.mouse.up();
  };
  await drawn(kernel);
  await expect(kernel).toContainText('Al in "stdlib::Al_sg225.ncmat"');
  await expect(kernel).toContainText('25.3 meV');
  await expect(kernel).toContainText('Free atom at rest');
  await expect(parts.picture).toHaveCount(1);
  await expect(page.getByTestId('kernel-grid')).toContainText(
    /Tabulated at \d+ values of α and \d+ of β, for 293.15 K/,
  );

  // Below it, scatterings sampled with the physics in use, at one energy,
  // with their distributions of energy and angle:
  const sampled = page.getByTestId('sampled-kernel');
  await drawn(sampled);
  await expect(sampled).toContainText('25.3 meV neutrons in "stdlib::Al');
  await expect(sampled).toContainText('Kinematic limit');
  await expect(plotParts(sampled).picture).toHaveCount(1);
  await expect(page.getByTestId('sampled-grid')).toContainText('200 by 160');
  await drawn(page.getByTestId('sampled-energy'));
  await expect(page.getByTestId('sampled-angle')).toContainText('cos θ');
  // Showing elastic scattering keeps the zoom:
  const sampledBack = page
    .getByTestId('sampled')
    .getByRole('button', { name: 'Zoom out a step' });
  await zoom(sampled, 0.1, 0.5);
  await expect(sampledBack).toBeVisible();
  await redrawn(sampled, () =>
    page.getByLabel('Elastic scattering').selectOption('smeared'),
  );
  await expect(sampledBack).toBeVisible();
  // Another energy:
  await redrawn(sampled, () =>
    page.getByLabel('Neutron energy (meV)').fill('5'),
  );
  await expect(sampled).toContainText('5 meV neutrons');

  // Zooming in can be undone one step at a time:
  await expect(back).toHaveCount(0);
  // (the labels of the α axis, in any order)
  const ticks = async () => (await parts.xTicks.allTextContents()).sort();
  const before = await ticks();
  await zoom(kernel, 0.1, 0.5);
  await zoom(kernel, 0.2, 0.6);
  await expect(back).toBeVisible();
  await back.click();
  await back.click();
  await expect(back).toHaveCount(0);
  await expect.poll(ticks).toEqual(before);

  await redrawn(kernel, () =>
    page.getByLabel('Neutron energies (meV)').fill('5'),
  );
  await expect(kernel).toContainText('5 meV');
  await expect(kernel).not.toContainText('25.3 meV');
  await redrawn(kernel, () => page.getByLabel('Logarithmic α axis').check());
  await expect(parts.picture).toHaveCount(1);
  // Other scales of the colours:
  const colours = page.getByTestId('kernel').getByRole('combobox').last();
  await redrawn(kernel, () => colours.selectOption('linear'));
  await expect(parts.colourBar).toContainText('0.1');
  await redrawn(kernel, () => colours.selectOption('log10'));
  await expect(parts.colourBar).toContainText('10⁻¹⁰');

  // The planes of a family, with their normals, and one of them shown in
  // the unit cell (each one can be):
  await tab('Structure').click();
  const cell = page.getByTestId('unitcell');
  const planes = page.getByTestId('planes');
  const open311 = planes
    .getByRole('button', { name: '3 1 1', exact: true })
    .first();
  await redrawn(cell, () => open311.click());
  const family = page.getByTestId('family');
  await expect(family.getByRole('row')).toHaveCount(13);
  await expect(family).toContainText('0.904534, 0.301511, 0.301511');
  const member = family.getByRole('button', { name: '1 3 1', exact: true });
  await redrawn(cell, () => member.click());
  await expect(member).toHaveAttribute('aria-pressed', 'true');
  await redrawn(cell, () => open311.click());
  await expect(family).toHaveCount(0);

  // The data file, which is only fetched when asked for:
  await tab('Data file').click();
  const ncmat = page.getByTestId('ncmat');
  await expect(ncmat).toHaveCount(0);
  await page.getByText('Data of stdlib::Al_sg225.ncmat').click();
  // (the description of the format, in the NCrystal sources used)
  await expect(
    page.getByTestId('datafile').getByRole('link', { name: 'NCMAT format' }),
  ).toHaveAttribute('href', /\/blob\/[^/]+\/docs\/ncmat_doc\.md$/);
  await expect(ncmat.locator('.heading').first()).toHaveText(/^NCMAT v\d+/);
  await expect(ncmat.locator('.heading')).toContainText(['@CELL']);
  await expect(ncmat.locator('.comment').first()).toContainText('#');
  await expect(ncmat).toContainText('@DYNINFO');

  // Nothing of the material before is shown for a bad cfg-string:
  await tab('Composition').click();
  await expect(page.getByTestId('properties')).toBeVisible();
  await page.getByTestId('cfg-input').fill('Al_sg225.ncmat;temp=-5K');
  await page.getByTestId('cfg-input').press('Enter');
  await expect(page.getByTestId('status')).toContainText('Error');
  await expect(page.getByTestId('properties')).toHaveCount(0);

  // The legend of the unit cell tells of atoms on several sites:
  await page.goto(
    './#cfg=stdlib%3A%3AAl4C3_sg166_AluminiumCarbide.ncmat&view=structure',
  );
  await expect(page.getByTestId('unitcell-legend')).toContainText(
    'Al: 12 in the cell (2 sites)',
  );
});
