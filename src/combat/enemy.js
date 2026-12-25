/** Um inimigo: persegue, cerca, avisa, ataca, cede ao golpe, voa, perde peças e se desmonta. */
import * as THREE from 'three';
import { lerpAngle } from '../player/math.js';
import { ROSTER } from './roster.js';
import { floorAt, walkable, waypoint } from './arena.js';
import { Humanoid } from './humanoid.js';
import { Dog } from './dog.js';
import { Drone } from './drone.js';

const BODIES = { humanoid: Humanoid, dog: Dog, drone: Drone };
/** Duração dos estados que acabam sozinhos (s). */
const LASTS = { enter: 0.55, strike: 0.26, hurt: 0.42, down: 1.5, rise: 0.7, dead: 0.3 };
const CALM_DOWN = 0.95; // já parado no chão, levanta a partir daqui (s)
const DROP = 7; // altura de onde entram (m)
const NEAR = 3.4; // a partir daqui levanta a guarda (m)
const ALTITUDE = { high: 1.95, low: 1.32 }; // voo normal e depois do tiro, ao alcance do braço
/**
 * O que quebra conforme o HP cai, na ordem e em partes iguais: placa mais perto do golpe, membro ou pescoço.
 * O robô comum aguenta uns cinco golpes, então quase todo golpe arranca alguma coisa.
 */
const BREAKS = {
  humanoid: ['plate', 'plate', 'limb', 'neck', 'plate'],
  dog: ['plate', 'limb', 'plate', 'neck'],
  drone: ['limb', 'plate'],
  boss: ['plate', 'plate', 'plate', 'neck', 'plate', 'limb', 'plate', 'plate', 'plate'],
};
const probe = new THREE.Sphere(new THREE.Vector3(), 0.3);

export class Enemy {
  /**
   * @param {string} id chave de ROSTER
   * @param {{x: number, z: number}} at onde pousa
   * @param {number} yaw para onde olha (rad)
   */
  constructor(id, at, yaw) {
    this.id = id;
    this.def = ROSTER[id];
    this.rig = new BODIES[this.def.kind](this.def);
    this.pos = new THREE.Vector3(at.x, floorAt(at.x, at.z), at.z);
    this.safe = this.pos.clone();
    this.vel = new THREE.Vector3(); // passo próprio (m/s)
    this.push = new THREE.Vector3(); // empurrão de golpe (m/s)
    this.yaw = yaw;
    this.hp = this.def.hp;
    this.state = 'enter';
    this.t = 0;
    this.wait = 0.5 + Math.random() * 0.6; // até o próximo ataque
    this.flash = 0;
    this.breaks = [...BREAKS[this.def.boss ? 'boss' : this.def.kind]];
    this.parts = this.breaks.length;
    this.loose = []; // peças que acabaram de soltar, à espera de quem as faça voar
    this.last = { x: 0, z: 0 }; // velocidade no quadro anterior
    this.fizz = 0;
    this.taken = 0; // golpes seguidos contra a armadura
    this.landed = false; // o golpe deste ataque já acertou (ou o tiro já saiu)
    this.orbit = Math.random() < 0.5 ? -1 : 1;
    this.fly = this.def.kind === 'drone' ? ALTITUDE.high : 0;
    this.place();
  }

  get alive() { return this.hp > 0; }

  get gone() { return this.state === 'dead' && this.t >= LASTS.dead; }

  /** Dá para acertar? No chão ou chegando, não. */
  get open() { return this.alive && !['enter', 'down', 'rise'].includes(this.state); }

  get height() { return this.def.height * this.def.scale; }

  /** Centro do corpo no mundo. */
  center(out = new THREE.Vector3()) {
    return out.set(this.pos.x, this.pos.y + (this.def.kind === 'drone' ? this.fly : this.height * 0.6), this.pos.z);
  }

  go(state) {
    this.state = state;
    this.t = 0;
    if (state === 'windup') this.landed = false;
  }

  /**
   * Leva um golpe.
   * @param {number} damage
   * @param {{x: number, z: number}} dir direção do golpe
   * @param {boolean} heavy arremessa
   * @param {THREE.Vector3} [at] ponto do golpe no mundo
   * @param {number} [power] força do arremesso (1 = normal)
   * @returns {boolean} acertou
   */
  hit(damage, dir, heavy, at = this.center(), power = 1) {
    if (!this.open) return false;
    this.hp = Math.max(0, this.hp - damage);
    this.flash = 1;
    this.taken++;
    const { armor, boss } = this.def;
    const holds = this.alive && armor > 0 && this.taken <= armor;
    this.rig.root.updateWorldMatrix(true, true);
    this.blow = { dir: { x: dir.x, z: dir.z }, at: at.clone(), power, heavy };
    this.rig.jolt(at, dir, (heavy ? 1.7 : 1.15) * power * (holds ? 0.6 : 1));
    if (!this.alive) { this.shatter(); return true; }
    this.damage(at, dir);
    if (holds) { this.push.set(dir.x * 0.8, 0, dir.z * 0.8); return true; }
    this.taken = 0;
    this.wait = Math.max(this.wait, 0.5);
    if (heavy) this.launch(boss ? 0.62 * power : power);
    else {
      this.push.set(dir.x * 2.6 * power, 0, dir.z * 2.6 * power);
      this.go('hurt');
    }
    return true;
  }

  /** Quebra o que o HP perdido manda, começando pelo que está mais perto do golpe. */
  damage(at, dir) {
    const { rig } = this;
    const due = Math.floor((1 - this.hp / this.def.hp) * (this.parts + 1));
    while (this.breaks.length && this.parts - this.breaks.length < due) {
      const what = this.breaks.shift();
      if (what === 'plate') {
        const node = rig.nearest(at, rig.plates.keys());
        if (node) this.loose.push(...rig.shed(node));
      } else if (what === 'limb') {
        const node = rig.limb(at);
        if (node) this.loose.push(...rig.detach(node));
      } else rig.crack(dir.x * Math.cos(this.yaw) - dir.z * Math.sin(this.yaw) > 0 ? -1 : 1);
    }
  }

  /** Sai do chão na direção do golpe, de corpo mole. */
  launch(power) {
    this.go('down');
    this.air = power;
  }

  /** Último golpe: placas e membros se separam. */
  shatter() {
    const { rig } = this;
    this.go('dead');
    for (const node of [...rig.plates.keys()].filter((n) => n === rig.spine || n === rig.body || Math.random() < 0.3)) this.loose.push(...rig.shed(node));
    for (const node of rig.fragments()) this.loose.push(...rig.detach(node));
  }

  /** Entrega as peças que soltaram desde a última chamada. */
  drop() { return this.loose.splice(0); }

  /** Voo e queda: o corpo mole manda, e a posição do inimigo vai junto. */
  tumble(dt, { octree, clank }) {
    const { rig, def } = this;
    if (!rig.soft) {
      const { dir, at } = this.blow, f = this.air;
      const near = new THREE.Vector3();
      const middle = this.center();
      // tomba para trás no ar: as costas vão na frente e os pés sobem
      const spin = new THREE.Vector3(dir.z, 0, -dir.x).multiplyScalar((def.kind === 'humanoid' ? 3.6 : 5.5) * Math.min(1.2, f));
      rig.limp(octree, (p) => {
        // quem está perto do golpe sai mais rápido: é isso que faz o corpo girar no ar
        const close = Math.exp(-near.subVectors(p, at).lengthSq() / 0.12);
        const out = (3.7 + 2 * close) * f;
        return new THREE.Vector3(dir.x * out, (2.9 + 0.6 * close) * f, dir.z * out).add(spin.clone().cross(near.subVectors(p, middle)));
      });
      this.vel.set(0, 0, 0);
      this.push.set(0, 0, 0);
    }
    rig.soft.step(dt, clank);
    rig.whirl?.(dt, 0.12);
    const body = rig.follow();
    const { x, z } = body.position;
    if (walkable(x, z)) this.safe.set(x, 0, z);
    this.pos.set(this.safe.x, floorAt(this.safe.x, this.safe.z), this.safe.z);
    if (def.kind === 'drone') this.fly = Math.max(0.1, body.position.y - this.pos.y);
    if (this.t < CALM_DOWN || (this.t < LASTS.down && rig.soft.speed > 0.5)) { this.place(); rig.follow(); return; }
    this.yaw = rig.heading(body.quaternion);
    this.go('rise');
    this.place();
    rig.firm(body);
  }

  /**
   * Um quadro.
   * @param {number} dt segundos
   * @param {{feet: THREE.Vector3, turn: boolean, octree: object, crowd: Enemy[],
   *   strike: (enemy: Enemy) => void, shoot: (enemy: Enemy) => void, clank?: (at: THREE.Vector3, speed: number) => void,
   *   fizz?: (at: THREE.Vector3) => void}} ctx `turn` = é a vez dele de atacar; `clank` = bateu na parede ou no chão; `fizz` = fio solto
   */
  update(dt, ctx) {
    if (!(dt >= 0)) return; // tempo inválido estragaria a posição para sempre
    this.t += dt;
    this.wait -= dt;
    this.flash = Math.max(0, this.flash - dt * 6);
    const { def, state } = this;
    this.leak(dt, ctx);
    if (state === 'dead') return;
    if (state === 'down') {
      this.tumble(dt, ctx);
      this.shine();
      return;
    }
    const dx = ctx.feet.x - this.pos.x, dz = ctx.feet.z - this.pos.z;
    const dist = Math.hypot(dx, dz) || 1e-3;
    const face = Math.atan2(dx, dz);
    const want = { x: 0, z: 0 };
    let turning = 9;

    if (state === 'chase') this.chase(ctx, dist, dx / dist, dz / dist, want);
    else if (state === 'windup') {
      turning = 5;
      if (this.t >= def.windup) this.go('strike');
    } else if (state === 'strike') {
      turning = 0.8;
      this.attack(ctx, dist, want);
      if (this.t >= LASTS.strike) { this.go('recover'); this.wait = def.rest * (0.8 + Math.random() * 0.5); }
    } else if (state === 'recover') {
      turning = 3;
      // drone superaquecido desce e se aproxima: é a hora de bater nele
      if (def.kind === 'drone' && dist > 1.15) Object.assign(want, { x: (dx / dist) * def.speed, z: (dz / dist) * def.speed });
      if (this.t >= def.rest) this.go('chase');
    } else if ((state === 'enter' || state === 'hurt' || state === 'rise') && this.t >= LASTS[state]) this.go('chase');

    if (this.state !== 'enter') this.yaw = lerpAngle(this.yaw, face, 1 - Math.exp(-(state === 'rise' ? 4 : turning) * dt));
    if (def.kind === 'drone') {
      const floor = this.state === 'recover' || this.state === 'hurt' ? ALTITUDE.low : ALTITUDE.high;
      this.fly += (floor - this.fly) * (1 - Math.exp(-dt * 3.2));
    }
    this.move(dt, want, ctx, dist, dx, dz);

    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    // o empurrão também conta: os pés dão passos para trás em vez de escorregar
    const vx = this.vel.x + this.push.x, vz = this.vel.z + this.push.z;
    const rate = dt > 1e-4 ? 1 / dt : 0;
    const limit = (a) => Math.max(-22, Math.min(22, a * rate));
    const ax = limit(this.vel.x - this.last.x), az = limit(this.vel.z - this.last.z);
    this.last = { x: this.vel.x, z: this.vel.z };
    const k = Math.min(1, this.t / (this.state === 'windup' ? def.windup : this.state === 'recover' ? def.rest : LASTS[this.state] ?? 1));
    this.rig.animate(dt, {
      state: this.state, k, fight: dist < NEAR, ahead: vx * sin + vz * cos, aside: vx * cos - vz * sin,
      pull: { z: ax * sin + az * cos, x: ax * cos - az * sin },
    });
    if (this.state === 'rise') this.rig.settle(1 - Math.min(1, k / 0.75) ** 2 * (3 - 2 * Math.min(1, k / 0.75)));
    else this.rig.settle(0);
    this.shine();
    this.place();
  }

  /** Luzes do quadro. */
  shine() { this.rig.lights({ warn: this.state === 'windup' || this.state === 'strike', off: this.state === 'down' && this.t < 0.5 && Math.sin(this.t * 60) > 0, flash: this.flash }); }

  /** Miolo à mostra solta faísca de tempos em tempos; quanto mais quebrado, mais vezes. */
  leak(dt, ctx) {
    const { wounds } = this.rig;
    if (!this.alive || !wounds.length || (this.fizz -= dt) > 0) return;
    this.fizz = (0.35 + Math.random() * 1.1) / Math.min(3, wounds.length);
    ctx.fizz?.(wounds[Math.floor(Math.random() * wounds.length)].getWorldPosition(new THREE.Vector3()), this.hp < this.def.hp * 0.45);
  }

  /** Persegue pelo caminho; perto, cerca o jogador até chegar a vez de atacar. */
  chase(ctx, dist, ux, uz, want) {
    const { def } = this;
    if (dist > 5) {
      const p = waypoint(this.pos, ctx.feet);
      const L = Math.hypot(p.x - this.pos.x, p.z - this.pos.z) || 1;
      Object.assign(want, { x: ((p.x - this.pos.x) / L) * def.speed, z: ((p.z - this.pos.z) / L) * def.speed });
      return;
    }
    const attacking = ctx.turn && this.wait <= 0;
    if (attacking && dist <= def.range && Math.cos(this.yaw) * uz + Math.sin(this.yaw) * ux > 0.85) { this.go('windup'); return; }
    const ring = attacking ? def.range * 0.85 : def.kind === 'drone' ? 3.4 : 2.3;
    const gap = dist - ring;
    const pull = Math.max(-0.7, Math.min(1, gap / 0.5)) * def.speed * (attacking ? 1 : 0.7);
    // de lado, devagar, no espaço que houver
    const side = attacking || Math.abs(gap) > 0.7 ? 0 : 0.55 * this.orbit;
    Object.assign(want, { x: ux * pull - uz * side, z: uz * pull + ux * side });
  }

  /** O golpe em si: avança e acerta no meio do movimento; drone atira. */
  attack(ctx, dist, want) {
    const { def } = this;
    const k = this.t / LASTS.strike;
    if (def.kind === 'drone') {
      if (!this.landed) { this.landed = true; ctx.shoot(this); }
      return;
    }
    const stop = 0.62 + (def.boss ? 0.2 : 0);
    const lunge = def.kind === 'dog' ? 6.6 : 2.6;
    if (dist > stop) Object.assign(want, { x: Math.sin(this.yaw) * lunge, z: Math.cos(this.yaw) * lunge });
    if (this.landed || k < 0.35) return;
    const reach = (def.kind === 'dog' ? 0.85 : 1.15) * (def.boss ? 1.25 : 1);
    const ahead = (ctx.feet.x - this.pos.x) * Math.sin(this.yaw) + (ctx.feet.z - this.pos.z) * Math.cos(this.yaw);
    if (dist > reach || ahead < dist * 0.6 || Math.abs(ctx.feet.y - this.pos.y) > 0.75) return;
    this.landed = true;
    ctx.strike(this);
  }

  /** Anda, separa-se dos outros e do jogador e respeita as paredes. */
  move(dt, want, { octree, crowd }, dist, dx, dz) {
    const { def, vel, push, pos } = this;
    const grip = 1 - Math.exp(-dt * (this.state === 'strike' ? 40 : def.kind === 'drone' ? 4 : 9));
    vel.x += (want.x - vel.x) * grip;
    vel.z += (want.z - vel.z) * grip;
    push.multiplyScalar(Math.exp(-dt * 5));
    let x = pos.x + (vel.x + push.x) * dt, z = pos.z + (vel.z + push.z) * dt;
    for (const other of crowd) {
      if (other === this || !other.alive || (other.def.kind === 'drone') !== (def.kind === 'drone')) continue;
      const ox = x - other.pos.x, oz = z - other.pos.z;
      const d = Math.hypot(ox, oz) || 1e-3;
      const room = def.radius + other.def.radius + 0.12;
      if (d < room) { x += (ox / d) * (room - d) * 0.5; z += (oz / d) * (room - d) * 0.5; }
    }
    const body = def.radius + (def.kind === 'drone' ? 0.25 : 0.3);
    if (dist < body) { x -= (dx / dist) * (body - dist); z -= (dz / dist) * (body - dist); }
    // esfera na altura do corpo, longe do piso: só parede, poste e muro contam
    const mid = def.kind === 'drone' ? Math.max(0.5, this.fly) : def.kind === 'dog' ? 0.5 : 0.95;
    for (let i = 0; i < 2; i++) {
      probe.center.set(x, floorAt(x, z) + mid, z);
      const wall = octree.sphereIntersect(probe);
      if (!wall) break;
      x += wall.normal.x * wall.depth;
      z += wall.normal.z * wall.depth;
      if (Math.abs(vel.x) + Math.abs(vel.z) > 0.2) this.orbit = Math.random() < 0.02 ? -this.orbit : this.orbit;
    }
    if (walkable(x, z)) this.safe.set(x, 0, z);
    else ({ x, z } = this.safe);
    pos.x = x;
    pos.z = z;
    pos.y += (floorAt(x, z) - pos.y) * (1 - Math.exp(-dt * 16));
  }

  /** Leva o corpo visível ao lugar; ao entrar, cai do céu. */
  place() {
    const { root } = this.rig;
    const falling = this.state === 'enter' ? DROP * (1 - Math.min(1, this.t / LASTS.enter) ** 2) : 0;
    root.position.set(this.pos.x, this.pos.y + this.fly + falling, this.pos.z);
    root.rotation.y = this.yaw;
  }
}
