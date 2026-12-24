/** Um inimigo: persegue, cerca, avisa, ataca, apanha, cai e desliga. */
import * as THREE from 'three';
import { lerpAngle } from '../player/math.js';
import { ROSTER } from './roster.js';
import { floorAt, walkable, waypoint } from './arena.js';
import { Humanoid } from './humanoid.js';
import { Dog } from './dog.js';
import { Drone } from './drone.js';

const BODIES = { humanoid: Humanoid, dog: Dog, drone: Drone };
/** Duração dos estados que acabam sozinhos (s). */
const LASTS = { enter: 0.55, strike: 0.26, hurt: 0.36, down: 1.25, rise: 0.55, dead: 2.6 };
const DROP = 7; // altura de onde entram (m)
const NEAR = 3.4; // a partir daqui levanta a guarda (m)
const ALTITUDE = { high: 1.95, low: 1.32 }; // voo normal e depois do tiro, ao alcance do braço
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
    this.fall = 0;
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
   * @param {{x: number, z: number}} dir direção do empurrão
   * @param {boolean} heavy derruba
   * @returns {boolean} acertou
   */
  hit(damage, dir, heavy) {
    if (!this.open) return false;
    this.hp = Math.max(0, this.hp - damage);
    this.flash = 1;
    this.taken++;
    const { armor, boss } = this.def;
    const holds = this.alive && armor > 0 && this.taken <= armor;
    const force = holds ? 0.6 : heavy || !this.alive ? (boss ? 2.4 : 4.6) : 2;
    this.push.set(dir.x * force, 0, dir.z * force);
    if (!this.alive) this.go('dead');
    else if (!holds) {
      this.taken = 0;
      this.go(heavy && !boss ? 'down' : 'hurt');
      this.wait = Math.max(this.wait, 0.5);
    }
    return true;
  }

  /**
   * Um quadro.
   * @param {number} dt segundos
   * @param {{feet: THREE.Vector3, turn: boolean, octree: object, crowd: Enemy[],
   *   strike: (enemy: Enemy) => void, shoot: (enemy: Enemy) => void}} ctx `turn` = é a vez dele de atacar
   */
  update(dt, ctx) {
    this.t += dt;
    this.wait -= dt;
    this.flash = Math.max(0, this.flash - dt * 6);
    const { def, state } = this;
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
    } else if (state === 'down' ? this.t >= LASTS.down : false) this.go('rise');
    else if ((state === 'enter' || state === 'hurt' || state === 'rise') && this.t >= LASTS[state]) this.go('chase');

    const lying = ['down', 'dead'].includes(this.state);
    this.fall += (Number(lying) - this.fall) * (1 - Math.exp(-dt * (lying ? 9 : 6)));
    if (!lying && this.fall < 0.01) this.fall = 0;
    if (!lying && this.state !== 'enter') this.yaw = lerpAngle(this.yaw, face, 1 - Math.exp(-turning * dt));
    if (def.kind === 'drone') {
      const floor = lying ? 0.18 : this.state === 'recover' || this.state === 'hurt' ? ALTITUDE.low : ALTITUDE.high;
      this.fly += (floor - this.fly) * (1 - Math.exp(-dt * (lying ? 6 : 3.2)));
    }
    this.move(dt, want, ctx, dist, dx, dz);

    const f = { x: Math.sin(this.yaw), z: Math.cos(this.yaw) };
    this.rig.animate(dt, {
      state: this.state, k: Math.min(1, this.t / (this.state === 'windup' ? def.windup : this.state === 'recover' ? def.rest : LASTS[this.state] ?? 1)),
      ahead: this.vel.x * f.x + this.vel.z * f.z, aside: this.vel.x * f.z - this.vel.z * f.x, fight: dist < NEAR, fall: this.fall,
    });
    this.rig.lights({ warn: this.state === 'windup' || this.state === 'strike', off: this.state === 'dead' && this.t > 0.25, flash: this.flash });
    this.place();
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
    if (this.state !== 'dead' && this.state !== 'down') {
      for (const other of crowd) {
        if (other === this || !other.alive || (other.def.kind === 'drone') !== (def.kind === 'drone')) continue;
        const ox = x - other.pos.x, oz = z - other.pos.z;
        const d = Math.hypot(ox, oz) || 1e-3;
        const room = def.radius + other.def.radius + 0.12;
        if (d < room) { x += (ox / d) * (room - d) * 0.5; z += (oz / d) * (room - d) * 0.5; }
      }
      const body = def.radius + (def.kind === 'drone' ? 0.25 : 0.3);
      if (dist < body) { x -= (dx / dist) * (body - dist); z -= (dz / dist) * (body - dist); }
    }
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

  /** Leva o corpo visível ao lugar; ao entrar, cai do céu; ao sumir, encolhe. */
  place() {
    const { root } = this.rig;
    const falling = this.state === 'enter' ? DROP * (1 - Math.min(1, this.t / LASTS.enter) ** 2) : 0;
    root.position.set(this.pos.x, this.pos.y + this.fly + falling, this.pos.z);
    root.rotation.y = this.yaw;
    root.scale.setScalar(this.state === 'dead' ? Math.max(0.001, Math.min(1, (LASTS.dead - this.t) / 0.4)) : 1);
  }
}
