/** Peças soltas dos robôs: voam, quicam, param no chão e somem depois de um tempo. */
import * as THREE from 'three';
import { Soft, turnOf } from './physics.js';

const MOST = 64; // peças no chão ao mesmo tempo; passou disso, some a mais antiga
const LIFE = 14; // s até sumir
const SHRINK = 0.5; // s encolhendo
/** Um material só para todas: a peça já não pisca nem acende, e a casca quebrada aparece por dentro. */
const wreck = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.05, side: THREE.DoubleSide });
const unlit = new THREE.MeshBasicMaterial({ color: '#22262a' });
const box = new THREE.Box3(), part = new THREE.Box3(), move = new THREE.Matrix4();
const [u, w] = [new THREE.Vector3(), new THREE.Vector3()];

/** Caixa de um objeto no próprio espaço dele (m, já com a escala). */
function bounds(node) {
  box.makeEmpty();
  node.updateWorldMatrix(true, true);
  const inverse = node.matrixWorld.clone().invert();
  node.traverse((o) => {
    if (!o.isMesh) return;
    o.geometry.boundingBox ?? o.geometry.computeBoundingBox();
    box.union(part.copy(o.geometry.boundingBox).applyMatrix4(move.multiplyMatrices(inverse, o.matrixWorld)));
  });
  const size = box.getSize(new THREE.Vector3()).multiply(node.scale);
  return { size: size.toArray(), center: box.getCenter(new THREE.Vector3()).multiply(node.scale) };
}

export class Debris {
  /** @param {object} octree colisão do cenário */
  constructor(octree) {
    this.octree = octree;
    this.root = new THREE.Object3D();
    this.all = [];
  }

  /** Peça de amostra, para a placa de vídeo preparar o material antes do jogo. */
  static sample() {
    const g = new THREE.BoxGeometry().toNonIndexed();
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3));
    return new THREE.Mesh(g, wreck);
  }

  /**
   * Solta uma peça que já está no lugar dela no mundo.
   * @param {THREE.Object3D} node
   * @param {THREE.Vector3} v velocidade (m/s)
   * @param {number} spin giro próprio (rad/s)
   * @param {number} [smoke] segundos soltando fumaça
   */
  add(node, v, spin, smoke = 0) {
    node.traverse((o) => {
      if (o.isMesh) o.material = o.material.isMeshBasicMaterial ? unlit : wreck;
    });
    this.root.add(node);
    const { size, center } = bounds(node);
    // três pontos no plano das duas maiores medidas: a peça assenta deitada nele
    const [long, wide, thin] = [0, 1, 2].sort((i, j) => size[j] - size[i]);
    const r = Math.min(0.12, Math.max(0.018, size[thin] / 2));
    const L = Math.max(0.03, size[long] / 2 - r), W = Math.max(0.03, size[wide] / 2 - r);
    const corner = (l, k) => { const c = [0, 0, 0]; c[long] = l; c[wide] = k; return new THREE.Vector3(...c).add(center); };
    const local = [corner(-L, -W), corner(L, -W), corner(0, W)];
    const axis = new THREE.Vector3().randomDirection().multiplyScalar(spin);
    const middle = center.clone().applyQuaternion(node.quaternion).add(node.position);
    const points = local.map((c) => {
      const p = c.clone().applyQuaternion(node.quaternion).add(node.position);
      return { p, v: axis.clone().cross(p.clone().sub(middle)).add(v), r };
    });
    const soft = new Soft(this.octree, points, [[0, 1], [1, 2], [2, 0]]);
    const still = turnOf(u.subVectors(local[1], local[0]), w.subVectors(local[2], local[0])).invert();
    const centroid = local[0].clone().add(local[1]).add(local[2]).divideScalar(3);
    this.all.push({ node, soft, still, centroid, life: LIFE + Math.random() * 3, smoke, scale: node.scale.clone() });
    if (this.all.length > MOST) this.remove(this.all[0]);
  }

  /**
   * @param {number} dt segundos
   * @param {(at: THREE.Vector3, speed: number) => void} onHit peça bateu com força
   * @param {(at: THREE.Vector3) => void} onSmoke peça soltando fumaça
   */
  update(dt, onHit, onSmoke) {
    for (const piece of [...this.all]) {
      const { node, soft, still, centroid } = piece;
      piece.life -= dt;
      if (piece.life <= 0) { this.remove(piece); continue; }
      if (piece.life < SHRINK) node.scale.copy(piece.scale).multiplyScalar(piece.life / SHRINK);
      if (piece.smoke > 0) { piece.smoke -= dt; onSmoke(node.position); }
      if (soft.asleep && piece.laid) continue;
      soft.step(dt, onHit);
      const [p0, p1, p2] = [soft.at(0), soft.at(1), soft.at(2)];
      turnOf(u.subVectors(p1, p0), w.subVectors(p2, p0), node.quaternion).multiply(still);
      node.position.copy(p0).add(p1).add(p2).divideScalar(3).sub(u.copy(centroid).applyQuaternion(node.quaternion));
      piece.laid = soft.asleep;
    }
  }

  remove(piece) {
    piece.node.removeFromParent();
    this.all.splice(this.all.indexOf(piece), 1);
  }

  clear() { for (const piece of [...this.all]) this.remove(piece); }
}
