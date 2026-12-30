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
import { drawn, hasPlugin, plotParts, redrawn } from './helpers';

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
  await drawn(plot);
  // (small, without a legend: pointing at it names the curves)
  await expect(plot).toContainText('stdlib::Al_sg225.ncmat');
  await expect(plot).not.toContainText('Total');
  // (with its main facts, the colours of its atoms, a preview of its unit
  // cell, and cards leading to the other views)
  const overview = page.getByTestId('overview');
  await expect(overview.getByRole('heading').first()).toHaveText(
    'Aluminium (Al, fcc, cubic, SG-225 / Fm-3m)',
  );
  await expect(page.getByTestId('facts')).toContainText('2.699 g/cm³');
  await expect(page.getByTestId('facts')).toContainText('4.676 Å');
  await expect(page.getByTestId('shares')).toHaveText('Al 100 %');
  await drawn(page.getByTestId('unitcell-preview'));
  const cards = overview.getByRole('navigation').getByRole('link');
  await expect(cards).toHaveText([
    /^Composition/,
    /^Structure.*Cubic, face-centred lattice, F m -3 m/,
    /^Dynamics.*Al: phonon spectrum/,
    /^Validation/,
    /^Simulation/,
    /^Data file.*Al_sg225\.ncmat/,
    /^Loaded objects/,
  ]);
  await expect(page.getByRole('tab').last()).toHaveText('Loaded objects');
  await expect(page).toHaveURL(/#cfg=stdlib%3A%3AAl_sg225\.ncmat$/);
  // (all of the small plot leads to the larger one)
  await plot.click();
  await expect(page).toHaveURL(/#cfg=stdlib%3A%3AAl_sg225\.ncmat&view=xs$/);
  await expect(page.getByTestId('plot-controls')).toBeVisible();
  await page.goBack();
  await expect(overview).toBeVisible();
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
  await redrawn(plot, () => items.click());
  // (cfg-strings of the library say so)
  await expect(cfg).toHaveValue('stdlib::Al2O3_sg167_Corundum.ncmat');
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
  // The search knows more than names and comments, and offers to compose
  // gas mixtures and other materials:
  const search = page.getByLabel('Search materials');
  const gasmix = page.getByTestId('offer-gasmix');
  await search.fill('');
  await expect(gasmix).toHaveCount(0);
  await page.getByRole('button', { name: 'is:liquid', exact: true }).click();
  await expect(search).toHaveValue('is:liquid');
  await expect(items.first()).toContainText('.ncmat');
  await expect(gasmix).toHaveCount(0);
  // (also in the data files of plugins, in use or not)
  if (hasPlugin('LiquidHeliumData')) {
    await expect(page.getByTestId('from-plugins')).toBeVisible();
    await expect(items).toContainText(['LiquidHelium_T1.3K.ncmat']);
  }
  // (conditions are added to what is there, and plain words are text)
  await search.fill('aluminium');
  await page.getByRole('button', { name: 'system:cubic', exact: true }).click();
  await expect(search).toHaveValue('aluminium system:cubic');
  await expect(items).toContainText(['Al_sg225.ncmat']);
  await search.fill('has:Al is:crystl');
  await expect(page.getByTestId('search-unknown')).toContainText(
    'Not understood: is:crystl',
  );
  await search.fill('glass');
  await page.getByTestId('offer-solid').click();
  await expect(page.getByRole('tab', { name: 'Compose' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(page.getByLabel('Amorphous solid')).toBeChecked();
  await page.getByRole('tab', { name: 'Data library' }).click();
  await search.fill('helium');
  await expect(items).toContainText(['He_Gas_STP.ncmat']);
  await gasmix.click();
  await expect(page.getByLabel('Gas mixture')).toBeChecked();
  await page.getByRole('tab', { name: 'Data library' }).click();

  // Edit the cfg-string:
  await cfg.fill('Al_sg225.ncmat;temp=10C');
  await redrawn(plot, () => cfg.press('Enter'));
  // Other views of the material are in tabs, and in the address:
  const tab = (name: string) => page.getByRole('tab', { name });
  await tab('Composition').click();
  await expect(page).toHaveURL(/temp%3D10C&view=composition$/);
  const props = page.getByTestId('properties');
  await expect(props).toContainText('283.15 K (10 °C)');
  // (the back button goes to the view and the cfg-string before)
  await page.goBack();
  await expect(tab('Overview')).toHaveAttribute('aria-selected', 'true');
  await page.goBack();
  await expect(cfg).toHaveValue('stdlib::Al2O3_sg167_Corundum.ncmat');
  await page.goForward();
  await page.goForward();
  await expect(tab('Composition')).toHaveAttribute('aria-selected', 'true');
  await expect(cfg).toHaveValue('Al_sg225.ncmat;temp=10C');
  await expect(props).toContainText('283.15 K (10 °C)');
  await expect(props).toContainText('F m -3 m');
  await expect(page.getByTestId('atoms')).toContainText('phonon spectrum');
  // The cards of the overview lead to the other views:
  await tab('Overview').click();
  await cards.filter({ hasText: /^Structure/ }).click();
  await expect(tab('Structure')).toHaveAttribute('aria-selected', 'true');
  await expect(page).toHaveURL(/temp%3D10C&view=structure$/);
  // The unit cell, with the atoms at its 8 corners and on its 6 faces:
  const cell = page.getByTestId('unitcell');
  await expect(cell).toHaveAttribute('data-atoms', '14');
  await drawn(cell);
  await expect(page.getByTestId('unitcell-legend')).toHaveText(
    'Al: 4 in the cell (1 site)',
  );
  const crystal = page.getByTestId('cell-parameters');
  await expect(crystal).toContainText('Cubic, face-centred lattice');
  await expect(crystal).toContainText('F m -3 m (number 225)');
  await expect(crystal).toContainText('192 operations');
  await expect(crystal).toContainText('a = b = c = 4.04958 Å');
  await cell.focus();
  await redrawn(cell, () => cell.press('ArrowRight'));
  // Without perspective, and with the atoms hidden and shown again:
  await redrawn(cell, () => page.getByLabel('Orthographic view').check());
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
  let hit = { x: 0, y: 0 };
  for (let i = 0; i < 100 && !(await orbit.count()); i++) {
    const [dx, dy] = [((i % 10) - 4.5) * 12, (Math.floor(i / 10) - 4.5) * 12];
    hit = { x: box.width / 2 + dx, y: box.height / 2 + dy };
    await cell.click({ position: hit });
  }
  await expect(orbit).toContainText('a site of Al, multiplicity 4');
  // (and clicking it again, or next to the atoms, no longer)
  await cell.click({ position: hit });
  await expect(orbit).toHaveCount(0);
  await cell.click({ position: hit });
  await expect(orbit).toHaveCount(1);
  await cell.click({ position: { x: 5, y: 5 } });
  await expect(orbit).toHaveCount(0);
  await expect(page.getByTestId('planes').getByRole('row')).toHaveCount(101);
  await tab('Dynamics').click();
  await drawn(page.getByTestId('vdos-plot'));
  await tab('Data file').click();
  await expect(page.getByTestId('comments')).toContainText('Aluminium');
  // The objects NCrystal loads: the physics processes, and the Info:
  await tab('Loaded objects').click();
  const scatter = page.getByTestId('process-scatter');
  await expect(scatter.getByRole('listitem').first()).toContainText(
    'components',
  );
  expect(await scatter.getByRole('listitem').count()).toBeGreaterThan(2);
  await expect(page.getByTestId('process-absorption')).toContainText('Abs');
  const dump = page.getByTestId('dump');
  await expect(dump).toContainText('283.15');
  await expect(dump).toContainText('left out for brevity');
  await page.getByLabel('Detail').selectOption('Everything');
  await expect(dump).toHaveAttribute('data-verbosity', '2');
  await expect(dump).not.toContainText('left out for brevity');
  await expect(plot).toHaveCount(0);
  await tab('Cross sections').click();
  await expect(page).toHaveURL(/temp%3D10C&view=xs$/);
  await expect(plot).toContainText('Total');
  await expect(plot).toContainText('Coherent elastic scattering');
  await expect(plot).not.toContainText('SANS');

  // Switch between energy and wavelength:
  await expect(plot).toContainText('Neutron energy (eV)');
  await page.getByLabel('wavelength').check();
  await expect(plot).toContainText('Neutron wavelength (Å)');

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
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('./');
  await expect(page.getByTestId('material-list')).toBeVisible();
  // The landing page fits a laptop screen, with lists scrolling inside.
  const scroll = () =>
    page.evaluate(() => document.documentElement.scrollHeight);
  expect(await scroll()).toBe(720);
  // (each card has its picture)
  const cards = page.getByTestId('welcome').locator('.feature');
  await expect(cards).toHaveCount(6);
  await expect(cards.locator('svg.thumbnail')).toHaveCount(6);
  const card = (name: RegExp) => page.getByRole('button', { name });
  await card(/^Look closely/).click();
  await expect(page.getByRole('tab', { name: 'Structure' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await page.goto('./');
  await card(/^Tune its cfg-string/).click();
  await expect(page.getByTestId('cfg-params')).toHaveAttribute('open', '');
  // (back on the landing page, an example has them closed)
  await page.getByRole('link', { name: /NCrystal data library/ }).click();
  await page
    .getByTestId('welcome')
    .getByRole('button', { name: 'Aluminium', exact: true })
    .click();
  await expect(page.getByTestId('cfg-params')).not.toHaveAttribute('open');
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
  // (the title can be selected, to be copied)
  await expect(
    page.getByTestId('xs-plot').locator('.gtitle').first(),
  ).toHaveCSS('user-select', 'text');
});

test('absorption can be left out of the cross sections', async ({ page }) => {
  await page.goto('./#cfg=B4C_sg166_BoronCarbide.ncmat&view=xs');
  const plot = page.getByTestId('xs-plot');
  await drawn(plot);
  await expect(plot).toContainText('Absorption');
  // (a view zoomed to stays, and can still be left with the arrow key after
  // the box is clicked)
  const area = await plotParts(plot).area.boundingBox();
  if (!area) throw new Error('No plot area');
  await page.mouse.move(area.x + 0.2 * area.width, area.y + 0.2 * area.height);
  await page.mouse.down();
  await page.mouse.move(area.x + 0.6 * area.width, area.y + 0.6 * area.height, {
    steps: 5,
  });
  await page.mouse.up();
  await expect(plot).toHaveAttribute('data-zoomsteps', '1');
  const box = page.getByLabel('Include absorption');
  await box.uncheck();
  await expect(plot).not.toContainText('Absorption');
  await expect(plot).toContainText('Total');
  await expect(plot).toHaveAttribute('data-zoomsteps', '1');
  await page.keyboard.press('ArrowLeft');
  await expect(plot).toHaveAttribute('data-zoomsteps', '0');
  await box.check();
  await expect(plot).toContainText('Absorption');
});

test('parameters of the cfg-string can be edited', async ({ page }) => {
  await page.goto('./#cfg=Al_sg225.ncmat%3Bbragg%3D0');
  const cfg = page.getByTestId('cfg-input');
  const plot = page.getByTestId('xs-plot');
  const panel = page.getByTestId('cfg-params');
  const summary = panel.locator('summary').first();
  await expect(summary).toHaveText('Parameters (1 changed)');
  await summary.click();

  // Values are checked by NCrystal, and kept as typed ("pseudo" parameters
  // as NCrystal normalises them):
  const coh = panel.getByLabel('coh_elas (incl. Bragg diffraction)');
  const temp = panel.getByLabel('temp', { exact: true });
  await expect(coh).not.toBeChecked();
  await temp.fill('20C');
  await temp.press('Enter');
  await expect(cfg).toHaveValue('Al_sg225.ncmat;coh_elas=0;temp=20C');
  await expect(plot).toContainText('temp=20C');
  await expect(temp).toHaveValue('20C');
  await expect(panel).toContainText('Units: K [default], C, F.');

  await temp.fill('warm');
  await temp.press('Enter');
  await expect(panel.locator('.problem')).toContainText('invalid value "warm"');
  await expect(cfg).toHaveValue('Al_sg225.ncmat;coh_elas=0;temp=20C');
  await expect(temp).toHaveValue('warm');

  // lux, chosen from its levels, sets elaslux, vdoslux and knllux:
  const lux = panel.getByLabel('lux', { exact: true });
  await expect(lux).toHaveValue('3');
  await lux.selectOption('5');
  await expect(cfg).toHaveValue('Al_sg225.ncmat;coh_elas=0;temp=20C;lux=5');
  await panel.getByText('Advanced', { exact: true }).click();
  const vdoslux = panel.getByLabel('vdoslux', { exact: true });
  await expect(vdoslux).toHaveAttribute('placeholder', '5');
  await vdoslux.fill('2');
  await vdoslux.press('Enter');
  await expect(lux.locator('option:checked')).toHaveText(
    '"elaslux=5;vdoslux=2;knllux=5"',
  );
  await expect(lux.locator('option').nth(1)).toHaveText(
    /^0: \S.* precision \(cost: [a-z].*\) \[⚠ not for general use\]$/,
  );
  await expect(panel.locator('.lux')).not.toHaveAttribute(
    'data-special',
    'true',
  );
  await lux.selectOption('0');
  await expect(cfg).toHaveValue('Al_sg225.ncmat;coh_elas=0;temp=20C;lux=0');
  await expect(panel.locator('.lux')).toHaveAttribute('data-special', 'true');
  await lux.selectOption('3');
  await expect(cfg).toHaveValue('Al_sg225.ncmat;coh_elas=0;temp=20C');

  // Back to default values (the box is ticked once NCrystal has checked the
  // new cfg-string, so check() might look too early):
  await coh.click();
  await expect(coh).toBeChecked();
  await expect(cfg).toHaveValue('Al_sg225.ncmat;temp=20C');
  await expect(summary).toHaveText('Parameters (1 changed)');
  await panel.getByRole('button', { name: 'Reset' }).click();
  await expect(cfg).toHaveValue('Al_sg225.ncmat');
  await expect(summary).toHaveText('Parameters');

  // Inelastic scattering is switched off and on with a box, or a model is
  // chosen next to it:
  const inelas = panel.getByLabel('inelas', { exact: true });
  const model = panel.getByLabel('inelas value');
  await inelas.click();
  await expect(cfg).toHaveValue('Al_sg225.ncmat;inelas=0');
  await expect(inelas).not.toBeChecked();
  await expect(model).toBeDisabled();
  await inelas.click();
  await expect(cfg).toHaveValue('Al_sg225.ncmat');
  await model.fill('freegas');
  await model.press('Enter');
  await expect(cfg).toHaveValue('Al_sg225.ncmat;inelas=freegas');
  await expect(inelas).toBeChecked();
});

test('the same value typed again gives the same', async ({ page }) => {
  await page.goto('./#cfg=Al_sg225.ncmat');
  const cfg = page.getByTestId('cfg-input');
  const panel = page.getByTestId('cfg-params');
  await panel.locator('summary').first().click();
  await panel.getByText('Advanced', { exact: true }).click();
  const dcutoff = panel.getByLabel('dcutoff', { exact: true });
  await expect(dcutoff).toHaveAttribute('placeholder', 'automatic');
  const type = async (text: string) => {
    await dcutoff.fill(text);
    await dcutoff.press('Enter');
  };
  await type('-1');
  await expect(cfg).toHaveValue('Al_sg225.ncmat;dcutoff=-1');
  await expect(dcutoff).toHaveValue('-1');
  await expect(panel.locator('.problem')).toHaveCount(0);
  await type('-2');
  await expect(panel.locator('.problem')).toContainText('dcutoff');
  await expect(cfg).toHaveValue('Al_sg225.ncmat;dcutoff=-1');
  await expect(dcutoff).toHaveValue('-2');
  await type('-1');
  await expect(panel.locator('.problem')).toHaveCount(0);
  await expect(cfg).toHaveValue('Al_sg225.ncmat;dcutoff=-1');
  await expect(dcutoff).toHaveValue('-1');
});

test('going through the parameters changes nothing', async ({ page }) => {
  await page.goto('./#cfg=Al_sg225.ncmat%3Bcoh_elas%3Dfalse');
  const cfg = page.getByTestId('cfg-input');
  const panel = page.getByTestId('cfg-params');
  await panel.locator('summary').first().click();
  await expect(
    panel.getByLabel('coh_elas (incl. Bragg diffraction)'),
  ).not.toBeChecked();
  await panel.getByLabel('temp', { exact: true }).focus();
  for (let i = 0; i < 5; i++) await page.keyboard.press('Tab');
  await expect(cfg).toHaveValue('Al_sg225.ncmat;coh_elas=false');
  await expect(panel.locator('.problem')).toHaveCount(0);
});

test('values typed are kept as typed', async ({ page }) => {
  await page.goto('./#cfg=Al_sg225.ncmat');
  const cfg = page.getByTestId('cfg-input');
  const panel = page.getByTestId('cfg-params');
  await panel.locator('summary').first().click();
  const temp = panel.getByLabel('temp', { exact: true });
  await temp.fill('20C');
  await temp.press('Enter');
  await expect(cfg).toHaveValue('Al_sg225.ncmat;temp=20C');
  await expect(temp).toHaveValue('20C');
  // (also after other changes)
  await panel.getByLabel('coh_elas (incl. Bragg diffraction)').click();
  await expect(cfg).toHaveValue('Al_sg225.ncmat;temp=20C;coh_elas=0');
  await expect(temp).toHaveValue('20C');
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
  await drawn(plot);
  // (plots are drawn again in the other colours)
  await redrawn(plot, () => page.emulateMedia({ colorScheme: 'light' }));
  await expect(html).toHaveAttribute('data-theme', 'light');
  await expect(logo).not.toHaveAttribute('src', /dark/);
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

test('single crystals, whose cross sections depend on the direction', async ({
  page,
}) => {
  const cfg =
    'stdlib::Ge_sg227.ncmat;mos=20arcmin;dir1=@crys_hkl:5,1,1@lab:0,0,1;dir2=@crys_hkl:0,-1,1@lab:0,1,0';
  await page.goto(`./#cfg=${encodeURIComponent(cfg)}`);
  await expect(page.getByTestId('oriented')).toBeVisible();
  await expect(page.getByTestId('unitcell-preview')).toBeVisible();
  await page.goto(`./#cfg=${encodeURIComponent(cfg)}&view=xs`);
  await expect(page.getByTestId('oriented')).toBeVisible();
  await expect(page.getByTestId('xs-plot')).toHaveCount(0);
});
