// Ahmad's wife and children. They live with him in the house, join him for prayer,
// Quran, meals, visits to his parents and an evening game, and otherwise get on with
// their own day (she sweeps or reads, the children play). Children are born as the
// years pass, are carried while they are babies, and grow up.

import * as THREE from 'three';
import { createHuman, HUMAN_COLORS, type HumanRig } from '../models/human.js';
import type { Station, StationName } from '../models/garden.js';
import { addGait, applyPose, prayerPose, SEATED, SIT_GROUND, standing, type Pose } from './pose';
import type { Activity } from './life';

export const WIFE = { id: 'wife', name: 'Aisha', ageGap: -2 };
export const CHILDREN = [
  {
    id: 'son',
    name: 'Yusuf',
    bornAtAge: 22, // Ahmad's age when he is born (day 2, morning)
    style: 'boy' as const,
    colors: { ...HUMAN_COLORS, tunic: '#9cc3e6', trousers: '#4c5a6e', cap: '#ffffff', skin: '#c68a5e' },
    announce: 'Alhamdulillah, a baby boy! His name is Yusuf',
    note: 'Blessed with a son, Yusuf',
  },
  {
    id: 'daughter',
    name: 'Fatima',
    bornAtAge: 25, // day 4, morning
    style: 'woman' as const,
    colors: { ...HUMAN_COLORS, tunic: '#f08aa5', trousers: '#f08aa5', shoes: '#7a3f4f', cap: '#ffd36b', skin: '#c99068' },
    announce: 'Alhamdulillah, a baby girl! Her name is Fatima',
    note: 'Blessed with a daughter, Fatima',
  },
];
const WIFE_COLORS = { ...HUMAN_COLORS, name: 'wife', tunic: '#2f8f7a', trousers: '#2f8f7a', shoes: '#3b2f2a', cap: '#efe0bf', skin: '#c99068' };

const BABY_AGE = 2; // carried by their mother until this age
const PLAY_AGE = 2.5; // old enough to play catch
const PRAY_AGE = 7; // prays in the row beside his father
const HELP_AGE = 9; // helps water the flowers

type Act = 'stand' | 'pray' | 'sitBench' | 'listen' | 'sitGround' | 'eat' | 'sweep' | 'read' | 'tend' | 'feed' | 'clap' | 'catch' | 'chat' | 'play';

interface Member {
  id: string;
  name: string;
  kind: 'wife' | 'child';
  rig: HumanRig;
  pos: THREE.Vector2;
  yaw: number;
  phase: number;
  gait: number;
  age: number;
  born: boolean;
  bornAtAge: number;
  playGoal: THREE.Vector2 | null;
  playWait: number;
}

interface Goal {
  x: number;
  z: number;
  yaw: number;
  act: Act;
}

export interface FamilyContext {
  dt: number; // real seconds (for damping)
  simDt: number; // real seconds × speed (for movement)
  t: number;
  hour: number;
  ahmadAge: number;
  judgement: boolean;
  ahmad: {
    x: number;
    z: number;
    yaw: number;
    hidden: boolean;
    /** Activity of his current task, whether he is still walking to it or doing it. */
    activity?: Activity;
    doing: boolean;
    progress: number;
    /** Where his current task takes place. */
    station?: Station;
  };
}

export interface FamilyOutput {
  /** Where Ahmad should look while playing catch, and how high to hold his arms. */
  look: THREE.Vector2 | null;
  arms: number | null;
  births: { name: string; announce: string; note: string }[];
}

const v2 = (x: number, z: number) => new THREE.Vector2(x, z);
const fwd = (yaw: number) => v2(Math.cos(yaw), -Math.sin(yaw));
const side = (yaw: number) => v2(Math.sin(yaw), Math.cos(yaw)); // 90° to the right of `fwd` (seen from above)
const yawTo = (from: THREE.Vector2, to: THREE.Vector2) => Math.atan2(-(to.y - from.y), to.x - from.x);
const shortestAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const at = (p: THREE.Vector2, yaw: number, act: Act): Goal => ({ x: p.x, z: p.y, yaw, act });

const HOME_DOOR = v2(-4.2, -1.4);
const SWEEP_SPOT = v2(-3.2, -0.7);
const PLAY_ZONE = { x0: -2.6, x1: 1.4, z0: -0.4, z1: 0.8 };
const BALL_FLIGHT = 0.9; // seconds per throw (at 1×)

export function createFamily(stations: Record<StationName, Station>) {
  const make = (id: string, name: string, kind: Member['kind'], rig: HumanRig, bornAtAge: number): Member => ({
    id,
    name,
    kind,
    rig,
    pos: HOME_DOOR.clone(),
    yaw: -Math.PI / 4,
    phase: Math.random() * 6,
    gait: 0,
    age: 0,
    born: kind === 'wife',
    bornAtAge,
    playGoal: null,
    playWait: 0,
  });

  const wifeRig = createHuman(WIFE_COLORS, { style: 'woman' });
  wifeRig.root.scale.setScalar(0.95);
  const wife = make(WIFE.id, WIFE.name, 'wife', wifeRig, -Infinity);
  const kids = CHILDREN.map((c) => make(c.id, c.name, 'child', createHuman({ ...c.colors, name: c.id }, { style: c.style }), c.bornAtAge));
  const members = [wife, ...kids];
  wife.pos.set(-3.6, -0.9);

  const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.11, 0), new THREE.MeshLambertMaterial({ color: '#ff5a4f', flatShading: true }));
  const ballRoot = new THREE.Group();
  ballRoot.add(ball);
  let ballT = 0;

  const mat = stations.mat;
  const qibla = mat.yaw!;
  const lookYaw = (st: Station) => st.yaw ?? (st.look ? yawTo(v2(...st.pos), v2(...st.look)) : 0);

  /** Where a member goes and what they do there, given what Ahmad is doing. */
  function goalFor(m: Member, ctx: FamilyContext, rank: number, players: Member[]): Goal {
    const A = ctx.ahmad;
    const aPos = v2(A.x, A.z);
    const act = A.activity;
    const isWife = m.kind === 'wife';
    const prays = m.age >= PRAY_AGE;

    if (act === 'pray') {
      const M = v2(...mat.pos);
      const behind = M.clone().addScaledVector(fwd(qibla), -1.3); // the women's row is behind
      if (isWife) return at(behind, qibla, A.doing ? 'pray' : 'stand');
      if (prays && m.id === 'son') return at(M.clone().addScaledVector(side(qibla), 0.95), qibla, A.doing ? 'pray' : 'stand');
      if (prays) return at(behind.clone().addScaledVector(side(qibla), 0.9), qibla, A.doing ? 'pray' : 'stand');
      return at(behind.clone().addScaledVector(side(qibla), 0.85 * (rank + 1)), qibla, 'sitGround');
    }

    if (act === 'read') {
      // Quran on the bench: she sits beside him, the children sit on the grass and listen.
      const B = stations.bench;
      const by = B.yaw!;
      if (isWife) return at(v2(...B.pos).addScaledVector(side(by), -0.55), by, A.doing ? 'listen' : 'stand');
      const spot = v2(...B.pos).addScaledVector(side(by), 1.0 + rank * 0.6).addScaledVector(fwd(by), 0.45);
      return at(spot, yawTo(spot, v2(...B.pos)), 'sitGround');
    }

    if (act === 'eat' && A.station) {
      const P = v2(...A.station.pos);
      const y = lookYaw(A.station);
      const spot = isWife ? P.clone().addScaledVector(side(y), -0.85) : P.clone().addScaledVector(side(y), 0.8 * (rank + 1)).addScaledVector(fwd(y), -0.2);
      return at(spot, y, A.doing ? 'eat' : 'stand');
    }

    if (act === 'visit') {
      const V = stations.parents;
      const y = lookYaw(V);
      const P = v2(...V.pos);
      if (isWife) return at(P.clone().addScaledVector(fwd(y), -0.6).addScaledVector(side(y), 0.5), y, 'chat');
      return at(P.clone().addScaledVector(fwd(y), 0.5).addScaledVector(side(y), 0.7 + rank * 0.55), y, 'chat');
    }

    if (act === 'wander' || (act === 'sleep' && !A.doing)) {
      // Walk along with him (also on the way home to sleep).
      const back = A.activity === 'sleep' ? -0.6 : -0.9;
      const off = isWife ? 0.65 : -0.65 * (rank + 1);
      return at(aPos.clone().addScaledVector(fwd(A.yaw), back).addScaledVector(side(A.yaw), off), A.yaw, 'stand');
    }

    if (act === 'play') {
      const L = stations.lawn;
      const P = v2(...L.pos);
      const base = lookYaw(L);
      const partners = players.length ? players : [wife];
      const idx = partners.indexOf(m);
      if (idx >= 0) {
        const spread = partners.length === 1 ? [0] : partners.map((_, i) => (i - (partners.length - 1) / 2) * 0.8);
        const spot = P.clone().addScaledVector(fwd(base + spread[idx]), 2.3);
        return at(spot, yawTo(spot, P), A.doing ? 'catch' : 'stand');
      }
      // Not a player: she watches and cheers.
      const spot = P.clone().addScaledVector(side(base), 0.5).addScaledVector(fwd(base), -1.0);
      return at(spot, yawTo(spot, P.clone().addScaledVector(fwd(base), 1)), A.doing ? 'clap' : 'stand');
    }

    if (act === 'feed' && !isWife) {
      const st = stations.pond;
      const P = v2(...st.pos);
      const y = lookYaw(st);
      return at(P.clone().addScaledVector(side(y), 0.75 * (rank + 1)).addScaledVector(fwd(y), -0.2), y, A.doing ? 'feed' : 'stand');
    }

    if (act === 'tend' && !isWife && m.age >= HELP_AGE) {
      const st = stations.flowers;
      const P = v2(...st.pos);
      const y = lookYaw(st);
      return at(P.clone().addScaledVector(side(y), 0.9 * (rank + 1)), y, A.doing ? 'tend' : 'stand');
    }

    // Their own day.
    if (isWife) {
      if (ctx.hour < 12) return at(SWEEP_SPOT, -Math.PI / 4 + Math.sin(ctx.t * 0.3) * 0.6, 'sweep');
      const B = stations.bench;
      return at(v2(...B.pos), B.yaw!, 'read');
    }
    // Children play: run to a spot, hop about, run somewhere else.
    if (!m.playGoal || (m.pos.distanceTo(m.playGoal) < 0.15 && (m.playWait -= ctx.simDt) < 0)) {
      m.playGoal = v2(THREE.MathUtils.randFloat(PLAY_ZONE.x0, PLAY_ZONE.x1), THREE.MathUtils.randFloat(PLAY_ZONE.z0, PLAY_ZONE.z1));
      m.playWait = THREE.MathUtils.randFloat(0.8, 2.2);
    }
    return at(m.playGoal, m.yaw, 'play');
  }

  // The first update only takes stock (a resumed life must not re-announce births).
  let started = false;
  function update(ctx: FamilyContext): FamilyOutput {
    const out: FamilyOutput = { look: null, arms: null, births: [] };
    const A = ctx.ahmad;
    const away = ctx.judgement || A.hidden;

    // Ages, births, growth.
    for (const m of members) {
      m.age = m.kind === 'wife' ? ctx.ahmadAge + WIFE.ageGap : ctx.ahmadAge - m.bornAtAge;
      const born = m.age >= 0;
      if (born && !m.born && ctx.simDt > 0 && started) {
        const c = CHILDREN.find((c) => c.id === m.id)!;
        out.births.push({ name: m.name, announce: c.announce, note: c.note });
        m.pos.copy(wife.pos);
      }
      m.born = born;
      if (born && !started && m.kind === 'child') m.pos.copy(wife.pos);
      if (m.kind === 'child') m.rig.root.scale.setScalar(0.3 + 0.62 * THREE.MathUtils.clamp(m.age / 16, 0, 1));
    }
    const walkers = kids.filter((k) => k.born && k.age >= BABY_AGE);
    const babies = kids.filter((k) => k.born && k.age < BABY_AGE);
    const players = walkers.filter((k) => k.age >= PLAY_AGE);

    // Ball game: the ball flies Ahmad → partner → Ahmad → next partner …
    const playing = A.activity === 'play' && A.doing && !away;
    const partners = players.length ? players : [wife];
    let ballInfo: { partner: Member; toPartner: boolean; u: number } | null = null;
    if (playing) {
      ballT += ctx.simDt;
      const k = Math.floor(ballT / BALL_FLIGHT);
      ballInfo = { partner: partners[Math.floor(k / 2) % partners.length], toPartner: k % 2 === 0, u: (ballT / BALL_FLIGHT) % 1 };
    } else ballT = 0;

    const handHeight = (m: Member) => 1.05 * m.rig.root.scale.x;
    const ranks = new Map<Member, number>();
    walkers.forEach((k, i) => ranks.set(k, i));

    for (const m of [wife, ...walkers]) {
      const g = goalFor(m, ctx, ranks.get(m) ?? 0, players);
      const goal = v2(g.x, g.z);
      if (away) {
        // Indoors: come back out of the front door when the day starts.
        m.pos.copy(HOME_DOOR).add(v2(Math.random() * 0.3, Math.random() * 0.3));
        m.rig.root.userData.hidden = true;
        continue;
      }
      m.rig.root.userData.hidden = false;

      const dist = m.pos.distanceTo(goal);
      let moving = false;
      if (dist > 0.12 && ctx.simDt > 0) {
        const grown = THREE.MathUtils.clamp(m.rig.root.scale.x, 0.3, 1);
        const speed = Math.min(3.6, (g.act === 'play' ? 2.2 : 1.6) * (0.6 + 0.4 * grown) + dist * 0.8);
        const desired = yawTo(m.pos, goal);
        const turn = shortestAngle(desired - m.yaw);
        m.yaw += turn * Math.min(1, ctx.simDt * 8);
        const step = Math.min(dist, speed * Math.max(0.2, Math.cos(turn)) * ctx.simDt);
        m.pos.addScaledVector(goal.clone().sub(m.pos).normalize(), step);
        m.phase += ctx.simDt * (6 + speed * 2);
        moving = true;
      } else if (ctx.simDt > 0) {
        m.yaw += shortestAngle(g.yaw - m.yaw) * Math.min(1, ctx.dt * 6);
      }
      m.gait = THREE.MathUtils.damp(m.gait, moving ? 1 : 0, 8, ctx.dt);

      // Pose.
      const pose: Pose = standing(m.kind === 'wife' ? -0.12 * THREE.MathUtils.clamp((m.age - 40) / 30, 0, 1) : 0);
      const arrived = !moving;
      const t = ctx.t + m.phase * 0.1;
      let hop = 0;
      if (arrived) {
        switch (g.act) {
          case 'pray':
            prayerPose(pose, A.progress);
            break;
          case 'sitGround':
            Object.assign(pose, SIT_GROUND, { arm: [0.5, 0.5], head: -0.05 });
            break;
          case 'listen':
            Object.assign(pose, SEATED, { arm: [0.45, 0.45], head: -0.1 });
            break;
          case 'read':
            Object.assign(pose, SEATED, { arm: [0.95, 0.95], head: -0.3 });
            break;
          case 'eat': {
            const reach = Math.sin(t * 2.5 + m.phase);
            pose.arm = [reach > 0 ? 2.6 : 1.7, 0.15];
            pose.head = reach > 0 ? 0.35 : -0.05;
            break;
          }
          case 'sweep':
            Object.assign(pose, { torso: -0.3, arm: [0.75 + Math.sin(t * 4) * 0.3, 0.6 + Math.sin(t * 4) * 0.3], head: -0.25 });
            break;
          case 'tend':
            Object.assign(pose, { torso: -0.4, arm: [1.0 + Math.sin(t * 2) * 0.15, 0.3], head: -0.25 });
            break;
          case 'feed':
            Object.assign(pose, { torso: -0.45, arm: [0.9 + Math.sin(t * 5) * 0.35, 0.2], head: -0.3 });
            break;
          case 'clap':
            pose.arm = [1.05 + Math.sin(t * 10) * 0.12, 1.05 - Math.sin(t * 10) * 0.12];
            break;
          case 'chat':
            pose.head = Math.sin(t * 2.2) * 0.06;
            pose.arm = [0.15 + Math.max(0, Math.sin(t * 1.3)) * 0.4, 0.1];
            break;
          case 'catch': {
            const b = ballInfo;
            const mine = b && b.partner === m;
            const ready = mine && ((b.toPartner && b.u > 0.55) || (!b.toPartner && b.u < 0.25));
            pose.arm = ready ? [1.35, 1.35] : [0.35, 0.35];
            if (mine && b.toPartner && b.u > 0.9) hop = 0.05;
            break;
          }
          case 'play':
            hop = Math.max(0, Math.sin(t * 7)) * 0.14 * (m.playWait > 0 ? 1 : 0);
            pose.arm = [0.6 + Math.sin(t * 7) * 0.4, 0.6 - Math.sin(t * 7) * 0.4];
            break;
        }
      } else if (g.act === 'play') {
        m.phase += ctx.simDt * 3; // children run, not walk
      }
      // She carries a baby in her arms (unless she is praying — then the baby sits beside her).
      const carrying = m === wife && babies.length > 0 && !(arrived && g.act === 'pray');
      if (carrying && !['eat', 'sweep', 'clap'].includes(g.act)) pose.arm = [0.95, 0.95];
      addGait(pose, m.phase, carrying ? m.gait * 0.6 : m.gait);
      applyPose(m.rig, pose, ctx.dt);

      m.rig.props.book.visible = arrived && g.act === 'read';
      m.rig.props.fruit.visible = arrived && g.act === 'eat';
      m.rig.props.can.visible = arrived && g.act === 'tend';
      m.rig.props.broom.visible = arrived && g.act === 'sweep';
      m.rig.root.position.set(m.pos.x, hop, m.pos.y);
      m.rig.root.rotation.y = m.yaw;
    }

    // Babies: in their mother's arms, or sitting beside her while she prays.
    babies.forEach((b, i) => {
      b.rig.root.userData.hidden = away;
      if (away) return;
      const wifePraying = A.activity === 'pray' && A.doing && wife.pos.distanceTo(v2(...mat.pos)) < 1.6;
      const pose: Pose = { ...standing(), ...SEATED, arm: [0.6, 0.6] };
      if (wifePraying) {
        const spot = wife.pos.clone().addScaledVector(side(wife.yaw), -0.6 - i * 0.4);
        b.pos.copy(spot);
        b.yaw = wife.yaw;
        b.rig.root.position.set(spot.x, 0, spot.y);
        Object.assign(pose, SIT_GROUND);
      } else {
        const hands = wife.rig.hands[0].getWorldPosition(new THREE.Vector3());
        const f = fwd(wife.yaw);
        b.pos.set(hands.x + f.x * 0.05, hands.z + f.y * 0.05);
        b.yaw = wife.yaw + Math.PI / 2;
        b.rig.root.position.set(b.pos.x, Math.max(0, hands.y - 0.4 * b.rig.root.scale.x), b.pos.y);
        pose.head = Math.sin(ctx.t * 1.5) * 0.1;
      }
      b.rig.root.rotation.y = b.yaw;
      applyPose(b.rig, pose, ctx.dt);
    });
    for (const k of kids) if (!k.born) k.rig.root.userData.hidden = true;
    started = true;

    // The ball and Ahmad's part in the game.
    ballRoot.userData.hidden = !ballInfo;
    if (ballInfo) {
      const { partner, toPartner, u } = ballInfo;
      const aHand = new THREE.Vector3(A.x, 1.15, A.z);
      const pHand = new THREE.Vector3(partner.pos.x, handHeight(partner) + 0.1, partner.pos.y);
      const [from, to] = toPartner ? [aHand, pHand] : [pHand, aHand];
      ballRoot.position.lerpVectors(from, to, u);
      ballRoot.position.y += Math.sin(u * Math.PI) * 1.1;
      ball.rotation.z -= ctx.simDt * 8;
      out.look = partner.pos.clone();
      out.arms = (toPartner && u < 0.25) || (!toPartner && u > 0.55) ? 1.35 : 0.35;
    }
    return out;
  }

  const speakers: Record<string, HumanRig> = Object.fromEntries(members.map((m) => [m.id, m.rig]));

  return {
    props: [...members.map((m) => m.rig.root), ballRoot] as THREE.Object3D[],
    speakers,
    update,
    /** The eldest child old enough to talk, for lines like greeting the grandparents. */
    /** Name, age and kind of each family member (for the info card). */
    members: () => members.map((m) => ({ id: m.id, name: m.name, kind: m.kind, age: m.age, born: m.born, rig: m.rig })),
    eldestSpeaker: () => kids.find((k) => k.born && k.age >= PLAY_AGE)?.id ?? null,
  };
}

/** e.g. "Wife Aisha 18 · Yusuf 3 · Fatima 1" */
export function familySummary(ahmadAge: number) {
  const parts = [`Wife ${WIFE.name} ${Math.floor(ahmadAge + WIFE.ageGap)}`];
  for (const c of CHILDREN) {
    const age = ahmadAge - c.bornAtAge;
    if (age >= 0) parts.push(`${c.name} ${Math.floor(age)}`);
  }
  if (parts.length === 1) parts.push('no children yet');
  return parts.join(' · ');
}
