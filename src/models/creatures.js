// Low-poly creatures for the garden. Each faces +X and stands on y = 0.
// Every factory returns { root, ...joints } so the ambient system can animate it.

import * as THREE from 'three';

const lambert = (color) => new THREE.MeshLambertMaterial({ color, flatShading: true });
const basic = (color, extra = {}) => new THREE.MeshBasicMaterial({ color, ...extra });

function addPart(parent, geometry, material, [x, y, z], { rot = [0, 0, 0], scale = [1, 1, 1] } = {}) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.rotation.set(...rot);
  m.scale.set(...scale);
  parent.add(m);
  return m;
}

/** Four legs hanging from hip pivots: returns [{ pivot, front, side }]. */
function addLegs(parent, { hipY, length, radius, spreadX, spreadZ, material }) {
  const geo = new THREE.CylinderGeometry(radius, radius * 0.85, length, 5);
  const legs = [];
  for (const [x, z] of [[spreadX, spreadZ], [spreadX, -spreadZ], [-spreadX, spreadZ], [-spreadX, -spreadZ]]) {
    const pivot = new THREE.Group();
    pivot.position.set(x, hipY, z);
    parent.add(pivot);
    addPart(pivot, geo, material, [0, -length / 2, 0]);
    legs.push({ pivot, front: x > 0, side: z > 0 ? 1 : -1 });
  }
  return legs;
}

export function createHen(color = '#f4efe6') {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const feathers = lambert(color);
  addPart(body, new THREE.IcosahedronGeometry(0.17, 1), feathers, [0, 0.26, 0], { scale: [1.3, 1, 1] });
  addPart(body, new THREE.ConeGeometry(0.09, 0.2, 4), feathers, [-0.22, 0.36, 0], { rot: [0, 0, 0.9] });
  const head = new THREE.Group();
  head.position.set(0.17, 0.36, 0);
  body.add(head);
  addPart(head, new THREE.IcosahedronGeometry(0.08, 0), feathers, [0.03, 0.06, 0]);
  addPart(head, new THREE.BoxGeometry(0.08, 0.06, 0.025), lambert('#e2483b'), [0.03, 0.14, 0]);
  addPart(head, new THREE.ConeGeometry(0.03, 0.08, 4), lambert('#f2a33a'), [0.12, 0.05, 0], { rot: [0, 0, -Math.PI / 2] });
  const legs = [];
  for (const z of [0.05, -0.05]) {
    const pivot = new THREE.Group();
    pivot.position.set(0, 0.17, z);
    root.add(pivot);
    addPart(pivot, new THREE.CylinderGeometry(0.015, 0.015, 0.17, 4), lambert('#f2a33a'), [0, -0.085, 0]);
    legs.push({ pivot, front: z > 0, side: z > 0 ? 1 : -1 });
  }
  return { root, body, head, legs };
}

export function createSheep() {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const wool = lambert('#f3f1ea');
  const dark = lambert('#3d3a38');
  addPart(body, new THREE.IcosahedronGeometry(0.36, 1), wool, [0, 0.62, 0], { scale: [1.35, 0.95, 1] });
  addPart(body, new THREE.IcosahedronGeometry(0.2, 1), wool, [-0.42, 0.7, 0]);
  const head = new THREE.Group();
  head.position.set(0.45, 0.72, 0);
  body.add(head);
  addPart(head, new THREE.BoxGeometry(0.26, 0.2, 0.18), dark, [0.1, 0, 0]);
  addPart(head, new THREE.IcosahedronGeometry(0.12, 1), wool, [0.0, 0.1, 0]);
  for (const z of [0.11, -0.11]) addPart(head, new THREE.BoxGeometry(0.06, 0.04, 0.12), dark, [0.02, 0.02, z * 1.2]);
  const legs = addLegs(root, { hipY: 0.42, length: 0.42, radius: 0.05, spreadX: 0.26, spreadZ: 0.15, material: dark });
  return { root, body, head, legs };
}

export function createCat(color = '#e39b4f') {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const fur = lambert(color);
  const dark = lambert('#a8652c');
  addPart(body, new THREE.CapsuleGeometry(0.13, 0.36, 2, 6), fur, [0, 0.33, 0], { rot: [0, 0, Math.PI / 2] });
  addPart(body, new THREE.BoxGeometry(0.2, 0.04, 0.2), dark, [-0.05, 0.46, 0]); // stripe
  const head = new THREE.Group();
  head.position.set(0.3, 0.45, 0);
  body.add(head);
  addPart(head, new THREE.IcosahedronGeometry(0.13, 1), fur, [0, 0, 0]);
  for (const z of [0.07, -0.07]) {
    addPart(head, new THREE.ConeGeometry(0.045, 0.1, 4), fur, [-0.01, 0.13, z]);
    addPart(head, new THREE.BoxGeometry(0.02, 0.03, 0.03), lambert('#2a6b3a'), [0.12, 0.03, z * 0.8]);
  }
  addPart(head, new THREE.BoxGeometry(0.03, 0.025, 0.04), lambert('#e07a8a'), [0.13, -0.02, 0]);
  const tail = new THREE.Group();
  tail.position.set(-0.3, 0.38, 0);
  body.add(tail);
  addPart(tail, new THREE.CylinderGeometry(0.03, 0.04, 0.38, 5), fur, [-0.08, 0.17, 0], { rot: [0, 0, 0.45] });
  const legs = addLegs(root, { hipY: 0.26, length: 0.26, radius: 0.04, spreadX: 0.17, spreadZ: 0.07, material: fur });
  return { root, body, head, tail, legs };
}

export function createButterfly(color) {
  const root = new THREE.Group();
  const wingMat = basic(color, { side: THREE.DoubleSide });
  addPart(root, new THREE.BoxGeometry(0.12, 0.02, 0.02), basic('#2a2420'), [0, 0, 0]);
  const wings = [];
  for (const side of [1, -1]) {
    const pivot = new THREE.Group();
    root.add(pivot);
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.lineTo(0.08, 0.16 * side);
    shape.lineTo(-0.05, 0.13 * side);
    shape.lineTo(-0.07, 0.02 * side);
    const wing = addPart(pivot, new THREE.ShapeGeometry(shape), wingMat, [0, 0, 0], { rot: [Math.PI / 2, 0, 0] });
    wing.userData.side = side;
    wings.push({ pivot, side });
  }
  return { root, wings };
}

export function createFirefly() {
  const root = new THREE.Group();
  const glow = addPart(root, new THREE.OctahedronGeometry(0.06, 0), basic('#fff27a'), [0, 0, 0]);
  return { root, glow };
}

export function createFish() {
  const root = new THREE.Group();
  const scales = lambert('#f28c38');
  addPart(root, new THREE.IcosahedronGeometry(0.1, 0), scales, [0, 0, 0], { scale: [1.8, 0.8, 0.6] });
  addPart(root, new THREE.ConeGeometry(0.07, 0.12, 4), scales, [-0.2, 0, 0], { rot: [0, 0, Math.PI / 2] });
  return { root };
}

export function createRipple() {
  const mesh = new THREE.Mesh(new THREE.RingGeometry(0.12, 0.17, 14), basic('#d6eefa', { transparent: true, opacity: 0.9 }));
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
}
