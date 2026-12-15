/* ============ js/core/sprites-fix.js — Cargador resiliente de sprites PMD ============
 * Resuelve los problemas de carga y renderizado de sprites:
 * 1. Usa assets/pokemon/<dex>/... para los 119 Pokémon locales (cero 404 innecesarios).
 * 2. Respaldo automático a PMDCollab SpriteCollab para los 847 Pokémon restantes (y si falla un local).
 * 3. Lee AnimData.xml de PMDCollab (en caché) para resolver <CopyOf> (Idle->Walk, Shoot->Charge, etc.).
 * 4. Cola de descarga con prioridad (máx. 8 simultáneas) para no saturar al abrir la Pokédex.
 * 5. Autocalibración de dimensiones al cargar el PNG + recorte seguro en drawImage.
 * ==================================================================================== */
(() => {
  'use strict';

  const G = window.G || (window.G = {});
  if (!G.SPRITE_META) return;

  const CDN_BASE = 'https://raw.githubusercontent.com/PMDCollab/SpriteCollab/master/sprite/';
  const ANIMS = ['Idle', 'Walk', 'Attack', 'Shoot', 'Charge', 'Hurt', 'Faint'];
  const ALIASES = {
    Idle:   ['Idle', 'Walk'],
    Walk:   ['Walk', 'Idle'],
    Attack: ['Attack', 'Strike', 'Shoot', 'Walk', 'Idle'],
    Shoot:  ['Shoot', 'Charge', 'Attack', 'Strike', 'Walk', 'Idle'],
    Charge: ['Charge', 'RearUp', 'Swing', 'Attack', 'Idle', 'Walk'],
    Hurt:   ['Hurt', 'Faint', 'Sleep', 'Idle', 'Walk'],
    Faint:  ['Faint', 'Sleep', 'Hurt', 'Idle', 'Walk']
  };

  // Exacto inventario de carpetas locales en assets/pokemon/
  const LOCAL_DEX = new Set([
    1, 4, 7, 10, 11, 12, 13, 14, 25, 94, 100, 101, 102, 103, 104, 105, 106, 107, 108, 109,
    110, 111, 112, 113, 114, 115, 116, 117, 118, 119, 120, 121, 122, 123, 124, 125, 126, 127,
    128, 129, 130, 131, 132, 133, 134, 135, 136, 137, 138, 139, 140, 141, 142, 143, 144, 145,
    146, 147, 148, 149, 150, 243, 244, 245, 248, 249, 250, 377, 378, 379, 380, 381, 382, 383,
    384, 386, 448, 477, 480, 481, 482, 483, 484, 485, 486, 487, 488, 491, 493, 635, 643, 644,
    646, 658, 716, 717, 718, 791, 792, 800, 888, 889, 890, 1000, 1004, 1005, 1006, 1007, 1009,
    1010, 1011, 1012, 1013, 1015, 1016, 1017, 1018, 1019, 1024
  ]);

  const sheets = new Map();
  const whiteCache = new WeakMap();
  const xmlCache = new Map();
  const brokenLocalDex = new Set();

  const MAX_CONCURRENT = 8;
  let activeDownloads = 0;
  const highQueue = [];
  const lowQueue = [];

  function pad4(dex) {
    return String(dex).padStart(4, '0');
  }

  function meta(dex) {
    return G.SPRITE_META[dex] || null;
  }

  function hasShiny(dex) {
    const m = meta(dex);
    return !!(m && m.sh);
  }

  function hovers(dex) {
    const m = meta(dex);
    return !!(m && m.hv);
  }

  function animExists(m, anim, shiny) {
    return !!(m && m.a && m.a[anim] && !(shiny && m.sm && m.sm.includes(anim)));
  }

  function resolveAnimName(dex, anim, shiny = false) {
    const m = meta(dex);
    if (!m || !m.a) return null;
    const sh = !!(shiny && m.sh);
    if (animExists(m, anim, sh)) return anim;
    if (animExists(m, 'Idle', sh)) return 'Idle';
    if (animExists(m, 'Walk', sh)) return 'Walk';
    const first = Object.keys(m.a)[0];
    return first || null;
  }

  function cloneMeta(am) {
    if (!am) return null;
    return {
      w: am.w,
      h: am.h,
      n: am.n,
      r: am.r || 8,
      d: Array.isArray(am.d) ? am.d.slice() : [10],
      ax: am.ax,
      ay: am.ay
    };
  }

  function animMeta(dex, anim, shiny = false) {
    const m = meta(dex);
    if (!m) return null;
    const d = resolveAnimName(dex, anim, shiny);
    const sh = !!(shiny && m.sh);
    const key = dex + '/' + d + (sh ? '/s' : '');
    const cached = sheets.get(key);
    if (cached && cached.meta) return cached.meta;
    return (sh && m.sh && m.sa && m.sa[d]) ? m.sa[d] : (m.a[d] || null);
  }

  function white(img) {
    let c = whiteCache.get(img);
    if (c) return c;
    c = document.createElement('canvas');
    c.width = img.naturalWidth || img.width || 1;
    c.height = img.naturalHeight || img.height || 1;
    const g = c.getContext('2d');
    try {
      g.drawImage(img, 0, 0);
      g.globalCompositeOperation = 'source-in';
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, c.width, c.height);
    } catch {
      // Si por algún proxy faltara CORS, evita romper el dibujado
    }
    whiteCache.set(img, c);
    return c;
  }

  function fetchAnimXml(dex) {
    if (xmlCache.has(dex)) return xmlCache.get(dex);
    const url = CDN_BASE + pad4(dex) + '/AnimData.xml';
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 5000) : null;
    const p = fetch(url, ctrl ? { signal: ctrl.signal } : undefined)
      .then(r => { if (timer) clearTimeout(timer); return r.ok ? r.text() : null; })
      .then(txt => {
        if (!txt) return null;
        const map = new Map();
        const animBlocks = txt.match(/<Anim>[\s\S]*?<\/Anim>/g) || [];
        for (const blk of animBlocks) {
          const name = (blk.match(/<Name>([^<]+)<\/Name>/) || [])[1];
          if (!name) continue;
          const copyOf = (blk.match(/<CopyOf>([^<]+)<\/CopyOf>/) || [])[1] || null;
          const fw = Number((blk.match(/<FrameWidth>(\d+)<\/FrameWidth>/) || [])[1] || 0);
          const fh = Number((blk.match(/<FrameHeight>(\d+)<\/FrameHeight>/) || [])[1] || 0);
          const durs = [...blk.matchAll(/<Duration>(\d+)<\/Duration>/g)].map(m => Number(m[1]));
          map.set(name.trim(), { name: name.trim(), copyOf: copyOf ? copyOf.trim() : null, w: fw, h: fh, d: durs });
        }
        // Resolver cadenas CopyOf
        for (const [k, v] of map) {
          let cur = v;
          const seen = new Set([k]);
          while (cur && cur.copyOf && !seen.has(cur.copyOf)) {
            seen.add(cur.copyOf);
            cur = map.get(cur.copyOf);
          }
          v.resolved = cur ? cur.name : k;
          if (cur && cur.w && cur.h && cur.d.length) {
            v.rw = cur.w;
            v.rh = cur.h;
            v.rd = cur.d;
          }
        }
        return map;
      })
      .catch(() => { if (timer) clearTimeout(timer); return null; });
    xmlCache.set(dex, p);
    return p;
  }

  function reconcileMeta(h, img) {
    const nw = img.naturalWidth || img.width;
    const nh = img.naturalHeight || img.height;
    if (!nw || !nh) return;
    if (!h.meta) {
      const r = nh % 8 === 0 ? 8 : 1;
      const fh = Math.max(1, Math.floor(nh / r));
      const fw = Math.min(nw, fh);
      const n = Math.max(1, Math.floor(nw / fw));
      h.meta = { w: fw, h: fh, n, r, d: Array(n).fill(8), ax: fw / 2 - 0.5, ay: fh / 2 + 4 };
      return;
    }

    const m = h.meta;
    if (nw === m.w * m.n && nh === m.h * m.r) return;

    const oldW = m.w || 32;
    const oldH = m.h || 32;
    let r = m.r || 8;
    if (nh % r !== 0) {
      r = (nh % 8 === 0) ? 8 : (nh % oldH === 0 ? Math.max(1, Math.round(nh / oldH)) : 1);
    }
    const fh = Math.max(1, Math.floor(nh / r));
    let fw = oldW;
    let n = m.n || 1;

    if (nw % oldW === 0) {
      fw = oldW;
      n = Math.max(1, Math.floor(nw / fw));
    } else if (nw % n === 0) {
      fw = Math.max(1, Math.floor(nw / n));
    } else {
      fw = Math.min(nw, fh);
      n = Math.max(1, Math.floor(nw / fw));
    }

    const d = Array.isArray(m.d) ? m.d.slice(0, n) : [];
    while (d.length < n) d.push(d.length ? d[d.length - 1] : 6);

    h.meta = {
      w: fw,
      h: fh,
      n,
      r,
      d,
      ax: m.ax != null ? (m.ax * fw / oldW) : (fw / 2 - 0.5),
      ay: m.ay != null ? (m.ay * fh / oldH) : (fh / 2 + 4)
    };
  }

  function buildRemoteCandidates(dex, anim, shiny, xmlMap) {
    const base = CDN_BASE + pad4(dex) + '/';
    const names = [];
    const pushName = nm => {
      if (nm && !names.includes(nm)) names.push(nm);
    };

    if (xmlMap) {
      const entry = xmlMap.get(anim);
      if (entry && entry.resolved) pushName(entry.resolved);
      const list = ALIASES[anim] || [anim, 'Idle', 'Walk'];
      for (const cand of list) {
        const e = xmlMap.get(cand);
        if (e && e.resolved) pushName(e.resolved);
        else if (e) pushName(cand);
      }
      if (!names.length && xmlMap.size) {
        for (const [k, v] of xmlMap) {
          if (!v.copyOf) pushName(k);
        }
      }
    } else {
      const list = ALIASES[anim] || [anim, 'Idle', 'Walk'];
      for (const cand of list) pushName(cand);
    }

    const urls = [];
    const addUrl = u => { if (!urls.includes(u)) urls.push(u); };
    if (shiny) {
      for (const nm of names) addUrl(base + '0000/0001/' + nm + '-Anim.png');
      for (const nm of names) addUrl(base + '0000/0002/' + nm + '-Anim.png');
    }
    for (const nm of names) addUrl(base + nm + '-Anim.png');
    return urls;
  }

  function pumpQueue() {
    while (activeDownloads < MAX_CONCURRENT && (highQueue.length || lowQueue.length)) {
      const job = highQueue.length ? highQueue.shift() : lowQueue.shift();
      if (!job || job.ready || job.loading) continue;
      runRemoteDownload(job);
    }
  }

  function runRemoteDownload(h) {
    activeDownloads++;
    h.loading = true;
    h.failed = false;
    let settled = false;

    const finish = ok => {
      if (settled) return;
      settled = true;
      activeDownloads = Math.max(0, activeDownloads - 1);
      h.loading = false;
      if (!ok) {
        h.failed = true;
        h.retries++;
        h.retryAt = performance.now() + 10000;
      }
      pumpQueue();
    };

    fetchAnimXml(h.dex).then(xmlMap => {
      if (xmlMap) {
        const entry = xmlMap.get(h.anim) || xmlMap.get('Idle') || xmlMap.get('Walk');
        if (entry && entry.rw && entry.rh && entry.rd && entry.rd.length) {
          const old = h.meta || {};
          h.meta = {
            w: entry.rw,
            h: entry.rh,
            n: entry.rd.length,
            r: old.r || 8,
            d: entry.rd.slice(),
            ax: old.ax != null ? old.ax : (entry.rw / 2 - 0.5),
            ay: old.ay != null ? old.ay : (entry.rh / 2 + 4)
          };
        }
      }

      const urls = buildRemoteCandidates(h.dex, h.anim, h.shiny, xmlMap);
      let idx = 0;

      const tryNext = () => {
        if (settled) return;
        if (idx >= urls.length) {
          finish(false);
          return;
        }
        const url = urls[idx++];
        const img = new Image();
        let done = false;
        const imgTimer = setTimeout(() => {
          if (done) return;
          done = true;
          tryNext();
        }, 10000);
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          if (done) return;
          done = true;
          clearTimeout(imgTimer);
          reconcileMeta(h, img);
          h.img = img;
          h.src = url;
          h.ready = true;
          h.failed = false;
          finish(true);
        };
        img.onerror = () => {
          if (done) return;
          done = true;
          clearTimeout(imgTimer);
          tryNext();
        };
        img.src = url;
      };

      tryNext();
    }).catch(() => finish(false));
  }

  function enqueueRemote(h) {
    if (h.loading || h.ready) return;
    const isPriority = h.anim === 'Idle' || h.anim === 'Walk';
    const q = isPriority ? highQueue : lowQueue;
    if (!q.includes(h)) q.push(h);
    pumpQueue();
  }

  function startLocalDownload(h) {
    h.loading = true;
    h.failed = false;
    const localSrc = `assets/pokemon/${h.dex}/${h.shiny ? 's/' : ''}${h.anim}.png`;
    const img = new Image();
    img.onload = () => {
      reconcileMeta(h, img);
      h.img = img;
      h.src = localSrc;
      h.ready = true;
      h.loading = false;
      h.failed = false;
    };
    img.onerror = () => {
      h.loading = false;
      brokenLocalDex.add(Number(h.dex));
      enqueueRemote(h);
    };
    img.src = localSrc;
  }

  function sheet(dex, anim, shiny = false) {
    const m = meta(dex);
    const sh = !!(shiny && m && m.sh);
    const d = resolveAnimName(dex, anim, sh);
    if (!d) return null;

    const key = dex + '/' + d + (sh ? '/s' : '');
    let h = sheets.get(key);
    if (h) {
      if (h.failed && !h.loading && h.retries < 2 && performance.now() > h.retryAt) {
        enqueueRemote(h);
      }
      return h;
    }

    const baseMeta = (sh && m.sa && m.sa[d]) ? m.sa[d] : m.a[d];
    h = {
      ready: false,
      failed: false,
      loading: false,
      img: new Image(),
      tries: 0,
      retries: 0,
      retryAt: 0,
      dex,
      anim: d,
      shiny: sh,
      meta: cloneMeta(baseMeta),
      src: ''
    };
    sheets.set(key, h);

    if (LOCAL_DEX.has(Number(dex)) && !brokenLocalDex.has(Number(dex))) {
      startLocalDownload(h);
    } else {
      enqueueRemote(h);
    }
    return h;
  }

  function preload(dexList, timeoutMs = 8000, shiny = false) {
    if (!Array.isArray(dexList) || !dexList.length) return Promise.resolve();
    const reqs = [];
    // Cargar Idle y Walk primero para que se vea al instante
    const ordered = ['Idle', 'Walk', 'Attack', 'Shoot', 'Charge', 'Hurt', 'Faint'];
    for (const dex of dexList) {
      if (!dex) continue;
      for (const anim of ordered) {
        const s = sheet(dex, anim, shiny);
        if (s) reqs.push(s);
      }
    }
    return new Promise(resolve => {
      const t0 = performance.now();
      (function poll() {
        if (reqs.every(r => r.ready || (r.failed && !r.loading)) || performance.now() - t0 > timeoutMs) {
          resolve();
          return;
        }
        setTimeout(poll, 50);
      })();
    });
  }

  function dirFromAngle(a) {
    return (Math.round((Math.PI / 2 - a) / (Math.PI / 4)) % 8 + 8) % 8;
  }

  function bodyRadius(dex, scale = 1) {
    const m = animMeta(dex, 'Idle');
    const w = m ? m.w : 32;
    return 2 * G.U.clamp(0.22 * w, 5, 26) * scale;
  }

  function bodyHeight(dex, scale = 1) {
    const m = animMeta(dex, 'Idle');
    return 2 * (m ? m.ay : 24) * scale;
  }

  function drawShadow(ctx, dex, x, y, scale = 1) {
    const m = meta(dex);
    const sz = m ? m.s : 1;
    const r = 2 * [5, 8, 12][G.U.clamp(sz, 0, 2)] * scale;
    ctx.fillStyle = 'rgba(0,0,0,.34)';
    ctx.beginPath();
    ctx.ellipse(x, y, r, 0.42 * r, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  class Animator {
    constructor(dex, scale = 1, shiny = false) {
      this.dex = dex;
      this.shiny = !!(shiny && hasShiny(dex));
      this.scale = scale;
      this.base = 'Idle';
      this.cur = 'Idle';
      this.frame = 0;
      this.t = 0;
      this.speed = 1;
      this.once = false;
      this.hold = false;
      this.done = false;
      this.dir = 0;
    }

    loop(anim, speed = 1) {
      this.base = anim;
      if (!this.once && this.cur !== anim) this._start(anim, false);
      if (!this.once) this.speed = speed;
    }

    play(anim, opts = {}) {
      this._start(anim, true);
      this.speed = opts.speed || 1;
      this.hold = !!opts.hold;
    }

    busy() {
      return this.once && !this.done;
    }

    progress() {
      const m = animMeta(this.dex, this.cur, this.shiny);
      if (!m) return 1;
      let tot = 0;
      let cur = 0;
      for (let i = 0; i < m.n; i++) {
        const dur = m.d[i] || 6;
        if (i < this.frame) cur += dur;
        tot += dur;
      }
      return tot ? (cur + this.t) / tot : 1;
    }

    _start(anim, once) {
      this.cur = resolveAnimName(this.dex, anim, this.shiny) || 'Idle';
      this.frame = 0;
      this.t = 0;
      this.once = once;
      this.done = false;
    }

    update(dt) {
      const m = animMeta(this.dex, this.cur, this.shiny);
      if (!m || this.done) return;
      this.t += 60 * dt * this.speed;
      while (this.t >= (m.d[this.frame] || 6)) {
        this.t -= (m.d[this.frame] || 6);
        this.frame++;
        if (this.frame >= m.n) {
          if (this.once) {
            if (this.hold) {
              this.frame = m.n - 1;
              this.done = true;
              return;
            }
            this._start(this.base, false);
            this.speed = 1;
            return;
          }
          this.frame = 0;
        }
      }
    }

    draw(ctx, x, y, opts = {}) {
      let o = sheet(this.dex, this.cur, this.shiny);
      let s = (o && o.meta) || animMeta(this.dex, this.cur, this.shiny);
      const scalePx = 2 * this.scale;

      if (!o || !o.ready) {
        const idle = sheet(this.dex, 'Idle', this.shiny);
        if (idle && idle.ready) {
          o = idle;
          s = o.meta || animMeta(this.dex, 'Idle', this.shiny);
        } else {
          const walk = sheet(this.dex, 'Walk', this.shiny);
          if (walk && walk.ready) {
            o = walk;
            s = o.meta || animMeta(this.dex, 'Walk', this.shiny);
          }
        }
      }

      const activeSheet = sheet(this.dex, this.cur, this.shiny);
      const frameIdx = (o === activeSheet) ? this.frame : 0;

      if (!s || !o || !o.ready || !o.img || !(o.img.naturalWidth || o.img.width)) {
        // Marcador de carga sutil mientras termina de descargarse el sprite
        ctx.save();
        ctx.fillStyle = opts.color || 'rgba(130, 155, 200, 0.35)';
        ctx.beginPath();
        ctx.arc(x, y - 10 * scalePx, 7 * scalePx, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        return;
      }

      const nw = o.img.naturalWidth || o.img.width;
      const nh = o.img.naturalHeight || o.img.height;
      const rowCount = Math.max(1, s.r || 1);
      const colCount = Math.max(1, s.n || 1);
      const dirIdx = Math.min(this.dir, rowCount - 1);
      const alpha = opts.alpha == null ? 1 : opts.alpha;
      if (alpha <= 0) return;

      const sw = Math.min(s.w, nw);
      const sh = Math.min(s.h, nh);
      const sx = Math.min(Math.max(0, nw - sw), Math.min(frameIdx, colCount - 1) * sw);
      const sy = Math.min(Math.max(0, nh - sh), dirIdx * sh);
      const dx = Math.round(x - s.ax * scalePx);
      const dy = Math.round(y - s.ay * scalePx);

      const prevAlpha = ctx.globalAlpha;
      if (alpha < 1) ctx.globalAlpha = prevAlpha * alpha;
      if (!opts.flash || opts.softFlash) {
        ctx.drawImage(o.img, sx, sy, sw, sh, dx, dy, sw * scalePx, sh * scalePx);
      }
      if (opts.flash) {
        if (opts.softFlash) ctx.globalAlpha = prevAlpha * alpha * 0.55;
        ctx.drawImage(white(o.img), sx, sy, sw, sh, dx, dy, sw * scalePx, sh * scalePx);
      }
      ctx.globalAlpha = prevAlpha;
    }
  }

  G.Sprites = {
    PX: 2,
    meta,
    hasShiny,
    hovers,
    white,
    animMeta,
    sheet,
    preload,
    dirFromAngle,
    bodyRadius,
    bodyHeight,
    drawShadow,
    Animator,
    ANIMS
  };
})();
