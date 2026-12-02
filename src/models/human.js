// Low-poly human ("Ahmad") with a simple joint rig: hips, knees, torso, shoulders.
// Faces +X. Feet rest on y = 0 when standing. Plain JS so Node scripts can import it too.

import * as THREE from 'three';

const mat = (color) => new THREE.MeshLambertMaterial({ color, flatShading: true });

function addPart(parent, geometry, material, [x, y, z], { rot = [0, 0, 0], scale = [1, 1, 1] } = {}) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.rotation.set(...rot);
  m.scale.set(...scale);
  parent.add(m);
  return m;
}

export const HUMAN_COLORS = {
  skin: '#c68a5e',
  tunic: '#f1ede2',
  trousers: '#55657a',
  shoes: '#3b2f2a',
  cap: '#ffffff',
  beard: '#3a2a20',
  eyes: '#1d1d22',
  book: '#2f7d5b',
  fruit: '#e0483b',
  can: '#5aa9e6',
};

export const HIP_HEIGHT = 0.92;
const THIGH = 0.46;
const SHIN = 0.44;

/**
 * @returns rig with joints you can rotate:
 *  hips.rotation.z (−θ bends forward), legs[i].hip/knee.rotation.z,
 *  arms[i].rotation.z (+θ raises forward), head.rotation.y,
 *  props: book / fruit / can (toggle .visible), beardMaterial (age colour).
 */
export function createHuman(colors = HUMAN_COLORS, { style = 'man' } = {}) {
  const woman = style === 'woman'; // headscarf + long dress
  const bearded = style === 'man'; // 'boy' has a cap but no beard
  const SKIN = mat(colors.skin);
  const TUNIC = mat(colors.tunic);
  const TROUSERS = mat(colors.trousers);
  const SHOES = mat(colors.shoes);
  const beardMaterial = mat(colors.beard);

  const root = new THREE.Group();
  root.name = colors.name ?? 'human';

  // Pelvis sits at hip height; everything hangs from it.
  const pelvis = new THREE.Group();
  pelvis.position.y = HIP_HEIGHT;
  root.add(pelvis);

  // Legs: hip → thigh → knee → shin → foot
  const legs = [];
  for (const side of [1, -1]) {
    const hip = new THREE.Group();
    hip.position.z = 0.12 * side;
    pelvis.add(hip);
    addPart(hip, new THREE.CylinderGeometry(0.12, 0.1, THIGH, 6, 1, true), TROUSERS, [0, -THIGH / 2, 0]);
    const knee = new THREE.Group();
    knee.position.y = -THIGH;
    hip.add(knee);
    addPart(knee, new THREE.CylinderGeometry(0.1, 0.085, SHIN, 6, 1, true), TROUSERS, [0, -SHIN / 2, 0]);
    addPart(knee, new THREE.BoxGeometry(0.26, 0.07, 0.13), SHOES, [0.06, -SHIN - 0.0, 0]);
    legs.push({ hip, knee, side });
  }

  // Long dress for women: hangs from the pelvis; scale.y follows the pelvis height (see fitDress).
  let skirt = null;
  if (woman) {
    skirt = new THREE.Group();
    pelvis.add(skirt);
    addPart(skirt, new THREE.CylinderGeometry(0.3, 0.42, 0.78, 8, 1, true), TUNIC, [0, -0.39, 0], { scale: [0.85, 1, 1] });
  }

  // Torso pivots at the pelvis so he can bow and prostrate.
  const torso = new THREE.Group();
  pelvis.add(torso);
  addPart(torso, new THREE.CylinderGeometry(0.24, 0.29, 0.74, 7), TUNIC, [0, 0.33, 0], { scale: [0.8, 1, 1] });
  // Tunic hem (covers the top of the thighs)
  addPart(torso, new THREE.CylinderGeometry(0.29, 0.3, 0.2, 7), TUNIC, [0, -0.08, 0], { scale: [0.8, 1, 1] });

  // Arms hang from shoulder pivots.
  const arms = [];
  const hands = [];
  for (const side of [1, -1]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(0, 0.64, 0.3 * side);
    torso.add(shoulder);
    addPart(shoulder, new THREE.CylinderGeometry(0.085, 0.075, 0.6, 6, 1, true), TUNIC, [0, -0.3, 0]);
    const hand = new THREE.Group();
    hand.position.y = -0.64;
    shoulder.add(hand);
    addPart(hand, new THREE.IcosahedronGeometry(0.075, 0), SKIN, [0, 0, 0]);
    arms.push(shoulder);
    hands.push(hand);
  }

  // Head
  const head = new THREE.Group();
  head.position.y = 0.76;
  torso.add(head);
  addPart(head, new THREE.CylinderGeometry(0.08, 0.09, 0.12, 6, 1, true), SKIN, [0, 0.02, 0]);
  addPart(head, new THREE.IcosahedronGeometry(0.2, 1), SKIN, [0, 0.2, 0], { scale: [1, 1.08, 0.92] });
  if (woman) {
    // Headscarf: a shell around the back and sides of the head that frames the face, plus a drape over the shoulders.
    const scarf = new THREE.MeshLambertMaterial({ color: colors.cap, flatShading: true, side: THREE.DoubleSide });
    addPart(head, new THREE.SphereGeometry(0.245, 8, 5, -Math.PI / 2 - 0.45, Math.PI + 0.9), scarf, [-0.02, 0.21, 0], { scale: [1, 1.1, 1] });
    addPart(head, new THREE.CylinderGeometry(0.19, 0.32, 0.24, 8, 1, true), scarf, [-0.04, -0.06, 0], { scale: [0.85, 1, 1] });
  } else {
    addPart(head, new THREE.CylinderGeometry(0.175, 0.19, 0.11, 8), mat(colors.cap), [-0.01, 0.35, 0]); // kufi cap
    if (bearded) {
      addPart(head, new THREE.BoxGeometry(0.17, 0.16, 0.3), beardMaterial, [0.08, 0.07, 0]); // beard
      addPart(head, new THREE.BoxGeometry(0.06, 0.035, 0.24), beardMaterial, [0.17, 0.13, 0]); // moustache
    }
  }
  const eyeMat = mat(colors.eyes);
  const eyes = [0.075, -0.075].map((z) => addPart(head, new THREE.BoxGeometry(0.03, 0.04, 0.04), eyeMat, [0.19, 0.23, z]));
  addPart(head, new THREE.BoxGeometry(0.05, 0.07, 0.05), SKIN, [0.2, 0.18, 0]); // nose

  // Props held while acting (hidden by default)
  const book = addPart(torso, new THREE.BoxGeometry(0.06, 0.3, 0.4), mat(colors.book), [0.38, 0.42, 0], { rot: [0, 0, -0.5] });
  const fruit = addPart(hands[0], new THREE.IcosahedronGeometry(0.09, 0), mat(colors.fruit), [0.06, -0.06, 0]);
  const can = addPart(hands[0], new THREE.BoxGeometry(0.22, 0.18, 0.14), mat(colors.can), [0.12, -0.08, 0]);
  // Broom: handle along the arm, bristles reaching the ground in front.
  const broom = new THREE.Group();
  hands[0].add(broom);
  addPart(broom, new THREE.CylinderGeometry(0.025, 0.025, 0.9, 5), mat('#a8774f'), [0.1, -0.3, 0], { rot: [0, 0, 0.35] });
  addPart(broom, new THREE.BoxGeometry(0.12, 0.2, 0.3), mat('#d9b45a'), [0.26, -0.78, 0], { rot: [0, 0, 0.35] });
  book.visible = fruit.visible = can.visible = broom.visible = false;

  return { root, pelvis, torso, head, legs, arms, hands, props: { book, fruit, can, broom }, beardMaterial, skirt, eyes };
}

/** Keeps a dress from poking through the ground when the pelvis drops (sitting, prostrating). */
export function fitDress(rig) {
  if (rig.skirt) rig.skirt.scale.y = THREE.MathUtils.clamp(rig.pelvis.position.y / HIP_HEIGHT, 0.2, 1);
}

/** Blends the beard from its base colour to white as `t` goes 0 → 1. */
export function setAge(rig, t, colors = HUMAN_COLORS) {
  rig.beardMaterial.color.set(colors.beard ?? HUMAN_COLORS.beard).lerp(new THREE.Color('#e9e6e0'), THREE.MathUtils.clamp(t, 0, 1));
}

export const LEG_LENGTH = THIGH + SHIN;
