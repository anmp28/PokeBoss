/* ============ bossrush.js — Sistema central de Guantelete Infinito PokéBoss ============
 * Hecho por: Ancor Montalvo Pena (sobre sprites PMD Collab y base técnica de JPTER78)
 *
 * Controla:
 *   - Único modo de combate: Guantelete Infinito (Solo y Cooperativo Online) contra jefes y Jefes Fusionados
 *   - Jefes con gran reserva de vida, barreras, elementos duales y mecánicas de asalto avanzadas
 *   - Subida de nivel automática tras cada jefe + obtención/mejora de ataques + Forja de Fusión
 *   - 15 combates (~5 min) incluyendo 5 Jefes Fusionados + Eternatus (Ronda 15) antes del Boss Final Arceus (Ronda 16)
 */
G.BossRush = (() => {
  const TS = 32;
  const ARENA_TX = 150, ARENA_TY = 150, ARENA_R = 14;
  const ARENA_X = ARENA_TX * TS + TS / 2;
  const ARENA_Y = ARENA_TY * TS + TS / 2;

  const BOSS_TIERS = {
    1: [
      { dex: 144, name: 'Articuno', title: 'Ave Glacial', type: 'ice', types: ['ice', 'flying'], hp: 34500, spd: 84, dmg: 46, shotCd: 1.12, tier: 1 },
      { dex: 145, name: 'Zapdos', title: 'Ave del Trueno', type: 'electric', types: ['electric', 'flying'], hp: 33200, spd: 94, dmg: 48, shotCd: 1.04, tier: 1 },
      { dex: 146, name: 'Moltres', title: 'Ave Fénix', type: 'fire', types: ['fire', 'flying'], hp: 34000, spd: 86, dmg: 49, shotCd: 1.08, tier: 1 },
      { dex: 243, name: 'Raikou', title: 'Bestia del Rayo', type: 'electric', types: ['electric'], hp: 36000, spd: 96, dmg: 47, shotCd: 1.06, tier: 1 },
      { dex: 244, name: 'Entei', title: 'Bestia Volcánica', type: 'fire', types: ['fire'], hp: 38500, spd: 84, dmg: 51, shotCd: 1.12, tier: 1 },
      { dex: 245, name: 'Suicune', title: 'Viento del Norte', type: 'water', types: ['water'], hp: 39200, spd: 82, dmg: 46, shotCd: 1.14, tier: 1 },
      { dex: 149, name: 'Dragonite', title: 'Guardián Marino', type: 'dragon', types: ['dragon', 'flying'], hp: 37800, spd: 88, dmg: 49, shotCd: 1.08, tier: 1 },
      { dex: 248, name: 'Tyranitar', title: 'Acorazado Pétreo', type: 'rock', types: ['rock', 'dark'], hp: 40500, spd: 76, dmg: 54, shotCd: 1.15, tier: 1 }
    ],
    2: [
      { dex: 377, name: 'Regirock', title: 'Coloso de Roca', type: 'rock', types: ['rock'], hp: 69000, spd: 68, dmg: 62, shotCd: 1.18, tier: 2 },
      { dex: 378, name: 'Regice', title: 'Coloso Glacial', type: 'ice', types: ['ice'], hp: 67500, spd: 66, dmg: 62, shotCd: 1.18, tier: 2 },
      { dex: 379, name: 'Registeel', title: 'Coloso de Acero', type: 'steel', types: ['steel'], hp: 71000, spd: 70, dmg: 62, shotCd: 1.18, tier: 2 },
      { dex: 380, name: 'Latias', title: 'Guardiana Eón', type: 'dragon', types: ['dragon', 'psychic'], hp: 63500, spd: 98, dmg: 58, shotCd: 0.98, tier: 2 },
      { dex: 381, name: 'Latios', title: 'Guardián Eón', type: 'dragon', types: ['dragon', 'psychic'], hp: 65500, spd: 100, dmg: 61, shotCd: 0.98, tier: 2 },
      { dex: 477, name: 'Dusknoir', title: 'Agente del Futuro', type: 'ghost', types: ['ghost'], hp: 72500, spd: 80, dmg: 64, shotCd: 1.04, tier: 2 },
      { dex: 480, name: 'Uxie', title: 'Guardián del Saber', type: 'psychic', types: ['psychic'], hp: 66500, spd: 88, dmg: 60, shotCd: 1.04, tier: 2 },
      { dex: 481, name: 'Mesprit', title: 'Guardiana Emocional', type: 'psychic', types: ['psychic'], hp: 66500, spd: 90, dmg: 60, shotCd: 1.04, tier: 2 },
      { dex: 482, name: 'Azelf', title: 'Guardián de Voluntad', type: 'psychic', types: ['psychic'], hp: 66000, spd: 94, dmg: 64, shotCd: 0.98, tier: 2 }
    ],
    3: [
      { dex: 382, name: 'Kyogre', title: 'Soberano Oceánico', type: 'water', types: ['water'], hp: 118000, spd: 76, dmg: 76, shotCd: 0.98, tier: 3 },
      { dex: 383, name: 'Groudon', title: 'Señor Sísmico', type: 'ground', types: ['ground'], hp: 126000, spd: 74, dmg: 79, shotCd: 0.98, tier: 3 },
      { dex: 249, name: 'Lugia', title: 'Guardián Abisal', type: 'psychic', types: ['psychic', 'flying'], hp: 120000, spd: 88, dmg: 74, shotCd: 0.98, tier: 3 },
      { dex: 250, name: 'Ho-Oh', title: 'Fénix Arcoíris', type: 'fire', types: ['fire', 'flying'], hp: 116000, spd: 86, dmg: 76, shotCd: 0.98, tier: 3 },
      { dex: 485, name: 'Heatran', title: 'Núcleo de Magma', type: 'fire', types: ['fire', 'steel'], hp: 124000, spd: 78, dmg: 79, shotCd: 0.98, tier: 3 },
      { dex: 488, name: 'Cresselia', title: 'Luz Lunar', type: 'psychic', types: ['psychic'], hp: 115000, spd: 90, dmg: 72, shotCd: 0.95, tier: 3 },
      { dex: 643, name: 'Reshiram', title: 'Llama Blanca', type: 'fire', types: ['dragon', 'fire'], hp: 123000, spd: 88, dmg: 82, shotCd: 0.95, tier: 3 },
      { dex: 644, name: 'Zekrom', title: 'Rayo Oscuro', type: 'electric', types: ['dragon', 'electric'], hp: 123000, spd: 88, dmg: 82, shotCd: 0.95, tier: 3 },
      { dex: 646, name: 'Kyurem', title: 'Dragón Glaciar', type: 'ice', types: ['dragon', 'ice'], hp: 130000, spd: 86, dmg: 85, shotCd: 0.95, tier: 3 }
    ],
    4: [
      { dex: 384, name: 'Rayquaza', title: 'Emperador Celeste', type: 'dragon', types: ['dragon', 'flying'], hp: 196000, spd: 94, dmg: 96, shotCd: 0.88, tier: 4 },
      { dex: 483, name: 'Dialga', title: 'Señor del Tiempo', type: 'steel', types: ['steel', 'dragon'], hp: 205000, spd: 84, dmg: 98, shotCd: 0.92, tier: 4 },
      { dex: 484, name: 'Palkia', title: 'Señor del Espacio', type: 'water', types: ['water', 'dragon'], hp: 202000, spd: 86, dmg: 98, shotCd: 0.92, tier: 4 },
      { dex: 487, name: 'Giratina', title: 'Monarca Distorsión', type: 'ghost', types: ['ghost', 'dragon'], hp: 214000, spd: 86, dmg: 96, shotCd: 0.88, tier: 4 },
      { dex: 486, name: 'Regigigas', title: 'Titán Continental', type: 'normal', types: ['normal'], hp: 226000, spd: 72, dmg: 105, shotCd: 0.98, tier: 4 },
      { dex: 491, name: 'Darkrai', title: 'Sombra de Pesadilla', type: 'dark', types: ['dark'], hp: 190000, spd: 98, dmg: 102, shotCd: 0.84, tier: 4 },
      { dex: 386, name: 'Deoxys', title: 'Entidad Cósmica', type: 'psychic', types: ['psychic'], hp: 186000, spd: 104, dmg: 104, shotCd: 0.82, tier: 4 },
      { dex: 635, name: 'Hydreigon', title: 'Dragón Brutal', type: 'dark', types: ['dark', 'dragon'], hp: 194000, spd: 92, dmg: 96, shotCd: 0.90, tier: 4 }
    ],
    5: [
      { dex: 150, name: 'Mewtwo', title: 'Ápice Psíquico', type: 'psychic', types: ['psychic'], hp: 292000, spd: 102, dmg: 116, shotCd: 0.80, tier: 5 },
      { dex: 716, name: 'Xerneas', title: 'Esencia Vital', type: 'fairy', types: ['fairy'], hp: 304000, spd: 94, dmg: 112, shotCd: 0.84, tier: 5 },
      { dex: 717, name: 'Yveltal', title: 'Alas del Ocaso', type: 'dark', types: ['dark', 'flying'], hp: 304000, spd: 96, dmg: 116, shotCd: 0.84, tier: 5 },
      { dex: 718, name: 'Zygarde', title: 'Núcleo del Orden', type: 'ground', types: ['dragon', 'ground'], hp: 318000, spd: 90, dmg: 116, shotCd: 0.84, tier: 5 },
      { dex: 791, name: 'Solgaleo', title: 'Emisario Solar', type: 'steel', types: ['psychic', 'steel'], hp: 308000, spd: 94, dmg: 118, shotCd: 0.84, tier: 5 },
      { dex: 792, name: 'Lunala', title: 'Emisaria Lunar', type: 'ghost', types: ['psychic', 'ghost'], hp: 308000, spd: 94, dmg: 118, shotCd: 0.84, tier: 5 },
      { dex: 800, name: 'Necrozma', title: 'Prisma Estelar', type: 'psychic', types: ['psychic'], hp: 326000, spd: 96, dmg: 122, shotCd: 0.80, tier: 5 },
      { dex: 888, name: 'Zacian', title: 'Espada Suprema', type: 'fairy', types: ['fairy', 'steel'], hp: 298000, spd: 106, dmg: 126, shotCd: 0.76, tier: 5 },
      { dex: 889, name: 'Zamazenta', title: 'Escudo Real', type: 'fighting', types: ['fighting', 'steel'], hp: 332000, spd: 96, dmg: 112, shotCd: 0.84, tier: 5 },
      { dex: 1007, name: 'Koraidon', title: 'Rey Escarlata', type: 'fighting', types: ['fighting', 'dragon'], hp: 312000, spd: 98, dmg: 122, shotCd: 0.80, tier: 5 },
      { dex: 1024, name: 'Terapagos', title: 'Núcleo Teracristal', type: 'normal', types: ['normal'], hp: 322000, spd: 92, dmg: 116, shotCd: 0.84, tier: 5 }
    ],
    6: [
      { dex: 890, name: 'Eternatus', title: 'Fase Difícil · Dinamax', type: 'poison', types: ['poison', 'dragon'], hp: 1050000, spd: 100, dmg: 235, shotCd: 0.72, tier: 6 },
      { dex: 493, name: 'Arceus', title: 'Boss Final · Deidad', type: 'normal', types: ['normal'], hp: 1750000, spd: 106, dmg: 310, shotCd: 0.62, tier: 6, requiresEternatus: true }
    ]
  };
  const FUSED_TIERS = {
    1: [
      { dex: 144, dex2: 145, fused: true, tier: 1, name: 'Articuno × Zapdos', title: 'Fusión Crio-Tormenta', type: 'ice', type2: 'electric', types: ['ice', 'electric'], hp: 72000, spd: 92, dmg: 60, shotCd: 0.92 },
      { dex: 244, dex2: 243, fused: true, tier: 1, name: 'Entei × Raikou', title: 'Fusión Magma Voltaico', type: 'fire', type2: 'electric', types: ['fire', 'electric'], hp: 76000, spd: 94, dmg: 62, shotCd: 0.92 },
      { dex: 149, dex2: 248, fused: true, tier: 1, name: 'Dragonite × Tyranitar', title: 'Fusión Coloso Dracónido', type: 'dragon', type2: 'rock', types: ['dragon', 'rock'], hp: 81000, spd: 84, dmg: 65, shotCd: 0.95 }
    ],
    2: [
      { dex: 381, dex2: 380, fused: true, tier: 2, name: 'Latios × Latias', title: 'Fusión Dualidad Eón', type: 'dragon', type2: 'psychic', types: ['dragon', 'psychic'], hp: 126000, spd: 100, dmg: 76, shotCd: 0.86 },
      { dex: 377, dex2: 379, fused: true, tier: 2, name: 'Regirock × Registeel', title: 'Fusión Titán Blindado', type: 'rock', type2: 'steel', types: ['rock', 'steel'], hp: 138000, spd: 72, dmg: 78, shotCd: 0.96 },
      { dex: 477, dex2: 378, fused: true, tier: 2, name: 'Dusknoir × Regice', title: 'Fusión Espectro Glacial', type: 'ghost', type2: 'ice', types: ['ghost', 'ice'], hp: 132000, spd: 78, dmg: 78, shotCd: 0.90 }
    ],
    3: [
      { dex: 382, dex2: 383, fused: true, tier: 3, name: 'Kyogre × Groudon', title: 'Fusión Cataclismo Primigenio', type: 'water', type2: 'ground', types: ['water', 'ground'], hp: 225000, spd: 80, dmg: 96, shotCd: 0.84 },
      { dex: 643, dex2: 644, fused: true, tier: 3, name: 'Reshiram × Zekrom', title: 'Fusión Dragón Yin-Yang', type: 'fire', type2: 'electric', types: ['fire', 'electric'], hp: 220000, spd: 92, dmg: 98, shotCd: 0.82 },
      { dex: 249, dex2: 250, fused: true, tier: 3, name: 'Lugia × Ho-Oh', title: 'Fusión Fénix Abisal', type: 'psychic', type2: 'fire', types: ['psychic', 'fire'], hp: 218000, spd: 90, dmg: 96, shotCd: 0.84 },
      { dex: 646, dex2: 485, fused: true, tier: 3, name: 'Kyurem × Heatran', title: 'Fusión Núcleo Térmico', type: 'ice', type2: 'steel', types: ['ice', 'steel'], hp: 230000, spd: 86, dmg: 100, shotCd: 0.84 }
    ],
    4: [
      { dex: 483, dex2: 484, fused: true, tier: 4, name: 'Dialga × Palkia', title: 'Fusión Espacio-Tiempo', type: 'steel', type2: 'water', types: ['steel', 'water'], hp: 365000, spd: 88, dmg: 118, shotCd: 0.78 },
      { dex: 384, dex2: 487, fused: true, tier: 4, name: 'Rayquaza × Giratina', title: 'Fusión Emperador Distorsión', type: 'dragon', type2: 'ghost', types: ['dragon', 'ghost'], hp: 375000, spd: 94, dmg: 120, shotCd: 0.76 },
      { dex: 491, dex2: 386, fused: true, tier: 4, name: 'Darkrai × Deoxys', title: 'Fusión Pesadilla Cósmica', type: 'dark', type2: 'psychic', types: ['dark', 'psychic'], hp: 348000, spd: 102, dmg: 122, shotCd: 0.74 }
    ],
    5: [
      { dex: 888, dex2: 889, fused: true, tier: 5, name: 'Zacian × Zamazenta', title: 'Fusión Suprema · Espada y Escudo', type: 'fairy', type2: 'fighting', types: ['fairy', 'fighting'], hp: 520000, spd: 104, dmg: 144, shotCd: 0.72 },
      { dex: 791, dex2: 792, fused: true, tier: 5, name: 'Solgaleo × Lunala', title: 'Fusión Suprema · Eclipse Astral', type: 'steel', type2: 'ghost', types: ['steel', 'ghost'], hp: 510000, spd: 98, dmg: 142, shotCd: 0.74 },
      { dex: 716, dex2: 717, fused: true, tier: 5, name: 'Xerneas × Yveltal', title: 'Fusión Suprema · Vida y Ocaso', type: 'fairy', type2: 'dark', types: ['fairy', 'dark'], hp: 515000, spd: 98, dmg: 142, shotCd: 0.74 },
      { dex: 150, dex2: 800, fused: true, tier: 5, name: 'Mewtwo × Necrozma', title: 'Fusión Suprema · Prisma Ápice', type: 'psychic', type2: 'dragon', types: ['psychic', 'dragon'], hp: 540000, spd: 102, dmg: 148, shotCd: 0.70 }
    ]
  };
  const CYCLE_LEN = 16;
  const FUSION_ROUND_TIER = { 3: 1, 6: 2, 9: 3, 12: 4, 14: 5 };
  const BOSS_ETERNATUS = BOSS_TIERS[6][0];
  const BOSS_ARCEUS = BOSS_TIERS[6][1];

  function allNormalBosses() {
    const out = [];
    for (let t = 1; t <= 5; t++) out.push(...(BOSS_TIERS[t] || []));
    return out;
  }

  function makeFusedBoss(dex1, dex2) {
    for (let t = 1; t <= 5; t++) {
      const hit = (FUSED_TIERS[t] || []).find(f => f.dex === dex1 && f.dex2 === dex2);
      if (hit) return hit;
    }
    const all = allNormalBosses();
    const a = all.find(b => b.dex === dex1) || BOSS_TIERS[1][0];
    const b = all.find(b => b.dex === dex2) || BOSS_TIERS[2][0];
    const t1 = a.type || (a.types && a.types[0]) || 'normal';
    const t2 = b.type || (b.types && b.types[0]) || 'normal';
    const types = Array.from(new Set([t1, t2, ...(a.types || []), ...(b.types || [])])).slice(0, 3);
    const tier = Math.max(a.tier || 1, b.tier || 1);
    return {
      dex: a.dex,
      dex2: b.dex,
      fused: true,
      tier,
      name: `${a.name} × ${b.name}`,
      title: `Fusión ${a.title.split(' ')[0]} & ${b.title.split(' ')[0]}`,
      type: t1,
      type2: t2,
      types,
      hp: Math.round((a.hp + b.hp) * 0.86),
      spd: Math.round(Math.max(a.spd, b.spd) * 1.04),
      dmg: Math.round(Math.max(a.dmg, b.dmg) * 1.18),
      shotCd: Math.max(0.76, Math.min(a.shotCd || 1.1, b.shotCd || 1.1) * 0.92)
    };
  }

  function findBoss(code) {
    const n = Number(code || 0);
    if (n >= 10000) {
      return makeFusedBoss(Math.floor(n / 10000), n % 10000);
    }
    for (const t in BOSS_TIERS) {
      const found = BOSS_TIERS[t].find(b => b.dex === n);
      if (found) return found;
    }
    return BOSS_TIERS[1][0];
  }

  const REWARD_DELAY_MS = 520;
  const MOVE_KIND_NAME = {
    melee: 'Cuerpo a cuerpo',
    dash: 'Embestida',
    buff: 'Potenciación',
    projectile: 'Proyectil',
    cone: 'Abanico',
    orbit: 'Órbita',
    nova: 'Onda 360°',
    beam: 'Rayo',
    boomerang: 'Bumerán',
    aura: 'Aura',
    chain: 'Cadena',
    trail: 'Rastro',
    mine: 'Trampa',
    meteor: 'Meteoro',
    turret: 'Torreta'
  };

  let active = false;
  let coopMode = false;
  let coopIsHost = false;
  let coopPlayerCount = 1;
  let currentRound = 1;
  let currentBoss = null;
  let bossEntity = null;
  let activeFighter = null;
  let bossesDefeated = 0;
  let earnedCoins = 0;
  let earnedT1 = 0;
  let earnedT10 = 0;
  let startTime = 0;
  let eternatusSecs = 0;
  let arceusSecs = 0;
  let nextBossOptions = [];
  let rewardTimer = null;

  function clearRewardTimer() {
    if (rewardTimer) {
      clearTimeout(rewardTimer);
      rewardTimer = null;
    }
  }

  function clearHostileProjectiles() {
    if (!G.Projectiles || !G.Projectiles.all) return;
    const list = G.Projectiles.all();
    for (let i = list.length - 1; i >= 0; i--) {
      if (!list[i].friendly) list.splice(i, 1);
    }
  }

  function initPlayerForArena(seed) {
    const fighter = G.Profile.getFighterConfig();
    activeFighter = fighter;

    G.UI.hideAll();
    G.UI.chrome(false);
    G.FX.clear();
    G.Projectiles.clear();
    G.Combat.clearFields();
    G.EnemyMgr.clear();
    G.Pickups.clear();
    G.Spawner.reset();
    G.Hazards.clear();

    G.World.reset(seed || Math.floor(Math.random() * 1e6));
    const perks = { hp: 0, atkMul: 1, spdMul: 1, cdMul: fighter.cdMul, dmgReduce: fighter.dmgReduce, regen: fighter.regen };
    const pl = new G.Player(fighter.mon, perks, fighter.shiny);
    pl.maxHp = fighter.hp;
    pl.hp = pl.maxHp;
    pl.baseAtk = fighter.atk;
    pl.baseSpd = fighter.spd;
    pl.moves = [];
    fighter.moves.forEach(mId => pl.addMove(mId));
    pl.setActive(0);

    G.Sprites.preload([fighter.dex], 8000, fighter.shiny);
    G.Game.setPlayer(pl);
    G.Camera.x = ARENA_X;
    G.Camera.y = ARENA_Y + 220;
    G.Camera.shake = 0;
    return pl;
  }

  function startRun() {
    if (G.Profile.banned) {
      G.UI.toast('Tu cuenta está baneada');
      return;
    }
    clearRewardTimer();
    coopMode = false;
    coopIsHost = true;
    coopPlayerCount = 1;
    active = true;
    currentRound = 1;
    bossesDefeated = 0;
    earnedCoins = 0;
    earnedT1 = 0;
    earnedT10 = 0;
    startTime = performance.now();
    eternatusSecs = 0;
    arceusSecs = 0;

    initPlayerForArena();
    currentBoss = pickBossForRound(currentRound);
    setupArenaAndSpawn(currentBoss, false);
    G.Game.setState('playing');
  }

  function startCoopRun(ctx) {
    clearRewardTimer();
    coopMode = true;
    coopIsHost = !!ctx.isHost;
    coopPlayerCount = Math.max(1, ctx.playerCount || 1);
    active = true;
    currentRound = ctx.round || 1;
    bossesDefeated = 0;
    earnedCoins = 0;
    earnedT1 = 0;
    earnedT10 = 0;
    startTime = performance.now();
    eternatusSecs = 0;
    arceusSecs = 0;

    initPlayerForArena(ctx.seed || 4242);
    currentBoss = ctx.bossDef || pickBossForRound(currentRound);
    setupArenaAndSpawn(currentBoss, !coopIsHost);
    G.Game.setState('playing');
  }

  function poolForRound(round) {
    const r = ((round - 1) % CYCLE_LEN) + 1;
    if (r === 15) return [BOSS_ETERNATUS];
    if (r === 16) return [BOSS_ARCEUS];
    const fTier = FUSION_ROUND_TIER[r];
    if (fTier) {
      const pool = FUSED_TIERS[fTier] || FUSED_TIERS[1];
      if (round > CYCLE_LEN) {
        const dynA = G.U.pick(BOSS_TIERS[Math.min(5, fTier)] || BOSS_TIERS[3]);
        const dynB = G.U.pick(BOSS_TIERS[Math.min(5, Math.max(1, fTier))] || BOSS_TIERS[4]);
        if (dynA && dynB && dynA.dex !== dynB.dex) {
          return [...pool, makeFusedBoss(dynA.dex, dynB.dex)];
        }
      }
      return pool;
    }
    const tier = Math.min(5, Math.ceil(r / 3));
    return BOSS_TIERS[tier] || BOSS_TIERS[1];
  }

  function pickBossForRound(round, slainBoss = null) {
    if (slainBoss && slainBoss.dex === 890) return BOSS_ARCEUS;
    const pool = poolForRound(round);
    return G.U.pick(pool);
  }

  function pickNextOptions(nextRound, slainBoss = null) {
    if (slainBoss && slainBoss.dex === 890) return [BOSS_ARCEUS];
    const pool = poolForRound(nextRound);
    if (pool.length <= 2) return pool;
    return G.U.pickN(pool, 2);
  }

  function setupArenaAndSpawn(bossDef, asRemote = false) {
    const pl = G.Game.player;
    G.Projectiles.clear();
    G.Combat.clearFields();
    G.Hazards.clear();
    G.EnemyMgr.clear();

    G.World.setArena({ tx: ARENA_TX, ty: ARENA_TY, r: ARENA_R, type: bossDef.type || 'normal' });
    G.World.setBiome(G.Tiles.arenaBiome(bossDef.type || 'normal'), true);
    G.Weather.reset();
    const th = G.Tiles.ARENA_THEMES[bossDef.type || 'normal'];
    if (th && th.weather) G.Weather.force(th.weather, 9999);

    if (pl) {
      pl.x = ARENA_X;
      pl.y = ARENA_Y + TS * 5;
      pl.dashCd = 0;
      G.Camera.x = pl.x;
      G.Camera.y = pl.y;
    }

    const isSpecial = bossDef.dex === 890 || bossDef.dex === 493;
    const loopIdx = Math.floor((currentRound - 1) / CYCLE_LEN);
    const cycleRound = ((currentRound - 1) % CYCLE_LEN) + 1;
    const hpMult = isSpecial
      ? (1 + loopIdx * 1.45)
      : (1 + (cycleRound - 1) * 0.16 + loopIdx * 1.85);
    const dmgMult = isSpecial
      ? (1 + loopIdx * 0.55)
      : (1 + (cycleRound - 1) * 0.09 + loopIdx * 0.75);
    const spdMult = 1 + Math.min(0.55, (currentRound - 1) * 0.025);
    const coopHpScale = coopMode ? (1 + 0.82 * (coopPlayerCount - 1)) : 1;
    const scaledHp = Math.round(bossDef.hp * hpMult * coopHpScale)
      + (isSpecial ? 0 : Math.round(loopIdx * 520000 * coopHpScale));
    const scaledDmg = Math.round(bossDef.dmg * dmgMult);

    const enemyDef = {
      dex: bossDef.dex,
      dex2: bossDef.dex2 || 0,
      fused: !!(bossDef.fused && bossDef.dex2),
      type: bossDef.type || 'normal',
      type2: bossDef.type2 || null,
      types: bossDef.types ? bossDef.types.slice() : null,
      name: bossDef.name,
      tier: bossDef.tier || 1,
      hp: scaledHp,
      spd: Math.round(bossDef.spd * spdMult),
      dmg: scaledDmg,
      xp: 1200,
      behavior: bossDef.dex === 890 ? 'ranged' : 'charger',
      shotDmg: Math.round(scaledDmg * (bossDef.dex === 493 ? 0.96 : bossDef.fused ? 0.88 : 0.84)),
      shotCd: Math.max(0.62, (bossDef.shotCd || 1.15) * (loopIdx > 0 ? 0.9 : 1)),
      range: 420
    };

    bossEntity = new G.Enemy(enemyDef, ARENA_X, ARENA_Y - TS * 4, { hp: 1, spd: 1, dmg: 1 }, true);
    bossEntity.legend = true;
    bossEntity.flying = false;
    bossEntity.bossTitle = bossDef.title;
    if (asRemote) {
      bossEntity.remote = true;
      bossEntity.net = { x: bossEntity.x, y: bossEntity.y, vx: 0, vy: 0, age: 0, dir: 0, anim: 0, st: 0 };
    }
    G.EnemyMgr.add(bossEntity);

    const preloadDex = bossDef.fused && bossDef.dex2 ? [bossDef.dex, bossDef.dex2] : [bossDef.dex];
    G.Sprites.preload(preloadDex, 8000, false);
    const flashCol = bossDef.dex === 493 ? '#fff2a6'
      : bossDef.dex === 890 ? '#c47bff'
      : bossDef.fused ? '#d98cff'
      : '#ffd23f';
    G.Game.flash(flashCol, 0.8);
    G.Camera.kick(bossDef.fused ? 1.35 : 1.2);
    G.Audio.sfx('boss');
    G.Audio.music((currentRound >= 9 || (bossDef.fused && bossDef.tier >= 3) || isSpecial) ? 'rift' : 'boss');

    const bannerText = bossDef.dex === 493
      ? `RONDA ${currentRound} · BOSS FINAL · ¡ARCEUS!`
      : bossDef.dex === 890
        ? `RONDA ${currentRound} · FASE DIFÍCIL · ¡ETERNATUS!`
        : bossDef.fused
          ? `${coopMode ? 'CO-OP · ' : ''}RONDA ${currentRound} · JEFE FUSIONADO · ¡${bossDef.name.toUpperCase()}!`
          : `${coopMode ? 'CO-OP · ' : ''}GUANTELETE RONDA ${currentRound} · ¡${bossDef.name.toUpperCase()}!`;
    G.Spawner.say(bannerText, 3.8, true);
  }

  function update(dt, pl) {
    if (!active) return;
    keepEntitiesInsideArena(pl);
    if (bossEntity && bossEntity.dead) {
      onBossSlain();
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

  function grantBossSpoils(bossDef) {
    const tier = (bossDef && bossDef.tier) || Math.min(5, Math.ceil((((currentRound - 1) % CYCLE_LEN) + 1) / 3));
    if (bossDef && bossDef.dex === 493) {
      earnedCoins += 1600 + (coopMode ? 500 : 0);
      earnedT1 += 6;
      earnedT10 += 3;
      return;
    }
    if (bossDef && bossDef.dex === 890) {
      earnedCoins += 750 + (coopMode ? 240 : 0);
      earnedT1 += 3;
      earnedT10 += 1;
      return;
    }
    const baseCoins = 115 * tier + currentRound * 16 + (coopMode ? 50 : 0);
    if (bossDef && bossDef.fused) {
      earnedCoins += Math.round(baseCoins * 1.45);
      earnedT1 += 2;
      if (tier >= 4) earnedT10 += 1;
      return;
    }
    earnedCoins += baseCoins;
    earnedT1 += 1;
  }

  function submitRunSnapshot(elapsedSecs, roundVal, defeatedVal) {
    if (!G.Profile || !G.Profile.online || !G.Supabase || !G.Supabase.ready) return;
    if (!elapsedSecs || elapsedSecs < 1) return;
    const f = activeFighter || G.Profile.getFighterConfig();
    G.Supabase.submitBossRun({
      name: G.Profile.name || 'Entrenador',
      dex: f.dex,
      shiny: !!f.shiny,
      stars: f.stars || 1,
      isCoop: !!coopMode,
      secs: elapsedSecs,
      round: Math.max(1, roundVal || currentRound),
      bosses: Math.max(0, defeatedVal != null ? defeatedVal : bossesDefeated),
      eternatusSecs,
      arceusSecs
    }).catch(() => {});
  }

  function onBossSlain() {
    if (!bossEntity) return;
    const slainEntity = bossEntity;
    const slainBoss = currentBoss;
    const bx = slainEntity.x || ARENA_X;
    const by = slainEntity.y || ARENA_Y;
    bossEntity = null;

    bossesDefeated++;
    grantBossSpoils(slainBoss);
    const nowSecs = Math.max(1, Math.round((performance.now() - startTime) / 1000));
    if (slainBoss && slainBoss.dex === 890) {
      if (!eternatusSecs || nowSecs < eternatusSecs) eternatusSecs = nowSecs;
      G.Profile.markBossSpecial(890);
      submitRunSnapshot(nowSecs, currentRound, bossesDefeated);
    }
    if (slainBoss && slainBoss.dex === 493) {
      if (!arceusSecs || nowSecs < arceusSecs) arceusSecs = nowSecs;
      G.Profile.markBossSpecial(493);
      submitRunSnapshot(nowSecs, currentRound, bossesDefeated);
    }

    // Limpia amenazas en curso y protege al jugador durante el breve festejo
    clearHostileProjectiles();
    if (G.Hazards && G.Hazards.clear) G.Hazards.clear();

    if (coopMode && coopIsHost && G.BossCoop && G.BossCoop.hostBossDefeated) {
      G.BossCoop.hostBossDefeated(slainBoss, currentRound, slainEntity);
    }

    const burstCol = slainBoss && slainBoss.dex === 493 ? '#fff2a6'
      : slainBoss && slainBoss.dex === 890 ? '#c47bff'
      : slainBoss && slainBoss.fused ? '#e18dff'
      : '#ffd23f';
    G.Audio.sfx('bossDown');
    G.Camera.kick(1.3);
    G.FX.burst(bx, by - 16, burstCol, 42, 320);
    G.FX.ring(bx, by, 16, 170, burstCol, 0.45, 5);
    if (G.Game.flash) G.Game.flash(burstCol, 0.28);
    if (slainBoss && G.Spawner && G.Spawner.say) {
      G.Spawner.say(slainBoss.fused ? `¡FUSIÓN ${slainBoss.name.toUpperCase()} DERROTADA!` : `¡${slainBoss.name.toUpperCase()} DERROTADO!`, 1.6, true);
    }

    const pl = G.Game.player;
    let lvlInfo = null;
    if (pl) {
      if (pl.dead) pl.revive(coopMode ? 0.7 : 0.55);
      pl.invuln = Math.max(pl.invuln || 0, 1.5);
      lvlInfo = pl.levelUpBoss();
    }

    clearRewardTimer();
    rewardTimer = setTimeout(() => {
      rewardTimer = null;
      if (!active) return;
      openRewardRoom(slainBoss, lvlInfo);
    }, REWARD_DELAY_MS);
  }

  function coopAdvanceToRound(nextRound, nextBoss) {
    if (!active) return;
    clearRewardTimer();
    hideRewardUI();
    currentRound = nextRound;
    currentBoss = nextBoss;
    const pl = G.Game.player;
    if (pl && pl.dead) pl.revive(0.7);
    setupArenaAndSpawn(currentBoss, !coopIsHost);
    G.Game.setState('playing');
  }

  function coopApplyMatchEnd(overData) {
    if (!active) return;
    clearRewardTimer();
    hideRewardUI();
    showDefeatScreen(overData);
  }

  // ---------------- Sala de Recompensas: Nivel + Ataque + Forja de Fusión ----------------

  function canEvolveMove(m) {
    return !!(m && !m.fused && !m.evolved && m.def && m.lvl >= m.def.maxLvl && G.Moves && G.Moves.EVO && G.Moves.EVO[m.id]);
  }

  function isMoveUpgradable(m) {
    return !!(m && !m.fused && m.def && (m.lvl < m.def.maxLvl || canEvolveMove(m)));
  }

  function upgradeStatLine(m, isEvo) {
    if (isEvo) {
      const info = G.Moves.evoInfo ? G.Moves.evoInfo(m) : null;
      return (info && info.text) || 'Potencia máxima + efecto maestro';
    }
    if (G.Moves.nextUpText) {
      const txt = G.Moves.nextUpText(m);
      if (txt) return txt;
    }
    const up = m.def && m.def.ups && m.def.ups[m.lvl - 1];
    return (up && (up.t || up.d)) || '+Potencia';
  }

  function buildAttackCards(pl) {
    const list = [];
    const usedIds = new Set();
    const usedItems = new Set();
    const usedTactical = new Set();

    const kindLabel = k => MOVE_KIND_NAME[k] || k || 'Ataque';
    const typeLabel = t => (G.U && G.U.TYPE_NAME && G.U.TYPE_NAME[t]) || t || 'Normal';
    const typeColor = t => (G.U && G.U.TYPE_COLOR && G.U.TYPE_COLOR[t]) || '#ffd23f';

    // 1. Nuevo ataque para añadir al repertorio (del Pokémon o del catálogo ofensivo)
    const ownPool = G.Moves.poolFor(pl.mon).filter(id => !pl.hasMove(id) && G.Moves.BY_ID[id] && G.Moves.BY_ID[id].kind !== 'buff');
    const allAttackIds = Object.keys(G.Moves.BY_ID).filter(id => !pl.hasMove(id) && G.Moves.BY_ID[id].kind !== 'buff');

    if (pl.moves.length < pl.maxMoves) {
      const pickPool = ownPool.length ? ownPool : allAttackIds;
      const moveId = G.U.pick(pickPool);
      if (moveId) {
        usedIds.add(moveId);
        const mDef = G.Moves.BY_ID[moveId];
        list.push({
          kind: 'new-move',
          moveId,
          title: mDef.name,
          tag: 'NUEVO ATAQUE · ' + typeLabel(mDef.type),
          color: typeColor(mDef.type),
          statLine: `${kindLabel(mDef.kind)} · Daño ${mDef.dmg || 14}`,
          apply: p => p.addMove(moveId)
        });
      }
    }

    // 2. Mejorar o Evolucionar un ataque que NO haya llegado a su límite real
    const upgradable = pl.moves.filter(isMoveUpgradable);
    if (upgradable.length) {
      const targetMove = G.U.pick(upgradable);
      const isEvo = targetMove.lvl >= targetMove.def.maxLvl && canEvolveMove(targetMove);
      const nextLv = Math.min(targetMove.def.maxLvl, targetMove.lvl + 1);
      list.push({
        kind: isEvo ? 'evolve-move' : 'up-move',
        moveId: targetMove.iconId || targetMove.id,
        refMoveId: targetMove.id,
        title: isEvo ? `${targetMove.name} ★` : `${targetMove.name} Nv.${nextLv}/${targetMove.def.maxLvl}`,
        tag: isEvo ? 'EVOLUCIÓN FINAL' : (nextLv >= targetMove.def.maxLvl ? 'NIVEL MÁXIMO' : 'MEJORA'),
        color: isEvo ? '#ffd23f' : '#5fe08a',
        statLine: upgradeStatLine(targetMove, isEvo),
        apply: () => {
          if (isEvo) {
            if (canEvolveMove(targetMove)) G.Moves.evolve(targetMove);
          } else if (targetMove.lvl < targetMove.def.maxLvl) {
            G.Moves.levelUp(targetMove);
          }
        }
      });
    }

    // 3. Tercer hueco: otro ataque nuevo para facilitar fusiones, o segunda mejora sin repetir ataques al máximo
    if (list.length < 3 && pl.moves.length < pl.maxMoves) {
      const restPool = allAttackIds.filter(id => !usedIds.has(id));
      const moveId2 = G.U.pick(restPool);
      if (moveId2) {
        usedIds.add(moveId2);
        const mDef = G.Moves.BY_ID[moveId2];
        list.push({
          kind: 'new-move',
          moveId: moveId2,
          title: mDef.name,
          tag: 'NUEVO ATAQUE · ' + typeLabel(mDef.type),
          color: typeColor(mDef.type),
          statLine: `${kindLabel(mDef.kind)} · Daño ${mDef.dmg || 14}`,
          apply: p => p.addMove(moveId2)
        });
      }
    }

    if (list.length < 3) {
      const otherUp = pl.moves.filter(m => isMoveUpgradable(m) && !list.some(c => c.refMoveId === m.id));
      if (otherUp.length) {
        const tm = G.U.pick(otherUp);
        const isEvo = tm.lvl >= tm.def.maxLvl && canEvolveMove(tm);
        const nextLv = Math.min(tm.def.maxLvl, tm.lvl + 1);
        list.push({
          kind: isEvo ? 'evolve-move' : 'up-move',
          moveId: tm.iconId || tm.id,
          refMoveId: tm.id,
          title: isEvo ? `${tm.name} ★` : `${tm.name} Nv.${nextLv}/${tm.def.maxLvl}`,
          tag: isEvo ? 'EVOLUCIÓN FINAL' : (nextLv >= tm.def.maxLvl ? 'NIVEL MÁXIMO' : 'MEJORA'),
          color: isEvo ? '#ffd23f' : '#5fe08a',
          statLine: upgradeStatLine(tm, isEvo),
          apply: () => {
            if (isEvo) {
              if (canEvolveMove(tm)) G.Moves.evolve(tm);
            } else if (tm.lvl < tm.def.maxLvl) {
              G.Moves.levelUp(tm);
            }
          }
        });
      }
    }

    // 4. Cuando los ataques ya están al máximo, ofrecer Reliquias y mejoras tácticas acotadas (sin subir ataques infinitamente)
    const tacticalPool = [
      {
        id: 't-guard',
        itemId: 'assaultvest',
        title: 'Coraza de Arena',
        tag: 'DEFENSA TÁCTICA',
        color: '#4fb4ff',
        statLine: '+6% Reducción de daño (máx. 55%) · +30% Curación',
        can: p => (p.dmgReduce || 0) < 0.55,
        apply: p => {
          p.dmgReduce = Math.min(0.55, (p.dmgReduce || 0) + 0.06);
          p.heal(p.maxHp * 0.30);
        }
      },
      {
        id: 't-vigor',
        itemId: 'leftovers',
        title: 'Vigor de Titán',
        tag: 'SUPERVIVENCIA',
        color: '#5fe08a',
        statLine: '+14% PV máx. · Curación del 50%',
        can: () => true,
        apply: p => {
          const extra = Math.max(80, Math.round(p.maxHp * 0.14));
          p.addMaxHp(extra);
          p.heal(p.maxHp * 0.50);
        }
      },
      {
        id: 't-cd',
        itemId: 'quickclaw',
        title: 'Reflejos de Combate',
        tag: 'AGILIDAD',
        color: '#ffd23f',
        statLine: '-7% Recarga global (máx. 45%) · Esquiva lista',
        can: p => (p.cdMul || 1) > 0.56,
        apply: p => {
          p.cdMul = Math.max(0.55, Number(((p.cdMul || 1) * 0.93).toFixed(3)));
          p.dashCd = 0;
        }
      },
      {
        id: 't-spd',
        itemId: 'choicescarf',
        title: 'Paso Ligero',
        tag: 'MOVILIDAD',
        color: '#7fe0ff',
        statLine: '+8% Velocidad (máx. +55%) · +25% Curación',
        can: p => (p.spdMul || 1) < 1.55,
        apply: p => {
          p.spdMul = Math.min(1.55, Number(((p.spdMul || 1) + 0.08).toFixed(2)));
          p.heal(p.maxHp * 0.25);
        }
      },
      {
        id: 't-heal',
        itemId: 'shellbell',
        title: 'Baya Revitalizante',
        tag: 'CURACIÓN TOTAL',
        color: '#5fe08a',
        statLine: 'Recupera 100% PV · +1.2 PV/s regeneración',
        can: () => true,
        apply: p => {
          p.regenFlat = Math.min(12, (p.regenFlat || 0) + 1.2);
          p.heal(p.maxHp);
        }
      }
    ];

    const itemPool = ['leftovers', 'quickclaw', 'focussash', 'lifeorb', 'shellbell', 'assaultvest', 'choicescarf'];
    let offeredItem = false;

    while (list.length < 3) {
      if (!offeredItem) {
        offeredItem = true;
        const availItems = itemPool.filter(i => i !== pl.item && !usedItems.has(i));
        const itemId = G.U.pick(availItems.length ? availItems : itemPool) || 'lifeorb';
        usedItems.add(itemId);
        const itemDef = G.Items.BY[itemId];
        list.push({
          kind: 'item',
          itemId,
          title: itemDef.name,
          tag: 'RELIQUIA',
          color: '#ffd23f',
          statLine: itemDef.desc,
          apply: p => p.equip(itemId)
        });
        continue;
      }

      const availTac = tacticalPool.filter(t => !usedTactical.has(t.id) && t.can(pl));
      const tac = G.U.pick(availTac.length ? availTac : tacticalPool.filter(t => !usedTactical.has(t.id)));
      if (tac) {
        usedTactical.add(tac.id);
        list.push({
          kind: 'tactical',
          itemId: tac.itemId,
          title: tac.title,
          tag: tac.tag,
          color: tac.color,
          statLine: tac.statLine,
          apply: tac.apply
        });
      } else {
        const fallbackId = G.U.pick(itemPool.filter(i => !usedItems.has(i))) || 'focussash';
        usedItems.add(fallbackId);
        const itemDef = G.Items.BY[fallbackId];
        list.push({
          kind: 'item',
          itemId: fallbackId,
          title: itemDef.name,
          tag: 'RELIQUIA',
          color: '#ffd23f',
          statLine: itemDef.desc,
          apply: p => p.equip(fallbackId)
        });
      }
    }

    return list.slice(0, 3);
  }

  let activeRewardPick = null;
  let activeRewardGo = null;

  function openRewardRoom(slainBoss, lvlInfo) {
    G.Game.setState('paused');
    const isGuest = coopMode && !coopIsHost;
    nextBossOptions = isGuest ? [] : pickNextOptions(currentRound + 1, slainBoss);

    const pl = G.Game.player;
    const cards = buildAttackCards(pl);

    showRewardUI(pl, slainBoss, lvlInfo, cards, nextBossOptions, isGuest, (chosenNextBoss) => {
      if (isGuest) return;
      currentRound++;
      currentBoss = chosenNextBoss || nextBossOptions[0] || pickBossForRound(currentRound, slainBoss);

      hideRewardUI();
      if (coopMode && coopIsHost) {
        G.BossCoop.hostNextRound(currentRound, currentBoss);
      }
      setupArenaAndSpawn(currentBoss, false);
      G.Game.setState('playing');
    });
  }

  function showRewardUI(pl, slainBoss, lvlInfo, cards, bossOptions, isGuest, onLaunchNext) {
    const el = document.getElementById('scr-reward');
    if (!el) return;

    let selectedBoss = bossOptions[0] || null;
    let cardPicked = false;
    let fusedDone = false;
    let selA = -1, selB = -1;

    const sub = document.getElementById('reward-sub');
    if (sub) {
      const slainTxt = slainBoss ? `${slainBoss.name} derrotado` : `Ronda ${currentRound}`;
      sub.textContent = `Ronda ${currentRound} · ${slainTxt}`;
    }

    const lvlPill = document.getElementById('reward-lvl-banner');
    if (lvlPill && pl) {
      const hpG = lvlInfo ? lvlInfo.hpGain : 0;
      lvlPill.innerHTML = `
        <span class="lvl-up-tag">SUBIDA DE NIVEL · Nv. ${pl.level}</span>
        <span class="lvl-up-stats">${hpG ? `+${hpG} PV máx. · ` : ''}+7% ATQ · Curación</span>
      `;
    }

    const cardsContainer = document.getElementById('reward-cards');
    const goBtn = document.getElementById('btn-reward-go');
    const waitNote = document.getElementById('reward-coop-wait');

    function syncReadyState() {
      if (isGuest) {
        if (goBtn) goBtn.classList.add('hidden');
        if (waitNote) {
          waitNote.classList.remove('hidden');
          waitNote.textContent = cardPicked ? 'Listo · Esperando al anfitrión…' : 'Elige un ataque y fusiona mientras el anfitrión avanza…';
        }
      } else {
        if (waitNote) waitNote.classList.add('hidden');
        if (goBtn) {
          goBtn.classList.remove('hidden');
          goBtn.disabled = !cardPicked;
          const nextName = selectedBoss && selectedBoss.dex === 493
            ? `COMBATE FINAL · ARCEUS · RONDA ${currentRound + 1}`
            : selectedBoss && selectedBoss.dex === 890
              ? `FASE DIFÍCIL · ETERNATUS · RONDA ${currentRound + 1}`
              : selectedBoss && selectedBoss.fused
                ? `JEFE FUSIONADO · RONDA ${currentRound + 1}`
                : `SIGUIENTE JEFE · RONDA ${currentRound + 1}`;
          goBtn.textContent = cardPicked ? nextName : 'ELIGE UN ATAQUE ARRIBA';
        }
      }
    }

    function renderFusionForge() {
      const box = document.getElementById('reward-fusion');
      if (!box || !pl) return;
      const slotsEl = document.getElementById('fusion-slots');
      const prevEl = document.getElementById('fusion-preview');
      const fuseBtn = document.getElementById('btn-do-fusion');
      if (!slotsEl || !prevEl || !fuseBtn) return;

      slotsEl.innerHTML = '';
      pl.moves.forEach((m, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        const isSel = idx === selA || idx === selB;
        const locked = fusedDone || m.fused;
        const col = G.U.TYPE_COLOR[m.type] || '#ffd23f';
        btn.className = 'fuse-slot' + (isSel ? ' sel' : '') + (m.fused ? ' is-fused' : '') + (locked ? ' disabled' : '');
        btn.style.setProperty('--slot-c', col);
        const iconsHtml = m.fused && m.iconId2
          ? `${G.Icons.html('move:' + m.iconId, 20)}${G.Icons.html('move:' + m.iconId2, 20)}`
          : G.Icons.html('move:' + (m.iconId || m.id), 24);
        const lvLabel = m.fused
          ? 'FUSIONADO'
          : (m.lvl >= (m.def ? m.def.maxLvl : 5) && !canEvolveMove(m))
            ? `MÁX.${m.evolved ? ' ★' : ''}`
            : `Nv.${m.lvl}/${m.def ? m.def.maxLvl : 5}`;
        btn.innerHTML = `
          <div class="fuse-ico">${iconsHtml}</div>
          <div class="fuse-meta">
            <strong>${m.name}</strong>
            <span>${lvLabel} · ${G.U.TYPE_NAME[m.type] || m.type}</span>
          </div>
        `;
        btn.onclick = () => {
          if (fusedDone || m.fused) return;
          G.Audio.sfx('select');
          if (selA === idx) { selA = selB; selB = -1; }
          else if (selB === idx) { selB = -1; }
          else if (selA === -1) selA = idx;
          else if (selB === -1) selB = idx;
          else { selA = selB; selB = idx; }
          renderFusionForge();
        };
        slotsEl.appendChild(btn);
      });

      const mA = selA >= 0 ? pl.moves[selA] : null;
      const mB = selB >= 0 ? pl.moves[selB] : null;
      const prev = G.Fusion && G.Fusion.preview(mA, mB);
      const fusableCount = pl.moves.filter(m => !m.fused).length;

      if (fusedDone) {
        prevEl.innerHTML = `<span class="fuse-done-tag">¡FUSIÓN COMPLETADA!</span>`;
        fuseBtn.disabled = true;
      } else if (fusableCount < 2) {
        prevEl.innerHTML = `<span class="fuse-empty">Necesitas 2 ataques sin fusionar</span>`;
        fuseBtn.disabled = true;
      } else if (prev) {
        const col1 = G.U.TYPE_COLOR[prev.type] || '#ffd23f';
        const col2 = G.U.TYPE_COLOR[prev.type2] || '#4fb4ff';
        prevEl.innerHTML = `
          <div class="fuse-res">
            <div class="fuse-res-icos">${G.Icons.html('move:' + prev.iconId, 22)} + ${G.Icons.html('move:' + prev.iconId2, 22)}</div>
            <div class="fuse-res-info">
              <strong>${prev.name}</strong>
              <div>
                <span class="type" style="background:${col1}">${G.U.TYPE_NAME[prev.type] || prev.type}</span>
                <span class="type" style="background:${col2}">${G.U.TYPE_NAME[prev.type2] || prev.type2}</span>
                <span class="fuse-stat">Daño ${prev.dmg} · ${prev.cd}s</span>
              </div>
            </div>
          </div>
        `;
        fuseBtn.disabled = false;
      } else {
        prevEl.innerHTML = `<span class="fuse-empty">Selecciona 2 ataques para fusionar</span>`;
        fuseBtn.disabled = true;
      }

      fuseBtn.onclick = () => {
        if (fusedDone || !G.Fusion) return;
        const res = G.Fusion.fuseMoves(pl, selA, selB);
        if (!res) { G.Audio.sfx('error'); return; }
        fusedDone = true;
        selA = -1; selB = -1;
        G.Audio.sfx('legend');
        renderFusionForge();
      };
    }

    cardsContainer.innerHTML = '';
    const pickCard = (idx) => {
      if (cardPicked || !cards[idx]) return;
      cardPicked = true;
      cards[idx].apply(pl);
      G.Audio.sfx('confirm');
      cardsContainer.querySelectorAll('.boss-card').forEach((cEl, j) => {
        cEl.classList.toggle('picked-card', j === idx);
        cEl.classList.toggle('dim-card', j !== idx);
      });
      selA = -1; selB = -1;
      renderFusionForge();
      syncReadyState();
    };
    activeRewardPick = pickCard;

    cards.forEach((card, idx) => {
      const cardEl = document.createElement('div');
      cardEl.className = 'boss-card';
      const iconHtml = card.itemId
        ? G.Icons.html(card.itemId, 28)
        : (card.moveId ? G.Icons.html('move:' + card.moveId, 28) : '');
      cardEl.innerHTML = `
        <div class="card-head">
          <span class="card-tag" style="background:${card.color || '#ffd23f'}">${card.tag}</span>
          <span class="card-key">${idx + 1}</span>
        </div>
        <div class="card-mid">
          <div class="card-ico">${iconHtml}</div>
          <div>
            <h3>${card.title}</h3>
            <p>${card.statLine || ''}</p>
          </div>
        </div>
        <button class="btn gold pick-btn" type="button">Elegir [${idx + 1}]</button>
      `;
      cardEl.onclick = () => pickCard(idx);
      cardsContainer.appendChild(cardEl);
    });

    const routeSec = document.querySelector('.pb-route-sec');
    const routesContainer = document.getElementById('reward-routes');
    if (routeSec && routesContainer) {
      routeSec.classList.toggle('hidden', isGuest || !bossOptions.length);
      routesContainer.innerHTML = '';
      bossOptions.forEach((b, i) => {
        const routeBtn = document.createElement('button');
        routeBtn.type = 'button';
        routeBtn.className = `btn route-btn ${b.fused ? 'is-fused ' : ''}${i === 0 ? 'selected-route' : ''}`;
        const badges = b.types.map(t => `<span class="type" style="background:${G.U.TYPE_COLOR[t] || '#888'}">${G.U.TYPE_NAME[t] || t}</span>`).join('');
        const prefix = b.dex === 493 ? 'BOSS FINAL: ' : b.dex === 890 ? 'FASE DIFÍCIL: ' : b.fused ? 'JEFE FUSIONADO: ' : `Ruta ${i === 1 ? 'B' : 'A'}: `;
        const spriteHtml = b.fused && b.dex2
          ? `<div class="route-dual-sprites"><canvas class="c1" width="48" height="48"></canvas><canvas class="c2" width="48" height="48"></canvas></div>`
          : `<canvas width="52" height="52"></canvas>`;
        routeBtn.innerHTML = `
          ${spriteHtml}
          <div class="route-meta">
            <strong>${prefix}${b.name}</strong>
            <span class="route-title">${b.title}</span>
            <div class="route-types">${badges}</div>
          </div>
        `;
        if (b.fused && b.dex2) {
          const c1 = routeBtn.querySelector('.c1');
          const c2 = routeBtn.querySelector('.c2');
          if (c1 && G.UI && G.UI.sprite) G.UI.sprite(c1, b.dex, { lively: true, scale: 1.4 });
          if (c2 && G.UI && G.UI.sprite) G.UI.sprite(c2, b.dex2, { lively: true, scale: 1.4 });
        } else {
          const cv = routeBtn.querySelector('canvas');
          if (cv && G.UI && G.UI.sprite) G.UI.sprite(cv, b.dex, { lively: true, scale: 1.5 });
        }
        routeBtn.onclick = () => {
          selectedBoss = b;
          routesContainer.querySelectorAll('.route-btn').forEach(btn => btn.classList.remove('selected-route'));
          routeBtn.classList.add('selected-route');
          G.Audio.sfx('select');
          syncReadyState();
        };
        routesContainer.appendChild(routeBtn);
      });
    }

    const launch = () => {
      if (!cardPicked || isGuest) return;
      activeRewardPick = null;
      activeRewardGo = null;
      G.Audio.sfx('confirm');
      onLaunchNext(selectedBoss);
    };
    activeRewardGo = launch;
    if (goBtn) goBtn.onclick = launch;

    renderFusionForge();
    syncReadyState();
    el.classList.remove('hidden');
  }

  function pickReward(idx) {
    if (activeRewardPick) activeRewardPick(idx);
  }

  function confirmReward() {
    if (activeRewardGo) activeRewardGo();
  }

  function hideRewardUI() {
    activeRewardPick = null;
    activeRewardGo = null;
    const el = document.getElementById('scr-reward');
    if (el) el.classList.add('hidden');
  }

  function wireEndButtons() {
    const again = document.getElementById('btn-again');
    const retry = document.getElementById('btn-retry');
    if (again) {
      again.textContent = coopMode && G.BossCoop.inRoom ? 'Volver a la Sala' : 'Volver al Menú';
      again.onclick = async () => {
        G.UI.hideAll();
        G.World.setArena(null);
        G.Weather.reset();
        G.Game.toUI();
        if (coopMode && G.BossCoop.inRoom) {
          await G.BossCoop.resetToLobby();
          if (G.CoopUI) G.CoopUI.open();
        } else if (G.BossMenuUI) {
          G.BossMenuUI.open();
        }
      };
    }
    if (retry) {
      retry.classList.toggle('hidden', coopMode);
      retry.onclick = () => {
        G.UI.hideAll();
        startRun();
      };
    }
  }

  function showDefeatScreen(overData = null) {
    if (!active && !overData) return;
    clearRewardTimer();
    active = false;
    G.Game.setState('over');
    const elapsedSecs = Math.round((performance.now() - startTime) / 1000);
    const mmss = G.U.mmss(elapsedSecs);
    const defeatedCount = Math.max(bossesDefeated, (overData && overData.bossesDefeated) || 0);

    G.Profile.recordGauntletResult(currentRound, defeatedCount, elapsedSecs, earnedCoins, earnedT1, earnedT10);
    submitRunSnapshot(elapsedSecs, currentRound, defeatedCount);

    const scr = document.getElementById('scr-over');
    if (!scr) return;

    const bossName = currentBoss ? currentBoss.name : 'el Jefe';
    scr.querySelector('#over-title').innerHTML = `DERROTADO POR ${bossName.toUpperCase()}`;
    scr.querySelector('#over-title').style.color = '#ff5f6d';

    const rank = defeatedCount >= 16 ? 'S' : defeatedCount >= 10 ? 'A' : defeatedCount >= 5 ? 'B' : 'C';
    const pl = G.Game.player;
    const stats = scr.querySelector('#over-stats');
    stats.innerHTML = `
      <div class="rank-badge rank-${String(rank || 'C').toLowerCase()}">GUANTELETE · RANGO ${rank}</div>
      <div class="stats-row"><span>Luchador</span> <strong>${activeFighter ? activeFighter.name : 'Pokémon'} (★${activeFighter ? activeFighter.stars : 1})</strong></div>
      <div class="stats-row"><span>Ronda alcanzada</span> <strong>${currentRound} · Nv. ${pl ? pl.level : 1}</strong></div>
      <div class="stats-row"><span>Jefes derrotados</span> <strong>${defeatedCount}</strong></div>
      <div class="stats-row"><span>Daño total</span> <strong>${Math.round((pl && pl.dmgDealt) || 0).toLocaleString('es')}</strong></div>
      <div class="stats-row"><span>Tiempo resistido</span> <strong>${mmss}</strong></div>
      <div class="stats-row"><span>Botín obtenido</span> <strong class="gold">+${earnedCoins} monedas · +${earnedT1} ticket${earnedT10 ? ` · +${earnedT10} ×10` : ''}</strong></div>
    `;

    wireEndButtons();
    G.Audio.sfx('gameover');
    scr.classList.remove('hidden');
  }

  function abort() {
    clearRewardTimer();
    const elapsedSecs = startTime ? Math.round((performance.now() - startTime) / 1000) : 0;
    if (active && (bossesDefeated > 0 || elapsedSecs >= 20)) {
      G.Profile.recordGauntletResult(currentRound, bossesDefeated, elapsedSecs, earnedCoins, earnedT1, earnedT10);
      submitRunSnapshot(elapsedSecs, currentRound, bossesDefeated);
    }
    active = false;
    coopMode = false;
    bossEntity = null;
    hideRewardUI();
    G.World.setArena(null);
    G.Weather.reset();
    G.UI.hideAll();
    G.Game.toUI();
    if (G.BossMenuUI) G.BossMenuUI.open();
  }

  return {
    BOSS_TIERS,
    FUSED_TIERS,
    CYCLE_LEN,
    findBoss,
    makeFusedBoss,
    startRun,
    startCoopRun,
    coopAdvanceToRound,
    coopApplyMatchEnd,
    update,
    pickReward,
    confirmReward,
    showDefeatScreen,
    abort,
    get active() { return active; },
    get coopMode() { return coopMode; },
    get currentBoss() { return currentBoss; },
    get bossEntity() { return bossEntity; },
    get currentRound() { return currentRound; },
    get bossesDefeatedCount() { return bossesDefeated; },
    ARENA_X, ARENA_Y
  };
})();
