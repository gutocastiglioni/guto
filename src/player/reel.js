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
const PARTS = [['head', 0.38], ['foot_L', 0.1], ['foot_R', 0.1], ['middle_01_L', 0.12], ['middle_01_R', 0.12], ['forearm_L', 0.09], ['forearm_R', 0.09]]; // o que não pode entrar na parede ao cair (osso, raio)

export class Reel {
  /** @param {{player: object, character: object, octree: object}} parts */
  constructor(parts) {
    Object.assign(this, parts);
    this.count = 0;
    this.turning = 0;
    this.ray = new THREE.Ray();
    this.tip = new THREE.Vector3();
    this.normal = new THREE.Vector3();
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
    const { player, character: { action, bones, root }, octree, ray } = this;
    if (this.turning > 0) {
      this.turning -= dt;
      player.facing = lerpAngle(player.facing, this.toward, 1 - Math.exp(-22 * dt));
    }
    if (!action.down) return;
    // um raio do quadril até cada ponta: acha a parede mesmo que a mão já a tenha atravessado
    for (const [bone, radius] of PARTS) {
      root.updateWorldMatrix(true, true);
      const tip = bones.get(bone).node.getWorldPosition(this.tip);
      const { feet } = player;
      ray.origin.set(feet.x, Math.max(tip.y, feet.y + 0.15), feet.z);
      ray.direction.subVectors(tip, ray.origin).setY(0);
      const far = ray.direction.length() + radius;
      ray.direction.normalize();
      const wall = octree.rayIntersect(ray);
      if (!wall || wall.distance >= far) continue;
      const normal = wall.triangle.getNormal(this.normal).setY(0).normalize();
      const into = normal.dot(ray.direction);
      player.nudge(-normal.x * into * (far - wall.distance), -normal.z * into * (far - wall.distance));
      root.position.copy(player.feet);
    }
  }
}
