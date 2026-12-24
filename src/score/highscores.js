/** Placar dos 10 melhores, guardado na memória do próprio aparelho (localStorage). */

const KEY = 'guto.recordes.v1';
export const SIZE = 10;
export const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const NAME = /^[A-Z0-9]{3}$/;

/**
 * Só o que é placar de verdade, do maior para o menor (empate: quem fez antes fica na frente).
 * @param {unknown} list conteúdo lido da memória, que pode estar estragado
 * @returns {{name: string, points: number}[]}
 */
export function clean(list) {
  if (!Array.isArray(list)) return [];
  return list.filter((r) => typeof r?.name === 'string' && NAME.test(r.name) && Number.isSafeInteger(r.points) && r.points > 0)
    .map(({ name, points }) => ({ name, points }))
    .sort((a, b) => b.points - a.points)
    .slice(0, SIZE);
}

/** Memória do navegador, ou null onde ela é bloqueada. */
function browserStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/**
 * Placar do aparelho. Sem memória disponível, vale até fechar a página.
 * @param {Pick<Storage, 'getItem' | 'setItem'> | null} [storage]
 */
export function createHighscores(storage = browserStorage()) {
  let kept = [];
  /** Lê de novo a cada uso: outra aba pode ter gravado. */
  const list = () => {
    try {
      const raw = storage?.getItem(KEY);
      if (raw) kept = clean(JSON.parse(raw));
    } catch {
      return kept; // bloqueado ou estragado: fica com o que está na página
    }
    return kept;
  };
  /** Lugar (1 a 10) que esses pontos pegariam; 0 = fora do placar. */
  const rank = (points) => {
    if (!(points > 0)) return 0;
    const place = list().filter((r) => r.points >= points).length + 1;
    return place <= SIZE ? place : 0;
  };
  return {
    list,
    rank,
    /**
     * Grava uma partida.
     * @returns {{place: number, saved: boolean}} `saved` = ficou na memória do aparelho
     */
    add(name, points) {
      const place = rank(points);
      if (!place || !NAME.test(name)) return { place: 0, saved: false };
      kept = clean([...kept, { name, points }]);
      try {
        if (!storage) return { place, saved: false };
        storage.setItem(KEY, JSON.stringify(kept));
        return { place, saved: true };
      } catch {
        return { place, saved: false };
      }
    },
  };
}
