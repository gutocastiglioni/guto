/** O corpo levando golpe: solavanco, cambaleio, arremesso com queda e levantada, desmaio. */
import * as THREE from 'three';
import { lerpAngle } from './math.js';

/** Clipes de cada reação (alternados), empurrão para trás e para cima (m/s). */
const KINDS = {
  light: { clips: ['dano', 'dano_d'], push: 3.4 },
  stagger: { clips: ['cambaleia'], push: 2.5 },
  launch: { clips: ['queda'], push: 4.8, lift: 2.7 },
  faint: { clips: ['desmaio'], push: 1.5 },
};
const TURN = 0.18; // s virando para quem bateu
const PARTS = [['head', 0.24], ['foot_L', 0.1], ['foot_R', 0.1], ['middle_01_L', 0.09], ['middle_01_R', 0.09], ['forearm_L', 0.09], ['forearm_R', 0.09]]; // o que não pode entrar na parede ao cair (osso, raio)

export class Reel {
  /** @param {{player: object, character: object, octree: object}} parts */
  constructor(parts) {
    Object.assign(this, parts);
    this.count = 0;
    this.turning = 0;
    this.probe = new THREE.Sphere();
  }

  /**
   * Começa a reação, cortando o que estiver tocando.
   * @param {keyof KINDS} kind
   * @param {{x: number, z: number}} dir para onde o golpe empurra
   */
  start(kind, dir) {
    const { player, character } = this;
    const { clips, push, lift = 0 } = KINDS[kind];
    character.action.start(clips[this.count++ % clips.length], true);
    player.velocity.x = dir.x * push;
    player.velocity.z = dir.z * push;
    if (lift && player.onFloor) {
      player.velocity.y = lift;
      player.onFloor = false;
    }
    this.toward = Math.atan2(-dir.x, -dir.z);
    this.turning = TURN;
  }

  /** Um quadro: vira para quem bateu e mantém cabeça, braços e pés fora das paredes enquanto cai. */
  update(dt) {
    const { player, character: { action, bones, root }, octree, probe } = this;
    if (this.turning > 0) {
      this.turning -= dt;
      player.facing = lerpAngle(player.facing, this.toward, 1 - Math.exp(-22 * dt));
    }
    if (!action.down) return;
    root.updateWorldMatrix(true, true);
    for (const [bone, radius] of PARTS) {
      bones.get(bone).node.getWorldPosition(probe.center);
      probe.radius = radius;
      const wall = octree.sphereIntersect(probe);
      if (wall && Math.abs(wall.normal.y) < 0.5) player.nudge(wall.normal.x * wall.depth, wall.normal.z * wall.depth);
    }
  }
}
