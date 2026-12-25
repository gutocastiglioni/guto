import { describe, it, expect } from 'vitest';
import { createPadReader, deadzone, DEADZONE, readPad, IDLE } from '../src/input/gamepad.js';
import { moveVector } from '../src/player/math.js';

/** Controle falso no mapeamento padrão. `down` lista os botões apertados. */
function pad({ axes = [0, 0, 0, 0], down = [], mapping = 'standard', connected = true } = {}) {
  return { connected, mapping, axes, buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: down.includes(i) })) };
}

describe('controle físico', () => {
  it('a folga do analógico não anda nem gira a câmera', () => {
    const state = readPad(pad({ axes: [0.1, -0.12, -0.15, 0.05] }));
    expect([state.ax, state.ay, state.lx, state.ly]).toEqual([0, 0, 0, 0]);
    expect(deadzone(DEADZONE, 0)).toEqual([0, 0]);
  });

  it('empurrar para cima anda para a frente, proporcional à inclinação e sem passar de 1', () => {
    const half = readPad(pad({ axes: [0, -0.59, 0, 0] }));
    expect(half.ay).toBeCloseTo(0.5, 2);
    expect(moveVector(0, half.ax, half.ay).mag).toBeCloseTo(0.5, 2);
    const corner = readPad(pad({ axes: [1, -1, 0, 0] }));
    expect(Math.hypot(corner.ax, corner.ay)).toBeCloseTo(1);
  });

  it('direcional anda quando o analógico está parado; RT corre, RB esquiva', () => {
    expect(readPad(pad({ down: [12] })).ay).toBe(1);
    expect(readPad(pad({ down: [13] })).ay).toBe(-1);
    expect(readPad(pad({ down: [14] })).ax).toBe(-1);
    expect(readPad(pad({ down: [15] })).ax).toBe(1);
    expect(readPad(pad({ down: [7] })).run).toBe(true);
    expect(readPad(pad({ down: [5] }))).toMatchObject({ run: false, held: { dodge: true } });
    expect(readPad(pad()).run).toBe(false);
  });

  it('analógico direito gira a câmera', () => {
    const state = readPad(pad({ axes: [0, 0, 1, 0] }));
    expect(state.lx).toBeCloseTo(1);
    expect(state.ly).toBeCloseTo(0);
  });

  it('botão segurado conta um aperto só; soltar e apertar conta de novo', () => {
    let current = pad({ down: [0, 9, 3, 2, 1, 4, 5] });
    const read = createPadReader(() => [null, current]);
    const all = (v) => ({ jump: v, start: v, reset: v, punch: v, kick: v, grab: v, dodge: v });
    expect(read().pressed).toEqual(all(true));
    expect(read().pressed).toEqual(all(false));
    current = pad();
    read();
    current = pad({ down: [0] });
    expect(read().pressed.jump).toBe(true);
  });

  it('sem controle (ou desligado) fica parado, e prefere o de mapeamento padrão', () => {
    expect(createPadReader(() => [])()).toBe(IDLE);
    expect(createPadReader(() => [pad({ connected: false, axes: [1, 0, 0, 0] })])()).toBe(IDLE);
    const read = createPadReader(() => [pad({ mapping: '' }), pad({ axes: [1, 0, 0, 0] })]);
    expect(read().ax).toBeCloseTo(1);
    expect(createPadReader()().connected).toBe(false);
  });
});
