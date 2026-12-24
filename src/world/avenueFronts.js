import * as THREE from 'three';
import { FLOOR_H } from './layout.js';

/**
 * Frentes para a Av. Cel. Manoel Nunes, como no Street View (jul/2024): o Tai Bar, o sobrado da outra esquina
 * e a casa de portão branco ao norte. `el` posiciona peças por t = metros a partir da ponta NORTE da parede.
 */

/** Grade reta de barras claras entre t0 e t1. */
function rail({ put }, t0, t1, y, h, off, key = 'iron:#d9d9d4') {
  for (let t = t0; t <= t1; t += 0.14) put(key, 0.022, h, 0.022, t, y + h / 2, off);
  for (const k of [0.04, h]) put(key, t1 - t0, 0.04, 0.04, (t0 + t1) / 2, y + k, off);
}

/** Janela de correr com moldura azul ou branca. */
function sash({ put }, t, y, w, h, color = 'alu') {
  put('glass', w, h, 0.04, t, y + h / 2, 0.01);
  for (const k of [0, h]) put(color, w + 0.1, 0.05, 0.08, t, y + k, 0.04);
  for (const dt of [-w / 2, 0, w / 2]) put(color, 0.05, h, 0.06, t + dt, y + h / 2, 0.03);
}

/** Tai Bar: duas portas de enrolar, pilares de azulejo com a placa, portão na esquina e varanda gradeada. */
export function shopFront(B, { g }, el) {
  const { put, L } = el;
  const at = (k) => L * k;
  put('paint:white', L - 0.1, 2.75, 0.03, L / 2, g + 1.37, 0.012);
  for (const [k, w] of [[0.16, 0.24], [0.56, 0.26]]) {
    put('rollup:#8a5a36', L * w, 2.45, 0.06, at(k), g + 1.23, 0.05, 1);
    put('slab', L * w + 0.1, 0.1, 0.3, at(k), g + 0.05, 0.15);
  }
  put('tilewhite', L * 0.13, 1.2, 0.05, at(0.355), g + 0.6, 0.04);
  const [sx, sz] = el.P(at(0.355), 0.06);
  B.add('sign', new THREE.PlaneGeometry(L * 0.13, 0.82), new THREE.Matrix4().makeRotationY(el.face).setPosition(sx, g + 2.02, sz));
  put('tilewhite', L * 0.11, 1.2, 0.05, at(0.755), g + 0.6, 0.04);
  put('plastic:#f1efe8', 0.55, 0.42, 0.05, at(0.75), g + 1.85, 0.045);
  // portão estreito junto à boca do beco
  put('recess', L * 0.12, 2.55, 0.02, at(0.905), g + 1.28, 0.03);
  rail(el, at(0.845), at(0.965), g, 2.5, 0.06, 'iron:#3a3430');
  // marquise, varanda do andar de cima, portas ao fundo e beiral de telha
  put('slab', L, 0.22, 0.75, L / 2, g + FLOOR_H - 0.05, 0.37);
  put('awning:#b9bbb8', L, 0.04, 0.85, L / 2, g + FLOOR_H - 0.24, 0.42);
  for (const k of [0.2, 0.5, 0.78]) sash(el, at(k), g + FLOOR_H + 0.3, 1.5, 1.7);
  rail(el, 0.1, L - 0.1, g + FLOOR_H + 0.05, 1.9, 0.68);
  for (const k of [0.01, 0.34, 0.67, 0.99]) put('paint:white', 0.16, FLOOR_H - 0.2, 0.16, at(k), g + FLOOR_H * 1.45, 0.66);
  put('clay', L + 0.3, 0.12, 1.05, L / 2, g + 2 * FLOOR_H + 0.12, 0.45);
}

/** Sobrado branco da outra esquina: portão cinza, porta e janelas azuis, três janelas em cima e varanda no alto. */
export function cornerFront(B, { g }, el) {
  const { put, L, ground } = el;
  const at = (k) => L * k;
  const BLUE = 'plastic:#3f67a8';
  put('recess', 0.95, 2.25, 0.02, at(0.14), ground(at(0.14)) + 1.12, 0.015);
  rail(el, at(0.14) - 0.45, at(0.14) + 0.45, ground(at(0.14)), 2.25, 0.05, 'iron:#8d9296');
  put('gate:#4b6f9c', 0.95, 2.15, 0.05, at(0.38), ground(at(0.38)) + 1.08, 0.03, 1);
  put('paint:cream', L * 0.48, 2.6, 0.03, at(0.75), g + 1.3, 0.012);
  for (const k of [0.63, 0.86]) {
    sash(el, at(k), g + 1.1, 1.05, 1.0, BLUE);
    rail(el, at(k) - 0.55, at(k) + 0.55, g + 1.1, 1.0, 0.08, 'iron:#3f67a8');
  }
  put('slab', L, 0.2, 0.3, L / 2, g + FLOOR_H, 0.15);
  for (const k of [0.2, 0.5, 0.79]) {
    sash(el, at(k), g + FLOOR_H + 0.95, 1.05, 1.2);
    put('slab', 1.35, 0.12, 0.16, at(k), g + FLOOR_H + 2.28, 0.08);
  }
  put('slab', L, 0.2, 0.3, L / 2, g + 2 * FLOOR_H, 0.15);
  put('recess', L * 0.48, 1.85, 0.02, at(0.29), g + 2 * FLOOR_H + 1.55, 0.012);
  rail(el, at(0.05), at(0.53), g + 2 * FLOOR_H + 0.15, 1.0, 0.1);
  put('paint:offwhite', 0.18, 2.2, 0.14, at(0.29), g + 2 * FLOOR_H + 1.4, 0.07);
  sash(el, at(0.76), g + 2 * FLOOR_H + 0.9, 1.5, 1.2, BLUE);
}

/** Casa ao norte do Tai Bar, de norte para sul: porta marrom, janela, portão claro e medidores encostados no bar. */
export function gateFront(B, ctx, el) {
  const { put, L, ground } = el;
  const floor = ground(L / 2);
  put('gate:brown', 0.95, 2.1, 0.05, L * 0.11, floor + 1.05, 0.03, 1);
  sash(el, L * 0.33, floor + 1.25, 0.95, 0.85);
  put('gate:white', 2.4, 2.1, 0.06, L * 0.65, floor + 1.05, 0.04, 1);
  for (const dt of [-0.17, 0.17]) for (const y of [1.25, 1.75]) put('frame', 0.3, 0.42, 0.14, L * 0.935 + dt, floor + y, 0.075);
}

export const AVENUE_FRONTS = { shop: shopFront, corner: cornerFront, gate: gateFront };
