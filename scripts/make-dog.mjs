// Generates a low-poly isometric 3D dog as SVG using Three.js + SVGRenderer.
//
//   node scripts/make-dog.mjs
//
// Outputs (in ./art):
//   dog-3d.svg        transparent background
//   dog-3d-dark.svg   dark background
//   dog-3d-light.svg  light background

import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import * as THREE from 'three';
import { SVGRenderer } from 'three/addons/renderers/SVGRenderer.js';
import { createDog, createTile } from '../src/models/dog.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const { window } = new JSDOM('<!doctype html><html><body></body></html>');
globalThis.document = window.document;
globalThis.XMLSerializer = window.XMLSerializer;

// --- Model (shared with the interactive Dog view in the app) -------------------
const scene = new THREE.Scene();
const { root: dog } = createDog();
const { root: tile, soil, grass } = createTile();
scene.add(tile, dog);
dog.position.x = -0.1;

// --- Lighting & isometric camera ----------------------------------------------
scene.add(new THREE.AmbientLight(new THREE.Color().setRGB(0.22, 0.2, 0.2), 1));
const key = new THREE.DirectionalLight('#ffffff', 0.9);
key.position.set(0.5, 1, 0.8);
scene.add(key);

const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -100, 100);
camera.position.set(10, 10, 10);
camera.lookAt(0, 0.9, 0);
camera.updateMatrixWorld();
scene.updateMatrixWorld();

// Fit the frustum to every vertex in the scene.
const min = new THREE.Vector2(Infinity, Infinity);
const max = new THREE.Vector2(-Infinity, -Infinity);
const v = new THREE.Vector3();
scene.traverse((o) => {
  if (!o.isMesh) return;
  const pos = o.geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
    min.min(new THREE.Vector2(v.x, v.y));
    max.max(new THREE.Vector2(v.x, v.y));
  }
});
const pad = 0.15;
Object.assign(camera, { left: min.x - pad, right: max.x + pad, bottom: min.y - pad, top: max.y + pad });
camera.updateProjectionMatrix();

const WIDTH = 1000;
const HEIGHT = Math.round(WIDTH * ((camera.top - camera.bottom) / (camera.right - camera.left)));

// --- Render ---------------------------------------------------------------------
const renderer = new SVGRenderer();
renderer.setSize(WIDTH, HEIGHT);
renderer.setQuality('high');
renderer.setPrecision(1);
renderer.autoClear = false;

// Draw in passes so big flat faces never sort over small ones:
// soil, then grass, then the dog (sorted per triangle within itself).
renderer.clear();
let faces = 0;
for (const pass of [soil, grass, dog]) {
  for (const o of [soil, grass, dog]) o.visible = o === pass;
  renderer.render(scene, camera);
  faces += renderer.info.render.faces;
}

const svgEl = renderer.domElement;
svgEl.removeAttribute('style');
const markup = new window.XMLSerializer()
  .serializeToString(svgEl)
  // Stroke each face in its own colour so no hairline seams show between faces.
  .replace(/fill:(rgb\([^)]*\));fill-opacity:1/g, 'fill:$1;stroke:$1;stroke-width:0.8;stroke-linejoin:round');

const withBackground = (fill) =>
  markup.replace(/(<svg[^>]*>)/, `$1<rect x="${-WIDTH / 2}" y="${-HEIGHT / 2}" width="${WIDTH}" height="${HEIGHT}" fill="${fill}"/>`);

mkdirSync(join(root, 'art'), { recursive: true });
const out = {
  'dog-3d.svg': markup,
  'dog-3d-dark.svg': withBackground('#11131a'),
  'dog-3d-light.svg': withBackground('#f6f4f1'),
};
for (const [name, data] of Object.entries(out)) writeFileSync(join(root, 'art', name), data);

console.log(`dog → ${faces} faces, ${WIDTH}×${HEIGHT}`);
console.log(Object.keys(out).map((n) => `art/${n} (${(out[n].length / 1024).toFixed(1)} KB)`).join('\n'));
