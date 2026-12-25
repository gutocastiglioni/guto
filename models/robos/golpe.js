/**
 * Tira de quadros de um golpe (só em dev): /models/robos/golpe.html?id=gepeto&hits=soco,chute&times=0,0.1,0.2&wall=2&yaw=1.2
 * `hits` são dados em sequência antes da tira (o último é o que se vê); `wall` = parede a tantos metros.
 */
import * as THREE from 'three';
import { Octree } from 'three/examples/jsm/math/Octree.js';
import { Enemy } from '../../src/combat/enemy.js';
import { Combat } from '../../src/combat/combat.js';
import { avenuePoint, toAvenue } from '../../src/world/scenery.js';
import { floorAt } from '../../src/combat/arena.js';

const q = new URLSearchParams(location.search);
const id = q.get('id') ?? 'gepeto';
const hits = (q.get('hits') ?? 'soco').split(',');
const times = (q.get('times') ?? '0,0.05,0.12,0.2,0.3,0.45').split(',').map(Number);
const gap = Number(q.get('gap') ?? 1.5), high = Number(q.get('high') ?? 1.35), pace = Number(q.get('speed') ?? 0);
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.9;
document.body.append(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color('#aab4bd');
scene.add(new THREE.HemisphereLight('#dbe9f8', '#b3a48c', 2.1));
const sun = new THREE.DirectionalLight('#fff3df', 3.2);
sun.castShadow = true;
sun.shadow.mapSize.setScalar(2048);
Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 8, bottom: -8 });
scene.add(sun, sun.target);

const [cx, cz] = avenuePoint(0, -5.5); // meio da pista: piso plano, longe de tudo
const floorY = floorAt(cx, cz);
const solid = new THREE.Group();
if (q.has('wall')) {
  const wall = new THREE.Mesh(new THREE.BoxGeometry(8, 3, 0.4), new THREE.MeshStandardMaterial({ color: '#d8d2c4' }));
  wall.position.set(cx, floorY + 1.5, cz - Number(q.get('wall')) - 0.2);
  solid.add(wall);
}
solid.updateMatrixWorld(true);
const octree = new Octree().fromGraphNode(solid);
const blows = { soco: [14, false, high], direto: [14, true, high], chute: [22, true, high - 0.25], fim: [999, true, high], fimsoco: [999, false, high] };
let n = 7;
Math.random = () => (n = (n * 16807) % 2147483647) / 2147483647;

const strips = times.map((t, i) => {
  n = Number(q.get('seed') ?? 7);
  const parts = { player: {}, character: {}, interaction: {}, items: { all: [] }, octree };
  const c = new Combat(parts);
  const enemy = new Enemy(id, { x: cx, z: cz }, 0);
  c.enemies.push(enemy);
  c.root.add(enemy.rig.root);
  const feet = new THREE.Vector3(cx, floorY, cz + 1.3);
  const step = () => {
    const ctx = { feet, octree, crowd: [enemy], turn: false, strike() {}, shoot() {}, clank: (a, s) => c.clank(a, s), fizz() {} };
    if (pace) feet.z += pace / 60;
    enemy.update(1 / 60, ctx);
    c.debris.update(1 / 60, () => {}, (at) => c.smoke.puff(at, 1, 0.2, 0.05));
    c.smoke.update(1 / 60);
    c.sparks.update(1 / 60);
  };
  enemy.go('chase');
  enemy.wait = 99;
  for (let k = 0; k < 40; k++) step();
  hits.filter(Boolean).forEach((h, k, list) => {
    if (!enemy.alive || !blows[h]) return;
    const [damage, heavy, y] = blows[h];
    while (!enemy.open) step();
    const at = enemy.center();
    at.y = enemy.def.kind === 'humanoid' ? enemy.pos.y + y : at.y;
    at.z += enemy.def.radius * 0.5;
    at.x += (Math.random() - 0.5) * 0.3;
    c.land(enemy, damage, { x: 0, z: -1 }, heavy, at);
    const last = k === list.length - 1;
    for (let f = 0; f < (last ? t : 0.5) * 60; f++) step();
  });
  // `act` = depois dos golpes, mostra um estado (windup, strike) ou anda atrás do alvo (walk) com o tempo da tira
  const act = q.get('act');
  if (act) {
    for (let f = 0; f < 200; f++) step();
    if (act === 'walk') { feet.set(cx, floorY, enemy.pos.z + 60); for (let f = 0; f < 30 + t * 60; f++) step(); }
    else { feet.z = enemy.pos.z + 1.1; for (let f = 0; f < 60; f++) step(); enemy.go(act); for (let f = 0; f < t * 60; f++) step(); }
    for (const x of c.debris.all) x.node.visible = false;
  }
  const group = new THREE.Group();
  group.add(c.root);
  if (solid.children[0]) group.add(solid.children[0].clone());
  // de lado: a direção do golpe vai para a direita da tela
  group.position.set(-cx, -floorY, -(q.has('pin') ? enemy.pos.z : cz)); // `pin` = a tira acompanha o robô
  const turn = new THREE.Group();
  turn.rotation.y = Number(q.get('yaw') ?? -1.2);
  turn.position.x = (i - (times.length - 1) / 2) * gap;
  turn.add(group);
  scene.add(turn);
  return { enemy, c };
});
const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#8e9296', roughness: 1 }));
floor.receiveShadow = true;
scene.add(floor);
sun.position.set(3, 7, 5);
const camera = new THREE.PerspectiveCamera(28, innerWidth / innerHeight, 0.05, 100);
const wide = times.length * gap + 0.8;
const tall = Number(q.get('tall') ?? 2.3);
camera.position.set(0, 1.5, Math.max(tall, wide / camera.aspect) / 0.498);
camera.lookAt(0, tall / 2 - 0.15, 0);
renderer.render(scene, camera);
window.__tira = strips.map(({ enemy, c }) => `${enemy.state} hp${enemy.hp} caiu:${enemy.rig.lost.size} placas:${enemy.rig.plates.size} soltas:${c.debris.all.length} z:${(enemy.pos.z - cz).toFixed(2)}`);
