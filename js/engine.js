/* ============================================================
   BORING FIGHT — battle simulation engine
   ============================================================ */
window.SF = window.SF || {};
(function (SF) {
  'use strict';
  const D = SF.DATA;
  const T = D.TILE;
  const GRAVITY = 2280;
  // Flying projectiles never expire because of their configured range any
  // more. They live until they hit something hostile or until they have been
  // outside the arena for this grace period.
  const PROJECTILE_OFF_MAP_GRACE = 1.5;
  const PROJECTILE_MAX_LIFE = 9999;
  // 七十五次送葬: a flat damage reduction for the whole ultimate. It is its own
  // layer, outside the armour curve, so it is applied before DR / shields.
  // The number lives in DATA so the HUD can label it from the same value.
  const RONIN_ULT_DR = Number(D.RONIN_ULT_DR) || 80;
  const RONIN_ULT_DR_MUL = 1 - Math.min(100, Math.max(0, RONIN_ULT_DR)) / 100;
  const RONIN_ULT_DR_LABEL = `末日送葬 · 免伤 ${RONIN_ULT_DR}%`;
  // v19: 波澜's resource numbers. DATA owns them so the HUD and the help text
  // read exactly what the engine uses.
  const BOLAN = D.BOLAN || {
    id: 'char_bolan', energyMax: 25, awakenEnergyMax: 50, energyPerHit: 1, steamEnergy: 5,
    ultSizeBase: 70, ultSizePerEnergy: 5, ultDamageBase: 25, ultDamagePerEnergy: 2,
    ultCooldown: 20, ultPierceTick: .35, ultKnockback: 150,
    ultRefreshOnFull: true,
    awakenGainMult: 2, tideSongShield: 20,
    rottenAtkSlow: 10, rottenMoveSlow: 20, rottenDuration: 3, cactusReflect: 1
  };
  // 福音 / Gospel. The numbers are shared with DATA.GOSPEL; the engine keeps
  // a fallback so an old project that carries the character still works.
  const GOSPEL = D.GOSPEL || {
    id: 'char_gospel', prayerStrength: 1, normalMeteors: 5, awakenMeteors: 13,
    meteorFallSpeed: 760, meteorDriftSpeed: 520, meteorHeight: 230, meteorSpread: 64,
    orbitCount: 20, orbitDuration: 1, orbitRadius: 72, orbitBlockHeal: 2, orbitBlockCdrPct: 2,
    wellDuration: 5, wellTick: .5, wellHeal: 4, wellRadius: 46, wellHeight: 640, wellAwakenDamage: 5,
    knightCount: 14, knightAwakenCount: 24, knightSpeed: 720, knightAwakenSpeed: 980,
    knightDamage: 2, knightTick: .35, knightKnockback: 90, darkCrossWellPct: 70
  };
  // The cinematic close-up drops the world to this rate. v21: 50 % -> 40 %.
  const CINEMATIC_TIME_SCALE = .4;

  // 矢量之王: the pulse beam ticks each target on this internal cooldown and
  // a normal ray that has flown this long turns toward an enemy once while
  // 矢量升维 is active. Both numbers are shared by the engine and the HUD
  // copy so the behaviour does not drift from its description.
  const VECTOR_DIM_MAX = 20;
  const VECTOR_PULSE_TICK = .24;
  const VECTOR_RAY_TURN_DELAY = .34;
  // The three castable skill slots (the dash is a movement action).
  const SKILL_SLOTS = ['skill1', 'skill2', 'ultimate'];
  // v18: 拳影 rotates through four drawn silhouettes. The count lives here so
  // the engine cycle and the renderer's variant list stay in step.
  const FIST_VARIANT_COUNT = 4;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const sign = (v) => v < 0 ? -1 : v > 0 ? 1 : 0;
  const emptyInput = () => ({
    left: false, right: false, up: false, down: false, jump: false,
    normal: false, skill1: false, skill2: false, ultimate: false, dashLeft: false, dashRight: false,
    pressed: { jump: false, normal: false, skill1: false, skill2: false, ultimate: false, dashLeft: false, dashRight: false, down: false }
  });
  function overlap(a, b) {
    return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
  }
  function rectOf(f) {
    return { left: f.x - f.w / 2, right: f.x + f.w / 2, top: f.y - f.h, bottom: f.y };
  }
  function circleRect(cx, cy, r, rect) {
    const nx = clamp(cx, rect.left, rect.right);
    const ny = clamp(cy, rect.top, rect.bottom);
    return (cx - nx) * (cx - nx) + (cy - ny) * (cy - ny) <= r * r;
  }

  class Game {
    constructor(config) {
      this.config = config;
      this.project = config.project;
      this.mode = config.mode || 'duel';
      this.duration = Number(config.duration) || 120;
      this.difficulty = config.difficulty || 'normal';
      this.minionLevel = config.minionLevel || 'none';
      // v15: 觉醒. When on, every fighter whose character has an awakening
      // layer spawns as an awakened copy. 围猎 resolves this to true by
      // default; other modes use the battle-setup switch.
      this.awaken = config.awaken === true;
      // v20: 对战位 / battle slots. Every seat may be on its own team (team 0,
      // free-for-all) or share one of three teams. The map is only read when
      // it exists, so the older modes keep their exact "everyone else is
      // hostile" behaviour.
      this.teamGroups = config.teamGroups && typeof config.teamGroups === 'object'
        ? Object.assign({}, config.teamGroups) : null;
      // Global "hit invincibility" window after a fighter is hit. It is a
      // project setting; 0 disables it, so every projectile / tick can land.
      this.hurtInvuln = clamp(Number((this.project.settings || {}).hurtInvuln) || 0, 0, 2);
      this.arena = D.getArena(this.project, config.arenaId);
      this.arena = Object.assign({}, this.arena, {
        tiles: D.clone(this.arena.tiles),
        spawns: D.clone(this.arena.spawns)
      });
      this.arenaW = this.arena.width * T;
      this.arenaH = this.arena.height * T;
      this.time = 0;
      // Real (wall-clock) seconds accumulated by the simulation loop. The
      // slow-motion close-up lasts one REAL second, while game time below is
      // scaled down; keeping both lets timers and effects stay in sync.
      this.realTime = 0;
      // Battle tempo: normal is 100%, slow mode is 75% of the original speed.
      // A cinematic trigger temporarily drops the world to exactly 40%.
      this.baseTimeScale = config.slowMode ? .75 : 1;
      this.slowMode = !!config.slowMode;
      this.cinematicEnabled = config.slowmo !== false;
      // AI close-ups are opt-in: with several AI fighters blinking and casting
      // on cooldown the screen would stay in slow motion permanently.
      this.aiCinematic = config.aiSlowmo === true;
      this.timeScale = this.baseTimeScale;
      this.cinematicTriggers = [];
      this.cinematicSeq = 0;
      this.countdown = 3.35;
      this.phase = 'countdown';
      this.timeLeft = this.duration;
      this.fighters = [];
      this.minions = [];
      this.projectiles = [];
      this.zones = [];
      this.orbits = [];
      this.barrages = [];
      this.events = [];
      this.changedTiles = new Map();
      this.tempTiles = [];
      this.minionSeq = 0;
      this.minionTimer = 3.2;
      this.wave = 0;
      this.winner = null;
      this.endReason = '';
      this.standings = null;
      this.shake = 0;
      this.p1 = null;
      this.p2 = null;
      this.buildFighters();
      this.emit({ type: 'countdown', value: 3 });
    }

    /* ---------------------------- support ---------------------------- */
    getRelic(id) { return this.project.relics.find((r) => r.id === id); }
    traitMaterial(id) { return this.project.materials.find((m) => m.id === id); }
    isFighting() { return this.phase === 'fighting'; }
    emit(e) { e.at = this.time; this.events.push(e); }
    consumeEvents() { const e = this.events; this.events = []; return e; }
    getFighter(id) { return this.fighters.find((f) => f.id === id) || null; }
    aliveFighters() { return this.fighters.filter((f) => !f.dead); }

    /* ---------------------------- setup ---------------------------- */
    buildFighters() {
      const c = this.config;
      // v20: 对战位 / battle slots. The seat list is already the final board:
      // empty seats were removed by the lobby, every remaining seat carries
      // its character, its own awakening switch, its own AI switch and its
      // team. A human seat is bound to P1 (first human) or P2 (second human);
      // an all-AI board has no human at all and is played as a spectator show.
      if (this.mode === 'custom') {
        const seats = (Array.isArray(c.slots) ? c.slots : []).filter((s) => s && s.charId);
        const points = this.meleeSpawnPoints(seats.length);
        const humans = seats.map((s, i) => (s.human === true ? i : -1)).filter((i) => i >= 0);
        const humanOrder = new Map(humans.map((seatIndex, order) => [seatIndex, order]));
        seats.forEach((seat, i) => {
          const order = humanOrder.has(i) ? humanOrder.get(i) : -1;
          const human = order >= 0;
          const f = this.spawnFighter(seat, {
            team: seat.team || ('solo' + i),
            side: order === 0 ? 'p1' : order === 1 ? 'p2' : 'enemy',
            facing: i % 2 === 0 ? 1 : -1,
            human,
            spawnKey: ['p1', 'p2', 'e2', 'e3', 'p1', 'p2'][i % 6],
            spawnPoint: points[i],
            label: seat.label || ('对战位 ' + (i + 1)),
            id: order === 0 ? 'f_p1' : order === 1 ? 'f_p2' : 'f_s' + i,
            aiDifficulty: seat.aiDifficulty,
            dummy: false
          });
          this.fighters.push(f);
        });
        const byId = new Map(this.fighters.map((f) => [f.id, f]));
        this.p1 = humans.length ? byId.get('f_p1') : (this.fighters[0] || null);
        this.p2 = humans.length > 1 ? byId.get('f_p2') : null;
        this.fighters.forEach((f, i) => { f.index = i; });
        return;
      }
      // v19: 大混战 / free-for-all. Every seat gets its own team tag, so the
      // existing hostility rule (teamA !== teamB) already makes everyone a
      // target for everyone — no special-casing in damage, AI or projectiles.
      if (this.mode === 'melee') {
        const seats = (Array.isArray(c.melee) ? c.melee : []).slice(0, 5);
        const points = this.meleeSpawnPoints(seats.length);
        seats.forEach((seat, i) => {
          const human = i === 0 && seat.human !== false && !seat.ai;
          const f = this.spawnFighter(seat, {
            team: 'ffa' + i,
            side: i === 0 ? 'p1' : 'p2',
            facing: i % 2 === 0 ? 1 : -1,
            human,
            spawnKey: ['p1', 'p2', 'e2', 'e3', 'p1'][i % 5],
            spawnPoint: points[i],
            label: seat.label || (('斗士 ' + (i + 1))),
            id: i === 0 ? 'f_p1' : 'f_' + i,
            aiDifficulty: seat.aiDifficulty
          });
          if (i === 0) this.p1 = f;
          this.fighters.push(f);
        });
        this.fighters.forEach((f, i) => { f.index = i; });
        return;
      }
      // v18: 斗蛐蛐 / AI vs AI hands both sides to the AI. P1 is otherwise the
      // human seat, so this is the only place that owns that decision.
      const p1Human = this.mode !== 'ai' && c.p1.human !== false;
      const p1 = this.spawnFighter(c.p1, {
        team: 'player', side: 'p1', facing: 1, human: p1Human,
        spawnKey: 'p1', label: c.p1.label || '玩家 1', id: 'f_p1',
        aiDifficulty: c.p1.aiDifficulty
      });
      this.p1 = p1;
      this.fighters.push(p1);
      if (this.mode === 'survival') {
        const enemyConfigs = (c.enemies || []).slice(0, 3);
        enemyConfigs.forEach((e, i) => {
          const keys = ['p2', 'e2', 'e3'];
          const f = this.spawnFighter(e, {
            team: 'enemy', side: 'enemy', facing: -1, human: false,
            spawnKey: keys[i % keys.length], label: e.label || ('围猎者 ' + (i + 1)),
            id: 'f_e' + i, aiDifficulty: e.aiDifficulty
          });
          if (i === 0) this.p2 = f;
          this.fighters.push(f);
        });
      } else if (c.p2) {
        const human = !!c.p2.human;
        const f = this.spawnFighter(c.p2, {
          team: 'enemy', side: 'p2', facing: -1, human,
          spawnKey: 'p2', label: c.p2.label || (human ? '玩家 2' : '对手'),
          id: 'f_p2', remote: !!c.p2.remote, dummy: !!c.p2.dummy,
          aiDifficulty: c.p2.aiDifficulty
        });
        this.p2 = f;
        this.fighters.push(f);
      }
      this.fighters.forEach((f, i) => { f.index = i; });
    }

    // 大混战 spreads its seats evenly across the arena floor (in tiles, the
    // same unit the arena's own spawn points use) so five fighters never
    // start in one pile.
    meleeSpawnPoints(count) {
      const spawns = this.arena.spawns || {};
      const groundY = (spawns.p1 && spawns.p1.y) || (this.arena.height - 2);
      const pad = Math.max(2.5, this.arena.width * .09);
      const list = [];
      for (let i = 0; i < count; i++) {
        const t = count <= 1 ? .5 : i / (count - 1);
        list.push({
          x: pad + (this.arena.width - pad * 2) * t,
          // Alternate rows slightly so the bodies and their labels do not
          // overlap on the very first frame.
          y: Math.max(4, groundY - (i % 2 === 1 ? 2.5 : 0))
        });
      }
      return list;
    }

    collectSources(char, relicData) {
      const list = [];
      if (char.passive) list.push({ label: char.passive.name || '被动', trigger: char.passive.trigger || 'always', interval: char.passive.interval || 8, mods: char.passive.mods || [], kind: 'passive' });
      relicData.forEach((r) => {
        list.push({ label: r.name, trigger: r.trigger || 'always', interval: r.interval || 8, mods: r.mods || [], kind: 'relic', relic: r });
      });
      return list;
    }

    spawnFighter(part, meta) {
      const baseChar = this.project.characters.find((c) => c.id === part.charId) || this.project.characters[0];
      // v15: the awakened form is a derived copy. The stored character (and
      // its base numbers) is never modified, so leaving 围猎 restores it.
      // In Hunt only the hunted side — the player — awakens; the hunters stay
      // on their base kits.
      const awakenSideAllowed = this.mode !== 'survival' || meta.team === 'player';
      // v20: a battle seat can carry its own awakening switch. When it does,
      // that switch wins; otherwise the old mode-level awaken flag is used.
      const seatAwaken = part && part.awaken != null ? part.awaken === true : null;
      const awakenOn = (seatAwaken == null ? (this.awaken && awakenSideAllowed) : (seatAwaken && awakenSideAllowed))
        && !meta.dummy && D.characterHasAwaken(baseChar);
      const char = awakenOn ? D.awakenCharacter(baseChar) : baseChar;
      const relicData = (part.relicIds || []).map((id) => this.getRelic(id)).filter(Boolean).slice(0, 3);
      const sources = this.collectSources(char, relicData);
      const always = sources.filter((s) => s.trigger === 'always');
      const acc = {
        maxHpPct: 0, moveSpeedPct: 0, jumpPct: 0, atkSpeedPct: 0, powerPct: 0,
        cdrPct: 0, lifesteal: 0, normalLifesteal: 0, dr: 0, dotEchoPct: 0, ultDotHeal: 0, rangePct: 0, regen: 0, contact: 0, thorns: 0,
        shieldDr: 0, shield: 0, heal: 0, invuln: 0, normalSelfDamage: 0, ultCdrPct: 0,
        // v16: 杀死命运 / 旧相片 support stats.
        hitHeal: 0, hitShield: 0, missingHastePct: 0,
        // v20: 杏子曲奇 / 生命回复效率.
        healBoostPct: 0,
        // v21: 力量 / Strength.
        strength: 0,
        // v22: reusable projectile entries. The engine reads these through
        // shotCount() so a normal / skill never has to know where the extra
        // lanes came from.
        vectorDim: 0, normalShots: 0, skillShots: 0
      };
      always.forEach((src) => (src.mods || []).forEach((m) => {
        const v = Number(m.value) || 0;
        switch (m.id) {
          case 'maxHp': acc.maxHpPct += v; break;
          case 'moveSpeed': acc.moveSpeedPct += v; break;
          case 'jump': acc.jumpPct += v; break;
          case 'atkSpeed': acc.atkSpeedPct += v; break;
          case 'haste': acc.atkSpeedPct += v; break;
          case 'power': acc.powerPct += v; break;
          case 'amp': acc.powerPct += v; break;
          case 'cdr': acc.cdrPct += v; break;
          case 'ultCdr': acc.ultCdrPct += v; break;
          case 'lifesteal': acc.lifesteal += v; break;
          case 'normalLifesteal': acc.normalLifesteal += v; break;
          case 'speedBoost': acc.moveSpeedPct += v; break;
          case 'dr': acc.dr = Math.max(acc.dr, v); break;
          case 'dotEcho': acc.dotEchoPct = Math.max(acc.dotEchoPct, v); break;
          case 'ultDotHeal': acc.ultDotHeal += v; break;
          case 'range': acc.rangePct += v; break;
          case 'regen': acc.regen += v; break;
          case 'contact': acc.contact += v; break;
          case 'thorns': acc.thorns += v; break;
          case 'shieldDr': acc.shieldDr = Math.max(acc.shieldDr, v); break;
          case 'shield': acc.shield += v; break;
          case 'heal': acc.heal += v; break;
          case 'invuln': acc.invuln = Math.max(acc.invuln, v); break;
          case 'normalSelfDamage': acc.normalSelfDamage += v; break;
          case 'hitHeal': acc.hitHeal += v; break;
          case 'hitShield': acc.hitShield += v; break;
          case 'missingHaste': acc.missingHastePct += v; break;
          case 'healBoost': acc.healBoostPct += v; break;
          case 'strength': acc.strength += v; break;
          case 'vectorDim': acc.vectorDim += v; break;
          case 'normalShots': acc.normalShots += v; break;
          case 'skillShots': acc.skillShots += v; break;
          default: break;
        }
      }));
      sources.forEach((src) => {
        if (src.trigger !== 'spawn') return;
        (src.mods || []).forEach((m) => {
          const v = Number(m.value) || 0;
          if (m.id === 'shield') acc.shield += v;
          if (m.id === 'heal') acc.heal += v;
          if (m.id === 'invuln') acc.invuln = Math.max(acc.invuln, v);
        });
      });
      const maxHp = Math.round(char.hp * (1 + acc.maxHpPct / 100));
      // v22 fallback: a project that still stores 袖珍脉冲 as its old special
      // (without the new 矢量维数 entry) keeps the +1 starting dimension.
      const legacyPulse = relicData.some((r) => r && (r.id === 'relic_pocketpulse' || r.special === 'pocketPulse')
        && !(r.mods || []).some((m) => m.id === 'vectorDim'));
      const form = char.form || 'ranger';
      const bodyW = form === 'golem' ? char.size * 1.13 : form === 'filth' ? char.size * 1.08 : char.size;
      const bodyH = form === 'golem' ? char.size * 1.27 : form === 'filth' ? char.size * 1.3 : char.size * 1.35;
      const pos = this.safeSpawn(meta.spawnKey, bodyW, bodyH, meta.facing, meta.spawnPoint);
      const f = {
        id: meta.id,
        charId: char.id,
        char,
        // v15: 觉醒 state is stored on the fighter so the HUD, the aura and
        // the online snapshot can label it without re-deriving the copy.
        awaken: awakenOn,
        baseChar,
        label: part.label || meta.label,
        displayName: meta.label || char.name,
        team: meta.team,
        side: meta.side,
        spawnKey: meta.spawnKey || '',
        isPlayer1: meta.side === 'p1',
        human: !!meta.human,
        remote: !!meta.remote,
        dummy: !!meta.dummy,
        ai: !meta.human && !meta.dummy,
        // v18: 斗蛐蛐 lets each side use its own AI difficulty. An empty
        // value falls back to the match-wide difficulty.
        aiDifficulty: meta.aiDifficulty || '',
        relicData,
        relics: relicData.map((r) => ({ id: r.id, name: r.name, color: r.color, glyph: r.glyph, icon: r.icon || '' })),
        x: pos.x, y: pos.y, startX: pos.x, startY: pos.y,
        w: bodyW, h: bodyH,
        vx: 0, vy: 0,
        facing: meta.facing || 1,
        grounded: false,
        nextJumpAt: 0,
        hp: maxHp, maxHp,
        shield: Math.min(maxHp * 1.5, Math.round(acc.shield)),
        dead: false,
        action: 'idle', actionTime: 0,
        animSeed: Math.random() * 8,
        hurtFlash: 0,
        hitstunUntil: 0,
        stunUntil: 0,
        invulnUntil: 0,
        hurtInvulnUntil: 0,
        hasteUntil: 0, hasteAmount: 0,
        speedUntil: 0, speedAmount: 0,
        slowUntil: 0, slowAmount: 0,
        slowAtkUntil: 0, slowAtkAmount: 0,
        drUntil: 0, drTimedAmount: 0,
        dotStacks: [], dotUntil: 0, dotDps: 0, dotNext: 0, dotSourceId: null,
        dotVulnUntil: 0, dotVulnPct: 0,
        ultUntil: 0, cdrBoostUntil: 0,
        // 新叶忍者: 御剑加速 auxiliary state. The speed buff itself lives in
        // speedUntil/speedAmount; this field only drives the louder aura, the
        // afterimage trail and the HUD chip.
        newleafBoostUntil: 0,
        nextLeafTrailAt: 0,
        contactTicks: {},
        afterimages: [],
        cooldowns: { normal: 0, skill1: 0, skill2: 0, ultimate: 0, dash: 0 },
        // Left, right and down blink each keep their own timer. cooldowns.dash
        // is only a legacy summary (the longest remaining direction).
        dashCds: { left: 0, right: 0, down: 0 },
        // Doomsday Ronin state: five-hit normal flurry, blink-storm ultimate,
        // and the mirrored decoy created by 八爪鱼干.
        roninFlurry: null,
        roninUlt: null,
        phantom: null,
        // 矢量之王: the passive dimension count, the ultimate's homing window,
        // and the short shield/speed surge from 矢量加护. v22 reads the count
        // from the 矢量维数 词条 (passive + pocket pulse) instead of hard-coding
        // the relic; a legacy project without the entry still starts at 1.
        vectorDim: (char.id === 'char_vector' || (char.mechanics && char.mechanics.vector))
          ? Math.max(1, Math.round(acc.vectorDim) + (legacyPulse ? 1 : 0))
          : Math.max(0, Math.round(acc.vectorDim) + (legacyPulse ? 1 : 0)),
        vectorUltUntil: 0,
        vectorSurgeUntil: 0,
        // 拳击手: 潜能爆发 / 无终连打 windows. The attack-speed and move-speed
        // numbers themselves live in hasteUntil / speedUntil; these fields only
        // carry the duration, the heal-over-time pool and the render state.
        boxerBurstUntil: 0,
        boxerUltUntil: 0,
        boxerUltHealPool: 0,
        boxerGuardFxAt: 0,
        // 波澜: 能量值 pool (0..max), the armed 水花刀 counter and the steam
        // visual timestamp. The pool is a match-long resource; it is shown
        // under the cooldown row and spent by 波塞冬之潮.
        bolanEnergy: 0,
        bolanQi: null,
        bolanSteamFxAt: 0,
        // 大混战 placement: filled in on death (and for the survivors when the
        // match ends) so the result card can print a standing.
        place: 0,
        stats: { damageDealt: 0, damageTaken: 0, healing: 0, kills: 0, casts: 0, shieldGiven: 0, hits: 0, maxHit: 0, damageBySlot: {} },
        static: {
          speed: char.speed * (1 + acc.moveSpeedPct / 100),
          jumpHeight: char.jumpHeight * (1 + acc.jumpPct / 100),
          atkSpeedPct: acc.atkSpeedPct,
          powerPct: acc.powerPct,
          cdrPct: clamp(acc.cdrPct, 0, 75),
          ultCdrPct: clamp(acc.ultCdrPct, 0, 90),
          lifesteal: acc.lifesteal,
          normalLifesteal: acc.normalLifesteal,
          dr: acc.dr,
          dotEchoPct: acc.dotEchoPct,
          ultDotHeal: acc.ultDotHeal,
          rangePct: acc.rangePct,
          regen: acc.regen,
          contact: acc.contact,
          thorns: acc.thorns,
          shieldDr: acc.shieldDr,
          normalSelfDamage: acc.normalSelfDamage,
          hitHeal: acc.hitHeal,
          hitShield: acc.hitShield,
          missingHastePct: acc.missingHastePct,
          healBoostPct: acc.healBoostPct,
          normalShots: Math.max(0, Math.round(acc.normalShots)),
          skillShots: Math.max(0, Math.round(acc.skillShots))
        },
        // v21: a match-long stack. Every point is +1 to this fighter's direct
        // damage; it is written by 福音's 祈祷 and by any strength trait.
        strength: Math.max(0, Math.round(acc.strength)),
        sources,
        input: emptyInput(),
        aiThink: .35 + Math.random() * .45,
        aiState: null,
        supportMat: null,
        hitWall: false,
        nextHazardAt: 0,
        lastLandY: pos.y
      };
      f.pendingInvuln = acc.invuln;
      f.pendingHeal = acc.heal;
      f.periodic = sources.filter((s) => s.trigger === 'periodic').map((s) => ({ src: s, next: this.time + (s.interval || 8) }));
      // v20: cache the 能量值 cap on the fighter so the body aura, HUD and AI
      // all read the same 25 / 50 value without re-deriving 镜海.
      if (this.isBolan(f) || (char.mechanics && char.mechanics.bolan)) f.bolanMax = this.bolanMax(f);
      return f;
    }

    safeSpawn(key, w, h, facing, point) {
      const arena = this.arena;
      const spawn = (point && Number.isFinite(point.x) ? point : null)
        || arena.spawns[key] || arena.spawns.p1 || { x: arena.width / 2, y: arena.height - 2 };
      let x = clamp(spawn.x * T, w / 2 + 6, this.arenaW - w / 2 - 6);
      let y = clamp(spawn.y * T, h + 4, this.arenaH - 4);
      let tries = 0;
      while (tries < 12 && this.fighters.some((f) => !f.dead && Math.abs(f.x - x) < (w + f.w) * .52 && Math.abs(f.y - y) < (h + f.h) * .5)) {
        x += (facing || 1) * (w * .7 + 10);
        x = clamp(x, w / 2 + 6, this.arenaW - w / 2 - 6);
        tries++;
      }
      let guard = 0;
      while (guard < 24 && this.collidesRect(x - w / 2, y - h, w, h)) { y -= 8; guard++; }
      if (y < h) y = this.arenaH - 4;
      return { x, y };
    }

    collidesRect(left, top, w, h) {
      const x0 = Math.floor(left / T), x1 = Math.floor((left + w - .01) / T);
      const y0 = Math.floor(top / T), y1 = Math.floor((top + h - .01) / T);
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const id = this.tileAt(x, y);
          if (!id) continue;
          const m = this.traitMaterial(id);
          if (m && m.solid && !m.oneWay) return true;
        }
      }
      return false;
    }
    tileAt(x, y) {
      if (x < 0 || x >= this.arena.width || y < 0 || y >= this.arena.height) return null;
      return this.arena.tiles[y][x];
    }
    setTile(x, y, id) {
      if (x < 0 || x >= this.arena.width || y < 0 || y >= this.arena.height) return false;
      if (this.arena.tiles[y][x] === id) return false;
      this.arena.tiles[y][x] = id;
      this.changedTiles.set(x + ',' + y, { x, y, id });
      return true;
    }
    materialAtPoint(wx, wy) {
      const x = Math.floor(wx / T), y = Math.floor(wy / T);
      const id = this.tileAt(x, y);
      return id ? this.traitMaterial(id) : null;
    }
    solidAt(wx, wy) {
      const m = this.materialAtPoint(wx, wy);
      return !!(m && m.solid);
    }

    /* ---------------------------- update loop ---------------------------- */
    update(dt) {
      if (this.phase === 'over') return;
      dt = Math.min(dt || 1 / 60, 1 / 30);
      this.realTime += dt;
      this.refreshCinematic();
      // Everything that measures time inside the match (movement, cooldowns,
      // DoT ticks, the match clock, AI decisions) runs on scaled time. The
      // slow-motion trigger therefore slows the world without desyncing it.
      const sdt = dt * this.timeScale;
      this.time += sdt;
      if (this.phase === 'countdown') {
        this.countdown -= sdt;
        if (this.countdown <= 0) this.startFight();
        return;
      }
      if (this.phase !== 'fighting') return;
      this.timeLeft = Math.max(0, this.timeLeft - sdt);
      this.updateTempTiles();
      this.updateProjectiles(sdt);
      this.updateProjectileClashes(sdt);
      this.updateOrbits(sdt);
      this.updateBarrages(sdt);
      this.updateZones(sdt);
      this.updateMinions(sdt);
      this.fighters.forEach((f) => this.updateFighter(f, sdt));
      this.updatePeriodics(sdt);
      this.spawnMinionLogic(sdt);
      this.checkOutOfBounds();
      this.checkDeaths();
      this.checkTimer();
    }

    /* ------------------------ cinematic / time scale ------------------------ */
    hasActiveCinematic() {
      return this.cinematicTriggers.length > 0;
    }

    // Expire triggers on the real-time clock. Time scale is recomputed every
    // tick, so a refresh extends the window without ever stacking the slow
    // factor (multiple simultaneous triggers stay at 40%, never 20%).
    refreshCinematic() {
      if (this.cinematicTriggers.length) {
        this.cinematicTriggers = this.cinematicTriggers.filter((t) => t.until > this.realTime);
      }
      const active = this.cinematicEnabled && this.phase === 'fighting' && this.cinematicTriggers.length > 0;
      this.timeScale = active ? CINEMATIC_TIME_SCALE : this.baseTimeScale;
    }

    cinematicState() {
      const triggers = this.cinematicTriggers.map((t) => ({
        id: t.id, fighterId: t.fighterId, fighterName: t.fighterName,
        kind: t.kind, slot: t.slot, label: t.label, color: t.color,
        started: t.started, until: t.until,
        remaining: Math.max(0, t.until - this.realTime),
        progress: Math.max(0, Math.min(1, 1 - (t.until - this.realTime)))
      }));
      return {
        active: this.cinematicEnabled && this.phase === 'fighting' && triggers.length > 0,
        enabled: this.cinematicEnabled,
        slowMode: this.slowMode,
        timeScale: this.timeScale,
        baseTimeScale: this.baseTimeScale,
        triggers
      };
    }

    // One close-up entry per fighter. Triggering again inside the window
    // refreshes that entry's one second instead of adding another, and a
    // higher-priority action (skill > blink > passive > normal) keeps its
    // label when a follow-up passive fires in the same frame.
    triggerCinematic(f, kind, opts) {
      opts = opts || {};
      if (!this.cinematicEnabled || this.phase !== 'fighting' || !f || f.dead) return false;
      if (!f.human && !this.aiCinematic) return false;
      const char = f.char || {};
      if (kind === 'skill') {
        const skill = opts.slot && char.skills ? char.skills[opts.slot] : null;
        if (skill && skill.slowmo === false) return false;
      } else if (kind === 'passive') {
        if (char.passive && char.passive.slowmo === false) return false;
      } else if (kind === 'normal') {
        // Normal attacks are opt-in; see makeNormal in data.js.
        if (!(char.normal && char.normal.slowmo === true)) return false;
      }
      const priority = { skill: 3, blink: 2, passive: 1, normal: 0 };
      const label = opts.label || (kind === 'passive' ? (char.passive && char.passive.name) : '') || '慢镜头';
      const color = opts.color || char.accent || '#d8ff5f';
      let entry = this.cinematicTriggers.find((t) => t.fighterId === f.id);
      if (entry) {
        // Refresh only; never extend beyond one second from the newest trigger.
        entry.until = this.realTime + 1;
        const sameAction = entry.kind === kind && entry.slot === (opts.slot || null) && entry.label === label;
        if (sameAction) {
          // A repeated passive hit / skill does keep the window alive, but it
          // must not spawn another full burst and sound every time.
          this.timeScale = CINEMATIC_TIME_SCALE;
          return true;
        }
        if ((priority[kind] || 0) >= (priority[entry.kind] || 0)) {
          entry.kind = kind;
          entry.slot = opts.slot || null;
          entry.label = label;
          entry.color = color;
          entry.started = this.realTime;
        } else {
          // A follow-up passive/attack refreshed the window but must not
          // replace the skill close-up or spam a second burst of effects.
          this.timeScale = CINEMATIC_TIME_SCALE;
          return true;
        }
      } else {
        entry = {
          id: 'cine_' + (++this.cinematicSeq),
          fighterId: f.id,
          fighterName: char.name || f.displayName || f.label || '',
          kind, slot: opts.slot || null, label, color,
          started: this.realTime, until: this.realTime + 1
        };
        this.cinematicTriggers.push(entry);
        if (this.cinematicTriggers.length > 4) this.cinematicTriggers.shift();
      }
      // Apply immediately for the next render; refreshCinematic() recomputes
      // from the real-time list on the next simulation tick.
      this.timeScale = CINEMATIC_TIME_SCALE;
      this.emit({
        type: 'cinematic', fighterId: f.id, kind, slot: entry.slot, label: entry.label,
        color: entry.color, x: f.x, y: f.y - f.h * .55, duration: 1, timeScale: CINEMATIC_TIME_SCALE
      });
      return true;
    }

    startFight() {
      this.phase = 'fighting';
      this.countdown = 0;
      this.cinematicTriggers = [];
      this.timeScale = this.baseTimeScale;
      this.fighters.forEach((f) => {
        if (f.dead) return;
        f.invulnUntil = Math.max(f.invulnUntil, this.time + .65 + (f.pendingInvuln || 0));
        if (f.pendingHeal > 0) {
          this.heal(f, f.pendingHeal, 'spawn', true);
          f.pendingHeal = 0;
        }
        f.periodic.forEach((p) => { p.next = this.time + (p.src.interval || 8); });
      });
      this.emit({ type: 'fight' });
    }

    updateFighter(f, dt) {
      if (f.dead) return;
      if (f.dummy) {
        f.vx = 0; f.vy = 0;
        f.x = f.startX; f.y = f.startY;
        f.grounded = true;
        f.action = 'idle';
        f.hurtFlash = Math.max(0, f.hurtFlash - dt * 5);
        // The training dummy never moves or dies, but lingering damage must
        // still tick on it, otherwise DoT passives look broken in testing.
        this.updateDot(f, dt);
        return;
      }
      f.actionTime += dt;
      if (f.hitstunUntil < this.time && f.action === 'hurt') f.action = f.grounded ? 'idle' : 'fall';
      if (f.hurtFlash > 0) f.hurtFlash = Math.max(0, f.hurtFlash - dt * 5);
      const cooldownRate = f.cdrBoostUntil > this.time ? 2 : 1;
      for (const k in f.cooldowns) f.cooldowns[k] = Math.max(0, f.cooldowns[k] - dt * cooldownRate);
      if (!f.dashCds) f.dashCds = { left: 0, right: 0, down: 0 };
      for (const k in f.dashCds) f.dashCds[k] = Math.max(0, f.dashCds[k] - dt * cooldownRate);
      // Legacy summary only; each blink direction is gated by dashCds.
      f.cooldowns.dash = Math.max(f.dashCds.left, f.dashCds.right, f.dashCds.down);
      if (f.ai) this.updateAI(f, dt);
      const stunned = f.stunUntil > this.time || f.hitstunUntil > this.time;
      const canAct = !stunned;
      // Resolve the intended facing before any action runs. Without this, a
      // left tap + attack on the same frame used last frame's facing and the
      // slash fired the wrong way. AI facing is owned by updateAI so it can
      // keep aiming at its target while backpedalling.
      const heldDir = canAct ? ((f.input.left ? -1 : 0) + (f.input.right ? 1 : 0)) : 0;
      if (heldDir && !f.ai) f.facing = heldDir;
      if (canAct) {
        if (f.input.pressed.jump) this.tryJump(f);
        if (f.input.pressed.dashLeft) this.tryDash(f, -1);
        if (f.input.pressed.dashRight) this.tryDash(f, 1);
        if (f.input.pressed.down) this.tryDashDown(f);
        if (f.input.pressed.skill1) this.tryCast(f, 'skill1');
        if (f.input.pressed.skill2) this.tryCast(f, 'skill2');
        if (f.input.pressed.ultimate) this.tryCast(f, 'ultimate');
        if (f.char.normal.enabled && (f.input.normal || f.input.pressed.normal)) this.tryNormal(f);
      }
      this.moveFighter(f, dt, heldDir);
      // 御剑加速 leaves a much denser trail so the buff reads at a glance.
      if (f.newleafBoostUntil > this.time && Math.abs(f.vx) > 30 && this.time >= (f.nextLeafTrailAt || 0)) {
        f.afterimages.push({ x: f.x, at: this.time });
        f.nextLeafTrailAt = this.time + .055;
      }
      // Keep unlimited multi-jumps inside the vertical playfield.
      if (f.y - f.h < 0) {
        f.y = f.h;
        if (f.vy < 0) f.vy = 0;
        f.grounded = false;
      }
      this.applyTerrain(f, dt);
      this.updateDot(f, dt);
      if (f.static.regen > 0) this.heal(f, f.static.regen * dt, 'regen', true);
      this.updateContact(f);
      this.updateRoninAbilities(f, dt, canAct);
      this.updateBoxerAbilities(f, dt);
      if (f.afterimages.length) f.afterimages = f.afterimages.filter((a) => this.time - a.at < .26);
      for (const k in f.input.pressed) f.input.pressed[k] = false;
      if (!f.grounded && ['idle', 'run'].includes(f.action) && f.hitstunUntil < this.time) f.action = f.vy < 0 ? 'jump' : 'fall';
      if (f.grounded && ['idle', 'run', 'jump', 'fall'].includes(f.action) && f.hitstunUntil < this.time) f.action = Math.abs(f.vx) > 20 ? 'run' : 'idle';
      if (f.stunUntil > this.time && f.action !== 'hurt') f.action = 'hurt';
    }

    /* ---------------------------- movement ---------------------------- */
    moveFighter(f, dt, dir) {
      f.hitWall = false;
      const support = this.getSupportMat(f);
      const onIce = support && support.effect === 'ice';
      const slow = support && support.effect === 'slow' ? (1 - (Number(support.effectValue) || 0) / 100) : 1;
      const slowStatus = f.slowUntil > this.time ? (1 - f.slowAmount / 100) : 1;
      const speedStatus = f.speedUntil > this.time ? Math.max(1, 1 + f.speedAmount / 100) : 1;
      const maxSpeed = Math.max(30, f.static.speed * speedStatus * Math.max(.25, slow) * Math.max(.25, slowStatus));
      const accel = (onIce ? 560 : 2500) * (f.grounded ? 1 : .8);
      if (dir !== 0) {
        // Human facing is resolved before actions run. AI keeps facing its
        // target even while moving backwards, so it never turns its back
        // mid-attack.
        if (!f.ai) f.facing = dir;
        f.vx += dir * accel * dt;
        if (Math.abs(f.vx) > maxSpeed) f.vx = sign(f.vx) * maxSpeed;
      } else {
        const friction = onIce ? 230 : (f.grounded ? 2100 : 420);
        const dec = friction * dt;
        if (Math.abs(f.vx) <= dec) f.vx = 0;
        else f.vx -= sign(f.vx) * dec;
      }
      if (support && support.effect === 'conveyor') {
        const p = Number(support.effectDir) === -1 ? -1 : 1;
        f.x += p * (Number(support.effectValue) || 0) * dt;
        this.resolveHorizontal(f, true);
      }
      f.vy += GRAVITY * dt;
      f.vy = Math.min(f.vy, 1450);
      const prevY = f.y;
      f.x += f.vx * dt;
      this.resolveHorizontal(f);
      f.y += f.vy * dt;
      this.resolveVertical(f, prevY);
      if (support && support.effect === 'launch' && f.grounded) f.vy -= (Number(support.effectValue) || 0) * dt * .55;
      const minX = f.w / 2;
      const maxX = this.arenaW - f.w / 2;
      if (f.x < minX) { f.x = minX; if (f.vx < 0) f.vx = 0; }
      if (f.x > maxX) { f.x = maxX; if (f.vx > 0) f.vx = 0; }
      f.supportMat = this.getSupportMat(f);
      if (f.action === 'attack' && f.actionTime > .24) f.action = f.grounded ? 'idle' : 'fall';
      if (f.action === 'cast' && f.actionTime > .34) f.action = f.grounded ? 'idle' : 'fall';
      if (f.action === 'dash' && f.actionTime > .28) f.action = f.grounded ? 'idle' : 'fall';
    }

    tileRangeForBody(f) {
      return {
        x0: Math.floor((f.x - f.w / 2 - 2) / T), x1: Math.floor((f.x + f.w / 2 + 2) / T),
        y0: Math.floor((f.y - f.h - 2) / T), y1: Math.floor((f.y + 2) / T)
      };
    }
    resolveHorizontal(f, silent) {
      const r = this.tileRangeForBody(f);
      for (let y = r.y0; y <= r.y1; y++) {
        for (let x = r.x0; x <= r.x1; x++) {
          const id = this.tileAt(x, y);
          if (!id) continue;
          const m = this.traitMaterial(id);
          if (!m || !m.solid || m.oneWay) continue;
          const left = x * T, right = left + T, top = y * T, bottom = top + T;
          const body = rectOf(f);
          if (!(body.left < right && body.right > left && body.top < bottom && body.bottom > top)) continue;
          if (f.vx > 0) {
            f.x = left - f.w / 2 - .01;
            f.vx = 0;
            if (!silent) f.hitWall = true;
          } else if (f.vx < 0) {
            f.x = right + f.w / 2 + .01;
            f.vx = 0;
            if (!silent) f.hitWall = true;
          }
        }
      }
    }
    resolveVertical(f, prevY) {
      const prevTop = prevY - f.h, prevBottom = prevY;
      const r = this.tileRangeForBody(f);
      let landed = false, landedTile = null;
      const ceilTops = [];
      for (let y = r.y0; y <= r.y1; y++) {
        for (let x = r.x0; x <= r.x1; x++) {
          const id = this.tileAt(x, y);
          if (!id) continue;
          const m = this.traitMaterial(id);
          if (!m || !m.solid) continue;
          const left = x * T, right = left + T, top = y * T, bottom = top + T;
          if (!(f.x - f.w / 2 < right && f.x + f.w / 2 > left)) continue;
          const bodyTop = f.y - f.h, bodyBottom = f.y;
          if (m.oneWay) {
            if (f.vy <= 0) continue;
            if (prevBottom > top + 8) continue;
            if (bodyBottom >= top && bodyTop < top) {
              f.y = top;
              f.vy = 0;
              landed = true;
              landedTile = { x, y, m };
            }
            continue;
          }
          if (bodyTop < bottom && bodyBottom > top) {
            if (f.vy > 0 && prevBottom <= top + Math.max(6, Math.abs(f.vy) * .02)) {
              f.y = top;
              f.vy = 0;
              landed = true;
              landedTile = { x, y, m };
            } else if (f.vy < 0 && prevTop >= bottom - 6) {
              ceilTops.push(bottom);
            }
          }
        }
      }
      if (ceilTops.length) {
        f.y = Math.max(...ceilTops) + f.h;
        f.vy = 0;
      }
      if (landed) {
        f.grounded = true;
        f.supportMat = landedTile.m;
        if (landedTile.m.effect === 'bounce') {
          f.vy = -Math.max(180, Number(landedTile.m.effectValue) || 680);
          f.grounded = false;
          this.emit({ type: 'bounce', x: f.x, y: f.y, color: landedTile.m.topColor });
        }
        f.lastLandY = f.y;
      } else {
        const support = this.getSupportMat(f);
        if (support && f.vy >= 0) f.grounded = true;
        else if (f.vy > 0) f.grounded = false;
      }
      if (f.vy < 0) f.grounded = false;
    }

    getSupportMat(f) {
      const ys = Math.floor((f.y + 2) / T);
      const x0 = Math.floor((f.x - f.w * .32) / T), x1 = Math.floor((f.x + f.w * .32) / T);
      for (let x = x0; x <= x1; x++) {
        const id = this.tileAt(x, ys);
        if (!id) continue;
        const m = this.traitMaterial(id);
        if (!m || !m.solid) continue;
        if (Math.abs(ys * T - f.y) < 6) return m;
      }
      return null;
    }

    /* ---------------------------- jumping / dash ---------------------------- */
    tryJump(f) {
      if (this.time < f.nextJumpAt) return;
      const jumpH = f.static.jumpHeight;
      if (f.grounded) {
        f.vy = -Math.sqrt(2 * GRAVITY * jumpH);
        f.grounded = false;
        f.nextJumpAt = this.time + (f.char.jumpInterval || 140) / 1000;
        f.action = 'jump'; f.actionTime = 0;
        f.afterimages.push({ x: f.x, at: this.time });
        this.emit({ type: 'jump', x: f.x, y: f.y, color: f.char.accent });
      } else {
        // No cap on air jumps: the jump interval remains the only limiter.
        f.vy = -Math.sqrt(2 * GRAVITY * jumpH) * .94;
        f.nextJumpAt = this.time + Math.max(80, f.char.jumpInterval || 140) / 1000;
        f.action = 'jump'; f.actionTime = 0;
        f.afterimages.push({ x: f.x, at: this.time });
        this.emit({ type: 'doubleJump', x: f.x, y: f.y, color: f.char.accent });
      }
    }

    tryDash(f, dir) {
      const dash = f.char.dash || {};
      const side = dir < 0 ? 'left' : 'right';
      if (!f.dashCds) f.dashCds = { left: 0, right: 0, down: 0 };
      if (!dash.enabled || f.dashCds[side] > 0) return false;
      // Q / E are absolute directions, but the character turns to face the
      // way it is actually going so the blink image and the body agree.
      const blinkDir = dir < 0 ? -1 : 1;
      this.blink(f, blinkDir * (Number(dash.distance) || 110));
      f.facing = blinkDir;
      f.dashCds[side] = this.blinkCooldown(f);
      f.cooldowns.dash = Math.max(f.dashCds.left, f.dashCds.right, f.dashCds.down);
      if (dash.iframes > 0) f.invulnUntil = Math.max(f.invulnUntil, this.time + Number(dash.iframes));
      f.action = 'dash'; f.actionTime = 0;
      for (let i = 1; i <= 5; i++) f.afterimages.push({ x: f.x - blinkDir * i * (f.char.dash.distance / 6), at: this.time - i * .012 });
      this.emit({ type: 'dash', x: f.x, y: f.y, dir: blinkDir, color: f.char.accent, iframes: !!dash.iframes, fighterId: f.id, side });
      this.triggerCinematic(f, 'blink', {
        slot: side === 'left' ? 'dashLeft' : 'dashRight',
        label: side === 'left' ? '左瞬闪' : '右瞬闪',
        color: f.char.accent
      });
      this.triggerPassives(f, 'onCast', { slot: 'dash' });
      return true;
    }

    blinkCooldown(f) {
      const dash = f.char.dash || {};
      return Math.max(.25, (Number(dash.cooldown) || 2.8) * (1 - f.static.cdrPct / 100));
    }

    blink(f, dist) {
      let remaining = Math.abs(dist);
      const stepDir = sign(dist);
      while (remaining > 0) {
        const move = Math.min(4, remaining) * stepDir;
        const oldX = f.x;
        f.x += move;
        if (this.bodyCollidesSolid(f)) { f.x = oldX; break; }
        remaining -= Math.abs(move);
      }
      f.x = clamp(f.x, f.w / 2 + 1, this.arenaW - f.w / 2 - 1);
    }

    // Down is the third blink direction: Q left, E right, S down. Each
    // direction owns its timer, so using one does not lock the other two.
    tryDashDown(f) {
      const dash = f.char.dash || {};
      if (!f.dashCds) f.dashCds = { left: 0, right: 0, down: 0 };
      if (!dash.enabled || f.dashCds.down > 0) return false;
      const moved = this.blinkDown(f, Number(dash.distance) || 110);
      // Standing on solid floor: the blink has nowhere to go, so do not spend
      // this direction's cooldown on it.
      if (moved < 4) return false;
      f.grounded = false;
      f.vy = 0;
      f.dashCds.down = this.blinkCooldown(f);
      f.cooldowns.dash = Math.max(f.dashCds.left, f.dashCds.right, f.dashCds.down);
      if (dash.iframes > 0) f.invulnUntil = Math.max(f.invulnUntil, this.time + Number(dash.iframes));
      f.action = 'dash'; f.actionTime = 0;
      this.emit({ type: 'dash', x: f.x, y: f.y, dir: 0, color: f.char.accent, iframes: !!dash.iframes, fighterId: f.id, down: true, side: 'down' });
      this.triggerCinematic(f, 'blink', { slot: 'down', label: '下瞬闪', color: f.char.accent });
      this.triggerPassives(f, 'onCast', { slot: 'dash' });
      return true;
    }

    blinkDown(f, dist) {
      let remaining = Math.max(0, Math.abs(dist));
      let moved = 0;
      while (remaining > 0) {
        const step = Math.min(4, remaining);
        const oldY = f.y;
        f.y += step;
        if (this.bodyCollidesSolid(f) || f.y > this.arenaH - 2) { f.y = oldY; break; }
        remaining -= step;
        moved += step;
      }
      return moved;
    }
    bodyCollidesSolid(body) {
      return this.collidesRect(body.x - body.w / 2, body.y - body.h + 1, body.w, body.h - 2);
    }

    /* ---------------------------- actions ---------------------------- */
    // v18: 拳影 has four hand-drawn silhouettes (直拳 / 刺拳 / 勾拳 / 上勾拳)
    // and every normal attack takes the next one, so a six-per-second rush
    // cycles 0,1,2,3,0,1… The counter lives on the fighter: the Ronin's five-
    // hit flurry and any other replay keep advancing the same cycle, and the
    // four fan lanes of one punch share one variant (a single punch, one hand).
    cycleFistVariant(f) {
      if (!f) return 0;
      const n = Math.max(0, Math.round(Number(f.fistCycle) || 0));
      f.fistCycle = (n + 1) % FIST_VARIANT_COUNT;
      return n % FIST_VARIANT_COUNT;
    }

    tryNormal(f, opts) {
      opts = opts || {};
      const force = !!opts.force;
      if (!f.char.normal.enabled) return false;
      if (!force && f.cooldowns.normal > 0) return false;
      const n = f.char.normal;
      // 已损攻速 / 杀死命运: the normal attack gets faster as health falls.
      // 100% missing health means the full configured bonus (100% by default).
      const missingRatio = clamp(1 - (Number(f.hp) || 0) / Math.max(1, Number(f.maxHp) || 1), 0, 1);
      const missingHaste = (Number(f.static.missingHastePct) || 0) * missingRatio;
      const effHaste = f.static.atkSpeedPct + missingHaste
        + (f.hasteUntil > this.time ? f.hasteAmount : 0)
        - (f.slowAtkUntil > this.time ? f.slowAtkAmount : 0);
      const aps = Math.max(.15, (Number(n.attackSpeed) || 1) * Math.max(.2, 1 + effHaste / 100));
      // A forced attack is the Ronin's five-hit flurry: it replays the normal
      // attack without touching the normal-attack cooldown.
      if (!force) f.cooldowns.normal = 1 / aps;
      f.action = 'attack'; f.actionTime = 0;
      this.triggerCinematic(f, 'normal', { slot: 'normal', label: n.name || '普通攻击', color: f.char.accent });
      // 锈蚀活塞 / any passive with 普攻自伤: every real normal attack costs
      // health. The flurry also replays real normal attacks, so it pays each
      // time; the self-damage ignores invincibility but is reduced by DR.
      if (f.static.normalSelfDamage > 0) {
        this.damageSelf(f, f.static.normalSelfDamage, { source: 'normal', slot: 'normal' });
      }
      // Self-buffs on the normal attack work in addition to the on-hit mods.
      this.applyCastMods(f, n.mods || [], { slot: 'normal', shape: null, shapeRange: 0, power: Number(n.damage) || 0 });
      const dmg = (Number(n.damage) || 0) * (1 + f.static.powerPct / 100);
      // v21: 福音's meteor normal. 无能上帝 also prays on every normal attack.
      if (this.isGospel(f)) {
        if (f.char.awakened) this.gospelPray(f);
        this.gospelNormal(f, n, dmg);
        return true;
      }
      const ronin = this.isRonin(f);
      const boxer = this.isBoxer(f);
      if (ronin) {
        // 向死而生: every normal attack grants 0.5 s of invincibility.
        f.invulnUntil = Math.max(f.invulnUntil, this.time + .5);
        // A flurry replays this five times in one second. Keep the state, but
        // mark the event quiet so the screen is not buried in "无敌" labels.
        this.emit({ type: 'status', status: 'invuln', x: f.x, y: f.y - f.h, color: '#ffd9a1', fighterId: f.id, label: '向死而生', value: .5, quiet: true });
      }
      if (n.style === 'projectile') {
        const shotColor = boxer && !f.char.awakened ? f.char.color : f.char.accent;
        // v18: take the next 拳影 silhouette. Non-Boxer fist projectiles keep
        // the original 直拳 artwork (variant 0).
        const fistVariant = boxer ? this.cycleFistVariant(f) : 0;
        const shotData = {
          x: f.x + f.facing * (f.w * .35),
          y: f.y - f.h * .58,
          damage: dmg,
          range: Math.max(60, Number(n.range) || 380),
          mods: n.mods || [],
          color: shotColor,
          speed: n.projectileSpeed,
          size: n.projectileSize,
          shape: n.projectileShape,
          fistVariant,
          label: 'normal', skillKey: 'normal', type: null, amp: 0, normal: true,
          // 拳影 hits many times per second; chip keeps it from locking the
          // target in permanent hitstun. Damage still lands normally.
          chip: boxer,
          // 极限人 / 无终连打 enlarge the drawn fist without changing the
          // hitbox radius or the damage.
          visualScale: boxer ? (f.char.awakened ? 1.3 : 1) * (f.boxerUltUntil > this.time ? 1.55 : 1) : 1,
          // 拳影 is deliberately semi-transparent, and disappears after the
          // normal's range (150 px for the Boxer). Editing the range therefore
          // also edits how far the fist shadow travels.
          visualAlpha: boxer ? .58 : 1,
          maxDistance: boxer ? Math.max(0, (Number(n.range) || 0) * (1 + f.static.rangePct / 100)) : 0,
          knockback: Number(n.knockback) || 0,
          destroysProjectiles: !!n.projectileBreaks,
          destructible: n.projectileBreakable !== false
        };
        // v22: one shared lane count. For the Vector King the 矢量维数 词条
        // sets it; every other normal uses its own projectileCount plus any
        // 普攻弹道 entry from passives / relics.
        const normalLanes = this.shotCount(f, 'normal', n.projectileCount || 1, n.mods);
        if (this.isVectorKing(f)) {
          // 矢量维数: one ray per dimension, fired as parallel lanes so every
          // ray can connect with a standing target. Each ray settles damage
          // independently; the count itself is what doubles / triples DPS.
          this.spawnVectorVolley(f, shotData, normalLanes);
        } else {
          this.spawnProjectileFan(f, shotData, normalLanes);
        }
        this.emit({ type: 'normalShot', x: f.x, y: f.y, facing: f.facing, color: shotColor, fighterId: f.id, shape: n.projectileShape, fistVariant });
        // 拳击手 keeps his short forward step while throwing the fist shadow.
        if (boxer) this.boxerStepIn(f, 10);
      } else {
        const reach = (Number(n.range) || 58) * (1 + f.static.rangePct / 100);
        // 波澜's 剑影 is a long, tall crescent of water that also clears shots.
        // The Boxer's punch is a close, body-height hit; it cannot clear
        // projectiles, so it has no destroyProjectilesInRect call.
        const bolan = this.isBolan(f);
        const rect = ronin ? this.roninNormalRect(f, reach)
          : boxer ? this.boxerNormalRect(f, reach)
            : bolan ? this.frontRect(f, reach, f.h * .34)
              : this.frontRect(f, reach, 12);
        // 所有攻击都能摧毁飞行物: a Ronin slash clears enemy shots in its arc,
        // and so does 波澜's blade (普攻可以击落飞行物).
        if (ronin || bolan) this.destroyProjectilesInRect(f, rect);
        // 极限人: the awakened normal attack draws bigger fists. 无终连打
        // enlarges them again for its ten-second window. Damage is unchanged.
        const punchScale = boxer ? (f.char.awakened ? 1.3 : 1) * (f.boxerUltUntil > this.time ? 1.55 : 1) : 1;
        // v18: a melee punch burst also cycles fists, and the four overlapping
        // fists inside one swing use four different silhouettes.
        const fistVariant = boxer ? this.cycleFistVariant(f) : 0;
        this.emit({
          type: 'swing', x: f.x, y: f.y - f.h * .5, facing: f.facing, range: reach,
          // 拳击手's fists match his gloves: red leather before awakening,
          // champion gold after.
          color: boxer && !f.char.awakened ? f.char.color : f.char.accent,
          fighterId: f.id, normal: true, ronin, boxer, bolan, fistVariant,
          height: ronin ? f.h * 2.15 : boxer ? f.h * 1.02 : bolan ? f.h * 1.5 : f.h * 1.15,
          scale: punchScale, seed: Math.random() * 1000
        });
        const targets = this.hostilesInRect(f, rect);
        targets.forEach((t) => {
          const dealt = this.hitFighter(f, t, dmg, boxer
            ? {
              // 连打 lands many times per second: chip hits avoid a permanent
              // hitstun lock, exactly like the knife storm. Every punch still
              // flashes, shows a number and triggers on-hit effects.
              color: f.char.accent, knockback: 0, noKnockback: true, chip: true,
              mods: n.mods, skillName: n.name, sourceX: f.x, slot: 'normal'
            }
            : { color: f.char.accent, knockback: 130 + (Number(n.knockback) || 0) * .4, mods: n.mods, skillName: n.name, sourceX: f.x, slot: 'normal' });
          // 每次命中增加一点能量值 (two while 镜海 is active).
          if (bolan && dealt > 0) this.addBolanEnergy(f, this.bolanGain(f, BOLAN.energyPerHit));
        });
        this.hitMinionsInRect(f, rect, dmg, f.char.accent);
        if (boxer) this.boxerStepIn(f, 10);
        // 水花刀: every armed normal attack also launches one 剑气. It carries
        // the normal attack's damage and travels until it hits a body or
        // leaves the arena.
        if (bolan && f.bolanQi && f.bolanQi.count > 0) {
          this.spawnBolanQi(f, dmg);
          f.bolanQi.count -= 1;
          if (f.bolanQi.count <= 0) f.bolanQi = null;
        }
      }
      if (ronin) this.roninNormalStep(f);
      return true;
    }

    boxerNormalRect(f, reach) {
      return {
        left: f.facing > 0 ? f.x - f.w * .12 : f.x - reach,
        right: f.facing > 0 ? f.x + reach : f.x + f.w * .12,
        // About one character height, from the chest down to the feet.
        top: f.y - f.h * 1.02,
        bottom: f.y + 4
      };
    }

    // A short, collision-checked forward nudge used by 连打 and 无终连打.
    boxerStepIn(f, dist) {
      if (!(dist > 0)) return;
      const startX = f.x;
      this.blink(f, f.facing * dist);
      if (Math.abs(f.x - startX) < .5) return;
      f.afterimages.push({ x: startX, at: this.time });
    }

    roninNormalRect(f, reach) {
      // A very long, tall slash: tall enough to catch a jumping target and
      // long enough to read as a wave rather than a dagger poke.
      const left = f.facing > 0 ? f.x - f.w * .18 : f.x - reach;
      const right = f.facing > 0 ? f.x + reach : f.x + f.w * .18;
      return {
        left: Math.min(left, right), right: Math.max(left, right),
        top: f.y - f.h * 2.05, bottom: f.y + 12
      };
    }

    roninNormalStep(f) {
      const dash = f.char.dash || {};
      const dist = (Number(dash.distance) || 0) / 3;
      if (dist <= 0) return;
      const startX = f.x;
      this.blink(f, f.facing * dist);
      if (Math.abs(f.x - startX) < 2) return;
      for (let i = 1; i <= 3; i++) f.afterimages.push({ x: startX + (f.x - startX) * (i / 4), at: this.time - i * .01 });
      this.emit({ type: 'dash', x: f.x, y: f.y, dir: sign(f.x - startX), color: f.char.accent, fighterId: f.id, step: true, side: null });
    }

    destroyProjectilesInRect(f, rect) {
      let broke = false;
      this.projectiles.forEach((p) => {
        if (!p || p.gone) return;
        if (!this.hostileTeams(f.team, p.team)) return;
        // 会被击落 off means unbreakable: the Ronin's slashes and the vector
        // pulse must respect that flag instead of clearing every projectile
        // in the arc.
        if (p.destructible === false) return;
        if (!circleRect(p.x, p.y, p.r, rect)) return;
        this.breakProjectile(p);
        broke = true;
      });
      if (broke) this.projectiles = this.projectiles.filter((p) => !p.gone);
    }

    tryCast(f, slot) {
      if (f.dead || this.phase === 'over') return false;
      const s = f.char.skills[slot];
      if (!s || f.cooldowns[slot] > 0) return false;
      if (f.stunUntil > this.time || f.hitstunUntil > this.time) return false;
      const shape = D.SHAPE_MAP[s.shape] || D.SHAPE_MAP.projectile;
      const type = D.SKILL_TYPES.find((t) => t.id === s.type) || D.SKILL_TYPES[0];
      const ultActive = f.ultUntil > this.time;
      const mods = s.mods || [];
      const amp = mods.filter((m) => m.id === 'amp').reduce((n, m) => n + Number(m.value || 0), 0);
      const ampVisual = 1 + amp / 190;
      const rangePct = mods.filter((m) => m.id === 'range').reduce((n, m) => n + Number(m.value || 0), 0);
      const shapeRange = shape.usesRange ? Math.max(10, (Number(s.range) || 100) * (1 + (f.static.rangePct + rangePct) / 100)) : 0;
      const power = Math.max(0, Number(s.damage) || 0) * (1 + f.static.powerPct / 100) * (1 + amp / 100);
      let baseCooldown = Math.max(.2, Number(s.cooldown) || 1);
      // 便携式液氮: a separate multiplier that only touches the ultimate and
      // multiplies with the general cooldown reduction instead of stacking.
      if (slot === 'ultimate') baseCooldown *= 1 - clamp(Number(f.static.ultCdrPct) || 0, 0, 90) / 100;
      f.cooldowns[slot] = baseCooldown * (1 - f.static.cdrPct / 100);
      f.stats.casts++;
      f.action = 'cast'; f.actionTime = 0;
      // Facing was already resolved from the current input (or by the AI)
      // before actions ran. Re-reading it here caused one-frame mismatches
      // when a turn and a cast happened on the same tick.
      this.emit({
        type: 'cast', slot, shape: s.shape, name: s.name, color: type.color || f.char.accent,
        x: f.x, y: f.y - f.h * .55, facing: f.facing, fighterId: f.id,
        ultimate: slot === 'ultimate', amp, range: shapeRange, label: f.displayName
      });
      if (slot === 'ultimate') this.shake = Math.max(this.shake, 8);
      this.triggerCinematic(f, 'skill', { slot, label: s.name, color: type.color || f.char.accent });
      if (type.id === 'buff') this.applyHaste(f, 20, 4);
      if (type.id === 'sustain') this.heal(f, f.maxHp * .05, 'skill');
      if (type.id === 'utility') this.reduceCooldowns(f, 8, slot);
      this.applyCastMods(f, mods, { slot, shape, shapeRange, power });
      // v21: 福音's three skills are kit-driven. The passive 祈祷 fires through
      // triggerPassives('onCast') below, so every cast also buffs the team.
      if (this.isGospel(f)) {
        if (slot === 'skill1') this.castGospelOrbit(f, s, power);
        else if (slot === 'skill2') this.castGospelWell(f, s, power);
        else if (slot === 'ultimate') this.castGospelKnights(f, s, power);
        else return false;
        this.triggerPassives(f, 'onCast', { slot, target: this.nearestHostile(f) });
        return true;
      }
      // 拳击手: 潜能爆发 and 无终连打 keep their own windows for the HUD and
      // the punch visuals. The numbers themselves stay in the skill's mods, so
      // every value remains editable in the character / awakening editors.
      if (this.isBoxer(f)) {
        if (slot === 'skill1') {
          const burst = (mods || []).filter((m) => m.id === 'haste')
            .reduce((best, m) => Math.max(best, D.traitDuration(m) || 0), 0) || 4;
          f.boxerBurstUntil = Math.max(f.boxerBurstUntil || 0, this.time + burst);
          this.emit({
            type: 'status', status: 'boxerBurst', x: f.x, y: f.y - f.h,
            color: f.char.accent, fighterId: f.id, label: '潜能爆发', value: burst, duration: burst
          });
        } else if (slot === 'ultimate') {
          const duration = clamp(Number(s.ultDuration) || 10, 2, 20);
          f.boxerUltUntil = Math.max(f.boxerUltUntil || 0, this.time + duration);
          f.ultUntil = Math.max(f.ultUntil || 0, f.boxerUltUntil);
          f.boxerUltHealPool = Math.max(Number(f.boxerUltHealPool) || 0, Number(s.ultHeal) || 150);
          this.emit({
            type: 'status', status: 'boxerUlt', x: f.x, y: f.y - f.h,
            color: f.char.accent, fighterId: f.id, label: '无终连打', value: duration, duration
          });
        }
      }
      // 贴身闪: 向敌人的方向瞬身，无论敌人在左侧还是右侧。 It is a movement
      // skill, so it deals no damage and does not clear projectiles.
      if (this.isBoxer(f) && slot === 'skill2' && shape.id === 'dash') {
        this.boxerStepSkill(f, shapeRange);
        this.triggerPassives(f, 'onCast', { slot, target: this.nearestHostile(f) });
        return true;
      }
      if (slot === 'ultimate' && f.char.id === 'char_dung') {
        f.ultUntil = Math.max(f.ultUntil, this.time + 10);
        f.cdrBoostUntil = Math.max(f.cdrBoostUntil, this.time + 10);
        this.applyHaste(f, 50, 10);
        // A louder, longer-lived state so 潜能爆发 is unmistakable on screen.
        this.emit({ type: 'status', status: 'dungUlt', x: f.x, y: f.y - f.h, color: '#b7ff4a', fighterId: f.id, label: '潜能爆发', value: 10, duration: 10 });
      }
      if (slot === 'ultimate' && this.isVectorKing(f)) {
        // 矢量升维: every ultimate cast raises the permanent dimension by one
        // and opens a window in which normal rays may turn toward an enemy
        // once. The dimension is a match-long stat, so it is not reset when
        // the homing window closes.
        const duration = clamp(Number(s.ultDuration) || 10, 2, 20);
        // v22: the dimension increase is applied by the 矢量维数 词条 in
        // applyCastMods (base +1, awakened copy adds another +1). A legacy
        // project whose ultimate has no such entry still gains +1 / +2.
        if (!(s.mods || []).some((m) => m.id === 'vectorDim')) {
          f.vectorDim = Math.min(VECTOR_DIM_MAX, Math.max(1, Math.round(Number(f.vectorDim) || 1)) + (f.awaken ? 2 : 1));
        }
        f.vectorUltUntil = Math.max(Number(f.vectorUltUntil) || 0, this.time + duration);
        f.ultUntil = Math.max(f.ultUntil, f.vectorUltUntil);
        this.emit({
          type: 'vectorDimUp', x: f.x, y: f.y - f.h * .55, dim: f.vectorDim,
          color: f.char.accent, fighterId: f.id, duration
        });
        this.emit({
          type: 'status', status: 'vectorUlt', x: f.x, y: f.y - f.h,
          color: f.char.accent, fighterId: f.id, label: '矢量升维', value: duration, duration
        });
      }
      if (slot === 'skill2' && this.isVectorKing(f)) {
        // 矢量加护: the shield comes from the buff shape's power; this event is
        // only the visual/surge flag for the two-second vector wake.
        const surge = 2;
        f.vectorSurgeUntil = Math.max(Number(f.vectorSurgeUntil) || 0, this.time + surge);
        this.emit({
          type: 'vectorSurge', x: f.x, y: f.y - f.h * .55, color: f.char.accent,
          fighterId: f.id, duration: surge, shield: 40
        });
      }
      // The Ronin's two special shapes are driven by their own state machines.
      if (this.isRonin(f) && shape.id === 'flurry') {
        this.startRoninFlurry(f, s);
        this.triggerPassives(f, 'onCast', { slot, target: this.nearestHostile(f) });
        return true;
      }
      if (this.isRonin(f) && shape.id === 'blinkstorm') {
        this.startRoninUlt(f, s);
        this.triggerPassives(f, 'onCast', { slot, target: this.lowestHpHostile(f) });
        return true;
      }
      // v19: 波澜's three skills are kit-driven: 水花刀 arms the next normal
      // attacks, 水瀑流朦 is her own steam burst and 波塞冬之潮 spends the pool.
      // They run before the generic shape dispatch so the shapes stay freely
      // editable without a second implementation.
      if (this.isBolan(f)) {
        if (slot === 'skill1') {
          this.castBolanQi(f, s);
          this.triggerPassives(f, 'onCast', { slot, target: this.nearestHostile(f) });
          return true;
        }
        if (slot === 'skill2') {
          this.castBolanSteam(f, s);
          this.triggerPassives(f, 'onCast', { slot, target: this.nearestHostile(f) });
          return true;
        }
        if (slot === 'ultimate') {
          this.castBolanUltimate(f, s);
          this.triggerPassives(f, 'onCast', { slot, target: this.nearestHostile(f) });
          return true;
        }
      }
      const hitOpts = {
        color: f.char.accent, mods, type, skillName: s.name, slot,
        control: type.id === 'control', amp, sourceX: f.x
      };
      if (shape.id === 'projectile') {
        let shotCount = this.shotCount(f, slot, s.projectileCount || 1, mods);
        let shotSpeed = s.projectileSpeed;
        let shotSize = (s.projectileSize || 10) * (1 + amp / 180);
        if (ultActive && f.char.id === 'char_dung') {
          if (slot === 'skill1') shotCount = 3;
          if (slot === 'skill2') { shotSpeed = (Number(shotSpeed) || 2500) * 1.65; shotSize *= 1.65; }
        }
        // v20: 品粪师's 粪射线 pierces bodies and ticks the same target on an
        // interval. A stored v19 save does not carry the new flag yet, so the
        // engine also recognises the laser by its shape and skill slot.
        const isFilth = !!(f.charId === 'char_dung' || (f.char && f.char.mechanics && f.char.mechanics.filth));
        // v22: 弹体穿透 is a 词条 now, in addition to the stored per-skill flag
        // and the legacy 粪射线 shape recognition.
        const laserPierce = !!s.projectilePierce || mods.some((m) => m.id === 'pierce')
          || (isFilth && slot === 'skill2' && s.projectileShape === 'laser');
        this.spawnProjectileFan(f, {
          x: f.x + f.facing * (f.w * .35),
          y: f.y - f.h * .58,
          damage: power,
          range: Math.max(60, shapeRange || 380),
          mods, color: f.char.accent,
          speed: shotSpeed,
          size: shotSize,
          shape: s.projectileShape,
          label: s.name, skillKey: slot, type, amp, normal: false, stackHits: !!s.stackHits,
          destroysProjectiles: !!s.projectileBreaks,
          destructible: s.projectileBreakable !== false,
          pierceMinions: !!s.pierceMinions || laserPierce,
          pierceFighters: laserPierce,
          tickRate: Math.max(.1, Number(s.projectileTick) || .22),
          knockback: laserPierce ? 0 : undefined
        }, shotCount);
        this.emit({ type: 'shotFan', x: f.x, y: f.y, facing: f.facing, count: shotCount, color: f.char.accent, shape: s.projectileShape, fighterId: f.id });
      } else if (shape.id === 'pulse') {
        this.spawnVectorPulse(f, s, power, mods, type, slot, shapeRange);
      } else if (shape.id === 'orbit') {
        this.spawnOrbit(f, s, power, mods, type, slot);
      } else if (shape.id === 'barrage') {
        this.spawnBarrage(f, s, power, mods, type, slot);
      } else if (shape.id === 'arc') {
        const reach = Math.max(24, shapeRange || 70);
        const rect = this.frontRect(f, reach, 20);
        this.emit({ type: 'slash', x: f.x, y: f.y - f.h * .55, facing: f.facing, range: reach * ampVisual, color: f.char.accent, fighterId: f.id, shape: 'arc', slot, amp });
        this.hostilesInRect(f, rect).forEach((t) => this.hitFighter(f, t, power, hitOpts));
        this.hitMinionsInRect(f, rect, power, f.char.accent);
        if (mods.some((m) => m.id === 'break')) this.breakTerrain(f.x + f.facing * reach * .6, f.y - f.h * .4, this.modValue(mods, 'break'), mods);
      } else if (shape.id === 'dash') {
        const dist = Math.max(40, shapeRange || 150);
        const startX = f.x;
        this.blink(f, f.facing * dist);
        const pathRect = {
          left: Math.min(startX, f.x) - f.w * .4,
          right: Math.max(startX, f.x) + f.w * .4,
          top: f.y - f.h * 1.1,
          bottom: f.y + 10
        };
        this.emit({ type: 'dashSlash', x: startX, x2: f.x, y: f.y - f.h * .5, facing: f.facing, color: f.char.accent, fighterId: f.id, slot, amp, visualBoost: ampVisual });
        this.hostilesInRect(f, pathRect).forEach((t) => this.hitFighter(f, t, power, hitOpts));
        this.hitMinionsInRect(f, pathRect, power, f.char.accent);
        f.action = 'dash'; f.actionTime = 0;
        f.afterimages.push({ x: startX, at: this.time });
        f.afterimages.push({ x: (startX + f.x) / 2, at: this.time - .03 });
        if (mods.some((m) => m.id === 'break')) {
          for (let i = 0; i <= 4; i++) this.breakTerrain(startX + (f.x - startX) * (i / 4), f.y - f.h * .5, this.modValue(mods, 'break'), [], true);
        }
      } else if (shape.id === 'burst') {
        const radius = Math.max(40, shapeRange || 130);
        this.emit({ type: 'burst', x: f.x, y: f.y - f.h * .5, radius: radius * ampVisual, color: f.char.accent, fighterId: f.id, slot, amp });
        const targets = this.fighters.filter((t) => !t.dead && this.hostile(f, t) && Math.hypot(t.x - f.x, (t.y - t.h * .5) - (f.y - f.h * .5)) <= radius + t.w * .35);
        targets.forEach((t) => this.hitFighter(f, t, power, hitOpts));
        this.minions.forEach((m) => {
          if (m.dead) return;
          if (this.hostileTeams(f.team, m.team) && Math.hypot(m.x - f.x, m.y - m.h * .5 - (f.y - f.h * .5)) <= radius + m.w) {
            this.damageMinion(f, m, power, f.char.accent);
          }
        });
        if (mods.some((m) => m.id === 'break')) this.breakTerrain(f.x, f.y - f.h * .4, this.modValue(mods, 'break'), mods);
      } else if (shape.id === 'buff') {
        this.addShield(f, power, 'skill');
        this.emit({ type: 'buffBurst', x: f.x, y: f.y - f.h * .5, radius: 80 * ampVisual, color: f.char.accent, fighterId: f.id });
        if (mods.some((m) => m.id === 'break')) this.breakTerrain(f.x, f.y - f.h * .35, this.modValue(mods, 'break'), mods);
      } else if (shape.id === 'heal') {
        this.heal(f, power, 'skill');
        this.emit({ type: 'healBurst', x: f.x, y: f.y - f.h * .5, radius: 90 * ampVisual, color: '#9dffb5' });
      } else if (shape.id === 'zone') {
        const radius = Math.max(60, shapeRange || 150);
        const zx = clamp(f.x + f.facing * Math.min(170, radius * .6), radius * .3, this.arenaW - radius * .3);
        this.zones.push({
          id: 'zone_' + Math.random().toString(36).slice(2, 8),
          ownerId: f.id, team: f.team, x: zx, y: f.y,
          r: radius, visualR: radius * ampVisual, age: 0, life: 4.2, maxLife: 4.2,
          tick: .28, tickRate: .55, damage: power, mods, type,
          color: type.color || f.char.accent, sourceX: f.x, label: s.name, seed: Math.random() * 8
        });
        this.emit({ type: 'zone', x: zx, y: f.y - f.h * .5, radius: radius * ampVisual, color: f.char.accent, fighterId: f.id });
        if (mods.some((m) => m.id === 'break')) this.breakTerrain(zx, f.y - T * .5, this.modValue(mods, 'break'), mods);
      }
      this.triggerPassives(f, 'onCast', { slot, target: this.nearestHostile(f) });
      return true;
    }

    // 贴身闪: turn toward the nearest living enemy first, then blink that way.
    // The skill is deliberately a repositioning tool, not an attack.
    boxerStepSkill(f, shapeRange) {
      const target = this.nearestHostile(f);
      const dir = target ? (sign(target.x - f.x) || f.facing) : f.facing;
      f.facing = dir;
      const startX = f.x;
      const dist = Math.max(40, Number(shapeRange) || 150);
      this.blink(f, dir * dist);
      f.action = 'dash';
      f.actionTime = 0;
      f.afterimages.push({ x: startX, at: this.time });
      f.afterimages.push({ x: (startX + f.x) / 2, at: this.time - .025 });
      this.emit({
        type: 'dash', x: f.x, y: f.y - f.h * .5, dir, color: f.char.accent,
        fighterId: f.id, iframes: false, side: null, boxerStep: true
      });
    }

    applyCastMods(f, mods, ctx) {
      (mods || []).forEach((m) => {
        if (!D.TRAIT_MAP[m.id]) return;
        const v = Number(m.value) || 0;
        switch (m.id) {
          case 'selfDamage':
            // 自伤: ignores the owner's invincibility, but the armour curve /
            // timed DR / shield-gated DR still cut the amount.
            this.damageSelf(f, v, { source: 'skill', slot: ctx.slot });
            break;
          case 'invuln':
            f.invulnUntil = Math.max(f.invulnUntil, this.time + v);
            this.emit({ type: 'status', status: 'invuln', x: f.x, y: f.y - f.h, color: '#9ff7e2', fighterId: f.id, label: '短暂无敌', value: v });
            break;
          case 'shield': this.addShield(f, v, 'skill'); break;
          case 'heal': this.heal(f, v, 'skill'); break;
          case 'strength': this.addStrength(f, v); break;
          case 'teamStrength': this.addTeamStrength(f, v); break;
          case 'vectorDim':
            // 矢量维数 is permanent for the rest of the match. The ultimate
            // branch below re-reads f.vectorDim for its rank-up effect.
            f.vectorDim = Math.min(VECTOR_DIM_MAX, Math.max(1, Math.round(Number(f.vectorDim) || 1)) + Math.max(1, Math.round(v)));
            break;
          case 'displace':
            this.blink(f, f.facing * v);
            f.afterimages.push({ x: f.x, at: this.time });
            this.emit({ type: 'dash', x: f.x, y: f.y, dir: f.facing, color: f.char.accent, fighterId: f.id });
            break;
          case 'refresh': this.refreshSkills(f, m.targets, ctx.slot); break;
          case 'cdr': this.reduceCooldowns(f, v, ctx.slot); break;
          case 'haste': this.applyHaste(f, v, D.traitDuration(m) || 3); break;
          case 'speedBoost': this.applySpeedBoost(f, v, D.traitDuration(m) || 2.5); break;
          case 'dr': {
            const dur = D.traitDuration(m) || 3;
            f.drTimedAmount = Math.max(f.drTimedAmount, v);
            f.drUntil = Math.max(f.drUntil, this.time + dur);
            this.emit({ type: 'status', status: 'dr', x: f.x, y: f.y - f.h, color: '#c5d1de', fighterId: f.id, label: '免伤', value: Math.round(D.drPercent(v)) });
            break;
          }
          case 'create':
            this.createPlatform(f.x + f.facing * (f.w + 24), f.y, this.time + Math.max(2, v), ctx.slot);
            break;
          default: break;
        }
      });
    }

    /* ---------------------------- Doomsday Ronin ---------------------------- */
    isRonin(f) {
      return !!(f && (f.charId === 'char_ronin' || (f.char && f.char.mechanics && f.char.mechanics.ronin)));
    }

    /* ------------------------------- 拳击手 ------------------------------- */
    isBoxer(f) {
      return !!(f && (f.charId === 'char_boxer' || (f.char && f.char.mechanics && f.char.mechanics.boxer)));
    }

    // 无终连打: 150 HP is restored gradually across the ten-second window.
    // The pool is consumed at a fixed rate; healing at full health is wasted,
    // which is what "in total 150" means here.
    updateBoxerAbilities(f, dt) {
      if (!this.isBoxer(f) || f.dead) return;
      if (!(f.boxerUltUntil > this.time)) {
        // Settle the last fraction of the 150-point pool on the frame the
        // window closes, so a full ten seconds always totals 150.
        if (f.boxerUltHealPool > 0) {
          this.heal(f, f.boxerUltHealPool, 'ultimate', true);
          f.boxerUltHealPool = 0;
        }
        return;
      }
      if (!(f.boxerUltHealPool > 0)) return;
      const duration = Math.max(1, Number((f.char.skills.ultimate || {}).ultDuration) || 10);
      const pool = Math.max(1, Number((f.char.skills.ultimate || {}).ultHeal) || 150);
      const amount = Math.min(f.boxerUltHealPool, pool / duration * dt);
      if (amount <= 0) return;
      f.boxerUltHealPool = Math.max(0, f.boxerUltHealPool - amount);
      this.heal(f, amount, 'ultimate', true);
    }

    hasOctoRelic(f) {
      return !!(f && Array.isArray(f.relicData)
        && f.relicData.some((r) => r && (r.id === 'relic_octopus' || r.special === 'octoPhantom')));
    }

    /* ------------------------------- 波澜 ------------------------------- */
    // v19: 波澜's 能量值. The pool lives on the fighter (f.bolanEnergy) and is
    // read by the HUD, the ultimate and 水瀑流朦. Every number it uses comes
    // from DATA.BOLAN, so the bar, the tooltip and the engine agree.
    isBolan(f) {
      return !!(f && (f.charId === BOLAN.id || (f.char && f.char.mechanics && f.char.mechanics.bolan)));
    }

    // v20: 镜海 keeps the 50-point pool; the base form is capped at 25. A
    // character may still override either cap through its own fields.
    bolanMax(f) {
      const char = (f && f.char) || {};
      const base = Number(char.energyMax) || Number(BOLAN.energyMax) || 25;
      const awake = Number(char.energyMaxAwakened) || Number(BOLAN.awakenEnergyMax) || 50;
      return Math.max(1, Math.round(f && f.char && f.char.awakened ? awake : base));
    }

    // 镜海 doubles the gain instead of adding a second resource. The awakened
    // flag is the derived copy's own flag, so an unawakened 波澜 never sees it.
    bolanGain(f, base) {
      const mult = f && f.char && f.char.awakened ? BOLAN.awakenGainMult : 1;
      return Math.max(0, Number(base) || 0) * mult;
    }

    addBolanEnergy(f, amount) {
      if (!this.isBolan(f) || f.dead) return 0;
      const before = Number(f.bolanEnergy) || 0;
      const max = this.bolanMax(f);
      f.bolanEnergy = clamp(before + Math.max(0, Number(amount) || 0), 0, max);
      const gained = f.bolanEnergy - before;
      if (gained > 0) {
        this.emit({
          type: 'bolanEnergy', x: f.x, y: f.y - f.h, color: f.char.accent,
          fighterId: f.id, amount: gained, value: f.bolanEnergy, max
        });
      }
      // 能量值达到上限时自动刷新大招. Only the moment the pool actually
      // reaches the cap counts — sitting at full and gaining nothing (the
      // clamp already zeroed the gain) never triggers a second refresh.
      if (BOLAN.ultRefreshOnFull !== false && gained > 0 && before < max && f.bolanEnergy >= max) {
        this.refreshBolanUltimate(f);
      }
      return gained;
    }

    // 能量值满: the ultimate comes off cooldown instantly, so a full pool can
    // be spent right away. The pool itself is untouched — casting still spends
    // all of it.
    refreshBolanUltimate(f) {
      if (!f || f.dead) return false;
      const wasCooling = (Number(f.cooldowns.ultimate) || 0) > 0;
      f.cooldowns.ultimate = 0;
      this.emit({
        type: 'bolanUltReady', x: f.x, y: f.y - f.h, color: f.char.accent,
        fighterId: f.id, energy: Math.round(Number(f.bolanEnergy) || 0),
        max: this.bolanMax(f), wasCooling
      });
      return true;
    }

    // A bolt of 剑气 spawned by 水花刀. It uses the normal attack's damage, is
    // never consumed by another projectile, and only stops on a hostile body
    // or when it leaves the arena (the engine's ordinary projectile rules).
    spawnBolanQi(f, damage) {
      const s = (f.char.skills && f.char.skills.skill1) || {};
      const size = clamp(Number(s.qiSize) || 20, 6, 90);
      const speed = clamp(Number(s.qiSpeed) || 1000, 200, 3200);
      const p = this.spawnProjectile(f, {
        x: f.x + f.facing * (f.w * .62),
        y: f.y - f.h * .55,
        damage,
        range: Math.max(400, this.arenaW),
        mods: [],
        color: f.char.accent,
        speed,
        size,
        shape: 'qi',
        label: (s.name || '水花刀'),
        skillKey: 'skill1',
        type: D.TYPE_MAP.special,
        normal: false,
        // Deliberately not a projectile destroyer: only the blade itself
        // knocks shots out of the air.
        destroysProjectiles: false,
        destructible: true
      });
      this.emit({
        type: 'bolanQi', x: f.x, y: f.y - f.h * .55, facing: f.facing,
        color: f.char.accent, fighterId: f.id, remaining: f.bolanQi ? f.bolanQi.count : 0,
        projectileId: p ? p.id : null
      });
      return p;
    }

    // 水花刀: arm the next N normal attacks with 剑气.
    castBolanQi(f, s) {
      const count = Math.max(1, Math.round(
        Number(f.char.awakened ? (s.qiAwakenCount || 0) : (s.qiCount || 0)) || (f.char.awakened ? 10 : 5)
      ));
      f.bolanQi = { count, max: count };
      this.emit({
        type: 'bolanEnchant', x: f.x, y: f.y - f.h * .55, color: f.char.accent,
        fighterId: f.id, count
      });
      this.emit({
        type: 'status', status: 'bolanQi', x: f.x, y: f.y - f.h,
        color: f.char.accent, fighterId: f.id, label: s.name || '水花刀',
        value: count, duration: 0
      });
    }

    // 水瀑流朦: steam burst — shield (潮信歌), heal, energy and 0.5 s
    // invincibility. The old ultimate-cooldown refund is gone; the
    // ultimate is now refreshed by filling the pool instead.
    castBolanSteam(f, s) {
      const healAmount = Math.max(0, Number(s.damage) || 20) * (1 + (Number(f.static && f.static.powerPct) || 0) / 100);
      this.heal(f, healAmount, 'skill');
      const energy = this.bolanGain(f, Math.max(0, Number(s.steamEnergy) || BOLAN.steamEnergy));
      this.addBolanEnergy(f, energy);
      const invuln = Math.max(0, Number(s.steamInvuln) || .5);
      if (invuln > 0) {
        f.invulnUntil = Math.max(f.invulnUntil, this.time + invuln);
        this.emit({ type: 'status', status: 'invuln', x: f.x, y: f.y - f.h, color: '#9ff7e2', fighterId: f.id, label: '无敌', value: invuln, quiet: true });
      }
      // 潮信歌: the burst also wears a 20-point shield.
      const tideSong = (f.relicData || []).find((r) => r && (r.id === 'relic_tidesong' || r.special === 'tideSong'));
      const shield = tideSong ? BOLAN.tideSongShield : 0;
      if (shield > 0) this.addShield(f, shield, 'relic');
      this.emit({
        type: 'bolanSteam', x: f.x, y: f.y - f.h * .55, color: f.char.accent,
        fighterId: f.id, heal: Math.round(healAmount), energy: f.bolanEnergy,
        shield, invuln
      });
    }

    // 波塞冬之潮. The whole pool is spent: size and damage both scale with the
    // number of points consumed. Both forms keep the wave alive through
    // enemies and tick them on an interval; 镜海 also shoves them along its
    // travel direction.
    castBolanUltimate(f, s) {
      const max = this.bolanMax(f);
      const spent = clamp(Math.round(Number(f.bolanEnergy) || 0), 0, max);
      f.bolanEnergy = 0;
      const sizeBase = Math.max(1, Number(s.ultSizeBase) || BOLAN.ultSizeBase);
      const sizePer = Math.max(0, Number(s.ultSizePerEnergy) || BOLAN.ultSizePerEnergy);
      const dmgBase = Math.max(0, Number(s.damage) || BOLAN.ultDamageBase);
      const dmgPer = Math.max(0, Number(s.ultDamagePerEnergy) || BOLAN.ultDamagePerEnergy);
      const size = clamp(sizeBase + sizePer * spent, 8, 320);
      const power = (dmgBase + dmgPer * spent) * (1 + (Number(f.static && f.static.powerPct) || 0) / 100);
      // v20: both forms keep the wave alive through bodies. 镜海 is the only
      // one that also shoves the victim along the wave.
      const pierce = true;
      const awakened = !!(f.char && f.char.awakened);
      const speed = clamp(Number(s.projectileSpeed) || 460, 120, 3200);
      const p = this.spawnProjectile(f, {
        x: f.x + f.facing * (f.w * .7),
        y: f.y - f.h * .55,
        damage: power,
        range: Math.max(600, Number(s.range) || this.arenaW),
        mods: s.mods || [],
        color: f.char.accent,
        speed,
        size,
        shape: s.projectileShape || 'qi',
        label: s.name || '波塞冬之潮',
        skillKey: 'ultimate',
        type: D.TYPE_MAP.damage,
        normal: false,
        amp: 0,
        // 可以击落飞行物: the wall of water clears everything in front of it.
        destroysProjectiles: true,
        destructible: false,
        ultWave: true,
        pierceFighters: pierce,
        tickRate: Math.max(.1, Number(s.ultPierceTick) || BOLAN.ultPierceTick || .35),
        knockback: awakened ? Math.max(0, Number(s.ultKnockback) || BOLAN.ultKnockback || 150) : 0
      });
      this.shake = Math.max(this.shake, 10);
      this.emit({
        type: 'bolanTide', x: f.x, y: f.y - f.h * .55, facing: f.facing, color: f.char.accent,
        fighterId: f.id, energy: spent, size, damage: Math.round(power), pierce,
        projectileId: p ? p.id : null
      });
      if (p) {
        // Keep the wave visible for its whole life even when the owner dies.
        p.ownerId = f.id;
      }
      return p;
    }

    /* ------------------------------- 福音 ------------------------------- */
    isGospel(f) {
      return !!(f && (f.charId === GOSPEL.id || (f.char && f.char.mechanics && f.char.mechanics.gospel)));
    }

    gospelPray(f) {
      if (!this.isGospel(f) || f.dead) return;
      const mods = (f.char.passive && f.char.passive.mods) || [];
      const value = Math.max(1, Math.round(this.modValue(mods, 'teamStrength') || GOSPEL.prayerStrength));
      this.addTeamStrength(f, value);
    }

    // 福音's normal: 5 (13 awakened) meteors appear at the same height above
    // him, equally spaced, then fall diagonally forward. Each one is its own
    // projectile with the normal attack's damage.
    gospelNormal(f, n, damage) {
      const awaken = !!(f.char && f.char.awakened);
      const count = Math.max(1, Math.round(Number(awaken ? n.meteorCountAwakened : n.meteorCount)
        || (awaken ? GOSPEL.awakenMeteors : GOSPEL.normalMeteors)));
      const spread = Math.max(20, Number(n.meteorSpread) || GOSPEL.meteorSpread);
      const above = Math.max(80, Number(n.meteorHeight) || GOSPEL.meteorHeight);
      const fall = Math.max(120, Number(n.projectileSpeed) || GOSPEL.meteorFallSpeed);
      const drift = Math.max(80, Number(n.meteorDriftSpeed) || GOSPEL.meteorDriftSpeed) * (f.facing >= 0 ? 1 : -1);
      const baseY = f.y - f.h - above;
      for (let i = 0; i < count; i++) {
        const offset = (i - (count - 1) / 2) * spread;
        this.spawnProjectile(f, {
          x: f.x + offset,
          y: baseY,
          vx: drift,
          vy: fall,
          speed: Math.hypot(drift, fall),
          damage,
          range: Math.max(600, Number(n.range) || 900),
          mods: n.mods || [],
          color: f.char.accent,
          size: Number(n.projectileSize) || 13,
          shape: 'meteor',
          label: n.name || '福音',
          skillKey: 'normal',
          type: null,
          normal: true,
          chip: false,
          knockback: Number(n.knockback) || 20,
          destroysProjectiles: false,
          destructible: n.projectileBreakable !== false
        });
      }
      this.emit({
        type: 'gospelMeteors', x: f.x, y: baseY, color: f.char.accent,
        fighterId: f.id, count, awaken
      });
    }

    // 环星祈愿: 20 meteors orbit for one second, intercept hostile shots,
    // heal 2 and shave 2 % off skill 1's cooldown per block, then launch in
    // their current tangential direction.
    castGospelOrbit(f, s, power) {
      const count = Math.max(1, Math.min(40, Math.round(Number(s.projectileCount) || GOSPEL.orbitCount)));
      const duration = Math.max(.2, Number(s.effectDuration) || GOSPEL.orbitDuration);
      const radius = Math.max(42, Number(s.orbitRadius) || GOSPEL.orbitRadius);
      const o = {
        id: 'orb_' + Math.random().toString(36).slice(2, 8),
        ownerId: f.id, team: f.team, slot: 'skill1',
        x: f.x, y: f.y - f.h * .55, facing: f.facing,
        count, launched: 0, removed: 0, age: 0, duration,
        radius, startAngle: -Math.PI / 2,
        alive: Array.from({ length: count }, () => true),
        shape: 'meteor', size: Math.max(7, Number(s.projectileSize) || 10),
        speed: Math.max(240, Number(s.projectileSpeed) || 900),
        damage: power, mods: s.mods || [], type: D.TYPE_MAP.special,
        color: f.char.accent, label: s.name || '环星祈愿',
        gospel: true,
        blockHeal: Math.max(0, Number(s.blockHeal) || GOSPEL.orbitBlockHeal),
        blockCdrPct: Math.max(0, Number(s.blockCdrPct) || GOSPEL.orbitBlockCdrPct),
        destroysProjectiles: false, destructible: false
      };
      this.orbits.push(o);
      this.emit({ type: 'orbitStart', x: o.x, y: o.y, radius: o.radius, count, color: o.color, fighterId: f.id, gospel: true });
    }

    // 圣井: a stationary column. Allies (and 福音) are healed on a tick; the
    // awakened 无能上帝 adds enemy damage to the same column. 黯淡十字 widens
    // the well by GOSPEL.darkCrossWellPct.
    castGospelWell(f, s, power) {
      const relic = (f.relicData || []).some((r) => r && (r.id === 'relic_darkcross' || r.special === 'darkCross'));
      const radius = Math.max(24, (Number(s.wellRadius) || GOSPEL.wellRadius || f.size))
        * (1 + (relic ? GOSPEL.darkCrossWellPct : 0) / 100);
      const duration = Math.max(1, Number(s.wellDuration) || GOSPEL.wellDuration);
      const tick = Math.max(.15, Number(s.wellTick) || GOSPEL.wellTick);
      const damage = f.char.awakened ? Math.max(0, Number(power) || Number(s.damage) || GOSPEL.wellAwakenDamage) : 0;
      const z = {
        id: 'well_' + Math.random().toString(36).slice(2, 8),
        kind: 'holyWell', ownerId: f.id, team: f.team,
        x: f.x, y: f.y, r: radius, visualR: radius,
        height: Math.max(160, Number(s.wellHeight) || GOSPEL.wellHeight),
        age: 0, life: duration, maxLife: duration,
        tick: .12, tickRate: tick,
        damage, heal: Math.max(0, Number(s.wellHeal) || GOSPEL.wellHeal),
        mods: s.mods || [], color: f.char.accent, label: s.name || '圣井',
        sourceX: f.x, seed: Math.random() * 8
      };
      this.zones.push(z);
      this.emit({
        type: 'gospelWell', x: z.x, y: z.y, radius, duration, heal: z.heal,
        damage, color: z.color, fighterId: f.id, darkCross: relic
      });
    }

    // 圣骑士团 / 血色军团: knights charge in from behind 福音, from the bottom
    // to the top of the screen. They keep going through bodies and shove /
    // tick each enemy on an interval.
    castGospelKnights(f, s, power) {
      const awaken = !!(f.char && f.char.awakened);
      const count = Math.max(1, Math.min(40, Math.round(Number(awaken ? s.knightCountAwakened : s.knightCount)
        || (awaken ? GOSPEL.knightAwakenCount : GOSPEL.knightCount))));
      const speed = Math.max(180, Number(awaken ? s.knightSpeedAwakened : s.projectileSpeed)
        || (awaken ? GOSPEL.knightAwakenSpeed : GOSPEL.knightSpeed));
      const size = Math.max(14, Number(s.projectileSize) || 30);
      const tickRate = Math.max(.12, Number(s.knightTick) || GOSPEL.knightTick);
      const knockback = Math.max(0, Number(s.knightKnockback) || GOSPEL.knightKnockback);
      const dir = f.facing >= 0 ? 1 : -1;
      const x = dir > 0 ? -90 : this.arenaW + 90;
      const top = 30;
      const bottom = this.arenaH - 30;
      const color = awaken ? '#ff5a56' : f.char.accent;
      for (let i = 0; i < count; i++) {
        const y = count === 1 ? this.arenaH * .55 : bottom - (bottom - top) * (i / (count - 1));
        this.spawnProjectile(f, {
          x, y, vx: dir * speed, vy: 0, speed,
          damage: power,
          range: Math.max(this.arenaW * 1.5, 1600),
          mods: s.mods || [], color, size,
          shape: 'knight', label: s.name || '圣骑士团',
          skillKey: 'ultimate', type: D.SKILL_TYPES.find((t) => t.id === 'damage'),
          normal: false, chip: true,
          pierceFighters: true, pierceMinions: true,
          tickRate, knockback,
          destroysProjectiles: false, destructible: false
        });
      }
      this.emit({
        type: 'gospelKnights', x: f.x, y: f.y - f.h, color,
        fighterId: f.id, count, speed, awaken
      });
    }

    /* ---------------------------- 矢量之王 ---------------------------- */
    isVectorKing(f) {
      return !!(f && (f.charId === 'char_vector' || (f.char && f.char.mechanics && f.char.mechanics.vector)));
    }

    // 矢量维数 is a parallel volley: one ray per dimension, spaced inside the
    // body's height so a standing target is hit by every lane. Every lane is
    // its own projectile and therefore settles damage separately.
    spawnVectorVolley(f, data, count) {
      const n = Math.max(1, Math.min(VECTOR_DIM_MAX, Math.round(Number(count) || 1)));
      const step = n <= 1 ? 0 : Math.min(16, 32 / (n - 1));
      for (let i = 0; i < n; i++) {
        const offset = (i - (n - 1) / 2) * step;
        this.spawnProjectile(f, Object.assign({}, data, {
          y: data.y + offset,
          // A hair of forward stagger stops the rays from visually stacking
          // into one thick line while keeping every lane on the same target.
          x: data.x + i * 2
        }));
      }
      this.emit({
        type: 'vectorVolley', x: f.x, y: f.y - f.h * .58, facing: f.facing,
        count: n, color: f.char.accent, fighterId: f.id
      });
    }

    // 矢量脉冲: a hitscan-style wide beam. It does not travel as a bullet —
    // it unfolds to its full length almost instantly, then lingers, damaging
    // every hostile in its rectangle on an internal per-target cooldown and
    // pushing them along the beam direction. It is deliberately not a
    // destructible projectile and is never removed by a hit.
    spawnVectorPulse(f, s, power, mods, type, slot, shapeRange) {
      const dir = f.facing >= 0 ? 1 : -1;
      const length = Math.max(240, Number(shapeRange) || Number(s.range) || 1600);
      const width = Math.max(18, Math.min(200, Number(s.projectileSize) || 54));
      const duration = Math.max(.2, Math.min(3, Number(s.effectDuration) || .75));
      const extendSpeed = Math.max(800, Math.min(9000, Number(s.projectileSpeed) || 4600));
      const p = {
        id: 'pr_' + Math.random().toString(36).slice(2, 8),
        ownerId: f.id, team: f.team,
        x: f.x + dir * (f.w * .35),
        y: f.y - f.h * .55,
        vx: 0, vy: 0, speed: extendSpeed,
        r: width / 2, size: width,
        shape: 'pulse', color: f.char.accent, label: s.name, skillKey: slot, type,
        damage: power, mods: mods || [], amp: 0, normal: false,
        chip: false, knockback: 520,
        destroysProjectiles: false, destructible: false,
        pierceMinions: true,
        // Beam-specific state. `front` grows from the caster at extendSpeed;
        // the full rectangle is only live out to that front.
        beam: true, beamDir: dir, beamLength: length, beamWidth: width,
        front: 0, beamExtendSpeed: extendSpeed, beamTick: VECTOR_PULSE_TICK,
        beamHits: {}, age: 0,
        life: duration, maxLife: duration,
        seed: Math.random() * 8, hitMinions: []
      };
      this.projectiles.push(p);
      this.emit({
        type: 'vectorPulseStart', x: p.x, y: p.y, dir, length, width, duration,
        color: p.color, fighterId: f.id
      });
      this.shake = Math.max(this.shake, 3);
      return p;
    }

    // The beam reaches every target whose body intersects the live rectangle,
    // so a wide ray can catch a jumping target and a grounded one at once.
    updateVectorBeam(p, dt) {
      p.age = (p.age || 0) + dt;
      p.life -= dt;
      if (p.life <= 0) return false;
      p.front = Math.min(p.beamLength, (p.front || 0) + p.beamExtendSpeed * dt);
      const owner = this.getFighter(p.ownerId);
      if (!owner || owner.dead) return false;
      const front = Math.max(0, p.front);
      const dir = p.beamDir || 1;
      const left = dir > 0 ? p.x : p.x - front;
      const right = dir > 0 ? p.x + front : p.x;
      const top = p.y - p.beamWidth / 2;
      const bottom = p.y + p.beamWidth / 2;
      const rect = { left, right: Math.max(left + 1, right), top, bottom };
      const canHit = (id) => this.time >= (p.beamHits[id] || 0);
      const markHit = (id) => { p.beamHits[id] = this.time + p.beamTick; };
      this.fighters.forEach((t) => {
        if (!t || t.dead || !this.hostile(owner, t)) return;
        if (!overlap(rect, rectOf(t)) || !canHit(t.id)) return;
        markHit(t.id);
        this.hitFighter(owner, t, p.damage, {
          color: p.color, mods: p.mods, type: p.type,
          control: p.type && p.type.id === 'control',
          sourceX: p.x, slot: p.skillKey, skillName: p.label,
          // The pulse owns its own per-target interval; the global post-hit
          // window must not eat the next tick.
          ignoreIframes: true,
          // 被击退的方向是光束方向，不是从命中点向外。
          dir, knockback: p.knockback
        });
        this.emit({ type: 'vectorPulseHit', x: t.x, y: t.y - t.h * .55, color: p.color, fighterId: p.ownerId });
      });
      this.minions.forEach((m) => {
        if (!m || m.dead || !this.hostileTeams(p.team, m.team) || !canHit(m.id)) return;
        const mr = { left: m.x - m.w / 2, right: m.x + m.w / 2, top: m.y - m.h, bottom: m.y };
        if (!overlap(rect, mr)) return;
        markHit(m.id);
        this.damageMinion(owner, m, p.damage, p.color);
      });
      return true;
    }

    nearestHostileToPoint(team, x, y) {
      let best = null;
      let bd = Infinity;
      this.fighters.forEach((t) => {
        if (!t || t.dead || !this.hostileTeams(team, t.team)) return;
        const d = Math.hypot(t.x - x, (t.y - t.h * .5) - y);
        if (d < bd) { bd = d; best = t; }
      });
      return best;
    }

    // The ultimate always locks the living enemy with the least remaining
    // health, and re-checks it so a change of target mid-ult is respected.
    lowestHpHostile(f) {
      let best = null;
      let bestHp = Infinity;
      let bestDist = Infinity;
      this.fighters.forEach((t) => {
        if (!t || t.dead || !this.hostile(f, t)) return;
        const hp = Number(t.hp) || 0;
        const dist = Math.abs(t.x - f.x);
        if (hp < bestHp - 1e-9 || (Math.abs(hp - bestHp) < 1e-9 && dist < bestDist)) {
          best = t;
          bestHp = hp;
          bestDist = dist;
        }
      });
      return best;
    }

    startRoninFlurry(f, s) {
      const count = Math.max(1, Math.min(10, Math.round(Number(s.flurryCount) || 5)));
      const interval = Math.max(.05, Math.min(.5, Number(s.flurryInterval) || .2));
      f.roninFlurry = {
        left: count,
        count,
        interval,
        nextAt: this.time + Math.min(.08, interval * .4),
        until: this.time + interval * count
      };
      this.emit({ type: 'roninFlurryStart', x: f.x, y: f.y - f.h * .55, count, color: f.char.accent, fighterId: f.id });
    }

    startRoninUlt(f, s) {
      const duration = Math.max(3, Math.min(20, Number(s.ultDuration) || 7));
      const hits = Math.max(1, Math.min(150, Math.round(Number(s.ultHits) || 75)));
      const target = this.lowestHpHostile(f);
      f.roninUlt = {
        duration,
        hits,
        count: 0,
        interval: duration / hits,
        nextAt: this.time + duration / hits,
        until: this.time + duration,
        targetId: target ? target.id : null,
        standoff: Math.max(90, Math.min(700, Number(s.ultStandoff) || 340))
      };
      f.ultUntil = Math.max(f.ultUntil, f.roninUlt.until);
      this.emit({
        type: 'roninUltStart', x: f.x, y: f.y - f.h * .55, duration, hits,
        targetId: f.roninUlt.targetId, color: f.char.accent, fighterId: f.id
      });
      this.emit({
        type: 'status', status: 'ronin', x: f.x, y: f.y - f.h, color: '#ffd9a1',
        fighterId: f.id, label: RONIN_ULT_DR_LABEL, value: RONIN_ULT_DR
      });
      this.updatePhantom(f);
    }

    updateRoninAbilities(f, dt, canAct) {
      if (!this.isRonin(f)) return;
      if (f.roninFlurry) {
        const fl = f.roninFlurry;
        if (f.dead || fl.left <= 0) {
          f.roninFlurry = null;
        } else if (canAct && this.time + 1e-6 >= fl.nextAt) {
          // Aim each replay at the nearest enemy. The forward step after every
          // slash then weaves around the target instead of running away from
          // it, so all five hits can connect.
          const target = this.nearestHostile(f);
          if (target) f.facing = sign(target.x - f.x) || f.facing;
          this.tryNormal(f, { force: true });
          fl.left--;
          fl.nextAt += fl.interval;
          if (fl.left <= 0) f.roninFlurry = null;
        } else if (this.time > fl.until + 1e-6) {
          // The last replay is scheduled exactly on the final frame; give it
          // the frame it is due on instead of closing the window first.
          f.roninFlurry = null;
        }
      }
      if (f.roninUlt) {
        const ult = f.roninUlt;
        if (f.dead) {
          f.roninUlt = null;
          f.phantom = null;
          return;
        }
        // The duration is whatever the character data says (7 s by default),
        // and the hit count is spread evenly across it: 7 s / 75 hits = one
        // blink-slash every 0.0933 s. The tolerance lets the last hit land on
        // the exact final frame of the duration. The final hit is scheduled
        // exactly on `until`, so the loop must not require `time <= until`
        // before it — otherwise one slow-motion frame can drop the 75th slash.
        while (this.time + 1e-6 >= ult.nextAt
          && ult.count < ult.hits) {
          this.performRoninUltSlash(f);
          if (!f.roninUlt || f.dead) break;
          ult.count++;
          ult.nextAt += ult.interval;
        }
        if (!f.roninUlt) return;
        if (this.time >= ult.until - 1e-6 || ult.count >= ult.hits) {
          this.emit({ type: 'roninUltEnd', x: f.x, y: f.y - f.h * .55, color: f.char.accent, fighterId: f.id, hits: ult.count });
          f.roninUlt = null;
          f.phantom = null;
        } else {
          this.updatePhantom(f);
        }
      } else if (f.phantom) {
        f.phantom = null;
      }
    }

    performRoninUltSlash(f) {
      const ult = f.roninUlt;
      if (!ult || f.dead) return;
      const target = this.lowestHpHostile(f);
      if (!target) {
        ult.targetId = null;
        f.phantom = null;
        return;
      }
      ult.targetId = target.id;
      // The Ronin may step in from any bearing, not only in front of or behind
      // the target: the entry point is a random point on a circle around the
      // target, and the slash runs straight through the target to the mirrored
      // point on the far side. The standoff (and therefore the whole travel
      // distance) is twice what the first build used.
      const radius = ult.standoff || 340;
      const cx = target.x;
      const cy = target.y - target.h * .5;
      const bearing = Math.random() * Math.PI * 2;
      const start = this.findSafeTeleport(f,
        cx + Math.cos(bearing) * radius,
        cy + Math.sin(bearing) * radius + f.h * .5);
      let dx = cx - start.x;
      let dy = cy - (start.y - f.h * .5);
      const len = Math.max(1, Math.hypot(dx, dy));
      dx /= len;
      dy /= len;
      const travel = radius * 2;
      const end = this.findSafeTeleport(f, start.x + dx * travel, start.y + dy * travel);
      const fromX = start.x, fromY = start.y;
      f.x = fromX;
      f.y = fromY;
      f.vx = 0;
      f.vy = 0;
      f.grounded = false;
      f.facing = dx >= 0 ? 1 : -1;
      f.afterimages.push({ x: fromX, y: fromY, at: this.time });
      f.afterimages.push({ x: (fromX + end.x) / 2, y: (fromY + end.y) / 2, at: this.time - .01 });
      f.x = end.x;
      f.y = end.y;
      // 所有攻击都能摧毁飞行物: the blink-slash also clears hostile shots
      // caught in the corridor it crosses.
      this.destroyProjectilesInRect(f, {
        left: Math.min(fromX, end.x) - f.w * .6,
        right: Math.max(fromX, end.x) + f.w * .6,
        top: Math.min(fromY, end.y) - f.h * 2.2,
        bottom: Math.max(fromY, end.y) + 20
      });
      const dealt = this.damageFighter(f, target, 1, {
        trueDamage: true,
        ignoreIframes: true,
        noKnockback: true,
        chip: true,
        color: f.char.accent,
        slot: 'ultimate',
        sourceX: f.x
      });
      this.emit({
        type: 'roninBlinkSlash',
        x1: fromX, y1: fromY - f.h * .5,
        x2: end.x, y2: end.y - f.h * .5,
        targetX: target.x, targetY: cy, targetId: target.id, damage: dealt,
        color: f.char.accent, fighterId: f.id, index: ult.count
      });
      this.shake = Math.max(this.shake, 1.2);
    }

    findSafeTeleport(f, x, y) {
      const px = clamp(Number(x) || 0, f.w / 2 + 2, this.arenaW - f.w / 2 - 2);
      let py = clamp(Number(y) || 0, f.h + 2, this.arenaH - 2);
      for (let i = 0; i < 26; i++) {
        if (!this.bodyCollidesSolid({ x: px, y: py, w: f.w, h: f.h })) return { x: px, y: py };
        py -= 8;
        if (py < f.h + 2) break;
      }
      return { x: px, y: Math.max(f.h + 2, py) };
    }

    // 八爪鱼干: a ghost mirrored through the locked enemy. It has no hitbox
    // and deals no damage; it exists so enemy AI (and the other player) has a
    // second, believable silhouette to read.
    updatePhantom(f) {
      if (!this.hasOctoRelic(f) || !f.roninUlt) {
        f.phantom = null;
        return;
      }
      const target = this.lowestHpHostile(f);
      if (!target) {
        f.phantom = null;
        return;
      }
      f.roninUlt.targetId = target.id;
      const px = clamp(2 * target.x - f.x, f.w / 2, this.arenaW - f.w / 2);
      f.phantom = {
        x: px,
        y: f.y,
        facing: -f.facing,
        alpha: .34,
        ownerId: f.id,
        ownerTeam: f.team,
        charId: f.charId,
        w: f.w,
        h: f.h
      };
    }

    spawnProjectile(f, data) {
      const speed = Math.max(1, Number(data.speed) || Math.hypot(data.vx || 0, data.vy || 0) || 660);
      const vx = data.vx != null ? data.vx : f.facing * speed;
      const vy = data.vy != null ? data.vy : 0;
      const travelSpeed = Math.max(1, Math.hypot(vx, vy));
      const life = PROJECTILE_MAX_LIFE;
      const p = {
        id: 'pr_' + Math.random().toString(36).slice(2, 8),
        ownerId: f.id,
        team: f.team,
        x: data.x, y: data.y,
        vx, vy, speed: travelSpeed,
        r: data.size || 9, size: data.size || 9,
        shape: data.shape || 'orb',
        // v18: which 拳影 silhouette this shot uses (0-3). Only the drawing
        // changes; size, speed and the hitbox stay identical.
        fistVariant: Math.max(0, Math.min(FIST_VARIANT_COUNT - 1, Math.round(Number(data.fistVariant) || 0))),
        life,
        maxLife: life,
        damage: data.damage || 0,
        mods: data.mods || [],
        color: data.color, label: data.label, skillKey: data.skillKey, type: data.type,
        amp: data.amp || 0, normal: !!data.normal, stackHits: !!data.stackHits,
        // visualScale enlarges the drawing only (used by 拳影 during
        // awakening / 无终连打); the collision radius stays data.size.
        visualScale: Math.max(.2, Number(data.visualScale) || 1),
        visualAlpha: Math.max(.1, Math.min(1, Number(data.visualAlpha) || 1)),
        // A positive maxDistance makes the projectile vanish after travelling
        // that many pixels (拳影 uses 150).
        maxDistance: Math.max(0, Number(data.maxDistance) || 0),
        traveled: 0,
        // chip = damage without stagger / knockback (multi-hit knife storms).
        chip: !!data.chip, knockback: data.knockback,
        // v19: 镜海's 波塞冬之潮 is a persistent wall that keeps travelling
        // through bodies. The flags travel with the projectile so the contact
        // loop can tick one target on an interval instead of consuming it.
        ultWave: !!data.ultWave,
        pierceFighters: !!data.pierceFighters,
        tickRate: Math.max(.1, Number(data.tickRate) || .35),
        hitTicks: {},
        // Projectile-vs-projectile rules. "destroys" can shoot enemy
        // projectiles down; "destructible" lets this one be shot down.
        destroysProjectiles: !!data.destroysProjectiles,
        destructible: data.destructible !== false,
        pierceMinions: !!data.pierceMinions,
        age: 0, turned: false,
        seed: Math.random() * 8, hitMinions: []
      };
      this.projectiles.push(p);
      return p;
    }

    spawnProjectileFan(f, data, count) {
      const n = Math.max(1, Math.min(200, Math.round(Number(count) || 1)));
      const speed = Math.max(120, Number(data.speed) || 660);
      const spread = n > 1 ? Math.min(1.2, .16 + n * .075) : 0;
      const baseX = data.x;
      const baseY = data.y;
      for (let i = 0; i < n; i++) {
        const t = n === 1 ? .5 : i / (n - 1);
        const angle = -spread / 2 + spread * t;
        const dir = f.facing;
        this.spawnProjectile(f, Object.assign({}, data, {
          x: baseX,
          y: baseY + (n > 1 ? (t - .5) * Math.min(32, n * 4) : 0),
          vx: Math.cos(angle) * speed * dir,
          vy: Math.sin(angle) * speed,
          speed
        }));
      }
    }

    spawnOrbit(f, s, power, mods, type, slot) {
      // v22: 技能弹道 also works for orbiting projectiles.
      const count = Math.max(1, Math.min(60, this.shotCount(f, slot, s.projectileCount || 1, mods)));
      const duration = Math.max(.2, Number(s.effectDuration) || 2);
      const amp = mods.filter((m) => m.id === 'amp').reduce((n, m) => n + Number(m.value || 0), 0);
      const orbit = {
        id: 'orb_' + Math.random().toString(36).slice(2, 8),
        ownerId: f.id, team: f.team, slot: slot || 'skill2',
        x: f.x, y: f.y - f.h * .55, facing: f.facing,
        count, launched: 0, removed: 0, age: 0, duration,
        radius: Math.max(102, f.w * 1.1 + Math.min(96, count * 2.6)),
        startAngle: -Math.PI / 2,
        alive: Array.from({ length: count }, () => true),
        shape: s.projectileShape || 'knife',
        size: (s.projectileSize || 9) * (1 + amp / 180),
        speed: Math.max(200, Number(s.projectileSpeed) || 1000),
        damage: power, mods: mods || [], type,
        color: (type && type.color) || f.char.accent,
        destroysProjectiles: !!s.projectileBreaks,
        destructible: s.projectileBreakable !== false,
        nextLaunchAt: 0, launching: false,
        label: s.name
      };
      this.orbits.push(orbit);
      this.emit({ type: 'orbitStart', x: orbit.x, y: orbit.y, radius: orbit.radius, count, color: orbit.color, fighterId: f.id });
    }

    updateOrbits(dt) {
      for (let i = this.orbits.length - 1; i >= 0; i--) {
        const o = this.orbits[i];
        o.age += dt;
        if (!o.alive) o.alive = Array.from({ length: o.count || 1 }, () => true);
        const owner = this.getFighter(o.ownerId);
        if (owner && !owner.dead) {
          o.x = owner.x;
          o.y = owner.y - owner.h * .55;
          o.facing = owner.facing;
        }
        // v21: 福音's 环星祈愿. The meteors do not damage bodies while they
        // orbit; they intercept hostile projectiles, heal the caster and shave
        // skill 1's cooldown, then all launch along their current tangent.
        if (o.gospel) {
          if (o.age < o.duration) {
            let blocked = 0;
            for (let idx = 0; idx < o.count; idx++) {
              if (o.alive[idx] === false) continue;
              const a = (o.startAngle || -Math.PI / 2) + (idx / o.count) * Math.PI * 2 + this.time * 3.4;
              const kx = o.x + Math.cos(a) * o.radius;
              const ky = o.y + Math.sin(a) * o.radius * .55;
              const kr = Math.max(7, o.size * 1.1);
              for (const p of this.projectiles) {
                if (!p || p.gone || p.beam || !this.hostileTeams(o.team, p.team)) continue;
                if (p.destructible === false) continue;
                const dx = p.x - kx, dy = p.y - ky;
                if (dx * dx + dy * dy > (kr + p.r) * (kr + p.r)) continue;
                this.breakProjectile(p);
                blocked += 1;
                if (owner && !owner.dead) {
                  this.heal(owner, o.blockHeal, 'skill', false);
                  const base = Math.max(.2, Number(owner.char.skills.skill1 && owner.char.skills.skill1.cooldown) || 1);
                  owner.cooldowns.skill1 = Math.max(0, (Number(owner.cooldowns.skill1) || 0) - base * o.blockCdrPct / 100);
                  this.emit({
                    type: 'gospelBlock', x: kx, y: ky, color: o.color,
                    fighterId: owner.id, heal: o.blockHeal, cdr: o.blockCdrPct
                  });
                }
                break;
              }
            }
            if (blocked) this.projectiles = this.projectiles.filter((p) => !p.gone);
            continue;
          }
          // Duration over: launch every remaining meteor along the tangent of
          // its orbit. This is one volley, not the generic one-by-one launch.
          for (let idx = 0; idx < o.count; idx++) {
            if (o.alive[idx] === false) continue;
            const a = (o.startAngle || -Math.PI / 2) + (idx / o.count) * Math.PI * 2 + this.time * 3.4;
            const kx = o.x + Math.cos(a) * o.radius;
            const ky = o.y + Math.sin(a) * o.radius * .55;
            let tx = -Math.sin(a), ty = Math.cos(a) * .55;
            const len = Math.max(.001, Math.hypot(tx, ty));
            tx /= len; ty /= len;
            this.spawnProjectile(owner || { id: o.ownerId, team: o.team, facing: o.facing, char: { accent: o.color } }, {
              x: kx, y: ky, vx: tx * o.speed, vy: ty * o.speed, speed: o.speed,
              damage: o.damage, range: Math.max(this.arenaW, 1200), mods: o.mods,
              color: o.color, size: o.size, shape: 'meteor', label: o.label || '环星祈愿',
              skillKey: o.slot, type: o.type, normal: false,
              destroysProjectiles: false, destructible: true
            });
          }
          this.emit({ type: 'gospelLaunch', x: o.x, y: o.y, color: o.color, count: o.count, fighterId: o.ownerId });
          this.orbits.splice(i, 1);
          continue;
        }
        if (o.age < o.duration) {
          // While the ring is up, every live blade is a real hitbox.
          // Touching one consumes it; the rest keep circling.
          if (owner && !owner.dead) {
            for (let idx = 0; idx < o.count; idx++) {
              if (!o.alive[idx] || idx < (o.launched || 0)) continue;
              const a = (o.startAngle || -Math.PI / 2) + (idx / o.count) * Math.PI * 2 + this.time * 1.6;
              const kx = o.x + Math.cos(a) * o.radius;
              const ky = o.y + Math.sin(a) * o.radius * .55;
              const kr = Math.max(6, o.size * .8);
              for (const t of this.fighters) {
                if (t.dead || !this.hostileTeams(o.team, t.team)) continue;
                if (!circleRect(kx, ky, kr, rectOf(t))) continue;
                this.hitFighter(owner, t, o.damage, {
                  color: o.color, mods: o.mods, type: o.type,
                  control: o.type && o.type.id === 'control',
                  sourceX: kx, slot: o.slot, skillName: o.label,
                  ignoreIframes: true, noKnockback: true,
                  // A 30-blade ring is a knife storm, not a combo: touching it
                  // costs health but must not lock the victim in place.
                  chip: true
                });
                o.alive[idx] = false;
                o.removed = (o.removed || 0) + 1;
                this.emit({ type: 'orbitHit', x: kx, y: ky, color: o.color, fighterId: o.ownerId });
                break;
              }
            }
          }
          if (o.alive.every((v) => !v)) {
            this.orbits.splice(i, 1);
            continue;
          }
          continue;
        }
        if (!o.launching) {
          o.launching = true;
          o.nextLaunchAt = this.time;
        }
        if (this.time + 1e-6 < o.nextLaunchAt) continue;
        while (o.launched < o.count && !o.alive[o.launched]) o.launched++;
        if (o.launched >= o.count) {
          this.orbits.splice(i, 1);
          continue;
        }
        const a = o.startAngle + (o.launched / o.count) * Math.PI * 2;
        const sx = o.x + Math.cos(a) * o.radius;
        const sy = o.y + Math.sin(a) * o.radius * .55;
        const shooter = owner || { id: o.ownerId, team: o.team, facing: o.facing, char: { accent: o.color } };
        this.spawnProjectile(shooter, {
          x: sx, y: sy, damage: o.damage, range: Math.max(1200, this.arenaW * 1.6),
          mods: o.mods, color: o.color, speed: o.speed, size: o.size, shape: o.shape,
          label: o.label, skillKey: o.slot, type: o.type, normal: false, chip: true,
          destroysProjectiles: o.destroysProjectiles, destructible: o.destructible,
          vx: o.facing * o.speed, vy: 0
        });
        o.alive[o.launched] = false;
        o.launched++;
        o.nextLaunchAt = this.time + .032;
        if (o.launched >= o.count) this.orbits.splice(i, 1);
      }
    }

    spawnBarrage(f, s, power, mods, type, slot) {
      // v22: 技能弹道 also works for edge / top barrages.
      const count = Math.max(1, Math.min(300, this.shotCount(f, slot, s.projectileCount || 1, mods)));
      const interval = Math.max(.02, Math.min(1, Number(s.barrageInterval) || .05));
      const amp = mods.filter((m) => m.id === 'amp').reduce((n, m) => n + Number(m.value || 0), 0);
      this.barrages.push({
        id: 'bar_' + Math.random().toString(36).slice(2, 8),
        ownerId: f.id, team: f.team, slot: slot || 'ultimate', count, launched: 0,
        nextAt: this.time, interval,
        speed: Math.max(200, Number(s.projectileSpeed) || 1000),
        size: (s.projectileSize || 8) * (1 + amp / 180),
        shape: s.projectileShape || 'knife',
        damage: power, mods: mods || [], type,
        color: (type && type.color) || f.char.accent,
        destroysProjectiles: !!s.projectileBreaks,
        destructible: s.projectileBreakable !== false,
        from: s.barrageFrom === 'top' ? 'top' : 'edges',
        label: s.name
      });
      this.emit({ type: 'barrageStart', x: f.x, y: f.y - f.h, count, color: f.char.accent, fighterId: f.id });
    }

    updateBarrages(dt) {
      for (let i = this.barrages.length - 1; i >= 0; i--) {
        const b = this.barrages[i];
        if (this.time + 1e-6 < b.nextAt) continue;
        if (b.launched >= b.count) { this.barrages.splice(i, 1); continue; }
        const owner = this.getFighter(b.ownerId);
        const targets = this.fighters.filter((t) => !t.dead && this.hostileTeams(b.team, t.team));
        const target = targets.sort((a, c) => (owner ? Math.abs(a.x - owner.x) : 0) - (owner ? Math.abs(c.x - owner.x) : 0))[0] || null;
        let sx, sy;
        if (b.from === 'top') {
          // v13: the Newleaf Ninja's knife rain falls from above the screen
          // instead of streaming in from the four edges of the stage.
          sx = 30 + Math.random() * Math.max(60, this.arenaW - 60);
          sy = -42 - Math.random() * 36;
        } else {
          const fromLeft = Math.random() < .5;
          sx = fromLeft ? -30 : this.arenaW + 30;
          sy = 70 + Math.random() * Math.max(40, this.arenaH - 140);
        }
        const tx = target ? target.x : this.arenaW / 2;
        const ty = target ? target.y - target.h * .5 : this.arenaH / 2;
        let dx = tx - sx, dy = ty - sy;
        const len = Math.max(1, Math.hypot(dx, dy));
        dx /= len; dy /= len;
        this.spawnProjectile(owner || { id: b.ownerId, team: b.team, facing: 1, char: { accent: b.color } }, {
          x: sx, y: sy, damage: b.damage, range: Math.max(1800, this.arenaW * 2.1),
          mods: b.mods, color: b.color, speed: b.speed, size: b.size, shape: b.shape,
          label: b.label, skillKey: b.slot, type: b.type, normal: false,
          // The barrage fires 20 knives a second: damage only, no lockdown.
          chip: true,
          destroysProjectiles: b.destroysProjectiles, destructible: b.destructible,
          vx: dx * b.speed, vy: dy * b.speed
        });
        b.launched++;
        b.nextAt += b.interval;
        if (b.launched >= b.count) this.barrages.splice(i, 1);
      }
    }

    frontRect(f, reach, extraHeight) {
      const left = f.facing > 0 ? f.x - f.w * .1 : f.x - reach;
      const right = f.facing > 0 ? f.x + reach : f.x + f.w * .1;
      return {
        left: Math.min(left, right), right: Math.max(left, right),
        top: f.y - f.h - (extraHeight || 8), bottom: f.y + 8
      };
    }
    hostilesInRect(f, rect) {
      return this.fighters.filter((t) => !t.dead && this.hostile(f, t) && overlap(rect, rectOf(t)));
    }
    // v20: resolve a fighter's team tag to its group (allies share a group).
    // Legacy modes have no map and therefore every tag is its own group.
    groupOf(f) {
      if (!f) return '';
      if (!this.teamGroups) return f.team || f.id;
      return this.teamGroups[f.team] || f.team || f.id;
    }
    groupLabel(group) {
      if (!group) return '';
      const m = /^team(\d+)$/.exec(group);
      if (m) {
        const t = D.CUSTOM_TEAM_MAP[Number(m[1])];
        return t ? t.name : group;
      }
      if (/^solo\d+$/.test(group)) return '单人';
      return group;
    }
    groupsAlive() {
      const map = new Map();
      this.fighters.forEach((f) => {
        if (f.dead) return;
        const g = this.groupOf(f);
        if (!map.has(g)) map.set(g, []);
        map.get(g).push(f);
      });
      return map;
    }
    hostile(a, b) {
      if (!a || !b || a === b) return false;
      return this.hostileTeams(a.team, b.team);
    }
    hostileTeams(a, b) {
      if (!a || !b) return false;
      if (a === b) return false;
      // Legacy modes did not have allies, so every distinct tag was hostile.
      // 对战位 supplies a team -> group map: two seats in the same group are
      // allies, two different groups are enemies, and anything outside the map
      // (wild minions) stays hostile to everyone.
      if (this.teamGroups) {
        const ga = this.teamGroups[a];
        const gb = this.teamGroups[b];
        if (ga && gb) return ga !== gb;
      }
      return true;
    }
    hitMinionsInRect(f, rect, damage, color) {
      this.minions.forEach((m) => {
        if (m.dead || !this.hostileTeams(f.team, m.team)) return;
        if (overlap(rect, { left: m.x - m.w / 2, right: m.x + m.w / 2, top: m.y - m.h, bottom: m.y })) this.damageMinion(f, m, damage, color);
      });
    }

    hitFighter(attacker, target, baseDamage, opts) {
      if (!target || target.dead) return 0;
      const dealt = this.damageFighter(attacker, target, baseDamage, opts);
      if (dealt > 0 || opts.forceEffects) {
        this.applyHitMods(attacker, target, opts.mods || [], Object.assign({}, opts, { dealt }));
        if (opts.control) this.applySlow(target, 25, 1.5);
        this.triggerPassives(attacker, 'onHit', { target, damage: dealt, slot: opts.slot, skillName: opts.skillName });
      }
      return dealt;
    }

    applyHitMods(attacker, target, mods, opts) {
      (mods || []).forEach((m) => {
        const v = Number(m.value) || 0;
        switch (m.id) {
          case 'dot': this.applyDot(target, v, D.traitDuration(m) || 3.5, attacker.id); break;
          case 'dotAmp': this.applyDotAmp(target, v, D.traitDuration(m) || 2.5); break;
          case 'stun': this.applyStun(target, v); break;
          case 'slow': this.applySlow(target, v, D.traitDuration(m) || 2.5); break;
          case 'slowAtk': this.applySlowAtk(target, v, D.traitDuration(m) || 3); break;
          case 'pull': this.pull(target, opts.sourceX != null ? opts.sourceX : attacker.x, v); break;
          case 'lifesteal': if (opts.dealt > 0) this.heal(attacker, opts.dealt * v / 100, 'lifesteal'); break;
          case 'cdr': this.reduceCooldowns(attacker, v, opts.slot); break;
          case 'refresh': this.refreshSkills(attacker, m.targets, opts.slot); break;
          case 'break': this.breakTerrain(target.x, target.y - target.h * .35, v, mods); break;
          case 'amp':
            // The starburst is part of the amp package; a chip hit only shows
            // the burst, because a knife storm must never take control.
            if (!opts.chip) this.applyStun(target, .18);
            this.emit({ type: 'ampBurst', x: target.x, y: target.y - target.h * .5, color: '#ffb35c' });
            break;
          default: break;
        }
      });
    }

    /* ---------------------------- damage ---------------------------- */
    damageFighter(source, target, rawDamage, opts) {
      opts = opts || {};
      if (!target || target.dead) return 0;
      // 仙人球 is a passive prick, not an attack: it lands even while the
      // attacker is enjoying i-frames from its own swing (向死而生), which is
      // why it carries its own ignoreInvuln flag instead of abusing
      // ignoreIframes (that one also bypasses the post-hit window and would
      // change how multi-hit skills behave).
      if (this.time < target.invulnUntil && !opts.ignoreInvuln) {
        this.emit({ type: 'immune', x: target.x, y: target.y - target.h * .6, color: '#aef6eb', targetId: target.id });
        return 0;
      }
      if (!opts.ignoreIframes && !target.dummy && this.time < target.hurtInvulnUntil) return 0;
      // A real incoming attack, even if armour, a shield or a 0-damage hitbox
      // brings the final number to zero. DoT ticks and reflected thorns are not
      // attacks for 杀死命运's purpose.
      const incomingAttack = !opts.isDot && !opts.reflected && !!source && source !== target && this.hostile(source, target);
      let dmg = Math.max(0, Number(rawDamage) || 0);
      // v21: 力量 adds 1 flat damage per point to every direct hit. DoT ticks,
      // reflected thorns and self-damage are explicitly excluded.
      if (!opts.isDot && !opts.reflected && source && source !== target) {
        dmg += Math.max(0, Number(source.strength) || 0);
      }
      // The Ronin's ultimate grants a flat damage reduction for its whole
      // duration. It is separate from the armour curve, so it always scales
      // the incoming hit before the normal DR / shield checks.
      if (target.roninUlt && this.time < target.roninUlt.until) dmg *= RONIN_ULT_DR_MUL;
      if (!opts.trueDamage) {
        // DR sources do not stack: only the strongest source applies.
        const rawDr = Math.max(Number(target.static.dr) || 0, target.drUntil > this.time ? (Number(target.drTimedAmount) || 0) : 0);
        const dr = clamp(D.drPercent(rawDr) / 100, 0, .5);
        dmg *= (1 - dr);
        // 护盾吸取: a flat extra reduction that only exists while the shield
        // is still standing. It is checked before this hit eats the shield.
        const shieldDr = Number(target.static && target.static.shieldDr) || 0;
        if (shieldDr > 0 && target.shield > 0) dmg *= (1 - clamp(shieldDr, 0, 90) / 100);
        // 旧相片: half of the missing-health ratio as its own damage-reduction
        // multiplier. At 1 HP that is 50%; it is deliberately not part of the
        // armour curve so it does not compete with the other DR sources.
        const photoDr = this.oldPhotoReduction(target);
        if (photoDr > 0) dmg *= (1 - photoDr);
      }
      let shieldHit = 0;
      if (target.shield > 0 && !opts.ignoreShield) {
        shieldHit = Math.min(target.shield, dmg);
        target.shield -= shieldHit;
        dmg -= shieldHit;
      }
      const before = target.hp;
      if (!target.dummy) target.hp = Math.max(0, target.hp - dmg);
      const lost = target.dummy ? dmg : before - target.hp;
      const total = lost + shieldHit;
      if (total <= 0) {
        this.emit({ type: 'immune', x: target.x, y: target.y - target.h * .6, color: '#aef6eb', targetId: target.id });
        if (incomingAttack && !target.dummy) this.applyIncomingHitPassives(target, source);
        return 0;
      }
      if (!target.dummy) {
        // Damage-over-time ticks are not real hits: they must not grant
        // hurt invincibility or hitstun, or a pile of 余臭 stacks would keep
        // the target permanently immune to the character's own direct hits.
        if (!opts.isDot) {
          if (this.hurtInvuln > 0) target.hurtInvulnUntil = Math.max(target.hurtInvulnUntil, this.time + this.hurtInvuln);
          // "Chip" hits are the small, very fast ones — the 150-knife barrage
          // and the orbiting blades. They still deal damage, but they must
          // never stagger or knock back: at 15+ hits per second the 0.14 s
          // hitstun would be refreshed continuously, and the victim could not
          // move or act for the whole barrage. They still flash.
          if (!opts.chip) {
            target.hitstunUntil = Math.max(target.hitstunUntil, this.time + .14);
            if (!opts.noKnockback) {
              const dir = opts.dir != null ? opts.dir : sign(target.x - (source ? source.x : target.x)) || 1;
              const kb = (opts.knockback != null ? opts.knockback : 130) * (source && source.char.form === 'golem' ? 1.1 : 1);
              target.vx += dir * kb;
              if (target.grounded) target.vy -= kb * .26;
              target.action = 'hurt'; target.actionTime = 0;
            }
          }
        }
        target.hurtFlash = opts.chip ? .12 : .3;
      } else {
        target.hurtFlash = .18;
      }
      target.stats.damageTaken += total;
      if (source && source.stats) {
        source.stats.damageDealt += total;
        source.stats.hits = (source.stats.hits || 0) + 1;
        source.stats.maxHit = Math.max(source.stats.maxHit || 0, total);
        const slot = opts.slot || 'other';
        if (!source.stats.damageBySlot) source.stats.damageBySlot = {};
        source.stats.damageBySlot[slot] = (source.stats.damageBySlot[slot] || 0) + total;
      }
      if (source && source !== target && source.static && source.static.lifesteal > 0) {
        this.heal(source, total * source.static.lifesteal / 100, 'lifesteal', true);
      }
      if (source && source !== target && source.static && source.static.normalLifesteal > 0 && opts.slot === 'normal') {
        this.heal(source, total * source.static.normalLifesteal / 100, 'normalLifesteal', true);
      }
      if (opts.isDot && source && source !== target && source.static
        && source.static.ultDotHeal > 0 && source.ultUntil > this.time) {
        // 回环之物: during the ultimate, part of every DoT tick returns as
        // healing. Each tick is rounded up.
        this.heal(source, Math.ceil(total * source.static.ultDotHeal / 100), 'dotLifesteal', true);
      }
      if (!opts.isDot && !opts.reflected && source && source !== target && source.static && source.static.dotEchoPct > 0) {
        // The lingering damage is based on the full attack value, and its
        // ticks bypass shields.
        const echo = total * source.static.dotEchoPct / 100;
        if (echo > 0) this.applyDot(target, echo / 2.5, 2.5, source.id, { ignoreShield: true });
      }
      opts.dealt = total;
      this.emit({
        type: 'hit', x: target.x, y: target.y - target.h * .62, amount: Math.round(total), hpLost: Math.round(lost),
        shieldHit: Math.round(shieldHit), targetId: target.id, sourceId: source ? source.id : null,
        slot: opts.slot || 'other', color: opts.color || '#ffb37a', heavy: total >= 25, dot: !!opts.dot
      });
      this.shake = Math.max(this.shake, Math.min(9, 2 + total * .14));
      if (!opts.reflected && source && source !== target && target.static.thorns > 0) {
        const reflect = total * target.static.thorns / 100;
        this.emit({ type: 'thorns', x: target.x, y: target.y - target.h, color: '#ffb3b3' });
        this.damageFighter(target, source, reflect, { reflected: true, trueDamage: true, ignoreIframes: true, noKnockback: true, color: '#ffb3b3' });
      }
      // v19 relics. Both look at a real attack between two fighters (never at
      // DoT ticks or at damage that was itself reflected, so two 仙人球 can
      // never ping-pong forever).
      if (!opts.isDot && !opts.reflected && source && source !== target && this.hostile(source, target)) {
        this.applyRottenFruit(source, target);
        this.applyCactus(target, source);
      }
      if (!opts.isDot && !target.dummy) this.triggerPassives(target, 'onHurt', { attacker: source, damage: total });
      if (!target.dummy && target.hp <= 0) {
        this.die(target, source);
        return total;
      }
      // 杀死命运 triggers on every incoming attack, including one fully eaten
      // by a shield. It fires after the hit so the newly gained shield does not
      // absorb the same blow.
      if (incomingAttack && !target.dummy) this.applyIncomingHitPassives(target, source);
      return total;
    }

    oldPhotoReduction(f) {
      if (!f || !Array.isArray(f.relicData)) return 0;
      const has = f.relicData.some((r) => r && (r.id === 'relic_oldphoto' || r.special === 'oldPhoto'));
      if (!has) return 0;
      const ratio = clamp(1 - (Number(f.hp) || 0) / Math.max(1, Number(f.maxHp) || 1), 0, 1);
      return clamp(ratio * .5, 0, .5);
    }

    hasRelicSpecial(f, id, relicId) {
      return !!(f && Array.isArray(f.relicData)
        && f.relicData.some((r) => r && (r.special === id || (relicId && r.id === relicId))));
    }

    // 腐烂水果: 命中敌方或被敌方命中时, the other side loses 10% attack
    // speed and 20% move speed for three seconds. One rule covers both halves
    // of the wording: whichever of the two carries the fruit is the source of
    // the rot, and the fighter on the other end of the exchange is the one
    // that actually takes the debuff.
    applyRottenFruit(a, b) {
      if (!a || !b || a === b) return;
      const hit = this.hasRelicSpecial(a, 'rottenFruit', 'relic_rottenfruit') ? b
        : this.hasRelicSpecial(b, 'rottenFruit', 'relic_rottenfruit') ? a : null;
      if (!hit || hit.dead) return;
      const dur = Math.max(.5, Number(BOLAN.rottenDuration) || 3);
      this.applySlowAtk(hit, BOLAN.rottenAtkSlow, dur);
      this.applySlow(hit, BOLAN.rottenMoveSlow, dur);
      this.emit({
        type: 'relicProc', relic: 'rottenFruit', x: hit.x, y: hit.y - hit.h * .7,
        color: '#9acd32', fighterId: hit.id, label: '腐烂水果'
      });
    }

    // 仙人球: 被敌方命中时, deal one point of true damage back. It is a real
    // reflected hit (it cannot be blocked by a shield flag) but it never
    // triggers another 仙人球 or a 腐烂水果 exchange, which keeps two cacti
    // from looping.
    applyCactus(holder, attacker) {
      if (!holder || !attacker || holder === attacker || holder.dead) return;
      if (!this.hasRelicSpecial(holder, 'cactus', 'relic_cactus')) return;
      const amount = Math.max(0, Number(BOLAN.cactusReflect) || 1);
      if (amount <= 0) return;
      this.emit({
        type: 'relicProc', relic: 'cactus', x: holder.x, y: holder.y - holder.h * .7,
        color: '#7fc98b', fighterId: holder.id, label: '仙人球'
      });
      this.damageFighter(holder, attacker, amount, {
        reflected: true, trueDamage: true, ignoreIframes: true, ignoreInvuln: true,
        ignoreShield: true, noKnockback: true, color: '#7fc98b'
      });
    }

    applyIncomingHitPassives(f, source) {
      if (!f || f.dead) return;
      // Read the mods from every collected source rather than the always-on
      // accumulator: that way a player can put 受击回复 / 受击护盾 on a passive
      // with a different trigger and still get the documented behaviour.
      let heal = 0, ward = 0;
      (f.sources || []).forEach((src) => {
        (src.mods || []).forEach((m) => {
          if (m.id === 'hitHeal') heal += Math.max(0, Number(m.value) || 0);
          else if (m.id === 'hitShield') ward += Math.max(0, Number(m.value) || 0);
        });
      });
      if (heal <= 0 && ward <= 0) return;
      if (heal > 0) this.heal(f, heal, 'passive', true);
      if (ward > 0) this.addShield(f, ward, 'passive', true);
      if (this.time - (f.boxerGuardFxAt || 0) > .18) {
        f.boxerGuardFxAt = this.time;
        this.emit({
          type: 'boxerGuard', x: f.x, y: f.y - f.h * .55,
          color: f.char.accent, fighterId: f.id, heal, shield: ward
        });
      }
    }

    // Health the fighter pays themselves (自伤 / 锈蚀活塞). This is
    // deliberately not routed through damageFighter: it must ignore the
    // fighter's own invincibility, must not eat shields or grant hurt
    // invincibility, but damage reduction of every kind still applies.
    damageSelf(f, rawDamage, opts) {
      opts = opts || {};
      if (!f || f.dead) return 0;
      let dmg = Math.max(0, Number(rawDamage) || 0);
      if (dmg <= 0) return 0;
      if (f.roninUlt && this.time < f.roninUlt.until) dmg *= RONIN_ULT_DR_MUL;
      const rawDr = Math.max(Number(f.static && f.static.dr) || 0, f.drUntil > this.time ? (Number(f.drTimedAmount) || 0) : 0);
      dmg *= (1 - clamp(D.drPercent(rawDr) / 100, 0, .5));
      const shieldDr = Number(f.static && f.static.shieldDr) || 0;
      if (shieldDr > 0 && f.shield > 0) dmg *= (1 - clamp(shieldDr, 0, 90) / 100);
      const applied = Math.min(Math.max(0, f.hp - 1), dmg);
      if (applied <= 0) return 0;
      f.hp = Math.max(1, f.hp - applied);
      f.hurtFlash = Math.max(f.hurtFlash || 0, .18);
      this.emit({
        type: 'selfDamage', x: f.x, y: f.y - f.h,
        amount: Math.max(1, Math.round(applied)), raw: Math.round(dmg * 10) / 10,
        fighterId: f.id, source: opts.source || 'self', slot: opts.slot || null
      });
      return applied;
    }

    damageMinion(source, m, rawDamage, color) {
      if (!m || m.dead) return;
      const dmg = Math.max(0, Number(rawDamage) || 0) + Math.max(0, Number(source && source.strength) || 0);
      m.hp -= dmg;
      m.hurtFlash = .2;
      m.vx += sign(m.x - (source ? source.x : m.x)) * 60;
      this.emit({ type: 'hit', x: m.x, y: m.y - m.h * .6, amount: Math.round(dmg), targetId: m.id, color: color || '#ffb37a', minion: true, shieldHit: 0 });
      if (source && source.stats) source.stats.damageDealt += dmg;
      if (source) this.triggerPassives(source, 'onHit', { target: null, damage: dmg, minion: true });
      if (m.hp <= 0) {
        m.dead = true;
        this.emit({ type: 'minionDeath', x: m.x, y: m.y - m.h * .5, color: m.color });
        if (source) {
          source.stats.kills++;
          this.triggerPassives(source, 'onKill', { target: null });
        }
      }
    }

    /* ---------------------------- 力量 / Strength ---------------------------- */
    alliedFighters(f) {
      if (!f) return [];
      return this.fighters.filter((t) => !t.dead && !this.hostileTeams(f.team, t.team));
    }

    addStrength(f, amount) {
      if (!f || f.dead) return 0;
      const add = Math.max(0, Math.round(Number(amount) || 0));
      if (!add) return 0;
      const before = Number(f.strength) || 0;
      f.strength = Math.min(999, before + add);
      const gained = f.strength - before;
      if (gained > 0) {
        this.emit({
          type: 'strength', x: f.x, y: f.y - f.h, color: '#ffd36e',
          fighterId: f.id, amount: gained, value: f.strength
        });
      }
      return gained;
    }

    addTeamStrength(f, amount) {
      if (!f) return;
      const allies = this.alliedFighters(f);
      allies.forEach((t) => this.addStrength(t, amount));
      this.emit({
        type: 'prayer', x: f.x, y: f.y - f.h * 1.2, color: f.char.accent,
        fighterId: f.id, amount: Math.max(0, Math.round(Number(amount) || 0)),
        allies: allies.length, label: '祈祷'
      });
    }

    heal(f, amount, source, silent) {
      if (!f || f.dead || amount <= 0) return 0;
      // v20: 生命回复效率 is applied at the single point where health is
      // actually restored, so every source (heal skills, lifesteal, regen,
      // terrain moss, the boxer's ultimate) benefits and none can forget it.
      const boost = 1 + Math.max(0, Number(f.static && f.static.healBoostPct) || 0) / 100;
      const real = Math.min(f.maxHp - f.hp, amount * boost);
      if (real <= 0) return 0;
      f.hp += real;
      f.stats.healing += real;
      if (!silent && real >= .8) this.emit({ type: 'heal', x: f.x, y: f.y - f.h * .55, amount: Math.round(real), color: '#8cf7a5', fighterId: f.id, source });
      return real;
    }

    addShield(f, amount, source, silent) {
      if (!f || f.dead || amount <= 0) return;
      const before = f.shield;
      f.shield = Math.min(f.maxHp * 1.5, f.shield + amount);
      const gained = f.shield - before;
      f.stats.shieldGiven += gained;
      if (!silent && gained > .5) this.emit({ type: 'shield', x: f.x, y: f.y - f.h * .55, amount: Math.round(gained), color: '#7ee3f2', fighterId: f.id, source });
    }

    applyStun(target, duration) {
      if (!target || target.dead) return;
      target.stunUntil = Math.max(target.stunUntil, this.time + duration);
      target.action = 'hurt';
      this.emit({ type: 'status', status: 'stun', x: target.x, y: target.y - target.h * 1.04, color: '#ffd166', fighterId: target.id, label: '眩晕', value: duration });
    }
    applySlow(target, pct, duration) {
      if (!target || target.dead) return;
      target.slowAmount = Math.max(target.slowAmount, pct);
      target.slowUntil = Math.max(target.slowUntil, this.time + duration);
      this.emit({ type: 'status', status: 'slow', x: target.x, y: target.y - target.h * .7, color: '#87cfff', fighterId: target.id, label: '减速', value: pct });
    }
    applySlowAtk(target, pct, duration) {
      if (!target || target.dead) return;
      target.slowAtkAmount = Math.max(target.slowAtkAmount, pct);
      target.slowAtkUntil = Math.max(target.slowAtkUntil, this.time + duration);
      this.emit({ type: 'status', status: 'slowAtk', x: target.x, y: target.y - target.h * .8, color: '#9aa0c6', fighterId: target.id, label: '攻速降低', value: pct });
    }
    applyHaste(f, pct, duration) {
      if (!f || f.dead) return;
      f.hasteAmount = Math.max(f.hasteAmount, pct);
      f.hasteUntil = Math.max(f.hasteUntil, this.time + duration);
      this.emit({ type: 'status', status: 'haste', x: f.x, y: f.y - f.h, color: '#ffe46b', fighterId: f.id, label: '攻速增加', value: pct });
    }
    applySpeedBoost(f, pct, duration, opts) {
      if (!f || f.dead) return;
      opts = opts || {};
      f.speedAmount = Math.max(f.speedAmount || 0, pct);
      f.speedUntil = Math.max(f.speedUntil || 0, this.time + duration);
      this.emit({
        type: 'status', status: opts.status || 'speedBoost', x: f.x, y: f.y - f.h,
        color: opts.color || '#7fe6d2', fighterId: f.id,
        label: opts.label || '移速增加', value: pct
      });
    }
    applyDot(target, dps, duration, sourceId, opts) {
      if (!target || target.dead || dps <= 0) return;
      opts = opts || {};
      if (!Array.isArray(target.dotStacks)) target.dotStacks = [];
      target.dotStacks.push({
        dps: Math.max(0, Number(dps) || 0),
        until: this.time + Math.max(.2, Number(duration) || 2.5),
        next: this.time + .5,
        sourceId: sourceId || null,
        ignoreShield: !!opts.ignoreShield
      });
      // Keep the UI and the remote snapshot bounded; old stacks expire quickly.
      if (target.dotStacks.length > 30) target.dotStacks.splice(0, target.dotStacks.length - 30);
      this.syncDot(target);
      this.emit({ type: 'status', status: 'dot', x: target.x, y: target.y - target.h * .7, color: '#ff8a5b', fighterId: target.id, label: '持续伤害 ×' + target.dotStacks.length, value: dps });
    }
    applyDotAmp(target, pct, duration) {
      if (!target || target.dead) return;
      target.dotVulnPct = Math.max(target.dotVulnPct || 0, Math.max(0, Number(pct) || 0));
      target.dotVulnUntil = Math.max(target.dotVulnUntil || 0, this.time + Math.max(.2, Number(duration) || 2.5));
      this.emit({ type: 'status', status: 'dotAmp', x: target.x, y: target.y - target.h * .7, color: '#b7ff4a', fighterId: target.id, label: '持续伤害 +' + Math.round(pct) + '%', value: pct });
    }
    syncDot(f) {
      if (!Array.isArray(f.dotStacks)) f.dotStacks = [];
      f.dotStacks = f.dotStacks.filter((s) => s.until > this.time);
      f.dotDps = f.dotStacks.reduce((n, s) => n + s.dps, 0);
      f.dotUntil = f.dotStacks.reduce((n, s) => Math.max(n, s.until), 0);
      f.dotNext = f.dotStacks.length ? Math.min(...f.dotStacks.map((s) => s.next)) : 0;
    }
    updateDot(f, dt) {
      if (f.dead) return;
      if (!Array.isArray(f.dotStacks)) f.dotStacks = [];
      const vuln = f.dotVulnUntil >= this.time - 1e-6 ? 1 + (Number(f.dotVulnPct) || 0) / 100 : 1;
      for (const stack of f.dotStacks) {
        if (stack.until < this.time - .06) continue;
        // Include the tick exactly at the end of the 2.5s window, so a
        // 30%-of-100-damage echo really totals 30, not 24.
        while (this.time >= stack.next && stack.next <= stack.until + 1e-6) {
          const src = this.getFighter(stack.sourceId);
          // Round every tick up (with an epsilon so exact values do not jump).
          // A 5-damage filth throw used to tick for 0.3, which displayed as 0
          // and was ignored by the training DPS panel; each tick is now at
          // least one whole point, so the passive always visibly lands.
          const tick = Math.max(1, Math.ceil(stack.dps * .5 * vuln - 1e-9));
          this.damageFighter(src, f, tick, {
            isDot: true, trueDamage: true, ignoreShield: !!stack.ignoreShield, ignoreIframes: true,
            noKnockback: true, color: '#ff8a5b', dot: true
          });
          stack.next += .5;
          if (f.dead) { this.syncDot(f); return; }
        }
      }
      this.syncDot(f);
    }

    pull(target, originX, distance) {
      if (!target || target.dead) return;
      const dir = sign(originX - target.x);
      const dist = Math.min(Math.abs(originX - target.x), Number(distance) || 60);
      let moved = 0;
      while (moved < dist) {
        const step = Math.min(4, dist - moved) * dir;
        const ox = target.x;
        target.x += step;
        if (this.bodyCollidesSolid(target)) { target.x = ox; break; }
        moved += Math.abs(step);
      }
      target.vx += dir * 55;
      target.vy -= 15;
      this.emit({ type: 'pull', x: target.x, y: target.y - target.h * .4, color: '#a9d4ff', fighterId: target.id });
    }

    reduceCooldowns(f, pct, exclude) {
      if (!f || f.dead) return;
      let changed = false;
      ['skill1', 'skill2', 'ultimate'].forEach((slot) => {
        if (slot === exclude) return;
        if (f.cooldowns[slot] > 0) {
          const base = Math.max(.2, Number(f.char.skills[slot].cooldown) || 1);
          f.cooldowns[slot] = Math.max(0, f.cooldowns[slot] - base * (pct / 100));
          changed = true;
        }
      });
      if (changed) this.emit({ type: 'status', status: 'cdr', x: f.x, y: f.y - f.h, color: '#f4d06f', fighterId: f.id, label: '冷却缩减', value: pct });
    }
    refreshSkills(f, targets, exclude) {
      if (!f || f.dead) return;
      const list = Array.isArray(targets) && targets.length ? targets : ['skill1', 'skill2', 'dash'];
      const refreshed = [];
      list.forEach((slot) => {
        if (slot === exclude) return;
        if (slot === 'dash') {
          if (f.cooldowns.dash > 0) refreshed.push(slot);
          if (!f.dashCds) f.dashCds = { left: 0, right: 0, down: 0 };
          f.dashCds.left = 0;
          f.dashCds.right = 0;
          f.dashCds.down = 0;
          f.cooldowns.dash = 0;
          return;
        }
        if (f.cooldowns[slot] != null && f.cooldowns[slot] > 0) refreshed.push(slot);
        if (f.cooldowns[slot] != null) f.cooldowns[slot] = 0;
      });
      if (!refreshed.length) return;
      this.emit({ type: 'status', status: 'refresh', x: f.x, y: f.y - f.h, color: '#e2a8ff', fighterId: f.id, label: '技能刷新' });
    }
    refreshBasicSkills(f, exclude) {
      this.refreshSkills(f, ['skill1', 'skill2', 'dash'], exclude);
    }

    triggerPassives(f, trigger, ctx) {
      if (!f || f.dead) return;
      const sources = f.sources.filter((s) => s.trigger === trigger);
      if (!sources.length) return;
      ctx = ctx || {};
      // The character's own passive (not a relic's passive) owns the
      // per-passive 慢镜头 switch. A relic trigger still works normally but
      // never starts a close-up by itself.
      const charPassive = sources.find((s) => s.kind === 'passive' && s.mods && s.mods.length);
      if (charPassive) {
        this.triggerCinematic(f, 'passive', {
          label: charPassive.label || (f.char.passive && f.char.passive.name) || '被动',
          color: f.char.accent
        });
      }
      sources.forEach((src) => (src.mods || []).forEach((m) => this.applyPassiveMod(f, m, trigger, ctx)));
    }

    applyPassiveMod(f, m, trigger, ctx) {
      if (!m || !D.TRAIT_MAP[m.id]) return;
      const v = Number(m.value) || 0;
      const target = ctx.target || null;
      switch (m.id) {
        case 'heal': this.heal(f, v, 'passive'); break;
        case 'shield': this.addShield(f, v, 'passive'); break;
        case 'strength': this.addStrength(f, v); break;
        case 'teamStrength': this.addTeamStrength(f, v); break;
        case 'invuln':
          f.invulnUntil = Math.max(f.invulnUntil, this.time + v);
          this.emit({ type: 'status', status: 'invuln', x: f.x, y: f.y - f.h, color: '#9ff7e2', fighterId: f.id, label: '短暂无敌', value: v });
          break;
        case 'haste': this.applyHaste(f, v, D.traitDuration(m) || 3); break;
        case 'speedBoost': {
          const dur = D.traitDuration(m) || 2.5;
          // 御剑加速 gets a dedicated, much louder aura for its whole
          // duration; every other speed boost keeps the quiet generic look.
          if (f.charId === 'char_newleaf' || (f.char.passive && f.char.passive.name === '御剑加速')) {
            this.applySpeedBoost(f, v, dur, { status: 'newleafBoost', label: '御剑加速', color: '#d8ff5f' });
            f.newleafBoostUntil = Math.max(f.newleafBoostUntil || 0, this.time + dur);
          } else {
            this.applySpeedBoost(f, v, dur);
          }
          break;
        }
        case 'dr': {
          const dur = D.traitDuration(m) || 3;
          f.drTimedAmount = Math.max(f.drTimedAmount, v);
          f.drUntil = Math.max(f.drUntil, this.time + dur);
          this.emit({ type: 'status', status: 'dr', x: f.x, y: f.y - f.h, color: '#c5d1de', fighterId: f.id, label: '免伤', value: Math.round(D.drPercent(v)) });
          break;
        }
        case 'cdr': this.reduceCooldowns(f, v, ctx.slot); break;
        case 'refresh': this.refreshSkills(f, m.targets, ctx.slot); break;
        case 'lifesteal': if (ctx.damage > 0) this.heal(f, ctx.damage * v / 100, 'lifesteal'); break;
        case 'selfDamage':
          this.damageSelf(f, v, { source: 'passive', slot: ctx.slot });
          break;
        case 'castHeal':
          // 血符纹: only real skill casts count; the dash is a movement
          // action and must not heal.
          if (SKILL_SLOTS.includes(ctx.slot)) this.heal(f, v, 'passive');
          break;
        case 'displace':
          this.blink(f, -f.facing * v);
          f.afterimages.push({ x: f.x, at: this.time });
          this.emit({ type: 'dash', x: f.x, y: f.y, dir: -f.facing, color: f.char.accent, fighterId: f.id });
          break;
        case 'dot': if (target) this.applyDot(target, v, D.traitDuration(m) || 3.5, f.id); break;
        case 'stun': if (target) this.applyStun(target, v); break;
        case 'slow': if (target) this.applySlow(target, v, D.traitDuration(m) || 2.5); break;
        case 'slowAtk': if (target) this.applySlowAtk(target, v, D.traitDuration(m) || 3); break;
        case 'pull':
          if (target) this.pull(target, f.x, v);
          else { const near = this.nearestHostile(f); if (near) this.pull(near, f.x, v); }
          break;
        case 'break':
          if (target) this.breakTerrain(target.x, target.y - target.h * .3, v, []);
          else this.breakTerrain(f.x, f.y - f.h * .3, v, []);
          break;
        case 'create': this.createPlatform(f.x + f.facing * (f.w + 24), f.y, this.time + Math.max(2, v), 'passive'); break;
        case 'thorns':
          if (trigger === 'onHurt' && ctx.attacker && ctx.damage > 0) {
            this.damageFighter(f, ctx.attacker, ctx.damage * v / 100, { reflected: true, trueDamage: true, ignoreIframes: true, noKnockback: true, color: '#ffb3b3' });
          }
          break;
        // 奥义流星: on every skill cast, fire one small meteor at the nearest
        // enemy. Dash is a movement tool, not a skill, so it does not fire.
        case 'meteor': {
          if (!SKILL_SLOTS.includes(ctx.slot)) break;
          const sx = f.x + f.facing * f.w * .35;
          const sy = f.y - f.h * .58;
          const near = ctx.target || this.nearestHostile(f);
          let dx = f.facing, dy = 0;
          if (near) {
            const len = Math.max(1, Math.hypot(near.x - sx, (near.y - near.h * .5) - sy));
            dx = (near.x - sx) / len;
            dy = ((near.y - near.h * .5) - sy) / len;
          }
          const speed = 900;
          this.spawnProjectile(f, {
            x: sx, y: sy, vx: dx * speed, vy: dy * speed, speed,
            damage: v, size: 6, shape: 'star', color: '#ffb35c',
            label: '奥义流星', skillKey: ctx.slot, normal: false
          });
          this.emit({ type: 'meteor', x: sx, y: sy, color: '#ffb35c', fighterId: f.id });
          break;
        }
        // 折扣券: the skill that was just cast immediately gets part of its own
        // cooldown back (10% of that skill's base cooldown).
        case 'castCdr': {
          if (!SKILL_SLOTS.includes(ctx.slot)) break;
          const cd = Number(f.cooldowns[ctx.slot]) || 0;
          if (cd <= 0) break;
          const base = Math.max(.2, Number(f.char.skills[ctx.slot] && f.char.skills[ctx.slot].cooldown) || 1);
          f.cooldowns[ctx.slot] = Math.max(0, cd - base * v / 100);
          this.emit({ type: 'status', status: 'cdr', x: f.x, y: f.y - f.h, color: '#f4d06f', fighterId: f.id, label: '冷却缩减', value: v });
          break;
        }
        default: break;
      }
    }

    updatePeriodics() {
      this.fighters.forEach((f) => {
        if (f.dead || !f.periodic) return;
        f.periodic.forEach((p) => {
          if (this.time >= p.next) {
            p.next = this.time + Math.max(2, p.src.interval || 8);
            if (p.src.kind === 'passive' && p.src.mods && p.src.mods.length) {
              this.triggerCinematic(f, 'passive', { label: p.src.label || (f.char.passive && f.char.passive.name) || '被动', color: f.char.accent });
            }
            (p.src.mods || []).forEach((m) => this.applyPassiveMod(f, m, 'periodic', { target: this.nearestHostile(f) }));
          }
        });
      });
    }

    nearestHostile(f) {
      if (!f) return null;
      let best = null, bd = Infinity;
      this.fighters.forEach((t) => {
        if (t.dead || !this.hostile(f, t)) return;
        const d = Math.hypot(t.x - f.x, t.y - f.y);
        if (d < bd) { bd = d; best = t; }
      });
      return best;
    }

    /* ---------------------------- terrain actions ---------------------------- */
    breakTerrain(cx, cy, radiusCells, mods, silent) {
      const radius = Math.max(1, Number(radiusCells) || 1);
      const tx = Math.floor(cx / T), ty = Math.floor(cy / T);
      let removed = 0;
      const changes = [];
      for (let y = ty - radius; y <= ty + radius; y++) {
        for (let x = tx - radius; x <= tx + radius; x++) {
          if (Math.hypot(x - tx, y - ty) > radius + .25) continue;
          const id = this.tileAt(x, y);
          if (!id) continue;
          const m = this.traitMaterial(id);
          if (!m || !m.destructible) continue;
          this.setTile(x, y, null);
          removed++;
          changes.push({ x, y, color: m.topColor });
          this.tempTiles = this.tempTiles.filter((tt) => !(tt.x === x && tt.y === y));
        }
      }
      if (!silent && (removed || mods)) {
        this.emit({ type: 'terrainBreak', x: cx, y: cy, radius: radius * T, changes, color: '#d6a77a' });
        this.shake = Math.max(this.shake, Math.min(10, 3 + removed * .7));
      }
      return removed;
    }

    createPlatform(centerX, topY, expireAt, source) {
      const tx = Math.floor(centerX / T) - 1;
      const baseTy = Math.floor(topY / T);
      // Prefer the caster's foot row (bridge over a gap); if it is occupied,
      // raise the platform one or two rows so a ledge is actually created.
      let ty = baseTy;
      for (let attempt = 0; attempt < 3; attempt++) {
        const probe = baseTy - attempt;
        let free = 0;
        for (let i = 0; i < 3; i++) {
          const cx = tx + i;
          if (cx >= 0 && cx < this.arena.width && probe >= 0 && probe < this.arena.height && !this.tileAt(cx, probe)) free++;
        }
        if (free > 0) { ty = probe; break; }
      }
      let created = 0;
      const cells = [];
      for (let i = 0; i < 3; i++) {
        const x = tx + i;
        if (x < 0 || x >= this.arena.width || ty < 0 || ty >= this.arena.height) continue;
        if (this.tileAt(x, ty)) continue;
        this.setTile(x, ty, 'temp');
        this.tempTiles.push({ x, y: ty, expireAt });
        cells.push({ x, y: ty });
        created++;
      }
      if (created) {
        this.emit({ type: 'terrainCreate', x: centerX, y: ty * T, cells, color: '#9cf0c5', source });
        this.fighters.forEach((f) => {
          if (f.dead) return;
          let guard = 0;
          while (this.collidesRect(f.x - f.w / 2, f.y - f.h, f.w, f.h) && f.y > f.h && guard++ < 20) f.y -= 4;
        });
      }
      return created;
    }

    updateTempTiles() {
      if (!this.tempTiles.length) return;
      const keep = [];
      this.tempTiles.forEach((tt) => {
        if (this.time >= tt.expireAt) {
          if (this.tileAt(tt.x, tt.y) === 'temp') {
            this.setTile(tt.x, tt.y, null);
            this.emit({ type: 'terrainExpire', x: (tt.x + .5) * T, y: (tt.y + .5) * T, color: '#9cf0c5' });
          }
        } else keep.push(tt);
      });
      this.tempTiles = keep;
    }

    applyTerrain(f, dt) {
      if (f.dead) return;
      const support = f.supportMat || this.getSupportMat(f);
      if (support) {
        if (support.effect === 'heal') this.heal(f, (Number(support.effectValue) || 0) * dt, 'terrain', true);
        else if (support.effect === 'damage' && this.time >= f.nextHazardAt) {
          f.nextHazardAt = this.time + .65;
          this.damageFighter(null, f, Number(support.effectValue) || 8, { color: support.topColor, ignoreIframes: true, knockback: 80, dir: sign(f.vx) || 1 });
          this.emit({ type: 'hazard', x: f.x, y: f.y, color: support.topColor });
        }
      }
      let hazard = null;
      const r = this.tileRangeForBody(f);
      for (let y = r.y0; y <= r.y1 && !hazard; y++) {
        for (let x = r.x0; x <= r.x1; x++) {
          const id = this.tileAt(x, y);
          const m = id && this.traitMaterial(id);
          if (m && m.effect === 'damage') { hazard = m; break; }
        }
      }
      if (hazard && this.time >= f.nextHazardAt) {
        f.nextHazardAt = this.time + .65;
        this.damageFighter(null, f, Number(hazard.effectValue) || 8, { color: hazard.topColor, ignoreIframes: true, knockback: 100, dir: sign(f.x) || 1 });
        this.emit({ type: 'hazard', x: f.x, y: f.y, color: hazard.topColor });
      }
    }

    /* ---------------------------- contact ---------------------------- */
    updateContact(f) {
      if (f.static.contact <= 0 || f.dead) return;
      this.fighters.forEach((t) => {
        if (t.dead || !this.hostile(f, t) || !overlap(rectOf(f), rectOf(t))) return;
        const next = f.contactTicks[t.id] || 0;
        if (this.time < next) return;
        f.contactTicks[t.id] = this.time + .55;
        const dealt = this.damageFighter(f, t, f.static.contact, { color: f.char.accent, knockback: 80 });
        if (dealt > 0) {
          this.triggerPassives(f, 'onHit', { target: t, damage: dealt });
          this.emit({ type: 'contact', x: f.x, y: f.y - f.h * .4, color: f.char.accent });
        }
      });
      this.minions.forEach((m) => {
        if (m.dead || !this.hostileTeams(f.team, m.team)) return;
        if (!overlap(rectOf(f), { left: m.x - m.w / 2, right: m.x + m.w / 2, top: m.y - m.h, bottom: m.y })) return;
        const next = f.contactTicks[m.id] || 0;
        if (this.time < next) return;
        f.contactTicks[m.id] = this.time + .55;
        this.damageMinion(f, m, f.static.contact, f.char.accent);
      });
    }

    /* ---------------------------- projectiles & zones ---------------------------- */
    updateProjectiles(dt) {
      for (let i = this.projectiles.length - 1; i >= 0; i--) {
        const p = this.projectiles[i];
        // 矢量脉冲 is a lingering beam, not a traveling bullet. It runs its own
        // tick logic and is never removed by touching an enemy.
        if (p.beam) {
          if (!this.updateVectorBeam(p, dt)) this.projectiles.splice(i, 1);
          continue;
        }
        p.life -= dt;
        if (p.life <= 0) { this.projectiles.splice(i, 1); continue; }
        p.age = (p.age || 0) + dt;
        const stepX = p.vx * dt, stepY = p.vy * dt;
        p.x += stepX;
        p.y += stepY;
        if (p.maxDistance > 0) p.traveled = (p.traveled || 0) + Math.hypot(stepX, stepY);
        const owner = this.getFighter(p.ownerId);
        // 矢量升维: after VECTOR_RAY_TURN_DELAY seconds in flight, a normal
        // ray that has not hit anything may turn to face an enemy once. The
        // turn preserves speed and is available only while the ultimate is
        // still running; a ray that already turned never turns again.
        if (p.normal && !p.turned && p.age >= VECTOR_RAY_TURN_DELAY
          && owner && !owner.dead && this.isVectorKing(owner) && owner.vectorUltUntil > this.time) {
          const target = this.nearestHostileToPoint(p.team, p.x, p.y);
          if (target) {
            const speed = Math.max(1, Math.hypot(p.vx, p.vy) || p.speed || 880);
            const tx = target.x - p.x;
            const ty = (target.y - target.h * .5) - p.y;
            const len = Math.max(1, Math.hypot(tx, ty));
            p.vx = tx / len * speed;
            p.vy = ty / len * speed;
            p.speed = speed;
            p.turned = true;
            this.emit({ type: 'vectorRayTurn', x: p.x, y: p.y, color: p.color, fighterId: p.ownerId });
          }
        }
        // Terrain does not stop a flying projectile. It only disappears when
        // it touches a hostile target, or after it has spent a short grace
        // period outside the arena edge.
        let remove = false;
        for (const t of this.fighters) {
          if (t.dead || !this.hostileTeams(p.team, t.team)) continue;
          if (circleRect(p.x, p.y, p.r, rectOf(t))) {
            // 波塞冬之潮 keeps travelling through bodies and settles its
            // damage on a per-target interval instead of being consumed;
            // 镜海 additionally knocks the victim along the wave.
            if (p.pierceFighters) {
              if (!p.hitTicks) p.hitTicks = {};
              const next = Number(p.hitTicks[t.id]) || 0;
              if (this.time < next - 1e-6) continue;
              p.hitTicks[t.id] = this.time + Math.max(.1, Number(p.tickRate) || .35);
              // chip = damage without hitstun. 大招可以将敌人击退 asks for the
              // shove explicitly, so the push is applied here instead of
              // through the normal knockback path (which would also lock the
              // victim in hitstun every 0.35 s).
              const dealt = this.hitFighter(owner, t, p.damage, {
                color: p.color, mods: p.mods, type: p.type, sourceX: p.x, slot: p.skillKey,
                skillName: p.label, amp: p.amp, chip: true
              });
              if (dealt > 0 && !t.dead && Number(p.knockback) > 0) {
                const dir = sign(p.vx || 1) || 1;
                t.vx += dir * Number(p.knockback);
                if (t.grounded) t.vy = Math.min(t.vy, -70);
                t.action = 'hurt';
                t.actionTime = 0;
              }
              this.emit({ type: 'impact', x: p.x, y: p.y, color: p.color, pierce: true });
              continue;
            }
            if (p.normal) {
              const dealt = this.damageFighter(owner, t, p.damage, {
                color: p.color, mods: p.mods, sourceX: p.x, slot: 'normal', chip: p.chip,
                // Use the character's own 击退 setting; the old hard-coded 95
                // made the editor value do nothing for ranged normal attacks.
                knockback: p.knockback != null ? p.knockback : 95
              });
              if (owner) {
                this.applyHitMods(owner, t, p.mods, { dealt, sourceX: p.x });
                this.triggerPassives(owner, 'onHit', { target: t, damage: dealt });
                // A ranged normal attack also feeds 波澜's pool.
                if (dealt > 0 && this.isBolan(owner)) this.addBolanEnergy(owner, this.bolanGain(owner, BOLAN.energyPerHit));
              }
            } else {
              this.hitFighter(owner, t, p.damage, { color: p.color, mods: p.mods, type: p.type, control: p.type && p.type.id === 'control', sourceX: p.x, slot: p.skillKey, skillName: p.label, amp: p.amp, ignoreIframes: p.stackHits, noKnockback: p.stackHits, chip: p.chip });
            }
            if (p.mods && p.mods.some((x) => x.id === 'break')) this.breakTerrain(p.x, p.y, this.modValue(p.mods, 'break'), p.mods);
            this.emit({ type: 'impact', x: p.x, y: p.y, color: p.color });
            remove = true;
            break;
          }
        }
        if (remove) { this.projectiles.splice(i, 1); continue; }
        for (const m of this.minions) {
          if (m.dead || !this.hostileTeams(p.team, m.team) || p.hitMinions.includes(m.id)) continue;
          if (p.x > m.x - m.w / 2 - p.r && p.x < m.x + m.w / 2 + p.r && p.y > m.y - m.h - p.r && p.y < m.y + p.r) {
            this.damageMinion(owner, m, p.damage, p.color);
            p.hitMinions.push(m.id);
            // 镜海's wave never stops for anything, minions included.
            if (!p.normal && !p.pierceMinions && !p.pierceFighters) remove = true;
            break;
          }
        }
        if (remove) { this.projectiles.splice(i, 1); continue; }
        // 拳影 vanishes after travelling its configured distance. The collision
        // checks above run first, so a target exactly at the endpoint can still
        // be hit before the fade.
        if (p.maxDistance > 0 && p.traveled >= p.maxDistance) {
          this.emit({
            type: 'projectileFade', x: p.x, y: p.y, color: p.color,
            shape: p.shape, fighterId: p.ownerId
          });
          this.projectiles.splice(i, 1);
          continue;
        }
        const outside = p.x < 0 || p.x > this.arenaW || p.y < 0 || p.y > this.arenaH;
        if (outside) {
          p.offMapAge = (p.offMapAge || 0) + dt;
          const far = p.x < -4000 || p.x > this.arenaW + 4000 || p.y < -4000 || p.y > this.arenaH + 4000;
          if (p.offMapAge >= PROJECTILE_OFF_MAP_GRACE || far) this.projectiles.splice(i, 1);
        } else if (p.offMapAge) {
          p.offMapAge = 0;
        }
      }
    }

    // Projectile vs projectile. Only an attack whose 弹体设置 has
    // 「击落飞行物」 takes part: it destroys the hostile projectile it touches.
    // The shot is spent on the clash too, unless it is marked 「会被击落」 off
    // (unbreakable) — an unbreakable destroyer plows straight through.
    updateProjectileClashes(dt) {
      const list = this.projectiles;
      if (list.length < 2) return;
      let removed = false;
      for (let i = 0; i < list.length; i++) {
        const a = list[i];
        if (a.gone) continue;
        for (let j = i + 1; j < list.length; j++) {
          const b = list[j];
          if (b.gone) continue;
          if (!this.hostileTeams(a.team, b.team)) continue;
          if (!a.destroysProjectiles && !b.destroysProjectiles) continue;
          // Sweep a little: a 2500 px/s laser can clear a whole projectile
          // diameter between two frames.
          const reach = a.r + b.r + (a.speed + b.speed) * dt * .5;
          const dx = a.x - b.x, dy = a.y - b.y;
          if (dx * dx + dy * dy > reach * reach) continue;
          const bDies = a.destroysProjectiles && b.destructible;
          const aDies = b.destroysProjectiles && a.destructible;
          if (!aDies && !bDies) continue;
          if (bDies) { this.breakProjectile(b); removed = true; }
          if (aDies) { this.breakProjectile(a); removed = true; break; }
        }
      }
      if (removed) this.projectiles = this.projectiles.filter((p) => !p.gone);
    }

    breakProjectile(p) {
      if (!p || p.gone) return;
      p.gone = true;
      this.emit({ type: 'projBreak', x: p.x, y: p.y, color: p.color, shape: p.shape });
      this.shake = Math.max(this.shake, 1.6);
    }

    updateZones(dt) {
      for (let i = this.zones.length - 1; i >= 0; i--) {
        const z = this.zones[i];
        z.age += dt;
        z.life -= dt;
        if (z.life <= 0) { this.zones.splice(i, 1); continue; }
        z.tick -= dt;
        if (z.tick > 0) continue;
        z.tick = z.tickRate;
        const owner = this.getFighter(z.ownerId);
        // v21: 圣井. A vertical column that heals allies every tick; the
        // awakened 无能上帝 also damages enemies inside it.
        if (z.kind === 'holyWell') {
          const top = z.y - z.height;
          this.fighters.forEach((t) => {
            if (t.dead) return;
            const inColumn = Math.abs(t.x - z.x) <= z.r + t.w * .3
              && t.y > top && (t.y - t.h) < z.y;
            if (!inColumn) return;
            if (!this.hostileTeams(z.team, t.team)) {
              this.heal(t, z.heal, 'skill', false);
            } else if (z.damage > 0 && owner) {
              this.hitFighter(owner, t, z.damage, {
                color: z.color, chip: true, ignoreIframes: true, noKnockback: true,
                sourceX: z.x, slot: 'skill2', skillName: z.label
              });
            }
          });
          if (z.damage > 0 && owner) {
            this.minions.forEach((m) => {
              if (m.dead || !this.hostileTeams(z.team, m.team)) return;
              if (Math.abs(m.x - z.x) <= z.r + m.w * .5 && m.y > top && (m.y - m.h) < z.y) {
                this.damageMinion(owner, m, z.damage, z.color);
              }
            });
          }
          continue;
        }
        this.fighters.forEach((t) => {
          if (t.dead || !this.hostileTeams(z.team, t.team)) return;
          const dx = Math.abs(t.x - z.x);
          const dy = t.y - t.h * .5 - (z.y - 30);
          if (dx <= z.r + t.w * .3 && Math.abs(dy) <= z.r * .8 + t.h * .4) {
            if (owner) this.hitFighter(owner, t, z.damage, { color: z.color, type: z.type, control: z.type && z.type.id === 'control', mods: z.mods, sourceX: z.sourceX, skillName: z.label });
            else this.damageFighter(null, t, z.damage, { color: z.color });
          }
        });
        this.minions.forEach((m) => {
          if (m.dead || !this.hostileTeams(z.team, m.team)) return;
          if (Math.abs(m.x - z.x) <= z.r + m.w && Math.abs(m.y - m.h * .5 - (z.y - 30)) <= z.r * .8 && owner) this.damageMinion(owner, m, z.damage, z.color);
        });
      }
    }

    modValue(mods, id) {
      return (mods || []).filter((m) => m.id === id).reduce((n, m) => n + (Number(m.value) || 0), 0);
    }

    // v22: the single place that turns the 矢量维数 / 普攻弹道 / 技能弹道 词条
    // into an actual lane count. The normal-attack and every projectile-shape
    // branch call this, so adding a new source later never means editing each
    // skill. `base` is the skill / normal attack's stored projectileCount.
    shotCount(f, slot, base, mods) {
      let n = Math.max(1, Math.round(Number(base) || 1));
      if (slot === 'normal') {
        if (this.isVectorKing(f)) n = Math.max(1, Math.round(Number(f.vectorDim) || 1));
        n += Math.max(0, Math.round(Number(f.static.normalShots) || 0));
        n += Math.max(0, Math.round(this.modValue(mods || [], 'normalShots')));
      } else {
        n += Math.max(0, Math.round(Number(f.static.skillShots) || 0));
        n += Math.max(0, Math.round(this.modValue(mods || [], 'skillShots')));
      }
      return clamp(n, 1, 300);
    }

    /* ---------------------------- minions ---------------------------- */
    spawnMinionLogic(dt) {
      if (this.minionLevel === 'none') return;
      const info = D.MINION_MAP[this.minionLevel] || D.MINION_MAP.light;
      if (!info || info.cap <= 0) return;
      this.minionTimer -= dt;
      const alive = this.minions.filter((m) => !m.dead).length;
      if (this.minionTimer <= 0 && alive < info.cap) {
        this.minionTimer = info.interval + Math.random() * 2;
        const spawnN = this.minionLevel === 'heavy' ? (alive < info.cap - 1 ? 2 : 1) : 1;
        for (let i = 0; i < spawnN && this.minions.filter((m) => !m.dead).length < info.cap; i++) this.spawnMinion();
      }
    }

    spawnMinion() {
      const type = Math.random() < .68 ? D.MINION_TYPES[0] : D.MINION_TYPES[1];
      const fromLeft = Math.random() < .5;
      const x = fromLeft ? 45 : this.arenaW - 45;
      let groundY = this.arenaH;
      for (let y = 0; y < this.arena.height; y++) {
        const id = this.tileAt(Math.floor(x / T), y);
        const m = id && this.traitMaterial(id);
        if (m && m.solid && !m.oneWay) { groundY = y * T; break; }
      }
      if (groundY >= this.arenaH) groundY = this.arenaH - 40;
      const minion = {
        id: 'm' + (++this.minionSeq), kind: type.id,
        team: this.mode === 'survival' ? 'enemy' : 'wild',
        x, y: groundY, w: type.size, h: type.size * 1.15,
        vx: 0, vy: 0, facing: fromLeft ? 1 : -1, grounded: false,
        hp: type.hp, maxHp: type.hp, color: type.color, accent: type.accent,
        damage: type.damage, speed: type.speed, mode: type.mode,
        cooldown: 1 + Math.random() * 1.2, attackAnim: 0, hurtFlash: 0,
        dead: false, seed: Math.random() * 8, showHp: true
      };
      this.minions.push(minion);
      this.emit({ type: 'minionSpawn', x: minion.x, y: minion.y, color: minion.color, label: type.name });
    }

    updateMinions(dt) {
      this.minions = this.minions.filter((m) => !m.dead);
      const targets = this.fighters.filter((f) => !f.dead);
      this.minions.forEach((m) => {
        if (m.hurtFlash > 0) m.hurtFlash -= dt;
        m.cooldown = Math.max(0, m.cooldown - dt);
        let target = null, best = Infinity;
        targets.forEach((f) => {
          if (!this.hostileTeams(m.team, f.team)) return;
          const d = Math.hypot(f.x - m.x, f.y - m.y);
          if (d < best) { best = d; target = f; }
        });
        if (!target) { m.vx *= .9; this.moveMinion(m, dt); return; }
        const dx = target.x - m.x, dy = target.y - m.y;
        const facing = sign(dx) || 1;
        m.facing = facing;
        if (m.mode === 'ranged') {
          if (Math.abs(dx) > 250) m.vx += sign(dx) * m.speed * dt * 4;
          else if (Math.abs(dx) < 110) m.vx -= sign(dx) * m.speed * dt * 3;
          else m.vx *= .88;
          if (m.cooldown <= 0 && Math.abs(dx) < 330 && Math.abs(dy) < 150) {
            m.cooldown = 2.4 + Math.random() * .7;
            m.attackAnim = .3;
            this.spawnProjectile({ id: null, team: m.team, facing, char: { accent: m.color } }, {
              x: m.x + facing * 12, y: m.y - m.h * .55,
              vx: facing * 300, vy: dy * .35, size: 6,
              damage: m.damage, mods: [], color: m.color, label: '喷吐者', normal: true
            });
          }
        } else {
          m.vx += sign(dx) * m.speed * dt * 5;
          if (Math.abs(m.vx) > m.speed) m.vx = sign(m.vx) * m.speed;
          if (m.grounded && dy < -35 && Math.random() < .025) m.vy = -470;
          if (Math.abs(dx) < 25 && Math.abs(dy) < 48 && m.cooldown <= 0) {
            m.cooldown = .9;
            m.attackAnim = .25;
            this.damageFighter(null, target, m.damage, { color: m.color, knockback: 70, ignoreIframes: true, dir: sign(dx) });
            this.emit({ type: 'minionAttack', x: m.x, y: m.y - m.h * .5, color: m.color });
          }
        }
        if (Math.abs(m.vx) < 8) m.vx *= .92;
        this.moveMinion(m, dt);
        if (m.y > this.arenaH + 150) m.dead = true;
      });
    }

    moveMinion(m, dt) {
      m.vy += GRAVITY * dt;
      m.vy = Math.min(m.vy, 1200);
      m.grounded = false;
      const prevBottom = m.y;
      m.x += m.vx * dt;
      const x0 = Math.floor((m.x - m.w / 2 - 2) / T), x1 = Math.floor((m.x + m.w / 2 + 2) / T);
      const y0 = Math.floor((m.y - m.h - 2) / T), y1 = Math.floor((m.y + 2) / T);
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const id = this.tileAt(x, y);
          const mat = id && this.traitMaterial(id);
          if (!mat || !mat.solid || mat.oneWay) continue;
          const left = x * T, right = left + T, top = y * T, bottom = top + T;
          if (!(m.x - m.w / 2 < right && m.x + m.w / 2 > left && m.y - m.h < bottom && m.y > top)) continue;
          if (m.vx > 0) { m.x = left - m.w / 2 - .01; m.vx = 0; }
          else if (m.vx < 0) { m.x = right + m.w / 2 + .01; m.vx = 0; }
        }
      }
      m.y += m.vy * dt;
      for (let y = y0 - 1; y <= y0 + 2; y++) {
        for (let x = x0; x <= x1; x++) {
          const id = this.tileAt(x, y);
          const mat = id && this.traitMaterial(id);
          if (!mat || !mat.solid) continue;
          const left = x * T, right = left + T, top = y * T, bottom = top + T;
          if (!(m.x - m.w / 2 < right && m.x + m.w / 2 > left)) continue;
          if (m.y - m.h < bottom && m.y > top) {
            if (m.vy > 0 && prevBottom <= top + 8) { m.y = top; m.vy = 0; m.grounded = true; }
            else if (m.vy < 0 && prevBottom - m.h >= bottom - 6) { m.y = bottom + m.h; m.vy = 0; }
          }
        }
      }
      m.x = clamp(m.x, m.w / 2, this.arenaW - m.w / 2);
    }

    /* ---------------------------- AI ---------------------------- */
    aiHasFooting(f, dir) {
      const ahead = f.x + dir * (f.w * .55 + 18);
      const tx = Math.floor(ahead / T);
      const base = Math.floor((f.y + 6) / T);
      for (let dy = 0; dy <= 2; dy++) {
        const id = this.tileAt(tx, base + dy);
        if (!id) continue;
        const mat = this.traitMaterial(id);
        if (mat && mat.solid) return true;
      }
      return false;
    }

    aiSkillDefensive(skill, f) {
      if (!skill) return false;
      // 矢量升维 is an offensive self-transform, not a panic button: the AI
      // should spend it to start a damage window, not save it for a threat.
      if (f && f.char && this.isVectorKing(f) && skill === f.char.skills.ultimate) return false;
      // A buff-shaped skill (shield / speed / damage reduction) is a
      // defensive option by default. This also makes 潜能爆发 available to
      // the dung AI, which previously never cast it.
      if (skill.shape === 'buff') return true;
      if (!Array.isArray(skill.mods)) return false;
      return skill.mods.some((m) => ['invuln', 'dr', 'shield', 'heal'].includes(m.id));
    }

    aiDashReady(f, side) {
      if (!f.dashCds) f.dashCds = { left: 0, right: 0, down: 0 };
      return f.dashCds[side] <= 0;
    }

    aiSafeBlink(f, dir) {
      const dash = f.char.dash || {};
      if (!dash.enabled) return false;
      const dist = Number(dash.distance) || 110;
      const probeX = f.x + dir * Math.min(180, dist * .62);
      if (probeX < f.w / 2 + 2 || probeX > this.arenaW - f.w / 2 - 2) return false;
      if (this.bodyCollidesSolid({ x: probeX, y: f.y, w: f.w, h: f.h })) return false;
      if (f.grounded && !this.aiHasFooting(f, dir)) return false;
      return true;
    }

    // A single threat read shared by movement, jumping and dashing. Returning
    // the projectile (not just a boolean) lets the AI choose "jump over it",
    // "drop under it" or "blink away" instead of always backdashing.
    aiThreatProjectile(f) {
      let best = null;
      let bestT = Infinity;
      const cy = f.y - f.h * .55;
      this.projectiles.forEach((p) => {
        if (!p || p.gone || !this.hostileTeams(p.team, f.team)) return;
        const relX = f.x - p.x;
        const relY = cy - p.y;
        const approach = relX * (p.vx || 0) + relY * (p.vy || 0);
        if (approach <= 0) return;
        const dist = Math.hypot(relX, relY);
        if (dist > 340) return;
        const speed = Math.max(80, Number(p.speed) || Math.hypot(p.vx || 0, p.vy || 0) || 500);
        const t = dist / speed;
        if (t > .85) return;
        if (t < bestT) {
          bestT = t;
          best = { p, t, dist, dx: relX, dy: relY };
        }
      });
      return best;
    }

    // 八爪鱼干 gives the Ronin a second silhouette. Enemy AI occasionally
    // locks onto the ghost for a short window; higher difficulties resist it.
    aiPickTarget(f, diff, ai, now) {
      const real = this.nearestHostile(f);
      const decoys = [];
      this.fighters.forEach((t) => {
        if (!t || t.dead || !t.phantom) return;
        if (!this.hostile(f, t)) return;
        decoys.push({
          x: t.phantom.x, y: t.phantom.y, w: t.phantom.w || t.w, h: t.phantom.h || t.h,
          action: 'idle', actionTime: 0, char: t.char, team: t.team,
          displayName: t.displayName, hp: 1, maxHp: 1, isPhantom: true
        });
      });
      if (!decoys.length) return real;
      if (!ai.decoyUntil || now > ai.decoyUntil + .4) {
        const confusion = Math.max(.03, Math.min(.3, (1.18 - diff.dodge) * .26));
        if (Math.random() < confusion) ai.decoyUntil = now + .65 + Math.random() * .8;
      }
      if (now < (ai.decoyUntil || 0)) {
        decoys.sort((a, b) => Math.abs(a.x - f.x) - Math.abs(b.x - f.x));
        return decoys[0];
      }
      return real;
    }

    updateAI(f, dt) {
      f.aiThink = (f.aiThink || 0) - dt;
      const now = this.time;
      // v18: 斗蛐蛐 gives each fighter its own difficulty; every other mode
      // leaves aiDifficulty empty and uses the match-wide setting.
      const diff = D.DIFF_MAP[f.aiDifficulty] || D.DIFF_MAP[this.config.difficulty] || D.DIFF_MAP.normal;
      const input = f.input;
      ['left', 'right', 'up', 'down', 'normal', 'skill1', 'skill2', 'ultimate', 'dashLeft', 'dashRight'].forEach((k) => { input[k] = false; });
      if (f.stunUntil > now || f.hitstunUntil > now) return;
      const ai = f.aiState || (f.aiState = {
        nextJumpAt: 0, nextNormalAt: 0, nextDodgeAt: 0, nextDefenseAt: 0,
        reactAt: 0, airJumps: 0, hesitateUntil: 0, nextDashAt: 0,
        nextStrafeAt: 0, nextHopAt: 0, nextDownBlinkAt: 0,
        strafeDir: Math.random() < .5 ? -1 : 1,
        decoyUntil: 0,
        style: ['rush', 'zone', 'trick'][Math.floor(Math.random() * 3)]
      });
      if (f.grounded) ai.airJumps = 0;
      if (!f.dashCds) f.dashCds = { left: 0, right: 0, down: 0 };
      const target = this.aiPickTarget(f, diff, ai, now);
      if (!target) return;
      const dx = target.x - f.x;
      const dy = target.y - f.y;
      const adx = Math.abs(dx);
      const dir = sign(dx) || 1;
      // Keep aiming at the target even while backpedalling; the body does not
      // have to turn around just to move away.
      f.facing = dir;
      const isRanged = f.char.normal.enabled && f.char.normal.style === 'projectile';
      const normalRange = isRanged ? 380 : (Number(f.char.normal.range) || 58) + 22;
      const styleMul = ai.style === 'rush' ? .72 : ai.style === 'zone' ? 1.22 : 1;
      const desired = isRanged ? 245 : clamp(normalRange * .64 * styleMul, 70, 175);
      const targetAbove = dy < -46;
      const targetBelow = dy > 52;
      const threatInfo = this.aiThreatProjectile(f);
      const attackTell = (target.action === 'attack' || target.action === 'cast') && Math.abs(target.x - f.x) < 250 && target.actionTime < .42;
      const threat = !!threatInfo || attackTell;
      if (threat) {
        if (!ai.reactAt) ai.reactAt = now + diff.react * (.82 + Math.random() * .5) + .06;
      } else if (ai.reactAt && now > ai.reactAt + .9) {
        ai.reactAt = 0;
      }
      const canReact = ai.reactAt > 0 && now >= ai.reactAt;

      // Movement: close the gap, keep a preferred band, and strafe inside it.
      let move = 0;
      if (adx > desired + 20) move = dir;
      else if (adx < desired - 58) move = -dir;
      if (targetAbove && adx < 300) move = move || dir;
      if (targetBelow && adx < 120 && f.grounded) move = dir;
      if (!move && adx < desired + 120 && now > ai.nextStrafeAt) {
        ai.strafeDir = Math.random() < .5 ? -1 : 1;
        if (Math.random() < .34) ai.strafeDir = -dir;
        ai.nextStrafeAt = now + .4 + Math.random() * .6;
      }
      if (!move && now < ai.nextStrafeAt && adx > 62) move = ai.strafeDir;
      const footingAhead = !move || !f.grounded || this.aiHasFooting(f, move);
      let wantsJump = false;
      if (f.grounded && targetAbove && adx < 285) wantsJump = true;
      if (!f.grounded && targetAbove && adx < 285 && ai.airJumps < 3) wantsJump = true;
      if (f.grounded && move && !footingAhead) {
        // The target is below the ledge: step off instead of freezing at the
        // edge. Otherwise jump the gap or stop.
        if (!(targetBelow && dy < 230)) wantsJump = true;
      }
      if (f.grounded && f.hitWall) wantsJump = true;
      if (threatInfo && f.grounded && threatInfo.t < .42) {
        const lowShot = threatInfo.p.y > f.y - f.h * .68;
        if (lowShot && Math.random() < .55 + diff.dodge * .35) wantsJump = true;
      }
      if (f.grounded && !isRanged && adx < desired + 55 && now > ai.nextHopAt && Math.random() < .08) {
        wantsJump = true;
        ai.nextHopAt = now + 1.1 + Math.random() * 1.4;
      }
      if (wantsJump && now > ai.nextJumpAt && (f.grounded || ai.airJumps < 3)) {
        input.pressed.jump = true;
        if (!f.grounded) ai.airJumps++;
        ai.nextJumpAt = now + .24 + Math.random() * .22;
      }
      if (f.grounded && move && !footingAhead && !wantsJump && !(targetBelow && dy < 230)) move = 0;
      const standingOnOneWay = f.grounded && (() => { const s = this.getSupportMat(f); return !!(s && s.oneWay); })();
      if (targetBelow && standingOnOneWay && adx < 135 && dy > 60 && this.aiDashReady(f, 'down') && now > ai.nextDownBlinkAt) {
        input.pressed.down = true;
        ai.nextDownBlinkAt = now + 1.0;
      }
      if (move) input[move > 0 ? 'right' : 'left'] = true;

      // Reactive movement: jump over low shots, drop under high ones, and
      // blink sideways only when the path is actually safe.
      if (canReact && threat && now > ai.nextDodgeAt) {
        let dodged = false;
        if (threatInfo && f.grounded && threatInfo.t < .45 && threatInfo.p.y > f.y - f.h * .62
          && Math.random() < .55 + diff.dodge * .35) {
          input.pressed.jump = true;
          dodged = true;
        } else if (threatInfo && !f.grounded && this.aiDashReady(f, 'down')
          && threatInfo.p.y < f.y - f.h * 1.05 && threatInfo.t < .5) {
          input.pressed.down = true;
          dodged = true;
        }
        if (!dodged) {
          const away = threatInfo && threatInfo.p.vx
            ? (threatInfo.p.vx > 0 ? 1 : -1)
            : -dir;
          const side = away < 0 ? 'left' : 'right';
          if (this.aiDashReady(f, side) && this.aiSafeBlink(f, away)) {
            input.left = false;
            input.right = false;
            input[away > 0 ? 'right' : 'left'] = true;
            input.pressed[away > 0 ? 'dashRight' : 'dashLeft'] = true;
            dodged = true;
          }
        }
        if (dodged) {
          ai.nextDodgeAt = now + 1.1 + Math.random() * 1.2;
          ai.nextDashAt = Math.max(ai.nextDashAt, now + .6 + Math.random() * .5);
          ai.reactAt = 0;
        }
      }

      // Aggressive repositioning: close long gaps with a blink, escape when
      // cornered, and occasionally cross through the target to reset spacing.
      if (now > ai.nextDashAt) {
        if (!isRanged && adx > 320 && Math.abs(dy) < 90 && Math.random() < .24 + diff.aggression * .28) {
          const side = dir > 0 ? 'right' : 'left';
          if (this.aiDashReady(f, side) && this.aiSafeBlink(f, dir)) {
            input.pressed[dir > 0 ? 'dashRight' : 'dashLeft'] = true;
            ai.nextDashAt = now + .9 + Math.random() * .8;
          }
        } else if (f.hp < f.maxHp * .4 && adx < 145 && Math.random() < .5) {
          const away = -dir;
          const side = away < 0 ? 'left' : 'right';
          if (this.aiDashReady(f, side) && this.aiSafeBlink(f, away)) {
            input.pressed[away > 0 ? 'dashRight' : 'dashLeft'] = true;
            ai.nextDashAt = now + 1 + Math.random() * .8;
          }
        } else if (adx < 78 && Math.abs(dy) < 70 && Math.random() < .14 && ai.style === 'trick') {
          // Cross the target rather than stand in front of it forever.
          const side = dir > 0 ? 'right' : 'left';
          if (this.aiDashReady(f, side) && this.aiSafeBlink(f, dir)) {
            input.pressed[dir > 0 ? 'dashRight' : 'dashLeft'] = true;
            ai.nextDashAt = now + 1.2 + Math.random() * .7;
          }
        }
      }

      // Normal attacks are deliberately not frame-perfect either.
      const normalVertical = isRanged ? 125 : Math.max(130, f.h * 2.2);
      if (f.char.normal.enabled && adx < normalRange && Math.abs(dy) < normalVertical && now > ai.nextNormalAt && Math.random() < .85) {
        input.normal = true;
        const speed = Math.max(.2, Number(f.char.normal.attackSpeed) || 1);
        ai.nextNormalAt = now + 1 / speed * (.95 + Math.random() * .35);
        ai.hesitateUntil = now + .04;
      }

      if (f.aiThink > 0) return;
      f.aiThink = diff.react * (.92 + Math.random() * .42) + .12 + Math.random() * .2;
      const ready = (slot) => slotReady(f, slot);
      const shapeOf = (slot) => D.SHAPE_MAP[f.char.skills[slot].shape] || D.SHAPE_MAP.projectile;
      const chooseSkill = (slot, defensiveOnly) => {
        const s = f.char.skills[slot];
        if (!s || f.cooldowns[slot] > 0 || !ready(slot)) return false;
        const isDef = this.aiSkillDefensive(s, f);
        if (defensiveOnly && !isDef) return false;
        if (!defensiveOnly && isDef && !(f.hp < f.maxHp * .52 || threat)) return false;
        if (!defensiveOnly && Math.random() > diff.skillChance) return false;
        const shape = shapeOf(slot);
        const range = Number(s.range) || 0;
        const vectorUlt = this.isVectorKing(f) && slot === 'ultimate';
        if ((shape.id === 'buff' || shape.id === 'heal') && !isDef && !vectorUlt && f.hp > f.maxHp * .8) return false;
        if ((shape.id === 'zone' || shape.id === 'burst') && range && adx > range * 1.25 && Math.abs(dy) > 140) return false;
        if ((shape.id === 'projectile' || shape.id === 'arc' || shape.id === 'pulse') && range && adx > range + 90) return false;
        if (shape.id === 'flurry' && (adx > range + 70 || Math.abs(dy) > 160)) return false;
        if (shape.id === 'blinkstorm' && !this.lowestHpHostile(f)) return false;
        if (shape.id === 'dash' && range && adx > range * 1.6) return false;
        input.pressed[slot] = true;
        return true;
      };

      // 波澜: 水花刀 and 水瀑流朦 are buff / heal shaped, so the generic
      // offensive filter below would never pick them. They are part of her
      // rotation, not a panic button: keep 剑气 armed, top the pool up with
      // steam, and only then spend it on the ultimate.
      if (this.isBolan(f)) {
        const qiReady = ready('skill1') && f.cooldowns.skill1 <= 0 && adx < 700;
        const steamReady = ready('skill2') && f.cooldowns.skill2 <= 0 && adx < 420;
        const armed = !!(f.bolanQi && f.bolanQi.count > 0);
        const energy = Number(f.bolanEnergy) || 0;
        const maxEnergy = this.bolanMax(f);
        const ultReady = ready('ultimate') && f.cooldowns.ultimate <= 0 && adx < 1200;
        if (ultReady && energy >= Math.max(4, Math.round(maxEnergy * .5)) && Math.random() < .55 + diff.aggression * .4) {
          input.pressed.ultimate = true;
          return;
        }
        if (steamReady && (energy < maxEnergy * .6 || f.hp < f.maxHp * .82) && Math.random() < .7) {
          input.pressed.skill2 = true;
          return;
        }
        if (qiReady && !armed && Math.random() < .75) {
          input.pressed.skill1 = true;
          return;
        }
      }

      // Defensive skills are a response, not a rotation.
      if ((canReact && threat) || f.hp < f.maxHp * .42) {
        if (now > ai.nextDefenseAt) {
          const defenseSlots = ['skill1', 'skill2', 'ultimate'].filter((slot) => {
            return f.char.skills[slot] && this.aiSkillDefensive(f.char.skills[slot], f) && ready(slot);
          });
          if (defenseSlots.length && Math.random() < diff.defense) {
            const pick = defenseSlots[Math.floor(Math.random() * defenseSlots.length)];
            if (chooseSkill(pick, true)) {
              ai.nextDefenseAt = now + 3.2 + Math.random() * 2.8;
              ai.reactAt = 0;
              return;
            }
          }
        }
      }

      // Offense: prefer something that can actually connect at this distance.
      const attackSlots = ['skill1', 'skill2', 'ultimate'].filter((slot) => {
        const s = f.char.skills[slot];
        if (!s || f.cooldowns[slot] > 0 || !ready(slot)) return false;
        const vectorUlt = this.isVectorKing(f) && slot === 'ultimate';
        if (this.aiSkillDefensive(s, f) && !vectorUlt && !(f.hp < f.maxHp * .52 || threat)) return false;
        const shape = shapeOf(slot);
        if ((shape.id === 'buff' || shape.id === 'heal') && !vectorUlt) return false;
        const range = Number(s.range) || 0;
        if ((shape.id === 'zone' || shape.id === 'burst') && range && adx > range * 1.3) return false;
        if ((shape.id === 'projectile' || shape.id === 'arc' || shape.id === 'pulse') && range && adx > range + 80) return false;
        if (shape.id === 'flurry' && (adx > range + 60 || Math.abs(dy) > 160)) return false;
        return true;
      });
      if (attackSlots.length) {
        let pick;
        if (this.isVectorKing(f) && attackSlots.includes('ultimate')
          && !(f.vectorUltUntil > now) && adx < 760 && Math.random() < .5 + diff.aggression * .3) pick = 'ultimate';
        else if (attackSlots.includes('ultimate') && (adx < 380 || f.hp < f.maxHp * .55) && Math.random() < diff.aggression) pick = 'ultimate';
        else if (attackSlots.includes('skill2') && adx < 190 && Math.random() < .55) pick = 'skill2';
        else pick = attackSlots[Math.floor(Math.random() * attackSlots.length)];
        chooseSkill(pick, false);
      } else if (f.hp < f.maxHp * .3 && Math.random() < .7) {
        // Disengage instead of instantly finding another button.
        input.left = false;
        input.right = false;
        input[dir > 0 ? 'left' : 'right'] = true;
      }
    }

    /* ---------------------------- death / end ---------------------------- */
    die(f, source) {
      if (!f || f.dead) return;
      if (this.mode === 'training' && f === this.p1) {
        f.hp = f.maxHp;
        f.shield = 0;
        f.dead = false;
        f.action = 'idle';
        f.actionTime = 0;
        f.invulnUntil = this.time + 1.2;
        return;
      }
      f.dead = true;
      f.hp = 0;
      f.shield = 0;
      f.vy = 0;
      f.vx = 0;
      f.action = 'dead';
      f.actionTime = 0;
      f.deathAt = this.time;
      f.afterimages = [];
      f.roninFlurry = null;
      f.roninUlt = null;
      f.phantom = null;
      f.bolanQi = null;
      f.bolanEnergy = 0;
      // 大混战 / 对战位 standing: whoever dies first is placed last. The
      // survivors get their places when the match ends (see endMatch).
      if (this.mode === 'melee' || this.mode === 'custom') f.place = this.fighters.filter((x) => !x.dead).length + 1;
      this.emit({ type: 'death', x: f.x, y: f.y - f.h * .5, color: f.char.color, fighterId: f.id, label: f.displayName });
      this.shake = Math.max(this.shake, 8);
      if (source && source.stats) {
        source.stats.kills++;
        this.triggerPassives(source, 'onKill', { target: f });
      }
      this.checkDeaths();
    }

    checkDeaths() {
      if (this.phase === 'over' || this.mode === 'training') return;
      const ai = this.mode === 'ai';
      // v20: 对战位. A team wins when every fighter outside that team is
      // down. The player's team is followed even if the player is already
      // dead, so a 2v2 can still be won by the teammate. If the player's whole
      // team is gone, the round ends immediately with a placement.
      if (this.mode === 'custom') {
        const alive = this.fighters.filter((f) => !f.dead);
        const groups = this.groupsAlive();
        const focus = this.p1 ? this.groupOf(this.p1) : '';
        if (!alive.length) { this.endMatch('draw', '场上没有人还站着'); return; }
        if (groups.size <= 1) {
          const winnerGroup = groups.keys().next().value;
          const win = focus && winnerGroup === focus;
          const names = (groups.get(winnerGroup) || []).map((f) => f.char.name).join(' + ');
          const label = /^solo/.test(winnerGroup) ? names : names + ' 的队伍';
          this.endMatch(win || !focus ? 'player' : 'enemy', label + '站到了最后');
          return;
        }
        if (focus && !groups.has(focus) && this.fighters.some((f) => f.human)) {
          this.endMatch('enemy', '你的队伍已全灭 · 场上还剩 ' + alive.length + ' 人');
        }
        return;
      }
      // 大混战: last fighter standing wins. If the player falls first the
      // round ends there and records the placement.
      if (this.mode === 'melee') {
        const alive = this.fighters.filter((f) => !f.dead);
        if (alive.length <= 1) {
          const last = alive[0];
          this.endMatch(last && last === this.p1 ? 'player' : 'enemy',
            last ? (last.char.name + ' 站到了最后') : '场上没有人还站着');
          return;
        }
        if (this.p1 && this.p1.dead) {
          this.endMatch('enemy', '你已倒下 · 场上还剩 ' + alive.length + ' 人');
        }
        return;
      }
      if (this.p1 && this.p1.dead) {
        this.endMatch('enemy', ai ? 'AI 1 被击败' : this.mode === 'survival' ? '你已被围猎者击败' : (this.mode === 'local' ? '玩家 1 被击败' : '玩家 1 被击败'));
        return;
      }
      if (this.mode === 'survival') {
        const aliveEnemies = this.fighters.filter((f) => f !== this.p1 && !f.dead);
        if (!aliveEnemies.length) this.endMatch('player', '所有围猎者均已被击败');
        return;
      }
      if (this.p2 && this.p2.dead) this.endMatch('player', ai ? 'AI 2 被击败' : this.mode === 'local' ? '玩家 2 被击败' : '对手被击败');
    }

    checkOutOfBounds() {
      this.fighters.forEach((f) => { if (!f.dead && f.y > this.arenaH + 130) this.respawnFromVoid(f); });
      this.minions.forEach((m) => { if (m.y > this.arenaH + 150) m.dead = true; });
    }

    respawnFromVoid(f) {
      const dmg = f.maxHp * .25;
      const before = f.hp;
      f.hp = Math.max(0, f.hp - dmg);
      f.stats.damageTaken += before - f.hp;
      this.emit({ type: 'voidFall', x: f.x, y: this.arenaH - 40, amount: Math.round(before - f.hp), color: '#8fa2ff', fighterId: f.id });
      if (f.hp <= 0) { this.die(f, null); return; }
      // 大混战 / 对战位 returns each fighter to its own seat instead of a
      // shared spawn.
      const own = (this.mode === 'melee' || this.mode === 'custom') ? { x: f.startX, y: f.startY } : null;
      const spawn = own || this.arena.spawns[f.spawnKey] || this.arena.spawns[f.side === 'p1' ? 'p1' : 'p2'] || { x: this.arena.width / 2, y: this.arena.height - 2 };
      f.x = clamp(spawn.x * T, f.w / 2, this.arenaW - f.w / 2);
      f.y = clamp(spawn.y * T, f.h, this.arenaH - 4);
      let guard = 0;
      while (this.collidesRect(f.x - f.w / 2, f.y - f.h, f.w, f.h) && guard++ < 20) f.y -= 8;
      f.vx = 0; f.vy = 0; f.grounded = false;
      f.invulnUntil = this.time + 1.2;
      f.hurtInvulnUntil = this.time + 1.2;
      this.emit({ type: 'respawn', x: f.x, y: f.y - f.h * .5, color: f.char.accent, fighterId: f.id });
    }

    checkTimer() {
      if (this.mode === 'training' || this.phase === 'over' || this.timeLeft > 0) return;
      if (this.mode === 'survival') {
        if (this.p1 && !this.p1.dead) this.endMatch('player', '成功坚持到时间结束');
        else this.endMatch('enemy', '时间结束时玩家已倒下');
      } else if (this.mode === 'custom') {
        // 对战位 on the clock: the team with the highest combined remaining
        // health ratio takes the round (a solo seat is a team of one).
        const groups = new Map();
        this.fighters.forEach((f) => {
          const g = this.groupOf(f);
          if (!groups.has(g)) groups.set(g, { hp: 0, max: 0, alive: 0, names: [] });
          const row = groups.get(g);
          row.max += Math.max(1, f.maxHp);
          if (!f.dead) { row.hp += Math.max(0, f.hp); row.alive += 1; }
          row.names.push(f.char.name);
        });
        const ranked = Array.from(groups.entries())
          .map(([g, row]) => ({ g, ratio: row.hp / Math.max(1, row.max), row }))
          .sort((a, b) => b.ratio - a.ratio);
        if (!ranked.length) { this.endMatch('draw', '时间结束'); return; }
        const best = ranked[0];
        if (ranked.length > 1 && Math.abs(best.ratio - ranked[1].ratio) < .001) {
          this.endMatch('draw', '时间结束 · 双方总生命比例相同');
          return;
        }
        const focus = this.p1 ? this.groupOf(this.p1) : '';
        const bestName = /^solo/.test(best.g) ? best.row.names.join(' / ') : this.groupLabel(best.g);
        this.endMatch(focus && best.g === focus ? 'player' : 'enemy',
          '时间结束 · ' + bestName + ' 总生命比例最高');
      } else {
        const a = this.p1 && !this.p1.dead ? this.p1.hp / this.p1.maxHp : 0;
        const b = this.p2 && !this.p2.dead ? this.p2.hp / this.p2.maxHp : 0;
        if (a > b + .001) this.endMatch('player', '时间结束时生命比例更高');
        else if (b > a + .001) this.endMatch('enemy', '时间结束时生命比例更高');
        else this.endMatch('draw', '时间结束时双方生命比例相同');
      }
    }

    endMatch(winner, reason) {
      if (this.phase === 'over') return;
      this.phase = 'over';
      this.cinematicTriggers = [];
      this.timeScale = this.baseTimeScale;
      this.winner = winner;
      this.endReason = reason || '';
      // 大混战: fill in the places of everyone still standing. A round that
      // ended on the clock ranks by remaining health ratio; a round that
      // ended on a knockout already has the eliminated seats placed.
      if (this.mode === 'melee' || this.mode === 'custom') {
        const alive = this.fighters.filter((f) => !f.dead && !f.place)
          .sort((a, b) => (b.hp / Math.max(1, b.maxHp)) - (a.hp / Math.max(1, a.maxHp)));
        alive.forEach((f, i) => { f.place = i + 1; });
        this.fighters.forEach((f) => { if (!f.place) f.place = this.fighters.length; });
      }
      this.standings = this.fighters
        .map((f) => ({
          id: f.id, name: f.char.name, title: f.char.title || '', color: f.char.color,
          place: f.place || 0, isPlayer: f === this.p1,
          team: f.team, group: this.mode === 'custom' ? this.groupOf(f) : '',
          teamName: this.mode === 'custom' ? this.groupLabel(this.groupOf(f)) : '',
          hp: Math.max(0, Math.round(f.hp)), maxHp: f.maxHp, dead: !!f.dead, kills: f.stats.kills || 0
        }))
        .sort((a, b) => (a.place || 99) - (b.place || 99));
      this.emit({ type: 'gameOver', winner, reason });
    }

    snapshot(extra) {
      const fighters = this.fighters.map((f) => ({
        id: f.id, charId: f.charId, team: f.team, side: f.side, label: f.label, displayName: f.displayName,
        x: +f.x.toFixed(2), y: +f.y.toFixed(2), w: f.w, h: f.h,
        vx: +f.vx.toFixed(1), vy: +f.vy.toFixed(1), facing: f.facing,
        grounded: f.grounded, hp: Math.max(0, Math.ceil(f.hp)), maxHp: f.maxHp, shield: Math.round(f.shield),
        dead: f.dead, action: f.action, actionTime: +f.actionTime.toFixed(2),
        hurtFlash: +f.hurtFlash.toFixed(2), animSeed: +f.animSeed.toFixed(2),
        invulnUntil: +f.invulnUntil.toFixed(2), stunUntil: +f.stunUntil.toFixed(2),
        hasteUntil: +f.hasteUntil.toFixed(2), speedUntil: +f.speedUntil.toFixed(2), speedAmount: f.speedAmount,
        drUntil: +f.drUntil.toFixed(2), drStatic: f.static.dr,
        cdrPct: +((f.static && f.static.cdrPct) || 0).toFixed(1),
        ultCdrPct: +((f.static && f.static.ultCdrPct) || 0).toFixed(1),
        drTimedAmount: f.drTimedAmount, dotUntil: +f.dotUntil.toFixed(2),
        dotDps: +f.dotDps.toFixed(2), dotStacks: (f.dotStacks || []).length,
        dotVulnUntil: +f.dotVulnUntil.toFixed(2), dotVulnPct: f.dotVulnPct,
        ultUntil: +f.ultUntil.toFixed(2), cdrBoostUntil: +f.cdrBoostUntil.toFixed(2),
        newleafBoostUntil: +(f.newleafBoostUntil || 0).toFixed(2),
        boxerBurstUntil: +(f.boxerBurstUntil || 0).toFixed(2),
        boxerUltUntil: +(f.boxerUltUntil || 0).toFixed(2),
        boxerUltHealPool: +(f.boxerUltHealPool || 0).toFixed(1),
        awaken: !!f.awaken,
        strength: Math.max(0, Number(f.strength) || 0),
        vectorDim: f.vectorDim || 1,
        vectorUltUntil: +(f.vectorUltUntil || 0).toFixed(2),
        vectorSurgeUntil: +(f.vectorSurgeUntil || 0).toFixed(2),
        // 波澜: the pool and the armed 水花刀 counter, for the HUD and any
        // spectator / online guest.
        bolanEnergy: Math.round(Number(f.bolanEnergy) || 0),
        bolanMax: this.isBolan(f) ? this.bolanMax(f) : 0,
        bolanQi: f.bolanQi ? f.bolanQi.count : 0,
        place: f.place || 0,
        slowUntil: +f.slowUntil.toFixed(2), slowAmount: f.slowAmount,
        slowAtkUntil: +f.slowAtkUntil.toFixed(2), slowAtkAmount: f.slowAtkAmount,
        cooldowns: Object.fromEntries(Object.entries(f.cooldowns).map(([k, v]) => [k, +v.toFixed(2)])),
        dashCds: f.dashCds ? { left: +f.dashCds.left.toFixed(2), right: +f.dashCds.right.toFixed(2), down: +f.dashCds.down.toFixed(2) } : { left: 0, right: 0, down: 0 },
        roninUlt: f.roninUlt ? {
          until: +f.roninUlt.until.toFixed(2), hits: f.roninUlt.hits, count: f.roninUlt.count,
          targetId: f.roninUlt.targetId, duration: f.roninUlt.duration
        } : null,
        phantom: f.phantom ? {
          x: +f.phantom.x.toFixed(1), y: +f.phantom.y.toFixed(1), facing: f.phantom.facing,
          alpha: f.phantom.alpha
        } : null,
        relics: f.relics, isPlayer1: f.isPlayer1, human: f.human, remote: f.remote
      }));
      const minions = this.minions.filter((m) => !m.dead).map((m) => ({
        id: m.id, kind: m.kind, team: m.team, x: +m.x.toFixed(1), y: +m.y.toFixed(1), w: m.w, h: m.h,
        vx: +m.vx.toFixed(1), vy: +m.vy.toFixed(1), facing: m.facing, grounded: m.grounded,
        hp: Math.max(0, Math.ceil(m.hp)), maxHp: m.maxHp, color: m.color, accent: m.accent,
        seed: m.seed, showHp: true, cooldown: +m.cooldown.toFixed(2)
      }));
      const projectiles = this.projectiles.map((p) => ({
        id: p.id, x: +p.x.toFixed(1), y: +p.y.toFixed(1), vx: +p.vx.toFixed(1), vy: +p.vy.toFixed(1),
        r: p.r, size: p.size, shape: p.shape || 'orb', color: p.color, normal: !!p.normal,
        // v18: the guest / spectator renderer needs the 拳影 silhouette too.
        fistVariant: p.fistVariant || 0,
        visualScale: +(p.visualScale || 1).toFixed(2),
        visualAlpha: +(p.visualAlpha == null ? 1 : p.visualAlpha).toFixed(2),
        life: +p.life.toFixed(2), maxLife: +p.maxLife.toFixed(2),
        // Beam state is part of the snapshot so a spectator / online guest
        // can draw and understand 矢量脉冲 without running the host engine.
        beam: !!p.beam, beamDir: p.beamDir || 1, front: +(p.front || 0).toFixed(1),
        beamLength: p.beamLength || 0, beamWidth: p.beamWidth || 0,
        age: +(p.age || 0).toFixed(2), turned: !!p.turned
      }));
      const orbits = this.orbits.map((o) => ({
        id: o.id, ownerId: o.ownerId, x: +o.x.toFixed(1), y: +o.y.toFixed(1), facing: o.facing,
        count: o.count, launched: o.launched, removed: o.removed || 0, alive: (o.alive || []).slice(),
        age: +o.age.toFixed(2), duration: o.duration,
        radius: +o.radius.toFixed(1), shape: o.shape, size: o.size, color: o.color,
        // v21: the guest / spectator needs 福音's meteor-orbit style and the
        // tangent origin to draw it; the host still owns all simulation.
        gospel: !!o.gospel, startAngle: o.startAngle,
        blockHeal: o.blockHeal || 0, blockCdrPct: o.blockCdrPct || 0
      }));
      const zones = this.zones.map((z) => ({
        id: z.id, x: +z.x.toFixed(1), y: +z.y.toFixed(1), r: z.r, visualR: z.visualR || z.r,
        life: +z.life.toFixed(2), maxLife: z.maxLife, color: z.color, seed: z.seed,
        // v21: 圣井 is a vertical column, not the usual circular zone.
        kind: z.kind || null, height: z.height || 0, damage: z.damage || 0,
        heal: z.heal || 0, tickRate: z.tickRate || 0
      }));
      return Object.assign({
        time: +this.time.toFixed(3), phase: this.phase, countdown: +this.countdown.toFixed(2),
        timeLeft: +this.timeLeft.toFixed(2), duration: this.duration, winner: this.winner, reason: this.endReason,
        timeScale: +this.timeScale.toFixed(3), baseTimeScale: +this.baseTimeScale.toFixed(3),
        slowMode: !!this.slowMode,
        cinematic: (() => {
          const state = this.cinematicState();
          return {
            active: state.active, enabled: state.enabled,
            timeScale: state.timeScale,
            triggers: state.triggers.map((t) => ({
              id: t.id, fighterId: t.fighterId, fighterName: t.fighterName, kind: t.kind,
              label: t.label, color: t.color,
              remaining: +t.remaining.toFixed(2), progress: +t.progress.toFixed(3)
            }))
          };
        })(),
        fighters, minions, projectiles, zones, orbits,
        // v19: 大混战 standings are part of the snapshot so a spectator or a
        // result screen can print the same places the engine settled.
        mode: this.mode,
        melee: this.mode === 'melee',
        standings: this.standings || null,
        terrain: Array.from(this.changedTiles.values()),
        arenaW: this.arenaW, arenaH: this.arenaH,
        stats: this.p1 ? this.p1.stats : null,
        statsById: Object.fromEntries(this.fighters.map((f) => [f.id, Object.assign({}, f.stats)])),
        kills: this.fighters.reduce((n, f) => n + f.stats.kills, 0)
      }, extra || {});
    }
  }

  function slotReady(f, slot) {
    const s = f.char.skills[slot];
    return !!(s && f.cooldowns[slot] <= 0);
  }

  SF.Engine = { Game, GRAVITY, emptyInput };
})(window.SF);
