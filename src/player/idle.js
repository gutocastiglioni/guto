/**
 * Vida própria do personagem: respiração, troca de apoio, olhar ao redor, rosto, mãos e os gestos
 * de quem está parado há alguns segundos (funções puras sobre o montador de pose de `pose.js`).
 */

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const smooth = (t) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };

/** Número pseudoaleatório 0..1 estável para um inteiro (o mesmo em qualquer máquina). */
const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

/** Valor -1..1 que troca de alvo a cada `every` segundos, passando de um ao outro em `move` segundos. */
function wander(t, every, move, seed) {
  const n = Math.floor(t / every);
  const value = (i) => (i <= 0 ? 0 : hash(i + seed) * 2 - 1);
  return value(n) + (value(n + 1) - value(n)) * smooth((t - n * every - (every - move)) / move);
}

// braço de cada gesto: [upperarm z, upperarm x, upperarm y, forearm y, forearm x], calculado no esqueleto
// real; o braço sobe pela frente (x negativo), nunca pelo lado, para não bater nas paredes do beco
const HAIR = [-69, -129, 5, -95, 29];
const CHIN = [-44, -12, -62, -133, -23];
const WATCH = [-82, -48, -19, -46, 40];
const STRETCH = [-84, -167, 8, -16, 37];
const NECK = [-77, -132, 71, -141, -12];

/** Leva o braço de um lado até a posição do gesto. */
function arm(pose, tag, angles, w) {
  const s = tag === 'L' ? 1 : -1;
  const [uz, ux, uy, fy, fx] = angles;
  pose.mix(`upperarm_${tag}`, 'z', uz * s, w);
  pose.mix(`upperarm_${tag}`, 'x', ux, w);
  pose.mix(`upperarm_${tag}`, 'y', uy * s, w);
  pose.mix(`forearm_${tag}`, 'y', fy * s, w);
  pose.mix(`forearm_${tag}`, 'x', fx, w);
}

/** Gestos: duração (s) e o que cada um mexe. `w` = quanto do gesto está aplicado, `t` = segundos nele. */
export const GESTURES = {
  hair: {
    seconds: 3.2,
    apply(pose, w, t) {
      arm(pose, 'R', HAIR, w);
      pose.add('forearm_R', 'y', Math.sin(t * 9) * 9 * w); // passa a mão no cabelo
      pose.add('hand_R', 'z', Math.sin(t * 9 + 1) * 14 * w);
      pose.add('head', 'z', -7 * w);
      pose.add('head', 'x', 6 * w);
      pose.add('hair_top_01', 'x', Math.sin(t * 9) * 5 * w);
    },
  },
  shoulders: {
    seconds: 3,
    apply(pose, w, t) {
      for (const [tag, s] of [['L', 1], ['R', -1]]) { // gira os ombros
        pose.add(`clavicle_${tag}`, 'z', Math.max(0, Math.sin(t * 4.2)) * 13 * s * w);
        pose.add(`clavicle_${tag}`, 'y', Math.cos(t * 4.2) * 9 * s * w);
        pose.add(`upperarm_${tag}`, 'z', Math.max(0, Math.sin(t * 4.2)) * -7 * s * w);
      }
      pose.add('head', 'z', Math.sin(t * 2.1) * 9 * w);
      pose.add('spine_03', 'x', -4 * w);
    },
  },
  watch: {
    seconds: 3,
    apply(pose, w, t) {
      arm(pose, 'L', WATCH, w);
      pose.add('hand_L', 'x', Math.sin(t * 2.4) * 12 * w);
      pose.add('head', 'x', 24 * w);
      pose.add('head', 'y', 18 * w);
      pose.add('neck_01', 'x', 7 * w);
    },
  },
  chin: {
    seconds: 3.4,
    apply(pose, w, t) {
      arm(pose, 'R', CHIN, w); // coça a barba, pensando
      pose.add('forearm_R', 'y', Math.sin(t * 5) * 5 * w);
      for (const finger of ['index', 'middle', 'ring', 'pinky']) {
        pose.add(`${finger}_02_R`, 'z', Math.sin(t * 10 + finger.length) * 14 * w);
      }
      pose.add('head', 'x', -5 * w);
      pose.add('head', 'z', 5 * w);
    },
  },
  stretch: {
    seconds: 3.6,
    apply(pose, w, t) {
      for (const tag of ['L', 'R']) arm(pose, tag, STRETCH, w);
      pose.add('spine_02', 'x', -6 * w);
      pose.add('spine_03', 'x', -8 * w);
      pose.add('head', 'x', -10 * w);
      pose.add('spine_01', 'z', Math.sin(t * 1.9) * 7 * w);
      pose.add('jaw', 'x', Math.max(0, Math.sin(t * 1.3)) * 9 * w); // boceja
    },
  },
  neck: {
    seconds: 3.2,
    apply(pose, w, t) {
      arm(pose, 'L', NECK, w);
      pose.add('head', 'z', Math.sin(t * 2.6) * 11 * w);
      pose.add('head', 'x', 9 * w);
    },
  },
  around: {
    seconds: 3.4,
    apply(pose, w, t) { // vira o tronco para olhar por cima de cada ombro
      const side = Math.sin(t * 1.85);
      pose.add('spine_01', 'y', side * 10 * w);
      pose.add('spine_03', 'y', side * 16 * w);
      pose.add('head', 'y', side * 34 * w);
      for (const tag of ['L', 'R']) pose.add(`eye_${tag}`, 'y', side * 6 * w);
    },
  },
};

/** Parado há quanto tempo o primeiro gesto começa e de quanto em quanto vem o próximo (s). */
export const FIRST_GESTURE = 4;
export const GESTURE_EVERY = 6.5;
const ORDER = ['hair', 'shoulders', 'watch', 'chin', 'around', 'stretch', 'neck'];

/**
 * Gesto do momento para quem está parado há `idle` segundos.
 * @returns {{name: string, time: number, weight: number} | null}
 */
export function gestureAt(idle) {
  if (idle < FIRST_GESTURE) return null;
  const since = idle - FIRST_GESTURE;
  const name = ORDER[Math.floor(since / GESTURE_EVERY) % ORDER.length];
  const time = since % GESTURE_EVERY;
  const { seconds } = GESTURES[name];
  if (time >= seconds) return null;
  return { name, time, weight: smooth(time / 0.7) * smooth((seconds - time) / 0.7) };
}

/** Abertura 0..1 da piscada: a cada ~4 s, com intervalo irregular e às vezes dobrada. */
export function blinkAt(t) {
  const n = Math.floor(t / 4.2);
  const since = t - n * 4.2 - (n ? hash(n) * 2.4 : 0);
  const one = (s) => (s > 0 && s < 0.16 ? Math.sin((s / 0.16) * Math.PI) : 0);
  return one(since) + (hash(n + 50) > 0.7 ? one(since - 0.26) : 0);
}

/**
 * Camada de vida: respiração sempre; troca de apoio, olhar e mãos só parado.
 * @param {{add: Function, move: Function}} pose montador de pose
 * @param {{time:number, run:number}} g estado da animação
 * @param {number} still 1 = parado no chão, 0 = em movimento
 */
export function alive(pose, g, still) {
  const t = g.time;
  const breath = Math.sin(t * (1.7 + 2.5 * g.run));
  const depth = 1 + 0.8 * g.run;
  pose.add('spine_02', 'x', -1.3 * breath * depth);
  pose.add('spine_03', 'x', -1.7 * breath * depth);
  pose.add('neck_01', 'x', 1.6 * breath * depth);
  pose.add('head', 'x', 1.4 * breath * depth);
  for (const [tag, s] of [['L', 1], ['R', -1]]) {
    pose.add(`clavicle_${tag}`, 'z', 2.4 * breath * s * depth);
    pose.add(`upperarm_${tag}`, 'z', -1.2 * breath * s);
    pose.move(`cheek_${tag}`, 0.0006 * breath);
  }

  // troca o peso de um pé para o outro: quadril de lado, joelho solto na perna de folga
  const weight = clamp(Math.sin((t * Math.PI * 2) / 9.5) * 1.8, -1, 1) * still;
  pose.move('hips', 0.034 * weight, 'x');
  pose.add('hips', 'z', 2.8 * weight);
  pose.add('spine_01', 'z', -2.2 * weight);
  pose.add('spine_03', 'z', -1.4 * weight);
  for (const [tag, s] of [['L', 1], ['R', -1]]) {
    const free = Math.max(0, -weight * s);
    pose.add(`thigh_${tag}`, 'z', -4.9 * weight);
    pose.add(`foot_${tag}`, 'z', 2.1 * weight);
    pose.add(`thigh_${tag}`, 'x', -5 * free);
    pose.add(`shin_${tag}`, 'x', 10 * free);
    pose.add(`foot_${tag}`, 'x', -5 * free);
  }

  // olhos vão primeiro, a cabeça acompanha
  const yaw = wander(t, 3.1, 0.9, 7) * still;
  const pitch = wander(t, 4.3, 0.9, 31) * still;
  const lead = (wander(t + 0.35, 3.1, 0.4, 7) * still - yaw);
  pose.add('neck_02', 'y', yaw * 9);
  pose.add('head', 'y', yaw * 22);
  pose.add('head', 'x', pitch * 7);
  pose.add('head', 'z', wander(t, 5.7, 1.4, 83) * 4 * still);
  for (const tag of ['L', 'R']) pose.add(`eye_${tag}`, 'y', clamp(lead * 14 + yaw * 3, -7, 7));

  // mãos nunca totalmente paradas
  for (const [tag, s] of [['L', 1], ['R', -1]]) {
    pose.add(`upperarm_${tag}`, 'x', Math.sin(t * 0.9 + s) * 2.2 * still);
    pose.add(`forearm_${tag}`, 'y', Math.sin(t * 0.7 + s * 2) * -3 * s * still);
    pose.add(`hand_${tag}`, 'z', Math.sin(t * 1.1 + s) * 3 * still);
    ['index', 'middle', 'ring', 'pinky'].forEach((finger, i) => {
      for (const n of [1, 2]) pose.add(`${finger}_0${n}_${tag}`, 'z', Math.sin(t * 1.3 + i * 0.9 + s) * -7 * s * still);
    });
    // sobrancelhas e canto da boca: expressão que muda devagar
    pose.move(`brow_mid_${tag}`, Math.max(0, wander(t, 6.1, 0.5, 11)) * 0.0028 * still);
    pose.move(`brow_inner_${tag}`, wander(t, 7.3, 0.6, 19) * 0.0018 * still);
    pose.move(`lip_corner_${tag}`, Math.max(0, wander(t, 8.9, 0.8, 41)) * 0.0022 * still);
    pose.move(`eyelid_low_${tag}`, Math.max(0, wander(t, 8.9, 0.8, 41)) * 0.0008 * still);
  }
  pose.add('jaw', 'x', (0.6 + 0.6 * breath) * depth * (0.3 + g.run));
}
