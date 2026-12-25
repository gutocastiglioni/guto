/** Robô humanoide branco de casa: placas lisas sobre miolo preto, visor escuro. Anda com os pés presos no piso. */
import * as THREE from 'three';
import { Face, shell, limb, axle, fuse, armored, kit, plant, footAt, STANCE, WHITE, GREY, drawn } from './parts.js';
import { Rig } from './rig.js';
import { turnOf } from './physics.js';

const HIP = 0.9;
const THIGH = 0.41;
const SHIN = 0.41;
const ANKLE = 0.075;
const ARM = 0.29;
const FOREARM = 0.25;
const DARK = '#1d2024';
const STEEL = '#767d85';
const COPPER = '#b4622d';

/** Miolo de um membro: haste, pistão e fio. */
const bones = (len, r) => [
  [new THREE.CylinderGeometry(r * 0.42, r * 0.42, len, 10), STEEL, [0, -len / 2, 0]],
  [new THREE.CylinderGeometry(r * 0.3, r * 0.3, len * 0.62, 8), DARK, [0, -len * 0.42, r * 0.62]],
  [new THREE.CylinderGeometry(r * 0.12, r * 0.12, len * 0.9, 6), COPPER, [r * 0.55, -len / 2, -r * 0.3], [0, 0, 0.08]],
];

/** Malhas do corpo na cor de juntas `trim`. */
const build = (trim) => ({
  pelvis: fuse([[shell(0.3, 0.2, 0.21), WHITE], [shell(0.21, 0.24, 0.17), trim, [0, 0.12, 0]], [axle(0.062, 0.3), trim, [0, -0.04, 0]]]),
  chest: armored(
    [[shell(0.4, 0.4, 0.25, 0.62), WHITE, [0, 0.24, 0]], [shell(0.3, 0.2, 0.2), WHITE, [0, 0.07, 0.005]]],
    [[shell(0.24, 0.26, 0.1, 0.5), GREY, [0, 0.25, -0.105]], [axle(0.05, 0.47), trim, [0, 0.36, 0]], [new THREE.CylinderGeometry(0.052, 0.062, 0.13, 18), trim, [0, 0.47, 0]]],
    [
      [shell(0.2, 0.36, 0.13, 0.6), DARK, [0, 0.2, -0.01]], [new THREE.CylinderGeometry(0.045, 0.052, 0.11, 20), STEEL, [0, 0.33, 0.06], [Math.PI / 2, 0, 0]],
      ...[0.1, 0.17, 0.24].flatMap((y) => [[new THREE.TorusGeometry(0.105, 0.009, 6, 20, Math.PI), STEEL, [0, y, 0], [Math.PI / 2, 0, 0]]]),
      ...[-1, 1].map((s) => [new THREE.CylinderGeometry(0.008, 0.008, 0.3, 6), COPPER, [0.075 * s, 0.2, 0.05], [0, 0, 0.12 * s]]),
    ],
  ),
  belt: fuse([[new THREE.TorusGeometry(0.036, 0.006, 8, 28), WHITE, [0, 0.33, 0.122]]]),
  ears: fuse([1, -1].map((s) => [new THREE.TorusGeometry(0.03, 0.006, 8, 24).rotateY(Math.PI / 2), WHITE, [0.111 * s, 0.11, -0.01]])),
  band: fuse([[new THREE.TorusGeometry(0.0515, 0.007, 8, 28).rotateX(Math.PI / 2), WHITE, [0, -0.17, 0]]]),
  head: armored(
    [[shell(0.205, 0.265, 0.235, 0.8), WHITE, [0, 0.115, 0]]],
    [[shell(0.182, 0.2, 0.2, 0.75), '#08090b', [0, 0.12, 0.028]], [axle(0.036, 0.222), GREY, [0, 0.11, -0.01]]],
    [[shell(0.13, 0.2, 0.15, 0.7), DARK, [0, 0.12, -0.04]], [new THREE.TorusGeometry(0.07, 0.008, 6, 20), COPPER, [0, 0.13, -0.075]], [new THREE.CylinderGeometry(0.004, 0.004, 0.12, 6), STEEL, [0.05, 0.25, -0.03], [0, 0, -0.3]]],
  ),
  upper: armored([[shell(0.135, 0.15, 0.145, 0.85), WHITE, [0, -0.01, 0]], [limb(ARM, 0.05, 0.054, 0.042), WHITE]], [[axle(0.043, 0.088), trim, [0, -ARM, 0]]],
    [[new THREE.SphereGeometry(0.05, 14, 10), DARK], [new THREE.CylinderGeometry(0.05, 0.05, 0.024, 18), DARK, [0, -0.17, 0]], ...bones(ARM, 0.045)]),
  fore: armored([[limb(FOREARM, 0.042, 0.05, 0.036), WHITE], [shell(0.09, 0.05, 0.06, 0.6), WHITE, [0, -FOREARM - 0.045, 0.02]]],
    [[new THREE.CylinderGeometry(0.03, 0.03, 0.05, 14), trim, [0, -FOREARM, 0]], [shell(0.085, 0.1, 0.095, 0.7), trim, [0, -FOREARM - 0.06, 0.004]]], bones(FOREARM, 0.042)),
  thigh: armored([[limb(THIGH, 0.078, 0.082, 0.058), WHITE]], [[axle(0.055, 0.112), trim, [0, -THIGH, 0]]], [[new THREE.SphereGeometry(0.056, 14, 10), DARK], ...bones(THIGH, 0.066)]),
  shin: armored([[limb(SHIN, 0.055, 0.064, 0.036), WHITE], [shell(0.09, 0.12, 0.06, 0.7), GREY, [0, -0.02, 0.04]]], [[axle(0.034, 0.08), trim, [0, -SHIN, 0]]], bones(SHIN, 0.052)),
  foot: fuse([[shell(0.1, 0.075, 0.25, 0.65), WHITE, [0, -0.03, 0.045]], [shell(0.105, 0.03, 0.262, 0.6), trim, [0, -0.06, 0.045]]]),
});

/**
 * Poses (rad e m): inclinação e giro do tronco, cabeça, ombros (x, z), cotovelos,
 * e o quadril: giro, quanto baixa e quanto avança.
 */
const GUARD = { lean: 0.12, twist: 0.2, nod: 0, lx: -0.8, lz: 0.16, le: -1.75, rx: -0.55, rz: -0.2, re: -1.95, hip: 0.12, low: 0.07, fwd: 0 };
const WALK = { lean: 0.05, twist: 0, nod: 0, lx: 0, lz: 0.1, le: -0.35, rx: 0, rz: -0.1, re: -0.35, hip: 0, low: 0.035, fwd: 0 };
const POSES = {
  jab: {
    windup: { ...GUARD, lean: -0.02, twist: -0.45, rx: 0.55, rz: -0.4, re: -2.15, hip: -0.35, low: 0.14, fwd: -0.09 },
    strike: { ...GUARD, lean: 0.32, twist: 0.5, lx: -0.5, le: -2.1, rx: -1.5, rz: 0.02, re: -0.06, hip: 0.5, low: 0.12, fwd: 0.18 },
  },
  slam: {
    windup: { lean: -0.32, twist: 0, nod: -0.15, lx: -2.85, lz: 0.2, le: -0.8, rx: -2.85, rz: -0.2, re: -0.8, hip: 0, low: 0.02, fwd: -0.12 },
    strike: { lean: 0.7, twist: 0, nod: -0.3, lx: -1.0, lz: -0.05, le: -0.12, rx: -1.0, rz: 0.05, re: -0.12, hip: 0, low: 0.24, fwd: 0.12 },
  },
};
const HURT = { lean: -0.06, twist: 0, nod: -0.1, lx: -0.45, lz: 0.4, le: -0.8, rx: -0.4, rz: -0.45, re: -0.8, hip: 0, low: 0.1, fwd: -0.04 };
/** A mesma pose do outro lado, para bater com o braço que sobrou. */
const mirror = (p) => ({ ...p, twist: -p.twist, hip: -p.hip, lx: p.rx, lz: -p.rz, le: p.re, rx: p.lx, rz: -p.lz, re: p.le });

export class Humanoid extends Rig {
  constructor(def) {
    super(def);
    const g = kit(`humanoid${def.trim}`, () => build(def.trim));
    this.hips = this.bone(this.frame, 0, HIP, 0, g.pelvis);
    this.spine = this.bone(this.hips, 0, 0.17, 0, g.chest, g.belt);
    this.head = this.bone(this.spine, 0, 0.5, 0, g.head, g.ears);
    this.face = new Face(def, [0.182, 0.2, 0.2, 0.75]);
    this.face.mesh.position.set(0, 0.12, 0.028);
    this.head.add(this.face.mesh);
    this.arms = [1, -1].map((s) => {
      const upper = this.bone(this.spine, 0.245 * s, 0.36, 0, g.upper, g.band);
      return { upper, fore: this.bone(upper, 0, -ARM, 0, g.fore) };
    });
    this.legs = [1, -1].map((s) => {
      const upper = this.bone(this.hips, 0.09 * s, -0.04, 0, g.thigh);
      upper.rotation.order = 'ZXY';
      const lower = this.bone(upper, 0, -THIGH, 0, g.shin);
      return { upper, lower, foot: this.bone(lower, 0, -SHIN, 0, g.foot), a: THIGH, b: SHIN, s };
    });
    this.core = this.hips;
    this.soles = [...this.legs.flatMap(({ lower, foot }) => [[foot, 0.07], [lower, 0.06]]), ...this.arms.map(({ fore }) => [fore, 0.05]), [this.head, 0.1]];
    this.moving = [this.hips, this.spine, this.head, ...this.arms.flatMap(Object.values), ...this.legs.flatMap(({ upper, lower, foot }) => [upper, lower, foot])];
    this.spring(this.hips, [0, 0.05, 0], 0.45);
    this.spring(this.spine, [0, 0.24, 0], 0.8);
    this.spring(this.head, [0, 0.12, 0], 1.25);
    for (const { upper, fore } of this.arms) { this.spring(upper, [0, -0.14, 0], 1.3); this.spring(fore, [0, -0.14, 0], 1.2); }
    this.tag();
    this.pose = { ...WALK };
  }

  /** Nome escrito no peito, como a marca de um robô de verdade. */
  tag() {
    this.badge = drawn(256, 48, (c) => {
      Object.assign(c, { fillStyle: '#3a4046', font: '700 36px system-ui, sans-serif', textAlign: 'center', textBaseline: 'middle' });
      c.fillText(this.def.name, 128, 25, 250);
    });
    if (!this.badge) return;
    this.print = new THREE.Mesh(new THREE.PlaneGeometry(0.25, 0.047), new THREE.MeshBasicMaterial({ map: this.badge, transparent: true, depthWrite: false }));
    this.print.position.set(0, 0.25, 0.129);
    this.spine.add(this.print);
  }

  /** Membro que cai: o braço do lado do golpe; só um, para ele ainda lutar. */
  limb(at) { return this.arms.some(({ upper }) => this.lost.has(upper)) ? null : this.nearest(at, this.arms.map(({ upper }) => upper)); }

  /** Pescoço quebrado: a cabeça pende para o lado do golpe. */
  crack(side) {
    this.dangle(this.head, [0.35, 0, side * 0.75]);
    this.wounds.push(this.head);
  }

  /** Pedaços do desmonte, das pontas para o centro. */
  fragments() {
    return [this.head, ...this.arms.flatMap(({ upper, fore }) => (Math.random() < 0.5 ? [fore, upper] : [upper])),
      ...this.legs.flatMap(({ upper, lower }) => (Math.random() < 0.6 ? [lower, upper] : [upper])), this.spine, this.hips];
  }

  /** Pontos, hastes e correntes do corpo mole. */
  skeleton() {
    const [L, R] = this.arms, [l, r] = this.legs;
    const mid = (p, q) => p.clone().add(q).multiplyScalar(0.5);
    const { scale } = this.def;
    const up = (P) => mid(P.sl, P.sr).sub(mid(P.hl, P.hr));
    const chain = (node, to, rest = [0, -1, 0]) => ({ node, to, rest });
    return {
      points: {
        hl: [this.hips, [0.09, -0.04, 0], 0.1], hr: [this.hips, [-0.09, -0.04, 0], 0.1],
        sl: [this.spine, [0.17, 0.36, 0], 0.11], sr: [this.spine, [-0.17, 0.36, 0], 0.11], top: [this.head, [0, 0.16, 0], 0.11],
        el: [L.fore, [0, 0, 0], 0.045], er: [R.fore, [0, 0, 0], 0.045], wl: [L.fore, [0, -FOREARM - 0.05, 0], 0.045], wr: [R.fore, [0, -FOREARM - 0.05, 0], 0.045],
        kl: [l.lower, [0, 0, 0], 0.06], kr: [r.lower, [0, 0, 0], 0.06], fl: [l.foot, [0, 0, 0], 0.06], fr: [r.foot, [0, 0, 0], 0.06],
      },
      sticks: [
        ['hl', 'hr'], ['sl', 'sr'], ['hl', 'sl', 0.94], ['hr', 'sr', 0.94], ['hl', 'sr', 0.94], ['hr', 'sl', 0.94], ['top', 'sl', 0.85], ['top', 'sr', 0.85], ['top', 'hl', 0.86], ['top', 'hr', 0.86],
        ['sl', 'el'], ['el', 'wl'], ['sr', 'er'], ['er', 'wr'], ['hl', 'kl'], ['kl', 'fl'], ['hr', 'kr'], ['kr', 'fr'],
      ],
      // joelho e cotovelo só dobram para o lado certo; joelhos não se atravessam
      joints: (P) => {
        const [hl, hr, sl, sr] = ['hl', 'hr', 'sl', 'sr'].map(P);
        const front = hl.clone().sub(hr).cross(sl.clone().sub(hl)).normalize();
        for (const [top, joint, end, way] of [['hl', 'kl', 'fl', 1], ['hr', 'kr', 'fr', 1], ['sl', 'el', 'wl', -1], ['sr', 'er', 'wr', -1]]) {
          const [t, j, e] = [P(top), P(joint), P(end)];
          if (!j || !e) continue;
          const wrong = (j.clone().sub(t).dot(front) - e.clone().sub(t).dot(front) / 2) * way;
          if (wrong < 0) { j.addScaledVector(front, -wrong * way * 0.4); e.addScaledVector(front, wrong * way * 0.4); }
        }
        const across = P('kl').clone().sub(P('kr')), d = across.length() || 1e-3, room = 0.13 * scale;
        if (d < room) { across.multiplyScalar((room - d) / d / 2); P('kl').add(across); P('kr').sub(across); }
      },
      core: (P) => {
        const y = up(P).normalize();
        return { node: this.hips, position: mid(P.hl, P.hr).addScaledVector(y, 0.04 * scale), quaternion: turnOf(P.hl.clone().sub(P.hr), y) };
      },
      chains: [
        { node: this.spine, to: 'sl', turned: (P) => turnOf(P.sl.clone().sub(P.sr), up(P)) },
        chain(this.head, 'top', [0, 1, 0]),
        chain(L.upper, 'el'), chain(L.fore, 'wl'), chain(R.upper, 'er'), chain(R.fore, 'wr'),
        chain(l.upper, 'kl'), chain(l.lower, 'fl'), chain(r.upper, 'kr'), chain(r.lower, 'fr'),
      ],
    };
  }

  /** Para onde vai olhar ao levantar: de costas, os pés; de bruços, a cabeça. */
  heading(q) {
    const y = new THREE.Vector3(0, 1, 0).applyQuaternion(q), z = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
    const s = z.y > 0 ? -1 : 1;
    return Math.atan2(y.x * s, y.z * s);
  }

  /** Pose que o corpo procura agora. */
  wanted({ state, k, fight }, speed, stride) {
    const set = POSES[this.def.attack];
    const oneArmed = this.def.attack === 'jab' && this.lost.has(this.arms[1].upper);
    let act = set[state];
    if (state === 'recover' && k < 0.18) act = set.strike;
    if (act) return oneArmed ? mirror(act) : act;
    if (state === 'hurt') return HURT;
    if (state === 'rise') return { ...GUARD, lean: 0.12 + 0.75 * (1 - k), low: 0.07 + 0.36 * (1 - k), lx: -0.6, le: -0.6, rx: -0.6, re: -0.6 };
    const beat = Math.sin(this.time * 5.2);
    if (fight) return { ...GUARD, lean: GUARD.lean + 0.03 * beat, low: GUARD.low + 0.018 * beat, le: GUARD.le + 0.08 * Math.sin(this.time * 2.6), re: GUARD.re - 0.08 * Math.sin(this.time * 2.6 + 1) };
    const bend = -0.35 - 0.3 * speed;
    return { ...WALK, lean: 0.03 + 0.06 * speed + 0.02 * Math.sin(this.time * 2.2), twist: 0.3 * stride, hip: -0.16 * stride, lx: 0.6 * stride, rx: -0.6 * stride, le: bend - 0.25 * Math.max(0, -stride), re: bend - 0.25 * Math.max(0, stride) };
  }

  /**
   * @param {number} dt segundos
   * @param {{state: string, k: number, ahead: number, aside: number, fight: boolean, pull?: {x: number, z: number}}} s
   *   k = 0..1 do estado; ahead/aside = velocidade no referencial do corpo (m/s); fight = perto do alvo; pull = aceleração do corpo
   */
  animate(dt, s) {
    const { state, fight, pull = { x: 0, z: 0 } } = s;
    const { ahead, aside } = this.stride(dt, s);
    const { scale } = this.def;
    const speed = Math.hypot(ahead, aside) / scale;
    const step = Math.min(0.72, 0.2 + 0.24 * speed);
    this.phase += (dt * speed * STANCE) / step;
    this.time += dt;
    this.flex(dt, pull);
    const moving = Math.min(1, speed / 0.5);
    const cycle = this.phase * Math.PI * 2;

    const want = this.wanted(s, speed, Math.cos(cycle) * moving);
    const rate = 1 - Math.exp(-dt * (state === 'strike' ? 30 : state === 'hurt' ? 18 : 11));
    const p = this.pose;
    for (const key of Object.keys(p)) p[key] += (want[key] - p[key]) * rate;

    // o peso passa para o pé de apoio: quadril vai para o lado dele, sobe no meio do passo e cai na troca
    const over = Math.cos(cycle - 0.6 * Math.PI) * moving;
    const idle = fight && state === 'chase' ? Math.sin(this.time * 2.6) * 0.03 * (1 - moving) : 0;
    const { p: knock } = this.knock;
    this.hips.position.set(over * 0.03 + idle + knock.x, HIP - p.low - 0.02 * moving + 0.018 * moving * Math.cos(2 * cycle - 1.2 * Math.PI) + knock.y, p.fwd + knock.z);
    this.hips.rotation.set(p.lean * 0.25, p.hip, -over * 0.06);
    this.bend(this.hips);
    this.spine.rotation.set(p.lean * 0.85, p.twist, over * 0.07);
    this.head.rotation.set(p.nod - p.lean * 0.7, -(p.twist + p.hip) * 0.85, 0);
    const [L, R] = this.arms;
    for (const [node, x, z] of [[L.upper, p.lx, p.lz], [L.fore, p.le, 0], [R.upper, p.rx, p.rz], [R.fore, p.re, 0]]) {
      if (this.lost.has(node)) continue; // braço caído já não é deste corpo
      node.rotation.set(x, 0, z);
      this.bend(node);
    }
    this.bend(this.spine);
    this.bend(this.head);

    const dir = speed > 0.01 ? { z: ahead / scale / speed, x: aside / scale / speed } : { z: 0, x: 0 };
    this.legs.forEach((leg, i) => {
      const { along, up } = footAt(this.phase + i * 0.5, step, 0.05 + 0.03 * speed);
      const wide = state === 'chase' && !fight ? 0.35 : 1;
      const stand = leg.s * 0.14 * (1 - moving) * wide;
      const turned = plant(this.hips, leg, (0.105 + 0.03 * wide) * leg.s + along * dir.x * moving, ANKLE + up * moving, along * dir.z * moving + stand);
      leg.foot.rotation.set(-turned - this.hips.rotation.x + up * moving * 1.6, 0, 0);
    });
  }

  dispose() {
    super.dispose();
    this.badge?.dispose();
    this.print?.geometry.dispose();
    this.print?.material.dispose();
  }
}
