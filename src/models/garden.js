// Low-poly isometric garden: house, fruit trees, pines, flower bed, pond with
// birds, bench, prayer mat and path. Grass top sits at y = 0.
// Returns flat "ground" meshes (drawn first) and upright "props" (depth-sorted),
// plus named stations where Ahmad stands to carry out each activity.

import * as THREE from 'three';

const mat = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra });
/** Marks a material so the seasons can recolour it ('leaf' | 'pine' | 'grass' | 'fruit'). */
const seasonal = (m, kind) => ((m.userData.season = kind), (m.userData.base = m.color.clone()), m);

function addPart(parent, geometry, material, [x, y, z], { rot = [0, 0, 0], scale = [1, 1, 1] } = {}) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.rotation.set(...rot);
  m.scale.set(...scale);
  parent.add(m);
  return m;
}

export const GARDEN_W = 14;
export const GARDEN_D = 10;

// Seeded random so the garden looks the same every time.
function rng(seed) {
  return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
}

function fruitTree(x, z, rand) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  addPart(g, new THREE.CylinderGeometry(0.12, 0.2, 1.3, 8), mat('#7a5233'), [0, 0.65, 0]);
  const leaf = seasonal(mat('#3f9a4a'), 'leaf');
  const leafLight = seasonal(mat('#58b35a'), 'leaf');
  addPart(g, new THREE.IcosahedronGeometry(0.85, 1), leaf, [0, 1.75, 0]);
  addPart(g, new THREE.IcosahedronGeometry(0.6, 1), leafLight, [0.35, 2.2, 0.25]);
  addPart(g, new THREE.IcosahedronGeometry(0.55, 1), leafLight, [-0.4, 2.05, -0.2]);
  const fruitMat = seasonal(mat('#e0483b'), 'fruit');
  for (let i = 0; i < 6; i++) {
    const a = rand() * Math.PI * 2;
    addPart(g, new THREE.IcosahedronGeometry(0.1, 0), fruitMat, [Math.cos(a) * 0.78, 1.45 + rand() * 0.7, Math.sin(a) * 0.78]);
  }
  return g;
}

function pine(x, z, s = 1) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.scale.setScalar(s);
  addPart(g, new THREE.CylinderGeometry(0.08, 0.14, 0.6, 7), mat('#6b4a2f'), [0, 0.3, 0]);
  addPart(g, new THREE.ConeGeometry(0.7, 1.2, 9), seasonal(mat('#2f7f4f'), 'pine'), [0, 1.0, 0]);
  addPart(g, new THREE.ConeGeometry(0.5, 1.0, 9), seasonal(mat('#3b915a'), 'pine'), [0, 1.6, 0]);
  return g;
}

function house(x, z, windowMat) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  addPart(g, new THREE.BoxGeometry(2.6, 1.6, 2.2), mat('#efe3cf'), [0, 0.8, 0]);
  // Roof: 4-sided pyramid
  addPart(g, new THREE.ConeGeometry(2.05, 1.1, 4), mat('#b5523b'), [0, 2.15, 0], { rot: [0, Math.PI / 4, 0], scale: [1.0, 1, 0.86] });
  // Door faces +Z (toward the viewer)
  addPart(g, new THREE.BoxGeometry(0.6, 1.0, 0.06), mat('#7a5233'), [0.4, 0.5, 1.12]);
  addPart(g, new THREE.BoxGeometry(0.55, 0.45, 0.06), windowMat, [-0.6, 0.95, 1.12]);
  addPart(g, new THREE.BoxGeometry(0.06, 0.45, 0.55), windowMat, [1.32, 0.95, 0]);
  return g;
}

/** The parents' cottage, with a shaded porch on its front (+Z) side. */
function cottage(x, z, windowMat) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  addPart(g, new THREE.BoxGeometry(1.7, 1.3, 1.4), mat('#f3e6c4'), [0, 0.65, 0]);
  addPart(g, new THREE.ConeGeometry(1.45, 0.9, 4), mat('#8b5a3c'), [0, 1.75, 0], { rot: [0, Math.PI / 4, 0], scale: [1.0, 1, 0.82] });
  addPart(g, new THREE.BoxGeometry(0.5, 0.9, 0.06), mat('#6b4a2f'), [0.4, 0.45, 0.71]);
  addPart(g, new THREE.BoxGeometry(0.42, 0.38, 0.06), windowMat, [-0.42, 0.8, 0.71]);
  addPart(g, new THREE.BoxGeometry(0.06, 0.38, 0.45), windowMat, [0.86, 0.8, 0]);
  // Porch: wooden floor, two posts and a sloping awning.
  const wood = mat('#a8774f');
  addPart(g, new THREE.BoxGeometry(1.9, 0.06, 0.9), mat('#c49a6c'), [0, 0.03, 1.15]);
  for (const px of [-0.86, 0.86]) addPart(g, new THREE.CylinderGeometry(0.05, 0.05, 1.35, 5), wood, [px, 0.68, 1.5]);
  addPart(g, new THREE.BoxGeometry(2.0, 0.06, 0.95), mat('#b5523b'), [0, 1.42, 1.1], { rot: [0.22, 0, 0] });
  return g;
}

/** A simple wooden chair whose seat faces +X before `yaw`; origin set back so it sorts behind the sitter. */
function chair(x, z, yaw) {
  const g = new THREE.Group();
  const back = 0.15;
  g.position.set(x - Math.cos(yaw) * back, 0, z + Math.sin(yaw) * back);
  g.rotation.y = yaw;
  const wood = mat('#8a5f3d');
  addPart(g, new THREE.BoxGeometry(0.5, 0.06, 0.5), mat('#b98a5c'), [back, 0.45, 0]);
  addPart(g, new THREE.BoxGeometry(0.06, 0.55, 0.5), wood, [back - 0.22, 0.75, 0]);
  for (const [lx, lz] of [[0.2, 0.2], [0.2, -0.2], [-0.2, 0.2], [-0.2, -0.2]])
    addPart(g, new THREE.BoxGeometry(0.05, 0.45, 0.05), wood, [back + lx, 0.22, lz]);
  return g;
}

function bench(x, z, yaw) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = yaw;
  const wood = mat('#a8774f');
  const leg = mat('#5d4330');
  addPart(g, new THREE.BoxGeometry(0.5, 0.07, 1.4), wood, [0, 0.45, 0]);
  addPart(g, new THREE.BoxGeometry(0.07, 0.45, 1.4), wood, [-0.25, 0.75, 0]);
  for (const zz of [-0.6, 0.6]) addPart(g, new THREE.BoxGeometry(0.4, 0.45, 0.07), leg, [0, 0.22, zz]);
  return g;
}

function bird(x, z, color) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  addPart(g, new THREE.IcosahedronGeometry(0.14, 0), mat(color), [0, 0.16, 0], { scale: [1.3, 1, 1] });
  addPart(g, new THREE.IcosahedronGeometry(0.09, 0), mat(color), [0.15, 0.28, 0]);
  addPart(g, new THREE.ConeGeometry(0.035, 0.1, 4), mat('#f2a33a'), [0.26, 0.27, 0], { rot: [0, 0, -Math.PI / 2] });
  addPart(g, new THREE.BoxGeometry(0.16, 0.03, 0.1), mat(color), [-0.18, 0.2, 0], { rot: [0, 0, 0.4] });
  return g;
}

function flowerBed(x, z, rand) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  addPart(g, new THREE.BoxGeometry(2.6, 0.16, 1.3), mat('#7a5537'), [0, 0.08, 0]);
  const colors = ['#f25c78', '#ffd34d', '#b57cf2', '#ff8a3d', '#ffffff'];
  const stem = mat('#3c8f45');
  const flowers = [];
  for (let i = 0; i < 12; i++) {
    const fx = -1.05 + (i % 6) * 0.42 + (rand() - 0.5) * 0.1;
    const fz = i < 6 ? -0.3 : 0.3;
    const f = new THREE.Group();
    f.position.set(fx, 0.16, fz);
    const h = 0.3 + rand() * 0.2;
    addPart(f, new THREE.CylinderGeometry(0.025, 0.025, h, 4), stem, [0, h / 2, 0]);
    addPart(f, new THREE.IcosahedronGeometry(0.1, 0), mat(colors[i % colors.length]), [0, h + 0.05, 0]);
    g.add(f);
    flowers.push(f);
  }
  return { group: g, flowers };
}

export function createGarden() {
  const rand = rng(7);
  const ground = [];
  const props = [];

  // --- Ground (flat, drawn first, in this order) ---
  const soil = addPart(new THREE.Group(), new THREE.BoxGeometry(GARDEN_W, 0.4, GARDEN_D), mat('#8f6446'), [0, -0.38, 0]);
  const grass = addPart(new THREE.Group(), new THREE.BoxGeometry(GARDEN_W, 0.18, GARDEN_D, 14, 1, 10), seasonal(mat('#7cc96f'), 'grass'), [0, -0.09, 0]);
  ground.push(soil, grass);

  // Stepping-stone path
  const pathGroup = new THREE.Group();
  const stone = mat('#d9d2c3');
  const pathPts = [[-4.2, -1.4], [-3.2, -0.6], [-2.1, 0.0], [-0.9, 0.4], [0.3, 0.6], [1.5, 0.5], [2.7, 0.0], [3.6, -0.9], [4.5, -0.3]];
  for (const [px, pz] of pathPts) addPart(pathGroup, new THREE.CylinderGeometry(0.32, 0.32, 0.04, 7), stone, [px, 0.02, pz]);
  ground.push(pathGroup);

  // Pond: rim and water are separate ground passes so the rim never paints over the water.
  const pondRim = addPart(new THREE.Group(), new THREE.CylinderGeometry(1.45, 1.45, 0.05, 12), mat('#c9bfae'), [4.7, 0.02, 2.7], { scale: [1, 1, 0.8] });
  const pondWater = addPart(new THREE.Group(), new THREE.CylinderGeometry(1.25, 1.25, 0.06, 12), mat('#4fa3d9'), [4.7, 0.035, 2.7], { scale: [1, 1, 0.8] });
  ground.push(pondRim, pondWater);

  // Prayer mat (faces the qibla direction used by the scene)
  const MAT_YAW = Math.PI / 4;
  // Each mat layer is its own ground pass (drawn bottom-up).
  const matLayer = (w, h, d, color, x = 0) => {
    const g = new THREE.Group();
    g.position.set(3.4, 0, -2.6);
    g.rotation.y = MAT_YAW;
    addPart(g, new THREE.BoxGeometry(w, h, d), mat(color), [x, h / 2, 0]);
    ground.push(g);
  };
  matLayer(1.7, 0.03, 0.95, '#1f6f54');
  matLayer(1.5, 0.04, 0.75, '#2f8f6a');
  matLayer(0.3, 0.05, 0.5, '#e6c35c', 0.55);

  // --- Props (upright, depth-sorted every frame) ---
  const windowMat = mat('#9cc9e6');
  props.push(house(-4.6, -3.0, windowMat));

  // Ahmad's parents live in a cottage at the end of the path.
  // Back-right corner, so it never hides the prayer mat from the camera.
  props.push(cottage(6.1, -2.0, windowMat));
  const SEAT_YAW = -Math.PI / 2 - 0.05; // facing the viewer
  const parentSeats = [
    { pos: [5.6, -0.95], yaw: SEAT_YAW, seat: 0.48 }, // mother
    { pos: [6.6, -0.95], yaw: SEAT_YAW, seat: 0.48 }, // father
  ];
  for (const st of parentSeats) props.push(chair(st.pos[0], st.pos[1], st.yaw));

  const treeA = fruitTree(-3.6, 2.2, rand);
  const treeB = fruitTree(-5.4, 0.2, rand);
  const pines = [pine(6.1, -3.9, 1.1), pine(1.2, -4.2, 0.95), pine(-6.3, 3.9, 0.9)];
  const trees = [treeA, treeB, ...pines];
  props.push(...trees);

  const bed = flowerBed(1.3, 3.0, rand);
  props.push(bed.group);

  const BENCH_YAW = -Math.PI / 4; // seat faces the viewer
  props.push(bench(-0.6, -3.1, BENCH_YAW));

  const birds = [bird(3.3, 1.5, '#4a6fd1'), bird(6.4, 4.5, '#d1734a'), bird(5.4, 4.2, '#4a6fd1')];
  birds.forEach((b, i) => (b.rotation.y = i * 2.1));
  props.push(...birds);

  // Rocks
  const rock = mat('#9a948a');
  for (const [rx, rz, s] of [[3.0, 3.8, 0.25], [6.3, 3.4, 0.3], [-1.8, -4.3, 0.28], [5.6, -4.4, 0.22]]) {
    const r = addPart(new THREE.Group(), new THREE.IcosahedronGeometry(s, 0), rock, [rx, s * 0.5, rz], { scale: [1.3, 0.8, 1] });
    props.push(r);
  }

  // --- Stations: where Ahmad stands (x, z) and what he faces ---
  const stations = {
    mat: { pos: [3.19, -2.39], yaw: MAT_YAW },
    bench: { pos: [-0.55, -3.05], yaw: BENCH_YAW, seat: 0.48 },
    treeA: { pos: [-2.7, 3.0], look: [-3.6, 2.2] },
    treeB: { pos: [-4.5, 1.1], look: [-5.4, 0.2] },
    flowers: { pos: [1.3, 4.2], look: [1.3, 3.0] },
    pond: { pos: [3.1, 3.3], look: [4.7, 2.7] },
    door: { pos: [-4.2, -1.4], look: [-4.2, -2.5] },
    parents: { pos: [4.55, -0.15], look: [6.1, -0.95] },
    lawn: { pos: [0.9, 1.3], look: [2.1, 0.1] },
  };

  return { ground, props, stations, parentSeats, birds, trees, flowerBed: bed.group, flowers: bed.flowers, windowMat };
}
