/* ============ db.js — Fachada unificada de compatibilidad sobre G.Profile ============
 * Mantiene la API G.DB esperada por GachaUI, MenuUI, Progress y HUD,
 * exponiendo únicamente lecturas inmutables del guardado y delegando en G.Profile.
 */
G.DB = (() => {
  const listeners = new Set();

  function owns(dex) {
    const s = G.Profile.save;
    return !!(s && s.owned && s.owned[dex]);
  }

  function ownsShiny(dex) {
    const s = G.Profile.save;
    return !!(s && s.shiny && s.shiny[dex]);
  }

  function upgradesOf(dex) {
    const s = G.Profile.save;
    if (!s || !s.pupg || !s.pupg[dex]) return Object.freeze({});
    return s.pupg[dex];
  }

  function commit(urgent = false) {
    const ok = G.Profile.commit(urgent);
    listeners.forEach(fn => { try { fn(G.Profile.syncState); } catch (e) {} });
    return ok;
  }

  return Object.freeze({
    ready: () => G.Profile.init().then(() => !G.Profile.guest),
    register: (email, pass, name) => G.Profile.register(email, pass, name),
    login: (email, pass) => G.Profile.login(email, pass),
    logout: () => G.Profile.logout(),
    deleteAccount: async () => ({ ok: false, error: 'Cierra sesión desde Cuenta o solicita la baja al administrador.' }),
    commit,
    flush: () => G.Profile.flush(true),
    owns,
    grant: () => false,
    ownsShiny,
    grantShiny: () => false,
    upgradesOf,
    setName(n) { return G.Profile.setName(n); },
    onSync(fn) {
      listeners.add(fn);
      G.Profile.onChange(() => fn(G.Profile.syncState));
    },
    onLeave() {},
    get fb() { return null; },
    get online() { return G.Profile.online; },
    get mode() { return G.Profile.guest ? 'local' : 'cloud'; },
    get syncState() { return G.Profile.syncState; },
    get user() { return G.Profile.name; },
    get guest() { return G.Profile.guest; },
    get save() { return G.Profile.save; },
    get loggedIn() { return !!G.Profile.save; },
    get storageOk() { return true; },
    START_COINS: 800
  });
})();
