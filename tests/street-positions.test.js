import { describe, it, expect } from 'vitest';
import { LOTS, POLES } from '../src/world/lots.js';

/**
 * Posições medidas no Street View (x em metros, pelo ângulo da peça nos panoramas). Se uma peça mudar de lado
 * ou for espelhada dentro da casa, este teste acusa.
 */
const lot = (id) => LOTS.find((l) => l.id === id);
const item = (id, match) => lot(id).items.filter(match).map((i) => i.x);
const near = (x, real, tol = 0.8) => expect(Math.abs(x - real), `${x} x ${real}`).toBeLessThanOrEqual(tol);

describe('posições medidas no Street View', () => {
  it('postes: os três de concreto no lado sul, os dois de madeira no norte', () => {
    const concrete = POLES.filter((p) => !p.wood), wood = POLES.filter((p) => p.wood);
    expect(concrete.map((p) => p.side)).toEqual([1, 1, 1]);
    [-59.1, -36.9, -4.5].forEach((x, i) => near(concrete[i].x, x));
    expect(wood.map((p) => p.side)).toEqual([-1, -1]);
    [0.5, 13].forEach((x, i) => near(wood[i].x, x));
  });

  it('divisas das casas nos dois lados', () => {
    const real = {
      casaCoracao: [-61.6, -53.8], casaSalmao: [-45.3, -39.0], casaGrade: [-39.0, -30.1], casaArco: [-30.1, -22.0], casaMadeira: [-22.0, -10.5],
      casaBege: [-50.7, -36.6], casaTijolo: [-24.5, -15.4], casaVerde: [-15.4, -5.2],
    };
    for (const [id, [x0, x1]] of Object.entries(real)) { near(lot(id).x0, x0); near(lot(id).x1, x1); }
  });

  it('casa de tijolo, de oeste para leste: portão em arco, cobogó grande, cobogó pequeno, porta', () => {
    const [arch] = item('casaTijolo', (i) => i.k === 'gate'), [big, small] = item('casaTijolo', (i) => i.k === 'cobogo');
    const [door] = item('casaTijolo', (i) => i.k === 'door');
    near(arch, -23.0); near(big, -20.2); near(small, -18.1); near(door, -16.2);
  });

  it('casa verde: o tijolo aparente fica na lateral leste, não na frente', () => {
    expect(lot('casaVerde').items.some((i) => i.k === 'clad')).toBe(false);
    expect(lot('casaVerde').east.some((i) => i.k === 'clad' && i.m === 'brick')).toBe(true);
  });

  it('lado norte: portões e portas no lado certo de cada casa', () => {
    near(item('muroOcre', (i) => i.k === 'gate')[0], -51.95);
    near(item('muroOcre', (i) => i.k === 'mural')[0], -48.0);
    const salmao = item('casaSalmao', (i) => i.k === 'door');
    near(salmao[0], -43.75); near(salmao[1], -40.1);
    near(item('casaGrade', (i) => i.k === 'door')[0], -38.5);
    near(item('casaGrade', (i) => i.k === 'gate')[0], -32.1);
    const arco = item('casaArco', (i) => i.k === 'gate');
    near(arco[0], -25.3); near(arco[1], -23.4);
    near(item('casaMadeira', (i) => i.k === 'gate')[0], -14.6);
    near(item('casaMadeira', (i) => i.k === 'door')[0], -11.15);
  });

  it('casa bege: portão largo na ponta leste, ao lado do poste', () => {
    near(item('casaBege', (i) => i.k === 'gate')[0], -38.4);
  });
});
