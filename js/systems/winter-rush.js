/* ============ winter-rush.js — Asalto Invernal / Santa Boss Rush (Evento de Navidad) ============
 * Hecho por: Ancor Montalvo Pena · Base técnica y diseños: JPTER78
 *
 * Modo Contrarreloj de 3 Minutos:
 *   - Oleadas de jefes invernales: Santa Delibird, Abomasnow, Articuno Glacial, Kyurem y Fusiones Heladas.
 *   - Multiplicador de combo sin recibir daño (x1.0 a x3.0). Recibir daño rompe el combo.
 *   - Regalos Misteriosos cada 30 s o al derrotar un jefe (Trineo Veloz, Poder Festivo, Chocolate Caliente o Apuesta).
 *   - Divisa "Copos de Nieve" ganada por rendimiento y jefes caídos.
 *   - Sistema de partículas de nieve ligera optimizado.
 */
G.WinterRush = (() => {
  'use strict';

  const TS = 32;
  const ARENA_TX = 150, ARENA_TY = 150, ARENA_R = 14;
  const ARENA_X = ARENA_TX * TS + TS / 2;
  const ARENA_Y = ARENA_TY * TS + TS / 2;
  const TIME_LIMIT = 180; // 3 minutos (180 segundos)

  const WINTER_BOSSES = [
    {
      dex: 225,
      name: 'Santa Delibird',
      title: 'Repartidor Festivo',
      type: 'ice',
      types: ['ice', 'flying'],
      hp: 34000,
      spd: 92,
      dmg: 40,
      shotCd: 0.85,
      tier: 2,
      giftThrower: true,
      quote: '¡Saco cargado de regalos sorpresa!'
    },
    {
      dex: 460,
      name: 'Abomasnow',
      title: 'Coloso de las Nieves',
      type: 'grass',
      types: ['grass', 'ice'],
      hp: 65000,
      spd: 78,
      dmg: 56,
      shotCd: 0.96,
      tier: 3,
      iceShield: 13000,
      quote: '¡La ventisca ancestral despierta!'
    },
    {
      dex: 144,
      name: 'Articuno Glacial',
      title: 'Emperador de la Ventisca',
      type: 'ice',
      types: ['ice', 'flying'],
      hp: 112000,
      spd: 96,
      dmg: 74,
      shotCd: 0.82,
      tier: 4,
      iceShield: 22000,
      quote: '¡El aire se congela en un instante!'
    },
    {
      dex: 646,
      name: 'Kyurem del Cero Absoluto',
      title: 'Dragón Glaciar Supremo',
      type: 'dragon',
      types: ['dragon', 'ice'],
      hp: 185000,
      spd: 102,
      dmg: 96,
      shotCd: 0.74,
      tier: 5,
      iceShield: 34000,
      quote: '¡Cero absoluto sin piedad!'
    }
  ];

  const FUSED_WINTER_BOSSES = [
    {
      dex: 646,
      dex2: 144,
      fused: true,
      name: 'Kyurem × Articuno',
      title: 'Fusión Cataclismo Glacial',
      type: 'dragon',
      type2: 'ice',
      types: ['dragon', 'ice', 'flying'],
      hp: 265000,
      spd: 104,
      dmg: 112,
      shotCd: 0.70,
      tier: 5,
      iceShield: 46000,
      quote: '¡Tormenta polar apocalíptica!'
    },
    {
      dex: 225,
      dex2: 460,
      fused: true,
      name: 'Delibird × Abomasnow',
      title: 'Fusión Festiva de Escarcha',
      type: 'ice',
      type2: 'grass',
      types: ['ice', 'grass', 'flying'],
      hp: 245000,
      spd: 96,
      dmg: 104,
      shotCd: 0.74,
      tier: 5,
      iceShield: 42000,
      quote: '¡Avalancha de regalos gigantes!'
    }
  ];

  let active = false;
  let timeLeft = TIME_LIMIT;
  let score = 0;
  let combo = 0;
  let bestCombo = 0;
  let comboTimer = 0;
  let currentWave = 1;
  let bossesDefeated = 0;
  let earnedCopos = 0;
  let currentBossDef = null;
  let bossEntity = null;
  let giftSpawnTimer = 30;
  let gifts = []; // { id, x, y, pulse, kind }
  let activeBuff = null; // { kind, name, timeLeft, maxTime, color }
  let nextGiftId = 1;
  let snowFlakes = [];

  function initSnow() {
    snowFlakes = [];
    const count = 48;
    for (let i = 0; i < count; i++) {
      snowFlakes.push({
        x: Math.random(),
        y: Math.random(),
        r: Math.random() * 2.2 + 0.8,
        vy: Math.random() * 0.08 + 0.04,
        vx: (Math.random() - 0.5) * 0.03,
        alpha: Math.random() * 0.55 + 0.35,
        wobble: Math.random() * Math.PI * 2
      });
    }
  }

  function tickSnow(dt) {
    for (const f of snowFlakes) {
      f.wobble += dt * 1.5;
      f.y += f.vy * dt * 4;
      f.x += (f.vx + Math.sin(f.wobble) * 0.02) * dt * 4;
      if (f.y > 1) { f.y = -0.05; f.x = Math.random(); }
      if (f.x < 0) f.x = 1;
      if (f.x > 1) f.x = 0;
    }
  }

  function drawSnow(ctx, w, h) {
    if (G.Settings && G.Settings.get && G.Settings.get('calm')) return;
    ctx.save();
    for (const f of snowFlakes) {
      ctx.fillStyle = `rgba(240, 246, 255, ${f.alpha})`;
      ctx.beginPath();
      ctx.arc(f.x * w, f.y * h, f.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function getMultiplier() {
    if (combo >= 50) return 3.0;
    if (combo >= 25) return 2.0;
    if (combo >= 10) return 1.5;
    return 1.0;
  }

  function startRun() {
    if (G.Profile && G.Profile.banned) {
      G.UI.toast('Tu cuenta está baneada');
      return;
    }

    active = true;
    timeLeft = TIME_LIMIT;
    score = 0;
    combo = 0;
    bestCombo = 0;
    comboTimer = 0;
    currentWave = 1;
    bossesDefeated = 0;
    earnedCopos = 0;
    activeBuff = null;
    gifts = [];
    giftSpawnTimer = 30;
    initSnow();

    const fighter = G.Profile.getFighterConfig();
    G.UI.hideAll();
    G.UI.chrome(false);
    G.FX.clear();
    G.Projectiles.clear();
    G.Combat.clearFields();
    G.EnemyMgr.clear();
    G.Pickups.clear();
    G.Spawner.reset();
    G.Hazards.clear();

    G.World.reset(1225); // Semilla navideña
    const perks = { hp: 0, atkMul: 1, spdMul: 1, cdMul: fighter.cdMul, dmgReduce: fighter.dmgReduce, regen: fighter.regen };
    const pl = new G.Player(fighter.mon, perks, fighter.shiny);
    pl.maxHp = fighter.hp;
    pl.hp = pl.maxHp;
    pl.baseAtk = fighter.atk;
    pl.baseSpd = fighter.spd;
    pl.moves = [];
    fighter.moves.forEach(mId => pl.addMove(mId));
    pl.setActive(0);
    pl.isXmas = !!fighter.isXmas;

    G.Sprites.preload([fighter.dex], 8000, fighter.shiny);
    G.Game.setPlayer(pl);
    G.Camera.x = ARENA_X;
    G.Camera.y = ARENA_Y + 220;
    G.Camera.shake = 0;

    spawnWaveBoss(currentWave);
    G.Game.setState('playing');
    G.Audio.music('rift');
    G.Spawner.say('¡COMIENZA EL ASALTO INVERNAL! · 3 MINUTOS', 3.5, true);
  }

  function spawnWaveBoss(wave) {
    let def;
    if (wave <= WINTER_BOSSES.length) {
      def = Object.assign({}, WINTER_BOSSES[wave - 1]);
    } else {
      const idx = (wave - 1) % FUSED_WINTER_BOSSES.length;
      def = Object.assign({}, FUSED_WINTER_BOSSES[idx]);
      const loop = Math.floor((wave - 1) / WINTER_BOSSES.length);
      def.hp = Math.round(def.hp * (1 + loop * 0.3));
      def.dmg = Math.round(def.dmg * (1 + loop * 0.15));
    }

    currentBossDef = def;
    G.World.setArena({ tx: ARENA_TX, ty: ARENA_TY, r: ARENA_R, type: 'ice' });
    G.World.setBiome(G.Tiles.arenaBiome('ice'), true);
    G.Weather.reset();
    G.Weather.force('snow', 9999);

    const pl = G.Game.player;
    if (pl) {
      pl.x = ARENA_X;
      pl.y = ARENA_Y + TS * 5;
      pl.dashCd = 0;
      G.Camera.x = pl.x;
      G.Camera.y = pl.y;
    }

    const enemyDef = {
      dex: def.dex,
      dex2: def.dex2 || 0,
      fused: !!(def.fused && def.dex2),
      type: def.type || 'ice',
      type2: def.type2 || null,
      types: def.types ? def.types.slice() : ['ice'],
      name: def.name,
      tier: def.tier || 3,
      hp: def.hp,
      spd: def.spd,
      dmg: def.dmg,
      xp: 800,
      behavior: 'charger',
      shotDmg: Math.round(def.dmg * 0.9),
      shotCd: def.shotCd || 1.0,
      range: 400
    };

    bossEntity = new G.Enemy(enemyDef, ARENA_X, ARENA_Y - TS * 4, { hp: 1, spd: 1, dmg: 1 }, true);
    bossEntity.legend = true;
    bossEntity.bossTitle = def.title;
    if (def.iceShield) {
      bossEntity.shield = def.iceShield;
    }
    G.EnemyMgr.add(bossEntity);

    const preloadDex = def.fused && def.dex2 ? [def.dex, def.dex2] : [def.dex];
    G.Sprites.preload(preloadDex, 8000, false);
    G.Game.flash('#a8eeff', 0.6);
    G.Camera.kick(1.2);
    G.Audio.sfx('boss');

    const msg = `OLEADA ${wave} · ¡${def.name.toUpperCase()}! ${def.quote ? '· ' + def.quote : ''}`;
    G.Spawner.say(msg, 3.2, true);
  }

  function spawnMysteryGift(forced = false) {
    if (!active) return;
    const ang = Math.random() * Math.PI * 2;
    const dist = Math.random() * (ARENA_R - 3) * TS;
    const gx = ARENA_X + Math.cos(ang) * dist;
    const gy = ARENA_Y + Math.sin(ang) * dist;

    const pool = ['speed_buff', 'crit_buff', 'heal_buff', 'risk_buff'];
    const kind = G.U.pick(pool);

    gifts.push({
      id: nextGiftId++,
      x: gx,
      y: gy,
      kind,
      pulse: 0,
      createdAt: performance.now()
    });

    G.FX.burst(gx, gy, '#ffd23f', 16);
    G.Audio.sfx('buy');
    G.Spawner.say('¡Ha caído un Regalo Misterioso en la arena!', 2.2, false);
  }

  let giftBombs = []; // { x, y, t, maxT, heal, r }
  let bombSpawnTimer = 8;
  let shieldTriggered = false;

  function clearTemporaryBuff(pl) {
    if (!pl) return;
    if (pl._winterSpdMul) {
      pl.spdMul /= pl._winterSpdMul;
      pl._winterSpdMul = 1;
    }
    if (pl._winterCdMul) {
      pl.cdMul /= pl._winterCdMul;
      pl._winterCdMul = 1;
    }
  }

  function applyGiftBuff(kind) {
    const pl = G.Game.player;
    if (!pl) return;

    earnedCopos += 12; // Cada regalo recogido premia con Copos
    score += Math.round(1500 * getMultiplier());

    // Restaurar modificadores temporales previos antes de aplicar uno nuevo
    clearTemporaryBuff(pl);

    if (kind === 'speed_buff') {
      activeBuff = { kind: 'speed', name: 'Trineo Veloz (+40% Vel + Invulnerable)', timeLeft: 6, maxTime: 6, color: '#4fb4ff' };
      pl.invuln = 6;
      pl._winterSpdMul = 1.4;
      pl.spdMul *= 1.4;
      G.Spawner.say('🎁 ¡Trineo Veloz! +40% Velocidad e Invulnerabilidad', 2.5, true);
    } else if (kind === 'crit_buff') {
      activeBuff = { kind: 'crit', name: 'Poder Festivo (+50% Daño Crítico & Recarga)', timeLeft: 8, maxTime: 8, color: '#ff5f6d' };
      pl._winterCdMul = 0.65;
      pl.cdMul *= 0.65;
      G.Spawner.say('🎁 ¡Poder Festivo! +50% Daño Crítico y Recarga Acelerada', 2.5, true);
    } else if (kind === 'heal_buff') {
      const heal = Math.round(pl.maxHp * 0.4);
      pl.hp = Math.min(pl.maxHp, pl.hp + heal);
      pl.burn = 0; pl.slow = 0;
      G.FX.dmgText(pl.x, pl.y - 30, `+${heal} PV`, '#5fe08a');
      G.Spawner.say('🎁 ¡Chocolate Caliente! Curado +40% de Salud', 2.5, true);
    } else if (kind === 'risk_buff') {
      activeBuff = { kind: 'risk', name: 'Regalo Travieso (¡x2 PUNTOS! Recibes +25% daño)', timeLeft: 15, maxTime: 15, color: '#ffd23f' };
      G.Spawner.say('🎁 ¡Regalo Travieso! ¡DOBLE PUNTUACIÓN activada (Riesgo)!', 3.0, true);
    }

    G.Audio.sfx('legend');
    G.FX.ring(pl.x, pl.y, 6, 52, '#ffd23f', 0.45, 3);
  }

  function registerHit(dmg, isCrit = false) {
    if (!active) return;
    combo++;
    bestCombo = Math.max(bestCombo, combo);
    comboTimer = 3.6;

    let points = dmg * getMultiplier();
    if (activeBuff && activeBuff.kind === 'crit') points *= isCrit ? 1.5 : 1.25;
    if (activeBuff && activeBuff.kind === 'risk') points *= 2.0;

    score += Math.round(points);
  }

  function onPlayerDamaged(dmgTaken) {
    if (!active) return;
    if (combo > 0) {
      const pl = G.Game.player;
      if (pl) G.FX.dmgText(pl.x, pl.y - 20, '¡COMBO ROTO!', '#ff3e55');
    }
    combo = 0;
    comboTimer = 0;
  }

  function onBossDefeated() {
    if (!active || !bossEntity) return;
    bossesDefeated++;
    earnedCopos += 30; // 30 Copos por jefe derrotado
    const bossPoints = 18000 * currentWave * getMultiplier();
    score += Math.round(bossPoints);

    G.Game.flash('#ffd23f', 0.5);
    G.Camera.kick(1.5);
    G.Audio.sfx('bossDown');
    G.FX.burst(bossEntity.x, bossEntity.y, '#7ae8ff', 30);

    spawnMysteryGift(true); // Regalo asegurado por jefe derrotado

    currentWave++;
    giftBombs = [];
    shieldTriggered = false;
    setTimeout(() => {
      if (active && timeLeft > 0) {
        spawnWaveBoss(currentWave);
      }
    }, 700);
  }

  function endMatch(survived = true) {
    if (!active) return;
    active = false;
    giftBombs = [];

    // Calcular rango
    let rank = 'C';
    let bonusCopos = 20;
    if (score >= 150000 || bossesDefeated >= 4) {
      rank = 'S';
      bonusCopos = 120;
    } else if (score >= 90000 || bossesDefeated >= 3) {
      rank = 'A';
      bonusCopos = 80;
    } else if (score >= 40000 || bossesDefeated >= 2) {
      rank = 'B';
      bonusCopos = 45;
    }

    const totalEarnedCopos = earnedCopos + bonusCopos;

    if (G.Profile && G.Profile.recordWinterRun) {
      G.Profile.recordWinterRun(score, bossesDefeated, bestCombo, rank, totalEarnedCopos);
    }

    const summaryData = {
      score,
      bossesDefeated,
      bestCombo,
      rank,
      earnedCopos: totalEarnedCopos,
      currentWave,
      survived,
      timeSpent: Math.round(TIME_LIMIT - timeLeft)
    };

    G.EnemyMgr.clear();
    G.Projectiles.clear();
    G.Hazards.clear();
    G.World.setArena(null);
    G.Weather.reset();
    G.Game.toUI();

    if (G.WinterUI && G.WinterUI.showResults) {
      G.WinterUI.showResults(summaryData);
    }
  }

  function spawnGiftBomb(pl) {
    if (!bossEntity || bossEntity.dead || !pl) return;
    const isHeal = Math.random() < 0.35;
    const ang = Math.random() * Math.PI * 2;
    const dist = Math.random() * 110;
    const bx = G.U.clamp(pl.x + Math.cos(ang) * dist, ARENA_X - (ARENA_R - 2) * TS, ARENA_X + (ARENA_R - 2) * TS);
    const by = G.U.clamp(pl.y + Math.sin(ang) * dist, ARENA_Y - (ARENA_R - 2) * TS, ARENA_Y + (ARENA_R - 2) * TS);
    giftBombs.push({ x: bx, y: by, t: 1.5, maxT: 1.5, heal: isHeal, r: 54 });
  }

  function update(dt, pl) {
    if (!active) return;

    tickSnow(dt);

    // Contrarreloj de 3 minutos
    timeLeft -= dt;
    if (timeLeft <= 0) {
      timeLeft = 0;
      G.Spawner.say('¡TIEMPO AGOTADO!', 2.0, true);
      endMatch(true);
      return;
    }

    // Comprobar si el jugador cayó
    if (pl && pl.dead) {
      endMatch(false);
      return;
    }

    // Temporizador de combo
    if (comboTimer > 0) {
      comboTimer -= dt;
      if (comboTimer <= 0) {
        combo = 0;
        comboTimer = 0;
      }
    }

    // Regalos periódicos cada 30 segundos
    giftSpawnTimer -= dt;
    if (giftSpawnTimer <= 0) {
      giftSpawnTimer = 30;
      spawnMysteryGift(false);
    }

    // Regalos bomba aleatorios (curan o dañan) y escudo de hielo al 50% PV
    if (bossEntity && !bossEntity.dead) {
      bombSpawnTimer -= dt;
      if (bombSpawnTimer <= 0) {
        bombSpawnTimer = (currentBossDef && currentBossDef.giftThrower) ? 4.5 : 7.5;
        spawnGiftBomb(pl);
      }
      if (!shieldTriggered && currentBossDef && currentBossDef.iceShield && bossEntity.hp <= bossEntity.maxHp * 0.5) {
        shieldTriggered = true;
        bossEntity.shield = Math.max(bossEntity.shield || 0, Math.round(currentBossDef.iceShield * 0.75));
        G.FX.ring(bossEntity.x, bossEntity.y, 12, 90, '#7ae8ff', 0.5, 4);
        G.Spawner.say('❄️ ¡ESCUDO DE HIELO REFORZADO!', 2.2, true);
      }
    }

    for (let i = giftBombs.length - 1; i >= 0; i--) {
      const b = giftBombs[i];
      b.t -= dt;
      if (b.t <= 0) {
        G.FX.ring(b.x, b.y, 8, b.r, b.heal ? '#5fe08a' : '#ff3e55', 0.35, 3);
        G.FX.burst(b.x, b.y, b.heal ? '#5fe08a' : '#ff5f6d', 14, 130);
        if (pl && !pl.dead && G.U.dist2(pl.x, pl.y, b.x, b.y) <= b.r * b.r) {
          if (b.heal) {
            pl.heal(Math.round(pl.maxHp * 0.14));
          } else {
            pl.hurt(currentBossDef ? Math.round(currentBossDef.dmg * 0.85) : 30, 'ice');
          }
        }
        giftBombs.splice(i, 1);
      }
    }

    // Temporizador de buff activo
    if (activeBuff) {
      activeBuff.timeLeft -= dt;
      if (activeBuff.timeLeft <= 0) {
        clearTemporaryBuff(pl);
        activeBuff = null;
      }
    }

    // Colisión de regalos con el jugador
    if (pl && !pl.dead) {
      for (let i = gifts.length - 1; i >= 0; i--) {
        const g = gifts[i];
        g.pulse = (g.pulse || 0) + dt * 4;
        const d2 = G.U.dist2(pl.x, pl.y, g.x, g.y);
        if (d2 < 34 * 34) {
          applyGiftBuff(g.kind);
          gifts.splice(i, 1);
        }
      }
    }

    // Mantener dentro de la arena
    keepEntitiesInsideArena(pl);

    // Comprobar muerte del jefe actual
    if (bossEntity && bossEntity.dead) {
      onBossDefeated();
      bossEntity = null;
    }
  }

  function keepEntitiesInsideArena(pl) {
    const maxDist = (ARENA_R - 1.2) * TS;
    if (pl && !pl.dead) {
      const dx = pl.x - ARENA_X, dy = pl.y - ARENA_Y;
      const d = Math.hypot(dx, dy);
      if (d > maxDist) {
        pl.x = ARENA_X + (dx / d) * maxDist;
        pl.y = ARENA_Y + (dy / d) * maxDist;
      }
    }
    if (bossEntity && !bossEntity.dead && !bossEntity.remote) {
      const dx = bossEntity.x - ARENA_X, dy = bossEntity.y - ARENA_Y;
      const d = Math.hypot(dx, dy);
      if (d > maxDist) {
        bossEntity.x = ARENA_X + (dx / d) * maxDist;
        bossEntity.y = ARENA_Y + (dy / d) * maxDist;
      }
    }
  }

  function drawGifts(ctx) {
    if (!active) return;

    // Dibujar regalos bomba (aviso de curación verde o explosión roja)
    for (const b of giftBombs) {
      const prog = 1 - Math.max(0, b.t / b.maxT);
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.strokeStyle = b.heal ? 'rgba(95, 224, 138, 0.85)' : 'rgba(255, 62, 85, 0.85)';
      ctx.fillStyle = b.heal ? 'rgba(95, 224, 138, 0.14)' : 'rgba(255, 62, 85, 0.14)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, b.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(0, 0, b.r * prog, 0, Math.PI * 2);
      ctx.strokeStyle = b.heal ? '#5fe08a' : '#ff5f6d';
      ctx.stroke();

      ctx.fillStyle = b.heal ? '#2ca65a' : '#d8263e';
      ctx.fillRect(-7, -7, 14, 14);
      ctx.fillStyle = '#ffd23f';
      ctx.fillRect(-7, -1, 14, 2);
      ctx.fillRect(-1, -7, 2, 14);
      ctx.restore();
    }

    for (const g of gifts) {
      const pulse = Math.sin(g.pulse || 0) * 3;
      ctx.save();
      ctx.translate(g.x, g.y);

      // Sombra
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath();
      ctx.ellipse(0, 10, 16, 7, 0, 0, Math.PI * 2);
      ctx.fill();

      // Halo dorado festivo
      const halo = ctx.createRadialGradient(0, 0, 4, 0, 0, 22 + pulse);
      halo.addColorStop(0, 'rgba(255, 210, 63, 0.6)');
      halo.addColorStop(1, 'rgba(255, 210, 63, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 0, 22 + pulse, 0, Math.PI * 2);
      ctx.fill();

      // Caja de regalo roja
      ctx.fillStyle = '#d8263e';
      ctx.fillRect(-12, -12 - pulse, 24, 24);
      ctx.strokeStyle = '#8a0d1e';
      ctx.lineWidth = 2;
      ctx.strokeRect(-12, -12 - pulse, 24, 24);

      // Cinta dorada horizontal y vertical
      ctx.fillStyle = '#ffd23f';
      ctx.fillRect(-12, -2 - pulse, 24, 4);
      ctx.fillRect(-2, -12 - pulse, 4, 24);

      // Lazo superior
      ctx.fillStyle = '#ffeaa7';
      ctx.beginPath();
      ctx.arc(-4, -14 - pulse, 3.5, 0, Math.PI * 2);
      ctx.arc(4, -14 - pulse, 3.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  function abort() {
    active = false;
    bossEntity = null;
    gifts = [];
    giftBombs = [];
    activeBuff = null;
    G.World.setArena(null);
    G.Weather.reset();
    G.UI.hideAll();
    G.Game.toUI();
    if (G.BossMenuUI) G.BossMenuUI.open();
  }

  return {
    startRun,
    abort,
    update,
    registerHit,
    onPlayerDamaged,
    drawSnow,
    drawGifts,
    get active() { return active; },
    get timeLeft() { return timeLeft; },
    get score() { return score; },
    get combo() { return combo; },
    get bestCombo() { return bestCombo; },
    get multiplier() { return getMultiplier(); },
    get bossesDefeated() { return bossesDefeated; },
    get currentWave() { return currentWave; },
    get currentBoss() { return currentBossDef; },
    get bossEntity() { return bossEntity; },
    get activeBuff() { return activeBuff; },
    get earnedCopos() { return earnedCopos; },
    ARENA_X, ARENA_Y
  };
})();
