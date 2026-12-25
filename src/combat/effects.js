/** Efeitos da luta: faíscas, fumaça, tiros dos drones e a plaquinha de nome e HP sobre cada robô. */
import * as THREE from 'three';
import { drawn } from './parts.js';

const SPARKS = 140;
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);

/** Faíscas: um só desenho com lugares reaproveitados. */
export class Sparks {
  constructor() {
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.014, 0.014, 0.07), new THREE.MeshBasicMaterial({ toneMapped: false }), SPARKS);
    this.mesh.frustumCulled = false;
    this.all = Array.from({ length: SPARKS }, () => ({ life: 0, p: new THREE.Vector3(), v: new THREE.Vector3() }));
    this.next = 0;
    for (let i = 0; i < SPARKS; i++) { this.mesh.setMatrixAt(i, HIDDEN); this.mesh.setColorAt(i, new THREE.Color('#fff')); }
    this.body = new THREE.Object3D();
  }

  /** Solta `n` faíscas em `at`. */
  burst(at, n, color) {
    const tint = new THREE.Color(color);
    for (let i = 0; i < n; i++) {
      const s = this.all[this.next];
      s.life = 0.25 + Math.random() * 0.35;
      s.p.copy(at);
      s.v.randomDirection().multiplyScalar(1.5 + Math.random() * 4);
      s.v.y += 1.6;
      this.mesh.setColorAt(this.next, i % 3 ? tint : new THREE.Color('#fff4d0'));
      this.next = (this.next + 1) % SPARKS;
    }
    this.mesh.instanceColor.needsUpdate = true;
  }

  update(dt) {
    let live = false;
    this.all.forEach((s, i) => {
      if (s.life <= 0) return;
      live = true;
      s.life -= dt;
      s.v.y -= 11 * dt;
      s.p.addScaledVector(s.v, dt);
      if (s.life <= 0) { this.mesh.setMatrixAt(i, HIDDEN); return; }
      this.body.position.copy(s.p);
      this.body.lookAt(s.p.clone().add(s.v));
      this.body.scale.setScalar(Math.min(1, s.life * 5));
      this.body.updateMatrix();
      this.mesh.setMatrixAt(i, this.body.matrix);
    });
    if (live) this.mesh.instanceMatrix.needsUpdate = true;
  }

  clear() {
    for (const [i, s] of this.all.entries()) { s.life = 0; this.mesh.setMatrixAt(i, HIDDEN); }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

const PUFFS = 90;

/** Fumaça: um só desenho de pontos macios que sobem, crescem e somem. */
export class Smoke {
  constructor() {
    const geometry = new THREE.BufferGeometry();
    this.place = new THREE.BufferAttribute(new Float32Array(PUFFS * 3), 3);
    this.look = new THREE.BufferAttribute(new Float32Array(PUFFS * 2), 2); // tamanho (m) e opacidade
    geometry.setAttribute('position', this.place);
    geometry.setAttribute('look', this.look);
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: `attribute vec2 look; varying float vAlpha;
        void main() { vAlpha = look.y; vec4 p = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p;
          gl_PointSize = min(220.0, look.x * 620.0 / max(0.3, -p.z)); }`,
      fragmentShader: `varying float vAlpha;
        void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vec3(0.17), vAlpha * pow(max(0.0, 1.0 - d), 1.4)); }`,
    });
    this.mesh = new THREE.Points(geometry, material);
    this.mesh.frustumCulled = false;
    this.all = Array.from({ length: PUFFS }, () => ({ life: 0, span: 1, size: 0, thick: 0, p: new THREE.Vector3(), v: new THREE.Vector3() }));
    this.next = 0;
  }

  /** Solta `n` tufos em `at`; `size` em metros. */
  puff(at, n, size = 0.2, thick = 0.4) {
    for (let i = 0; i < n; i++) {
      const s = this.all[this.next];
      this.next = (this.next + 1) % PUFFS;
      s.span = s.life = 0.7 + Math.random() * 0.8;
      s.size = size * (0.7 + Math.random() * 0.6);
      s.thick = thick;
      s.v.randomDirection().multiplyScalar(size * 1.4);
      s.v.y = 0.35 + Math.random() * 0.4;
      s.p.copy(at).addScaledVector(s.v, 0.1);
    }
  }

  update(dt) {
    this.all.forEach((s, i) => {
      if (s.life <= 0) return;
      s.life -= dt;
      s.v.multiplyScalar(Math.exp(-dt * 1.2));
      s.p.addScaledVector(s.v, dt);
      const k = Math.max(0, s.life / s.span);
      this.place.setXYZ(i, s.p.x, s.p.y, s.p.z);
      this.look.setXY(i, s.size * (2.2 - 1.2 * k), s.thick * k);
      this.place.needsUpdate = this.look.needsUpdate = true;
    });
  }

  clear() {
    this.all.forEach((s, i) => { s.life = 0; this.look.setXY(i, 0, 0); });
    this.look.needsUpdate = true;
  }
}

const SHOT = { speed: 7.5, life: 2.4, r: 0.07 };
const shotShape = new THREE.SphereGeometry(SHOT.r, 14, 10);

/** Tiros de energia: andam em linha reta e somem na parede. */
export class Shots {
  constructor(octree) {
    this.octree = octree;
    this.root = new THREE.Group();
    this.all = [];
    this.probe = new THREE.Sphere(new THREE.Vector3(), SHOT.r);
  }

  /** Atira de `from` para `to`. */
  fire(from, to, color, damage) {
    const mesh = new THREE.Mesh(shotShape, new THREE.MeshBasicMaterial({ color, toneMapped: false }));
    mesh.position.copy(from);
    const v = to.clone().sub(from).normalize().multiplyScalar(SHOT.speed);
    mesh.lookAt(to);
    mesh.scale.set(1, 1, 2.4);
    this.root.add(mesh);
    this.all.push({ mesh, v, damage, color, life: SHOT.life });
  }

  /**
   * @param {number} dt segundos
   * @param {(shot: object) => boolean} touches acertou o jogador?
   * @param {(at: THREE.Vector3, color: string) => void} onEnd fim do tiro (faíscas)
   */
  update(dt, touches, onEnd) {
    for (const shot of [...this.all]) {
      // passos curtos: o tiro não pula parede nem corpo num quadro lento
      const steps = Math.ceil((SHOT.speed * dt) / 0.12);
      shot.life -= dt;
      for (let i = 0; i < steps && shot.life > 0; i++) {
        shot.mesh.position.addScaledVector(shot.v, dt / steps);
        this.probe.center.copy(shot.mesh.position);
        if (touches(shot) || this.octree.sphereIntersect(this.probe)) {
          shot.life = 0;
          onEnd(shot.mesh.position, shot.color);
        }
      }
      if (shot.life <= 0) this.remove(shot);
    }
  }

  remove(shot) {
    shot.mesh.removeFromParent();
    shot.mesh.material.dispose();
    this.all.splice(this.all.indexOf(shot), 1);
  }

  clear() { for (const shot of [...this.all]) this.remove(shot); }
}

const [TAG_W, TAG_H] = [256, 60];

/** Plaquinha de nome e HP, sempre de frente para a câmera. */
export class Tag {
  constructor(enemy) {
    this.enemy = enemy;
    this.shown = -1;
    this.map = drawn(TAG_W, TAG_H, (c) => { this.c = c; });
    this.sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.map, transparent: true, depthWrite: false, toneMapped: false }));
    this.sprite.scale.set(0.85, (0.85 * TAG_H) / TAG_W, 1);
  }

  update() {
    const { enemy, sprite } = this;
    sprite.visible = enemy.alive && enemy.state !== 'enter' && !enemy.def.boss; // o chefe tem barra própria no topo
    sprite.position.set(enemy.pos.x, enemy.pos.y + (enemy.def.kind === 'drone' ? enemy.fly + 0.42 : enemy.height + 0.24), enemy.pos.z);
    if (!this.c || this.shown === enemy.hp) return;
    this.shown = enemy.hp;
    const { c } = this;
    const k = enemy.hp / enemy.def.hp;
    c.clearRect(0, 0, TAG_W, TAG_H);
    Object.assign(c, { font: '700 27px system-ui, sans-serif', textAlign: 'center', textBaseline: 'middle', lineWidth: 6, lineJoin: 'round', strokeStyle: 'rgba(0,0,0,0.75)', fillStyle: '#fff' });
    c.strokeText(enemy.def.name, TAG_W / 2, 18, TAG_W - 12);
    c.fillText(enemy.def.name, TAG_W / 2, 18, TAG_W - 12);
    c.fillStyle = 'rgba(0,0,0,0.7)';
    c.fillRect(28, 38, 200, 16);
    c.fillStyle = k > 0.5 ? '#5fd38a' : k > 0.25 ? '#f0b63c' : '#f0564a';
    c.fillRect(31, 41, 194 * k, 10);
    this.map.needsUpdate = true;
  }

  dispose() {
    this.sprite.removeFromParent();
    this.sprite.material.dispose();
    this.map?.dispose();
  }
}
