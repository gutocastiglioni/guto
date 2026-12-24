/**
 * O que tapa a visão da câmera: a física usa caixas simples, mas telhas, beirais, toldos e postes que só
 * existem no visual também escondem o personagem. Aqui entram as peças opacas e grandes perto do beco.
 */
import * as THREE from 'three';
import { Octree } from 'three/examples/jsm/math/Octree.js';

const NEAR = 9; // m da linha do beco: a câmera recua no máximo 7
const HIGH = 10; // m acima do ponto mais baixo do beco
const SMALL = 0.5; // m: peça menor que isso não esconde o corpo
/** Grade, fio, folha e vidro deixam ver através; piso e manchas não ficam na frente (a física já tem o chão). */
const SKIP = /^(wire|leaf|glass|iron|alu|frame|basket|lattice|ground|floor|dirt|asphalt|sidewalk|curb|stripe|grime|recess|shade)/;

/** Distância (m) de (x, z) à linha do beco. */
function away(x, z, path) {
  let best = Infinity;
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i], dx = path[i + 1].x - a.x, dz = path[i + 1].z - a.z;
    const t = THREE.MathUtils.clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz), 0, 1);
    best = Math.min(best, Math.hypot(x - a.x - dx * t, z - a.z - dz * t));
  }
  return best;
}

/**
 * @param {THREE.Mesh[]} meshes malhas visíveis do mundo, com a posição já no mundo (só as do `Batcher`, sem índice)
 * @param {{x: number, z: number}[]} path linha central do beco
 * @param {number} floor altura (m) do ponto mais baixo do beco
 * @returns {Octree}
 */
export function cameraScenery(meshes, path, floor) {
  const kept = [];
  const [a, b, c, middle] = [0, 1, 2, 3].map(() => new THREE.Vector3());
  for (const { name, geometry } of meshes) {
    if (SKIP.test(name)) continue;
    const { position } = geometry.attributes;
    for (let i = 0; i < position.count; i += 3) {
      [a, b, c].forEach((v, k) => v.fromBufferAttribute(position, i + k));
      if (Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) < SMALL) continue;
      if (Math.min(a.y, b.y, c.y) > floor + HIGH) continue;
      middle.copy(a).add(b).add(c).divideScalar(3);
      if ([middle, a, b, c].every((v) => away(v.x, v.z, path) > NEAR)) continue;
      for (const v of [a, b, c]) kept.push(v.x, v.y, v.z);
    }
  }
  const octree = new Octree();
  // folhas maiores que o padrão: monta em ~0,2 s em vez de 2 s, e a consulta continua em poucos µs
  octree.trianglesPerLeaf = 40;
  octree.maxLevel = 5;
  const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(kept, 3));
  return octree.fromGraphNode(new THREE.Mesh(geometry));
}
