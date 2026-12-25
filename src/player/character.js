import * as THREE from 'three';
import { createGait, stepGait, poseFor } from './pose.js';
import { Clip, WALK, RUN } from './clips.js';
import { ActionPlayer } from './actions.js';
import { Guard } from './guard.js';
import { moveFoot } from './legs.js';

/** Medidas reais do personagem (m). */
export const BODY = { height: 2 };
/** Altura da malha no GLB (m); o jogo escala o modelo até `BODY.height`. */
const MODEL_HEIGHT = 1.75;

const AXIS = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };
// pontos da sola na pose T, lado esquerdo (osso, x, z): calcanhar, planta e bico
const SOLE = [['foot', 0.121, -0.1], ['toe', 0.142, 0.062], ['toe', 0.15, 0.14]];
// a beirada do tênis: na briga o pé pisa torto e é ela que encosta primeiro
const EDGE = [['foot', 0.085, -0.13], ['foot', 0.155, -0.13], ['toe', 0.098, 0.062], ['toe', 0.212, 0.062], ['toe', 0.14, 0.15], ['toe', 0.185, 0.14]];

/**
 * Personagem riggado em escala real (2 m), olhando para +z, animado pelos ossos.
 */
export class Character {
  /**
   * @param {THREE.Object3D} model cena do GLB, em pose T, com os pés em y = 0
   * @param {THREE.AnimationClip[]} clips animações do GLB (`andar`, `correr` e os de `actions.js`)
   */
  constructor(model, clips) {
    this.root = new THREE.Group();
    this.model = model;
    this.size = BODY.height / MODEL_HEIGHT;
    model.scale.setScalar(this.size);
    this.root.add(model);
    this.root.updateMatrixWorld(true);
    this.bones = new Map();
    model.traverse((node) => {
      if (node.isSkinnedMesh) {
        node.frustumCulled = false; // a caixa é a da pose T: cortaria o corpo em movimento
        node.castShadow = true;
      }
      if (!node.isBone) return;
      this.bones.set(node.name, {
        node,
        rotation: node.quaternion.clone(),
        position: node.position.clone(),
        world: node.getWorldQuaternion(new THREE.Quaternion()),
        parentInverse: node.parent.getWorldQuaternion(new THREE.Quaternion()).invert(),
      });
    });
    const points = (list, y) => [['L', 1], ['R', -1]].flatMap(([tag, s]) => list.map(([name, x, z]) => {
      const node = this.bones.get(`${name}_${tag}`).node;
      return { tag, node, point: node.worldToLocal(new THREE.Vector3(x * s, y, z).multiplyScalar(this.size)) };
    }));
    this.sole = points(SOLE, 0);
    this.edge = points(EDGE, 0.006); // arredondada
    const cycle = (name) => new Clip(clips.find((clip) => clip.name === name), this.bones);
    this.walk = cycle('andar');
    this.run = cycle('correr');
    this.action = new ActionPlayer(clips, this.bones);
    this.limbs = ['head', 'hand_L', 'hand_R', 'toe_L', 'toe_R'].map((name) => this.bones.get(name).node);
    this.guard = new Guard(cycle('guarda'));
    this.alert = false; // inimigo por perto: sem gestos
    this.hand = this.bones.get('hand_R');
    // palma na pose T (virada para baixo), entre o punho e o começo dos dedos
    this.palmRest = this.hand.node.getWorldPosition(new THREE.Vector3())
      .lerp(this.bones.get('middle_01_R').node.getWorldPosition(new THREE.Vector3()), 0.85);
    this.handRest = this.hand.node.getWorldPosition(new THREE.Vector3());
    this.held = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion() };
    this.holding = false; // item na mão direita: dedos fechados e sem gestos
    this.gait = createGait();
    this.yaw = 0;
    this.ground = null; // (x, z) → altura do piso no mundo; sem ela, o piso é plano na altura dos pés
    this.swing = null; // chute num item do chão: { point, weight } = onde o bico do pé direito passa
    this.cramped = false; // parede perto: sem gestos (quem sabe é a física)
    this.scratch = new THREE.Vector3();
    this.spin = new THREE.Quaternion();
    this.local = new THREE.Quaternion();
    this.animate(0, 0, true, 0);
  }

  /** Gira um osso em torno de um eixo do mundo definido na pose T. */
  turn(name, axis, degrees) {
    const bone = this.bones.get(name);
    if (!bone) return;
    this.spin.setFromAxisAngle(AXIS[axis], THREE.MathUtils.degToRad(degrees));
    this.local.copy(bone.world).invert().multiply(this.spin).multiply(bone.world);
    this.local.premultiply(bone.rotation).multiply(this.spin.copy(bone.rotation).invert());
    bone.node.quaternion.premultiply(this.local);
  }

  /** Desloca um osso em metros num eixo do mundo (padrão: para cima). */
  raise(name, metres, axis = 'y') {
    const bone = this.bones.get(name);
    if (bone) bone.node.position.add(this.scratch.copy(AXIS[axis]).multiplyScalar(metres).applyQuaternion(bone.parentInverse));
  }

  /**
   * Onde um item fica na mão direita (mundo), com o eixo comprido atravessado na palma.
   * @param {{r: number}} item
   */
  palm({ r }) {
    const { node, world } = this.hand;
    node.updateWorldMatrix(true, false);
    const { position, quaternion } = this.held;
    const rest = node.getWorldQuaternion(quaternion).multiply(this.local.copy(world).invert()); // giro desde a pose T
    position.copy(this.palmRest).sub(this.handRest);
    position.y -= r + 0.02;
    position.applyQuaternion(rest).add(node.getWorldPosition(this.scratch));
    quaternion.multiply(this.spin.setFromAxisAngle(AXIS.x, Math.PI / 2));
    return this.held;
  }

  /** Altura do ponto mais baixo da sola em relação aos pés da cápsula (m). */
  lowestSole() {
    this.root.updateWorldMatrix(true, true);
    let low = Infinity;
    for (const { node, point } of this.guard.weight ? this.edge : this.sole) {
      low = Math.min(low, node.localToWorld(this.scratch.copy(point)).y - this.root.position.y);
    }
    return low;
  }

  /** Durante um golpe, assenta cada pé no piso, que pode estar em ladeira; pé no ar só acompanha o clipe. */
  plant() {
    const { weight } = this.action;
    if (!weight) return;
    this.root.updateWorldMatrix(true, true);
    const base = this.root.position.y;
    for (const tag of ['L', 'R']) {
      let shift = -Infinity; // quanto subir (ou descer) para o ponto mais fundo da sola tocar o piso
      for (const { node, point, tag: side } of this.edge) {
        if (side !== tag) continue;
        const { x, y, z } = node.localToWorld(this.scratch.copy(point));
        const height = y - base;
        const floor = this.ground ? THREE.MathUtils.clamp(this.ground(x, z) - base, -0.12, 0.12) : 0;
        shift = Math.max(shift, floor * weight * Math.max(0, 1 - Math.max(0, height) / 0.3) - Math.min(0, height));
      }
      moveFoot(this.bones, tag, this.scratch.set(0, shift, 0));
    }
    if (!this.swing) return;
    const toe = this.bones.get('toe_R').node.getWorldPosition(this.scratch);
    const { point, weight: amount } = this.swing;
    const ahead = (point.x - toe.x) * Math.sin(this.yaw) + (point.z - toe.z) * Math.cos(this.yaw);
    // desce até o item e entra na linha dele; o avanço continua sendo o do clipe
    this.scratch.set(point.x - toe.x - ahead * Math.sin(this.yaw), Math.min(0, point.y - toe.y), point.z - toe.z - ahead * Math.cos(this.yaw));
    moveFoot(this.bones, 'R', this.scratch.multiplyScalar(amount));
  }

  /** Esquece voo e inércia: chamar quando o corpo é recolocado (voltar ao início). */
  settle() {
    Object.assign(this.gait, { air: 0, airTime: 0, fall: 0, landing: 0, crouch: 0, lean: 0, turn: 0, speed: 0, idle: 0 });
    this.action.stop();
    this.guard.reset();
    this.yaw = this.root.rotation.y;
  }

  /**
   * Anima o corpo conforme a velocidade horizontal e o estado no ar.
   * @param {number} dt segundos
   * @param {number} speed velocidade horizontal (m/s)
   * @param {boolean} grounded pisando no chão
   * @param {number} vy velocidade vertical (m/s)
   */
  animate(dt, speed, grounded, vy) {
    const yaw = this.root.rotation.y;
    // giro do corpo desde o quadro anterior, pelo menor caminho (pausado não conta)
    const turned = Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw));
    this.yaw = yaw;
    this.gait.cramped = this.cramped;
    this.gait.holding = this.holding;
    this.guard.update(dt);
    this.gait.fist = Math.max(this.guard.weight, this.action.blow ? this.action.weight : 0) * (this.action.down ? 0 : 1);
    this.gait.busy = Boolean(this.action.name) || this.alert;
    this.gait.back = this.guard.back;
    if (this.action.down) this.gait.fall = 0; // quem cai de costas não amortece com os joelhos
    stepGait(this.gait, dt, speed, grounded, vy, this.size, dt > 0 ? turned / dt : 0);
    const pose = poseFor(this.gait);
    for (const bone of this.bones.values()) {
      bone.node.quaternion.copy(bone.rotation);
      bone.node.position.copy(bone.position);
    }
    for (const [name, axis, degrees] of pose.turn) this.turn(name, axis, degrees);
    for (const [name, metres, axis] of pose.move) this.raise(name, metres, axis);
    const { phase, gestureWeight } = this.gait;
    this.walk.apply(this.walk.at(phase, WALK), pose.walk, 1 - gestureWeight);
    this.run.apply(this.run.at(phase, RUN), pose.run, 1 - gestureWeight);
    this.guard.apply(this, pose.run + (1 - pose.run) * pose.walk);
    this.action.apply();
    this.turn('spine_01', 'x', this.action.bend);
    if (this.action.name === 'voadora') { // a perna de apoio do clipe recolhe: ele está no ar
      this.turn('thigh_L', 'x', -62 * this.action.weight);
      this.turn('shin_L', 'x', 98 * this.action.weight);
    }
    // por cima dos clipes: inclinação, curvas, aterrissagem, cabelo e roupa
    for (const [name, axis, degrees] of pose.over) this.turn(name, axis, degrees);
    // no chão a sola de apoio encosta no piso; no ar o corpo segue a cápsula. Nos clipes a altura já vem
    // certa: corrigir a cada quadro faria o corpo tremer nas pisadas (ao aterrissar, corrige)
    const clips = pose.run + (1 - pose.run) * pose.walk;
    const pin = (1 - clips * (1 - Math.min(1, this.gait.crouch * 4))) * (1 - this.action.weight);
    this.model.position.y = 0;
    this.model.position.y = -this.lowestSole() * pin * (1 - this.gait.air);
    this.lean();
    this.plant();
  }

  /** Deitado em ladeira, o corpo acompanha a inclinação do piso. */
  lean() {
    this.model.rotation.x = 0;
    if (!this.action.down || !this.ground) return;
    const { x, z } = this.root.position;
    const dx = Math.sin(this.yaw) * 0.8, dz = Math.cos(this.yaw) * 0.8;
    const slope = Math.atan2(this.ground(x + dx, z + dz) - this.ground(x - dx, z - dz), 1.6);
    this.root.updateWorldMatrix(true, true);
    const high = this.bones.get('hips').node.getWorldPosition(this.scratch).y - this.root.position.y;
    this.model.rotation.x = -THREE.MathUtils.clamp(slope, -0.35, 0.35) * (1 - THREE.MathUtils.smoothstep(high, 0.35, 0.8));
  }
}
