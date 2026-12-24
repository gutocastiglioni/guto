import { vi } from 'vitest';
import { Combat } from '../../src/combat/combat.js';
import { alleyPoint, onAvenue, progress, walkable, waypoint } from '../../src/combat/arena.js';
import { START } from '../../src/world/layout.js';
import { Game } from './game.js';

/** Sorteio repetível para a luta sair igual em toda rodada. */
export function seeded(seed = 11) {
  let n = seed;
  vi.spyOn(Math, 'random').mockImplementation(() => (n = (n * 16807) % 2147483647) / 2147483647);
}

/** O jogo sem tela com a briga ligada, na mesma ordem de main.js. */
export class Fight extends Game {
  constructor(octree, x = START.x, z = START.z, facing = 0) {
    super(octree, x, z, facing);
    this.events = [];
    this.combat = new Combat(this, (event, data) => this.events.push([event, data]));
    const update = this.interaction.update.bind(this.interaction);
    this.interaction.update = (dt, move, wants) => {
      const out = update(dt, move, wants);
      this.combat.update(dt, 1 / 60);
      return out;
    };
    this.wants = {};
  }

  /** Um quadro com o tempo da briga (parada do impacto incluída). */
  tick(wants, options = {}) { this.frame(wants, { ...options, dt: (1 / 60) * this.combat.pace }); }

  /** Jogador automático: vai até o robô mais perto e bate; sem robô, segue pelo beco. */
  bot(i) {
    const { feet } = this.player;
    const foe = this.combat.alive.sort((a, b) => a.pos.distanceTo(feet) - b.pos.distanceTo(feet))[0];
    const to = foe ? foe.pos : onAvenue(feet.x, feet.z) ? alleyPoint(8) : alleyPoint(progress(feet) + 4);
    const d = Math.hypot(to.x - feet.x, to.z - feet.z);
    const p = d > 3 ? waypoint(feet, to) : to;
    const L = Math.hypot(p.x - feet.x, p.z - feet.z) || 1;
    const close = foe && d < 1.3;
    const move = close ? { x: 0, z: 0, mag: 0 } : { x: (p.x - feet.x) / L, z: (p.z - feet.z) / L, mag: 1 };
    this.tick(close && foe.open ? { [i % 3 ? 'punch' : 'kick']: true } : {}, { move, run: d > 3 });
  }
}

/** Robô em estado impossível, ou null. */
export function lost(enemy) {
  const { x, y, z } = enemy.pos;
  if (![x, y, z, enemy.yaw, enemy.fly].every(Number.isFinite)) return `NaN em ${enemy.id}`;
  if (!walkable(x, z)) return `${enemy.id} fora da área em ${x.toFixed(1)}, ${z.toFixed(1)}`;
  return null;
}
