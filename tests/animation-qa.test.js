import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import * as THREE from 'three';
import { Octree } from 'three/examples/jsm/math/Octree.js';
import { Capsule } from 'three/examples/jsm/math/Capsule.js';
import { Batcher } from '../src/world/geometry.js';
import { buildHouses } from '../src/world/buildings.js';
import { buildGround } from '../src/world/scenery.js';
import { buildNeighborhood } from '../src/world/surroundings.js';
import { ALLEY, SPAWN, groundAt } from '../src/world/layout.js';
import { PlayerController, crampedAt } from '../src/player/controller.js';
import { Character } from '../src/player/character.js';
import { clips } from './helpers/clips.js';
import { GESTURES, FIRST_GESTURE, GESTURE_EVERY } from '../src/player/idle.js';

// QA da animação com a física real: PlayerController + Octree alimentando Character.animate como o laço de main.js.
// Com QA_REPORT=<arquivo> as medidas também vão para um JSON (fora dos testes, só para leitura humana).
const report = {};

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
afterAll(() => {
  if (process.env.QA_REPORT) writeFileSync(process.env.QA_REPORT, JSON.stringify(report, null, 1));
});

/** Mulberry32: sorteio repetível. */
const rng = (seed) => () => {
  seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const STILL = { x: 0, z: 0, mag: 0 };
const toward = (p, x, z) => {
  const dx = x - p.feet.x, dz = z - p.feet.z, L = Math.hypot(dx, dz) || 1;
  return { x: dx / L, z: dz / L, mag: 1 };
};

/** Jogo em miniatura: controlador + personagem ligados como no tick de main.js. */
class Rig {
  constructor(x = SPAWN.x, z = SPAWN.z) {
    this.p = new PlayerController(octree, new THREE.Vector3(x, groundAt(x, z) + 0.02, z), 0);
    this.c = new Character(skeleton(), clips);
    this.names = [...this.c.bones.keys()];
    this.inv = new THREE.Matrix4();
    this.tmp = new THREE.Vector3();
    this.prev = null; this.prev2 = null; this.prevDt = 0;
    this.m = { nan: 0, step: 0, stepBone: '', accel: 0, accelBone: '', vel: 0, velBone: '', frames: 0, floorOff: 0, hairMax: 0 };
  }

  /** Pose de todos os ossos no espaço do personagem (pés = origem). */
  pose() {
    this.c.root.updateMatrixWorld(true);
    this.inv.copy(this.c.root.matrixWorld).invert();
    return this.names.map((n) => this.c.bones.get(n).node.getWorldPosition(new THREE.Vector3()).applyMatrix4(this.inv));
  }

  /** Um quadro do laço de main.js (sem câmera). `paused` = dt 0 e velocidade 0, como lá. */
  frame(dt, move, run = false, jump = false, paused = false) {
    if (!paused) this.p.update(dt, move, run, jump);
    this.c.root.position.copy(this.p.feet);
    this.c.root.rotation.y = this.p.facing;
    this.c.animate(paused ? 0 : dt, paused ? 0 : this.p.speed, this.p.onFloor, this.p.velocity.y);
    this.observe(paused ? 0 : dt);
  }

  observe(dt) {
    const m = this.m;
    m.frames++;
    if (!this.p.onFloor) m.floorOff++;
    const snap = this.pose();
    const g = this.c.gait;
    for (const k of ['time', 'phase', 'blend', 'run', 'air', 'lean', 'turn', 'idle', 'gestureWeight']) if (!Number.isFinite(g[k])) m.nan++;
    for (const k of ['hair', 'sway', 'hem']) { if (!Number.isFinite(g[k].x) || !Number.isFinite(g[k].v)) m.nan++; m.hairMax = Math.max(m.hairMax, Math.abs(g[k].x)); }
    if (!Number.isFinite(this.c.model.position.y)) m.nan++;
    snap.forEach((s) => { if (!Number.isFinite(s.x + s.y + s.z)) m.nan++; });
    if (this.prev && dt > 0) {
      snap.forEach((s, i) => {
        const step = s.distanceTo(this.prev[i]);
        if (step > m.step) { m.step = step; m.stepBone = this.names[i]; m.stepCtx = { air: +g.air.toFixed(2), onFloor: this.p.onFloor, vy: +this.p.velocity.y.toFixed(2), run: +g.run.toFixed(2), landing: +g.landing.toFixed(2), speed: +this.p.speed.toFixed(2), frame: m.frames }; }
        const v = step / dt;
        if (v > m.vel) { m.vel = v; m.velBone = this.names[i]; }
        if (this.prev2 && this.prevDt > 0) {
          const v0 = this.prev[i].distanceTo(this.prev2[i]) / this.prevDt;
          const a = Math.abs(v - v0) / ((dt + this.prevDt) / 2);
          // aceleração aproximada pela variação do vetor velocidade
          const va = this.tmp.copy(s).sub(this.prev[i]).multiplyScalar(1 / dt)
            .sub(this.prev[i].clone().sub(this.prev2[i]).multiplyScalar(1 / this.prevDt)).length() / ((dt + this.prevDt) / 2);
          if (va > m.accel) { m.accel = va; m.accelBone = this.names[i]; }
          void a;
        }
      });
    }
    if (dt > 0) { this.prev2 = this.prev; this.prevDt = dt; }
    this.prev = snap;
  }
}

/** Gesto ativo (peso > 5 %) quando o corpo anda: quadros em que isso aconteceu depois de 0,4 s de movimento. */
function gestureWhileMoving(rig, frames) {
  let moving = 0, bad = 0;
  for (const f of frames) {
    rig.frame(...f);
    if (rig.p.speed > 0.3) moving += f[0]; else moving = 0;
    if (moving > 0.4 && rig.c.gait.gestureWeight > 0.05) bad++;
  }
  return bad;
}

describe('QA animação: movimento com física real', () => {
  it('anda e corre o beco inteiro nos dois sentidos: sem NaN, sem salto de osso e sem gesto', () => {
    const fwd = ALLEY.slice(0, -1).reverse().map((a) => [a.x, a.z]);
    const back = ALLEY.slice(0, -1).map((a) => [a.x, a.z]);
    const res = {};
    for (const [label, path, run] of [['andar oeste', fwd, false], ['correr oeste', fwd, true], ['andar leste', back, false], ['correr leste', back, true]]) {
      const x0 = path[0][0], z0 = path[0][1];
      const rig = new Rig(x0, z0);
      let k = 0, bad = 0, moving = 0;
      for (let i = 0; i < 200 * 60 && k < path.length; i++) {
        const [x, z] = path[k];
        if (Math.hypot(rig.p.feet.x - x, rig.p.feet.z - z) < 0.5) { k++; continue; }
        rig.frame(1 / 60, toward(rig.p, x, z), run, i % 240 === 120 && run);
        if (rig.p.speed > 0.3) moving += 1 / 60; else moving = 0;
        if (moving > 0.4 && rig.c.gait.gestureWeight > 0.05) bad++;
      }
      res[label] = { ...rig.m, reached: k === path.length, gestureFramesWhileMoving: bad };
      report.beco = res;
      expect(k, label).toBe(path.length);
      expect(rig.m.nan, label).toBe(0);
      expect(bad, label).toBe(0);
      expect(rig.m.step, `${label} ${rig.m.stepBone}`).toBeLessThan(0.4); // m por quadro de 1/60 s; passo de corrida em regime: ~0,15; pico no pouso: ~0,36
      expect(rig.m.accel, `${label} ${rig.m.accelBone}`).toBeLessThan(0.45 * 3600); // teste de integração usa 0,35 m/quadro² (sem dedos do pé); o pouso de corrida mede ~0,37
    }
    report.beco = res;
  });

  it('entrada aleatória (virar, parar, pular, correr) com dt variável de 1/144 a 0,05 s', () => {
    const r = rng(42);
    const rig = new Rig(-40, 3.5);
    let heading = r() * 6.28, hold = 0, run = false, move = STILL, bad = 0, moving = 0;
    for (let i = 0; i < 6000; i++) {
      const dt = i % 11 === 0 ? 0.05 : 1 / 144 + r() * (0.05 - 1 / 144);
      if ((hold -= dt) <= 0) {
        hold = 0.2 + r() * 2.5;
        heading += (r() - 0.5) * 3.2;
        run = r() > 0.5;
        move = r() > 0.25 ? { x: Math.cos(heading), z: Math.sin(heading), mag: 0.4 + r() * 0.6 } : STILL;
      }
      rig.frame(dt, move, run, r() > 0.99);
      if (rig.p.speed > 0.3) moving += dt; else moving = 0;
      if (moving > 0.4 && rig.c.gait.gestureWeight > 0.05) bad++;
    }
    report.aleatorio = { ...rig.m, gestureFramesWhileMoving: bad };
    expect(rig.m.nan).toBe(0);
    expect(bad).toBe(0);
    expect(rig.m.hairMax).toBeLessThan(60); // molas (graus) não explodem
    expect(rig.m.vel, rig.m.velBone).toBeLessThan(25); // m/s: mão em corrida passa de ~12
  });

  it('dt constante 0,05 s e 0,001 s: molas estáveis e mesma ordem de grandeza que 1/60', { timeout: 60000 }, () => {
    const peak = (dt) => {
      const rig = new Rig(-40, 3.5);
      const r = rng(7);
      let heading = 0;
      for (let i = 0; i < 20 / dt; i++) {
        if (i % Math.round(0.7 / dt) === 0) heading += (r() - 0.5) * 3;
        rig.frame(dt, { x: Math.cos(heading), z: Math.sin(heading), mag: 1 }, true, false);
      }
      return rig.m;
    };
    const a = peak(1 / 60), b = peak(0.05), c = peak(0.001);
    report.dt = { a: a.hairMax, b: b.hairMax, c: c.hairMax, nan: [a.nan, b.nan, c.nan] };
    expect(b.nan + c.nan).toBe(0);
    expect(b.hairMax).toBeLessThan(Math.max(40, a.hairMax * 2));
    expect(c.hairMax).toBeLessThan(Math.max(40, a.hairMax * 2));
  });
});

describe('QA animação: parado em rampa, degrau e canto', () => {
  it('relógio de ocioso não zera com onFloor oscilando; gestos acontecem; sem tremor', { timeout: 120000 }, () => {
    const res = [];
    for (let x = -62; x <= 16; x += 2) {
      const a = ALLEY.findIndex((q) => q.x > x) - 1;
      const A = ALLEY[Math.max(0, a)], B = ALLEY[Math.max(0, a) + 1] || A;
      const t = (x - A.x) / ((B.x - A.x) || 1);
      const z = A.z + (B.z - A.z) * Math.min(1, Math.max(0, t));
      const rig = new Rig(x, z);
      for (let i = 0; i < 60; i++) rig.frame(1 / 60, STILL); // assenta
      rig.m = { ...rig.m, step: 0, accel: 0 };
      let resets = 0, last = rig.c.gait.idle, floorOff = 0, yJit = 0, mJit = 0, seen = new Set(), headA = 0;
      let py = rig.p.feet.y, pm = rig.c.model.position.y, ppy = py, ppm = pm;
      for (let i = 0; i < 30 * 60; i++) {
        rig.frame(1 / 60, STILL);
        const g = rig.c.gait;
        if (g.idle < last) resets++;
        last = g.idle;
        if (!rig.p.onFloor) floorOff++;
        if (g.gestureWeight > 0.5) seen.add(g.gesture);
        const y = rig.p.feet.y, my = rig.c.model.position.y;
        yJit = Math.max(yJit, Math.abs(y - 2 * py + ppy)); mJit = Math.max(mJit, Math.abs(my - 2 * pm + ppm));
        ppy = py; py = y; ppm = pm; pm = my;
      }
      headA = rig.m.accel;
      res.push({ x, z: +z.toFixed(2), resets, floorOff, gestures: seen.size, yJit, mJit, headA, nan: rig.m.nan });
      expect(rig.m.nan).toBe(0);
      expect(resets, `x=${x} idle zerou`).toBe(0);
      expect(seen.size, `x=${x} gestos`).toBeGreaterThanOrEqual(4); // 30 s = ~4 gestos de 6,5 s
      expect(yJit, `x=${x} tremor do pé`).toBeLessThan(0.002); // 2ª diferença do y dos pés (m)
      expect(mJit, `x=${x} tremor do modelo`).toBeLessThan(0.002);
    }
    report.parado = res;
  });

  it('parar de andar em qualquer ponto do beco (a cada 0,5 m): onFloor não oscila parado e o ocioso conta sem zerar', { timeout: 120000 }, () => {
    let off = 0, resets = 0, worst = null, n = 0;
    for (let x = -62; x <= 16; x += 0.5) {
      const i = Math.max(0, ALLEY.findIndex((q) => q.x > x) - 1);
      const A = ALLEY[i], B = ALLEY[i + 1] || A;
      const z = A.z + (B.z - A.z) * Math.min(1, Math.max(0, (x - A.x) / ((B.x - A.x) || 1)));
      const rig = new Rig(x - 2, z + (B.z - A.z) / ((B.x - A.x) || 1) * -2);
      for (let k = 0; k < 90; k++) rig.frame(1 / 60, toward(rig.p, x, z), false);
      let last = 0, frames = 0, offHere = 0;
      for (let k = 0; k < 6 * 60; k++) {
        rig.frame(1 / 60, STILL);
        if (rig.p.speed < 0.1) frames++;
        if (frames > 30) {
          if (!rig.p.onFloor) offHere++;
          if (rig.c.gait.idle < last) resets++;
          last = rig.c.gait.idle;
        }
      }
      n++; off += offHere;
      if (offHere && !worst) worst = { x, z: +z.toFixed(2), offHere };
    }
    report.paraEmCadaPonto = { pontos: n, quadrosSemChao: off, resets, worst };
    expect(off).toBe(0);
    expect(resets).toBe(0);
  });

  it('(sintético) um quadro sem chão a cada 10 não zera o relógio de ocioso', () => {
    const rig = new Rig(-30, 2.7);
    const g = rig.c.gait;
    for (let i = 0; i < 15 * 60; i++) rig.c.animate(1 / 60, 0, i % 10 !== 0, i % 10 !== 0 ? 0 : -0.5);
    report.sintetico = { idleAposQuadrosSoltos: g.idle };
    expect(g.idle).toBeGreaterThan(14);
  });
});

describe('QA animação: respawn e pausa', () => {
  it.each([
    ['correndo', 2.2, false],
    ['no meio do pulo', 2.2, true],
  ])('respawn (R) %s: sem tranco maior que o do passo normal', (_n, secs, jumping) => {
    const rig = new Rig(-30, 2.6);
    const base = new Rig(-30, 2.6);
    const go = (r, s) => {
      for (let i = 0; i < s * 60; i++) r.frame(1 / 60, { x: 1, z: 0, mag: 1 }, true, jumping && i === Math.floor(s * 60) - 20);
    };
    go(rig, secs); go(base, secs);
    rig.m.step = 0; rig.m.accel = 0;
    base.m.step = 0; base.m.accel = 0;
    // respawn como main.js: reset do controlador (posição, facing, velocidade) e segue parado
    rig.p.reset();
    const ref = rig.c.root.rotation.y;
    for (let i = 0; i < 90; i++) rig.frame(1 / 60, STILL);
    // referência: o mesmo corpo parando sozinho
    for (let i = 0; i < 90; i++) base.frame(1 / 60, STILL);
    report[`respawn ${_n}`] = { respawn: { step: rig.m.step, stepBone: rig.m.stepBone, accel: rig.m.accel, accelBone: rig.m.accelBone }, parandoSozinho: { step: base.m.step, accel: base.m.accel }, facingAntes: ref };
    expect(rig.m.nan).toBe(0);
    expect(rig.m.step, rig.m.stepBone).toBeLessThan(0.4); // m por quadro
    expect(rig.m.accel, rig.m.accelBone).toBeLessThan(0.35 * 3600);
    expect(rig.c.gait.crouch, 'agachou à toa no respawn').toBeLessThan(0.05);
  });

  it('respawn (R) durante a descida de um pulo não dispara agachamento de aterrissagem', () => {
    const rig = new Rig(-30, 2.6);
    for (let i = 0; i < 60; i++) rig.frame(1 / 60, STILL);
    rig.frame(1 / 60, STILL, false, true); // pula parado
    let n = 0;
    while (rig.p.velocity.y > -2 && n++ < 200) rig.frame(1 / 60, STILL); // espera a descida passar de -2 m/s
    const vyAtR = rig.p.velocity.y;
    rig.p.reset(); // tecla R / botão Y
    rig.c.settle(); // como o respawn de main.js
    let maxCrouch = 0;
    for (let i = 0; i < 90; i++) { rig.frame(1 / 60, STILL); maxCrouch = Math.max(maxCrouch, rig.c.gait.crouch); }
    report.respawnDescida = { vyAtR, maxCrouch, step: rig.m.step };
    expect(maxCrouch).toBeLessThan(0.1);
  });

  it('pausa congela a pose por completo e retomar não dá tranco', () => {
    const rig = new Rig(-30, 2.6);
    for (let i = 0; i < 240; i++) rig.frame(1 / 60, { x: 1, z: 0, mag: 1 }, true, false);
    const before = rig.pose();
    const gait = JSON.stringify(rig.c.gait);
    for (let i = 0; i < 300; i++) rig.frame(1 / 60, { x: 1, z: 0, mag: 1 }, true, false, true);
    const after = rig.pose();
    expect(JSON.stringify(rig.c.gait)).toBe(gait);
    expect(Math.max(...after.map((s, i) => s.distanceTo(before[i])))).toBe(0);
    // retoma com um dt cheio de 0,05 s (aba voltando): a pose avança de forma contínua
    rig.m.step = 0;
    for (let i = 0; i < 60; i++) rig.frame(i === 0 ? 0.05 : 1 / 60, { x: 1, z: 0, mag: 1 }, true, false);
    report.pausa = { stepAposRetomar: rig.m.step, velAposRetomar: rig.m.vel, ossoMaisRapido: rig.m.velBone };
    expect(rig.m.nan).toBe(0);
    expect(rig.m.vel, rig.m.velBone).toBeLessThan(25); // m/s (o dt de 0,05 s do primeiro quadro é só passo maior, não salto)
  });

  it('pausa parada em gesto: o gesto e o relógio ficam parados e retomam do mesmo ponto', () => {
    const rig = new Rig(0, 1);
    for (let i = 0; i < 6 * 60; i++) rig.frame(1 / 60, STILL);
    const idle = rig.c.gait.idle, gesture = rig.c.gait.gesture, w = rig.c.gait.gestureWeight;
    for (let i = 0; i < 200; i++) rig.frame(1 / 60, STILL, false, false, true);
    expect(rig.c.gait.idle).toBe(idle);
    expect(rig.c.gait.gesture).toBe(gesture);
    expect(rig.c.gait.gestureWeight).toBe(w);
  });
});

describe('QA animação: custo por quadro', () => {
  it.each([['andando', 2, 0], ['correndo', 5, 0], ['parado em gesto', 0, 6]])('animate %s', (label, speed, idle) => {
    const c = new Character(skeleton(), clips);
    c.gait.idle = idle;
    const N = 4000;
    for (let i = 0; i < 400; i++) c.animate(1 / 60, speed, true, 0); // aquece o JIT
    const times = [];
    for (let i = 0; i < N; i++) {
      const t = performance.now();
      c.animate(1 / 60, speed, true, 0);
      times.push(performance.now() - t);
    }
    times.sort((a, b) => a - b);
    const mean = times.reduce((s, v) => s + v, 0) / N;
    report[`custo ${label}`] = { meanMs: +mean.toFixed(3), p99Ms: +times[Math.floor(N * 0.99)].toFixed(3), maxMs: +times[N - 1].toFixed(3), bones: c.bones.size };
    expect(mean).toBeLessThan(2); // orçamento: 16 ms por quadro a 60 fps; sem malha/GPU (só ossos)
  });
});

describe('QA animação: braços e corpo contra as paredes durante os gestos', () => {
  const ARM = [['clavicle', 'upperarm'], ['upperarm', 'forearm'], ['forearm', 'hand'], ['hand', 'middle_03'], ['hand', 'index_03'], ['hand', 'thumb_03'], ['hand', 'pinky_03']];
  const BODY_SEG = [['spine_01', 'spine_03', 0.2], ['spine_03', 'neck_01', 0.15], ['neck_02', 'head', 0.1], ['thigh', 'shin', 0.1]];
  
  /** Folga (m) entre o eixo do segmento e o cenário: maior raio de cápsula que ainda não toca (0 = já toca com 1 cm). */
  const RADII = [0.01, 0.02, 0.03, 0.04, 0.05, 0.06, 0.08, 0.1, 0.15, 0.2, 0.3];
  let lastDepth = 0;
  const clearance = (a, b) => {
    let free = 0;
    for (const r of RADII) {
      const hit = octree.capsuleIntersect(new Capsule(a, b, r));
      if (hit) { lastDepth = hit.depth - r; return free; }
      free = r;
    }
    return free;
  };

  /** Pontos de teste: centro do beco e junto de cada parede (corpo encostado), em x dados. */
  function stands() {
    const out = [{ label: 'partida', x: SPAWN.x, z: SPAWN.z, side: 0 }];
    for (const [i, label] of [[3, 'curva -57,5'], [4, 'estreito -53'], [5, 'estreito -46'], [2, 'estreito -66'], [6, 'meio -25'], [8, 'fundo 16']]) {
      out.push({ label, x: ALLEY[i].x, z: ALLEY[i].z, side: 0 });
    }
    return out;
  }
  const wallPlaced = (s, side) => {
    if (!side) return { x: s.x, z: s.z };
    const i = ALLEY.findIndex((q) => q.x === s.x && q.z === s.z);
    const A = ALLEY[Math.max(0, Math.min(ALLEY.length - 2, i))], B = ALLEY[Math.max(0, Math.min(ALLEY.length - 2, i)) + 1];
    const dx = B.x - A.x, dz = B.z - A.z, L = Math.hypot(dx, dz);
    const p = new PlayerController(octree, new THREE.Vector3(s.x, groundAt(s.x, s.z) + 0.02, s.z), 0);
    for (let k = 0; k < 240; k++) p.update(1 / 60, { x: (-dz / L) * side, z: (dx / L) * side, mag: 1 }, false, false);
    for (let k = 0; k < 60; k++) p.update(1 / 60, STILL, false, false);
    return { x: p.feet.x, z: p.feet.z, y: p.feet.y };
  };

  let cache = null;
  function scan() { if (!cache) throw new Error('varredura não rodou'); }
  it('varredura: gestos x 16 direções x partida e pontos estreitos, centro e colado em cada parede', { timeout: 280000 }, () => {
    const res = [];
    const body = new Character(skeleton(), clips);
    const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3();
    const worst = { arm: { c: Infinity }, body: { c: Infinity } };
    const by = {};
    for (const s of stands()) {
      for (const side of s.side === 0 && s.label !== 'partida' && s.label !== 'fundo 16' ? [-1, 0, 1] : s.label === 'partida' ? [-1, 0, 1] : [0]) {
        const pos = wallPlaced(s, side);
        const feetY = pos.y ?? groundAt(pos.x, pos.z) + 0.02;
        for (let f = 0; f < 16; f++) {
          body.root.position.set(pos.x, feetY, pos.z);
          body.root.rotation.y = (f / 16) * Math.PI * 2;
          body.cramped = crampedAt(octree, body.root.position); // como em main.js
          for (const [gi, name] of ['none', 'hair', 'shoulders', 'watch', 'chin', 'around', 'stretch', 'neck'].entries()) {
            // reinicia no começo do gesto e percorre a duração inteira (parado, no chão)
            const base = FIRST_GESTURE + (gi - 1) * GESTURE_EVERY;
            body.gait.idle = name === 'none' ? 0 : base;
            body.gait.gestureWeight = 0;
            const dur = name === 'none' ? 8 : GESTURES[name].seconds; // a base balança devagar: amostra o balanço inteiro
            for (let t = 0; t < dur; t += 0.05) {
              body.gait.idle = name === 'none' ? 0 : base + t;
              body.animate(0.05, 0, true, 0);
              if (t < 0.6) continue;
              body.root.updateMatrixWorld(true);
              const P = (n) => body.bones.get(n)?.node.getWorldPosition(new THREE.Vector3());
              for (const tag of ['L', 'R']) {
                for (const [a, b] of ARM) {
                  const pa = P(`${a}_${tag}`) ?? P(a), pb = P(`${b}_${tag}`);
                  if (!pa || !pb) continue;
                  const c = clearance(tmpA.copy(pa), tmpB.copy(pb));
                  const key = `${s.label}|${side}|${name}`;
                  const cur = by[key] ??= { c: 9, pen: 0, seg: '', facing: 0 };
                  if (c < cur.c || (c === 0 && lastDepth > cur.pen)) { cur.c = c; cur.pen = c === 0 ? +lastDepth.toFixed(3) : 0; cur.seg = `${a}->${b}_${tag}`; cur.facing = f * 22.5; }
                  if (c < worst.arm.c || (c === 0 && worst.arm.c === 0 && lastDepth > (worst.arm.pen ?? 0))) worst.arm = { c, pen: c === 0 ? +lastDepth.toFixed(3) : 0, label: s.label, side, facing: f * 22.5, gesture: name, seg: `${a}->${b}_${tag}` };
                }
              }
              for (const [a, b, rad] of BODY_SEG) {
                const pa = P(a) ?? P(`${a}_L`), pb = P(b) ?? P(`${b}_L`);
                if (!pa || !pb) continue;
                const hit = octree.capsuleIntersect(new Capsule(pa.clone(), pb.clone(), rad));
                const c = hit ? -hit.depth : 0; // penetração do segmento (raio do corpo) no cenário
                if (name !== 'none' && c < worst.body.c) worst.body = { c, label: s.label, side, facing: f * 22.5, gesture: name, seg: `${a}->${b}` };
                if (c < 0 && worst.body.c === c) worst.body.hit = true;
              }
            }
          }
        }
        res.push(`${s.label}/${side}`);
      }
    }
    // folga dos gestos no centro do beco e penetração além da pose de base com o corpo colado na parede
    let center = { c: 9 }, extra = { pen: -1 };
    for (const [key, v] of Object.entries(by)) {
      const [label, side, name] = key.split('|');
      if (name === 'none') continue;
      if (side === '0' && v.c < center.c) center = { ...v, label, name };
      if (side !== '0') {
        const pen = v.pen - by[`${label}|${side}|none`].pen;
        if (pen > extra.pen) extra = { ...v, label, side, name, penAlemDaBase: +pen.toFixed(3) };
      }
    }
    report.paredes = { pontos: res.length, worst, center, extra, by };
    cache = { center, extra, body: worst.body };
  });

  it('centro do beco: toda pose de gesto fica a 4 cm ou mais da parede, em qualquer direção', () => {
    scan();
    expect(cache.center.c, JSON.stringify(cache.center)).toBeGreaterThanOrEqual(0.04);
    expect(cache.body.c, JSON.stringify(cache.body)).toBe(0); // tronco e cabeça nunca penetram, nem colado na parede
  });

  it('corpo colado na parede: gesto não passa de 2 cm além da pose de base', () => {
    scan();
    expect(cache.extra.penAlemDaBase, JSON.stringify(cache.extra)).toBeLessThan(0.02);
  });
});
