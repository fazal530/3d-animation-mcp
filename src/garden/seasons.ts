// Seasons: each game day is one season (spring → summer → autumn → winter), changing
// overnight. Leaves, pines, grass and fruit are recoloured; winter rain falls as snow.

import * as THREE from 'three';

export const SEASONS = [
  { name: 'Spring', icon: '🌸' },
  { name: 'Summer', icon: '☀' },
  { name: 'Autumn', icon: '🍂' },
  { name: 'Winter', icon: '❄' },
] as const;

/** Colour of each kind of material in each season (index matches SEASONS). */
const PALETTE: Record<string, (string | null)[]> = {
  // null = keep the material's own colour
  leaf: ['#6cc163', null, '#d9822b', '#e4ebef'],
  pine: [null, null, '#3f7f52', '#c9d8d6'],
  grass: ['#86d277', null, '#b5b867', '#e8eef2'],
  fruit: ['#f7a8c4', null, '#e0483b', null],
};
/** Fruit and blossom are hidden in winter. */
const FRUIT_VISIBLE = [1, 1, 1, 0];

/** Continuous season position: integer part = season index, fraction = blend into the next. */
export function seasonAt(dayIndex: number, hour: number) {
  // The change happens between midnight and 04:00, while Ahmad sleeps.
  const blend = THREE.MathUtils.smoothstep(hour, 0, 4);
  return dayIndex - 1 + blend;
}

export const seasonIndex = (pos: number) => ((Math.round(pos) % 4) + 4) % 4;

export function createSeasons(root: THREE.Object3D[]) {
  const mats = new Map<THREE.MeshLambertMaterial, THREE.Mesh[]>();
  for (const r of root)
    r.traverse((o) => {
      const m = o as THREE.Mesh;
      const mat = m.isMesh ? (m.material as THREE.MeshLambertMaterial) : null;
      if (!mat?.userData?.season) return;
      if (!mats.has(mat)) mats.set(mat, []);
      mats.get(mat)!.push(m);
    });

  const colorFor = (mat: THREE.MeshLambertMaterial, i: number) => {
    const hex = PALETTE[mat.userData.season as string]?.[i];
    return hex ? new THREE.Color(hex) : (mat.userData.base as THREE.Color);
  };

  let lastKey = '';
  /** Applies the season; returns a short key that changes whenever the colours do. */
  function update(pos: number) {
    const a = ((Math.floor(pos) % 4) + 4) % 4;
    const b = (a + 1) % 4;
    const f = pos - Math.floor(pos);
    const key = `${a}:${f.toFixed(2)}`;
    if (key === lastKey) return key;
    lastKey = key;
    for (const [mat, meshes] of mats) {
      mat.color.copy(colorFor(mat, a)).lerp(colorFor(mat, b), f);
      if (mat.userData.season === 'fruit') {
        const show = THREE.MathUtils.lerp(FRUIT_VISIBLE[a], FRUIT_VISIBLE[b], f) > 0.5;
        meshes.forEach((m) => (m.visible = show));
      }
    }
    return key;
  }

  return { update };
}
