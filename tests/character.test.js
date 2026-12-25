import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { Character } from '../src/player/character.js';
import { clips } from './helpers/clips.js';
import { createGait, stepGait, poseFor } from '../src/player/pose.js';

/** Esqueleto real do GLB (só os nós: no Node não há como decodificar a textura). */
function skeleton() {
  const file = readFileSync(new URL('../models/personagem/personagem.glb', import.meta.url));
  const gltf = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString('utf8'));
  const joints = new Set(gltf.skins[0].joints);
  const nodes = gltf.nodes.map((n, i) => {
    const object = joints.has(i) ? new THREE.Bone() : new THREE.Object3D();
    object.name = n.name;
    if (n.translation) object.position.fromArray(n.translation);
    if (n.rotation) object.quaternion.fromArray(n.rotation);
    if (n.scale) object.scale.fromArray(n.scale);
    return object;
  });
  gltf.nodes.forEach((n, i) => (n.children || []).forEach((c) => nodes[i].add(nodes[c])));
  const model = new THREE.Group();
  for (const i of gltf.scenes[0].nodes) model.add(nodes[i]);
  return model;
}

/** Anima por `seconds` a uma velocidade constante, chamando `each` a cada quadro. */
function walk(character, speed, seconds, each = () => {}) {
  for (let i = 0; i < seconds * 60; i++) {
    character.animate(1 / 60, speed, true, 0);
    each(i);
  }
}

const at = (character, name) => {
  character.root.updateMatrixWorld(true);
  return character.bones.get(name).node.getWorldPosition(new THREE.Vector3());
};

describe('personagem riggado', () => {
  it('todo osso usado pela animação existe no GLB', () => {
    const character = new Character(skeleton(), clips);
    const gait = stepGait(createGait(), 1 / 60, 5, true, 0);
    const pose = poseFor(gait);
    const missing = [...pose.turn, ...pose.move].map(([name]) => name).filter((name) => !character.bones.has(name));
    expect(missing).toEqual([]);
    expect(character.bones.size).toBe(116);
  });

  it('mede 2 m: a malha do GLB escalada no jogo', () => {
    const file = readFileSync(new URL('../models/personagem/personagem.glb', import.meta.url));
    const gltf = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString('utf8'));
    const tops = gltf.meshes[0].primitives.map((p) => gltf.accessors[p.attributes.POSITION].max[1]);
    expect(Math.max(...tops) * new Character(skeleton(), clips).size).toBeCloseTo(2, 2);
  });

  it('parado: braços abaixados ao lado do corpo, cabeça na altura de uma pessoa', () => {
    const character = new Character(skeleton(), clips);
    for (const [tag, s] of [['L', 1], ['R', -1]]) {
      const hand = at(character, `hand_${tag}`);
      expect(hand.y).toBeGreaterThan(0.7);
      expect(hand.y).toBeLessThan(1.2); // punho na altura do quadril (braço medido no modelo: 0,41 m × 2/1,75)
      expect(hand.x * s).toBeGreaterThan(0.18);
      expect(hand.x * s).toBeLessThan(0.48);
    }
    expect(at(character, 'head').y).toBeCloseTo(1.535 * character.size, 1);
  });

  it('correndo: cotovelos sempre dobrados', () => {
    const character = new Character(skeleton(), clips);
    walk(character, 5, 1);
    walk(character, 5, 1, () => {
      for (const tag of ['L', 'R']) {
        const elbow = at(character, `forearm_${tag}`);
        const bend = at(character, `upperarm_${tag}`).sub(elbow).angleTo(at(character, `hand_${tag}`).sub(elbow));
        expect(THREE.MathUtils.radToDeg(bend)).toBeLessThan(150); // 180 = braço esticado
      }
    });
  });

  it('andando: um pé à frente e outro atrás, braço contra a perna do mesmo lado, joelho só dobra para trás', () => {
    const character = new Character(skeleton(), clips);
    walk(character, 1.9, 1);
    let opposite = 0;
    let frames = 0;
    walk(character, 1.9, 2, () => {
      for (const tag of ['L', 'R']) { // o joelho fica à frente da linha quadril–tornozelo
        const [hip, knee, ankle] = ['thigh', 'shin', 'foot'].map((bone) => at(character, `${bone}_${tag}`));
        const line = hip.z + ((ankle.z - hip.z) * (hip.y - knee.y)) / (hip.y - ankle.y);
        expect(knee.z - line).toBeGreaterThan(-0.02);
      }
      const ahead = at(character, 'foot_L').z - at(character, 'foot_R').z;
      if (Math.abs(ahead) > 0.45) {
        frames += 1;
        if (ahead * (at(character, 'hand_L').z - at(character, 'hand_R').z) < 0) opposite += 1;
      }
    });
    expect(frames).toBeGreaterThan(20);
    expect(opposite / frames).toBeGreaterThan(0.95);
  });

  it.each([['andando', 1.9], ['parado', 0]])('%s: a sola de apoio fica no chão', (_, speed) => {
    const character = new Character(skeleton(), clips);
    character.root.position.set(12, 3, -7);
    character.root.rotation.y = 2.1;
    walk(character, speed, 2, () => expect(Math.abs(character.lowestSole())).toBeLessThan(0.015)); // andando a altura é a do clipe
  });

  it('correndo: pisa no chão a cada passo e sai dele um pouco entre um passo e outro', () => {
    const character = new Character(skeleton(), clips);
    walk(character, 5, 1);
    const heights = [];
    walk(character, 5, 2, () => heights.push(character.lowestSole()));
    expect(Math.min(...heights)).toBeGreaterThan(-0.015);
    expect(Math.max(...heights)).toBeGreaterThan(0.03);
    expect(Math.max(...heights)).toBeLessThan(0.12);
    expect(heights.filter((h) => h < 0.015).length / heights.length).toBeGreaterThan(0.4);
  });

  it('um quadro solto do chão não vira pulo; pulo de verdade vira', () => {
    const flicker = createGait();
    stepGait(flicker, 1 / 60, 1.9, false, -0.6);
    stepGait(flicker, 1 / 60, 1.9, true, -0.5);
    expect(flicker.air).toBe(0);
    const jump = createGait();
    for (let i = 0; i < 12; i++) stepGait(jump, 1 / 60, 1.9, false, 3 - i * 0.16);
    expect(jump.air).toBeGreaterThan(0.9);
    const knee = poseFor(jump).turn.find(([b]) => b === 'shin_L')[2];
    expect(knee).toBeGreaterThan(55);
  });

  it('no pulo os braços abrem pouco (o beco é estreito: a cápsula tem 0,30 m de raio)', () => {
    const character = new Character(skeleton(), clips);
    for (const vy of [3.4, 0, -3.4]) {
      for (let i = 0; i < 20; i++) character.animate(1 / 60, 1.9, false, vy);
      for (const tag of ['L', 'R']) {
        expect(Math.abs(at(character, `hand_${tag}`).x)).toBeLessThan(0.41);
        expect(Math.abs(at(character, `middle_03_${tag}`).x)).toBeLessThan(0.53);
      }
    }
  });

  it('pisca de vez em quando sem deixar a pálpebra presa', () => {
    const gait = createGait();
    gait.time = 0.08;
    expect(poseFor(gait).move[0][1]).toBeLessThan(-0.004);
    gait.time = 1;
    expect(poseFor(gait).move[0][1]).toBeCloseTo(0);
  });
});
