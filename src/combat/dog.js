/** Cachorro-robô branco de quatro pernas: trota em diagonal, agacha e dá o bote; sem uma perna, manca. */
import * as THREE from 'three';
import { Face, shell, limb, axle, fuse, armored, kit, plant, footAt, STANCE, WHITE, GREY } from './parts.js';
import { Rig } from './rig.js';
import { turnOf } from './physics.js';

const HIP = 0.44;
const LEG = 0.25;
const PAW = 0.03;
const DARK = '#1d2024';
const STEEL = '#767d85';
const COPPER = '#b4622d';

const build = (trim) => ({
  body: armored(
    [[shell(0.25, 0.17, 0.66, 0.6), WHITE], [shell(0.2, 0.05, 0.42, 0.5), GREY, [0, 0.075, -0.05]]],
    [[shell(0.19, 0.1, 0.54, 0.6), trim, [0, -0.055, 0]], [axle(0.062, 0.31), trim, [0, -0.01, 0.23]], [axle(0.062, 0.31), trim, [0, -0.01, -0.23]]],
    [
      [shell(0.12, 0.1, 0.52, 0.6), DARK, [0, 0.02, 0]], [shell(0.1, 0.07, 0.2, 0.5), STEEL, [0, 0.06, -0.05]],
      ...[-0.15, -0.05, 0.05, 0.15].map((z) => [new THREE.TorusGeometry(0.075, 0.008, 6, 18), STEEL, [0, 0.01, z]]),
      ...[-1, 1].map((s) => [new THREE.CylinderGeometry(0.007, 0.007, 0.44, 6), COPPER, [0.05 * s, 0.065, 0], [Math.PI / 2, 0, 0]]),
    ],
  ),
  strip: fuse([[shell(0.03, 0.02, 0.3, 0.5), WHITE, [0, 0.1, -0.05]]]),
  head: armored(
    [[shell(0.2, 0.15, 0.22, 0.65), WHITE, [0, 0.07, 0.07]], [shell(0.035, 0.1, 0.06, 0.7), WHITE, [0.078, 0.16, 0.03], [0, 0, -0.2]], [shell(0.035, 0.1, 0.06, 0.7), WHITE, [-0.078, 0.16, 0.03], [0, 0, 0.2]]],
    [[new THREE.CylinderGeometry(0.04, 0.05, 0.14, 16), trim, [0, 0.02, -0.03], [0.7, 0, 0]], [shell(0.176, 0.118, 0.14, 0.65), '#08090b', [0, 0.07, 0.118]]],
    [[shell(0.12, 0.1, 0.16, 0.65), DARK, [0, 0.07, 0.04]], ...[-1, 1].map((s) => [new THREE.CylinderGeometry(0.005, 0.005, 0.09, 6), STEEL, [0.05 * s, 0.14, 0.03], [0, 0, -0.25 * s]])],
  ),
  upper: armored([[shell(0.09, 0.15, 0.13, 0.75), WHITE, [0, -0.02, 0]], [limb(LEG, 0.045, 0.046, 0.032), WHITE]], [[axle(0.034, 0.07), trim, [0, -LEG, 0]]],
    [[new THREE.SphereGeometry(0.045, 12, 8), DARK], [new THREE.CylinderGeometry(0.018, 0.018, LEG, 10), STEEL, [0, -LEG / 2, 0]], [new THREE.CylinderGeometry(0.011, 0.011, LEG * 0.7, 8), DARK, [0, -LEG * 0.45, 0.028]]]),
  lower: fuse([[limb(LEG, 0.03, 0.026, 0.019), GREY], [new THREE.SphereGeometry(0.03, 14, 10), trim, [0, -LEG, 0]]]),
});

export class Dog extends Rig {
  constructor(def) {
    super(def);
    const g = kit(`dog${def.trim}`, () => build(def.trim));
    this.body = this.bone(this.frame, 0, HIP, 0, g.body, g.strip);
    this.head = this.bone(this.body, 0, 0.03, 0.34, g.head);
    this.face = new Face(def, [0.176, 0.118, 0.14, 0.65]);
    this.face.mesh.position.set(0, 0.07, 0.118);
    this.head.add(this.face.mesh);
    // trote: diagonais juntas
    this.legs = [[1, 1, 0], [-1, 1, 0.5], [1, -1, 0.5], [-1, -1, 0]].map(([x, z, offset], i) => {
      const upper = this.bone(this.body, 0.155 * x, -0.01, 0.23 * z, g.upper);
      upper.rotation.order = 'ZXY';
      return { upper, lower: this.bone(upper, 0, -LEG, 0, g.lower), a: LEG, b: LEG, side: -1, x, z, offset, i };
    });
    this.core = this.body;
    this.soles = [...this.legs.flatMap(({ lower }) => [[lower, 0.035], [lower, PAW, [0, -LEG, 0]]]), [this.head, 0.08]];
    this.moving = [this.body, this.head, ...this.legs.flatMap(({ upper, lower }) => [upper, lower])];
    this.spring(this.body, [0, 0.03, 0], 0.6);
    this.spring(this.head, [0, 0.08, 0.07], 1.2);
    this.low = 0;
    this.pitch = 0;
  }

  /** Perna que falta, se faltar. */
  get gap() { return this.legs.find(({ upper }) => this.lost.has(upper)); }

  /** Membro que cai: a perna mais perto do golpe; só uma, para ele ainda andar. */
  limb(at) { return this.gap ? null : this.nearest(at, this.legs.map(({ upper }) => upper)); }

  crack(side) {
    this.dangle(this.head, [0.3, side * 0.35, side * 0.5]);
    this.wounds.push(this.head);
  }

  fragments() { return [this.head, ...this.legs.flatMap(({ upper, lower }) => (Math.random() < 0.4 ? [lower, upper] : [upper])), this.body]; }

  skeleton() {
    const points = { nose: [this.head, [0, 0.07, 0.15], 0.08] };
    const sticks = [['h0', 'h1'], ['h2', 'h3'], ['h0', 'h2'], ['h1', 'h3'], ['h0', 'h3'], ['h1', 'h2'], ['nose', 'h0', 0.8], ['nose', 'h1', 0.8], ['nose', 'h2', 0.85], ['nose', 'h3', 0.85]];
    const chains = [{ node: this.head, to: 'nose', rest: [0, 0.07, 0.15] }];
    for (const { upper, lower, i, x, z } of this.legs) {
      points[`h${i}`] = [this.body, [0.13 * x, 0, 0.23 * z], 0.085];
      points[`k${i}`] = [lower, [0, 0, 0], 0.035];
      points[`f${i}`] = [lower, [0, -LEG, 0], 0.03];
      sticks.push([`h${i}`, `k${i}`], [`k${i}`, `f${i}`], [`h${i}`, `f${i}`, 0.4]);
      chains.push({ node: upper, to: `k${i}`, rest: [0, -1, 0] }, { node: lower, to: `f${i}`, rest: [0, -1, 0] });
    }
    return {
      points, sticks, chains,
      core: (P) => {
        const x = P.h0.clone().add(P.h2).sub(P.h1).sub(P.h3), z = P.h0.clone().add(P.h1).sub(P.h2).sub(P.h3);
        const position = P.h0.clone().add(P.h1).add(P.h2).add(P.h3).multiplyScalar(0.25);
        return { node: this.body, position, quaternion: turnOf(x, z.cross(x)) };
      },
    };
  }

  heading(q) {
    const z = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
    return Math.atan2(z.x, z.z);
  }

  /** Mesmos parâmetros do humanoide. */
  animate(dt, s) {
    const { state, k, fight, pull = { x: 0, z: 0 } } = s;
    const { ahead, aside } = this.stride(dt, s);
    const speed = Math.hypot(ahead, aside);
    const step = Math.min(0.42, 0.12 + 0.09 * speed);
    if (state !== 'strike') this.phase += (dt * speed * STANCE) / step;
    this.time += dt;
    this.flex(dt, pull);
    const moving = state === 'strike' ? 0 : Math.min(1, speed / 0.5);
    const air = state === 'strike' ? Math.sin(Math.PI * k) : 0;
    const rate = 1 - Math.exp(-dt * 14);
    this.low += ((state === 'windup' ? 0.17 : state === 'hurt' ? 0.1 : state === 'rise' ? 0.2 * (1 - k) : fight ? 0.05 : 0) - this.low) * rate;
    this.pitch += ((state === 'windup' ? 0.2 : state === 'strike' ? -0.34 + 0.6 * k : 0) - this.pitch) * rate;
    const { gap } = this, { p: knock } = this.knock;
    // sem uma perna, o corpo afunda para aquele canto na hora em que ela apoiaria
    const dip = gap ? 0.45 + 0.55 * moving * Math.max(0, Math.cos((this.phase + gap.offset - 0.3) * Math.PI * 2)) : 0;
    const trot = Math.cos(this.phase * Math.PI * 4 - 1.2 * Math.PI) * moving;
    this.body.position.set(knock.x, HIP - this.low + 0.008 * Math.sin(this.time * 3) + 0.014 * trot - 0.05 * dip + air * 0.38 + knock.y * 0.5, knock.z);
    this.body.rotation.set(this.pitch + 0.03 * trot + (gap ? gap.z * 0.12 * dip : 0), 0, gap ? -gap.x * 0.2 * dip : 0.05 * Math.sin(this.phase * Math.PI * 2) * moving);
    this.bend(this.body);
    this.head.rotation.set(-this.pitch * 0.9 + (fight ? 0.1 : 0) + 0.04 * Math.sin(this.time * 2.3) - 0.07 * trot, 0.12 * Math.sin(this.time * 1.1) * (fight ? 0 : 1), 0);
    this.bend(this.head);
    const dir = speed > 0.01 ? { z: ahead / speed, x: aside / speed } : { z: 0, x: 0 };
    for (const leg of this.legs) {
      if (this.lost.has(leg.upper)) continue;
      const { along, up } = footAt(this.phase + leg.offset, step, 0.07);
      const reach = air * (leg.z > 0 ? 0.2 : -0.24);
      plant(this.body, leg, 0.155 * leg.x + along * dir.x * moving, PAW + up * moving + air * 0.48, 0.23 * leg.z + along * dir.z * moving + reach);
    }
  }
}
