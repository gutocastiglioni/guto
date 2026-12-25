/** Base dos três corpos: ossos, molas que cedem ao golpe, placas que soltam e o corpo mole do arremesso. */
import * as THREE from 'three';
import { ALERT, plant } from './parts.js';
import { Soft, turnOf } from './physics.js';

/** Material da carcaça, um por robô (pisca quando ele apanha). */
const bodyMaterial = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.05, emissive: '#ffffff', emissiveIntensity: 0 });

const SPRING = { stiff: 95, damp: 9.5 }; // volta ao lugar em ~0,5 s, passando um pouco do ponto
const MOST = 1.15; // quanto uma junta cede (rad)
const LAG = 0.55; // quanto a peça de fora fica para trás quando a de dentro é empurrada
const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
const turn = new THREE.Quaternion(), back = new THREE.Quaternion();
const EAST = new THREE.Vector3(1, 0, 0);

export class Rig {
  constructor(def) {
    this.def = def;
    this.root = new THREE.Group();
    this.frame = new THREE.Group(); // tamanho do corpo
    this.frame.scale.setScalar(def.scale);
    this.root.add(this.frame);
    this.material = bodyMaterial();
    this.glow = new THREE.MeshBasicMaterial({ color: def.accent, toneMapped: false });
    this.phase = 0;
    this.time = Math.random() * 10;
    this.springs = new Map(); // osso → mola
    this.plates = new Map(); // osso → placa ainda inteira
    this.lost = new Set(); // ossos que já caíram
    this.soles = []; // [osso, altura mínima, ponto dele] que não podem atravessar o piso ao levantar
    this.gait = { ahead: 0, aside: 0 }; // velocidade que os pés acompanham (m/s)
    this.wounds = []; // ossos com o miolo à mostra (soltam faísca)
    this.knock = { p: new THREE.Vector3(), v: new THREE.Vector3() }; // o corpo todo cede com os pés no lugar
  }

  /**
   * Osso com sua peça rígida (e a parte acesa, se houver).
   * @param {THREE.BufferGeometry|{full: THREE.BufferGeometry, bare: THREE.BufferGeometry, shards: THREE.BufferGeometry[]}} [geometry] peça simples ou blindada
   */
  bone(parent, x, y, z, geometry, light) {
    const node = new THREE.Group();
    node.position.set(x, y, z);
    if (geometry) {
      const mesh = new THREE.Mesh(geometry.full ?? geometry, this.material);
      mesh.castShadow = true;
      node.add(mesh);
      if (geometry.bare) this.plates.set(node, { mesh, ...geometry });
    }
    if (light) node.add(new THREE.Mesh(light, this.glow));
    parent.add(node);
    return node;
  }

  /** Junta que cede ao golpe; `mid` = meio da peça, no espaço do osso; `give` = quanto ela cede. */
  spring(node, mid, give = 1) {
    this.springs.set(node, { node, mid: new THREE.Vector3(...mid), give, p: new THREE.Vector3(), v: new THREE.Vector3(), rest: new THREE.Vector3(), ...SPRING });
  }

  /** Osso cujo meio está mais perto do ponto do golpe. */
  nearest(at, nodes = this.springs.keys()) {
    let best = null, least = Infinity;
    for (const node of nodes) {
      const mid = this.springs.get(node)?.mid;
      const d = (mid ? node.localToWorld(a.copy(mid)) : node.getWorldPosition(a)).distanceTo(at);
      if (d < least && !this.lost.has(node)) { least = d; best = node; }
    }
    return best;
  }

  /**
   * Pancada: a junta mais perto cede para o lado do golpe, as de dentro acompanham e as de fora ficam para trás.
   * @param {THREE.Vector3} at ponto do golpe no mundo
   * @param {{x: number, z: number}} dir direção do golpe
   * @param {number} power 1 = soco
   */
  jolt(at, dir, power) {
    this.root.updateWorldMatrix(true, true);
    const hit = this.nearest(at);
    if (!hit) return;
    const path = new Map(); // osso → quanto da pancada chega nele
    for (let node = hit, k = 1; node && node !== this.frame; node = node.parent, k *= 0.62) if (this.springs.has(node)) path.set(node, k);
    for (const [node, k] of path) {
      const s = this.springs.get(node);
      // alavanca do eixo da junta até o ponto; nunca curta demais, senão o golpe no pescoço não vira a cabeça
      node.getWorldPosition(a);
      node.localToWorld(b.copy(s.mid)).lerp(at, 0.5).sub(a);
      if (b.length() < 0.12) b.setLength(0.12);
      c.set(dir.x, 0.12, dir.z);
      b.cross(c).clampLength(0.05, 0.4).multiplyScalar(52 * power * k * s.give);
      this.kick(node, b);
    }
    for (const [node, s] of this.springs) {
      if (path.has(node) || !path.has(node.parent)) continue;
      const { v } = this.springs.get(node.parent);
      s.v.addScaledVector(v, -LAG * s.give); // chicote: a peça solta demora a ir junto
    }
    a.set(dir.x, 0, dir.z).applyQuaternion(this.root.getWorldQuaternion(back).invert());
    this.knock.v.addScaledVector(a, 1.5 * power);
    this.knock.v.y -= 0.5 * power;
  }

  /** Soma um giro (eixo do mundo, rad/s) à mola de um osso. */
  kick(node, spin) {
    node.parent.getWorldQuaternion(back).invert();
    this.springs.get(node).v.add(spin.applyQuaternion(back));
  }

  /** Avança as molas; `pull` = aceleração do corpo (m/s², espaço do corpo), que faz braços e cabeça atrasarem. */
  flex(dt, pull) {
    const steps = Math.max(1, Math.ceil(dt / 0.012)), h = dt / steps;
    for (let i = 0; i < steps; i++) {
      for (const s of this.springs.values()) {
        s.v.addScaledVector(s.p, -s.stiff * h).addScaledVector(s.rest, s.stiff * h);
        s.v.x -= pull.z * 0.55 * s.give * h;
        s.v.z += pull.x * 0.55 * s.give * h;
        s.v.multiplyScalar(Math.exp(-s.damp * h));
        s.p.addScaledVector(s.v, h).clampLength(0, MOST);
      }
      const { p, v } = this.knock;
      v.addScaledVector(p, -120 * h).multiplyScalar(Math.exp(-11 * h));
      p.addScaledVector(v, h).clampLength(0, 0.2);
    }
  }

  /** Aplica a mola de um osso sobre a pose dele. */
  bend(node) {
    const { p } = this.springs.get(node);
    const angle = p.length();
    if (angle > 1e-4) node.quaternion.premultiply(turn.setFromAxisAngle(a.copy(p).divideScalar(angle), angle));
  }

  /** Junta quebrada: fica pendurada para um lado e balança. */
  dangle(node, rest) {
    Object.assign(this.springs.get(node), { stiff: 26, damp: 2.2, give: 1.5 });
    this.springs.get(node).rest.set(...rest);
  }

  /**
   * Arranca a placa de um osso.
   * @returns {THREE.Object3D[]} as cascas, já no lugar delas no mundo
   */
  shed(node) {
    const plate = this.plates.get(node);
    if (!plate) return [];
    this.plates.delete(node);
    this.wounds.push(node);
    plate.mesh.geometry = plate.bare;
    this.strip(node, false);
    node.updateWorldMatrix(true, false);
    return plate.shards.map((geometry) => {
      const shard = new THREE.Group();
      const mesh = new THREE.Mesh(geometry, this.material);
      mesh.castShadow = true;
      shard.add(mesh);
      node.matrixWorld.decompose(shard.position, shard.quaternion, shard.scale);
      return shard;
    });
  }

  /** Solta um osso inteiro, com tudo que ainda está preso nele. */
  detach(node) {
    if (this.lost.has(node)) return [];
    node.traverse((o) => { this.lost.add(o); this.plates.delete(o); });
    this.wounds = this.wounds.filter((w) => !this.lost.has(w));
    this.strip(node, true);
    node.updateWorldMatrix(true, true);
    if (node.parent !== this.frame) this.wounds.push(node.parent);
    const [p, q, s] = [new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3()];
    node.matrixWorld.decompose(p, q, s);
    node.removeFromParent();
    node.position.copy(p);
    node.quaternion.copy(q);
    node.scale.copy(s);
    return [node];
  }

  /** Tira do osso o que só existe com o robô inteiro (rosto aceso, nome no peito). */
  strip(node, whole) {
    if (whole && node.getObjectById(this.face.mesh.id)) this.face.mesh.removeFromParent();
    if (this.print && node.getObjectById(this.print.id)) this.print.removeFromParent();
  }

  /**
   * Corpo mole a partir da pose atual, já com a velocidade do arremesso.
   * @param {object} octree
   * @param {(p: THREE.Vector3) => THREE.Vector3} speedAt velocidade inicial de cada ponto
   */
  limp(octree, speedAt) {
    this.root.updateWorldMatrix(true, true);
    const { points, sticks, chains, core, joints } = this.skeleton();
    const names = Object.keys(points).filter((n) => !this.lost.has(points[n][0]));
    const at = (n) => names.indexOf(n);
    const list = names.map((n) => {
      const [node, offset, r] = points[n];
      const p = node.localToWorld(new THREE.Vector3(...offset));
      return { p, v: speedAt(p), r: r * this.def.scale };
    });
    const both = sticks.filter(([p, q]) => at(p) >= 0 && at(q) >= 0).map(([p, q, least]) => [at(p), at(q), least]);
    this.soft = new Soft(octree, list, both, (all) => joints?.((n) => all[at(n)]?.p));
    const kept = chains.filter(({ to }) => at(to) >= 0);
    this.soft.pose = { names, core, chains: kept, was: new Map(kept.map(({ node }) => [node, node.getWorldQuaternion(new THREE.Quaternion())])) };
  }

  /** Leva os ossos ao corpo mole. */
  follow() {
    const { soft } = this;
    const { names, core, chains, was } = soft.pose;
    const P = Object.fromEntries(names.map((n, i) => [n, soft.at(i)]));
    const world = new Map(), place = new Map(); // osso → giro e lugar no mundo
    this.frame.updateWorldMatrix(true, false);
    const { node, position, quaternion } = core(P);
    this.frame.getWorldQuaternion(back);
    node.position.copy(this.frame.worldToLocal(position));
    node.quaternion.copy(back.clone().invert().multiply(quaternion));
    world.set(node, quaternion);
    place.set(node, position);
    for (const { node: bone, to, rest, turned } of chains) {
      const parent = world.get(bone.parent);
      const start = bone.position.clone().multiplyScalar(this.def.scale).applyQuaternion(parent).add(place.get(bone.parent));
      place.set(bone, start);
      let q;
      if (turned) q = turned(P);
      else {
        b.subVectors(P[to], start).normalize();
        // segue o giro que o osso já tinha, para não virar de uma vez em torno dele mesmo
        const last = was.get(bone);
        a.set(...rest).normalize().applyQuaternion(last);
        q = new THREE.Quaternion().setFromUnitVectors(a, b).multiply(last);
        // e volta aos poucos ao alinhamento com o corpo, quando dá para saber qual é
        c.copy(EAST).applyQuaternion(parent);
        const along = c.dot(b);
        c.addScaledVector(b, -along);
        if (c.lengthSq() > 0.05) q.slerp(turnOf(c, b).multiply(turnOf(EAST, a.set(...rest)).invert()), 0.12 * (1 - along * along));
      }
      was.set(bone, q);
      world.set(bone, q);
      bone.quaternion.copy(parent.clone().invert().multiply(q));
    }
    return { position: this.frame.localToWorld(node.position.clone()), quaternion };
  }

  /** Guarda a pose caída para levantar a partir dela. Chamar depois de pôr `root` no lugar novo. */
  firm({ position, quaternion }) {
    this.root.updateWorldMatrix(true, true);
    const core = this.core;
    core.position.copy(this.frame.worldToLocal(position.clone()));
    core.quaternion.copy(this.frame.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(quaternion));
    this.fallen = new Map(this.moving.filter((n) => !this.lost.has(n)).map((n) => [n, { p: n.position.clone(), q: n.quaternion.clone() }]));
    this.landed = this.standing().map((leg) => ({ leg, foot: this.within(leg.lower, [0, -leg.b, 0]) }));
    this.soft = null;
    for (const s of this.springs.values()) { s.v.set(0, 0, 0); s.p.set(0, 0, 0); }
  }

  /** Mistura a pose caída com a de agora; `k` = 1 ainda no chão, 0 já de pé. */
  settle(k) {
    if (!this.fallen) return;
    if (k <= 0) { this.fallen = null; return; }
    const feet = this.landed.map(({ leg, foot }) => this.within(leg.lower, [0, -leg.b, 0]).lerp(foot, k));
    const thighs = new Set(this.landed.flatMap(({ leg }) => [leg.upper, leg.lower]));
    for (const [node, was] of this.fallen) {
      if (thighs.has(node)) continue;
      node.position.lerp(was.p, k);
      glide(node.quaternion, was.q, k, was);
    }
    // os pés vão pelo chão até o lugar deles, e o corpo sobe por cima
    const early = Math.max(0, (k - 0.7) / 0.3);
    this.landed.forEach(({ leg }, i) => {
      plant(this.core, leg, feet[i].x, feet[i].y, feet[i].z);
      for (const node of [leg.upper, leg.lower]) glide(node.quaternion, this.fallen.get(node).q, early, this.fallen.get(node));
    });
    this.clear();
  }

  /** Pernas que ainda estão no corpo. */
  standing() { return (this.legs ?? []).filter(({ upper }) => !this.lost.has(upper)); }

  /** Onde está um ponto de um osso, no espaço do corpo (y = 0 é o piso). */
  within(node, offset) {
    const p = new THREE.Vector3(...offset);
    for (let o = node; o !== this.frame; o = o.parent) p.applyQuaternion(o.quaternion).add(o.position);
    return p;
  }

  /** Sobe o corpo o bastante para nada atravessar o piso. */
  clear() {
    let up = 0;
    for (const [node, least, offset = [0, 0, 0]] of this.soles) {
      if (this.lost.has(node)) continue;
      up = Math.max(up, least - this.within(node, offset).y);
    }
    this.core.position.y += up;
  }

  /** Velocidade para as pernas: segue a do corpo sem trancos, para o pé não saltar quando um golpe a inverte. */
  stride(dt, { ahead, aside }) {
    const k = 1 - Math.exp(-dt * 13);
    this.gait.ahead += (ahead - this.gait.ahead) * k;
    this.gait.aside += (aside - this.gait.aside) * k;
    return this.gait;
  }

  /** Luzes: `warn` = vai atacar; `off` = desligado; `flash` 0..1 = acabou de apanhar. */
  lights({ warn, off, flash }) {
    this.face.alert(warn);
    this.face.mesh.visible = !off;
    this.glow.color.set(off ? '#22262a' : warn ? ALERT : this.def.accent);
    this.material.emissiveIntensity = flash * 0.12;
  }

  /** Libera só o que é deste robô; as malhas são compartilhadas. */
  dispose() {
    this.root.removeFromParent();
    this.material.dispose();
    this.glow.dispose();
    this.face.dispose();
  }
}

/**
 * Leva `now` até `from` na fração `k`, sempre pelo mesmo lado: trocar de lado no meio viraria o osso de uma vez.
 * @param {{last?: THREE.Quaternion}} memory pose do quadro anterior deste osso
 */
function glide(now, from, k, memory) {
  const to = now.clone();
  if (to.dot(memory.last ?? from) < 0) to.set(-to.x, -to.y, -to.z, -to.w);
  memory.last = to;
  const half = Math.acos(Math.min(1, Math.max(-1, to.dot(from))));
  const sin = Math.sin(half);
  if (sin < 1e-3) return;
  const [i, j] = [Math.sin((1 - k) * half) / sin, Math.sin(k * half) / sin];
  now.set(to.x * i + from.x * j, to.y * i + from.y * j, to.z * i + from.z * j, to.w * i + from.w * j).normalize();
}
