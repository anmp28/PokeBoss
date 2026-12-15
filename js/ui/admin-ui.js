/* ============ admin-ui.js — Panel de Administración Completo en Supabase ============
 * Hecho por: Ancor Montalvo Pena
 *
 * Sólo visible y accesible cuando el usuario está registrado en public.admins en Supabase.
 * Pestañas:
 *   - Jugadores registrados: buscar, banear/desbanear con motivo, generar código personal
 *   - Códigos de canje: crear códigos (monedas, tickets ×1/×10, Pokémon/Shiny, usos, caducidad), pausar y borrar
 *   - Salas online: supervisar y cerrar salas cooperativas
 *   - Rankings: moderar y limpiar marcas de tiempo sospechosas
 */
G.AdminUI = (() => {
  const $ = G.UI.$;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let tab = 'users'; // 'users' | 'codes' | 'rooms' | 'ranks'
  let search = '';
  let users = [];
  let codes = [];
  let rooms = [];
  let ranks = [];
  let loading = false;
  let initialized = false;
  let draftCode = null;

  function randomCode(prefix = 'PB') {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let out = prefix + '-';
    for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
    return out;
  }

  function init() {
    if (initialized) return;
    initialized = true;

    document.querySelectorAll('#admin-tabs .gen-tab').forEach(b => {
      b.onclick = () => {
        tab = b.dataset.admTab;
        refresh();
      };
    });

    const searchIn = $('admin-search');
    if (searchIn) {
      searchIn.oninput = () => {
        search = searchIn.value.trim().toLowerCase();
        renderBody();
      };
    }

    const refBtn = $('admin-refresh');
    if (refBtn) refBtn.onclick = () => refresh();

    const closeBtn = $('admin-close');
    if (closeBtn) closeBtn.onclick = () => G.BossMenuUI.open();
  }

  async function refresh() {
    if (!G.Profile.isAdmin) return;
    loading = true;
    renderBody();
    try {
      if (tab === 'users') users = await G.Supabase.adminGetUsers();
      else if (tab === 'codes') codes = await G.Supabase.adminGetPromoCodes();
      else if (tab === 'rooms') rooms = await G.Supabase.adminGetRooms();
      else ranks = await G.Supabase.getBossRankings(100);
    } catch (e) {
      G.UI.toast('Error leyendo Supabase (asegúrate de ejecutar el nuevo schema.sql)');
    } finally {
      loading = false;
      renderBody();
    }
  }

  function formatPromoLoot(c) {
    const parts = [];
    if (c.coins) parts.push(`${c.coins.toLocaleString('es')} monedas`);
    if (c.t1) parts.push(`+${c.t1} Ticket`);
    if (c.t10) parts.push(`+${c.t10} ×10`);
    if (c.dex && G.DEX_BY[c.dex]) parts.push(`${G.DEX_BY[c.dex].name}${c.shiny ? ' ★Shiny' : ''}`);
    return parts.join(' · ') || 'Sin recompensa';
  }

  function renderCodesTab(box, summary) {
    const activeCount = codes.filter(c => c.active && c.usedCount < c.maxUses).length;
    if (summary) summary.textContent = `${codes.length} códigos creados · ${activeCount} activos`;

    const d = draftCode || {
      code: '',
      label: 'Regalo PokéBoss',
      coins: 1500,
      t1: 3,
      t10: 1,
      dex: '',
      shiny: false,
      maxUses: 100,
      daysValid: 30
    };
    draftCode = null;

    const creator = document.createElement('form');
    creator.className = 'adm-code-creator';
    creator.autocomplete = 'off';
    creator.innerHTML = `
      <div class="adm-creator-head">
        <strong>Crear o Actualizar Código de Canje</strong>
        <div class="row" style="gap:6px">
          <button type="button" class="btn small ghost" data-preset="xmas">Preset Navidad</button>
          <button type="button" class="btn small ghost" data-preset="tickets">Preset Tickets</button>
          <button type="button" class="btn small ghost" data-preset="shiny">Preset Arceus ★</button>
        </div>
      </div>
      <div class="adm-code-grid">
        <div>
          <label>Código (3–24 car.)</label>
          <div class="row" style="gap:4px">
            <input id="adm-c-code" class="field" maxlength="24" style="text-transform:uppercase" placeholder="NAVIDAD26" value="${esc(d.code)}" required>
            <button id="adm-c-gen" type="button" class="btn small ghost">Azar</button>
          </div>
        </div>
        <div>
          <label>Nombre / Etiqueta</label>
          <input id="adm-c-label" class="field" maxlength="48" placeholder="Regalo Especial" value="${esc(d.label)}">
        </div>
        <div>
          <label>Monedas</label>
          <input id="adm-c-coins" class="field" type="number" min="0" max="999999" value="${d.coins}">
        </div>
        <div>
          <label>Tickets ×1</label>
          <input id="adm-c-t1" class="field" type="number" min="0" max="999" value="${d.t1}">
        </div>
        <div>
          <label>Tickets ×10</label>
          <input id="adm-c-t10" class="field" type="number" min="0" max="999" value="${d.t10}">
        </div>
        <div>
          <label>Pokémon (Nº Pokédex)</label>
          <input id="adm-c-dex" class="field" type="number" min="0" max="1025" list="adm-dex-dl" placeholder="Opcional (ej. 384)" value="${esc(d.dex)}">
          <datalist id="adm-dex-dl">${G.DEX.slice(0, 1025).map(m => `<option value="${m.dex}">${esc(m.name)} (#${m.dex})</option>`).join('')}</datalist>
        </div>
        <div>
          <label>Máx. Usos</label>
          <input id="adm-c-uses" class="field" type="number" min="1" max="100000" value="${d.maxUses}">
        </div>
        <div>
          <label>Caducidad (días, 0=nunca)</label>
          <input id="adm-c-days" class="field" type="number" min="0" max="3650" value="${d.daysValid}">
        </div>
      </div>
      <div class="row between wrap" style="gap:10px;margin-top:8px">
        <label class="adm-chk"><input id="adm-c-shiny" type="checkbox" ${d.shiny ? 'checked' : ''}> Pokémon en versión ★Shiny</label>
        <button id="adm-c-save" type="submit" class="btn gold">Guardar Código</button>
      </div>
    `;

    creator.querySelector('#adm-c-gen').onclick = () => {
      creator.querySelector('#adm-c-code').value = randomCode('PB');
    };
    creator.querySelectorAll('[data-preset]').forEach(btn => {
      btn.onclick = () => {
        const p = btn.dataset.preset;
        if (p === 'xmas') {
          creator.querySelector('#adm-c-code').value = 'NAVIDADPB';
          creator.querySelector('#adm-c-label').value = 'Regalo de Navidad';
          creator.querySelector('#adm-c-coins').value = 3000;
          creator.querySelector('#adm-c-t1').value = 5;
          creator.querySelector('#adm-c-t10').value = 2;
          creator.querySelector('#adm-c-dex').value = 225;
          creator.querySelector('#adm-c-shiny').checked = true;
          creator.querySelector('#adm-c-uses').value = 500;
          creator.querySelector('#adm-c-days').value = 30;
        } else if (p === 'tickets') {
          creator.querySelector('#adm-c-code').value = randomCode('GACH');
          creator.querySelector('#adm-c-label').value = 'Bono de Invocación';
          creator.querySelector('#adm-c-coins').value = 1000;
          creator.querySelector('#adm-c-t1').value = 5;
          creator.querySelector('#adm-c-t10').value = 2;
          creator.querySelector('#adm-c-dex').value = '';
          creator.querySelector('#adm-c-shiny').checked = false;
          creator.querySelector('#adm-c-uses').value = 200;
          creator.querySelector('#adm-c-days').value = 14;
        } else if (p === 'shiny') {
          creator.querySelector('#adm-c-code').value = randomCode('ARCEUS');
          creator.querySelector('#adm-c-label').value = 'Bendición de Arceus';
          creator.querySelector('#adm-c-coins').value = 5000;
          creator.querySelector('#adm-c-t1').value = 0;
          creator.querySelector('#adm-c-t10').value = 3;
          creator.querySelector('#adm-c-dex').value = 493;
          creator.querySelector('#adm-c-shiny').checked = true;
          creator.querySelector('#adm-c-uses').value = 25;
          creator.querySelector('#adm-c-days').value = 7;
        }
        G.Audio.sfx('select');
      };
    });

    creator.onsubmit = async e => {
      e.preventDefault();
      const saveBtn = creator.querySelector('#adm-c-save');
      saveBtn.disabled = true;
      saveBtn.textContent = 'Guardando…';
      const payload = {
        code: creator.querySelector('#adm-c-code').value.trim().toUpperCase(),
        label: creator.querySelector('#adm-c-label').value.trim(),
        coins: Number(creator.querySelector('#adm-c-coins').value || 0),
        t1: Number(creator.querySelector('#adm-c-t1').value || 0),
        t10: Number(creator.querySelector('#adm-c-t10').value || 0),
        dex: Number(creator.querySelector('#adm-c-dex').value || 0) || null,
        shiny: creator.querySelector('#adm-c-shiny').checked,
        maxUses: Number(creator.querySelector('#adm-c-uses').value || 1),
        daysValid: Number(creator.querySelector('#adm-c-days').value || 0)
      };
      const res = await G.Supabase.adminCreatePromoCode(payload);
      saveBtn.disabled = false;
      saveBtn.textContent = 'Guardar Código';
      if (!res.ok) {
        G.Audio.sfx('error');
        G.UI.toast(res.error || 'Error creando código');
        return;
      }
      G.Audio.sfx('confirm');
      G.UI.toast(`Código ${res.promo.code} guardado y listo para canjear`);
      await refresh();
    };

    box.innerHTML = '';
    box.appendChild(creator);

    const filtered = codes.filter(c => {
      if (!search) return true;
      return (c.code || '').toLowerCase().includes(search) || (c.label || '').toLowerCase().includes(search);
    });

    if (!filtered.length) {
      const empty = document.createElement('p');
      empty.className = 'sub center';
      empty.style.padding = '14px';
      empty.textContent = 'No hay códigos creados todavía.';
      box.appendChild(empty);
      return;
    }

    const now = Date.now();
    for (const c of filtered) {
      const expired = !!(c.expiresAt && now > c.expiresAt);
      const exhausted = c.usedCount >= c.maxUses;
      const stCls = (!c.active || expired || exhausted) ? 'ban' : 'ok';
      const stTxt = !c.active ? 'PAUSADO' : expired ? 'CADUCADO' : exhausted ? 'AGOTADO' : 'ACTIVO';
      const expTxt = c.expiresAt ? new Date(c.expiresAt).toLocaleDateString('es-ES') : 'Sin caducidad';

      const row = document.createElement('div');
      row.className = 'adm-row' + (stCls === 'ban' ? ' is-banned' : '');
      row.innerHTML = `
        <div class="adm-user-meta">
          <div class="adm-user-top">
            <strong class="adm-promo-code">${esc(c.code)}</strong>
            <span class="adm-status ${stCls}">${stTxt}</span>
            <span class="adm-promo-label">${esc(c.label)}</span>
          </div>
          <div class="adm-user-stats">${esc(formatPromoLoot(c))}</div>
          <div class="adm-user-sub">Usos: ${c.usedCount}/${c.maxUses} · ${expTxt}</div>
        </div>
        <div class="adm-actions">
          <button type="button" class="btn small ghost" data-act="copy">Copiar</button>
          <button type="button" class="btn small ${c.active ? 'ghost' : 'gold'}" data-act="toggle">${c.active ? 'Pausar' : 'Activar'}</button>
          <button type="button" class="btn small danger" data-act="del">Borrar</button>
        </div>
      `;
      row.querySelector('[data-act="copy"]').onclick = async () => {
        try { await navigator.clipboard.writeText(c.code); G.UI.toast(`Código ${c.code} copiado`); }
        catch (e) { G.UI.toast(`Código: ${c.code}`); }
      };
      row.querySelector('[data-act="toggle"]').onclick = async () => {
        const res = await G.Supabase.adminTogglePromoCode(c.code, !c.active);
        if (!res.ok) { G.UI.toast(res.error); return; }
        G.UI.toast(`Código ${c.code} ${!c.active ? 'activado' : 'pausado'}`);
        await refresh();
      };
      row.querySelector('[data-act="del"]').onclick = async () => {
        const res = await G.Supabase.adminDeletePromoCode(c.code);
        if (!res.ok) { G.UI.toast(res.error); return; }
        G.UI.toast(`Código ${c.code} eliminado`);
        await refresh();
      };
      box.appendChild(row);
    }
  }

  function renderRanksTab(box, summary) {
    if (summary) summary.textContent = `${ranks.length} jugadores en el ranking global`;
    const sorted = [...ranks].sort((a, b) => {
      const ba = Math.max(a.bestSoloSecs || 0, a.bestCoopSecs || 0);
      const bb = Math.max(b.bestSoloSecs || 0, b.bestCoopSecs || 0);
      return (bb - ba) || (b.bestRound - a.bestRound);
    });
    const filtered = sorted.filter(r => {
      if (!search) return true;
      return (r.name || '').toLowerCase().includes(search) || (r.uid || '').toLowerCase().includes(search);
    });

    if (!filtered.length) {
      box.innerHTML = '<p class="sub center" style="padding:20px">No hay marcas registradas todavía.</p>';
      return;
    }

    box.innerHTML = '';
    filtered.forEach((r, idx) => {
      const mon = G.DEX_BY[r.dex] || { name: '#' + r.dex };
      const row = document.createElement('div');
      row.className = 'adm-row';
      row.innerHTML = `
        <div class="adm-user-meta">
          <div class="adm-user-top">
            <strong>#${idx + 1} · ${esc(r.name)}</strong>
            <span class="adm-status ok">${esc(mon.name)}${r.shiny ? ' ★' : ''} · ★${r.stars}</span>
          </div>
          <div class="adm-user-stats">Solo: ${G.U.mmss(r.bestSoloSecs)} · Co-op: ${G.U.mmss(r.bestCoopSecs)} · Ronda ${r.bestRound} · Jefes ${r.bestBosses}</div>
          <div class="adm-user-sub">Eternatus: ${r.fastestEternatusSecs ? G.U.mmss(r.fastestEternatusSecs) : '—'} · Arceus: ${r.fastestArceusSecs ? G.U.mmss(r.fastestArceusSecs) : '—'} · UID: <code>${esc(r.uid)}</code></div>
        </div>
        <div class="adm-actions">
          <button type="button" class="btn small danger">Borrar marca</button>
        </div>
      `;
      row.querySelector('button').onclick = async () => {
        const res = await G.Supabase.adminDeleteRanking(r.uid);
        if (!res.ok) { G.UI.toast(res.error); return; }
        G.UI.toast(`Marca de ${r.name} eliminada`);
        await refresh();
      };
      box.appendChild(row);
    });
  }

  function renderBody() {
    document.querySelectorAll('#admin-tabs .gen-tab').forEach(b => b.classList.toggle('on', b.dataset.admTab === tab));
    const box = $('admin-body');
    const summary = $('admin-summary');
    if (!box) return;

    if (loading) {
      box.innerHTML = '<p class="sub center" style="padding:24px">Cargando datos desde Supabase…</p>';
      return;
    }

    if (tab === 'codes') {
      renderCodesTab(box, summary);
      return;
    }

    if (tab === 'ranks') {
      renderRanksTab(box, summary);
      return;
    }

    if (tab === 'users') {
      const bannedCount = users.filter(u => u.banned).length;
      if (summary) summary.textContent = `${users.length} cuentas registradas · ${bannedCount} baneadas`;

      const filtered = users.filter(u => {
        if (!search) return true;
        return (u.name || '').toLowerCase().includes(search)
          || (u.email || '').toLowerCase().includes(search)
          || (u.uid || '').toLowerCase().includes(search);
      });

      if (!filtered.length) {
        box.innerHTML = '<p class="sub center" style="padding:20px">No hay cuentas que coincidan con la búsqueda.</p>';
        return;
      }

      box.innerHTML = '';
      for (const u of filtered) {
        const isSelf = u.uid === G.Profile.uid;
        const row = document.createElement('div');
        row.className = 'adm-row' + (u.banned ? ' is-banned' : '');
        row.innerHTML = `
          <div class="adm-user-meta">
            <div class="adm-user-top">
              <strong>${esc(u.name)}</strong>
              <span class="adm-status ${u.banned ? 'ban' : 'ok'}">${u.banned ? 'BANEADO' : 'ACTIVO'}</span>
              ${isSelf ? '<span class="adm-self">TÚ (ADMIN)</span>' : ''}
            </div>
            <div class="adm-user-sub">${esc(u.email || 'Sin correo')} · UID: <code>${esc(u.uid)}</code></div>
            <div class="adm-user-stats">Monedas: ${u.coins.toLocaleString('es')} · Partidas: ${u.runs} · Mejor Ronda: ${u.bestRound || 0}</div>
            ${u.banned && u.banReason ? `<div class="adm-ban-note">Motivo: ${esc(u.banReason)}</div>` : ''}
          </div>
          <div class="adm-actions">
            <button type="button" class="btn small ghost" data-act="gift">Código 1 uso</button>
            ${!u.banned ? `<input class="field adm-reason-in" maxlength="120" placeholder="Motivo del baneo…" value="${esc(u.banReason)}">` : ''}
            <button type="button" class="btn small ${u.banned ? 'gold' : 'danger'}" data-act="ban" ${isSelf ? 'disabled' : ''}>
              ${isSelf ? 'Protegido' : (u.banned ? 'Quitar baneo' : 'Banear cuenta')}
            </button>
          </div>
        `;
        const giftBtn = row.querySelector('[data-act="gift"]');
        if (giftBtn) {
          giftBtn.onclick = () => {
            draftCode = {
              code: randomCode(u.name.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 4) || 'GIFT'),
              label: `Regalo para ${u.name}`.slice(0, 48),
              coins: 2000,
              t1: 3,
              t10: 1,
              dex: '',
              shiny: false,
              maxUses: 1,
              daysValid: 14
            };
            tab = 'codes';
            refresh();
          };
        }
        const btn = row.querySelector('[data-act="ban"]');
        const reasonIn = row.querySelector('.adm-reason-in');
        if (btn && !isSelf) {
          btn.onclick = async () => {
            btn.disabled = true;
            const reason = reasonIn ? reasonIn.value.trim() : '';
            const res = await G.Supabase.adminSetBan(u.uid, !u.banned, reason, G.Profile.name);
            if (!res.ok) {
              G.UI.toast(res.error || 'Error al actualizar baneo');
              btn.disabled = false;
              return;
            }
            G.UI.toast(u.banned ? `Baneo retirado a ${u.name}` : `${u.name} ha sido baneado`);
            await refresh();
          };
        }
        box.appendChild(row);
      }
    } else {
      if (summary) summary.textContent = `${rooms.length} salas activas en Supabase`;
      const filtered = rooms.filter(r => {
        if (!search) return true;
        return (r.code || '').toLowerCase().includes(search) || (r.hostName || '').toLowerCase().includes(search);
      });
      if (!filtered.length) {
        box.innerHTML = '<p class="sub center" style="padding:20px">No hay salas cooperativas abiertas ahora mismo.</p>';
        return;
      }
      box.innerHTML = '';
      for (const r of filtered) {
        const row = document.createElement('div');
        row.className = 'adm-row';
        row.innerHTML = `
          <div class="adm-user-meta">
            <div class="adm-user-top">
              <strong>Sala ${esc(r.code)}</strong>
              <span class="adm-status ok">${esc(r.status === 'playing' ? 'EN COMBATE' : 'LOBBY')}</span>
            </div>
            <div class="adm-user-sub">Anfitrión: ${esc(r.hostName)} · Modo: Guantelete Infinito · ${r.players.length}/4 jugadores</div>
          </div>
          <div class="adm-actions">
            <button type="button" class="btn small danger">Cerrar sala</button>
          </div>
        `;
        row.querySelector('button').onclick = async () => {
          await G.Supabase.adminCloseRoom(r.code);
          G.UI.toast('Sala ' + r.code + ' cerrada');
          await refresh();
        };
        box.appendChild(row);
      }
    }
  }

  function open() {
    init();
    if (!G.Profile.isAdmin) {
      G.UI.toast('Solo administradores autorizados');
      G.BossMenuUI.open();
      return;
    }
    G.UI.chrome(false);
    G.UI.show('scr-admin');
    refresh();
  }

  return { init, open, refresh };
})();
