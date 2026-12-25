/** Mouse: esquerdo soca, direito chuta, sem bater ao prender o mouse, ao arrastar ou no toque. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const el = () => Object.assign(new EventTarget(), { style: {}, classList: { toggle() {} }, setAttribute() {} });
const fire = (target, type, props = {}) => {
  const e = Object.assign(new Event(type, { cancelable: true }), { button: 0, buttons: 0, clientX: 0, clientY: 0, movementX: 0, movementY: 0, ...props });
  target.dispatchEvent(e);
  return e;
};

let input, surface;
beforeEach(async () => {
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('document', Object.assign(new EventTarget(), { pointerLockElement: null }));
  vi.stubGlobal('HTMLButtonElement', class {});
  const { Input } = await import('../src/input/input.js');
  surface = el();
  input = new Input(surface, { stick: el(), knob: el(), jump: el(), run: el(), punch: el(), kick: el(), dodge: el(), grab: el() });
});
afterEach(() => vi.unstubAllGlobals());
const lock = () => { document.pointerLockElement = surface; };

describe('golpes no mouse', () => {
  it('mouse preso: esquerdo soca, direito chuta, o do meio nada; um golpe por clique', () => {
    lock();
    fire(surface, 'mousedown');
    fire(document, 'mouseup');
    expect(input.consumeActions()).toEqual({ punch: true });
    expect(input.consumeActions()).toEqual({});
    fire(surface, 'mousedown', { button: 2 });
    expect(input.consumeActions()).toEqual({ kick: true });
    fire(surface, 'mousedown', { button: 1 });
    expect(input.consumeActions()).toEqual({});
  });

  it('o clique que só prende o mouse não bate', () => {
    fire(surface, 'mousedown');
    lock();
    fire(document, 'mouseup');
    fire(surface, 'click');
    expect(input.consumeActions()).toEqual({});
  });

  it('mouse solto: clicar soca, arrastar só olha, direito chuta', () => {
    input.freeMouse = true;
    fire(surface, 'mousedown');
    fire(document, 'mousemove', { clientX: 2 });
    fire(document, 'mouseup');
    expect(input.consumeActions()).toEqual({ punch: true });
    fire(surface, 'mousedown');
    fire(document, 'mousemove', { clientX: 40 });
    fire(document, 'mousemove', { clientX: 0 }); // voltou ao ponto: continua sendo arrasto
    fire(document, 'mouseup');
    expect(input.consumeActions()).toEqual({});
    fire(surface, 'mousedown', { button: 2 });
    expect(input.consumeActions()).toEqual({ kick: true });
  });

  it('toque na tela não vira soco; o mouse volta a valer depois', () => {
    input.freeMouse = true;
    fire(surface, 'pointerdown', { pointerType: 'touch', pointerId: 1 });
    fire(surface, 'mousedown');
    fire(document, 'mouseup');
    expect(input.consumeActions()).toEqual({});
    fire(surface, 'pointerdown', { pointerType: 'mouse', pointerId: 2 });
    fire(surface, 'mousedown');
    fire(document, 'mouseup');
    expect(input.consumeActions()).toEqual({ punch: true });
  });

  it('menu do botão direito não abre no jogo', () => {
    expect(fire(surface, 'contextmenu').defaultPrevented).toBe(true);
  });
});
