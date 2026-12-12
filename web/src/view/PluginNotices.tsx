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

// Notices about the plugins which a cfg-string needs.

const plural = (names: string[], one: string, several: string) =>
  names.length > 1 ? several : one;

// What is shown for a cfg-string with data of plugins which are not in use
// (which can be all there is to tell, as NCrystal would only fail).
export function MissingPlugins(props: {
  missing: string[];
  // The plugins which can be used on this site.
  available: string[];
  // Called with the plugins to put to use.
  onEnable: (names: string[]) => void;
}) {
  const { missing, available } = props;
  const unavailable = missing.filter((p) => !available.includes(p));
  const enable = missing.filter((p) => available.includes(p));
  return (
    <div class="warning" data-testid="missing-plugins">
      <p>
        This cfg-string uses data of the {plural(missing, 'plugin', 'plugins')}{' '}
        <strong>{missing.join(', ')}</strong>, which{' '}
        {plural(missing, 'is', 'are')} not in use.{' '}
        {unavailable.length > 0 &&
          `This site can not use ${unavailable.join(', ')}.`}
      </p>
      {enable.length > 0 && (
        <button
          type="button"
          class="enable"
          onClick={() => props.onEnable(enable)}
        >
          Enable {enable.join(', ')}
        </button>
      )}
    </div>
  );
}

// That the material shown needs plugins, which are not NCrystal itself,
// with links to where each is described (with its sources) under Plugins.
export function PluginWarning(props: {
  plugins: string[];
  onShow: (name: string) => void;
}) {
  const { plugins, onShow } = props;
  const link = (name: string, text: string) => (
    <button
      key={name}
      type="button"
      class="link"
      title={`${name} under Plugins, with its sources`}
      onClick={() => onShow(name)}
    >
      {text}
    </button>
  );
  return (
    <p class="warning" data-testid="plugin-warning">
      <strong>Warning:</strong> this cfg-string needs the{' '}
      {plural(plugins, 'plugin', 'plugins')}{' '}
      {plugins.map((name, i) => [i > 0 && ', ', link(name, name)])} installed.
    </p>
  );
}

// Plugins which could not be switched on, and why.
export function PluginFailure({ error }: { error: string }) {
  return (
    <p class="warning" data-testid="plugin-failure">
      <strong>Error:</strong> {error}
    </p>
  );
}

// The warnings of NCrystal on making the material: for the record, as the
// material is shown all the same.
export function MaterialWarnings({ warnings }: { warnings: string[] }) {
  return (
    <div class="notice" data-testid="material-warnings">
      <strong>
        {plural(warnings, 'Warning', 'Warnings')} of NCrystal on loading this
        material
      </strong>{' '}
      (when reading its data and setting up its physics; the results shown are
      NCrystal's all the same):
      <ul>
        {warnings.map((w) => (
          <li key={w}>{w}</li>
        ))}
      </ul>
    </div>
  );
}
