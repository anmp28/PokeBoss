/* ============ supabase-service.js — Cliente Supabase (Auth + Postgres + Realtime) ============
 * Hecho por: Ancor Montalvo Pena
 *
 * Carga @supabase/supabase-js v2 desde CDN oficial mediante dynamic import()
 * para mantener compatibilidad total con Vercel y despliegues estáticos.
 *
 * Tablas en Postgres (ver /supabase/schema.sql):
 *   public.users       -> perfil, guardado jsonb, monedas, pokedex, estrellas, banned
 *   public.bans        -> estado de baneo en tiempo real
 *   public.admins      -> uid de administradores autorizados
 *   public.coop_rooms  -> salas cooperativas online (lobby + estado de ronda)
 *
 * Sincronización de combate Co-op en tiempo real:
 *   Canal Supabase Realtime ('room:' + code) con Broadcast + Presence (<50ms)
 */
G.Supabase = (() => {
  const SDK_URLS = [
    'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm',
    'https://esm.sh/@supabase/supabase-js@2'
  ];
  const UMD_URL = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.min.js';

  let sbMod = null;
  let client = null;
  let initPromise = null;
  let initError = null;
  let msgSeq = 0;

  // Canal Realtime activo de la sala cooperativa
  let activeChannelCode = null;
  let activeChannel = null;
  let activeChannelJoined = false;
  let roomWatchers = new Set();
  let hitWatchers = new Set();
  let castWatchers = new Set();
  let playerStateWatchers = new Set();
  let bossStateWatchers = new Set();
  let roomPollTimer = 0;

  function readySync() { return !!client; }

  function loadUmdScript(url) {
    return new Promise((resolve, reject) => {
      if (window.supabase && typeof window.supabase.createClient === 'function') {
        resolve(window.supabase);
        return;
      }
      const s = document.createElement('script');
      s.src = url;
      s.async = true;
      s.onload = () => {
        if (window.supabase && typeof window.supabase.createClient === 'function') resolve(window.supabase);
        else reject(new Error('Supabase UMD no inicializó createClient'));
      };
      s.onerror = () => reject(new Error('No se pudo cargar script UMD de Supabase'));
      document.head.appendChild(s);
    });
  }

  async function loadSdk() {
    if (sbMod) return sbMod;
    if (window.supabase && typeof window.supabase.createClient === 'function') {
      sbMod = window.supabase;
      return sbMod;
    }
    let lastErr = null;
    try {
      sbMod = await loadUmdScript(UMD_URL);
      return sbMod;
    } catch (e) {
      lastErr = e;
    }
    for (const url of SDK_URLS) {
      try {
        const mod = await import(url);
        if (mod && typeof mod.createClient === 'function') {
          sbMod = mod;
          return mod;
        }
      } catch (e) {
        lastErr = e;
      }
    }
    throw lastErr || new Error('No se pudo cargar @supabase/supabase-js');
  }

  async function init() {
    if (readySync()) return true;
    if (initPromise) return initPromise;
    initPromise = (async () => {
      const cfg = G.SUPABASE_CONFIG;
      if (!cfg || !cfg.url || !cfg.anonKey) {
        initError = 'Falta configuración de Supabase.';
        return false;
      }
      if (!/^https?:$/.test(location.protocol)) {
        initError = 'Supabase requiere HTTP/HTTPS.';
        return false;
      }
      try {
        const mod = await loadSdk();
        client = mod.createClient(cfg.url, cfg.anonKey, {
          auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: false
          },
          realtime: {
            params: { eventsPerSecond: 30 }
          }
        });
        initError = null;
        return true;
      } catch (e) {
        initError = e && e.message ? e.message : 'Error cargando Supabase';
        console.warn('[Supabase] init failed:', e);
        return false;
      } finally {
        initPromise = null;
      }
    })();
    return initPromise;
  }

  function toUser(u) {
    if (!u || !u.id) return null;
    const meta = u.user_metadata || {};
    return {
      uid: u.id,
      email: u.email || '',
      displayName: meta.display_name || meta.name || ''
    };
  }

  function mapAuthError(e) {
    const msg = String((e && (e.message || e.error_description)) || '');
    const low = msg.toLowerCase();
    if (low.includes('already registered') || low.includes('already been registered')) {
      return 'Ese correo electrónico ya está registrado.';
    }
    if (low.includes('invalid login credentials')) {
      return 'Correo o contraseña incorrectos.';
    }
    if (low.includes('email not confirmed')) {
      return 'Debes confirmar tu correo electrónico antes de iniciar sesión.';
    }
    if (low.includes('invalid email') || low.includes('unable to validate email')) {
      return 'El correo electrónico no es válido.';
    }
    if (low.includes('password should be at least') || low.includes('weak')) {
      return 'La contraseña debe tener al menos 6 caracteres.';
    }
    if (low.includes('rate limit') || low.includes('too many requests')) {
      return 'Demasiados intentos seguidos. Espera un momento.';
    }
    if (low.includes('failed to fetch') || low.includes('network')) {
      return 'Sin conexión a internet.';
    }
    return msg ? 'Error Supabase: ' + msg : 'Error de autenticación.';
  }

  function mapRpcError(e, fallback) {
    const msg = String((e && e.message) || '');
    if (msg.includes('ROOM_NOT_FOUND')) return 'No existe ninguna sala con ese código.';
    if (msg.includes('ROOM_ENDED')) return 'Esa sala ya ha terminado.';
    if (msg.includes('ROOM_STARTED')) return 'La partida ya ha empezado.';
    if (msg.includes('ROOM_FULL')) return 'La sala está llena (máximo 4 jugadores).';
    if (msg.includes('USER_BANNED')) return 'Tu cuenta está baneada.';
    if (msg.includes('NOT_ADMIN')) return 'Solo administradores autorizados.';
    if (msg.includes('AUTH_REQUIRED')) return 'Debes iniciar sesión primero.';
    if (msg.includes('CODE_NOT_FOUND')) return 'Ese código no existe.';
    if (msg.includes('CODE_INACTIVE')) return 'Este código está pausado o desactivado.';
    if (msg.includes('CODE_EXPIRED')) return 'Este código ya ha caducado.';
    if (msg.includes('CODE_EXHAUSTED')) return 'Este código ya alcanzó el límite de usos.';
    if (msg.includes('CODE_ALREADY_REDEEMED')) return 'Ya has canjeado este código antes.';
    if (msg.includes('INVALID_CODE_FORMAT')) return 'El código debe tener 3–24 caracteres (A-Z, 0-9, _ o -).';
    if (msg.includes('NO_RANKING_RECORD')) return 'Registra primero una partida en el Guantelete Infinito.';
    if (msg.includes('REQUIREMENT_NOT_MET')) return 'Aún no cumples el requisito de tiempo o puesto.';
    if (msg.includes('ALREADY_CLAIMED')) return 'Ya has reclamado esta recompensa.';
    if (msg.includes('CALENDAR_LOCKED')) return 'Ese regalo todavía está bloqueado por fecha.';
    if (msg.includes('INVALID_CALENDAR_KEY')) return 'Regalo de calendario no válido.';
    return msg || fallback || 'Error de operación.';
  }

  async function register(email, pass, displayName) {
    const ok = await init();
    if (!ok) return { ok: false, error: initError || 'Supabase no disponible.' };
    const cleanName = (displayName || 'Entrenador').trim().slice(0, 20) || 'Entrenador';
    try {
      const { data, error } = await client.auth.signUp({
        email: email.trim(),
        password: pass,
        options: { data: { display_name: cleanName } }
      });
      if (error) return { ok: false, error: mapAuthError(error) };
      if (data && data.user && !data.session) {
        return {
          ok: false,
          pendingConfirmation: true,
          error: 'Cuenta creada. Revisa tu correo para confirmarla (o desactiva Confirm Email en Supabase Auth).'
        };
      }
      return { ok: true, user: toUser(data && data.user) };
    } catch (e) {
      return { ok: false, error: mapAuthError(e) };
    }
  }

  async function login(email, pass) {
    const ok = await init();
    if (!ok) return { ok: false, error: initError || 'Supabase no disponible.' };
    try {
      const { data, error } = await client.auth.signInWithPassword({
        email: email.trim(),
        password: pass
      });
      if (error) return { ok: false, error: mapAuthError(error) };
      return { ok: true, user: toUser(data && data.user) };
    } catch (e) {
      return { ok: false, error: mapAuthError(e) };
    }
  }

  async function logout() {
    if (!client) return;
    try { await client.auth.signOut(); } catch (e) { /* nada */ }
  }

  function onAuth(cb) {
    if (!client) return () => {};
    let active = true;
    let lastUid = undefined;
    const notify = session => {
      if (!active) return;
      const u = toUser(session && session.user);
      const curUid = u ? u.uid : null;
      if (curUid === lastUid) return;
      lastUid = curUid;
      cb(u);
    };
    client.auth.getSession()
      .then(({ data }) => notify(data && data.session))
      .catch(() => notify(null));
    const { data: sub } = client.auth.onAuthStateChange((_ev, session) => {
      notify(session);
    });
    return () => {
      active = false;
      if (sub && sub.subscription) sub.subscription.unsubscribe();
    };
  }

  function normalizeUserRow(row) {
    if (!row) return null;
    return {
      uid: row.id,
      name: row.name || 'Entrenador',
      email: row.email || '',
      save: row.save || null,
      banned: !!row.banned,
      banReason: row.ban_reason || '',
      bannedAt: Number(row.banned_at || 0),
      bannedBy: row.banned_by || '',
      createdAt: Number(row.created_at || 0),
      updatedAt: Number(row.updated_at || 0)
    };
  }

  function normalizeBanRow(row) {
    if (!row) return null;
    return {
      uid: row.uid,
      active: !!row.active,
      reason: row.reason || '',
      bannedAt: Number(row.banned_at || 0),
      bannedBy: row.banned_by || ''
    };
  }

  async function loadUser(uid) {
    const ok = await init();
    if (!ok || !uid) return { user: null, ban: null };
    const [uRes, bRes] = await Promise.all([
      client.from('users').select('*').eq('id', uid).maybeSingle(),
      client.from('bans').select('*').eq('uid', uid).maybeSingle()
    ]);
    if (uRes.error) throw uRes.error;
    return {
      user: normalizeUserRow(uRes.data),
      ban: bRes && !bRes.error ? normalizeBanRow(bRes.data) : null
    };
  }

  async function saveUser(uid, payload) {
    const ok = await init();
    if (!ok || !uid) return false;
    const { error } = await client.from('users').update({
      name: payload.name,
      email: payload.email,
      updated_at: payload.updatedAt || Date.now(),
      save: payload.save
    }).eq('id', uid);
    if (error) throw error;
    return true;
  }

  async function ensureUserRecord(uid, initialRecord) {
    const ok = await init();
    if (!ok || !uid) return null;
    const { data: existing } = await client.from('users').select('*').eq('id', uid).maybeSingle();
    if (existing) return normalizeUserRow(existing);
    const { data, error } = await client.from('users').upsert({
      id: uid,
      name: initialRecord.name || 'Entrenador',
      email: initialRecord.email || '',
      save: initialRecord.save || {},
      banned: false,
      ban_reason: '',
      banned_at: 0,
      banned_by: '',
      created_at: initialRecord.createdAt || Date.now(),
      updated_at: initialRecord.updatedAt || Date.now()
    }, { onConflict: 'id' }).select('*').maybeSingle();
    if (error) throw error;
    return normalizeUserRow(data);
  }

  function watchBan(uid, cb) {
    if (!readySync() || !uid) return () => {};
    let uData = null;
    let bData = null;
    let closed = false;

    const emit = () => {
      if (closed) return;
      const banned = !!(
        (uData && uData.banned === true) ||
        (bData && bData.active === true)
      );
      const reason = (bData && bData.reason) || (uData && uData.banReason) || 'Acceso restringido por un administrador.';
      const bannedAt = (bData && bData.bannedAt) || (uData && uData.bannedAt) || 0;
      const bannedBy = (bData && bData.bannedBy) || (uData && uData.bannedBy) || '';
      cb({ banned, reason, bannedAt, bannedBy });
    };

    const refresh = async () => {
      if (closed) return;
      try {
        const res = await loadUser(uid);
        uData = res.user;
        bData = res.ban;
        emit();
      } catch (e) { /* reintentará en el siguiente ciclo */ }
    };

    const ch = client.channel('ban-watch:' + uid)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'users', filter: 'id=eq.' + uid }, payload => {
        uData = payload.new ? normalizeUserRow(payload.new) : null;
        emit();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bans', filter: 'uid=eq.' + uid }, payload => {
        bData = payload.new ? normalizeBanRow(payload.new) : null;
        emit();
      })
      .subscribe();

    const poll = setInterval(refresh, 15000);
    return () => {
      closed = true;
      clearInterval(poll);
      client.removeChannel(ch).catch(() => {});
    };
  }

  async function isAdmin(uid) {
    const ok = await init();
    if (!ok || !uid) return false;
    try {
      const { data, error } = await client.from('admins').select('uid').eq('uid', uid).maybeSingle();
      return !error && !!(data && data.uid === uid);
    } catch (e) {
      return false;
    }
  }

  // ---------------- PANEL DE ADMINISTRACIÓN ----------------

  async function adminGetUsers() {
    const ok = await init();
    if (!ok) return [];
    const [uRes, bRes] = await Promise.all([
      client.from('users').select('*'),
      client.from('bans').select('*')
    ]);
    if (uRes.error) throw uRes.error;
    const bansMap = new Map();
    if (bRes && !bRes.error && Array.isArray(bRes.data)) {
      for (const b of bRes.data) bansMap.set(b.uid, b);
    }
    return (uRes.data || []).map(row => {
      const b = bansMap.get(row.id);
      const save = row.save || {};
      const st = save.stats || {};
      const banned = !!(row.banned === true || (b && b.active === true));
      return {
        uid: row.id,
        name: row.name || 'Entrenador',
        email: row.email || '',
        coins: Number(save.coins || 0),
        runs: Number(st.runs || 0),
        wins: Number(st.arceusSlain || st.eternatusSlain || st.rushWins || 0),
        bestRound: Number(st.bestRound || 0),
        updatedAt: Number(row.updated_at || row.created_at || 0),
        banned,
        banReason: (b && b.reason) || row.ban_reason || '',
        bannedAt: Number((b && b.banned_at) || row.banned_at || 0)
      };
    }).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  }

  async function adminSetBan(targetUid, banned, reason = '', adminName = 'Admin') {
    const ok = await init();
    if (!ok || !targetUid) return { ok: false, error: 'Supabase no disponible.' };
    const cleanReason = banned ? (String(reason || '').trim() || 'Incumplimiento de normas de PokéBoss.') : '';
    try {
      const { error } = await client.rpc('admin_set_ban', {
        p_target_uid: targetUid,
        p_banned: !!banned,
        p_reason: cleanReason,
        p_admin_name: adminName || 'Admin'
      });
      if (error) return { ok: false, error: mapRpcError(error, 'No tienes permisos de administrador en Supabase.') };
      return { ok: true };
    } catch (e) {
      return { ok: false, error: mapRpcError(e, 'No tienes permisos de administrador en Supabase.') };
    }
  }

  async function adminGetRooms() {
    const ok = await init();
    if (!ok) return [];
    const { data, error } = await client.from('coop_rooms').select('*').neq('status', 'ended');
    if (error) throw error;
    return (data || []).map(row => {
      const r = normalizeRoomRow(row);
      return {
        code: r.code,
        hostUid: r.hostUid,
        hostName: r.hostName,
        mode: r.mode,
        status: r.status,
        createdAt: r.createdAt,
        players: r.players ? Object.values(r.players) : []
      };
    }).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }

  async function adminCloseRoom(code) {
    const ok = await init();
    if (!ok || !code) return false;
    const c = String(code).trim().toUpperCase();
    const { error } = await client.rpc('admin_close_room', { p_code: c });
    if (error) return false;
    try {
      const tmp = client.channel('room:' + c);
      tmp.subscribe(st => {
        if (st === 'SUBSCRIBED') {
          tmp.send({ type: 'broadcast', event: 'room_ended', payload: { closedByAdmin: true } })
            .finally(() => setTimeout(() => client.removeChannel(tmp).catch(() => {}), 300));
        }
      });
    } catch (e) { /* nada */ }
    return true;
  }

  // ---------------- CÓDIGOS DE CANJE (ADMIN + JUGADOR) ----------------

  function normalizePromoRow(row) {
    if (!row) return null;
    return {
      code: row.code,
      label: row.label || 'Recompensa',
      coins: Number(row.coins || 0),
      t1: Number(row.t1 || 0),
      t10: Number(row.t10 || 0),
      dex: row.dex ? Number(row.dex) : null,
      shiny: !!row.shiny,
      maxUses: Number(row.max_uses || 1),
      usedCount: Number(row.used_count || 0),
      active: row.active !== false,
      createdBy: row.created_by || 'Admin',
      createdAt: Number(row.created_at || 0),
      expiresAt: row.expires_at ? Number(row.expires_at) : null
    };
  }

  async function adminGetPromoCodes() {
    const ok = await init();
    if (!ok) return [];
    const { data, error } = await client.from('promo_codes').select('*').order('created_at', { ascending: false });
    if (error) throw error;
    return (data || []).map(normalizePromoRow);
  }

  async function adminCreatePromoCode(opts) {
    const ok = await init();
    if (!ok) return { ok: false, error: 'Supabase no disponible.' };
    try {
      const { data, error } = await client.rpc('admin_create_promo_code', {
        p_code: String(opts.code || '').trim().toUpperCase(),
        p_label: String(opts.label || 'Recompensa').trim().slice(0, 48) || 'Recompensa',
        p_coins: Math.max(0, Number(opts.coins || 0) | 0),
        p_t1: Math.max(0, Number(opts.t1 || 0) | 0),
        p_t10: Math.max(0, Number(opts.t10 || 0) | 0),
        p_dex: opts.dex && Number(opts.dex) > 0 ? Number(opts.dex) : null,
        p_shiny: !!opts.shiny,
        p_max_uses: Math.max(1, Number(opts.maxUses || 100) | 0),
        p_days_valid: Math.max(0, Number(opts.daysValid || 0) | 0)
      });
      if (error) return { ok: false, error: mapRpcError(error, 'No se pudo crear el código.') };
      return { ok: true, promo: normalizePromoRow(data) };
    } catch (e) {
      return { ok: false, error: mapRpcError(e, 'No se pudo crear el código.') };
    }
  }

  async function adminTogglePromoCode(code, active) {
    const ok = await init();
    if (!ok) return { ok: false, error: 'Supabase no disponible.' };
    try {
      const { error } = await client.rpc('admin_toggle_promo_code', {
        p_code: String(code || '').trim().toUpperCase(),
        p_active: !!active
      });
      if (error) return { ok: false, error: mapRpcError(error, 'Error al actualizar el código.') };
      return { ok: true };
    } catch (e) {
      return { ok: false, error: mapRpcError(e, 'Error al actualizar el código.') };
    }
  }

  async function adminDeletePromoCode(code) {
    const ok = await init();
    if (!ok) return { ok: false, error: 'Supabase no disponible.' };
    try {
      const { error } = await client.rpc('admin_delete_promo_code', {
        p_code: String(code || '').trim().toUpperCase()
      });
      if (error) return { ok: false, error: mapRpcError(error, 'Error al eliminar el código.') };
      return { ok: true };
    } catch (e) {
      return { ok: false, error: mapRpcError(e, 'Error al eliminar el código.') };
    }
  }

  async function redeemPromoCode(code) {
    const ok = await init();
    if (!ok) return { ok: false, error: 'Supabase no disponible.' };
    try {
      const { data, error } = await client.rpc('redeem_promo_code', {
        p_code: String(code || '').trim().toUpperCase()
      });
      if (error) return { ok: false, error: mapRpcError(error, 'No se pudo canjear el código.') };
      return { ok: true, reward: data };
    } catch (e) {
      return { ok: false, error: mapRpcError(e, 'No se pudo canjear el código.') };
    }
  }

  // ---------------- RANKINGS DE TIEMPO Y RECOMPENSAS ----------------

  function normalizeRankRow(row) {
    if (!row) return null;
    return {
      uid: row.uid,
      name: row.name || 'Entrenador',
      dex: Number(row.dex || 25),
      shiny: !!row.shiny,
      stars: Number(row.stars || 1),
      bestSoloSecs: Number(row.best_solo_secs || 0),
      bestCoopSecs: Number(row.best_coop_secs || 0),
      bestRound: Number(row.best_round || 0),
      bestBosses: Number(row.best_bosses || 0),
      fastestEternatusSecs: Number(row.fastest_eternatus_secs || 0),
      fastestArceusSecs: Number(row.fastest_arceus_secs || 0),
      updatedAt: Number(row.updated_at || 0)
    };
  }

  async function getBossRankings(limit = 60) {
    const ok = await init();
    if (!ok) return [];
    const { data, error } = await client.from('boss_rankings').select('*').limit(limit);
    if (error) throw error;
    return (data || []).map(normalizeRankRow);
  }

  async function submitBossRun(run) {
    const ok = await init();
    if (!ok) return { ok: false, error: 'Supabase no disponible.' };
    try {
      const { data, error } = await client.rpc('submit_boss_run', {
        p_name: String(run.name || 'Entrenador').slice(0, 20),
        p_dex: Number(run.dex || 25),
        p_shiny: !!run.shiny,
        p_stars: Math.max(1, Math.min(10, Number(run.stars || 1) | 0)),
        p_is_coop: !!run.isCoop,
        p_secs: Math.max(0, Number(run.secs || 0) | 0),
        p_round: Math.max(1, Number(run.round || 1) | 0),
        p_bosses: Math.max(0, Number(run.bosses || 0) | 0),
        p_eternatus_secs: Math.max(0, Number(run.eternatusSecs || 0) | 0),
        p_arceus_secs: Math.max(0, Number(run.arceusSecs || 0) | 0)
      });
      if (error) return { ok: false, error: mapRpcError(error) };
      return { ok: true, row: normalizeRankRow(data) };
    } catch (e) {
      return { ok: false, error: mapRpcError(e) };
    }
  }

  async function getMyRankingClaims() {
    const ok = await init();
    if (!ok) return [];
    const { data, error } = await client.from('ranking_reward_claims').select('reward_key');
    if (error) return [];
    return (data || []).map(r => r.reward_key);
  }

  async function claimRankingReward(rewardKey) {
    const ok = await init();
    if (!ok) return { ok: false, error: 'Supabase no disponible.' };
    try {
      const { data, error } = await client.rpc('claim_ranking_reward', { p_reward_key: rewardKey });
      if (error) return { ok: false, error: mapRpcError(error, 'No se pudo reclamar la recompensa.') };
      return { ok: true, reward: data };
    } catch (e) {
      return { ok: false, error: mapRpcError(e, 'No se pudo reclamar la recompensa.') };
    }
  }

  async function adminDeleteRanking(targetUid) {
    const ok = await init();
    if (!ok || !targetUid) return { ok: false, error: 'Supabase no disponible.' };
    try {
      const { error } = await client.rpc('admin_delete_ranking', { p_target_uid: targetUid });
      if (error) return { ok: false, error: mapRpcError(error, 'No se pudo eliminar el registro.') };
      return { ok: true };
    } catch (e) {
      return { ok: false, error: mapRpcError(e, 'No se pudo eliminar el registro.') };
    }
  }

  // ---------------- CALENDARIO DE ADVIENTO Y NAVIDAD ----------------

  async function getMyCalendarClaims() {
    const ok = await init();
    if (!ok) return [];
    const { data, error } = await client.from('calendar_claims').select('claim_key');
    if (error) return [];
    return (data || []).map(r => r.claim_key);
  }

  async function claimCalendarGift(claimKey) {
    const ok = await init();
    if (!ok) return { ok: false, error: 'Supabase no disponible.' };
    try {
      const { data, error } = await client.rpc('claim_calendar_gift', { p_claim_key: claimKey });
      if (error) return { ok: false, error: mapRpcError(error, 'No se pudo abrir este regalo.') };
      return { ok: true, claim: data };
    } catch (e) {
      return { ok: false, error: mapRpcError(e, 'No se pudo abrir este regalo.') };
    }
  }

  // ---------------- SALAS COOPERATIVAS EN SUPABASE (Postgres + Realtime) ----------------

  function normalizeRoomRow(row) {
    if (!row) return null;
    return {
      code: row.code,
      hostUid: row.host_uid || '',
      hostName: row.host_name || 'Anfitrión',
      mode: row.mode || 'endless',
      bossDex: Number(row.boss_dex || 144),
      bossTier: Number(row.boss_tier || 1),
      status: row.status || 'lobby',
      round: Number(row.round || 1),
      seed: Number(row.seed || 4242),
      players: row.players || {},
      bossState: row.boss_state || null,
      over: row.over || null,
      closedByAdmin: !!row.closed_by_admin,
      createdAt: Number(row.created_at || 0),
      updatedAt: Number(row.updated_at || 0)
    };
  }

  async function teardownRoomChannel() {
    clearInterval(roomPollTimer);
    roomPollTimer = 0;
    const ch = activeChannel;
    activeChannel = null;
    activeChannelCode = null;
    activeChannelJoined = false;
    if (ch && client) {
      try { await ch.untrack(); } catch (e) {}
      try { await client.removeChannel(ch); } catch (e) {}
    }
  }

  function ensureRoomChannel(code) {
    if (!client || !code) return null;
    const c = String(code).trim().toUpperCase();
    if (activeChannel && activeChannelCode === c) return activeChannel;

    if (activeChannel) {
      const prev = activeChannel;
      client.removeChannel(prev).catch(() => {});
    }
    clearInterval(roomPollTimer);

    activeChannelCode = c;
    activeChannelJoined = false;
    const ch = client.channel('room:' + c, {
      config: {
        broadcast: { self: false },
        presence: { key: (G.Profile && G.Profile.uid) || 'anon' }
      }
    });

    ch.on('postgres_changes', {
      event: '*',
      schema: 'public',
      table: 'coop_rooms',
      filter: 'code=eq.' + c
    }, payload => {
      if (payload.eventType === 'DELETE') {
        roomWatchers.forEach(fn => { try { fn(null); } catch (e) {} });
        return;
      }
      if (payload.new) {
        const mapped = normalizeRoomRow(payload.new);
        roomWatchers.forEach(fn => { try { fn(mapped); } catch (e) {} });
      }
    });

    ch.on('broadcast', { event: 'room_ended' }, ({ payload }) => {
      const closedByAdmin = !!(payload && payload.closedByAdmin);
      roomWatchers.forEach(fn => { try { fn({ code: c, status: 'ended', closedByAdmin }); } catch (e) {} });
    });

    ch.on('broadcast', { event: 'player_state' }, ({ payload }) => {
      if (!payload || !payload.uid) return;
      playerStateWatchers.forEach(fn => { try { fn(payload.uid, payload.state); } catch (e) {} });
    });

    ch.on('broadcast', { event: 'boss_state' }, ({ payload }) => {
      if (!payload || !payload.bossState) return;
      bossStateWatchers.forEach(fn => { try { fn(payload.bossState); } catch (e) {} });
    });

    ch.on('broadcast', { event: 'hit' }, ({ payload }) => {
      if (!payload || !payload.hit) return;
      hitWatchers.forEach(fn => { try { fn(payload.id || String(++msgSeq), payload.hit); } catch (e) {} });
    });

    ch.on('broadcast', { event: 'cast' }, ({ payload }) => {
      if (!payload || !payload.cast) return;
      castWatchers.forEach(fn => { try { fn(payload.id || String(++msgSeq), payload.cast); } catch (e) {} });
    });

    ch.subscribe(async status => {
      if (status === 'SUBSCRIBED') {
        activeChannelJoined = true;
        if (G.Profile && G.Profile.uid) {
          try { await ch.track({ uid: G.Profile.uid, at: Date.now() }); } catch (e) {}
        }
      }
    });

    // Respaldo ligero para estados de sala por si la tabla aún no está en supabase_realtime
    roomPollTimer = setInterval(async () => {
      if (!client || activeChannelCode !== c || !roomWatchers.size) return;
      try {
        const { data } = await client.from('coop_rooms').select('*').eq('code', c).maybeSingle();
        if (!data) {
          roomWatchers.forEach(fn => { try { fn(null); } catch (e) {} });
          return;
        }
        const mapped = normalizeRoomRow(data);
        roomWatchers.forEach(fn => { try { fn(mapped); } catch (e) {} });
      } catch (e) {}
    }, 3000);

    activeChannel = ch;
    return ch;
  }

  function broadcast(code, event, payload) {
    if (!readySync() || !code) return;
    const ch = ensureRoomChannel(code);
    if (!ch || !activeChannelJoined) return;
    ch.send({ type: 'broadcast', event, payload }).catch(() => {});
  }

  async function createRoom(code, roomData, hostPlayer) {
    const ok = await init();
    if (!ok) return { ok: false, error: 'Sin conexión a Supabase.' };
    const c = String(code || '').trim().toUpperCase();

    const { data: existing } = await client.from('coop_rooms').select('code,status').eq('code', c).maybeSingle();
    if (existing && existing.status !== 'ended') {
      return { ok: false, error: 'Código en uso, intenta de nuevo.' };
    }
    if (existing && existing.status === 'ended') {
      await client.from('coop_rooms').delete().eq('code', c);
    }

    const row = {
      code: c,
      host_uid: roomData.hostUid,
      host_name: roomData.hostName || 'Anfitrión',
      mode: roomData.mode || 'endless',
      boss_dex: roomData.bossDex || 144,
      boss_tier: roomData.bossTier || 1,
      status: 'lobby',
      round: 1,
      seed: roomData.seed || Math.floor(Math.random() * 1e6),
      players: { [hostPlayer.uid]: hostPlayer },
      boss_state: null,
      over: null,
      closed_by_admin: false,
      created_at: roomData.createdAt || Date.now(),
      updated_at: Date.now()
    };

    const { error } = await client.from('coop_rooms').insert(row);
    if (error) return { ok: false, error: mapRpcError(error, 'No se pudo crear la sala.') };
    ensureRoomChannel(c);
    return { ok: true };
  }

  async function joinRoom(code, playerObj) {
    const ok = await init();
    if (!ok) return { ok: false, error: 'Sin conexión a Supabase.' };
    const c = String(code || '').trim().toUpperCase();
    if (!c) return { ok: false, error: 'Introduce un código de sala.' };

    const { data, error } = await client.rpc('coop_join_room', {
      p_code: c,
      p_player: playerObj
    });
    if (error) return { ok: false, error: mapRpcError(error, 'No se pudo entrar a la sala.') };
    if (!data) return { ok: false, error: 'No existe ninguna sala con ese código.' };
    ensureRoomChannel(c);
    return { ok: true, code: c, room: normalizeRoomRow(data) };
  }

  function watchRoom(code, cb) {
    if (!readySync() || !code) return () => {};
    ensureRoomChannel(code);
    roomWatchers.add(cb);
    return () => { roomWatchers.delete(cb); };
  }

  async function leaveRoom(code, _uid, isHost) {
    if (!readySync() || !code) return;
    const c = String(code).trim().toUpperCase();
    try {
      if (isHost && activeChannel && activeChannelJoined) {
        await activeChannel.send({ type: 'broadcast', event: 'room_ended', payload: { closedByAdmin: false } }).catch(() => {});
      }
      await teardownRoomChannel();
      await client.rpc('coop_leave_room', { p_code: c });
    } catch (e) { /* nada */ }
  }

  async function updateRoom(code, patch) {
    if (!readySync() || !code) return;
    const c = String(code).trim().toUpperCase();
    const rowPatch = { updated_at: Date.now() };
    if ('status' in patch) rowPatch.status = patch.status;
    if ('mode' in patch) rowPatch.mode = patch.mode;
    if ('round' in patch) rowPatch.round = patch.round;
    if ('seed' in patch) rowPatch.seed = patch.seed;
    if ('bossDex' in patch) rowPatch.boss_dex = patch.bossDex;
    if ('bossTier' in patch) rowPatch.boss_tier = patch.bossTier;
    if ('bossState' in patch) rowPatch.boss_state = patch.bossState;
    if ('over' in patch) rowPatch.over = patch.over;
    if ('closedByAdmin' in patch) rowPatch.closed_by_admin = !!patch.closedByAdmin;
    const { error } = await client.from('coop_rooms').update(rowPatch).eq('code', c);
    if (error) throw error;
  }

  async function updatePlayer(code, uid, patch) {
    if (!readySync() || !code || !uid) return;
    const c = String(code).trim().toUpperCase();
    if (patch && patch.state && Object.keys(patch).length === 1) {
      broadcast(c, 'player_state', { uid, state: patch.state });
      return;
    }
    await client.rpc('coop_upsert_player', { p_code: c, p_patch: patch || {} });
  }

  async function pushBossState(code, bossState) {
    if (!readySync() || !code) return;
    broadcast(code, 'boss_state', { bossState });
  }

  function watchPlayerStates(code, cb) {
    if (!readySync() || !code) return () => {};
    ensureRoomChannel(code);
    playerStateWatchers.add(cb);
    return () => { playerStateWatchers.delete(cb); };
  }

  function watchBossStates(code, cb) {
    if (!readySync() || !code) return () => {};
    ensureRoomChannel(code);
    bossStateWatchers.add(cb);
    return () => { bossStateWatchers.delete(cb); };
  }

  function pushHit(code, hitObj) {
    if (!readySync() || !code) return;
    broadcast(code, 'hit', { id: 'h' + (++msgSeq) + '_' + Date.now(), hit: hitObj });
  }

  function watchHits(code, cb) {
    if (!readySync() || !code) return () => {};
    ensureRoomChannel(code);
    hitWatchers.add(cb);
    return () => { hitWatchers.delete(cb); };
  }

  async function removeHit() { /* broadcast efímero: no persiste en BD */ }

  function pushCast(code, castObj) {
    if (!readySync() || !code) return;
    broadcast(code, 'cast', { id: 'c' + (++msgSeq) + '_' + Date.now(), cast: castObj });
  }

  function watchCasts(code, cb) {
    if (!readySync() || !code) return () => {};
    ensureRoomChannel(code);
    castWatchers.add(cb);
    return () => { castWatchers.delete(cb); };
  }

  async function clearCombatStreams() { /* canales Realtime efímeros no acumulan historial */ }

  return {
    init, register, login, logout, onAuth,
    loadUser, saveUser, ensureUserRecord, watchBan, isAdmin,
    adminGetUsers, adminSetBan, adminGetRooms, adminCloseRoom,
    adminGetPromoCodes, adminCreatePromoCode, adminTogglePromoCode, adminDeletePromoCode, redeemPromoCode,
    getBossRankings, submitBossRun, getMyRankingClaims, claimRankingReward, adminDeleteRanking,
    getMyCalendarClaims, claimCalendarGift,
    createRoom, joinRoom, watchRoom, leaveRoom,
    updateRoom, updatePlayer, pushBossState,
    watchPlayerStates, watchBossStates,
    pushHit, watchHits, removeHit,
    pushCast, watchCasts, clearCombatStreams,
    get ready() { return readySync(); },
    get client() { return client; },
    get error() { return initError; }
  };
})();
