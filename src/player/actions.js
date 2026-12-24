/**
 * Movimentos únicos (soco, chute, pegar item): tocam uma vez por cima da passada e devolvem o corpo.
 */
import * as THREE from 'three';
import { Clip, FPS } from './clips.js';

const smooth = (t) => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); };
const FADE_IN = 0.14;
const FADE_OUT = 0.24;

/**
 * `rate` = velocidade em relação ao clipe; `strike` = osso que bate; `hit` = quadros em que ele está indo
 * ao alvo; `travels` = o passo do golpe move o corpo físico; `grab` = quadro em que a mão fecha no
 * item; `bend` = graus a mais de tronco nesse quadro, para a mão de um corpo de 2 m chegar ao chão.
 */
export const ACTIONS = {
  soco: { rate: 1.3, strike: 'middle_01_L', hit: [1, 13], travels: true },
  chute: { rate: 1.3, strike: 'toe_R', hit: [1, 18], travels: true },
  pegar: { rate: 1.35, grab: 25, bend: 13 },
};

/** Tocador de um movimento por vez. */
export class ActionPlayer {
  /**
   * @param {THREE.AnimationClip[]} clips animações do GLB
   * @param {Map<string, object>} bones ossos do personagem
   */
  constructor(clips, bones) {
    this.clips = Object.fromEntries(Object.keys(ACTIONS)
      .map((name) => [name, new Clip(clips.find((clip) => clip.name === name), bones)]));
    this.name = null;
    this.time = 0;
    this.moved = new THREE.Vector3();
    this.delta = new THREE.Vector3();
    this.stop();
  }

  /** Encerra o movimento atual na hora. */
  stop() {
    this.name = null;
    this.time = 0;
    this.back = false;
    this.moved.set(0, 0, 0);
  }

  /** Começa um movimento; `false` se outro ainda está tocando. */
  start(name) {
    if (this.name) return false;
    this.stop();
    this.name = name;
    return true;
  }

  /** O golpe encontrou uma parede: volta pelo mesmo caminho. */
  recoil() { this.back = true; }

  /** Quadro atual do clipe. */
  get frame() { return this.time * FPS; }

  /** Está no trecho em que a mão ou o pé avança para o alvo? */
  get striking() {
    const hit = ACTIONS[this.name]?.hit;
    return Boolean(hit) && !this.back && this.frame >= hit[0] && this.frame <= hit[1];
  }

  /** Segundos que faltam para acabar. */
  get left() {
    return (this.clips[this.name].duration - this.time) / ACTIONS[this.name].rate;
  }

  /** Tocando e ainda dono do corpo inteiro (no fim, quem quer andar já sai andando). */
  get leading() { return Boolean(this.name) && this.left > FADE_OUT; }

  /** Quanto do movimento está aplicado (0..1): entra e sai macio. */
  get weight() {
    if (!this.name) return 0;
    const { rate } = ACTIONS[this.name];
    return smooth(this.time / rate / FADE_IN) * smooth(this.left / FADE_OUT);
  }

  /**
   * Avança o movimento.
   * @param {number} dt segundos
   * @returns {THREE.Vector3} quanto o corpo andou neste quadro (eixos do personagem, unidades do modelo)
   */
  step(dt) {
    this.delta.set(0, 0, 0);
    if (!this.name) return this.delta;
    const { rate, travels } = ACTIONS[this.name];
    const clip = this.clips[this.name];
    this.time += dt * rate * (this.back ? -1 : 1);
    if (this.time >= clip.duration || this.time <= 0) {
      this.stop();
      return this.delta;
    }
    if (travels) {
      const before = this.delta.copy(this.moved).negate();
      clip.travel(this.time, this.moved);
      before.add(this.moved);
      if (this.back) before.set(0, 0, 0);
    }
    return this.delta;
  }

  /** Inclinação extra do tronco (graus): cresce até o quadro de pegar e some ao levantar. */
  get bend() {
    const { grab, bend = 0 } = ACTIONS[this.name] ?? {};
    return bend && bend * smooth(1.3 - Math.abs(this.frame - grab) / 14);
  }

  /** Aplica a pose do movimento sobre a atual. */
  apply() {
    if (this.name) this.clips[this.name].apply(this.time, this.weight, 1, ACTIONS[this.name].travels ? this.moved : null);
  }
}
