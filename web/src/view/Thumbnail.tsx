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

// A small picture made at build time (see model/thumbnail.ts), in the
// colours of the page.

import { useId } from 'preact/hooks';
import type { Thumbnail } from '../model/thumbnail';
import { curveColour } from './plotcolours';
import { useTheme } from './theme';
import { kindRgb } from './UnitCellView';

export function ThumbnailView({ thumbnail }: { thumbnail: Thumbnail }) {
  const { theme } = useTheme();
  const id = useId();
  const { width, height, marks } = thumbnail;
  const kinds = [
    ...new Set(marks.flatMap((m) => (m.type === 'atom' ? m.kind : []))),
  ];
  return (
    <svg
      class="thumbnail"
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      aria-hidden="true"
    >
      <defs>
        {kinds.map((k) => {
          const [r, g, b] = kindRgb(k);
          // (lit from the upper left, as in the unit cell view)
          return (
            <radialGradient
              key={k}
              id={`${id}-${k}`}
              cx="0.35"
              cy="0.3"
              r="0.75"
            >
              <stop offset="0" stop-color="white" />
              <stop offset="0.25" stop-color={`rgb(${r},${g},${b})`} />
              <stop offset="1" stop-color={`rgb(${r / 2},${g / 2},${b / 2})`} />
            </radialGradient>
          );
        })}
      </defs>
      {thumbnail.axes && (
        <path class="frame" d={`M0.5 0V${height - 0.5}H${width}`} fill="none" />
      )}
      {marks.map((m, i) => {
        const key = `${i}`;
        switch (m.type) {
          case 'fill':
            return (
              <path key={key} d={m.d} fill={curveColour(m.colour, i, theme)} />
            );
          case 'line':
            return (
              <path
                key={key}
                d={m.d}
                fill="none"
                stroke={curveColour(m.colour, i, theme)}
                stroke-width="1.2"
                stroke-linejoin="round"
                {...(m.dashed && { 'stroke-dasharray': '3 2' })}
              />
            );
          case 'points':
            return (
              <path
                key={key}
                d={m.d}
                stroke={curveColour(m.colour, i, theme)}
                stroke-width="2"
                stroke-linecap="round"
                opacity="0.6"
              />
            );
          case 'cell':
            return (
              <rect
                key={key}
                class={m.shade ? 'cell used' : 'cell'}
                x={m.x}
                y={m.y}
                width={m.w}
                height={m.h}
                {...(m.shade && { 'fill-opacity': 0.25 + 0.75 * m.shade })}
              />
            );
          case 'edges':
            return (
              <path
                key={key}
                class={m.axis ? 'axis' : 'edge'}
                d={m.d}
                fill="none"
                stroke-linecap="round"
              />
            );
          default:
            return (
              <circle
                key={key}
                cx={m.x}
                cy={m.y}
                r={m.r}
                fill={`url(#${id}-${m.kind})`}
              />
            );
        }
      })}
    </svg>
  );
}
