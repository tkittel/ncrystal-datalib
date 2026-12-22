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
    /^Data in (the plot|plot 1 of \d+) of Al_sg225.ncmat$/,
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

test('phonon dispersions highlight branches', async ({ page }) => {
  // (no such plot in the data yet: one is added to those of Al_sg225)
  await page.route('**/validation/Al_sg225.ncmat.json', async (route) => {
    const site = await (await route.fetch()).json();
    const base = site.plots[0].datasets[0];
    const along = (direction: string, branch: string | null, y: number[]) => ({
      temperature: 20,
      direction,
      branch,
      extra: false,
      x: [0.2, 0.4, 0.6],
      y,
      y_err: null,
    });
    const set = (label: string, calculated: boolean, y: number) => ({
      ...base,
      label,
      calculated: calculated ? 'calculated' : null,
      line: calculated,
      line_reason: calculated ? 'Dense.' : '',
      vdos_of: null,
      branch_reason: calculated ? 'Checked.' : '',
      quantity: 'dispersion',
      element: null,
      extra: false,
      series: [
        along('G-X', 'L 1', [y, 2 * y, 3 * y]),
        along('G-X', 'T 1', [y / 2, y, 1.5 * y]),
        along('X-W', null, [30, 31, 32]),
      ],
    });
    site.plots.push({
      ...site.plots[0],
      kind: 'dispersion',
      title: '',
      cfgs: [],
      extra_cfgs: [],
      xmin: null,
      xmax: null,
      ymin: null,
      ymax: null,
      directions: ['G-X', 'X-W'],
      from_vdos: [],
      datasets: [
        set('Measured (2000)', false, 10),
        set('Calc (2001)', true, 11),
      ],
    });
    await route.fulfill({ json: site });
  });
  await page.route('**/validationcurves/Al_sg225.ncmat.json', async (route) => {
    const made = await (await route.fetch()).json();
    made.plots.push({ curves: [] });
    await route.fulfill({ json: made });
  });
  await page.goto('./#cfg=Al_sg225.ncmat&view=validation');
  const comparison = page.getByTestId('comparison').last();
  const plot = comparison.getByTestId('validation-plot');
  await drawn(plot);
  await expect(plot).toContainText('Measured (2000), 20 K');
  await comparison.scrollIntoViewIfNeeded();
  type Plot = {
    data: { x: number[]; y: number[]; opacity?: number; text?: string[] }[];
    _fullLayout: Record<
      'xaxis' | 'yaxis',
      { d2p(v: number): number; _offset: number }
    >;
  };
  // (the traces of the calculated values first, as drawn below the others)
  const opacities = () =>
    plot.evaluate((e) =>
      (e as unknown as Plot).data.map((d) => d.opacity ?? 1),
    );
  const point = (trace: number) =>
    plot.evaluate((e, t) => {
      const { data, _fullLayout: l } = e as unknown as Plot;
      const r = e.getBoundingClientRect();
      const [x = 0, y = 0] = [data[t]?.x[1], data[t]?.y[1]];
      return [
        r.x + l.xaxis._offset + l.xaxis.d2p(x),
        r.y + l.yaxis._offset + l.yaxis.d2p(y),
      ] as const;
    }, trace);
  const away = async () => {
    const box = await plot.boundingBox();
    await page.mouse.move((box?.x ?? 0) + 5, (box?.y ?? 0) + 5);
  };
  const all = [1, 1, 1, 1, 1, 1];
  const branch = [1, 0.15, 0.15, 1, 0.15, 0.15];
  expect(await opacities()).toEqual(all);

  // Pointing at the measured branch "L 1" highlights it and its calculated
  // one, and a click keeps that until clicked again:
  const [x, y] = await point(3);
  // (a click once pointing at the point, as shown by its label)
  // (apart from other clicks, which are a double click)
  const click = async (double = false) => {
    await page.mouse.move(x, y);
    await expect(plot.locator('.hovertext')).toHaveCount(1);
    await page.waitForTimeout(500);
    await (double ? page.mouse.dblclick(x, y) : page.mouse.click(x, y));
    await away();
  };
  await page.mouse.move(x, y);
  await expect.poll(opacities).toEqual(branch);
  await expect(plot).toContainText('L 1, G-X: ξ = 0.4, 20 meV');
  await away();
  await expect.poll(opacities).toEqual(all);
  await click();
  await expect.poll(opacities).toEqual(branch);
  await click();
  await expect.poll(opacities).toEqual(all);
  // (or a double click)
  await click();
  await expect.poll(opacities).toEqual(branch);
  await click(true);
  await expect.poll(opacities).toEqual(all);
});

test('summaries of data files, where given', async ({ page }) => {
  // (none in the data yet: one is added for Al_sg225)
  await page.route('**/validation/index.json', async (route) => {
    const index = await (await route.fetch()).json();
    index.summaries['Al_sg225.ncmat'] = {
      paragraphs: ['First paragraph.', 'Second paragraph.'],
      ncrystal: '4.4.7',
    };
    await route.fulfill({ json: index });
  });
  await page.goto('./#cfg=Al_sg225.ncmat%3Btemp%3D250K');
  const summary = page.getByTestId('material-summary');
  await expect(summary.locator('p')).toHaveText([
    'First paragraph.',
    'Second paragraph.',
    'Summary for NCrystal 4.4.7',
  ]);
  // (above the tabs, and only on the pages of that data file)
  const tabs = page.locator('.tabs.views');
  const [s, t] = [await summary.boundingBox(), await tabs.boundingBox()];
  expect((s?.y ?? 0) + (s?.height ?? 0)).toBeLessThanOrEqual(t?.y ?? 0);
  await page.goto('./#cfg=Si_sg227.ncmat');
  await expect(page.getByRole('tab', { name: 'Overview' })).toBeVisible();
  await expect(summary).toHaveCount(0);
});
