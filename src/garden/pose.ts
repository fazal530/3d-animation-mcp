import * as THREE from 'three';
import { fitDress, HIP_HEIGHT, type HumanRig } from '../models/human.js';

/** Target joint angles for a human rig; applyPose damps the rig toward them every frame. */
export interface Pose {
  pelvisY: number;
  torso: number;
  hip: number[];
  knee: number[];
  arm: number[];
  head: number;
  headYaw: number;
}

export const standing = (torso = 0): Pose => ({ pelvisY: HIP_HEIGHT, torso, hip: [0, 0], knee: [0, 0], arm: [0, 0], head: 0, headYaw: 0 });

/** Sitting on a chair or bench (seat height ≈ 0.48). */
export const SEATED = { pelvisY: 0.48 + 0.12, hip: [Math.PI / 2, Math.PI / 2], knee: [-Math.PI / 2, -Math.PI / 2] };

/** Sitting on the ground, kneeling back on the heels. */
export const SIT_GROUND = { pelvisY: 0.3, hip: [Math.PI / 2, Math.PI / 2], knee: [-Math.PI, -Math.PI] };

/** Two rak'ah: standing, ruku, standing, sujood, jalsa, sujood. */
export function prayerPose(pose: Pose, progress: number) {
  const r = (progress * 2) % 1;
  if (r < 0.3) pose.arm = [0.55, 0.55];
  else if (r < 0.45) Object.assign(pose, { torso: -1.45, arm: [1.25, 1.25] });
  else if (r < 0.55) pose.arm = [0.1, 0.1];
  else if (r < 0.7 || (r >= 0.8 && r < 0.95)) Object.assign(pose, { pelvisY: 0.5, knee: [-Math.PI / 2, -Math.PI / 2], torso: -1.95, arm: [1.85, 1.85], head: 0.3 }); // sujood: hands beside the head
  else if (r < 0.8) Object.assign(pose, { ...SIT_GROUND, torso: 0, arm: [0.75, 0.75] });
}

/** Swings legs and arms for walking; `gait` 0..1 blends it in. */
export function addGait(pose: Pose, phase: number, gait: number) {
  if (gait <= 0.01) return;
  for (const i of [0, 1]) {
    const ph = phase + (i === 0 ? 0 : Math.PI);
    pose.hip[i] += Math.sin(ph) * 0.55 * gait;
    pose.knee[i] += -Math.max(0, Math.sin(ph + 1.2)) * 0.7 * gait;
    pose.arm[i] += -Math.sin(ph) * 0.45 * gait;
  }
  pose.pelvisY -= Math.abs(Math.cos(phase)) * 0.04 * gait;
}

export function applyPose(rig: HumanRig, pose: Pose, dt: number) {
  const damp = (from: number, to: number) => THREE.MathUtils.damp(from, to, 10, dt);
  rig.pelvis.position.y = damp(rig.pelvis.position.y, pose.pelvisY);
  rig.torso.rotation.z = damp(rig.torso.rotation.z, pose.torso);
  rig.legs.forEach((l, i) => {
    l.hip.rotation.z = damp(l.hip.rotation.z, pose.hip[i]);
    l.knee.rotation.z = damp(l.knee.rotation.z, pose.knee[i]);
  });
  rig.arms.forEach((a, i) => (a.rotation.z = damp(a.rotation.z, pose.arm[i])));
  rig.head.rotation.z = damp(rig.head.rotation.z, pose.head);
  rig.head.rotation.y = damp(rig.head.rotation.y, pose.headYaw);
  fitDress(rig);

  // Small signs of life: breathing, blinking, a dress that swings with the stride.
  const t = performance.now() / 1000;
  const seed = rig.root.id * 1.37;
  rig.torso.scale.set(1 + Math.sin(t * 1.7 + seed) * 0.02, 1 + Math.sin(t * 1.7 + seed) * 0.01, 1);
  const blink = (t + seed) % 4.3 < 0.13;
  for (const e of rig.eyes) e.scale.y = blink ? 0.15 : 1;
  if (rig.skirt) rig.skirt.rotation.z = (rig.legs[0].hip.rotation.z - rig.legs[1].hip.rotation.z) * 0.12 * (rig.pelvis.position.y > 0.8 ? 1 : 0);
}
