import { describe, it, expect, beforeAll } from 'vitest';
import * as THREE from 'three';
import { Octree } from 'three/examples/jsm/math/Octree.js';
import { Batcher } from '../src/world/geometry.js';
import { buildHouses } from '../src/world/buildings.js';
import { buildGround, toAvenue, avenuePoint } from '../src/world/scenery.js';
import { buildNeighborhood } from '../src/world/surroundings.js';
import { ALLEY, ALLEY_END_X, AVENUE, SPAWN, groundAt, inAlley } from '../src/world/layout.js';
import { PlayerController } from '../src/player/controller.js';

// Física real do jogo (mesmos colisores do navegador), rodando no Node. Mundo: x = leste, z = sul.
let octree;
const STILL = { x: 0, z: 0, mag: 0 };
const dirTo = (p, x, z) => {
  const dx = x - p.feet.x, dz = z - p.feet.z;
  const L = Math.hypot(dx, dz) || 1;
  return { x: dx / L, z: dz / L, mag: 1 };
};

beforeAll(() => {
  const B = new Batcher();
  buildHouses(B);
  buildGround(B);
  buildNeighborhood(B);
  const mesh = new THREE.Mesh(B.build(() => new THREE.MeshBasicMaterial()).collider.geometry, new THREE.MeshBasicMaterial());
  mesh.updateMatrixWorld(true);
  octree = new Octree().fromGraphNode(mesh);
});

function playerAt(x, z) {
  return new PlayerController(octree, new THREE.Vector3(x, groundAt(x, z) + 0.02, z), 0);
}

/** Segue uma lista de pontos; devolve o pior afastamento do piso e se chegou ao fim. */
function follow(p, targets, maxSeconds, run = true) {
  let k = 0, worst = 0;
  for (let i = 0; i < maxSeconds * 60 && k < targets.length; i++) {
    const [x, z] = targets[k];
    if (Math.hypot(p.feet.x - x, p.feet.z - z) < 0.5) { k++; continue; }
    p.update(1 / 60, dirTo(p, x, z), run, false);
    const onAvenue = toAvenue(p.feet.x, p.feet.z).e < 0;
    if (!onAvenue) worst = Math.max(worst, Math.abs(p.feet.y - groundAt(p.feet.x, p.feet.z)));
  }
  return { reached: k === targets.length, worst };
}

describe('física no beco real (regressão)', () => {
  it('segurar uma direção faz o corpo sair na hora, do ponto inicial e do beco inteiro', () => {
    const stuck = [];
    /** Segura (dx, dz) por meio segundo; andando a 1,6 m/s dá ~0,67 m. */
    const hold = (x, z, dx, dz) => {
      const p = playerAt(x, z);
      const from = p.feet;
      if (Math.hypot(from.x - x, from.z - z) > 0.05) return; // nasceu encostado numa parede
      for (let k = 0; k < 30; k++) p.update(1 / 60, { x: dx, z: dz, mag: 1 }, false, false);
      const walked = Math.hypot(p.feet.x - from.x, p.feet.z - from.z);
      if (walked < 0.5) stuck.push(`x ${x.toFixed(2)} z ${z.toFixed(2)} direção ${dx.toFixed(2)},${dz.toFixed(2)}: ${walked.toFixed(2)} m`);
    };
    for (let i = 0; i < ALLEY.length - 1; i++) {
      const a = ALLEY[i], b = ALLEY[i + 1];
      const L = Math.hypot(b.x - a.x, b.z - a.z);
      const dx = (b.x - a.x) / L, dz = (b.z - a.z) / L;
      for (let s = 0; s < L; s += 1.5) for (const side of [-0.4, 0, 0.4]) for (const way of [1, -1]) {
        hold(a.x + dx * s - dz * side, a.z + dz * s + dx * side, dx * way, dz * way);
      }
    }
    for (const way of [1, -1]) hold(SPAWN.x, SPAWN.z, way * Math.cos(0.14), -way * Math.sin(0.14));
    expect(stuck).toEqual([]);
  });

  it('anda do ponto do link até a avenida pelo beco, sempre no chão', () => {
    const p = playerAt(SPAWN.x, SPAWN.z);
    const path = ALLEY.slice(0, -1).reverse().map((a) => [a.x, a.z]);
    path.push(avenuePoint(11.2, -1));
    const { reached, worst } = follow(p, path, 90);
    expect(reached).toBe(true);
    expect(worst).toBeLessThan(0.12);
    expect(toAvenue(p.feet.x, p.feet.z).e).toBeLessThan(0);
  });

  it('para no fundo sem saída (parede da casa em x = 17,3)', () => {
    const p = playerAt(10, ALLEY[ALLEY.length - 1].z + 0.3);
    for (let i = 0; i < 6 * 60; i++) p.update(1 / 60, { x: 1, z: 0, mag: 1 }, true, false);
    expect(p.feet.x).toBeLessThan(ALLEY_END_X - 0.2);
    expect(p.feet.x).toBeGreaterThan(ALLEY_END_X - 0.6);
  });

  it('paredes laterais seguram o corpo na borda do beco, sem subir nelas', () => {
    for (const [x, z] of [[-10, 1.56], [-40, 4.2], [5, 0.3]]) {
      const p = playerAt(x, z);
      for (let i = 0; i < 4 * 60; i++) p.update(1 / 60, { x: 0, z: -1, mag: 1 }, false, false);
      expect(inAlley(p.feet.x, p.feet.z, 0.4), `norte em x=${x}`).toBe(true);
      expect(Math.abs(p.feet.y - groundAt(p.feet.x, p.feet.z))).toBeLessThan(0.06);
      for (let i = 0; i < 6 * 60; i++) p.update(1 / 60, { x: 0, z: 1, mag: 1 }, false, false);
      expect(inAlley(p.feet.x, p.feet.z, 0.4), `sul em x=${x}`).toBe(true);
    }
  });

  it('parado no declive não escorrega', () => {
    for (const [x, z] of [[-30, 2.7], [0, 1.0], [12, -0.75]]) {
      const p = playerAt(x, z);
      const before = p.feet.clone();
      for (let i = 0; i < 10 * 60; i++) p.update(1 / 60, STILL, false, false);
      expect(p.feet.distanceTo(before), `x=${x}`).toBeLessThan(0.05);
    }
  });

  it('desce da calçada para a pista e sobe de volta; não atravessa a borda oeste da avenida', () => {
    const [sx, sz] = avenuePoint(-6, -1);
    const p = playerAt(sx, sz);
    const west = { x: -AVENUE.dir[1], z: AVENUE.dir[0], mag: 1 };
    for (let i = 0; i < 2.2 * 60; i++) p.update(1 / 60, west, false, false);
    expect(toAvenue(p.feet.x, p.feet.z).e).toBeLessThan(-AVENUE.sidewalk - 0.4);
    expect(p.feet.y).toBeLessThan(-0.08);
    for (let i = 0; i < 8 * 60; i++) p.update(1 / 60, west, true, false);
    const e = toAvenue(p.feet.x, p.feet.z).e;
    expect(e).toBeGreaterThan(-(2 * AVENUE.sidewalk + AVENUE.road) - 0.1);
    expect(p.feet.y).toBeGreaterThan(-0.03);
  });

  it('pulo parado sobe ~0,58 m e volta ao chão', () => {
    const p = playerAt(SPAWN.x, SPAWN.z);
    const y0 = p.feet.y;
    let peak = 0;
    for (let i = 0; i < 90; i++) {
      p.update(1 / 60, STILL, false, i === 0);
      peak = Math.max(peak, p.feet.y - y0);
    }
    expect(peak).toBeGreaterThan(0.5);
    expect(peak).toBeLessThan(0.65);
    expect(p.onFloor).toBe(true);
  });
});
