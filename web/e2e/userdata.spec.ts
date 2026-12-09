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
  await expect(page.getByTestId('plugins-changed')).toBeVisible();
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
  await drawn(plot);
  await expect(page.getByTestId('material-list')).not.toContainText('dummy');

  // The plugins known are listed, with what they are and where from. (Only
  // the examples of NCrystal itself are sure to be in every build.)
  await page.getByRole('tab', { name: 'Plugins' }).click();
  const plugins = page.getByTestId('plugin-list').getByRole('listitem');
  const example = plugins.filter({ hasText: 'DummyDataPlugin' });
  await expect(example).toContainText(
    /^DummyDataPlugin1 data file \(\d+ bytes\)/,
  );
  // (what it is, and links, are under "About")
  await example.getByText('About').click();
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
  await expect(page.getByTestId('plugin-warning')).toContainText(
    'this cfg-string needs the plugin DummyDataPlugin, which is not part of' +
      ' NCrystal. To use it elsewhere, install the plugin there too',
  );
  await page
    .getByTestId('plugin-warning')
    .getByRole('button', { name: 'install the plugin' })
    .click();
  await expect(page.getByRole('tab', { name: 'Plugins' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(
    page.locator('li[data-plugin="DummyDataPlugin"] details.about'),
  ).toHaveAttribute('open', '');

  await expect(plot).toContainText('plugins::DummyDataPlugin/dummy.ncmat');
  await expect(status).toHaveAttribute('data-state', 'done');
  // ... but not in the list of the standard data library:
  await page.getByRole('tab', { name: 'Data library' }).click();
  await page.getByPlaceholder('Search materials').fill('dummy');
  await expect(
    page.getByTestId('material-list').getByRole('button'),
  ).toHaveCount(0);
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
