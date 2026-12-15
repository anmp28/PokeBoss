/* ============ auth-ui.js — Registro, Inicio de Sesión en Supabase y Pantalla de Baneo ============
 * Hecho por: Ancor Montalvo Pena
 */
G.AuthUI = (() => {
  const $ = G.UI.$;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let mode = 'login'; // 'login' | 'register'
  let busy = false;
  let initialized = false;

  function init() {
    if (initialized) return;
    initialized = true;

    document.querySelectorAll('#auth-tabs .tab').forEach(t => {
      t.onclick = () => {
        mode = t.dataset.authTab;
        renderMode(true);
      };
    });

    const form = $('auth-form');
    if (form) {
      form.onsubmit = async e => {
        e.preventDefault();
        if (busy) return;
        const err = $('auth-err');
        const sub = $('auth-submit');
        const email = ($('auth-email').value || '').trim();
        const pass = $('auth-pass').value || '';
        const name = ($('auth-name').value || '').trim();

        err.textContent = '';
        busy = true;
        sub.disabled = true;
        sub.textContent = mode === 'register' ? 'Creando cuenta…' : 'Entrando…';

        try {
          const res = mode === 'register'
            ? await G.Profile.register(email, pass, name)
            : await G.Profile.login(email, pass);

          if (!res || !res.ok) {
            err.textContent = (res && res.error) || 'No se pudo completar la operación.';
          } else if (G.Profile.banned) {
            showBanScreen();
          } else {
            G.Audio.sfx('confirm');
            if (G.Profile.syncState === 'offline') {
              G.UI.toast('Cuenta iniciada, pero revisa las tablas/permisos SQL en Supabase.', 4200);
            } else {
              G.UI.toast(mode === 'register' ? '¡Cuenta creada y guardada en Supabase!' : '¡Sesión iniciada!');
            }
            G.BossMenuUI.open();
          }
        } catch (ex) {
          err.textContent = (ex && ex.message) ? ex.message : 'Error de conexión con Supabase.';
        } finally {
          busy = false;
          sub.disabled = false;
          renderMode(false);
        }
      };
    }

    const backGuest = $('auth-back-guest');
    if (backGuest) backGuest.onclick = () => G.BossMenuUI.open();

    const closeBtn = $('auth-close');
    if (closeBtn) closeBtn.onclick = () => G.BossMenuUI.open();

    const logoutBtn = $('auth-logout');
    if (logoutBtn) logoutBtn.onclick = async () => {
      if (G.BossCoop && G.BossCoop.inRoom) await G.BossCoop.leaveRoom();
      await G.Profile.logout();
      G.UI.toast('Sesión cerrada');
      render();
    };

    const syncBtn = $('auth-sync-now');
    if (syncBtn) syncBtn.onclick = async () => {
      syncBtn.disabled = true;
      await G.Profile.flush(true);
      syncBtn.disabled = false;
      G.UI.toast(G.Profile.syncState === 'ok' ? 'Partida sincronizada en Supabase' : 'Sin conexión; guardado en local');
      render();
    };

    const openAdm = $('auth-open-admin');
    if (openAdm) openAdm.onclick = () => {
      if (G.Profile.isAdmin && G.AdminUI) G.AdminUI.open();
    };

    const banOut = $('ban-logout');
    if (banOut) banOut.onclick = async () => {
      await G.Profile.logout();
      G.UI.toast('Sesión cerrada');
      G.BossMenuUI.open();
    };

    const redeemForm = $('auth-redeem-form');
    if (redeemForm) {
      redeemForm.onsubmit = async e => {
        e.preventDefault();
        const codeIn = $('auth-code-in');
        const codeBtn = $('auth-code-btn');
        const codeMsg = $('auth-code-msg');
        const raw = (codeIn ? codeIn.value : '').trim().toUpperCase();
        if (!raw) return;

        codeBtn.disabled = true;
        codeBtn.textContent = 'Canjeando…';
        if (codeMsg) { codeMsg.className = 'cal-code-msg'; codeMsg.textContent = ''; }

        const res = await G.Profile.redeemCode(raw);
        codeBtn.disabled = false;
        codeBtn.textContent = 'Canjear';

        if (!res.ok) {
          G.Audio.sfx('error');
          if (codeMsg) { codeMsg.className = 'cal-code-msg err'; codeMsg.textContent = res.error || 'No se pudo canjear.'; }
          return;
        }
        if (codeIn) codeIn.value = '';
        const rw = res.reward || {};
        const parts = [];
        if (rw.coins) parts.push(`${Number(rw.coins).toLocaleString('es')} monedas`);
        if (rw.t1) parts.push(`+${rw.t1} Ticket`);
        if (rw.t10) parts.push(`+${rw.t10} ×10`);
        if (rw.dex && G.DEX_BY[rw.dex]) parts.push(`${G.DEX_BY[rw.dex].name}${rw.shiny ? ' ★Shiny' : ''}`);
        const summary = parts.join(' · ');
        G.Audio.sfx(rw.shiny || rw.t10 ? 'legend' : 'buy');
        if (codeMsg) { codeMsg.className = 'cal-code-msg ok'; codeMsg.textContent = `¡Recibido! ${summary}`; }
        G.UI.toast(`¡Código canjeado! ${summary}`, 3400);
        render();
      };
    }

    G.Profile.onChange(() => {
      if (G.UI.isOpen('scr-auth')) render();
    });
  }

  function renderMode(clearErr = false) {
    document.querySelectorAll('#auth-tabs .tab').forEach(t => t.classList.toggle('on', t.dataset.authTab === mode));
    const nameWrap = $('auth-name-wrap');
    if (nameWrap) nameWrap.classList.toggle('hidden', mode !== 'register');
    const sub = $('auth-submit');
    if (sub && !busy) sub.textContent = mode === 'register' ? 'Crear cuenta en Supabase' : 'Iniciar sesión';
    const err = $('auth-err');
    if (err && clearErr && !busy) err.textContent = '';
  }

  function render() {
    const guestBox = $('auth-guest-view');
    const loggedBox = $('auth-logged-view');
    if (!guestBox || !loggedBox) return;

    if (G.Profile.guest) {
      guestBox.classList.remove('hidden');
      loggedBox.classList.add('hidden');
      renderMode(false);
    } else {
      guestBox.classList.add('hidden');
      loggedBox.classList.remove('hidden');

      const s = G.Profile.save || {};
      const ownedCount = Object.keys(s.owned || {}).filter(d => G.DEX_BY[d]).length;
      const SYNC_LABEL = {
        ok: 'Sincronizado en Supabase',
        syncing: 'Sincronizando…',
        pending: 'Cambios pendientes…',
        offline: 'Sin conexión (respaldo local)',
        local: 'Local'
      };
      $('auth-info-name').textContent = G.Profile.name || 'Entrenador';
      $('auth-info-email').textContent = G.Profile.email || '—';
      $('auth-info-uid').textContent = G.Profile.uid || '—';
      $('auth-info-sync').textContent = SYNC_LABEL[G.Profile.syncState] || G.Profile.syncState;
      $('auth-info-col').textContent = `${ownedCount} / ${G.DEX.length} Pokémon · ${(s.coins || 0).toLocaleString('es')} monedas`;

      const roleEl = $('auth-info-role');
      if (roleEl) {
        roleEl.innerHTML = G.Profile.isAdmin
          ? '<span class="role-badge adm">ADMINISTRADOR</span>'
          : '<span class="role-badge">Entrenador</span>';
      }
      const admBtn = $('auth-open-admin');
      if (admBtn) admBtn.classList.toggle('hidden', !G.Profile.isAdmin);
    }
  }

  function open(tabMode = null) {
    init();
    if (G.Profile.banned) { showBanScreen(); return; }
    if (tabMode === 'login' || tabMode === 'register') mode = tabMode;
    G.UI.chrome(false);
    G.UI.show('scr-auth');
    const err = $('auth-err');
    if (err && !busy) err.textContent = '';
    render();
  }

  function showBanScreen() {
    init();
    G.UI.chrome(false);
    G.UI.show('scr-banned');
    const info = G.Profile.banInfo || {};
    const reasonEl = $('ban-reason');
    const metaEl = $('ban-meta');
    if (reasonEl) reasonEl.innerHTML = esc(info.reason || 'Tu cuenta ha sido suspendida por un administrador.');
    if (metaEl) {
      const dateStr = info.bannedAt ? new Date(info.bannedAt).toLocaleString('es-ES') : '';
      metaEl.textContent = [
        G.Profile.email ? `Cuenta: ${G.Profile.email}` : '',
        dateStr ? `Fecha: ${dateStr}` : ''
      ].filter(Boolean).join(' · ');
    }
  }

  return { init, open, showBanScreen };
})();
