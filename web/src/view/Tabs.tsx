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

// A row of tabs, which works as screen readers and keyboards expect: the
// arrow keys (and Home and End) move between the tabs. The panel of a tab
// has the id panelId(prefix, value).

import { useEffect, useRef } from 'preact/hooks';

export const panelId = (prefix: string, value: string) =>
  `${prefix}-panel-${value}`;
export const tabId = (prefix: string, value: string) =>
  `${prefix}-tab-${value}`;

// The attributes of the panel of a tab.
export const panelProps = (prefix: string, value: string) => ({
  id: panelId(prefix, value),
  role: 'tabpanel' as const,
  'aria-labelledby': tabId(prefix, value),
});

export function Tabs<T extends string>(props: {
  prefix: string;
  tabs: { value: T; label: string }[];
  selected: T;
  onSelect: (value: T) => void;
  class?: string;
  // The panel all tabs share, if they do not have one each.
  panel?: string;
}) {
  const { prefix, tabs, selected, onSelect } = props;
  const ref = useRef<HTMLDivElement>(null);
  const go = (i: number) => {
    const t = tabs[(i + tabs.length) % tabs.length];
    if (!t) return;
    onSelect(t.value);
    ref.current
      ?.querySelector<HTMLElement>(`#${tabId(prefix, t.value)}`)
      ?.focus();
  };
  const at = tabs.findIndex((t) => t.value === selected);
  // The selected tab is in sight in a row too long for the page:
  useEffect(() => {
    const bar = ref.current;
    const tab = bar?.querySelector(`#${tabId(prefix, selected)}`);
    if (!bar || !tab) return;
    const [b, t] = [bar.getBoundingClientRect(), tab.getBoundingClientRect()];
    if (t.left < b.left) bar.scrollLeft -= b.left - t.left;
    else if (t.right > b.right) bar.scrollLeft += t.right - b.right;
  }, [prefix, selected]);
  const keys: Record<string, () => void> = {
    ArrowRight: () => go(at + 1),
    ArrowLeft: () => go(at - 1),
    Home: () => go(0),
    End: () => go(tabs.length - 1),
  };
  return (
    <div class={props.class ?? 'tabs'} role="tablist" ref={ref}>
      {tabs.map((t) => (
        <button
          key={t.value}
          id={tabId(prefix, t.value)}
          type="button"
          role="tab"
          aria-selected={t.value === selected}
          aria-controls={props.panel ?? panelId(prefix, t.value)}
          tabIndex={t.value === selected ? 0 : -1}
          onClick={() => onSelect(t.value)}
          onKeyDown={(ev) => {
            const key = keys[ev.key];
            if (!key) return;
            ev.preventDefault();
            key();
          }}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}
