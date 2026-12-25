import * as THREE from 'three';
import { BODY } from './character.js';

/** Distância padrão (m): enquadra o corpo de 2 m dos pés à cabeça, inclusive correndo. */
const DISTANCE = 3.66;
/** Folga (m) entre a câmera e qualquer superfície: cobre os cantos do plano próximo da lente. */
const CLEARANCE = 0.18;
/** Na briga a câmera vai para o ombro (m para o lado e para cima), para o corpo não tapar quem está na frente. */
const SHOULDER = { side: 0.62, up: 0.3 };
/** Com o personagem caído: quanto a lente recua e quanto a mira desce (m), para o corpo deitado caber na tela;
 * sem `room` metros livres atrás (beco de través), a câmera sobe até no máximo `steep` (rad). */
const FALLEN = { back: 1.3, down: 1.15, room: 2.9, steep: 1.25 };
/** Passo (m) da varredura: menor que a folga, para não pular telha fina nem muro. */
const STEP = 0.12;

/**
 * Câmera em 3ª pessoa estilo GTA: orbita o personagem e encolhe quando bate em parede
 * (essencial num beco de 2,6 m de largura).
 */
export class CameraRig {
  /**
   * @param {THREE.PerspectiveCamera} camera
   * @param {import('three/examples/jsm/math/Octree.js').Octree[]} obstacles física e peças visíveis (cameraScenery.js)
   * @param {number} yaw yaw inicial (rad)
   */
  constructor(camera, obstacles, yaw) {
    this.camera = camera;
    this.obstacles = obstacles;
    this.yaw = yaw;
    this.pitch = 0.12;
    this.distance = DISTANCE;
    this.current = DISTANCE;
    this.probe = new THREE.Sphere(new THREE.Vector3(), CLEARANCE);
    this.pivot = new THREE.Vector3();
    this.fighting = false;
    this.fallen = false;
    this.climb = 0; // quanto a câmera subiu por falta de espaço (rad)
    this.low = 0; // 0 = de pé, 1 = mirando o corpo no chão
    this.shoulder = 0; // 0 = atrás da cabeça, 1 = no ombro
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
    this.distance = THREE.MathUtils.clamp(this.distance + delta, 1.2, 7);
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

  /** Desloca o centro da câmera para o ombro durante a briga; perto de parede, só até onde cabe. */
  lean(dt) {
    this.shoulder += (Number(this.fighting && !this.fallen) - this.shoulder) * (1 - Math.exp(-4 * dt));
    if (this.shoulder < 0.01) { this.shoulder = 0; return; }
    const head = this.pivot.clone();
    const way = new THREE.Vector3(Math.cos(this.yaw) * SHOULDER.side, SHOULDER.up, -Math.sin(this.yaw) * SHOULDER.side);
    const far = way.length();
    this.pivot.addScaledVector(way.normalize(), this.reach(way, far * this.shoulder));
    if (!this.fits(way, 0)) this.pivot.copy(head);
  }

  /** Direção da cabeça para a câmera, com a inclinação dada (rad). */
  behind(pitch) {
    const flat = Math.cos(pitch);
    return new THREE.Vector3(Math.sin(this.yaw) * flat, Math.sin(pitch), Math.cos(this.yaw) * flat);
  }

  /** Quanto subir (rad) para ver quem caiu quando há parede atrás: a menor subida com espaço, ou a que mais tem. */
  escape() {
    if (!this.fallen) return 0;
    let best = 0, most = 0;
    for (let up = 0; this.pitch + up <= FALLEN.steep; up += 0.12) {
      const free = this.reach(this.behind(this.pitch + up), FALLEN.room);
      if (free >= FALLEN.room) return up;
      if (free > most + 0.05) [best, most] = [up, free];
    }
    return best;
  }

  /**
   * Posiciona a câmera atrás do personagem, sem atravessar paredes.
   * @param {THREE.Vector3} feet pés do personagem
   * @param {number} dt segundos
   * @returns {number} distância efetiva câmera–cabeça
   */
  update(feet, dt) {
    this.pivot.set(feet.x, feet.y + BODY.height - 0.15, feet.z);
    this.lean(dt);
    this.low += (Number(this.fallen) - this.low) * (1 - Math.exp(-5 * dt));
    this.climb += (this.escape() - this.climb) * (1 - Math.exp(-7 * dt));
    const back = this.behind(this.pitch + this.climb);
    const want = this.reach(back, this.distance + FALLEN.back * this.low);
    // encolhe na hora ao encostar, volta devagar
    this.current = want < this.current ? want : this.current + (want - this.current) * Math.min(1, dt * 4);
    this.camera.position.copy(this.pivot).addScaledVector(back, this.current);
    // colado na lente, baixar a mira só mostraria o chão
    const down = FALLEN.down * this.low * THREE.MathUtils.smoothstep(this.current, 0.6, 2);
    this.camera.lookAt(this.pivot.x, this.pivot.y - down, this.pivot.z);
    return this.current;
  }
}
