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

import { defineConfig } from '@playwright/test';

// Browser tests of the built site (run "npm run build" first). To use an
// already installed Chromium, set NCDATALIB_CHROMIUM to its path.
const port = 4173;

export default defineConfig({
  testDir: 'e2e',
  // (the tests are independent, and the module is slow to start)
  fullyParallel: true,
  // (a test.only left in by mistake must not shrink the run in CI)
  forbidOnly: !!process.env.CI,
  // Setting up several materials for a plot can take seconds on slow machines:
  expect: { timeout: 20_000 },
  // (with room for a few slow waits)
  timeout: 60_000,
  use: {
    baseURL: `http://localhost:${port}/`,
    launchOptions: { executablePath: process.env.NCDATALIB_CHROMIUM },
  },
  webServer: {
    // (without the lock, which would keep it from running beside another
    // preview of the project)
    command: `npm run preview -- --port ${port} --strictPort --bypass-lock`,
    port,
    reuseExistingServer: false,
  },
});
