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

test('materials can be composed from a formula', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('tab', { name: 'Compose' }).click();
  const composer = page.getByTestId('composer');
  const composed = composer.getByTestId('composed-cfg');
  const cfg = page.getByTestId('cfg-input');
  const show = composer.getByRole('button', { name: 'Show this material' });

  // Air, as the gas mixture shown at first:
  await expect(composed).toHaveText('"gasmix::air"');
  await composer.getByLabel('Relative humidity (%)').fill('50');
  await composer.getByLabel('Pressure').fill('900');
  await composer.getByLabel('unit').first().selectOption('hPa');
  await expect(composed).toHaveText('"gasmix::air/900hPa/0.5relhumidity"');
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

  // A free gas is rarely what is wanted:
  await composer.getByLabel('Free gas').check();
  await composer.getByRole('button', { name: 'Use a gas mixture' }).click();
  await expect(composer.getByLabel('Gas mixture')).toBeChecked();

  // An amorphous solid:
  await composer.getByLabel('Amorphous solid').check();
  await composer.getByLabel('Chemical formula').fill('B4C');
  await composer.getByLabel('Density').fill('2.52');
  await expect(composed).toHaveText('"solid::B4C/2.52gcm3"');
  await composer.getByText('Atom vibrations (optional)').click();
  await composer.getByLabel('Mean-squared displacement (msd)').check();
  await composer.getByLabel('msd (Å²)').fill('0.01');
  await expect(composer).toContainText('temperature of the msd');
  await expect(show).toBeDisabled();
  await composer.getByLabel('at temperature (K)').fill('300');
  await expect(composed).toHaveText('"solid::B4C/2.52gcm3/msd0.01at300K"');
  await composer.getByLabel('Each element separately').check();
  await expect(composed).toHaveText('"solid::B4C/2.52gcm3"');
  const boron = composer.getByTestId('vibrations-B');
  await boron.getByLabel('Mean-squared displacement (msd)').check();
  await boron.getByLabel('msd (Å²)').fill('0.004');
  await boron.getByLabel('at temperature (K)').fill('300');
  await composer
    .getByTestId('vibrations-C')
    .getByLabel('Debye temperature (K)')
    .fill('900');
  await expect(composed).toHaveText(
    '"solid::B4C/2.52gcm3/msd0.004at300K_B/TDebye900K_C"',
  );
  await expect(show).toBeEnabled();
  await composer.getByText('Atom vibrations (optional)').click();
  await expect(composed).toHaveText('"solid::B4C/2.52gcm3"');
  await show.click();
  await expect(page.getByTestId('status')).toHaveAttribute(
    'data-state',
    'done',
  );
  await page.getByRole('tab', { name: 'Composition' }).click();
  await expect(page.getByTestId('properties')).toContainText('B 80 %, C 20 %');
  await page.getByRole('tab', { name: 'Structure' }).click();
  await expect(page.getByTestId('no-structure')).toBeVisible();
  await expect(page.getByTestId('planes')).toHaveCount(0);
});

test('materials of several phases', async ({ page }) => {
  // (also an example of the landing page)
  await page.goto('./');
  await page
    .getByRole('button', { name: 'Aluminium + 5 vol.% corundum' })
    .click();
  await drawn(page.getByTestId('xs-plot'));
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
  await expect(panel.getByTestId('phases-cfg')).toHaveText(`"${result}"`);
  await expect(page).toHaveURL(/phase=0\.7/);
  // By mass, the phases take up volumes in inverse ratio to their densities
  // (2.7 and 9 g/cm3):
  const byMass = panel.getByLabel(/Fractions by mass/);
  await byMass.check();
  await expect(panel.getByTestId('phases-cfg')).toHaveText(
    /^"phases<0\.88\d*\*Al_sg225\.ncmat&0\.11\d*\*Cu/,
  );
  await expect(page).toHaveURL(/phasesby=mass/);
  await byMass.uncheck();
  // Parameters of the material as a whole follow the phases:
  const whole = panel.getByLabel('parameters of the material as a whole');
  await whole.fill('temp=20C');
  await expect(panel.getByTestId('phases-cfg')).toHaveText(
    `"${result};temp=20C"`,
  );
  await expect(page).toHaveURL(/phaseparams=temp/);
  await whole.fill('');
  await panel.getByRole('button', { name: 'Show', exact: true }).click();
  await expect(cfg).toHaveValue(result);
  // (the overview plot cuts long cfg-strings short)
  await expect(page.getByTestId('xs-plot')).toContainText('phases<0.7*Al');
  await expect(page.getByTestId('status')).not.toHaveAttribute(
    'data-state',
    'error',
  );

  // The phases are kept in the address, and those of a cfg-string can be
  // edited:
  await page.reload();
  await expect(panel.getByTestId('phases-cfg')).toHaveText(`"${result}"`);
  await panel.getByRole('button', { name: 'Remove all' }).click();
  await expect(panel).toHaveCount(0);
  await page.getByRole('button', { name: 'Edit the phases' }).click();
  // (as written)
  await expect(panel.getByLabel('cfg-string of phase 2')).toHaveValue(
    'Cu_sg225.ncmat;temp=200K',
  );
  await panel
    .getByRole('button', { name: 'Remove', exact: true })
    .first()
    .click();
  await expect(panel.getByLabel('cfg-string of phase 2')).toHaveCount(0);
  // Phases can be added empty, or as copies (with a fraction of 0):
  await panel.getByRole('button', { name: 'Duplicate' }).click();
  await expect(panel.getByLabel('cfg-string of phase 2')).toHaveValue(
    'Cu_sg225.ncmat;temp=200K',
  );
  await expect(panel.getByLabel('fraction of phase 2')).toHaveValue('0');
  await panel.getByRole('button', { name: 'Add a phase' }).click();
  await expect(panel.getByLabel('cfg-string of phase 3')).toHaveValue('');
  await expect(panel.getByLabel('fraction of phase 3')).toHaveValue('0');
});

test('phases of a cfg-string are edited as written', async ({ page }) => {
  const cfg =
    'phases<0.4*Al_sg225.ncmat;temp=20C&0.6*Cu_sg225.ncmat>;temp=30C;density=0.9x';
  await page.goto(`./#cfg=${encodeURIComponent(cfg)}`);
  await page.getByRole('button', { name: 'Edit the phases' }).click();
  const panel = page.getByTestId('phases');
  await expect(panel.getByLabel('cfg-string of phase 1')).toHaveValue(
    'Al_sg225.ncmat;temp=20C',
  );
  await expect(
    panel.getByLabel('parameters of the material as a whole'),
  ).toHaveValue('temp=30C;density=0.9x');
  await expect(panel.getByTestId('phases-cfg')).toHaveText(`"${cfg}"`);
});
