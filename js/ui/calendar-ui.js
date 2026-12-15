/* ============ calendar-ui.js — Calendario de Adviento, Regalos de Navidad y Canje de Códigos ============
 * Hecho por: Ancor Montalvo Pena
 *
 * Incluye:
 *   - Barra de canje rápido de códigos creados por administradores (Supabase promo_codes)
 *   - Calendario de Adviento (Días 1 al 24 de Diciembre)
 *   - Especial Navidad y Reyes (25 Dic, 26 Dic, 31 Dic, 6 Ene)
 * Validado con reloj de servidor (Europe/Madrid en Supabase) cuando hay cuenta iniciada.
 */
G.CalendarUI = (() => {
  const $ = G.UI.$;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  let tab = 'advent'; // 'advent' | 'xmas'
  let cloudClaims = [];
  let loading = false;
  let initialized = false;

  const ADVENT_GIFTS = [
    { day: 1, key: 'adv_1', coins: 300, t1: 1, t10: 0, dex: null, shiny: false },
    { day: 2, key: 'adv_2', coins: 350, t1: 0, t10: 0, dex: 25, shiny: false },
    { day: 3, key: 'adv_3', coins: 450, t1: 2, t10: 0, dex: null, shiny: false },
    { day: 4, key: 'adv_4', coins: 500, t1: 0, t10: 0, dex: 133, shiny: false },
    { day: 5, key: 'adv_5', coins: 600, t1: 2, t10: 0, dex: null, shiny: false },
    { day: 6, key: 'adv_6', coins: 800, t1: 0, t10: 1, dex: 94, shiny: false, milestone: true },
    { day: 7, key: 'adv_7', coins: 550, t1: 2, t10: 0, dex: null, shiny: false },
    { day: 8, key: 'adv_8', coins: 650, t1: 0, t10: 0, dex: 143, shiny: false },
    { day: 9, key: 'adv_9', coins: 700, t1: 3, t10: 0, dex: null, shiny: false },
    { day: 10, key: 'adv_10', coins: 850, t1: 0, t10: 0, dex: 448, shiny: false },
    { day: 11, key: 'adv_11', coins: 900, t1: 3, t10: 0, dex: null, shiny: false },
    { day: 12, key: 'adv_12', coins: 1200, t1: 0, t10: 1, dex: 131, shiny: false, milestone: true },
    { day: 13, key: 'adv_13', coins: 750, t1: 2, t10: 0, dex: null, shiny: false },
    { day: 14, key: 'adv_14', coins: 850, t1: 0, t10: 0, dex: 149, shiny: false },
    { day: 15, key: 'adv_15', coins: 950, t1: 3, t10: 0, dex: null, shiny: false },
    { day: 16, key: 'adv_16', coins: 1000, t1: 0, t10: 0, dex: 282, shiny: false },
    { day: 17, key: 'adv_17', coins: 1100, t1: 4, t10: 0, dex: null, shiny: false },
    { day: 18, key: 'adv_18', coins: 1500, t1: 0, t10: 1, dex: 225, shiny: true, milestone: true },
    { day: 19, key: 'adv_19', coins: 1000, t1: 3, t10: 0, dex: null, shiny: false },
    { day: 20, key: 'adv_20', coins: 1200, t1: 0, t10: 0, dex: 248, shiny: false },
    { day: 21, key: 'adv_21', coins: 1300, t1: 4, t10: 0, dex: null, shiny: false },
    { day: 22, key: 'adv_22', coins: 1500, t1: 0, t10: 0, dex: 376, shiny: false },
    { day: 23, key: 'adv_23', coins: 1800, t1: 0, t10: 1, dex: null, shiny: false },
    { day: 24, key: 'adv_24', coins: 3000, t1: 0, t10: 2, dex: 385, shiny: false, milestone: true }
  ];

  const XMAS_GIFTS = [
    { key: 'xmas_25', dateLabel: '25 Dic', title: 'Regalo de Navidad', coins: 3500, t1: 0, t10: 2, dex: 144, shiny: false, check: (m, d) => (m === 12 && d >= 25) || (m === 1 && d <= 6) },
    { key: 'xmas_26', dateLabel: '26 Dic', title: 'Brillo Invernal', coins: 2500, t1: 0, t10: 2, dex: 245, shiny: true, check: (m, d) => (m === 12 && d >= 26) || (m === 1 && d <= 6) },
    { key: 'xmas_31', dateLabel: '31 Dic', title: 'Gran Fin de Año', coins: 4000, t1: 0, t10: 3, dex: 384, shiny: false, check: (m, d) => (m === 12 && d >= 31) || (m === 1 && d <= 6) },
    { key: 'reyes_6', dateLabel: '6 Ene', title: 'Cofre de Reyes', coins: 5000, t1: 0, t10: 3, dex: 150, shiny: true, check: (m, d) => m === 1 && d >= 6 }
  ];

  function madridDate() {
    try {
      const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Europe/Madrid',
        month: 'numeric',
        day: 'numeric'
      }).formatToParts(new Date());
      const m = Number((parts.find(p => p.type === 'month') || {}).value || 12);
      const d = Number((parts.find(p => p.type === 'day') || {}).value || 1);
      return { m, d };
    } catch (e) {
      const now = new Date();
      return { m: now.getMonth() + 1, d: now.getDate() };
    }
  }

  function isAdventUnlocked(day, md = madridDate()) {
    return (md.m === 12 && md.d >= day) || (md.m === 1 && md.d <= 6);
  }

  function isClaimed(key) {
    const localClaims = (G.Profile.save && G.Profile.save.calendarClaims) || {};
    return !!(localClaims[key] || cloudClaims.includes(key));
  }

  function countAvailable() {
    const md = madridDate();
    let n = 0;
    for (const g of ADVENT_GIFTS) {
      if (isAdventUnlocked(g.day, md) && !isClaimed(g.key)) n++;
    }
    for (const g of XMAS_GIFTS) {
      if (g.check(md.m, md.d) && !isClaimed(g.key)) n++;
    }
    return n;
  }

  function describeGift(g) {
    const parts = [];
    if (g.coins) parts.push(`${g.coins.toLocaleString('es')} monedas`);
    if (g.t1) parts.push(`+${g.t1} Ticket`);
    if (g.t10) parts.push(`+${g.t10} ×10`);
    if (g.dex && G.DEX_BY[g.dex]) parts.push(`${G.DEX_BY[g.dex].name}${g.shiny ? ' ★Shiny' : ''}`);
    return parts.join(' · ');
  }

  function init() {
    if (initialized) return;
    initialized = true;

    document.querySelectorAll('#cal-tabs .gen-tab').forEach(btn => {
      btn.onclick = () => {
        tab = btn.dataset.calTab;
        G.Audio.sfx('click');
        render();
      };
    });

    const closeBtn = $('cal-close');
    if (closeBtn) closeBtn.onclick = () => { G.Audio.sfx('back'); G.BossMenuUI.open(); };

    const form = $('cal-redeem-form');
    if (form) {
      form.onsubmit = async e => {
        e.preventDefault();
        const input = $('cal-code-in');
        const btn = $('cal-code-btn');
        const msg = $('cal-code-msg');
        const code = (input ? input.value : '').trim().toUpperCase();
        if (!code) return;

        btn.disabled = true;
        btn.textContent = 'Canjeando…';
        if (msg) { msg.className = 'cal-code-msg'; msg.textContent = ''; }

        const res = await G.Profile.redeemCode(code);
        btn.disabled = false;
        btn.textContent = 'Canjear';

        if (!res.ok) {
          G.Audio.sfx('error');
          if (msg) { msg.className = 'cal-code-msg err'; msg.textContent = res.error || 'No se pudo canjear.'; }
          return;
        }
        if (input) input.value = '';
        G.Audio.sfx(res.reward && (res.reward.shiny || res.reward.t10) ? 'legend' : 'buy');
        const summary = describeGift(res.reward || {});
        if (msg) {
          msg.className = 'cal-code-msg ok';
          msg.textContent = `¡Código canjeado (${res.reward.label || res.reward.code})! Recibido: ${summary}`;
        }
        G.UI.toast(`¡Regalo canjeado! ${summary}`, 3600);
      };
    }
  }

  async function refresh() {
    loading = true;
    render();
    try {
      if (G.Profile.online && G.Supabase.ready) {
        cloudClaims = await G.Supabase.getMyCalendarClaims();
        G.Profile.syncCalendarClaims(cloudClaims);
      } else {
        cloudClaims = [];
      }
    } catch (e) {
      cloudClaims = [];
    } finally {
      loading = false;
      render();
    }
  }

  async function openGift(gift, btn) {
    if (isClaimed(gift.key)) return;
    if (btn) { btn.disabled = true; btn.textContent = 'Abriendo…'; }

    const res = await G.Profile.claimCalendarGift(gift);
    if (!res.ok) {
      G.Audio.sfx('error');
      G.UI.toast(res.error || 'No se pudo abrir el regalo');
      if (btn) { btn.disabled = false; btn.textContent = 'Abrir'; }
      return;
    }
    if (G.Profile.online) cloudClaims.push(gift.key);
    const gained = res.gained;
    G.Audio.sfx(gained && (gained.shiny || gained.t10 || gift.milestone) ? 'legend' : 'buy');
    G.UI.toast(`¡Regalo abierto! ${describeGift(gift)}`, 3600);
    render();
  }

  function render() {
    document.querySelectorAll('#cal-tabs .gen-tab').forEach(b => b.classList.toggle('on', b.dataset.calTab === tab));
    const md = madridDate();
    const dateBadge = $('cal-date-badge');
    if (dateBadge) {
      const mName = md.m === 12 ? 'Diciembre' : md.m === 1 ? 'Enero' : `Mes ${md.m}`;
      const avail = countAvailable();
      dateBadge.textContent = `${md.d} de ${mName} · ${avail} regalo${avail === 1 ? '' : 's'} disponible${avail === 1 ? '' : 's'}`;
    }

    const body = $('cal-body');
    if (!body) return;
    if (loading) {
      body.innerHTML = '<p class="sub center" style="padding:24px">Abriendo calendario festivo…</p>';
      return;
    }

    if (tab === 'advent') {
      const grid = document.createElement('div');
      grid.className = 'cal-advent-grid';
      for (const g of ADVENT_GIFTS) {
        const claimed = isClaimed(g.key);
        const unlocked = isAdventUnlocked(g.day, md);
        const card = document.createElement('div');
        card.className = 'cal-door'
          + (g.milestone ? ' is-milestone' : '')
          + (claimed ? ' is-claimed' : unlocked ? ' is-openable' : ' is-locked');

        const mon = g.dex && G.DEX_BY[g.dex] ? G.DEX_BY[g.dex] : null;
        card.innerHTML = `
          <div class="cal-door-head">
            <span class="cal-day">Día ${g.day}</span>
            <span class="cal-state-dot">${claimed ? '✓' : unlocked ? '★' : '🔒'}</span>
          </div>
          <div class="cal-door-art"></div>
          <div class="cal-door-loot">${esc(describeGift(g))}</div>
          <button type="button" class="btn small ${claimed ? 'ghost' : unlocked ? 'gold' : 'ghost'}" ${claimed || !unlocked ? 'disabled' : ''}>
            ${claimed ? 'Abierto' : unlocked ? 'Abrir regalo' : `${g.day} Dic`}
          </button>
        `;
        const art = card.querySelector('.cal-door-art');
        if (mon) {
          art.appendChild(G.UI.spriteCanvas(mon.dex, 48, 44, {
            lively: unlocked && !claimed,
            scale: 1.5,
            hero: true,
            shiny: g.shiny,
            silhouette: !unlocked && !claimed
          }));
        } else {
          art.innerHTML = G.Icons.html(g.t10 ? 'ticket10' : g.t1 >= 3 ? 'ticket' : 'coin', 28);
        }
        const btn = card.querySelector('button');
        if (btn && unlocked && !claimed) {
          btn.onclick = () => openGift(g, btn);
        }
        grid.appendChild(card);
      }
      body.innerHTML = '';
      body.appendChild(grid);
    } else {
      const grid = document.createElement('div');
      grid.className = 'cal-xmas-grid';
      for (const g of XMAS_GIFTS) {
        const claimed = isClaimed(g.key);
        const unlocked = g.check(md.m, md.d);
        const mon = g.dex && G.DEX_BY[g.dex] ? G.DEX_BY[g.dex] : null;
        const card = document.createElement('div');
        card.className = 'cal-xmas-card' + (claimed ? ' is-claimed' : unlocked ? ' is-openable' : ' is-locked');
        card.innerHTML = `
          <div class="cal-xmas-head">
            <span class="cal-xmas-date">${esc(g.dateLabel)}</span>
            <span class="cal-xmas-badge">${claimed ? 'RECLAMADO' : unlocked ? 'DISPONIBLE' : 'PRÓXIMAMENTE'}</span>
          </div>
          <div class="cal-xmas-art"></div>
          <h3>${esc(g.title)}</h3>
          <p class="cal-xmas-loot">${esc(describeGift(g))}</p>
          <button type="button" class="btn ${claimed ? 'ghost' : unlocked ? 'gold' : 'ghost'}" ${claimed || !unlocked ? 'disabled' : ''}>
            ${claimed ? 'Ya recibido' : unlocked ? 'Abrir Cofre Festivo' : `Disponible el ${g.dateLabel}`}
          </button>
        `;
        const art = card.querySelector('.cal-xmas-art');
        if (mon) {
          art.appendChild(G.UI.spriteCanvas(mon.dex, 76, 68, {
            lively: unlocked && !claimed,
            scale: 2.2,
            hero: true,
            shiny: g.shiny,
            silhouette: !unlocked && !claimed
          }));
        }
        const btn = card.querySelector('button');
        if (btn && unlocked && !claimed) {
          btn.onclick = () => openGift(g, btn);
        }
        grid.appendChild(card);
      }
      body.innerHTML = '';
      body.appendChild(grid);
    }
  }

  function open() {
    init();
    G.UI.chrome(false);
    G.UI.show('scr-calendar');
    refresh();
  }

  return { init, open, refresh, countAvailable };
})();
