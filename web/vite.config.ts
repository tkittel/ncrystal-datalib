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

import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

// The commit of this repository which the site is built from, and where it
// can be seen (when built on GitHub).
function siteCommit(): string {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA;
  try {
    return execSync('git rev-parse HEAD', {
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .toString()
      .trim();
  } catch {
    return '';
  }
}
const { GITHUB_SERVER_URL: server, GITHUB_REPOSITORY: repo } = process.env;

const commit = siteCommit();
// Each build is told apart, as one of the same commit can differ (NCrystal
// and the plugins are fetched anew):
const build = crypto.randomUUID();

// Fails the build for a bundled package whose licence is not listed on the
// About page (see scripts/licences.ts).
function licencesListed(): Plugin {
  return {
    name: 'licences',
    apply: 'build',
    generateBundle() {
      const listed = new Set(
        JSON.parse(
          readFileSync('src/engine/generated/licences.json', 'utf8'),
        ).map((l: { name: string }) => l.name),
      );
      for (const id of this.getModuleIds()) {
        const name = id.match(/node_modules\/((?:@[^/]+\/)?[^/]+)\//)?.[1];
        if (name && !listed.has(name))
          this.error(
            `The package ${name} is bundled, but its licence is not listed (see scripts/licences.ts).`,
          );
      }
    },
  };
}

export default defineConfig({
  // Relative paths, so the site works at any address:
  base: './',
  plugins: [
    licencesListed(),
    {
      // The build published, for pages loaded before it (see
      // src/view/sitebuild.ts):
      name: 'version',
      apply: 'build',
      generateBundle() {
        this.emitFile({
          type: 'asset',
          fileName: 'version.json',
          source: JSON.stringify({ commit, build }),
        });
      },
    },
  ],
  worker: { format: 'es', plugins: () => [licencesListed()] },
  define: {
    __SITE_COMMIT__: JSON.stringify(commit),
    __SITE_BUILD__: JSON.stringify(build),
    __SITE_REPO__: JSON.stringify(server && repo ? `${server}/${repo}` : ''),
  },
  // (data in 3rdparty/ is used by the sources)
  server: { fs: { allow: ['..'] } },
  // (The limit avoids a warning about the size of the plot library.)
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
});
