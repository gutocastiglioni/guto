/** Enquadramento do corpo na tela: contas puras, em tangentes e ângulos, que valem para qualquer proporção de tela. */
import { BODY } from './character.js';

/** Quanto da meia tela o corpo pode ocupar (1 = encostado na borda). */
const FILL = 0.92;
/** Espaço (m) que o corpo parado ocupa: `wide` para os lados e `near` na direção da lente. */
export const STILL = { wide: 0.5, near: 0.3 };
/** Lente (tangente da meia abertura vertical) aceita para manter a câmera no ombro em tela estreita: 72°. */
const SHOULDER_LENS = Math.tan((36 * Math.PI) / 180);

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * Maior abertura da lente: 80° na vertical em tela larga, até 90° em tela em pé (onde a horizontal continua estreita).
 * @param {number} aspect largura ÷ altura da tela
 * @returns {number} tangente da meia abertura vertical
 */
export const widestLens = (aspect) => clamp(1.25 / aspect, Math.tan((40 * Math.PI) / 180), 1);

/**
 * Quanto a câmera pode ir para o lado sem o corpo sair pela lateral.
 * @param {number} distance distância (m) câmera–cabeça
 * @param {number} aspect largura ÷ altura da tela
 * @param {number} most desvio desejado (m)
 * @param {{wide: number, near: number}} reach espaço que o corpo ocupa agora
 * @returns {number} desvio (m), de 0 a `most`
 */
export function sideRoom(distance, aspect, most, reach = STILL) {
  return clamp(Math.max(0, distance - reach.near) * SHOULDER_LENS * aspect * FILL - reach.wide, 0, most);
}

/** Direção vertical (rad) do topo da cabeça e do pé mais próximo, vistos da lente. */
const ends = ({ ahead, height, reach = STILL }) => ({
  top: Math.atan2(BODY.height - height, Math.max(0.05, ahead)),
  feet: Math.atan2(-height, Math.max(0.05, ahead - reach.near)),
});

/**
 * Lente que faz o corpo caber na tela: a normal, ou mais aberta só o que for preciso.
 * @param {object} view
 * @param {number} view.ahead distância horizontal (m) da lente ao corpo
 * @param {number} view.height altura (m) da lente acima dos pés
 * @param {number} view.side desvio lateral (m) da lente em relação ao corpo
 * @param {number} view.aspect largura ÷ altura da tela
 * @param {{wide: number, near: number}} [view.reach] espaço que o corpo ocupa agora
 * @param {number} normal lente normal (tangente da meia abertura vertical)
 * @param {number} widest lente mais aberta permitida
 * @returns {number} tangente da meia abertura vertical
 */
export function lensFor(view, normal, widest) {
  const { ahead, height, side, aspect, reach = STILL } = view;
  const { top, feet } = ends(view);
  const depth = Math.max(0.05, Math.hypot(ahead, height - BODY.height) - reach.near);
  const wide = (Math.abs(side) + reach.wide) / (depth * FILL * aspect);
  const tall = Math.tan((top - feet) / 2) / FILL;
  return clamp(Math.max(wide, tall), normal, Math.max(normal, widest));
}

/**
 * Mira que mantém o corpo na tela, desviando o mínimo da desejada. Se o corpo não couber na lente, a cabeça e o
 * tronco ficam e os pés saem.
 * @param {object} view o mesmo de `lensFor`
 * @param {number} look inclinação desejada (rad, positivo = para cima)
 * @param {number} lens tangente da meia abertura vertical em uso
 * @returns {number} inclinação (rad)
 */
export function lookFor(view, look, lens) {
  const { top, feet } = ends(view);
  const edge = Math.atan(lens * FILL);
  return Math.max(top - edge, Math.min(look, feet + edge));
}

/**
 * Passo da lente até a desejada, sem tranco. Quando a parede empurra a câmera de repente, abre na mesma proporção
 * na hora (o corpo não muda de tamanho na tela); o resto abre em ~0,2 s e fecha devagar.
 * @param {number} now lente em uso
 * @param {number} want lente desejada
 * @param {number} closer distância do quadro anterior ÷ distância de agora
 * @param {number} dt segundos
 * @returns {number}
 */
export function easeLens(now, want, closer, dt) {
  if (want <= now) return now + (want - now) * (1 - Math.exp(-3 * dt));
  const jumped = Math.min(want, now * Math.max(1, closer));
  return jumped + (want - jumped) * (1 - Math.exp(-10 * dt));
}
