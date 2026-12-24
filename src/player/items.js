/** Coisas soltas no beco que dá para pegar, soltar e chutar: malha, queda, quique e rolagem. */
import * as THREE from 'three';
import { groundAt } from '../world/layout.js';

const GRAVITY = 9.81;
const STEP = 1 / 120;
const UP = new THREE.Vector3(0, 1, 0);

/** Bola de borracha de dois tons. */
function ball(r) {
  const paint = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.55 });
  const group = new THREE.Group();
  group.add(new THREE.Mesh(new THREE.SphereGeometry(r, 28, 20), paint('#c8372d')));
  const band = new THREE.Mesh(new THREE.TorusGeometry(r * 0.985, r * 0.09, 10, 36), paint('#f2ede2'));
  group.add(band);
  return group;
}

/** Garrafa de vidro verde, em pé no eixo y e centrada na origem. */
function bottle(r) {
  const profile = [[0, -0.12], [r, -0.118], [r, 0.02], [r * 0.85, 0.05], [0.014, 0.085], [0.0135, 0.115], [0.016, 0.117], [0.016, 0.125], [0, 0.125]];
  const glass = new THREE.MeshStandardMaterial({ color: '#2f6b3f', roughness: 0.18, metalness: 0.1 });
  return new THREE.Mesh(new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 24), glass);
}

/** Sombra de contato: a do sol perde objetos deste tamanho, e sem ela o item parece flutuar. */
function contact(r) {
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    uniforms: { strength: { value: 0.6 } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float strength; varying vec2 vUv;
      void main() { float d = length(vUv - 0.5) * 2.0; gl_FragColor = vec4(0.0, 0.0, 0.0, strength * (1.0 - smoothstep(0.25, 1.0, d))); }`,
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(r * 3, r * 3).rotateX(-Math.PI / 2), material);
}

/** Pedra irregular, de faces quebradas e base assentada. */
function stone(r) {
  const geometry = new THREE.IcosahedronGeometry(r, 1);
  const at = geometry.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < at.count; i++) {
    v.fromBufferAttribute(at, i);
    // cada canto sai um tanto diferente: quebra as faces iguais do poliedro
    const noise = Math.sin(v.x * 913 + v.y * 487 + v.z * 1259) * 0.5 + 0.5;
    const bump = 0.8 + 0.42 * noise;
    at.setXYZ(i, v.x * bump * 1.35, THREE.MathUtils.clamp(v.y * bump * 0.95, -r, r * 0.8), v.z * bump * 1.05);
  }
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: '#8d877c', roughness: 0.95, flatShading: true }));
}

/**
 * `label` completa "pegar a …"; `r` = raio usado no contato (m); `bounce` = quanto volta no quique;
 * `grip` = atrito com o chão (segura o item em ladeira); `kick` = velocidade com um chute (m/s); `lies` = deita ao cair.
 */
export const ITEMS = [
  { id: 'bola', label: 'bola', make: ball, r: 0.075, bounce: 0.62, grip: 0.1, kick: 8, x: -3.2, side: 0.35 },
  { id: 'garrafa', label: 'garrafa', make: bottle, r: 0.036, bounce: 0.25, grip: 0.3, kick: 5, lies: true, half: 0.125, x: -6.4, side: -0.4 },
  { id: 'pedra', label: 'pedra', make: stone, r: 0.055, bounce: 0.2, grip: 0.7, kick: 4, x: -9.6, side: 0.3 },
];

/** Conjunto dos itens do beco. */
export class Items {
  /**
   * @param {import('three/examples/jsm/math/Octree.js').Octree} octree colisão do cenário
   * @param {{x: number, z: number}[]} path linha central do beco (oeste → leste)
   */
  constructor(octree, path) {
    this.octree = octree;
    this.probe = new THREE.Sphere();
    this.root = new THREE.Group();
    this.all = ITEMS.map((kind) => {
      const mesh = kind.make(kind.r);
      mesh.traverse((o) => { o.castShadow = true; });
      const shade = contact(kind.lies ? kind.r * 2.4 : kind.r);
      this.root.add(mesh, shade);
      const i = Math.max(0, path.findIndex((a, k) => path[k + 1] && a.x <= kind.x && path[k + 1].x > kind.x));
      const t = (kind.x - path[i].x) / (path[i + 1].x - path[i].x);
      const z = path[i].z + (path[i + 1].z - path[i].z) * t + kind.side;
      const home = new THREE.Vector3(kind.x, groundAt(kind.x, z) + kind.r + 0.02, z);
      return { ...kind, mesh, shade, home, velocity: new THREE.Vector3(), resting: false, held: false };
    });
    this.reset();
  }

  /** Devolve tudo ao lugar de origem. */
  reset() {
    for (const item of this.all) {
      item.held = false;
      item.resting = false; // assenta no chão no primeiro instante
      item.velocity.set(0, 0, 0);
      item.mesh.position.copy(item.home);
      item.mesh.quaternion.identity();
      if (item.lies) item.mesh.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
    }
  }

  /** Item solto mais perto dos pés, até `range` metros e na mesma altura do chão; ou `null`. */
  nearest(feet, range) {
    let best = null;
    let least = range;
    for (const item of this.all) {
      const p = item.mesh.position;
      const d = Math.hypot(p.x - feet.x, p.z - feet.z);
      if (item.held || d > least || Math.abs(p.y - feet.y) > 0.5) continue;
      best = item;
      least = d;
    }
    return best;
  }

  /** Solta um item com uma velocidade (m/s). */
  release(item, velocity) {
    item.held = false;
    item.resting = false;
    item.velocity.copy(velocity);
  }

  /** O item encosta no cenário na posição atual? */
  touching(item) {
    this.probe.set(item.mesh.position, item.r);
    return this.octree.sphereIntersect(this.probe);
  }

  /** Mancha escura sob cada item: some na mão e conforme ele sobe. */
  shadows() {
    for (const { mesh, shade, r, held, lies } of this.all) {
      const { x, y, z } = mesh.position;
      const floor = groundAt(x, z);
      const high = y - r - floor;
      shade.visible = !held && high > -0.05 && high < 0.5;
      shade.position.set(x, floor + 0.018, z); // o piso visível do beco fica 1,2 cm acima do colisor
      shade.material.uniforms.strength.value = 0.6 * (1 - Math.max(0, high) / 0.5);
      if (!lies) continue;
      const along = UP.clone().applyQuaternion(mesh.quaternion);
      shade.rotation.y = Math.atan2(along.x, along.z);
      shade.scale.set(0.5, 1, 1.1); // comprida como a garrafa deitada
    }
  }

  /** Queda, quique e rolagem de tudo que está solto. */
  step(dt) {
    for (const item of this.all) {
      if (item.held || item.resting) continue;
      const steps = Math.max(1, Math.ceil(dt / STEP));
      for (let i = 0; i < steps && !item.resting; i++) this.advance(item, dt / steps);
      if (item.mesh.position.y < -30) {
        item.mesh.position.copy(item.home);
        item.velocity.set(0, 0, 0);
      }
    }
    this.shadows();
  }

  /** Um passo curto da física de um item. */
  advance(item, h) {
    const { velocity: v, mesh } = item;
    v.y -= GRAVITY * h;
    mesh.position.addScaledVector(v, h);
    const hit = this.touching(item);
    if (!hit) return;
    mesh.position.addScaledVector(hit.normal, hit.depth);
    const into = v.dot(hit.normal);
    if (into < 0) v.addScaledVector(hit.normal, -into * (1 + (into < -0.6 ? item.bounce : 0)));
    if (hit.normal.y < 0.5) return;
    // rolando: o atrito freia (e segura parado na ladeira) e o item gira conforme anda
    const rolling = Math.hypot(v.x, v.z);
    const speed = Math.max(0, rolling - item.grip * GRAVITY * h);
    if (rolling > 0) { v.x *= speed / rolling; v.z *= speed / rolling; }
    if (speed > 0.01) {
      const axis = new THREE.Vector3(v.z, 0, -v.x).divideScalar(speed);
      mesh.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(axis, (speed * h) / item.r));
    }
    if (item.lies) this.layDown(item, h);
    if (speed < 0.06 && Math.abs(v.y) < 0.2) {
      item.slow = (item.slow || 0) + h;
      if (item.slow > 0.25) { item.resting = true; item.slow = 0; }
    } else item.slow = 0;
  }

  /** Garrafa no chão deita de lado. */
  layDown(item, h) {
    const axis = UP.clone().applyQuaternion(item.mesh.quaternion);
    const flat = axis.clone().setY(0);
    if (flat.lengthSq() < 1e-4) flat.set(1, 0, 0);
    const turn = new THREE.Quaternion().setFromUnitVectors(axis, flat.normalize());
    item.mesh.quaternion.premultiply(new THREE.Quaternion().slerp(turn, 1 - Math.exp(-14 * h)));
  }
}
