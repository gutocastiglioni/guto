import * as THREE from 'three';

/**
 * Texturas procedurais desenhadas em canvas (nenhuma imagem externa).
 * Todas repetem em mosaico; a escala real vem das UVs em metros (ver geometry.js).
 */

/**
 * Gerador pseudoaleatório determinístico (mulberry32).
 * @param {number} seed semente inteira
 * @returns {() => number} função que devolve [0,1)
 */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvas(size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return [c, c.getContext('2d')];
}

export function toTexture(c, anisotropy = 4) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = anisotropy;
  return t;
}

function speckle(ctx, size, r, count, light, dark, alpha) {
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = r() < 0.5 ? `rgba(${light},${alpha * r()})` : `rgba(${dark},${alpha * r()})`;
    const s = 1 + r() * 3;
    ctx.fillRect(r() * size, r() * size, s, s);
  }
}

/** Reboco pintado e gasto (claro, tingido pela cor do material). 1 repetição = 2 m. */
export function plasterTexture() {
  const S = 512;
  const [c, ctx] = canvas(S);
  const r = rng(7);
  ctx.fillStyle = '#f2f0ea';
  ctx.fillRect(0, 0, S, S);
  speckle(ctx, S, r, 9000, '255,255,255', '90,80,70', 0.13);
  // manchas de umidade e escorridos verticais
  for (let i = 0; i < 26; i++) {
    const x = r() * S, w = 6 + r() * 30, h = 40 + r() * 220, y = r() * S;
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, 'rgba(70,60,50,0.045)');
    g.addColorStop(1, 'rgba(70,60,50,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
  }
  for (let i = 0; i < 10; i++) {
    ctx.fillStyle = `rgba(60,55,45,${0.01 + r() * 0.02})`;
    ctx.beginPath();
    ctx.ellipse(r() * S, r() * S, 20 + r() * 60, 12 + r() * 40, r() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  // tinta descascada mostrando reboco cinza
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = 'rgba(150,145,135,0.16)';
    ctx.beginPath();
    const x = r() * S, y = r() * S;
    ctx.moveTo(x, y);
    for (let k = 0; k < 6; k++) ctx.lineTo(x + (r() - 0.5) * 40, y + (r() - 0.5) * 30);
    ctx.fill();
  }
  // trincas finas
  ctx.strokeStyle = 'rgba(50,45,40,0.22)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 8; i++) {
    let x = r() * S, y = r() * S;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let k = 0; k < 8; k++) { x += (r() - 0.5) * 30; y += r() * 18; ctx.lineTo(x, y); }
    ctx.stroke();
  }
  return toTexture(c);
}

/** Tijolo cerâmico de 8 furos aparente com argamassa escorrida. 1 repetição = 1 m. */
export function brickTexture() {
  const S = 512;
  const [c, ctx] = canvas(S);
  const r = rng(11);
  ctx.fillStyle = '#8e8a80';
  ctx.fillRect(0, 0, S, S);
  const bw = S / 5.2, bh = S / 10.5; // 19 x 9,5 cm por tijolo
  for (let row = 0; row * bh < S; row++) {
    const off = row % 2 ? bw / 2 : 0;
    for (let x = -bw; x < S + bw; x += bw) {
      const tone = 140 + r() * 50;
      ctx.fillStyle = `rgb(${tone + 40},${tone * 0.55},${tone * 0.35})`;
      ctx.fillRect(x + off + 3, row * bh + 3, bw - 6, bh - 6);
      ctx.fillStyle = 'rgba(0,0,0,0.12)';
      ctx.fillRect(x + off + 3, row * bh + bh - 7, bw - 6, 4);
    }
  }
  speckle(ctx, S, r, 4000, '255,220,200', '60,30,20', 0.25);
  return toTexture(c);
}

/** Telha de fibrocimento ondulada com líquen. 1 repetição = 2 m. */
export function fibroTexture() {
  const S = 512;
  const [c, ctx] = canvas(S);
  const r = rng(23);
  for (let x = 0; x < S; x++) {
    const v = 150 + Math.sin((x / S) * Math.PI * 2 * 11) * 38;
    ctx.fillStyle = `rgb(${v},${v},${v - 4})`;
    ctx.fillRect(x, 0, 1, S);
  }
  for (let i = 0; i < 60; i++) {
    ctx.fillStyle = `rgba(${30 + r() * 30},${35 + r() * 25},${25},${0.15 + r() * 0.3})`;
    ctx.beginPath();
    ctx.ellipse(r() * S, r() * S, 4 + r() * 30, 4 + r() * 20, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  speckle(ctx, S, r, 6000, '255,255,255', '40,40,40', 0.25);
  return toTexture(c);
}

/** Telha de barro (capa e canal) desbotada, para telhados de 4 águas. 1 repetição = 2 m. */
export function clayTileTexture() {
  const S = 512;
  const [c, ctx] = canvas(S);
  const r = rng(41);
  const cols = 14, rows = 12;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const x = (i / cols) * S, y = (j / rows) * S, w = S / cols, h = S / rows;
      const g = ctx.createLinearGradient(x, 0, x + w, 0);
      const base = 150 + r() * 30;
      g.addColorStop(0, `rgb(${base * 0.62},${base * 0.36},${base * 0.28})`);
      g.addColorStop(0.5, `rgb(${base},${base * 0.6},${base * 0.47})`);
      g.addColorStop(1, `rgb(${base * 0.62},${base * 0.36},${base * 0.28})`);
      ctx.fillStyle = g;
      ctx.fillRect(x, y, w + 1, h + 1);
      ctx.fillStyle = 'rgba(40,20,15,0.35)';
      ctx.fillRect(x, y + h - 3, w, 3);
    }
  }
  speckle(ctx, S, r, 5000, '230,210,200', '40,30,25', 0.25);
  return toTexture(c);
}

/** Asfalto gasto com agregado claro. 1 repetição = 4 m. */
export function asphaltTexture() {
  const S = 512;
  const [c, ctx] = canvas(S);
  const r = rng(53);
  ctx.fillStyle = '#5d5c59';
  ctx.fillRect(0, 0, S, S);
  speckle(ctx, S, r, 22000, '170,168,160', '25,25,25', 0.4);
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = `rgba(${r() < 0.5 ? '40,40,40' : '120,118,112'},${0.15 + r() * 0.15})`;
    ctx.fillRect(r() * S, r() * S, 40 + r() * 160, 30 + r() * 120);
  }
  return toTexture(c, 8);
}

/** Piso de concreto rústico com remendos e trincas. 1 repetição = 3 m. */
export function concreteTexture() {
  const S = 512;
  const [c, ctx] = canvas(S);
  const r = rng(31);
  ctx.fillStyle = '#9a968e';
  ctx.fillRect(0, 0, S, S);
  speckle(ctx, S, r, 16000, '220,215,205', '50,48,45', 0.35);
  for (let i = 0; i < 12; i++) {
    ctx.fillStyle = `rgba(${r() < 0.5 ? '70,66,60' : '190,185,175'},${0.12 + r() * 0.15})`;
    ctx.fillRect(r() * S, r() * S, 30 + r() * 120, 20 + r() * 90);
  }
  ctx.strokeStyle = 'rgba(40,38,34,0.55)';
  for (let i = 0; i < 10; i++) {
    let x = r() * S, y = r() * S;
    ctx.lineWidth = 0.5 + r() * 1.5;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let k = 0; k < 10; k++) { x += (r() - 0.5) * 40; y += (r() - 0.5) * 40; ctx.lineTo(x, y); }
    ctx.stroke();
  }
  return toTexture(c, 8);
}

/** Chapa de portão de ferro com nervuras e ferrugem. 1 repetição = 1 m. */
export function gateTexture() {
  const S = 256;
  const [c, ctx] = canvas(S);
  const r = rng(41);
  ctx.fillStyle = '#d8d8d8';
  ctx.fillRect(0, 0, S, S);
  for (let x = 0; x < S; x += 16) {
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.fillRect(x, 0, 3, S);
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.fillRect(x + 3, 0, 2, S);
  }
  for (let i = 0; i < 30; i++) {
    ctx.fillStyle = `rgba(120,60,20,${0.04 + r() * 0.14})`;
    ctx.beginPath();
    ctx.ellipse(r() * S, S * (0.6 + r() * 0.4), 2 + r() * 10, 2 + r() * 14, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  return toTexture(c);
}

/** Folhagem (manchas verdes) para copas e mato. */
export function leafTexture() {
  const S = 256;
  const [c, ctx] = canvas(S);
  const r = rng(53);
  ctx.fillStyle = '#4d6b34';
  ctx.fillRect(0, 0, S, S);
  for (let i = 0; i < 2500; i++) {
    const g = 70 + r() * 90;
    ctx.fillStyle = `rgba(${g * 0.55},${g},${g * 0.35},0.8)`;
    ctx.beginPath();
    ctx.ellipse(r() * S, r() * S, 2 + r() * 4, 1 + r() * 3, r() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  return toTexture(c);
}

/**
 * Silhueta das serras ao fundo (como na vista de referência), com transparência.
 * @returns {THREE.CanvasTexture}
 */
export function mountainTexture() {
  const W = 2048, H = 256;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const r = rng(77);
  const layers = [
    { base: 0.55, amp: 0.35, color: 'rgba(120,140,165,0.9)' },
    { base: 0.72, amp: 0.2, color: 'rgba(95,115,120,0.95)' },
  ];
  for (const L of layers) {
    ctx.fillStyle = L.color;
    ctx.beginPath();
    ctx.moveTo(0, H);
    const p = [r() * 10, r() * 10, r() * 10];
    for (let x = 0; x <= W; x += 4) {
      const t = (x / W) * Math.PI * 2;
      const n = Math.sin(t * 3 + p[0]) * 0.5 + Math.sin(t * 7 + p[1]) * 0.3 + Math.sin(t * 17 + p[2]) * 0.2;
      ctx.lineTo(x, H * (L.base - n * L.amp * 0.5 - L.amp * 0.3));
    }
    ctx.lineTo(W, H);
    ctx.fill();
  }
  const t = toTexture(c);
  t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}
