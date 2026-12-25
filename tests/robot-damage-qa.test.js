/** QA de borda dos robôs que quebram: dt estranho, reset no ar, pontas e bordas, quadro de levantar, itens, chefe, drone, vazamento, peças presas e mortes juntas. */
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import * as THREE from 'three';
import { ROSTER } from '../src/combat/roster.js';
import { alleyPoint, floorAt, walkable } from '../src/combat/arena.js';
import { Debris } from '../src/combat/debris.js';
import { Enemy } from '../src/combat/enemy.js';
import { avenuePoint } from '../src/world/scenery.js';
import { AVENUE, ALLEY_LENGTH } from '../src/world/layout.js';
import { world } from './helpers/game.js';
import { Fight, seeded, lost } from './helpers/fight.js';

let octree;
beforeAll(() => { octree = world(); });
beforeEach(() => seeded(31));
afterEach(() => vi.restoreAllMocks());

const dirAt = (s) => { const a = alleyPoint(s), b = alleyPoint(s + 1), L = Math.hypot(b.x - a.x, b.z - a.z); return { x: (b.x - a.x) / L, z: (b.z - a.z) / L }; };
const AHEAD = dirAt(30);
const neg = (d) => ({ x: -d.x, z: -d.z });
const across = (d) => ({ x: -d.z, z: d.x });
const av = (s, e) => { const [x, z] = avenuePoint(s, e); return { x, z }; };
const ids = Object.keys(ROSTER);

/** Um robô solto em `at`, com o jogador a 1,2 m dele; o laço é o do jogo (sem a luta). */
function robot(id, at, dir = AHEAD) {
  const enemy = new Enemy(id, at, Math.atan2(-dir.x, -dir.z));
  enemy.go('chase');
  enemy.wait = 99;
  const feet = new THREE.Vector3(at.x - dir.x * 1.2, floorAt(at.x, at.z), at.z - dir.z * 1.2);
  const clanks = [];
  const ctx = { feet, turn: false, octree, crowd: [enemy], strike() {}, shoot() {}, clank: (p, s) => clanks.push(s) };
  const run = (frames, each = () => {}, dt = 1 / 60) => { for (let i = 0; i < frames; i++) { enemy.update(typeof dt === 'function' ? dt(i) : dt, ctx); each(i); } };
  run(20);
  return { enemy, run, ctx, clanks };
}
const front = (enemy, dir, h = 0.7) => new THREE.Vector3(enemy.pos.x - dir.x * enemy.def.radius * 0.5, enemy.pos.y + enemy.height * h, enemy.pos.z - dir.z * enemy.def.radius * 0.5);
const hitHard = (enemy, dir) => { enemy.taken = 99; return enemy.hit(1, dir, true, front(enemy, dir, enemy.def.kind === 'humanoid' ? 0.7 : 0.5), enemy.def.boss ? 1 : undefined); };

/** Pontos do corpo mole fora de lugar, ou null. */
function softBad(enemy) {
  for (const { p } of enemy.rig.soft?.points ?? []) {
    if (![p.x, p.y, p.z].every(Number.isFinite)) return 'NaN no corpo mole';
    if (!walkable(p.x, p.z)) return `ponto fora da área em ${p.x.toFixed(2)}, ${p.z.toFixed(2)}`;
    if (p.y < floorAt(p.x, p.z) - 0.05) return `ponto abaixo do piso: ${(p.y - floorAt(p.x, p.z)).toFixed(2)}`;
  }
  return lost(enemy);
}

describe('dt variável durante o voo', () => {
  const pattern = [0, 1e-9, 1e-5, 0.004, 1 / 60, 0.05, 0.2, 0, 0.5];
  for (const id of ids) {
    it(`${id}: dt de 0 a 0,5 s não gera NaN nem ponto fora da área`, () => {
      const { enemy, run } = robot(id, alleyPoint(30));
      expect(hitHard(enemy, AHEAD)).toBe(true);
      let bad = null;
      run(400, () => { bad ??= softBad(enemy); }, (i) => pattern[i % pattern.length]);
      expect(bad).toBeNull();
      expect(enemy.rig.root.position.toArray().every(Number.isFinite)).toBe(true);
    });
  }

  it('dt 0 e dt minúsculo não congelam nem aceleram o voo', () => {
    const land = (dt, frames) => { seeded(31); const { enemy, run } = robot('gepeto', alleyPoint(30)); hitHard(enemy, AHEAD); run(frames, undefined, dt); return enemy.rig.soft.points[0].p.clone(); };
    const a = land(1 / 60, 30);
    const b = land((i) => (i % 2 ? 1e-7 : 1 / 30), 30); // média igual a 1/60 mais a lasca de zero
    expect(a.distanceTo(b)).toBeLessThan(0.4);
  });

  it('dt negativo (relógio que volta) não deixa o corpo mole fora de lugar', () => {
    const { enemy, run } = robot('gepeto', alleyPoint(30));
    hitHard(enemy, AHEAD);
    run(10);
    run(3, undefined, -0.02);
    run(120);
    expect(softBad(enemy)).toBeNull();
  });

  it('dt NaN num quadro não envenena o corpo mole para sempre', () => {
    const { enemy, run } = robot('gepeto', alleyPoint(30));
    hitHard(enemy, AHEAD);
    run(10);
    run(1, undefined, NaN);
    run(120);
    expect(softBad(enemy)).toBeNull();
  });
});

describe('reset com robô no ar', () => {
  it('reset durante o voo limpa robô, peças, nomes e a luta segue sem erro', () => {
    const g = new Fight(octree, alleyPoint(24).x, alleyPoint(24).z, 0);
    g.combat.spawn([['gepeto', 5], ['lhama', 6], ['copiloto', 5]], g.player.feet);
    for (const e of g.combat.enemies) { e.go('chase'); hitHard(e, AHEAD); g.combat.scatter(e, AHEAD, true); }
    for (let i = 0; i < 12; i++) g.tick({});
    expect(g.combat.enemies.some((e) => e.state === 'down')).toBe(true);
    g.combat.reset();
    expect(g.combat.enemies).toHaveLength(0);
    expect(g.combat.debris.all).toHaveLength(0);
    expect(g.combat.debris.root.children).toHaveLength(0);
    expect(g.combat.tags.size).toBe(0);
    for (let i = 0; i < 300; i++) g.tick({});
    expect(g.combat.enemies.every((e) => !lost(e))).toBe(true);
  });
});

describe('arremesso nas pontas do beco, na boca e nas bordas da avenida', () => {
  const spots = {
    'fundo do beco': [alleyPoint(ALLEY_LENGTH - 0.9), AHEAD],
    'fundo, contra a parede': [alleyPoint(ALLEY_LENGTH - 0.9), dirAt(ALLEY_LENGTH - 2)],
    'começo do beco (s=2)': [alleyPoint(2), neg(dirAt(2))],
    'boca (s=0.5) para a avenida': [alleyPoint(0.5), neg(dirAt(0.5))],
    'boca (s=3) para dentro': [alleyPoint(3), dirAt(3)],
    'boca (s=5) de lado': [alleyPoint(5), across(dirAt(5))],
    'avenida, meio-fio do beco': [av(0, -0.4), { x: 0, z: 0 }],
    'avenida, ponta oeste': [av(-(AVENUE.half - 1.2), -2), av(-1, 0)],
    'avenida, ponta leste': [av(AVENUE.half - 1.2, -2), av(1, 0)],
    'avenida, calçada de fora': [av(0, -(AVENUE.sidewalk + AVENUE.road + 1)), av(0, -1)],
  };
  for (const [name, [at, d0]] of Object.entries(spots)) {
    it(`${name}: nenhum corpo sai da área, afunda ou vira NaN`, () => {
      const dirs = Math.hypot(d0.x, d0.z) ? [d0] : [AHEAD, neg(AHEAD), across(AHEAD)];
      for (const dir of dirs) for (const id of ['gepeto', 'lhama', 'copiloto', 'chefao']) {
        const { enemy, run } = robot(id, at, dir);
        enemy.pos.set(at.x, floorAt(at.x, at.z), at.z);
        enemy.safe.copy(enemy.pos);
        run(2);
        hitHard(enemy, dir);
        let bad = null;
        run(260, () => { bad ??= softBad(enemy); });
        expect(bad, `${id} ${name}`).toBeNull();
        expect(enemy.state, `${id} ${name} não levantou`).not.toBe('down');
      }
    });
  }
});

describe('golpe no quadro exato de levantar', () => {
  it('em cada quadro da queda e da subida, golpe é recusado ou aceito sem quebrar a pose', () => {
    for (const id of ['gepeto', 'lhama', 'copiloto']) {
      const { enemy, run } = robot(id, alleyPoint(30));
      hitHard(enemy, AHEAD);
      let swallowed = 0, bad = null;
      for (let i = 0; i < 160; i++) {
        run(1);
        const hp = enemy.hp, state = enemy.state;
        const ok = enemy.hit(1, AHEAD, false, front(enemy, AHEAD));
        if (['down', 'rise'].includes(state)) { expect(ok, `${id} quadro ${i} ${state}`).toBe(false); expect(enemy.hp).toBe(hp); swallowed++; }
        bad ??= softBad(enemy);
        const q = enemy.rig.core.quaternion;
        if (!q.toArray().every(Number.isFinite) || Math.abs(q.length() - 1) > 1e-3) bad ??= `quaternion do núcleo torto (${q.length()})`;
      }
      expect(swallowed).toBeGreaterThan(40);
      expect(bad, id).toBeNull();
    }
  });

  it('golpe pesado no primeiro quadro de pé volta a arremessar sem pose velha da queda', () => {
    const { enemy, run } = robot('gepeto', alleyPoint(30));
    hitHard(enemy, AHEAD);
    let n = 0;
    while (!enemy.open && n++ < 400) run(1);
    expect(enemy.open).toBe(true);
    expect(enemy.rig.soft).toBeNull();
    expect(hitHard(enemy, AHEAD)).toBe(true);
    let bad = null;
    run(200, () => { bad ??= softBad(enemy); });
    expect(bad).toBeNull();
    expect(enemy.open).toBe(true);
  });
});

describe('morte por item', () => {
  it('bola/pedra rápida mata o robô e ele se desmonta; item parado ou lento não conta', () => {
    const g = new Fight(octree, alleyPoint(24).x, alleyPoint(24).z, 0);
    g.combat.stage = () => {};
    g.combat.spawn([['gepeto', 5]], g.player.feet);
    const [enemy] = g.combat.enemies;
    enemy.go('chase');
    enemy.hp = 10;
    const c = enemy.center();
    const item = { held: false, r: 0.1, velocity: new THREE.Vector3(AHEAD.x * 6, 0, AHEAD.z * 6), mesh: { position: c.clone().setY(c.y) } };
    g.items.all.push(item);
    g.combat.thrown();
    g.items.all.length = 0;
    expect(enemy.alive).toBe(false);
    expect(enemy.state).toBe('dead');
    expect(g.combat.debris.all.length).toBeGreaterThan(8);
    for (let i = 0; i < 90; i++) g.tick({});
    expect(g.combat.enemies).toHaveLength(0);
    g.items.all.length = 0;
  });

  it('item que mata robô já derrubado/morto não explode de novo nem dobra peças', () => {
    const g = new Fight(octree, alleyPoint(24).x, alleyPoint(24).z, 0);
    g.combat.spawn([['claudio', 5]], g.player.feet);
    const [enemy] = g.combat.enemies;
    enemy.go('chase');
    g.combat.land(enemy, 9999, AHEAD, false, enemy.center());
    const n = g.combat.debris.all.length;
    const item = { held: false, r: 0.1, velocity: new THREE.Vector3(AHEAD.x * 9, 0, AHEAD.z * 9), mesh: { position: enemy.center() } };
    g.items.all.push(item);
    for (let i = 0; i < 5; i++) g.combat.thrown();
    expect(g.combat.debris.all.length).toBe(n);
    expect(item.velocity.x).toBeCloseTo(AHEAD.x * 9, 6); // nem quicou: o robô morto não é alvo
    g.items.all.length = 0;
  });

  it('golpe com ponto de impacto fora do corpo (item longe) ainda solta peça e não quebra', () => {
    for (const id of ids) {
      const { enemy } = robot(id, alleyPoint(30));
      const far = enemy.center().add(new THREE.Vector3(30, 20, -30));
      enemy.hp = 5;
      expect(enemy.hit(18, AHEAD, false, far)).toBe(true);
      expect(enemy.drop().length, id).toBeGreaterThan(3);
    }
  });
});

describe('chefe morre com ajudantes em campo', () => {
  it('ajudantes seguem lutando, o chefe some e nada fica no mundo', () => {
    const g = new Fight(octree, alleyPoint(78).x, alleyPoint(78).z, 0);
    g.combat.zone = 4;
    g.combat.group = 0;
    g.combat.pause = 0;
    g.combat.spawn([['chefao', 4]], g.player.feet);
    const boss = g.combat.boss;
    boss.go('chase');
    boss.hp = boss.def.hp / 2 - 1;
    g.combat.land(boss, 5, AHEAD, true, front(boss, AHEAD));
    for (let i = 0; i < 3; i++) g.tick({});
    expect(g.combat.helped).toBe(true);
    const helpers = g.combat.enemies.filter((e) => !e.def.boss);
    expect(helpers.length).toBe(2);
    boss.state = 'chase'; // sai do chão para o golpe final
    boss.taken = 99;
    boss.hp = 3;
    g.combat.land(boss, 999, AHEAD, true, front(boss, AHEAD));
    expect(boss.alive).toBe(false);
    expect(g.combat.debris.all.length).toBeLessThanOrEqual(64);
    for (let i = 0; i < 120; i++) { g.combat.hp = 100; g.tick({}); }
    expect(g.combat.enemies).not.toContain(boss);
    expect(g.combat.state).toBe('fight');
    expect(helpers.every((h) => !lost(h))).toBe(true);
    // matar os ajudantes agora termina a partida, uma vez
    for (const h of helpers) { h.go('chase'); h.taken = 99; g.combat.land(h, 999, AHEAD, true, front(h, AHEAD)); }
    for (let i = 0; i < 200; i++) { g.combat.hp = 100; g.tick({}); }
    expect(g.events.filter(([e]) => e === 'win')).toHaveLength(1);
  });

  it('chefe arremessado no beco morre no chão (golpe no ar recusado) sem sumir antes da hora', () => {
    const { enemy, run } = robot('chefao', alleyPoint(60));
    hitHard(enemy, AHEAD);
    expect(enemy.state).toBe('down');
    expect(enemy.hit(9999, AHEAD, true)).toBe(false);
    expect(enemy.alive).toBe(true);
    run(200);
    expect(enemy.open).toBe(true);
  });
});

describe('drone sem hélice arremessado', () => {
  it('voa, cai, levanta e volta a pairar na altura normal', () => {
    for (const at of [alleyPoint(30), alleyPoint(66), av(0, -1)]) {
      const { enemy, run } = robot('copiloto', at);
      enemy.rig.detach(enemy.rig.limb(enemy.center()));
      expect(enemy.rig.gap).toBeTruthy();
      hitHard(enemy, AHEAD);
      let bad = null, floor = Infinity;
      run(300, () => { bad ??= softBad(enemy); if (enemy.state === 'down') floor = Math.min(floor, enemy.fly); });
      expect(bad).toBeNull();
      expect(floor).toBeGreaterThan(0.09);
      expect(enemy.open).toBe(true);
      run(120);
      expect(enemy.fly).toBeGreaterThan(1.2);
      expect(enemy.rig.root.position.toArray().every(Number.isFinite)).toBe(true);
    }
  });

  it('drone com a última hélice e o corpo arrancados no mesmo golpe não derruba o jogo', () => {
    const { enemy } = robot('mistralha', alleyPoint(30));
    enemy.hp = 1;
    expect(enemy.hit(50, AHEAD, true, front(enemy, AHEAD, 0.5))).toBe(true);
    const pieces = enemy.drop();
    expect(pieces.length).toBeGreaterThan(3);
    expect(new Set(pieces).size).toBe(pieces.length); // nenhuma peça duas vezes
    for (const p of pieces) expect(p.parent).toBeNull();
  });
});

describe('muitas partidas: vazamento', () => {
  it('40 reinícios com mortes e voos não acumulam peças, filhos do root nem robôs', () => {
    const g = new Fight(octree, alleyPoint(24).x, alleyPoint(24).z, 0);
    const baseline = g.combat.root.children.length;
    const cap = [];
    for (let round = 0; round < 40; round++) {
      g.combat.spawn([['gepeto', 5], ['lhama', 6], ['copiloto', 5], ['chefao', 7]], g.player.feet);
      for (const e of g.combat.enemies) { e.go('chase'); e.taken = 99; }
      for (const e of g.combat.enemies.slice(0, 2)) g.combat.land(e, 9999, AHEAD, round % 2 === 0, front(e, AHEAD));
      for (const e of g.combat.enemies.slice(2)) g.combat.land(e, 8, AHEAD, true, front(e, AHEAD));
      for (let i = 0; i < 40; i++) g.tick({});
      cap.push(g.combat.debris.all.length);
      g.combat.reset();
      expect(g.combat.debris.root.children).toHaveLength(0);
      expect(g.combat.enemies).toHaveLength(0);
      expect(g.combat.tags.size).toBe(0);
    }
    expect(g.combat.root.children.length).toBe(baseline);
    expect(Math.max(...cap)).toBeLessThanOrEqual(64);
  });

  it('robô desfeito: nenhum osso do corpo continua pendurado depois de removido e materiais não vazam', () => {
    const g = new Fight(octree, alleyPoint(24).x, alleyPoint(24).z, 0);
    g.combat.stage = () => {};
    const disposed = [];
    for (let round = 0; round < 12; round++) for (const id of ids) {
      g.combat.spawn([[id, 5]], g.player.feet);
      const e = g.combat.enemies.at(-1);
      e.go('chase');
      const { material, glow } = e.rig;
      material.addEventListener('dispose', () => disposed.push(1));
      glow.addEventListener('dispose', () => disposed.push(1));
      g.combat.land(e, 9999, AHEAD, true, front(e, AHEAD));
      for (let i = 0; i < 40; i++) g.tick({});
      expect(g.combat.enemies).not.toContain(e);
      expect(e.rig.root.parent).toBeNull();
    }
    expect(disposed.length).toBe(12 * ids.length * 2);
    // peças soltas nunca seguram o material descartado do dono (usam o material único das peças)
    for (const { node } of g.combat.debris.all) node.traverse((o) => { if (o.isMesh) expect(o.material.isDisposed ?? false).toBe(false); });
  });

  it('peça com material do robô vira o material único (nenhuma peça mantém o do dono descartado)', () => {
    const { enemy } = robot('gepeto', alleyPoint(30));
    const own = enemy.rig.material;
    enemy.hp = 1;
    enemy.hit(5, AHEAD, true, front(enemy, AHEAD));
    const debris = new Debris(octree);
    for (const n of enemy.drop()) debris.add(n, new THREE.Vector3(0, 1, 0), 3);
    expect(debris.all.length).toBeGreaterThan(5);
    for (const { node } of debris.all) node.traverse((o) => { if (o.isMesh) expect(o.material).not.toBe(own); });
  });
});

describe('peças presas ou flutuando', () => {
  it('arremessadas contra paredes, em todo o beco, as peças acabam deitadas no piso e dentro da área', () => {
    const debris = new Debris(octree);
    const stuck = [];
    for (const s of [1, 8, 16, 24, 32, 40, 48, 56, 64, 72, 80, ALLEY_LENGTH - 1]) {
      const d = dirAt(s), at = alleyPoint(s);
      for (const dir of [across(d), neg(across(d)), d, neg(d)]) {
        const part = new THREE.Group();
        part.add(new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.35, 0.2), new THREE.MeshStandardMaterial()));
        part.position.set(at.x, floorAt(at.x, at.z) + 1.2, at.z);
        debris.add(part, new THREE.Vector3(dir.x * 9, 3, dir.z * 9), 12);
        if (debris.all.length >= 60) {
          for (let i = 0; i < 60 * 9; i++) debris.update(1 / 60, () => {}, () => {});
          for (const { node, soft } of debris.all) stuck.push({ s, x: node.position.x, z: node.position.z, y: node.position.y - floorAt(node.position.x, node.position.z), asleep: soft.asleep, ok: walkable(node.position.x, node.position.z) });
          debris.clear();
        }
      }
    }
    for (let i = 0; i < 60 * 9; i++) debris.update(1 / 60, () => {}, () => {});
    for (const { node, soft } of debris.all) stuck.push({ s: -1, x: node.position.x, z: node.position.z, y: node.position.y - floorAt(node.position.x, node.position.z), asleep: soft.asleep, ok: walkable(node.position.x, node.position.z) });
    expect(stuck.length).toBeGreaterThan(30);
    expect(stuck.filter((p) => !p.ok), 'fora da área').toHaveLength(0);
    expect(stuck.filter((p) => p.y > 0.4), 'flutuando').toHaveLength(0);
    expect(stuck.filter((p) => p.y < 0), 'afundada no piso').toHaveLength(0);
    expect(stuck.filter((p) => !p.asleep), 'ainda se mexendo depois de 9 s').toHaveLength(0);
  });

  it('peça do robô desmontado na avenida (piso mais baixo na pista) assenta no piso, não no ar', () => {
    for (const at of [av(0, -5), av(10, -4), av(0, -1), av(-20, -8)]) {
      const g = new Fight(octree, at.x, at.z, 0);
      g.combat.spawn([['gepeto', 3]], g.player.feet);
      const e = g.combat.enemies[0];
      e.go('chase');
      e.pos.set(at.x, floorAt(at.x, at.z), at.z);
      g.combat.land(e, 9999, AHEAD, true, front(e, AHEAD));
      for (let i = 0; i < 60 * 8; i++) g.combat.debris.update(1 / 60, () => {}, () => {});
      for (const { node } of g.combat.debris.all) {
        const { x, y, z } = node.position;
        expect(Number.isFinite(y)).toBe(true);
        expect(y - floorAt(x, z), `piso em ${x.toFixed(1)}, ${z.toFixed(1)}`).toBeLessThan(0.45);
        expect(y - floorAt(x, z)).toBeGreaterThan(-0.05);
      }
    }
  });
});

describe('mortes simultâneas', () => {
  it('cinco robôs morrem no mesmo quadro: sem erro, limite de peças respeitado e todos saem da luta', () => {
    const g = new Fight(octree, alleyPoint(40).x, alleyPoint(40).z, 0);
    g.combat.stage = () => {};
    g.combat.spawn([['gepeto', 5], ['claudio', 6], ['lhama', 5], ['copiloto', 6], ['grokao', 7]], g.player.feet);
    const all = [...g.combat.enemies];
    for (const e of all) { e.go('chase'); e.taken = 99; }
    for (const e of all) g.combat.land(e, 9999, AHEAD, true, front(e, AHEAD));
    expect(all.every((e) => !e.alive)).toBe(true);
    expect(g.combat.debris.all.length).toBeLessThanOrEqual(64);
    expect(g.combat.debris.root.children.length).toBe(g.combat.debris.all.length);
    const points = g.combat.score;
    expect(points).toBeGreaterThan(0);
    for (let i = 0; i < 120; i++) { g.combat.hp = 100; g.tick({}); }
    expect(g.combat.enemies).toHaveLength(0);
    expect(g.combat.tags.size).toBe(0);
    expect(g.combat.score).toBe(points);
    expect(g.combat.debris.root.children.length).toBe(g.combat.debris.all.length);
  });

  it('morte e arremesso no mesmo quadro de robôs que se empurram não se prendem um no outro', () => {
    const g = new Fight(octree, alleyPoint(40).x, alleyPoint(40).z, 0);
    g.combat.spawn([['gepeto', 5], ['gepeto', 5], ['gepeto', 5], ['lhama', 5]], g.player.feet);
    for (const e of g.combat.enemies) e.go('chase');
    const [a, b, c, d] = g.combat.enemies;
    g.combat.land(a, 9999, AHEAD, true, front(a, AHEAD));
    g.combat.land(b, 1, AHEAD, true, front(b, AHEAD));
    g.combat.land(c, 1, neg(AHEAD), false, front(c, neg(AHEAD)));
    g.combat.land(d, 9999, across(AHEAD), false, front(d, across(AHEAD)));
    let bad = null;
    for (let i = 0; i < 400; i++) { g.combat.hp = 100; g.tick({}); for (const e of g.combat.enemies) bad ??= softBad(e); }
    expect(bad).toBeNull();
  });
});
