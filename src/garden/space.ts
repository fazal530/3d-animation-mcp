// The universe around Ahmad's garden: a turning Earth (the garden is a spot on it),
// the Moon, the Sun and the other planets on their orbits, the asteroid belt, the
// Milky Way and a starfield — all drawn as SVG.
//
// Time is shared with the garden:
//  - Earth turns once per game day, so the garden faces the Sun exactly at its noon.
//  - Orbits follow Ahmad's years (1.5 years per game day), so the planets visibly move.
//  - The Moon goes round the Earth every few days, which sets its phase in the garden sky.
//
// Sizes and distances are compressed so everything fits on screen.

import * as THREE from 'three';
import type { SVGRenderer } from 'three/addons/renderers/SVGRenderer.js';
import { createSink, drawPass, makePassRenderer, placeAt, sizeSvg, trimAfter } from './svgPasses';

const SVG_NS = 'http://www.w3.org/2000/svg';
const TAU = Math.PI * 2;

export const EARTH_R = 0.62;
const SUN_R = 2.6;
const MOON_DIST = 1.7;
const MOON_R = 0.17;
const MOON_DAYS = 3; // game days per lunar orbit
const GARDEN_LAT = THREE.MathUtils.degToRad(25);
const TILT = THREE.MathUtils.degToRad(23.4);

interface PlanetDef {
  name: string;
  dist: number;
  r: number;
  years: number; // orbital period
  spin: number; // turns per game day (cosmetic, except Earth)
  detail: number;
  start: number; // starting angle
  paint: (d: THREE.Vector3, n: number) => THREE.ColorRepresentation;
  ring?: boolean;
}

// Cheap smooth 3D noise (sum of sines), roughly in [-1, 1].
function noise(x: number, y: number, z: number) {
  return (
    0.5 * Math.sin(x * 1.7 + Math.sin(y * 2.3)) * Math.sin(y * 1.9 + Math.sin(z * 1.3)) * Math.sin(z * 2.1 + Math.sin(x * 1.1)) * 2 +
    0.3 * Math.sin(x * 3.7 + y * 2.9) * Math.sin(z * 3.1 - x * 1.7) +
    0.2 * Math.sin(x * 7.3 - z * 5.1) * Math.sin(y * 6.7 + x * 4.3)
  );
}
const lat = (d: THREE.Vector3) => Math.asin(THREE.MathUtils.clamp(d.y, -1, 1));
const mix = (a: string, b: string, t: number) => new THREE.Color(a).lerp(new THREE.Color(b), THREE.MathUtils.clamp(t, 0, 1));

const PLANETS: PlanetDef[] = [
  { name: 'Mercury', dist: 5.2, r: 0.26, years: 0.24, spin: 0.05, detail: 1, start: 0.4, paint: (d, n) => mix('#8c8580', '#c4bdb4', n * 0.5 + 0.5) },
  { name: 'Venus', dist: 7.2, r: 0.5, years: 0.615, spin: -0.02, detail: 2, start: 2.1, paint: (d, n) => mix('#d9b77a', '#f3e2b8', 0.5 + 0.5 * Math.sin(lat(d) * 6 + n * 2)) },
  { name: 'Earth', dist: 9.6, r: EARTH_R, years: 1, spin: 1, detail: 5, start: 0, paint: () => '#000' }, // painted by earthColor
  { name: 'Mars', dist: 12.2, r: 0.36, years: 1.88, spin: 1.03, detail: 2, start: 4.0, paint: (d, n) => (Math.abs(lat(d)) > 1.25 ? '#f2efe8' : mix('#a8452a', '#d9784a', n * 0.6 + 0.5)) },
  { name: 'Jupiter', dist: 17.5, r: 1.45, years: 11.86, spin: 2.4, detail: 4, start: 1.2, paint: (d, n) => mix('#b98a5e', '#efe0c4', 0.5 + 0.5 * Math.sin(lat(d) * 11 + n * 0.8)) },
  { name: 'Saturn', dist: 23, r: 1.2, years: 29.46, spin: 2.2, detail: 4, start: 3.3, paint: (d, n) => mix('#c9a86a', '#f1deac', 0.5 + 0.5 * Math.sin(lat(d) * 9 + n * 0.5)), ring: true },
  { name: 'Uranus', dist: 28, r: 0.82, years: 84, spin: -1.4, detail: 2, start: 5.4, paint: (d, n) => mix('#8fd3dc', '#bfeaf0', 0.5 + 0.2 * n) },
  { name: 'Neptune', dist: 32.5, r: 0.8, years: 164.8, spin: 1.5, detail: 2, start: 0.9, paint: (d, n) => mix('#2f5bd1', '#5b85e8', 0.5 + 0.5 * Math.sin(lat(d) * 5 + n)) },
];

/** Land, sea, deserts, forests and ice, from noise and latitude. */
function earthColor(d: THREE.Vector3) {
  const a = Math.abs(lat(d));
  if (a > 1.2) return new THREE.Color('#f4f7fb');
  const n = noise(d.x * 2.2, d.y * 2.2, d.z * 2.2);
  if (n < 0.08) return mix('#1d4f9c', '#2f7cc4', (n + 1) / 1.1); // ocean, shallower near coasts
  const desert = Math.max(0, 1 - Math.abs(a - 0.42) / 0.18) * (n < 0.45 ? 1 : 0.4);
  const green = mix('#3f8a3c', '#2c6b34', n);
  return green.lerp(new THREE.Color('#d2b46a'), desert * 0.85).lerp(new THREE.Color('#8a8f80'), Math.max(0, (n - 0.7) * 1.5));
}

/** A sphere whose faces are coloured by `paint(direction)`. */
function paintedSphere(r: number, detail: number, paint: (d: THREE.Vector3) => THREE.ColorRepresentation, basic = false) {
  const ico = new THREE.IcosahedronGeometry(r, detail);
  const g = ico.index ? ico.toNonIndexed() : ico;
  const pos = g.getAttribute('position');
  const colors = new Float32Array(pos.count * 3);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1);
    c.fromBufferAttribute(pos, i + 2);
    const d = a.add(b).add(c).normalize();
    const col = new THREE.Color(paint(d));
    for (let k = 0; k < 3; k++) colors.set([col.r, col.g, col.b], (i + k) * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const material = basic
    ? new THREE.MeshBasicMaterial({ vertexColors: true })
    : new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  return new THREE.Mesh(g, material);
}

/** Keeps only the triangles of a sphere where `keep(direction)` is true (clouds). */
function patchySphere(r: number, detail: number, keep: (d: THREE.Vector3) => boolean, material: THREE.Material) {
  const ico = new THREE.IcosahedronGeometry(r, detail);
  const src = ico.index ? ico.toNonIndexed() : ico;
  const pos = src.getAttribute('position');
  const out: number[] = [];
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1);
    c.fromBufferAttribute(pos, i + 2);
    const d = a.clone().add(b).add(c).normalize();
    if (keep(d)) out.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  g.computeVertexNormals();
  return new THREE.Mesh(g, material);
}

const svgEl = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}) => {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
};

export interface SpaceContext {
  T: number; // game hours
  hour: number;
  years: number; // Ahmad's years lived in the garden
  zoom: number; // 0 = standing in the garden … 1 = whole solar system
  azimuth: number; // user drag around the system
  width: number;
  height: number;
  dt: number;
  gardenLabel: string;
}

export function createSpace() {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 1, 0.02, 600);
  // Each body is drawn by its own renderer into its own <g> in `view`, kept between frames.
  const sink = createSink();
  const view = document.createElementNS(SVG_NS, 'svg');
  view.classList.add('world-svg');
  const renderers = new Map<THREE.Object3D, SVGRenderer>();
  const groups = new Map<THREE.Object3D, SVGGElement>();

  scene.add(new THREE.AmbientLight('#1b2034'));
  const sunLight = new THREE.PointLight('#fff4e0', 1.5, 0);
  scene.add(sunLight);

  // --- The Sun ---
  const sun = paintedSphere(SUN_R, 4, (d) => mix('#ffb21f', '#fff1a6', 0.55 + 0.45 * noise(d.x * 4, d.y * 4, d.z * 4)), true);
  scene.add(sun);

  // --- Planets ---
  const planets = PLANETS.map((def) => {
    const root = new THREE.Group(); // position on the orbit
    const tilt = new THREE.Group();
    const spin = new THREE.Group();
    root.add(tilt);
    tilt.add(spin);
    const isEarth = def.name === 'Earth';
    const body = isEarth ? paintedSphere(def.r, def.detail, earthColor) : paintedSphere(def.r, def.detail, (d) => def.paint(d, noise(d.x * 3, d.y * 3, d.z * 3)));
    spin.add(body);
    if (isEarth) tilt.rotation.z = TILT;
    if (def.name === 'Uranus') tilt.rotation.z = 1.7;
    if (def.name === 'Saturn') tilt.rotation.z = 0.47;
    scene.add(root);
    return { def, root, tilt, spin };
  });
  const earth = planets.find((p) => p.def.name === 'Earth')!;
  const earthFar = earth.spin.children[0];
  const earthNear = paintedSphere(EARTH_R, 13, earthColor); // 20·(n+1)² faces
  earth.spin.add(earthNear);

  // Earth's clouds: a slightly larger shell with only the cloudy triangles; they drift on their own.
  const cloudSpin = new THREE.Group();
  earth.tilt.add(cloudSpin);
  const cloudMat = new THREE.MeshLambertMaterial({ color: '#f4f7fb' });
  const cloudy = (d: THREE.Vector3) => noise(d.x * 3.4 + 5, d.y * 3.4 - 2, d.z * 3.4 + 1) > 0.4;
  const cloudsFar = patchySphere(EARTH_R * 1.03, 5, cloudy, cloudMat);
  const cloudsNear = patchySphere(EARTH_R * 1.02, 13, cloudy, cloudMat);
  cloudSpin.add(cloudsFar, cloudsNear);

  // Where the garden is on Earth (in the spinning frame, longitude 0).
  const gardenLocal = new THREE.Vector3(Math.cos(GARDEN_LAT), Math.sin(GARDEN_LAT), 0).multiplyScalar(EARTH_R);
  const gardenPin = new THREE.Object3D();
  gardenPin.position.copy(gardenLocal);
  earth.spin.add(gardenPin);

  // Saturn's rings: two halves, each its own render pass so the planet can sit between them.
  const ringGroup = new THREE.Group();
  scene.add(ringGroup);
  const ringTilt = new THREE.Group();
  ringTilt.rotation.z = 0.47;
  ringGroup.add(ringTilt);
  const ringMat = new THREE.MeshLambertMaterial({ color: '#e3cf9c', side: THREE.DoubleSide, transparent: true, opacity: 0.85 });
  const ringHalves = [0, Math.PI].map((start) => {
    const g = new THREE.RingGeometry(1.6, 2.6, 40, 1, start, Math.PI);
    g.rotateX(-Math.PI / 2);
    g.computeBoundingBox();
    const centre = g.boundingBox!.getCenter(new THREE.Vector3());
    g.translate(-centre.x, -centre.y, -centre.z);
    const m = new THREE.Mesh(g, ringMat);
    m.position.copy(centre);
    ringTilt.add(m);
    return m;
  });

  // The Moon.
  const moonPaint = (d: THREE.Vector3) => mix('#7d7a76', '#d6d2cb', 0.55 + 0.45 * noise(d.x * 5, d.y * 5, d.z * 5));
  const moon = paintedSphere(MOON_R, 6, moonPaint);
  scene.add(moon);

  // Seen from across the solar system these bodies are only a few pixels wide: swap in
  // coarser geometry there (far fewer paths to draw every frame).
  const planetBody = (name: string) => planets.find((p) => p.def.name === name)!;
  const lods = [
    { mesh: moon, lo: paintedSphere(MOON_R, 2, moonPaint).geometry },
    { mesh: earthFar as THREE.Mesh, lo: paintedSphere(EARTH_R, 2, earthColor).geometry },
    { mesh: cloudsFar, lo: patchySphere(EARTH_R * 1.03, 2, cloudy, cloudMat).geometry },
    ...['Jupiter', 'Saturn'].map((name) => {
      const p = planetBody(name);
      return { mesh: p.spin.children[0] as THREE.Mesh, lo: paintedSphere(p.def.r, 3, (d) => p.def.paint(d, noise(d.x * 3, d.y * 3, d.z * 3))).geometry };
    }),
  ].map((l) => ({ ...l, hi: l.mesh.geometry }));

  // --- 2D layers: behind (stars, Milky Way, glows) and in front (labels, garden marker) ---
  const back = svgEl('svg');
  back.innerHTML = `
    <defs>
      <radialGradient id="sun-glow"><stop offset="0" stop-color="#fff3c4" stop-opacity="0.9"/><stop offset="0.35" stop-color="#ffc24a" stop-opacity="0.45"/><stop offset="1" stop-color="#ff8a1f" stop-opacity="0"/></radialGradient>
      <radialGradient id="air-glow"><stop offset="0.8" stop-color="#6fb6ff" stop-opacity="0"/><stop offset="0.9" stop-color="#7cc0ff" stop-opacity="0.55"/><stop offset="1" stop-color="#7cc0ff" stop-opacity="0"/></radialGradient>
      <filter id="milky" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="14"/></filter>
    </defs>`;
  const milky = svgEl('g', { filter: 'url(#milky)' });
  const starPaths = [0.35, 0.6, 0.95].map((o) => svgEl('path', { fill: '#ffffff', opacity: o }));
  const sunGlow = svgEl('circle', { fill: 'url(#sun-glow)' });
  back.append(milky, ...starPaths, sunGlow);

  const front = svgEl('svg');
  const airGlow = svgEl('circle', { fill: 'url(#air-glow)' });
  const pin = svgEl('g');
  const pinRing = svgEl('circle', { r: 9, fill: 'none', stroke: '#7dffb0', 'stroke-width': 2 });
  const pinDot = svgEl('circle', { r: 3.5, fill: '#7dffb0' });
  const pinLabel = svgEl('text', { 'font-size': 13, 'font-weight': 700, fill: '#eafff2', 'text-anchor': 'middle', 'paint-order': 'stroke', stroke: '#0b1020', 'stroke-width': 3 });
  pin.append(pinRing, pinDot, pinLabel);
  const labels = planets.map((p) => {
    const t = svgEl('text', { 'font-size': 12, fill: '#c9d3ea', 'text-anchor': 'middle', 'paint-order': 'stroke', stroke: '#05070f', 'stroke-width': 3 });
    t.textContent = p.def.name;
    front.append(t);
    return t;
  });
  const sunLabel = svgEl('text', { 'font-size': 13, 'font-weight': 700, fill: '#ffe6a3', 'text-anchor': 'middle', 'paint-order': 'stroke', stroke: '#05070f', 'stroke-width': 3 });
  sunLabel.textContent = 'Sun';
  const moonLabel = svgEl('text', { 'font-size': 11, fill: '#c9d3ea', 'text-anchor': 'middle', 'paint-order': 'stroke', stroke: '#05070f', 'stroke-width': 3 });
  moonLabel.textContent = 'Moon';
  front.prepend(airGlow);
  front.append(sunLabel, moonLabel, pin);

  // Orbits + asteroid belt go into the world SVG (behind the planets), as single paths.
  const orbitPath = svgEl('path', { fill: 'none', stroke: '#8fa3d6', 'stroke-opacity': 0.28, 'stroke-width': 1 });
  const moonOrbitPath = svgEl('path', { fill: 'none', stroke: '#8fa3d6', 'stroke-opacity': 0.3, 'stroke-width': 1 });
  const beltPath = svgEl('path', { fill: '#a89a88', 'fill-opacity': 0.75 });
  const underlay = svgEl('g');
  underlay.append(orbitPath, beltPath, moonOrbitPath);

  // Fixed random sky: stars and the Milky Way band, as directions on a huge sphere.
  let seed = 42;
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const randDir = () => new THREE.Vector3(rand() * 2 - 1, rand() * 2 - 1, rand() * 2 - 1).normalize();
  const stars = Array.from({ length: 520 }, () => ({ d: randDir(), size: rand() < 0.08 ? 1.6 : rand() < 0.4 ? 1.0 : 0.6, tier: Math.floor(rand() * 3) }));
  const galacticPole = new THREE.Vector3(0.3, 0.85, -0.42).normalize();
  const bandBasisA = new THREE.Vector3(1, 0, 0).cross(galacticPole).normalize();
  const bandBasisB = galacticPole.clone().cross(bandBasisA).normalize();
  const milkyBlobs = Array.from({ length: 46 }, (_, i) => {
    const a = (i / 46) * TAU + rand() * 0.1;
    const d = bandBasisA.clone().multiplyScalar(Math.cos(a)).addScaledVector(bandBasisB, Math.sin(a)).addScaledVector(galacticPole, (rand() - 0.5) * 0.16).normalize();
    const el = svgEl('ellipse', { fill: i % 3 === 0 ? '#c9b8ff' : '#e8e2ff', opacity: 0.05 + rand() * 0.08 });
    milky.append(el);
    return { d, el, s: 0.7 + rand() * 0.8 };
  });
  // Extra faint stars concentrated in the band.
  for (let i = 0; i < 260; i++) {
    const a = rand() * TAU;
    const d = bandBasisA.clone().multiplyScalar(Math.cos(a)).addScaledVector(bandBasisB, Math.sin(a)).addScaledVector(galacticPole, (rand() - 0.5) * 0.22).normalize();
    stars.push({ d, size: 0.55, tier: 0 });
  }
  const belt = Array.from({ length: 420 }, () => ({ r: 14.2 + rand() * 1.8, a: rand() * TAU, y: (rand() - 0.5) * 0.35, s: 0.6 + rand() * 1.2 }));

  // --- Helpers ---
  const tmp = new THREE.Vector3();
  let W = 1;
  let H = 1;
  const toScreen = (v: THREE.Vector3) => {
    tmp.copy(v).project(camera);
    return { x: (tmp.x * W) / 2, y: (-tmp.y * H) / 2, z: tmp.z };
  };
  const screenRadius = (centre: THREE.Vector3, r: number) => {
    const c = toScreen(centre);
    const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1).multiplyScalar(r).add(centre);
    const u = toScreen(up);
    return { ...c, r: Math.hypot(u.x - c.x, u.y - c.y) };
  };
  const place = (el: SVGElement, x: number, y: number, show: boolean) => {
    el.setAttribute('transform', `translate(${x.toFixed(1)},${y.toFixed(1)})`);
    el.style.display = show ? '' : 'none';
  };

  function mount(backHost: HTMLElement, worldHost: HTMLElement, frontHost: HTMLElement) {
    backHost.appendChild(back);
    worldHost.appendChild(view);
    frontHost.appendChild(front);
  }

  function resize(w: number, h: number) {
    W = w;
    H = h;
    renderers.forEach((r) => r.setSize(w, h));
    sizeSvg(view, w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    for (const svg of [back, front]) {
      svg.setAttribute('viewBox', `${-w / 2} ${-h / 2} ${w} ${h}`);
      svg.setAttribute('width', String(w));
      svg.setAttribute('height', String(h));
    }
  }

  let moonPhase = 0.5;

  /** Moves everything to this moment and points the camera for the zoom level. */
  function update(ctx: SpaceContext, full = true) {
    // Orbits follow the years; each planet also turns on its axis.
    const days = ctx.T / 24;
    for (const p of planets) {
      const a = p.def.start + (ctx.years / p.def.years) * TAU;
      p.root.position.set(Math.cos(a) * p.def.dist, 0, -Math.sin(a) * p.def.dist);
      if (p !== earth) p.spin.rotation.y = days * p.def.spin * TAU;
    }
    sun.rotation.y = days * 0.3;

    // Earth turns once a day: at the garden's noon it faces the Sun.
    const E = earth.root.position;
    const toSun = E.clone().negate().normalize();
    const noonAngle = Math.atan2(-toSun.z, toSun.x);
    earth.spin.rotation.y = noonAngle + ((ctx.hour - 12) / 24) * TAU;
    cloudSpin.rotation.y = earth.spin.rotation.y + days * 0.9;

    // Moon around the Earth; its phase is the angle between Sun and Moon seen from Earth.
    const ma = (days / MOON_DAYS) * TAU + 1.0;
    moon.position.set(E.x + Math.cos(ma) * MOON_DIST, Math.sin(ma) * 0.12, E.z - Math.sin(ma) * MOON_DIST);
    const toMoon = moon.position.clone().sub(E).setY(0).normalize();
    const elong = Math.acos(THREE.MathUtils.clamp(toMoon.dot(toSun), -1, 1)); // 0 = new, π = full
    const waxing = toSun.clone().cross(toMoon).y > 0;
    moonPhase = waxing ? elong / TAU : 1 - elong / TAU;

    const saturn = planets.find((p) => p.def.ring)!;
    ringGroup.position.copy(saturn.root.position);
    if (!full) return; // just keeping time (and the Moon's phase) while the garden is on screen

    // Finer Earth close up; other planets only appear once we are well away from Earth.
    const s0 = THREE.MathUtils.clamp(ctx.zoom, 0, 1);
    const near = s0 < 0.3;
    earthNear.visible = cloudsNear.visible = near;
    earthFar.visible = cloudsFar.visible = !near;
    for (const p of planets) if (p !== earth) p.root.userData.hidden = s0 < 0.58;
    const tiny = s0 > 0.75;
    for (const l of lods) l.mesh.geometry = tiny ? l.lo : l.hi;
    ringGroup.userData.hidden = s0 < 0.58;
    // --- Camera: above the garden → Earth & Moon → whole system ---
    scene.updateMatrixWorld();
    const G = gardenPin.getWorldPosition(new THREE.Vector3());
    const nG = G.clone().sub(E).normalize();
    const up = new THREE.Vector3(0, 1, 0);
    const rotY = (v: THREE.Vector3) => v.applyAxisAngle(up, ctx.azimuth);
    const side = up.clone().cross(toSun).normalize();
    const D = rotY(toSun.clone().multiplyScalar(0.75).addScaledVector(up, 0.4).addScaledVector(side, 0.55).normalize());
    const Dsys = rotY(new THREE.Vector3(0.32, 0.62, 0.72).normalize());
    const s = THREE.MathUtils.clamp(ctx.zoom, 0, 1);
    const smooth = (x: number) => x * x * (3 - 2 * x);
    let target: THREE.Vector3;
    let dir: THREE.Vector3;
    let dist: number;
    if (s < 0.5) {
      const u = smooth(s / 0.5);
      target = G.clone().lerp(E, u);
      dir = nG.clone().lerp(D, u).normalize();
      dist = Math.exp(THREE.MathUtils.lerp(Math.log(EARTH_R * 1.6), Math.log(EARTH_R * 9), u));
    } else {
      const u = smooth((s - 0.5) / 0.5);
      target = E.clone().lerp(new THREE.Vector3(0, 0, 0), u);
      dir = D.clone().lerp(Dsys, u).normalize();
      dist = Math.exp(THREE.MathUtils.lerp(Math.log(EARTH_R * 9), Math.log(66), u));
    }
    camera.position.copy(target).addScaledVector(dir, dist);
    camera.up.copy(up);
    camera.lookAt(target);
    camera.updateMatrixWorld();

    // --- Sky: stars and Milky Way are at infinity (only the camera's rotation matters) ---
    const far = (d: THREE.Vector3) => toScreen(tmp.copy(camera.position).addScaledVector(d, 400));
    const starD = ['', '', ''];
    for (const st of stars) {
      const p = far(st.d);
      if (p.z > 1 || Math.abs(p.x) > W / 2 || Math.abs(p.y) > H / 2) continue;
      const r = st.size;
      starD[st.tier] += `M${(p.x - r).toFixed(1)},${p.y.toFixed(1)}a${r},${r} 0 1,0 ${2 * r},0a${r},${r} 0 1,0 ${-2 * r},0`;
    }
    starPaths.forEach((el, i) => el.setAttribute('d', starD[i]));
    for (const b of milkyBlobs) {
      const p = far(b.d);
      const show = p.z <= 1;
      b.el.style.display = show ? '' : 'none';
      if (show) {
        b.el.setAttribute('cx', p.x.toFixed(0));
        b.el.setAttribute('cy', p.y.toFixed(0));
        b.el.setAttribute('rx', (Math.min(W, H) * 0.09 * b.s).toFixed(0));
        b.el.setAttribute('ry', (Math.min(W, H) * 0.05 * b.s).toFixed(0));
      }
    }

    // Sun glow and Earth's thin blue atmosphere.
    const sunS = screenRadius(sun.position, SUN_R);
    sunGlow.setAttribute('cx', sunS.x.toFixed(1));
    sunGlow.setAttribute('cy', sunS.y.toFixed(1));
    sunGlow.setAttribute('r', (sunS.z < 1 ? sunS.r * 2.6 : 0).toFixed(1));
    const earthS = screenRadius(E, EARTH_R);
    airGlow.setAttribute('cx', earthS.x.toFixed(1));
    airGlow.setAttribute('cy', earthS.y.toFixed(1));
    airGlow.setAttribute('r', (earthS.z < 1 ? earthS.r * 1.12 : 0).toFixed(1));

    // Orbits (one path for all), the Moon's orbit and the asteroid belt.
    let od = '';
    for (const p of planets) {
      for (let i = 0; i <= 96; i++) {
        const a = (i / 96) * TAU;
        const q = toScreen(tmp.set(Math.cos(a) * p.def.dist, 0, Math.sin(a) * p.def.dist));
        if (q.z > 1) {
          od += ' ';
          continue;
        }
        od += `${i === 0 || od.endsWith(' ') ? 'M' : 'L'}${q.x.toFixed(1)},${q.y.toFixed(1)}`;
      }
    }
    orbitPath.setAttribute('d', od);
    orbitPath.setAttribute('stroke-opacity', (0.28 * THREE.MathUtils.clamp((s - 0.45) / 0.2, 0, 1)).toFixed(2));
    let md = '';
    for (let i = 0; i <= 64; i++) {
      const a = (i / 64) * TAU;
      const q = toScreen(tmp.set(E.x + Math.cos(a) * MOON_DIST, 0, E.z + Math.sin(a) * MOON_DIST));
      md += `${i === 0 ? 'M' : 'L'}${q.x.toFixed(1)},${q.y.toFixed(1)}`;
    }
    moonOrbitPath.setAttribute('d', md);
    moonOrbitPath.setAttribute('stroke-opacity', (0.3 * THREE.MathUtils.clamp((s - 0.2) / 0.2, 0, 1) * (1 - THREE.MathUtils.clamp((s - 0.75) / 0.2, 0, 1))).toFixed(2));
    let bd = '';
    const beltTurn = ctx.years / 4.6; // belt rotates slowly as a whole
    for (const b of belt) {
      const a = b.a + beltTurn * TAU;
      const q = toScreen(tmp.set(Math.cos(a) * b.r, b.y, -Math.sin(a) * b.r));
      if (q.z > 1) continue;
      const r = b.s * THREE.MathUtils.clamp(60 / camera.position.distanceTo(tmp), 0.5, 2.2) * 0.6;
      bd += `M${(q.x - r).toFixed(1)},${q.y.toFixed(1)}l${r},${-r}l${r},${r}l${-r},${r}z`;
    }
    beltPath.setAttribute('d', bd);

    // Labels and the garden marker.
    const labelAlpha = THREE.MathUtils.clamp((s - 0.55) / 0.15, 0, 1);
    planets.forEach((p, i) => {
      const q = screenRadius(p.root.position, p.def.r);
      place(labels[i], q.x, q.y + q.r + 14, labelAlpha > 0 && q.z < 1 && !(p === earth && s < 0.7));
      labels[i].setAttribute('opacity', labelAlpha.toFixed(2));
    });
    place(sunLabel, sunS.x, sunS.y + sunS.r + 16, s > 0.6 && sunS.z < 1);
    const moonS = screenRadius(moon.position, MOON_R);
    place(moonLabel, moonS.x, moonS.y + moonS.r + 12, s > 0.25 && s < 0.8 && moonS.z < 1);
    const facing = G.clone().sub(E).normalize().dot(camera.position.clone().sub(G).normalize()) > 0.05;
    const gp = toScreen(G);
    place(pin, gp.x, gp.y, facing && s > 0.1 && s < 0.8 && gp.z < 1);
    pinLabel.setAttribute('y', '-16');
    pinLabel.textContent = ctx.gardenLabel;
    pinRing.setAttribute('r', (8 + 4 * Math.sin(performance.now() / 300)).toFixed(1));
  }

  /** Renders the 3D bodies back-to-front, with orbits and the belt underneath. */
  function render() {
    const bodies: THREE.Object3D[] = [sun, ...planets.map((p) => p.root), moon, ...ringHalves];
    const passes = bodies
      .map((o) => ({ o, d: o.getWorldPosition(tmp).distanceTo(camera.position) }))
      .sort((a, b) => b.d - a.d)
      .map((x) => x.o);
    const top = { cursor: 0 };
    placeAt(view, underlay, top);
    for (const pass of passes) {
      let g = groups.get(pass);
      if (!g) {
        g = document.createElementNS(SVG_NS, 'g');
        groups.set(pass, g);
      }
      const hidden = !!(pass.userData.hidden || pass.parent?.parent?.userData.hidden);
      if (hidden !== (g.style.display === 'none')) g.style.display = hidden ? 'none' : '';
      if (!hidden) {
        let r = renderers.get(pass);
        if (!r) {
          r = makePassRenderer(sink);
          r.setSize(W, H);
          renderers.set(pass, r);
        }
        drawPass(r, sink, g, scene, camera, pass, bodies);
      }
      placeAt(view, g, top);
    }
    trimAfter(view, top);
  }

  return { mount, resize, update, render, moonPhase: () => moonPhase, dom: { back, world: view, front } };
}
