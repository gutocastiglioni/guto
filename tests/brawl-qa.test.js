/** QA da briga rápida: situações estranhas (dano no ar, esquiva repetida, HP 0 no ar, aperto louco de botões). */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { alleyPoint } from '../src/combat/arena.js';
import { CameraRig } from '../src/player/cameraRig.js';
import { world } from './helpers/game.js';
import { Fight, seeded } from './helpers/fight.js';

let octree;
beforeAll(() => { octree = world(); });
beforeEach(() => seeded());
afterEach(() => vi.restoreAllMocks());

function field(gaps = []) {
  const at = alleyPoint(20), to = alleyPoint(21);
  const g = new Fight(octree, at.x, at.z, Math.atan2(to.x - at.x, to.z - at.z));
  g.combat.stage = () => {};
  g.play(0.3);
  if (gaps.length) g.combat.spawn(gaps.map(() => ['gepeto', 5]), g.player.feet);
  const { feet, facing } = g.player;
  g.combat.enemies.forEach((e, i) => {
    e.pos.set(feet.x + Math.sin(facing) * gaps[i], 0, feet.z + Math.cos(facing) * gaps[i]);
    e.hp = 9999; e.go('chase'); e.wait = 0;
  });
  return g;
}
const sane = (g) => [...Object.values(g.player.velocity), g.player.feet.x, g.player.feet.y, g.player.feet.z, g.player.facing].every(Number.isFinite);
const fly = (g) => { // corre e chuta: voadora
  for (let i = 0; i < 50; i++) g.tick({}, { move: { x: Math.sin(g.player.facing), z: Math.cos(g.player.facing), mag: 1 }, run: true });
  g.tick({ kick: true }, { move: { x: Math.sin(g.player.facing), z: Math.cos(g.player.facing), mag: 1 }, run: true });
  for (let i = 0; i < 6; i++) g.tick({}, { move: { x: Math.sin(g.player.facing), z: Math.cos(g.player.facing), mag: 1 }, run: true });
};

describe('situações estranhas', () => {
  it.each(['light', 'stagger', 'launch'])('golpe %s durante a voadora corta o voo e o corpo volta ao normal', (kind) => {
    const g = field();
    fly(g);
    expect(g.character.action.name).toBe('voadora');
    g.combat.safe = 0;
    g.combat.hurt(5, { x: 0, z: 1 }, kind);
    for (let i = 0; i < 240; i++) g.tick({});
    expect(g.character.action.name).toBeNull();
    expect(g.player.onFloor).toBe(true);
    expect(sane(g)).toBe(true);
  });

  it('HP zerado no ar: desmaia, pousa e não larga o corpo no ar', () => {
    const g = field();
    fly(g);
    g.combat.hp = 3; g.combat.safe = 0;
    g.combat.hurt(8, { x: 0, z: 1 });
    expect(g.combat.state).toBe('lose');
    for (let i = 0; i < 300; i++) g.tick({});
    expect(g.character.action.name).toBe('desmaio');
    expect(g.player.onFloor).toBe(true);
    expect(sane(g)).toBe(true);
  });

  it('recomeçar deitado (desmaio) devolve o controle', () => {
    const g = field();
    g.combat.hp = 1; g.combat.safe = 0; g.combat.hurt(8, { x: 0, z: 1 });
    for (let i = 0; i < 120; i++) g.tick({});
    g.player.reset(); g.character.settle(); g.interaction.reset(); g.combat.reset();
    expect(g.character.action.name).toBeNull();
    g.tick({ punch: true });
    expect(g.character.action.name).toBe('soco');
  });

  it('aperto louco de botões e golpes não gera NaN nem prende o corpo', () => {
    const g = field([2, 3, 3.5]);
    const keys = ['punch', 'kick', 'dodge', 'grab'];
    let n = 7;
    for (let i = 0; i < 60 * 20; i++) {
      n = (n * 16807) % 2147483647;
      const wants = n % 3 === 0 ? { [keys[n % 4]]: true } : {};
      const a = ((n >> 4) % 628) / 100;
      g.tick(wants, { move: { x: Math.sin(a), z: Math.cos(a), mag: n % 5 ? 1 : 0 }, run: n % 7 === 0, jump: n % 41 === 0 });
      if (g.combat.state !== 'fight') break;
      expect(sane(g)).toBe(true);
    }
    for (const e of g.combat.enemies) e.wait = 99;
    for (let i = 0; i < 400; i++) g.tick({});
    if (g.combat.state === 'fight') expect(g.character.action.name).toBeNull();
  });

  it('esquivar sem parar não deixa o Guto imune', () => {
    const g = field();
    let open = 0;
    for (let i = 0; i < 60 * 6; i++) {
      g.tick(i % 14 === 0 ? { dodge: true } : {});
      if (!g.combat.safe) open++;
    }
    expect(open / 360).toBeGreaterThan(0.45);
  });

});

/** Folga (m) entre o ponto mais baixo de cada pé e o piso físico, medido na sola. */
const soles = (g) => {
  g.character.root.updateWorldMatrix(true, true);
  return ['L', 'R'].map((tag) => Math.min(...g.character.edge.filter((s) => s.tag === tag)
    .map(({ node, point }) => node.localToWorld(new THREE.Vector3().copy(point)).y)) - g.player.feet.y);
};

describe('corpo no chão', () => {
  const AVENUE = [-4.6, 3];

  it.each(['soco', 'direto', 'gancho', 'dano', 'cambaleia', 'esquiva'])('na avenida, %s mantém um pé no asfalto', (name) => {
    const g = new Fight(octree, ...AVENUE, 0);
    g.combat.stage = () => {};
    g.play(0.3);
    expect(g.player.feet.y).toBeLessThan(-0.1); // é a pista, 12 cm abaixo da calçada
    g.character.action.start(name, true);
    for (let i = 0; g.character.action.name && i < 90; i++) {
      g.tick({});
      const low = Math.min(...soles(g));
      expect(low).toBeGreaterThan(-0.02);
      expect(low).toBeLessThan(0.045);
    }
  });

  it('parado em guarda os tênis não afundam', () => {
    const g = field([3]);
    g.combat.enemies[0].wait = 99;
    for (let i = 0; i < 90; i++) g.tick({});
    expect(g.character.guard.weight).toBeGreaterThan(0.9);
    expect(Math.min(...soles(g))).toBeGreaterThan(-0.015);
  });

  it('nenhum movimento encadeado faz o pé saltar', () => {
    for (const row of [['chute', 'giratorio'], ['soco', 'direto', 'gancho'], ['soco', 'circular'], ['queda']]) {
      const g = field();
      const at = (tag) => g.character.bones.get(`foot_${tag}`).node.getWorldPosition(new THREE.Vector3()).sub(g.player.feet);
      let before = null;
      const next = [...row];
      g.character.action.start(next.shift(), true);
      while (g.character.action.name) {
        if (next.length && g.character.action.ready) g.character.action.start(next.shift());
        g.tick({});
        const now = ['L', 'R'].map(at);
        if (before) now.forEach((p, i) => expect(p.distanceTo(before[i]), row.join('+')).toBeLessThan(0.6));
        before = now;
      }
    }
  });

  it('levantar põe os pés no chão antes do quadril subir', () => {
    const g = field();
    g.combat.safe = 0;
    g.combat.hurt(5, { x: 0, z: 1 }, 'launch');
    const { character } = g;
    const hips = () => character.bones.get('hips').node.getWorldPosition(new THREE.Vector3()).y - g.player.feet.y;
    let seen = 0;
    for (let i = 0; i < 240; i++) {
      g.tick({});
      if (character.action.name !== 'levanta' || hips() < 0.4) continue;
      seen++;
      expect(Math.max(...soles(g))).toBeLessThan(0.1);
      expect(Math.min(...soles(g))).toBeGreaterThan(-0.03);
    }
    expect(seen).toBeGreaterThan(10);
  });

  it.each([0, 45, 70, 90, 180])('caído no beco com a câmera a %i° dele, o corpo segue na tela', (turn) => {
    const g = field();
    const camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.1, 400);
    const rig = new CameraRig(camera, [octree], g.player.facing + Math.PI + THREE.MathUtils.degToRad(turn));
    for (let i = 0; i < 60; i++) rig.update(g.player.feet, 1 / 60);
    g.combat.safe = 0;
    g.combat.hurt(5, { x: -Math.sin(g.player.facing), z: -Math.cos(g.player.facing) }, 'launch');
    let out = 0;
    for (let i = 0; i < 130 && g.character.action.down; i++) {
      g.tick({});
      rig.fallen = g.character.action.down;
      rig.update(g.player.feet, 1 / 60);
      camera.updateMatrixWorld(true);
      g.character.root.updateWorldMatrix(true, true);
      const p = g.character.bones.get('spine_02').node.getWorldPosition(new THREE.Vector3()).project(camera);
      if (Math.abs(p.x) > 1 || Math.abs(p.y) > 1 || p.z > 1) out++;
    }
    expect(out / 60).toBeLessThan(0.12);
  });
});
