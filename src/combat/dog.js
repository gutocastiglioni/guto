/** Cachorro-robô branco de quatro pernas: trota em diagonal, agacha e dá o bote. */
import * as THREE from 'three';
import { Rig, Face, shell, limb, axle, fuse, kit, legAngles, footAt, STANCE, WHITE, GREY } from './parts.js';

const HIP = 0.44;
const LEG = 0.25;
const PAW = 0.03;

const build = (trim) => ({
  body: fuse([
    [shell(0.25, 0.17, 0.66, 0.6), WHITE], [shell(0.2, 0.05, 0.42, 0.5), GREY, [0, 0.075, -0.05]], [shell(0.19, 0.1, 0.54, 0.6), trim, [0, -0.055, 0]],
    [axle(0.062, 0.31), trim, [0, -0.01, 0.23]], [axle(0.062, 0.31), trim, [0, -0.01, -0.23]],
  ]),
  strip: fuse([[shell(0.03, 0.02, 0.3, 0.5), WHITE, [0, 0.1, -0.05]]]),
  head: fuse([
    [new THREE.CylinderGeometry(0.04, 0.05, 0.14, 16), trim, [0, 0.02, -0.03], [0.7, 0, 0]], [shell(0.2, 0.15, 0.22, 0.65), WHITE, [0, 0.07, 0.07]],
    [shell(0.176, 0.118, 0.14, 0.65), '#08090b', [0, 0.07, 0.118]], [shell(0.035, 0.1, 0.06, 0.7), WHITE, [0.078, 0.16, 0.03], [0, 0, -0.2]], [shell(0.035, 0.1, 0.06, 0.7), WHITE, [-0.078, 0.16, 0.03], [0, 0, 0.2]],
  ]),
  upper: fuse([[shell(0.09, 0.15, 0.13, 0.75), WHITE, [0, -0.02, 0]], [limb(LEG, 0.045, 0.046, 0.032), WHITE], [axle(0.034, 0.07), trim, [0, -LEG, 0]]]),
  lower: fuse([[limb(LEG, 0.03, 0.026, 0.019), GREY], [new THREE.SphereGeometry(0.03, 14, 10), trim, [0, -LEG, 0]]]),
});

export class Dog extends Rig {
  constructor(def) {
    super(def);
    const g = kit(`dog${def.trim}`, () => build(def.trim));
    this.body = this.bone(this.tilt, 0, HIP, 0, g.body, g.strip);
    this.head = this.bone(this.body, 0, 0.03, 0.34, g.head);
    this.face = new Face(def, [0.176, 0.118, 0.14, 0.65]);
    this.face.mesh.position.set(0, 0.07, 0.118);
    this.head.add(this.face.mesh);
    // trote: diagonais juntas
    this.legs = [[1, 1, 0], [-1, 1, 0.5], [1, -1, 0.5], [-1, -1, 0]].map(([x, z, offset]) => {
      const upper = this.bone(this.body, 0.155 * x, -0.01, 0.23 * z, g.upper);
      return { upper, lower: this.bone(upper, 0, -LEG, 0, g.lower), z, offset };
    });
    this.low = 0;
    this.pitch = 0;
  }

  /** Mesmos parâmetros do humanoide. */
  animate(dt, { state, k, ahead, aside, fight, fall }) {
    const speed = Math.hypot(ahead, aside);
    const step = Math.min(0.42, 0.12 + 0.09 * speed);
    if (state !== 'strike') this.phase += (dt * speed * STANCE) / step;
    this.time += dt;
    const moving = state === 'strike' ? 0 : Math.min(1, speed / 0.5);
    const air = state === 'strike' ? Math.sin(Math.PI * k) : 0;
    const rate = 1 - Math.exp(-dt * 14);
    this.low += ((state === 'windup' ? 0.15 : state === 'hurt' ? 0.08 : fight ? 0.04 : 0) - this.low) * rate;
    this.pitch += ((state === 'windup' ? 0.16 : state === 'strike' ? -0.3 + 0.5 * k : state === 'hurt' ? -0.25 : 0) - this.pitch) * rate;
    const y = HIP - this.low + 0.008 * Math.sin(this.time * 3);
    this.body.position.y = y + air * 0.38;
    this.body.rotation.x = this.pitch;
    this.head.rotation.set(-this.pitch * 0.9 + (fight ? 0.1 : 0) + 0.04 * Math.sin(this.time * 2.3), 0.12 * Math.sin(this.time * 1.1) * (fight ? 0 : 1), 0);
    const dir = speed > 0.01 ? { z: ahead / speed, x: aside / speed } : { z: 0, x: 0 };
    for (const { upper, lower, z: end, offset } of this.legs) {
      const { along, up } = footAt(this.phase + offset, step, 0.07);
      const reach = air * (end > 0 ? 0.2 : -0.24);
      const z = along * dir.z * moving + reach;
      const x = along * dir.x * moving;
      const hang = y - 0.01 - PAW - Math.sin(this.pitch) * end * 0.23 - up * moving - air * 0.1;
      const { hip, knee } = legAngles(LEG, LEG, z, -Math.max(0.12, hang), -1);
      upper.rotation.set(hip * (1 - fall) + fall * 0.5 - this.pitch * (1 - fall), 0, Math.atan2(x, hang) * (1 - fall));
      lower.rotation.x = knee * (1 - fall) - fall * 0.7;
    }
    this.tilt.rotation.z = (Math.PI / 2) * fall;
    this.tilt.position.y = 0.14 * fall;
  }
}
