import * as THREE from 'three';
import { Capsule } from 'three/examples/jsm/math/Capsule.js';
import { SPEED, lerpAngle } from './math.js';
import { BODY } from './character.js';

const RADIUS = 0.34; // ombros de um corpo de 2 m
const SUBSTEPS = 5;
// distância (m) até a parede a partir da qual um gesto de braço já bateria nela
const ARM_REACH = 0.62;
const probe = new Capsule(new THREE.Vector3(), new THREE.Vector3(), ARM_REACH);

/**
 * Há parede perto demais para o personagem fazer gestos?
 * @param {import('three/examples/jsm/math/Octree.js').Octree} octree
 * @param {THREE.Vector3} feet pés do personagem
 */
export function crampedAt(octree, feet) {
  // a esfera de baixo começa acima do piso: só parede, muro e degrau alto contam
  probe.start.set(feet.x, feet.y + ARM_REACH + 0.12, feet.z);
  probe.end.set(feet.x, feet.y + BODY.height, feet.z);
  return Boolean(octree.capsuleIntersect(probe));
}

/**
 * Física do jogador: cápsula do tamanho do corpo colidindo com a Octree do beco.
 */
export class PlayerController {
  /**
   * @param {import('three/examples/jsm/math/Octree.js').Octree} octree
   * @param {THREE.Vector3} feet posição inicial dos pés
   * @param {number} facing ângulo inicial do corpo (rad, 0 = olhando +z)
   */
  constructor(octree, feet, facing) {
    this.octree = octree;
    this.spawn = feet.clone();
    this.collider = new Capsule(new THREE.Vector3(), new THREE.Vector3(), RADIUS);
    this.velocity = new THREE.Vector3();
    this.onFloor = false;
    this.look = null; // de frente para o adversário (rad): anda para os lados e para trás sem virar
    this.facing = facing;
    this.spawnFacing = facing;
    this.reset();
  }

  /** Volta ao ponto inicial. */
  reset() {
    this.collider.start.set(this.spawn.x, this.spawn.y + RADIUS + 0.05, this.spawn.z);
    this.collider.end.set(this.spawn.x, this.spawn.y + BODY.height - RADIUS + 0.05, this.spawn.z);
    this.velocity.set(0, 0, 0);
    this.facing = this.spawnFacing;
    // assenta no chão já no início (evita pose de pulo congelada na tela de pausa)
    const still = { x: 0, z: 0, mag: 0 };
    for (let i = 0; i < 20; i++) this.update(1 / 60, still, false, false);
  }

  /** Posição dos pés. */
  get feet() {
    return new THREE.Vector3(this.collider.start.x, this.collider.start.y - RADIUS, this.collider.start.z);
  }

  /** Velocidade horizontal (m/s). */
  get speed() {
    return Math.hypot(this.velocity.x, this.velocity.z);
  }

  /** Para onde o corpo vai em relação à frente dele (rad, positivo = esquerda); 0 parado. */
  get course() {
    if (this.speed < 0.3) return 0;
    const d = Math.atan2(this.velocity.x, this.velocity.z) - this.facing;
    return Math.atan2(Math.sin(d), Math.cos(d));
  }

  /**
   * Avança a física.
   * @param {number} dt segundos do quadro
   * @param {{x:number,z:number,mag:number}} move direção desejada no mundo
   * @param {boolean} run correndo
   * @param {boolean} jump pediu pulo neste quadro
   */
  update(dt, move, run, jump) {
    const h = dt / SUBSTEPS;
    const target = (run ? SPEED.run : SPEED.walk) * move.mag;
    if (jump && this.onFloor) {
      this.velocity.y = SPEED.jump;
      this.onFloor = false;
    }
    for (let i = 0; i < SUBSTEPS; i++) {
      const k = 1 - Math.exp(-(this.onFloor ? 18 : 1.5) * h);
      this.velocity.x += (move.x * target - this.velocity.x) * k;
      this.velocity.z += (move.z * target - this.velocity.z) * k;
      // gruda no chão ao descer rampa/escada (proporcional à velocidade horizontal)
      if (this.onFloor && this.velocity.y <= 0) this.velocity.y = -(0.5 + 0.4 * Math.hypot(this.velocity.x, this.velocity.z));
      else this.velocity.y -= SPEED.gravity * h;
      this.collider.translate(this.velocity.clone().multiplyScalar(h));
      this.collide();
    }
    const want = this.look !== null && !run ? this.look : move.mag > 0.05 ? Math.atan2(move.x, move.z) : null;
    if (want !== null) this.facing = lerpAngle(this.facing, want, 1 - Math.exp(-16 * dt));
    if (this.collider.start.y < -30) this.reset();
  }

  /**
   * Empurra o corpo (passo de um golpe, ajuste ao pegar um item), parando nas paredes.
   * @param {number} x metros no mundo
   * @param {number} z metros no mundo
   */
  nudge(x, z) {
    const { onFloor } = this;
    // em pedaços menores que o raio, para um passo longo não atravessar parede fina
    const pieces = Math.max(1, Math.ceil(Math.hypot(x, z) / (RADIUS / 2)));
    for (let i = 0; i < pieces; i++) {
      this.collider.translate(new THREE.Vector3(x / pieces, 0, z / pieces));
      this.collide();
    }
    this.onFloor ||= onFloor;
  }

  /** Resolve penetração com o cenário e detecta chão. */
  collide() {
    const { onFloor } = this;
    this.onFloor = false;
    for (let pass = 0; pass < 3; pass++) {
      const result = this.octree.capsuleIntersect(this.collider);
      if (!result) break;
      // encostado sem penetrar, a direção que a Octree devolve é só arredondamento: perto de x = 0 ela apontava
      // para o lado, como uma parede, e prendia o corpo no lugar
      if (result.depth < 1e-10) {
        this.onFloor ||= onFloor;
        break;
      }
      // A Octree soma as normais de chão e parede; encostado na parede do beco o "chão" fica inclinado.
      if (result.normal.y > 0.3) {
        this.onFloor = true;
        if (this.velocity.y < 0) this.velocity.y = 0;
        // empurra só para cima: em rampa o empurrão pela normal faria o corpo escorregar ladeira abaixo
        if (result.normal.y > 0.85) {
          this.collider.translate(new THREE.Vector3(0, result.depth / result.normal.y, 0));
          continue;
        }
        this.collider.translate(result.normal.multiplyScalar(result.depth));
        continue;
      }
      this.velocity.addScaledVector(result.normal, -result.normal.dot(this.velocity));
      this.collider.translate(result.normal.multiplyScalar(result.depth));
    }
  }
}
