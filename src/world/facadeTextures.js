import * as THREE from 'three';
import { rng, toTexture } from './textures.js';

/**
 * Texturas procedurais dos acabamentos vistos no beco (bloco, cerâmicas, pedra, cobogó, grade, piso, manchas).
 * Nenhuma imagem externa; a escala real vem das UVs em metros.
 */

function canvas(w, h = w) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

function dots(ctx, w, h, r, n, color, alpha, size = 3) {
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = `rgba(${color},${alpha * r()})`;
    const s = 1 + r() * size;
    ctx.fillRect(r() * w, r() * h, s, s);
  }
}

/** Bloco de concreto sem reboco, 39 x 19 cm, com mofo. 1 repetição = 1,2 m. */
export function blockTexture() {
  const S = 512;
  const [c, ctx] = canvas(S);
  const r = rng(61);
  ctx.fillStyle = '#86837b';
  ctx.fillRect(0, 0, S, S);
  const bw = S / 3, bh = S / 6;
  for (let row = 0; row < 6; row++) {
    for (let col = -1; col < 3; col++) {
      const v = 158 + r() * 34;
      ctx.fillStyle = `rgb(${v},${v - 2},${v - 9})`;
      ctx.fillRect(col * bw + (row % 2) * (bw / 2) + 3, row * bh + 3, bw - 6, bh - 6);
    }
  }
  dots(ctx, S, S, r, 14000, '40,40,36', 0.35);
  for (let i = 0; i < 18; i++) {
    ctx.fillStyle = `rgba(35,38,30,${0.05 + r() * 0.12})`;
    ctx.beginPath();
    ctx.ellipse(r() * S, r() * S, 10 + r() * 60, 10 + r() * 90, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  return toTexture(c);
}

/** Cerâmica marrom em "cestaria" (quadros de ripas alternadas). 1 repetição = 1,2 m. */
export function basketTexture() {
  const S = 512;
  const [c, ctx] = canvas(S);
  const r = rng(67);
  ctx.fillStyle = '#b9a992';
  ctx.fillRect(0, 0, S, S);
  const q = S / 4;
  for (let j = 0; j < 4; j++) {
    for (let i = 0; i < 4; i++) {
      for (let k = 0; k < 3; k++) {
        const t = r() * 34;
        ctx.fillStyle = `rgb(${158 + t},${110 + t * 0.8},${74 + t * 0.5})`;
        if ((i + j) % 2) ctx.fillRect(i * q + 3 + (k * (q - 6)) / 3, j * q + 3, (q - 6) / 3 - 4, q - 6);
        else ctx.fillRect(i * q + 3, j * q + 3 + (k * (q - 6)) / 3, q - 6, (q - 6) / 3 - 4);
      }
    }
  }
  dots(ctx, S, S, r, 6000, '255,235,210', 0.25);
  return toTexture(c);
}

/** Cerâmica imitando réguas de madeira. 1 repetição = 1,2 m. */
export function woodTileTexture() {
  const S = 512;
  const [c, ctx] = canvas(S);
  const r = rng(71);
  ctx.fillStyle = '#9c8a74';
  ctx.fillRect(0, 0, S, S);
  const h = S / 12;
  for (let row = 0; row < 12; row++) {
    let x = -r() * 200;
    while (x < S) {
      const w = 120 + r() * 200, t = r() * 55;
      ctx.fillStyle = `rgb(${150 + t},${122 + t * 0.9},${96 + t * 0.8})`;
      ctx.fillRect(x + 2, row * h + 2, w - 4, h - 4);
      for (let k = 0; k < 4; k++) {
        ctx.fillStyle = `rgba(80,55,38,${0.1 + r() * 0.25})`;
        ctx.fillRect(x + 4 + r() * 30, row * h + 4 + r() * (h - 10), w * (0.3 + r() * 0.6), 2);
      }
      x += w;
    }
  }
  return toTexture(c);
}

/** Barrado de pedras de vários tons. 1 repetição = 1,2 m. */
export function stoneTexture() {
  const S = 512;
  const [c, ctx] = canvas(S);
  const r = rng(73);
  ctx.fillStyle = '#6f665a';
  ctx.fillRect(0, 0, S, S);
  const tones = ['#b39a7c', '#8d7a66', '#c2b29a', '#9a9288', '#7d6551', '#aa8f72'];
  for (let y = 0; y < S;) {
    const h = 34 + r() * 40;
    for (let x = -r() * 60; x < S;) {
      const w = 40 + r() * 100;
      ctx.fillStyle = tones[Math.floor(r() * tones.length)];
      ctx.fillRect(x + 2, y + 2, w - 4, Math.min(h, S - y) - 4);
      x += w;
    }
    y += h;
  }
  dots(ctx, S, S, r, 7000, '40,30,20', 0.3);
  return toTexture(c);
}

/** Chapisco escuro dos rodapés. 1 repetição = 1 m. */
export function chapiscoTexture() {
  const S = 256;
  const [c, ctx] = canvas(S);
  const r = rng(79);
  ctx.fillStyle = '#6e6a62';
  ctx.fillRect(0, 0, S, S);
  dots(ctx, S, S, r, 5000, '185,180,168', 0.7);
  dots(ctx, S, S, r, 5000, '25,24,20', 0.7);
  return toTexture(c);
}

/** Elemento vazado (cobogó) de 20 x 20 cm. 1 repetição = 0,8 m. */
export function cobogoTexture() {
  const S = 256;
  const [c, ctx] = canvas(S);
  const r = rng(83);
  ctx.fillStyle = '#b7b2a6';
  ctx.fillRect(0, 0, S, S);
  const q = S / 4;
  for (let j = 0; j < 4; j++) {
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = '#2b2926';
      ctx.fillRect(i * q + 9, j * q + 9, q - 18, q - 18);
      ctx.fillStyle = '#ada89c';
      ctx.fillRect(i * q + q / 2 - 4, j * q + 9, 8, q - 18);
      ctx.fillRect(i * q + 9, j * q + q / 2 - 4, q - 18, 8);
    }
  }
  dots(ctx, S, S, r, 2500, '70,65,55', 0.3);
  return toTexture(c);
}

/** Grade de ferro em losangos, fundo transparente. 1 repetição = 0,35 m. */
export function latticeTexture() {
  const S = 128;
  const [c, ctx] = canvas(S);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.moveTo(S / 2, 0);
  ctx.lineTo(S, S / 2);
  ctx.lineTo(S / 2, S);
  ctx.lineTo(0, S / 2);
  ctx.closePath();
  ctx.stroke();
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.ellipse(S / 2, S / 2, 13, 24, 0, 0, Math.PI * 2);
  ctx.stroke();
  return toTexture(c);
}

/** Piso de cimento claro do beco: remendos, manchas e trincas. 1 repetição = 4 m. */
export function floorTexture() {
  const S = 1024;
  const [c, ctx] = canvas(S);
  const r = rng(89);
  ctx.fillStyle = '#b4afa3';
  ctx.fillRect(0, 0, S, S);
  const blot = (x, y, rad, rgb, alpha) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, `rgba(${rgb},${alpha})`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  };
  // manchas claras e escuras sempre de borda macia
  for (let i = 0; i < 140; i++) {
    blot(r() * S, r() * S, 25 + r() * 110, r() < 0.5 ? '112,107,97' : '208,202,190', 0.12 + r() * 0.14);
  }
  dots(ctx, S, S, r, 42000, '60,56,48', 0.34);
  dots(ctx, S, S, r, 22000, '232,228,216', 0.4);
  ctx.strokeStyle = 'rgba(84,78,68,0.35)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 9; i++) {
    let x = r() * S, y = r() * S;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let k = 0; k < 16; k++) {
      x += 4 + r() * 12;
      y += (r() - 0.5) * 12;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  return toTexture(c, 8);
}

/**
 * Manchas transparentes: 'drip' = escorridos de mofo a partir do topo; 'base' = respingo de terra no pé da parede.
 * @param {'drip'|'base'} kind
 * @returns {THREE.CanvasTexture}
 */
export function grimeTexture(kind) {
  const W = 512, H = 256;
  const [c, ctx] = canvas(W, H);
  const r = rng(kind === 'drip' ? 97 : 101);
  const strip = (x, w, len, a, rgb) => {
    const y0 = kind === 'drip' ? 0 : H - len;
    const g = ctx.createLinearGradient(0, y0, 0, y0 + len);
    g.addColorStop(kind === 'drip' ? 0 : 1, `rgba(${rgb},${a})`);
    g.addColorStop(kind === 'drip' ? 1 : 0, `rgba(${rgb},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x, y0, w, len);
  };
  if (kind === 'drip') {
    strip(0, W, 34, 0.45, '38,40,32');
    for (let i = 0; i < 110; i++) strip(r() * W, 2 + r() * 14, 30 + r() * 210, 0.1 + r() * 0.3, '42,42,34');
  } else {
    strip(0, W, 90, 0.5, '74,66,50');
    for (let i = 0; i < 90; i++) strip(r() * W, 6 + r() * 30, 30 + r() * 170, 0.08 + r() * 0.22, '62,60,42');
  }
  const t = toTexture(c);
  t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/** Azulejo branco de 20 cm com rejunte. 1 repetição = 0,6 m. */
export function whiteTileTexture() {
  const S = 256;
  const [c, ctx] = canvas(S);
  const r = rng(107);
  ctx.fillStyle = '#a9a79f';
  ctx.fillRect(0, 0, S, S);
  const q = S / 3;
  for (let j = 0; j < 3; j++) {
    for (let i = 0; i < 3; i++) {
      const v = 224 + r() * 18;
      ctx.fillStyle = `rgb(${v},${v},${v - 6})`;
      ctx.fillRect(i * q + 2, j * q + 2, q - 4, q - 4);
    }
  }
  dots(ctx, S, S, r, 900, '90,80,65', 0.3);
  return toTexture(c);
}

/** Placa pintada do Tai Bar. */
export function signTexture() {
  const [c, ctx] = canvas(512, 256);
  const r = rng(103);
  ctx.fillStyle = '#dcd9cf';
  ctx.fillRect(0, 0, 512, 256);
  ctx.fillStyle = '#1e4a86';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'italic 900 112px Georgia, serif';
  ctx.fillText('TAI', 256, 76);
  ctx.fillText('BAR', 256, 184);
  dots(ctx, 512, 256, r, 2600, '90,80,65', 0.35);
  return toTexture(c);
}
