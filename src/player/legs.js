/** Ajuste fino das pernas por cima dos clipes: leva o pé a um ponto dobrando ou esticando só quadril e joelho. */
import * as THREE from 'three';

const hip = new THREE.Vector3();
const knee = new THREE.Vector3();
const ankle = new THREE.Vector3();
const goal = new THREE.Vector3();
const axis = new THREE.Vector3();
const spin = new THREE.Quaternion();
const parent = new THREE.Quaternion();
const foot = new THREE.Quaternion();

/** Gira um osso por um giro dado em eixos do mundo. */
function rotate(node, turn) {
  node.parent.getWorldQuaternion(parent);
  node.quaternion.premultiply(parent.clone().invert().multiply(turn).multiply(parent));
  node.updateWorldMatrix(false, true);
}

/**
 * Move um pé, mantendo a direção da sola e o lado para onde o joelho dobra.
 * @param {Map<string, {node: THREE.Object3D}>} bones ossos do personagem, com a matriz do mundo em dia
 * @param {'L'|'R'} tag lado
 * @param {THREE.Vector3} shift deslocamento pedido (m, eixos do mundo); se a perna não alcança, vai até onde der
 */
export function moveFoot(bones, tag, shift) {
  if (shift.lengthSq() < 1e-8) return;
  const [thigh, shin, end] = ['thigh', 'shin', 'foot'].map((name) => bones.get(`${name}_${tag}`).node);
  thigh.getWorldPosition(hip);
  shin.getWorldPosition(knee);
  end.getWorldPosition(ankle);
  end.getWorldQuaternion(foot);
  const upper = hip.distanceTo(knee);
  const lower = knee.distanceTo(ankle);
  goal.copy(ankle).add(shift).sub(hip);
  const reach = THREE.MathUtils.clamp(goal.length(), Math.abs(upper - lower) + 0.02, (upper + lower) * 0.998);
  goal.setLength(reach);

  // joelho: abre ou fecha até o tornozelo ficar à distância certa do quadril
  const a = hip.sub(knee).normalize();
  const b = ankle.sub(knee).normalize();
  const now = a.angleTo(b);
  const want = Math.acos(THREE.MathUtils.clamp((upper ** 2 + lower ** 2 - reach ** 2) / (2 * upper * lower), -1, 1));
  axis.crossVectors(a, b);
  if (axis.lengthSq() > 1e-8) rotate(shin, spin.setFromAxisAngle(axis.normalize(), want - now));

  // quadril: aponta a perna para o destino
  thigh.getWorldPosition(hip);
  end.getWorldPosition(ankle);
  rotate(thigh, spin.setFromUnitVectors(ankle.sub(hip).normalize(), goal.normalize()));

  // o pé volta a apontar para onde o clipe mandou
  end.parent.getWorldQuaternion(parent);
  end.quaternion.copy(parent.invert().multiply(foot));
  end.updateWorldMatrix(false, true);
}
