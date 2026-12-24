/**
 * Lotes do Beco São Geraldo, de oeste para leste, como aparecem no Street View (nov/2019; a boca, jul/2024).
 * Só dados. Imagens do Google serviram de referência visual; nenhuma é usada no jogo.
 * As posições em x foram medidas pelo ângulo de cada peça em um ou dois panoramas (câmeras em x = 0, -12,8,
 * -22,4, -32,4, -41,7, -56,2 e -66,6): ao mexer, medir de novo em vez de estimar.
 *
 * Lote: side -1 = norte, +1 = sul; x0..x1 = frente ao longo do beco (m, leste positivo); set = recuo da frente
 * (set1 = recuo na ponta leste, quando a casa é enviesada); depth = fundo; wall = chave de COLORS.
 * Com `h` é muro (sem telhado; turn0/turn1 = volta do muro para dentro nas pontas); sem `h` é casa de `floors` pavimentos.
 * Itens: x = centro (mundo), y = base acima do piso ali (m), w/h = medidas, s = estilo, c = cor.
 * `east`/`west` = peças da parede lateral; nelas x = metros a partir do canto da frente.
 */

const win = (x, y, w, h, s, extra) => ({ k: 'win', x, y, w, h, s, ...extra });
const gate = (x, w, h, s, c, extra) => ({ k: 'gate', x, w, h, s, c, ...extra });
const door = (x, w, h, s, c, extra) => ({ k: 'door', x, w, h, s, c, ...extra });
const clad = (x0, x1, y, h, m) => ({ k: 'clad', x0, x1, y, h, m });
const band = (x0, x1, y, h, d, key) => ({ k: 'band', x0, x1, y, h, d, key });
const porch = (x0, x1, y, h, extra) => ({ k: 'porch', x0, x1, y, h, ...extra });
const cobogo = (x, y, w, h) => ({ k: 'cobogo', x, y, w, h });
const pipe = (x, y, h, r) => ({ k: 'pipe', x, y, h, r });
const meters = (x, y, n) => ({ k: 'meters', x, y, n });

const WOOD = '#6a4128';
const WHITE_IRON = '#d9d9d4';
const BROWN = '#5b3a2c';

/** Casas e muros dos dois lados. */
export const LOTS = [
  // ---------------- lado norte (oeste → leste) ----------------
  {
    id: 'taiBar', name: 'Tai Bar', side: -1, x0: -73.5, x1: -62, set: 0, set1: 1.5, back: [[-65.5, 2], [-77.2, 3.5]], floors: 2, wall: 'cream', roof: 'hip', avenue: 'shop',
    items: [
      clad(-73.5, -62, 0, 1.1, 'chapisco'), win(-71.5, 1.5, 2.1, 1.05, 'heartbars'), win(-69.2, 1.5, 1.7, 1.05, 'heartbars'),
      win(-72.3, 3.5, 1.6, 1.9, 'heartbars'), win(-66.1, 3.8, 1.2, 1.3, 'alu'), win(-63.6, 3.8, 1.1, 1.3, 'alu'),
    ],
  },
  { id: 'muretaTai', side: -1, x0: -67.7, x1: -62, h: 1.15, turn0: 0.7, wall: 'cement', finish: 'chapisco', coping: 'slab', items: [] },
  {
    id: 'casaCoracao', side: -1, x0: -62, x1: -53.8, depth: 8, floors: 2, wall: 'offwhite', roof: 'hip',
    items: [
      clad(-62, -53.8, 0, 1.05, 'chapisco'), pipe(-61.6, 0, 5.3), win(-58.95, 1.95, 1.1, 0.68, 'bars'),
      win(-55.85, 1.2, 1.35, 1.45, 'heart'), porch(-61.3, -54.2, 3.05, 2.2),
    ],
    west: [door(0.8, 0.85, 2.15, 'iron', '#8a5b43'), { k: 'eave', x0: 0.25, x1: 1.5, y: 2.55, d: 0.3, m: 'clay' }, win(0.8, 3.85, 1.2, 1.05, 'alu')],
  },
  {
    id: 'muroOcre', side: -1, x0: -53.8, x1: -45.3, h: 3.6, wall: 'ochre', coping: 'slab',
    items: [gate(-51.95, 3.5, 2.4, 'sheet', '#2f5c96', { topBars: 0.66 }), { k: 'mural', x: -48.0 }],
  },
  { id: 'predioAlto', side: -1, x0: -53.2, x1: -47, set: 7, depth: 6, floors: 2, wall: 'white', roof: 'laje', tanks: [[-49, -5]], items: [] },
  {
    id: 'casaSalmao', side: -1, x0: -45.3, x1: -39, depth: 8, floors: 2, wall: 'salmon', roof: 'laje',
    items: [
      gate(-44.95, 0.55, 2.3, 'bars', '#3e332c'), meters(-44.5, 1.35, 1), door(-43.75, 0.8, 2.15, 'iron', '#7d5140'),
      door(-40.1, 0.8, 2.15, 'iron', '#7d5140'), band(-44.6, -39, 2.75, 0.18, 0.3, 'slab'),
      win(-43.5, 3.9, 1.3, 1.5, 'hole'), win(-40.3, 3.75, 1.5, 1.4, 'bars', { c: '#c9c6bd' }),
    ],
    west: [clad(0, 8, 0, 6.6, 'paint:offwhite')],
  },
  {
    id: 'casaGrade', side: -1, x0: -39, x1: -30.1, depth: 8, floors: 3, wall: 'white', roof: 'laje',
    items: [
      door(-38.5, 0.65, 2.25, 'iron', WHITE_IRON), clad(-38, -34, 0, 1.2, 'chapisco'),
      win(-37.1, 1.25, 1.7, 1.35, 'grid', { c: WHITE_IRON }), win(-34.95, 1.25, 1.6, 1.35, 'grid', { c: WHITE_IRON }),
      gate(-32.1, 3.6, 2.6, 'bars', WHITE_IRON), band(-39.1, -30.1, 2.72, 0.3, 0.5, 'paint:white'),
      porch(-38.7, -30.5, 3.05, 2.4, { columns: 4 }), porch(-38.7, -30.5, 6.0, 2.3, { columns: 4 }), { k: 'pot', x: -30.75, y: 4.15 },
    ],
  },
  {
    id: 'casaArco', side: -1, x0: -30.1, x1: -22, depth: 8, floors: 3, wall: 'cream', roof: 'laje', tanks: [[-25, -5]],
    items: [
      clad(-29.4, -22, 0, 2.74, 'stonewhite'), meters(-29.75, 1.35, 1), win(-27.75, 0.95, 2.1, 1.25, 'grid', { c: '#77726a', diamond: true }),
      gate(-25.3, 1.25, 2.15, 'diamond', '#5a5550'), gate(-23.4, 2.15, 2.15, 'diamond', '#c6c3ba'),
      win(-27.6, 3.45, 1.0, 1.35, 'arch'), win(-23.75, 3.45, 1.2, 1.6, 'arch'), porch(-29.8, -22.3, 6.0, 2.3, { columns: 3 }),
    ],
  },
  {
    id: 'casaMadeira', side: -1, x0: -22, x1: -10.5, set: 0, set1: 1.2, depth: 9, floors: 2, wall: 'lightgray', roof: 'laje',
    items: [
      clad(-22, -10.5, 0, 2.75, 'woodtile'), band(-22, -10.5, 2.9, 0.14, 0.3, 'woodtile'),
      win(-18.4, 1.1, 1.95, 1.15, 'grid', { c: '#d8d2c6', diamond: true }), win(-16.95, 1.1, 0.8, 1.15, 'grid', { c: '#33363a' }),
      gate(-14.6, 3.5, 2.5, 'sheet', '#59616b', { topBars: 0.62 }), door(-11.15, 0.8, 1.95, 'iron', '#3f3a36', { y: 0.7 }),
      { k: 'steps', x: -11.15, w: 1.2, h: 0.7, n: 3, d: 0.85 },
      win(-20.9, 3.45, 1.0, 1.5, 'arch'), win(-17.9, 3.45, 0.85, 1.25, 'arch'), pipe(-16.45, 2.9, 3.4), porch(-16.1, -10.7, 3.2, 2.2, { columns: 3 }),
    ],
    east: [porch(0.3, 8.6, 3.2, 2.2, { columns: 5 })],
  },
  {
    id: 'muroBloco', side: -1, x0: -10.5, x1: -4.2, h: 1.95, turn0: 1.3, wall: 'cement', finish: 'block', coping: 'slab',
    items: [band(-10.4, -9.1, 1.6, 0.42, 0.06, 'cloth:#3b6fb6'), band(-10.4, -8.8, 1.97, 0.08, 0.1, 'cloth:#3b6fb6'), meters(-4.45, 1.2, 1)],
  },
  {
    id: 'muroBranco', side: -1, x0: -4.2, x1: -1.4, h: 1.9, wall: 'offwhite', coping: 'slab',
    items: [door(-3.4, 0.8, 2.0, 'sheet', '#1f1f21'), gate(-2.25, 0.8, 2.0, 'bars', WHITE_IRON, { ornate: true })],
  },
  { id: 'telheiroNorte', side: -1, x0: -8.95, x1: -2.2, set: 1.6, depth: 6, floors: 1, wall: 'cement', roof: 'fibro', items: [] },
  {
    id: 'casaPano', side: -1, x0: -1.4, x1: 7, depth: 6, floors: 1, wall: 'cement', roof: 'laje',
    items: [
      clad(0.7, 7, 0, 1.6, 'block'), win(-0.6, 1.65, 0.75, 0.8, 'hole', { c: '#5f8f72' }), win(1.5, 1.8, 1.5, 0.72, 'cloth', { c: '#7c2224' }),
      door(4.5, 0.85, 2.15, 'iron', '#6f9a80'), { k: 'eave', x0: -1.4, x1: 7, y: 3.1, d: 0.6, m: 'fibro' },
    ],
  },
  { id: 'muroNorte', side: -1, x0: 7, x1: 17.3, h: 2.3, wall: 'cement', finish: 'block', coping: 'slab', items: [door(11, 0.9, 2.0, 'iron', '#55585c')] },
  {
    id: 'casaClara', side: -1, x0: 7.3, x1: 16, set: 2.2, depth: 9, floors: 2, wall: 'white', roof: 'laje', tanks: [[10, -8]],
    items: [win(9.4, 3.6, 1.2, 1.0, 'alu'), win(13.2, 3.6, 1.2, 1.0, 'alu')],
  },

  // ---------------- lado sul (oeste → leste) ----------------
  {
    id: 'esquina', side: 1, x0: -72, x1: -58.4, back: [[-58.4, 20.5], [-68.4, 22.5]], floors: 3, wall: 'offwhite', roof: 'laje', avenue: 'corner',
    items: [
      band(-72, -58.4, 2.75, 0.22, 0.22, 'slab'), band(-72, -58.4, 5.65, 0.2, 0.18, 'slab'),
      win(-69.6, 2.1, 1.1, 0.4, 'bars'), win(-68.2, 1.85, 0.55, 0.75, 'bars', { c: '#7a2f28' }), win(-65.6, 1.15, 1.55, 1.4, 'bars', { c: '#8a5a3a' }),
      win(-62, 1.15, 1.5, 1.45, 'bars', { c: '#8a5a3a' }), band(-63.5, -62.95, 2.3, 0.4, 0.4, 'frame'),
      win(-64.9, 4.1, 1.35, 1.25, 'alu'), win(-61.5, 4.0, 0.95, 1.2, 'alu'), win(-65.6, 6.7, 1.8, 1.2, 'alu'), win(-61.8, 6.7, 1.8, 1.2, 'alu'), porch(-71.6, -69.4, 6.75, 1.35, { bare: true }), porch(-69.2, -67, 6.75, 1.35, { bare: true }),
    ],
    east: [clad(0.5, 5.6, 4.35, 0.75, 'brick'), cobogo(3.05, 5.15, 5.0, 1.0), pipe(0.25, 0, 8.6)],
  },
  {
    id: 'muroCesta', side: 1, x0: -58.4, x1: -53.1, h: 2.75, wall: 'beige', finish: 'basket', coping: 'clay',
    items: [gate(-54.8, 3.1, 2.1, 'sheet', '#9aa0a4')],
  },
  {
    id: 'casaCinza', side: 1, x0: -58.3, x1: -52, set: 2.8, depth: 7, floors: 2, wall: 'gray', roof: 'laje', tanks: [[-55, 16]],
    items: [win(-53.9, 3.4, 1.4, 1.25, 'bars'), win(-56, 3.7, 1.0, 0.95, 'alu'), pipe(-57.4, 0, 5.9)],
  },
  {
    id: 'muroMedidor', side: 1, x0: -53.1, x1: -50.7, h: 2.6, turn1: 1.3, wall: 'offwhite', coping: 'slab',
    items: [meters(-52.6, 1.5, 2), door(-51.25, 0.8, 2.05, 'iron', '#6b4a3a')],
  },
  { id: 'muretaBege', side: 1, x0: -50.7, x1: -41.3, h: 1.1, wall: 'cement', finish: 'stone', coping: 'slab', items: [] },
  {
    id: 'casaBege', side: 1, x0: -50.7, x1: -36.5, set: 1.2, depth: 9, floors: 2, wall: 'beige', roof: 'laje',
    items: [
      clad(-50.7, -40.2, 0, 0.95, 'stone'), band(-50.7, -36.5, 2.75, 0.14, 0.26, 'slab'),
      win(-48.3, 1.05, 1.6, 1.4, 'louver', { bars: true }), win(-45.8, 1.05, 1.6, 1.4, 'louver', { bars: true }), win(-42.2, 1.05, 1.6, 1.4, 'louver', { bars: true }),
      gate(-38.45, 2.8, 2.55, 'sheet', '#6f4b36', { topBars: 0.55 }),
      win(-42.2, 4.0, 1.6, 1.4, 'louver', { bars: true }), win(-38.2, 4.0, 1.6, 1.4, 'louver', { bars: true }),
      win(-46.92, 4.25, 1.75, 1.3, 'hole'), win(-45.28, 4.25, 1.35, 1.3, 'hole'), win(-49.2, 4.25, 1.6, 1.3, 'hole'),
      band(-47.85, -44.55, 4.4, 1.25, 0.14, 'awning:#2c4f9e'), band(-50.05, -48.35, 4.75, 0.9, 0.14, 'awning:#2c4f9e'),
      { k: 'dish', x: -44.2, y: 6.3 }, { k: 'dish', x: -48.1, y: 6.3 },
    ],
    east: [clad(0, 9, 0, 2.72, 'paint:#9a6a4c'), cobogo(2.2, 1.85, 3.0, 0.8)],
  },
  { id: 'pilarBege', side: 1, x0: -37.1, x1: -36.5, h: 1.7, turn1: 1.3, wall: 'white', finish: 'tilewhite', coping: 'slab', items: [band(-36.95, -36.65, 1.0, 0.4, 0.1, 'plastic:#a4633a'), pipe(-37.0, 1.7, 2.4, 0.03)] },
  {
    id: 'muroArvore', side: 1, x0: -36.5, x1: -24.5, h: 1.45, wall: 'cement', coping: 'slab', railing: true,
    items: [gate(-29.8, 3.5, 2.4, 'sheet', '#4b3c35'), band(-30.45, -29.7, 0.12, 1.95, 0.085, 'awning:#a9aaa7'), band(-34.15, -33.85, 0, 2.3, 0.1, 'paint:cement')],
  },
  {
    id: 'casaTijolo', side: 1, x0: -24.5, x1: -15.4, depth: 9, floors: 2, wall: 'pinkcream', roof: 'laje', tanks: [[-20, 9]],
    items: [
      clad(-24.5, -18.4, 3.75, 2.2, 'brick'), band(-24.5, -15.4, 2.75, 0.2, 0.3, 'slab'), band(-24.5, -18.4, 2.95, 0.8, 0.02, 'mortar'),
      porch(-18.2, -17.1, 3.75, 1.9, { bare: true, inside: 'brick' }), porch(-16.9, -15.7, 3.75, 1.9, { bare: true, inside: 'brick' }),
      ...[-24.35, -21.4, -18.3, -17, -15.55].map((x) => ({ k: 'col', x, y: 2.95, h: 2.95 })),
      win(-20.1, 4.9, 0.35, 0.35, 'hole'), win(-22.6, 4.9, 0.35, 0.35, 'hole'),
      pipe(-24.3, 0, 2.75), gate(-23.0, 2.55, 1.8, 'bars', '#6e2f35', { arch: 0.55 }),
      cobogo(-20.2, 1.3, 2.1, 1.3), cobogo(-18.05, 1.3, 1.75, 1.3), door(-16.2, 0.65, 2.05, 'iron', BROWN),
    ],
  },
  {
    id: 'casaVerde', side: 1, x0: -15.4, x1: -5.2, depth: 10, floors: 2, wall: 'palegreen', roof: 'laje', tanks: [[-10, 9]],
    items: [
      gate(-12.65, 4.6, 2.3, 'sheet', '#7a4a38', { topBars: 0.55 }),
      porch(-14.9, -12.3, 2.98, 0.85, { bare: true, inside: 'brick' }), porch(-11.9, -10.2, 2.98, 0.85, { bare: true }),
      porch(-9.7, -8.5, 2.98, 0.85, { bare: true }), porch(-7.9, -6.3, 2.98, 0.85, { bare: true }),
      win(-10.2, 4.7, 2.2, 1.15, 'hole'), win(-7.0, 4.65, 1.15, 1.2, 'alu'),
    ],
    // lateral vista de quem está no ponto do link: tijolo aparente com colunas e cinta de concreto
    east: [
      clad(0, 10, 0, 6.6, 'brick'), band(0, 10, 2.75, 0.22, 0.05, 'mortar'),
      ...[0.12, 1.5, 5.2, 9.8].map((x) => band(x - 0.12, x + 0.12, 0, 6.6, 0.05, 'mortar')),
      win(0.82, 3.95, 0.95, 1.1, 'alu'), win(0.75, 1.9, 0.8, 0.75, 'hole'), win(3.3, 1.1, 1.0, 1.1, 'alu'),
    ],
  },
  {
    id: 'muroJardim', side: 1, x0: -5.2, x1: 3, h: 1.6, wall: 'cement', finish: 'block', coping: 'slab',
    items: [meters(-3.6, 0.9, 3), pipe(-2.75, 0, 4.3, 0.035), { k: 'bush', x0: -4.6, x1: 1.2, back: 0.9 }],
  },
  {
    id: 'casaIxora', side: 1, x0: -2.4, x1: 8, set: 6, depth: 9, floors: 2, wall: 'white', roof: 'laje',
    items: [
      win(-0.75, 1.0, 1.15, 1.3, 'arch'), gate(2.7, 2.7, 2.4, 'bars', '#3a302a'), door(2.7, 1.0, 2.2, 'wood', WOOD), porch(5.0, 7.8, 0.1, 2.5, { bare: true }),
      win(-0.75, 3.9, 1.15, 1.3, 'arch'), win(2.6, 3.7, 1.9, 1.6, 'arch'), porch(5.0, 7.8, 3.05, 2.2), { k: 'terrace', x0: -2.4, x1: 8 },
    ],
  },
  {
    id: 'portaoTelhado', side: 1, x0: 3, x1: 7, h: 0.9, wall: 'cement', finish: 'block', coping: 'none',
    items: [gate(5, 3.7, 2.05, 'wood', '#4e2e25', { slats: true }), { k: 'eave', x0: 3, x1: 7, y: 2.4, d: 0.4, m: 'clay', posts: true }],
  },
  {
    id: 'muroSul', side: 1, x0: 7, x1: 17.3, h: 2.1, wall: 'offwhite', coping: 'clay',
    items: [band(6.98, 7.5, 0, 3.7, 0.14, 'paint:white'), meters(8, 1.3, 1), gate(10.4, 3.2, 2.0, 'sheet', '#a9aaa7')],
  },
  { id: 'casaTerrea', side: 1, x0: 9.5, x1: 16, set: 2.5, depth: 9, floors: 1, wall: 'offwhite', roof: 'fibro', items: [] },
];

/** Construções fora do alinhamento do beco: fundo sem saída, frente da avenida e marcos vistos ao longe. */
export const EXTRA_BUILDINGS = [
  { id: 'casaFundo', blank: true, floors: 1, wall: 'white', roof: 'laje', poly: [[17.3, -5.8], [24, -6.3], [24.3, 1.2], [17.4, 1.4]] },
  { id: 'predioAmarelo', floors: 3, wall: 'yellow', roof: 'laje', poly: [[25, -16], [34, -16.5], [34.2, -7.5], [25.2, -7]] },
  { id: 'casaPortao', floors: 1, wall: 'white', roof: 'fibro', avenue: 'gate', poly: [[-79.7, -1.9], [-72, -3.4], [-70, 1.8], [-77.25, 3.4]] },
];

/**
 * Postes (x, lado), medidos em dois panoramas: os três de concreto com luminária ficam no lado SUL; no norte só há o
 * de madeira encostado na casa do pano (baixo, sem rede) e o do fundo.
 */
export const POLES = [
  { x: -59.1, side: 1, lamp: true }, { x: -36.9, side: 1, lamp: true }, { x: -4.5, side: 1, lamp: true },
  { x: 0.5, side: -1, wood: true, low: true }, { x: 13, side: -1, wood: true },
];

/** Árvores reais: a grande do quintal sul e as dos quintais vistos no satélite. */
export const TREES = [
  { x: -33.6, z: 8.2, s: 1.05, h: 3.9 },
  { x: -31.4, z: 9.0, s: 1.1, h: 3.1 },
  { x: -28.9, z: 8.4, s: 0.95, h: 3.6 },
  { x: -33, z: 13, s: 1.5 },
  { x: -28.5, z: 13.5, s: 1.4 },
  { x: -47, z: -9, s: 1.6 },
  { x: -13, z: -15, s: 1.8 },
  { x: 14, z: -15, s: 1.2 },
  { x: 8, z: 14, s: 1.3 },
  { x: 30, z: 6, s: 1.4 },
  { x: 33, z: 2, s: 1.2 },
];
