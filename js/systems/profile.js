/* ============ profile.js — Perfil de usuario, guardado protegido en Supabase y sistema de baneos ============
 * Hecho por: Ancor Montalvo Pena
 *
 * Sincroniza la partida con Supabase (tabla public.users + Auth),
 * mantiene respaldo sellado en localStorage, protege el estado de guardado frente a
 * manipulación en consola, aplica los baneos en tiempo real y calcula los stats PokéBoss.
 */
G.Profile = (() => {
  const VERSION = 4;
  const START_COINS = 800;
  const START_T1 = 5;
  const K_GUEST = 'pokeboss.guest.v1';
  const K_CLOUD = 'pokeboss.cloud.v1.';
  const STARTERS_DEFAULT = [1, 4, 7, 25];
  const SEAL_PEPPER = 'pb$v4#k9Q!2026';

  let uid = null;
  let email = '';
  let name = 'Invitado';
  let guest = true;
  let isAdmin = false;
  let banned = false;
  let banInfo = null;
  let save = null;
  let syncState = 'local'; // 'ok' | 'syncing' | 'pending' | 'offline' | 'local'
  let unwatchBan = null;
  let unwatchAuth = null;
  let pushTimer = 0;
  let pushing = false;
  let initialized = false;
  let hydratePromise = null;
  let hydrateUid = null;

  const listeners = new Set();
  const banListeners = new Set();

  function clone(v) {
    return v == null ? v : JSON.parse(JSON.stringify(v));
  }

  function deepFreeze(obj) {
    if (!obj || typeof obj !== 'object') return obj;
    Object.freeze(obj);
    for (const k of Object.keys(obj)) {
      const v = obj[k];
      if (v && typeof v === 'object' && !Object.isFrozen(v)) deepFreeze(v);
    }
    return obj;
  }

  function computeSeal(payload, scope) {
    const raw = SEAL_PEPPER + '|' + String(scope || 'guest') + '|' + JSON.stringify(payload);
    let h1 = 2166136261 >>> 0;
    let h2 = 33554467 >>> 0;
    for (let i = 0; i < raw.length; i++) {
      const c = raw.charCodeAt(i);
      h1 ^= c;
      h1 = Math.imul(h1, 16777619) >>> 0;
      h2 = (Math.imul(h2 ^ (c + i), 2246822519) + 3266489917) >>> 0;
    }
    return h1.toString(36) + '.' + h2.toString(36);
  }

  function sanitizeLegacyGuest(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const s = clone(raw);
    if (s.owned && typeof s.owned === 'object') {
      for (const d of Object.keys(s.owned)) {
        if (s.owned[d] && s.owned[d].from === 'hack') delete s.owned[d];
      }
    }
    if (s.shiny && typeof s.shiny === 'object') {
      for (const d of Object.keys(s.shiny)) {
        if (s.shiny[d] && s.shiny[d].from === 'hack') delete s.shiny[d];
      }
    }
    if ((s.coins || 0) > 250000) s.coins = START_COINS;
    if (s.tickets) {
      if ((s.tickets.t1 || 0) > 200) s.tickets.t1 = START_T1;
      if ((s.tickets.t10 || 0) > 30) s.tickets.t10 = 0;
    }
    return s;
  }

  function emit() {
    const snap = snapshot();
    listeners.forEach(fn => { try { fn(snap); } catch (e) {} });
  }

  function emitBan() {
    banListeners.forEach(fn => { try { fn({ banned, banInfo }); } catch (e) {} });
  }

  function newSave(playerName = 'Entrenador') {
    const owned = {};
    const now = Date.now();
    for (const d of STARTERS_DEFAULT) {
      owned[d] = { at: now, from: 'starter', stars: 1 };
    }
    return {
      v: VERSION,
      name: playerName,
      created: now,
      updated: now,
      coins: START_COINS,
      tickets: { t1: START_T1, t10: 0 },
      pity: {},
      owned,
      shiny: {},
      partner: 25,
      partnerShiny: false,
      upgrades: {},
      pupg: {},
      legends: {},
      arenas: {},
      itemsFound: {},
      evoMoves: {},
      ach: {},
      missions: {},
      calendarClaims: {},
      rankClaims: {},
      snowflakes: 0,
      variants: {},
      titles: ['Entrenador Novato'],
      promos: {},
      winterStats: { bestScore: 0, bestBosses: 0, bestCombo: 0, runs: 0, rankS: 0 },
      profile: { favs: [], title: 'Entrenador Novato' },
      stats: {
        runs: 0, rushWins: 0, bestRushTime: 0, bestRound: 0, bestBosses: 0, bestTime: 0, bestLevel: 0,
        totalKills: 0, pulls: 0, coinsEarned: 0, shinies: 0,
        bossesTotal: 0, riftWins: 0, evolutions: 0, missionsDone: 0, groupRuns: 0, bestGroupTime: 0,
        eternatusSlain: 0, arceusSlain: 0
      }
    };
  }

  function migrate(raw, playerName) {
    const base = newSave(playerName || (raw && raw.name) || 'Entrenador');
    if (!raw || typeof raw !== 'object') return base;
    const s = Object.assign({}, base, raw);
    s.coins = Math.max(0, Number(s.coins || 0) | 0);
    s.tickets = {
      t1: Math.max(0, Number(raw.tickets && raw.tickets.t1 || 0) | 0),
      t10: Math.max(0, Number(raw.tickets && raw.tickets.t10 || 0) | 0)
    };
    s.owned = Object.assign({}, base.owned, raw.owned || {});
    for (const d in s.owned) {
      if (s.owned[d] && typeof s.owned[d] === 'object') {
        s.owned[d].stars = Math.min(10, Math.max(1, Number(s.owned[d].stars || 1) | 0));
      } else if (s.owned[d]) {
        s.owned[d] = { at: Date.now(), from: 'legacy', stars: 1 };
      }
    }
    s.shiny = Object.assign({}, raw.shiny || {});
    s.pity = Object.assign({}, raw.pity || {});
    s.pupg = Object.assign({}, raw.pupg || {});
    s.upgrades = Object.assign({}, raw.upgrades || {});
    for (const coll of ['legends', 'arenas', 'itemsFound', 'evoMoves', 'ach', 'calendarClaims', 'rankClaims', 'missions', 'variants', 'promos']) {
      s[coll] = Object.assign({}, (raw[coll] && typeof raw[coll] === 'object') ? raw[coll] : {});
    }
    s.snowflakes = Math.max(0, Number(raw.snowflakes || 0) | 0);
    s.titles = Array.isArray(raw.titles) && raw.titles.length ? raw.titles.slice() : ['Entrenador Novato'];
    s.winterStats = Object.assign({ bestScore: 0, bestBosses: 0, bestCombo: 0, runs: 0, rankS: 0 }, (raw.winterStats && typeof raw.winterStats === 'object') ? raw.winterStats : {});
    const rawProf = (raw.profile && typeof raw.profile === 'object') ? raw.profile : {};
    s.profile = {
      favs: Array.isArray(rawProf.favs) ? rawProf.favs.slice(0, 3) : [],
      title: typeof rawProf.title === 'string' && rawProf.title ? rawProf.title : 'Entrenador Novato'
    };
    s.stats = Object.assign({}, base.stats, raw.stats || {});
    if (!s.partner || !s.owned[s.partner] || !G.DEX_BY[s.partner]) {
      const first = Number(Object.keys(s.owned).find(d => G.DEX_BY[d])) || 25;
      s.partner = first;
    }
    s.v = VERSION;
    return s;
  }

  function mergeSaves(a, b) {
    if (!a) return b;
    if (!b) return a;
    const newer = (a.updated || 0) >= (b.updated || 0) ? a : b;
    const older = newer === a ? b : a;
    const r = clone(newer);
    r.owned = r.owned || {};
    for (const d in older.owned || {}) {
      if (!r.owned[d]) r.owned[d] = older.owned[d];
      else {
        r.owned[d].stars = Math.min(10, Math.max(r.owned[d].stars || 1, older.owned[d].stars || 1));
      }
    }
    r.shiny = r.shiny || {};
    for (const d in older.shiny || {}) {
      if (!r.shiny[d]) r.shiny[d] = older.shiny[d];
    }
    r.pupg = r.pupg || {};
    for (const d in older.pupg || {}) {
      r.pupg[d] = r.pupg[d] || {};
      for (const k in older.pupg[d]) {
        r.pupg[d][k] = Math.max(r.pupg[d][k] || 0, older.pupg[d][k] || 0);
      }
    }
    for (const coll of ['legends', 'arenas', 'itemsFound', 'evoMoves', 'ach', 'calendarClaims', 'rankClaims']) {
      r[coll] = r[coll] || {};
      for (const k in older[coll] || {}) if (!r[coll][k]) r[coll][k] = older[coll][k];
    }
    r.stats = r.stats || {};
    for (const k in older.stats || {}) {
      if (k === 'bestRushTime') {
        const va = r.stats[k] || 0, vb = older.stats[k] || 0;
        r.stats[k] = va && vb ? Math.min(va, vb) : (va || vb);
      } else {
        r.stats[k] = Math.max(r.stats[k] || 0, older.stats[k] || 0);
      }
    }
    r.created = Math.min(a.created || Date.now(), b.created || Date.now());
    r.updated = Math.max(a.updated || 0, b.updated || 0);
    return migrate(r, r.name);
  }

  function readLS(k, scope, allowLegacyGuest = false) {
    try {
      const rawStr = localStorage.getItem(k);
      if (!rawStr) return null;
      const parsed = JSON.parse(rawStr);
      if (!parsed || typeof parsed !== 'object') return null;
      if (parsed.__sealed === 1 && parsed.d && typeof parsed.h === 'string') {
        if (computeSeal(parsed.d, scope) === parsed.h) return parsed.d;
        console.warn('[Profile] Caché local alterada descartada.');
        return null;
      }
      // Migración única de guardado invitado sin sello previo
      if (allowLegacyGuest && !parsed.__sealed) {
        return sanitizeLegacyGuest(parsed);
      }
      return null;
    } catch (e) {
      return null;
    }
  }

  function writeLS(k, v, scope) {
    try {
      const sealed = { __sealed: 1, d: v, h: computeSeal(v, scope) };
      localStorage.setItem(k, JSON.stringify(sealed));
    } catch (e) {}
  }

  function loadGuest() {
    uid = null;
    email = '';
    name = 'Invitado';
    guest = true;
    isAdmin = false;
    banned = false;
    banInfo = null;
    syncState = 'local';
    if (unwatchBan) { unwatchBan(); unwatchBan = null; }
    const cached = readLS(K_GUEST, 'guest', true);
    save = migrate(cached, 'Invitado');
    writeLS(K_GUEST, save, 'guest');
    emit();
  }

  async function hydrateCloudUser(sbUser, preferredName) {
    if (!sbUser || !sbUser.uid) return;
    if (hydratePromise && hydrateUid === sbUser.uid) return hydratePromise;
    hydrateUid = sbUser.uid;
    hydratePromise = (async () => {
      uid = sbUser.uid;
      email = sbUser.email || '';
      name = (preferredName || sbUser.displayName || (email ? email.split('@')[0] : 'Entrenador')).trim().slice(0, 20) || 'Entrenador';
      guest = false;
      syncState = 'syncing';
      emit();

      const cached = readLS(K_CLOUD + uid, uid, false);
      let remoteRec = null, banRec = null;
      try {
        const res = await G.Supabase.loadUser(uid);
        remoteRec = res.user;
        banRec = res.ban;
      } catch (e) {
        syncState = 'offline';
      }

      const remoteSave = remoteRec && remoteRec.save ? migrate(remoteRec.save, remoteRec.name || name) : null;
      const localSave = cached ? migrate(cached, name) : null;
      const guestSave = !remoteSave && !localSave ? readLS(K_GUEST, 'guest', false) : null;
      if (remoteSave && localSave) {
        save = (localSave.updated || 0) > (remoteSave.updated || 0) && syncState === 'offline'
          ? mergeSaves(localSave, remoteSave)
          : mergeSaves(remoteSave, localSave);
        // La nube manda sobre monedas/tickets para evitar desincronías manipuladas
        save.coins = remoteSave.coins;
        save.tickets = clone(remoteSave.tickets);
      } else {
        save = remoteSave || localSave || (guestSave ? migrate(sanitizeLegacyGuest(guestSave), name) : null) || newSave(name);
      }
      save.name = (remoteRec && remoteRec.name) || name;
      name = save.name;

      banned = !!(
        (remoteRec && remoteRec.banned === true) ||
        (banRec && (banRec === true || banRec.active === true || banRec.banned === true))
      );
      banInfo = banned ? {
        reason: (banRec && banRec.reason) || (remoteRec && remoteRec.banReason) || 'Acceso restringido por un administrador.',
        bannedAt: (banRec && banRec.bannedAt) || (remoteRec && remoteRec.bannedAt) || 0,
        bannedBy: (banRec && banRec.bannedBy) || (remoteRec && remoteRec.bannedBy) || ''
      } : null;

      isAdmin = await G.Supabase.isAdmin(uid);

      if (!remoteRec) {
        try {
          await G.Supabase.ensureUserRecord(uid, {
            name,
            email,
            createdAt: Date.now(),
            updatedAt: Date.now(),
            banned: false,
            banReason: '',
            save: clone(save)
          });
        } catch (e) {
          console.warn('[Profile] ensureUserRecord:', e);
        }
      }

      writeLS(K_CLOUD + uid, save, uid);
      if (!banned && syncState !== 'offline') await flush(true);
      else if (syncState !== 'offline') syncState = 'ok';

      if (unwatchBan) unwatchBan();
      unwatchBan = G.Supabase.watchBan(uid, st => {
        const changed = st.banned !== banned || (st.banned && banInfo && banInfo.reason !== st.reason);
        banned = !!st.banned;
        banInfo = st.banned ? { reason: st.reason, bannedAt: st.bannedAt, bannedBy: st.bannedBy } : null;
        if (changed || banned) {
          emit();
          emitBan();
        }
      });

      emit();
      if (banned) emitBan();
    })();
    try {
      await hydratePromise;
    } finally {
      hydratePromise = null;
      hydrateUid = null;
    }
  }

  async function init() {
    if (initialized) return snapshot();
    initialized = true;
    loadGuest();

    const sbReady = await G.Supabase.init();
    if (sbReady) {
      await new Promise(resolve => {
        let done = false;
        const finish = () => { if (!done) { done = true; resolve(); } };
        setTimeout(finish, 2500);
        unwatchAuth = G.Supabase.onAuth(async u => {
          if (u) {
            await hydrateCloudUser(u);
          } else {
            loadGuest();
          }
          finish();
        });
      });

      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden' && !guest && uid) flush(true);
      });
      addEventListener('pagehide', () => {
        if (!guest && uid) flush(true);
      });
    }
    return snapshot();
  }

  async function register(emailIn, passIn, nameIn) {
    const cleanName = (nameIn || '').trim();
    if (cleanName.length < 2 || cleanName.length > 20) {
      return { ok: false, error: 'El nombre debe tener entre 2 y 20 caracteres.' };
    }
    if (!emailIn || !emailIn.includes('@')) {
      return { ok: false, error: 'Introduce un correo electrónico válido.' };
    }
    if ((passIn || '').length < 6) {
      return { ok: false, error: 'La contraseña debe tener al menos 6 caracteres.' };
    }
    const r = await G.Supabase.register(emailIn, passIn, cleanName);
    if (!r.ok) return r;
    await hydrateCloudUser(r.user, cleanName);
    return { ok: true };
  }

  async function login(emailIn, passIn) {
    if (!emailIn || !passIn) return { ok: false, error: 'Completa correo y contraseña.' };
    const r = await G.Supabase.login(emailIn, passIn);
    if (!r.ok) return r;
    await hydrateCloudUser(r.user);
    return { ok: true, banned };
  }

  async function logout() {
    clearTimeout(pushTimer);
    if (!guest && uid && !banned) {
      await flush(true);
    }
    if (unwatchBan) { unwatchBan(); unwatchBan = null; }
    await G.Supabase.logout();
    loadGuest();
  }

  function commitInternal(urgent = false) {
    if (!save) return false;
    save.updated = Date.now();
    if (guest || !uid) {
      writeLS(K_GUEST, save, 'guest');
      emit();
      return true;
    }
    writeLS(K_CLOUD + uid, save, uid);
    if (banned) return false;
    syncState = 'pending';
    emit();
    clearTimeout(pushTimer);
    pushTimer = setTimeout(() => flush(false), urgent ? 300 : 3500);
    return true;
  }

  // El método público commit() sigue sincronizando el estado legítimo interno sin aceptar modificaciones externas
  function commit(urgent = false) {
    return commitInternal(urgent);
  }

  async function flush(force = false) {
    if (guest || !uid || !save || banned || pushing) return;
    if (!force && navigator.onLine === false) {
      syncState = 'offline';
      emit();
      return;
    }
    pushing = true;
    syncState = 'syncing';
    emit();
    try {
      await G.Supabase.saveUser(uid, {
        name,
        email,
        updatedAt: Date.now(),
        save: clone(save)
      });
      syncState = 'ok';
    } catch (e) {
      console.warn('[Profile] flush error:', e);
      syncState = navigator.onLine === false ? 'offline' : 'pending';
    } finally {
      pushing = false;
      emit();
    }
  }

  // ---------------- MUTADORES INTERNOS VALIDADOS ----------------

  function applyBundleInternal(bundle = {}, source = 'reward') {
    if (!save) return null;
    const coins = Math.max(0, Math.min(25000, Number(bundle.coins || 0) | 0));
    const t1 = Math.max(0, Math.min(25, Number(bundle.t1 || 0) | 0));
    const t10 = Math.max(0, Math.min(5, Number(bundle.t10 || 0) | 0));
    const snowflakes = Math.max(0, Math.min(10000, Number(bundle.snowflakes || 0) | 0));
    const dex = bundle.dex && G.DEX_BY[Number(bundle.dex)] ? Number(bundle.dex) : null;
    const shiny = !!bundle.shiny;

    save.coins = (save.coins || 0) + coins;
    save.tickets = save.tickets || { t1: 0, t10: 0 };
    save.tickets.t1 = (save.tickets.t1 || 0) + t1;
    save.tickets.t10 = (save.tickets.t10 || 0) + t10;
    save.snowflakes = (save.snowflakes || 0) + snowflakes;
    save.stats = save.stats || {};
    save.stats.coinsEarned = (save.stats.coinsEarned || 0) + coins;

    let isNewMon = false;
    let newStars = 0;
    let isNewShiny = false;
    let monName = '';
    if (dex) {
      monName = G.DEX_BY[dex].name;
      save.owned = save.owned || {};
      if (!save.owned[dex]) {
        save.owned[dex] = { at: Date.now(), from: source, stars: 1 };
        isNewMon = true;
        newStars = 1;
      } else {
        const cur = Math.max(1, save.owned[dex].stars || 1);
        if (cur < 10) {
          save.owned[dex].stars = cur + 1;
          newStars = cur + 1;
        } else {
          save.coins += 300;
          newStars = 10;
        }
      }
      if (shiny) {
        save.shiny = save.shiny || {};
        if (!save.shiny[dex]) {
          save.shiny[dex] = { at: Date.now(), from: source };
          isNewShiny = true;
          save.stats.shinies = (save.stats.shinies || 0) + 1;
        }
      }
    }
    commitInternal(true);
    if (!guest && uid && !banned) flush(true);
    return { coins, t1, t10, dex, shiny, monName, isNewMon, newStars, isNewShiny };
  }

  function pullGacha(n, gen = 1, use = 'coins') {
    if (!save || banned || !G.Gacha) return null;
    const count = n === 10 ? 10 : 1;
    const g = Math.min(9, Math.max(1, Number(gen) | 0));
    const u = (use === 't1' || use === 't10') ? use : 'coins';
    const res = G.Gacha.pull(save, count, g, u);
    if (!res) return null;
    commitInternal(true);
    return res;
  }

  function buyUpgrade(dex, upgId) {
    if (!save || banned || !G.Upgrades) return { ok: false };
    const d = Number(dex);
    if (!save.owned || !save.owned[d] || !G.DEX_BY[d]) return { ok: false };
    const u = G.Upgrades.LIST.find(x => x.id === upgId);
    if (!u) return { ok: false };
    save.pupg = save.pupg || {};
    const levels = save.pupg[d] || (save.pupg[d] = {});
    const lvl = Math.max(0, Number(levels[u.id] || 0) | 0);
    if (lvl >= u.max) return { ok: false };
    const cost = G.Upgrades.cost(u.id, lvl);
    if ((save.coins || 0) < cost) return { ok: false };
    save.coins -= cost;
    levels[u.id] = lvl + 1;
    commitInternal(true);
    return { ok: true, level: lvl + 1, cost };
  }

  function pickStarter(dex, personality = null) {
    if (!save || banned) return false;
    const d = Number(dex);
    const mon = G.DEX_BY[d];
    if (!mon || !mon.starter) return false;
    save.starter = d;
    save.partner = d;
    if (personality) save.personality = clone(personality);
    save.owned = save.owned || {};
    if (!save.owned[d]) save.owned[d] = { at: Date.now(), from: 'starter', stars: 1 };
    commitInternal(true);
    return true;
  }

  function syncCalendarClaims(keys) {
    if (!save || !Array.isArray(keys)) return;
    save.calendarClaims = save.calendarClaims || {};
    for (const k of keys) {
      if (typeof k === 'string' && !save.calendarClaims[k]) {
        save.calendarClaims[k] = Date.now();
      }
    }
  }

  async function claimCalendarGift(gift) {
    if (!save || banned || !gift || !gift.key) return { ok: false, error: 'Regalo inválido.' };
    if (save.calendarClaims && save.calendarClaims[gift.key]) {
      return { ok: false, error: 'Ya has abierto este regalo.' };
    }
    if (!guest && uid && G.Supabase && G.Supabase.ready) {
      const res = await G.Supabase.claimCalendarGift(gift.key);
      if (!res.ok) return res;
    }
    save.calendarClaims = save.calendarClaims || {};
    save.calendarClaims[gift.key] = Date.now();
    const gained = applyBundleInternal({
      coins: Math.min(3000, Number(gift.coins || 0) | 0),
      t1: Math.min(10, Number(gift.t1 || 0) | 0),
      t10: Math.min(2, Number(gift.t10 || 0) | 0),
      dex: gift.dex,
      shiny: !!gift.shiny
    }, 'calendar');
    return { ok: true, gained };
  }

  async function claimRankingReward(rewardKey) {
    if (guest || !uid) return { ok: false, error: 'Inicia sesión para reclamar.' };
    if (banned) return { ok: false, error: 'Tu cuenta está baneada.' };
    const res = await G.Supabase.claimRankingReward(rewardKey);
    if (!res.ok) return res;
    const gained = applyBundleInternal(res.reward, 'ranking');
    return { ok: true, reward: res.reward, gained };
  }

  function recordRescue(dex) {
    if (!save || banned || !G.Game || G.Game.state !== 'playing') return false;
    const d = Number(dex);
    if (!G.DEX_BY[d]) return false;
    save.owned = save.owned || {};
    if (save.owned[d]) return false;
    save.owned[d] = { at: Date.now(), from: 'rescue', stars: 1 };
    commitInternal(false);
    return true;
  }

  function recordWildShiny(dex) {
    if (!save || banned || !G.Game || G.Game.state !== 'playing') return false;
    const d = Number(dex);
    if (!G.DEX_BY[d]) return false;
    save.owned = save.owned || {};
    if (!save.owned[d]) save.owned[d] = { at: Date.now(), from: 'wild', stars: 1 };
    else save.owned[d].stars = Math.min(10, (save.owned[d].stars || 1) + 1);
    save.shiny = save.shiny || {};
    const isNew = !save.shiny[d];
    if (isNew) save.shiny[d] = { at: Date.now(), from: 'wild' };
    save.stats = save.stats || {};
    save.stats.shinies = (save.stats.shinies || 0) + 1;
    commitInternal(false);
    return isNew;
  }

  function recordClassicRun(data) {
    if (!save || banned || !data) return;
    const coins = Math.max(0, Math.min(25000, Number(data.coins || 0) | 0));
    const t1 = Math.max(0, Math.min(15, Number(data.t1 || 0) | 0));
    const t10 = Math.max(0, Math.min(3, Number(data.t10 || 0) | 0));
    const kills = Math.max(0, Number(data.kills || 0) | 0);
    const time = Math.max(0, Number(data.time || 0));
    const level = Math.max(1, Number(data.level || 1) | 0);

    save.coins = (save.coins || 0) + coins;
    save.tickets = save.tickets || { t1: 0, t10: 0 };
    save.tickets.t1 = (save.tickets.t1 || 0) + t1;
    save.tickets.t10 = (save.tickets.t10 || 0) + t10;
    save.stats = save.stats || {};
    save.stats.runs = (save.stats.runs || 0) + 1;
    save.stats.totalKills = (save.stats.totalKills || 0) + kills;
    save.stats.coinsEarned = (save.stats.coinsEarned || 0) + coins;
    if (data.clean) {
      save.stats.bestTime = Math.max(save.stats.bestTime || 0, Math.floor(time));
      if (data.coop) save.stats.bestGroupTime = Math.max(save.stats.bestGroupTime || 0, Math.floor(time));
      save.stats.bestLevel = Math.max(save.stats.bestLevel || 0, level);
    }
    commitInternal(true);
  }

  // Mutador interno controlado para el sistema de misiones y logros (Progress)
  function withProgressSave(fn) {
    if (!save || banned || typeof fn !== 'function') return null;
    return fn(save, commitInternal);
  }

  function setName(n) {
    const clean = String(n || '').trim().slice(0, 20);
    if (!save || guest || clean.length < 2) return false;
    name = clean;
    save.name = clean;
    commitInternal(true);
    return true;
  }

  // ---------------- HELPERS DE COLECCIÓN Y COMBATE POKÉBOSS ----------------

  function getStars(dex) {
    if (!save || !save.owned || !save.owned[dex]) return 1;
    return Math.min(10, Math.max(1, save.owned[dex].stars || 1));
  }

  function setPartner(dex, useShiny = false) {
    if (!save || !save.owned[dex] || !G.DEX_BY[dex]) return false;
    save.partner = dex;
    save.partnerShiny = !!(useShiny && save.shiny && save.shiny[dex]);
    commitInternal(true);
    return true;
  }

  function getFighterConfig(dexOverride = null) {
    const s = save || newSave('Invitado');
    const dex = (dexOverride && s.owned[dexOverride] && G.DEX_BY[dexOverride]) ? dexOverride : (s.partner || 25);
    const mon = G.DEX_BY[dex] || G.DEX_BY[25] || G.DEX[0];
    const shiny = !!(s.partnerShiny && s.shiny && s.shiny[mon.dex]);
    const stars = getStars(mon.dex);
    const levels = (s.pupg && s.pupg[mon.dex]) || {};
    const perks = G.Upgrades ? G.Upgrades.perks(levels) : { hp: 0, atkMul: 1, spdMul: 1, cdMul: 1, dmgReduce: 0, regen: 0 };

    const isXmas = !!(mon.dex === 25 && s.variants && s.variants['25_xmas']);
    const starHpMul = 1 + (stars - 1) * 0.10 + (isXmas ? 0.10 : 0);
    const starAtkMul = 1 + (stars - 1) * 0.06 + (isXmas ? 0.10 : 0);
    const starSpdMul = 1 + (stars - 1) * 0.02 + (isXmas ? 0.05 : 0);

    const hp = Math.round((mon.hp * 4.0 + (perks.hp || 0) * 4.0) * starHpMul);
    const atk = Math.round(mon.atk * 56 * (perks.atkMul || 1) * starAtkMul);
    const spd = Math.round(mon.spd * 0.94 * (perks.spdMul || 1) * starSpdMul);

    const startId = G.startMoveOf ? G.startMoveOf(mon.dex) : 'tackle';
    const pool = G.Moves ? G.Moves.poolFor(mon).filter(id => id !== startId && G.Moves.BY_ID[id] && G.Moves.BY_ID[id].kind !== 'buff') : [];
    const secondId = pool.length ? pool[mon.dex % pool.length] : null;
    const moves = secondId ? [startId, secondId] : [startId];

    return {
      dex: mon.dex,
      mon,
      name: isXmas ? (mon.name + ' Navideño') : mon.name,
      types: mon.types,
      rarity: mon.rarity,
      shiny,
      stars,
      isXmas,
      variant: isXmas ? 'xmas' : null,
      hp,
      atk,
      spd,
      cdMul: perks.cdMul || 1,
      dmgReduce: perks.dmgReduce || 0,
      regen: Math.max(0.8, perks.regen || 0),
      moves
    };
  }

  function markBossSpecial(dex) {
    if (!save || banned) return;
    if (!G.BossRush || !G.BossRush.active) return;
    save.stats = save.stats || {};
    if (dex === 890) save.stats.eternatusSlain = (save.stats.eternatusSlain || 0) + 1;
    if (dex === 493) save.stats.arceusSlain = (save.stats.arceusSlain || 0) + 1;
    commitInternal(true);
  }

  function recordGauntletResult(roundReached, bossesDefeated, elapsedSecs, rewardCoins, rewardT1, rewardT10) {
    if (!save || banned) return;
    if (!G.BossRush || !G.BossRush.active) return;
    const bosses = Math.max(0, Math.min(200, Number(bossesDefeated || 0) | 0));
    const round = Math.max(1, Math.min(200, Number(roundReached || 1) | 0));
    const maxCoins = bosses * 650 + 2500;
    const maxT1 = bosses * 2 + 5;
    const maxT10 = Math.floor(bosses / 3) + 2;

    const coins = Math.max(0, Math.min(maxCoins, Number(rewardCoins || 0) | 0));
    const t1 = Math.max(0, Math.min(maxT1, Number(rewardT1 || 0) | 0));
    const t10 = Math.max(0, Math.min(maxT10, Number(rewardT10 || 0) | 0));

    save.coins = (save.coins || 0) + coins;
    save.tickets = save.tickets || { t1: 0, t10: 0 };
    save.tickets.t1 = (save.tickets.t1 || 0) + t1;
    save.tickets.t10 = (save.tickets.t10 || 0) + t10;
    save.stats = save.stats || {};
    save.stats.runs = (save.stats.runs || 0) + 1;
    save.stats.bossesTotal = (save.stats.bossesTotal || 0) + bosses;
    save.stats.coinsEarned = (save.stats.coinsEarned || 0) + coins;
    save.stats.bestBosses = Math.max(save.stats.bestBosses || 0, bosses);
    save.stats.bestRound = Math.max(save.stats.bestRound || 0, round);
    if (elapsedSecs > 0) {
      save.stats.bestTime = Math.max(save.stats.bestTime || 0, Math.min(86400, Number(elapsedSecs)));
    }
    commitInternal(true);
  }

  function recordSoloResult(won, bossesDefeated, elapsedSecs, rewardCoins, rewardT1, rewardT10) {
    recordGauntletResult(Math.max(1, bossesDefeated + (won ? 0 : 1)), bossesDefeated, elapsedSecs, rewardCoins, rewardT1, rewardT10);
  }

  function addSnowflakes(amount) {
    if (!save || banned) return 0;
    const n = Math.max(0, Math.floor(amount || 0));
    save.snowflakes = (save.snowflakes || 0) + n;
    commitInternal(true);
    if (!guest && uid && !banned) flush(true);
    return save.snowflakes;
  }

  function spendSnowflakes(amount) {
    if (!save || banned) return false;
    const n = Math.max(0, Math.floor(amount || 0));
    if ((save.snowflakes || 0) < n) return false;
    save.snowflakes -= n;
    commitInternal(true);
    if (!guest && uid && !banned) flush(true);
    return true;
  }

  function unlockVariant(variantKey) {
    if (!save || banned || !variantKey) return false;
    save.variants = save.variants || {};
    save.variants[variantKey] = Date.now();
    commitInternal(true);
    if (!guest && uid && !banned) flush(true);
    return true;
  }

  function hasVariant(variantKey) {
    return !!(save && save.variants && save.variants[variantKey]);
  }

  function unlockTitle(titleStr) {
    if (!save || banned || !titleStr) return false;
    save.titles = save.titles || ['Entrenador Novato'];
    if (!save.titles.includes(titleStr)) save.titles.push(titleStr);
    save.profile = save.profile || {};
    save.profile.title = titleStr;
    commitInternal(true);
    if (!guest && uid && !banned) flush(true);
    return true;
  }

  function setTitle(titleStr) {
    if (!save || banned || !titleStr) return false;
    if (save.titles && save.titles.includes(titleStr)) {
      save.profile = save.profile || {};
      save.profile.title = titleStr;
      commitInternal(true);
      return true;
    }
    return false;
  }

  function recordWinterRun(score, bosses, bestCombo, rank, earnedSnowflakes) {
    if (!save || banned) return;
    save.winterStats = save.winterStats || { bestScore: 0, bestBosses: 0, bestCombo: 0, runs: 0, rankS: 0 };
    save.winterStats.runs = (save.winterStats.runs || 0) + 1;
    save.winterStats.bestScore = Math.max(save.winterStats.bestScore || 0, score || 0);
    save.winterStats.bestBosses = Math.max(save.winterStats.bestBosses || 0, bosses || 0);
    save.winterStats.bestCombo = Math.max(save.winterStats.bestCombo || 0, bestCombo || 0);
    if (rank === 'S') save.winterStats.rankS = (save.winterStats.rankS || 0) + 1;
    if (earnedSnowflakes > 0) save.snowflakes = (save.snowflakes || 0) + earnedSnowflakes;
    commitInternal(true);
    if (!guest && uid && !banned) flush(true);
  }

  function buyWinterTicket(kind, cost) {
    if (!save || banned) return false;
    if (kind !== 't1' && kind !== 't10') return false;
    const n = Math.max(0, Math.floor(cost || 0));
    if ((save.snowflakes || 0) < n) return false;
    save.snowflakes -= n;
    save.tickets = save.tickets || { t1: 0, t10: 0 };
    save.tickets[kind] = (save.tickets[kind] || 0) + 1;
    commitInternal(true);
    if (!guest && uid && !banned) flush(true);
    return true;
  }

  async function redeemCode(rawCode) {
    if (banned) return { ok: false, error: 'Tu cuenta está baneada.' };
    const clean = String(rawCode || '').trim().toUpperCase();
    if (!clean) return { ok: false, error: 'Escribe un código válido.' };

    // Código festivo especial de Navidad 2026 (garantizado para invitados y registrados)
    if (clean === 'NAVIDAD2026') {
      if (!save) return { ok: false, error: 'Cargando partida…' };
      save.promos = save.promos || {};
      if (save.promos['NAVIDAD2026']) {
        return { ok: false, error: 'Ya has canjeado el código NAVIDAD2026 en esta cuenta.' };
      }
      save.promos['NAVIDAD2026'] = Date.now();
      save.snowflakes = (save.snowflakes || 0) + 100;
      save.coins = (save.coins || 0) + 1500;
      save.tickets = save.tickets || { t1: 0, t10: 0 };
      save.tickets.t1 = (save.tickets.t1 || 0) + 5;
      save.tickets.t10 = (save.tickets.t10 || 0) + 1;
      save.stats = save.stats || {};
      save.stats.coinsEarned = (save.stats.coinsEarned || 0) + 1500;
      commitInternal(true);
      if (!guest && uid && !banned) flush(true);
      return {
        ok: true,
        reward: { snowflakes: 100, coins: 1500, t1: 5, t10: 1 },
        gained: { snowflakes: 100, coins: 1500, t1: 5, t10: 1 }
      };
    }

    if (guest || !uid) {
      return { ok: false, error: 'Inicia sesión en Cuenta / Registro para canjear este código.' };
    }
    const res = await G.Supabase.redeemPromoCode(clean);
    if (!res.ok) return res;
    const gained = applyBundleInternal(res.reward, 'promo');
    return { ok: true, reward: res.reward, gained };
  }

  function snapshot() {
    return { uid, email, name, guest, isAdmin, banned, banInfo, syncState, save: deepFreeze(clone(save)) };
  }

  return Object.freeze({
    init, register, login, logout, commit, flush,
    getStars, setPartner, setName, getFighterConfig, markBossSpecial, recordGauntletResult, recordSoloResult,
    pullGacha, buyUpgrade, pickStarter, syncCalendarClaims, claimCalendarGift, claimRankingReward,
    recordRescue, recordWildShiny, recordClassicRun, withProgressSave, redeemCode,
    addSnowflakes, spendSnowflakes, unlockVariant, hasVariant, unlockTitle, setTitle, recordWinterRun, buyWinterTicket,
    onChange(fn) { listeners.add(fn); },
    onBan(fn) { banListeners.add(fn); },
    get uid() { return uid; },
    get email() { return email; },
    get name() { return name; },
    get guest() { return guest; },
    get isAdmin() { return isAdmin; },
    get banned() { return banned; },
    get banInfo() { return banInfo; },
    get syncState() { return syncState; },
    get save() { return deepFreeze(clone(save)); },
    get eternatusDefeated() { return !!(save && save.stats && save.stats.eternatusSlain > 0); },
    get arceusDefeated() { return !!(save && save.stats && save.stats.arceusSlain > 0); },
    get online() { return !guest && !!uid && !banned; }
  });
})();
