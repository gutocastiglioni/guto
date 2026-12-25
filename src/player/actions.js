/**
 * Movimentos únicos (golpes, esquiva, reações a dano, pegar item): tocam uma vez por cima da passada, emendam
 * um no outro e devolvem o corpo.
 */
import * as THREE from 'three';
import { Clip, FPS } from './clips.js';

const smooth = (t) => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); };
const FADE_IN = 0.06; // s: golpe tem de sair na hora do botão
const FADE_OUT = 0.18;

/**
 * `clip` = clipe do GLB (padrão: o próprio nome) e `from`/`to` = trecho dele em quadros (de trás para a frente se
 * `to` < `from`); `rate` = velocidade em relação ao clipe. Os outros quadros contam desde o começo do trecho:
 * `strike` = osso que bate e `hit` = quando ele vai ao alvo; `chain` = a partir de quando outro movimento (ou o
 * direcional) pode cortar este; `grab` = a mão fecha no item, com `bend` graus a mais de tronco para um corpo de 2 m
 * chegar ao chão. `travels` = o passo do clipe move o corpo físico; `fade` = segundos de entrada; `down` = caído;
 * `next` = o que vem depois, passados `rest` segundos; `holds` = fica na última pose; `flies` = fica nela até pousar.
 */
export const ACTIONS = {
  soco: { rate: 2.6, strike: 'middle_01_L', hit: [3, 13], chain: 16, travels: true },
  direto: { clip: 'sequencia', from: 33, to: 50, rate: 2.2, strike: 'middle_01_R', hit: [3, 11], chain: 13, travels: true },
  gancho: { clip: 'sequencia', from: 0, to: 21, rate: 2.3, strike: 'middle_01_L', hit: [4, 13], chain: 16, travels: true },
  chute: { rate: 2.6, strike: 'toe_R', hit: [1, 16], chain: 21, travels: true },
  circular: { rate: 2.4, strike: 'toe_R', hit: [5, 14], chain: 21, travels: true },
  giratorio: { rate: 2.5, strike: 'toe_R', hit: [8, 17], chain: 20, travels: true },
  voadora: { clip: 'chute', from: 4, to: 14, rate: 2.2, strike: 'toe_R', hit: [3, 10], travels: true, flies: true },
  esquiva: { rate: 2.4, chain: 14 },
  esquiva_d: { rate: 2.4, chain: 14 },
  dano: { rate: 1.8, chain: 11 },
  dano_d: { rate: 1.8, chain: 11 },
  cambaleia: { rate: 1.9, chain: 19, travels: true },
  queda: { clip: 'desmaio', from: 5, to: 44, rate: 1.7, travels: true, down: true, next: 'levanta', rest: 0.12 },
  levanta: { clip: 'desmaio', from: 44, to: 3, rate: 2.4, chain: 32, travels: true, down: true, fade: 0 },
  desmaio: { rate: 1.3, travels: true, down: true, holds: true },
  pegar: { rate: 1.9, grab: 25, bend: 13, fade: 0.12 },
};

/** Tocador: um movimento por vez, com passagem macia do anterior. */
export class ActionPlayer {
  /**
   * @param {THREE.AnimationClip[]} clips animações do GLB
   * @param {Map<string, object>} bones ossos do personagem
   */
  constructor(clips, bones) {
    this.clips = Object.fromEntries(Object.entries(ACTIONS)
      .map(([name, { clip = name }]) => [name, new Clip(clips.find((c) => c.name === clip), bones)]));
    this.moved = new THREE.Vector3();
    this.delta = new THREE.Vector3();
    this.stop();
  }

  /** Encerra o movimento atual na hora. */
  stop() {
    this.name = null;
    this.frame = 0; // quadros desde o começo do trecho
    this.end = 0;
    this.back = false;
    this.released = false;
    this.rested = 0;
    this.before = null; // movimento de onde este está saindo
    this.moved.set(0, 0, 0);
  }

  /**
   * Começa um movimento.
   * @param {string} name chave de ACTIONS
   * @param {boolean} [force] corta o que estiver tocando (levou um golpe)
   * @returns {boolean} `false` se o atual ainda não pode ser cortado
   */
  start(name, force = false) {
    if (!this.ready && !force) return false;
    const before = this.name && { name: this.name, time: this.time, weight: this.weight, moved: this.moved.clone() };
    this.stop();
    const { from = 0, to = Math.round(this.clips[name].duration * FPS) } = ACTIONS[name];
    this.name = name;
    this.end = Math.abs(to - from);
    this.before = before;
    this.clips[name].travel(this.time, this.moved);
    return true;
  }

  /** O golpe encontrou uma parede: volta pelo mesmo caminho. */
  recoil() { this.back = true; }

  /** Quem quer andar sai andando: termina já, macio. */
  release() {
    if (!this.name || this.released) return;
    this.released = true;
    this.end = Math.min(ACTIONS[this.name].flies ? Infinity : this.end, this.frame + FADE_OUT * FPS * ACTIONS[this.name].rate);
  }

  /** Segundo do clipe em que o movimento está. */
  get time() {
    const { from = 0, to = Infinity } = ACTIONS[this.name];
    return (from + (to < from ? -this.frame : Math.min(this.frame, to - from))) / FPS;
  }

  /** Outro movimento pode começar agora? */
  get ready() { return !this.name || this.released || this.frame >= (ACTIONS[this.name].chain ?? Infinity); }

  /** Está no trecho em que a mão ou o pé avança para o alvo? */
  get striking() {
    const hit = ACTIONS[this.name]?.hit;
    return Boolean(hit) && !this.back && this.frame >= hit[0] && this.frame <= hit[1];
  }

  /** É um golpe do começo ao fim? */
  get blow() { return Boolean(ACTIONS[this.name]?.hit); }

  /** Caído ou levantando. */
  get down() { return Boolean(ACTIONS[this.name]?.down); }

  /** No ar, à espera do pouso. */
  get aloft() { return Boolean(ACTIONS[this.name]?.flies) && !this.released; }

  /** Segundos que faltam para acabar. */
  get left() { return (this.end - this.frame) / FPS / ACTIONS[this.name].rate; }

  /** Tocando e ainda dono do corpo inteiro (no fim, quem quer andar já sai andando). */
  get leading() { return Boolean(this.name) && !this.released && (this.down || this.aloft || this.left > FADE_OUT); }

  /** Quanto da entrada já passou (0..1). */
  get entered() {
    const { rate, fade = FADE_IN } = ACTIONS[this.name];
    return fade ? smooth(this.frame / FPS / rate / fade) : 1;
  }

  /** Peso só deste movimento (0..1): entra e sai macio. */
  get own() {
    const { next, holds } = ACTIONS[this.name];
    return this.entered * (next || holds || this.aloft ? 1 : smooth(this.left / FADE_OUT));
  }

  /** Quanto da pose vem dos movimentos (0..1), contando o que ainda está saindo. */
  get weight() { return this.name ? 1 - (1 - this.own) * (1 - (this.before?.weight ?? 0)) : 0; }

  /**
   * Avança o movimento.
   * @param {number} dt segundos
   * @returns {THREE.Vector3} quanto o corpo andou neste quadro (eixos do personagem, unidades do modelo)
   */
  step(dt) {
    this.delta.set(0, 0, 0);
    if (!this.name) return this.delta;
    const { rate, travels, next, holds, rest = 0 } = ACTIONS[this.name];
    this.frame += dt * rate * FPS * (this.back ? -1 : 1);
    if (this.entered >= 1) this.before = null;
    if (this.frame <= 0) this.stop();
    else if (this.frame >= this.end) {
      if (!next && !holds && !this.aloft) this.stop();
      else {
        this.frame = this.end;
        this.rested += dt;
        if (next && this.rested >= rest) { this.start(next, true); this.before = null; }
      }
    }
    if (!this.name || !travels) return this.delta;
    const { x, z } = this.moved;
    this.clips[this.name].travel(this.time, this.moved);
    if (!this.back) this.delta.set(this.moved.x - x, 0, this.moved.z - z);
    return this.delta;
  }

  /** Inclinação extra do tronco (graus): cresce até o quadro de pegar e some ao levantar. */
  get bend() {
    const { grab, bend = 0 } = ACTIONS[this.name] ?? {};
    return bend && bend * smooth(1.3 - Math.abs(this.frame - grab) / 14);
  }

  /** Aplica a pose do movimento sobre a atual, por cima da que ele está deixando. */
  apply() {
    if (!this.name) return;
    const { before, name } = this;
    if (before) this.clips[before.name].apply(before.time, before.weight, 1, ACTIONS[before.name].travels ? before.moved : null);
    this.clips[name].apply(this.time, this.own, 1, ACTIONS[name].travels ? this.moved : null);
  }
}
