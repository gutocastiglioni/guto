/**
 * Controle físico (Xbox, PlayStation e afins) pela Gamepad API, no mapeamento padrão do navegador.
 * Analógico esquerdo/direcional anda, direito gira a câmera, A pula, X soca, B chuta, LB pega/solta,
 * RB esquiva, RT corre, Start pausa, Y volta ao início.
 */

export const DEADZONE = 0.18;

/** Leitura de quando não há controle ligado. */
export const IDLE = Object.freeze({
  connected: false, ax: 0, ay: 0, lx: 0, ly: 0, run: false,
  pressed: Object.freeze({ jump: false, start: false, reset: false, punch: false, kick: false, grab: false, dodge: false }),
});

/**
 * Zona morta circular: ignora a folga do analógico e reescala o resto até 1.
 * @param {number} x eixo horizontal -1..1
 * @param {number} y eixo vertical -1..1
 * @returns {[number, number]}
 */
export function deadzone(x, y) {
  const m = Math.hypot(x, y);
  if (m <= DEADZONE) return [0, 0];
  const k = Math.min(1, (m - DEADZONE) / (1 - DEADZONE)) / m;
  return [x * k, y * k];
}

/**
 * Traduz o estado cru de um controle.
 * @param {{axes: number[], buttons: {pressed: boolean}[]}} pad
 * @returns {{ax:number, ay:number, lx:number, ly:number, run:boolean, held:Record<'jump'|'start'|'reset'|'punch'|'kick'|'grab'|'dodge', boolean>}}
 *   ax/ay andam (+1 = direita/frente); lx/ly giram a câmera (+1 = direita/baixo)
 */
export function readPad(pad) {
  const axis = (i) => pad.axes[i] || 0;
  const down = (i) => !!pad.buttons[i]?.pressed;
  let [ax, ay] = deadzone(axis(0), -axis(1));
  if (!ax && !ay) {
    ax = Number(down(15)) - Number(down(14));
    ay = Number(down(12)) - Number(down(13));
  }
  const [lx, ly] = deadzone(axis(2), axis(3));
  return {
    ax, ay, lx, ly, run: down(7),
    held: { jump: down(0), start: down(9), reset: down(3), punch: down(2), kick: down(1), grab: down(4), dodge: down(5) },
  };
}

/** Controles ligados no momento (lista vazia onde o navegador não libera). */
function browserPads() {
  try {
    return globalThis.navigator?.getGamepads?.() ?? [];
  } catch {
    return [];
  }
}

/**
 * Leitor por quadro: além do estado, marca os botões que acabaram de ser apertados.
 * @param {() => ArrayLike<any>} getPads fonte dos controles (trocada nos testes)
 */
export function createPadReader(getPads = browserPads) {
  let before = {};
  return () => {
    const pads = Array.from(getPads()).filter((p) => p?.connected);
    const pad = pads.find((p) => p.mapping === 'standard') ?? pads[0];
    if (!pad) {
      before = {};
      return IDLE;
    }
    const { held, ...state } = readPad(pad);
    const pressed = Object.fromEntries(Object.entries(held).map(([name, down]) => [name, down && !before[name]]));
    before = held;
    return { ...state, connected: true, pressed };
  };
}
