import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import * as THREE from 'three';
import { START, inAlley } from '../src/world/layout.js';
import { toAvenue } from '../src/world/scenery.js';
import { ROSTER } from '../src/combat/roster.js';
import { ZONES, alleyPoint, entrance, walkable, floorAt } from '../src/combat/arena.js';
import { Enemy } from '../src/combat/enemy.js';
import { PLAYER_HP } from '../src/combat/combat.js';
import { legAngles, footAt, STANCE } from '../src/combat/parts.js';
import { headingToYaw, moveVector } from '../src/player/math.js';
import { world, Game } from './helpers/game.js';
import { Fight, seeded, lost } from './helpers/fight.js';

let octree;
beforeAll(() => { octree = world(); });
beforeEach(() => seeded());
afterEach(() => vi.restoreAllMocks());

/** Luta no beco com um robô só, parado à frente do Guto, sem as ondas. */
function duel(id, gap, s = 20) {
  const at = alleyPoint(s), to = alleyPoint(s + 1);
  const g = new Fight(octree, at.x, at.z, Math.atan2(to.x - at.x, to.z - at.z));
  g.combat.stage = () => {};
  g.play(0.3);
  g.combat.spawn([[id, 5]], g.player.feet);
  const [enemy] = g.combat.enemies;
  const { feet, facing } = g.player;
  enemy.pos.set(feet.x + Math.sin(facing) * gap, 0, feet.z + Math.cos(facing) * gap);
  enemy.pos.y = floorAt(enemy.pos.x, enemy.pos.z);
  enemy.yaw = facing + Math.PI;
  enemy.go('chase');
  enemy.wait = 99;
  return { g, enemy };
}

describe('partida', () => {
  it('começa na avenida, em frente ao Tai Bar e à boca do beco, e segurar para frente entra nele', () => {
    const { s, e } = toAvenue(START.x, START.z);
    expect(e).toBeLessThan(-0.5);
    expect(Math.abs(s - 9.5)).toBeLessThan(1); // a quina do bar com o beco fica em s = 9,5
    const yaw = headingToYaw(START.heading);
    const g = new Game(octree, START.x, START.z, yaw + Math.PI);
    g.play(5, { move: moveVector(yaw, 0, 1) });
    expect(Math.hypot(g.player.feet.x - START.x, g.player.feet.z - START.z)).toBeGreaterThan(5);
    expect(inAlley(g.player.feet.x, g.player.feet.z)).toBe(true);
  });

  it('dá para vencer todas as ondas, sem robô fora da área, e no máximo dois atacam por vez', () => {
    const g = new Fight(octree);
    const seen = new Set(), bad = new Set();
    let most = 0, i = 0;
    for (; i < 60 * 420 && g.combat.state !== 'win'; i++) {
      g.combat.hp = PLAYER_HP; // o robô automático não desvia
      g.bot(i);
      for (const e of g.combat.enemies) { seen.add(e.id); const l = lost(e); if (l) bad.add(l); }
      most = Math.max(most, g.combat.enemies.filter((e) => ['windup', 'strike'].includes(e.state)).length);
    }
    expect([...bad]).toEqual([]);
    expect(g.combat.state, `parou na área ${g.combat.zone + 1}, grupo ${g.combat.group}, vivos ${g.combat.alive.map((e) => `${e.id}@${e.pos.x.toFixed(1)}`)}`).toBe('win');
    expect([...seen].sort()).toEqual(Object.keys(ROSTER).sort());
    expect(most).toBeLessThanOrEqual(2);
    expect(g.combat.score).toBeGreaterThan(1000);
    expect(g.events.filter(([e]) => e === 'zone')).toHaveLength(ZONES.length);
    for (let k = 0; k < 200; k++) g.tick({});
    expect(g.events.filter(([e]) => e === 'win')).toHaveLength(1);
  }, 120000);

  it('parado, o Guto cai; recomeçar devolve tudo', () => {
    const g = new Fight(octree);
    for (let i = 0; i < 60 * 120 && !g.events.some(([e]) => e === 'lose'); i++) g.tick({});
    expect(g.combat.hp).toBe(0);
    expect(g.events.filter(([e]) => e === 'lose')).toHaveLength(1);
    g.combat.reset();
    expect(g.combat).toMatchObject({ hp: PLAYER_HP, score: 0, zone: 0, group: -1, state: 'fight' });
    expect(g.combat.enemies).toHaveLength(0);
    expect(g.combat.shots.all).toHaveLength(0);
  }, 60000);
});

describe('golpes do Guto', () => {
  for (const [id, wants, gap] of [['gepeto', { punch: true }, 1.1], ['gepeto', { kick: true }, 1.1], ['lhama', { punch: true }, 1.1], ['lhama', { kick: true }, 1.0], ['chefao', { punch: true }, 1.3]]) {
    it(`${Object.keys(wants)[0]} acerta ${id} uma vez só`, () => {
      const { g, enemy } = duel(id, gap);
      const spy = vi.spyOn(enemy, 'hit');
      g.tick(wants);
      for (let i = 0; i < 90; i++) g.tick({});
      expect(spy).toHaveBeenCalledTimes(1);
      expect(enemy.hp).toBeLessThan(enemy.def.hp);
      expect(g.combat.score).toBeGreaterThan(0);
    });
  }

  it('drone ao alcance do braço também leva', () => {
    const { g, enemy } = duel('copiloto', 1.1);
    g.tick({ punch: true });
    for (let i = 0; i < 90; i++) g.tick({});
    expect(enemy.hp).toBeLessThan(enemy.def.hp);
  });

  it('longe ou atrás não acerta', () => {
    const { g, enemy } = duel('gepeto', 3);
    const spy = vi.spyOn(enemy, 'hit');
    g.tick({ punch: true });
    for (let i = 0; i < 50; i++) g.tick({});
    expect(spy).not.toHaveBeenCalled();
  });

  it('a mira não puxa o Guto atrás de um robô que saiu do alcance', () => {
    const { g, enemy } = duel('gepeto', 1.6);
    g.tick({ punch: true });
    const before = g.player.feet;
    enemy.pos.x += 40;
    for (let i = 0; i < 12; i++) g.combat.aim(1 / 60, g.player.feet);
    expect(g.player.feet.distanceTo(before)).toBeLessThan(0.01);
  });

  it('chute derruba, robô no chão não leva golpe, e ele levanta', () => {
    const { g, enemy } = duel('gepeto', 1.1);
    enemy.hit(5, { x: 1, z: 0 }, true);
    expect(enemy.state).toBe('down');
    expect(enemy.hit(5, { x: 1, z: 0 }, false)).toBe(false);
    for (let i = 0; i < 150; i++) g.tick({});
    expect(enemy.open).toBe(true);
  });

  it('pedra chutada machuca', () => {
    const { g, enemy } = duel('gepeto', 2.5);
    const stone = g.items.all.find((i) => i.id === 'pedra');
    const { feet, facing } = g.player;
    stone.mesh.position.set(enemy.pos.x - Math.sin(facing) * 0.8, enemy.pos.y + 0.8, enemy.pos.z - Math.cos(facing) * 0.8);
    g.items.release(stone, new THREE.Vector3(Math.sin(facing) * 6, 0, Math.cos(facing) * 6));
    for (let i = 0; i < 20; i++) g.tick({});
    expect(feet.x).not.toBeNaN();
    expect(enemy.hp).toBeLessThan(enemy.def.hp);
  });
});

describe('ataques dos robôs', () => {
  for (const id of ['gepeto', 'lhama', 'copiloto', 'chefao']) {
    it(`${id} avisa (olhos vermelhos) e depois machuca quem fica parado`, () => {
      const { g, enemy } = duel(id, id === 'copiloto' ? 3 : 1.5);
      enemy.wait = 0;
      let warned = 0;
      for (let i = 0; i < 60 * 8 && g.combat.hp === PLAYER_HP; i++) { g.tick({}); if (enemy.state === 'windup') warned++; }
      expect(g.combat.hp).toBe(PLAYER_HP - enemy.def.damage);
      expect(warned / 60).toBeGreaterThan(enemy.def.windup * 0.8);
    });
  }

  it('depois de um golpe há um instante sem levar outro', () => {
    const { g } = duel('gepeto', 4);
    g.combat.hurt(10, { x: 1, z: 0 });
    g.combat.hurt(10, { x: 1, z: 0 });
    expect(g.combat.hp).toBe(PLAYER_HP - 10);
  });
});

describe('caminho e corpo', () => {
  it('robô acha o Guto da avenida para o beco e do beco para a avenida', () => {
    for (const [from, to] of [[START, alleyPoint(25)], [alleyPoint(25), START]]) {
      const enemy = new Enemy('gepeto', from, 0);
      const feet = new THREE.Vector3(to.x, floorAt(to.x, to.z), to.z);
      const ctx = { feet, turn: false, octree, crowd: [enemy], strike() {}, shoot() {} };
      let i = 0;
      for (; i < 60 * 30 && enemy.pos.distanceTo(feet) > 3.5; i++) enemy.update(1 / 60, ctx);
      expect(enemy.pos.distanceTo(feet)).toBeLessThan(3.5);
    }
  });

  it('todo ponto de entrada fica na área de luta', () => {
    const spots = [START, ...Array.from({ length: 46 }, (_, i) => alleyPoint(i * 2 + 4))];
    for (const p of spots) for (const zone of ZONES) for (const [, ahead] of [...zone.groups.flat(), ...(zone.helpers ?? [])]) {
      const { x, z } = entrance(p, ahead, 1);
      expect(walkable(x, z), `de ${p.x} a ${ahead}`).toBe(true);
      if (toAvenue(x, z).e > 0.3) expect(inAlley(x, z)).toBe(true);
    }
  });

  it('a perna chega ao alvo e o pé apoiado anda para trás na velocidade do corpo', () => {
    for (const side of [1, -1]) for (const [z, y] of [[0, -0.7], [0.25, -0.7], [-0.3, -0.65]]) {
      const { hip, knee } = legAngles(0.41, 0.41, z, y, side);
      expect(-0.41 * Math.sin(hip) - 0.41 * Math.sin(hip + knee)).toBeCloseTo(z, 5);
      expect(-0.41 * Math.cos(hip) - 0.41 * Math.cos(hip + knee)).toBeCloseTo(y, 5);
    }
    expect(footAt(0.1, 0.6, 0.1).along - footAt(0.2, 0.6, 0.1).along).toBeCloseTo((0.6 * 0.1) / STANCE, 6);
  });
});
