/**
 * Passada, pulo, inércia e pose do personagem (funções puras, sem three.js).
 * Ângulos em graus sobre os eixos do mundo na pose T: x = lado esquerdo, y = cima, z = frente.
 */
import { alive, blinkAt, gestureAt, GESTURES } from './idle.js';
import { WALK, RUN } from './clips.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const SIDES = [['L', 1], ['R', -1]];
const FINGER_NAMES = ['index', 'middle', 'ring', 'pinky'];

/** Estado inicial da animação: parado no chão. */
export function createGait() {
  return {
    time: 0, phase: 0, blend: 0, run: 0, air: 0, airTime: 0, vy: 0,
    speed: 0, lean: 0, turn: 0, fall: 0, landing: 0, crouch: 0,
    idle: 0, cramped: false, busy: false, holding: false, grip: 0, fist: 0, gesture: null, gestureTime: 0, gestureWeight: 0,
    hair: { x: 0, v: 0 }, sway: { x: 0, v: 0 }, hem: { x: 0, v: 0 },
  };
}

/** Aproximação exponencial: o mesmo resultado a 30 ou 120 quadros por segundo. */
const ease = (from, to, rate, dt) => from + (to - from) * (1 - Math.exp(-rate * dt));

/** Mola amortecida (cabelo e roupa): segue o alvo com atraso e balança antes de parar. */
function spring(s, target, stiffness, damping, dt) {
  const steps = Math.max(1, Math.ceil(dt * 120));
  const h = dt / steps;
  for (let i = 0; i < steps; i++) {
    s.v += ((target - s.x) * stiffness - s.v * damping) * h;
    s.x += s.v * h;
  }
}

/**
 * Avança o estado da animação.
 * @param {ReturnType<typeof createGait>} g estado (alterado e devolvido)
 * @param {number} dt segundos
 * @param {number} speed velocidade horizontal (m/s)
 * @param {boolean} grounded pisando no chão
 * @param {number} vy velocidade vertical (m/s)
 * @param {number} [size] escala do corpo em relação ao de 1,75 m (pernas longas, passada longa)
 * @param {number} [turnRate] giro do corpo (rad/s, positivo = para a esquerda)
 */
export function stepGait(g, dt, speed, grounded, vy, size = 1, turnRate = 0) {
  if (dt <= 0) return g;
  g.time += dt;
  g.airTime = grounded ? 0 : g.airTime + dt;
  // degrau e rampa soltam o chão por um ou dois quadros: só vira pulo se subir forte ou demorar
  const flying = !grounded && (vy > 1 || g.airTime > 0.2);
  g.air = ease(g.air, flying ? 1 : 0, flying ? 14 : 9, dt); // pousa macio, sem as pernas pularem para a passada
  if (flying) g.fall = Math.min(g.fall, vy);
  if (grounded && g.fall < -1) g.landing = clamp((-g.fall / 3.4) * 1.6, 0, 1.6); // aterrissou: os joelhos amortecem
  if (grounded) g.fall = 0;
  g.landing = ease(g.landing, 0, 6, dt);
  g.crouch = ease(g.crouch, g.landing, 22, dt);

  // arrancando do repouso, o primeiro passo já sai com um pé no ar (o que estiver mais perto disso)
  if (g.blend < 0.1 && speed > g.speed) {
    const half = Math.round(g.phase / Math.PI - WALK.passing * 2); // meio ciclo = o outro pé
    g.phase = (half + WALK.passing * 2) * Math.PI + (half < 0 ? Math.PI * 4 : 0);
  }
  // devagar o passo encurta e também desacelera, como numa pessoa
  const reach = Math.min(1, speed / 1.4) ** 0.4;
  g.blend = ease(g.blend, reach, reach > g.blend ? 16 : 8, dt);
  g.run = ease(g.run, clamp((speed - 2) / 2.6, 0, 1), 6, dt);
  // inércia: inclina para a frente ao arrancar, para trás ao frear e para dentro nas curvas
  g.lean = ease(g.lean, clamp(((speed - g.speed) / dt) * 1.4, -7, 9), 7, dt);
  g.speed = speed;
  g.turn = ease(g.turn, clamp(turnRate, -8, 8), 9, dt);
  // um ciclo (dois passos) cobre a distância que os pés percorrem no chão: passada curta quando devagar
  const stride = WALK.length * Math.max(0.3, reach) * (1 - g.run) + RUN.length * g.run;
  g.phase += (speed / (stride * size)) * Math.PI * 2 * dt;
  g.vy = vy;

  g.grip = ease(g.grip, g.holding ? 1 : 0, 14, dt);
  const still = speed < 0.1 && !flying && !g.busy && Math.abs(turnRate) < 0.5;
  g.idle = still ? g.idle + dt : 0;
  const gesture = g.cramped || g.holding ? null : gestureAt(g.idle); // encostado na parede o braço atravessaria; com item na mão, também não
  if (gesture) { g.gesture = gesture.name; g.gestureTime = gesture.time; } else g.gestureTime += dt;
  // andar interrompe: os braços descem em ~0,4 s, sem despencar
  g.gestureWeight = ease(g.gestureWeight, gesture ? gesture.weight : 0, gesture ? 10 : 4, dt);

  const bounce = Math.cos(g.phase * 2) * g.blend;
  const breeze = Math.sin(g.time * 2.3) * Math.sin(g.time * 0.7);
  spring(g.hair, 7 * g.run + bounce * (2 + 3 * g.run) + g.lean * 0.7 + g.crouch * 10 + breeze, 130, 8, dt);
  spring(g.sway, clamp(g.turn * 1.8, -9, 9) + breeze * 0.8, 90, 6, dt);
  spring(g.hem, bounce * (2 + 2.5 * g.run) + g.lean * 0.3 + g.crouch * 6 + breeze * 0.7, 160, 10, dt);
  return g;
}

/** Montador de pose: soma as contribuições de cada camada por osso e eixo, na ordem em que aparecem. */
function builder() {
  const turns = new Map();
  const moves = new Map();
  const entry = (map, bone, axis) => {
    const key = `${bone}.${axis}`;
    if (!map.has(key)) map.set(key, [bone, axis, 0]);
    return map.get(key);
  };
  return {
    add(bone, axis, degrees) { entry(turns, bone, axis)[2] += degrees; },
    /** Leva o valor atual até `degrees` na proporção `w`. */
    mix(bone, axis, degrees, w) { const e = entry(turns, bone, axis); e[2] += (degrees - e[2]) * w; },
    move(bone, metres, axis = 'y') { entry(moves, bone, axis)[2] += metres; },
    done() {
      return { turn: [...turns.values()], move: [...moves.values()].map(([bone, axis, m]) => [bone, m, axis]) };
    },
  };
}

/** Braço, mão e perna de um lado, do repouso (chão) à pose no ar. */
function side(pose, g, tag, s) {
  const up = clamp(g.vy / 4, -1, 1);
  const put = (name, axis, ground, flying) => pose.add(`${name}_${tag}`, axis, ground + (flying - ground) * g.air);

  // desce o braço da pose T; no ar fica quase junto do corpo: o beco é estreito
  put('upperarm', 'z', -75 * s, -(75 - 2 * up) * s);
  put('upperarm', 'x', 0, -18);
  put('upperarm', 'y', 0, 0);
  put('forearm', 'y', -10 * s, -38 * s);
  put('forearm', 'x', 0, 0);
  put('hand', 'y', 0, -6 * s);
  put('thigh', 'x', 0, s > 0 ? -44 : 10 - up * 10);
  put('shin', 'x', 0, s > 0 ? 68 : 32);
  put('foot', 'x', 0, 14);
  put('toe', 'x', 0, 8);
  for (const finger of FINGER_NAMES) {
    for (const i of [1, 2, 3]) put(`${finger}_0${i}`, 'z', -15.6 * s, -16 * s);
  }
  [0.2, 0.3, 0.4].forEach((k, i) => put(`thumb_0${i + 1}`, 'y', 12 * k * s, 3 * s));
}

/** Tronco e cabeça no ar. */
function trunk(pose, g) {
  pose.add('spine_01', 'x', 1 + 5 * g.air);
  pose.add('head', 'x', -3 * g.air);
}

/** Mãos fechadas: a direita em volta do item, as duas em punho no soco (`fist` = quanto do soco está aplicado). */
function grip(pose, g) {
  for (const [tag, s] of SIDES) {
    const item = tag === 'R' ? g.grip : 0;
    const fist = g.fist * (1 - item);
    for (const finger of FINGER_NAMES) for (const i of [1, 2, 3]) pose.add(`${finger}_0${i}_${tag}`, 'z', -(34 * item + 66 * fist) * s);
    [20, 25, 35].forEach((degrees, i) => pose.add(`thumb_0${i + 1}_${tag}`, 'y', degrees * fist * s));
  }
  pose.add('upperarm_L', 'x', -16 * g.fist); // o clipe soca na barriga: sobe para o peito
}

/** Inclinação ao arrancar e frear, e o corpo entrando na curva. */
function steer(pose, g) {
  const ground = 1 - g.air;
  pose.add('spine_01', 'x', g.lean * 0.6);
  pose.add('spine_02', 'x', g.lean * 0.4);
  pose.add('head', 'x', -g.lean * 0.7);
  pose.add('root', 'x', g.lean * 0.3 * ground);
  pose.add('root', 'z', -clamp(g.turn * g.speed * 0.9, -11, 11) * ground);
  pose.add('head', 'y', clamp(g.turn * 7, -28, 28)); // a cabeça vira antes do corpo
  pose.add('spine_03', 'y', clamp(g.turn * 2, -8, 8));
}

/** Aterrissagem: agacha com os pés chapados e os braços vão à frente. */
function land(pose, g) {
  const c = g.crouch;
  pose.add('spine_01', 'x', 15 * c);
  pose.add('head', 'x', -8 * c);
  for (const [tag, s] of SIDES) {
    pose.add(`thigh_${tag}`, 'x', -30 * c);
    pose.add(`shin_${tag}`, 'x', 56 * c);
    pose.add(`foot_${tag}`, 'x', -26 * c);
    pose.add(`upperarm_${tag}`, 'x', -20 * c);
    pose.add(`forearm_${tag}`, 'y', -24 * s * c);
  }
}

/** Cabelo e barra da camiseta, levados pelas molas. */
function loose(pose, g) {
  const { air, hair, sway, hem } = g;
  const lag = clamp(hair.v * 0.05, -6, 6);
  for (const [name, fore, flying, tip] of [
    ['hair_front', -0.45, -5, -0.3], ['hair_top', 0.5, -3, 0.35], ['hair_back', 1, 9, 0.8],
    ['hair_side_L', 0.75, 6, 0.55], ['hair_side_R', 0.75, 6, 0.55],
  ]) {
    pose.add(`${name}_01`, 'x', hair.x * fore + flying * air);
    pose.add(`${name}_01`, 'z', sway.x * 0.7);
    pose.add(`${name}_02`, 'x', hair.x * tip + lag * Math.sign(fore));
    pose.add(`${name}_02`, 'z', sway.x * 0.6 + clamp(sway.v * 0.04, -5, 5));
  }
  pose.add('shirt_hem_front', 'x', hem.x - 4 * air);
  pose.add('shirt_hem_back', 'x', -hem.x + 4 * air);
  pose.add('shirt_hem_L', 'z', sway.x * 0.5 + hem.x * 0.4);
  pose.add('shirt_hem_R', 'z', sway.x * 0.5 - hem.x * 0.4);
}

/**
 * Pose do quadro.
 * @param {ReturnType<typeof createGait>} g estado da animação
 * @returns {{turn: [string, 'x'|'y'|'z', number][], move: [string, number, 'x'|'y'|'z'][],
 *   walk: number, run: number, over: [string, 'x'|'y'|'z', number][]}}
 *   giros a aplicar na ordem (graus) e deslocamentos (m), pesos dos clipes de andar e de correr (nessa
 *   ordem) e giros por cima deles
 */
export function poseFor(g) {
  const pose = builder();
  const blink = blinkAt(g.time);
  for (const [tag, s] of SIDES) {
    pose.move(`eyelid_up_${tag}`, -0.005 * blink);
    side(pose, g, tag, s);
  }
  trunk(pose, g);
  alive(pose, g, clamp(1 - g.blend * 1.1, 0, 1) * (1 - g.air));
  if (g.gesture && g.gestureWeight > 0.001) GESTURES[g.gesture].apply(pose, g.gestureWeight, g.gestureTime);
  const over = builder();
  steer(over, g);
  land(over, g);
  loose(over, g);
  grip(over, g);
  const moving = g.blend * (1 - g.air);
  const run = moving * g.run;
  return { ...pose.done(), walk: run < 1 ? (moving - run) / (1 - run) : 0, run, over: over.done().turn };
}
