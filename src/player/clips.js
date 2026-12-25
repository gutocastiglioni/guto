/**
 * Animações prontas (models/personagem/animacoes.glb) tocadas pelo jogo. Andar e correr não seguem o
 * próprio relógio: o clipe é lido no ponto da passada em que o corpo está, para o pé apoiado não patinar.
 */
import * as THREE from 'three';

const TAU = Math.PI * 2;
export const FPS = 24;

/**
 * Medidas dos ciclos, impressas por models/personagem/tools/anim.py: quadro em que o pé esquerdo pisa à
 * frente, quadros por ciclo (dois passos) e distância que o pé apoiado percorre num ciclo (unidades do
 * modelo de 1,75 m). `passing` = ponto do ciclo em que o pé esquerdo, no ar, passa pelo direito: é a pose
 * mais parecida com a de parado, por onde o primeiro passo começa.
 */
export const WALK = { strike: 20, cycle: 28, length: 0.0459 * 28, passing: 0.8 };
export const RUN = { strike: 0, cycle: 15, length: 0.1691 * 15 };

const ARM = /^(clavicle|upperarm|forearm|hand|thumb|index|middle|ring|pinky)_/;

/** Clipe ligado aos ossos do personagem. */
export class Clip {
  /**
   * @param {THREE.AnimationClip} animation trilhas `osso.quaternion` e `osso.position`
   * @param {Map<string, {node: THREE.Object3D, parentInverse: THREE.Quaternion}>} bones ossos do personagem
   */
  constructor(animation, bones) {
    this.duration = animation.duration;
    this.tracks = animation.tracks.map((track) => {
      const [name, property] = track.name.split('.');
      return { node: bones.get(name)?.node, property, arm: ARM.test(name), sampler: track.createInterpolant() };
    }).filter(({ node, property }) => node && (property === 'quaternion' || property === 'position'));
    this.target = { quaternion: new THREE.Quaternion(), position: new THREE.Vector3() };
    this.hips = this.tracks.find(({ property }) => property === 'position').sampler;
    this.toWorld = bones.get('hips').parentInverse.clone().invert();
    this.start = this.travel(0, new THREE.Vector3());
  }

  /** Deslocamento horizontal do quadril em `time` (eixos do personagem, unidades do modelo). */
  travel(time, out) {
    out.fromArray(this.hips.evaluate(time)).applyQuaternion(this.toWorld).setY(0);
    return this.start ? out.sub(this.start) : out;
  }

  /**
   * Leva os ossos da pose atual até a do clipe.
   * @param {number} time segundo do clipe
   * @param {number} weight 0 = pose atual, 1 = clipe
   * @param {number} [arms] fração desse peso que vale para os braços (um gesto ainda pode estar neles)
   * @param {THREE.Vector3} [without] deslocamento a descontar do quadril (quem anda é o corpo físico)
   */
  apply(time, weight, arms = 1, without = null) {
    if (weight <= 0) return;
    for (const { node, property, arm, sampler } of this.tracks) {
      const w = arm ? weight * arms : weight;
      const target = this.target[property].fromArray(sampler.evaluate(time));
      if (property === 'quaternion') node.quaternion.slerp(target, w);
      else {
        if (without) target.applyQuaternion(this.toWorld).sub(without).applyQuaternion(this.toLocal ??= this.toWorld.clone().invert());
        node.position.lerp(target, w);
      }
    }
  }

  /** Leva só os braços até a pose do clipe (guarda levantada enquanto as pernas andam). */
  applyArms(time, weight) {
    if (weight <= 0) return;
    for (const { node, property, arm, sampler } of this.tracks) {
      if (arm && property === 'quaternion') node.quaternion.slerp(this.target.quaternion.fromArray(sampler.evaluate(time)), weight);
    }
  }

  /** Segundo do clipe para um ângulo da passada (rad; 0 = pé esquerdo pisando à frente). */
  at(phase, { strike, cycle }) {
    return ((strike + (phase / TAU) * cycle) / FPS) % this.duration;
  }
}
