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

test('simulations of neutrons on a sample', async ({ page }) => {
  await page.goto('./#cfg=Al_sg225.ncmat&view=sim');
  const section = page.getByTestId('minimc');
  const status = section.getByTestId('minimc-status');
  const run = section.getByRole('button', { name: 'Run simulation' });
  const plot = section.getByTestId('minimc-plot');
  const command = section.getByTestId('minimc-command');

  // It runs at once, with the scenario chosen automatically:
  await drawn(plot);
  await expect(command).toHaveText(
    "ncrystal_minimc 'Al_sg225.ncmat' '1e5 times' --tally=theta",
  );

  await section
    .getByTestId('scenario-input')
    .fill('1.8Aa pencil on 1cm sphere');
  await run.click();
  await expect(command).toContainText('1.8Aa pencil');
  await expect(section.getByTestId('minimc-summary')).toContainText(
    /^1\.8 Å neutrons on a sphere with radius 5mm: [\d.]+ % left the sample without being scattered/,
  );
  await expect(plot).toContainText('Scattering angle (degree)');
  await expect(plot).toContainText('Scattered once, elastically');
  await expect(section.getByTestId('minimc-command')).toHaveText(
    "ncrystal_minimc 'Al_sg225.ncmat' '1.8Aa pencil on 1cm sphere 1e5 times' --tally=theta",
  );

  // Another quantity of the same simulation:
  await section.getByLabel('Show').selectOption({ label: 'Energy loss (eV)' });
  await expect(plot).toContainText('Energy loss (eV)');
  await expect(section.getByTestId('minimc-command')).toContainText(
    '--tally=de',
  );

  // Errors are reported, and the earlier result stays:
  await section.getByTestId('scenario-input').fill('nonsense');
  await run.click();
  await expect(status).toHaveAttribute('data-state', 'error');
  await expect(status).toContainText('nonsense');
  await expect(plot).toBeVisible();

  // Results stay when looking at other views:
  await page.getByRole('tab', { name: 'Cross sections' }).click();
  await expect(page.getByTestId('xs-plot')).toContainText('Total');
  await expect(plot).toBeHidden();
  await page.getByRole('tab', { name: 'Simulation' }).click();
  await expect(plot).toContainText('Energy loss (eV)');

  // Results are for the material shown, which runs anew (with the scenario
  // given, if any):
  await section.getByTestId('scenario-input').fill('');
  await page.getByTestId('cfg-input').fill('Al_sg225.ncmat;temp=100K');
  await page.getByTestId('cfg-input').press('Enter');
  await expect(page).toHaveURL(/temp%3D100K&view=sim$/);
  await expect(command).toContainText("'Al_sg225.ncmat;temp=100K' '1e5 times'");

  // A long simulation can be stopped, and nothing runs afterwards:
  const stop = section.getByRole('button', { name: 'Stop' });
  await section.getByTestId('scenario-input').fill('1.8Aa on 1m slab');
  await section.getByLabel('Neutrons').selectOption('1e7');
  await run.click();
  await expect(status).toHaveText('Simulating...');
  await stop.click();
  await expect(status).toHaveAttribute('data-state', 'done');
  await expect(run).toBeVisible();
  await expect(stop).toHaveCount(0);
  await expect(command).not.toContainText('1m slab');
  // (a later result is not replaced by the stopped one)
  await section.getByLabel('Neutrons').selectOption('1e5');
  await section.getByTestId('scenario-input').fill('2Aa pencil on 1cm sphere');
  await run.click();
  await drawn(plot);
  await expect(section.getByTestId('minimc-command')).toContainText('2Aa');
  await expect(section.getByTestId('minimc-command')).not.toContainText(
    '1m slab',
  );
});

test('single scatterings, sampled with the physics in use', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('./#cfg=stdlib%3A%3AAl_sg225.ncmat&view=sim');
  const sampled = page.getByTestId('sampled-kernel');
  await drawn(sampled);
  await expect(sampled).toContainText('25.3 meV neutrons in "stdlib::Al');
  await expect(sampled).toContainText('Kinematic limit');
  await expect(plotParts(sampled).picture).toHaveCount(1);
  await expect(page.getByTestId('sampled-grid')).toContainText('200 by 160');
  // The distributions of energy transfer and angle, side by side:
  const energy = page.getByTestId('sampled-energy');
  const angle = page.getByTestId('sampled-angle');
  await drawn(energy);
  await expect(angle).toContainText('cos θ');
  // (both measured at once, as the page may move meanwhile)
  const [e, a] = await page.evaluate(() =>
    ['sampled-energy', 'sampled-angle'].map(
      (id) =>
        document.querySelector(`[data-testid="${id}"]`)?.getBoundingClientRect()
          .top,
    ),
  );
  expect(a).toBe(e);
  // ... each with a linear or logarithmic y-axis (not x, which has negative
  // values):
  await redrawn(angle, () => angle.locator('..').getByLabel('log y').check());
  for (const plot of [energy, angle])
    await expect(plot.locator('..').getByLabel('log x')).toHaveCount(0);

  // Showing elastic scattering keeps the zoom:
  const back = sampled.locator('..').getByRole('button', { name: 'Undo zoom' });
  await sampled.scrollIntoViewIfNeeded();
  const box = await plotParts(sampled).area.boundingBox();
  if (!box) throw new Error('No plot area');
  await page.mouse.move(box.x + 0.1 * box.width, box.y + 0.1 * box.height);
  await page.mouse.down();
  await page.mouse.move(box.x + 0.5 * box.width, box.y + 0.5 * box.height, {
    steps: 5,
  });
  await page.mouse.up();
  await expect(back).toBeVisible();
  await redrawn(sampled, () =>
    page.getByLabel('Elastic scattering').selectOption('smeared'),
  );
  await expect(back).toBeVisible();
  // Another energy:
  await redrawn(sampled, () =>
    page.getByLabel('Neutron energy (meV)').fill('5'),
  );
  await expect(sampled).toContainText('5 meV neutrons');
});

test('single scatterings as S(q,omega) or S(alpha,beta)', async ({ page }) => {
  await page.goto('./#cfg=stdlib%3A%3AAl_sg225.ncmat&view=sim');
  const sampled = page.getByTestId('sampled-kernel');
  const axes = page.getByTestId('sampled').getByLabel(/^Axes/);
  await drawn(sampled);
  await expect(sampled).toContainText('σ S(q,ω)');
  await redrawn(sampled, () => axes.selectOption('alphabeta'));
  await expect(sampled).toContainText('σ S(α,β)');
  await expect(page.getByTestId('sampled-grid')).toContainText('293.15 K');
  // Phases at different temperatures: no S(alpha,beta).
  const cfg =
    'phases<0.5*Al_sg225.ncmat;temp=100K&0.5*Fe_sg229_Iron-alpha.ncmat;temp=300K>';
  await page.goto(`./#cfg=${encodeURIComponent(cfg)}&view=sim`);
  await expect(page.getByTestId('no-alphabeta')).toBeVisible();
  await expect(axes.locator('option[value="alphabeta"]')).toBeDisabled();
  await drawn(sampled);
  await expect(sampled).toContainText('σ S(q,ω)');
});

test('editing the energy of single scatterings keeps the page in place', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('./#cfg=stdlib%3A%3AAl_sg225.ncmat&view=sim');
  await drawn(page.getByTestId('sampled-energy'));
  const input = page.getByLabel('Neutron energy (meV)');
  // (the field at the top of the screen, the plots under it)
  await input.evaluate((el) => el.scrollIntoView({ block: 'start' }));
  const top = async () => (await input.boundingBox())?.y ?? Number.NaN;
  await input.click();
  const before = await top();
  await input.press('End');
  for (let i = 0; i < 5; i++) await input.press('Backspace');
  await expect(input).toHaveValue('');
  await expect(page.getByTestId('sampled')).toContainText('above zero');
  // (within a pixel: scrolling may round)
  expect(Math.abs((await top()) - before)).toBeLessThan(1);
  await input.pressSequentially('5');
  await expect(page.getByTestId('sampled-kernel')).toContainText(
    '5 meV neutrons',
  );
  expect(Math.abs((await top()) - before)).toBeLessThan(1);
});

test('no result of another material is left behind', async ({ page }) => {
  await page.goto('./#cfg=Al_sg225.ncmat&view=sim');
  const plot = page.getByTestId('minimc-plot');
  await expect(plot).toContainText('Al_sg225.ncmat');
  const input = page.getByTestId('cfg-input');
  for (const cfg of ['Cu_sg225.ncmat', 'Al_sg225.ncmat']) {
    await page.getByRole('tab', { name: 'Cross sections' }).click();
    // (quotes around it are taken as those it is shown with)
    await input.fill(`"${cfg}"`);
    await input.press('Enter');
    await expect(input).toHaveValue(cfg);
    await page.getByRole('tab', { name: 'Simulation' }).click();
    await expect(plot).toContainText(cfg);
  }
});

test('long titles are wrapped on phones', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(
    './#cfg=Al_sg225.ncmat%3Btemp%3D77K%3Bdcutoff%3D0.4%3Bvdoslux%3D2&view=sim',
  );
  const plot = page.getByTestId('minimc').getByTestId('minimc-plot');
  await drawn(plot);
  const title = plot.locator('.gtitle');
  await expect(title).toContainText('vdoslux=2');
  // (in lines, all of them inside the plot)
  expect(await title.locator('tspan.line').count()).toBeGreaterThan(1);
  const [t, p] = await Promise.all([title.boundingBox(), plot.boundingBox()]);
  expect(t && p && t.x >= p.x && t.x + t.width <= p.x + p.width).toBe(true);
});

test('long legend entries are wrapped on phones', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('./#cfg=Al_sg225.ncmat&view=sim');
  const plot = page.getByTestId('minimc').getByTestId('minimc-plot');
  await drawn(plot);
  const entry = plot
    .locator('.legendtext')
    .filter({ hasText: 'Scattered several times, not' });
  await expect(entry).toHaveCount(1);
  // (in lines, all of them inside the plot)
  expect(await entry.locator('tspan.line').count()).toBeGreaterThan(1);
  const [t, p] = await Promise.all([entry.boundingBox(), plot.boundingBox()]);
  expect(t && p && t.x + t.width <= p.x + p.width).toBe(true);
});
