/** Visualizador do personagem riggado: carrega o GLB no three.js e exercita os ossos. */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import modelUrl from './personagem.glb?url';

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
document.body.append(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xc9cacb);
scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8580, 2.2));
const sun = new THREE.DirectionalLight(0xffffff, 1.4);
sun.position.set(1.5, 3, 2.5);
scene.add(sun, new THREE.GridHelper(6, 24, 0x999999, 0xb4b4b4));
const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 50);
const controls = new OrbitControls(camera, renderer.domElement);

/** Ajusta o desenho ao tamanho da janela. */
function resize() {
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
}
resize();

/** Posição da câmera para enquadrar um alvo com `height` de altura e, se dado, `width` de largura (m). */
function frame(target, height, azimuth = 0, width = 0) {
  const fov = THREE.MathUtils.degToRad(camera.fov) / 2;
  const tall = (height / 2 / Math.tan(fov)) / Math.min(1, camera.aspect * 1.2);
  const distance = Math.max(tall, width / 2 / Math.tan(fov) / camera.aspect);
  controls.target.set(...target);
  camera.position.set(target[0] + Math.sin(azimuth) * distance, target[1], target[2] + Math.cos(azimuth) * distance);
  controls.update();
}

const bones = new Map();
const rest = new Map();
const AXIS = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };

/** Gira um osso em torno de um eixo do mundo, definido na pose de repouso (glTF: y para cima). */
function turn(name, axis, degrees) {
  const bone = bones.get(name);
  const data = rest.get(name);
  if (!bone) return;
  const world = new THREE.Quaternion().setFromAxisAngle(AXIS[axis], THREE.MathUtils.degToRad(degrees));
  const local = data.world.clone().invert().multiply(world).multiply(data.world);
  bone.quaternion.premultiply(data.local.clone().multiply(local).multiply(data.local.clone().invert()));
}

/** Desloca um osso em metros, em coordenadas do mundo. */
function shift(name, x, y, z) {
  const bone = bones.get(name);
  if (!bone) return;
  const parent = bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
  bone.position.add(new THREE.Vector3(x, y, z).applyQuaternion(parent));
}

const sides = [['L', 1], ['R', -1]];

/** Braços ao lado do corpo. */
function armsDown() {
  for (const [tag, s] of sides) turn(`upperarm_${tag}`, 'z', -74 * s);
}

/** Fecha os dedos; `amount` de 0 a 1. */
function curl(amount) {
  for (const [tag, s] of sides) {
    for (const finger of ['index', 'middle', 'ring', 'pinky']) {
      for (const i of [1, 2, 3]) turn(`${finger}_0${i}_${tag}`, 'z', -78 * amount * s);
    }
    [0.2, 0.35, 0.45].forEach((k, i) => turn(`thumb_0${i + 1}_${tag}`, 'y', 78 * amount * k * s));
  }
}

const POSES = {
  t: () => {},
  andar: (t) => {
    armsDown();
    const step = Math.sin(t * 5);
    for (const [tag, s] of sides) {
      turn(`thigh_${tag}`, 'x', -32 * step * s);
      turn(`shin_${tag}`, 'x', 45 * Math.max(0, Math.cos(t * 5) * s) + 6);
      turn(`upperarm_${tag}`, 'x', 24 * step * s);
      turn(`forearm_${tag}`, 'y', -22 * s);
      turn(`shorts_front_${tag}`, 'x', 5 * step * s);
      turn(`shorts_back_${tag}`, 'x', 5 * step * s);
    }
    curl(0.18);
    turn('spine_02', 'y', 6 * step);
    turn('shirt_hem_front', 'x', 3 * Math.sin(t * 10));
    turn('shirt_hem_back', 'x', -3 * Math.sin(t * 10));
  },
  maos: (t) => {
    curl((1 - Math.cos(t * 2)) / 2);
  },
  rosto: (t) => {
    const k = (1 - Math.cos(t * 2.4)) / 2;
    turn('jaw', 'x', 10 * k);
    for (const [tag, s] of sides) {
      for (const part of ['inner', 'mid', 'outer']) shift(`brow_${part}_${tag}`, 0, 0.005 * k, 0);
      shift(`eyelid_up_${tag}`, 0, -0.005 * Math.max(0, Math.sin(t * 3.1)) ** 8, 0);
      shift(`lip_corner_${tag}`, 0.003 * k * s, 0.003 * k, 0);
    }
    turn('head', 'y', 12 * Math.sin(t * 0.8));
  },
  vento: (t) => {
    armsDown();
    for (const name of ['hair_front', 'hair_top', 'hair_back', 'hair_side_L', 'hair_side_R']) {
      turn(`${name}_01`, 'x', 7 * Math.sin(t * 4 + name.length));
      turn(`${name}_02`, 'x', 11 * Math.sin(t * 4 + name.length + 1));
    }
    for (const tag of ['front', 'back', 'L', 'R']) turn(`shirt_hem_${tag}`, 'x', 10 * Math.sin(t * 3 + tag.length));
  },
};

const VIEWS = {
  t: [[0, 0.82, 0], 2.25, 0, 1.9],
  andar: [[0, 0.82, 0], 2.25, 0.9],
  maos: [[0.68, 1.38, 0], 0.36, 0.25],
  rosto: [[0, 1.59, 0], 0.4],
  vento: [[0, 1.3, 0], 1.2, 0.5],
};

let pose = 't';
let helper = null;

new GLTFLoader().load(modelUrl, (gltf) => {
  scene.add(gltf.scene);
  gltf.scene.updateMatrixWorld(true);
  let triangles = 0;
  gltf.scene.traverse((node) => {
    if (node.isBone) {
      bones.set(node.name, node);
      rest.set(node.name, {
        local: node.quaternion.clone(),
        position: node.position.clone(),
        world: node.getWorldQuaternion(new THREE.Quaternion()),
      });
    }
    if (node.isSkinnedMesh) {
      node.frustumCulled = false;
      triangles += node.geometry.index.count / 3;
    }
  });
  helper = new THREE.SkeletonHelper(gltf.scene);
  helper.visible = false;
  scene.add(helper);
  document.querySelector('#info').textContent = `${bones.size} ossos · ${triangles.toLocaleString('pt-BR')} triângulos`;
  window.__personagem = { bones, camera, controls, frame };
});

document.querySelector('nav').addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.id === 'ossos') {
    const on = button.getAttribute('aria-pressed') !== 'true';
    button.setAttribute('aria-pressed', String(on));
    if (helper) helper.visible = on;
    return;
  }
  pose = button.dataset.pose;
  document.querySelectorAll('[data-pose]').forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
  frame(...VIEWS[pose]);
});

window.addEventListener('resize', () => {
  resize();
  frame(...VIEWS[pose]);
});
frame(...VIEWS.t);
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  for (const [name, bone] of bones) {
    bone.quaternion.copy(rest.get(name).local);
    bone.position.copy(rest.get(name).position);
  }
  POSES[pose](clock.getElapsedTime());
  controls.update();
  renderer.render(scene, camera);
});
