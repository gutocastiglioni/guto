/**
 * Planta real do Beco São Geraldo (Serra/ES), em metros: traçado pelos panoramas do Street View e conferido
 * no satélite e no mapa do Google. Os lotes e fachadas ficam em `lots.js`.
 *
 * Sistema do mundo = x = leste (+), z = sul (+), y = altura. Sem rotação.
 * Origem (0, 0) = ponto da câmera do link original (coordenadas em data/coordenadas.md, só local).
 *
 * O beco sai da Av. Cel. Manoel Nunes logo ao sul do Tai Bar e segue quase reto, para lés-nordeste, até um
 * fundo sem saída em x ≈ 17, descendo ~4,5 m da avenida ao fundo.
 */
import { LOTS, EXTRA_BUILDINGS, TREES } from './lots.js';

export { TREES };

export const FLOOR_H = 2.9;

/** Câmera do link: no beco, olhando para oeste (rumo 262°). */
export const SPAWN = { x: 0, z: 0.2, heading: 262 };

/** Onde o jogo começa: na avenida, com o Tai Bar à esquerda e a boca do beco em frente ("para frente" entra nele). */
export const START = { x: -77.5, z: 13.67, heading: 70 };

/** Linha central do beco (oeste → leste) com meia-largura livre em cada ponto. */
export const ALLEY = [
  { x: -75.0, z: 13.8, hw: 2.0 }, // boca, já na calçada da avenida
  { x: -62.0, z: 10.4, hw: 1.25 },
  { x: -52.0, z: 7.4, hw: 1.25 },
  { x: -46.0, z: 5.4, hw: 1.25 },
  { x: -37.0, z: 3.6, hw: 1.25 },
  { x: -27.0, z: 2.5, hw: 1.25 },
  { x: -19.0, z: 2.0, hw: 1.25 },
  { x: -9.0, z: 1.45, hw: 1.25 },
  { x: 0.0, z: 0.2, hw: 1.25 },
  { x: 9.0, z: -1.0, hw: 1.2 },
  { x: 16.0, z: -2.0, hw: 1.15 }, // fundo: parede da casa branca em x = 17,3
];

/** x da parede que fecha o fundo do beco. */
export const ALLEY_END_X = 17.3;

/**
 * Avenida: alinhamento dos lotes (lado do beco) passa por `p` na direção `dir` (sul-sudeste).
 * Calçadas de 2 m e pista de 7,5 m para oeste do alinhamento.
 */
export const AVENUE = { p: [-77.6, 2.7], dir: [0.419, 0.908], sidewalk: 2.0, road: 7.5, half: 48 };

/** Queda total do piso da avenida até o fundo do beco (m) e comprimento em x em que ela acontece. */
const DROP = 4.5;
const DROP_LEN = 96;

/**
 * x do alinhamento dos lotes na linha z.
 * @param {number} z
 * @returns {number}
 */
export function propertyLineX(z) {
  return AVENUE.p[0] + ((z - AVENUE.p[1]) * AVENUE.dir[0]) / AVENUE.dir[1];
}

/**
 * Altura do chão: avenida plana (0) e queda contínua rumo ao leste dentro da quadra.
 * @param {number} x
 * @param {number} z
 * @returns {number} altura (m)
 */
export function groundAt(x, z) {
  const e = x - propertyLineX(z);
  return e <= 0 ? 0 : -DROP * Math.min(1, e / DROP_LEN);
}

/**
 * Ponto mais próximo da linha central do beco.
 * @param {number} x
 * @param {number} z
 * @returns {{dist:number, hw:number, s:number, side:number, seg:number, t:number}}
 *   dist = distância à linha; hw = meia-largura ali; s = distância ao longo do beco desde a boca;
 *   side = -1 lado norte/esquerdo, +1 lado sul/direito (olhando para leste)
 */
export function alleyQuery(x, z) {
  let best = { dist: Infinity, hw: 1, s: 0, side: 1, seg: 0, t: 0 };
  let acc = 0;
  for (let i = 0; i + 1 < ALLEY.length; i++) {
    const a = ALLEY[i], b = ALLEY[i + 1];
    const dx = b.x - a.x, dz = b.z - a.z;
    const L2 = dx * dx + dz * dz;
    const L = Math.sqrt(L2);
    const t = Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / L2));
    const px = a.x + dx * t, pz = a.z + dz * t;
    const d = Math.hypot(x - px, z - pz);
    if (d < best.dist) {
      const cross = dx * (z - a.z) - dz * (x - a.x);
      best = { dist: d, hw: a.hw + (b.hw - a.hw) * t, s: acc + L * t, side: cross >= 0 ? 1 : -1, seg: i, t };
    }
    acc += L;
  }
  return best;
}

/** Comprimento total do beco pela linha central (m). */
export const ALLEY_LENGTH = ALLEY.slice(1).reduce((s, p, i) => s + Math.hypot(p.x - ALLEY[i].x, p.z - ALLEY[i].z), 0);

/**
 * Confere se um ponto está no corredor livre do beco.
 * @param {number} x
 * @param {number} z
 * @param {number} [margin] folga extra (m)
 * @returns {boolean}
 */
export function inAlley(x, z, margin = 0) {
  const q = alleyQuery(x, z);
  return q.dist < q.hw + margin;
}

// Cores das fachadas vistas no Street View.
export const COLORS = {
  white: '#e8e6e0', offwhite: '#dedbd2', cream: '#e2d6ba', beige: '#d3bc98', pink: '#d8b6a2',
  grayblue: '#a7b3b8', lightgray: '#c6c4be', gray: '#a9a7a1', bluewhite: '#cdd6da', sand: '#cbb89a',
  salmon: '#d8a48c', ochre: '#c08f52', palegreen: '#c3d3b8', pinkcream: '#e0c6ae', cement: '#aeaba3', yellow: '#dccb84',
};

/** Recuo da fachada em relação à borda livre do beco (m): grades e portões ficam fora do corredor. */
export const FACE_GAP = 0.1;

/**
 * z da borda do beco (mais `off` metros para fora) num x qualquer; nas pontas prolonga o último trecho.
 * @param {number} x
 * @param {number} side -1 norte, +1 sul
 * @param {number} off folga além da meia-largura
 * @returns {number}
 */
export function edgeZ(x, side, off = 0) {
  let i = 0;
  while (i + 2 < ALLEY.length && x > ALLEY[i + 1].x) i++;
  const a = ALLEY[i], b = ALLEY[i + 1];
  const t = (x - a.x) / (b.x - a.x);
  const k = Math.min(1, Math.max(0, t));
  // folga vertical em cada vértice (a maior dos dois trechos): a linha fica contínua nas dobras
  const za = side * (a.hw + off) * stretch(i), zb = side * (b.hw + off) * stretch(i + 1);
  return a.z + (b.z - a.z) * t + za + (zb - za) * k;
}

/** Quanto a folga medida na perpendicular cresce ao ser aplicada em z, no vértice i da linha central. */
function stretch(i) {
  const h = (p, q) => (p && q ? Math.hypot(1, (q.z - p.z) / (q.x - p.x)) : 1);
  return Math.max(h(ALLEY[i - 1], ALLEY[i]), h(ALLEY[i], ALLEY[i + 1]));
}

/**
 * Recuo da frente de um lote num x (varia de `set` a `set1` quando a casa é enviesada em relação ao beco).
 * @param {{x0:number, x1:number, set?:number, set1?:number}} lot
 * @param {number} x
 * @returns {number} metros
 */
export function setAt(lot, x) {
  const s = lot.set || 0;
  if (lot.set1 === undefined) return s;
  return s + (lot.set1 - s) * Math.min(1, Math.max(0, (x - lot.x0) / (lot.x1 - lot.x0)));
}

/**
 * Linha da frente de um lote, de x0 a x1, acompanhando as dobras do beco.
 * @param {{side:number, x0:number, x1:number, set?:number}} lot
 * @returns {number[][]} pontos [x, z] de oeste para leste
 */
export function frontLine(lot) {
  const bends = ALLEY.map((p) => p.x).filter((x) => x > lot.x0 + 0.05 && x < lot.x1 - 0.05);
  return [lot.x0, ...bends, lot.x1].map((x) => [x, edgeZ(x, lot.side, FACE_GAP + setAt(lot, x))]);
}

/** Planta de um lote: a frente mais os fundos (dados ou a `depth` metros). */
function lotPoly(lot, front) {
  const back = lot.back || [...front].reverse().map(([x, z]) => [x, z + lot.side * lot.depth]);
  return [...front, ...back];
}

const withColor = (b) => ({ ...b, wallName: b.wall, wall: COLORS[b.wall] });

/**
 * Casas e sobrados reais. poly = cantos da planta (x, z); floors = pavimentos; front = frente voltada ao beco;
 * roof: 'laje' (com platibanda), 'hip' (4 águas de barro), 'gable' (2 águas) ou 'fibro' (1 água).
 */
export const BUILDINGS = [
  ...LOTS.filter((l) => l.h === undefined).map((l) => {
    const front = frontLine(l);
    return withColor({ ...l, front, poly: lotPoly(l, front) });
  }),
  ...EXTRA_BUILDINGS.map(withColor),
];

/** Muros da frente do beco (lotes com altura `h`). */
export const FRONT_WALLS = LOTS.filter((l) => l.h !== undefined).map((l) => withColor({ ...l, front: frontLine(l) }));

/** Os mesmos muros trecho a trecho (a → b). */
export const WALLS = FRONT_WALLS.flatMap((w) => w.front.slice(1).map((b, i) => ({ id: w.id, a: w.front[i], b, h: w.h })));

/**
 * Ponto dentro de polígono (par-ímpar).
 * @param {number} x
 * @param {number} z
 * @param {number[][]} poly
 * @returns {boolean}
 */
export function pointInPoly(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/**
 * Confere se um polígono (casa) invade o corredor livre do beco, amostrando suas bordas e o interior.
 * @param {number[][]} poly
 * @returns {boolean}
 */
export function polyIntrudesAlley(poly) {
  for (let i = 0; i < poly.length; i++) {
    const [ax, az] = poly[i], [bx, bz] = poly[(i + 1) % poly.length];
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.1);
    for (let k = 0; k <= n; k++) {
      if (inAlley(ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n, -0.01)) return true;
    }
  }
  return ALLEY.some((p) => pointInPoly(p.x, p.z, poly));
}
