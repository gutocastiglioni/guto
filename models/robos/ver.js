/** Conferência dos robôs lado a lado (só em dev): /models/robos/ver.html?ids=gepeto,lhama&state=strike&k=0.5&speed=0&yaw=0.5 */
import * as THREE from 'three';
import { Enemy } from '../../src/combat/enemy.js';
import { ROSTER } from '../../src/combat/roster.js';

const q = new URLSearchParams(location.search);
const ids = q.get('ids')?.split(',') ?? Object.keys(ROSTER);
const state = q.get('state') ?? 'chase';
const k = Number(q.get('k') ?? 0.5), speed = Number(q.get('speed') ?? 0), yaw = Number(q.get('yaw') ?? 0.5);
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
sun.position.set(3, 7, 5);
sun.castShadow = true;
sun.shadow.mapSize.setScalar(2048);
Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 5, bottom: -5 });
scene.add(sun);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#8e9296', roughness: 1 }));
floor.receiveShadow = true;
scene.add(floor);
const gap = Number(q.get('gap') ?? 1.05);
const rigs = ids.map((id, i) => {
  const { rig, def } = new Enemy(id, { x: 0, z: 0 }, 0);
  rig.root.position.set((i - (ids.length - 1) / 2) * gap, def.kind === 'drone' ? 1.5 : 0, 0);
  rig.root.rotation.y = yaw;
  scene.add(rig.root);
  return rig;
});
const camera = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, 0.05, 100);
const wide = Math.max(2.6, ids.length * gap + 0.4);
camera.position.set(0, 1.3, Math.max(4.6, wide / camera.aspect / 0.52));
camera.lookAt(0, 0.95, 0);
const fall = state === 'dead' || state === 'down' ? 1 : 0;
window.__robos = { rigs, renderer };
const step = () => {
  for (const rig of rigs) {
    rig.animate(1 / 60, { state, k, ahead: speed, aside: 0, fight: q.has('fight'), fall });
    rig.lights({ warn: state === 'windup' || state === 'strike', off: state === 'dead', flash: 0 });
  }
};
for (let i = 0; i < 90; i++) step(); // já na pose final
renderer.setAnimationLoop(() => {
  if (!q.has('still')) step();
  renderer.render(scene, camera);
});
