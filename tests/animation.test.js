import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { Character } from '../src/player/character.js';
import { clips } from './helpers/clips.js';
import { gestureAt, blinkAt, GESTURES, FIRST_GESTURE, GESTURE_EVERY } from '../src/player/idle.js';
import { createGait, stepGait, poseFor } from '../src/player/pose.js';

/** Personagem sobre o esqueleto real do GLB (só os nós). */
function character() {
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
  return new Character(model, clips);
}

const at = (body, name) => {
  body.root.updateMatrixWorld(true);
  return body.bones.get(name).node.getWorldPosition(new THREE.Vector3());
};
const play = (body, seconds, speed = 0, each = () => {}, fps = 60) => {
  for (let i = 0; i < Math.round(seconds * fps); i++) {
    body.animate(1 / fps, speed, true, 0);
    each();
  }
};
/** Instante (s parado) no meio do n-ésimo gesto. */
const middleOf = (n) => FIRST_GESTURE + n * GESTURE_EVERY + 1.5;

describe('parado', () => {
  it('quadril, cabeça, mãos e peito se mexem antes de qualquer gesto', () => {
    const body = character();
    const seen = { hips: [], head: [], hand: [], chest: [] };
    play(body, 3.9, 0, () => {
      seen.hips.push(at(body, 'hips').x);
      seen.head.push(at(body, 'head').x);
      seen.hand.push(at(body, 'middle_03_L').z);
      seen.chest.push(at(body, 'clavicle_L').y);
    });
    const range = (v) => Math.max(...v) - Math.min(...v);
    expect(range(seen.hips)).toBeGreaterThan(0.015);
    expect(range(seen.head)).toBeGreaterThan(0.01);
    expect(range(seen.hand)).toBeGreaterThan(0.01);
    expect(range(seen.chest)).toBeGreaterThan(0.002);
  });

  it.each([
    [0, 'hair', 'hand_R', (hand, head) => hand.distanceTo(head) < 0.3],
    [2, 'watch', 'hand_L', (hand, head) => hand.z > 0.25 && Math.abs(hand.x) < 0.15 && hand.y < head.y],
    [3, 'chin', 'middle_03_R', (tip, head) => tip.distanceTo(new THREE.Vector3(0, head.y - 0.05, 0.11)) < 0.08],
    [5, 'stretch', 'hand_L', (hand, head) => hand.y > head.y + 0.15],
    [6, 'neck', 'hand_L', (hand, head) => hand.z < head.z && hand.distanceTo(head) < 0.3],
  ])('gesto %i (%s): a mão chega ao lugar', (n, name, bone, reaches) => {
    const body = character();
    play(body, middleOf(n));
    expect(body.gait.gesture).toBe(name);
    expect(reaches(at(body, bone), at(body, 'head'))).toBe(true);
  });

  it('o ciclo passa por todos os gestos e todos os ossos deles existem', () => {
    const names = Object.keys(GESTURES);
    expect(new Set(names.map((_, n) => gestureAt(middleOf(n)).name))).toEqual(new Set(names));
    const body = character();
    const missing = new Set();
    for (let n = 0; n < names.length; n++) {
      const gait = createGait();
      for (let i = 0; i < middleOf(n) * 30; i++) stepGait(gait, 1 / 30, 0, true, 0);
      const pose = poseFor(gait);
      for (const [bone] of [...pose.turn, ...pose.move]) if (!body.bones.has(bone)) missing.add(bone);
    }
    expect([...missing]).toEqual([]);
  });

  it('em 50 s parado nenhum braço passa de 0,6 m para o lado (beco tem 0,85 m de meia largura) e os pés não saem do chão', () => {
    const body = character();
    let wide = 0;
    let lifted = 0;
    play(body, 50, 0, () => {
      for (const tag of ['L', 'R']) {
        wide = Math.max(wide, Math.abs(at(body, `middle_03_${tag}`).x), Math.abs(at(body, `forearm_${tag}`).x));
        lifted = Math.max(lifted, at(body, `foot_${tag}`).y);
      }
      expect(Math.abs(body.lowestSole())).toBeLessThan(0.001);
    }, 30);
    expect(wide).toBeLessThan(0.6);
    expect(lifted).toBeLessThan(0.15); // tornozelo em repouso fica a ~0,117 m
  });

  it('começar a andar interrompe o gesto sem tranco', () => {
    const body = character();
    play(body, middleOf(0));
    let previous = at(body, 'hand_R');
    let jump = 0;
    play(body, 0.8, 1.6, () => {
      const hand = at(body, 'hand_R');
      jump = Math.max(jump, hand.distanceTo(previous));
      previous = hand;
    });
    expect(jump).toBeLessThan(0.16); // a mão desce em vários quadros, não de uma vez
    expect(previous.y).toBeLessThan(1.3);
    expect(body.gait.idle).toBe(0);
  });

  it('pisca várias vezes por minuto e nunca fica de olho fechado', () => {
    let blinks = 0;
    let closed = 0;
    let longest = 0;
    let open = true;
    for (let i = 0; i < 60 * 120; i++) {
      const value = blinkAt(i / 120);
      if (value > 0.5 && open) blinks += 1;
      open = value <= 0.5;
      closed = value > 0.5 ? closed + 1 : 0;
      longest = Math.max(longest, closed);
    }
    expect(blinks).toBeGreaterThan(10);
    expect(longest / 120).toBeLessThan(0.2);
  });
});

describe('movimento', () => {
  it.each([0, 0.25, 0.5, 0.75])('primeiro passo (ciclo parado em %s): um pé sai na hora e o outro não arrasta', (start) => {
    const body = character();
    play(body, 1, 0);
    body.gait.phase = start * Math.PI * 2;
    const toes = () => ['L', 'R'].map((tag) => at(body, `toe_${tag}`).z);
    const first = toes();
    let before = first;
    let dragged = 0;
    for (let i = 1; i <= 36; i++) {
      const speed = 1.6 * (1 - Math.exp(-12 * i / 60)); // mesma arrancada do controlador
      body.root.position.z += speed / 60;
      body.animate(1 / 60, speed, true, 0);
      const now = toes();
      dragged += Math.min(...now.map((z, k) => Math.abs(z - before[k])));
      before = now;
      if (i === 6) expect(Math.max(...now.map((z, k) => z - first[k]))).toBeGreaterThan(0.15); // 0,1 s depois
    }
    expect(dragged).toBeLessThan(0.1); // m em 0,6 s (era 0,12 a 0,19)
  });

  it.each([['andando', 1.6, 0.4, 0.06], ['correndo', 5, 0.9, 0.12]])('%s o corpo não dá tranco nas pisadas', (_, speed, jolt, bob) => {
    const body = character();
    const dt = 1 / 180;
    const heights = [];
    for (let i = 0; i < 1080; i++) {
      body.animate(dt, speed, true, 0);
      if (i >= 540) heights.push(at(body, 'head').y);
    }
    const speeds = heights.slice(1).map((y, i) => (y - heights[i]) / dt);
    const jolts = speeds.slice(1).map((v, i) => Math.abs(v - speeds[i]));
    expect(Math.max(...jolts)).toBeLessThan(jolt); // m/s de um quadro para o outro (por fórmula dava 12 andando e 5 correndo)
    expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(bob);
  });

  it.each([['devagar', 0.7, 0.25], ['andando', 1.6, 0.3], ['correndo', 5, 0.9]])(
    '%s: o ponto do pé que toca o chão não patina', (_, speed, allowed) => {
      const body = character();
      const step = () => { body.root.position.z += speed / 120; body.animate(1 / 120, speed, true, 0); };
      for (let i = 0; i < 240; i++) step();
      const points = () => {
        body.root.updateMatrixWorld(true);
        return body.sole.map(({ node, point }) => node.localToWorld(point.clone()));
      };
      let before = points();
      let slid = 0;
      let samples = 0;
      for (let i = 0; i < 360; i++) {
        step();
        const now = points();
        for (const foot of [0, 3]) {
          // o ponto de apoio de cada pé: calcanhar ou planta, o que estiver mais baixo nos dois quadros
          const touching = [foot, foot + 1].filter((k) => now[k].y < 0.006 && before[k].y < 0.006);
          if (!touching.length) continue;
          slid += Math.min(...touching.map((k) => Math.hypot(now[k].x - before[k].x, now[k].z - before[k].z))) * 120;
          samples += 1;
        }
        before = now;
      }
      expect(samples).toBeGreaterThan(100);
      expect(slid / samples).toBeLessThan(allowed); // m/s em média (o corpo anda a `speed`)
    });

  it('aterrissar agacha os joelhos e depois volta', () => {
    const body = character();
    play(body, 0.5);
    const tall = at(body, 'hips').y;
    for (let i = 0; i < 40; i++) body.animate(1 / 60, 0, false, 3.4 - i * 0.17);
    let low = Infinity;
    play(body, 0.25, 0, () => { low = Math.min(low, at(body, 'hips').y); });
    expect(tall - low).toBeGreaterThan(0.05);
    play(body, 1.5);
    expect(at(body, 'hips').y).toBeCloseTo(tall, 1);
  });

  it('curva para a esquerda inclina o corpo e a cabeça para a esquerda (+x)', () => {
    const body = character();
    play(body, 1, 5);
    let yaw = 0;
    for (let i = 0; i < 30; i++) {
      yaw += 2 / 60;
      body.root.rotation.y = yaw;
      body.animate(1 / 60, 5, true, 0);
    }
    body.root.rotation.y = 0; // mede no referencial do corpo
    expect(at(body, 'head').x).toBeGreaterThan(0.08);
  });

  it('dar a volta em ±180° não conta como giro', () => {
    const body = character();
    body.root.rotation.y = Math.PI - 0.01;
    play(body, 0.5, 1.6);
    body.root.rotation.y = -Math.PI + 0.01;
    body.animate(1 / 60, 1.6, true, 0);
    expect(Math.abs(body.gait.turn)).toBeLessThan(0.3);
  });

  it('arrancar inclina para a frente e o cabelo vai para trás com atraso', () => {
    const gait = createGait();
    stepGait(gait, 1 / 60, 1.6, true, 0);
    expect(gait.lean).toBeGreaterThan(0.5);
    const early = gait.hair.x;
    for (let i = 0; i < 40; i++) stepGait(gait, 1 / 60, 5, true, 0);
    expect(gait.hair.x).toBeGreaterThan(early + 3);
  });

  it('o mesmo resultado a 30 e a 120 quadros por segundo', () => {
    const run = (fps) => {
      const gait = createGait();
      for (let i = 0; i < 2 * fps; i++) stepGait(gait, 1 / fps, 5, true, 0);
      const settled = gait.phase;
      for (let i = 0; i < fps; i++) stepGait(gait, 1 / fps, 5, true, 0);
      gait.phase -= settled; // cadência já estabilizada (o arranque é que varia um pouco)
      return gait;
    };
    const slow = run(30);
    const fast = run(120);
    expect(Math.abs(slow.phase - fast.phase)).toBeLessThan(0.25); // menos de 1/25 de passada
    expect(slow.run).toBeCloseTo(fast.run, 2);
    expect(slow.hair.x).toBeCloseTo(fast.hair.x, -0.5);
  });

  it('pausado (dt = 0) a pose não muda', () => {
    const body = character();
    play(body, middleOf(0));
    const before = at(body, 'hand_R');
    for (let i = 0; i < 10; i++) body.animate(0, 0, true, 0);
    expect(at(body, 'hand_R').distanceTo(before)).toBeLessThan(1e-6);
  });
});
