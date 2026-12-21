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

import logoLight from '../assets/ncrystal-logo-compact.svg';
import logoDark from '../assets/ncrystal-logo-compact-dark.svg';
import type { BuildInfo } from '../engine/api';
import { setThemeChoice, type ThemeChoice, useTheme } from './theme';

// The top of the page: the name of the site (which leads back to the
// start), the versions of the site and of NCrystal, the About page and the
// colours.
export function Header(props: { info?: BuildInfo; onHome: () => void }) {
  const { info } = props;
  const { theme, choice } = useTheme();
  const commit = __SITE_COMMIT__.slice(0, 7);
  return (
    <header>
      <h1>
        <a
          href="./"
          title="Back to the start"
          onClick={(ev) => {
            ev.preventDefault();
            props.onHome();
          }}
        >
          <img src={theme === 'dark' ? logoDark : logoLight} alt="NCrystal" />{' '}
          data library
        </a>
      </h1>
      <p data-testid="buildinfo">
        {info?.stdlib_only ? (
          <span class="preview-build" data-testid="preview-build">
            Preview build with only{' '}
            {info.stdlib_only
              .map((n) =>
                info.stdlib_old?.includes(n) ? `${n} (with old curves)` : n,
              )
              .join(', ')}
          </span>
        ) : (
          'Early preview'
        )}
        {commit && (
          <>
            , version{' '}
            {__SITE_REPO__ ? (
              <a
                href={`${__SITE_REPO__}/commit/${__SITE_COMMIT__}`}
                data-testid="site-commit"
              >
                {commit}
              </a>
            ) : (
              <span data-testid="site-commit">{commit}</span>
            )}
          </>
        )}
        .{info && ` NCrystal ${info.version}`}
        {info?.commit && ` (${info.commit.slice(0, 8)})`}
        {info?.patches.length
          ? ', with additions for this site not yet in NCrystal'
          : ''}
      </p>
      <a class="about-link" href="#view=about" data-testid="about-link">
        About
      </a>
      <select
        aria-label="Colours of the page"
        value={choice}
        onChange={(ev) => setThemeChoice(ev.currentTarget.value as ThemeChoice)}
      >
        <option value="system">System theme</option>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>
    </header>
  );
}
