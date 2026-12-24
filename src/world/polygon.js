import * as THREE from 'three';

/**
 * Geometria de plantas poligonais (x, z) para casas com formato real: paredes com UV em metros,
 * lajes trianguladas, recuos/afastamentos e telhados.
 */

/**
 * Área com sinal da planta (x, z) pela fórmula do laço; positiva = orientação usada em todo o módulo.
 * @param {number[][]} poly
 * @returns {number}
 */
export function polyArea(poly) {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x0, z0] = poly[i], [x1, z1] = poly[(i + 1) % poly.length];
    a += x0 * z1 - x1 * z0;
  }
  return a / 2;
}

/**
 * Devolve a planta com orientação positiva (normal de fora = lado direito de cada aresta).
 * @param {number[][]} poly
 * @returns {number[][]}
 */
export function normalizePoly(poly) {
  return polyArea(poly) >= 0 ? poly.map((p) => [...p]) : poly.map((p) => [...p]).reverse();
}

/**
 * Normal de fora da aresta a→b numa planta normalizada.
 * @returns {number[]} [nx, nz] unitário
 */
export function outwardNormal(a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const L = Math.hypot(dx, dz) || 1;
  return [dz / L, -dx / L];
}

/**
 * Recuo/afastamento da planta: d > 0 empurra as paredes para fora, d < 0 para dentro (esquinas em meia-esquadria).
 * @param {number[][]} poly planta normalizada
 * @param {number} d metros
 * @returns {number[][]}
 */
export function offsetPoly(poly, d) {
  const n = poly.length;
  return poly.map((p, i) => {
    const prev = poly[(i - 1 + n) % n], next = poly[(i + 1) % n];
    const n1 = outwardNormal(prev, p), n2 = outwardNormal(p, next);
    let mx = n1[0] + n2[0], mz = n1[1] + n2[1];
    const ml = Math.hypot(mx, mz) || 1;
    mx /= ml; mz /= ml;
    const k = d / Math.max(0.3, mx * n1[0] + mz * n1[1]);
    return [p[0] + mx * k, p[1] + mz * k];
  });
}

/**
 * Quadrilátero vertical entre dois pontos da planta, com alturas próprias em cada ponta.
 * A face aponta para a normal de fora da aresta a→b (planta normalizada).
 * @param {number[]} a [x,z]
 * @param {number[]} b [x,z]
 * @param {number} ya0 base em a
 * @param {number} yb0 base em b
 * @param {number} ya1 topo em a
 * @param {number} yb1 topo em b
 * @param {number} [tile] metros por repetição da textura
 * @returns {THREE.BufferGeometry}
 */
export function quadWall(a, b, ya0, yb0, ya1, yb1, tile = 2) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const pos = [
    a[0], ya0, a[1], b[0], yb1, b[1], b[0], yb0, b[1],
    a[0], ya0, a[1], a[0], ya1, a[1], b[0], yb1, b[1],
  ];
  const uv = [0, ya0, L, yb1, L, yb0, 0, ya0, 0, ya1, L, yb1].map((v) => v / tile);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

/**
 * Paredes de um prisma (todas as arestas), da base ao topo.
 * @param {number[][]} poly planta normalizada
 * @param {number} y0 base
 * @param {number} y1 topo
 * @param {number} [tile]
 * @param {boolean} [inward] faces voltadas para dentro (lado interno de platibanda)
 * @returns {THREE.BufferGeometry[]}
 */
export function prismWalls(poly, y0, y1, tile = 2, inward = false) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    out.push(inward ? quadWall(b, a, y0, y0, y1, y1, tile) : quadWall(a, b, y0, y0, y1, y1, tile));
  }
  return out;
}

/**
 * Tampa horizontal triangulada (laje, piso), com furo opcional (anel de platibanda).
 * @param {number[][]} poly contorno
 * @param {number} y altura
 * @param {number} [tile]
 * @param {number[][]} [hole] furo interno
 * @param {boolean} [down] face para baixo
 * @returns {THREE.BufferGeometry}
 */
export function capGeometry(poly, y, tile = 3, hole = null, down = false) {
  const contour = poly.map(([x, z]) => new THREE.Vector2(x, z));
  const holes = hole ? [hole.map(([x, z]) => new THREE.Vector2(x, z))] : [];
  const all = contour.concat(...holes);
  const tris = THREE.ShapeUtils.triangulateShape(contour, holes);
  const pos = [], uv = [];
  for (const t of tris) {
    let [i, j, k] = t;
    // normal para cima: (pj - pi) x (pk - pi) com y positivo
    const ax = all[j].x - all[i].x, az = all[j].y - all[i].y;
    const bx = all[k].x - all[i].x, bz = all[k].y - all[i].y;
    const up = az * bx - ax * bz > 0;
    if (up === down) [j, k] = [k, j];
    for (const v of [i, j, k]) {
      pos.push(all[v].x, y, all[v].y);
      uv.push(all[v].x / tile, all[v].y / tile);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

/**
 * Triângulos soltos de telhado (sempre virados para cima) com UV planar em metros no plano de cada água.
 * @param {number[][]} tris lista de triângulos [[x,y,z]x3] em sequência plana
 * @param {number} [tile]
 * @returns {THREE.BufferGeometry}
 */
export function trianglesGeometry(tris, tile = 2) {
  const pos = [], uv = [];
  for (let i = 0; i < tris.length; i += 3) {
    let [p0, p1, p2] = [tris[i], tris[i + 1], tris[i + 2]];
    const e1 = new THREE.Vector3(...p1).sub(new THREE.Vector3(...p0));
    const e2 = new THREE.Vector3(...p2).sub(new THREE.Vector3(...p0));
    const nrm = new THREE.Vector3().crossVectors(e1, e2).normalize();
    if (nrm.y < 0) { [p1, p2] = [p2, p1]; nrm.negate(); }
    // eixo u = horizontal no plano da água; v = linha de maior caimento
    const uAx = new THREE.Vector3(nrm.z, 0, -nrm.x);
    if (uAx.lengthSq() < 1e-6) uAx.set(1, 0, 0);
    uAx.normalize();
    const vAx = new THREE.Vector3().crossVectors(nrm, uAx).normalize();
    for (const p of [p0, p1, p2]) {
      pos.push(...p);
      const v = new THREE.Vector3(...p);
      uv.push(v.dot(uAx) / tile, v.dot(vAx) / tile);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

/**
 * Eixos de um quadrilátero quase retangular: lado comprido, lado curto e pontos médios.
 * @param {number[][]} q 4 cantos (planta normalizada)
 * @returns {{long:number, short:number, i:number, mids:number[][], c:number[]}}
 *   i = índice da aresta comprida (i→i+1); mids = pontos médios das duas arestas curtas
 */
export function quadAxes(q) {
  const len = (i) => Math.hypot(q[(i + 1) % 4][0] - q[i][0], q[(i + 1) % 4][1] - q[i][1]);
  const i = len(0) + len(2) >= len(1) + len(3) ? 0 : 1;
  const mid = (k) => [(q[k][0] + q[(k + 1) % 4][0]) / 2, (q[k][1] + q[(k + 1) % 4][1]) / 2];
  const c = [(q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4, (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4];
  return {
    i,
    long: (len(i) + len(i + 2)) / 2,
    short: (len(i + 1) + len((i + 3) % 4)) / 2,
    mids: [mid((i + 1) % 4), mid((i + 3) % 4)],
    c,
  };
}
