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

  // At first the page tells how to use it, with the address left as it is:
  await page.goto('./');
  const plot = page.getByTestId('xs-plot');
  const cfg = page.getByTestId('cfg-input');
  const welcome = page.getByTestId('welcome');
  await expect(welcome).toContainText('How to use it');
  await expect(page.getByRole('tab', { name: 'Overview' })).toHaveCount(0);
  await expect(cfg).toHaveValue('');
  expect(page.url()).not.toContain('#');

  // An example shows a material, in the overview:
  await welcome.getByRole('button', { name: 'Aluminium', exact: true }).click();
  await expect(cfg).toHaveValue('stdlib::Al_sg225.ncmat');
  await expect(welcome).toHaveCount(0);
  await expect(plot).toHaveAttribute('data-drawn', '1');
  await expect(plot).toContainText('Total');
  await expect(plot).toContainText('Coherent elastic scattering');
  await expect(plot).not.toContainText('SANS');
  await expect(page.getByTestId('overview')).toContainText('2.69');
  await expect(page.getByTestId('properties')).toContainText('F m -3 m');
  await expect(page.getByRole('tab').last()).toHaveText('Simulation');
  await expect(page).toHaveURL(/#cfg=stdlib%3A%3AAl_sg225\.ncmat$/);
  await expect(page.getByTestId('buildinfo')).toContainText(
    /NCrystal \d+\.\d+\.\d+/,
  );
  // (the commit of this site, as it is built from a git checkout)
  await expect(page.getByTestId('site-commit')).toHaveText(/^[0-9a-f]{7}$/);
  const items = page.getByTestId('material-list').getByRole('button');
  expect(await items.count()).toBeGreaterThan(100);

  // Find and select a material:
  await page.getByLabel('Search materials').fill('corundum');
  await expect(items).toHaveCount(1);
  await items.click();
  // (cfg-strings of the library say so)
  await expect(cfg).toHaveValue('stdlib::Al2O3_sg167_Corundum.ncmat');
  await expect(plot).toHaveAttribute('data-drawn', '2');
  await expect(plot).toContainText('stdlib::Al2O3_sg167_Corundum.ncmat');
  await expect(page).toHaveURL(/#cfg=stdlib%3A%3AAl2O3_sg167_Corundum\.ncmat$/);
  await expect(items).toHaveClass(/selected/);

  // Other names of materials are found in the notes of their data files:
  await page.getByLabel('Search materials').fill('plexiglass');
  await expect(items).toHaveCount(1);
  await expect(items).toContainText('AcrylicGlass_C5O2H8.ncmat');
  await expect(items).toContainText(
    'Also known as Acrylic (glass), Plexiglass',
  );
  // Gases are composed rather than listed:
  const pointer = page.getByTestId('compose-pointer');
  await expect(pointer).toHaveCount(0);
  await page.getByLabel('Search materials').fill('helium gas');
  await pointer.getByRole('button').click();
  await expect(page.getByRole('tab', { name: 'Compose' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await page.getByRole('tab', { name: 'Data library' }).click();

  // Edit the cfg-string:
  await cfg.fill('Al_sg225.ncmat;temp=10C');
  await cfg.press('Enter');
  await expect(plot).toHaveAttribute('data-drawn', '3');
  // Other views of the material are in tabs, and in the address:
  const tab = (name: string) => page.getByRole('tab', { name });
  await tab('Information').click();
  await expect(page).toHaveURL(/temp%3D10C&view=info$/);
  const props = page.getByTestId('properties');
  await expect(props).toContainText('283.15 K (10 °C)');
  await expect(props).toContainText('F m -3 m (number 225)');
  await expect(page.getByTestId('atoms')).toContainText('phonon spectrum');
  // The unit cell, with the atoms at its 8 corners and on its 6 faces:
  const cell = page.getByTestId('unitcell');
  await expect(cell).toHaveAttribute('data-atoms', '14');
  await expect(cell).toHaveAttribute('data-drawn', '1');
  await expect(page.getByTestId('unitcell-legend')).toHaveText(
    'Al: 4 in the cell',
  );
  await expect(page.getByTestId('cell-parameters')).toContainText(
    'a = b = c = 4.04958 Å',
  );
  await cell.focus();
  await cell.press('ArrowRight');
  await expect(cell).toHaveAttribute('data-drawn', '2');
  // Without perspective, and with the atoms hidden and shown again:
  await page.getByLabel('Orthographic view').check();
  await expect(cell).toHaveAttribute('data-drawn', '3');
  await page.getByLabel('Al: 4 in the cell').uncheck();
  await expect(cell).toHaveAttribute('data-atoms', '0');
  const cellView = page.locator('.unitcell');
  await cellView.getByRole('button', { name: 'Reset' }).click();
  await expect(cell).toHaveAttribute('data-atoms', '14');
  await expect(page.getByLabel('Orthographic view')).not.toBeChecked();
  // Clicking an atom shows its site (an atom is found by trying points
  // around the centre):
  const orbit = page.getByTestId('orbit');
  const box = await cell.boundingBox();
  if (!box) throw new Error('No unit cell');
  for (let i = 0; i < 100 && !(await orbit.count()); i++) {
    const [dx, dy] = [((i % 10) - 4.5) * 12, (Math.floor(i / 10) - 4.5) * 12];
    await cell.click({
      position: { x: box.width / 2 + dx, y: box.height / 2 + dy },
    });
  }
  await expect(orbit).toContainText('a site of Al, multiplicity 4');
  await cell.click({ position: { x: 5, y: 5 } });
  await expect(orbit).toHaveCount(0);
  const vdos = page.getByTestId('vdos-plot');
  await expect(vdos).toHaveAttribute('data-drawn', '1');
  await expect(page.getByTestId('planes').getByRole('row')).toHaveCount(101);
  await expect(page.getByTestId('comments')).toContainText('Aluminium');
  const dump = page.getByTestId('dump');
  await expect(dump).toBeHidden();
  await page.getByText('Full description by NCrystal').click();
  await expect(dump).toContainText('283.15');
  await expect(dump).toContainText('left out for brevity');
  await page.getByLabel('Detail').selectOption('Everything');
  await expect(dump).toHaveAttribute('data-verbosity', '2');
  await expect(dump).not.toContainText('left out for brevity');
  await expect(plot).toHaveCount(0);
  await tab('Cross sections').click();
  await expect(page).toHaveURL(/temp%3D10C&view=xs$/);

  // Switch between wavelength and energy:
  await page.getByLabel('energy').check();
  await expect(plot).toContainText('Neutron energy (eV)');

  // A bad cfg-string gives an error message:
  await cfg.fill('nosuchfile.ncmat');
  await cfg.press('Enter');
  const status = page.getByTestId('status');
  await expect(status).toHaveAttribute('data-state', 'error');
  await expect(status).toContainText('nosuchfile.ncmat');

  // The title of the page leads back to the start:
  await page.getByRole('link', { name: /data library/ }).click();
  await expect(welcome).toBeVisible();
  await expect(page).toHaveURL(/\/$/);

  expect(problems).toEqual([]);
});

test('the cards of the landing page lead on', async ({ page }) => {
  await page.goto('./');
  const card = (name: RegExp) => page.getByRole('button', { name });
  await card(/^Look closely/).click();
  await expect(page.getByRole('tab', { name: 'Information' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await page.goto('./');
  await card(/^Tune its cfg-string/).click();
  await expect(page.getByTestId('cfg-params')).toHaveAttribute('open', '');
  await page.goto('./');
  await card(/^Make new materials/).click();
  await expect(page.getByTestId('composer')).toBeVisible();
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

test('parameters of the cfg-string can be edited', async ({ page }) => {
  await page.goto('./#cfg=Al_sg225.ncmat%3Bbragg%3D0');
  const cfg = page.getByTestId('cfg-input');
  const plot = page.getByTestId('xs-plot');
  const panel = page.getByTestId('cfg-params');
  const summary = panel.locator('summary').first();
  await expect(summary).toHaveText('Parameters (1 set)');
  await summary.click();

  // Values are checked and brought to standard form by NCrystal:
  const coh = panel.getByLabel('coh_elas', { exact: true });
  await expect(coh).not.toBeChecked();
  await panel.getByLabel('temp').fill('20C');
  await panel.getByLabel('temp').press('Enter');
  await expect(cfg).toHaveValue('Al_sg225.ncmat;coh_elas=0;temp=293.15');
  await expect(plot).toContainText('temp=293.15');
  await expect(panel.getByLabel('temp')).toHaveValue('293.15');
  await expect(panel).toContainText('Units: K [default], C, F.');

  await panel.getByLabel('temp').fill('warm');
  await panel.getByLabel('temp').press('Enter');
  await expect(panel.locator('.problem')).toContainText('invalid value "warm"');
  await expect(cfg).toHaveValue('Al_sg225.ncmat;coh_elas=0;temp=293.15');

  // Back to default values (the box is ticked once NCrystal has checked the
  // new cfg-string, so check() might look too early):
  await coh.click();
  await expect(coh).toBeChecked();
  await expect(cfg).toHaveValue('Al_sg225.ncmat;temp=293.15');
  await expect(summary).toHaveText('Parameters (1 set)');
  await panel.getByRole('button', { name: 'Reset' }).click();
  await expect(cfg).toHaveValue('Al_sg225.ncmat');
  await expect(summary).toHaveText('Parameters');
});

test('validation plots compare with measured data', async ({ page }) => {
  await page.goto('./');
  const list = page.getByTestId('material-list');
  await page.getByLabel('Search materials').fill('Al_sg225');
  await expect(list.getByRole('button')).toContainText('validation');

  // A material with measured data, at a temperature not in its plots:
  await page.goto('./#cfg=Al_sg225.ncmat%3Btemp%3D250K');
  const section = page.getByTestId('validation');
  const tab = page.getByRole('tab', { name: 'Validation' });
  await expect(section).toHaveCount(0);
  await tab.click();
  await expect(page).toHaveURL(/view=validation$/);
  const plot = section.getByTestId('validation-plot').first();
  await expect(plot).toHaveAttribute('data-drawn', '1');
  await expect(plot).toContainText('Al_sg225.ncmat;temp=250K');
  await expect(plot).toContainText('Total cross section (barn per atom)');
  const source = section.getByRole('link', { name: /^EXFOR \d{8}$/ }).first();
  await expect(source).toHaveAttribute('href', /exfor_json/);
  await expect(section).toContainText('CC BY 4.0');

  // Materials without measured data have no such view:
  await page.goto('./#cfg=C_sg227_Diamond.ncmat&view=validation');
  await expect(page.getByTestId('xs-plot')).toContainText('Diamond');
  await expect(tab).toHaveCount(0);
  await expect(section).toHaveCount(0);
});

test('materials can be composed from a formula', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('tab', { name: 'Compose' }).click();
  const composer = page.getByTestId('composer');
  const composed = composer.getByTestId('composed-cfg');
  const cfg = page.getByTestId('cfg-input');
  const show = composer.getByRole('button', { name: 'Show this material' });

  // Air, as the gas mixture shown at first:
  await expect(composed).toHaveText('gasmix::air');
  await composer.getByLabel('Relative humidity (%)').fill('50');
  await composer.getByLabel('Pressure').fill('900');
  await composer.getByLabel('unit').first().selectOption('hPa');
  await expect(composed).toHaveText('gasmix::air/900hPa/0.5relhumidity');
  await show.click();
  await expect(cfg).toHaveValue('gasmix::air/900hPa/0.5relhumidity');
  await expect(page.getByTestId('xs-plot')).toContainText('gasmix::air');

  // A mixture of two gases:
  const component = composer.getByLabel('Component', { exact: true });
  const add = composer.getByRole('button', { name: 'Add a component' });
  await add.click();
  await expect(show).toBeDisabled();
  await component.nth(1).fill('CO2');
  await composer.getByLabel('Fraction').nth(0).fill('0.8');
  await composer.getByLabel('Fraction').nth(1).fill('0.2');
  // (air is a mixture already)
  await expect(composer).toContainText('Air can only be used on its own');
  await expect(show).toBeDisabled();
  await component.nth(0).fill('Ar');
  await composer.getByLabel('Fraction').nth(0).fill('0.7');
  await expect(composer).toContainText('must add up to 1');
  await composer.getByLabel('Fraction').nth(1).fill('0.3');
  await expect(composed).toContainText('gasmix::0.7xAr+0.3xCO2/');
  await expect(show).toBeEnabled();
  // What only NCrystal can tell:
  await component.nth(0).fill('Xx');
  await expect(composer).toContainText('NCrystal can not use it');
  await expect(show).toBeDisabled();

  // An amorphous solid:
  await composer.getByLabel('Amorphous solid').check();
  await composer.getByLabel('Chemical formula').fill('B4C');
  await composer.getByLabel('Density').fill('2.52');
  await expect(composed).toHaveText('solid::B4C/2.52gcm3');
  await show.click();
  await expect(page.getByTestId('status')).toHaveAttribute(
    'data-state',
    'done',
  );
  await page.getByRole('tab', { name: 'Information' }).click();
  await expect(page.getByTestId('properties')).toContainText('B 80 %, C 20 %');
  await expect(page.getByTestId('planes')).toHaveCount(0);
});

test('materials of several phases', async ({ page }) => {
  // (also an example of the landing page)
  await page.goto('./');
  await page.getByRole('button', { name: 'Aluminium + 5% corundum' }).click();
  await expect(page.getByTestId('xs-plot')).toHaveAttribute('data-drawn', '1');
  await expect(page.getByTestId('status')).not.toHaveAttribute(
    'data-state',
    'error',
  );
  await page.goto('./#cfg=Al_sg225.ncmat');
  const cfg = page.getByTestId('cfg-input');
  const add = page.getByRole('button', { name: 'Add as a phase' });
  const panel = page.getByTestId('phases');
  await expect(panel).toHaveCount(0);
  await add.click();
  await expect(panel.getByTestId('phases-problem')).toHaveText(
    'No phase has a fraction above 0.',
  );
  // (cfg-strings can come from anywhere, here typed in)
  await cfg.fill('Cu_sg225.ncmat;temp=200K');
  await add.click();
  // (phases start with a fraction of 0, which leaves them out)
  await cfg.fill('Fe_sg229_Iron-alpha.ncmat');
  await add.click();
  await panel.getByLabel('fraction of phase 1').fill('7');
  await panel.getByLabel('fraction of phase 2').fill('3');
  await panel
    .getByRole('button', { name: 'Rescale fractions so they add up to 1' })
    .click();
  await expect(panel.getByLabel('fraction of phase 1')).toHaveValue('0.7');
  await expect(panel.getByLabel('fraction of phase 3')).toHaveValue('0');
  const result = 'phases<0.7*Al_sg225.ncmat&0.3*Cu_sg225.ncmat;temp=200K>';
  await expect(panel.getByTestId('phases-cfg')).toHaveText(result);
  await expect(page).toHaveURL(/phase=0\.7/);
  // By mass, the phases take up volumes in inverse ratio to their densities
  // (2.7 and 9 g/cm3):
  const byMass = panel.getByLabel(/Fractions by mass/);
  await byMass.check();
  await expect(panel.getByTestId('phases-cfg')).toHaveText(
    /^phases<0\.88\d*\*Al_sg225\.ncmat&0\.11\d*\*Cu/,
  );
  await expect(page).toHaveURL(/phasesby=mass/);
  await byMass.uncheck();
  await panel.getByRole('button', { name: 'Show', exact: true }).click();
  await expect(cfg).toHaveValue(result);
  await expect(page.getByTestId('xs-plot')).toContainText('Cu_sg225.ncmat');
  await expect(page.getByTestId('status')).not.toHaveAttribute(
    'data-state',
    'error',
  );

  // The phases are kept in the address, and those of a cfg-string can be
  // edited:
  await page.reload();
  await expect(panel.getByTestId('phases-cfg')).toHaveText(result);
  await panel.getByRole('button', { name: 'Remove all' }).click();
  await expect(panel).toHaveCount(0);
  await page.getByRole('button', { name: 'Edit the phases' }).click();
  await expect(panel.getByLabel('cfg-string of phase 2')).toHaveValue(
    'Cu_sg225.ncmat;temp=200K',
  );
  await panel
    .getByRole('button', { name: 'Remove', exact: true })
    .first()
    .click();
  await expect(panel.getByLabel('cfg-string of phase 2')).toHaveCount(0);
});

test('simulations of neutrons on a sample', async ({ page }) => {
  await page.goto('./#cfg=Al_sg225.ncmat&view=sim');
  const section = page.getByTestId('minimc');
  const status = section.getByTestId('minimc-status');
  const run = section.getByRole('button', { name: 'Run simulation' });
  const plot = section.getByTestId('minimc-plot');

  await section
    .getByTestId('scenario-input')
    .fill('1.8Aa pencil on 1cm sphere');
  await run.click();
  await expect(plot).toHaveAttribute('data-drawn', '1');
  await expect(section.getByTestId('minimc-summary')).toContainText(
    /^1\.8Å neutrons on a sphere with radius 5mm: [\d.]+% left the sample without being scattered/,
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

  // Results are for the material shown:
  await page.getByTestId('cfg-input').fill('Al_sg225.ncmat;temp=100K');
  await page.getByTestId('cfg-input').press('Enter');
  await expect(page).toHaveURL(/temp%3D100K&view=sim$/);
  await expect(plot).toHaveCount(0);

  // A long simulation can be stopped, and nothing runs afterwards:
  const stop = section.getByRole('button', { name: 'Stop' });
  await section.getByTestId('scenario-input').fill('1.8Aa on 1m slab');
  await section.getByLabel('Neutrons').selectOption('1e7');
  await run.click();
  await expect(status).toHaveText('Simulating...');
  await stop.click();
  await expect(status).toHaveAttribute('data-state', 'done');
  await page.waitForTimeout(300);
  await expect(run).toBeVisible();
  await expect(stop).toHaveCount(0);
  await expect(plot).toHaveCount(0);
});

test('cfg-strings can be copied', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('./#cfg=stdlib%3A%3ABe_sg194.ncmat%3Btemp%3D100K');
  await expect(page.getByTestId('xs-plot')).toHaveAttribute('data-drawn', '1');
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

test('light and dark colours', async ({ page }) => {
  // The page follows the system, unless a choice is made:
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('./#cfg=stdlib%3A%3AAl_sg225.ncmat');
  const html = page.locator('html');
  const logo = page.getByRole('img', { name: 'NCrystal' });
  const plot = page.getByTestId('xs-plot');
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await expect(logo).toHaveAttribute('src', /compact-dark/);
  await expect(plot).toHaveAttribute('data-drawn', '1');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(html).toHaveAttribute('data-theme', 'light');
  await expect(logo).not.toHaveAttribute('src', /dark/);
  // Plots are drawn again in the other colours:
  await expect(plot).toHaveAttribute('data-drawn', '2');
  await page.getByLabel('Colours of the page').selectOption('Dark');
  await expect(html).toHaveAttribute('data-theme', 'dark');
  // The choice is remembered while the tab is open:
  await page.reload();
  await expect(html).toHaveAttribute('data-theme', 'dark');
  const other = await page.context().newPage();
  await other.goto('./');
  await expect(other.locator('html')).toHaveAttribute('data-theme', 'light');
  await other.close();
  await page.getByLabel('Colours of the page').selectOption('system');
  await expect(html).toHaveAttribute('data-theme', 'light');
});

test('kernels, planes of a family, and data files', async ({ page }) => {
  await page.goto('./#cfg=stdlib%3A%3AAl_sg225.ncmat&view=info');

  // The kernel is a picture behind the curves:
  const kernel = page.getByTestId('kernel-plot');
  await expect(kernel).toHaveAttribute('data-drawn', '1');
  await expect(kernel).toContainText('Al in stdlib::Al_sg225.ncmat');
  await expect(kernel).toContainText('25.3 meV');
  await expect(kernel).toContainText('Free atom at rest');
  await expect(kernel.locator('image')).toHaveCount(1);
  await expect(page.getByTestId('kernel-grid')).toContainText(
    /Tabulated at \d+ values of α and \d+ of β, for 293.15 K/,
  );
  // Zooming in can be undone one step at a time:
  const back = page.getByRole('button', { name: 'Zoom out a step' });
  await expect(back).toHaveCount(0);
  await kernel.scrollIntoViewIfNeeded();
  const area = await kernel.locator('.nsewdrag').first().boundingBox();
  if (!area) throw new Error('No plot area');
  const at = (f: number) => [area.x + f * area.width, area.y + f * area.height];
  // (the labels of the α axis, in any order)
  const ticks = async () =>
    (await kernel.locator('.xtick').allTextContents()).sort();
  const before = await ticks();
  for (const [f0, f1] of [
    [0.1, 0.5],
    [0.2, 0.6],
  ]) {
    const [x0 = 0, y0 = 0] = at(f0 as number);
    const [x1 = 0, y1 = 0] = at(f1 as number);
    await page.mouse.move(x0, y0);
    await page.mouse.down();
    await page.mouse.move(x1, y1, { steps: 5 });
    await page.mouse.up();
  }
  await expect(back).toBeVisible();
  await back.click();
  await back.click();
  await expect(back).toHaveCount(0);
  await expect.poll(ticks).toEqual(before);

  await page.getByLabel('Neutron energies (meV)').fill('5');
  await expect(kernel).toHaveAttribute('data-drawn', '2');
  await expect(kernel).toContainText('5 meV');
  await expect(kernel).not.toContainText('25.3 meV');
  await page.getByLabel('Logarithmic α axis').check();
  await expect(kernel).toHaveAttribute('data-drawn', '3');
  await expect(kernel.locator('image')).toHaveCount(1);
  // Other scales of the colours:
  const colours = page.getByTestId('kernel').getByRole('combobox').last();
  await colours.selectOption('linear');
  await expect(kernel).toHaveAttribute('data-drawn', '4');
  await expect(kernel.locator('.colorbar')).toContainText('0.1');
  await colours.selectOption('log10');
  await expect(kernel).toHaveAttribute('data-drawn', '5');
  await expect(kernel.locator('.colorbar')).toContainText('10⁻¹⁰');

  // Scatterings sampled with the physics in use, with and without elastic
  // scattering:
  const source = page.getByTestId('kernel-source');
  await source.selectOption('sampled');
  await expect(kernel).toContainText('Sampled scatterings in stdlib::Al');
  await expect(kernel).not.toContainText('Free atom at rest');
  await expect(kernel.locator('image')).toHaveCount(1);
  await expect(page.getByTestId('kernel-grid')).toContainText('200 by 160');
  await page.getByLabel('Elastic scattering').check();
  await expect(page.getByTestId('kernel-grid')).toContainText('200 by 160');
  await source.selectOption('table');
  await expect(kernel).toContainText('Free atom at rest');

  // The planes of a family, with their normals:
  const planes = page.getByTestId('planes');
  const open311 = planes.getByRole('button', { name: '3 1 1', exact: true });
  await open311.click();
  const family = page.getByTestId('family');
  await expect(family.getByRole('row')).toHaveCount(13);
  await expect(family).toContainText('0.904534, 0.301511, 0.301511');
  await open311.click();
  await expect(family).toHaveCount(0);

  // The data file in full, which is only fetched when asked for:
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
});

test('data files of the user', async ({ page }) => {
  const ncmat = (a: number) =>
    [
      'NCMAT v7',
      '# A made-up material',
      '@CELL',
      `  cubic ${a}`,
      '@SPACEGROUP',
      '  225',
      '@ATOMPOSITIONS',
      '  Al 0 0 0',
      '  Al 0 1/2 1/2',
      '  Al 1/2 0 1/2',
      '  Al 1/2 1/2 0',
      '@DYNINFO',
      '  element Al',
      '  fraction 1',
      '  type vdosdebye',
      '  debye_temp 410',
      '',
    ].join('\n');
  const file = (name: string, text: string) => ({
    name,
    mimeType: 'text/plain',
    buffer: Buffer.from(text),
  });

  await page.goto('./#cfg=stdlib%3A%3AAl_sg225.ncmat');
  const plot = page.getByTestId('xs-plot');
  await expect(plot).toHaveAttribute('data-drawn', '1');
  await page.getByRole('tab', { name: 'Own files' }).click();
  const input = page.getByTestId('userfile-input');
  const list = page.getByTestId('userfile-list').getByRole('listitem');

  // Other files are turned down:
  await input.setInputFiles(file('notes.txt', 'Not a data file'));
  await expect(page.locator('.userfiles')).toContainText(
    'notes.txt is not in the NCMAT format.',
  );
  await expect(list).toHaveCount(0);

  // A file added is shown at once:
  await input.setInputFiles(file('my made-up.ncmat', ncmat(4)));
  await expect(list).toHaveCount(1);
  await expect(page.getByTestId('cfg-input')).toHaveValue('my_made-up.ncmat');
  await expect(plot).toContainText('my_made-up.ncmat');
  await page.getByRole('tab', { name: 'Information' }).click();
  const props = page.getByTestId('properties');
  await expect(props).toContainText('= 4 Å');

  // A new file of the same name takes its place:
  await input.setInputFiles(file('my made-up.ncmat', ncmat(5)));
  await expect(props).toContainText('= 5 Å');
  await expect(list).toHaveCount(1);

  // The files are still there the next time:
  await page.reload();
  await expect(props).toContainText('= 5 Å');
  await page.getByRole('tab', { name: 'Own files' }).click();
  await expect(list).toHaveCount(1);
  await page.getByRole('button', { name: 'Remove my_made-up.ncmat' }).click();
  await expect(list).toHaveCount(0);
});

test('plugins of NCrystal', async ({ page }) => {
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(e.message));

  await page.goto('./#cfg=stdlib%3A%3AAl_sg225.ncmat');
  const plot = page.getByTestId('xs-plot');
  const cfg = page.getByTestId('cfg-input');
  const status = page.getByTestId('status');
  await expect(plot).toHaveAttribute('data-drawn', '1');
  await expect(page.getByTestId('material-list')).not.toContainText('dummy');

  // The plugins known are listed, with what they are and where from. (Only
  // the examples of NCrystal itself are sure to be in every build.)
  await page.getByRole('tab', { name: 'Plugins' }).click();
  const plugins = page.getByTestId('plugin-list').getByRole('listitem');
  const example = plugins.filter({ hasText: 'DummyDataPlugin' });
  await expect(example).toContainText(
    /^DummyDataPlugin1 data file \(\d+ bytes\)/,
  );
  await expect(example).toContainText('only provides a static set of NCMAT');
  await expect(example.getByRole('link', { name: 'Sources' })).toHaveAttribute(
    'href',
    /^https:\/\/github\.com\//,
  );
  const useData = page.getByLabel('DummyDataPlugin', { exact: true });
  const useCode = page.getByLabel('DummyPlugin', { exact: true });
  await expect(useData).not.toBeChecked();

  // Putting a plugin to use leaves the material shown as it is, and says so.
  // The data files of the plugin are then listed with it:
  await useData.check();
  await expect(page).toHaveURL(/plugin=DummyDataPlugin$/);
  const changed = page.getByTestId('plugins-changed');
  await expect(changed).toContainText('so this material was calculated again');
  await expect(cfg).toHaveValue('stdlib::Al_sg225.ncmat');
  await expect(page.getByTestId('plugin-warning')).toHaveCount(0);
  const file = example
    .getByTestId('plugin-files')
    .getByRole('button', { name: 'dummy.ncmat' });
  await file.click();
  await expect(cfg).toHaveValue('plugins::DummyDataPlugin/dummy.ncmat');
  await expect(file).toHaveClass(/selected/);
  await expect(changed).toHaveCount(0);
  await expect(page.getByTestId('plugin-warning')).toHaveText(
    'Warning: this material needs the plugin DummyDataPlugin, which is not part of NCrystal itself.',
  );

  await expect(plot).toContainText('plugins::DummyDataPlugin/dummy.ncmat');
  await expect(status).toHaveAttribute('data-state', 'done');
  // ... but not in the list of the standard data library:
  await page.getByRole('tab', { name: 'Data library' }).click();
  await page.getByPlaceholder('Search materials').fill('dummy');
  await expect(
    page.getByTestId('material-list').getByRole('button'),
  ).toHaveCount(0);
  // ... and the data itself can be read:
  await page.getByRole('tab', { name: 'Information' }).click();
  await page.getByText('Data of plugins::DummyDataPlugin/dummy.ncmat').click();
  await expect(page.getByTestId('ncmat')).toContainText('NCMAT v');
  await page.getByRole('tab', { name: 'Cross sections' }).click();

  // The physics of a plugin is only there while it is in use: that of the
  // example gives its data file 6 barn of incoherent elastic scattering.
  // Without it, the page only tells so, and how to enable it:
  const missing = page.getByTestId('missing-plugins');
  await cfg.fill('plugins::DummyPlugin/somefile.ncmat');
  await cfg.press('Enter');
  await expect(missing).toContainText('plugin DummyPlugin, which is not in');
  await expect(page.getByRole('tab', { name: 'Overview' })).toHaveCount(0);
  await expect(status).toHaveText('');
  await page.getByRole('tab', { name: 'Plugins' }).click();
  await useCode.check();
  await expect(missing).toHaveCount(0);
  await expect(status).toHaveAttribute('data-state', 'done');
  await expect(plot).toContainText('Incoherent elastic scattering');
  await expect(page).toHaveURL(/plugin=DummyPlugin&plugin=DummyDataPlugin$/);
  await useCode.uncheck();
  await expect(missing).toBeVisible();
  await expect(page).toHaveURL(/plugin=DummyDataPlugin$/);
  // ... also when it is one of several phases:
  await cfg.fill(
    'phases<0.5*Al_sg225.ncmat&0.5*plugins::DummyPlugin/somefile.ncmat>',
  );
  await cfg.press('Enter');
  await expect(missing).toContainText('plugin DummyPlugin, which is not in');
  // ... and the box can enable it:
  await missing.getByRole('button', { name: 'Enable DummyPlugin' }).click();
  await expect(missing).toHaveCount(0);
  await expect(status).toHaveAttribute('data-state', 'done');
  await expect(page).toHaveURL(
    /phases.*plugin=DummyPlugin&plugin=DummyDataPlugin$/,
  );

  // The plugins in use are part of the address:
  await page.goto(
    './#cfg=plugins%3A%3ADummyPlugin%2Fsomefile.ncmat&plugin=DummyPlugin',
  );
  await page.reload();
  await expect(plot).toContainText('plugins::DummyPlugin/somefile.ncmat');
  await expect(status).toHaveAttribute('data-state', 'done');
  await page.getByRole('tab', { name: 'Plugins' }).click();
  await expect(useCode).toBeChecked();
  await expect(useData).not.toBeChecked();

  expect(problems).toEqual([]);
});
