/** Briga rápida: tempo dos golpes, sequências, esquiva, guarda e o corpo levando dano. */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { alleyPoint, floorAt } from '../src/combat/arena.js';
import { groundAt } from '../src/world/layout.js';
import { world } from './helpers/game.js';
import { Fight, seeded } from './helpers/fight.js';

let octree;
beforeAll(() => { octree = world(); });
beforeEach(() => seeded());
afterEach(() => vi.restoreAllMocks());

/** Beco na altura `s`, com robôs parados às distâncias pedidas à frente do Guto. */
function ring(gaps = [], { s = 20, id = 'grokao' } = {}) {
  const at = alleyPoint(s), to = alleyPoint(s + 1);
  const g = new Fight(octree, at.x, at.z, Math.atan2(to.x - at.x, to.z - at.z));
  g.combat.stage = () => {};
  g.play(0.3);
  if (gaps.length) g.combat.spawn(gaps.map(() => [id, 5]), g.player.feet);
  const { feet, facing } = g.player;
  g.combat.enemies.forEach((e, i) => {
    e.pos.set(feet.x + Math.sin(facing) * gaps[i], 0, feet.z + Math.cos(facing) * gaps[i]);
    e.pos.y = floorAt(e.pos.x, e.pos.z);
    e.yaw = facing + Math.PI;
    e.hp = 9999;
    e.go('chase');
    e.wait = 99;
  });
  return g;
}
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
/** Aperta os botões a cada `every` quadros e anota os golpes que saem, com o segundo de cada um. */
function press(g, buttons, every = 9, seconds = 1.6) {
  const seen = [];
  let blows = g.interaction.blows;
  for (let i = 0; i < seconds * 60; i++) {
    g.tick(i % every === 0 && buttons[i / every] ? { [buttons[i / every]]: true } : {});
    if (g.interaction.blows !== blows) { blows = g.interaction.blows; seen.push([g.character.action.name, i / 60]); }
  }
  return seen;
}

describe('golpes', () => {
  it.each([['punch', 0.2], ['kick', 0.25]])('%s acerta logo depois do botão', (button, limit) => {
    const g = ring([1.1]);
    let t = 0;
    for (; t < 1 && !g.combat.combo; t += 1 / 60) g.tick(t ? {} : { [button]: true });
    expect(t).toBeLessThan(limit);
  });

  it.each([
    [['punch', 'punch', 'punch'], ['soco', 'direto', 'gancho']],
    [['punch', 'punch', 'kick'], ['soco', 'direto', 'circular']],
    [['kick', 'kick'], ['chute', 'giratorio']],
    [['punch', 'punch', 'punch', 'punch'], ['soco', 'direto', 'gancho', 'soco'], 17],
  ])('%j vira %j, com um golpe a cada ~0,3 s e nenhum botão perdido', (buttons, blows, every) => {
    const seen = press(ring(), buttons, every);
    expect(seen.map(([name]) => name)).toEqual(blows);
    for (let i = 1; i < seen.length; i++) expect(seen[i][1] - seen[i - 1][1]).toBeLessThan(0.4);
  });

  it('a sequência inteira acerta, e o último golpe derruba', () => {
    const g = ring([1.6], { id: 'gepeto' });
    press(g, ['punch', 'punch', 'kick'], 9, 0.95);
    expect(9999 - g.combat.enemies[0].hp).toBe(12 + 12 + 24);
    expect(g.combat.enemies[0].state).toBe('down');
  });

  it('depois de um respiro a sequência recomeça', () => {
    const g = ring();
    expect(press(g, ['punch'], 9, 1.2)[0][0]).toBe('soco');
    expect(press(g, ['punch'], 9, 0.5)[0][0]).toBe('soco');
  });

  it('direcional escolhe o alvo atrás e a investida alcança', () => {
    const g = ring([1.3, -2]);
    const back = { x: -Math.sin(g.player.facing), z: -Math.cos(g.player.facing), mag: 1 };
    for (let i = 0; i < 25; i++) g.tick(i ? {} : { punch: true }, { move: back });
    expect(g.combat.enemies[1].hp).toBeLessThan(9999);
    expect(g.combat.enemies[0].hp).toBe(9999);
  });
});

describe('voadora', () => {
  const ahead = (g) => ({ x: Math.sin(g.player.facing), z: Math.cos(g.player.facing), mag: 1 });

  it('chutar correndo ou no pulo salta ~3 m para a frente, acerta o robô e derruba; pousa e devolve o controle', () => {
    for (const how of ['correndo', 'pulando']) {
      const g = ring([how === 'correndo' ? 5.5 : 2.4], { id: 'gepeto' });
      const [enemy] = g.combat.enemies;
      const move = ahead(g);
      for (let i = 0; i < (how === 'correndo' ? 24 : 8); i++) g.tick({}, { move, run: how === 'correndo', jump: how === 'pulando' && i === 0 });
      const from = g.player.feet;
      let height = 0, frames = 0;
      g.tick({ kick: true }, { move, run: true });
      expect(g.character.action.name, how).toBe('voadora');
      while (g.character.action.name && frames < 120) {
        g.tick({});
        frames++;
        height = Math.max(height, g.player.feet.y - from.y);
      }
      expect(height, how).toBeGreaterThan(0.1);
      expect(9999 - enemy.hp, how).toBe(28);
      expect(frames / 60, how).toBeLessThan(1.2);
      expect(g.player.onFloor, how).toBe(true);
    }
  });

  it('sem robô voa ~3 m; andando ou parado o chute continua no chão', () => {
    const g = ring();
    const move = ahead(g);
    for (let i = 0; i < 24; i++) g.tick({}, { move, run: true });
    const from = g.player.feet;
    g.tick({ kick: true }, { move, run: true });
    while (g.character.action.aloft) g.tick({});
    expect(flat(g.player.feet, from)).toBeGreaterThan(2.4);
    const w = ring();
    for (let i = 0; i < 24; i++) w.tick({}, { move });
    w.tick({ kick: true }, { move });
    expect(w.character.action.name).toBe('chute');
  });
});

describe('esquiva', () => {
  it('sai para onde o direcional aponta, sem levar golpe, e corta o fim do soco', () => {
    const g = ring();
    const from = g.player.feet;
    const move = { x: Math.cos(g.player.facing), z: -Math.sin(g.player.facing), mag: 1 };
    g.tick({ punch: true });
    for (let i = 0; i < 6; i++) g.tick({});
    g.tick({ dodge: true });
    let i = 0;
    for (; i < 30 && !g.character.action.name.startsWith('esquiva'); i++) g.tick({}, { move });
    expect(i / 60).toBeLessThan(0.25);
    g.combat.hurt(10, { x: 1, z: 0 });
    expect(g.combat.hp).toBe(100);
    for (let k = 0; k < 18; k++) g.tick({}, { move });
    const d = g.player.feet.sub(from);
    expect(d.x * move.x + d.z * move.z).toBeGreaterThan(0.6);
  });

  it('parado recua ~1,6 m; contra a parede para nela, também a 20 quadros por segundo', () => {
    const g = ring();
    const from = g.player.feet, { facing } = g.player;
    for (let i = 0; i < 30; i++) g.tick(i ? {} : { dodge: true });
    const d = g.player.feet.sub(from);
    expect(-(d.x * Math.sin(facing) + d.z * Math.cos(facing))).toBeGreaterThan(1.3);
    for (const side of [1, -1]) {
      const w = ring();
      const move = { x: side * Math.cos(w.player.facing), z: -side * Math.sin(w.player.facing), mag: 1 };
      for (let i = 0; i < 80; i++) w.frame(i % 10 ? {} : { dodge: true }, { move, dt: 1 / 20 });
      expect(Math.abs(w.player.feet.y - groundAt(w.player.feet.x, w.player.feet.z))).toBeLessThan(0.3);
      expect(flat(w.player.feet, alleyPoint(20))).toBeLessThan(6);
    }
  });
});

describe('guarda', () => {
  it('com robô perto fica de frente para ele andando para trás e para o lado; longe, volta ao normal', () => {
    const g = ring([2.5]);
    const [enemy] = g.combat.enemies;
    enemy.update = () => {}; // parado no lugar
    const { facing } = g.player;
    const back = { x: -Math.sin(facing), z: -Math.cos(facing), mag: 1 };
    const from = g.player.feet;
    for (let i = 0; i < 30; i++) g.tick({}, { move: back });
    expect(flat(g.player.feet, from)).toBeGreaterThan(1);
    const { feet } = g.player;
    const to = Math.atan2(enemy.pos.x - feet.x, enemy.pos.z - feet.z);
    expect(Math.cos(g.player.facing - to)).toBeGreaterThan(0.97);
    expect(g.character.guard).toMatchObject({ up: true, back: true });
    expect(g.at('hand_L').y - feet.y).toBeGreaterThan(1.2); // punhos no alto
    enemy.pos.x += 30;
    for (let i = 0; i < 60; i++) g.tick({});
    expect(g.character.guard).toMatchObject({ up: false, weight: 0 });
    expect(g.player.look).toBeNull();
  });
});

describe('levar dano', () => {
  const dir = (g) => ({ x: -Math.sin(g.player.facing), z: -Math.cos(g.player.facing) });
  const run = (g, seconds, each = () => {}) => { for (let i = 0; i < seconds * 60; i++) { g.tick({}); each(); } };
  /** Ponto mais baixo entre cabeça, quadril e mãos em relação ao piso debaixo dele. */
  const lowest = (g) => Math.min(...['head', 'hips', 'hand_L', 'hand_R'].map((b) => { const p = g.at(b); return p.y - groundAt(p.x, p.z); }));

  it('golpe leve sacode, corta o soco e logo devolve o controle', () => {
    const g = ring();
    g.tick({ punch: true });
    g.combat.hurt(8, dir(g), 'light');
    expect(g.character.action.name).toMatch(/^dano/);
    run(g, 0.2);
    g.tick({ punch: true });
    run(g, 0.3);
    expect(g.character.action.name).toBe('soco');
  });

  it('golpe médio faz cambalear para trás', () => {
    const g = ring();
    const from = g.player.feet;
    g.combat.hurt(6, dir(g), 'stagger');
    run(g, 0.8);
    expect(flat(g.player.feet, from)).toBeGreaterThan(0.8);
    expect(g.character.action.name).toBeNull();
  });

  it.each([5, 20, 45, 70])('golpe forte arremessa, ele cai deitado e levanta (beco em s = %i)', (s) => {
    const g = ring([], { s });
    const from = g.player.feet;
    let far = 0, height = 0, low = 9, under = 9;
    g.combat.hurt(16, dir(g), 'launch');
    run(g, 2.4, () => {
      far = Math.max(far, flat(g.player.feet, from));
      height = Math.max(height, g.player.feet.y - from.y);
      low = Math.min(low, g.at('head').y - g.player.feet.y);
      under = Math.min(under, lowest(g));
    });
    expect(far).toBeGreaterThan(1.8);
    expect(height).toBeGreaterThan(0.15);
    expect(low).toBeLessThan(0.5);
    expect(under).toBeGreaterThan(-0.06); // não afunda no piso
    expect(g.character.action.name).toBeNull();
    expect(g.at('head').y - g.player.feet.y).toBeGreaterThan(1.5);
  });

  it('caído não apanha nem é alvo; larga o que tinha na mão', () => {
    const g = ring([1.2]);
    const item = g.items.all[0];
    Object.assign(g.interaction, { held: item, from: item.mesh.position.clone(), snap: 1, turned: item.mesh.quaternion.clone() });
    item.held = true;
    g.combat.hurt(16, dir(g), 'launch');
    expect(g.interaction.held).toBeNull();
    g.combat.enemies[0].wait = 0;
    run(g, 1.2);
    g.combat.hurt(16, dir(g), 'launch');
    expect(g.combat.hp).toBe(84);
  });

  it('o terceiro golpe seguido derruba; revidar zera a conta', () => {
    const g = ring([1.1]);
    const hit = () => { g.combat.safe = 0; g.combat.hurt(5, dir(g), 'light'); };
    hit(); hit();
    g.combat.land(g.combat.enemies[0], 1, { x: 0, z: 1 }, false, new THREE.Vector3());
    hit(); hit();
    expect(g.character.action.name).toMatch(/^dano/);
    hit();
    expect(g.character.action.name).toBe('queda');
  });

  it('HP zerado: desmaia, fica no chão até o cartão, e recomeçar põe de pé', () => {
    const g = ring();
    g.combat.hurt(100, dir(g), 'light');
    expect(g.character.action.name).toBe('desmaio');
    let seconds = 0;
    while (!g.events.some(([e]) => e === 'lose') && seconds < 8) { g.tick({ punch: true, dodge: true }); seconds += 1 / 60; }
    expect(seconds).toBeLessThan(4);
    expect(g.character.action.name).toBe('desmaio');
    expect(g.at('head').y - g.player.feet.y).toBeLessThan(0.5);
    g.player.reset(); g.character.settle(); g.interaction.reset(); g.combat.reset();
    run(g, 0.3);
    expect(g.at('head').y - g.player.feet.y).toBeGreaterThan(1.6);
  });

  it('arremessado contra a parede, cabeça e pés não entram nela', () => {
    for (const side of [1, -1]) {
      const g = ring();
      const f = g.player.facing;
      const wall = { x: side * Math.cos(f), z: -side * Math.sin(f) };
      const from = g.player.feet;
      const gap = octree.rayIntersect(new THREE.Ray(new THREE.Vector3(from.x, from.y + 0.6, from.z), new THREE.Vector3(wall.x, 0, wall.z))).distance;
      g.combat.hurt(16, wall, 'launch');
      let deep = -9;
      run(g, 2, () => { for (const b of ['head', 'foot_L', 'foot_R']) { const p = g.at(b).sub(from); deep = Math.max(deep, p.x * wall.x + p.z * wall.z); } });
      expect(deep).toBeLessThan(gap + 0.05);
    }
  });
});
