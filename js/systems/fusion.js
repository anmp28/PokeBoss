/* ============ fusion.js — Sistema de Fusión de Ataques PokéBoss ============
 * Hecho por: Ancor Montalvo Pena
 *
 * Permite fusionar dos ataques aprendidos entre combates contra jefes:
 *   - Combina tipos (tipo principal + tipo secundario), daño, cadencia y efectos.
 *   - Desata un eco elemental del segundo ataque en cada lanzamiento.
 *   - Libera una ranura de ataque para seguir ampliando el repertorio en el Guantelete Infinito.
 */
G.Fusion = (() => {
  const SIG_NAMES = {
    'fire+electric':   'Plasma Voltaico',
    'fire+dragon':     'Furia Dracónida',
    'fire+water':      'Vapor Escaldante',
    'fire+ice':        'Choque Térmico',
    'fire+ground':     'Magma Sísmico',
    'fire+rock':       'Erupción Meteórica',
    'fire+steel':      'Forja Incandescente',
    'fire+flying':     'Fénix Solar',
    'fire+dark':       'Llama Abisal',
    'fire+ghost':      'Fuego Espectral',
    'water+ice':       'Ventisca Abisal',
    'water+electric':  'Tormenta Pelágica',
    'water+dragon':    'Marea Ancestral',
    'water+grass':     'Loto Torrencial',
    'water+psychic':   'Pulso Oceánico',
    'electric+steel':  'Cañón Electromagnético',
    'electric+dragon': 'Relámpago Dracónido',
    'electric+ice':    'Tormenta Polar',
    'electric+flying': 'Tempestad Celeste',
    'psychic+ghost':   'Espectro Astral',
    'psychic+fairy':   'Pulso Estelar',
    'psychic+dark':    'Paradoja Cósmica',
    'psychic+dragon':  'Singularidad Eón',
    'dragon+ice':      'Cero Absoluto',
    'dragon+fairy':    'Aura Celestial',
    'dragon+steel':    'Cometa Temporal',
    'dragon+dark':     'Cataclismo Umbrío',
    'dragon+ghost':    'Distorsión Espectral',
    'grass+poison':    'Espora Letal',
    'grass+fairy':     'Floración Sagrada',
    'steel+rock':      'Meteoro Tectónico',
    'steel+fighting':  'Puño Titán',
    'steel+fairy':     'Espada Real',
    'dark+ghost':      'Eclipse Umbrío',
    'fighting+dragon': 'Impacto Imperial',
    'rock+ground':     'Falla Continental',
    'ice+ghost':       'Escarcha Fúnebre'
  };

  const TYPE_PREFIX = {
    normal: 'Nova', fire: 'Piro', water: 'Hidro', grass: 'Flora',
    electric: 'Electro', ice: 'Crio', fighting: 'Titán', poison: 'Toxi',
    ground: 'Geo', flying: 'Aero', psychic: 'Psico', bug: 'Enjambre',
    rock: 'Lito', ghost: 'Espectro', dragon: 'Draco', dark: 'Umbra',
    steel: 'Ferro', fairy: 'Féeric'
  };

  const TYPE_SUFFIX = {
    normal: 'Supremo', fire: 'Infernal', water: 'Abisal', grass: 'Silvestre',
    electric: 'Voltaico', ice: 'Glacial', fighting: 'Brutal', poison: 'Corrosivo',
    ground: 'Sísmico', flying: 'Celeste', psychic: 'Astral', bug: 'Voraz',
    rock: 'Meteórico', ghost: 'Fantasmal', dragon: 'Ancestral', dark: 'Nocturno',
    steel: 'Acorazado', fairy: 'Estelar'
  };

  function pairKey(tA, tB) {
    return [tA || 'normal', tB || 'normal'].sort().join('+');
  }

  function fusedName(mA, mB) {
    if (mA.type !== mB.type) {
      const k = pairKey(mA.type, mB.type);
      if (SIG_NAMES[k]) return SIG_NAMES[k];
      return `${TYPE_PREFIX[mA.type] || 'Hiper'}-${TYPE_SUFFIX[mB.type] || 'Omega'}`;
    }
    const shortA = String(mA.name || '').split(' ')[0];
    const shortB = String(mB.name || '').split(' ').slice(-1)[0];
    if (shortA && shortB && shortA !== shortB) return `${shortA} ${shortB} Ω`;
    return `${mA.name} Ω`;
  }

  function canFuse(mA, mB) {
    if (!mA || !mB || mA === mB) return false;
    if (mA.id === mB.id || mA.fused || mB.fused) return false;
    if (mA.kind === 'buff' && mB.kind === 'buff') return false;
    return true;
  }

  function pickBaseAndSec(mA, mB) {
    if (mA.kind === 'buff') return [mB, mA];
    if (mB.kind === 'buff') return [mA, mB];
    const score = m => ((m.dmg || 14) * Math.max(1, (m.count || 1) * 0.7)) / Math.max(0.25, m.cd || 0.7);
    return score(mA) >= score(mB) ? [mA, mB] : [mB, mA];
  }

  function buildEcho(sec, base) {
    const secDmg = sec.kind === 'buff' ? Math.round((base.dmg || 18) * 0.55) : Math.max(9, Math.round((sec.dmg || 14) * 0.72));
    return {
      kind: sec.kind === 'buff' ? 'nova' : sec.kind,
      type: sec.type || base.type,
      dmg: secDmg,
      count: sec.kind === 'buff' ? 6 : Math.max(1, Math.min(6, sec.count || 2)),
      radius: Math.max(54, sec.radius || 84),
      speed: sec.speed || 260,
      size: Math.max(5, sec.size || 6),
      life: sec.life || 0.75,
      pierce: (sec.pierce || 0) + 1,
      homing: sec.homing || 0,
      burn: sec.burn || 0,
      poison: sec.poison || 0,
      slow: sec.slow || 0,
      knock: sec.knock || 0,
      vis: G.VFX.forMove(sec)
    };
  }

  function buildFusedInstance(mA, mB) {
    const [base, sec] = pickBaseAndSec(mA, mB);
    const out = G.Moves.instance(base.id, base.lvl || 1);
    if (base.evolved || sec.evolved) G.Moves.evolve(out);

    const baseDmg = base.dmg || 16;
    const secDmg = sec.dmg || (sec.kind === 'buff' ? baseDmg * 0.6 : 16);
    out.dmg = Math.round((baseDmg + secDmg * 0.85) * 1.2);
    out.cd = Math.max(0.18, Number((Math.min(base.cd || 0.6, ((base.cd || 0.6) + (sec.cd || 0.6)) * 0.44)).toFixed(2)));
    if (out.count != null) out.count = Math.min(18, (out.count | 0) + (sec.kind === 'nova' || sec.kind === 'cone' ? 2 : 1));
    if (out.radius != null) out.radius = Math.round(out.radius * 1.24);
    if (out.size != null) out.size = Math.round(out.size * 1.2);
    if (out.speed != null) out.speed = Math.round(out.speed * 1.14);
    if (out.width != null) out.width = Math.round(out.width * 1.25);
    out.pierce = (out.pierce || 0) + 1 + (sec.pierce || 0);
    out.homing = Math.max(out.homing || 0, sec.homing || 0, 1.4);
    out.burn = Math.max(out.burn || 0, sec.burn || 0);
    out.poison = Math.max(out.poison || 0, sec.poison || 0);
    out.slow = Math.max(out.slow || 0, sec.slow || 0);
    out.knock = Math.max(out.knock || 0, sec.knock || 0);
    out.drain = Math.max(out.drain || 0, sec.drain || 0);

    out.fused = true;
    out.evolved = true;
    out.lvl = Math.max(base.lvl || 1, sec.lvl || 1, out.def ? out.def.maxLvl : 4);
    out.name = fusedName(base, sec);
    out.type = base.type;
    out.type2 = sec.type;
    out.iconId = base.id;
    out.iconId2 = sec.id;
    out.fuseId = base.id;
    out.fuseId2 = sec.id;
    out.fuseLvl = base.lvl || 1;
    out.fuseLvl2 = sec.lvl || 1;
    out.echo = buildEcho(sec, out);
    out.t = 0;
    return out;
  }

  function preview(mA, mB) {
    if (!canFuse(mA, mB)) return null;
    const f = buildFusedInstance(mA, mB);
    return {
      name: f.name,
      type: f.type,
      type2: f.type2,
      iconId: f.iconId,
      iconId2: f.iconId2,
      kind: f.kind,
      dmg: f.dmg,
      cd: f.cd
    };
  }

  function fuseMoves(pl, idxA, idxB) {
    if (!pl || !pl.moves) return null;
    const mA = pl.moves[idxA];
    const mB = pl.moves[idxB];
    if (!canFuse(mA, mB)) return null;

    const fused = buildFusedInstance(mA, mB);
    const keepIdx = Math.min(idxA, idxB);
    const dropIdx = Math.max(idxA, idxB);
    pl.moves[keepIdx] = fused;
    pl.moves.splice(dropIdx, 1);
    pl.active = Math.min(keepIdx, pl.moves.length - 1);
    G.Projectiles.clearOrbs(pl);
    if (G.FX) {
      G.FX.ring(pl.x, pl.y, 8, 90, '#ffd23f', 0.5, 4);
      G.FX.burst(pl.x, pl.y - 16, G.U.TYPE_COLOR[fused.type2] || '#ffd23f', 16, 150);
    }
    return fused;
  }

  function fromNet(idA, lvlA, idB, lvlB) {
    if (!G.Moves || !G.Moves.BY_ID[idA] || !G.Moves.BY_ID[idB]) return null;
    const mA = G.Moves.instance(idA, lvlA || 1);
    const mB = G.Moves.instance(idB, lvlB || 1);
    return buildFusedInstance(mA, mB);
  }

  return { canFuse, preview, fuseMoves, fromNet, fusedName };
})();
