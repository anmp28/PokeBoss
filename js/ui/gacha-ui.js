/* ============ gacha-ui.js — Banners de Gacha mejorados, Pity, Monedas/Tickets y Saltar ============
 * Hecho por: Ancor Montalvo Pena (sobre base Gacha de JPTER78)
 */
G.GachaUI = (() => {
  const $ = G.UI.$;
  let busy = false;
  let gen = 1;
  let initialized = false;

  function init() {
    if (initialized) return;
    initialized = true;

    const bind = (id, fn) => { const el = $(id); if (el) el.onclick = fn; };
    bind('pull-c1', () => pull(1, 'coins'));
    bind('pull-c10', () => pull(10, 'coins'));
    bind('pull-1', () => pull(1, 't1'));
    bind('pull-10', () => pull(10, 't1'));
    bind('pull-10b', () => pull(10, 't10'));
    bind('pull-skip', () => G.Slots.skip());
    bind('pull-close', close);

    const tabs = $('gacha-gens');
    if (tabs) {
      tabs.innerHTML = '';
      G.Gacha.BANNERS.forEach(b => {
        const t = document.createElement('button');
        t.className = 'gen-tab';
        t.dataset.gen = b.gen;
        t.innerHTML = `<b>${b.name}</b><small>Gen ${b.gen}</small>`;
        t.onclick = () => { gen = b.gen; refresh(); };
        tabs.appendChild(t);
      });
    }
  }

  function open() {
    init();
    G.UI.chrome(true);
    G.UI.show('scr-gacha');
    refresh();
  }

  function refresh() {
    const s = G.DB.save;
    if (!s) return;
    const banner = G.Gacha.BANNERS[gen - 1];
    document.querySelectorAll('#gacha-gens .gen-tab').forEach(t => t.classList.toggle('on', +t.dataset.gen === gen));

    const all = G.DEX.filter(p => p.gen === gen);
    const owned = all.filter(p => s.owned[p.dex]).length;
    const shinies = all.filter(p => s.shiny && s.shiny[p.dex]).length;
    const [c1, c2, c3] = banner.color;
    $('banner').style.background =
      `radial-gradient(circle at 80% 30%, rgba(255,210,63,.3), transparent 45%),
       radial-gradient(circle at 15% 80%, rgba(196,123,255,.3), transparent 50%),
       linear-gradient(135deg, ${c1}, ${c2} 55%, ${c3})`;
    $('banner-title').textContent = 'Portal ' + banner.name;
    $('banner-desc').textContent = `Generación ${gen} · ${all.length} Pokémon`;
    $('gacha-owned').innerHTML = `${owned} / ${all.length}` +
      (shinies ? ` · ${G.Icons.html('shiny', 12)} ${shinies}` : '');

    const feat = $('gacha-feat');
    feat.innerHTML = '';
    for (const dex of G.Gacha.featured(gen)) {
      feat.appendChild(G.UI.spriteCanvas(dex, 156, 170, { lively: true, scale: 2, dir: 1 }));
    }

    const pity = (s.pity && s.pity[gen]) || 0;
    const pityPct = Math.min(100, Math.round((pity / G.Gacha.PITY_5) * 100));
    $('gacha-pity').innerHTML = `
      <div class="pity-head"><span>Pity 5★</span><b>${pity} / ${G.Gacha.PITY_5}</b></div>
      <div class="pity-bar"><i style="width:${pityPct}%"></i></div>
    `;

    $('gacha-rates').innerHTML = '<h3>Probabilidades</h3>' + G.Gacha.RATES.slice().reverse().map(([r, w]) => `
      <div><span style="color:${G.Gacha.RARITY_COLOR[r]}">${G.UI.stars(r, 10)} ${G.Gacha.RARITY_NAME[r]}</span>
      <span>${w}% · ${G.Gacha.pool(r, gen).length}</span></div>`).join('') +
      `<div><span>${G.Icons.html('shiny', 12)} Shiny</span><span>1%</span></div>
       <div><span>Pity 5★</span><span>${G.Gacha.PITY_5}</span></div>`;

    const t = s.tickets || { t1: 0, t10: 0 };
    if ($('cost-c1')) $('cost-c1').innerHTML = `<span class="coin"></span> ${G.Gacha.COIN_1}`;
    if ($('cost-c10')) $('cost-c10').innerHTML = `<span class="coin"></span> ${G.Gacha.COIN_10}`;
    $('cost-1').innerHTML = `${G.Icons.html('ticket', 18)} 1`;
    $('cost-10').innerHTML = `${G.Icons.html('ticket', 18)} 10`;
    $('cost-10b').innerHTML = `${G.Icons.html('ticket10', 18)} 1`;
    $('gacha-tickets').innerHTML = `<span class="coin"></span> <b>${(s.coins || 0).toLocaleString('es')}</b> · ${G.Icons.html('ticket', 18)} <b>${t.t1}</b> · ${G.Icons.html('ticket10', 18)} <b>${t.t10}</b>`;

    if ($('pull-c1')) $('pull-c1').disabled = !G.Gacha.costOf(s, 1, 'coins');
    if ($('pull-c10')) $('pull-c10').disabled = !G.Gacha.costOf(s, 10, 'coins');
    $('pull-1').disabled = !G.Gacha.costOf(s, 1, 't1');
    $('pull-10').disabled = !G.Gacha.costOf(s, 10, 't1');
    $('pull-10b').disabled = !G.Gacha.costOf(s, 10, 't10');
    G.UI.refreshCoins();
  }

  const wait = ms => new Promise(r => setTimeout(r, ms));

  async function pull(n, use = 'coins') {
    if (busy) return;
    const res = G.Profile.pullGacha(n, gen, use);
    if (!res) {
      G.Audio.sfx('error');
      G.UI.toast(use === 'coins' ? 'No tienes monedas suficientes: derrota jefes para ganar más' : 'No tienes tickets suficientes');
      return;
    }
    G.Progress.checkAch();
    G.UI.refreshCoins();
    busy = true;

    const best = Math.max(...res.map(r => r.rarity));
    const fx = $('pull-fx'), slot = $('slot'), out = $('pull-results'), skipBtn = $('pull-skip');
    out.innerHTML = '';
    $('pull-close').classList.add('hidden');
    if (skipBtn) skipBtn.classList.remove('hidden');
    slot.style.display = '';
    fx.classList.remove('hidden');

    const normDex = [...new Set(res.filter(r => !r.shiny).map(r => r.dex))];
    const shinyDex = [...new Set(res.filter(r => r.shiny).map(r => r.dex))];
    if (normDex.length) G.Sprites.preload(normDex, 2500, false);
    if (shinyDex.length) G.Sprites.preload(shinyDex, 2500, true);

    const wasSkipped = await G.Slots.play(slot, res);
    if (skipBtn) skipBtn.classList.add('hidden');
    G.Audio.sfx('burst', { rarity: best });
    slot.style.display = 'none';

    for (const r of res) {
      const mon = G.DEX_BY[r.dex];
      const c = document.createElement('div');
      c.className = 'pcard r' + r.rarity + (r.shiny ? ' shiny' : '');
      c.style.setProperty('--rc', r.shiny ? '#9ae6ff' : G.Gacha.RARITY_COLOR[r.rarity]);
      c.innerHTML = `<div class="stars">${G.UI.stars(r.rarity, 24)}</div>`;
      c.appendChild(G.UI.spriteCanvas(r.dex, 132, 120, { lively: r.rarity >= 4 || r.shiny, scale: 2, shiny: r.shiny }));
      let tag = '';
      if (r.isNew) {
        tag = `<span class="new">${r.shiny ? '¡SHINY NUEVO!' : '¡NUEVO!'}</span>`;
      } else if (r.levelUp) {
        tag = `<span class="starup">+${r.starsAdded}★ · Nv.${r.stars}/10</span><br><small><span class="coin"></span> +${r.refund}</small>`;
      } else {
        tag = `<span class="starup">★${r.stars} MÁX</span> · <span class="coin"></span> +${r.refund}`;
      }
      c.insertAdjacentHTML('beforeend', `<b>${r.shiny ? G.Icons.html('shiny', 12) + ' ' : ''}${mon.name}</b><div class="tag">${tag}</div>`);
      out.appendChild(c);
      if (!wasSkipped) {
        G.Audio.sfx('reveal', { rarity: r.rarity });
        await wait(n === 10 ? 110 : 0);
      }
    }
    $('pull-close').classList.remove('hidden');
    busy = false;
  }

  function close() {
    $('pull-fx').classList.add('hidden');
    refresh();
  }

  return { init, open, get open_() { return !$('pull-fx').classList.contains('hidden'); } };
})();
