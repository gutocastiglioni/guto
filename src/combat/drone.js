/** Drone branco de quatro hélices com um olho só de visor: paira, mira e atira. */
import * as THREE from 'three';
import { Rig, Face, shell, axle, fuse, kit, WHITE, GREY } from './parts.js';

const ROTORS = [[0.29, 0.25], [-0.29, 0.25], [0.29, -0.25], [-0.29, -0.25]];

const build = (trim) => ({
  body: fuse([
    [shell(0.32, 0.2, 0.42, 0.7), WHITE], [shell(0.26, 0.13, 0.2, 0.65), '#08090b', [0, 0, 0.125]], [shell(0.2, 0.08, 0.24, 0.6), trim, [0, -0.09, -0.02]],
    [axle(0.024, 0.09), trim, [0, -0.145, 0.1]], [new THREE.CylinderGeometry(0.022, 0.026, 0.14, 14), GREY, [0, -0.145, 0.16], [Math.PI / 2, 0, 0]],
    ...ROTORS.flatMap(([x, z]) => [
      [shell(0.05, 0.035, Math.hypot(x, z), 0.6), WHITE, [x / 2, 0.02, z / 2], [0, Math.atan2(x, z), 0]],
      [new THREE.TorusGeometry(0.165, 0.017, 10, 36), WHITE, [x, 0.035, z], [Math.PI / 2, 0, 0]],
      [new THREE.CylinderGeometry(0.028, 0.034, 0.07, 14), trim, [x, 0.03, z]],
    ]),
  ]),
  lamp: fuse([[new THREE.SphereGeometry(0.02, 12, 8), WHITE, [0, -0.145, 0.235]], [shell(0.12, 0.015, 0.03, 0.6), WHITE, [0, 0.03, -0.205]]]),
  blades: fuse([[shell(0.29, 0.006, 0.026, 0.8), '#2a2e33'], [shell(0.026, 0.006, 0.29, 0.8), '#2a2e33']]),
});

export class Drone extends Rig {
  constructor(def) {
    super(def);
    const g = kit(`drone${def.trim}`, () => build(def.trim));
    this.body = this.bone(this.tilt, 0, 0, 0, g.body, g.lamp);
    this.face = new Face(def, [0.26, 0.13, 0.2, 0.65]);
    this.face.mesh.position.set(0, 0, 0.125);
    this.body.add(this.face.mesh);
    this.blades = ROTORS.map(([x, z]) => this.bone(this.body, x, 0.066, z, g.blades));
  }

  /** Mesmos parâmetros do humanoide; a altura do voo quem dá é o inimigo. */
  animate(dt, { state, k, ahead, aside, fall }) {
    this.time += dt;
    const rate = 1 - Math.exp(-dt * 7);
    const shake = state === 'windup' ? Math.sin(this.time * 70) * 0.012 * k : 0;
    const want = state === 'hurt' ? -0.5 : state === 'strike' ? -0.28 : ahead * 0.11;
    this.body.rotation.x += (want - this.body.rotation.x) * rate;
    this.body.rotation.z += (-aside * 0.13 + fall * 1.1 - this.body.rotation.z) * rate;
    this.body.position.set(shake, Math.sin(this.time * 2.6) * 0.035 * (1 - fall), 0);
    this.blades.forEach((b, i) => { b.rotation.y += dt * (i % 3 ? -46 : 46) * (1 - fall); });
  }
}
