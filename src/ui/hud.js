/**
 * Interface sobre o canvas: tela inicial/pausa, erro e controles de toque.
 * Os elementos ficam como irmãos do canvas (nunca dentro dele), com pointer-events explícito.
 */
export function createHud() {
  const $ = (id) => document.getElementById(id);
  const overlay = $('overlay');
  const playBtn = $('play');
  const resetBtn = $('reset');
  const status = $('status');
  const touch = { stick: $('stick'), knob: $('knob'), jump: $('btnJump'), run: $('btnRun'), punch: $('btnPunch'), kick: $('btnKick'), dodge: $('btnDodge'), grab: $('btnGrab') };
  const prompt = $('prompt');
  let offered = '';
  const title = $('title'), sub = $('sub');
  const intro = [title.textContent, sub.textContent];
  let playCb = () => {};
  const hintEl = $('hint');
  let hintTimer = 0;

  playBtn.addEventListener('click', () => playCb());
  return {
    touch,
    /** Etapa do carregamento, mostrada no cartão inicial. */
    loading(msg) { status.textContent = msg; },
    /** Cenário pronto: libera o botão de jogar. */
    ready(mobile) {
      document.body.classList.toggle('touch', mobile);
      status.textContent = mobile ? 'Toque em Jogar. Joystick à esquerda, arraste à direita para olhar.' : 'Pronto.';
      playBtn.disabled = false;
      playBtn.textContent = 'Jogar';
      playBtn.focus();
    },
    onPlay(cb) { playCb = cb; },
    onReset(cb) { resetBtn.addEventListener('click', () => { [title.textContent, sub.textContent] = intro; cb(); }); },
    play() { playCb(); },
    /** Mostra/esconde a tela de pausa. */
    setPaused(p) {
      overlay.hidden = !p;
      document.body.classList.toggle('playing', !p);
      if (!p) [title.textContent, sub.textContent] = intro;
      if (p) {
        playBtn.textContent = 'Continuar';
        status.textContent = document.body.classList.contains('touch') ? 'Pausado. Toque em Continuar.' : 'Pausado.';
        playBtn.focus();
      }
    },
    /** Fim de jogo no mesmo cartão da pausa (chamar depois de pausar). */
    ended(heading, text, button) {
      title.textContent = heading;
      sub.textContent = text;
      status.textContent = '';
      playBtn.textContent = button;
    },
    /** Dica curta no topo (some sozinha); com o cartão aberto, vai no próprio cartão para não ficar atrás dele. */
    hint(msg) {
      if (!overlay.hidden) { status.textContent = msg; return; }
      hintEl.textContent = msg;
      hintEl.hidden = false;
      clearTimeout(hintTimer);
      hintTimer = setTimeout(() => { hintEl.hidden = true; }, 5000);
    },
    /**
     * Convite para pegar o item perto (ou soltar o da mão): no toque é o próprio botão, senão a tecla.
     * @param {{label: string} | null} near item ao alcance
     * @param {{label: string} | null} held item na mão
     * @param {boolean} pad controle físico ligado
     */
    offer(near, held, pad) {
      const item = held ?? near;
      const text = item ? `${pad ? 'LB' : 'E'} ${held ? 'soltar' : 'pegar'} a ${item.label}` : '';
      if (text === offered) return;
      offered = text;
      const [key, ...words] = text.split(' ');
      prompt.hidden = !text;
      prompt.querySelector('kbd').textContent = key;
      prompt.querySelector('span').textContent = words.join(' ');
      touch.grab.textContent = held ? 'Soltar' : 'Pegar';
      touch.grab.classList.toggle('on', Boolean(item));
    },
    /** Erro visível na tela (sem diálogo nativo). */
    error(msg) {
      overlay.hidden = false;
      status.textContent = msg;
      status.setAttribute('role', 'alert');
      playBtn.hidden = true;
      resetBtn.hidden = true;
    },
  };
}
