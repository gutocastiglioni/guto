import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { Octree } from 'three/examples/jsm/math/Octree.js';
import { Batcher } from '../../src/world/geometry.js';
import { buildHouses } from '../../src/world/buildings.js';
import { buildGround } from '../../src/world/scenery.js';
import { buildNeighborhood } from '../../src/world/surroundings.js';
import { ALLEY, SPAWN, groundAt } from '../../src/world/layout.js';
import { PlayerController, crampedAt } from '../../src/player/controller.js';
import { Character } from '../../src/player/character.js';
import { Items } from '../../src/player/items.js';
import { Interaction } from '../../src/player/interaction.js';
import { floorAt } from '../../src/combat/arena.js';
import { clips } from './clips.js';

/** Colisão do beco, como no jogo. */
export function world() {
  const B = new Batcher();
  buildHouses(B); buildGround(B); buildNeighborhood(B);
  const mesh = new THREE.Mesh(B.build(() => new THREE.MeshBasicMaterial()).collider.geometry, new THREE.MeshBasicMaterial());
  mesh.updateMatrixWorld(true);
  return new Octree().fromGraphNode(mesh);
}

/** Esqueleto real do GLB (só os nós: no Node não há como decodificar a textura). */
export function skeleton() {
  const file = readFileSync(new URL('../../models/personagem/personagem.glb', import.meta.url));
  const gltf = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString('utf8'));
  const joints = new Set(gltf.skins[0].joints);
  const nodes = gltf.nodes.map((n, i) => {
    const o = joints.has(i) ? new THREE.Bone() : new THREE.Object3D();
    o.name = n.name;
    if (n.translation) o.position.fromArray(n.translation);
    if (n.rotation) o.quaternion.fromArray(n.rotation);
    if (n.scale) o.scale.fromArray(n.scale);
    return o;
  });
  gltf.nodes.forEach((n, i) => (n.children || []).forEach((c) => nodes[i].add(nodes[c])));
  const model = new THREE.Group();
  for (const i of gltf.scenes[0].nodes) model.add(nodes[i]);
  return model;
}

const STILL = { x: 0, z: 0, mag: 0 };

/** O laço de main.js sem tela: física, personagem, golpes e itens. */
export class Game {
  constructor(octree, x = SPAWN.x, z = SPAWN.z, facing = 0) {
    this.octree = octree;
    this.player = new PlayerController(octree, new THREE.Vector3(x, groundAt(x, z) + 0.05, z), facing);
    this.character = new Character(skeleton(), clips);
    this.character.ground = floorAt;
    this.items = new Items(octree, ALLEY);
    this.interaction = new Interaction({ player: this.player, character: this.character, items: this.items, octree });
  }

  /** Um quadro de 1/60 s. */
  frame(wants = {}, { move = STILL, run = false, jump = false, dt = 1 / 60 } = {}) {
    const { player, character, interaction } = this;
    player.update(dt, interaction.update(dt, move, wants), run && !interaction.target, jump && !character.action.name);
    this.items.step(dt);
    character.root.position.copy(player.feet);
    character.root.rotation.y = player.facing;
    character.guard.course = player.course;
    character.holding = Boolean(interaction.held);
    character.cramped = player.speed < 0.1 && crampedAt(this.octree, player.feet);
    character.animate(dt, player.speed, player.onFloor, player.velocity.y);
    interaction.carry(dt);
  }

  /** Vários quadros, chamando `each` depois de cada um. */
  play(seconds, options, each = () => {}) {
    for (let i = 0; i < seconds * 60; i++) { this.frame({}, options); each(i); }
  }

  /** Posição de um osso no mundo. */
  at(bone) {
    this.character.root.updateMatrixWorld(true);
    return this.character.bones.get(bone).node.getWorldPosition(new THREE.Vector3());
  }
}
