/** Conferência em dev: joga sozinho quadro a quadro, sem depender da taxa da janela. `await import('/models/robos/drive.js')` */
import * as arena from '../../src/combat/arena.js';

const b = window.__beco;
let clock = performance.now(), n = 0;
let queue = [];
performance.now = () => clock;
window.requestAnimationFrame = (cb) => queue.push(cb);
const draw = b.renderer.render.bind(b.renderer);
export const cost = [];

/** Um passo do jogador automático pelas entradas reais. */
function bot() {
  const f = b.player.feet, c = b.combat, { keys, actions } = b.input;
  const foe = c.alive.sort((p, q) => p.pos.distanceTo(f) - q.pos.distanceTo(f))[0];
  const to = foe ? foe.pos : arena.onAvenue(f.x, f.z) ? arena.alleyPoint(8) : arena.alleyPoint(arena.progress(f) + 4);
  const d = Math.hypot(to.x - f.x, to.z - f.z);
  const p = d > 3 ? arena.waypoint(f, to) : to;
  const turn = Math.atan2(-(p.x - f.x), -(p.z - f.z)) - b.rig.yaw;
  b.rig.yaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * 0.08;
  keys.clear();
  if (!foe || d >= 1.3) { keys.add('KeyW'); if (d > 3) keys.add('ShiftLeft'); } else if (foe.open) actions[n++ % 3 ? 'punch' : 'kick'] = true;
}

/** Avança até `until()` ou `frames` quadros; só desenha o último. */
export async function run(frames, until = () => false, { play = true, god = true } = {}) {
  while (!queue.length) await new Promise((r) => { setTimeout(r, 50); });
  let i = 0;
  b.renderer.render = () => {};
  for (; i < frames && !until(b.combat); i++) {
    if (play && !b.isPaused()) bot();
    if (god) b.combat.hp = Math.max(b.combat.hp, 60);
    clock += 1000 / 60;
    const t = Date.now();
    const due = queue;
    queue = [];
    for (const cb of due) cb(clock);
    cost.push(Date.now() - t);
  }
  b.renderer.render = draw;
  draw(b.scene, b.rig.camera);
  const { combat: c } = b;
  return JSON.stringify({ i, zone: c.zone, group: c.group, hp: c.hp, score: c.score, combo: c.combo, state: c.state, calls: b.renderer.info.render.calls,
    ms: +(cost.reduce((x, y) => x + y, 0) / cost.length).toFixed(2), worst: Math.max(...cost), foes: c.enemies.map((e) => `${e.id}:${e.state}:${e.pos.distanceTo(b.player.feet).toFixed(1)}`) });
}
