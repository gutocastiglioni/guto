import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { createPadReader } from '../src/input/gamepad.js';
import { moveVector } from '../src/player/math.js';

const pad = ({ axes = [0, 0, 0, 0], down = [] } = {}) => ({
  connected: true, mapping: 'standard', axes, buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: down.includes(i) })),
});
const el = () => Object.assign(new EventTarget(), {
  style: {}, offsetWidth: 20, classList: { toggle() {} }, setAttribute() {}, setPointerCapture() {},
  getBoundingClientRect: () => ({ left: 0, top: 0, width: 120, height: 120 }),
});

let Input, input, current;
beforeAll(async () => {
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('document', Object.assign(new EventTarget(), { pointerLockElement: null }));
  vi.stubGlobal('HTMLButtonElement', class {});
  ({ Input } = await import('../src/input/input.js'));
  const ui = { stick: el(), knob: el(), jump: el(), run: el(), punch: el(), kick: el(), dodge: el(), grab: el() };
  input = new Input(el(), ui);
  input.ui = ui;
  input.readPad = createPadReader(() => [current]);
});
afterAll(() => vi.unstubAllGlobals());

describe('controle integrado à classe Input', () => {
  it('pulo só com aperto novo, segurar não repete', () => {
    current = pad({ down: [0] });
    input.poll(1 / 60);
    expect(input.consumeJump()).toBe(true);
    input.poll(1 / 60);
    expect(input.consumeJump()).toBe(false);
    current = pad(); input.poll(1 / 60);
    current = pad({ down: [0] }); input.poll(1 / 60);
    expect(input.consumeJump()).toBe(true);
  });

  it('golpes e pegar: um pedido por aperto, no controle e no botão da tela', () => {
    input.consumeActions();
    current = pad({ down: [2, 4] }); input.poll(1 / 60);
    expect(input.consumeActions()).toEqual({ punch: true, grab: true });
    input.poll(1 / 60);
    expect(input.consumeActions()).toEqual({});
    current = pad(); input.poll(1 / 60);
    input.ui.kick.dispatchEvent(new Event('pointerdown', { cancelable: true }));
    expect(input.consumeActions()).toEqual({ kick: true });
    input.ui.kick.dispatchEvent(new Event('pointerdown', { cancelable: true }));
    input.clear();
    expect(input.consumeActions()).toEqual({});
  });

  it('giro da câmera é proporcional ao dt e à inclinação', () => {
    input.consumeLook();
    current = pad({ axes: [0, 0, 1, 1] });
    input.poll(0.01); const a = input.consumeLook();
    input.poll(0.02); const b = input.consumeLook();
    expect(b.dx / a.dx).toBeCloseTo(2, 5);
    expect(b.dy / a.dy).toBeCloseTo(2, 5);
    current = pad({ axes: [0, 0, 0.59, 0] });
    input.poll(0.01); expect(input.consumeLook().dx).toBeCloseTo(2.8 * 0.01 * 0.5, 3);
  });

  it('controle, teclado e joystick de toque: o toque vence, o controle vence o teclado, sem conflito ao soltar', () => {
    input.keys.add('KeyA');
    current = pad(); input.poll(1 / 60);
    expect(input.axes()).toEqual({ ax: -1, ay: 0, run: false });
    current = pad({ axes: [0, -1, 0, 0] }); input.poll(1 / 60);
    expect(input.axes().ay).toBeCloseTo(1); expect(input.axes().ax).toBeCloseTo(0);
    input.stick.id = 7; input.stick.x = 0.5; input.stick.y = -0.5;
    expect(input.axes()).toMatchObject({ ax: 0.5, ay: -0.5 });
    input.stick.id = null;
    expect(input.axes().ay).toBeCloseTo(1);
    input.keys.clear();
    current = pad({ down: [7] }); input.poll(1 / 60);
    expect(input.axes().run).toBe(true);
  });

  it('desligar o controle zera movimento, corrida e giro; teclas não ficam presas', () => {
    current = pad({ axes: [1, -1, 1, 1], down: [7, 12] }); input.poll(1 / 60);
    expect(input.axes().run).toBe(true);
    current = null; // desconectado: getGamepads devolve nulo
    input.consumeLook(); input.poll(1 / 60);
    expect(input.axes()).toEqual({ ax: 0, ay: 0, run: false });
    expect(input.pad.connected).toBe(false);
    expect(input.consumeLook()).toEqual({ dx: 0, dy: 0 });
    expect(input.keys.size).toBe(0);
  });

  it('clear() (pausa) solta teclas, giro e pulo; o controle religado volta a valer no quadro seguinte', () => {
    input.keys.add('KeyW'); input.look.dx = 3; input.jumpQueued = true;
    input.clear();
    expect(input.axes().ay).toBe(0);
    expect(input.consumeLook()).toEqual({ dx: 0, dy: 0 });
    expect(input.consumeJump()).toBe(false);
    current = pad({ axes: [0, -1, 0, 0] }); input.poll(1 / 60);
    expect(moveVector(0, input.axes().ax, input.axes().ay).mag).toBeCloseTo(1);
  });
});
