import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Caixa com UVs em metros: a textura repete a cada `tile` metros em qualquer face.
 * @param {number} w largura (x)
 * @param {number} h altura (y)
 * @param {number} d profundidade (z)
 * @param {number} tile metros por repetição da textura
 * @returns {THREE.BoxGeometry}
 */
export function boxUV(w, h, d, tile = 2) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  // ordem das faces do BoxGeometry: +x, -x, +y, -y, +z, -z (4 vértices cada)
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) {
    for (let k = 0; k < 4; k++) {
      const i = f * 4 + k;
      uv.setXY(i, (uv.getX(i) * dims[f][0]) / tile, (uv.getY(i) * dims[f][1]) / tile);
    }
  }
  return g;
}

/** Remove atributos que impedem a fusão (todas as geometrias ficam com position/normal/uv). */
function normalize(g) {
  const out = g.index ? g.toNonIndexed() : g;
  for (const name of Object.keys(out.attributes)) {
    if (!['position', 'normal', 'uv'].includes(name)) out.deleteAttribute(name);
  }
  if (!out.attributes.uv) {
    out.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((out.attributes.position.count) * 2), 2));
  }
  return out;
}

/**
 * Junta muitas peças por material em poucas malhas (menos draw calls = leve no celular)
 * e guarda caixas de colisão separadas para a física.
 */
export class Batcher {
  constructor() {
    /** @type {Map<string, THREE.BufferGeometry[]>} */
    this.parts = new Map();
    /** @type {THREE.BufferGeometry[]} */
    this.colliders = [];
  }

  /**
   * Adiciona uma geometria já posicionada.
   * @param {string} key chave do material
   * @param {THREE.BufferGeometry} geometry
   * @param {THREE.Matrix4} [matrix] transformação a aplicar
   */
  add(key, geometry, matrix) {
    const g = normalize(geometry);
    if (matrix) g.applyMatrix4(matrix);
    if (!this.parts.has(key)) this.parts.set(key, []);
    this.parts.get(key).push(g);
  }

  /**
   * Atalho: caixa com UV métrico em (x,y,z) do centro, rotação Y opcional.
   * @returns {THREE.Matrix4} a matriz usada (útil para colisão)
   */
  box(key, w, h, d, x, y, z, { tile = 2, rotY = 0, collide = false } = {}) {
    const m = new THREE.Matrix4().makeRotationY(rotY).setPosition(x, y, z);
    this.add(key, boxUV(w, h, d, tile), m);
    if (collide) this.collider(w, h, d, m);
    return m;
  }

  /** Caixa invisível de colisão. */
  collider(w, h, d, matrix) {
    const g = new THREE.BoxGeometry(w, h, d);
    g.applyMatrix4(matrix);
    this.colliders.push(normalize(g));
  }

  /** Colisor a partir de uma geometria qualquer (ex.: rampa da escada). */
  colliderGeometry(geometry, matrix) {
    const g = normalize(geometry);
    if (matrix) g.applyMatrix4(matrix);
    this.colliders.push(g);
  }

  /**
   * Gera as malhas finais.
   * @param {(key:string) => THREE.Material} materials biblioteca de materiais
   * @returns {{meshes: THREE.Mesh[], collider: THREE.Mesh|null}}
   */
  build(materials) {
    const meshes = [];
    for (const [key, list] of this.parts) {
      const geo = mergeGeometries(list, false);
      const mat = materials(key);
      if (!mat) throw new Error(`Material ausente: ${key}`);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = key;
      mesh.castShadow = !mat.userData.noCast;
      mesh.receiveShadow = true;
      meshes.push(mesh);
    }
    const collider = this.colliders.length
      ? new THREE.Mesh(mergeGeometries(this.colliders, false), new THREE.MeshBasicMaterial({ visible: false }))
      : null;
    return { meshes, collider };
  }
}
