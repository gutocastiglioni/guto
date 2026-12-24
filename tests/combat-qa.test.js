/** QA de borda do combate: dt variável, botões aleatórios, resets em qualquer instante, fuga, itens e vazamentos. */
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { START, inAlley } from '../src/world/layout.js';
import { avenuePoint, toAvenue } from '../src/world/scenery.js';
import { AVENUE, groundAt } from '../src/world/layout.js';
import { alleyPoint, walkable, ZONES, onAvenue } from '../src/combat/arena.js';
import { PLAYER_HP } from '../src/combat/combat.js';
import { world } from './helpers/game.js';
import { Fight, seeded, lost } from './helpers/fight.js';

let octree;
beforeAll(() => { octree = world(); });
beforeEach(() => seeded(5));
afterEach(() => vi.restoreAllMocks());

/** Sorteio próprio (Math.random está preso pelo seeded). */
const rng = (seed) => { let n = seed; return () => (n = (n * 48271) % 2147483647) / 2147483647; };

const av = (s, e = -1) => { const [x, z] = avenuePoint(s, e); return { x, z }; };
const SPOTS = {
  start: START,
  avenidaOeste: av(-(AVENUE.half - 1.5)),
  avenidaLeste: av(AVENUE.half - 1.5),
  boca: alleyPoint(3),
  meio: alleyPoint(30),
  dobra: alleyPoint(56),
  fundo: alleyPoint(84),
};

/** Estado impossível do jogo inteiro neste quadro, ou null. */
function broken(g) {
  const { feet, velocity } = g.player;
  if (![feet.x, feet.y, feet.z, velocity.x, velocity.y, velocity.z, g.player.facing, g.combat.hp, g.combat.score].every(Number.isFinite)) return 'NaN no Guto/combate';
  if (!walkable(feet.x, feet.z)) return `Guto fora do beco/avenida em ${feet.x.toFixed(2)}, ${feet.z.toFixed(2)}`;
  const floor = groundAt(feet.x, feet.z);
  if (feet.y < floor - 1 || feet.y > floor + 4) return `Guto fora da altura: y ${feet.y.toFixed(2)} piso ${floor.toFixed(2)}`;
  for (const e of g.combat.enemies) { const l = lost(e); if (l) return l; }
  if (g.combat.tags.size !== g.combat.enemies.length) return `tags ${g.combat.tags.size} != robôs ${g.combat.enemies.length}`;
  if (g.combat.shots.all.length > 60) return 'tiros demais';
  return null;
}

/** Quadros com botões e direção aleatórios e dt de 0 a 0,05. */
function fuzz(g, frames, seed, hooks = {}) {
  const r = rng(seed);
  let move = { x: 0, z: 0, mag: 0 }, run = false;
  const events = hooks.events ?? [];
  for (let i = 0; i < frames; i++) {
    if (i % 15 === 0) { const a = r() * Math.PI * 2; move = r() < 0.15 ? { x: 0, z: 0, mag: 0 } : { x: Math.sin(a), z: Math.cos(a), mag: 1 }; run = r() < 0.5; }
    const wants = {};
    const b = r();
    if (b < 0.12) wants.punch = true; else if (b < 0.22) wants.kick = true; else if (b < 0.27) wants.grab = true;
    const dt = r() < 0.1 ? 0 : r() * 0.05;
    g.combat.hp = Math.max(g.combat.hp, hooks.keepAlive ? 30 : 0);
    g.frame(wants, { move, run, jump: r() < 0.05, dt });
    const bad = broken(g);
    if (bad) return `quadro ${i}: ${bad}`;
    hooks.each?.(i);
  }
  return null;
}

const count = (g, name) => g.events.filter(([e]) => e === name).length;

describe('botões aleatórios e dt variável em vários pontos', () => {
  for (const [name, p] of Object.entries(SPOTS)) {
    it(`sem estado impossível: ${name}`, () => {
      const g = new Fight(octree, p.x, p.z, 0);
      expect(fuzz(g, 1500, name.length * 7 + 1, { keepAlive: true })).toBeNull();
      expect(count(g, 'lose')).toBeLessThanOrEqual(1);
      expect(count(g, 'win')).toBeLessThanOrEqual(1);
    });
  }
});

describe('reset no meio de tudo', () => {
  const clean = (g) => {
    expect(g.combat).toMatchObject({ hp: PLAYER_HP, score: 0, zone: 0, group: -1, state: 'fight' });
    expect(g.combat.enemies).toHaveLength(0);
    expect(g.combat.tags.size).toBe(0);
    expect(g.combat.shots.all).toHaveLength(0);
    expect(g.combat.root.children.filter((c) => c.isSprite || c.isGroup).length).toBeLessThanOrEqual(1); // só o grupo dos tiros
  };

  it('no meio de golpe, de tiro no ar e de inimigo caindo', () => {
    for (const trigger of ['golpe', 'tiro', 'caindo']) {
      const g = new Fight(octree, START.x, START.z, 0);
      let done = false;
      for (let i = 0; i < 60 * 90 && !done; i++) {
        g.combat.hp = PLAYER_HP;
        g.bot(i);
        if (trigger === 'golpe') done = Boolean(g.character.action.name) && g.combat.struck.size > 0;
        if (trigger === 'tiro') done = g.combat.shots.all.length > 0;
        if (trigger === 'caindo') done = g.combat.enemies.some((e) => e.state === 'down');
      }
      expect(done, `não chegou a ${trigger}`).toBe(true);
      g.combat.reset();
      clean(g);
      expect(fuzz(g, 600, 3, { keepAlive: true }), trigger).toBeNull();
    }
  }, 30000);

  it('depois da vitória e da derrota (aviso 1,5 s pendente não dispara depois do reset)', () => {
    const g = new Fight(octree);
    g.combat.hp = 1;
    g.combat.hurt(5, { x: 1, z: 0 });
    expect(g.combat.state).toBe('lose');
    g.combat.reset();
    for (let i = 0; i < 200; i++) g.tick({});
    expect(count(g, 'lose')).toBe(0);
    for (const e of [...g.combat.enemies]) g.combat.remove(e);
    g.combat.zone = ZONES.length - 1;
    g.combat.group = 99;
    g.combat.pause = 0;
    g.combat.update(1 / 60);
    expect(g.combat.state).toBe('win');
    g.combat.reset();
    clean(g);
    for (let i = 0; i < 200; i++) g.tick({});
    expect(count(g, 'win')).toBe(0);
  });

  it('win/lose avisam uma vez, mesmo com mais golpes e tempo passando', () => {
    const g = new Fight(octree);
    g.combat.hurt(PLAYER_HP, { x: 1, z: 0 });
    g.combat.hurt(PLAYER_HP, { x: 1, z: 0 });
    g.combat.finish('lose'); // chamada dupla acidental não pode reenfileirar
    for (let i = 0; i < 400; i++) g.tick({ punch: i % 7 === 0 });
    expect(count(g, 'lose')).toBe(1);
  });
});

describe('fugas e comportamento do grupo', () => {
  it('foge do grupo e volta: ninguém fica preso nem fora da área, a onda segue', () => {
    const g = new Fight(octree);
    let bad = null;
    for (let i = 0; i < 60 * 40 && !bad; i++) {
      g.combat.hp = PLAYER_HP;
      const far = Math.floor(i / 400) % 2 === 0; // 400 quadros fugindo, 400 lutando
      if (far) {
        const { feet } = g.player;
        const to = onAvenue(feet.x, feet.z) ? { x: START.x - 2, z: START.z } : alleyPoint(2);
        g.tick({}, { move: { x: Math.sign(to.x - feet.x) * 0.7, z: Math.sign(to.z - feet.z) * 0.7, mag: 1 }, run: true });
      } else g.bot(i);
      bad = broken(g);
    }
    expect(bad).toBeNull();
    expect(g.combat.zone + (g.combat.group + 1) / 10).toBeGreaterThan(0.1); // a briga andou
  }, 30000);

  it('corre até o fim sem lutar: termina em derrota ou vitória, sem NaN, uma vez só', () => {
    const g = new Fight(octree);
    let bad = null;
    for (let i = 0; i < 60 * 150 && !bad && g.combat.state === 'fight'; i++) {
      const { feet } = g.player;
      const sNow = onAvenue(feet.x, feet.z) ? 0 : (toAvenue(feet.x, feet.z), 1);
      const to = alleyPoint(sNow ? 90 : 8);
      const p = sNow ? alleyPoint(Math.min(90, 4 + i / 6)) : to;
      g.tick({}, { move: { x: Math.sign(p.x - feet.x), z: Math.sign(p.z - feet.z), mag: 1 }, run: true });
      bad = broken(g);
    }
    expect(bad).toBeNull();
    for (let i = 0; i < 300; i++) g.tick({});
    expect(count(g, 'lose') + count(g, 'win')).toBeLessThanOrEqual(1);
  }, 30000);

  it('pega e chuta itens durante a briga, e pula, sem quebrar', () => {
    const g = new Fight(octree);
    let bad = null;
    for (let i = 0; i < 60 * 40 && !bad; i++) {
      g.combat.hp = PLAYER_HP;
      const wants = i % 50 === 0 ? { grab: true } : i % 50 === 25 ? { kick: true } : {};
      g.tick(wants, { move: { x: Math.sin(i / 40), z: Math.cos(i / 40), mag: 1 }, jump: i % 90 === 0 });
      bad = broken(g);
    }
    expect(bad).toBeNull();
  }, 30000);
});

describe('muitas partidas seguidas', () => {
  it('não vaza robôs, etiquetas, tiros nem filhos de root', () => {
    const g = new Fight(octree);
    const base = g.combat.root.children.length;
    for (let round = 0; round < 12; round++) {
      let bad = fuzz(g, 400, 100 + round, { keepAlive: true });
      expect(bad).toBeNull();
      g.combat.reset();
      expect(g.combat.enemies).toHaveLength(0);
      expect(g.combat.tags.size).toBe(0);
      expect(g.combat.shots.all).toHaveLength(0);
      expect(g.combat.root.children.length).toBe(base);
    }
  }, 30000);

  it('depois de vencer várias áreas a lista de filhos volta ao tamanho de base', () => {
    const g = new Fight(octree);
    const base = g.combat.root.children.length;
    for (let i = 0; i < 60 * 150 && g.combat.zone < 2; i++) { g.combat.hp = PLAYER_HP; g.bot(i); }
    expect(g.combat.zone).toBeGreaterThanOrEqual(2);
    for (const e of g.combat.alive) g.combat.remove(e);
    for (let i = 0; i < 300; i++) g.tick({});
    for (const e of [...g.combat.enemies]) g.combat.remove(e);
    expect(g.combat.root.children.length).toBe(base);
    expect(inAlley(g.player.feet.x, g.player.feet.z) || onAvenue(g.player.feet.x, g.player.feet.z)).toBe(true);
  }, 60000);
});
