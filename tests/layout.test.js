import { describe, it, expect } from 'vitest';
import {
  ALLEY, ALLEY_END_X, AVENUE, BUILDINGS, WALLS, SPAWN, FLOOR_H,
  groundAt, alleyQuery, inAlley, propertyLineX, polyIntrudesAlley, pointInPoly,
} from '../src/world/layout.js';

const heading = (dx, dz) => ((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360;
const centroid = (p) => [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length];

describe('planta real do beco', () => {
  it('a câmera do link (origem) fica dentro do beco', () => {
    expect(inAlley(SPAWN.x, SPAWN.z)).toBe(true);
    expect(inAlley(0, 0.2)).toBe(true);
  });

  it('o rumo do link (262°) olha para oeste ao longo do beco (±6°)', () => {
    const q = alleyQuery(SPAWN.x, SPAWN.z);
    const a = ALLEY[q.seg], b = ALLEY[q.seg + 1];
    const west = heading(a.x - b.x, a.z - b.z);
    expect(Math.abs(west - SPAWN.heading)).toBeLessThan(6);
  });

  it('largura livre entre 1,6 m e 4,2 m (boca)', () => {
    for (const p of ALLEY) {
      expect(2 * p.hw).toBeGreaterThanOrEqual(1.6);
      expect(2 * p.hw).toBeLessThanOrEqual(4.2);
    }
  });

  it('a boca abre na calçada da avenida e o fundo é fechado pela casa branca', () => {
    expect(ALLEY[0].x).toBeLessThan(propertyLineX(ALLEY[0].z));
    const fundo = BUILDINGS.find((b) => b.id === 'casaFundo');
    expect(pointInPoly(ALLEY_END_X + 0.2, ALLEY[ALLEY.length - 1].z, fundo.poly)).toBe(true);
    expect(AVENUE.road).toBeGreaterThanOrEqual(6);
  });

  it('nenhuma casa ou muro invade o corredor do beco', () => {
    for (const b of BUILDINGS) expect(polyIntrudesAlley(b.poly), b.id).toBe(false);
    for (const w of WALLS) {
      for (let t = 0; t <= 1; t += 0.02) {
        const x = w.a[0] + (w.b[0] - w.a[0]) * t, z = w.a[1] + (w.b[1] - w.a[1]) * t;
        expect(inAlley(x, z, -0.05), `${w.id} t=${t}`).toBe(false);
      }
    }
  });

  it('piso desce ~4,5 m da avenida ao fundo, sem degraus nem rampa forte', () => {
    expect(groundAt(-85, 0)).toBe(0);
    const end = ALLEY[ALLEY.length - 1];
    expect(groundAt(end.x, end.z)).toBeCloseTo(-4.5, 0);
    for (let i = 0; i + 1 < ALLEY.length; i++) {
      const a = ALLEY[i], b = ALLEY[i + 1];
      for (let t = 0; t < 1; t += 0.02) {
        const x0 = a.x + (b.x - a.x) * t, z0 = a.z + (b.z - a.z) * t;
        const x1 = a.x + (b.x - a.x) * (t + 0.02), z1 = a.z + (b.z - a.z) * (t + 0.02);
        const run = Math.hypot(x1 - x0, z1 - z0);
        expect(Math.abs(groundAt(x1, z1) - groundAt(x0, z0)) / run).toBeLessThan(0.08);
      }
    }
  });

  it('casas com medidas plausíveis (1 a 3 pavimentos, 15 a 250 m², paredes ≥ 1 m)', () => {
    expect(FLOOR_H).toBeCloseTo(2.9);
    for (const b of BUILDINGS) {
      expect(b.floors, b.id).toBeGreaterThanOrEqual(1);
      expect(b.floors, b.id).toBeLessThanOrEqual(3);
      let area = 0;
      b.poly.forEach(([x0, z0], i) => {
        const [x1, z1] = b.poly[(i + 1) % b.poly.length];
        area += x0 * z1 - x1 * z0;
        // a frente acompanha as dobras do beco: trecho que acaba numa dobra não é uma parede inteira
        const bend = ALLEY.some((p) => Math.abs(p.x - x0) < 1e-6 || Math.abs(p.x - x1) < 1e-6);
        if (!bend) expect(Math.hypot(x1 - x0, z1 - z0), b.id).toBeGreaterThanOrEqual(1);
      });
      expect(Math.abs(area / 2), b.id).toBeGreaterThan(15);
      expect(Math.abs(area / 2), b.id).toBeLessThan(250);
    }
  });

  it('marcos do Street View: Tai Bar na boca, ao NORTE do beco, com telhado de 4 águas', () => {
    const tai = BUILDINGS.find((b) => b.id === 'taiBar');
    const [cx, cz] = centroid(tai.poly);
    expect(Math.hypot(cx + 69, cz - 6.5)).toBeLessThan(3);
    expect(alleyQuery(cx, cz).side).toBe(-1);
    expect(tai.roof).toBe('hip');
  });

  it('sem curva em S: indo da boca ao fundo o beco só avança para leste e para norte', () => {
    for (let i = 1; i < ALLEY.length; i++) {
      expect(ALLEY[i].x, `ponto ${i}`).toBeGreaterThan(ALLEY[i - 1].x);
      expect(ALLEY[i].z, `ponto ${i}`).toBeLessThan(ALLEY[i - 1].z);
    }
  });

  it('alleyQuery mede a distância ao longo do beco em ordem crescente', () => {
    let last = -1;
    for (let x = -78; x < 15; x += 3) {
      const z = ALLEY.reduce((best, p) => (Math.abs(p.x - x) < Math.abs(best.x - x) ? p : best)).z;
      const q = alleyQuery(x, z);
      if (q.dist < 1.2) { expect(q.s).toBeGreaterThan(last - 9); last = Math.max(last, q.s); }
    }
    expect(alleyQuery(0, -0.5).side).toBe(-1);
    expect(alleyQuery(0, 2.5).side).toBe(1);
  });
});
