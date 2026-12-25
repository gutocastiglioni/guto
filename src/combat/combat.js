/** A briga: ondas de robôs, golpes do Guto, golpes neles, HP, pontos e combo. */
import * as THREE from 'three';
import { lerpAngle } from '../player/math.js';
import { ROSTER } from './roster.js';
import { ZONES, entrance, progress } from './arena.js';
import { Enemy } from './enemy.js';
import { Debris } from './debris.js';
import { Sparks, Smoke, Shots, Tag } from './effects.js';

export const PLAYER_HP = 100;
const HEAL = 35; // HP devolvido ao limpar uma área
const ATTACKERS = 2; // quantos atacam ao mesmo tempo
const COMBO_TIME = 2.4; // s para emendar o próximo golpe
/** s sem levar outro golpe, por reação; no arremesso cobre a queda, a levantada e um respiro. */
const SAFE = { light: 0.7, stagger: 0.95, launch: 2.6, faint: 9 };
const DODGED = 0.34; // s em que a esquiva não leva golpe
const DODGE_AGAIN = 0.8; // s até outra esquiva voltar a proteger
const POISE = { hits: 3, seconds: 3 }; // o terceiro golpe seguido, sem revidar, derruba
const FOCUS = { near: 4.2, swap: 0.7 }; // de quem o Guto fica de frente (m) e quanto outro tem de estar mais perto para trocar
const FALL = 3.2; // s do desmaio até o cartão de fim de jogo
/**
 * Golpes do Guto: dano; `frame` = a partir de quando acerta; `gap` = distância do alvo em que ele encaixa (m);
 * `heavy` arremessa, com `power` vezes a força normal; `far` = alcance da mira de quem vai voando (m), sem investida por cima do salto; `wide` pega quem está em volta da frente.
 */
export const BLOWS = {
  soco: { damage: 12, frame: 8, gap: 0.6 },
  direto: { damage: 12, frame: 6, gap: 0.6 },
  gancho: { damage: 18, frame: 7, gap: 0.5, heavy: true },
  chute: { damage: 18, frame: 10, gap: 0.8 },
  circular: { damage: 24, frame: 9, gap: 0.7, heavy: true, wide: true },
  voadora: { damage: 28, frame: 4, gap: 0.7, heavy: true, power: 1.3, far: 4.5 },
  giratorio: { damage: 28, frame: 11, gap: 0.65, heavy: true, power: 1.2, wide: true },
};
const SLACK = 0.22; // quanto o corpo do alvo pode estar além do punho ou do pé (m)
const AIM = 2.6; // até onde o golpe procura um alvo (m)
const BRAKE = new THREE.Vector3(0.35, 1, 0.35); // o que sobra da velocidade da voadora ao acertar
const LUNGE = 10; // m/s da investida até ele
const ITEM_HIT = { speed: 2.5, damage: 18 };

export class Combat {
  /**
   * @param {{player: object, character: object, interaction: object, items: object, octree: object}} parts
   * @param {(event: string, data?: object) => void} [notify] avisos para a tela
   */
  constructor({ player, character, interaction, items, octree }, notify = () => {}) {
    Object.assign(this, { player, character, interaction, items, octree, notify });
    this.root = new THREE.Group();
    this.sparks = new Sparks();
    this.shots = new Shots(octree);
    this.smoke = new Smoke();
    this.debris = new Debris(octree);
    this.root.add(this.sparks.mesh, this.smoke.mesh, this.debris.root, this.shots.root);
    this.enemies = [];
    this.tags = new Map();
    interaction.onStrike = (name, point, first) => this.swing(name, point, first);
    interaction.onDodge = () => {
      if (this.dodged > 0) return; // esquiva emendada desloca, mas não protege: sem isto ele ficaria imune
      this.dodged = DODGE_AGAIN;
      this.safe = Math.max(this.safe, DODGED);
    };
    this.reset();
  }

  /** Um robô de cada, para a placa de vídeo preparar tudo antes do jogo. */
  static samples() {
    const group = new THREE.Group();
    for (const id of Object.keys(ROSTER)) group.add(new Enemy(id, { x: 0, z: 0 }, 0).rig.root);
    group.add(Debris.sample());
    return group;
  }

  /** Recomeça a briga do zero. */
  reset() {
    for (const enemy of [...this.enemies]) this.remove(enemy);
    this.shots.clear();
    this.sparks.clear();
    this.smoke.clear();
    this.debris.clear();
    Object.assign(this, { hp: PLAYER_HP, score: 0, combo: 0, comboTime: 0, safe: 0, dodged: 0, zone: 0, group: -1, helped: false, pause: 0.9, freeze: 0, state: 'fight', over: 0, beaten: 0, calm: 0 });
    this.struck = new Set();
    this.aimed = null;
    this.focus = null; // robô de quem o Guto fica de frente
    this.notify('reset');
  }

  get alive() { return this.enemies.filter((e) => e.alive); }

  get boss() { return this.enemies.find((e) => e.def.boss && e.alive) ?? null; }

  /** Área limpa e a próxima ainda longe? Então falta andar. */
  get marching() { return this.state === 'fight' && this.group === -1 && this.zone > 0; }

  /** Velocidade do tempo: para um instante no impacto e desacelera no fim. */
  get pace() {
    if (this.freeze > 0) return 0.06;
    if (this.state === 'lose') return this.over > FALL - 0.5 ? 0.35 : 1; // o golpe final em câmera lenta, a queda inteira depois
    return this.state === 'fight' ? 1 : 0.35;
  }

  /** Um quadro. Chamar depois de `interaction.update` e antes da física do jogador. */
  update(dt, real = dt) {
    this.freeze = Math.max(0, this.freeze - real);
    this.safe = Math.max(0, this.safe - dt);
    this.dodged = Math.max(0, this.dodged - dt);
    if (this.combo && (this.comboTime -= dt) <= 0) this.combo = 0;
    const { feet } = this.player;
    if (this.state === 'fight') this.stage(dt, feet);
    else if (this.over > 0) { // o cartão espera o Guto pousar
      this.over = Math.max(this.over - real, this.character.action.aloft ? 0.01 : 0);
      if (!this.over) this.notify(this.state, { score: this.score });
    }
    if ((this.calm -= dt) <= 0) this.beaten = 0;
    this.aim(dt, feet);
    this.face(feet);

    const near = this.alive.filter((e) => e.wait <= 0 || ['windup', 'strike'].includes(e.state))
      .sort((a, b) => Number(b.state !== 'chase') - Number(a.state !== 'chase') || a.pos.distanceToSquared(feet) - b.pos.distanceToSquared(feet)).slice(0, ATTACKERS);
    const ctx = {
      feet, octree: this.octree, crowd: this.enemies,
      strike: (e) => this.hurt(e.def.damage, { x: Math.sin(e.yaw), z: Math.cos(e.yaw) }, e.def.blow),
      shoot: (e) => this.shoot(e, feet),
      clank: (at, speed) => this.clank(at, speed),
      fizz: (at, badly) => { this.sparks.burst(at, 3, '#ffd27a'); if (badly) this.smoke.puff(at, 1, 0.12, 0.3); },
    };
    for (const enemy of [...this.enemies]) {
      enemy.update(dt, { ...ctx, turn: this.state === 'fight' && !this.character.action.down && near.includes(enemy) });
      this.tags.get(enemy).update();
      if (enemy.gone) this.remove(enemy);
    }
    this.shots.update(dt, (shot) => this.shotTouches(shot, feet), (at, color) => this.sparks.burst(at, 6, color));
    this.thrown();
    this.debris.update(dt, (at, speed) => { if (speed > 3.5) this.sparks.burst(at, 2, '#ffd27a'); }, (at) => { if (Math.random() < dt * 9) this.smoke.puff(at, 1, 0.2, 0.35); });
    this.smoke.update(dt);
    this.sparks.update(dt);
  }

  /** Anda com as ondas. */
  stage(dt, feet) {
    const zone = ZONES[this.zone];
    if (!zone) return;
    if (this.group >= 0 && zone.helpers && !this.helped && this.boss && this.boss.hp < this.boss.def.hp / 2) {
      this.helped = true;
      this.spawn(zone.helpers, feet);
    }
    if (this.alive.length) return;
    if (this.group === -1 && progress(feet) < zone.from) return;
    if ((this.pause -= dt) > 0) return;
    this.group++;
    if (this.group < zone.groups.length) {
      if (this.group === 0) this.notify('zone', { title: zone.title, number: this.zone + 1, total: ZONES.length });
      this.spawn(zone.groups[this.group], feet);
      this.pause = 1;
      return;
    }
    this.zone++;
    this.group = -1;
    this.pause = 0.4;
    if (this.zone >= ZONES.length) return this.finish('win');
    this.hp = Math.min(PLAYER_HP, this.hp + HEAL);
    this.notify('clear');
  }

  /** Põe um grupo em campo. */
  spawn(group, feet) {
    group.forEach(([id, ahead], i) => {
      const at = entrance(feet, ahead, i);
      const enemy = new Enemy(id, at, Math.atan2(feet.x - at.x, feet.z - at.z));
      const tag = new Tag(enemy);
      this.enemies.push(enemy);
      this.tags.set(enemy, tag);
      this.root.add(enemy.rig.root, tag.sprite);
    });
  }

  remove(enemy) {
    enemy.rig.dispose();
    this.tags.get(enemy)?.dispose();
    this.tags.delete(enemy);
    this.enemies.splice(this.enemies.indexOf(enemy), 1);
  }

  finish(state) {
    this.state = state;
    this.over = state === 'lose' ? FALL : 1.5;
  }

  /** Com robô perto, guarda levantada e de frente para ele; durante um movimento quem manda é o movimento. */
  face(feet) {
    const { character, player, interaction } = this;
    const far = (e) => Math.hypot(e.pos.x - feet.x, e.pos.z - feet.z);
    const close = this.state === 'fight' ? this.enemies.filter((e) => e.open && far(e) < FOCUS.near).sort((a, b) => far(a) - far(b)) : [];
    if (!close.includes(this.focus) || far(close[0]) < far(this.focus) - FOCUS.swap) this.focus = close[0] ?? null;
    character.alert = this.state === 'fight' && this.alive.some((e) => far(e) < 9);
    character.guard.up = Boolean(this.focus) && !interaction.held;
    player.look = this.focus && !character.action.leading ? Math.atan2(this.focus.pos.x - feet.x, this.focus.pos.z - feet.z) : null;
  }

  /** No começo de um golpe, vira o corpo para o robô mais à mão e encurta a distância. */
  aim(dt, feet) {
    const { action } = this.character;
    const blow = BLOWS[action.name];
    if (!blow) return;
    if (this.blows !== this.interaction.blows) {
      this.blows = this.interaction.blows;
      this.aimed = this.target(feet, blow.far);
    }
    const enemy = this.aimed;
    if (!enemy || !enemy.alive || action.frame > blow.frame + 3 || action.back) return;
    const dx = enemy.pos.x - feet.x, dz = enemy.pos.z - feet.z;
    const d = Math.hypot(dx, dz) || 1;
    if (d > (blow.far ?? AIM) + 0.4) return; // saiu do alcance: o golpe não persegue
    const k = 1 - Math.exp(-26 * dt);
    this.player.facing = lerpAngle(this.player.facing, Math.atan2(dx, dz), k);
    if (blow.far) return;
    const go = Math.min(Math.max(0, d - enemy.def.radius - blow.gap) * k, LUNGE * dt) / d;
    this.player.nudge(dx * go, dz * go);
  }

  /** Robô mais perto dentro do alcance, preferindo o que está para onde o direcional aponta (ou na frente). */
  target(feet, range = AIM) {
    const facing = this.interaction.heading ?? this.player.facing;
    let best = null, least = Infinity;
    for (const enemy of this.enemies) {
      const dx = enemy.pos.x - feet.x, dz = enemy.pos.z - feet.z;
      const d = Math.hypot(dx, dz);
      if (!enemy.open || d > range) continue;
      const cost = d - 1.2 * ((dx * Math.sin(facing) + dz * Math.cos(facing)) / (d || 1));
      if (cost < least) { least = cost; best = enemy; }
    }
    return best;
  }

  /** O punho ou o pé está avançando: quem estiver no caminho leva, uma vez por golpe. */
  swing(name, point, first) {
    if (first) this.struck.clear();
    const blow = BLOWS[name];
    if (this.state !== 'fight' || this.character.action.frame < blow.frame) return;
    const { feet, facing } = this.player;
    const sin = Math.sin(facing), cos = Math.cos(facing);
    const reach = blow.wide ? Math.hypot(point.x - feet.x, point.z - feet.z) : (point.x - feet.x) * sin + (point.z - feet.z) * cos;
    for (const enemy of this.enemies) {
      if (this.struck.has(enemy)) continue;
      const dx = enemy.pos.x - feet.x, dz = enemy.pos.z - feet.z;
      const front = dx * sin + dz * cos, side = Math.abs(dx * cos - dz * sin);
      if (front < 0 || front - enemy.def.radius > reach + SLACK || side > enemy.def.radius + (blow.wide ? 0.8 : 0.28)) continue;
      if (Math.abs(enemy.pos.y - feet.y) > 1) continue;
      this.struck.add(enemy);
      if (blow.far) this.player.velocity.multiply(BRAKE);
      const dir = { x: sin, z: cos };
      this.land(enemy, blow.damage, dir, blow.heavy, this.contact(enemy, point, dir), blow.power);
    }
  }

  /** Onde o punho ou o pé encosta no corpo; varia um pouco, para não quebrar sempre a mesma placa. */
  contact(enemy, point, dir) {
    const at = enemy.center();
    const tall = enemy.def.kind === 'humanoid' ? enemy.height : 0.35;
    const low = enemy.def.kind === 'humanoid' ? enemy.pos.y + tall * 0.45 : at.y - tall / 2;
    const off = (Math.random() - 0.5) * enemy.def.radius * 1.5;
    at.x += -dir.x * enemy.def.radius * 0.5 + dir.z * off;
    at.z += -dir.z * enemy.def.radius * 0.5 - dir.x * off;
    at.y = Math.min(low + (enemy.def.kind === 'humanoid' ? tall * 0.52 : tall), Math.max(low, point.y + (Math.random() - 0.5) * 0.3));
    return at;
  }

  /** Acerto confirmado num robô. */
  land(enemy, damage, dir, heavy, at, power) {
    if (!enemy.hit(damage, dir, heavy, at, power)) return;
    const { alive } = enemy;
    this.combo++;
    this.comboTime = COMBO_TIME;
    this.beaten = 0;
    this.freeze = alive ? (heavy ? 0.085 : 0.05) : 0.13;
    this.sparks.burst(at, alive ? 9 : 40, enemy.def.accent);
    this.scatter(enemy, dir, heavy);
    this.score += 10 * Math.min(5, this.combo);
    if (!alive) this.score += enemy.def.points;
  }

  /** Faz voar as peças que o golpe soltou; no último golpe, o robô inteiro. */
  scatter(enemy, dir, heavy) {
    const pieces = enemy.drop();
    if (!pieces.length) return;
    const middle = enemy.center(), out = new THREE.Vector3(), ruined = !enemy.alive;
    const force = ruined ? (heavy ? 4.6 : 3.4) : 2.2;
    pieces.forEach((node, i) => {
      out.subVectors(node.position, middle).normalize().multiplyScalar(ruined ? 1.6 : 1.3);
      const v = new THREE.Vector3().randomDirection().multiplyScalar(0.9).add(out);
      v.x += dir.x * force * (0.6 + Math.random() * 0.7);
      v.z += dir.z * force * (0.6 + Math.random() * 0.7);
      const aside = (Math.random() - 0.5) * 3;
      v.x += dir.z * aside;
      v.z -= dir.x * aside;
      v.y += (ruined ? 1.6 : 0.9) + Math.random() * 1.8;
      this.debris.add(node, v, 4 + Math.random() * 10, ruined && i === pieces.length - 1 ? 2.6 : 0);
      if (!ruined) this.sparks.burst(node.position, 5, '#ffd27a');
    });
    if (ruined) this.smoke.puff(middle, 9, 0.34, 0.45);
  }

  /** Robô arremessado bateu na parede ou no chão. */
  clank(at, speed) {
    this.sparks.burst(at, Math.min(14, Math.round(speed * 2)), '#ffd27a');
    if (speed > 3) this.smoke.puff(at, 2, 0.16, 0.22);
  }

  /** Bola, garrafa ou pedra chutada também machuca. */
  thrown() {
    for (const item of this.items.all) {
      const { velocity: v, mesh } = item;
      if (item.held || Math.hypot(v.x, v.z) < ITEM_HIT.speed) continue;
      const enemy = this.enemies.find((e) => e.open && Math.hypot(e.pos.x - mesh.position.x, e.pos.z - mesh.position.z) < e.def.radius + item.r
        && Math.abs(mesh.position.y - e.center().y) < e.height * 0.7);
      if (!enemy) continue;
      const speed = Math.hypot(v.x, v.z);
      this.land(enemy, ITEM_HIT.damage, { x: v.x / speed, z: v.z / speed }, false, mesh.position);
      v.x *= -0.3;
      v.z *= -0.3;
    }
  }

  shoot(enemy, feet) {
    const from = enemy.center();
    from.y -= 0.14;
    this.shots.fire(from, new THREE.Vector3(feet.x, feet.y + 1.15, feet.z), enemy.def.accent, enemy.def.damage);
  }

  shotTouches({ mesh, v, damage }, feet) {
    const { x, y, z } = mesh.position;
    if (this.state !== 'fight' || Math.hypot(x - feet.x, z - feet.z) > 0.36 || y < feet.y || y > feet.y + 2) return false;
    const L = Math.hypot(v.x, v.z) || 1;
    this.hurt(damage, { x: v.x / L, z: v.z / L });
    return true;
  }

  /**
   * O Guto leva um golpe.
   * @param {number} damage
   * @param {{x: number, z: number}} dir para onde empurra
   * @param {'light'|'stagger'|'launch'} [blow] força
   */
  hurt(damage, dir, blow = 'light') {
    if (this.safe > 0 || this.state !== 'fight') return;
    this.hp = Math.max(0, this.hp - damage);
    this.beaten++;
    this.calm = POISE.seconds;
    const kind = !this.hp ? 'faint' : this.beaten >= POISE.hits ? 'launch' : blow;
    if (kind === 'launch') this.beaten = 0;
    this.interaction.hurt(kind, dir);
    this.safe = SAFE[kind];
    this.combo = 0;
    this.freeze = kind === 'light' ? 0.05 : 0.09;
    const { feet } = this.player;
    this.sparks.burst(new THREE.Vector3(feet.x - dir.x * 0.25, feet.y + 1.2, feet.z - dir.z * 0.25), 7, '#ffd27a');
    this.notify('hurt');
    if (!this.hp) this.finish('lose');
  }
}
