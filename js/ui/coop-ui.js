/* ============ coop-ui.js — Lobby Cooperativo Online (Guantelete Infinito) ============
 * Hecho por: Ancor Montalvo Pena
 */
G.CoopUI = (() => {
  const $ = G.UI.$;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let initialized = false;
  let busy = false;

  function init() {
    if (initialized) return;
    initialized = true;

    const createBtn = $('coop-create-btn');
    if (createBtn) createBtn.onclick = async () => {
      if (busy) return;
      const err = $('coop-err');
      if (err) err.textContent = '';
      busy = true;
      createBtn.disabled = true;
      const r = await G.BossCoop.createRoom();
      busy = false;
      createBtn.disabled = false;
      if (!r.ok) { if (err) err.textContent = r.error || 'No se pudo crear la sala.'; }
      else { G.Audio.sfx('confirm'); render(); }
    };

    const joinForm = $('coop-join-form');
    if (joinForm) joinForm.onsubmit = async e => {
      e.preventDefault();
      if (busy) return;
      const err = $('coop-err');
      const code = ($('coop-code-in').value || '').trim().toUpperCase();
      if (err) err.textContent = '';
      if (code.length < 4) { if (err) err.textContent = 'Código inválido.'; return; }
      busy = true;
      $('coop-join-btn').disabled = true;
      const r = await G.BossCoop.joinRoom(code);
      busy = false;
      $('coop-join-btn').disabled = false;
      if (!r.ok) { if (err) err.textContent = r.error || 'No se pudo entrar a la sala.'; }
      else { G.Audio.sfx('confirm'); render(); }
    };

    const copyBtn = $('coop-copy-code');
    if (copyBtn) copyBtn.onclick = () => {
      const c = G.BossCoop.code || '';
      if (!c) return;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(c).then(() => G.UI.toast('Código: ' + c)).catch(() => G.UI.toast('Código: ' + c));
      } else {
        G.UI.toast('Código: ' + c);
      }
    };

    const pickMon = $('coop-pick-mon');
    if (pickMon) pickMon.onclick = () => G.MenuUI.openDex();

    const startBtn = $('coop-start-btn');
    if (startBtn) startBtn.onclick = async () => {
      if (!G.BossCoop.isHost) return;
      startBtn.disabled = true;
      await G.BossCoop.startMatch();
      startBtn.disabled = false;
    };

    const leaveBtn = $('coop-leave-btn');
    if (leaveBtn) leaveBtn.onclick = async () => {
      await G.BossCoop.leaveRoom();
      render();
    };

    const loginCta = $('coop-login-cta');
    if (loginCta) loginCta.onclick = () => G.AuthUI.open('login');

    const closeBtn = $('coop-close');
    if (closeBtn) closeBtn.onclick = () => G.BossMenuUI.open();

    G.BossCoop.onLobby(() => {
      if (G.UI.isOpen('scr-coop')) render();
    });

    G.Profile.onChange(() => {
      if (G.BossCoop.inRoom && !G.BossCoop.active) G.BossCoop.updateMyFighter();
      if (G.UI.isOpen('scr-coop')) render();
    });
  }

  function render() {
    const gate = $('coop-auth-gate');
    const setup = $('coop-setup-view');
    const lobby = $('coop-lobby-view');
    if (!gate || !setup || !lobby) return;

    if (!G.Profile.online) {
      gate.classList.remove('hidden');
      setup.classList.add('hidden');
      lobby.classList.add('hidden');
      return;
    }

    gate.classList.add('hidden');
    if (!G.BossCoop.inRoom || !G.BossCoop.room) {
      setup.classList.remove('hidden');
      lobby.classList.add('hidden');
      return;
    }

    setup.classList.add('hidden');
    lobby.classList.remove('hidden');

    const r = G.BossCoop.room;
    const isHost = G.BossCoop.isHost;
    const players = r.players ? Object.values(r.players).sort((a, b) => (a.joinedAt || 0) - (b.joinedAt || 0)) : [];

    $('coop-room-code').textContent = G.BossCoop.code || '-----';
    $('coop-room-meta').textContent = `Guantelete Infinito · ${players.length} / ${G.BossCoop.MAX_PLAYERS}`;

    const grid = $('coop-players-grid');
    grid.innerHTML = '';
    for (const p of players) {
      const mon = G.DEX_BY[p.dex] || G.DEX_BY[25] || G.DEX[0];
      const card = document.createElement('div');
      card.className = 'coop-player-card' + (p.uid === r.hostUid ? ' host' : '');
      const tag = p.uid === r.hostUid ? 'ANFITRIÓN' : (p.uid === G.Profile.uid ? 'TÚ' : 'ALIADO');
      card.innerHTML = `
        <div class="coop-p-head">
          <span class="coop-p-tag">${tag}</span>
          <span class="coop-p-stars">★${p.stars || 1}</span>
        </div>
        <div class="coop-p-sprite"></div>
        <div class="coop-p-name">${esc(p.name || 'Entrenador')}</div>
        <div class="coop-p-mon">${esc(mon.name)}${p.shiny ? ' · Shiny' : ''}</div>
      `;
      card.querySelector('.coop-p-sprite').appendChild(
        G.UI.spriteCanvas(mon.dex, 84, 74, { lively: true, scale: 2, shiny: !!p.shiny })
      );
      grid.appendChild(card);
    }

    const startBtn = $('coop-start-btn');
    const waitMsg = $('coop-wait-msg');
    if (startBtn) startBtn.classList.toggle('hidden', !isHost);
    if (waitMsg) waitMsg.classList.toggle('hidden', isHost);

    const hostCfg = $('coop-lobby-host-cfg');
    if (hostCfg) {
      hostCfg.classList.remove('hidden');
      hostCfg.innerHTML = `
        <span class="coop-mode-pill">GUANTELETE · 16 RONDAS</span>
        <span class="coop-mode-pill fused">JEFES FUSIONADOS</span>
        <span class="coop-mode-pill hard">R15 · ETERNATUS</span>
        <span class="coop-mode-pill final">R16 · ARCEUS</span>
      `;
    }
  }

  function open() {
    init();
    if (G.Profile.banned) { G.AuthUI.showBanScreen(); return; }
    G.UI.chrome(false);
    G.UI.show('scr-coop');
    render();
  }

  return { init, open, render };
})();
