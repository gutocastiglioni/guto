/** Onde se luta: altura do piso, caminho entre a avenida e o beco e as ondas de inimigos. */
import { ALLEY, ALLEY_LENGTH, AVENUE, alleyQuery, groundAt, inAlley } from '../world/layout.js';
import { avenuePoint, toAvenue } from '../world/scenery.js';

const [ROAD0, ROAD1] = [AVENUE.sidewalk, AVENUE.sidewalk + AVENUE.road];
const MOUTH_S = 5; // logo para dentro da boca do beco, em metros pela linha central
const DOOR_S = 1; // ainda na calçada, de frente para a boca

/** Está na avenida (fora da quadra)? */
export const onAvenue = (x, z) => toAvenue(x, z).e < 0.3;

/** Altura do piso visível. */
export function floorAt(x, z) {
  const { e } = toAvenue(x, z);
  if (e < -ROAD0 && e > -ROAD1) return -0.12;
  return e <= 0 ? 0.004 : groundAt(x, z) + 0.012;
}

/** Um corpo pode estar aqui? */
export function walkable(x, z) {
  const { s, e } = toAvenue(x, z);
  if (e <= 0.3) return Math.abs(s) < AVENUE.half - 0.2 && e > -(ROAD1 + AVENUE.sidewalk) + 0.1;
  return inAlley(x, z, 0.1);
}

/** Há parede ou poste a menos de `r` metros? Evita consultar a colisão no meio do beco e da pista. */
export function nearWall(x, z, r) {
  const { e } = toAvenue(x, z);
  return e < -ROAD0 && e > -ROAD1 ? false : e <= 0.3 || !inAlley(x, z, -r);
}

/** Ponto da linha central a `s` metros da boca. */
export function alleyPoint(s) {
  let left = Math.min(ALLEY_LENGTH, Math.max(0, s));
  for (let i = 0; i + 1 < ALLEY.length; i++) {
    const a = ALLEY[i], b = ALLEY[i + 1];
    const L = Math.hypot(b.x - a.x, b.z - a.z);
    if (left <= L || i + 2 === ALLEY.length) return { x: a.x + ((b.x - a.x) * left) / L, z: a.z + ((b.z - a.z) * left) / L };
    left -= L;
  }
  return ALLEY[0];
}

/** Para onde ir agora a fim de chegar a `to` sem atravessar as casas da esquina nem raspar nas dobras. */
export function waypoint(from, to) {
  const out = onAvenue(from.x, from.z), wantsOut = onAvenue(to.x, to.z);
  if (out && wantsOut) return to;
  const s = alleyQuery(from.x, from.z).s;
  const goal = alleyQuery(to.x, to.z).s;
  if (out) {
    const door = alleyPoint(DOOR_S);
    return Math.hypot(door.x - from.x, door.z - from.z) > 1.1 && s < DOOR_S + 0.4 ? door : alleyPoint(MOUTH_S);
  }
  if (wantsOut) return s > MOUTH_S ? alleyPoint(s - 2) : alleyPoint(DOOR_S);
  return Math.abs(goal - s) > 3 ? alleyPoint(s + Math.sign(goal - s) * 2) : to;
}

/**
 * Ondas, na ordem. `from` = até onde o jogador precisa chegar no beco (m desde a boca; 0 = já na avenida);
 * cada grupo entra quando o anterior acaba; um inimigo é [id, metros à frente (+) ou atrás (-) do jogador].
 */
export const ZONES = [
  { title: 'Avenida', from: 0, groups: [[['gepeto', 6], ['lhama', -6]], [['claudio', 6], ['copiloto', 5], ['lhama', -5]]] },
  { title: 'Entrada do beco', from: 14, groups: [[['gemeo', 7], ['gemeo', 9]], [['qwencao', 8], ['mistralha', 6]]] },
  { title: 'Meio do beco', from: 36, groups: [[['deepsico', 7], ['lhama', 9]], [['perplexo', 6], ['claudio', 8], ['qwencao', -7]]] },
  { title: 'Descida', from: 56, groups: [[['grokao', 7], ['copiloto', 6]], [['gemeo', 6], ['deepsico', 8], ['mistralha', -6]]] },
  { title: 'Fim do beco', from: 74, groups: [[['chefao', 8]]], helpers: [['copiloto', 5], ['qwencao', -6]] },
];

/** Lugar de entrada de um inimigo a `ahead` metros do jogador, sempre dentro da área de luta. */
export function entrance(player, ahead, index = 0) {
  if (onAvenue(player.x, player.z)) {
    const { s } = toAvenue(player.x, player.z);
    const room = AVENUE.half - 3;
    const along = Math.abs(s + ahead) > room ? s - ahead : s + ahead;
    const [x, z] = avenuePoint(along, -3 - 1.6 * (index % 3));
    return { x, z };
  }
  const { s } = alleyQuery(player.x, player.z);
  const inside = s + ahead > 2 && s + ahead < ALLEY_LENGTH - 0.8 ? s + ahead : s - ahead;
  return alleyPoint(Math.min(ALLEY_LENGTH - 0.8, Math.max(2, inside)));
}

/** Quanto do beco o jogador já andou (m desde a boca; 0 na avenida). */
export const progress = (p) => (onAvenue(p.x, p.z) ? 0 : alleyQuery(p.x, p.z).s);
