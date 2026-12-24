import * as THREE from 'three';
import { Batcher } from './geometry.js';
import { createMaterialLibrary } from './materials.js';
import { buildHouses } from './buildings.js';
import { buildGround } from './scenery.js';
import { buildVegetation, buildNeighborhood, buildWires, buildMountains, buildMestreAlvaro } from './surroundings.js';

/**
 * Céu em degradê (azul forte no alto, azul-claro no horizonte), como o céu limpo da referência do Earth.
 * @returns {THREE.Mesh}
 */
function skyDome() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color('#3f74c8') },
      mid: { value: new THREE.Color('#7aa6e0') },
      low: { value: new THREE.Color('#c6d8ee') },
    },
    vertexShader: 'varying vec3 vP; void main() { vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 low; varying vec3 vP;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      float fbm(vec2 p) {
        float v = 0.0, a = 0.5;
        for (int k = 0; k < 5; k++) { v += a * noise(p); p *= 2.03; a *= 0.5; }
        return v;
      }
      void main() {
        float h = max(vP.y, 0.0);
        vec3 c = mix(low, mid, smoothstep(0.0, 0.1, h));
        c = mix(c, top, smoothstep(0.1, 0.65, h));
        float cloud = smoothstep(0.46, 0.82, fbm(vP.xz / (h + 0.18) * 1.6 + vec2(3.1, 1.7))) * smoothstep(0.02, 0.2, h);
        gl_FragColor = vec4(mix(c, vec3(0.93, 0.95, 0.98), cloud * 0.85), 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(9000, 32, 16), mat);
  m.renderOrder = -2;
  m.frustumCulled = false;
  return m;
}

/**
 * Monta o mundo inteiro no sistema real (x = leste, z = sul): beco, casas, avenida, bairro, fios, céu e serras.
 * @param {THREE.Scene} scene
 * @returns {{ world: THREE.Group, collider: THREE.Mesh, sunDir: THREE.Vector3 }}
 */
export function buildWorld(scene) {
  const mat = createMaterialLibrary();
  const B = new Batcher();
  const { anchors } = buildHouses(B);
  buildGround(B);
  buildNeighborhood(B);
  buildWires(B, anchors);

  const world = new THREE.Group();
  world.name = 'beco';
  const { meshes, collider } = B.build(mat);
  for (const m of meshes) world.add(m);
  for (const o of buildVegetation(mat)) world.add(o);
  world.add(collider);
  scene.add(world);
  world.updateMatrixWorld(true);

  // Sol de fim de manhã vindo do norte-nordeste (hemisfério sul), elevação ~58°.
  const elevation = THREE.MathUtils.degToRad(58);
  const azimuth = THREE.MathUtils.degToRad(25);
  const sunDir = new THREE.Vector3(
    Math.sin(azimuth) * Math.cos(elevation),
    Math.sin(elevation),
    -Math.cos(azimuth) * Math.cos(elevation),
  );

  scene.add(skyDome());
  scene.add(buildMountains());
  scene.add(buildMestreAlvaro());

  return { world, collider, sunDir };
}
