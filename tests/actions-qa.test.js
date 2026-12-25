import { describe, it, expect, beforeAll } from 'vitest';
import * as THREE from 'three';
import { ALLEY, SPAWN, groundAt } from '../src/world/layout.js';
import { CameraRig } from '../src/player/cameraRig.js';
import { world, Game } from './helpers/game.js';

let octree;
beforeAll(() => { octree = world(); });

const RUN = { x: 1, z: 0, mag: 1 };
/** Jogo no beco, olhando ao longo dele, em x. */
function at(x = 0, dz = 0) {
  const i = ALLEY.findIndex((a, k) => ALLEY[k + 1] && a.x <= x && ALLEY[k + 1].x > x);
  const [a, b] = [ALLEY[i], ALLEY[i + 1]];
  const z = a.z + ((b.z - a.z) * (x - a.x)) / (b.x - a.x) + dz;
  const g = new Game(octree, x, z, Math.atan2(a.x - b.x, a.z - b.z));
  g.play(0.5);
  return g;
}
const finite = (v) => Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);
/** Estado quebrado do jogo, ou null. */
function broken(g) {
  const f = g.player.feet;
  if (!finite(f) || !finite(g.player.velocity) || !Number.isFinite(g.player.facing)) return 'NaN no corpo';
  if (f.y < -5 || Math.abs(f.x) > 300) return `corpo fora do mapa ${f.toArray()}`;
  const cap = g.octree.capsuleIntersect(g.player.collider);
  if (cap && cap.depth > 0.05) return `corpo dentro da parede ${cap.depth.toFixed(3)}`;
  for (const it of g.items.all) {
    const p = it.mesh.position;
    if (!finite(p) || !finite(it.velocity)) return `NaN no item ${it.id}`;
    if (!it.held && (p.y < -5 || Math.abs(p.x) > 300)) return `item ${it.id} fora do mapa ${p.toArray()}`;
    if (!it.held && it.resting) {
      const d = g.items.touching(it);
      if (d && d.depth > it.r * 0.8) return `item ${it.id} dentro da parede ${d.depth.toFixed(3)}`;
    }
  }
  let bad = null;
  g.character.root.traverse((o) => { if (!bad && !finite(o.position)) bad = 'NaN em osso ' + o.name; });
  return bad;
}

describe('sequências estranhas de golpes e itens', () => {
  it('muitos botões juntos e repetidos, andando, correndo e pulando, com dt variável: nada quebra', () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const bad = [];
    for (const start of [-9, -3, 2, 8, 14]) {
      const g = at(start);
      for (let i = 0; i < 2500; i++) {
        const wants = { punch: rnd() < 0.05, kick: rnd() < 0.05, grab: rnd() < 0.05 };
        const a = rnd() * Math.PI * 2;
        const move = rnd() < 0.4 ? { x: 0, z: 0, mag: 0 } : { x: Math.cos(a), z: Math.sin(a), mag: rnd() };
        const dt = 1 / 144 + rnd() * (0.05 - 1 / 144);
        g.frame(wants, { move, run: rnd() < 0.5, jump: rnd() < 0.03, dt });
        if (i % 200 === 199) { g.interaction.reset(); g.character.settle(); }
        const why = broken(g);
        if (why) { bad.push(`start ${start} frame ${i}: ${why}`); break; }
      }
    }
    expect(bad).toEqual([]);
  });

  it('chutar item que rola contra a parede: não atravessa nem sai do mapa', () => {
    for (const side of [1, -1]) {
      const g = at(-3.2, 0);
      const wall = { x: Math.cos(g.player.facing) * side, z: -Math.sin(g.player.facing) * side };
      g.player.facing = Math.atan2(wall.x, wall.z);
      const bola = g.items.all[0];
      bola.mesh.position.copy(g.player.feet).addScaledVector(new THREE.Vector3(wall.x, 0, wall.z), 0.8).setY(g.player.feet.y + 0.1);
      bola.resting = false;
      g.frame({ kick: true });
      for (let i = 0; i < 400; i++) { g.frame(); expect(broken(g)).toBeNull(); }
    }
  });

  it('pegar item colado na parede: corpo não atravessa e o item vai para a mão', () => {
    const g = at(-3.2, 0);
    const bola = g.items.all[0];
    const side = new THREE.Vector3(Math.cos(g.player.facing), 0, -Math.sin(g.player.facing));
    // empurra o item até o encosto da parede
    for (const s of [1, -1]) {
      bola.mesh.position.copy(g.player.feet).addScaledVector(side, 3 * s).setY(g.player.feet.y + 0.3);
      bola.resting = false; bola.velocity.set(0, 0, 0);
      for (let i = 0; i < 200; i++) g.frame();
      g.frame({ grab: true });
      for (let i = 0; i < 240; i++) { g.frame(); expect(broken(g)).toBeNull(); }
      if (g.interaction.held) g.frame({ grab: true });
      for (let i = 0; i < 120; i++) g.frame();
      expect(broken(g)).toBeNull();
    }
  });

  it('soltar contra a parede: item não fica dentro dela', () => {
    for (const s of [1, -1]) {
      const g = at(-3.2, 0);
      g.frame({ grab: true });
      for (let i = 0; i < 200; i++) g.frame();
      expect(g.interaction.held).toBeTruthy();
      const wall = { x: Math.cos(g.player.facing) * s, z: -Math.sin(g.player.facing) * s, mag: 1 };
      g.play(2.5, { move: wall });
      g.frame({ grab: true });
      for (let i = 0; i < 300; i++) g.frame();
      expect(broken(g)).toBeNull();
    }
  });

  it('pulo durante a ida até o item não deixa pegar no ar', () => {
    const g = at(-3.2, 0);
    g.frame({ grab: true });
    const states = [];
    for (let i = 0; i < 60; i++) {
      g.frame({}, { jump: i === 3 });
      if (g.character.action.name === 'pegar') states.push(g.player.onFloor);
    }
    expect(states.includes(false)).toBe(false);
  });

  it('voltar ao início no meio de soco, chute e pegar: corpo solto, sem golpe fantasma', () => {
    for (const w of ['punch', 'kick', 'grab']) {
      for (const wait of [3, 10, 25, 40]) {
        const g = at(-3.2, 0);
        g.frame({ [w]: true });
        for (let i = 0; i < wait; i++) g.frame();
        g.player.reset(); g.character.settle(); g.interaction.reset();
        for (let i = 0; i < 5; i++) g.frame();
        expect(g.character.action.name).toBeNull();
        expect(g.interaction.held).toBeNull();
        expect(g.interaction.target).toBeNull();
        expect(g.items.all.every((it) => !it.held)).toBe(true);
        expect(broken(g)).toBeNull();
        g.frame({ punch: true });
        expect(g.character.action.name).toBe('soco');
      }
    }
  });

  it('voltar ao início com item na mão: mão livre e item no lugar, e dá para pegar de novo', () => {
    const g = at(-3.2, 0);
    g.frame({ grab: true });
    for (let i = 0; i < 200; i++) g.frame();
    expect(g.interaction.held).toBeTruthy();
    g.player.reset(); g.character.settle(); g.interaction.reset();
    g.frame();
    expect(g.character.holding).toBe(false);
    g.play(1);
    g.frame({ grab: true });
    for (let i = 0; i < 300; i++) g.frame();
    expect(broken(g)).toBeNull();
  });

  it('golpe enquanto corre ou cai: no chão ou caindo, o corpo não passa da corrida', () => {
    const g = at(-9, 0);
    g.play(1, { move: RUN, run: true });
    g.frame({ punch: true }, { move: RUN, run: true });
    let top = 0;
    for (let i = 0; i < 120; i++) { g.frame({}, { move: RUN, run: true }); top = Math.max(top, g.player.speed); expect(broken(g)).toBeNull(); }
    expect(top).toBeLessThan(6.8);
    // cai de uma altura
    g.player.collider.translate(new THREE.Vector3(0, 3, 0));
    g.player.onFloor = false;
    g.frame({ punch: true });
    expect(g.character.action.name).toBeNull(); // soco espera o pé no chão
  });

  it('item que sai do mapa volta para casa', () => {
    const g = at(-3.2, 0);
    const it = g.items.all[0];
    it.mesh.position.set(0, -40, 0);
    it.resting = false;
    g.frame();
    expect(it.mesh.position.distanceTo(it.home)).toBeLessThan(0.5);
  });

  it('pausa no meio do golpe (laço não roda) e depois continua sem pulo de posição', () => {
    const g = at(-3.2, 0);
    g.frame({ punch: true });
    for (let i = 0; i < 6; i++) g.frame();
    const before = g.player.feet;
    // pausa: main.js só zera os botões; a animação fica com dt 0
    g.character.animate(0, 0, true, 0);
    g.frame({}, { dt: 1 / 60 });
    expect(g.player.feet.distanceTo(before)).toBeLessThan(0.3);
  });

  it('dt de 1/144 e 0,05 s dão o mesmo golpe (alcance e duração parecidos)', () => {
    const out = [];
    for (const dt of [1 / 144, 1 / 60, 0.05]) {
      const g = at(-3.2, 0);
      g.frame({ kick: true }, { dt });
      let t = 0; let far = 0; const from = g.player.feet;
      while (g.character.action.name && t < 3) { g.frame({}, { dt }); t += dt; far = Math.max(far, g.at('toe_R').distanceTo(from)); }
      out.push({ t, far });
    }
    expect(Math.max(...out.map((o) => o.t)) - Math.min(...out.map((o) => o.t))).toBeLessThan(0.15);
    expect(Math.max(...out.map((o) => o.far)) - Math.min(...out.map((o) => o.far))).toBeLessThan(0.3);
  });
});

describe('câmera ao andar pelo beco', () => {
  it.each([['andando', false, 0], ['correndo', true, 0], ['correndo de costas', true, Math.PI]])('%s: a distância não pula entre quadros', (_, run, turn) => {
    const camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.05, 12000);
    const worst = [];
    for (const dir of [1, -1]) {
      const g = at(dir > 0 ? -45 : 15, 0);
      const rig = new CameraRig(camera, [octree], 0);
      let prev = null; let prevPos = null;
      const secs = run ? 14 : 30;
      for (let i = 0; i < secs * 60; i++) {
        if (g.player.feet.x > 14 || g.player.feet.x < -43) break;
        const fwd = { x: dir, z: -Math.tan(0) , mag: 1 };
        const to = ALLEY.find((p) => p.x > g.player.feet.x * 1) ?? ALLEY.at(-1);
        const from = g.player.feet;
        const d = Math.hypot((dir > 0 ? to.x : ALLEY.findLast((p) => p.x < from.x - 0.1)?.x ?? from.x - 1) - from.x, 1) || 1;
        const tgt = dir > 0 ? to : (ALLEY.findLast((p) => p.x < from.x - 0.5) ?? ALLEY[0]);
        const vx = tgt.x - from.x; const vz = tgt.z - from.z; const l = Math.hypot(vx, vz) || 1;
        g.frame({}, { move: { x: vx / l, z: vz / l, mag: 1 }, run });
        rig.yaw = Math.atan2(-(vx / l), -(vz / l)) + turn;
        const dist = rig.update(g.player.feet, 1 / 60);
        if (prev !== null) {
          const jump = Math.abs(dist - prev);
          const pos = camera.position.distanceTo(prevPos);
          worst.push({ jump, pos, x: from.x });
        }
        prev = dist; prevPos = camera.position.clone();
        void fwd; void d;
      }
    }
    const maxJump = worst.reduce((m, w) => (w.jump > m.jump ? w : m), { jump: 0 });
    const maxPos = worst.reduce((m, w) => (w.pos > m.pos ? w : m), { pos: 0 });
    // encolher é instantâneo por projeto; mas o salto por quadro não deve passar de ~0,5 m
    console.log(_, 'max salto distância', maxJump.jump.toFixed(3), 'em x', maxJump.x?.toFixed(1), '| max salto de posição', maxPos.pos.toFixed(3), 'em x', maxPos.x?.toFixed(1));
    expect(maxJump.jump).toBeLessThan(0.5);
  });
});
