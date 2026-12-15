/* ============ menu.js — Equipo / Pokédex completo (966 Pokémon) y Mejoras ============
 * Reutilizado y adaptado a PokéBoss por Ancor Montalvo Pena sobre base de JPTER78.
 */
G.MenuUI = (() => {
  const $ = G.UI.$;
  const GEN_NAMES = ['Kanto', 'Johto', 'Hoenn', 'Sinnoh', 'Teselia', 'Kalos', 'Alola', 'Galar', 'Paldea'];
  let dexFilter = 'all', dexGen = 1, dexSel = null, dexSearch = '';
  let initialized = false;

  function init() {
    if (initialized) return;
    initialized = true;
    document.querySelectorAll('[data-back]').forEach(b => {
      b.onclick = () => {
        if (G.BossMenuUI) G.BossMenuUI.open();
        else open();
      };
    });
    const searchEl = $('dex-search');
    if (searchEl) {
      searchEl.oninput = () => {
        dexSearch = String(searchEl.value || '').trim().toLowerCase();
        renderGrid();
      };
    }
  }

  function open() {
    init();
    if (G.BossMenuUI) G.BossMenuUI.open();
  }

  // ---------------- Equipo / Pokédex (todos los 966 Pokémon) ----------------

  function openDex() {
    init();
    G.UI.chrome(true);
    G.UI.show('scr-dex');
    const s = G.DB.save;
    if (dexSel == null || !G.DEX_BY[dexSel]) {
      dexSel = s.partner || 25;
      dexGen = (G.DEX_BY[dexSel] && G.DEX_BY[dexSel].gen) || 1;
    }
    const owned = Object.keys(s.owned).filter(d => G.DEX_BY[d]).length;
    const shinies = Object.keys(s.shiny || {}).length;
    $('dex-total').textContent = `${owned} / ${G.DEX.length} desbloqueados` + (shinies ? ` · ${shinies} shiny` : '');

    const tabs = $('dex-gens');
    tabs.innerHTML = '';
    const allTab = document.createElement('button');
    allTab.className = 'gen-tab' + (dexGen === 0 ? ' on' : '');
    allTab.innerHTML = `<b>Todos</b><small>${owned}/${G.DEX.length}</small>`;
    allTab.onclick = () => { dexGen = 0; openDex(); };
    tabs.appendChild(allTab);

    GEN_NAMES.forEach((name, i) => {
      const g = i + 1;
      const total = G.DEX.filter(p => p.gen === g).length;
      const have = G.DEX.filter(p => p.gen === g && s.owned[p.dex]).length;
      const b = document.createElement('button');
      b.className = 'gen-tab' + (g === dexGen ? ' on' : '');
      b.innerHTML = `<b>${name}</b><small>${have}/${total}</small>`;
      b.onclick = () => { dexGen = g; openDex(); };
      tabs.appendChild(b);
    });

    const F = [['all', 'Todos'], ['own', 'Tengo'], ['miss', 'Bloqueados'], ['shiny', 'Shiny'],
               ['5', 5], ['4', 4], ['3', 3], ['2', 2], ['1', 1]];
    const fb = $('dex-filters');
    fb.innerHTML = '';
    for (const [k, label] of F) {
      const c = document.createElement('button');
      c.className = 'chip' + (k === dexFilter ? ' on' : '');
      c.innerHTML = k === 'shiny' ? G.Icons.html('shiny', 12) + ' Shiny'
                  : typeof label === 'number' ? G.Icons.rarity(label, 12) + ' ' + G.Gacha.RARITY_NAME[label] : label;
      c.onclick = () => { dexFilter = k; openDex(); };
      fb.appendChild(c);
    }
    renderGrid();
    showDetail(dexSel);
  }

  function renderGrid() {
    const s = G.DB.save;
    const grid = $('dex-grid');
    grid.innerHTML = '';
    for (const p of G.DEX) {
      if (!p) continue;
      if (dexGen !== 0 && p.gen !== dexGen) continue;
      if (dexSearch) {
        const matchName = (typeof p.name === 'string' ? p.name : '').toLowerCase().includes(dexSearch);
        const matchNum = String(p.dex || '').includes(dexSearch);
        if (!matchName && !matchNum) continue;
      }
      const own = !!s.owned[p.dex], sh = !!(s.shiny && s.shiny[p.dex]);
      if (dexFilter === 'own' && !own) continue;
      if (dexFilter === 'miss' && own) continue;
      if (dexFilter === 'shiny' && !sh) continue;
      if (/^\d$/.test(dexFilter) && p.rarity !== +dexFilter) continue;

      const stars = own ? G.Profile.getStars(p.dex) : 0;
      const cell = document.createElement('div');
      cell.className = 'cell' + (own ? '' : ' locked') + (p.dex === dexSel ? ' on' : '');
      cell.insertAdjacentHTML('beforeend', `<span class="no">${String(p.dex).padStart(3, '0')}</span>`);
      if (p.dex === s.partner) cell.insertAdjacentHTML('beforeend', `<span class="badge-r" title="Luchador activo">${G.Icons.html('crown', 14)}</span>`);
      else if (own && stars > 1) cell.insertAdjacentHTML('beforeend', `<span class="badge-r star-mini">★${stars}</span>`);
      else if (sh) cell.insertAdjacentHTML('beforeend', `<span class="badge-r" title="Shiny">${G.Icons.html('shiny', 12)}</span>`);

      const useShiny = sh && p.dex === s.partner && s.partnerShiny;
      cell.appendChild(G.UI.spriteCanvas(p.dex, 88, 76, { scale: 2, silhouette: !own, shadow: own, shiny: useShiny }));
      cell.insertAdjacentHTML('beforeend', `<b>${own ? p.name : '???'}</b>${G.UI.stars(p.rarity, 9)}`);
      cell.onclick = () => {
        dexSel = p.dex;
        grid.querySelectorAll('.cell').forEach(c => c.classList.remove('on'));
        cell.classList.add('on');
        showDetail(p.dex);
      };
      grid.appendChild(cell);
    }
    if (!grid.children.length) grid.innerHTML = '<p class="sub" style="grid-column:1/-1">Ningún Pokémon coincide con este filtro.</p>';
  }

  let viewShiny = false;

  function showDetail(dex) {
    const s = G.DB.save;
    const p = G.DEX_BY[dex];
    if (!p) return;
    const own = !!s.owned[dex];
    const hasSh = G.DB.ownsShiny(dex);
    const isPartner = dex === s.partner;
    if (!hasSh) viewShiny = false;
    else if (isPartner && dex !== showDetail.last) viewShiny = !!s.partnerShiny;
    showDetail.last = dex;

    const stars = own ? G.Profile.getStars(dex) : 1;
    const fighter = own ? G.Profile.getFighterConfig(dex) : null;
    const bar = (label, v, m, txt, col) =>
      `<div class="stat"><span>${label}</span><div class="bar"><i style="width:${Math.min(100, v / m * 100)}%;background:${col}"></i></div><span>${txt}</span></div>`;
    const usingThis = isPartner && (!hasSh || !!s.partnerShiny === viewShiny);

    const box = $('dex-detail');
    box.innerHTML = `
      <canvas id="dex-big" class="stage" width="210" height="175"></canvas>
      ${hasSh ? `<div class="seg">
          <button class="${viewShiny ? '' : 'on'}" data-v="0">Normal</button>
          <button class="${viewShiny ? 'on' : ''}" data-v="1">${G.Icons.html('shiny', 12)} Shiny</button></div>` : ''}
      <div class="center">
        <div style="color:var(--muted);font-size:13px">Nº ${String(p.dex).padStart(3, '0')} · ${GEN_NAMES[p.gen - 1]}</div>
        <h3>${own ? p.name : '???'}</h3>
        <div style="color:${G.Gacha.RARITY_COLOR[p.rarity]}">${G.UI.stars(p.rarity, 24)} ${G.Gacha.RARITY_NAME[p.rarity]}</div>
        ${own ? `<div class="star-lvl-line">Estrellas: <b>★ ${stars} / 10</b> <small>(+${(stars - 1) * 14}% PV · +${(stars - 1) * 10}% ATQ)</small></div>` : ''}
        <div style="margin:6px 0">${own ? G.UI.typeChips(p.types) : ''}</div>
      </div>
      ${own ? `
        ${bar('PV Boss', fighter.hp, 2400, fighter.hp, '#5fe08a')}
        ${bar('ATQ Boss', fighter.atk, 320, fighter.atk, '#ff5f6d')}
        ${bar('VEL Boss', fighter.spd, 160, fighter.spd, '#4fb4ff')}
        <p style="font-size:13px;margin:10px 0 4px">Ataques: <b class="gold">${fighter.moves.map(id => (G.Moves.BY_ID[id] && G.Moves.BY_ID[id].name) || id).join(' · ')}</b></p>
        <p class="move-icons" title="Movimientos">
          ${G.Moves.poolFor(p).map(id => `<span title="${(G.Moves.BY_ID[id] && G.Moves.BY_ID[id].name) || id}">${G.Icons.html('move:' + id, 16)}</span>`).join('')}</p>
        <div class="row" style="gap:8px;margin-top:8px">
          ${usingThis
            ? '<button class="btn grow" disabled>Activo</button>'
            : `<button id="dex-pick" class="btn gold grow" data-sfx="confirm">Elegir${viewShiny ? ' (Shiny)' : ''}</button>`}
          <button id="dex-upg-btn" class="btn small">Mejoras</button>
        </div>
      ` : `<p class="center" style="color:var(--muted)">Bloqueado · ${GEN_NAMES[p.gen - 1]}</p>`}
    `;
    $('dex-big').style.setProperty('--stage-c', !own ? '#5b83d6' : viewShiny ? '#9ae6ff' : G.U.TYPE_COLOR[p.types[0]]);
    $('dex-big').classList.toggle('shiny', own && viewShiny);
    G.UI.sprite($('dex-big'), dex, { lively: own, spin: own, silhouette: !own, scale: 3, hero: true, shiny: own && viewShiny });
    box.querySelectorAll('.seg button').forEach(b => {
      b.onclick = () => { viewShiny = b.dataset.v === '1'; showDetail(dex); };
    });
    const pick = $('dex-pick');
    if (pick) pick.onclick = () => {
      G.Profile.setPartner(dex, hasSh && viewShiny);
      G.UI.toast(p.name + (s.partnerShiny ? ' shiny' : '') + ' elegido para combatir');
      renderGrid();
      showDetail(dex);
    };
    const upgBtn = $('dex-upg-btn');
    if (upgBtn) upgBtn.onclick = () => { upgDex = dex; openUpgrades(); };
  }

  // ---------------- Mejoras por Pokémon ----------------

  let upgDex = null;

  function openUpgrades() {
    init();
    G.UI.chrome(true);
    G.UI.show('scr-upgrades');
    const s = G.DB.save || (G.Profile && G.Profile.save) || { coins: 800, owned: { 25: { stars: 1 } }, partner: 25, pupg: {} };
    const ownedMap = s.owned || { 25: { stars: 1 } };
    if (!upgDex || !ownedMap[upgDex]) upgDex = s.partner || 25;
    const sel = $('upg-mon');
    if (!sel) return;
    const lv = d => Object.values((s.pupg && s.pupg[d]) || {}).reduce((a, b) => a + b, 0);
    const mons = Object.keys(ownedMap).map(Number).filter(d => G.DEX_BY[d])
      .sort((a, b) => (b === s.partner) - (a === s.partner) || lv(b) - lv(a) || a - b);
    if (!mons.length) mons.push(25);
    sel.innerHTML = mons.map(d => `<option value="${d}">${G.DEX_BY[d] ? G.DEX_BY[d].name : d}${d === s.partner ? ' (activo)' : ''}${lv(d) ? ' · ' + lv(d) + ' nv' : ''}</option>`).join('');
    sel.value = upgDex;
    sel.onchange = () => { upgDex = +sel.value; G.Audio.sfx('select'); renderUpgrades(); };
    renderUpgrades();
  }

  function renderUpgrades() {
    const s = G.DB.save || (G.Profile && G.Profile.save) || { coins: 800, owned: { 25: { stars: 1 } }, partner: 25, pupg: {} };
    const coins = Number(s.coins || 0);
    const levels = G.DB.upgradesOf ? G.DB.upgradesOf(upgDex) : {};
    const mon = G.DEX_BY[upgDex] || G.DEX_BY[25];
    if (!mon) return;
    const shiny = upgDex === s.partner && !!s.partnerShiny && G.DB.ownsShiny(upgDex);
    const stageCv = $('upg-stage');
    if (stageCv) {
      G.UI.sprite(stageCv, upgDex, { lively: true, scale: 2, hero: true, shiny });
      stageCv.style.setProperty('--stage-c', shiny ? '#9ae6ff' : G.U.TYPE_COLOR[mon.types[0]] || '#ffd23f');
    }
    const box = $('upg-list');
    if (!box) return;
    box.innerHTML = '';
    for (const u of G.Upgrades.LIST) {
      const lvl = levels[u.id] || 0;
      const maxed = lvl >= u.max;
      const cost = maxed ? 0 : G.Upgrades.cost(u.id, lvl);
      const el = document.createElement('div');
      el.className = 'panel upg-item';
      const hasCoins = coins >= cost;
      el.innerHTML = `
        <div class="upg-left">
          <div class="ic">${G.Icons.html(u.icon, 32)}</div>
          <div class="upg-info">
            <div><b>${u.name}</b> <span class="sub-unit">${u.unit}</span></div>
            <div class="pips">${Array.from({ length: u.max }, (_, i) => `<i class="${i < lvl ? 'on' : ''}"></i>`).join('')}</div>
          </div>
        </div>
        <button class="btn small ${maxed ? '' : 'gold'}" data-sfx="none" ${maxed || !hasCoins ? 'disabled' : ''}>
          ${maxed ? 'Máx.' : `<span class="coin"></span> ${cost}`}</button>`;
      const btn = el.querySelector('button');
      const buyAction = () => {
        if (maxed) {
          G.Audio.sfx('error');
          return;
        }
        const res = G.Profile.buyUpgrade(upgDex, u.id);
        if (!res || !res.ok) {
          G.Audio.sfx('error');
          return;
        }
        G.Audio.sfx('buy');
        if (G.UI.refreshCoins) G.UI.refreshCoins();
        if (G.UI.toast) G.UI.toast(`${mon.name} · ${u.name}: nivel ${res.level}`);
        renderUpgrades();
      };
      btn.onclick = buyAction;
      btn.ontouchend = e => { e.preventDefault(); buyAction(); };
      box.appendChild(el);
    }
  }

  return { init, open, openDex, openUpgrades, GEN_NAMES };
})();
