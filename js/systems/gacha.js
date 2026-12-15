/* ============ gacha.js — Sistema Gacha de 9 generaciones (sin pay-to-win) ============
 * Mejora sobre la base de JPTER78 por Ancor Montalvo Pena:
 *   - Desbloquea los 966 Pokémon de PMD Collab repartidos en 9 banners.
 *   - Permite tirar con Monedas ganadas en combate (100 ×1 / 900 ×10) o Tickets.
 *   - Sistema de Pity garantizado a las 70 tiradas sin Legendario (5★) por banner.
 *   - La tirada ×10 garantiza al menos un 4★ o superior.
 *   - Repetidos: suben de estrellas/nivel al Pokémon (★1 a ★10, potenciando sus
 *     estadísticas en PokéBoss) y devuelven monedas extra.
 */
G.Gacha = (() => {
  const COIN_1 = 100;
  const COIN_10 = 900;
  const RATES = [[1, 45], [2, 30], [3, 17], [4, 6.5], [5, 1.5]];
  const PITY_5 = 70;
  const SHINY_RATE = 1 / 100;
  const REFUND = { 1: 20, 2: 35, 3: 65, 4: 130, 5: 320 };
  const MAX_STARS = 10;
  let forceShiny = 0;

  const RARITY_NAME = { 1: 'Común', 2: 'Poco común', 3: 'Raro', 4: 'Épico', 5: 'Legendario' };
  const RARITY_COLOR = { 1: '#9fb1c9', 2: '#5fe08a', 3: '#4fb4ff', 4: '#c47bff', 5: '#ffcb3d' };

  const BANNERS = [
    { gen: 1, name: 'Kanto',   color: ['#3a1d6e', '#1b2f78', '#0f4d6e'] },
    { gen: 2, name: 'Johto',   color: ['#5a2a1a', '#7a3d1f', '#2d4a6e'] },
    { gen: 3, name: 'Hoenn',   color: ['#0f4d6e', '#1b6a5a', '#2a3d78'] },
    { gen: 4, name: 'Sinnoh',  color: ['#2a2a5e', '#3d3d8a', '#5a2a6e'] },
    { gen: 5, name: 'Teselia', color: ['#1a1a2a', '#3a3a4e', '#2a4a6e'] },
    { gen: 6, name: 'Kalos',   color: ['#4a1a3a', '#2a3a7a', '#1a5a7a'] },
    { gen: 7, name: 'Alola',   color: ['#7a3a1a', '#1a6a6a', '#2a4a8a'] },
    { gen: 8, name: 'Galar',   color: ['#4a1a5a', '#1a3a6a', '#6a1a3a'] },
    { gen: 9, name: 'Paldea',  color: ['#6a2a1a', '#4a1a5a', '#1a4a6a'] }
  ];

  function costOf(save, n, use = 'coins') {
    if (!save) return null;
    if (use === 'coins') {
      const c = n === 10 ? COIN_10 : COIN_1;
      return (save.coins || 0) >= c ? { coins: c, t1: 0, t10: 0 } : null;
    }
    const t = save.tickets || { t1: 0, t10: 0 };
    if (n === 10 && use === 't10') return t.t10 >= 1 ? { coins: 0, t1: 0, t10: 1 } : null;
    return t.t1 >= n ? { coins: 0, t1: n, t10: 0 } : null;
  }

  function inBanner(p, gen) { return p.gen === gen && !!G.SPRITE_META[p.dex]; }
  function pool(rarity, gen) { return G.DEX.filter(p => inBanner(p, gen) && p.rarity === rarity); }

  function poolNear(rarity, gen) {
    for (const d of [0, -1, 1, -2, 2, -3, 3, -4, 4]) {
      const r = rarity + d;
      if (r < 1 || r > 5) continue;
      const p = pool(r, gen);
      if (p.length) return { rarity: r, list: p };
    }
    return { rarity, list: G.DEX.filter(p => inBanner(p, gen)) };
  }

  function rollRarity(min = 1) {
    const rates = RATES.filter(([r]) => r >= min);
    const total = rates.reduce((a, [, w]) => a + w, 0);
    let x = Math.random() * total;
    for (const [r, w] of rates) { x -= w; if (x <= 0) return r; }
    return rates[rates.length - 1][0];
  }

  function featured(gen) {
    return G.DEX.filter(p => inBanner(p, gen) && p.rarity === 5)
      .sort((a, b) => b.bst - a.bst).slice(0, 3).map(p => p.dex);
  }

  function pull(save, n, gen = 1, use = 'coins') {
    const cost = costOf(save, n, use);
    if (!cost) return null;
    save.coins = (save.coins || 0) - cost.coins;
    save.tickets = save.tickets || { t1: 0, t10: 0 };
    save.tickets.t1 -= cost.t1;
    save.tickets.t10 -= cost.t10;
    save.pity = save.pity || {};
    save.owned = save.owned || {};
    save.shiny = save.shiny || {};
    save.stats = save.stats || {};
    save.pity[gen] = save.pity[gen] || 0;

    const out = [];
    for (let i = 0; i < n; i++) {
      save.pity[gen]++;
      let want;
      if (save.pity[gen] >= PITY_5) want = 5;
      else if (n === 10 && i === n - 1 && !out.some(r => r.rarity >= 4)) want = rollRarity(4);
      else want = rollRarity();

      const { rarity, list } = poolNear(want, gen);
      if (rarity === 5) save.pity[gen] = 0;
      const mon = G.U.pick(list);
      const shiny = G.Sprites.hasShiny(mon.dex) && (forceShiny > 0 ? (forceShiny--, true) : Math.random() < SHINY_RATE);

      const hadNormal = !!save.owned[mon.dex];
      const hadShiny = !!save.shiny[mon.dex];
      let isNew = false, refund = 0, levelUp = false, starsAdded = 0;

      if (!hadNormal) {
        save.owned[mon.dex] = { at: Date.now(), from: 'gacha', stars: 1 };
        isNew = true;
      }

      if (shiny) {
        if (!hadShiny) {
          save.shiny[mon.dex] = { at: Date.now(), from: 'gacha' };
          isNew = true;
          save.stats.shinies = (save.stats.shinies || 0) + 1;
        }
        if (hadNormal) {
          const curStars = save.owned[mon.dex].stars || 1;
          const nextStars = Math.min(MAX_STARS, curStars + 2);
          starsAdded = nextStars - curStars;
          save.owned[mon.dex].stars = nextStars;
          levelUp = starsAdded > 0;
          refund = REFUND[rarity] * 3;
        }
      } else if (hadNormal) {
        const curStars = save.owned[mon.dex].stars || 1;
        const nextStars = Math.min(MAX_STARS, curStars + 1);
        starsAdded = nextStars - curStars;
        save.owned[mon.dex].stars = nextStars;
        levelUp = starsAdded > 0;
        refund = REFUND[rarity];
      }

      save.coins += refund;
      out.push({
        dex: mon.dex,
        rarity,
        shiny,
        isNew,
        levelUp,
        starsAdded,
        stars: save.owned[mon.dex].stars || 1,
        refund
      });
    }
    save.stats.pulls = (save.stats.pulls || 0) + n;
    return out;
  }

  return Object.freeze({
    costOf, COIN_1, COIN_10, RATES, PITY_5, SHINY_RATE, REFUND, MAX_STARS,
    RARITY_NAME, RARITY_COLOR, BANNERS,
    pool, featured, pull
  });
})();
