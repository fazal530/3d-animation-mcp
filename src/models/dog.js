// Low-poly dog + isometric grass tile, built from Three.js primitives.
// Plain JS so both the browser app (Vite) and the Node SVG scripts can import it.
// The dog faces +X and stands on y = 0.

import * as THREE from 'three';

const mat = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra });

export const DOG_COLORS = {
  fur: '#d9a066',
  furDark: '#8b5a2b',
  furLight: '#f3d9b1',
  black: '#1d1d22',
  white: '#ffffff',
  collar: '#e2483b',
  tag: '#f5c542',
  tongue: '#ef7a8a',
  grass: '#7cc96f',
  soil: '#a0714f',
};

function addPart(parent, geometry, material, [x, y, z], { rot = [0, 0, 0], scale = [1, 1, 1] } = {}) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.rotation.set(...rot);
  m.scale.set(...scale);
  parent.add(m);
  return m;
}

/**
 * @returns {{
 *   root: THREE.Group,
 *   head: THREE.Group,
 *   tail: THREE.Group,
 *   legs: { pivot: THREE.Group, front: boolean, side: 1 | -1 }[],
 * }}
 */
export function createDog(colors = DOG_COLORS) {
  const FUR = mat(colors.fur);
  const FUR_DARK = mat(colors.furDark);
  const FUR_LIGHT = mat(colors.furLight);
  const BLACK = mat(colors.black);
  const WHITE = mat(colors.white);

  const root = new THREE.Group();
  root.name = 'dog';

  // Body + chest
  addPart(root, new THREE.CapsuleGeometry(0.5, 1.1, 2, 7), FUR, [0, 1.35, 0], { rot: [0, 0, Math.PI / 2], scale: [1, 1, 0.85] });
  addPart(root, new THREE.IcosahedronGeometry(0.5, 0), FUR_LIGHT, [0.62, 1.25, 0], { scale: [0.75, 0.9, 0.8] });

  // Legs hang from hip pivots so they can swing.
  const HIP_Y = 1.02;
  const legGeo = new THREE.CylinderGeometry(0.15, 0.13, 0.95, 6);
  const pawGeo = new THREE.BoxGeometry(0.3, 0.14, 0.26);
  const legs = [];
  for (const [x, z] of [[0.62, 0.24], [0.62, -0.24], [-0.62, 0.24], [-0.62, -0.24]]) {
    const pivot = new THREE.Group();
    pivot.position.set(x, HIP_Y, z);
    root.add(pivot);
    addPart(pivot, legGeo, FUR, [0, 0.55 - HIP_Y, 0]);
    addPart(pivot, pawGeo, FUR_LIGHT, [0.05, 0.07 - HIP_Y, 0]);
    legs.push({ pivot, front: x > 0, side: z > 0 ? 1 : -1 });
  }

  // Neck
  addPart(root, new THREE.CylinderGeometry(0.26, 0.33, 0.6, 7), FUR, [0.85, 1.75, 0], { rot: [0, 0, -0.55] });

  // Head
  const head = new THREE.Group();
  head.position.set(1.15, 2.15, 0);
  head.rotation.z = -0.08;
  root.add(head);
  addPart(head, new THREE.IcosahedronGeometry(0.46, 1), FUR, [0, 0, 0], { scale: [1.05, 0.95, 0.9] });
  addPart(head, new THREE.BoxGeometry(0.48, 0.3, 0.36), FUR_LIGHT, [0.42, -0.14, 0]);
  addPart(head, new THREE.BoxGeometry(0.14, 0.12, 0.18), BLACK, [0.68, -0.04, 0]);
  addPart(head, new THREE.BoxGeometry(0.06, 0.18, 0.1), mat(colors.tongue), [0.5, -0.33, 0.04], { rot: [0, 0, 0.2] });
  for (const z of [0.2, -0.2]) {
    addPart(head, new THREE.BoxGeometry(0.1, 0.13, 0.08), WHITE, [0.34, 0.12, z]);
    addPart(head, new THREE.BoxGeometry(0.06, 0.09, 0.06), BLACK, [0.38, 0.11, z * 1.12]);
    addPart(head, new THREE.BoxGeometry(0.14, 0.04, 0.1), FUR_DARK, [0.32, 0.25, z], { rot: [0, 0, 0.25] });
  }
  const earGeo = new THREE.BoxGeometry(0.3, 0.5, 0.1);
  addPart(head, earGeo, FUR_DARK, [-0.05, -0.08, 0.45], { rot: [0.25, 0, -0.15] });
  addPart(head, earGeo, FUR_DARK, [-0.05, -0.08, -0.45], { rot: [-0.25, 0, -0.15] });

  // Collar + tag
  addPart(root, new THREE.TorusGeometry(0.31, 0.08, 4, 10), mat(colors.collar), [0.9, 1.78, 0], { rot: [0, Math.PI / 2, -0.55] });
  addPart(root, new THREE.CylinderGeometry(0.08, 0.08, 0.03, 6), mat(colors.tag), [1.12, 1.55, 0], { rot: [0, 0, Math.PI / 2 - 0.4] });

  // Tail pivots at its base so it can wag.
  const tail = new THREE.Group();
  tail.position.set(-0.88, 1.45, 0);
  root.add(tail);
  addPart(tail, new THREE.ConeGeometry(0.1, 0.75, 5), FUR, [-0.27, 0.3, 0], { rot: [0, 0, 0.75] });
  addPart(tail, new THREE.ConeGeometry(0.06, 0.2, 5), FUR_DARK, [-0.5, 0.55, 0], { rot: [0, 0, 0.75] });

  return { root, head, tail, legs };
}

/** Isometric grass tile whose grass top sits at y = 0. */
export function createTile(width = 3.4, depth = 2.2, colors = DOG_COLORS) {
  const root = new THREE.Group();
  const soil = addPart(root, new THREE.BoxGeometry(width, 0.32, depth), mat(colors.soil), [0, -0.34, 0]);
  const grass = addPart(root, new THREE.BoxGeometry(width, 0.18, depth), mat(colors.grass), [0, -0.09, 0]);
  return { root, soil, grass };
}
