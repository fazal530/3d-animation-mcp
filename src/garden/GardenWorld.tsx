import { useEffect, useMemo, useRef, useState, type MutableRefObject, type RefObject } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { SVGRenderer } from 'three/addons/renderers/SVGRenderer.js';
import { SVG, type Svg, type Circle, type G } from '@svgdotjs/svg.js';
import gsap from 'gsap';
import { createGarden, GARDEN_W, GARDEN_D, type Station } from '../models/garden.js';
import { createHuman, setAge, HUMAN_COLORS, type HumanRig } from '../models/human.js';
import { addGait, applyPose, prayerPose, SEATED, standing, type Pose } from './pose';
import { createFamily, familySummary } from './family';
import { createShadows, varyColors } from './realism';
import { createSpace } from './space';
import { createSeasons, seasonAt, seasonIndex, SEASONS } from './seasons';
import { createSound } from './sound';

/** Shared zoom state: 0 = in the garden, 0.5 = Earth & Moon, 1 = the whole solar system. */
export interface ZoomState {
  z: number;
  target: number;
  azimuth: number;
}
import { createAmbient, rainAt } from './ambient';
import {
  COMMANDS,
  DAY_PLAN,
  FATHER_AGE_GAP,
  JUDGEMENT_AGE,
  MOTHER_AGE_GAP,
  SECONDS_PER_HOUR,
  SLEEP_SPEEDUP,
  WALK_TIME_FACTOR,
  START_AGE,
  WAKE_HOUR,
  VISIT_LINES,
  YEARS_PER_DAY,
  type CommandId,
  type Task,
} from './life';

// ---------------------------------------------------------------------------
// Simulation state (plain object, mutated every frame — never React state)
// ---------------------------------------------------------------------------

type Mode = 'idle' | 'walking' | 'doing' | 'sleeping' | 'judgement';
type Speaker = string; // 'ahmad' | 'father' | 'mother' | 'wife' | 'son' | 'daughter'
type SimEvent = { type: 'say' | 'deed'; text: string; who?: Speaker };

interface Sim {
  T: number; // game hours since birth of the simulation (day 1, 00:00 = 0)
  speed: number;
  paused: boolean;
  mode: Mode;
  task: Task | null;
  planIdx: number;
  dayIndex: number;
  startedAt: number;
  doneAt: number;
  pos: THREE.Vector2;
  yaw: number;
  target: THREE.Vector2 | null;
  phase: number;
  gait: number;
  deeds: Record<CommandId, number>;
  today: Record<CommandId, number>;
  total: number;
  log: { day: number; time: string; text: string }[];
  events: SimEvent[];
  judged: boolean;
  /** How many visit lines have been spoken in the current visit. */
  visitStep: number;
}

const zeroCounts = () => Object.fromEntries(COMMANDS.map((c) => [c.id, 0])) as Record<CommandId, number>;

const SAVE_KEY = 'ahmads-garden-v1';
interface Saved {
  T: number;
  deeds: Record<CommandId, number>;
  total: number;
  log: Sim['log'];
  speed: number;
}

/** A life saved in this browser, if there is one worth continuing. */
function loadSaved(): Saved | null {
  try {
    const v = JSON.parse(localStorage.getItem(SAVE_KEY) ?? 'null') as Saved | null;
    if (!v || typeof v.T !== 'number' || ageOf(v.T) >= JUDGEMENT_AGE - 0.5) return null;
    return v;
  } catch {
    return null;
  }
}

function saveSim(s: Sim) {
  try {
    if (s.mode === 'judgement') localStorage.removeItem(SAVE_KEY);
    else localStorage.setItem(SAVE_KEY, JSON.stringify({ T: s.T, deeds: s.deeds, total: s.total, log: s.log.slice(0, 20), speed: s.speed } satisfies Saved));
  } catch {
    /* storage full or blocked: nothing to do */
  }
}

function createSim(door: Station, saved: Saved | null = null): Sim {
  const sim = createFreshSim(door);
  if (!saved) return sim;
  // Continue his life the next morning, with his book of deeds as it was.
  const day = Math.floor(saved.T / 24) + 1;
  sim.T = day * 24 + WAKE_HOUR;
  sim.dayIndex = day;
  sim.deeds = { ...zeroCounts(), ...saved.deeds };
  sim.total = saved.total;
  sim.speed = saved.speed || 1;
  sim.log = [{ day: day + 1, time: clock(sim.T), text: '☀ Welcome back — a new day begins' }, ...(saved.log ?? [])];
  sim.events = [{ type: 'say', text: 'Assalamu alaikum, welcome back!' }];
  return sim;
}

function createFreshSim(door: Station): Sim {
  return {
    T: WAKE_HOUR,
    speed: 1,
    paused: false,
    mode: 'idle',
    task: null,
    planIdx: 0,
    dayIndex: 0,
    startedAt: 0,
    doneAt: 0,
    pos: new THREE.Vector2(...door.pos),
    yaw: -Math.PI / 4,
    target: null,
    phase: 0,
    gait: 0,
    deeds: zeroCounts(),
    today: zeroCounts(),
    total: 0,
    log: [],
    events: [{ type: 'say', text: 'Bismillah' }],
    judged: false,
    visitStep: 0,
  };
}

const GROUND_OUTLINE: [number, number][] = [[-GARDEN_W / 2, -GARDEN_D / 2], [GARDEN_W / 2, -GARDEN_D / 2], [GARDEN_W / 2, GARDEN_D / 2], [-GARDEN_W / 2, GARDEN_D / 2]];
const hourOf = (T: number) => ((T % 24) + 24) % 24;
const dayOf = (T: number) => Math.floor(T / 24) + 1;
const ageOf = (T: number) => START_AGE + (T / 24) * YEARS_PER_DAY;
const clock = (T: number) => {
  const h = hourOf(T);
  const hh = Math.floor(h);
  const mm = Math.floor((h - hh) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
};

/** Puts `node` at position `at.cursor` inside `parent` (only touching the DOM if it is not already there). */
function placeAt(parent: Element, node: Node, at: { cursor: number }) {
  const here = parent.childNodes[at.cursor];
  if (here !== node) parent.insertBefore(node, here ?? null);
  at.cursor++;
}
/**
 * Makes a renderer path skip attribute writes that change nothing (so the browser does not
 * repaint it), and adds a stroke in the fill colour, which hides hairline seams between faces.
 */
function guardPath(el: SVGElement & { guarded?: boolean }) {
  const set = el.setAttribute.bind(el);
  el.guarded = true;
  el.setAttribute = (name: string, value: string) => {
    if (name === 'style') {
      const fill = /fill:([^;]+)/.exec(value);
      if (fill) value = `${value};stroke:${fill[1]}`;
    }
    if (el.getAttribute(name) !== value) set(name, value);
  };
}

/** Removes whatever is left after the cursor. */
function trimAfter(parent: Element, at: { cursor: number }) {
  while (parent.childNodes.length > at.cursor) parent.lastChild!.remove();
}

const shortestAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const smooth = (e0: number, e1: number, x: number): number => {
  const t = THREE.MathUtils.clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

const FATHER_COLORS = { ...HUMAN_COLORS, name: 'father', tunic: '#e6dcc4', trousers: '#6b6250', cap: '#f4f1e8', beard: '#8f8a84' };
const MOTHER_COLORS = { ...HUMAN_COLORS, name: 'mother', skin: '#c99068', tunic: '#7c5a96', trousers: '#7c5a96', shoes: '#4a3a32', cap: '#5f86b3' };
const parentAgeT = (age: number) => THREE.MathUtils.clamp((age - 45) / 40, 0, 1);

// ---------------------------------------------------------------------------
// Sky / lighting palette
// ---------------------------------------------------------------------------

const C = (hex: string) => new THREE.Color(hex);
const SKY_NIGHT = C('#0b1230');
const SKY_DAWN = C('#ffb48a');
const SKY_DAY = C('#a9dcf2');
const SKY_JUDGEMENT = C('#f6dc9a');
const RAIN_SKY = C('#7d8a96');
const AMB_NIGHT = new THREE.Color().setRGB(0.05, 0.06, 0.12);
const AMB_DAY = new THREE.Color().setRGB(0.22, 0.2, 0.2);
const SUN_LOW = C('#ffb27a');
const SUN_HIGH = C('#ffffff');
const MOON = C('#9fb4ff');
const WINDOW_DAY = C('#9cc9e6');
const WINDOW_NIGHT = C('#ffd27a');

function lighting(hour: number, judgement: boolean) {
  const sunAngle = ((hour - 6) / 12) * Math.PI; // 0 at 06:00, π at 18:00
  const elevation = Math.sin(sunAngle);
  const daylight = judgement ? 1 : smooth(-0.15, 0.3, elevation);
  // Warm glow around sunrise / sunset, strongest right at the horizon.
  const dawn = judgement ? 0 : Math.max(0, 1 - Math.abs(elevation - 0.05) / 0.25);
  const sky = SKY_NIGHT.clone().lerpHSL(SKY_DAY, daylight).lerp(SKY_DAWN, dawn * 0.5);
  if (judgement) sky.copy(SKY_JUDGEMENT);
  return { sunAngle, elevation, daylight, sky };
}

// ---------------------------------------------------------------------------
// The R3F scene: simulation + SVGRenderer output
// ---------------------------------------------------------------------------

interface SceneProps {
  haze: RefObject<HTMLDivElement | null>;
  zoom: MutableRefObject<ZoomState>;
  stage: RefObject<HTMLDivElement | null>;
  spaceStage: RefObject<HTMLDivElement | null>;
  spaceHosts: { back: RefObject<HTMLDivElement | null>; world: RefObject<HTMLDivElement | null>; front: RefObject<HTMLDivElement | null> };
  simRef: MutableRefObject<Sim | null>;
  wrapper: RefObject<HTMLDivElement | null>;
  skyHost: RefObject<HTMLDivElement | null>;
  svgHost: RefObject<HTMLDivElement | null>;
  fxHost: RefObject<HTMLDivElement | null>;
  onStations: (door: Station) => void;
  api: MutableRefObject<SceneApi | null>;
}

/** What the page (outside the 3D scene) can ask the scene. */
export interface SceneApi {
  /** Who is at this point of the garden view (client coordinates), if anyone. */
  pick: (clientX: number, clientY: number) => string | null;
  describe: (id: string) => { title: string; lines: string[] } | null;
  sound: ReturnType<typeof createSound>;
  quality: () => { level: number; fps: number; renderMs: number };
}

function GardenScene({ haze, zoom, stage, spaceStage, spaceHosts, simRef, wrapper, skyHost, svgHost, fxHost, onStations, api }: SceneProps) {
  const { camera, size, scene } = useThree();

  const world = useMemo(() => {
    const garden = createGarden();
    const ahmad = createHuman();
    ahmad.root.scale.setScalar(1.05);
    const mother = createHuman(MOTHER_COLORS, { style: 'woman' });
    mother.root.scale.setScalar(0.95);
    const father = createHuman(FATHER_COLORS);
    const parents = [mother, father].map((rig, i) => {
      const seat = garden.parentSeats[i];
      return { rig, seat, pos: new THREE.Vector2(...seat.pos), yaw: seat.yaw };
    });
    const sun = new THREE.DirectionalLight('#ffffff', 1);
    const ambient = new THREE.AmbientLight('#333333', 1);
    const birdHomes = garden.birds.map((b) => b.position.clone());
    const life = createAmbient();
    const family = createFamily(garden.stations);
    const speakers: Record<string, HumanRig> = { ahmad, mother, father, ...family.speakers };

    // Extra light: a soft blue fill from the sky and warm light bouncing up off the grass,
    // so shaded sides and undersides keep some colour instead of going flat and dark.
    const skyFill = new THREE.DirectionalLight('#bcd6ff', 0.2);
    skyFill.position.set(-0.4, 1, 0.5);
    const bounce = new THREE.DirectionalLight('#d9cc94', 0.15);
    bounce.position.set(0.3, -1, 0.6);

    // Per-face colour variation (every scene mesh, so shared materials stay consistent).
    garden.ground.forEach((g, i) => varyColors(g, i === 1 ? 0.045 : 0.05, 11 + i));
    garden.props.forEach((p, i) => varyColors(p, 0.07, 101 + i));
    // Moving people and animals keep plain colours: flat faces then merge into fewer paths,
    // which matters because they are redrawn every frame.

    // Soft sun shadows for everything that stands on the ground.
    const shadows = createShadows();
    shadows.add(garden.props.filter((p) => !garden.birds.includes(p as THREE.Group)));
    shadows.add(garden.birds, 0.16);
    shadows.add(life.shadowCasters, 0.2);
    shadows.add([ahmad.root, mother.root, father.root, ...family.props], 0.3);

    const space = createSpace();
    const seasons = createSeasons([...garden.ground, ...garden.props]);
    const sound = createSound();

    // Render passes that never move are drawn once and reused until the light changes;
    // swaying trees and flowers are redrawn every few frames.
    const passKind = new Map<THREE.Object3D, 'static' | 'slow'>();
    garden.ground.forEach((g) => passKind.set(g, 'static'));
    garden.props.forEach((p) => {
      if (garden.birds.includes(p as THREE.Group)) return;
      passKind.set(p, garden.trees.includes(p as THREE.Group) || p === garden.flowerBed ? 'slow' : 'static');
    });
    const quality = { level: 0, fps: 60, frames: 0, acc: 0, frame: 0, renderMs: 0 };

    // Who can be tapped, and how tall they are (for picking on screen).
    const pickables: { id: string; obj: THREE.Object3D; height: number }[] = [
      { id: 'ahmad', obj: ahmad.root, height: 1.9 },
      { id: 'mother', obj: mother.root, height: 1.9 },
      { id: 'father', obj: father.root, height: 1.9 },
      ...family.members().map((m) => ({ id: m.id, obj: m.rig.root, height: 1.9 })),
      { id: 'cat', obj: life.creatures.cat, height: 0.55 },
      ...life.creatures.hens.map((obj) => ({ id: 'hen', obj, height: 0.55 })),
      ...life.creatures.sheep.map((obj) => ({ id: 'sheep', obj, height: 0.85 })),
      ...garden.birds.map((obj) => ({ id: 'bird', obj, height: 0.4 })),
    ];

    return { garden, ahmad, parents, family, speakers, sun, ambient, skyFill, bounce, shadows, birdHomes, life, space, seasons, sound, passKind, quality, pickables,
      cache: new Map<THREE.Object3D, { g: SVGGElement; key: string; frame: number }>(),
      groups: new Map<THREE.Object3D, SVGGElement>(),
      renderers: new Map<THREE.Object3D, SVGRenderer>(),
      scratch: document.createElementNS('http://www.w3.org/2000/svg', 'g'),
      last: { haze: '', sky: '', stars: 1 },
    };
  }, []);

  useEffect(() => onStations(world.garden.stations.door), [world, onStations]);

  // Add everything directly to the scene so each piece can be its own render pass.
  useEffect(() => {
    const { garden, ahmad, parents, family, sun, ambient, skyFill, bounce, life } = world;
    const objs = [...garden.ground, ...life.ground, ...garden.props, ...life.props, ahmad.root, ...parents.map((p) => p.rig.root), ...family.props, sun, ambient, skyFill, bounce];
    scene.add(...objs);
    return () => void scene.remove(...objs);
  }, [world, scene]);

  // SVGRenderer for the world; SVG.js for the sky (behind) and effects (in front).
  // The renderer draws into whichever group `sink` points at (it never touches the page
  // directly). Every render pass keeps its own <g> in the visible SVG, and nodes are only
  // moved when they are out of place, so unchanged parts of the garden are not repainted.
  // Moving objects each get their own renderer, so their path nodes stay theirs from frame to
  // frame; still objects share one and keep copies.
  const { renderer, view, sink, makeRenderer } = useMemo(() => {
    const sink = { target: null as unknown as Element, cursor: 0 };
    const makeRenderer = () => {
      const r = new SVGRenderer();
      r.setQuality('high');
      r.setPrecision(1);
      r.autoClear = false;
      r.domElement.appendChild = <T extends Node>(n: T) => {
        if (!(n as unknown as { guarded?: boolean }).guarded) guardPath(n as unknown as SVGElement);
        placeAt(sink.target, n, sink);
        return n;
      };
      return r;
    };
    const view = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    view.classList.add('world-svg');
    return { renderer: makeRenderer(), view, sink, makeRenderer };
  }, []);

  const sky = useRef<{ draw: Svg; sun: G; moon: G; stars: Circle[]; moonShade: Circle } | null>(null);
  const halos = useRef<Circle[]>([]);
  const fx = useRef<Svg | null>(null);

  useEffect(() => {
    svgHost.current!.appendChild(view);
    const skyDraw = SVG().addTo(skyHost.current!).size('100%', '100%');
    const stars = Array.from({ length: 70 }, () => skyDraw.circle(Math.random() * 2 + 1).fill('#ffffff'));
    const sun = skyDraw.group();
    sun.circle(90).center(0, 0).fill('#ffe6a3').opacity(0.35);
    sun.circle(54).center(0, 0).fill('#ffd65c');
    const moon = skyDraw.group();
    moon.circle(44).center(0, 0).fill('#f2f0e6');
    moon.circle(12).center(-8, -6).fill('#d9d5c5');
    moon.circle(8).center(9, 8).fill('#d9d5c5');
    // The Moon's phase: a sky-coloured disc slides across it, clipped to the Moon.
    const moonClip = skyDraw.clip().add(skyDraw.circle(45).center(0, 0));
    const moonShade = moon.circle(46).center(0, 0).fill('#0b1230').opacity(0.94);
    moonShade.clipWith(moonClip);
    sky.current = { draw: skyDraw, sun, moon, stars, moonShade };
    fx.current = SVG().addTo(fxHost.current!).size('100%', '100%');
    world.life.initSky(skyDraw, fx.current); // clouds over the sun/moon, rain in front of the world
    // Soft glow around each firefly.
    const glow = fx.current.gradient('radial', (add) => {
      add.stop(0, '#fff3a0', 0.85);
      add.stop(0.35, '#ffe866', 0.35);
      add.stop(1, '#ffe866', 0);
    });
    halos.current = world.life.fireflies.map(() => fx.current!.circle(30).fill(glow).opacity(0));
    world.space.mount(spaceHosts.back.current!, spaceHosts.world.current!, spaceHosts.front.current!);
    return () => {
      Object.values(world.space.dom).forEach((el) => el.remove());
      view.remove();
      skyDraw.remove();
      fx.current?.remove();
    };
  }, [view, svgHost, skyHost, fxHost, world, spaceHosts]);

  // Fit view + scatter stars across the sky.
  useEffect(() => {
    renderer.setSize(size.width, size.height);
    world.renderers.forEach((r) => r.setSize(size.width, size.height));
    view.setAttribute('viewBox', `${-size.width / 2} ${-size.height / 2} ${size.width} ${size.height}`);
    view.setAttribute('width', String(size.width));
    view.setAttribute('height', String(size.height));
    fx.current?.viewbox(-size.width / 2, -size.height / 2, size.width, size.height);
    sky.current?.draw.viewbox(-size.width / 2, -size.height / 2, size.width, size.height);
    sky.current?.stars.forEach((s) => s.center((Math.random() - 0.5) * size.width, -size.height / 2 + Math.random() * size.height * 0.55));
    world.life.resize(size.width, size.height);
    world.space.resize(size.width, size.height);
    const cam = camera as THREE.OrthographicCamera;
    // Portrait screens (phones) crop the garden's empty corners a little to show it larger.
    cam.zoom = Math.min(size.width / (size.height > size.width ? 19 : 22.5), size.height / 15.5);
    cam.updateProjectionMatrix();
  }, [size, camera, renderer, view, world]);

  // --- Speech bubbles & "+1 good deed" (SVG.js + GSAP) ---
  const toScreen = (v: THREE.Vector3) => {
    const p = v.clone().project(camera);
    return { x: (p.x * size.width) / 2, y: (-p.y * size.height) / 2 };
  };
  const headScreen = (who: Speaker = 'ahmad') => {
    const rig = world.speakers[who] ?? world.ahmad;
    return toScreen(rig.head.getWorldPosition(new THREE.Vector3()));
  };

  const hold = () => 1.1 / Math.sqrt(simRef.current?.speed ?? 1);

  const say = (text: string, who: Speaker = 'ahmad') => {
    const draw = fx.current;
    if (!draw) return;
    const { x, y } = headScreen(who);
    const paper = who === 'ahmad' ? '#ffffff' : '#fff3d6';
    const g = draw.group();
    const label = g.text(text).font({ family: 'ui-rounded, system-ui, sans-serif', size: 15, weight: 700, anchor: 'middle' }).fill('#1d1d22');
    const b = label.bbox();
    g.rect(b.width + 22, b.height + 10).radius(11).move(b.x - 11, b.y - 5).fill(paper).stroke({ color: '#1d1d22', width: 2 }).back();
    g.polygon(`-6,${b.y2 + 4} 6,${b.y2 + 4} 0,${b.y2 + 14}`).fill(paper).stroke({ color: '#1d1d22', width: 2 });
    const sy = y - 44;
    gsap
      .timeline({ onComplete: () => g.remove() })
      .fromTo(g.node, { x, y: sy + 16, scale: 0.4, opacity: 0, transformOrigin: '50% 100%' }, { y: sy, scale: 1, opacity: 1, duration: 0.3, ease: 'back.out(2)' })
      .to(g.node, { y: sy - 24, opacity: 0, duration: 0.5, ease: 'power1.in' }, `+=${hold()}`);
  };

  const deedFloat = (text: string) => {
    const draw = fx.current;
    if (!draw) return;
    const { x, y } = headScreen();
    const g = draw.group();
    g.text(`+1 ${text}`).font({ family: 'ui-rounded, system-ui, sans-serif', size: 14, weight: 800, anchor: 'middle' }).fill('#1f8f55').stroke({ color: '#ffffff', width: 3 }).attr('paint-order', 'stroke');
    gsap
      .timeline({ onComplete: () => g.remove() })
      .fromTo(g.node, { x: x + 30, y: y - 10, opacity: 0 }, { y: y - 40, opacity: 1, duration: 0.35, ease: 'power2.out' })
      .to(g.node, { y: y - 90, opacity: 0, duration: 1.1, ease: 'power1.in' });
  };

  // --- Simulation helpers ---
  const stationYaw = (st: Station) =>
    st.yaw ?? (st.look ? Math.atan2(-(st.look[1] - st.pos[1]), st.look[0] - st.pos[0]) : 0);

  const randomPoint = () =>
    new THREE.Vector2((Math.random() - 0.5) * (GARDEN_W - 4), (Math.random() * 0.6 - 0.1) * (GARDEN_D - 3));

  const complete = (s: Sim, task: Task) => {
    s.deeds[task.command]++;
    s.today[task.command]++;
    s.total++;
    s.log.unshift({ day: dayOf(s.T), time: clock(s.T), text: task.deed });
    s.log.length = Math.min(s.log.length, 40);
    s.events.push({ type: 'deed', text: 'good deed' });
    if (task.sayAfter) s.events.push({ type: 'say', text: task.sayAfter });
  };

  const arrive = (s: Sim) => {
    const task = s.task!;
    s.target = null;
    if (task.station) s.yaw = stationYaw(world.garden.stations[task.station]);
    s.startedAt = s.T;
    s.visitStep = 0;
    if (task.activity === 'sleep') {
      const h = hourOf(s.T);
      s.doneAt = s.T + (h < WAKE_HOUR ? WAKE_HOUR - h : 24 - h + WAKE_HOUR);
      s.mode = 'sleeping';
    } else {
      s.doneAt = s.T + task.hours;
      s.mode = 'doing';
    }
    if (task.say) s.events.push({ type: 'say', text: task.say });
  };

  const start = (s: Sim, task: Task) => {
    s.task = task;
    if (task.activity === 'pray') world.sound.chime();
    if (task.station) {
      s.target = new THREE.Vector2(...world.garden.stations[task.station].pos);
      s.mode = 'walking';
    } else {
      arrive(s); // wander: starts right away, picks points while "doing"
      s.target = randomPoint();
    }
  };

  // --- Main loop ---
  useFrame((state, delta) => {
    const s = simRef.current;
    if (!s) return;
    const dt = Math.min(delta, 0.05);
    const { ahmad, garden, sun, ambient, birdHomes } = world;
    const t = state.clock.elapsedTime;
    const lifeT = THREE.MathUtils.clamp((ageOf(s.T) - START_AGE) / (JUDGEMENT_AGE - START_AGE), 0, 1);

    // 1. Advance time.
    if (!s.paused && s.mode !== 'judgement') {
      const pace = s.mode === 'sleeping' ? SLEEP_SPEEDUP : s.mode === 'walking' ? WALK_TIME_FACTOR : 1;
      const rate = (s.speed * pace) / SECONDS_PER_HOUR;
      s.T += dt * rate;
      const day = Math.floor(s.T / 24);
      if (day !== s.dayIndex) {
        s.dayIndex = day;
        s.planIdx = 0;
        s.today = zeroCounts();
      }
      if (ageOf(s.T) >= JUDGEMENT_AGE) {
        s.mode = 'judgement';
        s.task = null;
        s.target = null;
        s.pos.set(0, 1.2);
        s.yaw = -Math.PI / 4;
        s.events.push({ type: 'say', text: 'O Allah, have mercy on me' });
      }
    }
    const hour = hourOf(s.T);
    const live = !s.paused && s.mode !== 'judgement';

    // 2. Decide what to do next.
    if (live && s.mode === 'idle' && s.planIdx < DAY_PLAN.length && hour >= DAY_PLAN[s.planIdx].hour) {
      start(s, DAY_PLAN[s.planIdx++]);
    }

    // 3. Walk toward the current target.
    const simDt = live ? dt * s.speed : 0;
    let moving = false;
    if (live && s.target && (s.mode === 'walking' || (s.mode === 'doing' && s.task?.activity === 'wander'))) {
      const dx = s.target.x - s.pos.x;
      const dz = s.target.y - s.pos.y;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.08) {
        moving = true;
        const desired = Math.atan2(-dz, dx);
        const turn = shortestAngle(desired - s.yaw);
        s.yaw += turn * Math.min(1, simDt * 8);
        const pace = (s.task?.activity === 'wander' ? 1.1 : 2.6) * (1 - 0.4 * lifeT);
        const step = Math.min(dist, pace * Math.max(0, Math.cos(turn)) * simDt);
        s.pos.x += (dx / dist) * step;
        s.pos.y += (dz / dist) * step;
        s.phase += simDt * (6 + pace * 2);
      } else if (s.mode === 'walking') {
        arrive(s);
      } else {
        s.target = randomPoint(); // wandering: next spot
      }
    }

    // 4. Finish tasks.
    if (live && (s.mode === 'doing' || s.mode === 'sleeping') && s.T >= s.doneAt && s.task) {
      const task = s.task;
      s.mode = 'idle';
      s.task = null;
      s.target = null;
      if (task.activity === 'sleep') s.yaw = -Math.PI / 4;
      complete(s, task);
    }

    // 5. Pose Ahmad (damped toward target joint angles).
    const activity = s.mode === 'doing' ? s.task?.activity : undefined;
    s.gait = THREE.MathUtils.damp(s.gait, moving ? 1 : 0, 8, dt);
    const progress = s.task && s.doneAt > s.startedAt ? (s.T - s.startedAt) / (s.doneAt - s.startedAt) : 0;
    const visiting = s.mode === 'doing' && s.task?.activity === 'visit';

    // 5a. His wife and children (they also steer his part in the evening ball game).
    const fam = world.family.update({
      dt,
      simDt,
      t,
      hour,
      ahmadAge: ageOf(s.T),
      judgement: s.mode === 'judgement',
      ahmad: {
        x: s.pos.x,
        z: s.pos.y,
        yaw: s.yaw,
        hidden: s.mode === 'sleeping',
        activity: s.task?.activity,
        doing: s.mode === 'doing',
        progress,
        station: s.task?.station ? garden.stations[s.task.station] : undefined,
      },
    });
    for (const b of fam.births) {
      s.events.push({ type: 'say', who: 'wife', text: b.announce });
      s.log.unshift({ day: dayOf(s.T), time: clock(s.T), text: `★ ${b.note}` });
    }
    if (activity === 'play' && fam.look) {
      const toward = Math.atan2(-(fam.look.y - s.pos.y), fam.look.x - s.pos.x);
      s.yaw += shortestAngle(toward - s.yaw) * Math.min(1, dt * 8);
    }

    const pose = standing(-0.14 * lifeT); // stoops a little with age

    if (s.mode === 'judgement') {
      pose.arm = [1.1, 1.1]; // hands raised in supplication
      pose.head = 0.15;
    } else if (activity === 'pray') {
      prayerPose(pose, progress);
    } else if (activity === 'read') {
      Object.assign(pose, SEATED, { torso: -0.15, arm: [0.95, 0.95], head: -0.3 });
    } else if (activity === 'eat') {
      const reach = Math.sin(t * 2.5);
      pose.arm = [reach > 0 ? 2.6 : 1.7, 0.15];
      pose.head = reach > 0 ? 0.35 : -0.05;
    } else if (activity === 'tend') {
      Object.assign(pose, { torso: -0.4, arm: [1.0 + Math.sin(t * 2) * 0.15, 0.3], head: -0.25 });
    } else if (activity === 'feed') {
      Object.assign(pose, { torso: -0.45, arm: [0.9 + Math.sin(t * 5) * 0.35, 0.2], head: -0.3 });
    } else if (activity === 'play') {
      pose.arm = [fam.arms ?? 0.4, fam.arms ?? 0.4];
    } else if (visiting) {
      // Greets with a slight bow, offers fruit to his mother, then raises his hands for the dua.
      if (progress < 0.1) Object.assign(pose, { torso: pose.torso - 0.25, arm: [0.3, 0.3], head: -0.1 });
      else if (progress < 0.5) Object.assign(pose, { torso: pose.torso - 0.2, arm: [progress > 0.34 ? 1.25 : 0.3, 0.15] });
      else if (progress > 0.66) Object.assign(pose, { arm: [1.0, 1.0], head: -0.15 });
      else pose.arm = [0.25 + Math.sin(t * 3) * 0.1, 0.1];
    }
    addGait(pose, s.phase, s.gait);
    if (s.mode === 'idle') {
      pose.headYaw = Math.sin(t * 0.8) * 0.4;
      pose.arm = [0.05 + Math.sin(t * 1.5) * 0.03, 0.05 + Math.sin(t * 1.5) * 0.03];
    }
    applyPose(ahmad as HumanRig, pose, dt);
    ahmad.props.book.visible = activity === 'read';
    const bringingFruit = s.task?.activity === 'visit' && (s.mode === 'walking' || (visiting && progress < 0.5));
    ahmad.props.fruit.visible = activity === 'eat' || bringingFruit;
    ahmad.props.can.visible = activity === 'tend';
    ahmad.root.position.set(s.pos.x, 0, s.pos.y);
    ahmad.root.rotation.y = s.yaw;
    ahmad.root.userData.hidden = s.mode === 'sleeping';
    setAge(ahmad as HumanRig, lifeT);

    // 5b. The visit: a short conversation, one line at a time.
    if (live && visiting) {
      while (s.visitStep < VISIT_LINES.length && progress >= VISIT_LINES[s.visitStep].at) {
        const line = VISIT_LINES[s.visitStep++];
        const who = line.who === 'child' ? world.family.eldestSpeaker() : line.who;
        if (who) s.events.push({ type: 'say', who, text: line.lines[s.dayIndex % line.lines.length] });
      }
    }

    // 5c. His parents: sit on their porch, pray with him, and welcome his visit.
    const ageNow = ageOf(s.T);
    const parentsAway = s.mode === 'judgement' || hour >= 21 || hour < 4.6; // indoors at night
    const praying = activity === 'pray';
    world.parents.forEach((p, i) => {
      const isMother = i === 0;
      const ageT = parentAgeT(ageNow + (isMother ? MOTHER_AGE_GAP : FATHER_AGE_GAP));
      const stoop = -0.1 - 0.25 * ageT;
      p.rig.root.userData.hidden = parentsAway;
      const goal = new THREE.Vector2(...p.seat.pos);
      let yaw = p.seat.yaw;
      let pp: Pose;
      if (praying) {
        // They stand up in front of their chairs and pray too, facing the same qibla.
        goal.x += Math.cos(p.seat.yaw) * 0.45;
        goal.y -= Math.sin(p.seat.yaw) * 0.45;
        yaw = world.garden.stations.mat.yaw!;
        pp = standing(stoop);
        prayerPose(pp, progress);
      } else {
        pp = { ...standing(stoop), ...SEATED, arm: [0.5, 0.5] };
        const ahmadComing = s.task?.activity === 'visit' && (s.mode === 'walking' || visiting);
        if (ahmadComing) {
          const toAhmad = Math.atan2(-(s.pos.y - p.pos.y), s.pos.x - p.pos.x);
          const rel = shortestAngle(toAhmad - p.seat.yaw);
          const turn = THREE.MathUtils.clamp(rel * 0.5, -0.5, 0.5);
          yaw = p.seat.yaw + turn;
          pp.headYaw = THREE.MathUtils.clamp(rel - turn, -0.7, 0.7);
          if (visiting && isMother && progress > 0.42 && progress < 0.6) pp.arm = [1.2, 0.5]; // takes the fruit
          if (visiting && progress > 0.66 && progress < 0.9) Object.assign(pp, { arm: [1.15, 1.15], head: 0.15 }); // dua for him
          else if (visiting) pp.head = 0.05 + Math.sin(t * 2 + i) * 0.04; // chatting
        } else if (isMother) {
          // Mother reads in the morning and rests her hands in the afternoon.
          if (hour < 12) Object.assign(pp, { arm: [0.95, 0.95], head: -0.3 });
          else pp.headYaw = Math.sin(t * 0.5) * 0.35;
        } else {
          // Father counts dhikr on his fingers.
          Object.assign(pp, { arm: [0.85 + Math.sin(t * 7) * 0.05, 0.5], head: -0.2 });
        }
      }
      p.pos.x = THREE.MathUtils.damp(p.pos.x, goal.x, 6, dt);
      p.pos.y = THREE.MathUtils.damp(p.pos.y, goal.y, 6, dt);
      p.yaw += shortestAngle(yaw - p.yaw) * Math.min(1, dt * 6);
      applyPose(p.rig, pp, dt);
      p.rig.props.book.visible = isMother && !praying && !parentsAway && hour < 12 && !(s.task?.activity === 'visit' && s.mode !== 'idle');
      p.rig.props.fruit.visible = isMother && visiting && progress >= 0.5;
      p.rig.root.position.set(p.pos.x, 0, p.pos.y);
      p.rig.root.rotation.y = p.yaw;
      setAge(p.rig, ageT, isMother ? MOTHER_COLORS : FATHER_COLORS);
    });

    // 6. Garden life: birds gather when fed, flowers sway.
    const feeding = activity === 'feed';
    garden.birds.forEach((b, i) => {
      const home = birdHomes[i];
      const a = (i / garden.birds.length) * Math.PI * 2;
      const goal = feeding ? new THREE.Vector3(s.pos.x + 0.9 + Math.cos(a) * 0.5, 0, s.pos.y - 0.2 + Math.sin(a) * 0.5) : home;
      b.position.x = THREE.MathUtils.damp(b.position.x, goal.x, 1.5, dt);
      b.position.z = THREE.MathUtils.damp(b.position.z, goal.z, 1.5, dt);
      b.position.y = Math.max(0, Math.sin(t * 6 + i * 2)) * (feeding ? 0.05 : 0.12) * (Math.sin(t * 0.7 + i) > 0.3 ? 1 : 0);
      b.rotation.z = feeding ? Math.max(0, Math.sin(t * 8 + i)) * -0.5 : 0;
      if (feeding) b.rotation.y = Math.atan2(-(s.pos.y - b.position.z), s.pos.x - b.position.x);
    });
    garden.flowers.forEach((f, i) => {
      f.rotation.z = Math.sin(t * 1.4 + i) * 0.08;
      const bloom = activity === 'tend' ? 1.15 + Math.sin(t * 3 + i) * 0.08 : 1;
      f.scale.setScalar(THREE.MathUtils.damp(f.scale.x, bloom, 3, dt));
    });

    // 7. Day / night lighting.
    const judgement = s.mode === 'judgement';
    const L = lighting(hour, judgement);
    const seasonPos = seasonAt(s.dayIndex, hour);
    const seasonKey = world.seasons.update(seasonPos);
    const snow = seasonIndex(seasonPos) === 3;
    const rain = judgement ? 0 : rainAt(s.dayIndex, hour);
    L.sky.lerp(RAIN_SKY, rain * 0.65);
    const sunUp = L.elevation > -0.05 || judgement;
    const dir = sunUp
      ? new THREE.Vector3(Math.cos(L.sunAngle) * 0.9, Math.max(L.elevation, 0.2), 0.55)
      : new THREE.Vector3(-Math.cos(L.sunAngle) * 0.6, 0.8, 0.6);
    sun.position.copy(dir);
    sun.color.copy(sunUp ? SUN_LOW.clone().lerp(SUN_HIGH, smooth(0, 0.5, L.elevation)) : MOON);
    sun.intensity = (judgement ? 1.05 : sunUp ? 0.35 + 0.65 * L.daylight : 0.32) * (1 - 0.4 * rain);
    ambient.color.copy(AMB_NIGHT).lerp(AMB_DAY, L.daylight);
    world.skyFill.color.copy(L.sky).lerp(SUN_HIGH, 0.4);
    world.skyFill.intensity = (0.05 + 0.17 * L.daylight) * (1 - 0.3 * rain);
    world.bounce.intensity = 0.15 * L.daylight * (1 - 0.5 * rain);
    if (haze.current) {
      const c = L.sky;
      const rgb = `${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)}`;
      const bg = `linear-gradient(to bottom, rgba(${rgb},${(0.28 + 0.2 * rain).toFixed(2)}) 0%, rgba(${rgb},0.08) 45%, rgba(${rgb},0) 70%)`;
      if (world.last.haze !== bg) haze.current.style.background = world.last.haze = bg;
    }
    garden.windowMat.color.copy(WINDOW_DAY).lerp(WINDOW_NIGHT, 1 - L.daylight);
    garden.windowMat.emissive.copy(WINDOW_NIGHT).multiplyScalar((1 - L.daylight) * 0.6);

    // Sky behind the world (wrapper background + SVG.js sun, moon, stars).
    const skyHex = `#${L.sky.getHexString()}`;
    if (wrapper.current && world.last.sky !== skyHex) wrapper.current.style.background = world.last.sky = skyHex;
    const sk = sky.current;
    if (sk) {
      const w = size.width;
      const h = size.height;
      const arc = (angle: number) => ({ x: -Math.cos(angle) * w * 0.42, y: -h * 0.12 - Math.sin(angle) * h * 0.3 });
      const sp = arc(L.sunAngle);
      sk.sun.transform({ translateX: sp.x, translateY: sp.y }).opacity(judgement ? 0 : smooth(-0.12, 0.05, L.elevation));
      const mp = arc(L.sunAngle + Math.PI);
      sk.moon.transform({ translateX: mp.x, translateY: mp.y }).opacity(judgement ? 0 : smooth(-0.05, -0.2, L.elevation));
      // Phase from the real Moon in the space view (0 = new, 0.5 = full).
      const ph = world.space.moonPhase();
      const off = (ph <= 0.5 ? -1 : 1) * 4 * 22 * (ph <= 0.5 ? ph : 1 - ph);
      sk.moonShade.center(off, 0).fill(`#${L.sky.getHexString()}`);
      const starOpacity = judgement ? 0 : 1 - L.daylight;
      if (starOpacity > 0 || world.last.stars > 0) sk.stars.forEach((st, i) => st.opacity(starOpacity * (0.5 + 0.5 * Math.sin(t * 2 + i * 1.7))));
      world.last.stars = starOpacity;
    }

    // Everything that lives around Ahmad: animals, insects, fish, wind, clouds, rain.
    world.life.update(
      {
        dt: simDt,
        realDt: live ? dt : 0,
        daylight: L.daylight,
        rain,
        snow,
        ahmad: { x: s.pos.x, z: s.pos.y, yaw: s.yaw, hidden: s.mode === 'sleeping', activity },
      },
      garden.trees,
    );

    // 8. Queued speech / deed effects.
    while (s.events.length) {
      const e = s.events.shift()!;
      if (e.type === 'say') say(e.text, e.who);
      else deedFloat(e.text);
    }

    // Firefly glow.
    const ffGroup = world.life.fireflies[0]?.parent;
    world.life.fireflies.forEach((f, i) => {
      const h = halos.current[i];
      if (!h) return;
      const on = ffGroup && !ffGroup.userData.hidden;
      if (!on) return void h.opacity(0);
      const p = toScreen(f.getWorldPosition(new THREE.Vector3()));
      h.center(p.x, p.y).opacity(0.55 + 0.45 * Math.sin(t * 3 + i * 1.9));
    });

    // 9a. Zoom between the garden and space.
    const Z = zoom.current;
    world.sound.update({ daylight: L.daylight, rain, snow, quiet: !live || Z.z > 0.06, dt });
    Z.z = THREE.MathUtils.damp(Z.z, Z.target, 2.6, dt);
    if (Math.abs(Z.z - Z.target) < 0.0005) Z.z = Z.target;
    const gardenScale = Math.exp(Math.log(0.035) * smooth(0, 0.12, Z.z));
    const gardenAlpha = 1 - smooth(0.035, 0.11, Z.z);
    if (stage.current) {
      stage.current.style.transform = gardenScale < 0.999 ? `scale(${gardenScale.toFixed(4)})` : '';
      stage.current.style.opacity = gardenAlpha.toFixed(3);
      stage.current.style.borderRadius = Z.z > 0.002 ? `${(50 * smooth(0, 0.08, Z.z)).toFixed(1)}%` : '';
      stage.current.style.visibility = gardenAlpha <= 0 ? 'hidden' : '';
    }
    const spaceAlpha = smooth(0, 0.04, Z.z);
    if (spaceStage.current) spaceStage.current.style.opacity = spaceAlpha.toFixed(3);
    const showSpace = Z.z > 0.0005;
    world.space.update(
      { T: s.T, hour, years: ageOf(s.T) - START_AGE, zoom: Z.z, azimuth: Z.azimuth, width: size.width, height: size.height, dt, gardenLabel: `Ahmad's garden · ${clock(s.T)}` },
      showSpace,
    );
    if (showSpace) world.space.render();
    if (gardenAlpha <= 0) return; // the garden is a dot on the Earth — no need to draw it

    // 9b. Adapt quality to the device: drop shadow blur when the frame rate is low, and draw
    // every other frame when even that is not enough (the simulation still runs every frame).
    const Q = world.quality;
    Q.frame++;
    Q.frames++;
    Q.acc += delta;
    if (Q.acc >= 2) {
      Q.fps = Q.frames / Q.acc;
      Q.frames = 0;
      Q.acc = 0;
      const level = Q.renderMs > 30 ? 2 : Q.fps < 24 ? Math.max(1, Math.min(Q.level, 1)) : Q.fps > 50 && Q.renderMs < 12 ? 0 : Q.level;
      if (level !== Q.level) {
        Q.level = level;
        world.shadows.setBlur(level === 0);
        view.classList.toggle('lite', level > 0); // no seam-hiding outlines
      }
    }
    if (Q.level >= 2 && Q.frame % 2) return;
    const renderStart = performance.now();

    // 9. Render with SVGRenderer: ground pieces first, then soft shadows, then props back-to-front.
    const camDir = state.camera.getWorldDirection(new THREE.Vector3());
    const tmp = new THREE.Vector3();
    const props = [...garden.props, ...world.life.props, ahmad.root, ...world.parents.map((p) => p.rig.root), ...world.family.props]
      .map((o) => ({ o, d: o.getWorldPosition(tmp).dot(camDir) }))
      .sort((a, b) => b.d - a.d)
      .map((x) => x.o);
    const groundPasses = [...garden.ground, ...world.life.ground];
    const passes = [...groundPasses, ...props];
    // Anything that changes how still objects look: light, season, window glow, view size.
    const lightKey = [
      sun.color.getHexString(), sun.intensity.toFixed(2), sun.position.x.toFixed(2), sun.position.y.toFixed(2),
      ambient.color.getHexString(), world.skyFill.color.getHexString(), world.skyFill.intensity.toFixed(2),
      world.bounce.intensity.toFixed(2), garden.windowMat.color.getHexString(), seasonKey, size.width, size.height,
    ].join('|');
    // Out-of-date still objects are redrawn a few per frame, oldest first (spreads the work out).
    const stale = [...world.cache].filter(([o, c]) => c.key !== lightKey || (world.passKind.get(o) === 'slow' && Q.frame - c.frame >= 4));
    const redraw = new Set(stale.sort((a, b) => a[1].frame - b[1].frame).slice(0, 4).map(([o]) => o));
    const top = { cursor: 0 };
    // Shadow filters and the ground clip live inside this SVG: Chrome does not repaint a group
    // whose clip-path points into another SVG element when the group's contents change.
    placeAt(view, world.shadows.defs, top);
    const draw = (pass: THREE.Object3D, into: Element, r: SVGRenderer) => {
      sink.target = into;
      sink.cursor = 0;
      for (const o of passes) o.visible = o === pass;
      r.clear(); // resets its path counter (its own element is always empty)
      r.render(state.scene, state.camera);
      trimAfter(into, sink);
    };
    const renderPass = (pass: THREE.Object3D) => {
      const kind = world.passKind.get(pass);
      let g = kind ? world.cache.get(pass)?.g : world.groups.get(pass);
      if (pass.userData.hidden) {
        if (g) g.style.display = 'none';
        if (g) placeAt(view, g, top);
        return;
      }
      if (kind) {
        // Still object: draw into scratch, keep a copy (the renderer reuses its path nodes).
        let cached = world.cache.get(pass);
        if (!cached || redraw.has(pass)) {
          draw(pass, world.scratch, renderer);
          cached ??= { g: document.createElementNS('http://www.w3.org/2000/svg', 'g'), key: '', frame: 0 };
          world.cache.set(pass, cached);
          cached.g.replaceChildren(
            ...Array.from(world.scratch.childNodes, (n) => n.cloneNode()),
          );
          cached.key = lightKey;
          cached.frame = Q.frame;
        }
        g = cached.g;
      } else {
        if (!g) {
          g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
          world.groups.set(pass, g);
        }
        let r = world.renderers.get(pass);
        if (!r) {
          r = makeRenderer();
          r.setSize(size.width, size.height);
          world.renderers.set(pass, r);
        }
        draw(pass, g, r);
      }
      if (g.style.display) g.style.display = '';
      placeAt(view, g, top);
    };
    groundPasses.forEach(renderPass);
    state.scene.updateMatrixWorld();
    const shade = (sunUp ? 0.1 + 0.26 * L.daylight : 0.07) * (1 - 0.65 * rain);
    const shadowLayer = world.shadows.draw(state.camera, size.width, size.height, sun.position.clone().normalize(), judgement ? 0.12 : shade, judgement ? 0.25 : 0.16 + shade * 0.7, GROUND_OUTLINE);
    placeAt(view, shadowLayer, top);
    props.forEach(renderPass);
    trimAfter(view, top);
    Q.renderMs = THREE.MathUtils.lerp(Q.renderMs, performance.now() - renderStart, 0.1);
  }, 1);

  // --- Picking and descriptions for the info card ---
  useEffect(() => {
    const describe = (id: string) => {
      const s = simRef.current;
      if (!s) return null;
      const age = ageOf(s.T);
      const hour = hourOf(s.T);
      const doing = s.mode === 'doing' ? s.task?.activity : undefined;
      const parentsAway = s.mode === 'judgement' || hour >= 21 || hour < 4.6;
      switch (id) {
        case 'ahmad':
          return {
            title: 'Ahmad',
            lines: [`Age ${Math.floor(age)} · ${s.total} good deeds in his book`, `Today: ${Object.values(s.today).reduce((a, b) => a + b, 0)} deeds so far`, s.task ? s.task.label : 'Waiting for the next command'],
          };
        case 'mother':
        case 'father': {
          const mother = id === 'mother';
          const now = parentsAway
            ? 'Resting indoors'
            : doing === 'pray'
              ? 'Praying with the family'
              : s.task?.activity === 'visit' && s.mode !== 'idle'
                ? 'Welcoming Ahmad’s daily visit'
                : mother
                  ? hour < 12 ? 'Reading Quran on the porch' : 'Resting on the porch'
                  : 'Remembering Allah (dhikr) on the porch';
          return { title: mother ? 'Ahmad’s mother' : 'Ahmad’s father', lines: [`Age ${Math.floor(age + (mother ? MOTHER_AGE_GAP : FATHER_AGE_GAP))}`, now, 'Ahmad visits them every day'] };
        }
        case 'cat':
          return { title: 'The cat', lines: ['Follows Ahmad everywhere', 'Sits with him while he prays, sleeps by the door at night'] };
        case 'hen':
          return { title: 'A hen', lines: ['Pecks around the garden', 'Part of “be kind to all creatures”'] };
        case 'sheep':
          return { title: 'A sheep', lines: ['Grazes near the lawn'] };
        case 'bird':
          return { title: 'A garden bird', lines: ['Ahmad feeds the birds every afternoon', 'They gather around him when he does'] };
      }
      const m = world.family.members().find((x) => x.id === id);
      if (!m || !m.born) return null;
      const role = m.kind === 'wife' ? 'Ahmad’s wife' : id === 'son' ? 'Ahmad’s son' : 'Ahmad’s daughter';
      return { title: m.name, lines: [`${role} · age ${Math.floor(m.age)}`, m.kind === 'wife' ? 'Prays behind Ahmad, plays with the children every evening' : m.age < 2 ? 'Still a baby, carried by Aisha' : m.age < 7 ? 'Loves the evening ball game' : 'Prays with the family'] };
    };
    const pick = (clientX: number, clientY: number) => {
      const rect = svgHost.current?.getBoundingClientRect();
      if (!rect || zoom.current.z > 0.02) return null;
      const x = clientX - rect.left - rect.width / 2;
      const y = clientY - rect.top - rect.height / 2;
      let best: { id: string; depth: number } | null = null;
      const p = new THREE.Vector3();
      for (const c of world.pickables) {
        let hidden = false;
        for (let o: THREE.Object3D | null = c.obj; o; o = o.parent) if (o.userData.hidden) hidden = true;
        if (hidden) continue;
        c.obj.getWorldPosition(p);
        const foot = toScreen(p);
        const head = toScreen(p.clone().add(new THREE.Vector3(0, c.height * c.obj.scale.y, 0)));
        const half = Math.max(16, (foot.y - head.y) * 0.35);
        if (Math.abs(x - foot.x) < half && y > head.y - 12 && y < foot.y + 10 && (!best || foot.y > best.depth)) best = { id: c.id, depth: foot.y };
      }
      return best && describe(best.id) ? best.id : null;
    };
    api.current = { pick, describe, sound: world.sound, quality: () => ({ level: world.quality.level, fps: world.quality.fps, renderMs: world.quality.renderMs }) };
  });

  return null;
}

// ---------------------------------------------------------------------------
// HUD + layout
// ---------------------------------------------------------------------------

interface HudState {
  day: number;
  time: string;
  age: number;
  fatherAge: number;
  motherAge: number;
  family: string;
  isNight: boolean;
  weather: string;
  activity: string;
  today: Record<CommandId, number>;
  deeds: Record<CommandId, number>;
  total: number;
  log: Sim['log'];
  life: number;
  judgement: boolean;
  speed: number;
  paused: boolean;
  zoom: number;
  inSpace: boolean;
  season: string;
  info: { title: string; lines: string[] } | null;
}

const SPEEDS = [1, 2, 4, 8, 16];

/** The frame loop runs on React Three Fiber, which needs WebGL even though the picture is SVG. */
const hasWebGL = (() => {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
})();

export function GardenWorld() {
  const wrapper = useRef<HTMLDivElement>(null);
  const skyHost = useRef<HTMLDivElement>(null);
  const svgHost = useRef<HTMLDivElement>(null);
  const fxHost = useRef<HTMLDivElement>(null);
  const haze = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const spaceStage = useRef<HTMLDivElement>(null);
  const spaceBack = useRef<HTMLDivElement>(null);
  const spaceWorld = useRef<HTMLDivElement>(null);
  const spaceFront = useRef<HTMLDivElement>(null);
  const spaceHosts = useMemo(() => ({ back: spaceBack, world: spaceWorld, front: spaceFront }), []);
  const zoom = useRef<ZoomState>({ z: 0, target: 0, azimuth: 0 });
  const simRef = useRef<Sim | null>(null);
  const doorRef = useRef<Station | null>(null);
  const api = useRef<SceneApi | null>(null);
  const [hud, setHud] = useState<HudState | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const pickedRef = useRef<string | null>(null);
  pickedRef.current = picked;
  const [hint, setHint] = useState(true);
  const [soundOn, setSoundOn] = useState(false);
  // On small screens the commands and book of deeds start folded away.
  const [panels, setPanels] = useState(() => typeof window === 'undefined' || window.matchMedia('(min-width: 761px)').matches);

  const onStations = useMemo(
    () => (door: Station) => {
      doorRef.current = door;
      if (!simRef.current) simRef.current = createSim(door, loadSaved());
    },
    [],
  );

  // Keep his life in this browser, so a returning visitor continues it.
  useEffect(() => {
    const save = () => simRef.current && saveSim(simRef.current);
    const id = setInterval(save, 3000);
    window.addEventListener('pagehide', save);
    return () => {
      clearInterval(id);
      window.removeEventListener('pagehide', save);
    };
  }, []);

  // The first-visit hint fades after a while or once the visitor zooms.
  useEffect(() => {
    const id = setTimeout(() => setHint(false), 9000);
    return () => clearTimeout(id);
  }, []);

  // Dev-only handle for debugging/testing, e.g. __ahmad.current.T += 24 * 10
  useEffect(() => {
    if (import.meta.env.DEV) Object.assign(window, { __ahmad: simRef, __zoom: zoom, __api: api });
  }, []);

  // Refresh the HUD a few times a second from the simulation.
  useEffect(() => {
    const id = setInterval(() => {
      const s = simRef.current;
      if (!s) return;
      const h = hourOf(s.T);
      const activity =
        s.mode === 'judgement'
          ? 'Standing before his Lord'
          : s.mode === 'walking'
            ? `On his way — ${s.task?.label.toLowerCase()}`
            : s.mode === 'doing' || s.mode === 'sleeping'
              ? s.task!.label
              : 'Waiting for the next command';
      setHud({
        day: dayOf(s.T),
        time: clock(s.T),
        age: Math.floor(ageOf(s.T)),
        fatherAge: Math.floor(ageOf(s.T) + FATHER_AGE_GAP),
        motherAge: Math.floor(ageOf(s.T) + MOTHER_AGE_GAP),
        family: familySummary(ageOf(s.T)),
        isNight: h < 5.5 || h > 18.6,
        weather: rainAt(s.dayIndex, h) > 0.1 ? '🌧 Raining' : h < 5.5 || h > 18.6 ? '✦ Clear night' : '☀ Sunny',
        activity,
        today: { ...s.today },
        deeds: { ...s.deeds },
        total: s.total,
        log: s.log.slice(0, 6),
        life: THREE.MathUtils.clamp((ageOf(s.T) - START_AGE) / (JUDGEMENT_AGE - START_AGE), 0, 1),
        judgement: s.mode === 'judgement',
        speed: s.speed,
        paused: s.paused,
        zoom: zoom.current.target,
        inSpace: zoom.current.z > 0.08,
        season: (() => {
          const k = SEASONS[seasonIndex(seasonAt(s.dayIndex, h))];
          return `${k.icon} ${k.name}`;
        })(),
        info: pickedRef.current ? (api.current?.describe(pickedRef.current) ?? null) : null,
      });
    }, 200);
    return () => clearInterval(id);
  }, []);

  // Scroll or pinch to zoom between the garden and space; drag to turn around the solar
  // system; tap someone in the garden to meet them.
  useEffect(() => {
    const el = wrapper.current!;
    const onHud = (e: Event) => !!(e.target as HTMLElement).closest('.hud, .info-card, .hint');
    const zoomBy = (amount: number) => {
      const Z = zoom.current;
      Z.target = THREE.MathUtils.clamp(Z.target + amount, 0, 1);
      if (Z.target > 0) setHint(false);
    };
    const onWheel = (e: WheelEvent) => {
      if (onHud(e)) return;
      e.preventDefault();
      zoomBy(e.deltaY * 0.0012);
    };
    const pointers = new Map<number, { x: number; y: number }>();
    const spread = () => {
      const [a, b] = [...pointers.values()];
      return Math.hypot(a.x - b.x, a.y - b.y);
    };
    let pinch: number | null = null;
    let tap: { x: number; y: number; t: number } | null = null;
    const onDown = (e: PointerEvent) => {
      if (onHud(e)) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        /* pointer already gone */
      }
      tap = pointers.size === 1 ? { x: e.clientX, y: e.clientY, t: performance.now() } : null;
      pinch = pointers.size === 2 ? spread() : null;
    };
    const onMove = (e: PointerEvent) => {
      const prev = pointers.get(e.pointerId);
      if (!prev) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 8) tap = null;
      if (pointers.size >= 2) {
        const d = spread();
        if (pinch && d > 0) zoomBy(-Math.log(d / pinch) * 0.45); // fingers apart = closer
        pinch = d;
      } else if (zoom.current.z >= 0.2) {
        zoom.current.azimuth -= (e.clientX - prev.x) * 0.006;
      }
    };
    const onUp = (e: PointerEvent) => {
      if (!pointers.delete(e.pointerId)) return;
      pinch = pointers.size === 2 ? spread() : null;
      if (tap && pointers.size === 0 && performance.now() - tap.t < 500) {
        const who = api.current?.pick(e.clientX, e.clientY) ?? null;
        setPicked(who);
        if (who) setHint(false);
      }
      tap = null;
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
    };
  }, []);
  const goTo = (z: number) => (zoom.current.target = z);

  const setSpeed = (speed: number) => simRef.current && (simRef.current.speed = speed);
  const togglePause = () => simRef.current && (simRef.current.paused = !simRef.current.paused);
  const restart = () => {
    if (!doorRef.current) return;
    simRef.current = createSim(doorRef.current);
    saveSim(simRef.current);
  };
  const toggleSound = async () => {
    const snd = api.current?.sound;
    if (!snd) return;
    if (snd.enabled) await snd.disable();
    else await snd.enable();
    setSoundOn(snd.enabled);
  };

  if (!hasWebGL)
    return (
      <div className="garden-wrap no-webgl">
        <p>
          Ahmad's Garden needs WebGL, which is turned off or unavailable in this browser.
          <br />
          Try another browser, or enable hardware acceleration in your browser settings.
        </p>
      </div>
    );

  return (
    <div className={`garden-wrap${panels ? ' panels-open' : ''}`} ref={wrapper}>
      {/* Invisible: drives the frame loop and measures the view (kept outside the scaled stage). */}
      <Canvas orthographic camera={{ position: [10, 10, 10], zoom: 40, near: -100, far: 100 }}>
        <GardenScene
          haze={haze}
          zoom={zoom}
          stage={stage}
          spaceStage={spaceStage}
          spaceHosts={spaceHosts}
          simRef={simRef}
          wrapper={stage}
          skyHost={skyHost}
          svgHost={svgHost}
          fxHost={fxHost}
          onStations={onStations}
          api={api}
        />
      </Canvas>
      {/* Space: starfield & Milky Way, the Sun and planets, labels. */}
      <div className="space-stage" ref={spaceStage}>
        <div className="garden-layer" ref={spaceBack} />
        <div className="garden-layer" ref={spaceWorld} />
        <div className="garden-layer" ref={spaceFront} />
      </div>
      {/* The garden; it shrinks into its spot on the Earth when you zoom out. */}
      <div className="garden-stage" ref={stage}>
        <div className="garden-layer" ref={skyHost} />
        <div className="garden-layer" ref={svgHost} />
        {/* Atmosphere: haze over the far side of the garden, a soft vignette and fine grain. */}
        <div className="garden-layer haze" ref={haze} />
        <div className="garden-layer vignette" />
        <div className="garden-layer grain" />
        <div className="garden-layer" ref={fxHost} />
      </div>

      {hud && (
        <>
          <div className="hud hud-status">
            <div className="hud-title">Ahmad</div>
            <div className="hud-big">
              {hud.isNight ? '☾' : '☀'} {hud.time}
            </div>
            <div className="hud-row">
              Day {hud.day} · Age {hud.age} · {hud.weather}
            </div>
            <div className="hud-row">
              Father {hud.fatherAge} · Mother {hud.motherAge}
            </div>
            <div className="hud-row">{hud.family}</div>
            <div className="hud-row">{hud.season} · one season each day</div>
            <div className="hud-activity">{hud.activity}</div>
            <button className="panels-toggle" onClick={() => (setPanels((p) => !p), setHint(false))}>
              {panels ? 'Hide panels' : '☰ Commands & deeds'}
            </button>
          </div>

          <div className="hud hud-commands" hidden={hud.judgement}>
            <div className="hud-title">Commands from Allah</div>
            <ul>
              {COMMANDS.map((c) => {
                const done = Math.min(hud.today[c.id], c.perDay);
                return (
                  <li key={c.id} className={done >= c.perDay ? 'done' : ''}>
                    <span className="dots">
                      {Array.from({ length: c.perDay }, (_, i) => (
                        <i key={i} className={i < done ? 'on' : ''} />
                      ))}
                    </span>
                    <span className="cmd">{c.text}</span>
                    <span className="count">{hud.deeds[c.id]}</span>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="hud hud-deeds">
            <div className="hud-title">Book of deeds</div>
            <div className="hud-big">{hud.total} good deeds</div>
            <ol>
              {hud.log.map((e, i) => (
                <li key={`${e.day}-${e.time}-${i}`}>
                  <span>
                    Day {e.day} · {e.time}
                  </span>{' '}
                  {e.text}
                </li>
              ))}
            </ol>
          </div>

          <div className="hud hud-bottom">
            <div className="judgement-label">
              <span>Day of Judgement approaches</span>
              <span>
                {Math.round(hud.life * 100)}% · age {hud.age} / {JUDGEMENT_AGE}
              </span>
            </div>
            <div className="judgement-bar">
              <div style={{ width: `${hud.life * 100}%` }} />
            </div>
            <div className="controls">
              <button onClick={togglePause}>{hud.paused ? 'Play' : 'Pause'}</button>
              {SPEEDS.map((sp) => (
                <button key={sp} className={hud.speed === sp ? 'active' : ''} onClick={() => setSpeed(sp)}>
                  {sp}×
                </button>
              ))}
              <button onClick={restart}>Restart</button>
              <button className={soundOn ? 'active' : ''} onClick={toggleSound} title="Birdsong, crickets, rain and a chime at prayer times">
                {soundOn ? '🔊 Sound on' : '🔇 Sound off'}
              </button>
            </div>
            <div className="controls views">
              {(
                [
                  ['🌿 Garden', 0],
                  ['🌍 Earth & Moon', 0.5],
                  ['☀ Solar system', 1],
                ] as const
              ).map(([label, z]) => (
                <button key={label} className={Math.abs(hud.zoom - z) < 0.15 ? 'active' : ''} onClick={() => goTo(z)}>
                  {label}
                </button>
              ))}
            </div>
          </div>

          {hint && !hud.inSpace && (
            <div className="hint" onClick={() => setHint(false)}>
              <b>Scroll or pinch</b> to fly out into space · <b>tap anyone</b> in the garden to meet them
            </div>
          )}

          {hud.info && !hud.inSpace && (
            <div className="info-card">
              <button className="close" onClick={() => setPicked(null)} aria-label="Close">
                ×
              </button>
              <div className="hud-title">{hud.info.title}</div>
              {hud.info.lines.map((l) => (
                <div key={l} className="hud-row">
                  {l}
                </div>
              ))}
            </div>
          )}

          {hud.inSpace && (
            <div className="space-caption">
              The Earth turns once each day, so the garden faces the Sun at noon · the planets move with Ahmad's years (1.5 years each day) ·
              scroll or pinch to zoom, drag to turn
            </div>
          )}

          {hud.judgement && (
            <div className="judgement-modal">
              <div className="judgement-card">
                <div className="hud-title">The Day of Judgement</div>
                <h2>Ahmad's book of deeds</h2>
                <p className="muted">
                  He lived {JUDGEMENT_AGE - START_AGE} years in the garden, following the commands of his Lord.
                </p>
                <ul>
                  {COMMANDS.map((c) => (
                    <li key={c.id}>
                      <span>{c.text}</span>
                      <b>{hud.deeds[c.id]}</b>
                    </li>
                  ))}
                </ul>
                <div className="judgement-total">{hud.total} good deeds</div>
                <blockquote>
                  “So whoever does an atom's weight of good will see it.”
                  <cite>— Quran 99:7</cite>
                </blockquote>
                <button className="primary" onClick={restart}>
                  Begin a new life
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
