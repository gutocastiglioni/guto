import * as THREE from 'three';
import { ALLEY, ALLEY_END_X, AVENUE, groundAt, inAlley, propertyLineX } from './layout.js';

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// Eixos da avenida: d = ao longo (sul-sudeste), E = perpendicular para dentro da quadra (leste).
const [PX, PZ] = AVENUE.p;
const [DX, DZ] = AVENUE.dir;
const EX = DZ, EZ = -DX;
const CURB = 0.12;
const ROAD0 = AVENUE.sidewalk; // começo da pista (m a oeste do alinhamento)
const ROAD1 = AVENUE.sidewalk + AVENUE.road;
const WEST_EDGE = ROAD1 + AVENUE.sidewalk;

/**
 * Ponto no sistema da avenida.
 * @param {number} s metros ao longo da avenida (positivo = sul)
 * @param {number} e metros para dentro da quadra (negativo = avenida)
 * @returns {number[]} [x, z]
 */
export function avenuePoint(s, e) {
  return [PX + DX * s + EX * e, PZ + DZ * s + EZ * e];
}

/**
 * Coordenadas (s, e) de um ponto do mundo no sistema da avenida.
 * @returns {{s:number, e:number}}
 */
export function toAvenue(x, z) {
  const rx = x - PX, rz = z - PZ;
  return { s: rx * DX + rz * DZ, e: rx * EX + rz * EZ };
}

/**
 * Altura do terreno visual: chão real perto do beco e morros suaves ao longe (sul e leste).
 * @param {number} x
 * @param {number} z
 * @returns {number}
 */
export function terrainH(x, z) {
  // região plana (como no Earth): só ondulações leves bem longe
  const base = groundAt(x, z) - 0.25; // abaixo da pista da avenida (-0,12)
  const far = smooth(250, 600, Math.hypot(x + 30, z));
  return base + (Math.sin(x * 0.006) * Math.cos(z * 0.005) * 6 + 3) * far;
}

/**
 * Malha em grade num sistema (a, b) qualquer → mundo, com altura dada.
 * @param {(a:number,b:number)=>number[]} map função (a,b) → [x,z]
 * @param {(x:number,z:number)=>number} height altura no ponto
 * @returns {THREE.BufferGeometry}
 */
function grid(a0, a1, b0, b1, na, nb, map, height, tile = 3) {
  const pos = [], uv = [];
  const P = (i, j) => {
    const [x, z] = map(a0 + ((a1 - a0) * i) / na, b0 + ((b1 - b0) * j) / nb);
    return [x, height(x, z), z];
  };
  for (let i = 0; i < na; i++) {
    for (let j = 0; j < nb; j++) {
      const q = [P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)];
      for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(...q[k]); uv.push(q[k][0] / tile, q[k][2] / tile); }
    }
  }
  return upFacing(pos, uv);
}

/** Monta geometria de triângulos e vira para cima os que estiverem de cabeça para baixo. */
function upFacing(pos, uv) {
  for (let i = 0; i < pos.length; i += 9) {
    const ax = pos[i + 3] - pos[i], az = pos[i + 5] - pos[i + 2];
    const bx = pos[i + 6] - pos[i], bz = pos[i + 8] - pos[i + 2];
    if (az * bx - ax * bz < 0) {
      for (let k = 0; k < 3; k++) [pos[i + 3 + k], pos[i + 6 + k]] = [pos[i + 6 + k], pos[i + 3 + k]];
      const u = (i / 3) * 2;
      for (let k = 0; k < 2; k++) [uv[u + 2 + k], uv[u + 4 + k]] = [uv[u + 4 + k], uv[u + 2 + k]];
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

/**
 * Bordas esquerda (norte) e direita (sul) do beco em cada vértice, com meia-esquadria nas curvas.
 * @param {number} extra folga somada à meia-largura
 * @returns {{pts:{x:number,z:number,hw:number}[], left:number[][], right:number[][]}}
 */
export function alleyOutline(extra = 0) {
  const last = ALLEY[ALLEY.length - 1], prev = ALLEY[ALLEY.length - 2];
  const k = (ALLEY_END_X + 0.1 - last.x) / (last.x - prev.x);
  const pts = [...ALLEY, { x: ALLEY_END_X + 0.1, z: last.z + (last.z - prev.z) * k, hw: last.hw }];
  const dir = (a, b) => { const L = Math.hypot(b.x - a.x, b.z - a.z); return [(b.x - a.x) / L, (b.z - a.z) / L]; };
  const left = [], right = [];
  pts.forEach((p, i) => {
    const d1 = dir(pts[Math.max(0, i - 1)], pts[Math.max(1, i)]);
    const d2 = dir(pts[Math.min(i, pts.length - 2)], pts[Math.min(i + 1, pts.length - 1)]);
    const n1 = [d1[1], -d1[0]], n2 = [d2[1], -d2[0]]; // normal à esquerda (norte)
    let mx = n1[0] + n2[0], mz = n1[1] + n2[1];
    const ml = Math.hypot(mx, mz);
    mx /= ml; mz /= ml;
    const w = (p.hw + extra) / Math.max(0.35, mx * n1[0] + mz * n1[1]);
    left.push([p.x + mx * w, p.z + mz * w]);
    right.push([p.x - mx * w, p.z - mz * w]);
  });
  return { pts, left, right };
}

/**
 * Chão jogável e visual: piso do beco, quadra em declive, calçadas, meio-fio e pista da avenida,
 * terreno ao redor e limites invisíveis (paredes do beco, borda da avenida).
 * @param {import('./geometry.js').Batcher} B
 */
export function buildGround(B) {
  // piso de concreto do beco, passando um pouco por baixo das paredes
  const { left, right } = alleyOutline(0.35);
  const pos = [], uv = [];
  for (let i = 0; i + 1 < left.length; i++) {
    const n = Math.max(1, Math.ceil(Math.hypot(left[i + 1][0] - left[i][0], left[i + 1][1] - left[i][1]) / 0.5));
    for (let k = 0; k < n; k++) {
      const L = (t) => [left[i][0] + (left[i + 1][0] - left[i][0]) * t, left[i][1] + (left[i + 1][1] - left[i][1]) * t];
      const R = (t) => [right[i][0] + (right[i + 1][0] - right[i][0]) * t, right[i][1] + (right[i + 1][1] - right[i][1]) * t];
      const q = [L(k / n), L((k + 1) / n), R((k + 1) / n), R(k / n)].map(([x, z]) => [x, groundAt(x, z) + 0.012, z]);
      for (const j of [0, 1, 2, 0, 2, 3]) { pos.push(...q[j]); uv.push(q[j][0] / 4, q[j][2] / 4); }
    }
  }
  B.add('floor', upFacing(pos, uv));

  // quadra (terra batida/quintais) e colisor do chão alinhado à avenida: começa no alinhamento dos lotes
  const block = grid(-48, 72, 0, 106, 120, 106, avenuePoint, groundAt, 3);
  B.colliderGeometry(block);
  // quintais e vãos da quadra em terra batida; o resto (terreno ao norte, pasto) fica no gramado do terreno
  // começa no alinhamento dos lotes (a = z, b = metros a leste dele) para não cobrir calçada nem pista
  B.add('dirt', grid(-18, 26, 0, 104, 22, 52, (a, b) => [propertyLineX(a) + b, a], (x, z) => groundAt(x, z) - 0.01, 4));

  // avenida: calçada leste, meio-fio, pista, meio-fio, calçada oeste
  const strip = (e0, e1, y0, y1, key, collide = true) => {
    const g = grid(-AVENUE.half, AVENUE.half, e0, e1, 48, 1, avenuePoint, (x, z) => {
      const { e } = toAvenue(x, z);
      return y0 + ((y1 - y0) * (e - e0)) / (e1 - e0 || 1);
    }, 3);
    if (key) B.add(key, g);
    if (collide) B.colliderGeometry(g);
  };
  strip(-ROAD0, 0, 0.004, 0.004, 'sidewalk');
  strip(-ROAD1, -ROAD0, -CURB, -CURB, 'asphalt');
  strip(-WEST_EDGE, -ROAD1, 0.004, 0.004, 'sidewalk');
  // rampas suaves de colisão no meio-fio (o visual é o degrau)
  strip(-ROAD0 - 0.3, -ROAD0, -CURB, 0, null);
  strip(-ROAD1, -ROAD1 + 0.3, 0, -CURB, null);
  for (const e of [-ROAD0, -ROAD1]) curb(B, e);
  for (let s = -AVENUE.half + 1; s < AVENUE.half; s += 6) {
    const [x, z] = avenuePoint(s + 1.5, -(ROAD0 + ROAD1) / 2);
    B.box('stripe', 0.12, 0.01, 3, x, -CURB + 0.006, z, { rotY: Math.atan2(DX, DZ) });
  }

  // terreno grande (sem colisão: o jogador fica no beco e na avenida)
  B.add('ground', grid(-300, 240, -260, 240, 108, 100, (a, b) => [a, b], terrainH, 6));
  B.add('ground', ring(terrainH));
  // terreno de terra do outro lado da avenida e ao norte da quadra
  B.add('dirt', grid(-48, 48, -60, -WEST_EDGE, 24, 12, avenuePoint, (x, z) => groundAt(x, z) - 0.02, 4));

  curtains(B);
}

/**
 * Anel de terreno plano e grosso em volta da grade principal, até o horizonte (sem vão branco no fim do chão).
 * @param {(x:number,z:number)=>number} h altura
 * @returns {THREE.BufferGeometry}
 */
function ring(h) {
  const pos = [], uv = [];
  const inner = [[-300, -260], [240, -260], [240, 240], [-300, 240]];
  const outer = [[-3000, -3000], [3000, -3000], [3000, 3000], [-3000, 3000]];
  for (let i = 0; i < 4; i++) {
    const a = inner[i], b = inner[(i + 1) % 4], c = outer[(i + 1) % 4], d = outer[i];
    const q = [a, b, c, d].map(([x, z]) => [x, h(x, z) - 0.05, z]);
    for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(...q[k]); uv.push(q[k][0] / 6, q[k][2] / 6); }
  }
  return upFacing(pos, uv);
}

/** Meio-fio de concreto ao longo da avenida na distância e (m) do alinhamento. */
function curb(B, e) {
  const rot = Math.atan2(DX, DZ);
  for (let s = -AVENUE.half; s < AVENUE.half; s += 4) {
    const [x, z] = avenuePoint(s + 2, e);
    B.box('curb', 0.14, CURB + 0.1, 4, x, -CURB / 2 - 0.05 + 0.004, z, { rotY: rot, tile: 1 });
  }
}

/**
 * Paredes invisíveis: bordas do beco (fora da boca), alinhamento dos lotes (menos a boca do beco),
 * borda oeste da calçada do outro lado e as pontas da avenida.
 * @param {import('./geometry.js').Batcher} B
 */
function curtains(B) {
  const wallSeg = (a, b, h = 6) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 0.02) return;
    const y = Math.min(groundAt(a[0], a[1]), groundAt(b[0], b[1]));
    const m = new THREE.Matrix4().makeRotationY(Math.atan2(-(b[1] - a[1]), b[0] - a[0]))
      .setPosition((a[0] + b[0]) / 2, y + h / 2 - 1.5, (a[1] + b[1]) / 2);
    B.collider(L, h, 0.12, m);
  };
  const { left, right } = alleyOutline(0.08);
  for (const side of [left, right]) {
    for (let i = 0; i + 1 < side.length; i++) {
      const a = side[i], b = side[i + 1];
      // só a parte dentro da quadra (a boca fica aberta para a calçada)
      if (toAvenue(a[0], a[1]).e < 0.1 && toAvenue(b[0], b[1]).e < 0.1) continue;
      if (toAvenue(a[0], a[1]).e < 0.1) {
        const ea = toAvenue(a[0], a[1]).e, eb = toAvenue(b[0], b[1]).e;
        const t = (0.1 - ea) / (eb - ea);
        wallSeg([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], b);
      } else wallSeg(a, b);
    }
  }
  wallSeg(left[left.length - 1], right[right.length - 1]);

  // alinhamento dos lotes com a abertura da boca do beco
  let run = null;
  for (let s = -AVENUE.half; s <= AVENUE.half + 0.001; s += 0.1) {
    const [x, z] = avenuePoint(s, 0.05);
    const open = inAlley(x, z, 0.05);
    if (!open && run === null) run = s;
    if ((open || s >= AVENUE.half) && run !== null) {
      wallSeg(avenuePoint(run, 0.1), avenuePoint(s, 0.1));
      run = null;
    }
  }
  wallSeg(avenuePoint(-AVENUE.half, -WEST_EDGE), avenuePoint(AVENUE.half, -WEST_EDGE));
  for (const s of [-AVENUE.half, AVENUE.half]) wallSeg(avenuePoint(s, -WEST_EDGE), avenuePoint(s, 0.2));
}
