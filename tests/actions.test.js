import { describe, it, expect, beforeAll } from 'vitest';
import * as THREE from 'three';
import { ALLEY, groundAt } from '../src/world/layout.js';
import { ACTIONS } from '../src/player/actions.js';
import { world, Game } from './helpers/game.js';

let octree;
beforeAll(() => { octree = world(); });

/** Jogo com o corpo assentado, olhando ao longo do beco. */
function along() {
  const [a, b] = [ALLEY.findLast((p) => p.x < 0), ALLEY.find((p) => p.x >= 0)];
  const game = new Game(octree, 0, a.z + ((b.z - a.z) * -a.x) / (b.x - a.x), Math.atan2(a.x - b.x, a.z - b.z));
  game.play(0.5);
  return game;
}
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const finish = (game, each = () => {}) => { while (game.character.action.name) { game.frame(); each(); } };

describe('soco e chute', () => {
  it.each([['soco', 'punch', 'middle_01_L', 0.9, 0.5], ['chute', 'kick', 'toe_R', 1.4, 0.65]])(
    '%s: vai para a frente, sem salto, e o corpo volta a ficar de pé', (name, want, bone, reach, seconds) => {
      const game = along();
      const from = game.player.feet;
      const ahead = new THREE.Vector3(Math.sin(game.player.facing), 0, Math.cos(game.player.facing));
      game.frame({ [want]: true });
      expect(game.character.action.name).toBe(name);
      let far = new THREE.Vector3();
      let step = 0;
      let frames = 0;
      let before = game.at(bone);
      finish(game, () => {
        const at = game.at(bone);
        step = Math.max(step, at.distanceTo(before));
        before = at;
        frames += 1;
        const out = at.clone().sub(from);
        if (out.dot(ahead) > far.dot(ahead)) far = out;
      });
      expect(far.dot(ahead)).toBeGreaterThan(reach);
      expect(Math.abs(far.x * ahead.z - far.z * ahead.x)).toBeLessThan(0.45); // para a frente, não para o lado
      expect(far.y).toBeGreaterThan(0.6);
      expect(step).toBeLessThan(0.4); // m por quadro: rápido (até ~24 m/s), sem teleporte
      expect(frames / 60).toBeLessThan(seconds);
      game.play(0.5);
      expect(game.at('head').y - game.player.feet.y).toBeGreaterThan(1.65);
    });

  it('não anda nem pula no meio do golpe, e um segundo botão espera o primeiro acertar', () => {
    const game = along();
    game.frame({ punch: true });
    for (let i = 0; i < 12; i++) {
      game.frame({ kick: true }, { move: { x: 0, z: 1, mag: 1 }, jump: true });
      expect(game.character.action.name).toBe('soco');
    }
    expect(game.player.onFloor).toBe(true);
    expect(game.player.speed).toBeLessThan(0.3);
  });

  it('no ar não começa golpe', () => {
    const game = along();
    game.frame({}, { jump: true });
    game.play(0.1);
    game.frame({ punch: true });
    expect(game.character.action.name).toBeNull();
  });

  it.each([['punch', 'middle_01_L'], ['kick', 'toe_R']])('%s contra a parede: volta sem atravessar', (want, bone) => {
    for (const side of [1, -1]) {
      const game = along();
      const wall = { x: Math.cos(game.player.facing) * side, z: -Math.sin(game.player.facing) * side };
      game.play(2, { move: { ...wall, mag: 1 } });
      game.play(0.3);
      const from = game.player.feet;
      const ray = new THREE.Ray(new THREE.Vector3(from.x, from.y + 1.2, from.z), new THREE.Vector3(wall.x, 0, wall.z));
      const gap = octree.rayIntersect(ray).distance;
      game.frame({ [want]: true });
      let deep = 0;
      finish(game, () => {
        const at = game.at(bone);
        deep = Math.max(deep, (at.x - from.x) * wall.x + (at.z - from.z) * wall.z);
      });
      expect(deep).toBeLessThan(gap + 0.12);
    }
  });

  it('chute acerta a bola no chão', () => {
    const game = along();
    const ball = game.items.all[0];
    const { feet, facing } = game.player;
    ball.mesh.position.set(feet.x + Math.sin(facing) * 0.8, feet.y + 0.1, feet.z + Math.cos(facing) * 0.8);
    const from = ball.mesh.position.clone();
    game.frame({ kick: true });
    finish(game);
    expect(flat(ball.mesh.position, from)).toBeGreaterThan(1);
  });
});

describe('pés durante os golpes', () => {
  /** Altura (m) da sola de um lado em relação ao piso que está embaixo dela. */
  const sole = ({ character }, tag) => {
    character.root.updateMatrixWorld(true);
    return Math.min(...character.sole.filter((s) => s.tag === tag).map(({ node, point }) => {
      const p = node.localToWorld(point.clone());
      return p.y - groundAt(p.x, p.z);
    }));
  };

  it.each([[0, 0.35], [0, 1], [1, 0.6], [2, 1]])('chute no item %i a %f m: o pé chega nele antes de ele sair', (n, front) => {
    const game = along();
    const item = game.items.all[n];
    game.play(1);
    const { feet } = game.player;
    game.player.collider.translate(new THREE.Vector3(item.home.x + front - feet.x, item.home.y + 0.1 - feet.y, item.home.z - feet.z));
    game.player.facing = -Math.PI / 2;
    game.play(0.4);
    game.player.facing = -Math.PI / 2;
    game.frame({ kick: true });
    let nearest = Infinity;
    finish(game, () => {
      if (!game.interaction.kicked) nearest = Math.min(nearest, game.at('toe_R').distanceTo(item.mesh.position));
      expect(sole(game, 'L')).toBeGreaterThan(-0.02); // pé de apoio não afunda
    });
    expect(game.interaction.kicked).toBe(true);
    expect(nearest).toBeLessThan(item.r + 0.16); // um quadro antes do toque
    expect(item.mesh.position.x).toBeLessThan(item.home.x - 0.4);
  });

  it.each([-20, -6, 1])('soco na ladeira do beco (x=%f): nenhum pé afunda nem flutua', (x) => {
    const game = along();
    const i = ALLEY.findIndex((a, k) => ALLEY[k + 1] && a.x <= x && ALLEY[k + 1].x > x);
    const [a, b] = [ALLEY[i], ALLEY[i + 1]];
    const z = a.z + ((b.z - a.z) * (x - a.x)) / (b.x - a.x);
    const { feet } = game.player;
    game.player.collider.translate(new THREE.Vector3(x - feet.x, groundAt(x, z) + 0.1 - feet.y, z - feet.z));
    game.play(0.6);
    game.frame({ punch: true });
    finish(game, () => {
      for (const tag of ['L', 'R']) {
        expect(sole(game, tag)).toBeGreaterThan(-0.025);
        expect(sole(game, tag)).toBeLessThan(0.085); // no passo do soco o pé sai 7 cm do piso visível, 1,2 cm acima de groundAt
      }
    });
  });
});

describe('itens', () => {
  it('ficam parados no lugar, no chão, dentro do beco', () => {
    const game = along();
    const homes = game.items.all.map((item) => item.home.clone());
    for (let i = 0; i < 300; i++) game.items.step(1 / 60);
    game.items.all.forEach((item, i) => {
      expect(flat(item.mesh.position, homes[i]), item.id).toBeLessThan(0.05);
      expect(Math.abs(item.mesh.position.y - homes[i].y), item.id).toBeLessThan(0.08);
      expect(item.resting, item.id).toBe(true);
    });
  });

  it.each([[0, 0], [0, 2], [1, 4], [2, 1], [1, 3], [2, 5]])('pega o item %i vindo do lado %i: anda, abaixa, a mão chega nele e ele vai junto', (n, turn) => {
    const game = along();
    const item = game.items.all[n];
    const side = (turn / 6) * Math.PI * 2;
    const spot = item.mesh.position;
    // 1 m do item, ou menos se a parede estiver no caminho
    game.player.collider.translate(new THREE.Vector3(spot.x - game.player.feet.x, 0.3, spot.z - game.player.feet.z));
    game.player.collide();
    game.play(0.6, { move: { x: Math.sin(side), z: Math.cos(side), mag: 1 } });
    game.play(0.4);
    expect(game.interaction.offer).toBe(item);
    game.frame({ grab: true });
    let frames = 0;
    while (!game.interaction.held && frames < 240) { game.frame(); frames += 1; }
    expect(game.interaction.held).toBe(item);
    expect(game.interaction.from.distanceTo(game.character.palm(item).position)).toBeLessThan(0.16);
    finish(game);
    game.play(1.5, { move: { x: -1, z: 0.1, mag: 1 } });
    expect(item.mesh.position.distanceTo(game.at('hand_R'))).toBeLessThan(0.25);
    game.frame({ grab: true });
    expect(game.interaction.held).toBeNull();
    game.play(1.5);
    expect(Math.abs(item.mesh.position.y - game.player.feet.y)).toBeLessThan(0.5); // caiu no chão
  });

  it('longe de tudo, pegar não faz nada; mexer no direcional desiste de ir buscar', () => {
    const game = along();
    game.frame({ grab: true });
    expect(game.interaction.target).toBeNull();
    const ball = game.items.all[0];
    game.player.collider.translate(new THREE.Vector3(ball.home.x + 1.4 - game.player.feet.x, 0.2, 0));
    game.play(0.3);
    game.frame({ grab: true });
    expect(game.interaction.target).toBe(ball);
    game.play(0.5, { move: { x: 1, z: 0, mag: 1 } });
    expect(game.interaction.target).toBeNull();
    expect(game.character.action.name).toBeNull();
  });

  it('voltar ao início devolve os itens e solta a mão', () => {
    const game = along();
    game.interaction.held = game.items.all[1];
    game.items.all[1].held = true;
    game.items.all[0].mesh.position.set(9, 9, 9);
    game.interaction.reset();
    expect(game.interaction.held).toBeNull();
    for (const item of game.items.all) expect(item.mesh.position.distanceTo(item.home)).toBe(0);
  });

  it('os golpes existem no GLB com o trecho de impacto dentro do clipe', () => {
    const { clips } = along().character.action;
    for (const [name, { hit, grab, chain, from = 0, to }] of Object.entries(ACTIONS)) {
      const last = Math.round(clips[name].duration * 24);
      expect(Math.max(from, to ?? 0), name).toBeLessThanOrEqual(last);
      expect(Math.abs((to ?? last) - from), name).toBeGreaterThanOrEqual(Math.max(hit?.[1] ?? 0, grab ?? 0, chain ?? 0));
    }
  });
});
