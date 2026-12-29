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

import { Fragment } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { InfoRow } from '../model/matinfo';
import {
  atomAt,
  type CellScene,
  initialRotation,
  kindHue,
  planeInCell,
  projectScene,
  type Rotation,
  type SceneView,
  Seen,
  type Sprite,
  seeCutSphere,
  turn,
  type Vec3,
} from '../model/unitcell';
import { type Theme, useTheme } from './theme';

// Radians turned per pixel dragged, and per press of an arrow key.
const perPixel = 0.01;
const perKey = 0.1;
// Factor of one step larger or smaller.
const zoomStep = 1.25;
// No kinds of atoms hidden.
const noLabels: ReadonlySet<string> = new Set();

// Red, green and blue (0-255) of the colour for a kind of atom.
export function kindRgb(kind: number): [number, number, number] {
  // (from hue, saturation and lightness)
  const [saturation, lightness] = [0.6, 0.52];
  const hue = kindHue(kind) / 60;
  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
  const x = chroma * (1 - Math.abs((hue % 2) - 1));
  const sector = Math.floor(hue) % 6;
  const rgb = [
    [chroma, x, 0],
    [x, chroma, 0],
    [0, chroma, x],
    [0, x, chroma],
    [x, 0, chroma],
    [chroma, 0, x],
  ][sector] ?? [0, 0, 0];
  const base = lightness - chroma / 2;
  const [r, g, b] = rgb.map((v) => Math.round(255 * (v + base)));
  return [r ?? 0, g ?? 0, b ?? 0];
}

// The light comes from the upper left, in front. The other direction is
// the one halfway to the viewer, which gives the highlight.
const light = [-0.45, 0.55, 0.7].map((x) => x / Math.hypot(0.45, 0.55, 0.7));
const halfway = [light[0] ?? 0, light[1] ?? 0, (light[2] ?? 0) + 1].map(
  (x, _, v) => x / Math.hypot(...v),
);
// Colour of the creases (as the edges of the cell).
const creaseRgb = [0x6d, 0x74, 0x7e] as const;

// A picture of a sphere of a kind of atom, of the given size in pixels:
// the part inside the cuts, or all of it without cuts. The width of the
// creases is given as a fraction of the radius.
function sphereImage(
  canvas: HTMLCanvasElement,
  kind: number,
  cuts: Vec3[],
  size: number,
  crease: number,
) {
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const image = ctx.createImageData(size, size);
  const data = image.data;
  const [red, green, blue] = kindRgb(kind);
  const [lx, ly, lz] = light as Vec3;
  const [hx, hy, hz] = halfway as Vec3;
  const normal: Vec3 = [0, 0, 1];
  for (let py = 0; py < size; py++) {
    const v = 1 - (2 * (py + 0.5)) / size;
    // (only the part of the row within the disc)
    const reach = Math.sqrt(Math.max(0, 1 - v * v));
    const first = Math.max(0, Math.floor(((1 - reach) * size) / 2));
    for (let px = first; px < size - first; px++) {
      const u = (2 * (px + 0.5)) / size - 1;
      const seen = seeCutSphere(u, v, cuts, crease, normal);
      if (seen === Seen.nothing) continue;
      const i = 4 * (py * size + px);
      data[i + 3] = 255;
      if (seen === Seen.crease) {
        data[i] = creaseRgb[0];
        data[i + 1] = creaseRgb[1];
        data[i + 2] = creaseRgb[2];
        continue;
      }
      const [nx, ny, nz] = normal;
      const lit = Math.max(0, nx * lx + ny * ly + nz * lz);
      // Brightness of the colour, and white added to it:
      let shade: number;
      let white: number;
      if (seen === Seen.sphere) {
        // Darker towards the rim, which sets the sphere off:
        shade = (0.5 + 0.7 * lit) * (0.75 + 0.25 * Math.sqrt(nz));
        white = 0.6 * Math.max(0, nx * hx + ny * hy + nz * hz) ** 40;
      } else {
        // Cut faces are flat and pale:
        shade = 0.55 + 0.4 * lit;
        white = 0.45;
      }
      const f = shade * (1 - white);
      const w = 255 * white;
      // (the pixel data clamps values to 0-255)
      data[i] = red * f + w;
      data[i + 1] = green * f + w;
      data[i + 2] = blue * f + w;
    }
  }
  ctx.putImageData(image, 0, 0);
}

// Pictures of whole spheres, by kind and size, which serve for all such
// atoms. Cut ones differ with each atom and each turn, and share a canvas.
const wholeSpheres = new Map<string, HTMLCanvasElement>();
let cutSphere: HTMLCanvasElement | undefined;

// The picture for an atom of the given radius in CSS pixels, on a screen
// with the given number of pixels to each of those. Pictures have twice the
// resolution of the screen or more, so that their outlines come out smooth
// when drawn, unless that makes them large: cut spheres are made anew each
// time the cell is turned.
function atomImage(kind: number, cuts: Vec3[], radius: number, ratio: number) {
  const wanted = Math.min(320, Math.max(16, 4 * radius * ratio));
  if (cuts.length) {
    cutSphere ??= document.createElement('canvas');
    // (creases as wide as the edges of the cell)
    sphereImage(cutSphere, kind, cuts, Math.ceil(wanted), 0.6 / radius);
    return cutSphere;
  }
  const size = 2 ** Math.ceil(Math.log2(wanted));
  const key = `${kind}:${size}`;
  let canvas = wholeSpheres.get(key);
  if (!canvas) {
    canvas = document.createElement('canvas');
    sphereImage(canvas, kind, cuts, size, 0);
    wholeSpheres.set(key, canvas);
  }
  return canvas;
}

// Colours of the cell axes (with their names) and of its other edges.
const inks = {
  light: {
    axis: '#2b3138',
    edge: '#8d949e',
    ring: '#e8590c',
    // (grey, unlike any kind of atom)
    plane: 'rgba(52, 58, 64, 0.3)',
    planeEdge: '#343a40',
  },
  dark: {
    axis: '#e4e7eb',
    edge: '#79818c',
    ring: '#ffa94d',
    plane: 'rgba(233, 236, 239, 0.4)',
    planeEdge: '#e9ecef',
  },
};

// Draws the scene on the canvas, for a size given in CSS pixels.
function draw(
  canvas: HTMLCanvasElement,
  scene: CellScene,
  rotation: Rotation,
  view: SceneView,
  width: number,
  height: number,
  theme: Theme,
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return [];
  const ink = inks[theme];
  // Sharp also on screens with more than one pixel per CSS pixel:
  const ratio = devicePixelRatio || 1;
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.imageSmoothingQuality = 'high';
  ctx.lineCap = 'round';
  ctx.font = 'italic 600 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const sprites = projectScene(scene, rotation, width, height, view);
  for (const s of sprites) {
    if (s.type === 'line') {
      ctx.strokeStyle = s.axis ? ink.axis : ink.edge;
      ctx.lineWidth = s.axis ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y1);
      ctx.lineTo(s.x2, s.y2);
      ctx.stroke();
    } else if (s.type === 'plane') {
      ctx.fillStyle = ink.plane;
      ctx.strokeStyle = ink.planeEdge;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (const p of s.points) ctx.lineTo(p.x, p.y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (s.type === 'label') {
      ctx.fillStyle = ink.axis;
      ctx.fillText(s.text, s.x, s.y);
    } else {
      const image = atomImage(s.kind, s.cuts, s.r, ratio);
      ctx.globalAlpha = s.faint ? 0.2 : 1;
      ctx.drawImage(image, s.x - s.r, s.y - s.r, 2 * s.r, 2 * s.r);
      ctx.globalAlpha = 1;
      if (s.ringed) {
        ctx.strokeStyle = ink.ring;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r + 3, 0, 2 * Math.PI);
        ctx.stroke();
      }
    }
  }
  return sprites;
}

// The unit cell with its atoms, which can be turned by dragging or with
// the arrow keys, and enlarged, with a lattice plane if one is given. It can be seen with or without perspective,
// and each kind of atom can be hidden. The data-drawn attribute counts the
// drawings done, so that tests can see when it is ready, and data-atoms the
// atoms drawn.
export function UnitCellView({
  scene,
  crystal,
  compact = false,
  plane,
}: {
  scene: CellScene;
  // Miller indices of a lattice plane to show.
  plane?: Vec3 | undefined;
  // About the crystal, shown beside it.
  crystal: InfoRow[];
  // Only the cell, without controls (as a preview).
  compact?: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const ndrawn = useRef(0);
  const dragged = useRef<{ x: number; y: number; moved: number } | null>(null);
  // What is drawn, to find the atom clicked:
  const sprites = useRef<Sprite[]>([]);
  const [rotation, setRotation] = useState(initialRotation);
  const [zoom, setZoom] = useState(1);
  const [orthographic, setOrthographic] = useState(false);
  // The kinds of atoms not shown, by their names. This is forgotten when a
  // scene with other kinds of atoms comes:
  const kinds = scene.kinds.map((k) => k.label).join(' ');
  const [hiding, setHiding] = useState({ kinds, labels: noLabels });
  const labels = hiding.kinds === kinds ? hiding.labels : noLabels;
  const hidden = useMemo(
    () =>
      new Set(scene.kinds.flatMap((k, i) => (labels.has(k.label) ? i : []))),
    [scene, labels],
  );
  // The site picked, with an atom of it (forgotten with the scene):
  const [picking, setPicking] = useState<{
    scene: CellScene;
    atom: number;
  }>();
  const pickedAtom =
    picking?.scene === scene ? scene.atoms[picking.atom] : undefined;
  const picked = pickedAtom && {
    kind: pickedAtom.kind,
    site: pickedAtom.site,
  };
  // (an atom of the site picked unpicks it)
  const pick = (x: number, y: number) => {
    const atom = atomAt(sprites.current, x, y);
    const a = atom === undefined ? undefined : scene.atoms[atom];
    const again =
      !!a && !!picked && a.kind === picked.kind && a.site === picked.site;
    setPicking(
      atom === undefined || !a || a.site < 0 || again
        ? undefined
        : { scene, atom },
    );
  };
  const toggle = (label: string) => {
    const next = new Set(labels);
    if (!next.delete(label)) next.add(label);
    setHiding({ kinds, labels: next });
  };
  const { theme } = useTheme();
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
    const view = {
      zoom,
      orthographic,
      hidden,
      ...(picked && { picked }),
      ...(plane && { plane: planeInCell(scene.cell, plane) }),
    };
    sprites.current = draw(
      canvas,
      scene,
      rotation,
      view,
      size.width,
      size.height,
      theme,
    );
    canvas.dataset.drawn = String(++ndrawn.current);
  }, [
    scene,
    rotation,
    zoom,
    orthographic,
    hidden,
    size,
    theme,
    picked?.kind,
    picked?.site,
    plane?.join(' '),
  ]);

  const turnBy = (right: number, down: number) =>
    setRotation((r) => turn(r, right, down));

  const keys: Record<string, [number, number]> = {
    ArrowLeft: [-perKey, 0],
    ArrowRight: [perKey, 0],
    ArrowUp: [0, -perKey],
    ArrowDown: [0, perKey],
  };

  return (
    <div class={compact ? 'unitcell compact' : 'unitcell'}>
      <canvas
        ref={ref}
        data-testid={compact ? 'unitcell-preview' : 'unitcell'}
        data-atoms={scene.atoms.filter((a) => !hidden.has(a.kind)).length}
        tabIndex={0}
        role="img"
        aria-label="The unit cell with its atoms"
        onPointerDown={(ev) => {
          ev.currentTarget.setPointerCapture(ev.pointerId);
          dragged.current = { x: ev.clientX, y: ev.clientY, moved: 0 };
        }}
        onPointerMove={(ev) => {
          const last = dragged.current;
          if (!last) return;
          turnBy(
            (ev.clientX - last.x) * perPixel,
            (ev.clientY - last.y) * perPixel,
          );
          dragged.current = {
            x: ev.clientX,
            y: ev.clientY,
            moved:
              last.moved + Math.hypot(ev.clientX - last.x, ev.clientY - last.y),
          };
        }}
        onPointerUp={(ev) => {
          // (a click, unless it turned the cell)
          if (dragged.current && dragged.current.moved < 4) {
            const box = ev.currentTarget.getBoundingClientRect();
            pick(ev.clientX - box.left, ev.clientY - box.top);
          }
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
      {!compact && (
        <div class="legend">
          <ul data-testid="unitcell-legend">
            {scene.kinds.map((k, i) => (
              <li key={k.label}>
                <label>
                  <input
                    type="checkbox"
                    checked={!labels.has(k.label)}
                    onChange={() => toggle(k.label)}
                  />
                  <span
                    class="swatch"
                    style={{ background: `rgb(${kindRgb(i).join(' ')})` }}
                  />
                  {k.label}: {k.count} in the cell
                  {k.sites.length > 0 &&
                    ` (${k.sites.length} site${k.sites.length > 1 ? 's' : ''})`}
                </label>
              </li>
            ))}
          </ul>
          <label class="projection">
            <input
              type="checkbox"
              checked={orthographic}
              onChange={(ev) => setOrthographic(ev.currentTarget.checked)}
            />
            Orthographic view
          </label>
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
              setOrthographic(false);
              setHiding({ kinds, labels: noLabels });
              setPicking(undefined);
            }}
          >
            Reset
          </button>
          {pickedAtom && <Orbit scene={scene} atom={pickedAtom} />}
          <Crystal rows={crystal} />
        </div>
      )}
    </div>
  );
}

// The site of the atom picked, whose atoms have rings.
function Orbit(props: { scene: CellScene; atom: CellScene['atoms'][number] }) {
  const { kind, site } = props.atom;
  const k = props.scene.kinds[kind];
  if (!k) return null;
  return (
    <p class="orbit" data-testid="orbit">
      <strong>
        Ringed: a site of {k.label}, multiplicity {k.sites[site] ?? 0}
      </strong>
      <br />
      Positions which the symmetry of the crystal turns into each other.
    </p>
  );
}

// The symmetry and the cell parameters.
export function Crystal({ rows }: { rows: InfoRow[] }) {
  return (
    <dl class="cellparams" data-testid="cell-parameters">
      {rows.map((r) => (
        <Fragment key={r.label}>
          <dt>{r.label}</dt>
          <dd>
            {r.value}
            {r.note && <small>{` (${r.note})`}</small>}
          </dd>
        </Fragment>
      ))}
    </dl>
  );
}
