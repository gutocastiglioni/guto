/** Robô humanoide branco de casa: carcaça lisa, juntas pretas, visor escuro. Anda com os pés presos no piso. */
import * as THREE from 'three';
import { Rig, Face, shell, limb, axle, fuse, kit, legAngles, footAt, STANCE, WHITE, GREY, drawn } from './parts.js';

const HIP = 0.9;
const THIGH = 0.41;
const SHIN = 0.41;
const ANKLE = 0.075;
const ARM = 0.29;
const FOREARM = 0.25;

/** Malhas do corpo na cor de juntas `trim`. */
const build = (trim) => ({
  pelvis: fuse([[shell(0.3, 0.2, 0.21), WHITE], [shell(0.21, 0.24, 0.17), trim, [0, 0.12, 0]], [axle(0.062, 0.3), trim, [0, -0.04, 0]]]),
  chest: fuse([
    [shell(0.4, 0.4, 0.25, 0.62), WHITE, [0, 0.24, 0]], [shell(0.3, 0.2, 0.2), WHITE, [0, 0.07, 0.005]],
    [shell(0.24, 0.26, 0.1, 0.5), GREY, [0, 0.25, -0.105]], [axle(0.05, 0.47), trim, [0, 0.36, 0]],
    [new THREE.CylinderGeometry(0.052, 0.062, 0.13, 18), trim, [0, 0.47, 0]],
  ]),
  belt: fuse([[new THREE.TorusGeometry(0.036, 0.006, 8, 28), WHITE, [0, 0.33, 0.122]]]),
  ears: fuse([1, -1].map((s) => [new THREE.TorusGeometry(0.03, 0.006, 8, 24).rotateY(Math.PI / 2), WHITE, [0.111 * s, 0.11, -0.01]])),
  band: fuse([[new THREE.TorusGeometry(0.0515, 0.007, 8, 28).rotateX(Math.PI / 2), WHITE, [0, -0.17, 0]]]),
  head: fuse([[shell(0.205, 0.265, 0.235, 0.8), WHITE, [0, 0.115, 0]], [shell(0.182, 0.2, 0.2, 0.75), '#08090b', [0, 0.12, 0.028]], [axle(0.036, 0.222), GREY, [0, 0.11, -0.01]]]),
  upper: fuse([[shell(0.135, 0.15, 0.145, 0.85), WHITE, [0, -0.01, 0]], [limb(ARM, 0.05, 0.054, 0.042), WHITE], [axle(0.043, 0.088), trim, [0, -ARM, 0]]]),
  fore: fuse([
    [limb(FOREARM, 0.042, 0.05, 0.036), WHITE], [new THREE.CylinderGeometry(0.03, 0.03, 0.05, 14), trim, [0, -FOREARM, 0]],
    [shell(0.085, 0.1, 0.095, 0.7), trim, [0, -FOREARM - 0.06, 0.004]], [shell(0.09, 0.05, 0.06, 0.6), WHITE, [0, -FOREARM - 0.045, 0.02]],
  ]),
  thigh: fuse([[limb(THIGH, 0.078, 0.082, 0.058), WHITE], [axle(0.055, 0.112), trim, [0, -THIGH, 0]]]),
  shin: fuse([[limb(SHIN, 0.055, 0.064, 0.036), WHITE], [shell(0.09, 0.12, 0.06, 0.7), GREY, [0, -0.02, 0.04]], [axle(0.034, 0.08), trim, [0, -SHIN, 0]]]),
  foot: fuse([[shell(0.1, 0.075, 0.25, 0.65), WHITE, [0, -0.03, 0.045]], [shell(0.105, 0.03, 0.262, 0.6), trim, [0, -0.06, 0.045]]]),
});

/** Poses de braços e tronco (rad): inclinação, giro, cabeça, ombros (x, z) e cotovelos. */
const GUARD = { lean: 0.1, twist: 0.18, nod: 0, lx: -0.75, lz: 0.16, le: -1.75, rx: -0.55, rz: -0.2, re: -1.95 };
const WALK = { lean: 0.05, twist: 0, nod: 0, lx: 0, lz: 0.1, le: -0.35, rx: 0, rz: -0.1, re: -0.35 };
const POSES = {
  jab: {
    windup: { ...GUARD, lean: 0.02, twist: -0.55, rx: 0.45, rz: -0.35, re: -2.1 },
    strike: { ...GUARD, lean: 0.26, twist: 0.6, rx: -1.5, rz: 0.02, re: -0.08 },
  },
  slam: {
    windup: { lean: -0.22, twist: 0, nod: -0.15, lx: -2.75, lz: 0.2, le: -0.7, rx: -2.75, rz: -0.2, re: -0.7 },
    strike: { lean: 0.6, twist: 0, nod: -0.3, lx: -1.0, lz: -0.05, le: -0.15, rx: -1.0, rz: 0.05, re: -0.15 },
  },
};
const HURT = { lean: -0.3, twist: -0.3, nod: -0.4, lx: -0.5, lz: 0.55, le: -0.9, rx: -0.4, rz: -0.6, re: -0.8 };
const LIMP = { lean: -0.05, twist: 0.1, nod: -0.25, lx: -0.3, lz: 0.9, le: -0.35, rx: -0.15, rz: -1.05, re: -0.5 };

export class Humanoid extends Rig {
  constructor(def) {
    super(def);
    const g = kit(`humanoid${def.trim}`, () => build(def.trim));
    this.hips = this.bone(this.tilt, 0, HIP, 0, g.pelvis);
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
      const thigh = this.bone(this.hips, 0.09 * s, -0.04, 0, g.thigh);
      const shin = this.bone(thigh, 0, -THIGH, 0, g.shin);
      return { thigh, shin, foot: this.bone(shin, 0, -SHIN, 0, g.foot) };
    });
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

  /**
   * @param {number} dt segundos
   * @param {{state: string, k: number, ahead: number, aside: number, fight: boolean, fall: number}} s
   *   k = 0..1 do estado; ahead/aside = velocidade no referencial do corpo (m/s); fight = perto do alvo; fall = 0..1 tombado
   */
  animate(dt, { state, k, ahead, aside, fight, fall }) {
    const { scale } = this.def;
    const speed = Math.hypot(ahead, aside) / scale;
    const step = Math.min(0.72, 0.2 + 0.24 * speed);
    this.phase += (dt * speed * STANCE) / step;
    this.time += dt;
    const moving = Math.min(1, speed / 0.5);

    const swing = Math.sin(this.phase * Math.PI * 2) * 0.5 * moving;
    const breath = Math.sin(this.time * 2.2) * 0.02;
    let want = POSES[this.def.attack]?.[state];
    if (state === 'recover' && k < 0.18) want = POSES[this.def.attack].strike;
    if (state === 'hurt') want = HURT;
    if (fall > 0) want = LIMP;
    if (!want) {
      want = fight ? { ...GUARD, lean: GUARD.lean + breath } : { ...WALK, lean: 0.03 + 0.05 * speed + breath, lx: swing, rx: -swing, le: -0.35 - 0.2 * speed, re: -0.35 - 0.2 * speed };
    }
    const rate = 1 - Math.exp(-dt * (state === 'strike' ? 30 : state === 'hurt' ? 22 : 11));
    const p = this.pose;
    for (const key of Object.keys(p)) p[key] += (want[key] - p[key]) * rate;

    this.spine.rotation.set(p.lean, p.twist + swing * 0.12, 0);
    this.head.rotation.set(p.nod - p.lean * 0.7, -p.twist * 0.8, 0);
    this.arms[0].upper.rotation.set(p.lx, 0, p.lz);
    this.arms[0].fore.rotation.x = p.le;
    this.arms[1].upper.rotation.set(p.rx, 0, p.rz);
    this.arms[1].fore.rotation.x = p.re;

    // quadril baixa um pouco em guarda; um pé à frente do outro
    const bent = fight || state !== 'chase' ? 0.07 : 0.03;
    const drop = bent + (state === 'strike' ? 0.05 : 0) + 0.012 * moving * Math.cos(this.phase * Math.PI * 4);
    this.hips.position.y = HIP - drop;
    const dir = speed > 0.01 ? { z: ahead / scale / speed, x: aside / scale / speed } : { z: 0, x: 0 };
    this.legs.forEach(({ thigh, shin, foot }, i) => {
      const { along, up } = footAt(this.phase + i * 0.5, step, 0.05 + 0.03 * speed);
      const stand = (i ? -0.13 : 0.13) * (1 - moving) * (fight ? 1 : 0.35);
      const z = along * dir.z * moving + stand;
      const x = along * dir.x * moving + (i ? -0.03 : 0.03);
      const y = ANKLE + up * moving - (HIP - drop - 0.04);
      const { hip, knee } = legAngles(THIGH, SHIN, z, -Math.hypot(y, x));
      const loose = fall * 0.35;
      thigh.rotation.set(hip * (1 - fall) - loose, 0, Math.atan2(x, -y));
      shin.rotation.x = knee * (1 - fall) + loose * 1.6;
      foot.rotation.x = -(hip + knee) * (1 - fall) + up * moving * 1.6;
    });
    // cai de costas girando nos calcanhares
    this.tilt.rotation.x = (-Math.PI / 2) * fall;
    this.tilt.position.y = 0.13 * fall * scale;
  }

  dispose() {
    super.dispose();
    this.badge?.dispose();
    this.print?.geometry.dispose();
    this.print?.material.dispose();
  }
}
