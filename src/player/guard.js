/** Guarda de briga: punhos no alto, balanço parado e pernas que andam de lado e para trás sem o tronco virar. */
const TAU = Math.PI * 2;
const BEAT = 1.1; // balanços por segundo
const BACK = [1.75, 1.4]; // rad: acima do primeiro a passada anda para trás; abaixo do segundo, volta para a frente
const TWIST = 57.3 * 0.95; // quanto do desvio as pernas acompanham (graus por rad)
const HIPS = 0.6; // parte desse giro que é do quadril; o resto é das coxas

const ease = (from, to, rate, dt) => from + (to - from) * (1 - Math.exp(-rate * dt));

export class Guard {
  /** @param {import('./clips.js').Clip} clip a guarda, de um extremo ao outro do balanço */
  constructor(clip) {
    this.clip = clip;
    this.reset();
  }

  /** `up` = pedido de guarda; `course` = direção do passo em relação à frente (rad, positivo = esquerda). */
  reset() { Object.assign(this, { up: false, course: 0, weight: 0, time: 0, back: false, twist: 0 }); }

  /** Avança a guarda e o giro das pernas. */
  update(dt) {
    this.time += dt;
    this.weight = ease(this.weight, Number(this.up), this.up ? 12 : 6, dt);
    if (this.weight < 0.01 && !this.up) this.weight = 0;
    const away = Math.abs(this.course);
    this.back = this.up && away > BACK[Number(this.back)];
    const legs = this.back ? this.course - Math.sign(this.course) * Math.PI : this.course;
    this.twist = ease(this.twist, this.up ? legs : 0, 12, dt);
  }

  /**
   * Põe a guarda por cima da passada.
   * @param {import('./character.js').Character} body
   * @param {number} moving quanto da pose é de andar ou correr (0..1)
   */
  apply(body, moving) {
    if (!this.weight) return;
    const at = (0.5 + 0.5 * Math.sin(this.time * BEAT * TAU)) * this.clip.duration;
    this.clip.apply(at, this.weight * (1 - moving));
    this.clip.applyArms(at, this.weight);
    const degrees = this.twist * TWIST * this.weight * moving;
    body.turn('hips', 'y', degrees * HIPS);
    for (const bone of ['thigh_L', 'thigh_R']) body.turn(bone, 'y', degrees * (1 - HIPS));
    for (const bone of ['spine_01', 'spine_02', 'spine_03']) body.turn(bone, 'y', (-degrees * HIPS) / 3);
  }
}
