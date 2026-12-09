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
import { useEffect, useRef, useState } from 'preact/hooks';
import type { PlotSpec } from '../model/plot';
import {
  drawPlot,
  type PlotRanges,
  removePlot,
  resetView,
  resizePlot,
  zoomBack,
} from './plotadapter';
import { useTheme } from './theme';

// Shows a plot, with a button to go back from zooming one step at a time.
// onRanges is told the ranges of the axes shown, whenever they change.
// With controls, these are in a row under the plot, with the button to go
// back and one to reset the view and what was changed (onReset, changed).
// The data-drawn attribute counts the drawings done, so that tests can see
// when the plot is ready (not counting partial ones, which will be followed
// by more). Without a spec, the plot is being calculated (and an earlier one
// stays behind the message).
export function PlotView({
  spec,
  testid,
  partial = false,
  onRanges,
  controls,
  changed = false,
  onReset,
}: {
  spec: PlotSpec | undefined;
  testid: string;
  partial?: boolean;
  onRanges?: (ranges: PlotRanges) => void;
  controls?: ComponentChildren;
  changed?: boolean;
  onReset?: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const ndrawn = useRef(0);
  const { theme } = useTheme();
  const [steps, setSteps] = useState(0);
  // (kept apart, so that a new function each render does not draw anew)
  const tell = useRef(onRanges);
  tell.current = onRanges;
  // Whether a plot has been drawn, which stays while a new one is calculated:
  const [drawn, setDrawn] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    const el = ref.current;
    if (!el || !spec) return;
    const onZoom = (n: number, ranges: PlotRanges) => {
      setSteps(n);
      tell.current?.(ranges);
    };
    drawPlot(el, spec, theme, onZoom).then(
      () => {
        setDrawn(true);
        setError(undefined);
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
    const observer = new ResizeObserver(() => resizePlot(el));
    observer.observe(el);
    return () => {
      observer.disconnect();
      removePlot(el);
    };
  }, []);

  return (
    <div class="plotview">
      <div class="plot" data-testid={testid} ref={ref} />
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
      {controls ? (
        <div class="plotcontrols" data-testid="plot-controls">
          {controls}
          <button
            type="button"
            disabled={!steps}
            title="Back to the view before the last zoom"
            onClick={() => ref.current && zoomBack(ref.current)}
          >
            Zoom out a step
          </button>
          <button
            type="button"
            disabled={!steps && !changed}
            title="Back to the axes and view the plot had at first"
            onClick={() => {
              if (ref.current) resetView(ref.current);
              onReset?.();
            }}
          >
            Reset
          </button>
        </div>
      ) : (
        spec &&
        steps > 0 && (
          <button
            type="button"
            class="zoomback"
            title="Back to the view before the last zoom (a double click shows all)"
            onClick={() => ref.current && zoomBack(ref.current)}
          >
            Zoom out a step
          </button>
        )
      )}
    </div>
  );
}
