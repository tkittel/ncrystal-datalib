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

import { useEffect, useRef, useState } from 'preact/hooks';
import {
  type CellScene,
  initialRotation,
  kindHue,
  projectScene,
  type Rotation,
  turn,
} from '../model/unitcell';

// Radians turned per pixel dragged, and per press of an arrow key.
const perPixel = 0.01;
const perKey = 0.1;
// Factor of one step larger or smaller.
const zoomStep = 1.25;

// Draws the scene on the canvas, for a size given in CSS pixels.
function draw(
  canvas: HTMLCanvasElement,
  scene: CellScene,
  rotation: Rotation,
  zoom: number,
  width: number,
  height: number,
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  // Sharp also on screens with more than one pixel per CSS pixel:
  const ratio = devicePixelRatio || 1;
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.lineCap = 'round';
  ctx.font = 'italic 600 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const s of projectScene(scene, rotation, width, height, zoom)) {
    if (s.type === 'line') {
      ctx.strokeStyle = s.axis ? '#2b3138' : '#8d949e';
      ctx.lineWidth = s.axis ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y1);
      ctx.lineTo(s.x2, s.y2);
      ctx.stroke();
    } else if (s.type === 'label') {
      ctx.fillStyle = '#2b3138';
      ctx.fillText(s.text, s.x, s.y);
    } else {
      // A sphere lit from the upper left:
      const hue = kindHue(s.kind);
      const shade = ctx.createRadialGradient(
        s.x - 0.35 * s.r,
        s.y - 0.35 * s.r,
        0.1 * s.r,
        s.x,
        s.y,
        s.r,
      );
      shade.addColorStop(0, `hsl(${hue} 75% 85%)`);
      shade.addColorStop(0.55, `hsl(${hue} 60% 52%)`);
      shade.addColorStop(1, `hsl(${hue} 60% 33%)`);
      ctx.fillStyle = shade;
      ctx.strokeStyle = `hsl(${hue} 60% 25%)`;
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, 2 * Math.PI);
      ctx.fill();
      ctx.stroke();
    }
  }
}

// The unit cell with its atoms, which can be turned by dragging or with
// the arrow keys, and enlarged. The data-drawn attribute counts the drawings done, so
// that tests can see when it is ready.
export function UnitCellView({ scene }: { scene: CellScene }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const ndrawn = useRef(0);
  const dragged = useRef<{ x: number; y: number } | null>(null);
  const [rotation, setRotation] = useState(initialRotation);
  const [zoom, setZoom] = useState(1);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const observer = new ResizeObserver(() =>
      setSize({ width: canvas.clientWidth, height: canvas.clientHeight }),
    );
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !size.width || !size.height) return;
    draw(canvas, scene, rotation, zoom, size.width, size.height);
    canvas.dataset.drawn = String(++ndrawn.current);
  }, [scene, rotation, zoom, size]);

  const turnBy = (right: number, down: number) =>
    setRotation((r) => turn(r, right, down));
  const keys: Record<string, [number, number]> = {
    ArrowLeft: [-perKey, 0],
    ArrowRight: [perKey, 0],
    ArrowUp: [0, -perKey],
    ArrowDown: [0, perKey],
  };

  return (
    <div class="unitcell">
      <canvas
        ref={ref}
        data-testid="unitcell"
        data-atoms={scene.atoms.length}
        tabIndex={0}
        role="img"
        aria-label="The unit cell with its atoms"
        onPointerDown={(ev) => {
          ev.currentTarget.setPointerCapture(ev.pointerId);
          dragged.current = { x: ev.clientX, y: ev.clientY };
        }}
        onPointerMove={(ev) => {
          const last = dragged.current;
          if (!last) return;
          turnBy(
            (ev.clientX - last.x) * perPixel,
            (ev.clientY - last.y) * perPixel,
          );
          dragged.current = { x: ev.clientX, y: ev.clientY };
        }}
        onPointerUp={() => {
          dragged.current = null;
        }}
        onPointerCancel={() => {
          dragged.current = null;
        }}
        onKeyDown={(ev) => {
          const step = keys[ev.key];
          if (!step) return;
          ev.preventDefault();
          turnBy(...step);
        }}
      />
      <div class="legend">
        <ul data-testid="unitcell-legend">
          {scene.kinds.map((k, i) => (
            <li key={k.label}>
              <span
                class="swatch"
                style={{ background: `hsl(${kindHue(i)} 60% 52%)` }}
              />
              {k.label}: {k.count} in the cell
            </li>
          ))}
        </ul>
        <button
          type="button"
          disabled={zoom >= 4}
          onClick={() => setZoom(zoom * zoomStep)}
        >
          Larger
        </button>
        <button
          type="button"
          disabled={zoom <= 0.5}
          onClick={() => setZoom(zoom / zoomStep)}
        >
          Smaller
        </button>
        <button
          type="button"
          onClick={() => {
            setRotation(initialRotation());
            setZoom(1);
          }}
        >
          As at first
        </button>
      </div>
    </div>
  );
}
