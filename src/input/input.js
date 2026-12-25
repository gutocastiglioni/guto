import { createPadReader, IDLE } from './gamepad.js';

// giro da câmera com o analógico direito todo inclinado (rad/s)
const LOOK_YAW = 2.8;
const LOOK_PITCH = 1.8;
// teclas dos golpes, da esquiva e de pegar/soltar
const ACTION_KEYS = { KeyF: 'punch', KeyG: 'kick', KeyE: 'grab', KeyQ: 'dodge' };
// botões do mouse: esquerdo soca, direito chuta
const MOUSE_ACTIONS = { 0: 'punch', 2: 'kick' };
const DRAG = 6; // px: acima disto o clique com o mouse solto foi para olhar, não para socar

/**
 * Entrada unificada: teclado + mouse (Pointer Lock) no PC, joystick virtual e arrasto no toque,
 * e controle físico (gamepad) em qualquer um dos dois.
 */
export class Input {
  /**
   * @param {HTMLElement} surface elemento que recebe mouse/toque (canvas)
   * @param {{stick:HTMLElement, knob:HTMLElement, jump:HTMLElement, run:HTMLElement,
   *   punch:HTMLElement, kick:HTMLElement, dodge:HTMLElement, grab:HTMLElement}} touchUi
   */
  constructor(surface, touchUi) {
    this.keys = new Set();
    this.look = { dx: 0, dy: 0 };
    this.zoomDelta = 0;
    this.jumpQueued = false;
    this.actions = {};
    this.stick = { x: 0, y: 0, id: null, cx: 0, cy: 0 };
    this.lookTouch = { id: null, x: 0, y: 0 };
    this.runLatched = false;
    this.ui = touchUi;
    this.enabled = false;
    this.freeMouse = false; // o navegador recusou prender o mouse: arrastar olha, clicar bate
    this.readPad = createPadReader();
    this.pad = IDLE;

    this.onKeyDown = (e) => {
      if (e.target instanceof HTMLButtonElement) return; // Espaço/Enter acionam o botão focado
      if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) this.jumpQueued = true; }
      if (ACTION_KEYS[e.code] && !e.repeat) this.actions[ACTION_KEYS[e.code]] = true;
      this.keys.add(e.code);
    };
    this.onKeyUp = (e) => this.keys.delete(e.code);
    this.onBlur = () => this.keys.clear();
    this.onMouseMove = (e) => {
      // com Pointer Lock: qualquer movimento; sem ele (recusado): só arrastando com botão pressionado
      const locked = document.pointerLockElement === surface;
      if (!locked && !(e.buttons & 1 && e.target === surface)) return;
      this.look.dx += e.movementX * 0.0024;
      this.look.dy += e.movementY * 0.0024;
    };
    this.onWheel = (e) => { e.preventDefault(); this.zoomDelta += Math.sign(e.deltaY) * 0.4; };

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('mousemove', this.onMouseMove);
    surface.addEventListener('wheel', this.onWheel, { passive: false });
    this.bindMouse(surface);
    this.bindTouch(surface);
  }

  /**
   * Botões do mouse: esquerdo soca, direito chuta. O clique que só serve para prender o mouse não bate;
   * com o mouse solto (prisão recusada), o esquerdo só soca se não foi arrasto.
   * @param {HTMLElement} surface canvas do jogo
   */
  bindMouse(surface) {
    let touching = false; // toque também gera eventos de mouse: ali quem bate são os botões da tela
    let press = null; // clique esquerdo em andamento com o mouse solto
    surface.addEventListener('pointerdown', (e) => { touching = e.pointerType === 'touch'; });
    surface.addEventListener('contextmenu', (e) => e.preventDefault());
    surface.addEventListener('mousedown', (e) => {
      const action = MOUSE_ACTIONS[e.button];
      if (!action || touching) return;
      const locked = document.pointerLockElement === surface;
      if (locked || (this.freeMouse && action === 'kick')) this.actions[action] = true;
      else if (this.freeMouse) press = { x: e.clientX, y: e.clientY, dragged: false };
    });
    document.addEventListener('mousemove', (e) => {
      if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > DRAG) press.dragged = true;
    });
    document.addEventListener('mouseup', (e) => {
      if (e.button !== 0 || !press) return;
      if (!press.dragged) this.actions.punch = true;
      press = null;
    });
  }

  /** Joystick à esquerda, arrasto para olhar no resto da tela, botões de pular/correr. */
  bindTouch(surface) {
    const { stick, knob, jump, run, punch, kick, dodge, grab } = this.ui;
    let R = 50;
    const setKnob = () => { knob.style.transform = `translate(${this.stick.x * R}px, ${-this.stick.y * R}px)`; };

    stick.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      try { stick.setPointerCapture(e.pointerId); } catch { /* ponteiro já liberado: segue sem captura */ }
      const r = stick.getBoundingClientRect();
      Object.assign(this.stick, { id: e.pointerId, cx: r.left + r.width / 2, cy: r.top + r.height / 2 });
      R = Math.max(20, r.width / 2 - knob.offsetWidth / 2 - 4); // pino não sai do anel
      this.moveStick(e, R); setKnob();
    });
    stick.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.stick.id) return;
      this.moveStick(e, R); setKnob();
    });
    const endStick = (e) => {
      if (e.pointerId !== this.stick.id) return;
      Object.assign(this.stick, { id: null, x: 0, y: 0 }); setKnob();
    };
    stick.addEventListener('pointerup', endStick);
    stick.addEventListener('pointercancel', endStick);

    const toggleRun = () => {
      this.runLatched = !this.runLatched;
      run.classList.toggle('on', this.runLatched);
      run.setAttribute('aria-pressed', String(this.runLatched));
    };
    jump.addEventListener('pointerdown', (e) => { e.preventDefault(); this.jumpQueued = true; });
    run.addEventListener('pointerdown', (e) => { e.preventDefault(); toggleRun(); });
    // ativação por teclado/acessibilidade (click sem ponteiro tem detail 0)
    jump.addEventListener('click', (e) => { if (e.detail === 0) this.jumpQueued = true; });
    run.addEventListener('click', (e) => { if (e.detail === 0) toggleRun(); });
    for (const [name, button] of Object.entries({ punch, kick, dodge, grab })) {
      button.addEventListener('pointerdown', (e) => { e.preventDefault(); this.actions[name] = true; });
      button.addEventListener('click', (e) => { if (e.detail === 0) this.actions[name] = true; });
    }

    surface.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'touch' || this.lookTouch.id !== null) return;
      Object.assign(this.lookTouch, { id: e.pointerId, x: e.clientX, y: e.clientY });
    });
    surface.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.lookTouch.id) return;
      this.look.dx += (e.clientX - this.lookTouch.x) * 0.006;
      this.look.dy += (e.clientY - this.lookTouch.y) * 0.006;
      this.lookTouch.x = e.clientX; this.lookTouch.y = e.clientY;
    });
    const endLook = (e) => { if (e.pointerId === this.lookTouch.id) this.lookTouch.id = null; };
    surface.addEventListener('pointerup', endLook);
    surface.addEventListener('pointercancel', endLook);
  }

  moveStick(e, R) {
    let x = (e.clientX - this.stick.cx) / R;
    let y = -(e.clientY - this.stick.cy) / R;
    const m = Math.hypot(x, y);
    if (m > 1) { x /= m; y /= m; }
    this.stick.x = x; this.stick.y = y;
  }

  /**
   * Lê o controle físico (uma vez por quadro): acumula o giro da câmera e o pulo.
   * @param {number} dt segundos
   * @returns {typeof IDLE} estado do controle, com os botões recém-apertados em `pressed`
   */
  poll(dt) {
    this.pad = this.readPad();
    if (this.pad.pressed.jump) this.jumpQueued = true;
    for (const name of Object.values(ACTION_KEYS)) if (this.pad.pressed[name]) this.actions[name] = true;
    this.look.dx += this.pad.lx * LOOK_YAW * dt;
    this.look.dy += this.pad.ly * LOOK_PITCH * dt;
    return this.pad;
  }

  /**
   * Eixos de movimento atuais.
   * @returns {{ax:number, ay:number, run:boolean}}
   */
  axes() {
    const k = this.keys;
    let ax = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    let ay = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    if (this.pad.ax || this.pad.ay) { ax = this.pad.ax; ay = this.pad.ay; }
    if (this.stick.id !== null) { ax = this.stick.x; ay = this.stick.y; }
    const run = k.has('ShiftLeft') || k.has('ShiftRight') || this.runLatched || this.pad.run;
    return { ax, ay, run };
  }

  /** Lê e zera o giro acumulado da câmera. */
  consumeLook() {
    const l = { ...this.look };
    this.look.dx = this.look.dy = 0;
    return l;
  }

  /** Lê e zera o zoom acumulado. */
  consumeZoom() {
    const z = this.zoomDelta;
    this.zoomDelta = 0;
    return z;
  }

  /** Lê e zera o pedido de pulo. */
  consumeJump() {
    const j = this.jumpQueued;
    this.jumpQueued = false;
    return j;
  }

  /** Lê e zera os golpes e o pegar/soltar pedidos. */
  consumeActions() {
    const { actions } = this;
    this.actions = {};
    return actions;
  }

  /** Solta tudo (ao pausar). */
  clear() {
    this.keys.clear();
    this.look.dx = this.look.dy = 0;
    this.jumpQueued = false;
    this.actions = {};
  }
}
