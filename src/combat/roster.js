/**
 * Elenco dos inimigos: cada robô é a paródia de uma IA famosa.
 * `kind` = corpo (humanoid, dog, drone); `accent` = cor da luz; `face` = desenho dos olhos; `scale` = tamanho do corpo;
 * `speed` em m/s; `range` = de onde ataca (m); `windup` = aviso antes do golpe (s); `rest` = pausa depois dele (s);
 * `blow` = o que o golpe faz com o Guto: `light` sacode, `stagger` faz cambalear, `launch` arremessa;
 * `radius`/`height` = corpo para acertos (m); `armor` = golpes que aguenta sem perder o ataque.
 */
const HUMANOID = { kind: 'humanoid', scale: 1, hp: 60, damage: 8, speed: 2.1, range: 1.15, windup: 0.5, rest: 1.3, radius: 0.3, height: 1.75, armor: 0, points: 100, attack: 'jab', blow: 'light', trim: '#17191c' };
const DOG = { kind: 'dog', scale: 1, hp: 36, damage: 6, speed: 3.4, range: 2, windup: 0.5, rest: 1.5, radius: 0.34, height: 0.7, armor: 0, points: 70, attack: 'leap', blow: 'stagger', trim: '#17191c' };
const DRONE = { kind: 'drone', scale: 1, hp: 24, damage: 7, speed: 2.8, range: 4.2, windup: 0.7, rest: 2.4, radius: 0.36, height: 0.4, armor: 0, points: 80, attack: 'shot', blow: 'light', trim: '#17191c' };

export const ROSTER = {
  gepeto: { ...HUMANOID, name: 'Chat GePeTo', accent: '#19c39a', face: 'dots' },
  claudio: { ...HUMANOID, name: 'Cláudio', accent: '#e07a4f', face: 'smile', hp: 70, speed: 1.9 },
  gemeo: { ...HUMANOID, name: 'Gêmeo', accent: '#6f8cff', face: 'diamond', hp: 42, speed: 2.7, scale: 0.95, damage: 6, windup: 0.4 },
  deepsico: { ...HUMANOID, name: 'DeepSico', accent: '#3f63ff', face: 'wave', hp: 64, speed: 2.3 },
  grokao: { ...HUMANOID, name: 'Grokão', accent: '#ff4b3e', face: 'cross', hp: 120, scale: 1.12, damage: 12, armor: 1, windup: 0.6, points: 250, blow: 'launch', trim: '#08090a' },
  lhama: { ...DOG, name: 'Lhama', accent: '#3aa0ff', face: 'dots' },
  qwencao: { ...DOG, name: 'Qwen-Cão', accent: '#a56bff', face: 'line', hp: 44, speed: 3.8 },
  copiloto: { ...DRONE, name: 'Copiloto', accent: '#35c6f4', face: 'dots' },
  mistralha: { ...DRONE, name: 'Mistralha', accent: '#ff9a2e', face: 'line', speed: 3.6, windup: 0.55 },
  perplexo: { ...DRONE, name: 'Perplexo', accent: '#2fd0c4', face: 'ring' },
  chefao: { ...HUMANOID, name: 'Chat GePeTo Pro Max', accent: '#19e3a8', face: 'angry', boss: true, hp: 320, scale: 1.32, damage: 16, speed: 1.9, range: 1.5, windup: 0.75, rest: 1.1, radius: 0.42, armor: 3, points: 1000, attack: 'slam', blow: 'launch', trim: '#0b2b24' },
};
