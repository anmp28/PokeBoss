/* ============ hud.js — interfaz dentro del canvas ============
 * Se dibuja en coordenadas de PANTALLA (sin la transformación de cámara).
 */
G.HUD = (() => {
  const F = (w, s) => `${w} ${s}px Pixelify,"Segoe UI",system-ui,sans-serif`;

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function bar(ctx, x, y, w, h, frac, col, bg = 'rgba(0,0,0,.55)') {
    roundRect(ctx, x, y, w, h, h / 2); ctx.fillStyle = bg; ctx.fill();
    if (frac > 0) {
      ctx.save();
      roundRect(ctx, x, y, w, h, h / 2); ctx.clip();
      ctx.fillStyle = col;
      ctx.fillRect(x, y, w * G.U.clamp(frac, 0, 1), h);
      ctx.restore();
    }
  }

  let bossTrailFrac = 1;

  function draw(ctx, w, h, pl, st) {
    if (G.WinterRush && G.WinterRush.active && G.WinterUI) {
      G.WinterUI.drawHUD(ctx, w, h, pl, G.WinterRush);
      return;
    }
    if (G.BossRush && G.BossRush.active) {
      drawBossHUD(ctx, w, h, pl, st);
      return;
    }
    ctx.save();
    ctx.textBaseline = 'alphabetic';
    G.Touch.clearButtons();
    const touch = G.Touch.active;

    // ---------- barra de experiencia (borde superior) ----------
    const xpF = pl.xp / pl.xpNext;
    ctx.fillStyle = 'rgba(0,0,0,.5)';
    ctx.fillRect(0, 0, w, 7);
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, '#4fd1ff'); g.addColorStop(1, '#a98bff');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w * G.U.clamp(xpF, 0, 1), 7);

    // ---------- vida + nivel ----------
    const px = 16, py = 20;
    ctx.font = F(800, 13);
    ctx.fillStyle = '#eaf2ff';
    ctx.textAlign = 'left';
    ctx.fillText(pl.mon.name, px, py + 10);

    ctx.font = F(700, 11);
    ctx.fillStyle = '#ffcb3d';
    ctx.fillText('Nv. ' + pl.level, px, py + 26);

    bar(ctx, px + 48, py + 17, 168, 11, pl.hp / pl.maxHp, '#ff5f6d');
    ctx.font = F(700, 10);
    ctx.fillStyle = 'rgba(255,255,255,.95)';
    ctx.textAlign = 'center';
    ctx.fillText(Math.ceil(pl.hp) + ' / ' + Math.round(pl.maxHp), px + 48 + 84, py + 26);

    // buffs activos
    const COL = { atk: '#ff6b4d', spd: '#7fe0ff', def: '#b0b8c8', regen: '#5fe08a' };
    const LBL = { atk: 'ATK', spd: 'VEL', def: 'DEF', regen: 'REG' };
    let bx = px;
    ctx.textAlign = 'left';
    for (const k in pl.buffs) {
      const b = pl.buffs[k];
      if (b.n <= 0) continue;
      ctx.font = F(800, 9);
      const txt = LBL[k] + ' ×' + b.n;
      const tw = ctx.measureText(txt).width + 12;
      roundRect(ctx, bx, py + 34, tw, 15, 7);
      ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fill();
      ctx.fillStyle = COL[k];
      ctx.fillText(txt, bx + 6, py + 45);
      bx += tw + 5;
    }

    // ---------- reloj / bioma / kills ----------
    ctx.textAlign = 'center';
    ctx.font = F(800, 26);
    ctx.fillStyle = 'rgba(255,255,255,.95)';
    ctx.fillText(G.U.mmss(st.time), w / 2, 42);
    ctx.font = F(600, 10);
    ctx.fillStyle = '#8fa3c4';
    ctx.fillText(G.World.biomeName().toUpperCase() + '  ·  ' + pl.kills + ' DERROTADOS  ·  ' + pl.coins + ' MONEDAS', w / 2, 58);

    // ---------- clima (arriba a la derecha) ----------
    const wx = G.Weather.current;
    if (wx) {
      ctx.font = F(800, 11);
      ctx.textAlign = 'left';
      const txt = wx.name.toUpperCase() + ' · ' + Math.ceil(wx.left) + 's';
      const tw = ctx.measureText(txt).width + 40;
      const x0 = w - tw - 16 - (touch ? 56 : 0), y0 = 14;
      roundRect(ctx, x0, y0, tw, 26, 9);
      ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fill();
      G.Icons.draw(ctx, wx.icon, x0 + 6, y0 + 3, 20);
      ctx.fillStyle = wx.color;
      ctx.fillText(txt, x0 + 32, y0 + 17);
    }

    // ---------- barra del jefe ----------
    const boss = G.EnemyMgr.all().find(e => e.boss && !e.dead);
    if (boss) {
      const bw = Math.min(420, w - 80);
      bar(ctx, (w - bw) / 2, 70, bw, 12, boss.hp / boss.maxHp, '#ffcb3d');
      ctx.font = F(800, 10);
      ctx.fillStyle = '#20160a';
      ctx.fillText(boss.name.toUpperCase(), w / 2, 80);
    }

    // ---------- aviso ----------
    // ---------- shinies fuera de pantalla: destello en el borde ----------
    const cam = G.Camera, pulse = 0.6 + Math.sin(performance.now() / 160) * 0.4;
    for (const e of G.EnemyMgr.shinies()) {
      const sx = (e.x - cam.left()) * cam.scale, sy = (e.y - cam.top()) * cam.scale;
      if (sx > 0 && sx < w && sy > 0 && sy < h) continue;
      const M = 34;
      const ex = G.U.clamp(sx, M, w - M), ey = G.U.clamp(sy, M + 60, h - M - 70);
      const a = Math.atan2(sy - ey, sx - ex);
      ctx.save();
      ctx.globalAlpha = pulse;
      ctx.translate(ex, ey);
      ctx.fillStyle = '#9ae6ff';
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 24, Math.sin(a) * 24);
      ctx.lineTo(Math.cos(a + 2.5) * 12, Math.sin(a + 2.5) * 12);
      ctx.lineTo(Math.cos(a - 2.5) * 12, Math.sin(a - 2.5) * 12);
      ctx.fill();
      ctx.globalAlpha = 1;
      G.Icons.draw(ctx, 'shiny', -12, -12, 24);
      ctx.restore();
    }

    // Poder de altar activo.
    if (pl.power) {
      const pw = pl.power, txt = pw.def.name.toUpperCase() + ' ' + Math.ceil(pw.t) + 's';
      ctx.font = F(800, 9);
      ctx.textAlign = 'left';
      const tw = ctx.measureText(txt).width + 12;
      roundRect(ctx, bx, py + 34, tw, 15, 7);
      ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fill();
      ctx.fillStyle = pw.def.color;
      ctx.fillText(txt, bx + 6, py + 45);
      bx += tw + 5;
    }

    if (G.Coop.active) drawCoop(ctx, w, h, pl, px, py + (bx > px ? 56 : 40));

    // Grieta: flecha grande que late en el borde si no se ve, y si se ve, una
    // flecha que bota encima; en la arena, cuenta atrás.
    const rift = G.Rift.rift;
    if (rift) {
      const sx = (rift.x - cam.left()) * cam.scale, sy = (rift.y - 40 - cam.top()) * cam.scale;
      const now = performance.now() / 1000, beat = 0.5 + Math.sin(now * 7) * 0.5;
      const label = 'GRIETA · ' + Math.round(G.U.dist(pl.x, pl.y, rift.x, rift.y) / 32) + ' m · ' + Math.ceil(rift.ttl) + ' s';
      const off = sx < 0 || sx > w || sy < 0 || sy > h;
      ctx.save();
      if (off) {
        const M = 52, ex = G.U.clamp(sx, M, w - M), ey = G.U.clamp(sy, M + 70, h - M - 80);
        const a = Math.atan2(sy - ey, sx - ex), ca = Math.cos(a), sa = Math.sin(a);
        ctx.translate(ex, ey);
        // Halo que late.
        ctx.globalAlpha = 0.18 + beat * 0.22;
        ctx.fillStyle = '#b48aff';
        ctx.beginPath(); ctx.arc(0, 0, 30 + beat * 8, 0, 6.2832); ctx.fill();
        ctx.globalAlpha = 1;
        const tri = (k) => {
          ctx.beginPath();
          ctx.moveTo(ca * 40 * k, sa * 40 * k);
          ctx.lineTo(Math.cos(a + 2.45) * 20 * k, Math.sin(a + 2.45) * 20 * k);
          ctx.lineTo(Math.cos(a - 2.45) * 20 * k, Math.sin(a - 2.45) * 20 * k);
          ctx.closePath();
        };
        tri(1.12); ctx.fillStyle = '#1a0b33'; ctx.fill();
        tri(1); ctx.fillStyle = beat > 0.5 ? '#e2d0ff' : '#a06bff'; ctx.fill();
        ctx.font = F(800, 12);
        ctx.textAlign = ca > 0.3 ? 'right' : ca < -0.3 ? 'left' : 'center';
        const lx = -ca * 34, ly = -sa * 30 + 4;
        ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,.85)';
        ctx.strokeText(label, lx, ly);
        ctx.fillStyle = '#e2d0ff';
        ctx.fillText(label, lx, ly);
      } else {
        // Encima de la grieta: flecha hacia abajo que bota.
        const by = sy - 46 - Math.abs(Math.sin(now * 4)) * 10;
        ctx.translate(sx, by);
        ctx.beginPath(); ctx.moveTo(-15, -12); ctx.lineTo(15, -12); ctx.lineTo(0, 8); ctx.closePath();
        ctx.lineWidth = 4; ctx.strokeStyle = '#1a0b33'; ctx.stroke();
        ctx.fillStyle = beat > 0.5 ? '#e2d0ff' : '#a06bff'; ctx.fill();
        ctx.font = F(800, 11); ctx.textAlign = 'center';
        ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,.85)';
        const l2 = 'GRIETA · ' + Math.ceil(rift.ttl) + ' s';
        ctx.strokeText(l2, 0, -18); ctx.fillStyle = '#e2d0ff'; ctx.fillText(l2, 0, -18);
      }
      ctx.restore();
    }
    if (G.Rift.inArena) {
      ctx.textAlign = 'center';
      ctx.font = F(800, 12);
      ctx.fillStyle = '#d9c2ff';
      ctx.fillText('GRIETA · ' + G.U.mmss(G.Rift.timeLeft), w / 2, boss ? 98 : 76);
    }

    // Eventos: cuenta atrás, flecha al Pokémon perdido / a la marca y a los duendes.
    G.Events.drawHud(ctx, w, h, pl, F);

    // Aviso propio al abrirse una grieta (no lo tapan los otros avisos).
    if (rift && rift.t < 4.5) {
      const a = Math.min(1, rift.t * 4, (4.5 - rift.t) * 2), pop = 1 + Math.max(0, 0.25 - rift.t) * 1.6;
      const y0 = h * 0.2;
      ctx.save();
      ctx.globalAlpha = a;
      ctx.translate(w / 2, y0); ctx.scale(pop, pop);
      ctx.font = F(800, 20);
      const t1 = '¡SE HA ABIERTO UNA GRIETA!', t2 = 'Sigue la flecha morada: dentro te espera un legendario';
      const bw = Math.min(w - 24, Math.max(ctx.measureText(t1).width, (ctx.font = F(700, 11), ctx.measureText(t2).width)) + 36);
      roundRect(ctx, -bw / 2, -26, bw, 52, 10);
      ctx.fillStyle = 'rgba(26,11,51,.88)'; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = '#b48aff'; ctx.stroke();
      ctx.textAlign = 'center';
      ctx.font = F(800, 20); ctx.fillStyle = '#e2d0ff'; ctx.fillText(t1, 0, -2);
      ctx.font = F(700, 11); ctx.fillStyle = '#c9b0ff'; ctx.fillText(t2, 0, 16);
      ctx.restore();
    }

    const ban = G.Spawner.banner();
    if (ban) {
      const a = Math.min(1, ban.t * 1.6);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.font = F(800, 22);
      ctx.fillStyle = '#ffcb3d';
      ctx.strokeStyle = 'rgba(0,0,0,.7)'; ctx.lineWidth = 4;
      ctx.strokeText(ban.text, w / 2, h * 0.3);
      ctx.fillText(ban.text, w / 2, h * 0.3);
      ctx.restore();
    }

    // ---------- ranura de movimientos ----------
    const S = 54, GAP = 9;
    const n = Math.max(1, pl.moves.length);
    const totalW = n * S + (n - 1) * GAP;
    let sx = (w - totalW) / 2;
    const sy = h - S - 18;

    for (let i = 0; i < n; i++) {
      const m = pl.moves[i];
      const on = i === pl.active;
      const x = sx + i * (S + GAP);
      const y = on ? sy - 6 : sy;
      // Tocar (o hacer clic en) un icono activa ese movimiento.
      if (m) G.Touch.addButton(x, y, S, S, () => { if (G.Game.state === 'playing' && pl.active !== i) { pl.setActive(i); G.Audio.sfx('click'); } }, GAP / 2);
      const col = m ? G.U.TYPE_COLOR[m.type] : '#4a5468';

      // fondo
      roundRect(ctx, x, y, S, S, 12);
      ctx.fillStyle = on ? 'rgba(20,30,50,.95)' : 'rgba(10,16,28,.8)';
      ctx.fill();
      ctx.lineWidth = on ? 2.5 : m && m.evolved ? 2 : 1.2;
      // Evolucionado: borde dorado.
      ctx.strokeStyle = m && m.evolved ? '#ffd23f' : on ? col : 'rgba(140,170,210,.22)';
      ctx.stroke();

      if (!m) continue;

      // recarga: se vacía de abajo a arriba
      const cdFrac = m.kind === 'orbit' ? 0 : G.U.clamp(m.t / (m.cd * pl.cdMul), 0, 1);
      if (cdFrac > 0) {
        ctx.save();
        roundRect(ctx, x, y, S, S, 12); ctx.clip();
        ctx.fillStyle = 'rgba(0,0,0,.6)';
        ctx.fillRect(x, y, S, S * cdFrac);
        ctx.restore();
      }

      // emblema del tipo + insignia de la familia
      G.Icons.draw(ctx, 'move:' + m.id, x + (S - 32) / 2, y + (S - 32) / 2 - 2, 32);

      // tecla
      ctx.font = F(800, 9);
      ctx.fillStyle = on ? col : 'rgba(180,200,230,.6)';
      ctx.textAlign = 'left';
      ctx.fillText(String(i + 1), x + 6, y + 13);

      // nivel del movimiento (puntitos)
      const dots = m.def.maxLvl;
      const dw = 4, dgap = 2;
      const tw = dots * dw + (dots - 1) * dgap;
      for (let d = 0; d < dots; d++) {
        ctx.fillStyle = d < m.lvl ? col : 'rgba(255,255,255,.18)';
        ctx.fillRect(x + (S - tw) / 2 + d * (dw + dgap), y + S - 9, dw, 3);
      }

      // nombre debajo del activo
      if (on) {
        ctx.font = F(700, 10);
        ctx.textAlign = 'center';
        ctx.fillStyle = col;
        ctx.fillText(m.name, x + S / 2, y - 7);
      }
    }

    // ---------- objeto equipado (a la izquierda de los movimientos) ----------
    {
      const ix = sx - S - 18, iy = sy;
      roundRect(ctx, ix, iy, S, S, 12);
      ctx.fillStyle = pl.item ? 'rgba(40,30,10,.9)' : 'rgba(10,16,28,.55)';
      ctx.fill();
      ctx.lineWidth = pl.item ? 2 : 1;
      ctx.strokeStyle = pl.item ? '#ffd23f' : 'rgba(140,170,210,.18)';
      ctx.stroke();
      if (pl.item) {
        G.Icons.draw(ctx, pl.item, ix + (S - 36) / 2, iy + (S - 36) / 2, 36);
        ctx.font = F(700, 9);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffd23f';
        ctx.fillText(G.Items.BY[pl.item].name, ix + S / 2, iy - 6);
      }
    }

    // ---------- botón de pausa (táctil) ----------
    if (touch) {
      const bx = w - 52, by = 12, bs = 40;
      roundRect(ctx, bx, by, bs, bs, 10);
      ctx.fillStyle = 'rgba(10,16,28,.7)'; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(244,248,255,.8)'; ctx.stroke();
      ctx.fillStyle = '#f4f8ff';
      ctx.fillRect(bx + 13, by + 11, 5, 18); ctx.fillRect(bx + 22, by + 11, 5, 18);
      G.Touch.addButton(bx, by, bs, bs, () => G.Game.togglePause(), 8);
    }

    // pista de controles
    if (st.time < 14) {
      ctx.font = F(600, 10);
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(180,200,230,.55)';
      ctx.fillText(touch ? 'Arrastra el dedo para moverte  ·  toca un ataque para cambiarlo'
                         : 'WASD moverse  ·  1-4 / Q / E o clic en un ataque para cambiarlo  ·  Esc pausa', w / 2, h - 4);
    }

    ctx.restore();
  }

  // ---------------- cooperativo ----------------

  /**
   * - Vida de cada compañero debajo de la tuya.
   * - Flecha en el borde de la pantalla hacia los que no se ven, con su nombre
   *   y a cuántos metros están (roja y parpadeando si está caído).
   * - Si has caído tú: aviso y barra de "te están levantando".
   */
  function drawCoop(ctx, w, h, pl, px, top) {
    const cam = G.Camera;
    const t = performance.now() / 1000;
    let y = top;
    ctx.textAlign = 'left';
    for (const m of G.Coop.mates) {
      if (!m.connected) continue;
      const o = m.pl;
      ctx.font = F(800, 10);
      ctx.fillStyle = m.color;
      ctx.fillText(m.name, px, y + 9);
      const lx = px + 78;
      bar(ctx, lx, y + 1, 110, 8, o.dead ? 0 : o.hp / o.maxHp, o.dead ? '#ff5f6d' : '#5fe08a');
      if (o.dead) {
        ctx.font = F(800, 9);
        ctx.fillStyle = Math.sin(t * 8) > 0 ? '#ff8a96' : '#ffd0d5';
        ctx.fillText('CAÍDO', lx + 116, y + 9);
      }
      y += 15;
    }

    // Flechas hacia los compañeros fuera de la vista.
    for (const m of G.Coop.mates) {
      if (!m.connected) continue;
      const o = m.pl;
      const sx = (o.x - cam.left()) * cam.scale, sy = (o.y - o.bodyH * 0.5 - cam.top()) * cam.scale;
      if (sx > 0 && sx < w && sy > 0 && sy < h) continue;
      const M = 42;
      const ex = G.U.clamp(sx, M, w - M), ey = G.U.clamp(sy, M + 70, h - M - 80);
      const a = Math.atan2(sy - ey, sx - ex);
      const metres = Math.round(G.U.dist(pl.x, pl.y, o.x, o.y) / 32);
      const col = o.dead ? (Math.sin(t * 8) > 0 ? '#ff5f6d' : '#ffd0d5') : m.color;
      ctx.save();
      ctx.translate(ex, ey);
      // Flecha
      ctx.fillStyle = 'rgba(0,0,0,.55)';
      ctx.beginPath(); ctx.arc(0, 0, 17, 0, 6.2832); ctx.fill();
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 28, Math.sin(a) * 28);
      ctx.lineTo(Math.cos(a + 2.4) * 14, Math.sin(a + 2.4) * 14);
      ctx.lineTo(Math.cos(a - 2.4) * 14, Math.sin(a - 2.4) * 14);
      ctx.closePath(); ctx.fill();
      // Inicial del compañero dentro del círculo
      ctx.font = F(800, 14);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fff';
      ctx.fillText(m.name.charAt(0).toUpperCase(), 0, 5);
      // Nombre y distancia: al lado contrario de la flecha, para que no se salga
      const lx = -Math.cos(a) * 30, ly = -Math.sin(a) * 26 + 4;
      ctx.font = F(800, 12);
      const label = (o.dead ? '¡' + m.name + ' necesita ayuda! ' : m.name + ' ') + '· ' + metres + ' m';
      ctx.textAlign = Math.cos(a) > 0.3 ? 'right' : Math.cos(a) < -0.3 ? 'left' : 'center';
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,.8)';
      ctx.strokeText(label, lx, ly);
      ctx.fillStyle = col;
      ctx.fillText(label, lx, ly);
      ctx.restore();
    }

    // Tú, caído.
    if (pl.dead) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.font = F(800, 20);
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,.75)';
      const msg = G.Coop.players().every(p => p.dead) ? 'Habéis caído todos…' : 'Has caído: un compañero puede levantarte';
      ctx.strokeText(msg, w / 2, h * 0.62);
      ctx.fillStyle = '#ffb0b8';
      ctx.fillText(msg, w / 2, h * 0.62);
      const f = (pl.reviveT || 0) / G.Player.REVIVE_TIME;
      if (f > 0) bar(ctx, w / 2 - 110, h * 0.62 + 12, 220, 10, f, '#5fe08a');
      ctx.restore();
    }
  }

  // ---------------- PokéBoss Tactical Arcade HUD ----------------

  function drawBossHUD(ctx, w, h, pl, st) {
    ctx.save();
    ctx.textBaseline = 'alphabetic';
    G.Touch.clearButtons();
    const touch = G.Touch.active;
    const br = G.BossRush;
    const boss = br.bossEntity;
    const bossDef = br.currentBoss;

    // 1. Barra cinemática del Jefe (Centro Superior)
    if (boss && !boss.dead) {
      const hpFrac = G.U.clamp(boss.hp / boss.maxHp, 0, 1);
      bossTrailFrac = bossTrailFrac > hpFrac ? Math.max(hpFrac, bossTrailFrac - 0.004) : hpFrac;
      const fury = boss.ai && boss.ai.fury;
      const bw = Math.min(540, w - 160);
      const bx = (w - bw) / 2;
      const by = 26;

      // Fondo oscuro del banner del jefe
      const isFused = !!(boss.fused && boss.dex2);
      ctx.fillStyle = 'rgba(8, 10, 18, 0.86)';
      ctx.fillRect(bx - 12, 8, bw + 24, 46);
      ctx.lineWidth = 2;
      ctx.strokeStyle = fury ? '#ff3e55' : isFused ? '#d87bff' : '#ffd23f';
      ctx.strokeRect(bx - 12, 8, bw + 24, 46);

      // Etiqueta de ronda a la izquierda + Nombre y Título del Jefe
      const roundTxt = boss.dex === 493
        ? `RONDA ${br.currentRound} · FINAL`
        : boss.dex === 890
          ? `RONDA ${br.currentRound} · DIFÍCIL`
          : isFused
            ? `FUSIÓN · RONDA ${br.currentRound}`
            : `RONDA ${br.currentRound}`;
      ctx.font = F(800, 11);
      ctx.textAlign = 'left';
      ctx.fillStyle = boss.dex === 493 ? '#fff2a6' : boss.dex === 890 ? '#d8a6ff' : isFused ? '#e89eff' : '#ffd23f';
      ctx.fillText(roundTxt, bx, 22);

      ctx.font = F(800, 14);
      ctx.textAlign = 'center';
      ctx.fillStyle = fury ? '#ff7b8a' : '#ffffff';
      const titleStr = bossDef ? `${boss.name.toUpperCase()} · ${bossDef.title}` : boss.name.toUpperCase();
      ctx.fillText(titleStr, w / 2, 22);

      if (fury) {
        ctx.font = F(800, 10);
        ctx.textAlign = 'right';
        ctx.fillStyle = Math.sin(performance.now() / 90) > 0 ? '#ff3e55' : '#ffd23f';
        ctx.fillText(bw >= 340 ? '¡FURIA! · +DEF' : '¡FURIA!', bx + bw, 22);
      } else if (br.currentRound < 16 && bw >= 360) {
        ctx.font = F(700, 9);
        ctx.textAlign = 'right';
        ctx.fillStyle = 'rgba(255, 242, 166, 0.72)';
        ctx.fillText(`ARCEUS R16`, bx + bw, 21);
      }

      // Barra de vida con estela de daño
      ctx.fillStyle = 'rgba(0, 0, 0, 0.8)';
      ctx.fillRect(bx, by + 2, bw, 16);
      ctx.fillStyle = '#ff9a3d';
      ctx.fillRect(bx, by + 2, bw * bossTrailFrac, 16);
      const bGrad = ctx.createLinearGradient(bx, 0, bx + bw, 0);
      if (fury) { bGrad.addColorStop(0, '#c81d38'); bGrad.addColorStop(1, '#ff5f6d'); }
      else if (boss.dex === 493) { bGrad.addColorStop(0, '#ffd23f'); bGrad.addColorStop(1, '#fff6b8'); }
      else if (boss.dex === 890) { bGrad.addColorStop(0, '#8d48ff'); bGrad.addColorStop(1, '#e164ff'); }
      else if (isFused) {
        const c1 = G.U.TYPE_COLOR[boss.type] || '#c85bff';
        const c2 = G.U.TYPE_COLOR[boss.type2] || '#ffd23f';
        bGrad.addColorStop(0, c1);
        bGrad.addColorStop(0.5, '#e89eff');
        bGrad.addColorStop(1, c2);
      }
      else { bGrad.addColorStop(0, '#e69500'); bGrad.addColorStop(1, '#ffd23f'); }
      ctx.fillStyle = bGrad;
      ctx.fillRect(bx, by + 2, bw * hpFrac, 16);

      // Marcas de cuarto (25%, 50%, 75%)
      ctx.fillStyle = 'rgba(8, 10, 18, 0.45)';
      for (let q = 1; q < 4; q++) ctx.fillRect(bx + (bw * q) / 4, by + 2, 2, 16);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.strokeRect(bx, by + 2, bw, 16);

      ctx.font = F(700, 10);
      ctx.textAlign = 'center';
      const hpStr = `${Math.max(0, Math.ceil(boss.hp)).toLocaleString('es')} / ${Math.round(boss.maxHp).toLocaleString('es')}`;
      if (isFused) {
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = 'rgba(8, 10, 18, 0.85)';
        ctx.strokeText(hpStr, w / 2, by + 13);
      }
      ctx.fillStyle = boss.dex === 493 && !fury ? '#241a04' : '#ffffff';
      ctx.fillText(hpStr, w / 2, by + 13);

      // Escudo de fase del jefe
      if (boss.shield > 0) {
        const shMax = Math.max(boss.shield, boss.maxHp * 0.25);
        const shFrac = G.U.clamp(boss.shield / shMax, 0, 1);
        ctx.fillStyle = 'rgba(8, 14, 28, 0.9)';
        ctx.fillRect(bx, by + 22, bw, 8);
        ctx.fillStyle = '#6fe6ff';
        ctx.fillRect(bx, by + 22, bw * shFrac, 8);
        ctx.strokeStyle = '#a9f2ff';
        ctx.lineWidth = 1;
        ctx.strokeRect(bx, by + 22, bw, 8);
        ctx.font = F(800, 9);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#9ff1ff';
        ctx.fillText(`BARRERA · ${Math.ceil(boss.shield).toLocaleString('es')}`, w / 2, by + 40);
      }
    } else {
      bossTrailFrac = 1;
    }

    // 2. Reloj + Botón de Pausa (Superior Derecha)
    {
      const px = w - 48, py = 10, ps = 34;
      ctx.fillStyle = 'rgba(8, 10, 18, 0.85)';
      ctx.fillRect(px - 68, py, 60, ps);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(px - 68, py, 60, ps);
      ctx.font = F(800, 14);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#eaf2ff';
      ctx.fillText(G.U.mmss(st.time), px - 38, py + 22);

      // Botón pausa (ratón y táctil)
      ctx.fillStyle = 'rgba(8, 10, 18, 0.85)';
      ctx.fillRect(px, py, ps, ps);
      ctx.strokeStyle = '#ffd23f';
      ctx.strokeRect(px, py, ps, ps);
      ctx.fillStyle = '#ffd23f';
      ctx.fillRect(px + 11, py + 9, 4, 16);
      ctx.fillRect(px + 19, py + 9, 4, 16);
      G.Touch.addButton(px, py, ps, ps, () => G.Game.togglePause(), 8);
    }

    // 3. Estado del Campeón y Barra de Dash (Inferior Izquierda)
    {
      const px = 14, py = h - 82;
      const pw = 212, ph = 68;
      ctx.fillStyle = 'rgba(8, 10, 18, 0.88)';
      ctx.fillRect(px, py, pw, ph);
      ctx.lineWidth = 2;
      ctx.strokeStyle = pl.invuln > 0 ? '#7fe0ff' : 'rgba(244, 248, 255, 0.45)';
      ctx.strokeRect(px, py, pw, ph);

      ctx.font = F(800, 13);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(pl.mon.name.toUpperCase(), px + 10, py + 18);

      ctx.font = F(800, 11);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#ffd23f';
      ctx.fillText(`Nv. ${pl.level}`, px + pw - 10, py + 18);

      // Barra de vida jugador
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

      // Barra de Dash / Esquiva
      const dashReady = pl.dashCd <= 0;
      const dashF = dashReady ? 1 : G.U.clamp(1 - pl.dashCd / 2.2, 0, 1);
      ctx.fillStyle = 'rgba(0,0,0,0.75)';
      ctx.fillRect(px + 10, py + 44, pw - 20, 14);
      ctx.fillStyle = dashReady ? '#4fb4ff' : '#355070';
      ctx.fillRect(px + 10, py + 44, (pw - 20) * dashF, 14);
      ctx.font = F(800, 9);
      ctx.textAlign = 'center';
      ctx.fillStyle = dashReady ? '#ffffff' : '#9fb1c9';
      ctx.fillText(dashReady ? (touch ? 'ESQUIVA LISTA' : '[ESPACIO] ESQUIVA LISTA') : `ESQUIVA ${pl.dashCd.toFixed(1)}s`, px + pw / 2, py + 54);
    }

    // 4. Ranura de Movimientos + Objeto Equipado (Inferior Centro)
    {
      const S = 50, GAP = 8;
      const n = Math.max(1, pl.moves.length);
      const totalW = n * S + (n - 1) * GAP;
      const sx = (w - totalW) / 2;
      const sy = h - S - 16;

      // Objeto equipado a la izquierda de los movimientos si cabe
      if (pl.item && sx > 290) {
        const ix = sx - S - 12, iy = sy;
        ctx.fillStyle = 'rgba(28, 22, 10, 0.9)';
        ctx.fillRect(ix, iy, S, S);
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#ffd23f';
        ctx.strokeRect(ix, iy, S, S);
        G.Icons.draw(ctx, pl.item, ix + (S - 32) / 2, iy + (S - 32) / 2, 32);
        ctx.font = F(700, 9);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffd23f';
        ctx.fillText(G.Items.BY[pl.item].name, ix + S / 2, iy - 5);
      }

      for (let i = 0; i < n; i++) {
        const m = pl.moves[i];
        const on = i === pl.active;
        const x = sx + i * (S + GAP);
        const y = on ? sy - 5 : sy;
        if (m) G.Touch.addButton(x, y, S, S, () => { if (G.Game.state === 'playing' && pl.active !== i) { pl.setActive(i); G.Audio.sfx('click'); } }, 4);
        const col = m ? G.U.TYPE_COLOR[m.type] : '#4a5468';

        ctx.fillStyle = on ? 'rgba(20, 24, 42, 0.96)' : 'rgba(10, 12, 22, 0.85)';
        ctx.fillRect(x, y, S, S);
        ctx.lineWidth = on ? 2.5 : m && m.fused ? 2 : m && m.evolved ? 2 : 1.5;
        ctx.strokeStyle = m && m.fused ? '#ffd23f' : on ? col : 'rgba(140, 170, 210, 0.3)';
        ctx.strokeRect(x, y, S, S);

        if (!m) continue;
        const cdFrac = m.kind === 'orbit' ? 0 : G.U.clamp(m.t / (m.cd * pl.cdMul), 0, 1);
        if (cdFrac > 0) {
          ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
          ctx.fillRect(x + 1, y + 1, S - 2, (S - 2) * cdFrac);
        }

        const isMaxed = !!(m.fused || m.evolved || (m.def && m.lvl >= m.def.maxLvl));
        if (m.fused && m.iconId2) {
          G.Icons.draw(ctx, 'move:' + (m.iconId || m.id), x + 4, y + 11, 22);
          G.Icons.draw(ctx, 'move:' + m.iconId2, x + S - 26, y + 11, 22);
          ctx.font = F(800, 9);
          ctx.textAlign = 'right';
          ctx.fillStyle = '#ffd23f';
          ctx.fillText('★', x + S - 4, y + 11);
        } else {
          G.Icons.draw(ctx, 'move:' + (m.iconId || m.id), x + (S - 28) / 2, y + 7, 28);
          if (isMaxed) {
            ctx.font = F(800, 8);
            ctx.textAlign = 'right';
            ctx.fillStyle = m.evolved ? '#ffd23f' : '#7ae8ff';
            ctx.fillText(m.evolved ? '★' : 'MAX', x + S - 3, y + 10);
          }
        }

        ctx.font = F(800, 9);
        ctx.textAlign = 'left';
        ctx.fillStyle = on ? col : 'rgba(180, 200, 230, 0.7)';
        ctx.fillText(String(i + 1), x + 4, y + 11);

        // Puntos de nivel del movimiento (1..maxLvl) para ver cuándo llega al máximo
        const maxL = m.def ? m.def.maxLvl : 5;
        const dotW = 5, dotGap = 2;
        const dotsW = maxL * dotW + (maxL - 1) * dotGap;
        const dotX0 = x + (S - dotsW) / 2;
        for (let lv = 0; lv < maxL; lv++) {
          ctx.fillStyle = lv < m.lvl ? (m.fused || m.evolved ? '#ffd23f' : col) : 'rgba(255, 255, 255, 0.18)';
          ctx.fillRect(dotX0 + lv * (dotW + dotGap), y + S - 7, dotW, 3);
        }

        if (on) {
          const lvlTag = m.fused ? 'FUSIÓN' : m.evolved ? 'MÁX ★' : (isMaxed ? 'MÁX' : `Nv.${m.lvl}/${maxL}`);
          ctx.font = F(700, 10);
          ctx.textAlign = 'center';
          ctx.fillStyle = m.fused || m.evolved ? '#ffd23f' : col;
          ctx.fillText(`${m.name} · ${lvlTag}`, x + S / 2, y - 6);
        }
      }
    }

    // 5. Botón Táctil de Esquiva (Inferior Derecha en móvil / táctil)
    if (touch) {
      const dr = 30, dcx = w - 52, dcy = h - 52;
      const ready = pl.dashCd <= 0;
      ctx.fillStyle = ready ? 'rgba(30, 90, 160, 0.85)' : 'rgba(20, 24, 38, 0.7)';
      ctx.beginPath();
      ctx.arc(dcx, dcy, dr, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = ready ? '#7fe0ff' : '#556688';
      ctx.stroke();
      ctx.font = F(800, 10);
      ctx.textAlign = 'center';
      ctx.fillStyle = ready ? '#ffffff' : '#8fa3c4';
      ctx.fillText(ready ? 'ESQUIVAR' : pl.dashCd.toFixed(1), dcx, dcy + 4);
      G.Touch.addButton(dcx - dr, dcy - dr, dr * 2, dr * 2, () => {
        if (G.Game.state === 'playing') G.Touch.triggerDash();
      }, 10);
    }

    // 6. Cooperativo Online en PokéBoss (código de sala, vidas aliadas, flechas y revivir)
    if (G.BossCoop && G.BossCoop.active) {
      const codeTxt = 'SALA: ' + (G.BossCoop.code || '');
      ctx.font = F(800, 11);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#ffd23f';
      ctx.fillText(codeTxt, 14, 22);

      let ty = 32;
      const mates = G.BossCoop.mates();
      const cam = G.Camera;
      const nowT = performance.now() / 1000;
      for (const m of mates) {
        const o = m.pl;
        ctx.font = F(800, 10);
        ctx.textAlign = 'left';
        ctx.fillStyle = m.color || '#7fe0ff';
        ctx.fillText((m.name || 'Aliado').slice(0, 12), 14, ty + 8);
        bar(ctx, 94, ty + 1, 96, 8, o.dead ? 0 : o.hp / (o.maxHp || 1), o.dead ? '#ff5f6d' : '#5fe08a');
        if (o.dead) {
          ctx.font = F(800, 9);
          ctx.fillStyle = Math.sin(nowT * 8) > 0 ? '#ff8a96' : '#ffd0d5';
          ctx.fillText('CAÍDO', 196, ty + 8);
        }
        ty += 15;

        // Flecha hacia aliados fuera de pantalla
        const sx = (o.x - cam.left()) * cam.scale, sy = (o.y - o.bodyH * 0.5 - cam.top()) * cam.scale;
        if (sx < 0 || sx > w || sy < 0 || sy > h) {
          const M = 38, ex = G.U.clamp(sx, M, w - M), ey = G.U.clamp(sy, M + 65, h - M - 80);
          const a = Math.atan2(sy - ey, sx - ex);
          ctx.save();
          ctx.translate(ex, ey);
          ctx.fillStyle = o.dead ? '#ff5f6d' : (m.color || '#7fe0ff');
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * 20, Math.sin(a) * 20);
          ctx.lineTo(Math.cos(a + 2.4) * 10, Math.sin(a + 2.4) * 10);
          ctx.lineTo(Math.cos(a - 2.4) * 10, Math.sin(a - 2.4) * 10);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }

      if (pl.dead) {
        ctx.save();
        ctx.textAlign = 'center';
        ctx.font = F(800, 18);
        ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.85)';
        const msg = 'Has caído: un compañero puede levantarte acercándose';
        ctx.strokeText(msg, w / 2, h * 0.62);
        ctx.fillStyle = '#ffb0b8';
        ctx.fillText(msg, w / 2, h * 0.62);
        const f = (pl.reviveT || 0) / G.Player.REVIVE_TIME;
        if (f > 0) bar(ctx, w / 2 - 110, h * 0.62 + 12, 220, 10, f, '#5fe08a');
        ctx.restore();
      }
    }

    // 7. Avisos de Combate (Entrada / Furia)
    const ban = G.Spawner.banner();
    if (ban) {
      const a = Math.min(1, ban.t * 1.6);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.textAlign = 'center';
      ctx.font = F(800, 22);
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)';
      ctx.lineWidth = 4;
      ctx.strokeText(ban.text, w / 2, h * 0.25);
      ctx.fillStyle = '#ffd23f';
      ctx.fillText(ban.text, w / 2, h * 0.25);
      ctx.restore();
    }

    ctx.restore();
  }

  return { draw, roundRect, bar };
})();
