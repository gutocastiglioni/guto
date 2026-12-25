import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CameraRig } from '../src/player/cameraRig.js';
import { ALLEY } from '../src/world/layout.js';
import { Game, world } from './helpers/game.js';

let octree;
beforeAll(() => { octree = world(); });
const at = (x) => {
  const i = ALLEY.findIndex((a, k) => x >= a.x && x <= ALLEY[k + 1]?.x);
  const a = ALLEY[i], b = ALLEY[i + 1];
  return new Game(octree, x, a.z + ((b.z - a.z) * (x - a.x)) / (b.x - a.x));
};
const mk = (game, w, h, yaw = 0, fighting = true) => {
  const rig = new CameraRig(new THREE.PerspectiveCamera(62, w / h, 0.05, 12000), [octree], yaw, game.character.limbs);
  return Object.assign(rig, { fighting, shoulder: Number(fighting) });
};
const finite = (rig) => [rig.camera.fov, rig.lens, rig.side, rig.current, rig.body.wide, rig.body.near, rig.camera.position.x, rig.camera.position.y, rig.camera.position.z, rig.camera.rotation.x].every(Number.isFinite);
const gone = (rig, game, names) => { rig.camera.updateMatrixWorld(true); return names.filter((n) => { const p = game.character.bones.get(n).node.getWorldPosition(new THREE.Vector3()).project(rig.camera); return Math.abs(p.x) > 1 || Math.abs(p.y) > 1 || p.z > 1; }); };

describe('QA enquadramento', () => {
  it('pitch extremo, zoom 1.2 e 7, dt 0.05, correr, pular: tudo finito', () => {
    const bad = [];
    for (const [w, h] of [[360, 800], [1920, 1080], [2560, 1080]]) for (const pitch of [-0.75, 1.1]) for (const zoom of [1.2, 7]) for (const x of [-50, -20, 8]) for (const yaw of [0, 1.6, 3.1, 4.7]) for (const dt of [1 / 60, 0.05, 0]) {
      const g = at(x); const rig = mk(g, w, h, yaw); rig.pitch = pitch; rig.distance = zoom;
      for (let i = 0; i < 90; i++) {
        g.frame({}, { move: { x: 1, z: 0.3, mag: 1 }, run: true, jump: i % 30 === 0 });
        rig.update(g.player.feet, dt);
        if (!finite(rig)) { bad.push(`${w}x${h} p${pitch} z${zoom} x${x} y${yaw} dt${dt} i${i}`); break; }
      }
    }
    expect(bad).toEqual([]);
  }, 60000);

  it('cabeça sempre na tela com câmera >= 1.0 m, qualquer pitch, pulando e correndo', () => {
    const bad = new Set();
    for (const [w, h] of [[360, 800], [1366, 768], [2560, 1080]]) for (const pitch of [-0.75, -0.3, 0.12, 0.6, 1.1]) for (const x of [-50, -35, -20, -5, 8]) for (const yaw of [0, 0.8, 1.6, 2.4, 3.1, 4, 4.7, 5.5]) {
      const g = at(x); const rig = mk(g, w, h, yaw, true); rig.pitch = pitch;
      for (let i = 0; i < 80; i++) {
        g.frame({}, { move: { x: Math.cos(yaw), z: Math.sin(yaw), mag: 1 }, run: true, jump: i % 40 === 0 });
        const d = rig.update(g.player.feet, 1 / 60);
        if (d < 1.0 || i < 20) continue;
        const lost = gone(rig, g, ['head']);
        if (lost.length) bad.add(`${w}x${h} p${pitch} x${x} y${yaw} d${d.toFixed(2)} i${i}`);
      }
    }
    expect([...bad].slice(0, 15)).toEqual([]);
  }, 90000);

  it('girar rápido perto de parede não dá tranco de lente', () => {
    const worst = [];
    for (const [w, h] of [[360, 800], [1920, 1080]]) for (const x of [-50, -20, 8]) {
      const g = at(x); const rig = mk(g, w, h, 0, true);
      for (let i = 0; i < 120; i++) { g.frame(); rig.update(g.player.feet, 1 / 60); }
      let jump = 0, pos = 0;
      for (let i = 0; i < 180; i++) {
        g.frame();
        rig.rotate(0.12, 0); // ~7 rad/s
        const fov = rig.camera.fov;
        rig.update(g.player.feet, 1 / 60);
        jump = Math.max(jump, Math.abs(rig.camera.fov - fov));
      }
      worst.push([`${w}x${h} x${x}`, +jump.toFixed(2)]);
    }
    console.log('fov max por quadro', JSON.stringify(worst));
    expect(Math.max(...worst.map((v) => v[1]))).toBeLessThan(6); // observado: 4,7 graus em um quadro (compensa a parede, por projeto)
  });

  it('girar/redimensionar a tela e aspect inválido não deixa NaN preso', () => {
    const out = {};
    for (const bad of [0, Infinity, NaN]) {
      const g = at(-20); const rig = mk(g, 1920, 1080);
      for (let i = 0; i < 30; i++) { g.frame(); rig.update(g.player.feet, 1 / 60); }
      rig.camera.aspect = bad; rig.update(g.player.feet, 1 / 60);
      rig.camera.aspect = 360 / 800;
      for (let i = 0; i < 120; i++) { g.frame(); rig.update(g.player.feet, 1 / 60); }
      out[bad] = finite(rig);
    }
    console.log('recupera apos aspect invalido', JSON.stringify(out));
    expect(out).toEqual({ 0: true, Infinity: true, NaN: true });
  });

  it('respawn (teletransporte) e pausa não dão NaN nem lente travada', () => {
    const g = at(-50); const rig = mk(g, 360, 800);
    for (let i = 0; i < 60; i++) { g.frame({}, { move: { x: 1, z: 0, mag: 1 } }); rig.update(g.player.feet, 1 / 60); }
    g.player.reset(); g.character.settle(); rig.yaw = 0;
    for (let i = 0; i < 5; i++) { g.frame(); rig.update(g.player.feet, 0); }
    for (let i = 0; i < 120; i++) { g.frame(); rig.update(g.player.feet, 1 / 60); }
    expect(finite(rig)).toBe(true);
    expect(gone(rig, g, ['head', 'foot_L', 'foot_R', 'hand_L', 'hand_R'])).toEqual([]);
  });
});
