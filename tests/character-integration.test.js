import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { Octree } from 'three/examples/jsm/math/Octree.js';
import { Batcher } from '../src/world/geometry.js';
import { buildHouses } from '../src/world/buildings.js';
import { buildGround } from '../src/world/scenery.js';
import { buildNeighborhood } from '../src/world/surroundings.js';
import { ALLEY, SPAWN, groundAt } from '../src/world/layout.js';
import { PlayerController } from '../src/player/controller.js';
import { Character } from '../src/player/character.js';
import { clips } from './helpers/clips.js';

function skeleton() {
  const file = readFileSync(new URL('../models/personagem/personagem.glb', import.meta.url));
  const gltf = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString('utf8'));
  const joints = new Set(gltf.skins[0].joints);
  const nodes = gltf.nodes.map((n, i) => {
    const o = joints.has(i) ? new THREE.Bone() : new THREE.Object3D();
    o.name = n.name;
    if (n.translation) o.position.fromArray(n.translation);
    if (n.rotation) o.quaternion.fromArray(n.rotation);
    if (n.scale) o.scale.fromArray(n.scale);
    return o;
  });
  gltf.nodes.forEach((n, i) => (n.children || []).forEach((c) => nodes[i].add(nodes[c])));
  const model = new THREE.Group();
  for (const i of gltf.scenes[0].nodes) model.add(nodes[i]);
  return model;
}

let octree;
beforeAll(() => {
  const B = new Batcher();
  buildHouses(B); buildGround(B); buildNeighborhood(B);
  const mesh = new THREE.Mesh(B.build(() => new THREE.MeshBasicMaterial()).collider.geometry, new THREE.MeshBasicMaterial());
  mesh.updateMatrixWorld(true);
  octree = new Octree().fromGraphNode(mesh);
});

const KEYS = ['hand_L', 'hand_R', 'foot_L', 'foot_R', 'head', 'forearm_L', 'shin_R'];
/** Posição dos ossos no espaço do personagem (pés da cápsula = origem). */
function snapshot(c) {
  c.root.updateMatrixWorld(true);
  const inv = c.root.matrixWorld.clone().invert();
  return KEYS.map((k) => c.bones.get(k).node.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv));
}

/** Liga controlador + personagem como em main.js; devolve métricas por quadro. */
function drive(script, x0 = SPAWN.x, z0 = SPAWN.z) {
  const p = new PlayerController(octree, new THREE.Vector3(x0, groundAt(x0, z0) + 0.02, z0), 0);
  const c = new Character(skeleton(), clips);
  const out = { jump: 0, maxStep: 0, groundedSole: 0, airFrames: 0, frames: 0, maxSpeedJump: 0 };
  let prev = null, prev2 = null;
  out.maxAccel = 0;
  for (const [seconds, move, run, jumpAt] of script) {
    for (let i = 0; i < seconds * 60; i++) {
      p.update(1 / 60, move(p), run, jumpAt === i);
      c.root.position.copy(p.feet);
      c.root.rotation.y = p.facing;
      c.animate(1 / 60, p.speed, p.onFloor, p.velocity.y);
      const snap = snapshot(c);
      if (prev) out.maxStep = Math.max(out.maxStep, ...snap.map((s, k) => s.distanceTo(prev[k])));
      if (prev && prev2) out.maxAccel = Math.max(out.maxAccel, ...snap.map((s, k) => s.clone().sub(prev[k]).sub(prev[k].clone().sub(prev2[k])).length()));
      prev2 = prev; prev = snap;
      if (p.onFloor && c.gait.air < 0.01) out.groundedSole = Math.max(out.groundedSole, Math.abs(c.lowestSole()));
      out.frames++;
      if (c.gait.air > 0.5) out.airFrames++;
      out.maxAir = Math.max(out.maxAir || 0, c.gait.air);
    }
  }
  return { p, c, out };
}
const STILL = () => ({ x: 0, z: 0, mag: 0 });
const east = () => ({ x: 1, z: 0, mag: 1 });
const toward = (tx, tz) => (p) => {
  const dx = tx - p.feet.x, dz = tz - p.feet.z, L = Math.hypot(dx, dz) || 1;
  return { x: dx / L, z: dz / L, mag: 1 };
};

describe('personagem + física real (integração)', () => {
  it('parado→andar→correr→parar: sola no chão e sem saltos de pose', () => {
    const { out } = drive([[1, STILL, false], [3, east, false], [3, east, true], [2, STILL, false]]);
    expect(out.groundedSole).toBeLessThan(0.12); // correndo há fase de voo: o corpo sai uns cm do chão
    expect(out.maxAccel).toBeLessThan(0.35); // m/quadro²; ~0,17 é o pico normal da passada (pé)
    expect(out.airFrames).toBe(0);
  });

  it('pulo parado e pulo correndo: entra no ar, volta ao chão, sem salto de pose', () => {
    const { p, out } = drive([[1, STILL, false], [0.1, STILL, false, 0], [2, STILL, false]]);
    expect(out.airFrames).toBeGreaterThan(10);
    expect(p.onFloor).toBe(true);
    expect(out.maxAccel).toBeLessThan(0.35);
    const run = drive([[0.8, east, true], [0.1, east, true, 0], [1.5, east, true]]);
    expect(run.out.airFrames).toBeGreaterThan(10);
    expect(run.out.maxAccel).toBeLessThan(0.35);
  });

  it('queda de altura: vira pose de queda e pousa sem salto de pose', () => {
    const p = new PlayerController(octree, new THREE.Vector3(SPAWN.x, groundAt(SPAWN.x, SPAWN.z) + 0.02, SPAWN.z), 0);
    const ground = p.feet.y;
    p.collider.translate(new THREE.Vector3(0, 1.5, 0));
    p.onFloor = false;
    const c = new Character(skeleton(), clips);
    let prev = null, maxStep = 0, air = 0;
    for (let i = 0; i < 180; i++) {
      p.update(1 / 60, STILL(), false, false);
      c.root.position.copy(p.feet);
      c.animate(1 / 60, p.speed, p.onFloor, p.velocity.y);
      const s = snapshot(c);
      if (prev) maxStep = Math.max(maxStep, ...s.map((v, k) => v.distanceTo(prev[k])));
      prev = s;
      if (c.gait.air > 0.5) air++;
    }
    expect(air).toBeGreaterThan(5);
    expect(maxStep).toBeLessThan(0.3);
    expect(Math.abs(p.feet.y - ground)).toBeLessThan(0.05);
    expect(Math.abs(c.lowestSole())).toBeLessThan(0.002);
  });

  it('beco inteiro (degraus/declive) correndo: nunca vira pulo e a sola fica no chão', () => {
    const path = ALLEY.slice(0, -1).reverse().map((a) => [a.x, a.z]);
    const script = path.map(([x, z]) => [1.2, toward(x, z), true]);
    const { out } = drive(script);
    expect(out.maxAccel).toBeLessThan(0.35);
    expect(out.maxAir).toBeLessThan(0.2);
    expect(out.groundedSole).toBeLessThan(0.12); // correndo há fase de voo: o corpo sai uns cm do chão
  });

  it('dt = 0 (pausa) não muda a pose nem a fase', () => {
    const { c } = drive([[1, east, true]]);
    const before = snapshot(c);
    const gait = { ...c.gait };
    const y = c.model.position.y;
    for (let i = 0; i < 30; i++) c.animate(0, 0, true, 0);
    const after = snapshot(c);
    expect(c.gait.phase).toBe(gait.phase);
    expect(c.gait.time).toBe(gait.time);
    expect(Math.max(...after.map((s, k) => s.distanceTo(before[k])))).toBeLessThan(0.3);
    expect(Number.isFinite(c.model.position.y)).toBe(true);
    void y;
  });
});
