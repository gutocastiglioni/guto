import * as THREE from 'three';
import { BUILDINGS, FRONT_WALLS, FLOOR_H, groundAt, alleyQuery, propertyLineX } from './layout.js';
import {
  normalizePoly, outwardNormal, offsetPoly, quadWall, prismWalls, capGeometry, trianglesGeometry, quadAxes,
} from './polygon.js';
import { rng } from './textures.js';
import { lotFrame, sideFrame, buildItems, panel } from './facades.js';
import { AVENUE_FRONTS } from './avenueFronts.js';

const BURY = 1.2;
const PARAPET = 0.6;

const T = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);

/**
 * Constrói as casas reais e os muros do beco no Batcher (coordenadas do mundo: x = leste, z = sul).
 * @param {import('./geometry.js').Batcher} B
 * @returns {{anchors: {x:number,y:number,z:number}[]}} pontos nas fachadas para os fios
 */
export function buildHouses(B) {
  const r = rng(2024);
  const anchors = [];
  for (const b of BUILDINGS) house(B, b, r, anchors);
  for (const w of FRONT_WALLS) wall(B, w, r);
  return { anchors };
}

/**
 * Centro médio dos cantos da planta.
 * @param {number[][]} poly
 * @returns {number[]} [x, z]
 */
function centroid(poly) {
  const n = poly.length;
  return [poly.reduce((s, p) => s + p[0], 0) / n, poly.reduce((s, p) => s + p[1], 0) / n];
}

/** Uma casa: paredes (enterradas no terreno em declive), frisos de laje, telhado e fachadas. */
function house(B, b, r, anchors) {
  const poly = normalizePoly(b.poly);
  const [cx, cz] = centroid(poly);
  const g = groundAt(cx, cz);
  const low = Math.min(...poly.map(([x, z]) => groundAt(x, z))) - BURY;
  const top = g + b.floors * FLOOR_H + 0.2;
  const quad = poly.length === 4;
  const roof = quad ? b.roof : 'laje';
  const paint = `paint:${b.wall}`;
  const ctx = { b, poly, g, top, paint, r };

  const wallTop = roof === 'laje' ? top + PARAPET : top;
  for (const geo of prismWalls(poly, low, wallTop)) B.add(paint, geo);
  for (const geo of prismWalls(poly, low, top + 1.5)) B.colliderGeometry(geo);

  // frisos de laje em cada pavimento
  const band = offsetPoly(poly, 0.06);
  for (let f = 1; f <= b.floors; f++) {
    const y = g + f * FLOOR_H;
    for (const geo of prismWalls(band, y - 0.16, y)) B.add('slab', geo);
    B.add('slab', capGeometry(band, y - 0.16, 3, poly, true));
    B.add('slab', capGeometry(band, y, 3, poly));
  }

  if (roof === 'hip') hipRoof(B, ctx);
  else if (roof === 'gable') gableRoof(B, ctx);
  else if (roof === 'fibro') monoRoof(B, ctx);
  else lajeRoof(B, ctx);

  if (b.front) lotFacade(B, ctx, anchors);
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], c = poly[(i + 1) % poly.length];
    const lateral = sideItems(b, a, c);
    if (lateral) {
      buildItems(B, sideFrame(lateral.corner, lateral.end, outwardNormal(a, c), g), lateral.items, { wall: b.wallName, top, r });
      continue;
    }
    const kind = faceKind(a, c);
    if (kind === 'avenue' && b.avenue) AVENUE_FRONTS[b.avenue](B, ctx, faceFrame(B, a, c));
    else if (kind && !(kind === 'alley' && b.blank) && !(b.front && onFront(b.front, a, c))) plainWindows(B, ctx, a, c);
  }
}

/** A aresta a→c faz parte da frente do lote? */
function onFront(front, a, c) {
  const has = (p) => front.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-6);
  return has(a) && has(c);
}

/** Peças próprias da parede lateral a→c (`east`/`west` do lote), com o canto da frente e o dos fundos; null se não há. */
function sideItems(b, a, c) {
  if (!b.front || onFront(b.front, a, c)) return null;
  const is = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-6;
  for (const [items, corner] of [[b.west, b.front[0]], [b.east, b.front[b.front.length - 1]]]) {
    if (items && (is(a, corner) || is(c, corner))) return { items, corner, end: is(a, corner) ? c : a };
  }
  return null;
}

/** Peças da frente de um lote, manchas e pontos de fio. */
function lotFacade(B, { b, g, top, r }, anchors) {
  const F = lotFrame(b, g);
  buildItems(B, F, b.items, { wall: b.wallName, top, r });
  const tiled = b.items.some((it) => it.k === 'clad' && it.h > 2.5);
  if (!tiled) {
    panel(B, F, 'grime:base', b.x0, b.x1, -0.05, 0.75, 0.026, { fit: true });
    panel(B, F, 'grime:drip', b.x0, b.x1, top - g + (b.roof === 'laje' ? PARAPET : 0) - 1.15, 1.15, 0.026, { fit: true });
  }
  for (const x of [b.x0 + 0.5, b.x1 - 0.5]) {
    const f = F.at(x), extra = r() * 0.4;
    // telha de barro: o fio prende na ponta do beiral; beiral no térreo: prende acima dele
    const hip = b.roof === 'hip', eave = b.items.some((it) => it.k === 'eave');
    const out = hip ? 0.5 : 0;
    const y = hip ? top - 0.05 : eave ? g + 3.4 : g + Math.min(b.floors, 2) * FLOOR_H - 0.3 + extra;
    anchors.push({ id: b.id, x: x + f.nx * out, z: f.z + f.nz * out, y });
  }
}

/** Sistema da parede a→c com t medido a partir da ponta norte. */
function faceFrame(B, a, c) {
  const [s, e] = a[1] <= c[1] ? [a, c] : [c, a];
  const L = Math.hypot(e[0] - s[0], e[1] - s[1]);
  const ux = (e[0] - s[0]) / L, uz = (e[1] - s[1]) / L;
  const [nx, nz] = outwardNormal(a, c);
  const rotY = Math.atan2(-uz, ux);
  const P = (t, off) => [s[0] + ux * t + nx * off, s[1] + uz * t + nz * off];
  const put = (key, w, h, d, t, y, off, tile = 2) => {
    const [x, z] = P(t, off);
    B.box(key, w, h, d, x, y, z, { rotY, tile });
  };
  const ground = (t) => { const [x, z] = P(t, 0); return groundAt(x, z); };
  return { put, ground, P, L, rotY, face: Math.atan2(nx, nz) };
}

/** Janelas de alumínio nos lados e fundos das casas. */
function plainWindows(B, { b, g, r }, a, c) {
  const el = faceFrame(B, a, c);
  const n = Math.floor(el.L / 3);
  for (let f = 0; f < b.floors; f++) {
    for (let i = 0; i < n; i++) {
      if (r() < 0.45) continue;
      const t = (el.L / n) * (i + 0.5);
      const y = (f === 0 ? el.ground(t) : g + f * FLOOR_H) + 1.55;
      el.put('glass', 1.0, 0.95, 0.04, t, y, 0.01);
      el.put('alu', 1.1, 0.05, 0.07, t, y + 0.5, 0.035);
      el.put('slab', 1.2, 0.05, 0.12, t, y - 0.5, 0.06);
      el.put('alu', 0.04, 0.95, 0.05, t, y, 0.03);
    }
  }
}

/**
 * Para onde a parede olha: 'alley' (beco), 'avenue' (avenida), 'back' (fundos) ou null (curta demais).
 * @param {number[]} a canto inicial
 * @param {number[]} c canto final
 * @returns {string|null}
 */
function faceKind(a, c) {
  const L = Math.hypot(c[0] - a[0], c[1] - a[1]);
  if (L < 1.6) return null;
  const [nx, nz] = outwardNormal(a, c);
  const mx = (a[0] + c[0]) / 2, mz = (a[1] + c[1]) / 2;
  if (Math.abs(mx - propertyLineX(mz)) < 1.2 && nx < -0.6) return 'avenue';
  const out = alleyQuery(mx + nx * 0.6, mz + nz * 0.6);
  const inn = alleyQuery(mx - nx * 0.6, mz - nz * 0.6);
  if (out.dist < out.hw + 1.6 && out.dist < inn.dist - 0.4) return 'alley';
  return 'back';
}

/** Laje plana com platibanda (lado interno e capa), caixas d'água e entulho de laje. */
function lajeRoof(B, { b, poly, top, paint, r }) {
  const inner = offsetPoly(poly, -0.13);
  const color = b.parapet ? `paint:${b.parapet}` : paint;
  B.add(b.dark ? 'drain' : 'slab', capGeometry(inner, top + 0.02));
  for (const geo of prismWalls(inner, top, top + PARAPET, 2, true)) B.add(color, geo);
  B.add('slab', capGeometry(poly, top + PARAPET, 3, inner));
  tanks(B, b, top, r);
  if (b.clutter) {
    const [cx, cz] = centroid(poly);
    for (let k = 0; k < 5; k++) {
      const s = 0.4 + r() * 0.8;
      B.box(r() < 0.5 ? 'brick' : 'slab', s, s * 0.6, s, cx + (r() - 0.5) * 4, top + s * 0.3, cz + (r() - 0.5) * 6, { tile: 1 });
    }
  }
  if (b.dish) {
    const [cx, cz] = centroid(poly);
    const m = new THREE.Matrix4().makeRotationX(-1.0).setPosition(cx - 2, top + 1.2, cz);
    B.add('frame', new THREE.CylinderGeometry(0.45, 0.3, 0.06, 16), m);
    B.box('iron', 0.05, 1.0, 0.05, cx - 2, top + 0.5, cz + 0.1);
  }
}

/** Caixas d'água azuis (as que aparecem na imagem de cima). */
function tanks(B, b, y, r) {
  for (const [x, z] of b.tanks || []) {
    const s = 0.9 + r() * 0.2;
    B.box('slab', 1.6, 0.3, 1.6, x, y + 0.15, z);
    B.add('tank', new THREE.CylinderGeometry(0.72 * s, 0.56 * s, 0.8, 20), T(x, y + 0.7, z));
    B.add('tank', new THREE.CylinderGeometry(0.76 * s, 0.76 * s, 0.07, 20), T(x, y + 1.13, z));
  }
}

/** Telhado de 4 águas de telha de barro com beiral (Tai Bar). */
function hipRoof(B, { poly, top }) {
  const q = offsetPoly(poly, 0.45);
  const ax = quadAxes(q);
  const rise = ax.short * 0.5 * Math.tan(THREE.MathUtils.degToRad(24));
  const y0 = top - 0.12, y1 = y0 + rise;
  const [m0, m1] = ax.mids;
  const L = Math.hypot(m1[0] - m0[0], m1[1] - m0[1]);
  const k = Math.min(0.49, (ax.short / 2) / L);
  const r0 = [m0[0] + (m1[0] - m0[0]) * k, y1, m0[1] + (m1[1] - m0[1]) * k];
  const r1 = [m1[0] + (m0[0] - m1[0]) * k, y1, m1[1] + (m0[1] - m1[1]) * k];
  const i = ax.i;
  const C = (n) => [q[n % 4][0], y0, q[n % 4][1]];
  // arestas compridas: i→i+1 e i+2→i+3; curtas: i+1→i+2 (perto de m0) e i+3→i (perto de m1)
  const tris = [
    C(i), C(i + 1), r0, C(i), r0, r1,
    C(i + 2), C(i + 3), r1, C(i + 2), r1, r0,
    C(i + 1), C(i + 2), r0,
    C(i + 3), C(i), r1,
  ];
  B.add('clay', trianglesGeometry(tris, 2));
  B.add('slab', capGeometry(q, y0 - 0.02, 3, null, true));
}

/** Telhado de 2 águas de fibrocimento com cumeeira no eixo comprido e oitões nas pontas. */
function gableRoof(B, { poly, top, paint }) {
  const q = offsetPoly(poly, 0.3);
  const ax = quadAxes(q);
  const rise = ax.short * 0.16;
  const y0 = top - 0.05, y1 = y0 + rise;
  const [m0, m1] = ax.mids;
  const i = ax.i;
  const C = (n) => [q[n % 4][0], y0, q[n % 4][1]];
  const R0 = [m0[0], y1, m0[1]], R1 = [m1[0], y1, m1[1]];
  B.add('fibro', trianglesGeometry([C(i), C(i + 1), R0, C(i), R0, R1, C(i + 2), C(i + 3), R1, C(i + 2), R1, R0], 2));
  // oitões na parede real (arestas curtas i+1→i+2 e i+3→i)
  for (const [s, e] of [[i + 1, i + 2], [i + 3, i]]) {
    const a = poly[s % 4], c = poly[e % 4];
    const m = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2];
    B.add(paint, trianglesGeometryVertical(a, c, m, top, top + rise));
  }
}

/** Telhado de 1 água de fibrocimento caindo para o lado do beco, com parede alta e oitões. */
function monoRoof(B, { b, poly, top, paint, r }) {
  const q = offsetPoly(poly, 0.3);
  const ax = quadAxes(q);
  const rise = b.parapet ? 0.35 : Math.min(1.4, ax.short * 0.12);
  const i = ax.i;
  // lado baixo = aresta comprida mais perto do beco
  const d = (n) => alleyQuery((q[n % 4][0] + q[(n + 1) % 4][0]) / 2, (q[n % 4][1] + q[(n + 1) % 4][1]) / 2).dist;
  const lowEdge = d(i) <= d(i + 2) ? i : i + 2;
  const y = (n) => (n % 4 === lowEdge % 4 || n % 4 === (lowEdge + 1) % 4 ? top : top + rise);
  const C = (n) => [q[n % 4][0], y(n), q[n % 4][1]];
  const yOff = b.parapet ? 0.15 : 0;
  const tris = [C(0), C(1), C(2), C(0), C(2), C(3)].map((p) => [p[0], p[1] + yOff, p[2]]);
  B.add('fibro', trianglesGeometry(tris, 2));
  if (b.parapet) {
    const ring = offsetPoly(poly, 0.05);
    const ph = top + rise + 0.3;
    for (const geo of prismWalls(ring, top - 0.3, ph)) B.add(`paint:${b.parapet}`, geo);
    for (const geo of prismWalls(offsetPoly(poly, -0.1), top, ph, 2, true)) B.add(`paint:${b.parapet}`, geo);
    B.add('slab', capGeometry(ring, ph, 3, offsetPoly(poly, -0.1)));
  } else {
    // paredes sob o caimento: parede alta inteira e triângulos nas laterais
    const p = (n) => poly[n % 4];
    const hy = (n) => (y(n) === top ? top : top + rise);
    for (let n = 0; n < 4; n++) {
      const ya = hy(n), yb = hy(n + 1);
      if (ya === top && yb === top) continue;
      B.add(paint, quadWall(p(n), p(n + 1), top, top, ya, yb));
    }
  }
  tanks(B, b, top + rise, r);
}

/**
 * Triângulo vertical de oitão sobre a parede a→c, com ápice no ponto médio m.
 * @returns {THREE.BufferGeometry}
 */
function trianglesGeometryVertical(a, c, m, y0, y1) {
  const g = quadWall(a, c, y0, y0, y0, y0);
  const L = Math.hypot(c[0] - a[0], c[1] - a[1]);
  const pos = [a[0], y0, a[1], m[0], y1, m[1], c[0], y0, c[1]];
  const uv = [0, y0 / 2, L / 4, y1 / 2, L / 2, y0 / 2];
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

/** Acabamento de um muro: pintado, de bloco aparente ou de cerâmica em cestaria. */
const wallKey = (w) => w.finish || `paint:${w.wallName}`;

/** Muro da frente de um lote: trechos de 2 m no declive, capa, gradil opcional e portões. */
function wall(B, w, r) {
  const F = lotFrame(w, groundAt(w.x0, w.front[0][1]));
  const key = wallKey(w);
  const bury = 0.7;
  const first = w.front[0], last = w.front[w.front.length - 1];
  const line = [
    ...(w.turn0 ? [[[first[0], first[1] + w.side * w.turn0], [first[0], first[1] + w.side * 0.15]]] : []),
    ...w.front.slice(1).map((p, i) => [w.front[i], p]),
    ...(w.turn1 ? [[[last[0], last[1] + w.side * 0.15], [last[0], last[1] + w.side * w.turn1]]] : []),
  ];
  for (const [[ax, az], [bx, bz]] of line) {
    const L = Math.hypot(bx - ax, bz - az);
    const ux = (bx - ax) / L, uz = (bz - az) / L;
    const rotY = Math.atan2(-uz, ux);
    const n = Math.max(1, Math.ceil(L / 2));
    const seg = L / n;
    for (let k = 0; k < n; k++) {
      const t = seg * (k + 0.5);
      const x = ax + ux * t - uz * w.side * 0.075, z = az + uz * t + ux * w.side * 0.075; // meia espessura para dentro do lote
      const gy = groundAt(x, z);
      B.box(key, seg + 0.02, w.h + bury, 0.15, x, gy - bury + (w.h + bury) / 2, z, { rotY, tile: 1.2 });
      if (w.coping === 'clay') {
        const m = new THREE.Matrix4().makeRotationY(rotY).multiply(new THREE.Matrix4().makeRotationX(-w.side * 0.35));
        B.add('clay', new THREE.BoxGeometry(seg + 0.02, 0.07, 0.34), m.setPosition(x, gy + w.h + 0.06, z));
        for (let q = 0.11; q < seg; q += 0.22) {
          const cx = x + ux * (q - seg / 2), cz = z + uz * (q - seg / 2);
          const tile = new THREE.Matrix4().makeRotationY(rotY).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2 - w.side * 0.35));
          B.add('clay', new THREE.CylinderGeometry(0.055, 0.065, 0.36, 8), tile.setPosition(cx, gy + w.h + 0.1, cz));
        }
      } else if (w.coping !== 'none') {
        B.box('slab', seg + 0.04, 0.07, 0.2, x, gy + w.h + 0.035, z, { rotY });
      }
      if (w.railing) {
        for (let q = 0.07; q < seg; q += 0.14) {
          B.box('iron:#2f2a2c', 0.02, 0.8, 0.02, x + ux * (q - seg / 2), gy + w.h + 0.45, z + uz * (q - seg / 2), { rotY });
        }
        B.box('iron:#2f2a2c', seg, 0.03, 0.03, x, gy + w.h + 0.82, z, { rotY });
      }
      const h = w.h + (w.railing ? 0.9 : 0) + bury + 1.5;
      B.collider(seg, h, 0.15, new THREE.Matrix4().makeRotationY(rotY).setPosition(x, gy - bury + h / 2, z));
    }
  }
  panel(B, F, 'grime:base', w.x0, w.x1, -0.05, 0.6, 0.012, { fit: true });
  if (!w.finish || w.finish === 'block') panel(B, F, 'grime:drip', w.x0, w.x1, w.h - 0.7, 0.7, 0.012, { fit: true });
  buildItems(B, F, w.items, { wall: w.wallName, top: 0, r });
}
