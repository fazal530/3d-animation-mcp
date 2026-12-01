// Generates an isometric 3D text logo as SVG using Three.js + SVGRenderer.
//
//   node scripts/make-logo.mjs [text] [hexColor]
//   node scripts/make-logo.mjs Drupify "#ff7a59"
//
// Outputs (in ./logos):
//   <slug>-3d.svg        transparent background
//   <slug>-3d-dark.svg   on a dark background
//   <slug>-3d-light.svg  on a light background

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

// SVGRenderer needs a DOM to build its <svg>.
const { window } = new JSDOM('<!doctype html><html><body></body></html>');
globalThis.document = window.document;
globalThis.XMLSerializer = window.XMLSerializer;

// --- Geometry -------------------------------------------------------------
const font = new FontLoader().parse(
  JSON.parse(readFileSync(join(root, 'assets/fonts/helvetiker_bold.typeface.json'), 'utf8')),
);
const geometry = new TextGeometry(text, {
  font,
  size: 1,
  depth: 0.45,
  curveSegments: 6,
  bevelEnabled: false,
});
geometry.computeBoundingBox();
geometry.center();

const scene = new THREE.Scene();
const material = new THREE.MeshLambertMaterial({ color });
const mesh = new THREE.Mesh(geometry, material);
// Keep the text unrotated: true isometric is the angle where SVGRenderer's
// per-triangle depth sort stays clean. Turning the word causes side faces
// to paint over front faces.
mesh.updateMatrixWorld();
scene.add(mesh);

// --- Lighting: front face brightest, top mid, side darkest (classic iso shading)
scene.add(new THREE.AmbientLight(new THREE.Color().setRGB(0.18, 0.15, 0.14), 1));
const key = new THREE.DirectionalLight('#ffffff', 0.95);
key.position.set(0.35, 0.6, 1);
scene.add(key);

// --- Isometric orthographic camera ----------------------------------------
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -100, 100);
camera.position.set(1, 1, 1).multiplyScalar(10); // true isometric direction
camera.lookAt(0, 0, 0);
camera.updateMatrixWorld();
scene.updateMatrixWorld();

// Fit the frustum tightly around the projected text.
const pos = geometry.attributes.position;
const v = new THREE.Vector3();
const min = new THREE.Vector2(Infinity, Infinity);
const max = new THREE.Vector2(-Infinity, -Infinity);
for (let i = 0; i < pos.count; i++) {
  v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
  min.min(new THREE.Vector2(v.x, v.y));
  max.max(new THREE.Vector2(v.x, v.y));
}
const pad = 0.12;
camera.left = min.x - pad;
camera.right = max.x + pad;
camera.bottom = min.y - pad;
camera.top = max.y + pad;
camera.updateProjectionMatrix();

const width = 1200;
const height = Math.round(width * ((camera.top - camera.bottom) / (camera.right - camera.left)));

// --- Render ---------------------------------------------------------------
const renderer = new SVGRenderer();
renderer.setSize(width, height);
renderer.setQuality('high');
renderer.render(scene, camera);

const svgEl = renderer.domElement;
svgEl.removeAttribute('style'); // transparent background
const vb = `${-width / 2} ${-height / 2} ${width} ${height}`;
const markup = new window.XMLSerializer()
  .serializeToString(svgEl)
  // Round coordinates to 2 decimals — smaller file, no visible change.
  .replace(/-?\d+\.\d{3,}/g, (n) => String(Math.round(Number(n) * 100) / 100))
  // Stroke each triangle in its own colour so no hairline seams show between faces.
  .replace(/fill:(rgb\([^)]*\));fill-opacity:1/g, 'fill:$1;stroke:$1;stroke-width:0.8;stroke-linejoin:round');

const withBackground = (fill) =>
  markup.replace(/(<svg[^>]*>)/, `$1<rect x="${-width / 2}" y="${-height / 2}" width="${width}" height="${height}" fill="${fill}"/>`);

mkdirSync(join(root, 'logos'), { recursive: true });
const out = {
  [`${slug}-3d.svg`]: markup,
  [`${slug}-3d-dark.svg`]: withBackground('#11131a'),
  [`${slug}-3d-light.svg`]: withBackground('#f6f4f1'),
};
for (const [name, data] of Object.entries(out)) writeFileSync(join(root, 'logos', name), data);

console.log(`"${text}" → ${renderer.info.render.faces} faces, ${width}×${height}, viewBox ${vb}`);
console.log(Object.keys(out).map((n) => `logos/${n} (${(out[n].length / 1024).toFixed(1)} KB)`).join('\n'));
