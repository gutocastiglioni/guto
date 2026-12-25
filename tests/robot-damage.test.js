/** Robôs que cedem ao golpe, voam, perdem peças e se desmontam. */
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import * as THREE from 'three';
import { ROSTER } from '../src/combat/roster.js';
import { alleyPoint, floorAt, walkable } from '../src/combat/arena.js';
import { Debris } from '../src/combat/debris.js';
import { Enemy } from '../src/combat/enemy.js';
import { world } from './helpers/game.js';
import { Fight, seeded, lost } from './helpers/fight.js';

let octree;
beforeAll(() => { octree = world(); });
beforeEach(() => seeded(23));
afterEach(() => vi.restoreAllMocks());

const AHEAD = (() => { const a = alleyPoint(30), b = alleyPoint(31), L = Math.hypot(b.x - a.x, b.z - a.z); return { x: (b.x - a.x) / L, z: (b.z - a.z) / L }; })();
const ACROSS = { x: -AHEAD.z, z: AHEAD.x };
const ids = Object.keys(ROSTER);

/** Um robô no beco, de frente para o golpe, sem o resto da luta. */
function robot(id, dir = AHEAD) {
  const g = new Fight(octree, alleyPoint(24).x, alleyPoint(24).z, 0);
  g.combat.stage = () => {};
  const at = alleyPoint(30);
  const enemy = new Enemy(id, at, Math.atan2(-dir.x, -dir.z));
  enemy.go('chase');
  enemy.wait = 99;
  const feet = new THREE.Vector3(at.x - dir.x * 1.2, floorAt(at.x, at.z), at.z - dir.z * 1.2);
  const clanks = [];
  const ctx = { feet, turn: false, octree, crowd: [enemy], strike() {}, shoot() {}, clank: (p, s) => clanks.push(s) };
  const run = (frames, each = () => {}, dt = 1 / 60) => { for (let i = 0; i < frames; i++) { enemy.update(dt, ctx); each(i); } };
  run(20);
  return { g, enemy, run, clanks, feet };
}

/** Ponto na frente do corpo, a `h` da altura dele. */
const front = (enemy, dir, h = 0.75) => new THREE.Vector3(enemy.pos.x - dir.x * enemy.def.radius * 0.5, enemy.pos.y + enemy.height * h, enemy.pos.z - dir.z * enemy.def.radius * 0.5);
const bent = (rig, node) => rig.springs.get(node).p.length();

describe('reação no ponto do golpe', () => {
  it('golpe na cabeça vira mais a cabeça; golpe na barriga vira mais o tronco', () => {
    const most = (h) => {
      const { enemy, run } = robot('gepeto');
      const top = { head: 0, spine: 0 };
      enemy.rig.jolt(front(enemy, AHEAD, h), AHEAD, 1);
      run(30, () => { for (const n of Object.keys(top)) top[n] = Math.max(top[n], bent(enemy.rig, enemy.rig[n])); });
      return top;
    };
    const high = most(0.93), low = most(0.68);
    expect(high.head).toBeGreaterThan(low.head * 1.2);
    expect(low.spine).toBeGreaterThan(0.2);
    expect(high.head).toBeGreaterThan(0.3);
  });

  it('a cabeça vai para o lado do empurrão, de frente ou de lado', () => {
    for (const dir of [AHEAD, ACROSS, { x: -ACROSS.x, z: -ACROSS.z }]) {
      const { enemy, run } = robot('gepeto');
      const p = new THREE.Vector3(), q = new THREE.Vector3();
      enemy.rig.root.updateMatrixWorld(true);
      enemy.rig.head.getWorldPosition(p);
      enemy.hit(5, dir, false, front(enemy, dir));
      run(7);
      enemy.rig.root.updateMatrixWorld(true);
      enemy.rig.head.getWorldPosition(q).sub(p);
      expect(q.x * dir.x + q.z * dir.z).toBeGreaterThan(0.12);
    }
  });

  it('robô blindado também cede, sem perder o ataque', () => {
    const { enemy, run } = robot('grokao');
    enemy.go('windup');
    enemy.hit(5, AHEAD, false, front(enemy, AHEAD));
    expect(enemy.state).toBe('windup');
    let most = 0;
    run(10, () => { most = Math.max(most, bent(enemy.rig, enemy.rig.spine)); });
    expect(most).toBeGreaterThan(0.1);
  });

  it('as juntas voltam ao lugar', () => {
    for (const id of ids) {
      const { enemy, run } = robot(id);
      enemy.rig.jolt(enemy.center(), AHEAD, 1);
      run(150);
      for (const s of enemy.rig.springs.values()) expect(s.p.length(), id).toBeLessThan(0.12);
    }
  });
});

describe('arremesso', () => {
  for (const id of ids) {
    it(`${id} sai do chão na direção do golpe, cai e levanta`, () => {
      const { enemy, run } = robot(id);
      const { x, z } = enemy.pos;
      const core = new THREE.Vector3();
      const height = () => { enemy.rig.core.getWorldPosition(core); return core.y - enemy.pos.y; };
      enemy.rig.root.updateMatrixWorld(true);
      const stood = height();
      expect(enemy.hit(1, AHEAD, true, front(enemy, AHEAD, enemy.def.kind === 'humanoid' ? 0.75 : 0.5), enemy.def.boss ? 1 : undefined)).toBe(true);
      if (enemy.state !== 'down') { enemy.taken = 99; enemy.hit(1, AHEAD, true, front(enemy, AHEAD)); }
      expect(enemy.state).toBe('down');
      let high = -Infinity, low = Infinity, up = 0;
      run(150, (i) => {
        expect(lost(enemy)).toBeNull();
        if (enemy.state === 'down') { high = Math.max(high, height()); low = Math.min(low, height()); }
        if (enemy.open && !up) up = i;
      });
      const flew = (enemy.pos.x - x) * AHEAD.x + (enemy.pos.z - z) * AHEAD.z;
      if (enemy.def.kind !== 'drone') expect(high).toBeGreaterThan(stood + (enemy.def.boss ? 0.05 : 0.15));
      expect(low).toBeLessThan(0.45);
      expect(low).toBeGreaterThan(0.02);
      expect(flew).toBeGreaterThan(enemy.def.boss ? 1 : 1.8);
      expect(up).toBeGreaterThan(50);
      expect(enemy.open).toBe(true);
    });
  }

  it('bate na parede do beco e não atravessa', () => {
    for (const s of [12, 30, 48, 66, 84]) for (const side of [1, -1]) {
      const dir = { x: ACROSS.x * side, z: ACROSS.z * side };
      const { enemy, run, clanks } = robot('gepeto', dir);
      const at = alleyPoint(s);
      enemy.pos.set(at.x, floorAt(at.x, at.z), at.z);
      enemy.safe.copy(enemy.pos);
      run(1);
      enemy.hit(1, dir, true, front(enemy, dir));
      run(100, () => {
        for (const { p } of enemy.rig.soft?.points ?? []) {
          expect(walkable(p.x, p.z), `s ${s}`).toBe(true);
          expect(p.y).toBeGreaterThan(floorAt(p.x, p.z) - 0.02);
        }
      });
      expect(Math.max(...clanks)).toBeGreaterThan(2);
    }
  });

  it('o voo sai igual a 30 e a 120 quadros por segundo', () => {
    const land = (fps) => {
      seeded(23);
      const { enemy, run } = robot('gepeto');
      run(1, undefined, 0);
      enemy.hit(1, AHEAD, true, front(enemy, AHEAD));
      run(fps, undefined, 1 / fps);
      return enemy.pos.clone();
    };
    expect(land(30).distanceTo(land(120))).toBeLessThan(0.35);
  });

  it('no chão não leva golpe e o corpo nunca vira do avesso: ossos ligados', () => {
    const { enemy, run } = robot('claudio');
    enemy.hit(1, AHEAD, true, front(enemy, AHEAD));
    const [a, b] = [new THREE.Vector3(), new THREE.Vector3()];
    run(60, () => {
      expect(enemy.hit(5, AHEAD, true)).toBe(false);
      enemy.rig.root.updateMatrixWorld(true);
      const [l] = enemy.rig.legs;
      l.foot.getWorldPosition(a);
      l.upper.getWorldPosition(b);
      expect(a.distanceTo(b)).toBeLessThan(0.84);
    });
  });
});

describe('corpo inteiro no lugar', () => {
  const p = new THREE.Vector3();
  const nodes = (rig) => rig.moving.filter((n) => !rig.lost.has(n));

  for (const id of ids) {
    it(`${id} levanta sem atravessar o piso e sem osso virar de uma vez`, () => {
      for (const dir of [AHEAD, ACROSS, { x: -AHEAD.x, z: -AHEAD.z }]) for (const hurt of [false, true]) {
        const { enemy, run } = robot(id);
        const { rig } = enemy;
        if (hurt) rig.detach(rig.limb(enemy.center()));
        enemy.taken = 99;
        enemy.hit(1, dir, true, front(enemy, dir));
        let last = null, deep = 0, flip = 0;
        run(150, () => {
          rig.root.updateMatrixWorld(true);
          for (const [node, , offset = [0, 0, 0]] of rig.soles) {
            if (rig.lost.has(node)) continue;
            node.localToWorld(p.set(...offset));
            deep = Math.max(deep, floorAt(p.x, p.z) - p.y);
          }
          const now = new Map(nodes(rig).map((n) => [n, n.getWorldQuaternion(new THREE.Quaternion())]));
          if (last) for (const [n, q] of now) flip = Math.max(flip, q.angleTo(last.get(n)));
          last = now;
        });
        expect(deep, 'atravessou o piso (m)').toBeLessThan(0.03);
        expect(flip, 'giro num quadro (rad)').toBeLessThan(1.3);
      }
    });
  }

  it('membro arrancado não se mexe mais com o robô', () => {
    for (const id of ids) {
      const { enemy, run } = robot(id);
      const part = enemy.rig.limb(enemy.center());
      const all = [];
      enemy.rig.detach(part);
      part.traverse((o) => all.push([o, o.position.clone(), o.quaternion.clone()]));
      run(60);
      enemy.taken = 99;
      enemy.hit(1, AHEAD, true, front(enemy, AHEAD));
      run(160);
      for (const [o, at, q] of all) { expect(o.position.distanceTo(at), id).toBe(0); expect(o.quaternion.angleTo(q), id).toBeLessThan(1e-6); }
    }
  });

  it('o pé não salta no instante do soco', () => {
    for (const id of ['gepeto', 'claudio', 'chefao']) {
      const { enemy, run } = robot(id);
      const { rig } = enemy;
      const feet = () => rig.legs.map(({ foot }) => foot.getWorldPosition(new THREE.Vector3()));
      rig.root.updateMatrixWorld(true);
      let last = feet(), most = 0;
      enemy.taken = 99;
      enemy.hit(1, AHEAD, false, front(enemy, AHEAD));
      run(30, () => { rig.root.updateMatrixWorld(true); const now = feet(); now.forEach((f, i) => { most = Math.max(most, f.distanceTo(last[i])); }); last = now; });
      expect(most, id).toBeLessThan(0.16);
    }
  });
});

describe('peças que caem', () => {
  it('drone atingido e ainda vivo já está sem uma hélice', () => {
    for (const id of ['copiloto', 'mistralha', 'perplexo']) {
      const { enemy, run } = robot(id);
      enemy.hit(14, AHEAD, false, enemy.center());
      expect(enemy.alive).toBe(true);
      expect(enemy.rig.gap, id).toBeTruthy();
      run(120);
      expect(lost(enemy)).toBeNull();
    }
  });

  for (const id of ids) {
    it(`${id} perde peças aos poucos e se desmonta no último golpe`, () => {
      const { enemy, run } = robot(id);
      const counts = [];
      let guard = 0;
      while (enemy.alive && guard++ < 80) {
        while (!enemy.open) run(1);
        enemy.hit(14, AHEAD, false, front(enemy, AHEAD, 0.6 + 0.3 * Math.random()));
        if (enemy.alive) counts.push(enemy.drop().length);
        run(4);
      }
      const whole = enemy.drop();
      expect(counts[0] + (counts[1] ?? 0) + (counts[2] ?? 0) + (counts[3] ?? 0), 'nada caiu no começo').toBeGreaterThan(0);
      expect(whole.length).toBeGreaterThan(3);
      expect(enemy.rig.frame.children).toHaveLength(0); // nada do corpo ficou para trás
      for (const node of whole) expect(node.parent).toBeNull();
    });
  }

  it('anda e ataca sem um braço ou uma perna', () => {
    for (const id of ['gepeto', 'lhama', 'copiloto', 'chefao']) {
      const { enemy, run, feet } = robot(id);
      const part = enemy.rig.limb(enemy.center());
      enemy.rig.detach(part);
      expect(enemy.rig.limb(enemy.center())).toBeNull(); // só um
      for (const state of ['windup', 'chase', 'recover']) { enemy.go(state); run(60); expect(lost(enemy)).toBeNull(); }
      expect(enemy.rig.core.quaternion.toArray().every(Number.isFinite)).toBe(true);
      expect(feet.x).not.toBeNaN();
      enemy.hit(1, AHEAD, true, front(enemy, AHEAD));
      enemy.taken = 99;
      run(170);
      expect(lost(enemy)).toBeNull();
    }
  });

  it('peças ficam no beco, param, somem com o tempo e nunca passam do limite', () => {
    const debris = new Debris(octree);
    const at = alleyPoint(40);
    for (let i = 0; i < 90; i++) {
      const node = new THREE.Group();
      node.add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.3, 0.1), new THREE.MeshStandardMaterial()));
      node.position.set(at.x, floorAt(at.x, at.z) + 1, at.z);
      debris.add(node, new THREE.Vector3().randomDirection().multiplyScalar(6), 10);
    }
    expect(debris.all.length).toBeLessThanOrEqual(64);
    for (let i = 0; i < 60 * 6; i++) debris.update(1 / 60, () => {}, () => {});
    for (const { node, soft } of debris.all) {
      expect(walkable(node.position.x, node.position.z)).toBe(true);
      const high = node.position.y - floorAt(node.position.x, node.position.z);
      expect(high).toBeGreaterThan(0);
      expect(high).toBeLessThan(0.4);
      expect(soft.asleep).toBe(true);
    }
    for (let i = 0; i < 60 * 14; i++) debris.update(1 / 60, () => {}, () => {});
    expect(debris.all).toHaveLength(0);
    expect(debris.root.children).toHaveLength(0);
  });
});

describe('na luta', () => {
  it('o desmonte espalha as peças, tira o robô da luta e recomeçar limpa o chão', () => {
    const { g } = robot('gepeto');
    g.combat.spawn([['gepeto', 5]], g.player.feet);
    const [enemy] = g.combat.enemies;
    enemy.go('chase');
    g.combat.land(enemy, 999, AHEAD, true, enemy.center());
    expect(g.combat.debris.all.length).toBeGreaterThan(8);
    for (let i = 0; i < 120; i++) g.tick({});
    expect(g.combat.enemies).toHaveLength(0);
    expect(g.combat.debris.all.length).toBeGreaterThan(8);
    g.combat.reset();
    expect(g.combat.debris.all).toHaveLength(0);
    expect(g.combat.debris.root.children).toHaveLength(0);
  });

  it('o ponto do golpe fica no corpo do alvo', () => {
    const { g } = robot('gepeto');
    for (const id of ids) {
      const enemy = new Enemy(id, alleyPoint(30), 0);
      for (const y of [-1, 0.5, 1.4, 4]) {
        const at = g.combat.contact(enemy, new THREE.Vector3(0, enemy.pos.y + y, 0), AHEAD);
        expect(at.distanceTo(enemy.center()), id).toBeLessThan(enemy.height * 0.6 + 0.3);
      }
    }
  });
});
