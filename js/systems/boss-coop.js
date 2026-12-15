/* ============ boss-coop.js — Multijugador Cooperativo Online en Supabase ============
 * Hecho por: Ancor Montalvo Pena
 *
 * Arquitectura autoritativa del Anfitrión (Host):
 *   - El código de sala (5 caracteres) conecta hasta 4 entrenadores en tiempo real.
 *   - El Anfitrión controla al Jefe (HP escalada según nº de jugadores), sus ataques,
 *     peligros en el suelo y transiciones de ronda.
 *   - Los invitados envían su posición/estado, ataques visuales e impactos al Jefe por Supabase Realtime.
 *   - Si un jugador cae en cooperativo, un compañero puede revivirlo acercándose.
 *   - Respeta el sistema de baneos: un usuario baneado no puede crear ni permanecer en salas.
 */
G.BossCoop = (() => {
  const MAX_PLAYERS = 4;
  const COLORS = ['#ffd23f', '#4fb4ff', '#5fe08a', '#ff8ad8'];
  const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

  let roomCode = null;
  let room = null;
  let unwatchRoom = null;
  let unwatchHits = null;
  let unwatchCasts = null;
  let unwatchPlayerStates = null;
  let unwatchBossStates = null;
  let active = false;
  let puppets = new Map();       // uid -> { uid, name, dex, shiny, pl, color }
  let seenCasts = new Set();
  let seenHits = new Set();
  let syncT = 0;
  let bossPushT = 0;
  let deathT = 0;
  let lastRoundSeen = 0;
  let matchEnded = false;

  const lobbyListeners = new Set();
  function emitLobby() {
    lobbyListeners.forEach(fn => { try { fn(room); } catch (e) {} });
  }

  function genCode() {
    let c = '';
    for (let i = 0; i < 5; i++) c += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
    return c;
  }

  function myPlayerInfo() {
    const f = G.Profile.getFighterConfig();
    return {
      uid: G.Profile.uid,
      name: G.Profile.name || 'Entrenador',
      dex: f.dex,
      shiny: !!f.shiny,
      stars: f.stars,
      ready: true,
      joinedAt: Date.now(),
      state: { x: G.BossRush.ARENA_X, y: G.BossRush.ARENA_Y + 160, hp: f.hp, maxHp: f.hp, dead: false, walk: false, ang: -Math.PI / 2, aim: -Math.PI / 2, mv: f.moves[0] || 'tackle', ml: 1, rev: 0 }
    };
  }

  function isHost() {
    return !!(room && G.Profile.uid && room.hostUid === G.Profile.uid);
  }

  async function createRoom() {
    if (!G.Profile.online) return { ok: false, error: 'Inicia sesión con tu cuenta para jugar online.' };
    if (G.Profile.banned) return { ok: false, error: 'Tu cuenta está baneada.' };
    await leaveRoom();

    const code = genCode();
    const me = myPlayerInfo();
    const firstBoss = G.BossRush.BOSS_TIERS[1][0];
    const roomData = {
      hostUid: G.Profile.uid,
      hostName: G.Profile.name || 'Anfitrión',
      mode: 'endless',
      bossDex: firstBoss.dex,
      bossTier: 1,
      status: 'lobby',
      round: 1,
      seed: Math.floor(Math.random() * 1e6),
      createdAt: Date.now()
    };
    const res = await G.Supabase.createRoom(code, roomData, me);
    if (!res.ok) return res;
    roomCode = code;
    room = Object.assign({ code, players: { [me.uid]: me } }, roomData);
    subscribeRoom(code);
    emitLobby();
    return { ok: true, code };
  }

  async function joinRoom(codeIn) {
    if (!G.Profile.online) return { ok: false, error: 'Inicia sesión con tu cuenta para jugar online.' };
    if (G.Profile.banned) return { ok: false, error: 'Tu cuenta está baneada.' };
    await leaveRoom();

    const me = myPlayerInfo();
    const res = await G.Supabase.joinRoom(codeIn, me);
    if (!res.ok) return res;
    roomCode = res.code;
    room = res.room;
    subscribeRoom(roomCode);
    emitLobby();
    return { ok: true, code: roomCode };
  }

  function subscribeRoom(code) {
    if (unwatchRoom) unwatchRoom();
    unwatchRoom = G.Supabase.watchRoom(code, data => {
      if (!data || data.status === 'ended') {
        const wasClosedByAdmin = !!(data && data.closedByAdmin);
        const hadRoom = !!roomCode;
        cleanupLocal();
        if (hadRoom) {
          G.UI.toast(wasClosedByAdmin ? 'Sala cerrada por un administrador' : 'La sala se ha cerrado', 3200);
          if (G.BossRush && G.BossRush.active) G.BossRush.abort();
          else if (G.CoopUI && G.UI.isOpen('scr-coop')) G.CoopUI.render();
        }
        return;
      }
      const prevBossState = room && room.bossState;
      room = data;
      if (!room.bossState && prevBossState && active && !prevBossState.dead && (!prevBossState.round || prevBossState.round === room.round)) {
        room.bossState = prevBossState;
      }
      syncPuppetsFromRoom();
      emitLobby();

      // Transiciones de partida dirigidas por el Anfitrión
      if (room.status === 'playing' && !G.BossRush.active && !matchEnded) {
        startClientMatch();
      } else if (room.status === 'playing' && active && !isHost()) {
        if (room.round && room.round > lastRoundSeen && room.bossDex) {
          lastRoundSeen = room.round;
          room.bossState = null;
          const bossDef = findBossByDex(room.bossDex);
          if (bossDef) G.BossRush.coopAdvanceToRound(room.round, bossDef);
        }
        if (room.over && !matchEnded) {
          matchEnded = true;
          G.BossRush.coopApplyMatchEnd(room.over);
        }
      }
    });
  }

  function findBossByDex(dex) {
    if (G.BossRush && G.BossRush.findBoss) return G.BossRush.findBoss(dex);
    for (const t in G.BossRush.BOSS_TIERS) {
      const found = G.BossRush.BOSS_TIERS[t].find(b => b.dex === dex);
      if (found) return found;
    }
    return G.BossRush.BOSS_TIERS[1][0];
  }

  function encodeBossDex(bossObj) {
    if (!bossObj) return 144;
    return (bossObj.fused && bossObj.dex2) ? (bossObj.dex * 10000 + bossObj.dex2) : bossObj.dex;
  }

  async function updateSettings(mode, bossObj = null) {
    if (!roomCode || !isHost()) return;
    const patch = { mode };
    if (bossObj) patch.bossDex = encodeBossDex(bossObj);
    await G.Supabase.updateRoom(roomCode, patch);
  }

  async function updateMyFighter() {
    if (!roomCode || !G.Profile.uid) return;
    const me = myPlayerInfo();
    await G.Supabase.updatePlayer(roomCode, G.Profile.uid, {
      dex: me.dex,
      shiny: me.shiny,
      stars: me.stars,
      name: me.name
    }).catch(() => {});
  }

  async function startMatch() {
    if (!roomCode || !isHost() || !room) return;
    matchEnded = false;
    lastRoundSeen = 1;
    await G.Supabase.clearCombatStreams(roomCode);
    const seed = Math.floor(Math.random() * 1e6);
    const boss = G.U.pick(G.BossRush.BOSS_TIERS[1]);
    await G.Supabase.updateRoom(roomCode, {
      status: 'playing',
      mode: 'endless',
      round: 1,
      seed,
      bossDex: encodeBossDex(boss),
      over: null,
      bossState: null
    });
  }

  function startClientMatch() {
    if (!room) return;
    active = true;
    matchEnded = false;
    lastRoundSeen = room.round || 1;
    syncT = 0;
    bossPushT = 0;
    deathT = 0;
    seenCasts.clear();
    seenHits.clear();
    syncPuppetsFromRoom();
    attachCombatStreams();

    const bossDef = findBossByDex(room.bossDex);
    const playerCount = Math.max(1, Object.keys(room.players || {}).length);
    G.BossRush.startCoopRun({
      code: roomCode,
      mode: 'endless',
      isHost: isHost(),
      seed: room.seed || 4242,
      round: room.round || 1,
      bossDef,
      playerCount
    });
  }

  function attachCombatStreams() {
    if (unwatchHits) { unwatchHits(); unwatchHits = null; }
    if (unwatchCasts) { unwatchCasts(); unwatchCasts = null; }
    if (unwatchPlayerStates) { unwatchPlayerStates(); unwatchPlayerStates = null; }
    if (unwatchBossStates) { unwatchBossStates(); unwatchBossStates = null; }
    if (!roomCode) return;

    unwatchPlayerStates = G.Supabase.watchPlayerStates(roomCode, (uid, st) => {
      if (!uid || uid === G.Profile.uid || !st) return;
      const pup = puppets.get(uid);
      if (pup && pup.pl) pup.pl.net = Object.assign({}, pup.pl.net, st);
      if (room && room.players && room.players[uid]) room.players[uid].state = st;
    });

    if (!isHost()) {
      unwatchBossStates = G.Supabase.watchBossStates(roomCode, bs => {
        if (!room || !bs) return;
        room.bossState = bs;
      });
    }

    if (isHost()) {
      unwatchHits = G.Supabase.watchHits(roomCode, (k, h) => {
        if (!h || seenHits.has(k)) return;
        seenHits.add(k);
        const boss = G.BossRush.bossEntity;
        if (boss && !boss.dead && h.uid !== G.Profile.uid) {
          boss.hurt(h.dmg || 1, h.col || '#ffd23f', h.dx || 0, h.dy || 0, 0, h.eff || null, !!h.fused);
        }
      });
    }

    unwatchCasts = G.Supabase.watchCasts(roomCode, (k, c) => {
      if (!c || seenCasts.has(k)) return;
      seenCasts.add(k);
      if (c.uid === G.Profile.uid) return;
      if (!active || !G.BossRush.active) return;

      if (c.k === 'p') {
        const pup = puppets.get(c.uid);
        if (pup && pup.pl && !pup.pl.dead) {
          G.Combat.ghostCast(pup.pl, c.id, c.lvl || 1, c.aim || 0, !!c.evo, c.id2 || null, c.lvl2 || 1);
        }
      } else if (c.k === 's' && !isHost()) {
        G.Projectiles.spawn({
          x: c.x, y: c.y, vx: c.vx, vy: c.vy,
          dmg: c.dmg, r: c.r || 7, life: 2.4,
          friendly: false, color: '#ff7a9e', mtype: c.mtype || 'normal',
          vis: G.VFX.forType(c.mtype || 'normal')
        });
      } else if (c.k === 'h' && !isHost()) {
        G.Hazards.add(c.hz, true);
      } else if (c.k === 'b' && !isHost()) {
        // Animación puntual del jefe en invitado
        const boss = G.BossRush.bossEntity;
        if (boss && !boss.dead && c.anim) {
          if (boss.playAnim) boss.playAnim(c.anim, { speed: 1.3 });
          else boss.anim.play(c.anim, { speed: 1.3 });
        }
      }
    });
  }

  function syncPuppetsFromRoom() {
    if (!room || !room.players) { puppets.clear(); return; }
    const myUid = G.Profile.uid;
    const entries = Object.values(room.players).sort((a, b) => (a.joinedAt || 0) - (b.joinedAt || 0));
    const aliveUids = new Set();

    entries.forEach((p, idx) => {
      if (!p || !p.uid || p.uid === myUid) return;
      aliveUids.add(p.uid);
      let entry = puppets.get(p.uid);
      const col = COLORS[idx % COLORS.length];
      if (!entry || entry.dex !== p.dex || entry.shiny !== !!p.shiny) {
        const mon = G.DEX_BY[p.dex] || G.DEX_BY[25] || G.DEX[0];
        const remotePl = new G.Player(mon, {}, !!p.shiny);
        remotePl.remote = true;
        remotePl.uid = p.uid;
        remotePl.tag = p.name || 'Aliado';
        remotePl.tagColor = col;
        remotePl.revLabel = '¡ACÉRCATE PARA REVIVIR!';
        const st = p.state || {};
        remotePl.x = st.x != null ? st.x : G.BossRush.ARENA_X;
        remotePl.y = st.y != null ? st.y : G.BossRush.ARENA_Y + 150;
        remotePl.hp = st.hp != null ? st.hp : remotePl.maxHp;
        remotePl.maxHp = st.maxHp || remotePl.maxHp;
        remotePl.net = Object.assign({ x: remotePl.x, y: remotePl.y, ang: -1.57, walk: false, hp: remotePl.hp, maxHp: remotePl.maxHp, dead: false, mv: G.startMoveOf(mon.dex), ml: 1, aim: -1.57, rev: 0 }, st);
        entry = { uid: p.uid, name: p.name, dex: p.dex, shiny: !!p.shiny, pl: remotePl, color: col, raw: p };
        puppets.set(p.uid, entry);
      } else {
        entry.name = p.name;
        entry.raw = p;
        entry.pl.tag = p.name;
        entry.pl.tagColor = col;
        if (p.state) entry.pl.net = Object.assign({}, entry.pl.net, p.state);
      }
    });

    for (const [id] of puppets) {
      if (!aliveUids.has(id)) puppets.delete(id);
    }
  }

  function tick(dt, pl) {
    if (!active || !roomCode || !G.Profile.uid) return;

    // Actualiza marionetas aliadas
    for (const m of puppets.values()) {
      m.pl.netUpdate(dt);
      G.Combat.ghostOrbit(m.pl, dt, G.Game.st.time);
    }

    // Revivir si estamos caídos y hay un aliado vivo cerca
    if (pl && pl.dead) {
      const helper = [...puppets.values()].some(m => !m.pl.dead && G.U.dist2(m.pl.x, m.pl.y, pl.x, pl.y) < 64 * 64);
      pl.reviveT = helper ? (pl.reviveT || 0) + dt : Math.max(0, (pl.reviveT || 0) - dt * 0.5);
      if (pl.reviveT >= G.Player.REVIVE_TIME) pl.revive(0.5);
    }

    // Enviar estado local del jugador (~13 Hz)
    syncT -= dt;
    if (syncT <= 0 && pl) {
      syncT = 0.075;
      const mv = pl.activeMove();
      G.Supabase.updatePlayer(roomCode, G.Profile.uid, {
        state: {
          x: Math.round(pl.x),
          y: Math.round(pl.y),
          hp: Math.round(pl.hp),
          maxHp: Math.round(pl.maxHp),
          dead: !!pl.dead,
          walk: !!pl.walking,
          ang: Number((pl.moveAngle || 0).toFixed(2)),
          aim: Number((pl.aim || 0).toFixed(2)),
          mv: mv ? (mv.fuseId || mv.id) : '',
          ml: mv ? (mv.fuseLvl || mv.lvl) : 1,
          mv2: (mv && mv.fused) ? mv.fuseId2 : '',
          ml2: (mv && mv.fused) ? (mv.fuseLvl2 || 1) : 1,
          rev: Number((pl.reviveT || 0).toFixed(2))
        }
      }).catch(() => {});
    }

    // Sincronizar Jefe
    const boss = G.BossRush.bossEntity;
    if (isHost()) {
      bossPushT -= dt;
      if (bossPushT <= 0 && boss) {
        bossPushT = 0.075;
        G.Supabase.pushBossState(roomCode, {
          round: G.BossRush.currentRound,
          dex: boss.dex,
          x: Math.round(boss.x),
          y: Math.round(boss.y),
          hp: Math.max(0, Math.round(boss.hp)),
          maxHp: Math.round(boss.maxHp),
          shield: Math.round(boss.shield || 0),
          dir: boss.anim.dir || 0,
          fury: !!(boss.ai && boss.ai.fury),
          dead: !!boss.dead,
          t: Date.now()
        }).catch(() => {});
      }

      // Verificar si todo el equipo ha caído
      if (!matchEnded && pl) {
        const allPlayers = players(pl);
        if (allPlayers.length && allPlayers.every(p => p.dead)) {
          deathT += dt;
          if (deathT > 1.4) {
            deathT = 0;
            hostSignalEnd(false, G.BossRush.bossesDefeatedCount);
          }
        } else {
          deathT = 0;
        }
      }
    } else if (boss && room && room.bossState) {
      const bs = room.bossState;
      if (bs.dex === boss.dex && (!bs.round || bs.round === G.BossRush.currentRound)) {
        boss.maxHp = bs.maxHp || boss.maxHp;
        if (!boss.dead) {
          boss.hp = bs.hp;
          boss.shield = bs.shield || 0;
          boss.ai = boss.ai || {};
          boss.ai.fury = !!bs.fury;
          boss.net = boss.net || { x: boss.x, y: boss.y, vx: 0, vy: 0, age: 0, dir: 0, anim: 0, st: 0 };
          boss.net.x = bs.x;
          boss.net.y = bs.y;
          boss.net.dir = bs.dir || 0;
          boss.net.age = 0;
        }
        if (bs.dead && !boss.dead) {
          boss.hp = 0;
          boss.die();
        }
      }
    }
  }

  function sendHit(dmg, col, dx, dy, eff, fused = false) {
    if (!active || !roomCode || isHost()) return;
    G.Supabase.pushHit(roomCode, {
      uid: G.Profile.uid,
      dmg: Math.max(1, Math.round(dmg)),
      col: col || '#ffd23f',
      dx: Math.round(dx || 0),
      dy: Math.round(dy || 0),
      eff: eff || null,
      fused: !!fused
    });
  }

  function sendPlayerCast(pl, m) {
    if (!active || !roomCode || !m) return;
    if (m.kind === 'orbit' || m.kind === 'trail') return;
    G.Supabase.pushCast(roomCode, {
      k: 'p',
      uid: G.Profile.uid,
      id: m.fuseId || m.id,
      lvl: m.fuseLvl || m.lvl,
      id2: m.fused ? m.fuseId2 : '',
      lvl2: m.fused ? (m.fuseLvl2 || 1) : 1,
      aim: Number((pl.aim || 0).toFixed(2)),
      evo: !!m.evolved
    });
  }

  function sendBossShot(shot, type) {
    if (!active || !roomCode || !isHost() || !shot) return;
    G.Supabase.pushCast(roomCode, {
      k: 's',
      uid: G.Profile.uid,
      x: Math.round(shot.x),
      y: Math.round(shot.y),
      vx: Math.round(shot.vx),
      vy: Math.round(shot.vy),
      dmg: Math.round(shot.dmg),
      r: shot.r,
      mtype: type || 'normal'
    });
  }

  function sendBossHazard(o) {
    if (!active || !roomCode || !isHost() || !o) return;
    G.Supabase.pushCast(roomCode, {
      k: 'h',
      uid: G.Profile.uid,
      hz: {
        kind: o.kind,
        x: Math.round(o.x),
        y: Math.round(o.y),
        r: o.r || 0,
        angle: o.angle || 0,
        len: o.len || 0,
        w: o.w || 0,
        delay: o.delay || 1,
        dmg: Math.round(o.dmg || 20),
        type: o.type || 'normal',
        color: o.color || '#ff7a9e'
      }
    });
  }

  function hostBossDefeated(bossDef, roundNum, bossEnt = null) {
    if (!active || !roomCode || !isHost() || !bossDef) return;
    G.Supabase.pushBossState(roomCode, {
      round: roundNum || G.BossRush.currentRound,
      dex: bossDef.dex,
      x: Math.round((bossEnt && bossEnt.x) || G.BossRush.ARENA_X),
      y: Math.round((bossEnt && bossEnt.y) || G.BossRush.ARENA_Y),
      hp: 0,
      maxHp: Math.round((bossEnt && bossEnt.maxHp) || bossDef.hp || 10000),
      shield: 0,
      dir: (bossEnt && bossEnt.anim && bossEnt.anim.dir) || 0,
      fury: false,
      dead: true,
      t: Date.now()
    }).catch(() => {});
  }

  async function hostNextRound(nextRound, nextBoss) {
    if (!roomCode || !isHost()) return;
    lastRoundSeen = nextRound;
    if (room) room.bossState = null;
    await G.Supabase.clearCombatStreams(roomCode);
    await G.Supabase.updateRoom(roomCode, {
      round: nextRound,
      bossDex: encodeBossDex(nextBoss),
      bossState: null
    });
  }

  async function hostSignalEnd(won, bossesDefeated) {
    if (!roomCode || !isHost() || matchEnded) return;
    matchEnded = true;
    await G.Supabase.updateRoom(roomCode, {
      over: {
        won: !!won,
        bossesDefeated: bossesDefeated || 0,
        at: Date.now()
      }
    });
    if (!won) G.BossRush.coopApplyMatchEnd({ won: false, bossesDefeated });
  }

  async function resetToLobby() {
    active = false;
    matchEnded = false;
    if (unwatchHits) { unwatchHits(); unwatchHits = null; }
    if (unwatchCasts) { unwatchCasts(); unwatchCasts = null; }
    if (unwatchPlayerStates) { unwatchPlayerStates(); unwatchPlayerStates = null; }
    if (unwatchBossStates) { unwatchBossStates(); unwatchBossStates = null; }
    if (roomCode && isHost()) {
      await G.Supabase.updateRoom(roomCode, { status: 'lobby', over: null, bossState: null, round: 1 }).catch(() => {});
    }
  }

  function cleanupLocal() {
    if (unwatchRoom) { unwatchRoom(); unwatchRoom = null; }
    if (unwatchHits) { unwatchHits(); unwatchHits = null; }
    if (unwatchCasts) { unwatchCasts(); unwatchCasts = null; }
    if (unwatchPlayerStates) { unwatchPlayerStates(); unwatchPlayerStates = null; }
    if (unwatchBossStates) { unwatchBossStates(); unwatchBossStates = null; }
    roomCode = null;
    room = null;
    active = false;
    matchEnded = false;
    puppets.clear();
    seenCasts.clear();
    seenHits.clear();
    emitLobby();
  }

  async function leaveRoom() {
    const code = roomCode;
    const host = isHost();
    const uid = G.Profile.uid;
    cleanupLocal();
    if (code && uid) {
      await G.Supabase.leaveRoom(code, uid, host);
    }
  }

  function puppetPlayers() {
    return [...puppets.values()].map(m => m.pl);
  }

  function puppetMates() {
    return [...puppets.values()];
  }

  function players(localPl) {
    const arr = localPl ? [localPl] : [];
    for (const m of puppets.values()) arr.push(m.pl);
    return arr;
  }

  return {
    MAX_PLAYERS,
    createRoom, joinRoom, leaveRoom, resetToLobby,
    updateSettings, updateMyFighter, startMatch,
    tick, sendHit, sendPlayerCast, sendBossShot, sendBossHazard,
    hostBossDefeated, hostNextRound, hostSignalEnd,
    puppets: puppetPlayers,
    mates: puppetMates,
    players,
    onLobby(fn) { lobbyListeners.add(fn); },
    get active() { return active; },
    get inRoom() { return !!roomCode; },
    get isHost() { return isHost(); },
    get code() { return roomCode; },
    get room() { return room; },
    get seed() { return (room && room.seed) || 4242; },
    get playerCount() { return (room && room.players) ? Object.keys(room.players).length : 1; }
  };
})();
