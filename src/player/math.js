/**
 * Funções puras de movimento (testáveis sem navegador).
 * Convenção: yaw da câmera φ; frente = (-sin φ, 0, -cos φ); -z = norte, +x = leste.
 */

/**
 * Converte rumo de bússola (graus, 0 = norte, horário) em yaw da câmera.
 * @param {number} headingDeg rumo em graus
 * @returns {number} yaw em radianos
 */
export function headingToYaw(headingDeg) {
  return (-headingDeg * Math.PI) / 180;
}

/**
 * Vetor de movimento no plano a partir do eixo de entrada e do yaw da câmera.
 * @param {number} yaw yaw da câmera (rad)
 * @param {number} ax eixo lateral (+1 = direita)
 * @param {number} ay eixo frontal (+1 = frente)
 * @returns {{x:number, z:number, mag:number}} direção unitária e intensidade 0..1
 */
export function moveVector(yaw, ax, ay) {
  const mag = Math.min(1, Math.hypot(ax, ay));
  if (mag < 1e-3) return { x: 0, z: 0, mag: 0 };
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  const rx = Math.cos(yaw), rz = -Math.sin(yaw);
  const x = fx * ay + rx * ax;
  const z = fz * ay + rz * ax;
  const len = Math.hypot(x, z);
  return { x: x / len, z: z / len, mag };
}

/**
 * Aproxima um ângulo de outro pelo menor caminho.
 * @param {number} from ângulo atual (rad)
 * @param {number} to ângulo alvo (rad)
 * @param {number} t fração 0..1
 * @returns {number}
 */
export function lerpAngle(from, to, t) {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return from + d * t;
}

/** Velocidades reais (m/s): caminhada ~1,9 (6,8 km/h), corrida ~5,6 (20 km/h). */
export const SPEED = { walk: 1.6, run: 5, jump: 3.4, gravity: 9.81 };
