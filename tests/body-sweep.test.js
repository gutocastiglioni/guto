import { describe, it, expect, beforeAll } from 'vitest';
import * as THREE from 'three';
import { Octree } from 'three/examples/jsm/math/Octree.js';
import { Capsule } from 'three/examples/jsm/math/Capsule.js';
import { Batcher } from '../src/world/geometry.js';
import { buildHouses } from '../src/world/buildings.js';
import { buildGround, toAvenue, avenuePoint } from '../src/world/scenery.js';
import { buildNeighborhood } from '../src/world/surroundings.js';
import { ALLEY, SPAWN, groundAt, inAlley, propertyLineX } from '../src/world/layout.js';
import { PlayerController } from '../src/player/controller.js';

let octree;
beforeAll(() => {
  const B = new Batcher();
  buildHouses(B); buildGround(B); buildNeighborhood(B);
  const mesh = new THREE.Mesh(B.build(() => new THREE.MeshBasicMaterial()).collider.geometry, new THREE.MeshBasicMaterial());
  mesh.updateMatrixWorld(true);
  octree = new Octree().fromGraphNode(mesh);
});

const hit = (x, y, z, h, r) =>
  !!octree.capsuleIntersect(new Capsule(new THREE.Vector3(x, y + r + 0.03, z), new THREE.Vector3(x, y + h - r, z), r));

describe('corpo de 2 m (raio 0,34) no cenário', () => {
  it('nenhum ponto da linha central do beco (e meia-largura livre) prende a cápsula nova', () => {
    const stuck = [];
    for (let i = 0; i < ALLEY.length - 1; i++) {
      const a = ALLEY[i], b = ALLEY[i + 1];
      const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.25);
      for (let k = 0; k <= n; k++) {
        const x = a.x + ((b.x - a.x) * k) / n, z = a.z + ((b.z - a.z) * k) / n;
        if (x > 16) continue;
        if (hit(x, groundAt(x, z), z, 2, 0.34)) stuck.push([+x.toFixed(2), +z.toFixed(2), hit(x, groundAt(x, z), z, 1.75, 0.3)]);
      }
    }
    expect(stuck).toEqual([]);
  });

  it('anda a pé o beco todo nos dois sentidos e a avenida em 3 faixas, sem travar', () => {
    const path = ALLEY.slice(0, -1).map((a) => [a.x, a.z]).reverse();
    const walk = (start, targets, run) => {
      const p = new PlayerController(octree, new THREE.Vector3(start[0], groundAt(...start) + 0.02, start[1]), 0);
      let k = 0, maxY = -9;
      for (let i = 0; i < 120 * 60 && k < targets.length; i++) {
        const [x, z] = targets[k];
        const dx = x - p.feet.x, dz = z - p.feet.z, L = Math.hypot(dx, dz);
        if (L < 0.5) { k++; continue; }
        p.update(1 / 60, { x: dx / L, z: dz / L, mag: 1 }, run, false);
      }
      return { reached: k === targets.length, p };
    };
    for (const run of [false, true]) {
      const mouth = avenuePoint(11.2, -1);
      expect(walk([SPAWN.x, SPAWN.z], [...path, mouth], run).reached, `ida run=${run}`).toBe(true);
      const back = ALLEY.slice(0, -1).map((a) => [a.x, a.z]).slice(1);
      expect(walk(mouth, [...back, [10, -1.1]], run).reached, `volta run=${run}`).toBe(true);
    }
    for (const e of [-1, -5, -9]) {
      const targets = [-40, -20, 0, 20, 40].map((s) => avenuePoint(s, e));
      expect(walk(avenuePoint(-48, e), targets, true).reached, `avenida e=${e}`).toBe(true);
    }
  });

  it('não atravessa casas: de 8 direções saindo do beco, o corpo nunca entra em polígono de casa nem sai do beco por parede', () => {
    for (const [x, z] of [[-40, 4.1], [-10, 1.5], [5, -0.4], [-62, 10.4]]) {
      for (let a = 0; a < 8; a++) {
        const ang = (a * Math.PI) / 4;
        const p = new PlayerController(octree, new THREE.Vector3(x, groundAt(x, z) + 0.02, z), 0);
        for (let i = 0; i < 5 * 60; i++) p.update(1 / 60, { x: Math.cos(ang), z: Math.sin(ang), mag: 1 }, true, false);
        const f = p.feet;
        expect(f.y - groundAt(f.x, f.z), `x=${x} ang=${a}`).toBeLessThan(0.7);
        if (f.x > propertyLineX(f.z) + 3) expect(inAlley(f.x, f.z, 0.5), `x=${x} z=${z} ang=${a} -> ${f.x.toFixed(1)},${f.z.toFixed(1)}`).toBe(true);
      }
    }
  });

  it('pulo parado com 2 m não atravessa beiral: a cabeça sobe ~0,58 m e volta', () => {
    const p = new PlayerController(octree, new THREE.Vector3(0, groundAt(0, 1) + 0.02, 1), 0);
    const y0 = p.feet.y; let peak = 0;
    for (let i = 0; i < 90; i++) { p.update(1 / 60, { x: 0, z: 0, mag: 0 }, false, i === 0); peak = Math.max(peak, p.feet.y - y0); }
    expect(peak).toBeGreaterThan(0.5); expect(peak).toBeLessThan(0.65); expect(p.onFloor).toBe(true);
  });
});
