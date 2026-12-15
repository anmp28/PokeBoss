/* ============ winter-ui.js — Interfaz del Asalto Invernal y Tienda Navideña ============
 * Hecho por: Ancor Montalvo Pena · Base técnica y diseños: JPTER78
 *
 * Incluye:
 *   - HUD táctico contrarreloj (reloj 3:00, combo, multiplicador x1.0–x3.0, regalos activos).
 *   - Modal de la Tienda Navideña con canje de Copos de Nieve.
 *   - Pantalla de resumen de partida y generador de tarjeta para compartir retos sociales.
 *   - Canje directo del código secreto festivo NAVIDAD2026.
 */
G.WinterUI = (() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  let initialized = false;
  let lastResultData = null;

  function init() {
    if (initialized) return;
    initialized = true;

    // Conectar botones del modal de resultados
    const copyBtn = $('winter-copy-btn');
    if (copyBtn) copyBtn.onclick = () => copyChallenge();

    const retryBtn = $('winter-retry-btn');
    if (retryBtn) retryBtn.onclick = () => {
      G.Audio.sfx('confirm');
      G.UI.hideAll();
      G.WinterRush.startRun();
    };

    const shopFromOverBtn = $('winter-to-shop-btn');
    if (shopFromOverBtn) shopFromOverBtn.onclick = () => {
      G.Audio.sfx('click');
      openShop();
    };

    const hubFromOverBtn = $('winter-to-hub-btn');
    if (hubFromOverBtn) hubFromOverBtn.onclick = () => {
      G.Audio.sfx('back');
      G.UI.hideAll();
      G.BossMenuUI.open();
    };

    // Conectar botones de la Tienda Navideña
    const shopClose = $('winter-shop-close');
    if (shopClose) shopClose.onclick = () => {
      G.Audio.sfx('back');
      G.UI.hideAll();
      G.BossMenuUI.open();
    };

    const shopRedeemForm = $('winter-shop-redeem-form');
    if (shopRedeemForm) {
      shopRedeemForm.onsubmit = async e => {
        e.preventDefault();
        const input = $('winter-shop-code-in');
        const msg = $('winter-shop-code-msg');
        const code = (input && input.value || '').trim();
        if (!code) return;
        if (msg) { msg.className = 'note'; msg.textContent = 'Canjeando código…'; }

        const res = await G.Profile.redeemCode(code);
        if (!res.ok) {
          if (msg) { msg.className = 'note err'; msg.textContent = res.error || 'Código inválido o ya canjeado.'; }
          G.Audio.sfx('hurt');
        } else {
          if (input) input.value = '';
          if (msg) {
            msg.className = 'note ok';
            msg.textContent = '¡Código canjeado con éxito! +100 Copos de Nieve, +1.500 monedas y 6 tickets recibidos.';
          }
          G.Audio.sfx('legend');
          renderShopState();
        }
      };
    }
  }

  // ---------------- HUD EN BATALLA ----------------

  function F(weight, size) {
    return `${weight} ${size}px Pixelify, monospace, sans-serif`;
  }

  function drawHUD(ctx, w, h, pl, wr) {
    ctx.save();
    ctx.textBaseline = 'alphabetic';
    G.Touch.clearButtons();
    const touch = G.Touch.active;
    const boss = wr.bossEntity;
    const bossDef = wr.currentBoss;

    // 1. Barra de Jefe (Centro Superior)
    if (boss && !boss.dead) {
      const hpFrac = G.U.clamp(boss.hp / boss.maxHp, 0, 1);
      const bw = Math.min(540, w - 160);
      const bx = (w - bw) / 2;
      const by = 26;

      ctx.fillStyle = 'rgba(9, 14, 31, 0.9)';
      ctx.fillRect(bx - 12, 8, bw + 24, 46);
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#7ae8ff';
      ctx.strokeRect(bx - 12, 8, bw + 24, 46);

      // Etiqueta de oleada
      ctx.font = F(800, 11);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#7ae8ff';
      ctx.fillText(`OLEADA ${wr.currentWave} · NAVIDAD`, bx, 22);

      // Nombre y título del jefe
      ctx.font = F(800, 14);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffffff';
      const titleStr = bossDef ? `${boss.name.toUpperCase()} · ${bossDef.title}` : boss.name.toUpperCase();
      ctx.fillText(titleStr, w / 2, 22);

      // Barra de vida con gradiente de hielo
      ctx.fillStyle = 'rgba(0, 0, 0, 0.8)';
      ctx.fillRect(bx, by + 2, bw, 16);
      const bGrad = ctx.createLinearGradient(bx, 0, bx + bw, 0);
      bGrad.addColorStop(0, '#2ea5ff');
      bGrad.addColorStop(0.5, '#7ae8ff');
      bGrad.addColorStop(1, '#ffd23f');
      ctx.fillStyle = bGrad;
      ctx.fillRect(bx, by + 2, bw * hpFrac, 16);

      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
      ctx.strokeRect(bx, by + 2, bw, 16);

      ctx.font = F(700, 10);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(`${Math.max(0, Math.ceil(boss.hp)).toLocaleString('es')} / ${Math.round(boss.maxHp).toLocaleString('es')} PV`, w / 2, by + 13);

      // Escudo de Hielo
      if (boss.shield > 0) {
        const shMax = Math.max(boss.shield, boss.maxHp * 0.3);
        const shFrac = G.U.clamp(boss.shield / shMax, 0, 1);
        ctx.fillStyle = 'rgba(8, 14, 28, 0.9)';
        ctx.fillRect(bx, by + 22, bw, 8);
        ctx.fillStyle = '#7ae8ff';
        ctx.fillRect(bx, by + 22, bw * shFrac, 8);
        ctx.strokeStyle = '#d4f6ff';
        ctx.lineWidth = 1;
        ctx.strokeRect(bx, by + 22, bw, 8);
        ctx.font = F(800, 9);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#bdf2ff';
        ctx.fillText(`ESCUDO DE HIELO · ${Math.ceil(boss.shield).toLocaleString('es')}`, w / 2, by + 40);
      }
    }

    // 2. Reloj Contrarreloj (3 Minutos) + Botón Pausa (Superior Derecha)
    {
      const px = w - 48, py = 10, ps = 34;
      const isUrgent = wr.timeLeft <= 30;

      ctx.fillStyle = 'rgba(9, 14, 31, 0.9)';
      ctx.fillRect(px - 90, py, 82, ps);
      ctx.strokeStyle = isUrgent ? '#ff3e55' : '#7ae8ff';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(px - 90, py, 82, ps);

      ctx.font = F(800, 14);
      ctx.textAlign = 'center';
      ctx.fillStyle = isUrgent && Math.sin(performance.now() / 120) > 0 ? '#ff5f6d' : '#ffd23f';
      ctx.fillText(G.U.mmss(wr.timeLeft), px - 49, py + 22);

      // Botón pausa
      ctx.fillStyle = 'rgba(9, 14, 31, 0.9)';
      ctx.fillRect(px, py, ps, ps);
      ctx.strokeStyle = '#ffd23f';
      ctx.strokeRect(px, py, ps, ps);
      ctx.fillStyle = '#ffd23f';
      ctx.fillRect(px + 11, py + 9, 4, 16);
      ctx.fillRect(px + 19, py + 9, 4, 16);
      G.Touch.addButton(px, py, ps, ps, () => G.Game.togglePause(), 8);
    }

    // 3. Medidor de Combo y Puntuación (Superior Izquierda)
    {
      const cx = 14, cy = 10;
      const cw = 200, ch = 52;
      const mult = wr.multiplier;
      const isHigh = mult >= 2.0;

      ctx.fillStyle = 'rgba(9, 14, 31, 0.9)';
      ctx.fillRect(cx, cy, cw, ch);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = isHigh ? '#ffd23f' : '#7ae8ff';
      ctx.strokeRect(cx, cy, cw, ch);

      // Combo count + multiplier badge
      ctx.font = F(800, 13);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(`COMBO: ${wr.combo}`, cx + 8, cy + 18);

      ctx.font = F(800, 11);
      ctx.textAlign = 'right';
      ctx.fillStyle = mult >= 3.0 ? '#ff4d64' : mult >= 2.0 ? '#ffd23f' : mult >= 1.5 ? '#7ae8ff' : '#9fb1c9';
      ctx.fillText(`×${mult.toFixed(1)} PUNTOS`, cx + cw - 8, cy + 18);

      // Puntos totales
      ctx.font = F(700, 12);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#ffd23f';
      ctx.fillText(`${wr.score.toLocaleString('es')} PTS`, cx + 8, cy + 34);

      // Copos en partida
      ctx.textAlign = 'right';
      ctx.fillStyle = '#bdf2ff';
      ctx.fillText(`❄️ +${wr.earnedCopos}`, cx + cw - 8, cy + 34);

      // Barra de tiempo de combo
      const barW = cw - 16;
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(cx + 8, cy + 42, barW, 4);
      if (wr.combo > 0) {
        ctx.fillStyle = isHigh ? '#ffd23f' : '#7ae8ff';
        ctx.fillRect(cx + 8, cy + 42, barW * Math.min(1, Math.max(0, (wr.comboTimer || 0) / 3.6)), 4);
      }
    }

    // 4. Regalo / Buff Activo
    if (wr.activeBuff) {
      const b = wr.activeBuff;
      const bx = w / 2 - 130, by = 60, bw = 260, bh = 24;
      ctx.fillStyle = 'rgba(9, 14, 31, 0.92)';
      ctx.fillRect(bx, by, bw, bh);
      ctx.strokeStyle = b.color || '#ffd23f';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(bx, by, bw, bh);

      ctx.font = F(800, 10);
      ctx.textAlign = 'center';
      ctx.fillStyle = b.color || '#ffd23f';
      ctx.fillText(`🎁 ${b.name.toUpperCase()} · ${b.timeLeft.toFixed(1)}s`, w / 2, by + 16);
    }

    // 5. Estado del Jugador (Inferior Izquierda)
    {
      const px = 14, py = h - 82;
      const pw = 212, ph = 68;
      ctx.fillStyle = 'rgba(9, 14, 31, 0.9)';
      ctx.fillRect(px, py, pw, ph);
      ctx.lineWidth = 2;
      ctx.strokeStyle = pl.invuln > 0 ? '#7fe0ff' : 'rgba(244, 248, 255, 0.45)';
      ctx.strokeRect(px, py, pw, ph);

      ctx.font = F(800, 13);
      ctx.textAlign = 'left';
      ctx.fillStyle = pl.isXmas ? '#ffd23f' : '#ffffff';
      ctx.fillText(pl.mon.name.toUpperCase() + (pl.isXmas ? ' ★SANTA' : ''), px + 10, py + 18);

      ctx.font = F(800, 11);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#ffd23f';
      ctx.fillText(`Nv. ${pl.level}`, px + pw - 10, py + 18);

      // Barra de vida
      const hpF = G.U.clamp(pl.hp / pl.maxHp, 0, 1);
      ctx.fillStyle = 'rgba(0,0,0,0.75)';
      ctx.fillRect(px + 10, py + 24, pw - 20, 14);
      ctx.fillStyle = hpF > 0.35 ? '#5fe08a' : '#ff3e55';
      ctx.fillRect(px + 10, py + 24, (pw - 20) * hpF, 14);
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 1;
      ctx.strokeRect(px + 10, py + 24, pw - 20, 14);
      ctx.font = F(700, 10);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(`${Math.ceil(pl.hp)} / ${Math.round(pl.maxHp)} PV`, px + pw / 2, py + 34);

      // Barra de esquiva
      const dashReady = pl.dashCd <= 0;
      const dashF = dashReady ? 1 : G.U.clamp(1 - pl.dashCd / 2.2, 0, 1);
      ctx.fillStyle = 'rgba(0,0,0,0.75)';
      ctx.fillRect(px + 10, py + 44, pw - 20, 14);
      ctx.fillStyle = dashReady ? '#7ae8ff' : '#2b4766';
      ctx.fillRect(px + 10, py + 44, (pw - 20) * dashF, 14);
      ctx.font = F(800, 9);
      ctx.textAlign = 'center';
      ctx.fillStyle = dashReady ? '#ffffff' : '#9fb1c9';
      ctx.fillText(dashReady ? (touch ? 'ESQUIVA LISTA' : '[ESPACIO] ESQUIVA LISTA') : `ESQUIVA ${pl.dashCd.toFixed(1)}s`, px + pw / 2, py + 54);
    }

    // 6. Barra de Movimientos (Inferior Centro)
    {
      const S = 50, GAP = 8;
      const n = Math.max(1, pl.moves.length);
      const totalW = n * S + (n - 1) * GAP;
      const sx = (w - totalW) / 2;
      const sy = h - S - 16;

      for (let i = 0; i < n; i++) {
        const m = pl.moves[i];
        const on = i === pl.active;
        const x = sx + i * (S + GAP);
        const y = on ? sy - 5 : sy;
        if (m) G.Touch.addButton(x, y, S, S, () => { if (G.Game.state === 'playing' && pl.active !== i) { pl.setActive(i); G.Audio.sfx('click'); } }, 4);
        const col = m ? G.U.TYPE_COLOR[m.type] : '#4a5468';

        ctx.fillStyle = on ? 'rgba(20, 24, 42, 0.96)' : 'rgba(10, 12, 22, 0.85)';
        ctx.fillRect(x, y, S, S);
        ctx.lineWidth = on ? 2.5 : 1.5;
        ctx.strokeStyle = on ? col : 'rgba(140, 170, 210, 0.3)';
        ctx.strokeRect(x, y, S, S);

        if (!m) continue;
        const cdFrac = m.kind === 'orbit' ? 0 : G.U.clamp(m.t / (m.cd * pl.cdMul), 0, 1);
        if (cdFrac > 0 && cdFrac < 1) {
          ctx.fillStyle = 'rgba(0,0,0,0.6)';
          ctx.fillRect(x, y, S, S * (1 - cdFrac));
        }

        if (G.Icons) G.Icons.draw(ctx, 'move:' + m.id, x + 8, y + 8, 34);
      }
    }

    ctx.restore();
  }

  // ---------------- RESULTADOS & COMPARTIR RETO ----------------

  function showResults(data) {
    init();
    lastResultData = data;
    G.UI.hideAll();
    G.UI.chrome(false);

    const scr = $('scr-winter-over');
    if (!scr) return;
    scr.classList.remove('hidden');

    const rankEl = $('winter-over-rank');
    if (rankEl) {
      const rank = String(data.rank || 'C');
      rankEl.textContent = `RANGO ${rank}`;
      rankEl.className = `winter-rank-stamp rank-${rank.toLowerCase()}`;
    }

    const titleEl = $('winter-over-title');
    if (titleEl) {
      titleEl.textContent = data.survived ? '¡TIEMPO AGOTADO · RETO SUPERADO!' : '¡HAS CAÍDO EN COMBATE!';
    }

    const statsEl = $('winter-over-stats');
    if (statsEl) {
      statsEl.innerHTML = `
        <div class="stats-row"><span>Puntuación Total</span><strong class="gold">${data.score.toLocaleString('es')} PTS</strong></div>
        <div class="stats-row"><span>Jefes Derrotados</span><strong>${data.bossesDefeated} ${data.bossesDefeated === 1 ? 'jefe' : 'jefes'}</strong></div>
        <div class="stats-row"><span>Mejor Combo</span><strong style="color:#7ae8ff">×${data.bestCombo} golpes</strong></div>
        <div class="stats-row"><span>Copos de Nieve Ganados</span><strong style="color:#bdf2ff">+${data.earnedCopos} ❄️</strong></div>
        <div class="stats-row"><span>Tiempo Resistido</span><strong>${G.U.mmss(data.timeSpent)}</strong></div>
      `;
    }

    const coposBalEl = $('winter-over-copos-bal');
    if (coposBalEl && G.Profile.save) {
      coposBalEl.textContent = (G.Profile.save.snowflakes || 0).toLocaleString('es');
    }
  }

  function copyChallenge() {
    if (!lastResultData) return;
    const d = lastResultData;
    const url = 'https://anmp28.github.io/PokeBoss/';
    const text = `❄️ ¡He completado el Asalto Invernal en PokéBoss! ❄️\n` +
      `🏆 Puntuación: ${d.score.toLocaleString('es')} PTS | Rango: ${d.rank} ⭐\n` +
      `⚔️ Jefes derrotados: ${d.bossesDefeated} | Mejor Combo: ${d.bestCombo}\n` +
      `🎁 ¡Desafía mi récord de Navidad y consigue Copos de Nieve!\n` +
      `👉 Juega gratis en: ${url}`;

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => {
        G.UI.toast('¡Reto copiado al portapapeles! Pégalo en Discord o redes.', 3500);
      }).catch(() => {
        G.UI.toast('Copia este texto: ' + text.slice(0, 60) + '…', 3500);
      });
    } else {
      G.UI.toast('¡Reto copiado! Comparte tu récord con tus amigos.', 3000);
    }
  }

  // ---------------- TIENDA NAVIDEÑA ----------------

  function openShop() {
    init();
    G.UI.hideAll();
    G.UI.chrome(false);
    const scr = $('scr-winter-shop');
    if (scr) scr.classList.remove('hidden');
    renderShopState();
  }

  function renderShopState() {
    const s = (G.Profile && G.Profile.save) || {};
    const snowflakes = s.snowflakes || 0;

    const balEl = $('winter-shop-copos');
    if (balEl) balEl.textContent = snowflakes.toLocaleString('es');

    const grid = $('winter-shop-grid');
    if (!grid) return;
    grid.innerHTML = '';

    const hasSantaPikachu = !!(s.variants && s.variants['25_xmas']);
    const isPikachuPartner = s.partner === 25;
    const hasWinterTitle = !!(s.titles && s.titles.includes('Cazador Invernal'));
    const isTitleEquipped = (s.profile && s.profile.title) === 'Cazador Invernal';

    // 1. Pikachu Navideño (Skin Exclusiva)
    {
      const card = document.createElement('div');
      card.className = 'winter-shop-card' + (hasSantaPikachu ? ' owned' : '');
      card.innerHTML = `
        <div class="winter-card-preview">
          <canvas id="shop-canvas-pika" width="68" height="64"></canvas>
          <span class="winter-tag">VARIANTE FESTIVA</span>
        </div>
        <div class="winter-card-body">
          <strong>Pikachu Navideño ★</strong>
          <p>Gorro de Santa Claus en combate y perfil. Bono de +15% de ataque y +12% de PV.</p>
          <div class="winter-card-cost"><span>Coste:</span> <b>250 ❄️</b></div>
          <button type="button" class="btn small gold winter-btn-buy" id="btn-buy-pika">
            ${hasSantaPikachu ? (isPikachuPartner ? 'Equipado' : 'Equipar Compañero') : 'Canjear (250 ❄️)'}
          </button>
        </div>
      `;
      grid.appendChild(card);
      const cv = card.querySelector('#shop-canvas-pika');
      if (cv && G.UI) G.UI.sprite(cv, 25, { scale: 1.8, lively: true, xmas: true });

      const btn = card.querySelector('#btn-buy-pika');
      if (btn) {
        btn.onclick = () => {
          if (!hasSantaPikachu) {
            if (snowflakes < 250) {
              G.UI.toast('Necesitas 250 Copos de Nieve.', 2500);
              G.Audio.sfx('hurt');
              return;
            }
            G.Profile.spendSnowflakes(250);
            G.Profile.unlockVariant('25_xmas');
            G.Profile.setPartner(25, !!(s.shiny && s.shiny[25]));
            G.Audio.sfx('legend');
            G.UI.toast('¡Desbloqueado Pikachu Navideño! Equipado como tu compañero.', 3500);
          } else {
            G.Profile.setPartner(25, !!(s.shiny && s.shiny[25]));
            G.Audio.sfx('select');
            G.UI.toast('¡Pikachu Navideño equipado como compañero principal!', 2500);
          }
          renderShopState();
        };
      }
    }

    // 2. Emblema y Título "Cazador Invernal"
    {
      const card = document.createElement('div');
      card.className = 'winter-shop-card' + (hasWinterTitle ? ' owned' : '');
      card.innerHTML = `
        <div class="winter-card-preview">
          <div class="winter-title-ico">❄️⚔️</div>
          <span class="winter-tag">TÍTULO EXCLUSIVO</span>
        </div>
        <div class="winter-card-body">
          <strong>Título "Cazador Invernal"</strong>
          <p>Emblema y distintivo permanente para tu perfil de jugador y clasificación global.</p>
          <div class="winter-card-cost"><span>Coste:</span> <b>150 ❄️</b></div>
          <button type="button" class="btn small gold winter-btn-buy" id="btn-buy-title">
            ${hasWinterTitle ? (isTitleEquipped ? 'Equipado' : 'Equipar Título') : 'Canjear (150 ❄️)'}
          </button>
        </div>
      `;
      grid.appendChild(card);

      const btn = card.querySelector('#btn-buy-title');
      if (btn) {
        btn.onclick = () => {
          if (!hasWinterTitle) {
            if (snowflakes < 150) {
              G.UI.toast('Necesitas 150 Copos de Nieve.', 2500);
              G.Audio.sfx('hurt');
              return;
            }
            G.Profile.spendSnowflakes(150);
            G.Profile.unlockTitle('Cazador Invernal');
            G.Audio.sfx('legend');
            G.UI.toast('¡Título "Cazador Invernal" desbloqueado y equipado!', 3500);
          } else {
            G.Profile.setTitle('Cazador Invernal');
            G.Audio.sfx('select');
            G.UI.toast('¡Título "Cazador Invernal" equipado!', 2500);
          }
          renderShopState();
        };
      }
    }

    // 3. Ticket de Invocación Gacha ×1
    {
      const card = document.createElement('div');
      card.className = 'winter-shop-card';
      card.innerHTML = `
        <div class="winter-card-preview">
          <div class="winter-title-ico">🎟️</div>
          <span class="winter-tag">GACHA NORMAL</span>
        </div>
        <div class="winter-card-body">
          <strong>Ticket de Invocación ×1</strong>
          <p>Tirada individual para invocar Pokémon y conseguir estrellas y shinies en el gacha.</p>
          <div class="winter-card-cost"><span>Coste:</span> <b>50 ❄️</b></div>
          <button type="button" class="btn small gold winter-btn-buy" id="btn-buy-t1">
            Canjear (50 ❄️)
          </button>
        </div>
      `;
      grid.appendChild(card);

      const btn = card.querySelector('#btn-buy-t1');
      if (btn) {
        btn.onclick = () => {
          if (snowflakes < 50 || !G.Profile.buyWinterTicket('t1', 50)) {
            G.UI.toast('Necesitas 50 Copos de Nieve.', 2500);
            G.Audio.sfx('hurt');
            return;
          }
          G.Audio.sfx('confirm');
          G.UI.toast('¡Canjeado +1 Ticket de Invocación!', 2500);
          renderShopState();
        };
      }
    }

    // 4. Boleto de Invocación Gacha ×10
    {
      const card = document.createElement('div');
      card.className = 'winter-shop-card';
      card.innerHTML = `
        <div class="winter-card-preview">
          <div class="winter-title-ico">✨🎟️</div>
          <span class="winter-tag">GACHA X10</span>
        </div>
        <div class="winter-card-body">
          <strong>Boleto Dorado ×10</strong>
          <p>Tirada múltiple de 10 invocaciones con probabilidad incrementada de legendarios y épicos.</p>
          <div class="winter-card-cost"><span>Coste:</span> <b>400 ❄️</b></div>
          <button type="button" class="btn small gold winter-btn-buy" id="btn-buy-t10">
            Canjear (400 ❄️)
          </button>
        </div>
      `;
      grid.appendChild(card);

      const btn = card.querySelector('#btn-buy-t10');
      if (btn) {
        btn.onclick = () => {
          if (snowflakes < 400 || !G.Profile.buyWinterTicket('t10', 400)) {
            G.UI.toast('Necesitas 400 Copos de Nieve.', 2500);
            G.Audio.sfx('hurt');
            return;
          }
          G.Audio.sfx('legend');
          G.UI.toast('¡Canjeado +1 Boleto Dorado ×10!', 3000);
          renderShopState();
        };
      }
    }
  }

  return {
    init,
    drawHUD,
    showResults,
    openShop,
    copyChallenge
  };
})();
