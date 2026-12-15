/* ============ boss-rank-ui.js — Rankings de Tiempo y Recompensas (PokéBoss) ============
 * Hecho por: Ancor Montalvo Pena
 *
 * Muestra la clasificación global del Guantelete Infinito:
 *   - Solo (Tiempo resistido)
 *   - Cooperativo (Tiempo resistido)
 *   - Eternatus R6 (Tiempo récord de derrota)
 *   - Arceus R7 (Tiempo récord de derrota)
 * Incluye un sistema de recompensas por marcas de tiempo y podio semanal
 * respaldado por Supabase (public.boss_rankings + public.ranking_reward_claims).
 */
G.BossRankUI = (() => {
  const $ = G.UI.$;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  let tab = 'solo'; // 'solo' | 'coop' | 'eternatus' | 'arceus'
  let rows = [];
  let claims = [];
  let loading = false;
  let initialized = false;

  const TIME_REWARDS = [
    { key: 'time_180', title: 'Resistir 3:00', reqSecs: 180, coins: 800, t1: 3, t10: 0, dex: null, shiny: false },
    { key: 'time_420', title: 'Resistir 7:00', reqSecs: 420, coins: 1800, t1: 0, t10: 1, dex: null, shiny: false },
    { key: 'time_720', title: 'Resistir 12:00', reqSecs: 720, coins: 3500, t1: 0, t10: 2, dex: 384, shiny: false }
  ];

  const PODIUM_REWARDS = [
    { key: 'top10', title: 'Top 10 Semanal', reqPos: 10, coins: 1400, t1: 5, t10: 0, dex: null, shiny: false },
    { key: 'top3', title: 'Podio Top 3 Semanal', reqPos: 3, coins: 2800, t1: 0, t10: 2, dex: null, shiny: false },
    { key: 'top1', title: 'Campeón Nº 1 Semanal', reqPos: 1, coins: 5000, t1: 0, t10: 3, dex: 493, shiny: true }
  ];

  /** Devuelve la clave de semana ISO UTC ('YYYY-WW') coincidente con to_char(now() at time zone 'UTC', 'IYYY-IW'). */
  function isoWeekUtc() {
    const d = new Date();
    const utc = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
    const dayNum = utc.getUTCDay() || 7;
    utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
    const week = Math.ceil((((utc - yearStart) / 86400000) + 1) / 7);
    return `${utc.getUTCFullYear()}-${String(week).padStart(2, '0')}`;
  }

  function init() {
    if (initialized) return;
    initialized = true;

    document.querySelectorAll('#brank-tabs .gen-tab').forEach(btn => {
      btn.onclick = () => {
        tab = btn.dataset.brTab;
        G.Audio.sfx('click');
        render();
      };
    });

    const ref = $('brank-refresh');
    if (ref) ref.onclick = () => { G.Audio.sfx('click'); refresh(); };

    const back = $('brank-close');
    if (back) back.onclick = () => { G.Audio.sfx('back'); G.BossMenuUI.open(); };
  }

  async function refresh() {
    loading = true;
    render();
    try {
      const [list, myClaims] = await Promise.all([
        G.Supabase.ready ? G.Supabase.getBossRankings(80) : Promise.resolve([]),
        G.Profile.online ? G.Supabase.getMyRankingClaims() : Promise.resolve([])
      ]);
      rows = Array.isArray(list) ? list : [];
      claims = Array.isArray(myClaims) ? myClaims : [];
    } catch (e) {
      G.UI.toast('No se pudo cargar el ranking de Supabase');
    } finally {
      loading = false;
      render();
    }
  }

  function sortedForTab(targetTab) {
    if (targetTab === 'solo') {
      return rows.filter(r => r.bestSoloSecs > 0)
        .sort((a, b) => (b.bestSoloSecs - a.bestSoloSecs) || (b.bestRound - a.bestRound) || (b.bestBosses - a.bestBosses));
    }
    if (targetTab === 'coop') {
      return rows.filter(r => r.bestCoopSecs > 0)
        .sort((a, b) => (b.bestCoopSecs - a.bestCoopSecs) || (b.bestRound - a.bestRound) || (b.bestBosses - a.bestBosses));
    }
    if (targetTab === 'eternatus') {
      return rows.filter(r => r.fastestEternatusSecs > 0)
        .sort((a, b) => (a.fastestEternatusSecs - b.fastestEternatusSecs) || (b.bestRound - a.bestRound));
    }
    return rows.filter(r => r.fastestArceusSecs > 0)
      .sort((a, b) => (a.fastestArceusSecs - b.fastestArceusSecs) || (b.bestRound - a.bestRound));
  }

  function metricSecs(r, targetTab) {
    if (targetTab === 'solo') return r.bestSoloSecs;
    if (targetTab === 'coop') return r.bestCoopSecs;
    if (targetTab === 'eternatus') return r.fastestEternatusSecs;
    return r.fastestArceusSecs;
  }

  function metricLabel(targetTab) {
    if (targetTab === 'eternatus') return 'Eternatus derrotado en';
    if (targetTab === 'arceus') return 'Arceus derrotado en';
    return 'Tiempo resistido';
  }

  function globalBestRanking() {
    return rows
      .filter(r => Math.max(r.bestSoloSecs || 0, r.bestCoopSecs || 0) > 0)
      .sort((a, b) => {
        const ba = Math.max(a.bestSoloSecs || 0, a.bestCoopSecs || 0);
        const bb = Math.max(b.bestSoloSecs || 0, b.bestCoopSecs || 0);
        return (bb - ba) || (b.bestRound - a.bestRound);
      });
  }

  function formatRewardText(rw) {
    const parts = [];
    if (rw.coins) parts.push(`${rw.coins.toLocaleString('es')} monedas`);
    if (rw.t1) parts.push(`+${rw.t1} Ticket`);
    if (rw.t10) parts.push(`+${rw.t10} ×10`);
    if (rw.dex && G.DEX_BY[rw.dex]) parts.push(`${G.DEX_BY[rw.dex].name}${rw.shiny ? ' ★Shiny' : ''}`);
    return parts.join(' · ');
  }

  function renderPodium(list) {
    const pod = $('brank-podium');
    if (!pod) return;
    if (!list.length) {
      pod.innerHTML = '';
      pod.classList.add('hidden');
      return;
    }
    pod.classList.remove('hidden');
    pod.innerHTML = '';

    const order = list.length >= 3 ? [1, 0, 2] : list.map((_, idx) => idx);
    const medalIcons = ['medal1', 'medal2', 'medal3'];
    const posCls = ['pos-1', 'pos-2', 'pos-3'];

    for (const i of order) {
      const r = list[i];
      if (!r) continue;
      const mon = G.DEX_BY[r.dex] || G.DEX_BY[25];
      const isMe = r.uid && r.uid === G.Profile.uid;
      const secs = metricSecs(r, tab);
      const card = document.createElement('div');
      card.className = `br-podium-card ${posCls[i] || ''}${isMe ? ' is-me' : ''}`;
      card.innerHTML = `
        <div class="br-podium-rank">${G.Icons.html(medalIcons[i] || 'trophy', 22)} <span>#${i + 1}</span></div>
        <div class="br-podium-stage"></div>
        <strong class="br-podium-name">${esc(r.name)}${isMe ? ' (TÚ)' : ''}</strong>
        <span class="br-podium-mon">${esc(mon ? mon.name : 'Pokémon')}${r.shiny ? ' ★' : ''} · ★${r.stars}</span>
        <div class="br-podium-time">${G.U.mmss(secs)}</div>
        <div class="br-podium-sub">Ronda ${r.bestRound} · ${r.bestBosses} jefes</div>
      `;
      const cv = G.UI.spriteCanvas(mon ? mon.dex : 25, 62, 56, { lively: i === 0, scale: 2, hero: true, shiny: r.shiny });
      card.querySelector('.br-podium-stage').appendChild(cv);
      pod.appendChild(card);
    }
  }

  function renderList(list) {
    const box = $('brank-list');
    const meEl = $('brank-me');
    if (!box || !meEl) return;

    if (loading) {
      box.innerHTML = '<p class="sub center" style="padding:20px">Cargando clasificación de tiempo…</p>';
      meEl.innerHTML = '';
      return;
    }

    if (!list.length) {
      box.innerHTML = '<p class="sub center" style="padding:20px">Aún no hay marcas en esta categoría. ¡Juega una partida con tu cuenta para inaugurar el podio!</p>';
    } else {
      const startIdx = list.length >= 3 ? 3 : 0;
      const slice = list.slice(startIdx, 50);
      box.innerHTML = '';
      if (!slice.length && list.length >= 3) {
        box.innerHTML = '<p class="sub center" style="padding:10px">Top 3 mostrado arriba. Más puestos aparecerán conforme entren más jugadores.</p>';
      }
      slice.forEach((r, idx) => {
        const pos = startIdx + idx + 1;
        const mon = G.DEX_BY[r.dex] || G.DEX_BY[25];
        const isMe = r.uid && r.uid === G.Profile.uid;
        const secs = metricSecs(r, tab);
        const row = document.createElement('div');
        row.className = 'br-row' + (isMe ? ' is-me' : '');
        row.innerHTML = `
          <div class="br-pos">#${pos}</div>
          <div class="br-ava"></div>
          <div class="br-info">
            <strong>${esc(r.name)}${isMe ? ' <span class="br-me-tag">TÚ</span>' : ''}</strong>
            <span>${esc(mon ? mon.name : 'Pokémon')}${r.shiny ? ' ★Shiny' : ''} · ★${r.stars} · Ronda ${r.bestRound} · ${r.bestBosses} jefes</span>
          </div>
          <div class="br-time">
            <b>${G.U.mmss(secs)}</b>
            <small>${metricLabel(tab)}</small>
          </div>
        `;
        row.querySelector('.br-ava').appendChild(G.UI.spriteCanvas(mon ? mon.dex : 25, 42, 38, { scale: 1.35, hero: true, shiny: r.shiny }));
        box.appendChild(row);
      });
    }

    if (G.Profile.guest) {
      meEl.innerHTML = '<span>Inicia sesión en <b>Cuenta / Registro</b> para guardar tus tiempos y reclamar premios de ranking.</span>';
    } else {
      const myPos = list.findIndex(r => r.uid === G.Profile.uid);
      const myRow = rows.find(r => r.uid === G.Profile.uid);
      const bestGlobal = myRow ? Math.max(myRow.bestSoloSecs || 0, myRow.bestCoopSecs || 0) : 0;
      if (myPos >= 0) {
        meEl.innerHTML = `<span>Tu puesto actual: <b>#${myPos + 1}</b> · Marca: <b>${G.U.mmss(metricSecs(list[myPos], tab))}</b></span><span>Mejor supervivencia global: <b>${G.U.mmss(bestGlobal)}</b></span>`;
      } else {
        meEl.innerHTML = `<span>Aún sin marca en esta categoría.</span><span>Mejor supervivencia global: <b>${G.U.mmss(bestGlobal)}</b></span>`;
      }
    }
  }

  function renderRewards() {
    const box = $('brank-rewards');
    if (!box) return;
    box.innerHTML = '';

    const season = isoWeekUtc();
    const myRow = !G.Profile.guest ? rows.find(r => r.uid === G.Profile.uid) : null;
    const myBestSecs = myRow ? Math.max(myRow.bestSoloSecs || 0, myRow.bestCoopSecs || 0) : 0;
    const gList = globalBestRanking();
    const myGlobalIdx = !G.Profile.guest ? gList.findIndex(r => r.uid === G.Profile.uid) : -1;
    const myGlobalPos = myGlobalIdx >= 0 ? myGlobalIdx + 1 : 9999;

    const allRewards = [
      ...TIME_REWARDS.map(r => ({
        ...r,
        dbKey: r.key,
        group: 'MARCA DE TIEMPO',
        eligible: !G.Profile.guest && myBestSecs >= r.reqSecs,
        statusTxt: myBestSecs >= r.reqSecs ? 'Superado' : `Tu récord: ${G.U.mmss(myBestSecs)}`
      })),
      ...PODIUM_REWARDS.map(r => ({
        ...r,
        dbKey: `${r.key}_${season}`,
        group: `SEMANAL ${season}`,
        eligible: !G.Profile.guest && myGlobalPos <= r.reqPos,
        statusTxt: myGlobalIdx >= 0 ? `Tu puesto global: #${myGlobalPos}` : 'Sin puesto global'
      }))
    ];

    for (const rw of allRewards) {
      const claimed = claims.includes(rw.dbKey);
      const card = document.createElement('div');
      card.className = 'br-reward-card' + (claimed ? ' is-claimed' : rw.eligible ? ' is-ready' : '');
      card.innerHTML = `
        <div class="br-rw-top">
          <span class="br-rw-group">${rw.group}</span>
          <span class="br-rw-state">${claimed ? 'RECLAMADO' : rw.eligible ? 'DISPONIBLE' : rw.statusTxt}</span>
        </div>
        <div class="br-rw-mid">
          <div class="br-rw-ico"></div>
          <div class="br-rw-meta">
            <strong>${esc(rw.title)}</strong>
            <span>${esc(formatRewardText(rw))}</span>
          </div>
        </div>
        <button type="button" class="btn small ${claimed ? 'ghost' : rw.eligible ? 'gold' : 'ghost'}" ${claimed || !rw.eligible ? 'disabled' : ''}>
          ${claimed ? 'Recibido' : rw.eligible ? 'Reclamar' : 'Bloqueado'}
        </button>
      `;
      const icoEl = card.querySelector('.br-rw-ico');
      if (rw.dex && G.DEX_BY[rw.dex]) {
        icoEl.appendChild(G.UI.spriteCanvas(rw.dex, 42, 38, { scale: 1.4, hero: true, shiny: rw.shiny }));
      } else {
        icoEl.innerHTML = G.Icons.html(rw.t10 ? 'ticket10' : 'trophy', 26);
      }

      const btn = card.querySelector('button');
      if (btn && rw.eligible && !claimed) {
        btn.onclick = async () => {
          btn.disabled = true;
          btn.textContent = 'Reclamando…';
          const res = await G.Profile.claimRankingReward(rw.key);
          if (!res.ok) {
            G.UI.toast(res.error || 'No se pudo reclamar la recompensa');
            btn.disabled = false;
            btn.textContent = 'Reclamar';
            return;
          }
          const gained = res.gained;
          claims.push(res.reward.reward_key || rw.dbKey);
          G.Audio.sfx(gained && (gained.shiny || gained.t10) ? 'legend' : 'buy');
          G.UI.toast(`¡Premio reclamado! ${formatRewardText(res.reward)}`, 3600);
          renderRewards();
        };
      }
      box.appendChild(card);
    }
  }

  function render() {
    document.querySelectorAll('#brank-tabs .gen-tab').forEach(b => b.classList.toggle('on', b.dataset.brTab === tab));
    const list = sortedForTab(tab);
    renderPodium(loading ? [] : list);
    renderList(list);
    renderRewards();
  }

  function open() {
    init();
    G.UI.chrome(false);
    G.UI.show('scr-boss-rank');
    refresh();
  }

  return { init, open, refresh };
})();
