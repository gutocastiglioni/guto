/** Placar no cartão: lista dos 10 melhores e a entrada das três iniciais (toque, teclado e controle). */
import { LETTERS, SIZE } from '../score/highscores.js';

const GUARD = 700; // ms sem aceitar nada: quem ainda está socando não escreve sem querer
const HOLD = [350, 90]; // ms até repetir e entre repetições, com a seta segurada
const number = new Intl.NumberFormat('pt-BR');

/**
 * @param {ReturnType<import('../score/highscores.js').createHighscores>} scores
 */
export function createScoreBoard(scores) {
  const $ = (id) => document.getElementById(id);
  const [card, rows, toggle, entry, text, ok, note, play] = ['card', 'rows', 'scores', 'entry', 'entryText', 'entryOk', 'boardNote', 'play'].map($);
  const slots = [...entry.querySelectorAll('.slot')];
  const letters = ['A', 'A', 'A'];
  let at = 0, points = 0, opened = 0, leaned = false;

  const show = (view) => {
    card.dataset.view = view;
    toggle.textContent = view === 'board' ? 'Voltar' : 'Recordes';
    card.parentElement.scrollTop = 0;
  };
  const busy = () => card.dataset.view === 'entry';
  const early = () => performance.now() - opened < GUARD;

  const draw = () => slots.forEach((slot, i) => {
    slot.classList.toggle('on', i === at);
    slot.querySelector('output').textContent = letters[i];
  });
  const pick = (i) => { at = Math.min(slots.length - 1, Math.max(0, i)); draw(); };
  const turn = (i, by) => {
    if (early()) return;
    letters[i] = LETTERS[(LETTERS.indexOf(letters[i]) + by + LETTERS.length) % LETTERS.length];
    pick(i);
  };

  /** Lista com 10 linhas; as vazias ficam com traços. `mine` = lugar a destacar. */
  const openBoard = (mine = 0, saved = true) => {
    const list = scores.list();
    rows.replaceChildren(...Array.from({ length: SIZE }, (_, i) => {
      const row = document.createElement('li');
      const cells = [`${i + 1}º`, list[i]?.name ?? '---', list[i] ? number.format(list[i].points) : '-'].map((value) => {
        const cell = document.createElement('span');
        cell.textContent = value;
        return cell;
      });
      row.append(...cells);
      row.classList.toggle('mine', i + 1 === mine);
      return row;
    }));
    note.textContent = saved ? '' : 'O navegador não deixou gravar: este placar some ao fechar a página.';
    show('board');
  };
  const confirm = () => {
    if (!busy() || early()) return;
    const { place, saved } = scores.add(letters.join(''), points);
    openBoard(place, saved);
    play.focus();
  };

  slots.forEach((slot, i) => slot.querySelectorAll('button').forEach((button) => {
    const by = Number(button.dataset.by);
    let timer = 0;
    const stop = () => clearTimeout(timer);
    const again = () => { if (!busy()) return; turn(i, by); timer = setTimeout(again, HOLD[1]); };
    button.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      stop();
      turn(i, by);
      timer = setTimeout(again, HOLD[0]);
    });
    for (const end of ['pointerup', 'pointercancel', 'pointerleave']) button.addEventListener(end, stop);
    button.addEventListener('click', (e) => { if (e.detail === 0) turn(i, by); }); // teclado
  }));
  ok.addEventListener('click', confirm);
  toggle.addEventListener('click', () => (card.dataset.view === 'board' ? show('main') : openBoard()));

  // antes dos atalhos do jogo: aqui P e R são letras
  window.addEventListener('keydown', (e) => {
    if (!busy() || e.ctrlKey || e.metaKey || e.altKey || e.key === 'Tab') return;
    e.stopPropagation();
    if ((e.key === 'Enter' || e.key === ' ') && e.target instanceof HTMLButtonElement) return; // aciona o botão focado
    e.preventDefault();
    if (early()) return;
    const key = e.key.toUpperCase();
    if (key.length === 1 && LETTERS.includes(key)) { letters[at] = key; pick(at + 1); }
    else if (e.key === 'ArrowUp') turn(at, 1);
    else if (e.key === 'ArrowDown') turn(at, -1);
    else if (e.key === 'ArrowRight') pick(at + 1);
    else if (e.key === 'ArrowLeft' || e.key === 'Backspace') pick(at - 1);
    else if (e.key === 'Enter' && !e.repeat) confirm();
  }, true);

  return {
    /** Escrevendo as iniciais? Então nada recomeça o jogo. */
    get busy() { return busy(); },
    /** Volta o cartão ao normal (ao jogar). */
    close() { show('main'); },
    /** Fim de partida: se entrou nos 10 melhores, pede as iniciais. */
    finish(total) {
      const place = scores.rank(total);
      if (!place) return;
      points = total;
      opened = performance.now();
      leaned = true; // o analógico ainda inclinado da luta só vale depois de voltar ao meio
      text.textContent = `${place}º lugar com ${number.format(total)} pontos. Suas iniciais:`;
      pick(0);
      show('entry');
      entry.focus();
    },
    /** Controle físico: direcional troca letra e casa, A avança e confirma, B volta, Start confirma. */
    pad({ ax, ay, pressed }) {
      const lean = Math.max(Math.abs(ax), Math.abs(ay)) > 0.5;
      if (lean && !leaned && !early()) {
        if (Math.abs(ay) >= Math.abs(ax)) turn(at, Math.sign(ay));
        else pick(at + Math.sign(ax));
      }
      leaned = lean;
      if (early()) return;
      if (pressed.start || (pressed.jump && at === slots.length - 1)) confirm();
      else if (pressed.jump) pick(at + 1);
      else if (pressed.kick) pick(at - 1);
    },
  };
}
