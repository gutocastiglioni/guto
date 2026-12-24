/** Placar local: ordem, limite de 10, empate, memória estragada, bloqueada e cheia. */
import { describe, it, expect } from 'vitest';
import { SIZE, clean, createHighscores } from '../src/score/highscores.js';

const memory = (start) => {
  const data = new Map(start === undefined ? [] : [['guto.recordes.v1', start]]);
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => { data.set(k, v); } };
};

describe('placar dos 10 melhores', () => {
  it('grava, ordena e continua lá ao abrir o jogo de novo', () => {
    const disk = memory();
    const first = createHighscores(disk);
    expect(first.add('GUT', 300)).toEqual({ place: 1, saved: true });
    expect(first.add('ANA', 900)).toEqual({ place: 1, saved: true });
    expect(first.add('LEO', 500)).toEqual({ place: 2, saved: true });
    expect(createHighscores(disk).list().map((r) => r.name)).toEqual(['ANA', 'LEO', 'GUT']);
  });

  it('guarda só 10: o pior sai e quem não alcança fica de fora', () => {
    const s = createHighscores(memory());
    for (let i = 1; i <= SIZE; i++) s.add('AAA', i * 100);
    expect(s.rank(50)).toBe(0);
    expect(s.rank(100)).toBe(0); // empate com o último não tira ninguém
    expect(s.add('BBB', 50)).toEqual({ place: 0, saved: false });
    expect(s.add('NEW', 550).place).toBe(6);
    expect(s.list()).toHaveLength(SIZE);
    expect(s.list().at(-1).points).toBe(200);
  });

  it('empate: quem fez antes fica na frente', () => {
    const s = createHighscores(memory());
    s.add('ONE', 400);
    expect(s.add('TWO', 400).place).toBe(2);
    expect(s.list().map((r) => r.name)).toEqual(['ONE', 'TWO']);
  });

  it('zero ponto não entra e iniciais inválidas não gravam', () => {
    const s = createHighscores(memory());
    expect(s.rank(0)).toBe(0);
    expect(s.rank(NaN)).toBe(0);
    for (const bad of ['', 'AB', 'ABCD', 'a<b', undefined]) expect(s.add(bad, 100).place).toBe(0);
    expect(s.list()).toEqual([]);
  });

  it('memória estragada ou mexida à mão não derruba o jogo', () => {
    for (const raw of ['{', 'null', '7', '{"a":1}']) expect(createHighscores(memory(raw)).list()).toEqual([]);
    expect(clean([null, 3, { name: '<b>', points: 9 }, { name: 'OKK', points: '9' }, { name: ['ABC'], points: 9 }, { name: 'BOM', points: 9, x: 1 }])).toEqual([{ name: 'BOM', points: 9 }]);
  });

  it('memória bloqueada ou cheia: vale na página e avisa que não gravou', () => {
    const full = { getItem: () => null, setItem: () => { throw new Error('QuotaExceeded'); } };
    const blocked = { getItem: () => { throw new Error('SecurityError'); }, setItem: () => { throw new Error('SecurityError'); } };
    for (const disk of [null, full, blocked]) {
      const s = createHighscores(disk);
      expect(s.add('GUT', 10)).toEqual({ place: 1, saved: false });
      expect(s.list()).toEqual([{ name: 'GUT', points: 10 }]);
    }
  });

  it('duas abas: a segunda não apaga o que a primeira gravou', () => {
    const disk = memory();
    const a = createHighscores(disk), b = createHighscores(disk);
    b.list();
    a.add('AAA', 100);
    b.add('BBB', 200);
    expect(a.list().map((r) => r.name)).toEqual(['BBB', 'AAA']);
  });
});
