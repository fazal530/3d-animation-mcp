// Generates a self-contained animated SVG of a spinning isometric 3D text logo.
//
//   node scripts/make-logo-spin.mjs [text] [hexColor]
//   node scripts/make-logo-spin.mjs Drupify "#ff7a59"
//
// SVG has no 3D, so each frame is rendered with Three.js + SVGRenderer and the
// frames are flipped with CSS keyframes. Output (in ./logos):
//   <slug>-3d-spin.svg        transparent background
//   <slug>-3d-spin-dark.svg   dark background
//   <slug>-3d-spin-light.svg  light background
//
// Depth-correct drawing: SVGRenderer sorts whole triangles by centroid depth,
// which breaks on extruded text (long side walls paint over front caps). So
// each frame is drawn in passes into the same <svg> (autoClear = false):
// letters back-to-front, and per letter its side walls first, then its cap.

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import * as THREE from 'three';
import { FontLoader } from 'three/addons/loaders/FontLoader.js';
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';
import { SVGRenderer } from 'three/addons/renderers/SVGRenderer.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const text = process.argv[2] ?? 'Drupify';
const color = process.argv[3] ?? '#ff7a59';
const slug = text.toLowerCase().replace(/[^a-z0-9]+/g, '-');

const FRAMES = 40; // unique rendered angles
const SPIN_SECONDS = 2.6; // time for one full turn
const HOLD_SECONDS = 1.6; // pause facing front between turns
const WIDTH = 800;

const { window } = new JSDOM('<!doctype html><html><body></body></html>');
globalThis.document = window.document;
globalThis.XMLSerializer = window.XMLSerializer;

// --- Per-letter geometry, split into side walls and caps --------------------
const font = new FontLoader().parse(
  JSON.parse(readFileSync(join(root, 'assets/fonts/helvetiker_bold.typeface.json'), 'utf8')),
);
const SIZE = 1;
const DEPTH = 0.45;
const scale = SIZE / font.data.resolution;

/** Copies one draw group of a non-indexed BufferGeometry into its own geometry. */
function extractGroup(geo, materialIndex) {
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal']) {
    const src = geo.attributes[name];
    const parts = geo.groups
      .filter((g) => g.materialIndex === materialIndex)
      .map((g) => src.array.slice(g.start * 3, (g.start + g.count) * 3));
    const merged = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
    let o = 0;
    for (const p of parts) merged.set(p, o), (o += p.length);
    out.setAttribute(name, new THREE.BufferAttribute(merged, 3));
  }
  return out;
}

const scene = new THREE.Scene();
const word = new THREE.Group();
scene.add(word);
const material = new THREE.MeshLambertMaterial({ color });

const letters = [];
let penX = 0;
for (const ch of text) {
  const glyph = font.data.glyphs[ch] ?? font.data.glyphs['?'];
  if (ch.trim()) {
    const geo = new TextGeometry(ch, { font, size: SIZE, depth: DEPTH, curveSegments: 4, bevelEnabled: false });
    // ExtrudeGeometry: group materialIndex 0 = front/back caps, 1 = side walls.
    const caps = new THREE.Mesh(extractGroup(geo, 0), material);
    const sides = new THREE.Mesh(extractGroup(geo, 1), material);
    const letter = new THREE.Group();
    letter.position.x = penX;
    letter.add(sides, caps);
    word.add(letter);
    geo.computeBoundingBox();
    letters.push({ letter, caps, sides, center: geo.boundingBox.getCenter(new THREE.Vector3()) });
  }
  penX += glyph.ha * scale;
}

// Centre the word on the spin axis.
const box = new THREE.Box3().setFromObject(word);
const c = box.getCenter(new THREE.Vector3());
for (const { letter } of letters) letter.position.sub(c);

// --- Lighting & isometric camera (same as the static logo) ------------------
scene.add(new THREE.AmbientLight(new THREE.Color().setRGB(0.18, 0.15, 0.14), 1));
const key = new THREE.DirectionalLight('#ffffff', 0.95);
key.position.set(0.35, 0.6, 1);
scene.add(key);

const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -100, 100);
camera.position.set(10, 10, 10);
camera.lookAt(0, 0, 0);
camera.updateMatrixWorld();

// --- Frame angles: eased turn, frame 0 doubles as the front-facing hold -----
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const angles = Array.from({ length: FRAMES }, (_, i) => ease(i / FRAMES) * Math.PI * 2);

// Fit the frustum around every pose so the logo never clips or jumps.
const min = new THREE.Vector2(Infinity, Infinity);
const max = new THREE.Vector2(-Infinity, -Infinity);
const v = new THREE.Vector3();
for (const a of angles) {
  word.rotation.y = a;
  scene.updateMatrixWorld();
  for (const { caps } of letters) {
    const pos = caps.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(caps.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
      min.min(new THREE.Vector2(v.x, v.y));
      max.max(new THREE.Vector2(v.x, v.y));
    }
  }
}
const pad = 0.1;
Object.assign(camera, { left: min.x - pad, right: max.x + pad, bottom: min.y - pad, top: max.y + pad });
camera.updateProjectionMatrix();
const HEIGHT = Math.round(WIDTH * ((camera.top - camera.bottom) / (camera.right - camera.left)));

// --- Render every frame ----------------------------------------------------
const renderer = new SVGRenderer();
renderer.setSize(WIDTH, HEIGHT);
renderer.setQuality('high');
renderer.setPrecision(0); // whole pixels: ~30% smaller, invisible at 800px
renderer.autoClear = false;

const serializer = new window.XMLSerializer();
const camDir = camera.getWorldDirection(new THREE.Vector3());
const setVisible = (fn) => letters.forEach((l) => ((l.caps.visible = fn(l, 'caps')), (l.sides.visible = fn(l, 'sides'))));

let faces = 0;
const frames = angles.map((angle) => {
  word.rotation.y = angle;
  scene.updateMatrixWorld();
  renderer.clear();

  // Far letters first.
  const order = letters
    .map((l) => ({ l, depth: l.center.clone().applyMatrix4(l.letter.matrixWorld).dot(camDir) }))
    .sort((a, b) => b.depth - a.depth)
    .map((x) => x.l);

  for (const l of order) {
    for (const part of ['sides', 'caps']) {
      setVisible((x, p) => x === l && p === part);
      renderer.render(scene, camera);
      faces += renderer.info.render.faces;
    }
  }
  return [...renderer.domElement.childNodes].map((n) => serializer.serializeToString(n)).join('');
});

// --- Assemble the animated SVG ---------------------------------------------
const total = HOLD_SECONDS + SPIN_SECONDS;
const slot = SPIN_SECONDS / FRAMES;
const pct = (s) => +((s / total) * 100).toFixed(3);

const css = [
  'g.f{visibility:hidden;animation:' + total + 's step-end infinite}',
  'path{stroke-width:0.8;stroke-linejoin:round}',
  // Static fallback when animation is disabled or unsupported: show frame 0.
  '@media (prefers-reduced-motion:reduce){g.f{animation:none}#f0{visibility:visible}}',
];
frames.forEach((_, i) => {
  const start = i === 0 ? 0 : HOLD_SECONDS + i * slot;
  const end = HOLD_SECONDS + (i + 1) * slot;
  const kf = start === 0 ? `0%{visibility:visible}${pct(end)}%{visibility:hidden}` : `0%{visibility:hidden}${pct(start)}%{visibility:visible}${pct(end)}%{visibility:hidden}`;
  css.push(`#f${i}{animation-name:k${i}}@keyframes k${i}{${kf}}`);
});

// --- Compact the markup -----------------------------------------------------
// Snap shades to small steps (invisible at this size) so neighbouring faces
// share a colour, map each colour to a short CSS class, merge consecutive
// same-colour paths, and drop trailing ".0" from coordinates.
const STEP = 6;
const palette = new Map();
const classFor = (r, g, b) => {
  const hex = '#' + [r, g, b].map((x) => Math.min(255, Math.round(x / STEP) * STEP).toString(16).padStart(2, '0')).join('');
  if (!palette.has(hex)) palette.set(hex, 'c' + palette.size.toString(36));
  return palette.get(hex);
};
const compact = (markup) => {
  const runs = [];
  for (const m of markup.matchAll(/d="([^"]+)" style="fill:rgb\((\d+),(\d+),(\d+)\)/g)) {
    const cls = classFor(+m[2], +m[3], +m[4]);
    const d = m[1].replace(/\.0(?=\D|$)/g, '');
    const last = runs[runs.length - 1];
    if (last && last.cls === cls) last.d += d;
    else runs.push({ cls, d });
  }
  return runs.map((r) => `<path class="${r.cls}" d="${r.d}"/>`).join('');
};

const body = frames.map((f, i) => `<g class="f" id="f${i}">${compact(f)}</g>`).join('\n');
// Stroke each face in its own colour to hide hairline seams between triangles.
for (const [hex, cls] of palette) css.push(`.${cls}{fill:${hex};stroke:${hex}}`);
const build = (bg) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-WIDTH / 2} ${-HEIGHT / 2} ${WIDTH} ${HEIGHT}" width="${WIDTH}" height="${HEIGHT}">\n` +
  `<title>${text} — 3D logo</title>\n<style>${css.join('\n')}</style>\n` +
  (bg ? `<rect x="${-WIDTH / 2}" y="${-HEIGHT / 2}" width="${WIDTH}" height="${HEIGHT}" fill="${bg}"/>\n` : '') +
  body +
  '\n</svg>\n';

mkdirSync(join(root, 'logos'), { recursive: true });
const out = {
  [`${slug}-3d-spin.svg`]: build(null),
  [`${slug}-3d-spin-dark.svg`]: build('#11131a'),
  [`${slug}-3d-spin-light.svg`]: build('#f6f4f1'),
};
for (const [name, data] of Object.entries(out)) writeFileSync(join(root, 'logos', name), data);

console.log(`"${text}" → ${FRAMES} frames, ${faces} faces total, ${WIDTH}×${HEIGHT}, loop ${total}s`);
console.log(Object.keys(out).map((n) => `logos/${n} (${(out[n].length / 1024).toFixed(0)} KB)`).join('\n'));
