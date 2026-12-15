/* ============ boss-menu.js — Hub Principal Visual de PokéBoss ============
 * Autor / Desarrollo de PokéBoss: Ancor Montalvo Pena
 * Base técnica y diseños: JPTER78
 *
 * Modo único: Guantelete Infinito (Solo y Cooperativo Online) con subida de nivel
 * por jefe derrotado y Forja de Fusión de ataques.
 */
G.BossMenuUI = (() => {
  if (window.G && G.ForumUI) G.ForumUI.init();
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let initialized = false;
  let showcaseIdx = 0;
  let showcaseTimer = null;

  const SHOWCASE_TITANS = [
    { dex: 493, name: 'Arceus', tag: 'RONDA 16 · FINAL', col: '#fff2a6' },
    { dex: 890, name: 'Eternatus', tag: 'RONDA 15 · DIFÍCIL', col: '#c47bff' },
    { dex: 483, dex2: 484, fused: true, name: 'Dialga × Palkia', tag: 'JEFE FUSIONADO · R12', col: '#e89eff' },
    { dex: 382, dex2: 383, fused: true, name: 'Kyogre × Groudon', tag: 'JEFE FUSIONADO · R9', col: '#ff8a5b' },
    { dex: 384, name: 'Rayquaza', tag: 'NIVEL IV · COLOSOS', col: '#5fe08a' },
    { dex: 150, name: 'Mewtwo', tag: 'NIVEL V · ÁPICE', col: '#ff7be5' }
  ];

  function init() {
    if (initialized) return;
    initialized = true;

    const bind = (id, fn) => { const el = $(id); if (el) el.onclick = fn; };

    // Modo único: Guantelete Infinito
    bind('btn-mode-endless', () => { G.Audio.sfx('confirm'); G.BossRush.startRun(); });

    // Modo Especial Festivo: Asalto Invernal
    bind('btn-mode-winter', () => {
      G.Audio.sfx('confirm');
      if (G.WinterRush) G.WinterRush.startRun();
    });
    bind('btn-hub-winter-shop', () => {
      G.Audio.sfx('click');
      if (G.WinterUI) G.WinterUI.openShop();
    });

    // Navegación del Hub
    bind('btn-nav-coop', () => { G.Audio.sfx('click'); G.CoopUI.open(); });
    bind('btn-nav-gacha', () => { G.Audio.sfx('click'); G.GachaUI.open(); });
    bind('btn-nav-dex', () => { G.Audio.sfx('click'); G.MenuUI.openDex(); });
    bind('btn-nav-auth', () => { G.Audio.sfx('click'); G.AuthUI.open(); });
    bind('btn-nav-rank', () => { G.Audio.sfx('click'); if (G.BossRankUI) G.BossRankUI.open(); });
    bind('btn-nav-calendar', () => { G.Audio.sfx('click'); if (G.CalendarUI) G.CalendarUI.open(); });
    bind('btn-hub-settings', () => { G.Audio.sfx('click'); G.SettingsUI.open(); });
    bind('btn-nav-admin', () => {
      if (!G.Profile.isAdmin) return;
      G.Audio.sfx('click');
      G.AdminUI.open();
    });
    bind('btn-hub-all-dex', () => { G.Audio.sfx('click'); G.MenuUI.openDex(); });
    bind('btn-hub-upg', () => { G.Audio.sfx('click'); G.MenuUI.openUpgrades(); });

    bind('btn-hub-sound', () => {
      G.Audio.toggleMute();
      refreshAudioBtn();
    });

    const titanCard = $('gauntlet-titan-card');
    if (titanCard) {
      titanCard.onclick = () => {
        showcaseIdx = (showcaseIdx + 1) % SHOWCASE_TITANS.length;
        G.Audio.sfx('select');
        renderShowcaseTitan();
      };
    }

    wireNavIcons();

    G.Profile.onChange(() => {
      if (G.UI.isOpen('scr-boss-hub')) renderHubState();
    });
  }

  function wireNavIcons() {
    const map = [
      ['ico-nav-coop', 'crown'],
      ['ico-nav-gacha', 'ticket10'],
      ['ico-nav-dex', 'book'],
      ['ico-nav-auth', 'user'],
      ['ico-nav-rank', 'trophy'],
      ['ico-nav-calendar', 'star'],
      ['ico-nav-admin', 'gear']
    ];
    for (const [id, icon] of map) {
      const el = $(id);
      if (el && G.Icons) el.innerHTML = G.Icons.html(icon, 24);
    }
    const gIco = $('ico-gauntlet-play');
    if (gIco && G.Icons) gIco.innerHTML = G.Icons.html('move:hyperbeam', 24);
  }

  function refreshAudioBtn() {
    const btn = $('btn-hub-sound');
    if (!btn) return;
    const muted = G.Audio.settings.muted;
    btn.innerHTML = G.Icons.html(muted ? 'mute' : 'sound', 18) + (muted ? ' Silenciado' : ' Sonido');
    btn.classList.toggle('muted-btn', muted);
  }

  function renderHubState() {
    const s = G.Profile.save || {};
    const f = G.Profile.getFighterConfig();
    const ownedCount = Object.keys(s.owned || {}).filter(d => G.DEX_BY[d]).length;

    if ($('hub-coins')) $('hub-coins').textContent = (s.coins || 0).toLocaleString('es');
    const t = s.tickets || { t1: 0, t10: 0 };
    if ($('hub-tickets')) $('hub-tickets').innerHTML = `${G.Icons.html('ticket', 16)} ${t.t1 || 0} · ${G.Icons.html('ticket10', 16)} ${t.t10 || 0}`;

    const sfEl = $('hub-snowflakes');
    if (sfEl) sfEl.textContent = `❄️ ${(s.snowflakes || 0).toLocaleString('es')}`;

    const uBadge = $('hub-user-badge');
    if (uBadge) {
      const st = G.Profile.guest ? 'guest' : G.Profile.syncState;
      const lbl = G.Profile.guest ? 'Invitado' : esc(G.Profile.name);
      uBadge.innerHTML = `${G.Icons.html(G.Profile.guest ? 'user' : 'crown', 16)} <span>${lbl}</span><i class="sync ${st}"></i>`;
    }

    const authBtnSub = $('hub-auth-sub');
    if (authBtnSub) authBtnSub.textContent = G.Profile.guest ? 'Invitado' : G.Profile.name;

    const dexSub = $('hub-dex-sub');
    if (dexSub) dexSub.textContent = `${ownedCount} / ${G.DEX.length}`;

    const allDexBtn = $('btn-hub-all-dex');
    if (allDexBtn) allDexBtn.textContent = `Pokédex (${ownedCount}/${G.DEX.length})`;

    const admBtn = $('btn-nav-admin');
    if (admBtn) admBtn.classList.toggle('hidden', !G.Profile.isAdmin);

    const calSub = $('hub-cal-sub');
    if (calSub && G.CalendarUI) {
      const avail = G.CalendarUI.countAvailable();
      calSub.textContent = avail > 0 ? `${avail} regalo${avail === 1 ? '' : 's'} hoy` : 'Al día';
      const calBtn = $('btn-nav-calendar');
      if (calBtn) calBtn.classList.toggle('has-gift', avail > 0);
    }

    renderSelectedHero(f);
    renderQuickRoster(f);
    renderShowcaseTitan();
    renderGauntletLadder();
    renderRecords();
  }

  function renderShowcaseTitan() {
    const cv = $('gauntlet-boss-preview');
    const cv2 = $('gauntlet-boss-preview-2');
    const tag = $('gauntlet-titan-tag');
    const nameEl = $('gauntlet-titan-name');
    const card = $('gauntlet-titan-card');
    const t = SHOWCASE_TITANS[showcaseIdx % SHOWCASE_TITANS.length];
    if (cv) {
      G.UI.sprite(cv, t.dex, { lively: true, scale: t.fused ? 1.7 : 2, hero: true });
    }
    if (cv2) {
      if (t.fused && t.dex2) {
        cv2.classList.remove('hidden');
        G.UI.sprite(cv2, t.dex2, { lively: true, scale: 1.7, hero: true });
      } else {
        cv2.classList.add('hidden');
      }
    }
    if (tag) {
      tag.textContent = t.tag;
      tag.style.color = t.col;
    }
    if (nameEl) nameEl.textContent = t.name;
    if (card) {
      card.classList.toggle('is-fused', !!t.fused);
      card.style.setProperty('--titan-c', t.col);
    }
  }

  function renderGauntletLadder() {
    const box = $('gauntlet-ladder');
    if (!box) return;
    const st = (G.Profile.save && G.Profile.save.stats) || {};
    const bestR = st.bestRound || 0;
    const steps = [
      { lbl: 'R1–14', sub: 'Jefes y Fusiones', cls: bestR >= 14 ? 'cleared' : '' },
      { lbl: 'R15', sub: 'Eternatus', cls: 'hard' + (st.eternatusSlain ? ' cleared' : '') },
      { lbl: 'R16', sub: 'Arceus', cls: 'final' + (st.arceusSlain ? ' cleared' : '') },
      { lbl: 'R17+', sub: 'Infinito', cls: 'endless' + (bestR >= 17 ? ' cleared' : '') }
    ];
    box.innerHTML = steps.map(s =>
      `<div class="ladder-step ${s.cls}"><b>${s.lbl}</b><span>${s.sub}</span></div>`
    ).join('');
  }

  function renderQuickRoster(activeFighter) {
    const grid = $('hero-roster');
    if (!grid) return;
    const s = G.Profile.save;
    if (!s || !s.owned) return;

    const ownedDex = Object.keys(s.owned)
      .map(Number)
      .filter(d => G.DEX_BY[d])
      .sort((a, b) => {
        if (a === activeFighter.dex) return -1;
        if (b === activeFighter.dex) return 1;
        const sa = G.Profile.getStars(a), sb = G.Profile.getStars(b);
        if (sb !== sa) return sb - sa;
        const ra = G.DEX_BY[a].rarity, rb = G.DEX_BY[b].rarity;
        if (rb !== ra) return rb - ra;
        return a - b;
      })
      .slice(0, 12);

    grid.innerHTML = '';
    for (const dex of ownedDex) {
      const mon = G.DEX_BY[dex];
      const stars = G.Profile.getStars(dex);
      const isSh = !!(s.shiny && s.shiny[dex] && (dex === s.partner ? s.partnerShiny : true));
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'hero-cell' + (dex === activeFighter.dex ? ' on' : '');
      card.innerHTML = `
        <span class="hero-star">★${stars}</span>
        <canvas width="56" height="50"></canvas>
        <span class="hero-name">${esc(mon.name)}</span>
      `;
      G.UI.sprite(card.querySelector('canvas'), dex, { lively: dex === activeFighter.dex, scale: 1.5, shiny: isSh && dex === s.partner && s.partnerShiny });
      card.onclick = () => {
        G.Audio.sfx('select');
        G.Profile.setPartner(dex, !!(s.shiny && s.shiny[dex]));
        renderHubState();
      };
      grid.appendChild(card);
    }
  }

  function renderSelectedHero(c) {
    const stage = $('hero-preview-canvas');
    if (stage) {
      G.UI.sprite(stage, c.dex, { lively: true, scale: 3, hero: true, shiny: c.shiny, xmas: !!c.isXmas });
      stage.style.setProperty('--stage-c', c.shiny ? '#9ae6ff' : (G.U.TYPE_COLOR[c.types[0]] || '#ffd23f'));
      stage.classList.toggle('shiny', !!c.shiny);
    }

    if ($('hero-preview-name')) $('hero-preview-name').textContent = c.name + (c.shiny ? ' ★Shiny' : '');
    if ($('hero-preview-badge')) {
      $('hero-preview-badge').innerHTML = `${G.UI.stars(c.rarity, 16)} ${G.Gacha.RARITY_NAME[c.rarity]} · <b class="gold">★${c.stars}/10</b>`;
    }
    if ($('hero-preview-title')) {
      const s = G.Profile.save || {};
      const title = (s.profile && s.profile.title) ? s.profile.title : '';
      const num = `Nº ${String(c.dex).padStart(3, '0')}`;
      $('hero-preview-title').innerHTML = title && title !== 'Entrenador Novato'
        ? `${num} · <span style="color:#7ae8ff;font-weight:700">❄️ ${esc(title)}</span>`
        : num;
    }
    if ($('hero-preview-types')) $('hero-preview-types').innerHTML = G.UI.typeChips(c.types);

    const statsEl = $('hero-preview-stats');
    if (statsEl) {
      const barRow = (lbl, val, max, col) => {
        const pct = Math.min(100, Math.round((val / max) * 100));
        return `<div class="pb-stat"><span>${lbl}</span><div class="pb-bar"><i style="width:${pct}%;background:${col}"></i></div><b>${val}</b></div>`;
      };
      statsEl.innerHTML =
        barRow('PV', c.hp, 2400, '#5fe08a') +
        barRow('ATQ', c.atk, 320, '#ff5f6d') +
        barRow('VEL', c.spd, 160, '#4fb4ff');
    }

    const movesEl = $('hero-preview-moves');
    if (movesEl) {
      movesEl.innerHTML = c.moves.map(mId => {
        const m = G.Moves.BY_ID[mId];
        if (!m) return '';
        const col = G.U.TYPE_COLOR[m.type] || '#ffd23f';
        return `<span class="move-chip" style="border-color:${col}">${G.Icons.html('move:' + mId, 16)} ${esc(m.name)}</span>`;
      }).join('');
    }
  }

  function renderRecords() {
    const el = $('hub-records');
    if (!el) return;
    const st = (G.Profile.save && G.Profile.save.stats) || {};
    el.innerHTML = `
      <span>Ronda máx.: <b>${st.bestRound || 0}</b></span>
      <span>Máx. Jefes: <b>${st.bestBosses || 0}</b></span>
      <span>Eternatus: <b>${st.eternatusSlain || 0}</b></span>
      <span>Arceus: <b>${st.arceusSlain || 0}</b></span>
    `;
  }

  function open() {
    init();
    if (G.Profile.banned) { G.AuthUI.showBanScreen(); return; }
    G.UI.hideAll();
    G.UI.chrome(false);
    const hub = $('scr-boss-hub');
    if (hub) hub.classList.remove('hidden');
    refreshAudioBtn();
    renderHubState();
    clearInterval(showcaseTimer);
    showcaseTimer = setInterval(() => {
      if (!G.UI.isOpen('scr-boss-hub')) {
        clearInterval(showcaseTimer);
        showcaseTimer = null;
        return;
      }
      showcaseIdx = (showcaseIdx + 1) % SHOWCASE_TITANS.length;
      renderShowcaseTitan();
    }, 4500);
  }

  return { init, open };
})();
