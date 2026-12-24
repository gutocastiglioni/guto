/** Tela da briga: HP do Guto, pontos, combo, HP do chefe, avisos de área e o fim de jogo. */

const BANNER_TIME = 2.6; // s

/**
 * @param {{ended: (title: string, text: string, button: string) => void}} hud interface principal (cartão)
 */
export function createCombatHud(hud) {
  const $ = (id) => document.getElementById(id);
  const [life, lifeText, score, combo, boss, bossFill, bossName, banner, bannerSmall, bannerBig, go, pain] =
    ['life', 'lifeText', 'score', 'combo', 'boss', 'bossFill', 'bossName', 'banner', 'bannerSmall', 'bannerBig', 'go', 'pain'].map($);
  const shown = {};
  let bannerLeft = 0;

  /** Só mexe na página quando o valor muda. */
  const set = (key, value, apply) => {
    if (shown[key] === value) return;
    shown[key] = value;
    apply(value);
  };
  const say = (small, big) => {
    bannerSmall.textContent = small;
    bannerBig.textContent = big;
    bannerLeft = BANNER_TIME;
  };
  const events = {
    reset() { bannerLeft = 0; },
    zone({ title, number, total }) { say(`Área ${number} de ${total}`, title); },
    clear() { say('Área limpa', '+35 de HP'); },
    hurt() {
      pain.classList.remove('on');
      void pain.offsetWidth; // recomeça a animação
      pain.classList.add('on');
    },
    win: ({ score: points }) => hud.ended('GUTO venceu as IAs!', `O beco é seu de novo. ${points} pontos.`, 'Jogar de novo'),
    lose: ({ score: points }) => hud.ended('GUTO caiu', `As máquinas ganharam esta. ${points} pontos.`, 'Tentar de novo'),
  };

  return {
    /** Aviso vindo de `Combat`. */
    notify(event, data) { events[event]?.(data); },
    /**
     * Um quadro.
     * @param {import('../combat/combat.js').Combat} fight
     * @param {number} dt segundos
     */
    update(fight, dt) {
      bannerLeft = Math.max(0, bannerLeft - dt);
      set('hp', fight.hp, (hp) => {
        life.style.transform = `scaleX(${hp / 100})`;
        life.classList.toggle('low', hp <= 30);
        lifeText.textContent = `${hp}`;
      });
      set('score', fight.score, (v) => { score.textContent = `${v} pts`; });
      set('combo', fight.combo, (v) => {
        combo.hidden = v < 2;
        combo.textContent = `${v}x combo`;
      });
      const chief = fight.boss;
      set('chief', chief?.def.name ?? '', (name) => { boss.hidden = !name; bossName.textContent = name; });
      if (chief) set('chiefHp', chief.hp, (hp) => { bossFill.style.transform = `scaleX(${hp / chief.def.hp})`; });
      set('banner', bannerLeft > 0, (on) => { banner.hidden = !on; });
      set('go', fight.marching && bannerLeft === 0, (on) => { go.hidden = !on; });
    },
  };
}
