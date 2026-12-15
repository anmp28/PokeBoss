/* ============ settings-ui.js — pantalla de Ajustes (PC y móvil) ============
 * Se abre por encima de lo que haya (menú o pausa) y al cerrar vuelve ahí.
 * Pestañas: Sonido · Gráficos · Controles · Cuenta · Acerca de.
 * Los ajustes son de este dispositivo (G.Settings / G.Audio en el navegador).
 */
G.SettingsUI = (() => {
  const $ = G.UI.$;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const VERSION = '1.2 · 2026-10-09';
  const REPO = 'https://github.com/JPTER78/pokesurvivor';
  let tab = 'sound';

  function init() {
    document.querySelectorAll('#set-tabs .gen-tab').forEach(b => { b.onclick = () => { tab = b.dataset.t; render(); }; });
    $('set-close').onclick = close;
    $('btn-settings').innerHTML = G.Icons.html('gear', 20);
    $('btn-settings').onclick = () => open();
    $('btn-pause-settings').onclick = () => open('sound');
    // Pantalla completa (si el navegador la permite).
    if (canFull()) {
      $('btn-full').classList.remove('hidden');
      $('btn-full').innerHTML = G.Icons.html('full', 20);
      $('btn-full').onclick = toggleFull;
    }
  }

  function open(t) {
    if (t) tab = t;
    $('scr-settings').classList.remove('hidden');
    render();
  }
  function close() { $('scr-settings').classList.add('hidden'); }
  const isOpen = () => !$('scr-settings').classList.contains('hidden');

  // ---------------- pantalla completa ----------------
  function canFull() { return !!(document.fullscreenEnabled || document.webkitFullscreenEnabled); }
  function isFull() { return !!(document.fullscreenElement || document.webkitFullscreenElement); }
  function toggleFull() {
    if (isFull()) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    else {
      const el = document.documentElement;
      const p = (el.requestFullscreen || el.webkitRequestFullscreen).call(el);
      // En móvil, además se intenta fijar la pantalla en horizontal.
      if (p && p.then) p.then(() => { try { screen.orientation.lock('landscape').catch(() => {}); } catch (e) { /* nada */ } }).catch(() => {});
    }
    setTimeout(() => { if (isOpen()) render(); }, 300);
  }

  // ---------------- piezas ----------------
  function section(title, sub) { return `<h3 class="set-h">${esc(title)}</h3>${sub ? `<p class="sub">${sub}</p>` : ''}`; }
  function toggle(key, label, desc) {
    const on = !!G.Settings.get(key);
    return `<div class="set-row"><div class="grow"><b>${esc(label)}</b><small>${esc(desc)}</small></div>
      <button class="btn small switch ${on ? 'gold' : ''}" data-k="${key}">${on ? 'Sí' : 'No'}</button></div>`;
  }
  function choice(key, opts) {
    const cur = G.Settings.get(key);
    return `<div class="chips set-chips">${opts.map(([v, l]) => `<button class="chip ${v === cur ? 'on' : ''}" data-k="${key}" data-v="${v}">${esc(l)}</button>`).join('')}</div>`;
  }

  function render() {
    document.querySelectorAll('#set-tabs .gen-tab').forEach(b => b.classList.toggle('on', b.dataset.t === tab));
    const box = $('set-body');
    box.scrollTop = 0;
    if (tab === 'sound') {
      box.innerHTML = section('Sonido') + '<div id="set-sound" class="sound-inline"></div>';
      G.UI.soundControls($('set-sound'));
    } else if (tab === 'gfx') {
      const auto = ['baja', 'media', 'alta'][G.Settings.autoLevel];
      box.innerHTML = section('Idioma', 'El juego se recarga al cambiarlo.')
        + `<div class="chips set-chips" translate="no">${[['es', 'Español'], ['en', 'English']].map(([v, l]) =>
             `<button class="chip ${G.I18n.lang === v ? 'on' : ''}" data-lang="${v}">${l}</button>`).join('')}</div>`
        + section('Calidad', 'Cuántos efectos y partículas se dibujan. <b>Auto</b> la baja sola si el juego va a tirones (ahora: ' + auto + ').')
        + choice('quality', [['auto', 'Auto'], ['high', 'Alta'], ['mid', 'Media'], ['low', 'Baja']])
        + section('Pantalla')
        + toggle('dmgNumbers', 'Números de daño', 'Los números que salen al golpear y al recibir daño.')
        + toggle('calm', 'Menos sacudidas y destellos', 'La cámara tiembla menos y los fogonazos son suaves.')
        + toggle('fps', 'Mostrar FPS', 'Fotogramas por segundo, en la esquina de abajo.')
        + (canFull() ? `<div class="set-row"><div class="grow"><b>Pantalla completa</b><small>Sin barras del navegador.</small></div>
             <button class="btn small" id="set-full">${isFull() ? 'Salir' : 'Activar'}</button></div>` : '');
    } else if (tab === 'ctl') {
      box.innerHTML = section('En móvil o tablet')
        + `<p class="sub">Pon el dedo en cualquier parte y arrastra para moverte: el joystick aparece donde tocas. Toca un ataque de abajo para cambiarlo y el botón de arriba a la derecha para pausar. Se juega en horizontal.</p>`
        + `<div class="set-row"><div class="grow"><b>Tamaño del joystick</b><small>Cuánto hay que arrastrar el dedo.</small></div></div>`
        + choice('stick', [[0.8, 'Pequeño'], [1, 'Normal'], [1.25, 'Grande']])
        + section('En PC')
        + `<div class="keys">
             <div><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> o flechas</div><span>moverse</span>
             <div><kbd>Espacio</kbd> o <kbd>Shift</kbd></div><span>esquivar (invulnerable)</span>
             <div><kbd>1</kbd>–<kbd>4</kbd> o clic en el icono</div><span>elegir ataque</span>
             <div><kbd>Q</kbd> / <kbd>E</kbd></div><span>ataque anterior / siguiente</span>
             <div><kbd>Esc</kbd> o <kbd>P</kbd></div><span>pausa</span>
             <div><kbd>1</kbd>–<kbd>3</kbd></div><span>elegir recompensa entre rondas</span>
           </div>`;
    } else if (tab === 'acc') {
      renderAccount(box);
    } else {
      box.innerHTML = `<div class="about-logo">PokéBoss</div><p class="sub center">Hecho por: <b>Ancor Montalvo Pena</b> · Base y diseños: <b>JPTER78</b></p>`
        + `<p class="sub">Juego arcade roguelite centrado en combates contra 47 jefes de PMD Collab (Solo y Cooperativo Online), gratuito y sin ánimo de lucro. Pokémon y sus personajes son propiedad de Nintendo, Creatures y GAME FREAK.</p>`
        + section('Guantelete Infinito, Niveles y Fusión')
        + `<ul class="credits">
             <li><b>Guantelete Infinito:</b> único modo de combate en Solo y Cooperativo Online. Vence rondas crecientes de jefes, supera a <b>Eternatus</b> en la Ronda 6 (Fase Difícil) y enfréntate al Boss Final <b>Arceus</b> en la Ronda 7 antes de continuar infinitamente (R14/R15, R22/R23…).</li>
             <li><b>Subida de nivel y ataques por jefe:</b> cada jefe derrotado sube tu nivel automáticamente (+12% PV máx., +14% ATQ y curación) y te permite elegir un nuevo ataque o mejorar uno aprendido.</li>
             <li><b>Forja de Fusión:</b> entre rondas puedes fusionar 2 ataques de tu repertorio en un ataque dual evolucionado con eco elemental y liberar una ranura libre.</li>
             <li><b>Arceus (Boss Final):</b> su Armadura Divina mitiga ataques normales; farmea estrellas (★1–★10) en el Gacha y ataques fusionados para atravesar sus barreras.</li>
           </ul>`
        + section('Créditos')
        + `<ul class="credits">
             <li><b>Autor / Desarrollo de PokéBoss:</b> Ancor Montalvo Pena.</li>
             <li><b>Base y diseños originales:</b> JPTER78 (PokéSurvivor).</li>
             <li><b>Sprites:</b> PMD SpriteCollab y sus artistas (CC BY-NC 4.0).</li>
             <li><b>Datos de los Pokémon:</b> PokéAPI.</li>
             <li><b>Música y sonidos:</b> sintetizador Web Audio integrado.</li>
             <li><b>Fuente:</b> Pixelify Sans (OFL).</li>
           </ul>`;
    }
    wire(box);
  }

  function renderAccount(box) {
    const s = G.Profile.save || {};
    const st = s.stats || {};
    const owned = Object.keys(s.owned || {}).filter(d => G.DEX_BY[d]).length;
    const bestT = st.bestTime ? G.U.mmss(st.bestTime) : '--:--';
    box.innerHTML = section(
      G.Profile.guest ? 'Progreso Local (Invitado)' : `Cuenta en la nube (${esc(G.Profile.name)})`,
      G.Profile.guest
        ? 'Tu progreso se guarda en este navegador. Crea una cuenta para guardar en Supabase y jugar cooperativo.'
        : 'Tu progreso, Pokémon, estrellas y récords se sincronizan con Supabase.'
    )
      + `<div class="set-row"><div class="grow"><b>Pokémon desbloqueados</b></div><span class="gold">${owned} / ${G.DEX.length}</span></div>`
      + `<div class="set-row"><div class="grow"><b>Combates jugados</b></div><span class="gold">${st.runs || 0}</span></div>`
      + `<div class="set-row"><div class="grow"><b>Mejor ronda (Guantelete)</b></div><span class="gold">${st.bestRound || 0}</span></div>`
      + `<div class="set-row"><div class="grow"><b>Máx. Jefes en una partida</b></div><span class="gold">${st.bestBosses || 0}</span></div>`
      + `<div class="set-row"><div class="grow"><b>Eternatus derrotado</b></div><span class="gold">${st.eternatusSlain ? `Sí (${st.eternatusSlain})` : 'No'}</span></div>`
      + `<div class="set-row"><div class="grow"><b>Arceus derrotado</b></div><span class="gold">${st.arceusSlain ? `Sí (${st.arceusSlain})` : 'No'}</span></div>`
      + `<div class="set-row"><div class="grow"><b>Mayor tiempo resistido</b></div><span class="gold">${bestT}</span></div>`
      + `<div class="row wrap" style="gap:8px;margin-top:14px">
           <button class="btn gold small" id="set-open-auth">${G.Profile.guest ? 'Iniciar sesión / Registrarse' : 'Gestionar cuenta'}</button>
         </div>`;
    const authBtn = $('set-open-auth');
    if (authBtn) authBtn.onclick = () => { close(); if (G.AuthUI) G.AuthUI.open(); };
  }

  function wire(box) {
    box.querySelectorAll('.switch[data-k]').forEach(b => { b.onclick = () => { G.Settings.set(b.dataset.k, !G.Settings.get(b.dataset.k)); render(); }; });
    box.querySelectorAll('.chip[data-k]').forEach(b => {
      b.onclick = () => { const v = b.dataset.v; G.Settings.set(b.dataset.k, isNaN(+v) ? v : +v); render(); };
    });
    const full = $('set-full'); if (full) full.onclick = toggleFull;
    box.querySelectorAll('[data-lang]').forEach(b => { b.onclick = () => { if (b.dataset.lang !== G.I18n.lang) G.I18n.set(b.dataset.lang); }; });
    const lo = $('set-login'); if (lo) lo.onclick = () => { close(); leave(); };
    const out = $('set-logout'); if (out) out.onclick = () => { close(); leave(); };
    const del = $('set-delete');
    if (del) del.onclick = async () => {
      if (!confirm('Se borrarán tu cuenta y toda tu partida, para siempre. ¿Seguro?')) return;
      del.disabled = true;
      const r = await G.DB.deleteAccount();
      if (!r.ok) { $('set-msg').textContent = r.error; del.disabled = false; return; }
      close();
      G.UI.toast('Cuenta borrada');
      G.Audio.music(null);
      G.Flow.toLogin();
    };
  }

  /** Cerrar sesión (si estás en una partida, se abandona). */
  function leave() {
    if (G.DB.guest && !confirm('Eres invitado: se perderá todo el progreso. ¿Salir?')) return;
    if (G.Game.state !== 'ui') G.Game.quit && G.Game.quit();
    G.Audio.music(null);
    G.DB.logout().then(() => G.Flow.toLogin());
  }

  return { init, open, close, get isOpen() { return isOpen(); } };
})();
