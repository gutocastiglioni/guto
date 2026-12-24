import { describe, it, expect, beforeAll } from 'vitest';
import * as THREE from 'three';
import { Octree } from 'three/examples/jsm/math/Octree.js';
import { Batcher } from '../src/world/geometry.js';
import { buildHouses } from '../src/world/buildings.js';
import { buildGround } from '../src/world/scenery.js';
import { buildNeighborhood } from '../src/world/surroundings.js';
import { ALLEY, groundAt } from '../src/world/layout.js';
import { CameraRig } from '../src/player/cameraRig.js';
import { cameraScenery } from '../src/player/cameraScenery.js';

let octree, opaque;
beforeAll(() => {
  const B = new Batcher();
  buildHouses(B); buildGround(B); buildNeighborhood(B);
  const { meshes, collider } = B.build(() => new THREE.MeshBasicMaterial());
  opaque = cameraScenery(meshes, ALLEY, Math.min(...ALLEY.map((a) => groundAt(a.x, a.z))));
  const mesh = new THREE.Mesh(collider.geometry, new THREE.MeshBasicMaterial());
  mesh.updateMatrixWorld(true);
  octree = new Octree().fromGraphNode(mesh);
});

/** Câmera parada em (x, z) olhando para yaw/pitch; devolve o que está errado com ela, ou null. */
function look(x, z, yaw, pitch, zoom = 0, fighting = false) {
  const camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.05, 12000);
  const rig = new CameraRig(camera, [octree, opaque], THREE.MathUtils.degToRad(yaw));
  rig.pitch = pitch;
  rig.zoom(zoom);
  Object.assign(rig, { fighting, shoulder: Number(fighting) });
  const distance = rig.update(new THREE.Vector3(x, groundAt(x, z), z), 1 / 60);
  // nada pode ficar a menos de 0,12 m da câmera: os cantos do plano próximo ficam a ~0,07 m dela
  const all = [octree, opaque];
  if (all.some((tree) => tree.sphereIntersect(new THREE.Sphere(camera.position, 0.12)))) return `perto demais (${distance.toFixed(2)} m)`;
  // e nada, visto de qualquer lado, pode ficar entre a cabeça e a câmera
  const way = new THREE.Vector3().subVectors(camera.position, rig.pivot);
  const back = new THREE.Ray(camera.position.clone(), way.clone().negate().normalize());
  const hits = all.flatMap((tree) => [tree.rayIntersect(new THREE.Ray(rig.pivot.clone(), way.clone().normalize())), tree.rayIntersect(back)]);
  return hits.some((hit) => hit && hit.distance < distance) ? `atrás de parede (${distance.toFixed(2)} m)` : null;
}

describe('câmera no beco', () => {
  it.each([
    ['beiral da casaPano, olhando para baixo', 5, -0.4, 180, 1.1, 0],
    ['beiral da casaPano, zoom no máximo', 5, -0.4, 180, 0.8, 10],
    ['telha de fibrocimento na frente, x=5 yaw 135', 5, -0.4, 135, 0.7, 0],
    ['telha de fibrocimento na frente, x=5 yaw 240', 5, -0.4, 240, 0.7, 0],
    ['telha de barro na frente, x=5 yaw 330', 5, -0.4, 330, 0.4, 0],
    ['beiral, x=2 yaw 120', 2, null, 120, 0.4, 0],
    ['poste, x=-4 yaw 330', -4, null, 330, 1.1, 0],
    ['x=-37 yaw 120', -37, null, 120, 0.4, 0],
    ['x=-62 yaw 120, zoom no máximo', -62, null, 120, 0.4, 10],
    ['rente à parede, x=-45 yaw 90', -45, null, 90, 0.12, 0],
    ['rente à parede, x=-45 yaw 300', -45, null, 300, 0.12, 0],
  ])('%s', (_, x, z, yaw, pitch, zoom) => {
    const i = ALLEY.findIndex((a, k) => (a.x - x) * (ALLEY[k + 1]?.x - x) <= 0);
    const t = (x - ALLEY[i].x) / (ALLEY[i + 1].x - ALLEY[i].x);
    expect(look(x, z ?? ALLEY[i].z + t * (ALLEY[i + 1].z - ALLEY[i].z), yaw, pitch, zoom)).toBeNull();
  });

  it.each([['normal', 0, false], ['zoom no máximo', 10, false], ['no ombro, na briga', 0, true]])('beco inteiro, em toda direção e inclinação: %s', (_, zoom, fighting) => {
    const bad = [];
    let total = 0;
    for (let i = 0; i < ALLEY.length - 1; i++) {
      const A = ALLEY[i], E = ALLEY[i + 1];
      const L = Math.hypot(E.x - A.x, E.z - A.z);
      for (let s = 0; s < L; s += 3) for (const side of [-0.5, 0, 0.5]) {
        const x = A.x + ((E.x - A.x) * s) / L - ((E.z - A.z) / L) * side;
        const z = A.z + ((E.z - A.z) * s) / L + ((E.x - A.x) / L) * side;
        const body = new THREE.Vector3(x, groundAt(x, z), z);
        if (octree.sphereIntersect(new THREE.Sphere(body.setY(body.y + 1.6), 0.33))) continue; // o corpo não cabe aqui
        for (let yaw = 0; yaw < 360; yaw += 30) for (const pitch of [-0.4, 0.12, 0.6, 1.1]) {
          total += 1;
          const why = look(x, z, yaw, pitch, zoom, fighting);
          if (why) bad.push(`x ${x.toFixed(1)} z ${z.toFixed(1)} yaw ${yaw} pitch ${pitch} zoom ${zoom} briga ${fighting}: ${why}`);
        }
      }
    }
    expect(bad).toEqual([]);
  }, 20000);
});
