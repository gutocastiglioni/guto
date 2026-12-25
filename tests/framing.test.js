import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CameraRig } from '../src/player/cameraRig.js';
import { easeLens, lensFor, lookFor, sideRoom, widestLens } from '../src/player/framing.js';
import { SPEED } from '../src/player/math.js';
import { ALLEY } from '../src/world/layout.js';
import { Game, world } from './helpers/game.js';

const SCREENS = [[360, 800], [375, 812], [430, 932], [768, 1024], [1024, 768], [1000, 500], [1366, 768], [1920, 1080], [2560, 1080]];
/** Abaixo disso (m) a parede espreme a câmera e só a cabeça e o tronco são garantidos. */
const ROOM = 1.9;
/** Em tela em pé, a perna do chute giratório (1,1 m para o lado) só é garantida a partir daqui (m). */
const KICK_ROOM = 2.2;
const KICKING = ['foot_R', 'toe_R'];
const lens = Math.tan(THREE.MathUtils.degToRad(31));
let octree;
beforeAll(() => { octree = world(); });

/** Põe o personagem no meio do beco, em x. */
function at(x) {
  const i = ALLEY.findIndex((a, k) => x >= a.x && x <= ALLEY[k + 1]?.x);
  const a = ALLEY[i], b = ALLEY[i + 1];
  return new Game(octree, x, a.z + ((b.z - a.z) * (x - a.x)) / (b.x - a.x));
}

/** Uma câmera por tela, todas seguindo o mesmo personagem. */
const rigs = (game, yaw, fighting, limbs = game.character.limbs) => SCREENS.map(([w, h]) => {
  const rig = new CameraRig(new THREE.PerspectiveCamera(62, w / h, 0.05, 12000), [octree], yaw, limbs);
  return Object.assign(rig, { fighting, shoulder: Number(fighting), name: `${w}x${h}` });
});

/** Ossos fora da tela, entre os pedidos. */
function outside(rig, character, names) {
  rig.camera.updateMatrixWorld(true);
  return names.filter((name) => {
    const p = character.bones.get(name).node.getWorldPosition(new THREE.Vector3()).project(rig.camera);
    return Math.abs(p.x) > 1 || Math.abs(p.y) > 1 || p.z > 1;
  });
}

const BODY_BONES = ['head', 'hips', 'hand_L', 'hand_R', 'foot_L', 'foot_R', 'toe_L', 'toe_R'];
const PLACES = [-50, -35, -20, -5, 8];
const TURNS = [0, 45, 90, 135, 180, 225, 270, 315];

describe('o personagem cabe na tela, em todo tamanho', () => {
  it.each([['andando', {}, false], ['na briga, socando', { punch: true }, true], ['na briga, chutando', { kick: true }, true]])('%s', (_, wants, fighting) => {
    const bad = new Set();
    let roomy = 0;
    for (const x of PLACES) for (const degrees of TURNS) {
      const game = at(x);
      const views = rigs(game, THREE.MathUtils.degToRad(degrees), fighting);
      for (let i = 0; i < 70; i++) {
        game.frame(i % 35 === 5 ? wants : {}, { move: fighting ? undefined : { x: i < 35 ? 1 : -1, z: 0, mag: 1 } });
        for (const rig of views) {
          const distance = rig.update(game.player.feet, 1 / 60);
          if (distance <= 0.55) continue; // o jogo esconde o corpo
          const all = distance >= ROOM;
          roomy += Number(all);
          const tight = rig.camera.aspect < 1 && distance < KICK_ROOM && game.character.action.name;
          const wanted = tight ? BODY_BONES.filter((bone) => !KICKING.includes(bone)) : BODY_BONES;
          const lost = outside(rig, game.character, all ? wanted : ['head']);
          if (lost.length) bad.add(`${rig.name} x ${x} yaw ${degrees} a ${distance.toFixed(1)} m: ${lost}`);
        }
      }
    }
    expect(roomy).toBeGreaterThan(5000);
    expect([...bad]).toEqual([]);
  }, 60000);

  it('a lente e a câmera não dão trancos com a câmera livre', () => {
    const game = at(-20);
    const views = rigs(game, Math.PI / 2, true).map((rig) => Object.assign(rig, { obstacles: [] }));
    // sai da pose T do arquivo antes de medir
    for (let i = 0; i < 180; i++) { game.frame(); for (const rig of views) rig.update(game.player.feet, 1 / 60); }
    let zoom = 0, slide = 0;
    for (let i = 0; i < 240; i++) {
      game.frame(i % 50 === 5 ? { kick: true } : i % 50 === 30 ? { punch: true } : {});
      for (const rig of views) {
        const { fov } = rig.camera, place = rig.camera.position.clone().sub(game.player.feet);
        rig.update(game.player.feet, 1 / 60);
        zoom = Math.max(zoom, Math.abs(rig.camera.fov - fov));
        slide = Math.max(slide, rig.camera.position.clone().sub(game.player.feet).distanceTo(place));
      }
    }
    expect(zoom).toBeLessThan(2.5);
    expect(slide).toBeLessThan(SPEED.run / 60); // menos que o avanço da corrida em um quadro
  });
});

describe('contas do enquadramento', () => {
  const view = { ahead: 3.63, height: 2.29, side: 0, aspect: 16 / 9 };
  const widest = widestLens(16 / 9);

  it('em tela larga e com espaço, mira e lente ficam como o jogador deixou', () => {
    expect(lensFor(view, -0.12, lens, widest)).toBe(lens);
    expect(lookFor(view, -0.12, lens)).toBe(-0.12);
    expect(sideRoom(3.66, 16 / 9, 0.62)).toBe(0.62);
  });

  it('em tela em pé, desvia menos para o lado', () => {
    expect(sideRoom(3.66, 360 / 800, 0.62)).toBeLessThan(0.55);
    expect(sideRoom(3.66, 360 / 800, 0.62)).toBeGreaterThan(0.3);
    expect(sideRoom(0.8, 360 / 800, 0.62)).toBe(0);
  });

  it('com a câmera perto, baixa a mira e abre a lente, até o limite', () => {
    const near = { ...view, ahead: 1.5, height: 2 };
    expect(lensFor(near, -0.12, lens, widest)).toBeGreaterThan(lens);
    expect(lookFor(near, -0.12, lensFor(near, -0.12, lens, widest))).toBeLessThan(-0.12);
    const tight = { ...view, ahead: 0.6, height: 1.9 };
    expect(lensFor(tight, -0.12, lens, widest)).toBe(widest);
    expect(lookFor(tight, -0.12, widest) + Math.atan(widest)).toBeGreaterThan(Math.atan2(0.1, 0.6)); // a cabeça fica
  });

  it('a lente abre junto com o salto da câmera e fecha devagar', () => {
    expect(easeLens(0.6, 1, 2, 1 / 60)).toBe(1); // a parede cortou a distância pela metade
    expect(easeLens(0.6, 1, 1, 1 / 60)).toBeLessThan(0.75);
    expect(easeLens(1, 0.6, 1, 1 / 60)).toBeGreaterThan(0.97);
  });

  it('o zoom fechado pela roda do mouse não é desfeito pela lente', () => {
    const rig = new CameraRig(new THREE.PerspectiveCamera(62, 16 / 9, 0.05, 100), [], 0);
    rig.zoom(-10);
    for (let i = 0; i < 120; i++) rig.update(new THREE.Vector3(), 1 / 60);
    expect(rig.camera.fov).toBeCloseTo(62, 5);
  });
});
