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

import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { Axis, PlotSpec } from '../model/plot';
import {
  drawPlot,
  legendRoomAt,
  type PlotRanges,
  removePlot,
  resetView,
  resizePlot,
  zoomBack,
} from './plotadapter';
import { useTheme } from './theme';

// Plots zoomed in, the last zoomed last: the left arrow key goes back a step
// in the last one (as in matplotlib), unless the key is for a field of text
// or the like. A right click on a plot zoomed in goes back a step in it (as
// in McStas).
const zoomed: HTMLElement[] = [];
function noteZoom(el: HTMLElement, steps: number) {
  const i = zoomed.indexOf(el);
  if (i >= 0) zoomed.splice(i, 1);
  // (for tests)
  el.dataset.zoomsteps = String(steps);
  if (steps > 0) zoomed.push(el);
  if (zoomed.length === 1) {
    window.addEventListener('keydown', onKey);
    // (by where the click is, as the plot library can put a cover over the
    // page while a mouse button is down)
    window.addEventListener('mousedown', onRightDown, true);
    window.addEventListener('contextmenu', onMenu, true);
  }
}
// The plot zoomed in at the point of a mouse event, if any.
function zoomedAt(ev: MouseEvent): HTMLElement | undefined {
  const inside = (z: HTMLElement) => {
    const r = z.getBoundingClientRect();
    return (
      z.isConnected &&
      ev.clientX >= r.left &&
      ev.clientX <= r.right &&
      ev.clientY >= r.top &&
      ev.clientY <= r.bottom
    );
  };
  return [...zoomed].reverse().find(inside);
}
// (the menu of a right click on a plot zoomed in is not shown)
let undone = false;
function onRightDown(ev: MouseEvent) {
  const el = ev.button === 2 ? zoomedAt(ev) : undefined;
  if (!el) return;
  undone = true;
  ev.preventDefault();
  ev.stopPropagation();
  zoomBack(el);
}
function onMenu(ev: MouseEvent) {
  if (undone || zoomedAt(ev)) ev.preventDefault();
  undone = false;
}
function onKey(ev: KeyboardEvent) {
  if (ev.key !== 'ArrowLeft' || ev.altKey || ev.ctrlKey || ev.metaKey) return;
  if (ev.shiftKey || ev.defaultPrevented) return;
  const t = ev.target as HTMLElement | null;
  // (not where the key moves a text cursor or changes a value)
  const typing =
    'input:not([type="checkbox"]):not([type="radio"]):not([type="button"])';
  if (t?.closest(`${typing}, textarea, select, [contenteditable]`)) return;
  while (zoomed.length && !zoomed[zoomed.length - 1]?.isConnected) zoomed.pop();
  const el = zoomed[zoomed.length - 1];
  if (!el) return;
  ev.preventDefault();
  zoomBack(el);
}

// Shows a plot, with a button to go back from zooming one step at a time.
// onRanges is told the ranges of the axes shown, whenever they change.
// With controls, these are in a row under the plot, with the button to go
// back and one to reset the view and what was changed (onReset, changed).
// The data-drawn attribute counts the drawings done, so that tests can see
// when the plot is ready (not counting partial ones, which will be followed
// by more). Without a spec, the plot is being calculated (and an earlier one
// stays behind the message). Without controls, a plot which is not small and
// has no field gets controls of its own: logarithmic axes or not.
export function PlotView({
  spec: given,
  testid,
  partial = false,
  onRanges,
  controls,
  more,
  legendControls,
  changed = false,
  onReset,
}: {
  spec: PlotSpec | undefined;
  testid: string;
  partial?: boolean;
  onRanges?: (ranges: PlotRanges) => void;
  controls?: ComponentChildren;
  // More controls, in the row of those of the plot itself:
  more?: ComponentChildren;
  // Controls at the top of the legend, in the lines left free there
  // (spec.legendRoom):
  legendControls?: ComponentChildren;
  changed?: boolean;
  onReset?: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const ndrawn = useRef(0);
  const [roomAt, setRoomAt] = useState<{ left: number; top: number }>();
  const placeControls = () =>
    ref.current &&
    box.current &&
    setRoomAt(legendRoomAt(ref.current, box.current));
  const { theme } = useTheme();
  const [steps, setSteps] = useState(0);
  // (kept apart, so that a new function each render does not draw anew)
  const tell = useRef(onRanges);
  tell.current = onRanges;
  // Whether a plot has been drawn, which stays while a new one is calculated:
  const [drawn, setDrawn] = useState(false);
  const [error, setError] = useState<string>();
  // Logarithmic axes or not, where chosen (they stay for later plots):
  const [logs, setLogs] = useState<{ x?: boolean; y?: boolean }>({});
  const ownControls = !controls && !!given && !given.small && !given.field;
  const spec = useMemo(
    () => (given && ownControls ? withScales(given, logs) : given),
    [given, ownControls, logs],
  );

  useEffect(() => {
    const el = ref.current;
    if (!el || !spec) return;
    const onZoom = (n: number, ranges: PlotRanges) => {
      setSteps(n);
      noteZoom(el, n);
      tell.current?.(ranges);
    };
    drawPlot(el, spec, theme, onZoom).then(
      () => {
        setDrawn(true);
        setError(undefined);
        placeControls();
        if (!partial) el.dataset.drawn = String(++ndrawn.current);
      },
      (e: Error) => setError(e.message),
    );
  }, [spec, theme, partial]);

  // The plot follows the size of its element (which is also how a plot
  // drawn while hidden gets its size when shown):
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(() =>
      resizePlot(el).then(placeControls),
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
      removePlot(el);
    };
  }, []);

  return (
    <div class="plotview" ref={box}>
      <div class="plot" data-testid={testid} ref={ref} />
      {legendControls && roomAt && (
        <div
          class="legendcontrols"
          style={{ left: `${roomAt.left}px`, top: `${roomAt.top}px` }}
        >
          {legendControls}
        </div>
      )}
      {error && (
        <p class="status" data-state="error">
          Could not draw the plot: {error}
        </p>
      )}
      {!spec && (
        // (before the first plot, an empty frame where its axes will be)
        <p class={drawn ? 'plotpending' : 'plotpending empty'}>
          Calculating...
        </p>
      )}
      {controls || ownControls ? (
        <div class="plotcontrols" data-testid="plot-controls">
          {controls}
          {more}
          {ownControls &&
            spec &&
            (['x', 'y'] as const)
              .filter((name) => canBeLog(spec, name))
              .map((name) => (
                <label key={name} class="check">
                  <input
                    type="checkbox"
                    checked={spec[name].scale === 'log'}
                    onChange={(e) =>
                      setLogs({ ...logs, [name]: e.currentTarget.checked })
                    }
                  />
                  log {name}
                </label>
              ))}
          <button
            type="button"
            disabled={!steps}
            title="Back to the view before the last zoom (also: right click, left arrow key)"
            onClick={() => ref.current && zoomBack(ref.current)}
          >
            Undo zoom
          </button>
          <button
            type="button"
            disabled={!steps && !changed && !(ownControls && hasLogs(logs))}
            title="Back to the axes as they are at first"
            onClick={() => {
              if (ref.current) resetView(ref.current);
              setLogs({});
              onReset?.();
            }}
          >
            Reset axes
          </button>
        </div>
      ) : (
        spec &&
        steps > 0 && (
          <button
            type="button"
            class="zoomback"
            title="Back to the view before the last zoom (also: right click, left arrow key; a double click shows all)"
            onClick={() => ref.current && zoomBack(ref.current)}
          >
            Undo zoom
          </button>
        )
      )}
    </div>
  );
}

// Whether an axis can be logarithmic: its values are not negative (zero
// ones are left out on such an axis, as in histograms with empty bins), and
// it has no labels of its own.
function canBeLog(spec: PlotSpec, name: 'x' | 'y'): boolean {
  if (spec[name].scale === 'log') return true;
  if (spec[name].ticks) return false;
  return spec.curves.every((c) => {
    const v = c[name];
    for (let i = 0; i < v.length; i++) if ((v[i] ?? 0) < 0) return false;
    return true;
  });
}

function hasLogs(logs: { x?: boolean; y?: boolean }): boolean {
  return logs.x !== undefined || logs.y !== undefined;
}

// The plot with the scales of its axes as chosen. An axis whose scale changes
// is shown in full, and the zoom is not kept across such a change.
function withScales(
  spec: PlotSpec,
  logs: { x?: boolean; y?: boolean },
): PlotSpec {
  if (!hasLogs(logs)) return spec;
  const axis = (a: Axis, log: boolean | undefined): Axis =>
    log === undefined || log === (a.scale === 'log')
      ? a
      : { label: a.label, scale: log ? 'log' : 'linear' };
  const x = axis(spec.x, logs.x);
  const y = axis(spec.y, logs.y);
  return {
    ...spec,
    x,
    y,
    ...(spec.keepZoom && {
      keepZoom: `${spec.keepZoom} ${x.scale} ${y.scale}`,
    }),
  };
}
