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
import { buildInfo, drawn } from './helpers';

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
  await drawn(plot);
  await page.getByRole('tab', { name: 'Upload' }).click();
  const input = page.getByTestId('userfile-input');
  const list = page.getByTestId('userfile-list').getByRole('listitem');

  // Files with other file extensions are turned down, also with NCMAT data:
  await input.setInputFiles(file('notes.txt', ncmat(4)));
  await expect(page.locator('.userfiles')).toContainText(
    'notes.txt: NCrystal does not read files with this file extension',
  );
  await expect(list).toHaveCount(0);

  // A file added is shown at once:
  await input.setInputFiles(file('my made-up.ncmat', ncmat(4)));
  await expect(list).toHaveCount(1);
  await expect(page.getByTestId('cfg-input')).toHaveValue('my_made-up.ncmat');
  await expect(plot).toContainText('my_made-up.ncmat');
  await page.getByRole('tab', { name: 'Structure' }).click();
  const props = page.getByTestId('cell-parameters');
  await expect(props).toContainText('= 4 Å');

  // A new file of the same name takes its place:
  await input.setInputFiles(file('my made-up.ncmat', ncmat(5)));
  await expect(props).toContainText('= 5 Å');
  await expect(list).toHaveCount(1);

  // The files are still there the next time, and when NCrystal is started
  // anew for other plugins:
  await page.reload();
  await expect(props).toContainText('= 5 Å');
  await page.getByRole('tab', { name: 'Plugins' }).click();
  await page.getByLabel('DummyPlugin', { exact: true }).check();
  await expect(page).toHaveURL(/plugin=DummyPlugin/);
  await expect(props).toContainText('= 5 Å');
  await page.getByRole('tab', { name: 'Upload' }).click();
  await expect(list).toHaveCount(1);
  await page.getByRole('button', { name: 'Remove my_made-up.ncmat' }).click();
  await expect(list).toHaveCount(0);
  // (NCrystal has it no longer)
  await expect(page.getByTestId('status')).toHaveAttribute(
    'data-state',
    'error',
  );

  // Files of other formats which NCrystal reads, told by their names:
  await expect(input).toHaveAttribute('accept', /\.cif/);
  const cif = [
    'data_Al',
    ...['a', 'b', 'c'].map((x) => `_cell_length_${x} 4.04958`),
    ...['alpha', 'beta', 'gamma'].map((x) => `_cell_angle_${x} 90`),
    '_space_group_IT_number 225',
    'loop_',
    ...['label', 'type_symbol', 'fract_x', 'fract_y', 'fract_z'].map(
      (x) => `_atom_site_${x}`,
    ),
    '_atom_site_U_iso_or_equiv',
    'Al1 Al 0 0 0 0.0076',
    '',
  ].join('\n');
  await input.setInputFiles(file('Al.CIF', cif));
  await expect(page.getByTestId('cfg-input')).toHaveValue('Al.CIF');
  await page.getByRole('tab', { name: 'Cross sections' }).click();
  await expect(plot).toContainText('Al.CIF');
});

test('files of the user named as one of the library', async ({
  page,
  context,
}) => {
  await page.goto('./#cfg=Al_sg225.ncmat&view=structure');
  const props = page.getByTestId('cell-parameters');
  await expect(props).toContainText('= 4.04958 Å');
  await expect(page.getByRole('tab', { name: 'Validation' })).toBeVisible();
  const other = await context.newPage();
  await other.goto('./#cfg=Cu_sg225.ncmat');
  await other.getByRole('tab', { name: 'Upload' }).click();
  await other.getByTestId('userfile-input').setInputFiles({
    name: 'Al_sg225.ncmat',
    mimeType: 'text/plain',
    buffer: Buffer.from(
      [
        'NCMAT v7',
        '@CELL',
        '  cubic 4.5',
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
      ].join('\n'),
    ),
  });
  await expect(other.getByTestId('userfile-list')).toContainText('Al_sg225');
  // It is shown in its place, in all tabs of the browser, without the
  // validation of that of the library:
  await expect(page.getByRole('tab', { name: 'Validation' })).toHaveCount(0);
  await expect(props).toContainText('= 4.5 Å');
  await page.reload();
  await expect(props).toContainText('= 4.5 Å');
  await expect(page.getByRole('tab', { name: 'Validation' })).toHaveCount(0);
  await other.getByRole('button', { name: 'Remove Al_sg225.ncmat' }).click();
  await expect(props).toContainText('= 4.04958 Å');
  await expect(page.getByRole('tab', { name: 'Validation' })).toBeVisible();
});

test('plugins of NCrystal', async ({ page }) => {
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(e.message));

  await page.goto('./#cfg=stdlib%3A%3AAl_sg225.ncmat');
  const plot = page.getByTestId('xs-plot');
  const cfg = page.getByTestId('cfg-input');
  const status = page.getByTestId('status');
  await drawn(plot);
  // (the list of materials also has the data files of plugins, after a
  // heading)
  await expect(page.getByTestId('from-plugins')).toBeVisible();

  // The plugins known are listed, with what they are and where from. (Only
  // the examples of NCrystal itself are sure to be in every build.)
  await page.getByRole('tab', { name: 'Plugins' }).click();
  const plugins = page.getByTestId('plugin-list').getByRole('listitem');
  const example = plugins.filter({ hasText: 'DummyDataPlugin' });
  // (in a line or two each)
  await expect(example).toHaveText(/^DummyDataPlugin1 file, \d+ bytes$/);
  const heights = await page
    .locator('[data-testid="plugin-list"] > li:not(.unusable)')
    .evaluateAll((items) => items.map((li) => li.clientHeight));
  const line = Math.min(...heights);
  expect(Math.max(...heights)).toBeLessThan(2.5 * line);
  const useData = page.getByLabel('DummyDataPlugin', { exact: true });
  const useCode = page.getByLabel('DummyPlugin', { exact: true });
  await expect(useData).not.toBeChecked();

  // Putting a plugin to use leaves the material shown as it is. The data
  // files of the plugin are then listed with it:
  await useData.check();
  await expect(page).toHaveURL(/plugin=DummyDataPlugin$/);
  await expect(cfg).toHaveValue('stdlib::Al_sg225.ncmat');
  await expect(page.getByTestId('plugin-warning')).toHaveCount(0);
  // (and what it is, and its sources at the commit built, as most plugins
  // have no releases; not known for a build from local sources)
  await expect(example).toContainText('only provides a static set of NCMAT');
  const sources = example.getByRole('link', {
    name: /^Sources at commit [0-9a-f]{7}$/,
  });
  if (buildInfo.repo)
    await expect(sources).toHaveAttribute(
      'href',
      /^https:\/\/github\.com\/.*\/tree\/[0-9a-f]{40}/,
    );
  else await expect(sources).toHaveCount(0);
  const file = example
    .getByTestId('plugin-files')
    .getByRole('button', { name: 'dummy.ncmat' });
  await file.click();
  await expect(cfg).toHaveValue('plugins::DummyDataPlugin/dummy.ncmat');
  await expect(file).toHaveClass(/selected/);
  await expect(page.getByTestId('plugin-warning')).toHaveText(
    'Warning: this cfg-string needs the plugin DummyDataPlugin enabled.',
  );
  await page
    .getByTestId('plugin-warning')
    .getByRole('button', { name: 'DummyDataPlugin' })
    .click();
  await expect(page.getByRole('tab', { name: 'Plugins' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(example.getByTestId('plugin-more')).toBeVisible();

  await expect(plot).toContainText('plugins::DummyDataPlugin/dummy.ncmat');
  await expect(status).toHaveAttribute('data-state', 'done');
  // ... but not in the list of the standard data library:
  await page.getByRole('tab', { name: 'Data library' }).click();
  await page.getByPlaceholder('Search materials').fill('dummy');
  await expect(page.getByText(/^0\/\d+ stdlib/)).toBeVisible();
  // ... and the data itself can be read:
  await page.getByRole('tab', { name: 'Data file' }).click();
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

test('warnings of NCrystal on making the material', async ({ page }) => {
  await page.goto('./#cfg=stdlib%3A%3AAl_sg225.ncmat');
  await drawn(page.getByTestId('xs-plot'));
  const warnings = page.getByTestId('material-warnings');
  await expect(warnings).toHaveCount(0);
  // (an atom slightly off its symmetric position)
  const text = [
    'NCMAT v7',
    '@CELL',
    '  cubic 4.05',
    '@SPACEGROUP',
    '  225',
    '@ATOMPOSITIONS',
    '  Al 0 0 0',
    '  Al 0 0.5 0.5',
    '  Al 0.5 0 0.5',
    '  Al 0.5 0.5 0.001',
    '@DEBYETEMPERATURE',
    '  Al 410',
    '',
  ].join('\n');
  await page.getByRole('tab', { name: 'Upload' }).click();
  await page.getByTestId('userfile-input').setInputFiles({
    name: 'offsym.ncmat',
    mimeType: 'text/plain',
    buffer: Buffer.from(text),
  });
  await expect(warnings).toContainText('Warning of NCrystal on loading');
  await expect(warnings).toContainText('deviate slightly from the symmetry');
  // (on the views without cross sections too, and for the material made
  // before)
  const show = async (hash: string) => {
    await page.goto(`./#${hash}&view=structure`);
    await page.reload();
    await expect(page.getByTestId('cell-parameters')).toBeVisible();
  };
  await show('cfg=stdlib%3A%3AAl_sg225.ncmat');
  await expect(warnings).toHaveCount(0);
  await show('cfg=offsym.ncmat');
  await expect(warnings).toContainText('deviate slightly from the symmetry');
});
