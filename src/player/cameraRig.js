import * as THREE from 'three';
import { BODY } from './character.js';
import { STILL, easeLens, lensFor, lookFor, sideRoom, widestLens } from './framing.js';

/** Distância padrão (m): enquadra o corpo de 2 m dos pés à cabeça, inclusive correndo. */
const DISTANCE = 3.66;
/** Folga (m) entre a câmera e qualquer superfície: cobre os cantos do plano próximo da lente. */
const CLEARANCE = 0.18;
/** Zoom mais próximo (m) da roda do mouse. */
const CLOSEST = 1.2;
/** Na briga a câmera vai para o ombro (m para o lado e para cima), para o corpo não tapar quem está na frente. */
const SHOULDER = { side: 0.62, up: 0.3 };
/** Do osso da mão ou do pé até a ponta dos dedos (m). */
const TIP = 0.2;
/** Passo (m) da varredura: menor que a folga, para não pular telha fina nem muro. */
const STEP = 0.12;

/**
 * Câmera em 3ª pessoa estilo GTA: orbita o personagem e encolhe quando bate em parede
 * (essencial num beco de 2,6 m de largura). A mira e a lente se ajustam à proporção da tela (framing.js).
 */
export class CameraRig {
  /**
   * @param {THREE.PerspectiveCamera} camera
   * @param {import('three/examples/jsm/math/Octree.js').Octree[]} obstacles física e peças visíveis (cameraScenery.js)
   * @param {number} yaw yaw inicial (rad)
   * @param {THREE.Object3D[]} limbs mãos e pés do personagem, que têm de caber na tela
   */
  constructor(camera, obstacles, yaw, limbs = []) {
    this.camera = camera;
    this.obstacles = obstacles;
    this.yaw = yaw;
    this.pitch = 0.12;
    this.distance = DISTANCE;
    this.current = DISTANCE;
    this.probe = new THREE.Sphere(new THREE.Vector3(), CLEARANCE);
    this.pivot = new THREE.Vector3();
    this.fighting = false;
    this.shoulder = 0; // 0 = atrás da cabeça, 1 = no ombro
    this.limbs = limbs;
    this.body = { ...STILL }; // espaço (m) que o corpo ocupa agora, com o chute e a passada
    this.side = SHOULDER.side; // desvio (m) que cabe na tela agora
    this.normal = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)); // lente sem nada atrapalhando
    this.lens = this.normal; // lente em uso
  }

  /**
   * Gira a câmera.
   * @param {number} dx deslocamento horizontal (rad)
   * @param {number} dy deslocamento vertical (rad)
   */
  rotate(dx, dy) {
    this.yaw -= dx;
    this.pitch = THREE.MathUtils.clamp(this.pitch + dy, -0.75, 1.1);
  }

  /** Aproxima/afasta (roda do mouse). */
  zoom(delta) {
    this.distance = THREE.MathUtils.clamp(this.distance + delta, CLOSEST, 7);
  }

  /** A lente cabe a `distance` metros da cabeça, na direção `back`? */
  fits(back, distance) {
    this.probe.center.copy(this.pivot).addScaledVector(back, distance);
    return !this.obstacles.some((octree) => octree.sphereIntersect(this.probe));
  }

  /** Até onde a câmera recua sem encostar em nada: uma esfera anda da cabeça para trás. */
  reach(back, limit) {
    let free = 0;
    while (free < limit) {
      const next = Math.min(limit, free + STEP);
      if (!this.fits(back, next)) {
        let blocked = next;
        for (let i = 0; i < 4; i++) {
          const middle = (free + blocked) / 2;
          if (this.fits(back, middle)) free = middle; else blocked = middle;
        }
        return free;
      }
      free = next;
    }
    return limit;
  }

  /** Mede até onde vão mãos e pés vistos da câmera: aumenta na hora, volta devagar (a lente não pulsa a cada passo). */
  measure(feet, dt) {
    const rest = 1 - Math.exp(-2 * dt);
    const { body, yaw } = this;
    body.wide += (STILL.wide - body.wide) * rest;
    body.near += (STILL.near - body.near) * rest;
    const at = new THREE.Vector3();
    for (const limb of this.limbs) {
      limb.getWorldPosition(at).sub(feet);
      body.wide = Math.max(body.wide, Math.abs(at.x * Math.cos(yaw) - at.z * Math.sin(yaw)) + TIP);
      body.near = Math.max(body.near, at.x * Math.sin(yaw) + at.z * Math.cos(yaw) + TIP);
    }
  }

  /** Desloca o centro da câmera para o ombro durante a briga; perto de parede ou em tela estreita, só até onde cabe. */
  lean(back, dt) {
    this.shoulder += (Number(this.fighting) - this.shoulder) * (1 - Math.exp(-4 * dt));
    if (this.shoulder < 0.01) { this.shoulder = 0; return; }
    const head = this.pivot.clone();
    const distance = this.reach(back, this.distance);
    const [still, moving] = [STILL, this.body].map((body) => sideRoom(distance, this.camera.aspect, SHOULDER.side, body));
    this.side += (moving - this.side) * (1 - Math.exp(-(moving < this.side ? 8 : 4) * dt));
    this.side = Math.min(this.side, still); // parede corta o desvio na hora; o golpe, sem tranco
    const way = new THREE.Vector3(Math.cos(this.yaw) * this.side, SHOULDER.up, -Math.sin(this.yaw) * this.side);
    const far = way.length();
    this.pivot.addScaledVector(way.normalize(), this.reach(way, far * this.shoulder));
    if (!this.fits(way, 0)) this.pivot.copy(head);
  }

  /**
   * Posiciona a câmera atrás do personagem, sem atravessar paredes.
   * @param {THREE.Vector3} feet pés do personagem
   * @param {number} dt segundos
   * @returns {number} distância efetiva câmera–cabeça
   */
  update(feet, dt) {
    this.pivot.set(feet.x, feet.y + BODY.height - 0.15, feet.z);
    const cp = Math.cos(this.pitch);
    const back = new THREE.Vector3(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp);
    this.measure(feet, dt);
    this.lean(back, dt);
    const want = this.reach(back, this.distance);
    const before = this.current;
    // encolhe na hora ao encostar, volta devagar
    this.current = want < this.current ? want : this.current + (want - this.current) * Math.min(1, dt * 4);
    this.camera.position.copy(this.pivot).addScaledVector(back, this.current);
    this.aim(feet, cp * this.current, before / Math.max(0.05, this.current), dt);
    return this.current;
  }

  /**
   * Aponta a câmera para a cabeça, baixando a mira e abrindo a lente só o que falta para o corpo caber na tela.
   * @param {THREE.Vector3} feet pés do personagem
   * @param {number} ahead distância horizontal (m) da lente ao corpo
   * @param {number} closer distância do quadro anterior ÷ distância de agora
   * @param {number} dt segundos
   */
  aim(feet, ahead, closer, dt) {
    const { camera, yaw } = this;
    const side = (this.pivot.x - feet.x) * Math.cos(yaw) - (this.pivot.z - feet.z) * Math.sin(yaw);
    // zoom fechado foi pedido pelo jogador: ali a lente não abre para desfazer a aproximação
    const zoomed = THREE.MathUtils.clamp((this.distance - CLOSEST) / (DISTANCE - CLOSEST), 0, 1);
    const widest = THREE.MathUtils.lerp(this.normal, widestLens(camera.aspect), zoomed);
    const view = { ahead, height: camera.position.y - feet.y, side, aspect: camera.aspect, reach: this.body };
    this.lens = easeLens(this.lens, lensFor(view, this.normal, widest), closer, dt);
    camera.rotation.set(lookFor(view, -this.pitch, this.lens), yaw, 0, 'YXZ');
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(this.lens));
    camera.updateProjectionMatrix();
  }
}
