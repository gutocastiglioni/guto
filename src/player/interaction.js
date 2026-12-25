/** Golpes, esquiva, reações a dano e itens: decide o que o corpo faz a cada quadro a partir dos botões apertados. */
import * as THREE from 'three';
import { ACTIONS } from './actions.js';
import { Combo } from './combos.js';
import { Reel } from './reel.js';
import { lerpAngle } from './math.js';

const smooth = (t) => THREE.MathUtils.smoothstep(t, 0, 1);
const STILL = Object.freeze({ x: 0, z: 0, mag: 0 });
/** Onde a mão fecha no chão, medido no clipe `pegar`: metros à frente e para a esquerda dos pés. */
export const GRAB = { ahead: 0.35, left: -0.11 };
const REACH = Math.hypot(GRAB.ahead, GRAB.left);
const RANGE = 1.7; // até onde um item pode ser pego (m); mais longe que o braço, ele anda até lá
const KICK = { near: 0.45, far: 0.72, right: 0.2, touch: 0.1 }; // distância à frente e à direita em que o pé pega o item (m)
const DODGE = { speed: 10.5, seconds: 0.3 }; // arranque da esquiva, que freia até parar: ~1,6 m
const LEAP = { speed: 7.5, up: 3, rising: 1.2, from: 4 }; // voadora: impulso à frente e para cima (m/s) e corrida mínima para ela
const HAND = 0.05; // raio da mão e do pé contra a parede (m)

export class Interaction {
  /**
   * @param {object} parts
   * @param {import('./controller.js').PlayerController} parts.player
   * @param {import('./character.js').Character} parts.character
   * @param {import('./items.js').Items} parts.items
   * @param {import('three/examples/jsm/math/Octree.js').Octree} parts.octree
   */
  constructor({ player, character, items, octree }) {
    Object.assign(this, { player, character, items, octree });
    this.held = null;
    this.target = null; // item que está sendo pego
    this.walking = 0; // segundos andando até ele
    this.kicked = false;
    this.goal = null; // item na mira do chute
    this.probe = new THREE.Sphere(new THREE.Vector3(), HAND);
    this.point = new THREE.Vector3();
    this.combo = new Combo();
    this.reel = new Reel({ player, character, octree });
    this.blows = 0; // golpes começados: quem mira sabe que é outro
    this.heading = null; // para onde o direcional aponta (rad), ou `null`
    this.dash = null; // esquiva em andamento: { x, z, t }
    this.onDodge = null; // a esquiva começou (combat.js: não leva golpe)
    this.onStrike = null; // (golpe, ponto do punho ou do pé, primeiro quadro) → acerto em inimigos
    this.last = null; // onde o punho ou o pé estava no quadro anterior
  }

  /** Larga tudo e volta os itens ao lugar (voltar ao início). */
  reset() {
    this.held = null;
    this.interrupt();
    this.items.reset();
  }

  /** Esquece o que estava fazendo. */
  interrupt() {
    this.target = null;
    this.goal = null;
    this.dash = null;
    this.combo.reset();
  }

  /**
   * Leva um golpe: o corpo reage e larga o que estava fazendo.
   * @param {'light'|'stagger'|'launch'|'faint'} kind força da reação
   * @param {{x: number, z: number}} dir para onde o golpe empurra
   */
  hurt(kind, dir) {
    this.interrupt();
    if (this.held && (kind === 'launch' || kind === 'faint')) this.drop();
    this.reel.start(kind, dir);
  }

  /** Item ao alcance, para a dica na tela; `null` com a mão ocupada. */
  get offer() {
    return this.held || this.character.action.name ? null : this.items.nearest(this.player.feet, RANGE);
  }

  /**
   * Um quadro: começa e conduz os movimentos. Chamar antes da física do jogador.
   * @param {number} dt segundos
   * @param {{x:number, z:number, mag:number}} move direção pedida
   * @param {{punch?: boolean, kick?: boolean, dodge?: boolean, grab?: boolean}} wants botões recém-apertados
   * @returns {{x:number, z:number, mag:number}} direção que vale neste quadro
   */
  update(dt, move, wants) {
    const { action } = this.character;
    this.character.swing = null;
    this.heading = move.mag > 0.2 ? Math.atan2(move.x, move.z) : null;
    this.combo.update(dt, wants, action.blow);
    if (action.aloft) this.fly(dt);
    if (!this.player.onFloor && !action.name && this.combo.button === 'kick') this.begin();
    else if (action.ready && this.player.onFloor) {
      if (this.combo.button) this.begin();
      else if (action.name && this.heading !== null) action.release();
      else if (!action.name && wants.grab) this.grab();
    }
    if (this.target && !action.name) return this.approach(dt, move);
    if (!action.name) return move;

    const { feet, facing } = this.player;
    const { x, z } = action.step(dt).multiplyScalar(this.character.size);
    if (x || z) this.player.nudge(x * Math.cos(facing) + z * Math.sin(facing), z * Math.cos(facing) - x * Math.sin(facing));
    this.reel.update(dt);
    if (this.dash) this.slide(dt);
    if (action.name === 'chute' && this.goal) this.aim(dt);
    if (action.name === 'pegar') this.pick(dt);
    else if (action.striking) this.strike(feet, facing);
    return action.leading ? STILL : move;
  }

  /** Tira o próximo golpe ou a esquiva da fila. */
  begin() {
    const { player, character: { action } } = this;
    const running = !action.name && player.speed > LEAP.from;
    let name = this.combo.take();
    this.target = null;
    this.dash = null;
    if (name === 'chute' && (!player.onFloor || (running && !this.kickable()))) name = this.combo.last = 'voadora';
    if (name) {
      this.kicked = false;
      this.last = null;
      this.blows++;
      action.start(name);
      this.goal = name === 'chute' ? this.kickable() : null;
      if (name === 'voadora') this.leap();
      return;
    }
    // sem direção, recua
    const to = this.heading ?? player.facing + Math.PI;
    this.dash = { x: Math.sin(to), z: Math.cos(to), t: 0 };
    action.start(Math.sin(to - player.facing) >= 0 ? 'esquiva' : 'esquiva_d'); // o tronco sai para o mesmo lado
    this.onDodge?.();
  }

  /** Salto da voadora, para onde o direcional aponta (ou para a frente). */
  leap() {
    const { player } = this;
    if (this.heading !== null) player.facing = this.heading;
    player.velocity.y = player.onFloor ? LEAP.up : Math.max(player.velocity.y, LEAP.rising);
    player.velocity.x = Math.sin(player.facing) * LEAP.speed;
    player.velocity.z = Math.cos(player.facing) * LEAP.speed;
    player.onFloor = false;
    this.flown = 0;
  }

  /** Voando: segue a mira; ao pousar, solta o movimento. */
  fly(dt) {
    const { player } = this;
    this.flown += dt;
    if (player.onFloor && this.flown > 0.12) { this.character.action.release(); return; }
    const { speed } = player;
    player.velocity.x = Math.sin(player.facing) * speed;
    player.velocity.z = Math.cos(player.facing) * speed;
  }

  /** Passo da esquiva: arranca forte e freia. */
  slide(dt) {
    const { dash } = this;
    const step = DODGE.speed * Math.max(0, 1 - dash.t / DODGE.seconds) * Math.min(dt, DODGE.seconds - dash.t);
    dash.t += dt;
    if (dash.t >= DODGE.seconds) this.dash = null;
    if (step > 0) this.player.nudge(dash.x * step, dash.z * step);
  }

  /** Botão de pegar: solta o que tem na mão ou vai buscar o item mais perto. */
  grab() {
    if (this.held) {
      this.drop();
      return;
    }
    this.target = this.items.nearest(this.player.feet, RANGE);
    this.walking = 0;
  }

  /** Solta o item; se a mão estiver dentro de uma parede, ele cai junto do corpo. */
  drop() {
    const { held, player } = this;
    if (this.items.touching(held)) {
      held.mesh.position.copy(player.feet);
      held.mesh.position.y += 0.9;
    }
    this.items.release(held, new THREE.Vector3(player.velocity.x, 0, player.velocity.z));
    this.held = null;
  }

  /** Anda até o item ficar ao alcance do braço; mexer no direcional ou demorar demais desiste. */
  approach(dt, move) {
    const { feet } = this.player;
    const p = this.target.mesh.position;
    const dx = p.x - feet.x;
    const dz = p.z - feet.z;
    const d = Math.hypot(dx, dz);
    this.walking += dt;
    if (move.mag > 0.2 && this.walking > 0.3) {
      this.target = null;
      return move;
    }
    if (d <= REACH + 0.08 || this.walking > 1.6) {
      if (d > REACH + 0.35) this.target = null; // não deu para chegar: algo no caminho
      else this.character.action.start('pegar');
      return STILL;
    }
    return { x: dx / d, z: dz / d, mag: Math.min(1, 0.35 + d - REACH) };
  }

  /** Pegando: vira e ajeita o corpo enquanto abaixa; a mão fecha no item no quadro certo. */
  pick(dt) {
    const { action } = this.character;
    const { player, target } = this;
    if (!target) return;
    const p = target.mesh.position;
    const { feet } = player;
    if (action.frame < ACTIONS.pegar.grab) {
      const d = Math.hypot(p.x - feet.x, p.z - feet.z) || 1;
      const k = 1 - Math.exp(-9 * dt);
      const want = Math.atan2(p.x - feet.x, p.z - feet.z) - Math.atan2(GRAB.left, GRAB.ahead);
      player.facing = lerpAngle(player.facing, want, k);
      const go = ((d - REACH) / d) * k;
      player.nudge((p.x - feet.x) * go, (p.z - feet.z) * go);
      return;
    }
    this.held = target;
    this.target = null;
    this.held.held = true;
    this.snap = 0;
    this.from = p.clone();
    this.turned = this.held.mesh.quaternion.clone();
  }

  /** Golpe a caminho: bate na parede e volta, ou acerta um item no chão. */
  strike(feet, facing) {
    const { character } = this;
    const { name } = character.action;
    character.root.updateWorldMatrix(true, true);
    character.bones.get(ACTIONS[name].strike).node.getWorldPosition(this.point);
    // olha até dois quadros à frente: o pé anda ~20 cm por quadro e passaria da parede antes de parar
    const next = this.last ? this.point.clone().sub(this.last) : new THREE.Vector3();
    for (const k of [0, 0.7, 1.4, 2]) {
      this.probe.center.copy(this.point).addScaledVector(next, k);
      const hit = this.octree.sphereIntersect(this.probe);
      if (hit && hit.normal.y < 0.5) character.action.recoil(); // no piso não conta
    }
    this.onStrike?.(name, this.point, !this.last); // quem estiver no caminho leva (combat.js)
    this.last = this.point.clone();
    const { goal } = this;
    if (name !== 'chute' || !goal || this.kicked || this.point.distanceTo(goal.mesh.position) > goal.r + KICK.touch) return;
    this.kicked = true;
    const ahead = new THREE.Vector3(Math.sin(facing), 0, Math.cos(facing));
    this.items.release(goal, ahead.multiplyScalar(goal.kick).setY(goal.kick * 0.35));
  }

  /** Item no chão à frente que o chute alcança, ou `null`. */
  kickable() {
    const { feet, facing } = this.player;
    let best = null;
    let least = 1.2;
    for (const item of this.items.all) {
      const { x, y, z } = item.mesh.position;
      const front = (x - feet.x) * Math.sin(facing) + (z - feet.z) * Math.cos(facing);
      const aside = Math.abs((x - feet.x) * Math.cos(facing) - (z - feet.z) * Math.sin(facing));
      if (item.held || front < 0.1 || front > least || aside > 0.5 || Math.abs(y - feet.y) > 0.3) continue;
      best = item;
      least = front;
    }
    return best;
  }

  /** Chute num item: enquanto arma a perna, vira e ajeita a distância; depois o pé passa baixo, na altura dele. */
  aim(dt) {
    const { player, goal, character } = this;
    const { frame } = character.action;
    const p = goal.mesh.position;
    if (frame < 6) {
      const dx = p.x - player.feet.x, dz = p.z - player.feet.z;
      const d = Math.hypot(dx, dz) || 1;
      const ahead = THREE.MathUtils.clamp(d, KICK.near, KICK.far);
      const k = 1 - Math.exp(-28 * dt);
      player.facing = lerpAngle(player.facing, Math.atan2(dx, dz) + Math.asin(Math.min(1, KICK.right / Math.max(d, KICK.near))), k);
      const go = ((d - ahead) / d) * k;
      player.nudge(dx * go, dz * go);
    }
    if (!this.kicked) this.spot = p.clone();
    const down = smooth((frame - 4) / 2.5) * (1 - smooth((frame - 9.5) / 2.5));
    if (down > 0) character.swing = { point: this.spot, weight: down };
  }

  /** Depois de animar o corpo: leva o item junto da mão. */
  carry(dt) {
    if (!this.held) return;
    const { position, quaternion } = this.character.palm(this.held);
    this.snap = Math.min(1, this.snap + dt / 0.12);
    this.held.mesh.position.lerpVectors(this.from, position, this.snap);
    this.held.mesh.quaternion.copy(this.turned).slerp(quaternion, this.snap);
    // item comprido girando para a mão: a ponta de baixo não entra no chão
    const { mesh, r, half = 0 } = this.held;
    const tip = Math.abs(new THREE.Vector3(0, 1, 0).applyQuaternion(mesh.quaternion).y) * half + r;
    mesh.position.y = Math.max(mesh.position.y, this.player.feet.y + tip - 0.01);
  }
}
