/** Drone branco de quatro hélices com um olho só de visor: paira, mira e atira; sem uma hélice, voa torto. */
import * as THREE from 'three';
import { Face, shell, axle, fuse, armored, kit, WHITE, GREY } from './parts.js';
import { Rig } from './rig.js';
import { turnOf } from './physics.js';

const ROTORS = [[0.29, 0.25], [-0.29, 0.25], [0.29, -0.25], [-0.29, -0.25]];
const DARK = '#1d2024';
const STEEL = '#767d85';

const build = (trim) => ({
  body: armored(
    [[shell(0.32, 0.2, 0.42, 0.7), WHITE]],
    [[shell(0.26, 0.13, 0.2, 0.65), '#08090b', [0, 0, 0.125]], [shell(0.2, 0.08, 0.24, 0.6), trim, [0, -0.09, -0.02]], [axle(0.024, 0.09), trim, [0, -0.145, 0.1]], [new THREE.CylinderGeometry(0.022, 0.026, 0.14, 14), GREY, [0, -0.145, 0.16], [Math.PI / 2, 0, 0]]],
    [
      [shell(0.2, 0.12, 0.3, 0.6), DARK, [0, 0, -0.02]], [shell(0.12, 0.05, 0.16, 0.5), STEEL, [0, 0.07, -0.04]],
      ...[-1, 1].map((s) => [new THREE.CylinderGeometry(0.007, 0.007, 0.3, 6), '#b4622d', [0.07 * s, 0.06, -0.02], [Math.PI / 2, 0, 0.2 * s]]),
    ],
  ),
  arm: ROTORS.map(([x, z]) => fuse([
    [shell(0.05, 0.035, Math.hypot(x, z), 0.6), WHITE, [-x / 2, -0.015, -z / 2], [0, Math.atan2(x, z), 0]],
    [new THREE.TorusGeometry(0.165, 0.017, 10, 36), WHITE, [0, 0, 0], [Math.PI / 2, 0, 0]],
    [new THREE.CylinderGeometry(0.028, 0.034, 0.07, 14), trim, [0, -0.005, 0]],
  ])),
  lamp: fuse([[new THREE.SphereGeometry(0.02, 12, 8), WHITE, [0, -0.145, 0.235]], [shell(0.12, 0.015, 0.03, 0.6), WHITE, [0, 0.03, -0.205]]]),
  blades: fuse([[shell(0.29, 0.006, 0.026, 0.8), '#2a2e33'], [shell(0.026, 0.006, 0.29, 0.8), '#2a2e33']]),
});

export class Drone extends Rig {
  constructor(def) {
    super(def);
    const g = kit(`drone${def.trim}`, () => build(def.trim));
    this.body = this.bone(this.frame, 0, 0, 0, g.body, g.lamp);
    this.face = new Face(def, [0.26, 0.13, 0.2, 0.65]);
    this.face.mesh.position.set(0, 0, 0.125);
    this.body.add(this.face.mesh);
    this.rotors = ROTORS.map(([x, z], i) => {
      const arm = this.bone(this.body, x, 0.035, z, g.arm[i]);
      return { arm, blades: this.bone(arm, 0, 0.031, 0, g.blades), x, z };
    });
    this.core = this.body;
    this.moving = [this.body];
    this.spring(this.body, [0, 0, 0], 1);
    this.spin = 1; // hélices: 1 = giro cheio
  }

  get gap() { return this.rotors.find(({ arm }) => this.lost.has(arm)); }

  /** Membro que cai: a hélice mais perto do golpe; só uma. */
  limb(at) { return this.gap ? null : this.nearest(at, this.rotors.map(({ arm }) => arm)); }

  crack() {}

  fragments() { return [...this.rotors.map(({ arm }) => arm), this.body]; }

  skeleton() {
    return {
      points: Object.fromEntries(ROTORS.map(([x, z], i) => [`r${i}`, [this.body, [x, 0, z], 0.1]])),
      sticks: [['r0', 'r1'], ['r2', 'r3'], ['r0', 'r2'], ['r1', 'r3'], ['r0', 'r3'], ['r1', 'r2']],
      chains: [],
      core: (P) => {
        const x = P.r0.clone().add(P.r2).sub(P.r1).sub(P.r3), z = P.r0.clone().add(P.r1).sub(P.r2).sub(P.r3);
        return { node: this.body, position: P.r0.clone().add(P.r1).add(P.r2).add(P.r3).multiplyScalar(0.25), quaternion: turnOf(x, z.cross(x)) };
      },
    };
  }

  heading(q) {
    const z = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
    return Math.atan2(z.x, z.z);
  }

  /** Mesmos parâmetros do humanoide; a altura do voo quem dá é o inimigo. */
  animate(dt, { state, k, ahead, aside, pull = { x: 0, z: 0 } }) {
    this.time += dt;
    this.flex(dt, pull);
    this.whirl(dt, state === 'rise' ? k : 1);
    const rate = 1 - Math.exp(-dt * 7);
    const { gap } = this, { p: knock } = this.knock;
    const wobble = gap ? 0.11 * Math.sin(this.time * 9) + 0.07 * Math.sin(this.time * 14.3) : 0;
    const shake = state === 'windup' ? Math.sin(this.time * 70) * 0.012 * k : 0;
    this.lean ??= { x: 0, z: 0 };
    this.lean.x += ((state === 'strike' ? -0.34 : ahead * 0.13) + (gap ? gap.z * 0.9 : 0) - this.lean.x) * rate;
    this.lean.z += (-aside * 0.15 - (gap ? gap.x * 0.9 : 0) - this.lean.z) * rate;
    this.body.rotation.set(this.lean.x + wobble, gap ? 0.3 * Math.sin(this.time * 3.1) : 0, this.lean.z + wobble * 0.7);
    this.body.position.set(shake + knock.x + (gap ? 0.08 * Math.sin(this.time * 4.3) : 0), Math.sin(this.time * 2.6) * 0.035 + knock.y + wobble * 0.4, knock.z);
    this.bend(this.body);
  }

  /** Hélices perdem o giro na queda e retomam ao levantar. */
  whirl(dt, want) {
    this.spin += (want - this.spin) * (1 - Math.exp(-dt * 5));
    this.rotors.forEach(({ blades }, i) => { if (!this.lost.has(blades)) blades.rotation.y += dt * (i % 3 ? -46 : 46) * this.spin; });
  }
}
