import * as THREE from 'three';
import { BUILDINGS, TREES, COLORS, AVENUE, groundAt, inAlley, pointInPoly, edgeZ, FLOOR_H } from './layout.js';
import { POLES } from './lots.js';
import { rng, mountainTexture } from './textures.js';
import { boxUV } from './geometry.js';
import { terrainH, avenuePoint, toAvenue } from './scenery.js';

const T = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);
const AV_ROT = Math.atan2(AVENUE.dir[0], AVENUE.dir[1]); // eixo x local = para dentro da quadra, z = ao longo da avenida
const PALETTE = [COLORS.white, COLORS.offwhite, COLORS.cream, COLORS.lightgray, COLORS.beige, COLORS.pink, COLORS.sand, COLORS.bluewhite];

/** Ponto livre de casas modeladas e do beco. */
function free(x, z, m = 0.8) {
  if (inAlley(x, z, m + 0.5)) return false;
  return !BUILDINGS.some((b) => pointInPoly(x, z, b.poly) || b.poly.some(([px, pz]) => Math.hypot(px - x, pz - z) < m));
}

/** Zona já modelada (quadra do beco) e faixa da avenida, onde não entram casas de fundo. */
function reserved(x, z) {
  const { s, e } = toAvenue(x, z);
  if (e > -16 && e < 14 && Math.abs(s) < 75) return true; // avenida e lotes da frente
  if (x > -86 && x < 37 && z > -19 && z < 25) return true; // quadra do beco
  if (x > -80 && x < 45 && z > -48 && z <= -19) return true; // terreno de terra ao norte
  return false;
}

/**
 * Casa simples alinhada a um eixo: corpo, janelas na frente e laje com caixa ou telhado.
 * @param {import('./geometry.js').Batcher} B
 * @param {object} o {x,z,w,d,floors,rot,color,collide,r}
 */
function simpleHouse(B, o) {
  const { x, z, w, d, floors, rot, color, r } = o;
  const base = terrainH(x, z) + 0.25; // = chão real perto da quadra, morro ao longe
  const H = floors * 2.9;
  const m = (dx, dy, dz) => new THREE.Matrix4().makeRotationY(rot).multiply(T(dx, dy, dz)).premultiply(T(x, 0, z));
  B.add(`paint:${color}`, boxUV(w, H + 2.5, d), m(0, base - 2.5 + (H + 2.5) / 2, 0));
  if (o.collide) B.collider(w, H + 4, d, m(0, base - 2 + (H + 4) / 2, 0));
  for (let f = 0; f < floors; f++) {
    for (const k of [-0.28, 0.28]) {
      B.add('glass', boxUV(0.05, 1.0, 1.1), m(-w / 2 - 0.02, base + f * 2.9 + 1.55, k * d));
      if (f === 0 && k < 0) B.add('gate:gray', boxUV(0.06, 2.1, 0.95, 1), m(-w / 2 - 0.03, base + 1.05, k * d));
    }
    B.add('slab', boxUV(w + 0.12, 0.15, d + 0.12), m(0, base + (f + 1) * 2.9 - 0.07, 0));
  }
  if (r() < 0.6) {
    B.add('slab', boxUV(w - 0.3, 0.5, d - 0.3), m(0, base + H + 0.25, 0));
    if (r() < 0.6) B.add('tank', new THREE.CylinderGeometry(0.7, 0.55, 0.8, 12), m((r() - 0.5) * (w - 2), base + H + 0.6, (r() - 0.5) * (d - 2)));
  } else {
    const roof = new THREE.Matrix4().makeRotationY(rot).multiply(new THREE.Matrix4().makeRotationZ(0.13 * (r() < 0.5 ? 1 : -1)));
    roof.premultiply(T(x, base + H + 0.5, z));
    B.add(r() < 0.55 ? 'fibro:red' : 'fibro', boxUV(w + 0.6, 0.04, d + 0.6), roof);
  }
}

/**
 * Bairro ao redor: frente da avenida dos dois lados da quadra (com colisão, o jogador passa na calçada),
 * igreja ao norte da boca, casas do outro lado da avenida e quadras de fundo.
 * @param {import('./geometry.js').Batcher} B
 */
export function buildNeighborhood(B) {
  const r = rng(314);
  const pal = () => PALETTE[Math.floor(r() * PALETTE.length)];
  // frente da avenida, lado da quadra: ao norte (s < -12) e ao sul (s > 21) das casas modeladas
  for (const [s0, s1] of [[-80, -5.6], [22.4, 80]]) {
    for (let s = s0; s < s1;) {
      const w = Math.min(6 + r() * 5, s1 - s);
      if (w < 3) break;
      const church = s0 < 0 && s + w > -6.4 && s + w <= -5.6;
      const d = 10 + r() * 5;
      const [x, z] = avenuePoint(s + w / 2, d / 2);
      simpleHouse(B, { x, z, w: d, d: w - 0.2, floors: church ? 2 : 1 + Math.floor(r() * 3), rot: AV_ROT, color: church ? COLORS.white : pal(), collide: true, r });
      s += w;
    }
  }
  // outro lado da avenida: terreno de terra com poucas construções e um muro baixo
  for (const s of [-30, -8, 6, 34]) {
    const [x, z] = avenuePoint(s, -AVENUE.sidewalk * 2 - AVENUE.road - 9 - r() * 6);
    simpleHouse(B, { x, z, w: 7, d: 6 + r() * 3, floors: 1, rot: AV_ROT + Math.PI, color: pal(), r });
  }
  for (let s = -46; s < 46; s += 3) {
    const [x, z] = avenuePoint(s + 1.5, -AVENUE.sidewalk * 2 - AVENUE.road - 1.2);
    B.box(`paint:${COLORS.sand}`, 0.15, 1.1, 3, x, 0.55, z, { rotY: Math.atan2(AVENUE.dir[0], AVENUE.dir[1]) });
  }
  // quadras de fundo
  for (let x = -260; x < 140; x += 10.5) {
    for (let z = -160; z < 130; z += 11) {
      const cx = x + (r() - 0.5) * 3, cz = z + (r() - 0.5) * 3;
      if (reserved(cx, cz) || r() < 0.12) continue;
      if (cx > 25 && cz > -60 && cz < 70 && r() < 0.75) continue; // leste: mato e pasto
      simpleHouse(B, { x: cx, z: cz, w: 6 + r() * 4, d: 7 + r() * 4, floors: r() < 0.65 ? 1 : 2, rot: (r() - 0.5) * 0.25 - 0.1, color: r() < 0.6 ? COLORS.white : pal(), r });
    }
  }
  // casa a nordeste do fundo do beco (aparece no fim do beco)
  simpleHouse(B, { x: 27.4, z: -9.6, w: 9.2, d: 8.6, floors: 2, rot: 0, color: COLORS.lightgray, r });
}

/**
 * Árvores reais, mato no terreno a leste e ao sul (instanciados).
 * @param {(key:string)=>THREE.Material} mat biblioteca de materiais
 * @returns {THREE.Object3D[]}
 */
export function buildVegetation(mat) {
  const r = rng(99);
  const bushes = [];
  for (let i = 0; i < 1500; i++) {
    const east = r() < 0.65;
    const x = east ? 22 + r() * 180 : -90 + r() * 120;
    const z = east ? -60 + r() * 180 : 24 + r() * 130;
    if (!free(x, z) || reserved(x, z)) continue;
    bushes.push([x, z, 0.7 + r() * 1.8]);
  }
  // mato no terreno de terra ao norte, mais ralo
  for (let i = 0; i < 160; i++) {
    const x = -75 + r() * 115, z = -46 + r() * 30;
    if (z > -15) continue;
    bushes.push([x, z, 0.4 + r() * 0.8]);
  }

  const objects = [];
  const geo = new THREE.IcosahedronGeometry(1, 1);
  const dummy = new THREE.Object3D();
  ['#ffffff', '#cfe0b0', '#9fb08a'].forEach((tint, k) => {
    const list = bushes.filter((_, i) => i % 3 === k);
    const im = new THREE.InstancedMesh(geo, mat(`leaf:${tint}`), list.length);
    list.forEach(([x, z, s], i) => {
      dummy.position.set(x, terrainH(x, z) + 0.2 + s * 0.4, z);
      dummy.scale.set(s, s * (0.7 + r() * 0.4), s);
      dummy.rotation.set(r(), r() * 6, r());
      dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix);
    });
    im.castShadow = true;
    im.receiveShadow = true;
    objects.push(im);
  });

  const trees = TREES.map((t) => [t.x, t.z, t.s, t.low, t.h]);
  for (let i = 0; i < 130; i++) {
    const x = 26 + r() * 160, z = -80 + r() * 180;
    if (free(x, z, 2) && !reserved(x, z)) trees.push([x, z, 0.8 + r() * 0.9]);
  }
  for (let i = 0; i < 700; i++) {
    const x = -300 + r() * 520, z = -240 + r() * 460;
    if (free(x, z, 2) && !reserved(x, z)) trees.push([x, z, 0.8 + r() * 0.8]);
  }
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.12, 0.2, 1, 7), mat('trunk'), trees.length);
  const crown = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), mat('leaf:#e6f0d0'), trees.length * 4);
  trees.forEach(([x, z, s, low, trunkH], i) => {
    const base = Math.max(groundAt(x, z), terrainH(x, z));
    const h = trunkH || (low ? 1.6 : 3.0) * s;
    dummy.position.set(x, base + h / 2, z);
    dummy.scale.set(s, h, s);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    trunk.setMatrixAt(i, dummy.matrix);
    for (let k = 0; k < 4; k++) {
      const cs = (1.2 + r() * 0.7) * s;
      dummy.position.set(x + (r() - 0.5) * 2 * s, base + h + (r() - 0.2) * 1.1 * s, z + (r() - 0.5) * 2 * s);
      dummy.scale.set(cs, cs * 0.8, cs);
      dummy.rotation.set(r(), r() * 6, 0);
      dummy.updateMatrix();
      crown.setMatrixAt(i * 4 + k, dummy.matrix);
    }
  });
  for (const m of [trunk, crown]) { m.castShadow = true; m.receiveShadow = true; objects.push(m); }
  return objects;
}

/** O ramal reto de `from` a `to` passa por cima de outra casa que não a do ponto `id`? */
function crossesHouse(from, to, id) {
  for (let t = 0.05; t < 1; t += 0.05) {
    const p = from.clone().lerp(to, t);
    if (BUILDINGS.some((b) => b.id !== id && pointInPoly(p.x, p.z, b.poly))) return true;
  }
  return false;
}

/**
 * Postes de luz e o emaranhado de fios do beco: várias linhas de poste a poste, ramais até as fachadas
 * e a ligação com a rede da avenida. Poste com colisor (o corpo não passa por dentro).
 * @param {import('./geometry.js').Batcher} B
 * @param {{x:number,y:number,z:number}[]} anchors pontos de fio nas fachadas
 */
export function buildWires(B, anchors) {
  const r = rng(5);
  const wire = (a, b, sag, radius = 0.011) => {
    const mid = a.clone().add(b).multiplyScalar(0.5);
    mid.y -= sag;
    B.add('wire', new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, mid, b), 14, radius, 4, false));
  };
  const tops = POLES.map((p) => {
    const z = edgeZ(p.x, p.side, -0.3);
    const g = groundAt(p.x, z);
    const h = p.low ? 2.75 : 7.2; // o baixo termina debaixo do beiral da casa do pano
    const m = new THREE.Matrix4().makeTranslation(p.x, g + h / 2, z);
    B.add(p.wood ? 'wood:#8a9a86' : 'slab', new THREE.CylinderGeometry(0.085, 0.12, h, 10), m);
    if (p.wood) B.add('paint:white', new THREE.CylinderGeometry(0.122, 0.124, 1.1, 10), T(p.x, g + 0.55, z));
    B.collider(0.22, 3, 0.22, T(p.x, g + 1.5, z));
    if (!p.low) B.box('iron:#3a3a38', 0.07, 0.07, 0.9, p.x, g + h - 0.2, z);
    if (p.lamp) {
      B.box('iron:#8d9296', 0.05, 0.05, 1.0, p.x, g + h - 0.9, z - p.side * 0.5);
      B.box('frame', 0.22, 0.11, 0.42, p.x, g + h - 0.95, z - p.side * 1.05);
    }
    return new THREE.Vector3(p.x, g + h - 0.2, z);
  });
  const [sx, sz] = [-82.05, 16.5]; // poste na calçada do OUTRO lado da avenida, em frente à boca do beco
  B.add('slab', new THREE.CylinderGeometry(0.11, 0.16, 8.6, 10), T(sx, 4.3, sz));
  for (const y of [8.3, 7.5]) B.box('iron:#3a3a38', 0.08, 0.08, 1.7, sx, y, sz, { rotY: AV_ROT });
  B.collider(0.26, 3, 0.26, T(sx, 1.5, sz));
  const street = new THREE.Vector3(sx, 7.6, sz);
  // a rede termina num suporte de ferro sobre a laje da casa do fundo
  const last = BUILDINGS.find((b) => b.id === 'casaFundo').poly;
  const roofY = groundAt(last.reduce((s, p) => s + p[0], 0) / last.length, last.reduce((s, p) => s + p[1], 0) / last.length) + FLOOR_H + 0.2;
  const end = new THREE.Vector3(17.65, roofY + 1.75, -2);
  B.box('iron:#3a3a38', 0.07, 1.9, 0.07, end.x, roofY + 0.95, end.z);
  B.box('iron:#3a3a38', 0.06, 0.06, 0.7, end.x, roofY + 1.7, end.z);
  const net = tops.filter((_, i) => !POLES[i].low); // o poste baixo não leva a rede
  const run = [street, ...net, end];
  for (let i = 0; i + 1 < run.length; i++) {
    for (let k = 0; k < 5; k++) {
      const off = new THREE.Vector3(0, -k * 0.16 - r() * 0.08, (k % 3 - 1) * 0.2);
      wire(run[i].clone().add(off), run[i + 1].clone().add(off), 0.18 + r() * 0.45, k === 4 ? 0.02 : 0.01);
    }
  }
  for (const a of anchors) {
    const top = net.reduce((best, t) => (Math.abs(t.x - a.x) < Math.abs(best.x - a.x) ? t : best), net[0]);
    if (Math.abs(top.x - a.x) > 13 || r() < 0.25) continue;
    const from = top.clone().setY(top.y - 0.4 - r() * 0.6), to = new THREE.Vector3(a.x, a.y, a.z), sag = 0.15 + r() * 0.4;
    if (!crossesHouse(from, to, a.id)) wire(from, to, sag, 0.008);
  }
}

/**
 * Maciço do Mestre Álvaro (~830 m) a noroeste (rumo ~312°): a montanha grande à direita na vista do link.
 * @returns {THREE.Mesh}
 */
export function buildMestreAlvaro() {
  const geo = new THREE.ConeGeometry(2400, 700, 24, 4);
  const p = geo.attributes.position;
  const r = rng(77);
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    if (y < 300) { p.setX(i, p.getX(i) * (1 + (r() - 0.5) * 0.25)); p.setZ(i, p.getZ(i) * (0.7 + (r() - 0.5) * 0.2)); }
  }
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: '#7b8ea3', fog: false }));
  const h = THREE.MathUtils.degToRad(312);
  m.position.set(Math.sin(h) * 5000, 320, -Math.cos(h) * 5000);
  m.rotation.y = h;
  m.renderOrder = -1;
  return m;
}

/**
 * Anel distante com a silhueta das serras (sem neblina), como no horizonte da referência.
 * @returns {THREE.Mesh}
 */
export function buildMountains() {
  const tex = mountainTexture();
  tex.repeat.set(2, 1);
  const m = new THREE.Mesh(
    new THREE.CylinderGeometry(3500, 3500, 160, 64, 1, true),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.BackSide, fog: false, depthWrite: false }),
  );
  m.position.y = 40;
  m.renderOrder = -1;
  return m;
}
