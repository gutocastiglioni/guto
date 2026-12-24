import * as THREE from 'three';
import { ALLEY, FACE_GAP, edgeZ, groundAt, setAt } from './layout.js';
import { quadWall } from './polygon.js';

/**
 * Peças de fachada de um lote (janelas, portões, portas, revestimentos, varandas, cobogó, medidores…).
 * Cada peça é posicionada pelo x do mundo e acompanha a frente do lote; `off` = metros para fora da parede,
 * na direção do beco (a parede fica a 0,10 m do corredor livre).
 */

const ALU = 'alu';
const UPPER = 1.8; // acima disso a peça segue o nível da casa, não o piso inclinado

/**
 * Sistema local da frente de um lote.
 * @param {{side:number, x0:number, x1:number, set?:number, set1?:number}} lot
 * @param {number} level piso da casa (m); em muro (`lot.h`) toda peça segue o piso, como o próprio muro
 */
export function lotFrame(lot, level) {
  const lineZ = (x) => edgeZ(x, lot.side, FACE_GAP + setAt(lot, x));
  const at = (x) => {
    const z = lineZ(x);
    const slope = (lineZ(x + 0.02) - lineZ(x - 0.02)) / 0.04;
    const k = 1 / Math.hypot(1, slope);
    const ux = k, uz = slope * k;
    const rotY = Math.atan2(-uz, ux);
    return {
      x, z, ux, uz, rotY,
      nx: lot.side * uz, nz: -lot.side * ux,
      face: lot.side < 0 ? rotY : rotY + Math.PI, // rotação em que o +z local aponta para o beco
    };
  };
  const base = (x, y) => (y < UPPER || lot.h ? groundAt(x, lineZ(x)) : level) + y;
  const point = (f, dx, o) => [f.x + f.ux * dx + f.nx * o, f.z + f.uz * dx + f.nz * o];
  /** Trechos retos de x0 a x1 (quebra nas dobras do beco). */
  const spans = (x0, x1) => {
    const xs = [x0, ...ALLEY.map((p) => p.x).filter((x) => x > x0 + 0.05 && x < x1 - 0.05), x1];
    return xs.slice(1).map((b, i) => [xs[i], b]);
  };
  /** Sistema reto para uma peça de largura w sobre uma dobra: apoia nas duas pontas em vez de entrar na parede. */
  const flat = (x, w) => {
    const [x0, x1] = [x - w / 2, x + w / 2];
    const bends = spans(x0, x1).slice(1).map(([b]) => b);
    if (!bends.length) return self;
    const [z0, z1] = [lineZ(x0), lineZ(x1)], L = Math.hypot(x1 - x0, z1 - z0);
    const ux = (x1 - x0) / L, uz = (z1 - z0) / L, nx = lot.side * uz, nz = -lot.side * ux;
    const push = Math.max(0, ...bends.map((b) => (b - x0) * nx + (lineZ(b) - z0) * nz)); // quanto a dobra avança
    const rotY = Math.atan2(-uz, ux);
    const chord = (q) => {
      const t = (q - x0) / (x1 - x0);
      return { x: q + nx * push, z: z0 + (z1 - z0) * t + nz * push, ux, uz, rotY, nx, nz, face: lot.side < 0 ? rotY : rotY + Math.PI };
    };
    return { ...self, at: chord };
  };
  const self = { lot, level, at, base, point, spans, flat };
  return self;
}

/**
 * Sistema local de uma parede lateral, com as mesmas funções de `lotFrame`; x = metros a partir do canto da frente.
 * @param {number[]} corner canto da frente [x, z]
 * @param {number[]} end canto dos fundos [x, z]
 * @param {number[]} normal direção para fora da casa
 * @param {number} level piso da casa (m)
 */
export function sideFrame(corner, end, normal, level) {
  const L = Math.hypot(end[0] - corner[0], end[1] - corner[1]);
  const ux = (end[0] - corner[0]) / L, uz = (end[1] - corner[1]) / L;
  const side = normal[0] * uz - normal[1] * ux > 0 ? 1 : -1;
  const rotY = Math.atan2(-uz, ux);
  const at = (t) => ({
    x: corner[0] + ux * t, z: corner[1] + uz * t, ux: 1, uz: 0, rotY, nx: normal[0], nz: normal[1], face: side < 0 ? rotY : rotY + Math.PI,
  });
  const base = (t, y) => (y < UPPER ? groundAt(at(t).x, at(t).z) : level) + y;
  const point = (f, dx, o) => [f.x + ux * dx + f.nx * o, f.z + uz * dx + f.nz * o];
  return { lot: { side }, level, at, base, point, spans: (a, b) => [[a, b]] };
}

/** Caixa centrada em (x + dx ao longo da frente, y absoluto, off para o beco). */
function box(B, F, key, w, h, d, x, y, off, { dx = 0, tile = 2, roll = 0 } = {}) {
  const f = F.at(x);
  const [px, pz] = F.point(f, dx, off);
  if (!roll) {
    B.box(key, w, h, d, px, y, pz, { rotY: f.rotY, tile });
    return;
  }
  const m = new THREE.Matrix4().makeRotationY(f.face).multiply(new THREE.Matrix4().makeRotationZ(roll));
  B.add(key, new THREE.BoxGeometry(w, h, d), m.setPosition(px, y, pz));
}

/** Forma plana (ou curva) de frente para o beco. */
function shape(B, F, key, geometry, x, y, off, { dx = 0 } = {}) {
  const f = F.at(x);
  const [px, pz] = F.point(f, dx, off);
  B.add(key, geometry, new THREE.Matrix4().makeRotationY(f.face).setPosition(px, y, pz));
}

/** Plano de w x h com UV em metros (uma repetição a cada `tile` m). */
function plane(w, h, tile) {
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * w) / tile, (uv.getY(i) * h) / tile);
  return g;
}

/**
 * Faixa de parede de x0 a x1 (revestimento, fundo de vão, mancha), acompanhando o piso quando começa baixo.
 * `fit` estica a textura para a altura toda (manchas); `flat` = retângulo em nível (fundo de vão).
 */
export function panel(B, F, key, x0, x1, y, h, off = 0.015, { tile = 1.2, fit = false, flat = false } = {}) {
  for (const [a, b] of F.spans(x0, x1)) {
    const fa = F.at(a + 0.001), fb = F.at(b - 0.001);
    let p = [fa.x + fa.nx * off, fa.z + fa.nz * off], q = [fb.x + fb.nx * off, fb.z + fb.nz * off];
    const mid = (a + b) / 2;
    let ya = F.base(flat ? mid : a, y), yb = F.base(flat ? mid : b, y);
    const tall = !flat && y < 1 && y + h > 2.5;
    let ta = tall ? F.level + y + h : ya + h, tb = tall ? F.level + y + h : yb + h;
    if (F.lot.side < 0) { [p, q] = [q, p]; [ya, yb] = [yb, ya]; [ta, tb] = [tb, ta]; }
    const g = quadWall(p, q, ya, yb, ta, tb, tile);
    if (fit) {
      // quadWall: vértices (a0, b1, b0, a0, a1, b1)
      const L = Math.hypot(q[0] - p[0], q[1] - p[1]) / 3;
      [[0, 0], [L, 1], [L, 0], [0, 0], [0, 1], [L, 1]].forEach(([u, v], i) => g.attributes.uv.setXY(i, u, v));
    }
    B.add(key, g);
  }
}

/** Grade de ferro: barras verticais e travessas. */
function grille(B, F, x, y, w, h, color, off = 0.08, gap = 0.12) {
  const key = `iron:${color}`;
  for (let dx = -w / 2; dx <= w / 2 + 0.001; dx += w / Math.round(w / gap)) box(B, F, key, 0.018, h, 0.018, x, y + h / 2, off, { dx });
  for (const k of [0.03, h * 0.5, h - 0.03]) box(B, F, key, w, 0.022, 0.022, x, y + k, off);
}

/** Moldura de quatro lados. */
function frame(B, F, key, x, y, w, h, t = 0.06, d = 0.08) {
  box(B, F, key, w + 2 * t, t, d, x, y + h + t / 2, d / 2);
  box(B, F, key, w + 2 * t, t, d, x, y - t / 2, d / 2);
  for (const s of [-1, 1]) box(B, F, key, t, h, d, x, y + h / 2, d / 2, { dx: s * (w / 2 + t / 2) });
}

/** Venezianas de madeira: duas folhas de palhetas. */
function louvers(B, F, x, y, w, h, color) {
  box(B, F, `wood:${color}`, w, h, 0.03, x, y + h / 2, 0.015, { tile: 1 });
  for (const s of [-1, 1]) {
    for (let k = 0.08; k < h - 0.05; k += 0.085) box(B, F, `wood:${color}`, w / 2 - 0.1, 0.035, 0.03, x, y + k, 0.04, { dx: (s * w) / 4 });
  }
  box(B, F, 'recess', 0.02, h, 0.02, x, y + h / 2, 0.045);
}

const WINDOWS = {
  alu(B, F, it, y) {
    box(B, F, 'glass', it.w, it.h, 0.03, it.x, y + it.h / 2, 0.01);
    frame(B, F, ALU, it.x, y, it.w, it.h, 0.045, 0.06);
    for (const dx of [-it.w / 4, 0, it.w / 4]) box(B, F, ALU, 0.025, it.h, 0.02, it.x, y + it.h / 2, 0.035, { dx });
    box(B, F, 'slab', it.w + 0.2, 0.05, 0.1, it.x, y - 0.07, 0.05);
  },
  bars(B, F, it, y) {
    box(B, F, 'glass', it.w, it.h, 0.03, it.x, y + it.h / 2, 0.01);
    frame(B, F, 'wood:#5a3a26', it.x, y, it.w, it.h, 0.05, 0.05);
    box(B, F, 'wood:#5a3a26', 0.04, it.h, 0.02, it.x, y + it.h / 2, 0.03);
    grille(B, F, it.x, y, it.w + 0.08, it.h, it.c || '#3a302a');
  },
  heart(B, F, it, y) {
    box(B, F, 'glass', it.w, it.h, 0.03, it.x, y + it.h / 2, 0.01);
    frame(B, F, 'wood:#8a6a4a', it.x, y, it.w, it.h, 0.07, 0.06);
    for (const dx of [-it.w / 6, it.w / 6]) box(B, F, 'wood:#8a6a4a', 0.07, it.h, 0.03, it.x, y + it.h / 2, 0.03, { dx });
    for (const k of [0.33, 0.66, 0.84]) box(B, F, 'wood:#8a6a4a', it.w, 0.05, 0.03, it.x, y + it.h * k, 0.03);
    grille(B, F, it.x, y, it.w + 0.1, it.h, '#6a5a48', 0.085, 0.19);
    for (const dx of [-0.32, 0.32]) {
      for (const k of [0.45, 0.72]) {
        for (const s of [-1, 1]) {
          shape(B, F, 'iron:#6a5a48', new THREE.TorusGeometry(0.065, 0.011, 4, 10), it.x, y + it.h * k, 0.085, { dx: dx + s * 0.06 });
        }
      }
    }
  },
  louver(B, F, it, y) {
    louvers(B, F, it.x, y, it.w, it.h, '#5b3b27');
    frame(B, F, 'wood:#6a4128', it.x, y, it.w, it.h, 0.06, 0.07);
    box(B, F, 'slab', it.w + 0.22, 0.05, 0.12, it.x, y - 0.08, 0.06);
    if (it.bars) grille(B, F, it.x, y - 0.02, it.w + 0.16, it.h + 0.04, '#4a3a30', 0.09, 0.15);
  },
  arch(B, F, it, y) {
    const r = it.w / 2, hr = it.h - r;
    louvers(B, F, it.x, y, it.w, hr, '#7c756a');
    shape(B, F, 'wood:#7c756a', new THREE.CircleGeometry(r, 20, 0, Math.PI), it.x, y + hr, 0.03);
    shape(B, F, 'paint:white', new THREE.TorusGeometry(r + 0.04, 0.055, 6, 24, Math.PI), it.x, y + hr, 0.03);
    for (const s of [-1, 1]) box(B, F, 'paint:white', 0.09, hr, 0.07, it.x, y + hr / 2, 0.035, { dx: s * (r + 0.04) });
    for (let a = 1; a < 6; a++) {
      const ang = (a * Math.PI) / 6;
      const roll = F.lot.side < 0 ? ang : Math.PI - ang; // o plano é espelhado no lado sul
      box(B, F, 'iron:#3a302a', r, 0.018, 0.018, it.x, y + hr + (Math.sin(ang) * r) / 2, 0.06, { dx: (Math.cos(ang) * r) / 2, roll });
    }
    grille(B, F, it.x, y, it.w, hr, '#3a302a', 0.07, 0.16);
    box(B, F, 'slab', it.w + 0.25, 0.06, 0.13, it.x, y - 0.04, 0.06);
  },
  /** Vão sem esquadria: fundo escuro e moldura de reboco; `c` = cor do batente que se vê por dentro, a leste. */
  hole(B, F, it, y) {
    box(B, F, 'recess', it.w, it.h, 0.03, it.x, y + it.h / 2, 0.012);
    if (it.c) box(B, F, `paint:${it.c}`, it.w * 0.28, it.h, 0.03, it.x, y + it.h / 2, 0.018, { dx: it.w * 0.36 });
    frame(B, F, 'slab', it.x, y, it.w, it.h, 0.04, 0.05);
  },
  /** Vão gradeado sem vidro: grade reta ou em losango. */
  grid(B, F, it, y) {
    box(B, F, 'recess', it.w, it.h, 0.03, it.x, y + it.h / 2, 0.015);
    if (it.diamond) shape(B, F, `lattice:${it.c}`, plane(it.w, it.h, 0.35), it.x, y + it.h / 2, 0.06);
    else grille(B, F, it.x, y, it.w, it.h, it.c, 0.065, 0.14);
    frame(B, F, `iron:${it.c}`, it.x, y, it.w, it.h, 0.04, 0.07);
  },
  /** Vão comprido com grade de corações (lateral do Tai Bar). */
  heartbars(B, F, it, y) {
    box(B, F, 'recess', it.w, it.h, 0.03, it.x, y + it.h / 2, 0.015);
    grille(B, F, it.x, y, it.w, it.h, '#7d5f57', 0.065, 0.15);
    for (let dx = -it.w / 2 + 0.3; dx < it.w / 2 - 0.15; dx += 0.45) {
      for (const s of [-1, 1]) shape(B, F, 'iron:#7d5f57', new THREE.TorusGeometry(0.07, 0.012, 4, 10), it.x, y + it.h * 0.78, 0.07, { dx: dx + s * 0.065 });
    }
  },
  cloth(B, F, it, y) {
    box(B, F, 'recess', it.w, it.h, 0.02, it.x, y + it.h / 2, 0.005);
    box(B, F, `cloth:${it.c}`, it.w - 0.1, it.h - 0.08, 0.015, it.x, y + it.h / 2, 0.025);
    for (let dx = -it.w / 2 + 0.3; dx < it.w / 2 - 0.2; dx += 0.42) box(B, F, 'cloth:#8a2123', 0.03, it.h - 0.1, 0.008, it.x, y + it.h / 2, 0.035, { dx });
    frame(B, F, 'slab', it.x, y, it.w, it.h, 0.11, 0.08);
    box(B, F, 'slab', 0.07, it.h, 0.03, it.x, y + it.h / 2, 0.045);
  },
};

const GATES = {
  bars(B, F, it, y) {
    box(B, F, 'recess', it.w, it.h, 0.05, it.x, y + it.h / 2, 0.006);
    grille(B, F, it.x, y + 0.04, it.w, it.h - 0.04, it.c, 0.075, 0.13);
    box(B, F, `iron:${it.c}`, it.w, 0.5, 0.012, it.x, y + 0.29, 0.06);
    frame(B, F, `iron:${it.c}`, it.x, y + 0.02, it.w, it.h - 0.02, 0.05, 0.08);
    if (it.ornate) {
      for (let dx = -it.w / 2 + 0.18; dx < it.w / 2 - 0.1; dx += 0.3) {
        for (const k of [0.36, it.h - 0.2]) shape(B, F, `iron:${it.c}`, new THREE.TorusGeometry(0.1, 0.012, 4, 14), it.x, y + k, 0.09, { dx });
      }
    }
  },
  sheet(B, F, it, y) {
    const h = it.h * (it.topBars === true ? 0.74 : it.topBars || 1); // topBars = parte fechada da altura
    box(B, F, `gate:${it.c}`, it.w, h, 0.05, it.x, y + h / 2, 0.035, { tile: 1 });
    if (it.topBars) {
      box(B, F, 'recess', it.w, it.h - h, 0.05, it.x, y + h + (it.h - h) / 2, 0.006);
      grille(B, F, it.x, y + h, it.w, it.h - h, '#33363a', 0.06, 0.14);
    }
    frame(B, F, `iron:${it.c}`, it.x, y + 0.02, it.w, it.h - 0.02, 0.05, 0.08);
    box(B, F, `iron:${it.c}`, 0.05, h, 0.03, it.x, y + h / 2, 0.065);
  },
  diamond(B, F, it, y) {
    box(B, F, 'recess', it.w, it.h, 0.05, it.x, y + it.h / 2, 0.006);
    shape(B, F, `lattice:${it.c}`, plane(it.w, it.h, 0.35), it.x, y + it.h / 2, 0.07);
    frame(B, F, `iron:${it.c}`, it.x, y + 0.02, it.w, it.h - 0.02, 0.06, 0.08);
    box(B, F, `iron:${it.c}`, 0.06, it.h, 0.03, it.x, y + it.h / 2, 0.07);
  },
  wood(B, F, it, y) {
    box(B, F, 'recess', it.w, it.h, 0.02, it.x, y + it.h / 2, 0.006);
    const step = it.slats ? 0.14 : 0.16, gap = it.slats ? 0.045 : 0.012;
    const n = Math.round(it.w / step);
    for (let i = 0; i < n; i++) {
      box(B, F, `wood:${it.c}`, it.w / n - gap, it.h - 0.05, 0.035, it.x, y + it.h / 2, 0.04, { dx: -it.w / 2 + ((i + 0.5) * it.w) / n, tile: 1 });
    }
    for (const k of [0.2, it.h - 0.22]) box(B, F, `wood:${it.c}`, it.w, 0.09, 0.02, it.x, y + k, 0.065, { tile: 1 });
  },
};

/** Portão; `arch` acrescenta a bandeira curva com grade (true = meia-lua; número = altura do arco em metros). */
function gate(B, F, it, y) {
  GATES[it.s](B, F, it, y);
  if (!it.arch) return;
  const r = it.w / 2, k = it.arch === true ? 1 : it.arch / r;
  shape(B, F, 'recess', new THREE.CircleGeometry(r, 24, 0, Math.PI).scale(1, k, 1), it.x, y + it.h, 0.031);
  shape(B, F, `iron:${it.c}`, new THREE.TorusGeometry(r, 0.035, 5, 24, Math.PI).scale(1, k, 1), it.x, y + it.h, 0.07);
  for (let dx = -r + 0.13; dx < r - 0.05; dx += 0.13) {
    const h = Math.sqrt(r * r - dx * dx) * k;
    box(B, F, `iron:${it.c}`, 0.018, h, 0.018, it.x, y + it.h + h / 2, 0.075, { dx });
  }
}

function door(B, F, it, y) {
  const wood = it.s === 'wood';
  box(B, F, wood ? `wood:${it.c}` : `gate:${it.c}`, it.w, it.h, 0.05, it.x, y + it.h / 2, 0.025, { tile: 1 });
  if (wood) {
    for (const k of [0.45, 1.4]) frame(B, F, 'wood:#4a2c1a', it.x, y + k - 0.3, it.w - 0.3, 0.6, 0.035, 0.06);
  }
  if (it.s === 'iron') {
    box(B, F, 'recess', it.w - 0.3, 0.55, 0.01, it.x, y + it.h - 0.45, 0.056);
    grille(B, F, it.x, y + it.h - 0.73, it.w - 0.3, 0.55, '#2c2c2c', 0.068, 0.11);
  }
  frame(B, F, 'frame', it.x, y, it.w, it.h, 0.05, 0.08);
  box(B, F, 'slab', it.w + 0.2, 0.1, 0.1, it.x, y + 0.02, 0.05);
}

/** Varanda/vão: fundo recuado em sombra, peitoril (ou grade), pilares e verga. */
function porch(B, F, it, wall) {
  const { x0, x1, y, h } = it;
  panel(B, F, it.inside === 'brick' ? 'brick:dim' : it.bare ? 'recess' : 'shade', x0, x1, y, h, 0.008, { tile: 1, flat: true });
  if (it.bare) { // vão aberto sem peitoril nem esquadria
    for (const [a, b] of F.spans(x0, x1)) {
      const x = (a + b) / 2, w = (b - a) / F.at(x).ux;
      for (const yy of [y, y + h]) box(B, F, `paint:${wall}`, w + 0.06, 0.07, 0.1, x, F.base(x, y) + yy - y, 0.05);
    }
    for (const x of [x0, x1]) box(B, F, `paint:${wall}`, 0.07, h, 0.1, x, F.base((x0 + x1) / 2, y) + h / 2, 0.05);
    return;
  }
  panel(B, F, 'grime:drip', x0, x1, y + h - 0.9, 0.9, 0.014, { fit: true });
  if (!it.open) {
    // porta e janela lá no fundo do vão
    const w = x1 - x0, yd = F.base(x0, y);
    box(B, F, 'wood:#6a4a34', 0.9, Math.min(2.0, h - 0.15), 0.02, x0 + w * 0.3, yd + Math.min(2.0, h - 0.15) / 2, 0.02, { tile: 1 });
    box(B, F, 'glass', 1.0, 0.9, 0.02, x0 + w * 0.68, yd + 1.45, 0.02);
    frame(B, F, ALU, x0 + w * 0.68, yd + 1.0, 1.0, 0.9, 0.05, 0.03);
  }
  const paint = `paint:${wall}`;
  for (const [a, b] of F.spans(x0, x1)) {
    const x = (a + b) / 2, w = (b - a) / F.at(x).ux;
    box(B, F, paint, w, 0.2, 0.22, x, F.base(x, y + h), 0.11);
    if (it.open) {
      box(B, F, 'slab', w + 0.1, 0.07, 0.12, x, F.base(x, y) - 0.02, 0.06);
      grille(B, F, x, F.base(x, y), w, h, '#3a302a', 0.05, 0.16);
    } else if (it.rail) {
      grille(B, F, x, F.base(x, y), w, 1.0, '#d9d9d4', 0.075, 0.13);
      box(B, F, 'slab', w, 0.14, 0.2, x, F.base(x, y), 0.1);
    } else {
      box(B, F, paint, w, 0.95, 0.14, x, F.base(x, y) + 0.475, 0.11);
      box(B, F, 'slab', w + 0.06, 0.09, 0.22, x, F.base(x, y) + 0.99, 0.12);
    }
  }
  const n = it.columns || (it.open ? 0 : 2);
  for (let i = 0; i < n; i++) {
    const x = x0 + 0.1 + ((x1 - x0 - 0.2) * i) / (n - 1);
    box(B, F, paint, 0.22, h, 0.18, x, F.base(x, y) + h / 2, 0.1);
  }
}

const EXTRAS = {
  clad: (B, F, it) => panel(B, F, it.m, it.x0, it.x1, it.y, it.h, it.m === 'chapisco' ? 0.02 : 0.015, { tile: it.m === 'brick' ? 1 : 1.2 }),
  band(B, F, it) {
    for (const [a, b] of F.spans(it.x0, it.x1)) {
      const x = (a + b) / 2;
      box(B, F, it.key, (b - a) / F.at(x).ux, it.h, it.d, x, F.base(x, it.y) + it.h / 2, it.d / 2, { tile: 1.2 });
    }
  },
  porch: (B, F, it, ctx) => porch(B, F, it, ctx.wall),
  cobogo(B, F, it) {
    const y = F.base(it.x, it.y);
    shape(B, F, 'cobogo', plane(it.w, it.h, 0.8), it.x, y + it.h / 2, 0.025);
    frame(B, F, 'slab', it.x, y, it.w, it.h, 0.07, 0.07);
  },
  pipe(B, F, it) {
    const y = F.base(it.x, it.y), rad = it.r || 0.05;
    shape(B, F, 'pipe', new THREE.CylinderGeometry(rad, rad, it.h, 8), it.x, y + it.h / 2, 0.06);
    shape(B, F, 'pipe', new THREE.CylinderGeometry(rad * 1.4, rad * 1.4, 0.12, 8), it.x, y + it.h, 0.06);
  },
  col: (B, F, it, ctx) => box(B, F, `paint:${ctx.wall}`, 0.26, it.h, 0.1, it.x, F.base(it.x, it.y) + it.h / 2, 0.05),
  meters(B, F, it) {
    const up = F.lot.h ? Math.min(0.8, F.lot.h - it.y - 0.22) : 0.8; // em muro o cano para na capa
    for (let k = 0; k < it.n; k++) {
      const dx = k * 0.36, y = F.base(it.x, it.y);
      box(B, F, 'frame', 0.3, 0.44, 0.09, it.x, y, 0.045, { dx });
      shape(B, F, 'glass', new THREE.CircleGeometry(0.1, 14), it.x, y + 0.04, 0.092, { dx });
      box(B, F, 'pipe', 0.035, up, 0.035, it.x, y + 0.22 + up / 2, 0.03, { dx });
    }
  },
  pot(B, F, it) {
    const y = F.base(it.x, it.y);
    box(B, F, 'plastic:#a4533a', 0.55, 0.2, 0.18, it.x, y, 0.09);
    for (const dx of [-0.16, 0, 0.17]) shape(B, F, 'leaf:#cfe0b0', new THREE.IcosahedronGeometry(0.14, 0), it.x, y + 0.2, 0.09, { dx });
  },
  awning(B, F, it) {
    const f = F.at(it.x);
    const [px, pz] = F.point(f, 0, it.d / 2);
    const m = new THREE.Matrix4().makeRotationY(f.face).multiply(new THREE.Matrix4().makeRotationX(0.45));
    B.add(`awning:${it.c}`, new THREE.BoxGeometry(it.w, 0.04, it.d), m.setPosition(px, F.base(it.x, it.y), pz));
  },
  eave(B, F, it) {
    for (const [a, b] of F.spans(it.x0, it.x1)) {
      const x = (a + b) / 2, f = F.at(x);
      const [px, pz] = F.point(f, 0, it.d / 2 - 0.05);
      const m = new THREE.Matrix4().makeRotationY(f.face).multiply(new THREE.Matrix4().makeRotationX(0.3));
      const g = new THREE.BoxGeometry((b - a) / f.ux, 0.05, it.d + 0.3);
      B.add(it.m === 'clay' ? 'clay' : 'fibro', g, m.setPosition(px, F.base(x, it.y), pz));
      for (let t = a + 0.3; t < b; t += 0.9) {
        const ft = F.at(t), [rx, rz] = F.point(ft, 0, it.d / 2 - 0.05);
        const under = new THREE.Matrix4().makeRotationY(ft.face).multiply(new THREE.Matrix4().makeRotationX(0.3));
        B.add('wood:#5b4332', new THREE.BoxGeometry(0.07, 0.08, it.d + 0.25), under.setPosition(rx, F.base(x, it.y) - 0.065, rz));
      }
    }
    if (!it.posts) return;
    for (const t of [it.x0 + 0.12, it.x1 - 0.12]) {
      const low = F.base(t, 0), h = F.base((it.x0 + it.x1) / 2, it.y) - low;
      box(B, F, 'wood:#5b4332', 0.11, h, 0.11, t, low + h / 2, 0.03);
    }
  },
  dish(B, F, it) {
    const f = F.at(it.x), y = F.base(it.x, it.y);
    const [px, pz] = F.point(f, 0, 0.36);
    const m = new THREE.Matrix4().makeRotationY(f.face).multiply(new THREE.Matrix4().makeRotationX(1.0));
    B.add('frame', new THREE.CylinderGeometry(0.34, 0.2, 0.05, 16), m.setPosition(px, y, pz));
    box(B, F, 'iron:#2a2a2a', 0.04, 0.04, 0.36, it.x, y - 0.12, 0.18);
    box(B, F, 'iron:#2a2a2a', 0.1, 0.16, 0.02, it.x, y - 0.12, 0.012);
  },
  terrace(B, F, it, ctx) {
    const y = ctx.top;
    for (let x = it.x0 + 0.2; x <= it.x1 - 0.1; x += (it.x1 - it.x0 - 0.4) / 3) {
      box(B, F, 'paint:offwhite', 0.14, 2.3, 0.14, x, y + 1.15, -0.2);
      const f = F.at(x);
      B.box('paint:offwhite', 0.14, 2.3, 0.14, x, y + 1.15, f.z + F.lot.side * 4, { rotY: f.rotY }); // fundo reto com a planta
    }
    for (const [a, b] of F.spans(it.x0, it.x1)) {
      const x = (a + b) / 2, w = (b - a) / F.at(x).ux;
      box(B, F, 'fibro', w + 0.3, 0.06, 4.7, x, y + 2.35, -1.9);
      box(B, F, 'slab', w, 0.08, 0.1, x, y + 0.95, -0.1);
    }
  },
  /** Degraus de cimento diante de uma porta alta, com colisor. */
  steps(B, F, it) {
    const y = lowest(F, it) - 0.1, f = F.at(it.x);
    for (let k = 0; k < it.n; k++) {
      const h = (it.h * (it.n - k)) / it.n + 0.1, d = (it.d * (k + 1)) / it.n;
      box(B, F, 'slab', it.w, h, d, it.x, y + h / 2, d / 2);
    }
    const [px, pz] = F.point(f, 0, it.d / 2);
    B.collider(it.w, it.h + 0.1, it.d, new THREE.Matrix4().makeRotationY(f.rotY).setPosition(px, y + it.h / 2 + 0.05, pz));
  },
  /** Pintura de muro: figura verde de calção azul, em manchas chapadas de tinta. */
  mural(B, F, it) {
    const y = F.base(it.x, 0.15);
    const blob = (key, rx, ry, dx, dy, off) => shape(B, F, key, new THREE.CircleGeometry(1, 14).scale(rx * 1.45, ry * 1.08, 1), it.x, y + dy * 1.08, off, { dx: dx * 1.45 });
    for (const s of [-1, 1]) {
      blob('paint:#5d8a4a', 0.17, 0.42, s * 0.2, 0.36, 0.02);
      blob('paint:#5d8a4a', 0.15, 0.4, s * 0.52, 1.32, 0.02);
      blob('paint:#3f5f9a', 0.24, 0.3, s * 0.16, 0.72, 0.024);
    }
    blob('paint:#6d9b55', 0.42, 0.5, 0, 1.36, 0.028);
    blob('paint:#5d8a4a', 0.2, 0.23, 0, 1.98, 0.032);
    blob('paint:#2d3a28', 0.21, 0.12, 0, 2.14, 0.036);
  },
  bush(B, F, it, ctx) {
    const r = ctx.r;
    const leafs = ['leaf:#ffffff', 'leaf:#cfe0b0', 'leaf:#9fb08a'];
    for (let x = it.x0; x <= it.x1; x += 0.34) {
      const base = F.base(x, 0) + 0.55 + r() * 0.45, off = -it.back + (r() - 0.5) * 0.35;
      // tufos pequenos (copa irregular) e cachos de flores miúdas de ixora
      for (let k = 0; k < 7; k++) {
        const key = leafs[Math.floor(r() * 3)];
        shape(B, F, key, new THREE.IcosahedronGeometry(0.14 + r() * 0.1, 0), x, base - 0.25 + r() * 0.85, off + (r() - 0.5) * 0.4, { dx: (r() - 0.5) * 0.45 });
      }
      if (r() < 0.35) continue;
      const flower = r() < 0.75 ? 'plastic:#c5271f' : 'plastic:#d9536f';
      const fy = base + 0.3 + r() * 0.4, fo = off + 0.25, fx = (r() - 0.5) * 0.3;
      for (let k = 0; k < 9; k++) {
        shape(B, F, flower, new THREE.IcosahedronGeometry(0.028, 0), x, fy + (r() - 0.5) * 0.09, fo + (r() - 0.5) * 0.09, { dx: fx + (r() - 0.5) * 0.14 });
      }
    }
  },
};

/** Piso mais baixo sob a largura da peça (o beco desce para leste). */
const lowest = (F, it) => Math.min(F.base(it.x - it.w / 2, 0), F.base(it.x + it.w / 2, 0));

/**
 * Monta todas as peças de um lote.
 * @param {import('./geometry.js').Batcher} B
 * @param {object} F sistema local (lotFrame)
 * @param {object[]} items peças (ver lots.js)
 * @param {{wall:string, top:number, r:() => number}} ctx cor da parede, topo da casa e sorteio
 */
export function buildItems(B, F, items, ctx) {
  for (const it of items) {
    const G = F.flat && it.w ? F.flat(it.x, it.w) : F;
    if (it.k === 'win') WINDOWS[it.s](B, G, it, F.base(it.x, it.y ?? 0));
    else if (it.k === 'gate') gate(B, G, it, lowest(F, it));
    else if (it.k === 'door') door(B, G, it, lowest(F, it) + (it.y || 0));
    else EXTRAS[it.k](B, F, it, ctx);
  }
}
