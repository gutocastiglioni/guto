/** Sequência de golpes: o que sai em cada botão depois de cada golpe. */
const NEXT = {
  punch: { soco: 'direto', direto: 'gancho' },
  kick: { soco: 'circular', direto: 'circular', gancho: 'giratorio', chute: 'giratorio' },
};
const FIRST = { punch: 'soco', kick: 'chute' };
/** Quanto tempo um botão apertado cedo demais fica guardado, e até quando a sequência continua depois do golpe (s). */
export const BUFFER = 0.45;
export const LINK = 0.4;

/**
 * Próximo golpe da sequência.
 * @param {string | null} last golpe anterior, se a sequência ainda vale
 * @param {'punch' | 'kick'} button
 * @returns {string} chave de ACTIONS
 */
export function follow(last, button) { return NEXT[button][last] ?? FIRST[button]; }

/** Fila curta de botões: guarda os dois últimos pedidos até o corpo poder obedecer; a esquiva fura a fila. */
export class Combo {
  constructor() { this.reset(); }

  reset() { Object.assign(this, { last: null, link: 0, queue: [] }); }

  /** Próximo botão da fila. */
  get button() { return this.queue[0]?.button ?? null; }

  /**
   * Um quadro.
   * @param {number} dt segundos
   * @param {{punch?: boolean, kick?: boolean, dodge?: boolean}} wants botões recém-apertados
   * @param {boolean} hitting há golpe em andamento (a sequência não expira)
   */
  update(dt, wants, hitting) {
    for (const press of this.queue) press.left -= dt;
    this.queue = this.queue.filter(({ left }) => left > 0);
    if (hitting) this.link = LINK;
    else if ((this.link -= dt) <= 0) this.last = null;
    const button = ['dodge', 'punch', 'kick'].find((name) => wants[name]);
    if (!button) return;
    const kept = button === 'dodge' ? [] : this.queue.filter((press) => press.button !== 'dodge').slice(0, 1);
    this.queue = [...kept, { button, left: BUFFER }];
  }

  /** Tira o pedido da fila e devolve o golpe que ele vira (`null` = esquiva). */
  take() {
    const { button } = this.queue.shift();
    this.last = button === 'dodge' ? null : follow(this.last, button);
    return this.last;
  }
}
