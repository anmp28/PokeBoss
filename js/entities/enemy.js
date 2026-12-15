/* ============ enemy.js — Pokémon salvajes y su gestor ============
 * (x, y) son los PIES. Animaciones de Mundo Misterioso:
 *   Walk al moverse · Idle parado · Charge apuntando una embestida ·
 *   Attack al embestir o al golpearte · Shoot al disparar · Hurt al recibir ·
 *   Faint al caer (se queda en el suelo y se desvanece).
 *
 * Los voladores, los fantasma y los jefes ignoran el terreno. El resto choca
 * con paredes y objetos, va más lento en el agua y se quema en la lava.
 *
 * El gestor mantiene una rejilla espacial (reconstruida cada frame) para la
 * separación entre enemigos y las colisiones de proyectiles.
 */
(() => {
  let nextId = 1;
  /** Los jefes se agrandan hasta ~110 de alto, según lo grande que ya sea su sprite. */
  function bossScale(dex) {
    const m = G.Sprites.animMeta(dex, 'Idle');
    const h = (m ? m.ay : 30) * G.Sprites.PX;
    // En múltiplos de 0,5: con la cámara a ×2 cada píxel de arte ocupa un
    // número entero de píxeles de pantalla (escalas como 1,37 lo deforman).
    return G.U.clamp(Math.round(110 / h * 2) / 2, 1, 2);
  }

  class Enemy {
    constructor(def, x, y, sc, boss = false) {
      this.id = nextId++;
      this.def = def;
      this.dex = def.dex;
      this.name = (def.fused && def.name) ? def.name : ((G.DEX_BY[def.dex] && G.DEX_BY[def.dex].name) || def.name);
      this.x = x; this.y = y;
      this.boss = boss;
      this.scale = boss ? bossScale(def.dex) : 1;
      this.anim = new G.Sprites.Animator(def.dex, this.scale);
      this.r = G.Sprites.bodyRadius(def.dex, this.scale);
      this.bodyH = G.Sprites.bodyHeight(def.dex, this.scale);

      this.maxHp = Math.round(def.hp * sc.hp);
      this.hp = this.maxHp;
      this.spd = def.spd * sc.spd;
      this.dmg = def.dmg * sc.dmg;
      this.xp = def.xp;
      this.behavior = def.behavior;

      this.fused = !!(def.fused && def.dex2);
      this.dex2 = this.fused ? def.dex2 : 0;
      this.type2 = this.fused
        ? (def.type2 || ((G.DEX_BY[def.dex2] && G.DEX_BY[def.dex2].types && G.DEX_BY[def.dex2].types[0]) || 'normal'))
        : null;

      const baseTypes = (def.types && def.types.length)
        ? def.types.slice()
        : ((G.DEX_BY[def.dex] && G.DEX_BY[def.dex].types) || []).slice();
      if (this.fused && this.type2 && !baseTypes.includes(this.type2)) baseTypes.push(this.type2);
      this.types = baseTypes.length ? baseTypes : ['normal'];
      this.type = def.type || this.types[0];
      this.atkType = this.type;         // tipo de sus golpes (tabla de tipos)
      this.castFlip = 0;
      this.scale2 = this.fused ? bossScale(def.dex2) : 1;
      this.anim2 = this.fused ? new G.Sprites.Animator(def.dex2, this.scale2) : null;
      if (this.fused) {
        this.r = Math.max(this.r, G.Sprites.bodyRadius(def.dex2, this.scale2) + 6);
        this.bodyH = Math.max(this.bodyH, G.Sprites.bodyHeight(def.dex2, this.scale2));
        G.Sprites.preload([def.dex2], 8000, false);
      }
      // Vuelan por encima de rocas y agua sólo los que FLOTAN en su sprite (un
      // Rowlet camina aunque sea Volador). Los jefes, por su tamaño, también.
      this.flying = boss || G.Sprites.hovers(def.dex);

      this.flash = 0;
      this.slow = 0; this.slowT = 0;
      this.burn = 0; this.burnT = 0; this.burnTick = 0;
      this.poison = 0; this.poisonT = 0; this.poisonTick = 0;
      this.lavaTick = 0;
      this.kx = 0; this.ky = 0;
      this.touchCd = 0;
      this.dead = false;
      this.fade = 0;             // tiempo de desvanecimiento tras caer

      // embestida
      this.phase = 'walk'; this.pt = 0; this.dx = 0; this.dy = 0;
      // distancia
      this.shotCd = def.shotCd ? G.U.rand(0.3, def.shotCd) : 0;
      // desatasco
      this.stuckT = 0; this.sideT = 0; this.side = 1;
      this.bob = Math.random() * 6.28;
      this.shiny = false;
      this.sparkT = 0;
      // personalidades
      this.sc = sc;                       // escala de la run (para sus invocaciones)
      this.shield = 0; this.shieldT = 0;  // escudo que absorbe daño
      this.skillCd = G.U.rand(1, 4);      // escudos / saltos
      this.minions = [];
      this.jump = null;                   // { sx, sy, tx, ty, t, dur }
      // Rezagados: si se quedan atrás, fuera de la vista, mientras huyes,
      // vuelven a salir por delante (ver EnemyMgr.update).
      this.lagT = 0;
    }

    cy() { return this.y; }

    /** Lo convierte en shiny: otro sprite, más aguante y mucha más XP. */
    makeShiny() {
      this.shiny = true;
      this.anim = new G.Sprites.Animator(this.dex, this.scale, true);
      this.maxHp *= 2; this.hp = this.maxHp;
      this.xp *= 5;
      G.Sprites.preload([this.dex], 4000, true);
    }

    /** Hora dorada (events.js): doble de experiencia y a veces monedas. */
    makeGolden() {
      if (this.golden || this.boss || this.behavior === 'thief') return;
      this.golden = true;
      this.xp *= 2;
    }

    /** @param eff  'super' | 'weak' | null (tabla de tipos, sólo para enseñarlo) */
    hurt(amount, color = '#fff', dirX = 0, dirY = 0, knock = 0, eff = null, fused = false) {
      if (this.dead) return;
      const d = Math.max(1, Math.round(amount));
      // Copia de un enemigo del anfitrión: el golpe se le manda a él, que es
      // quien decide si cae. Aquí sólo se ve (número, destello y animación).
      if (this.remote) {
        if (G.BossCoop && G.BossCoop.active) G.BossCoop.sendHit(d, color, dirX, dirY, eff, fused);
        else if (G.Coop) G.Coop.hit(this, d, color, dirX, dirY, knock);
        this.hp = Math.max(1, this.hp - d);
        this.showHurt(d, color, dirX, dirY, eff);
        return;
      }
      // Armadura de Jefe y mitigación por fase (evita derretir jefes en segundos)
      if (this.boss) {
        const tier = (this.def && this.def.tier) || 1;
        let armor = this.dex === 493
          ? (fused ? 0.78 : 0.56)
          : this.dex === 890
            ? (fused ? 0.80 : 0.66)
            : this.fused
              ? (fused ? 0.88 : 0.78)
              : tier >= 4
                ? (fused ? 0.84 : 0.74)
                : tier === 3
                  ? 0.80
                  : 0.88;
        if (this.ai && this.ai.fury) armor *= 0.85;
        amount = Math.max(1, Math.round(amount * armor));
        const hitCap = Math.max(250, Math.round(this.maxHp * ((this.dex === 493 || this.dex === 890) ? 0.10 : 0.16)));
        if (amount > hitCap) amount = hitCap;
      }
      // Escudo: absorbe primero.
      if (this.shield > 0) {
        const absorbBase = Math.max(1, Math.round(amount));
        const a = Math.min(this.shield, absorbBase);
        this.shield -= a;
        if (a >= absorbBase) { G.FX.dmgText(this.x, this.y - this.bodyH - 4, absorbBase, '#9fd8ff'); this.flash = 0.05; return; }
        amount = absorbBase - a;
      }
      const finalDmg = Math.max(1, Math.round(amount));
      this.hp -= finalDmg;
      if (G.WinterRush && G.WinterRush.active) {
        G.WinterRush.registerHit(finalDmg, eff === 'super');
      }
      this.showHurt(finalDmg, color, dirX, dirY, eff);
      if (knock > 0 && !this.boss) {
        const [nx, ny] = G.U.norm(dirX, dirY);
        this.kx += nx * knock;
        this.ky += ny * knock;
      }
      if (G.Coop.isHost) G.Coop.hurtShown(this, d, color);
      if (this.hp <= 0) this.die();
    }

    /** Lo que se VE al recibir un golpe. */
    showHurt(d, color, dirX = 0, dirY = 0, eff = null) {
      this.flash = 0.09;
      // Muy eficaz: número amarillo y grande. Poco eficaz: gris.
      G.FX.dmgText(this.x, this.y - this.bodyH - 4, d, eff === 'super' ? '#ffe14d' : eff === 'weak' ? '#a3abb8' : color,
                   this.boss || eff === 'super');
      G.FX.spark(this.x, this.y - this.bodyH * 0.5, color, dirX, dirY, 3);
      if (!this.anim.busy() && this.phase !== 'dash') this.anim.play('Hurt');
      G.Audio.sfx('hit');
    }

    applySlow(factor, dur = 1.2) {
      if (this.remote) { G.Coop.status(this, 's', factor); return; }
      this.slow = Math.max(this.slow, factor);
      this.slowT = Math.max(this.slowT, dur);
    }
    applyBurn(stacks = 1) {
      if (this.remote) { G.Coop.status(this, 'b', stacks); return; }
      this.burn = Math.min(8, this.burn + stacks); this.burnT = 3;
    }
    applyPoison(stacks = 1) {
      if (this.remote) { G.Coop.status(this, 'p', stacks); return; }
      this.poison = Math.min(8, this.poison + stacks); this.poisonT = 4;
    }

    playAnim(name, opts) {
      this.anim.play(name, opts);
      if (this.anim2) this.anim2.play(name, opts);
    }

    loopAnim(name, speed) {
      this.anim.loop(name, speed);
      if (this.anim2) {
        this.anim2.dir = this.anim.dir;
        this.anim2.loop(name, speed);
      }
    }

    die() {
      if (this.dead) return;
      this.dead = true;
      this.fade = 0.9;
      this.playAnim('Faint', { hold: true });
      const col = this.boss ? '#ffd95e' : '#ffffff';
      const cy = this.y - this.bodyH * 0.5;
      G.FX.burst(this.x, cy, col, this.boss ? 34 : 9, this.boss ? 260 : 120);
      G.FX.ring(this.x, this.y, this.r, this.r * (this.boss ? 6 : 2.6), col, this.boss ? 0.6 : 0.3, this.boss ? 6 : 3);
      // En una copia, el botín y los shinies los reparte el anfitrión.
      if (this.remote) {
        if (this.boss) G.Camera.kick(0.9);
        G.Audio.sfx(this.boss ? 'bossDown' : 'faint');
        if (this.shiny) { G.FX.burst(this.x, cy, '#ffe9a0', 30, 220); G.FX.ring(this.x, this.y, this.r, this.r * 7, '#9ae6ff', 0.7, 5); }
        return;
      }
      if (this.boss) {
        G.Camera.kick(0.9);
        for (let i = 0; i < 10; i++) G.Pickups.drop('coin', this.x + G.U.rand(-40, 40), this.y + G.U.rand(-30, 30), 5);
        // Los jefes siempre sueltan un objeto equipable.
        G.Pickups.drop('item', this.x - 26, this.y - 10, G.Items.roll());
      }
      G.Pickups.dropXp(this.x, this.y, this.xp, this.boss, !!this.legend);
      if (this.golden && Math.random() < 0.35) G.Pickups.drop('coin', this.x + 6, this.y - 4, 3);
      // Duende del tesoro: Meowth suelta monedas; Gholdengo, un ticket ×10.
      if (this.behavior === 'thief') {
        const n = this.def.loot === 'ticket10' ? 6 : 20;
        for (let i = 0; i < n; i++) G.Pickups.drop('coin', this.x + G.U.rand(-36, 36), this.y + G.U.rand(-26, 26), 5);
        if (this.def.loot === 'ticket10') G.Pickups.drop('ticket10', this.x, this.y - 12, 1);
        G.FX.ring(this.x, this.y, this.r, this.r * 5, '#ffd23f', 0.6, 4);
      }
      if (this.legend) {
        // El legendario de la grieta: además del ticket ×10 de todo jefe.
        G.Pickups.drop('ticket10', this.x + 20, this.y - 16, 1);
        for (let i = 0; i < 3; i++) G.Pickups.drop('ticket', this.x + G.U.rand(-30, 30), this.y + G.U.rand(-20, 20), 1);
        for (let i = 0; i < 10; i++) G.Pickups.drop('coin', this.x + G.U.rand(-50, 50), this.y + G.U.rand(-35, 35), 8);
      }
      G.Audio.sfx(this.boss ? 'bossDown' : 'faint');
      if (this.shiny) {
        G.FX.burst(this.x, cy, '#ffe9a0', 30, 220);
        G.FX.ring(this.x, this.y, this.r, this.r * 7, '#9ae6ff', 0.7, 5);
        if (G.onShinyCaught) G.onShinyCaught(this);
      }
    }

    /**
     * Copia de un enemigo del anfitrión: va hacia la última posición recibida
     * (más la velocidad estimada, para que no avance a saltos) y anima según
     * se mueva o según la animación que tenga en el anfitrión.
     */
    netUpdate(dt) {
      this.anim.update(dt);
      if (this.anim2) {
        this.anim2.dir = this.anim.dir;
        this.anim2.update(dt);
      }
      if (this.flash > 0) this.flash -= dt;
      if (this.dead) { this.fade -= dt; return; }
      if (this.touchCd > 0) this.touchCd -= dt;
      this.bob += dt * 6;
      if (this.shiny) {
        this.sparkT -= dt;
        if (this.sparkT <= 0) { this.sparkT = 0.22; G.FX.twinkle(this.x + G.U.rand(-this.r, this.r) * 1.2, this.y - G.U.rand(4, this.bodyH * 1.1)); }
      }
      const n = this.net;
      if (!n) return;
      const lead = Math.min(0.25, n.age);
      n.age += dt;
      const tx = n.x + n.vx * lead, ty = n.y + n.vy * lead;
      const ox = this.x, oy = this.y;
      if (G.U.dist2(this.x, this.y, tx, ty) > 160 * 160) { this.x = tx; this.y = ty; }
      else { this.x = G.U.damp(this.x, tx, 12, dt); this.y = G.U.damp(this.y, ty, 12, dt); }
      const vx = (this.x - ox) / (dt || 1), vy = (this.y - oy) / (dt || 1);
      const moving = Math.abs(vx) + Math.abs(vy) > 8;
      this.anim.dir = n.dir;
      if (this.anim2) this.anim2.dir = n.dir;
      // Animaciones de una vez (embestida, disparo...) que ha empezado el anfitrión.
      if (n.anim !== this.lastNetAnim) {
        this.lastNetAnim = n.anim;
        const a = typeof n.anim === 'string' ? n.anim : (G.Coop && G.Coop.ANIMS && G.Coop.ANIMS[n.anim]);
        if (a && a !== 'Idle' && a !== 'Walk' && a !== 'Faint') this.playAnim(a, { speed: 1.4 });
      }
      this.loopAnim(moving ? 'Walk' : 'Idle');
    }

    update(dt, pl) {
      // Fuera de pantalla no hace falta animar (sí moverse y pensar).
      const seen = G.Camera.sees(this.x, this.y, 120);
      if (seen || this.dead) {
        this.anim.update(dt);
        if (this.anim2) this.anim2.update(dt);
      }
      if (this.flash > 0) this.flash -= dt;
      if (this.dead) { this.fade -= dt; return; }
      if (this.shiny && seen) {
        this.sparkT -= dt;
        if (this.sparkT <= 0) {
          this.sparkT = 0.22;
          G.FX.twinkle(this.x + G.U.rand(-this.r, this.r) * 1.2, this.y - G.U.rand(4, this.bodyH * 1.1));
        }
      }
      if (this.touchCd > 0) this.touchCd -= dt;
      this.bob += dt * 6;

      // --- estados ---
      if (this.slowT > 0) { this.slowT -= dt; if (this.slowT <= 0) this.slow = 0; }
      if (this.burn > 0) {
        this.burnT -= dt; this.burnTick -= dt;
        if (this.burnTick <= 0) { this.burnTick = 0.5; this.hurt(1.6 * this.burn * (1 + pl.level * 0.06), '#ff9a4d'); }
        if (this.burnT <= 0) this.burn = 0;
      }
      if (this.poison > 0) {
        this.poisonT -= dt; this.poisonTick -= dt;
        if (this.poisonTick <= 0) {
          this.poisonTick = 0.6;
          const pDmg = this.boss
            ? Math.min(this.maxHp * 0.0025 * this.poison, 450 + pl.level * 95)
            : (this.maxHp * 0.012 * this.poison + 1);
          this.hurt(pDmg, '#d47cf0');
        }
        if (this.poisonT <= 0) this.poison = 0;
      }
      if (this.dead) return;

      // --- terreno ---
      let terrainMul = 1;
      // (El legendario está en su casa: su arena no le afecta.)
      if (!this.flying && !this.legend && G.World.isLiquid(this.x, this.y)) {
        const le = G.World.liquidEffect(this.types);
        if (le.dmg) {
          this.lavaTick -= dt;
          if (this.lavaTick <= 0) { this.lavaTick = le.every; this.hurt(6 + this.maxHp * 0.04, le.color); }
          if (this.dead) return;
        } else if (le.slow) terrainMul = le.slow < 0.5 ? 0.45 : 0.55;
      }

      const spd = this.spd * (1 - this.slow) * terrainMul * G.Weather.speedFor(this.types);
      let [dx, dy] = G.U.norm(pl.x - this.x, pl.y - this.y);
      const dist = G.U.dist(this.x, this.y, pl.x, pl.y);
      // Duende del tesoro: huye de ti (en zigzag) en cuanto te acercas.
      if (this.behavior === 'thief') {
        this.zig = (this.zig || 0) + dt;
        const near = dist < 300, a = Math.atan2(-dy, -dx) + Math.sin(this.zig * 2.2) * 0.7;
        const k = near ? 1 : 0.35;
        const vx0 = Math.cos(a) * spd * k, vy0 = Math.sin(a) * spd * k;
        const ox = this.x, oy = this.y;
        this.x += (vx0 + this.kx) * dt; this.y += (vy0 + this.ky) * dt;
        this.kx *= Math.pow(0.0015, dt); this.ky *= Math.pow(0.0015, dt);
        if (G.World.collide(this) && Math.hypot(this.x - ox, this.y - oy) < spd * k * dt * 0.3) this.zig += 1.4;
        if (Math.random() < dt * 6 && G.Camera.sees(this.x, this.y, 0)) G.FX.twinkle(this.x + G.U.rand(-this.r, this.r), this.y - G.U.rand(4, this.bodyH));
        this.anim.dir = G.Sprites.dirFromAngle(a);
        this.anim.loop('Walk', 1.4);
        return;
      }
      // Corredor: va a donde VAS a estar (te corta el paso si sólo huyes).
      if (this.behavior === 'runner' && pl._vx != null) {
        const lead = G.U.clamp(dist / Math.max(60, spd), 0, 1.4);
        [dx, dy] = G.U.norm(pl.x + pl._vx * lead - this.x, pl.y + pl._vy * lead - this.y);
        if (G.Camera.sees(this.x, this.y, 0) && Math.random() < dt * 10) G.FX.px(this.x - dx * 8 + G.U.rand(-4, 4), this.y, '#e8dcc0', { vy: -12, life: 0.35 });
      }

      // --- personalidad (escudos, saltos, explosión) ---
      if (this.shieldT > 0 && (this.shieldT -= dt) <= 0) this.shield = 0;
      if (this.jump) { this.updateJump(dt); return; }
      if (this.behavior === 'bomber' && this.phase === 'fuse') {
        this.pt -= dt;
        this.flash = Math.floor(this.pt * 10) % 2 ? 0.05 : 0;
        if (this.pt <= 0) { this.hp = 0; this.die(); }
        this.anim.loop('Idle');
        return;
      }
      if (this.behavior === 'bomber' && dist < this.r + pl.r + 26) { this.startFuse(); return; }
      if (this.behavior === 'shielder' || this.behavior === 'jumper') {
        this.skillCd -= dt;
        if (this.skillCd <= 0) {
          if (this.behavior === 'shielder') { this.skillCd = 6; this.castShields(); }
          else if (dist < 250) { this.skillCd = G.U.rand(5, 7); this.startJump(pl); return; }
          else this.skillCd = 0.5;
        }
      }

      // Si lleva rato atascado contra algo, rodea por un lado.
      if (this.sideT > 0) {
        this.sideT -= dt;
        const a = Math.atan2(dy, dx) + this.side * 1.25;
        dx = Math.cos(a); dy = Math.sin(a);
      }

      // Camino alrededor de los obstáculos (los que no vuelan).
      if (!this.flying && this.phase !== 'dash' && this.sideT <= 0) {
        const pd = G.Path.dirFor(this, pl);
        if (pd && !(this.keepsDistance() && dist < (this.def.range || 200) * 0.82)) { dx = pd[0]; dy = pd[1]; }
      }

      let vx = dx * spd, vy = dy * spd;
      let animBase = 'Walk';

      if (this.boss) {
        [vx, vy, animBase] = this.bossMove(dt, pl, dist, dx, dy, spd);
      } else if (this.behavior === 'charger') {
        this.pt -= dt;
        if (this.phase === 'walk') {
          if (dist < 200 && this.pt <= 0) {
            this.phase = 'aim'; this.pt = 0.55;
            this.anim.play('Charge', { speed: 1.6 });
          }
        } else if (this.phase === 'aim') {
          vx = vy = 0; animBase = 'Idle';
          if (this.pt <= 0) {
            this.phase = 'dash'; this.pt = 0.42;
            this.dx = dx; this.dy = dy;
            this.anim.play('Attack', { speed: 1.4 });
            G.FX.ring(this.x, this.y, this.r, this.r * 2.4, '#ff6b6b', 0.25, 2);
          }
        } else if (this.phase === 'dash') {
          vx = this.dx * spd * 3.4; vy = this.dy * spd * 3.4;
          if (this.pt <= 0) { this.phase = 'walk'; this.pt = 1.1; }
        }
      } else if (this.keepsDistance()) {
        const range = this.def.range || 200;
        const keep = range * 0.82;
        // Recta hacia ti (no el camino) para alejarse.
        const [ddx, ddy] = G.U.norm(pl.x - this.x, pl.y - this.y);
        if (dist < keep * 0.75) { vx = -ddx * spd * 0.8; vy = -ddy * spd * 0.8; }
        else if (dist < keep) { vx *= 0.1; vy *= 0.1; animBase = 'Idle'; }
        this.shotCd -= dt;
        if (this.shotCd <= 0 && dist < range) {
          this.shotCd = this.def.shotCd || 2;
          this.special(pl, ddx, ddy);
        }
      }

      // --- integración ---
      const ox = this.x, oy = this.y;
      this.x += this.kx * dt; this.y += this.ky * dt;
      this.kx *= Math.pow(0.0015, dt); this.ky *= Math.pow(0.0015, dt);
      this.x += vx * dt; this.y += vy * dt;

      if (!this.flying && G.World.collide(this)) {
        // ¿Ha avanzado bastante menos de lo que quería?
        const want = Math.hypot(vx, vy) * dt;
        const got = Math.hypot(this.x - ox, this.y - oy);
        if (want > 0.5 && got < want * 0.35) {
          this.stuckT += dt;
          if (this.stuckT > 0.35 && this.sideT <= 0) {
            this.sideT = 0.7; this.stuckT = 0;
            this.side = Math.random() < 0.5 ? -1 : 1;
          }
        } else this.stuckT = 0;
      }

      // --- animación ---
      const moving = Math.abs(vx) + Math.abs(vy) > 2;
      const faceA = this.phase === 'dash' ? Math.atan2(this.dy, this.dx)
                  : moving ? Math.atan2(vy, vx) : Math.atan2(pl.y - this.y, pl.x - this.x);
      this.anim.dir = G.Sprites.dirFromAngle(faceA);
      this.loopAnim(moving ? animBase : 'Idle', moving ? Math.max(0.6, spd / 70) : 1);
    }

    // ---------------- jefes ----------------
    // Cada jefe (y cada legendario de las grietas) tiene 4 ataques: 2 de
    // cerca (Pisotón siempre + Embestida o Salto) y 2 de lejos según su tipo.
    // Va alternando entre ir a por ti y pelear a distancia, así que el que
    // dispara también se te echa encima y el de cuerpo a cuerpo también
    // dispara. Todo avisa en el suelo. Por debajo de la mitad de vida se
    // enfurece: más rápido, menos espera y a veces encadena dos ataques.

    bossInit() {
      const T = this.types, has = (...xs) => xs.some(x => T.includes(x));
      let melee = ['slam', G.U.hash(this.dex, 3, 7) < 0.5 ? 'dash' : 'leap'];
      const pref = has('fire', 'ground', 'poison', 'rock', 'grass') ? 'rain'
                 : has('electric', 'psychic', 'dragon', 'ice', 'steel') ? 'beam'
                 : has('fairy', 'ghost', 'water', 'flying') ? 'nova' : 'volley';
      const others = ['rain', 'beam', 'nova', 'volley', 'spiral', 'crossbeam'].filter(x => x !== pref);
      let ranged = [pref, others[Math.floor(G.U.hash(this.dex, 5, 9) * others.length) % others.length], 'spiral'];
      let cd = 1.05;
      if (this.fused) {
        melee = ['slam', 'dash', 'leap'];
        ranged = [pref, 'crossbeam', 'rain', 'nova', 'spiral'];
        cd = 0.88;
      } else if (this.dex === 890) { // Eternatus
        melee = ['slam', 'dash', 'leap'];
        ranged = ['beam', 'rain', 'nova', 'spiral', 'crossbeam'];
        cd = 0.78;
      } else if (this.dex === 493) { // Arceus (Boss Final)
        melee = ['slam', 'leap', 'dash'];
        ranged = ['beam', 'rain', 'nova', 'volley', 'spiral', 'crossbeam'];
        cd = 0.66;
      }
      const far = this.behavior === 'ranged' || this.dex === 890;
      const tier = (this.def && this.def.tier) || 1;
      const shieldMarks = (tier >= 4 || this.dex === 890 || this.dex === 493) ? [0.75, 0.50, 0.25]
        : (this.fused || tier >= 3) ? [0.70, 0.35] : [0.55];
      this.ai = { melee, ranged, farLike: far ? 0.62 : 0.38, mode: far ? 'far' : 'close', modeT: G.U.rand(4.0, 5.8),
                  cd, cast: null, fury: false, side: Math.random() < 0.5 ? -1 : 1, shieldMarks, shieldIdx: 0 };
    }

    bossTriggerShield() {
      const pct = this.dex === 493 ? 0.24 : this.dex === 890 ? 0.21 : this.fused ? 0.19 : 0.16;
      this.shield = Math.max(this.shield, Math.round(this.maxHp * pct));
      this.shieldT = 9.0;
      G.FX.ring(this.x, this.y, this.r, this.r * 3.8, '#7fc8ff', 0.5, 4);
      G.FX.dmgText(this.x, this.y - this.bodyH - 18, '¡BARRERA!', '#9fd8ff', true);
      G.Audio.sfx('boss');
    }

    bossMove(dt, pl, dist, dx, dy, spd) {
      if (!this.ai) this.bossInit();
      const ai = this.ai;
      const furyPct = this.dex === 493 ? 0.65 : 0.55;
      if (!ai.fury && this.hp < this.maxHp * furyPct) this.enrage();
      if (ai.shieldIdx < ai.shieldMarks.length && this.hp <= this.maxHp * ai.shieldMarks[ai.shieldIdx]) {
        ai.shieldIdx++;
        if (this.shield <= 0) this.bossTriggerShield();
      }
      const k = ai.fury ? (this.dex === 493 ? 1.56 : 1.40) : 1.12;
      if (ai.cast) return this.bossCast(dt, pl);
      ai.modeT -= dt; ai.cd -= dt * k;
      if (ai.modeT <= 0) {
        ai.mode = ai.mode === 'far' ? 'close' : 'far';
        ai.modeT = (ai.mode === 'far') === (ai.farLike > 0.5) ? G.U.rand(4.8, 6.5) : G.U.rand(3.2, 4.5);
        ai.side = -ai.side;
      }
      const surge = dist > 380 ? 1.28 : 1;
      let vx = dx * spd * k * 1.18 * surge, vy = dy * spd * k * 1.18 * surge;
      const [ddx, ddy] = G.U.norm(pl.x - this.x, pl.y - this.y);
      if (ai.mode === 'far') {
        if (dist < 150) { vx = -ddx * spd * 1.12; vy = -ddy * spd * 1.12; }
        else if (dist < 280) { vx = -ddy * spd * 0.78 * ai.side; vy = ddx * spd * 0.78 * ai.side; }
      }
      if (ai.cd <= 0) {
        let id = null;
        if (ai.mode === 'close') {
          const ok = ai.melee.filter(m => m === 'slam' ? dist < 150 : dist < 380);
          id = ok.length && Math.random() < 0.72 ? G.U.pick(ok) : dist < 580 ? G.U.pick(ai.ranged) : null;
        } else {
          id = dist < 125 ? 'slam' : dist < 580 ? G.U.pick(ai.ranged) : null;
        }
        if (id) this.bossStart(id, pl);
      }
      return [vx, vy, 'Walk'];
    }

    enrage() {
      this.ai.fury = true;
      this.spd *= 1.22;
      if (this.shield <= 0) this.bossTriggerShield();
      G.Spawner.say(this.dex === 493 ? '¡ARCEUS DESATA SENTENCIA CÓSMICA!' : '¡' + this.name + ' entra en FURIA (+DEF)!', 2.6);
      G.FX.ring(this.x, this.y, this.r, this.r * 5.8, this.dex === 890 ? '#c47bff' : '#ff4a4a', 0.6, 5);
      G.Hazards.add({ kind: 'zone', x: this.x, y: this.y, r: (this.dex === 493 || this.dex === 890) ? 160 : 130, delay: 0.85, dmg: this.dmg * 1.45,
                      type: this.atkType, color: this.dex === 493 ? '#ffd23f' : (this.dex === 890 ? '#c47bff' : '#ff5f6d') });
      G.Camera.kick(0.75);
      G.Audio.sfx('boss');
    }

    bossStart(id, pl) {
      if (this.fused && this.type2) {
        this.castFlip = (this.castFlip || 0) + 1;
        this.atkType = (this.castFlip % 2 === 0) ? (this.types[0] || 'normal') : this.type2;
      }
      const ai = this.ai, f = ai.fury ? 0.74 : 0.92, type = this.atkType;
      const col = this.dex === 493 ? '#ffe066' : this.dex === 890 ? '#c86bdc' : (G.U.TYPE_COLOR[type] || '#ff7a9e');
      const altType = (this.fused && this.type2) ? (type === this.types[0] ? this.type2 : (this.types[0] || 'normal')) : type;
      const altCol = G.U.TYPE_COLOR[altType] || col;
      const ang = Math.atan2(pl.y - this.y, pl.x - this.x);
      const isEternatus = this.dex === 890, isArceus = this.dex === 493;
      const c = ai.cast = { id, t: 0, wind: 0.52 * f, after: 0.28, ang, wave: 0 };
      switch (id) {
        case 'slam':
          c.wind = (isArceus ? 0.65 : 0.76) * f;
          G.Hazards.add({ kind: 'zone', x: this.x, y: this.y, r: (isArceus || isEternatus ? 136 : this.fused ? 120 : 104) + this.r,
                          delay: c.wind, dmg: this.dmg * (isArceus ? 1.5 : 1.35), type, color: col });
          this.playAnim('Charge', { speed: 1.3 });
          break;
        case 'dash':
          c.wind = 0.62 * f; c.len = isArceus ? 410 : 350; c.dur = 0.28;
          G.Hazards.add({ kind: 'beam', x: this.x, y: this.y, angle: ang, len: c.len + this.r, w: this.r * 2 + 20,
                          delay: c.wind + c.dur, dmg: this.dmg * 1.32, type, color: col });
          this.playAnim('Charge', { speed: 1.4 });
          break;
        case 'leap':
          this.jump = { sx: this.x, sy: this.y, tx: pl.x, ty: pl.y, t: -0.42 * f, dur: 0.56 };
          G.Hazards.add({ kind: 'zone', x: pl.x, y: pl.y, r: isArceus ? 112 : 88, delay: 0.42 * f + 0.56, dmg: this.dmg * 1.35, type, color: col });
          this.playAnim('Charge', { speed: 1.45 });
          ai.cast = null; ai.cd = G.U.rand(0.95, 1.55) + 0.45;
          break;
        case 'rain': {
          const n = isArceus ? (ai.fury ? 11 : 8) : isEternatus ? (ai.fury ? 9 : 7) : this.fused ? (ai.fury ? 8 : 6) : (ai.fury ? 7 : 5);
          const zr = isArceus || isEternatus ? 64 : this.fused ? 58 : 52;
          for (let i = 0; i < n; i++) {
            const a = i ? Math.random() * 6.2832 : 0, d = i ? G.U.rand(42, 155) : 0;
            const useAlt = this.fused && i % 2 === 1;
            G.Hazards.add({ kind: 'zone', x: pl.x + Math.cos(a) * d, y: pl.y + Math.sin(a) * d * 0.8, r: zr,
                            delay: 0.86 + i * 0.08, dmg: this.shotDmg() * 1.25, type: useAlt ? altType : type, color: useAlt ? altCol : col });
          }
          c.wind = 0.45; this.playAnim('Shoot');
          break;
        }
        case 'beam': {
          if (isArceus) {
            const n = ai.fury ? 10 : 7;
            for (let i = 0; i < n; i++) {
              G.Hazards.add({ kind: 'beam', x: this.x, y: this.y, angle: ang + (i * Math.PI * 2) / n, len: 480, w: 32,
                              delay: 0.84, dmg: this.shotDmg() * 1.35, type, color: col });
            }
          } else {
            const n = isEternatus ? (ai.fury ? 8 : 6) : (ai.fury ? 6 : 4);
            const sp = ai.fury ? 0.34 : 0.42;
            for (let i = 0; i < n; i++) {
              const useAlt = this.fused && i % 2 === 1;
              G.Hazards.add({ kind: 'beam', x: this.x, y: this.y, angle: ang + (i - (n - 1) / 2) * sp, len: isEternatus ? 460 : 420, w: isEternatus ? 32 : 28,
                              delay: 0.86, dmg: this.shotDmg() * 1.28, type: useAlt ? altType : type, color: useAlt ? altCol : col });
            }
          }
          c.wind = 0.86; c.after = 0.22; this.playAnim('Charge', { speed: 1.25 });
          break;
        }
        case 'crossbeam': {
          const n = (isArceus || isEternatus || ai.fury || this.fused) ? 8 : 4;
          const rot = G.U.rand(0, Math.PI / 4);
          for (let i = 0; i < n; i++) {
            const useAlt = this.fused && i % 2 === 1;
            G.Hazards.add({ kind: 'beam', x: this.x, y: this.y, angle: rot + (i * Math.PI * 2) / n, len: 470, w: 28,
                            delay: 0.85 * f, dmg: this.shotDmg() * 1.3, type: useAlt ? altType : type, color: useAlt ? altCol : col });
          }
          c.wind = 0.85 * f; c.after = 0.24; this.playAnim('Charge', { speed: 1.3 });
          break;
        }
        case 'spiral':
          c.wind = 0.45 * f; c.after = 0.72; c.wave = 0;
          this.playAnim('Charge', { speed: 1.45 });
          G.FX.ring(this.x, this.y, this.r, this.r * 3, col, c.wind, 3);
          break;
        case 'volley':
        case 'nova':
          c.wind = (id === 'nova' ? 0.56 : 0.42) * f;
          this.playAnim('Charge', { speed: 1.45 });
          G.FX.ring(this.x, this.y, this.r, this.r * 2.8, col, c.wind, 2);
          break;
      }
    }

    bossCast(dt, pl) {
      const ai = this.ai, c = ai.cast;
      c.t += dt;
      if (c.id === 'dash' && c.t >= c.wind) {
        if (!c.go) { c.go = true; this.playAnim('Attack', { speed: 1.65 }); }
        if (c.t >= c.wind + c.dur) return this.bossEnd();
        const sp = c.len / c.dur;
        return [Math.cos(c.ang) * sp, Math.sin(c.ang) * sp, 'Walk'];
      }
      if (c.id === 'spiral' && c.t >= c.wind) {
        const step = Math.floor((c.t - c.wind) / 0.16);
        if (step >= c.wave && c.wave < 4) {
          c.wave++;
          const a = c.ang + c.wave * 0.42 * ai.side;
          const arms = (this.dex === 493 || ai.fury || this.fused) ? 6 : 4;
          this.shoot(Math.cos(a), Math.sin(a), 6.2832 * (arms - 1) / arms, arms, 0.88);
        }
      }
      if (c.t >= c.wind && !c.fired) {
        c.fired = true;
        const [ax, ay] = G.U.norm(pl.x - this.x, pl.y - this.y);
        const extra = this.dex === 493 ? 5 : (this.dex === 890 ? 3 : this.fused ? 2 : 1);
        if (c.id === 'volley') this.shoot(ax, ay, 1.2, (ai.fury ? 10 : 8) + extra, 0.9);
        else if (c.id === 'nova') { const n = (ai.fury ? 20 : 16) + extra * 2; this.shoot(ax, ay, 6.2832 * (n - 1) / n, n, 0.85); }
        else if (c.id === 'slam') this.playAnim('Attack', { speed: 1.45 });
      }
      if (c.t >= c.wind + c.after) return this.bossEnd();
      return [0, 0, 'Idle'];
    }

    bossEnd() {
      const ai = this.ai;
      ai.cast = null;
      const baseCd = this.dex === 493 ? G.U.rand(0.56, 0.95) : this.dex === 890 ? G.U.rand(0.68, 1.12) : this.fused ? G.U.rand(0.76, 1.22) : G.U.rand(0.86, 1.38);
      ai.cd = baseCd;
      if (ai.fury && Math.random() < (this.dex === 493 ? 0.68 : 0.52)) ai.cd = 0.16;
      return [0, 0, 'Idle'];
    }

    keepsDistance() { return ['ranged', 'fan', 'beamer', 'zoner', 'healer', 'summoner'].includes(this.behavior); }

    shotDmg() { return (this.def.shotDmg || 10) * (this.dmg / this.def.dmg); }

    /** Disparo normal de enemigo (uno, o varios en abanico). */
    shoot(ax, ay, spread = 0, n = 1, k = 1) {
      const sp = this.boss ? ((this.dex === 493 || this.dex === 890) ? 345 : (this.ai && this.ai.fury ? 310 : 275)) : 195;
      const t1 = this.atkType;
      const t2 = (this.fused && this.type2) ? (t1 === this.types[0] ? this.type2 : (this.types[0] || 'normal')) : t1;
      const base = Math.atan2(ay, ax);
      for (let i = 0; i < n; i++) {
        const type = (this.fused && i % 2 === 1) ? t2 : t1;
        const a = base + (n === 1 ? 0 : (i / (n - 1) - 0.5) * spread);
        const shot = G.Projectiles.spawn({
          x: this.x, y: this.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
          dmg: this.shotDmg() * k, r: this.boss ? 8 : 7, life: 2.5, friendly: false, color: G.U.TYPE_COLOR[type] || '#ff7a9e', mtype: type,
          vis: G.VFX.forType(type)
        });
        if (G.BossCoop && G.BossCoop.active && G.BossCoop.isHost) G.BossCoop.sendBossShot(shot, type);
        else if (G.Coop && G.Coop.isHost) G.Coop.enemyShot(shot, type);
      }
      this.playAnim('Shoot');
      G.FX.ring(this.x, this.y - G.LIFT, 4, 14, '#ff7a9e', 0.2, 2);
    }

    /** Lo que hace cada personalidad cuando le toca (anfitrión / solitario). */
    special(pl, dx, dy) {
      const col = G.U.TYPE_COLOR[this.atkType] || '#ff7a9e';
      switch (this.behavior) {
        case 'fan': { const n = this.def.fanN || 5; this.shoot(dx, dy, n === 3 ? 0.6 : 0.9, n, 0.65); break; }
        case 'beamer':
          // Rayo con aviso: primero se ve la franja en el suelo.
          G.Hazards.add({ kind: 'beam', x: this.x, y: this.y, angle: Math.atan2(dy, dx), len: 360, w: 22,
                          delay: 1.0, dmg: this.shotDmg() * 1.05, type: this.atkType, color: col });
          this.anim.play('Charge', { speed: 1.2 });
          break;
        case 'zoner': {
          const n = G.U.randInt(1, this.def.zones || 3);
          for (let i = 0; i < n; i++) {
            G.Hazards.add({ kind: 'zone', x: pl.x + (i ? G.U.rand(-70, 70) : 0), y: pl.y + (i ? G.U.rand(-55, 55) : 0), r: 44,
                            delay: 1.2, dmg: this.shotDmg() * 0.95, type: this.atkType, color: col });
          }
          this.anim.play('Shoot');
          break;
        }
        case 'healer': this.healAround(); break;
        case 'summoner': this.summon(); break;
        default: this.shoot(dx, dy);
      }
    }

    healAround() {
      let n = 0;
      for (const e of G.EnemyMgr.queryCircle(this.x, this.y, 150)) {
        if (e.dead || e.hp >= e.maxHp) continue;
        e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.15);
        G.FX.burst(e.x, e.y - e.bodyH * 0.6, '#7dffb0', 5, 60);
        n++;
      }
      this.anim.play('Charge');
      G.FX.ring(this.x, this.y, 8, 150, '#5fe08a', 0.5, 3);
      if (G.Coop.isHost) G.Coop.broadcast(['fxr', Math.round(this.x), Math.round(this.y), 150, '#5fe08a']);
      if (n && G.Camera.sees(this.x, this.y, 0)) G.Audio.sfx('heal');
    }

    castShields() {
      const near = G.EnemyMgr.queryCircle(this.x, this.y, 160).filter(e => !e.dead)
        .sort((a, b) => G.U.dist2(a.x, a.y, this.x, this.y) - G.U.dist2(b.x, b.y, this.x, this.y)).slice(0, 6);
      for (const e of near) { e.shield = Math.max(e.shield, e.maxHp * 0.35); e.shieldT = 8; }
      this.anim.play('Charge');
      G.FX.ring(this.x, this.y, 8, 160, '#7fc8ff', 0.5, 3);
      if (G.Coop.isHost) G.Coop.broadcast(['fxr', Math.round(this.x), Math.round(this.y), 160, '#7fc8ff']);
    }

    summon() {
      this.minions = this.minions.filter(m => !m.dead && G.EnemyMgr.get(m.id));
      // Con el tope general de enemigos (menos Pokémon en pantalla), con un pequeño margen.
      if (this.minions.length >= 4 || G.EnemyMgr.count > G.Spawner.CAP + 15) return;
      const dex = this.def.minion || this.dex;
      const mon = G.DEX_BY[dex];
      const def = { dex, name: mon ? mon.name : '', hp: Math.round(this.def.hp * 0.35), spd: Math.round(this.def.spd * 1.1),
                    dmg: Math.round(this.def.dmg * 0.6), xp: Math.max(1, Math.round(this.def.xp * 0.25)), behavior: 'chase' };
      for (let i = 0; i < 2; i++) {
        const a = Math.random() * 6.2832;
        const m = new Enemy(def, this.x + Math.cos(a) * 30, this.y + Math.sin(a) * 22, this.sc || { hp: 1, spd: 1, dmg: 1 });
        G.EnemyMgr.add(m);
        this.minions.push(m);
        G.FX.burst(m.x, m.y - 8, '#c47bff', 8, 90);
      }
      this.anim.play('Charge');
      G.FX.ring(this.x, this.y, 8, 50, '#c47bff', 0.4, 3);
    }

    startFuse() {
      this.phase = 'fuse'; this.pt = 1.0;
      G.Hazards.add({ kind: 'zone', x: this.x, y: this.y, r: 62, delay: 1.0, dmg: this.dmg * 1.4, type: this.atkType, color: '#ff7b3d' });
    }

    startJump(pl) {
      const tx = pl.x, ty = pl.y;
      this.jump = { sx: this.x, sy: this.y, tx, ty, t: -0.45, dur: 0.6 };
      this.anim.play('Charge', { speed: 1.4 });
      G.Hazards.add({ kind: 'zone', x: tx, y: ty, r: 50, delay: 1.05, dmg: this.dmg * 1.2, type: this.atkType,
                      color: G.U.TYPE_COLOR[this.atkType] || '#ff7a9e' });
    }

    /** Salto: se agacha, vuela en arco y cae donde estabas. */
    updateJump(dt) {
      const j = this.jump;
      j.t += dt;
      if (j.t < 0) { this.anim.loop('Idle'); return; }
      const k = Math.min(1, j.t / j.dur);
      this.x = j.sx + (j.tx - j.sx) * k;
      this.y = j.sy + (j.ty - j.sy) * k;
      this.jumpLift = Math.sin(k * Math.PI) * 46;
      this.anim.dir = G.Sprites.dirFromAngle(Math.atan2(j.ty - j.sy, j.tx - j.sx));
      if (k >= 1) {
        this.jump = null; this.jumpLift = 0;
        if (!this.flying) G.World.collide(this);
        this.anim.play('Attack', { speed: 1.4 });
      }
    }

    /** Lo llama combat.js cuando te toca: anima el golpe. */
    strike(pl) {
      if (!this.anim.busy()) {
        this.anim.dir = G.Sprites.dirFromAngle(Math.atan2(pl.y - this.y, pl.x - this.x));
        this.anim.play('Attack', { speed: 1.5 });
      }
    }

    draw(ctx) {
      const alpha = this.dead ? G.U.clamp(this.fade / 0.5, 0, 1) : 1;
      if (alpha <= 0) return;

      const gold = this.golden || this.behavior === 'thief' || (this.remote && !this.boss && G.Events.golden);
      if (this.fused && this.anim2 && !this.dead) {
        const c1 = G.U.TYPE_COLOR[this.types[0]] || '#ffd23f';
        const c2 = G.U.TYPE_COLOR[this.type2] || '#c47bff';
        ctx.save();
        ctx.globalAlpha = 0.28 + Math.sin(this.bob * 0.6) * 0.08;
        ctx.fillStyle = c1;
        ctx.beginPath(); ctx.ellipse(this.x, this.y, this.r * 1.9, this.r * 0.72, 0, 0, 6.2832); ctx.fill();
        ctx.strokeStyle = c2; ctx.lineWidth = 2.5;
        ctx.globalAlpha = 0.72 + Math.sin(this.bob * 0.8) * 0.2;
        ctx.beginPath(); ctx.ellipse(this.x, this.y, this.r * 1.65, this.r * 0.62, 0, 0, 6.2832); ctx.stroke();
        ctx.restore();
      } else if ((this.boss || this.shiny || gold) && !this.dead) {
        ctx.save();
        ctx.globalAlpha = (gold && !this.boss ? 0.32 : 0.25) + Math.sin(this.bob * 0.5) * 0.08;
        ctx.fillStyle = this.dex === 493 ? '#fff2a6'
          : this.dex === 890 ? '#c47bff'
          : (this.ai && this.ai.fury) ? '#ff4a4a'
          : this.shiny ? '#9ae6ff'
          : gold ? '#ffd23f' : '#ffd95e';
        ctx.beginPath(); ctx.ellipse(this.x, this.y, this.r * 1.7, this.r * 0.65, 0, 0, 6.2832); ctx.fill();
        ctx.restore();
      }

      ctx.save();
      ctx.globalAlpha = alpha;
      G.Sprites.drawShadow(ctx, this.dex, this.x, this.y, this.scale);
      // Los que flotan ya van en el aire en su sprite: sólo se mecen un poco.
      // (Y los que saltan, en arco.)
      const lift = (this.flying && !this.boss ? 1 + Math.sin(this.bob) * 1.5 : 0) + (this.jumpLift || 0);
      if (this.fused && this.anim2) {
        const ox = Math.sin(this.bob * 0.55) * 11;
        const oy = Math.cos(this.bob * 0.55) * 3;
        this.anim2.draw(ctx, this.x + ox, this.y - lift + oy, { flash: this.flash > 0, alpha: alpha * 0.78 });
        this.anim.draw(ctx, this.x - ox, this.y - lift - oy, { flash: this.flash > 0, alpha });
      } else {
        this.anim.draw(ctx, this.x, this.y - lift, { flash: this.flash > 0, alpha });
      }
      ctx.restore();

      if (this.dead) return;

      // Escudo: burbuja azul.
      if (this.shield > 0 || (this.net && this.net.st & 4)) {
        ctx.save();
        ctx.globalAlpha = 0.35 + Math.sin(this.bob) * 0.08;
        ctx.strokeStyle = '#9fd8ff'; ctx.lineWidth = 2;
        ctx.fillStyle = 'rgba(127,200,255,.14)';
        ctx.beginPath(); ctx.ellipse(this.x, this.y - this.bodyH * 0.45, this.r * 1.5, this.bodyH * 0.65, 0, 0, 6.2832);
        ctx.fill(); ctx.stroke();
        ctx.restore();
      }

      if (this.burn > 0 || this.poison > 0 || (this.net && this.net.st & 3)) {
        ctx.save();
        ctx.globalAlpha = 0.45;
        ctx.fillStyle = this.burn > 0 || (this.net && this.net.st & 1) ? '#ff8a3d' : '#c86bdc';
        ctx.beginPath(); ctx.ellipse(this.x, this.y, this.r * 1.2, this.r * 0.5, 0, 0, 6.2832); ctx.fill();
        ctx.restore();
      }

      // Apoyos: icono encima, para saber a quién ir primero.
      const SUP = { healer: 'heart', shielder: 'shield', summoner: 'friends' };
      if (SUP[this.behavior]) G.Icons.draw(ctx, SUP[this.behavior], Math.round(this.x - 6), Math.round(this.y - this.bodyH - (this.hp < this.maxHp ? 26 : 18)), 12);

      if (this.boss || this.hp < this.maxHp) {
        const w = this.boss ? 90 : Math.max(22, this.r * 2);
        const y = this.y - this.bodyH - 10;
        ctx.fillStyle = 'rgba(0,0,0,.6)';
        ctx.fillRect(this.x - w / 2, y, w, 3.4);
        ctx.fillStyle = this.boss ? '#ffcb3d' : '#ff5f6d';
        ctx.fillRect(this.x - w / 2, y, w * Math.max(0, this.hp / this.maxHp), 3.4);
      }
    }
  }

  // ---------------- gestor ----------------

  G.Enemy = Enemy;

  G.EnemyMgr = (() => {
    let list = [];            // vivos
    let corpses = [];         // cayendo / desvaneciéndose
    const CELL = 52;
    const grid = new Map();

    const byId = new Map();
    function clear() { list = []; corpses = []; grid.clear(); byId.clear(); }
    function all() { return list; }
    function add(e) {
      list.push(e);
      byId.set(e.id, e);
      if (G.Coop.isHost) G.Coop.enemyAdded(e);
      return e;
    }
    function get(id) { return byId.get(id); }

    /** Copia local de un enemigo del anfitrión (cooperativo). */
    function addRemote(o) {
      if (byId.has(o.id)) return byId.get(o.id);
      const def = { dex: o.dex, hp: o.hp, spd: 0, dmg: o.dmg, xp: 0, behavior: o.beh || 'remote' };
      const e = new Enemy(def, o.x, o.y, { hp: 1, spd: 1, dmg: 1 }, o.boss);
      e.id = o.id;
      e.remote = true;
      if (o.shiny) e.makeShiny();
      e.maxHp = o.hp; e.hp = o.hp;
      e.net = { x: o.x, y: o.y, vx: 0, vy: 0, age: 0, dir: 0, anim: 0, st: 0 };
      list.push(e);
      byId.set(e.id, e);
      return e;
    }

    // --- arena de la grieta ---
    let stashed = null;

    /** Guarda los enemigos del mapa mientras dura la arena. */
    function stash() {
      stashed = list.filter(e => !e.dead);
      for (const e of stashed) byId.delete(e.id);
      list = []; corpses = [];
    }

    /** Al volver: quita los de la arena y devuelve los del mapa (avisando a los demás). */
    function restore() {
      for (const e of list) { byId.delete(e.id); if (G.Coop.isHost) G.Coop.enemyGone(e, false); }
      list = []; corpses = [];
      for (const e of stashed || []) add(e);
      stashed = null;
    }

    /** Invitado: borra las copias (llegarán otra vez del anfitrión). */
    function clearRemote() {
      for (const e of list) if (e.remote) byId.delete(e.id);
      list = list.filter(e => !e.remote);
      corpses = corpses.filter(e => !e.remote);
    }

    /** Quita una copia (el anfitrión dice que ha caído o que se ha alejado). */
    function removeRemote(id, died) {
      const e = byId.get(id);
      if (!e) return;
      byId.delete(id);
      if (died) { e.die(); G.Progress.kill(e); }
      const i = list.indexOf(e);
      if (i >= 0) list.splice(i, 1);
      if (died) corpses.push(e);
    }

    function key(cx, cy) { return cx * 73856093 ^ cy * 19349663; }

    function rebuildGrid() {
      grid.clear();
      for (const e of list) {
        if (e.dead) continue;
        const k = key(Math.floor(e.x / CELL), Math.floor(e.y / CELL));
        let b = grid.get(k);
        if (!b) grid.set(k, b = []);
        b.push(e);
      }
    }

    /** Enemigos vivos cuyo círculo toca este círculo. */
    function queryCircle(x, y, r) {
      const out = [];
      const c0x = Math.floor((x - r) / CELL) - 1, c1x = Math.floor((x + r) / CELL) + 1;
      const c0y = Math.floor((y - r) / CELL) - 1, c1y = Math.floor((y + r) / CELL) + 1;
      for (let cy = c0y; cy <= c1y; cy++) {
        for (let cx = c0x; cx <= c1x; cx++) {
          const b = grid.get(key(cx, cy));
          if (!b) continue;
          for (const e of b) {
            if (e.dead) continue;
            const rr = r + e.r;
            if (G.U.dist2(x, y, e.x, e.y) <= rr * rr) out.push(e);
          }
        }
      }
      return out;
    }

    function separate(dt) {
      for (const e of list) {
        if (e.dead) continue;
        const cx = Math.floor(e.x / CELL), cy = Math.floor(e.y / CELL);
        let px = 0, py = 0, n = 0;
        for (let j = -1; j <= 1; j++) {
          for (let i = -1; i <= 1; i++) {
            const b = grid.get(key(cx + i, cy + j));
            if (!b) continue;
            for (const o of b) {
              if (o === e || o.dead) continue;
              const min = (e.r + o.r) * 0.82;
              const dx = e.x - o.x, dy = e.y - o.y;
              const d2 = dx * dx + dy * dy;
              if (d2 > min * min || d2 < 1e-4) continue;
              const d = Math.sqrt(d2);
              const f = (min - d) / min;
              px += (dx / d) * f; py += (dy / d) * f;
              if (++n > 6) break;
            }
          }
        }
        if (n) {
          e.x += px * 42 * dt;
          e.y += py * 42 * dt;
          if (!e.flying) G.World.collide(e);
        }
      }
    }

    /** El jugador vivo más cercano (los caídos no atraen a nadie). */
    function nearestPlayer(players, x, y) {
      let best = null, bd = Infinity;
      for (const p of players) {
        if (p.dead) continue;
        const d = G.U.dist2(x, y, p.x, p.y);
        if (d < bd) { bd = d; best = p; }
      }
      return best;
    }

    /**
     * @param players  [jugador local, ...compañeros]. Las estadísticas de la
     *                 run (derrotados, jefes) se apuntan en el primero.
     */
    // Segundos que un rezagado tiene que llevar fuera de la vista antes de volver por delante.
    const LAG_T = 2.5;

    function update(dt, players) {
      if (!Array.isArray(players)) players = [players];
      const pl = players[0];
      // Velocidad suavizada de cada jugador (vale también para los compañeros).
      for (const p of players) {
        if (p._px != null && dt > 0) {
          const k = Math.min(1, dt * 5);
          p._vx += ((p.x - p._px) / dt - p._vx) * k; p._vy += ((p.y - p._py) / dt - p._vy) * k;
          if (Math.abs(p.x - p._px) > 200 || Math.abs(p.y - p._py) > 200) p._vx = p._vy = 0;    // teletransporte
        } else { p._vx = 0; p._vy = 0; }
        p._px = p.x; p._py = p.y;
      }
      rebuildGrid();
      for (const e of list) {
        if (e.remote) e.netUpdate(dt);
        else e.update(dt, nearestPlayer(players, e.x, e.y) || pl);
      }
      if (!G.Coop.active || G.Coop.isHost) separate(dt);
      for (let i = list.length - 1; i >= 0; i--) {
        const e = list[i];
        if (e.remote) continue;
        if (e.dead) {
          pl.kills++;
          if (e.boss) pl.bosses++;
          G.Progress.kill(e);
          corpses.push(e);
          list.splice(i, 1);
          byId.delete(e.id);
          if (G.Coop.isHost) G.Coop.enemyGone(e, true);
          continue;
        }
        const near = nearestPlayer(players, e.x, e.y) || pl;
        // El duende del tesoro se escapa si no lo atrapas a tiempo.
        if (e.behavior === 'thief' && (e.life -= dt) <= 0) {
          G.FX.burst(e.x, e.y - 10, '#ffd23f', 16, 140);
          G.Spawner.say('¡' + e.name + ' se ha escapado!', 2.4);
          list.splice(i, 1); byId.delete(e.id);
          if (G.Coop.isHost) G.Coop.enemyGone(e, false);
          continue;
        }
        if (e.boss || e.shiny || G.Rift.inArena) continue;
        // Rezagados: los que se quedan atrás mientras corres y llevan un rato
        // FUERA DE LA VISTA (de todos) vuelven a salir por delante de ti. Así
        // no se puede huir sin más, y nunca desaparece uno que estés viendo.
        const d2 = G.U.dist2(e.x, e.y, near.x, near.y);
        const R = G.Camera.outerRadius() + 40;
        const unseen = d2 > R * R && !G.Camera.sees(e.x, e.y, 60);
        const sp = Math.hypot(near._vx || 0, near._vy || 0);
        const behind = sp > 40 && ((e.x - near.x) * near._vx + (e.y - near.y) * near._vy) < -0.2 * Math.sqrt(d2) * sp;
        if (unseen && behind) e.lagT += dt;
        else if (!unseen) e.lagT = 0;
        if ((unseen && e.lagT > LAG_T) || d2 > 1400 * 1400) {
          e.lagT = 0;
          if (!G.Spawner.ahead(e, near)) { list.splice(i, 1); byId.delete(e.id); if (G.Coop.isHost) G.Coop.enemyGone(e, false); }
        }
      }
      for (let i = corpses.length - 1; i >= 0; i--) {
        if (corpses[i].remote) corpses[i].netUpdate(dt); else corpses[i].update(dt, pl);
        if (corpses[i].fade <= 0) corpses.splice(i, 1);
      }
      if (corpses.length > 120) corpses.splice(0, corpses.length - 120);
    }

    /** Lo que hay que dibujar ordenado por Y junto al resto de la escena. */
    function drawables(cam) {
      const out = [];
      for (const e of corpses) if (cam.sees(e.x, e.y, 80)) out.push(e);
      for (const e of list) if (cam.sees(e.x, e.y, 80)) out.push(e);
      return out;
    }

    function bossAlive() { return list.some(e => e.boss && !e.dead); }
    function shinies() { return list.filter(e => e.shiny && !e.dead); }

    return { clear, all, add, get, addRemote, removeRemote, stash, restore, clearRemote, update, drawables, queryCircle, rebuildGrid, bossAlive, shinies, nearestPlayer,
             get count() { return list.length; } };
  })();
})();
