/** Peças dos robôs: carcaças arredondadas, membros torneados, rosto aceso e a conta das pernas. */
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const WHITE = '#eef0f1';
export const GREY = '#b9bec3';

/** Carcaça arredondada de w × h × d m; `p` menor que 1 deixa as faces mais planas. */
export function shell(w, h, d, p = 0.7) {
  const geometry = new THREE.SphereGeometry(1, 28, 20);
  geometry.deleteAttribute('uv');
  geometry.deleteAttribute('normal');
  const at = geometry.attributes.position;
  const bend = (v, size) => (Math.sign(v) * Math.abs(v) ** p * size) / 2;
  for (let i = 0; i < at.count; i++) at.setXYZ(i, bend(at.getX(i), w), bend(at.getY(i), h), bend(at.getZ(i), d));
  const smooth = mergeVertices(geometry, 1e-5);
  smooth.computeVertexNormals();
  return smooth;
}

/** Membro torneado que desce da junta (y = 0) até -len, com raio r0 em cima, `mid` no meio e r1 embaixo. */
export function limb(len, r0, mid, r1) {
  const profile = [[0, -len], [r1 * 0.75, -len], [r1, -len + r1 * 0.35], [(mid + r1) / 2, -len * 0.7], [mid, -len * 0.4], [r0, -r0 * 0.45], [r0 * 0.75, 0], [0, 0]];
  return new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 20);
}

/** Junta: cilindro deitado no eixo x. */
export const axle = (r, w) => new THREE.CylinderGeometry(r, r, w, 18).rotateZ(Math.PI / 2);

/**
 * Funde peças rígidas numa malha só (uma chamada de desenho por osso).
 * @param {[THREE.BufferGeometry, string, number[]?, number[]?][]} list geometria, cor, posição e giro
 */
export function fuse(list) {
  const move = new THREE.Matrix4();
  return mergeGeometries(list.map(([source, color, [x, y, z] = [0, 0, 0], [rx, ry, rz] = [0, 0, 0]]) => {
    const g = source.index ? source.toNonIndexed() : source.clone();
    g.deleteAttribute('uv');
    g.applyMatrix4(move.makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z));
    const tint = new THREE.Color(color);
    const colors = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) tint.toArray(colors, i);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return g;
  }));
}

/** Tela desenhada por `paint(ctx)`; `null` onde não há documento (testes no Node). */
export function drawn(w, h, paint) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  paint(canvas.getContext('2d'));
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** Olhos: dois traços iguais, um de cada lado do centro. */
const EYES = {
  dots(c, x) { c.beginPath(); c.ellipse(x, 64, 13, 19, 0, 0, 7); c.fill(); },
  smile(c, x) { c.beginPath(); c.arc(x, 74, 19, Math.PI * 1.1, Math.PI * 1.9); c.stroke(); },
  diamond(c, x) { c.beginPath(); c.moveTo(x, 38); c.quadraticCurveTo(x + 3, 61, x + 24, 64); c.quadraticCurveTo(x + 3, 67, x, 90); c.quadraticCurveTo(x - 3, 67, x - 24, 64); c.quadraticCurveTo(x - 3, 61, x, 38); c.fill(); },
  wave(c, x) { c.beginPath(); c.moveTo(x - 24, 66); c.quadraticCurveTo(x - 12, 46, x, 64); c.quadraticCurveTo(x + 12, 82, x + 24, 62); c.stroke(); },
  cross(c, x) { c.beginPath(); c.moveTo(x - 16, 48); c.lineTo(x + 16, 80); c.moveTo(x + 16, 48); c.lineTo(x - 16, 80); c.stroke(); },
  line(c, x) { c.fillRect(x - 24, 57, 48, 13); },
  ring(c, x) { c.beginPath(); c.arc(x, 64, 17, 0, 7); c.stroke(); },
  angry(c, x) { const s = Math.sign(x - 128); c.beginPath(); c.moveTo(x + s * 26, 44); c.lineTo(x - s * 22, 64); c.lineTo(x - s * 16, 80); c.lineTo(x + s * 22, 74); c.fill(); },
};
export const ALERT = '#ff3b30';

const faces = new Map();
/** Textura do rosto na cor pedida. */
function faceTexture(style, color) {
  const key = style + color;
  if (!faces.has(key)) {
    faces.set(key, drawn(256, 256, (c) => {
      Object.assign(c, { fillStyle: color, strokeStyle: color, lineWidth: 12, lineCap: 'round', shadowColor: color, shadowBlur: 12 });
      c.translate(128, 122);
      c.scale(1.25, 1.45);
      c.translate(-128, -64);
      for (const x of [82, 174]) EYES[style](c, x);
    }));
  }
  return faces.get(key);
}

/** Frente de uma carcaça, um fio maior que ela, com a imagem projetada de frente. */
function film(w, h, d, p) {
  const front = shell(w * 1.015, h * 1.015, d * 1.02, p).toNonIndexed();
  const { position, normal } = front.attributes;
  const pos = [], uv = [];
  for (let i = 0; i < position.count; i += 3) {
    if (normal.getZ(i) + normal.getZ(i + 1) + normal.getZ(i + 2) < 0.9) continue;
    for (let j = i; j < i + 3; j++) {
      pos.push(position.getX(j), position.getY(j), position.getZ(j));
      uv.push(position.getX(j) / w + 0.5, position.getY(j) / h + 0.5);
    }
  }
  front.dispose();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return geometry;
}

/** Rosto aceso: película curva sobre o visor; `alert(true)` deixa os olhos vermelhos (vai atacar). */
export class Face {
  /**
   * @param {{face: string, accent: string}} def
   * @param {number[]} size largura, altura, profundidade e curva (`p`) do visor, as mesmas da carcaça dele
   */
  constructor(def, size) {
    this.calm = faceTexture(def.face, def.accent);
    this.angry = faceTexture(def.face === 'smile' ? 'angry' : def.face, ALERT);
    this.material = new THREE.MeshBasicMaterial({ map: this.calm, transparent: true, depthWrite: false, toneMapped: false });
    this.mesh = new THREE.Mesh(kit(`film${size}`, () => film(...size)), this.material);
  }

  alert(on) { this.material.map = on ? this.angry : this.calm; }

  dispose() { this.material.dispose(); }
}

/**
 * Perna de duas peças: ângulos para o pé chegar ao alvo.
 * @param {number} a comprimento da coxa (m)
 * @param {number} b comprimento da canela (m)
 * @param {number} z pé à frente do quadril (m)
 * @param {number} y pé em relação ao quadril (m, negativo = abaixo)
 * @param {number} [side] 1 = joelho para a frente; -1 = para trás
 * @returns {{hip: number, knee: number}} giros em x (rad)
 */
export function legAngles(a, b, z, y, side = 1) {
  const d = Math.min(a + b - 1e-4, Math.max(Math.abs(a - b) + 1e-3, Math.hypot(z, y)));
  const cos = (p, q, r) => Math.acos(Math.min(1, Math.max(-1, (p * p + q * q - r * r) / (2 * p * q))));
  const top = cos(a, d, b);
  return { hip: Math.atan2(-z, -y) - side * top, knee: side * (Math.PI - cos(a, b, d)) };
}

/**
 * Onde está um pé no ciclo da passada: apoiado, recua na velocidade do corpo; no ar, volta por cima.
 * @param {number} u fase 0..1
 * @param {number} step comprimento do apoio (m)
 * @param {number} lift altura do pé no ar (m)
 * @returns {{along: number, up: number}}
 */
export function footAt(u, step, lift) {
  const t = u - Math.floor(u);
  if (t < STANCE) return { along: step * (0.5 - t / STANCE), up: 0 };
  const k = (t - STANCE) / (1 - STANCE);
  return { along: step * (k * k * (3 - 2 * k) - 0.5), up: Math.sin(Math.PI * k) * lift };
}
/** Parte do ciclo com o pé no chão. */
export const STANCE = 0.6;

/** Material da carcaça, um por robô (pisca quando ele apanha). */
export const bodyMaterial = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.05, emissive: '#ffffff', emissiveIntensity: 0 });

/** Base comum dos três corpos: material próprio, malhas por osso e limpeza. */
export class Rig {
  constructor(def) {
    this.def = def;
    this.root = new THREE.Group();
    this.tilt = new THREE.Group(); // tomba o corpo inteiro ao cair
    this.tilt.scale.setScalar(def.scale);
    this.root.add(this.tilt);
    this.material = bodyMaterial();
    this.glow = new THREE.MeshBasicMaterial({ color: def.accent, toneMapped: false });
    this.phase = 0;
    this.time = Math.random() * 10;
  }

  /** Osso com sua peça rígida (e a parte acesa, se houver). */
  bone(parent, x, y, z, geometry, light) {
    const node = new THREE.Group();
    node.position.set(x, y, z);
    if (geometry) {
      const mesh = new THREE.Mesh(geometry, this.material);
      mesh.castShadow = true;
      node.add(mesh);
    }
    if (light) node.add(new THREE.Mesh(light, this.glow));
    parent.add(node);
    return node;
  }

  /** Luzes: `warn` = vai atacar; `off` = desligado; `flash` 0..1 = acabou de apanhar. */
  lights({ warn, off, flash }) {
    this.face.alert(warn);
    this.face.mesh.visible = !off;
    this.glow.color.set(off ? '#22262a' : warn ? ALERT : this.def.accent);
    this.material.emissiveIntensity = flash * 0.3;
  }

  /** Libera só o que é deste robô; as malhas são compartilhadas. */
  dispose() {
    this.root.removeFromParent();
    this.material.dispose();
    this.glow.dispose();
    this.face.dispose();
  }
}

const kits = new Map();
/** Malhas de um corpo, montadas uma vez por cor de acabamento. */
export function kit(name, build) {
  if (!kits.has(name)) kits.set(name, build());
  return kits.get(name);
}
