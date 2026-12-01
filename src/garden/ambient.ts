// Everything that lives in the garden on its own, around Ahmad:
// hens, sheep, a cat that follows him, butterflies, fireflies, a jumping fish,
// swaying trees (3D, rendered by SVGRenderer) and clouds, bird flocks and rain
// (2D, drawn with SVG.js in the sky / effects layers).

import * as THREE from 'three';
import type { Svg, G, Polyline, Line } from '@svgdotjs/svg.js';
import {
  createButterfly,
  createCat,
  createFirefly,
  createFish,
  createHen,
  createRipple,
  createSheep,
  type Critter,
} from '../models/creatures.js';

export interface AmbientContext {
  /** Simulation seconds this frame (scaled by game speed, 0 while paused). */
  dt: number;
  /** Real seconds this frame (for rain streaks). */
  realDt: number;
  /** 0 = night, 1 = full day. */
  daylight: number;
  /** 0 = dry, 1 = full rain. */
  rain: number;
  /** Winter: rain falls as snow, no butterflies. */
  snow?: boolean;
  ahmad: { x: number; z: number; yaw: number; hidden: boolean; activity?: string };
}

type Zone = [xMin: number, xMax: number, zMin: number, zMax: number];

const shortestAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const damp = THREE.MathUtils.damp;
const rand = (a: number, b: number) => a + Math.random() * (b - a);

// --- Wandering animals --------------------------------------------------------

interface Wanderer {
  c: Critter;
  kind: 'hen' | 'sheep';
  zone: Zone;
  speed: number;
  pos: THREE.Vector2;
  target: THREE.Vector2;
  yaw: number;
  wait: number;
  phase: number;
  gait: number;
}

function wanderer(c: Critter, kind: Wanderer['kind'], zone: Zone, speed: number): Wanderer {
  const pos = new THREE.Vector2(rand(zone[0], zone[1]), rand(zone[2], zone[3]));
  return { c, kind, zone, speed, pos, target: pos.clone(), yaw: rand(-Math.PI, Math.PI), wait: rand(0, 3), phase: rand(0, 6), gait: 0 };
}

/** Steers pos/yaw toward target; returns true while still moving. */
function walk(pos: THREE.Vector2, target: THREE.Vector2, state: { yaw: number; phase: number }, speed: number, dt: number, stride: number) {
  const dx = target.x - pos.x;
  const dz = target.y - pos.y;
  const dist = Math.hypot(dx, dz);
  if (dist < 0.05) return false;
  if (dt === 0) return true; // paused mid-walk
  const turn = shortestAngle(Math.atan2(-dz, dx) - state.yaw);
  state.yaw += turn * Math.min(1, dt * 6);
  const step = Math.min(dist, speed * Math.max(0, Math.cos(turn)) * dt);
  pos.x += (dx / dist) * step;
  pos.y += (dz / dist) * step;
  state.phase += dt * stride;
  return true;
}

function swingLegs(c: Critter, phase: number, gait: number, amount: number) {
  for (const leg of c.legs) {
    const diagonal = leg.front === leg.side > 0 ? 0 : Math.PI;
    leg.pivot.rotation.z = Math.sin(phase + diagonal) * amount * gait;
  }
}

function updateWanderer(w: Wanderer, ctx: AmbientContext, t: number) {
  const { c } = w;
  const night = ctx.daylight < 0.2;
  let moving = false;

  if (night) {
    w.wait = 1; // settle down for the night
  } else if (w.wait > 0) {
    w.wait -= ctx.dt;
    if (w.wait <= 0) w.target.set(rand(w.zone[0], w.zone[1]), rand(w.zone[2], w.zone[3]));
  } else {
    moving = walk(w.pos, w.target, w, w.speed, ctx.dt, w.kind === 'hen' ? 22 : 9);
    if (!moving) w.wait = rand(1.5, w.kind === 'hen' ? 4 : 7);
  }
  w.gait = damp(w.gait, moving ? 1 : 0, 8, ctx.dt || 0.016);
  swingLegs(c, w.phase, w.gait, w.kind === 'hen' ? 0.7 : 0.5);

  // Idle behaviour: hens peck, sheep graze. At night: body lowers, head tucks.
  const idle = !moving && !night;
  const peck = w.kind === 'hen' ? Math.max(0, Math.sin(t * 7 + w.phase)) * 0.9 : 0.75 + Math.sin(t * 2 + w.phase) * 0.1;
  c.head.rotation.z = damp(c.head.rotation.z, idle ? -peck : night ? -0.4 : 0, 10, 0.016);
  const sleepDrop = w.kind === 'hen' ? -0.12 : -0.3;
  c.body.position.y = damp(c.body.position.y, night ? sleepDrop : Math.abs(Math.sin(w.phase)) * 0.03 * w.gait, 4, 0.016);
  if (night) for (const leg of c.legs) leg.pivot.rotation.z = damp(leg.pivot.rotation.z, leg.front ? 1.3 : -1.3, 4, 0.016);
  for (const leg of c.legs) leg.pivot.visible = !(night && w.kind === 'hen');

  c.root.position.set(w.pos.x, 0, w.pos.y);
  c.root.rotation.y = w.yaw;
}

// --- The ambient system -------------------------------------------------------

export function createAmbient() {
  // Animals
  const hens = [createHen('#f4efe6'), createHen('#b5673a'), createHen('#f4efe6')].map((h) => wanderer(h, 'hen', [-2.8, 0.2, 0.9, 2.4], 0.9));
  const sheep = [createSheep(), createSheep()].map((s) => wanderer(s, 'sheep', [0.1, 1.6, -2.2, -1.0], 0.45));

  const cat = createCat();
  const catState = { pos: new THREE.Vector2(-3.5, -1.0), yaw: 0, phase: 0, gait: 0 };

  // Butterflies circle the flower bed.
  const butterflies = new THREE.Group();
  butterflies.position.set(1.3, 0, 3.0);
  const bflies = ['#ffb3d1', '#ffe066', '#9ad7ff', '#ffffff'].map((col) => {
    const b = createButterfly(col);
    b.root.scale.setScalar(1.7);
    butterflies.add(b.root);
    return b;
  });

  // Fireflies drift around trees, flowers and the pond at night.
  const fireflies = new THREE.Group();
  const anchors: [number, number][] = [[-3.6, 2.2], [-5.4, 0.2], [1.3, 3.0], [4.7, 2.7], [6.1, -3.9], [-1.0, -1.5], [2.5, -1.2], [-2.0, 3.8], [5.5, 0.5], [0, 1.8]];
  const flies = anchors.map(() => {
    const f = createFirefly();
    fireflies.add(f.root);
    return f;
  });

  // A fish that jumps out of the pond, and ripples on the water.
  const fish = createFish();
  const POND = new THREE.Vector2(4.7, 2.7);
  const ripples = [createRipple(), createRipple(), createRipple()];
  const rippleState = ripples.map(() => ({ age: 99 }));
  let nextRipple = 0;
  const jump = { next: rand(3, 7), t: -1, from: new THREE.Vector2(), dir: new THREE.Vector2() };

  const spawnRipple = (x: number, z: number) => {
    const r = ripples[nextRipple];
    rippleState[nextRipple].age = 0;
    nextRipple = (nextRipple + 1) % ripples.length;
    r.position.set(x, 0.075, z);
  };

  let clock = 0;
  let rainClock = 0;
  let rainClockAll = 0;

  // --- 2D sky: clouds, a flock of birds; effects: rain ---
  let sky: {
    clouds: { g: G; x: number; y: number; v: number; parts: ReturnType<G['ellipse']>[] }[];
    flock: { g: G; birds: Polyline[]; x: number; y: number; active: boolean; wait: number };
    rain: { lines: Line[]; drops: { x: number; y: number; len: number }[] };
    w: number;
    h: number;
  } | null = null;

  function initSky(skyDraw: Svg, fxDraw: Svg) {
    const clouds = Array.from({ length: 7 }, () => {
      const g = skyDraw.group();
      const parts = [
        g.ellipse(120, 44).center(0, 0),
        g.ellipse(70, 56).center(-28, -16),
        g.ellipse(80, 64).center(18, -22),
        g.ellipse(60, 40).center(50, -4),
      ];
      return { g, x: 0, y: 0, v: rand(10, 24), parts };
    });
    const flockG = skyDraw.group();
    const birds = Array.from({ length: 5 }, () => flockG.polyline([[-7, -3], [0, 0], [7, -3]]).fill('none').stroke({ color: '#33404d', width: 2, linecap: 'round', linejoin: 'round' }));
    const rainG = fxDraw.group();
    const lines = Array.from({ length: 110 }, () => rainG.line(0, 0, 0, 0).stroke({ color: '#dbe7f2', width: 1.4, linecap: 'round' }));
    sky = {
      clouds,
      flock: { g: flockG, birds, x: 0, y: 0, active: false, wait: 4 },
      rain: { lines, drops: lines.map(() => ({ x: 0, y: 0, len: rand(14, 24) })) },
      w: 1,
      h: 1,
    };
  }

  function resize(w: number, h: number) {
    if (!sky) return;
    sky.w = w;
    sky.h = h;
    sky.clouds.forEach((c, i) => {
      c.x = -w / 2 + ((i + Math.random() * 0.5) / sky!.clouds.length) * w;
      c.y = -h / 2 + rand(40, h * 0.3);
    });
    sky.rain.drops.forEach((d) => {
      d.x = rand(-w / 2, w / 2);
      d.y = rand(-h / 2, h / 2);
    });
  }

  function updateSky(ctx: AmbientContext) {
    if (!sky) return;
    const { w, h } = sky;
    const day = ctx.daylight;
    // Clouds: white by day, grey in rain, dark by night.
    const cloudColor = new THREE.Color('#ffffff').lerp(new THREE.Color('#8e99a6'), ctx.rain).lerp(new THREE.Color('#2a3352'), 1 - day);
    const hex = `#${cloudColor.getHexString()}`;
    sky.clouds.forEach((c, i) => {
      c.x += c.v * (1 + ctx.rain) * ctx.dt * 2;
      if (c.x > w / 2 + 120) {
        c.x = -w / 2 - 120;
        c.y = -h / 2 + rand(40, h * 0.3);
      }
      c.g.transform({ translateX: c.x, translateY: c.y, scale: 1 + (i % 3) * 0.25 + ctx.rain * 0.4 });
      c.g.opacity(0.55 + 0.35 * ctx.rain + 0.1 * day);
      c.parts.forEach((p) => p.fill(hex));
    });

    // Flock of birds crossing the sky in daytime.
    const f = sky.flock;
    if (!f.active) {
      f.wait -= ctx.dt;
      if (f.wait <= 0 && day > 0.6 && ctx.rain < 0.2) {
        f.active = true;
        f.x = w / 2 + 60;
        f.y = -h / 2 + rand(60, h * 0.25);
      }
    } else {
      f.x -= 70 * ctx.dt;
      if (f.x < -w / 2 - 120) {
        f.active = false;
        f.wait = rand(6, 14);
      }
    }
    f.g.opacity(f.active ? THREE.MathUtils.clamp((day - 0.3) / 0.4, 0, 1) : 0);
    f.birds.forEach((b, i) => {
      const flap = Math.sin(clock * 10 + i) * 4;
      const bx = f.x + Math.abs(i - 2) * 18;
      const by = f.y + Math.abs(i - 2) * 12 - (i === 2 ? 0 : 0);
      b.plot([[bx - 8, by - flap], [bx, by], [bx + 8, by - flap]]);
    });

    // Rain streaks (real time so they look like rain at any game speed).
    // In winter the same drops fall slowly and drift as snowflakes.
    const snow = !!ctx.snow;
    sky.rain.lines.forEach((l, i) => {
      const d = sky!.rain.drops[i];
      d.y += (snow ? 70 + d.len * 3 : 900) * ctx.realDt;
      d.x -= (snow ? Math.sin(rainClockAll * 1.3 + i) * 30 : 120) * ctx.realDt;
      if (d.y > h / 2) {
        d.y = -h / 2 - rand(0, 80);
        d.x = rand(-w / 2, w / 2 + 100);
      }
      if (snow) l.plot(d.x, d.y, d.x + 0.1, d.y + 0.1).stroke({ width: 2.5 + (i % 3) }).opacity(ctx.rain * 0.95);
      else l.plot(d.x, d.y, d.x - d.len * 0.13, d.y + d.len).stroke({ width: 1.4 }).opacity(ctx.rain * 0.8);
    });
    rainClockAll += ctx.realDt;
  }

  function update(ctx: AmbientContext, trees: THREE.Object3D[]) {
    const dt = ctx.dt;
    clock += dt;
    const t = clock;

    hens.forEach((h) => updateWanderer(h, ctx, t));
    sheep.forEach((s) => updateWanderer(s, ctx, t));

    // Cat: follows Ahmad, sits beside him while he is busy, sleeps by the door at night.
    const a = ctx.ahmad;
    const fx = Math.cos(a.yaw);
    const fz = -Math.sin(a.yaw);
    const spot = new THREE.Vector2();
    let catSleeps = false;
    if (a.hidden) {
      spot.set(-3.4, -0.9);
      catSleeps = true;
    } else if (a.activity === 'pray') {
      spot.set(a.x - fx * 0.3 + fz * 1.3, a.z - fz * 0.3 - fx * 1.3);
    } else {
      spot.set(a.x - fx * 0.8 + fz * 0.7, a.z - fz * 0.8 - fx * 0.7);
    }
    const catDist = catState.pos.distanceTo(spot);
    const catMoving = catDist > 0.35 && walk(catState.pos, spot, catState, Math.min(2.8, 0.8 + catDist * 1.8), dt, 16);
    if (!catMoving && !a.hidden && dt > 0) {
      const look = Math.atan2(-(a.z - catState.pos.y), a.x - catState.pos.x);
      catState.yaw += shortestAngle(look - catState.yaw) * Math.min(1, dt * 3);
    }
    catState.gait = damp(catState.gait, catMoving ? 1 : 0, 8, dt || 0.016);
    swingLegs(cat, catState.phase, catState.gait, 0.6);
    const sitting = !catMoving;
    const lying = sitting && catSleeps && catDist <= 0.4;
    cat.body.rotation.z = damp(cat.body.rotation.z, lying ? 0 : sitting ? 0.45 : 0, 6, 0.016);
    cat.body.position.y = damp(cat.body.position.y, lying ? -0.2 : sitting ? 0.02 : 0, 6, 0.016);
    cat.legs.forEach((leg) => {
      if (lying) leg.pivot.rotation.z = damp(leg.pivot.rotation.z, leg.front ? 1.4 : -1.4, 6, 0.016);
      else if (sitting && !leg.front) leg.pivot.rotation.z = damp(leg.pivot.rotation.z, 1.3, 6, 0.016);
    });
    cat.head.rotation.z = damp(cat.head.rotation.z, lying ? -0.5 : sitting ? -0.35 : 0, 6, 0.016);
    cat.tail.rotation.x = lying ? 0 : Math.sin(t * (sitting ? 2.5 : 6)) * 0.45;
    cat.root.position.set(catState.pos.x, 0, catState.pos.y);
    cat.root.rotation.y = catState.yaw;

    // Butterflies: daytime only, not in the rain.
    butterflies.userData.hidden = ctx.daylight < 0.45 || ctx.rain > 0.3 || !!ctx.snow;
    bflies.forEach((b, i) => {
      const k = t * (0.55 + i * 0.12) + i * 1.7;
      const x = Math.sin(k) * 1.3;
      const z = Math.sin(k * 1.6 + i) * 0.7;
      const y = 0.75 + Math.sin(k * 3.1) * 0.25 + i * 0.08;
      const vx = Math.cos(k) * 1.3;
      const vz = Math.cos(k * 1.6 + i) * 1.12;
      b.root.position.set(x, y, z);
      b.root.rotation.y = Math.atan2(-vz, vx);
      const flap = 0.15 + Math.abs(Math.sin(clock * 22 + i)) * 1.1;
      b.wings.forEach((wg) => (wg.pivot.rotation.x = wg.side * flap));
    });

    // Fireflies: night only, drifting and blinking.
    fireflies.userData.hidden = ctx.daylight > 0.3;
    flies.forEach((f, i) => {
      const [ax, az] = anchors[i];
      f.root.position.set(ax + Math.sin(t * 0.5 + i) * 0.9, 0.6 + Math.sin(t * 1.1 + i * 2) * 0.35, az + Math.cos(t * 0.4 + i * 3) * 0.8);
      f.glow.scale.setScalar(0.35 + Math.max(0, Math.sin(t * 2.6 + i * 1.7)) * 0.9);
    });

    // Fish: occasionally leaps out of the pond and splashes back in.
    if (jump.t < 0) {
      jump.next -= dt;
      if (jump.next <= 0) {
        const ang = rand(0, Math.PI * 2);
        jump.from.set(POND.x + Math.cos(ang) * 0.4, POND.y + Math.sin(ang) * 0.3);
        jump.dir.set(Math.cos(ang + Math.PI / 2), Math.sin(ang + Math.PI / 2));
        jump.t = 0;
        spawnRipple(jump.from.x, jump.from.y);
      }
    } else {
      jump.t += dt / 0.9;
      const u = Math.min(jump.t, 1);
      fish.root.position.set(jump.from.x + jump.dir.x * u * 0.7, 0.05 + Math.sin(Math.PI * u) * 0.55, jump.from.y + jump.dir.y * u * 0.7);
      fish.root.rotation.y = Math.atan2(-jump.dir.y, jump.dir.x);
      fish.root.rotation.z = 0.9 * (1 - 2 * u);
      if (jump.t >= 1) {
        jump.t = -1;
        jump.next = rand(4, 10);
        spawnRipple(fish.root.position.x, fish.root.position.z);
      }
    }
    fish.root.userData.hidden = jump.t < 0;

    // Rain also drops ripples on the pond.
    if (ctx.rain > 0.3 && !ctx.snow) {
      rainClock += ctx.realDt;
      if (rainClock > 0.25) {
        rainClock = 0;
        const ang = rand(0, Math.PI * 2);
        const r = rand(0, 0.9);
        spawnRipple(POND.x + Math.cos(ang) * r, POND.y + Math.sin(ang) * r * 0.8);
      }
    }
    ripples.forEach((r, i) => {
      const st = rippleState[i];
      st.age += Math.max(dt, ctx.realDt * (ctx.rain > 0.3 ? 1 : 0));
      const life = st.age / 1.4;
      r.userData.hidden = life >= 1;
      r.scale.setScalar(1 + life * 2.6);
      (r.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - life);
    });

    // Trees sway in the wind (more in the rain).
    trees.forEach((tr, i) => {
      const gust = 0.02 * (1 + ctx.rain * 2.5);
      tr.rotation.z = Math.sin(t * 1.1 + i * 1.3) * gust;
      tr.rotation.x = Math.sin(t * 0.8 + i * 2.1) * gust * 0.6;
    });

    updateSky(ctx);
  }

  return {
    /** Upright objects, depth-sorted with the rest of the garden. */
    props: [...hens.map((h) => h.c.root), ...sheep.map((s) => s.c.root), cat.root, butterflies, fireflies, fish.root] as THREE.Object3D[],
    /** Flat objects drawn with the ground (after the pond water). */
    ground: ripples as THREE.Object3D[],
    /** Animals that cast shadows (each butterfly on its own). */
    shadowCasters: [...hens.map((h) => h.c.root), ...sheep.map((s) => s.c.root), cat.root, ...butterflies.children] as THREE.Object3D[],
    fireflies: fireflies.children as THREE.Object3D[],
    /** Animals that can be tapped for the info card. */
    creatures: { cat: cat.root, hens: hens.map((h) => h.c.root), sheep: sheep.map((s) => s.c.root) },
    initSky,
    resize,
    update,
  };
}

export type Ambient = ReturnType<typeof createAmbient>;

/** Deterministic weather: some afternoons bring rain. Returns 0..1. */
export function rainAt(dayIndex: number, hour: number) {
  const n = Math.sin(dayIndex * 127.1 + 311.7) * 43758.5453;
  const rainyDay = dayIndex > 0 && n - Math.floor(n) < 0.3;
  if (!rainyDay) return 0;
  const ramp = (a: number, b: number, x: number) => THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);
  return ramp(13, 13.6, hour) * (1 - ramp(16, 16.6, hour));
}
