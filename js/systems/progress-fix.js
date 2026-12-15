/* ============ progress-fix.js — Misiones y Logros seguros sobre G.Profile ============
 * Reemplaza G.Progress para operar sobre el estado privado de G.Profile sin exponer
 * mutadores arbitrarios como grant() ni depender de G.DB.save mutable.
 */
G.Progress = (() => {
  const TYPES = Object.keys(G.U.TYPE_NAME);
  let lastAchCheck = 0;
  const toastQueue = [];
  let toastTimer = 0;

  function prng(seedStr) {
    let h = 2166136261;
    for (let i = 0; i < seedStr.length; i++) {
      h ^= seedStr.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return () => {
      h += 1831565813;
      let a = h;
      a = Math.imul(a ^ (a >>> 15), 1 | a);
      a ^= a + Math.imul(a ^ (a >>> 7), 61 | a);
      return ((a ^ (a >>> 14)) >>> 0) / 4294967296;
    };
  }

  function makeMission(def, rand) {
    const goal = def.goals[Math.floor(rand() * def.goals.length)];
    const param = def.param === 'type' ? TYPES[Math.floor(rand() * TYPES.length)] : null;
    return { id: def.id, goal, param, prog: 0, claimed: false, told: false };
  }

  function pickMissions(defs, count, rand, exclude = []) {
    const pool = defs.filter(d => !exclude.includes(d.id));
    const out = [];
    while (out.length < count && pool.length) {
      out.push(makeMission(pool.splice(Math.floor(rand() * pool.length), 1)[0], rand));
    }
    return out;
  }

  function ensureInSave(s) {
    if (!s || !G.Ranking || !G.MissionDefs) return;
    const p = G.Ranking.periodIds();
    const seed = String(s.created || 0);
    s.missions = s.missions || {};
    const m = s.missions;
    if (m.day !== p.d) {
      m.day = p.d;
      m.rerolled = false;
      m.daily = pickMissions(G.MissionDefs.daily, 3, prng(p.d + seed));
    }
    if (m.week !== p.w) {
      m.week = p.w;
      m.weekly = pickMissions(G.MissionDefs.weekly, 2, prng(p.w + seed));
    }
  }

  function ensure() {
    G.Profile.withProgressSave(s => ensureInSave(s));
  }

  function text(m) {
    return G.MissionDefs.BY[m.id].text(m.goal, m.param);
  }

  function done(m) {
    return m.prog >= m.goal;
  }

  function stepList(list, ev, data) {
    for (const m of list || []) {
      if (m.claimed || done(m)) continue;
      const def = G.MissionDefs.BY[m.id];
      if (!def || def.ev !== ev) continue;
      if (def.match && !def.match(data, m.param)) continue;
      const val = def.value ? def.value(data) : 1;
      m.prog = def.mode === 'max' ? Math.max(m.prog, val) : m.prog + val;
      if (done(m) && !m.told) {
        m.told = true;
        enqueueToast('Misión completada: ' + text(m), 'Recoge el premio en Misiones');
      }
    }
  }

  function applyReward(s, rw) {
    if (!s || !rw) return;
    s.tickets = s.tickets || { t1: 0, t10: 0 };
    if (rw.coins) s.coins = (s.coins || 0) + rw.coins;
    if (rw.t1) s.tickets.t1 = (s.tickets.t1 || 0) + rw.t1;
    if (rw.t10) s.tickets.t10 = (s.tickets.t10 || 0) + rw.t10;
    if (G.UI && G.UI.refreshCoins) {
      const top = document.getElementById('topbar');
      if (top && !top.classList.contains('hidden')) G.UI.refreshCoins();
    }
  }

  function checkAchInSave(s) {
    if (!s || !G.AchDefs) return;
    lastAchCheck = performance.now();
    s.ach = s.ach || {};
    for (const a of G.AchDefs.LIST) {
      if (!s.ach[a.id] && a.value(s) >= a.goal) {
        s.ach[a.id] = Date.now();
        applyReward(s, a.reward);
        enqueueToast('¡Logro: ' + a.name + '!', a.title ? 'Nuevo título: ' + a.title : '', a);
      }
    }
  }

  function event(ev, data = {}) {
    G.Profile.withProgressSave(s => {
      ensureInSave(s);
      s.stats = s.stats || {};
      switch (ev) {
        case 'kill':
          if (data.boss) s.stats.bossesTotal = (s.stats.bossesTotal || 0) + 1;
          if (data.legend) {
            s.legends = s.legends || {};
            if (!s.legends[data.legend]) s.legends[data.legend] = Date.now();
          }
          break;
        case 'rift':
          s.stats.riftWins = (s.stats.riftWins || 0) + 1;
          if (data.type) {
            s.arenas = s.arenas || {};
            s.arenas[data.type] = s.arenas[data.type] || Date.now();
          }
          break;
        case 'evolve':
          s.stats.evolutions = (s.stats.evolutions || 0) + 1;
          if (data.move) {
            s.evoMoves = s.evoMoves || {};
            s.evoMoves[data.move] = s.evoMoves[data.move] || Date.now();
          }
          break;
        case 'item':
          if (data.id) {
            s.itemsFound = s.itemsFound || {};
            s.itemsFound[data.id] = s.itemsFound[data.id] || Date.now();
          }
          break;
        case 'runEnd':
          if (data.group) s.stats.groupRuns = (s.stats.groupRuns || 0) + 1;
          break;
      }
      stepList(s.missions.daily, ev, data);
      stepList(s.missions.weekly, ev, data);
      if (ev !== 'kill' || data.boss || data.legend || performance.now() - lastAchCheck > 1000) {
        checkAchInSave(s);
      }
    });
  }

  function checkAch() {
    G.Profile.withProgressSave((s, commitInternal) => {
      checkAchInSave(s);
      commitInternal(false);
    });
  }

  function enqueueToast(title, sub, ach) {
    toastQueue.push({ title, sub, ach });
    if (toastQueue.length === 1) showNextToast();
  }

  function showNextToast() {
    const item = toastQueue[0];
    if (!item) return;
    let el = document.getElementById('ach-pop');
    if (!el) {
      el = document.createElement('div');
      el.id = 'ach-pop';
      el.className = 'box ach-pop';
      document.body.appendChild(el);
    }
    const ico = item.ach ? (item.ach.dex ? '' : G.Icons.html('medal' + item.ach.tier, 24)) : G.Icons.html('medal2', 24);
    el.innerHTML = `${ico}<div><b>${item.title}</b>${item.sub ? `<small>${item.sub}</small>` : ''}</div>`;
    if (item.ach && item.ach.dex) el.prepend(G.UI.spriteCanvas(item.ach.dex, 48, 40, { scale: 1 }));
    el.classList.remove('hidden');
    if (G.Audio) G.Audio.sfx(item.ach ? 'legend' : 'confirm');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.classList.add('hidden');
      toastQueue.shift();
      setTimeout(showNextToast, 250);
    }, 2800);
  }

  return Object.freeze({
    ensure,
    event,
    kill(e) {
      const legend = e.legend || (G.Rift && G.Rift.inArena && e.boss) ? e.dex : 0;
      event('kill', { types: e.types || [], boss: !!e.boss, legend });
    },
    claim(missionSnap, weekly = false) {
      return !!G.Profile.withProgressSave((s, commitInternal) => {
        ensureInSave(s);
        const list = weekly ? s.missions.weekly : s.missions.daily;
        const m = (list || []).find(x => x.id === missionSnap.id && x.goal === missionSnap.goal && x.param === missionSnap.param);
        if (!m || m.claimed || !done(m)) return false;
        m.claimed = true;
        applyReward(s, G.MissionDefs.BY[m.id].reward);
        s.stats = s.stats || {};
        s.stats.missionsDone = (s.stats.missionsDone || 0) + 1;
        stepList(s.missions.daily, 'missionDone', { daily: !weekly });
        stepList(s.missions.weekly, 'missionDone', { daily: !weekly });
        checkAchInSave(s);
        commitInternal(true);
        return true;
      });
    },
    reroll(idx) {
      return !!G.Profile.withProgressSave((s, commitInternal) => {
        ensureInSave(s);
        const m = s.missions;
        const cur = m.daily && m.daily[idx];
        if (!cur || m.rerolled || cur.claimed) return false;
        const rand = prng(m.day + 'cambio' + Date.now());
        const [next] = pickMissions(G.MissionDefs.daily, 1, rand, m.daily.map(x => x.id));
        if (!next) return false;
        m.daily[idx] = next;
        m.rerolled = true;
        commitInternal(true);
        return true;
      });
    },
    checkAch,
    titles() {
      const s = G.Profile.save;
      return G.AchDefs.LIST.filter(a => a.title && s && s.ach && s.ach[a.id]).map(a => a.title);
    },
    pending() {
      const s = G.Profile.save;
      if (!s || !s.missions) return 0;
      return [...(s.missions.daily || []), ...(s.missions.weekly || [])].filter(m => done(m) && !m.claimed).length;
    },
    text,
    done,
    rewardText(rw) {
      const parts = [];
      if (rw.t10) parts.push(G.Icons.html('ticket10', 12) + ' ' + rw.t10 + ' ×10');
      if (rw.t1) parts.push(G.Icons.html('ticket', 12) + ' ' + rw.t1);
      if (rw.coins) parts.push('<span class="coin"></span> ' + rw.coins);
      return parts.join(' &nbsp;');
    }
  });
})();
