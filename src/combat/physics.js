/** Corpos moles: pontos com peso ligados por hastes, que caem, quicam, raspam no chão e batem na parede. */
import * as THREE from 'three';
import { floorAt, nearWall, walkable } from './arena.js';

const H = 1 / 120; // passo fixo (s): a queda sai igual em qualquer taxa de quadros
const GRAVITY = 9.81;
const ITERATIONS = 7;
const FASTEST = 12; // m/s
const BOUNCE = 0.32;
const DRAG = 0.07; // quanto o atrito tira da velocidade a cada passo em contato
const CALM = 0.16; // abaixo disso o corpo está parando (m/s)
const UP = new THREE.Vector3(0, 1, 0);
const probe = new THREE.Sphere();
const gap = new THREE.Vector3();

export class Soft {
  /**
   * @param {object} octree colisão do cenário
   * @param {{p: THREE.Vector3, v: THREE.Vector3, r: number}[]} points posição, velocidade e raio de cada ponto
   * @param {[number, number, number?][]} sticks pares ligados; o terceiro número (0..1) deixa a haste encolher até essa fração
   * @param {(points: object[]) => void} [joints] limites próprios do corpo (joelho não dobra ao contrário)
   */
  constructor(octree, points, sticks, joints = () => {}) {
    this.octree = octree;
    this.points = points.map(({ p, v, r }) => ({ p: p.clone(), q: p.clone(), v: v.clone(), r, floor: null, wall: null, before: new THREE.Vector3() }));
    this.sticks = sticks.map(([a, b, least = 1]) => {
      const L = points[a].p.distanceTo(points[b].p);
      return { a: this.points[a], b: this.points[b], most: L, least: L * least };
    });
    this.joints = joints;
    this.left = 0;
    this.still = 0; // há quanto tempo está parado (s)
  }

  /** Parou de vez: não precisa mais de conta. */
  get asleep() { return this.still > 0.35; }

  /** Onde está um ponto agora, entre um passo e outro. */
  at(i, out = new THREE.Vector3()) {
    const { p, q } = this.points[i];
    return out.lerpVectors(q, p, this.asleep ? 1 : this.left / H);
  }

  /** Maior velocidade entre os pontos (m/s). */
  get speed() { return Math.max(...this.points.map(({ v }) => v.length())); }

  /**
   * @param {number} dt segundos
   * @param {(at: THREE.Vector3, speed: number) => void} [onHit] pancada forte no chão ou na parede
   */
  step(dt, onHit = () => {}) {
    if (this.asleep) return;
    this.left += dt;
    while (this.left >= H) {
      this.left -= H;
      this.advance(onHit);
    }
  }

  advance(onHit) {
    for (const pt of this.points) {
      const { p, q, v } = pt;
      v.y -= GRAVITY * H;
      v.clampLength(0, FASTEST);
      pt.before.copy(v);
      q.copy(p);
      p.addScaledVector(v, H);
      this.contacts(pt);
    }
    for (let i = 0; i < ITERATIONS; i++) {
      for (const { a, b, most, least } of this.sticks) {
        const L = gap.subVectors(b.p, a.p).length() || 1e-6;
        const want = Math.min(most, Math.max(least, L));
        if (want === L) continue;
        gap.multiplyScalar(((L - want) / L) * 0.5);
        a.p.add(gap);
        b.p.sub(gap);
      }
      this.joints(this.points);
      for (const pt of this.points) {
        if (pt.floor !== null) pt.p.y = Math.max(pt.p.y, pt.floor);
        if (!pt.wall) continue;
        const deep = pt.wall.at - pt.p.dot(pt.wall.n);
        if (deep > 0) pt.p.addScaledVector(pt.wall.n, deep);
      }
    }
    let hardest = null;
    for (const pt of this.points) {
      const { p, q, v } = pt;
      if (!walkable(p.x, p.z)) { p.x = q.x; p.z = q.z; } // nada atravessa a casa
      v.subVectors(p, q).divideScalar(H).clampLength(0, FASTEST);
      if (pt.floor !== null && p.y <= pt.floor + 1e-4) hardest = this.bounce(pt, UP, hardest);
      if (pt.wall) hardest = this.bounce(pt, pt.wall.n, hardest);
    }
    if (hardest) onHit(hardest.p, hardest.hard);
    this.still = this.speed < CALM ? this.still + H : 0;
  }

  /** Planos em que o ponto pode encostar neste passo. */
  contacts(pt) {
    const { p, r } = pt;
    const floor = floorAt(p.x, p.z) + r;
    pt.floor = p.y < floor + 0.12 ? floor : null;
    pt.wall = null;
    if (!nearWall(p.x, p.z, r + 0.15)) return;
    probe.center.copy(p);
    probe.radius = r;
    const hit = this.octree.sphereIntersect(probe);
    if (hit && Math.abs(hit.normal.y) < 0.6) pt.wall = { n: hit.normal.clone(), at: p.dot(hit.normal) + hit.depth };
  }

  /** Quica conforme a pancada e perde velocidade raspando. */
  bounce(pt, n, hardest) {
    const { v } = pt;
    const into = -pt.before.dot(n);
    const out = v.dot(n);
    v.addScaledVector(n, -out).multiplyScalar(1 - DRAG);
    v.addScaledVector(n, into > 0.9 ? into * BOUNCE : Math.max(0, Math.min(out, 0.3)));
    if (into > 2 && into > (hardest?.hard ?? 0)) { pt.hard = into; return pt; }
    return hardest;
  }
}

const [X, Y, Z] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
const basis = new THREE.Matrix4();
/**
 * Giro de um corpo a partir de dois eixos dele no mundo.
 * @param {THREE.Vector3} x eixo x (fica exato)
 * @param {THREE.Vector3} y eixo y aproximado
 */
export function turnOf(x, y, out = new THREE.Quaternion()) {
  X.copy(x).normalize();
  Z.crossVectors(X, y).normalize();
  Y.crossVectors(Z, X);
  return out.setFromRotationMatrix(basis.makeBasis(X, Y, Z));
}
