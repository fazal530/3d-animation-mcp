// "Level 1" realism for the SVG world, all cheap enough to run every frame:
//  - soft sun shadows: one blurred silhouette per object (convex hull of its vertices
//    projected onto the ground along the light), plus darker contact shadows under feet
//  - per-face colour variation so flat-shaded surfaces don't look like plastic
//  - small helpers for lights and glows

import * as THREE from 'three';

const SVG_NS = 'http://www.w3.org/2000/svg';

// ---------------------------------------------------------------------------
// Shadows
// ---------------------------------------------------------------------------

interface MeshSample {
  mesh: THREE.Mesh;
  /** A few local-space vertices of the mesh (enough to outline it). */
  points: THREE.Vector3[];
}

interface Caster {
  root: THREE.Object3D;
  meshes: MeshSample[];
  /** Radius of the contact shadow under it (0 = none). */
  contact: number;
}

/** Up to `max` distinct vertices, evenly picked, so hulls stay cheap for detailed meshes. */
function samplePoints(geometry: THREE.BufferGeometry, max = 48) {
  const pos = geometry.getAttribute('position');
  const seen = new Set<string>();
  const all: THREE.Vector3[] = [];
  for (let i = 0; i < pos.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(pos, i);
    const key = `${v.x.toFixed(3)},${v.y.toFixed(3)},${v.z.toFixed(3)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    all.push(v);
  }
  if (all.length <= max) return all;
  const step = all.length / max;
  return Array.from({ length: max }, (_, i) => all[Math.floor(i * step)]);
}

/** Visible within its caster (the caster root's own visibility is toggled per render pass, so it is ignored). */
function visibleUnder(o: THREE.Object3D, root: THREE.Object3D) {
  for (let n: THREE.Object3D | null = o; n && n !== root; n = n.parent) if (!n.visible) return false;
  return true;
}

/** Andrew's monotone chain; returns the hull in order. */
function hull(pts: { x: number; y: number }[]) {
  if (pts.length < 3) return pts;
  pts.sort((a, b) => a.x - b.x || a.y - b.y);
  const cross = (o: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }) =>
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower: typeof pts = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: typeof pts = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

const pathOf = (pts: { x: number; y: number }[]) =>
  pts.length < 3 ? '' : 'M' + pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join('L') + 'Z';

export function createShadows() {
  const casters: Caster[] = [];

  // Filters and the ground clip; the caller puts this <defs> into the world SVG.
  const defs = document.createElementNS(SVG_NS, 'defs');
  defs.innerHTML = `
      <filter id="shadow-soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="2.2"/></filter>
      <filter id="shadow-contact" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="1.6"/></filter>
      <clipPath id="ground-clip" clipPathUnits="userSpaceOnUse"><path/></clipPath>`;
  const clipPath = defs.querySelector('#ground-clip path') as SVGPathElement;

  const layer = document.createElementNS(SVG_NS, 'g');
  const soft = document.createElementNS(SVG_NS, 'g');
  const contact = document.createElementNS(SVG_NS, 'g');
  soft.setAttribute('filter', 'url(#shadow-soft)');
  contact.setAttribute('filter', 'url(#shadow-contact)');
  layer.append(soft, contact);
  layer.setAttribute('clip-path', 'url(#ground-clip)');
  const softPaths: SVGPathElement[] = [];
  const contactPaths: SVGPathElement[] = [];
  /** Only touches the DOM when a value really changed (unchanged areas are not repainted). */
  const setIf = (el: Element, name: string, value: string) => {
    if (el.getAttribute(name) !== value) el.setAttribute(name, value);
  };
  const pathAt = (list: SVGPathElement[], parent: SVGGElement, i: number) => {
    if (!list[i]) {
      list[i] = document.createElementNS(SVG_NS, 'path');
      list[i].setAttribute('fill', '#1a1f2e');
      parent.appendChild(list[i]);
    }
    return list[i];
  };

  /** Register objects that cast shadows. `contact` > 0 adds a dark spot under it (feet, paws). */
  function add(objects: THREE.Object3D[], contactRadius = 0) {
    for (const root of objects) {
      const meshes: MeshSample[] = [];
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh && !m.userData.noShadow) meshes.push({ mesh: m, points: samplePoints(m.geometry) });
      });
      casters.push({ root, meshes, contact: contactRadius });
    }
  }

  const tmp = new THREE.Vector3();
  const screen = (v: THREE.Vector3, camera: THREE.Camera, w: number, h: number) => {
    v.project(camera);
    return { x: (v.x * w) / 2, y: (-v.y * h) / 2 };
  };

  /**
   * Update this frame's shadows; returns the layer to place in the world SVG after the ground.
   * `light` points from the scene toward the sun or moon.
   */
  function draw(
    camera: THREE.Camera,
    w: number,
    h: number,
    light: THREE.Vector3,
    softOpacity: number,
    contactOpacity: number,
    /** Ground outline (x, z corners) — shadows are clipped to it so they never fall onto the sky. */
    ground: [number, number][],
  ) {
    setIf(clipPath, 'd', pathOf(ground.map(([x, z]) => screen(tmp.set(x, 0, z), camera, w, h))));
    // Keep shadows a believable length when the sun is low.
    const L = light.clone();
    L.y = Math.max(L.y, 0.42 * Math.hypot(L.x, L.z) + 0.25);
    L.normalize();
    const kx = L.x / L.y;
    const kz = L.z / L.y;

    let si = 0;
    let ci = 0;
    for (const c of casters) {
      if (c.root.userData.hidden) continue;
      const pts: { x: number; y: number }[] = [];
      for (const { mesh, points } of c.meshes) {
        if (!visibleUnder(mesh, c.root)) continue;
        for (const p of points) {
          tmp.copy(p).applyMatrix4(mesh.matrixWorld);
          const y = Math.max(0, tmp.y);
          tmp.set(tmp.x - kx * y, 0.01, tmp.z - kz * y);
          pts.push(screen(tmp, camera, w, h));
        }
      }
      if (pts.length >= 3) setIf(pathAt(softPaths, soft, si++), 'd', pathOf(hull(pts)));

      if (c.contact > 0) {
        const base = c.root.getWorldPosition(new THREE.Vector3());
        const r = c.contact * c.root.scale.x;
        const ring = Array.from({ length: 10 }, (_, k) => {
          const a = (k / 10) * Math.PI * 2;
          return screen(tmp.set(base.x + Math.cos(a) * r, 0.01, base.z + Math.sin(a) * r), camera, w, h);
        });
        setIf(pathAt(contactPaths, contact, ci++), 'd', pathOf(ring));
      }
    }
    for (let i = si; i < softPaths.length; i++) setIf(softPaths[i], 'd', '');
    for (let i = ci; i < contactPaths.length; i++) setIf(contactPaths[i], 'd', '');
    setIf(soft, 'opacity', softOpacity.toFixed(2));
    setIf(contact, 'opacity', contactOpacity.toFixed(2));
    return layer;
  }

  /** Blur is the costliest part of the shadows; it is turned off when the frame rate drops. */
  function setBlur(on: boolean) {
    // (An empty filter attribute is invalid and can stop the group from being painted.)
    if (on) soft.setAttribute('filter', 'url(#shadow-soft)');
    else soft.removeAttribute('filter');
    if (on) contact.setAttribute('filter', 'url(#shadow-contact)');
    else contact.removeAttribute('filter');
  }

  return { add, draw, setBlur, defs };
}

// ---------------------------------------------------------------------------
// Colour variation
// ---------------------------------------------------------------------------

/**
 * Gives every triangle a slightly different brightness and warmth (SVGRenderer reads the
 * first vertex colour of each face). Works on all meshes under `root`.
 */
export function varyColors(root: THREE.Object3D, amount = 0.08, seed = 1) {
  let s = seed * 9301 + 49297;
  const rand = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const material = m.material as THREE.MeshLambertMaterial;
    if (!material || m.geometry.getAttribute('color')) return;
    const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    const n = g.getAttribute('position').count;
    const colors = new Float32Array(n * 3);
    for (let f = 0; f < n; f += 3) {
      const b = 1 + (rand() - 0.5) * 2 * amount;
      const warm = (rand() - 0.5) * amount * 0.5;
      for (let k = 0; k < 3; k++) colors.set([b + warm, b, b - warm], (f + k) * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    m.geometry = g;
  });
  // Materials are switched after all geometry has colours (materials may be shared between meshes).
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && m.geometry.getAttribute('color')) (m.material as THREE.Material).vertexColors = true;
  });
}
