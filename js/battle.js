/* ============================================================
   BORING FIGHT — battlefield presentation, input, HUD, pause
   ============================================================ */
window.SF = window.SF || {};
(function (SF) {
  'use strict';
  const D = SF.DATA;
  const U = SF.Util;
  const R = SF.Render;
  const $ = U.$;
  const FIXED = 1 / 60;
  let S = null;

  const MODE_LABEL = { custom: '对战位', duel: '决斗', survival: '围猎', local: '本地双人', training: '木桩测试', ai: '斗蛐蛐', melee: '大混战' };
  const isMultiMode = (mode) => mode === 'melee' || mode === 'custom';
  // A custom board with no human seat is a spectator show, exactly like
  // 斗蛐蛐: no key hints and the T / R / Space shortcuts.
  const isSpectatorConfig = (cfg, engine) => {
    if (!cfg) return false;
    if (cfg.mode === 'ai') return true;
    if (cfg.mode !== 'custom') return false;
    return !(engine && engine.fighters && engine.fighters.some((f) => f.human));
  };
  // v18: 斗蛐蛐 / AI vs AI. Both seats are AI, so the battle screen becomes a
  // spectator view: no key hints, an ×2 fast-forward and an optional auto
  // rematch between rounds.

  /* ============================================================
     start / stop
     ============================================================ */
  function start(config, options) {
    options = options || {};
    stop({ silent: true });
    if (!config || !config.project) { U.toast('对战配置缺失。', 'error'); return; }
    if (!window.SF.Engine || !SF.Engine.Game) { U.toast('对战引擎尚未加载。', 'error'); return; }
    U.closeModal(true);
    const engine = new SF.Engine.Game(config);
    const root = $('#gameRoot');
    if (!root) return;
    root.hidden = false;
    document.body.classList.add('in-game');
    const canvas = $('#gameCanvas');
    const ctx = canvas.getContext('2d');
    S = {
      config, engine, options,
      canvas, ctx,
      dpr: 1, cssW: 0, cssH: 0,
      raf: 0, lastTime: 0, acc: 0,
      paused: false, ended: false, resultShown: false, resultTimer: 0,
      keys: {},
      buffers: {},
      localPlayers: [],
      controlCodeMap: {},
      camera: 0, initializedCamera: false,
      shake: 0, flash: 0, flashColor: '#ffffff',
      particles: [], rings: [], slashes: [], texts: [], lines: [],
      hud: {},
      lastHud: 0, lastCount: null, fightAnnounced: false,
      // v18: 斗蛐蛐 spectator state. speedMul doubles the simulation
      // accumulator (the engine itself is untouched), autoNext starts a new
      // round a few seconds after the result screen appears.
      speedMul: options.speedMul === 2 ? 2 : 1,
      autoNext: options.autoNext === true,
      // Wall-clock timestamp for the next auto-rematch round. Using real time
      // keeps the "5 秒后开始下一局" countdown honest even when the frame rate
      // dips (the simulation dt does not have to match real seconds).
      autoNextAt: 0,
      hitstop: 0,
      fps: 60, frames: 0, fpsTime: 0,
      resizeHandler: null, keydownHandler: null, keyupHandler: null, blurHandler: null,
      resultSoundPlayed: false,
      training: config.mode === 'training' ? { log: [], startAt: null, peak: 0 } : null,
      networkHost: options.networkHost || null,
      netTimer: 0, netQueue: [],
      entry: buildEntry(engine)
    };
    bindControls();
    setupHud();
    setupCanvas();
    bindUi();
    const uiRoot = $('#gameUI');
    if (uiRoot) uiRoot.classList.add('is-entry');
    S.raf = requestAnimationFrame(tick);
    U.Audio.resume();
  }

  // v16: the countdown entry splash. Its cast comes straight from the engine
  // fighters (so awakened copies, hunter squads and the training dummy all
  // work without another source of truth). Nothing is written to the save.
  function buildEntry(engine) {
    if (!engine) return null;
    const mode = engine.mode;
    const aiMode = isSpectatorConfig(engine.config, engine);
    const left = [];
    if (engine.p1) {
      left.push({
        char: engine.p1.char,
        awaken: !!engine.p1.awaken,
        tag: aiMode ? 'AI 1' : 'P1 · 玩家'
      });
    }
    const right = [];
    if (mode === 'custom') {
      // One entry per rival, with a team tag so a 2v2 reads as a team battle.
      engine.fighters.filter((f) => f !== engine.p1).slice(0, 3).forEach((f, i) => {
        right.push({ char: f.char, awaken: !!f.awaken, tag: f.team === engine.p1.team ? '队友' : '对手' });
      });
    } else if (mode === 'melee') {
      // 大混战: every other seat slides in on the right, in seat order. The
      // entry art lays out at most three figures per side, so the first three
      // rivals are shown; the HUD lists all of them.
      engine.fighters.filter((f) => f !== engine.p1).slice(0, 3).forEach((f, i) => {
        right.push({ char: f.char, awaken: !!f.awaken, tag: '斗士 ' + (i + 2) });
      });
    } else if (mode === 'survival') {
      engine.fighters.filter((f) => f.team === 'enemy').slice(0, 3).forEach((f, i) => {
        right.push({ char: f.char, awaken: !!f.awaken, tag: '猎人 ' + (i + 1) });
      });
    } else if (engine.p2) {
      const f = engine.p2;
      right.push({
        char: f.char,
        awaken: !!f.awaken,
        tag: mode === 'local' ? 'P2 · 玩家' : f.dummy ? '木桩' : aiMode ? 'AI 2' : '对手'
      });
    }
    const arenaName = engine.arena && engine.arena.name ? engine.arena.name : '';
    return {
      left, right,
      modeLabel: (MODE_LABEL[mode] || '对战') + (arenaName ? ' / ' + arenaName : '') + ((engine.awaken || engine.fighters.some((f) => f.awaken)) ? ' · 觉醒' : ''),
      t: 0, enter: 0, exit: 0, visible: true
    };
  }

  function stop(opts) {
    opts = opts || {};
    if (!S) {
      $('#gameRoot').hidden = true;
      document.body.classList.remove('in-game');
      return;
    }
    cancelAnimationFrame(S.raf);
    if (S.resizeHandler) window.removeEventListener('resize', S.resizeHandler);
    if (S.keydownHandler) document.removeEventListener('keydown', S.keydownHandler);
    if (S.keyupHandler) document.removeEventListener('keyup', S.keyupHandler);
    if (S.blurHandler) window.removeEventListener('blur', S.blurHandler);
    if (S.uiHandler) $('#gameUI').removeEventListener('click', S.uiHandler);
    if (S.layerHandler) $('#gameModalLayer').removeEventListener('click', S.layerHandler);
    if (S.networkHost && S.networkHost.onBattleClosed && !opts.silent) {
      try { S.networkHost.onBattleClosed(); } catch (_) {}
    }
    S = null;
    const root = $('#gameRoot');
    if (root) root.hidden = true;
    document.body.classList.remove('in-game');
    const ui = $('#gameUI');
    if (ui) { ui.innerHTML = ''; ui.classList.remove('is-entry'); }
    const ml = $('#gameModalLayer');
    if (ml) { ml.hidden = true; ml.innerHTML = ''; }
    if (!opts.silent) {
      if (SF.App) SF.App.go('battle');
    }
  }

  function bindControls() {
    const project = S.config.project;
    const p1c = S.config.p1.controls || project.controls.p1;
    const p2c = S.config.p2 && S.config.p2.controls ? S.config.p2.controls : project.controls.p2;
    S.controlCodeMap = {};
    S.buffers = {};
    S.localPlayers = [];
    const addPlayer = (fighterId, controls, human, remote) => {
      if (!human || remote) return;
      const map = controls || {};
      S.localPlayers.push({ fighterId, map });
      S.buffers[fighterId] = { jump: false, normal: false, skill1: false, skill2: false, ultimate: false, dashLeft: false, dashRight: false, down: false };
      Object.keys(map).forEach((action) => {
        const code = map[action];
        if (!code) return;
        if (!S.controlCodeMap[code]) S.controlCodeMap[code] = [];
        S.controlCodeMap[code].push({ fighterId, action });
      });
    };
    addPlayer('f_p1', p1c, S.config.p1.human !== false, false);
    if (S.config.p2 && S.config.p2.human) addPlayer('f_p2', p2c, true, !!S.config.p2.remote);

    S.keydownHandler = (e) => {
      if (!S) return;
      const inGame = !$('#gameRoot').hidden;
      if (!inGame) return;
      const mapped = S.controlCodeMap[e.code];
      if (mapped) {
        if (S.paused || S.resultShown) return;
        e.preventDefault();
        if (e.repeat) return;
        S.keys[e.code] = true;
        mapped.forEach((m) => {
          const b = S.buffers[m.fighterId];
          if (b && Object.prototype.hasOwnProperty.call(b, m.action)) b[m.action] = true;
        });
        return;
      }
      if (e.code === 'Escape' || e.code === 'KeyP') {
        e.preventDefault();
        if (!e.repeat) {
          if (S.resultShown) return;
          togglePause();
        }
      } else if (e.code === 'KeyM' && !U.$$('.key-capture').length) {
        toggleSound();
      } else if (e.code === 'KeyF') {
        toggleFps();
      } else if (isSpectatorConfig(S.config, S.engine) && e.code === 'KeyT') {
        // Spectator controls: fast-forward and rematch without opening the
        // pause menu.
        e.preventDefault();
        if (!e.repeat) toggleSpeed();
      } else if (isSpectatorConfig(S.config, S.engine) && e.code === 'KeyR') {
        e.preventDefault();
        if (!e.repeat) restart();
      } else if (isSpectatorConfig(S.config, S.engine) && e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) {
          if (S.resultShown) restart();
          else togglePause();
        }
      }
    };
    S.keyupHandler = (e) => {
      if (!S) return;
      if (S.controlCodeMap[e.code]) {
        e.preventDefault();
        S.keys[e.code] = false;
      }
    };
    S.blurHandler = () => {
      if (!S) return;
      S.keys = {};
      // An online host keeps the authoritative match running when focus changes.
      if (!S.networkHost && !S.paused && !S.resultShown && S.engine.phase !== 'over') {
        togglePause(true);
      }
    };
    document.addEventListener('keydown', S.keydownHandler);
    document.addEventListener('keyup', S.keyupHandler);
    window.addEventListener('blur', S.blurHandler);
  }

  /* ============================================================
     canvas
     ============================================================ */
  function setupCanvas() {
    const canvas = S.canvas;
    const fit = () => {
      if (!S) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const cw = Math.max(320, Math.round(window.innerWidth));
      const ch = Math.max(240, Math.round(window.innerHeight));
      if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
        canvas.width = Math.round(cw * dpr);
        canvas.height = Math.round(ch * dpr);
      }
      S.cssW = cw; S.cssH = ch; S.dpr = dpr;
    };
    S.resizeHandler = U.debounce(() => { fit(); }, 60);
    window.addEventListener('resize', S.resizeHandler);
    fit();
  }

  /* ============================================================
     inputs
     ============================================================ */
  function fighterInputFor(entity, map) {
    const inp = entity.input;
    inp.left = !!S.keys[map.left];
    inp.right = !!S.keys[map.right];
    inp.up = !!S.keys[map.up];
    inp.down = !!S.keys[map.down];
    inp.normal = !!S.keys[map.normal];
    inp.jump = !!S.keys[map.jump];
    inp.skill1 = !!S.keys[map.skill1];
    inp.skill2 = !!S.keys[map.skill2];
    inp.ultimate = !!S.keys[map.ultimate];
    inp.dashLeft = !!S.keys[map.dashLeft];
    inp.dashRight = !!S.keys[map.dashRight];
    const b = S.buffers[entity.id];
    if (b) {
      inp.pressed.jump = b.jump;
      inp.pressed.normal = b.normal;
      inp.pressed.skill1 = b.skill1;
      inp.pressed.skill2 = b.skill2;
      inp.pressed.ultimate = b.ultimate;
      inp.pressed.dashLeft = b.dashLeft;
      inp.pressed.dashRight = b.dashRight;
      inp.pressed.down = b.down;
      for (const k in b) b[k] = false;
    }
  }
  function applyLocalInputs() {
    if (!S) return;
    S.localPlayers.forEach((entry) => {
      const f = S.engine.getFighter(entry.fighterId);
      if (f && !f.dead) fighterInputFor(f, entry.map);
    });
  }

  /* ============================================================
     HUD
     ============================================================ */
  function setupHud() {
    const engine = S.engine;
    const mode = S.config.mode;
    const isSurvival = mode === 'survival';
    const isMelee = mode === 'melee';
    const isCustom = mode === 'custom';
    const isMulti = isMultiMode(mode);
    const isLocal = mode === 'local';
    const isTraining = mode === 'training';
    const isAi = isSpectatorConfig(S.config, engine);
    const p1 = engine.p1;
    const p2 = engine.p2;
    const p1Team = p1 && isCustom
      ? (D.CUSTOM_TEAM_MAP[Number(String(p1.team).replace(/^team/, ''))] || D.CUSTOM_TEAM_MAP[0] || { name: '单人' }).name
      : '';
    const survivalEnemies = isSurvival ? engine.fighters.filter((f) => f !== p1) : [];
    // v19 / v20: 大混战 and 对战位 list every other seat in the right column.
    const multiRivals = isMulti ? engine.fighters.filter((f) => f !== p1) : [];
    const humanP2 = !!(p2 && p2.human && !p2.remote);
    // v18: in 斗蛐蛐 both seats are AI, so neither side is "the player".
    const sideTag = (f) => (f.isPlayer1 ? (isAi ? 'AI 1' : 'P1') : f.dummy ? '木桩' : isCustom ? (f.human ? 'P2' : f.team === p1.team ? '队友' : '对手') : isLocal ? 'P2' : isAi ? 'AI 2' : (isMelee ? '斗士 ' + ((f.index || 0) + 1) : '对手'));
    const trayPlayers = [p1];
    if (p2 && p2.human) trayPlayers.push(p2);

    const playerCard = (f, side) => {
      if (!f) return '';
      return `<div class="hud-player ${side}" data-fcard="${f.id}">
        <div class="hud-portrait" style="--fc:${f.char.color};--fa:${f.char.accent}"><canvas data-hud-portrait="${f.id}"></canvas></div>
        <div class="hud-player-body">
          <div class="hud-player-top">
            <span class="hud-side-tag">${sideTag(f)}</span>
            <span class="hud-player-name">${U.esc(f.char.name)}</span>
            ${f.awaken ? '<span class="hud-awaken-tag" title="觉醒状态：技能词条与数值来自觉醒设置">觉醒</span>' : ''}
            <span class="hud-player-title">${U.esc(f.char.title)}</span>
            <span class="hud-relic-pips">${f.relics.map((r) => `<i style="--rc:${r.color}" title="${U.esc(r.name)}">${R.relicIconSVG(r, 10) || U.esc(r.glyph || '')}</i>`).join('')}</span>
          </div>
          <div class="hud-hp-track"><i class="hud-hp-fill"></i><i class="hud-shield-fill"></i></div>
          <div class="hud-player-bottom">
            <span class="hud-hp-text">${Math.ceil(f.hp)} / ${f.maxHp}</span>
            <span class="hud-status-row"></span>
          </div>
        </div>
      </div>`;
    };

    const enemyList = `<div class="hud-side-right"><div class="hud-enemies">
      ${survivalEnemies.map((f) => `<div class="hud-enemy-row" data-fcard="${f.id}">
        <span class="eh-avatar"><canvas data-hud-portrait="${f.id}"></canvas></span>
        <span class="eh-copy"><b>${U.esc(f.char.name)} <em>${U.esc(f.displayName)}</em>${f.awaken ? '<em class="eh-awaken" title="觉醒状态">觉醒</em>' : ''}</b><span class="eh-bar"><i class="eh-fill" style="background:${f.char.color}"></i></span></span>
        <span class="eh-hp">${Math.ceil(f.hp)}</span>
      </div>`).join('')}
    </div></div>`;

    // v19 / v20: 大混战 and 对战位 roster. Everyone else is listed in seat
    // order; a 对战位 rival also carries its team colour and an ally mark.
    const multiList = `<div class="hud-side-right"><div class="hud-enemies is-melee ${isCustom ? 'is-custom' : ''}">
      ${multiRivals.map((f) => {
        const ally = isCustom && f.team === p1.team;
        const team = isCustom ? (D.CUSTOM_TEAM_MAP[Number(String(f.team).replace(/^team/, ''))] || D.CUSTOM_TEAM_MAP[0]) : null;
        return `<div class="hud-enemy-row ${ally ? 'is-ally' : ''}" data-fcard="${f.id}">
        <span class="eh-avatar"><canvas data-hud-portrait="${f.id}"></canvas></span>
        <span class="eh-copy"><b><em class="eh-seat">${(f.index || 0) + 1}</em>${U.esc(f.char.name)}${f.awaken ? '<em class="eh-awaken" title="觉醒状态">觉醒</em>' : ''}${ally ? '<em class="eh-ally">队友</em>' : ''}${team ? `<em class="eh-team" style="--tc:${team.color}">${U.esc(team.short)}</em>` : ''}</b><span class="eh-bar"><i class="eh-fill" style="background:${f.char.color}"></i></span></span>
        <span class="eh-hp">${Math.ceil(f.hp)}</span>
        <span class="eh-place" data-place="${f.id}">${f.place ? '#' + f.place : ''}</span>
      </div>`;
      }).join('')}
    </div></div>`;

    const tray = (f, side, humanIn) => {
      if (!f) return '';
      const human = humanIn !== false && !!f.human;
      const controls = f.isPlayer1 ? S.config.p1.controls || S.config.project.controls.p1 : (S.config.p2 && S.config.p2.controls) || S.config.project.controls.p2;
      const slots = [
        { slot: 'normal', key: controls.normal, name: f.char.normal.enabled ? (f.char.normal.name || '攻击') : '无普通攻击', glyph: f.char.normal.enabled ? (f.char.normal.style === 'projectile' ? '➤' : '⚔') : '—', disabled: !f.char.normal.enabled },
        { slot: 'skill1', key: controls.skill1, name: f.char.skills.skill1.name, glyph: '1' },
        { slot: 'skill2', key: controls.skill2, name: f.char.skills.skill2.name, glyph: '2' },
        { slot: 'ultimate', key: controls.ultimate, name: f.char.skills.ultimate.name, glyph: '★' }
      ];
      // v18: an AI seat has no keys, so its chips read AUTO and the dash row
      // keeps only the cooldown readouts.
      const dashCell = (key, dashSide) => human
        ? `<span class="dash-cell"><b>${U.keyLabel(key)}</b><em class="dash-cd" data-dash-fighter="${f.id}" data-dash-side="${dashSide}"></em></span>`
        : `<span class="dash-cell is-auto"><em class="dash-cd" data-dash-fighter="${f.id}" data-dash-side="${dashSide}"></em></span>`;
      return `<div class="hud-tray ${side} ${human ? '' : 'is-ai'}" data-tray="${f.id}">
        <div class="hud-tray-head"><span class="tray-tag">${sideTag(f)}</span><span class="tray-name">${U.esc(f.char.name)}</span>${human ? '' : '<span class="tray-ai-tag" title="这一侧由 AI 操作">AI</span>'}<span class="tray-dash">${dashCell(controls.dashLeft, 'left')}${dashCell(controls.dashRight, 'right')}${dashCell(controls.down, 'down')}<span class="dash-label">瞬身</span></span></div>
        <div class="hud-moves">
          ${slots.map((s) => `<div class="hud-skill ${s.disabled ? 'is-disabled' : ''}" data-skill-owner="${f.id}" data-slot="${s.slot}">
            <span class="hs-glyph">${s.glyph}</span>
            <span class="hs-key ${human ? '' : 'is-auto'}">${human ? U.keyLabel(s.key) : 'AUTO'}</span>
            <span class="hs-name">${U.esc(s.name)}</span>
            <span class="hs-cd" style="height:0%"></span>
            <span class="hs-cd-text"></span>
          </div>`).join('')}
        </div>
        ${f.char.mechanics && f.char.mechanics.vector ? `<div class="hud-vector-dim" data-vector-fighter="${f.id}" title="每 +1 维，普通攻击多发射一条矢量射线；每条射线分别结算伤害。">
          <span>矢量维数</span><b>×${f.vectorDim || 1}</b><i>每 +1 维，普攻 +1 道射线</i>
        </div>` : ''}
        ${f.char.mechanics && f.char.mechanics.bolan || f.charId === 'char_bolan' ? (() => {
          // v19: 能量值 sits directly under the cooldown row. One pip per
          // point, the current total on the right, and a title that spells
          // out how the pool is earned and spent.
          const max = S.engine.bolanMax ? S.engine.bolanMax(f) : Math.max(1, Math.round(Number(f.char.energyMax) || 25));
          const cur = Math.round(Number(f.bolanEnergy) || 0);
          return `<div class="hud-bolan-energy" data-bolan-fighter="${f.id}" data-bolan-max="${max}" title="能量值：普攻命中 +1，水瀑流朦 +5；未觉醒上限 25，镜海上限 50；能量值满时自动刷新大招；波塞冬之潮消耗全部能量，每段伤害 25 + 2 × 消耗能量。">
            <span class="hbe-label">能量值</span>
            <span class="hbe-track">${Array.from({ length: max }, (_, i) => `<i class="hbe-pip${i < cur ? ' on' : ''}"></i>`).join('')}</span>
            <b class="hbe-value">${cur}</b>
          </div>`;
        })() : ''}
        <div class="hud-strength" data-strength-fighter="${f.id}" ${(Number(f.strength) || 0) > 0 ? '' : 'hidden'} title="力量：每 1 点使该角色造成的所有直接伤害 +1；持续伤害、反伤和自伤不计。">
          <span>力量</span><b>×${Math.max(0, Number(f.strength) || 0)}</b><i>直接伤害 +${Math.max(0, Number(f.strength) || 0)}</i>
        </div>
      </div>`;
    };

    const html = `<div class="hud">
      <div class="hud-top">
        <div class="hud-panel-col hud-panel-left">
          ${playerCard(p1, 'p1')}
          ${tray(p1, 'p1', !isAi)}
        </div>
        <div class="hud-center">
          <span class="hud-mode-badge">${MODE_LABEL[mode] || '对战'}${(engine.awaken || engine.fighters.some((f) => f.awaken)) ? ' · 觉醒' : ''}</span>
          <div class="hud-timer" id="hudTimer">${isTraining ? '0:00' : U.formatTime(S.engine.timeLeft)}</div>
          <div class="hud-sub" id="hudSub">${isTraining ? '它不会还手。' : isAi ? (isCustom ? '全部由 AI 操作 · 观战中' : '双方 AI 自动对战') : isSurvival ? '剩余猎人 ' + survivalEnemies.filter((f) => !f.dead).length : isMulti ? '场上还剩 ' + (multiRivals.filter((f) => !f.dead).length + 1) + ' 人' + (isCustom ? ' · ' + p1Team : '') : '击倒你的对手'}</div>
          <div class="hud-speed" id="hudSpeed">时间 100%</div>
        </div>
        <div class="hud-panel-col hud-panel-right">
          ${isSurvival ? enemyList : isMulti ? multiList : (p2 ? playerCard(p2, 'p2') : '')}
          ${(isLocal || isAi || isCustom) && p2 ? tray(p2, 'p2', isLocal || isCustom) : ''}
        </div>
      </div>
      <div class="hud-bottom">
        <div class="hud-center-bottom ${isTraining ? 'training-mode' : ''}">
          ${isTraining ? `<div class="training-panel" id="trainingPanel">
            <div class="tp-head"><span>木桩测试</span><em id="tpTime">0.0s</em><button type="button" data-game-action="training-reset">重置</button></div>
            <div class="tp-grid">
              <div><span>当前 DPS</span><b id="tpDps">0.0</b></div>
              <div><span>平均 DPS</span><b id="tpAvg">0.0</b></div>
              <div><span>峰值 DPS</span><b id="tpPeak">0.0</b></div>
              <div><span>总伤害</span><b id="tpTotal">0</b></div>
              <div><span>命中</span><b id="tpHits">0</b></div>
              <div><span>最大单次</span><b id="tpMax">0</b></div>
            </div>
            <div class="tp-breakdown" id="tpBreakdown">等待第一次命中。</div>
          </div>` : ''}
          ${isAi ? `<div class="spectator-bar" id="spectatorBar">
            <span class="spec-live"><i></i>观战中</span>
            <span class="spec-copy"><b>${isCustom ? '对战位' : '斗蛐蛐'}</b> · ${isCustom ? '所有对战位都由 AI 操作，你只负责看' : '两边都是 AI，你只负责看'}</span>
            <span class="spec-keys"><em>T</em>加速 <em>R</em>重开 <em>空格</em>暂停</span>
            <button type="button" class="spec-btn" data-game-action="speed" id="specSpeed">×1 正常</button>
            <button type="button" class="spec-btn" data-game-action="autonext" id="specAutoNext">自动连斗：关</button>
          </div>` : ''}
          <div class="hud-hint" data-hint ${isTraining || isAi ? 'hidden' : ''}></div>
          <div class="hud-utils">
            ${humanP2 || isLocal ? '' : ''}
            <button type="button" class="hud-icon-btn" data-game-action="sound" title="开关声音">${U.icon('sound')}</button>
            <button type="button" class="hud-icon-btn" data-game-action="fps" title="帧率">FPS</button>
            <button type="button" class="hud-icon-btn" data-game-action="pause" title="暂停（Esc）">${U.icon('pause')}</button>
            <button type="button" class="hud-icon-btn danger" data-game-action="quit" title="退出对战">${U.icon('close')}</button>
          </div>
        </div>
      </div>
      <div class="game-countdown" id="gameCountdown"><span>3</span><small>准备</small></div>
      <div class="game-announce" id="gameAnnounce"></div>
      <div class="game-fps" id="gameFps" hidden></div>
      <div class="hud-vignette"></div>
      <div class="hud-scanlines"></div>
    </div>`;

    $('#gameUI').innerHTML = html;
    S.hud = {
      timer: $('#hudTimer'),
      sub: $('#hudSub'),
      countdown: $('#gameCountdown'),
      announce: $('#gameAnnounce'),
      fps: $('#gameFps'),
      speed: $('#hudSpeed'),
      hint: $('[data-hint]'),
      spectator: $('#spectatorBar'),
      specSpeed: $('#specSpeed'),
      specAuto: $('#specAutoNext'),
      nextIn: null,
      training: {
        time: $('#tpTime'), dps: $('#tpDps'), avg: $('#tpAvg'), peak: $('#tpPeak'),
        total: $('#tpTotal'), hits: $('#tpHits'), max: $('#tpMax'), breakdown: $('#tpBreakdown')
      }
    };
    // player cards map
    const chars = {};
    S.engine.fighters.forEach((f) => { chars[f.id] = f.char; });
    requestAnimationFrame(() => {
      U.$$('[data-hud-portrait]', $('#gameUI')).forEach((canvas) => {
        const id = canvas.getAttribute('data-hud-portrait');
        const ch = chars[id];
        if (ch) R.paintPortrait(canvas, ch, { label: false });
      });
    });
    buildHints();
    updateHud(true);
  }

  function buildHints() {
    if (!S || !S.hud.hint) return;
    if (isSpectatorConfig(S.config, S.engine)) { S.hud.hint.innerHTML = ''; return; }
    const p1c = S.config.p1.controls || S.config.project.controls.p1;
    const p2c = S.config.p2 && S.config.p2.controls ? S.config.p2.controls : S.config.project.controls.p2;
    const group = (title, c) => `<span class="hint-group"><em>${title}</em><span><b>${U.keyLabel(c.left)}</b><b>${U.keyLabel(c.right)}</b> 移动</span><span><b>${U.keyLabel(c.jump)}</b> 跳跃</span><span><b>${U.keyLabel(c.normal)}</b> 攻击</span><span><b>${U.keyLabel(c.skill1)}</b><b>${U.keyLabel(c.skill2)}</b> 技能</span><span><b>${U.keyLabel(c.ultimate)}</b> 大招</span><span><b>${U.keyLabel(c.dashLeft)}</b>左闪 <b>${U.keyLabel(c.dashRight)}</b>右闪 <b>${U.keyLabel(c.down)}</b>下闪</span><span class="hint-faint"><b>Esc</b> 暂停</span></span>`;
    S.hud.hint.innerHTML = group('P1', p1c) + ((S.config.mode === 'local' || (S.config.mode === 'custom' && S.config.p2 && S.config.p2.human)) ? group('P2', p2c) : '');
  }

  function updateHud(force) {
    if (!S || !S.engine) return;
    const now = performance.now();
    if (!force && now - S.lastHud < 66) return;
    S.lastHud = now;
    const engine = S.engine;
    if (S.hud.timer) {
      if (S.training) {
        if (!S.training.startAt && engine.phase === 'fighting') S.training.startAt = engine.time;
        const elapsed = S.training.startAt ? Math.max(0, engine.time - S.training.startAt) : 0;
        S.hud.timer.textContent = U.formatTime(elapsed);
        S.hud.timer.classList.remove('low');
      } else {
        S.hud.timer.textContent = engine.phase === 'countdown' ? U.formatTime(engine.duration) : U.formatTime(engine.timeLeft);
        S.hud.timer.classList.toggle('low', engine.phase === 'fighting' && engine.timeLeft <= 20);
      }
    }
    if (S.hud.sub) {
      if (S.training) {
        S.hud.sub.textContent = engine.phase === 'countdown' ? '准备' : '它不会还手。';
      } else if (S.config.mode === 'survival') {
        const total = engine.fighters.length - 1;
        const alive = engine.fighters.filter((f) => f !== engine.p1 && !f.dead).length;
        const mobs = engine.minions.filter((m) => !m.dead).length;
        S.hud.sub.textContent = alive ? `剩余猎人 ${alive} / ${total}${engine.minionLevel !== 'none' ? ' · 小兵 ' + mobs : ''}` : '围猎结束';
      } else if (isSpectatorConfig(S.config, engine)) {
        S.hud.sub.textContent = engine.phase === 'fighting'
          ? (S.config.mode === 'custom' ? '全部由 AI 操作 · 观战中' : '双方 AI 自动对战')
          : engine.phase === 'over' ? '本局结束' : '准备';
      } else if (isMultiMode(S.config.mode)) {
        const alive = engine.fighters.filter((f) => !f.dead).length;
        const ally = engine.p1 ? engine.fighters.filter((f) => !f.dead && f.team === engine.p1.team).length : 0;
        S.hud.sub.textContent = engine.phase === 'fighting'
          ? `场上还剩 ${alive} / ${engine.fighters.length} 人` + (S.config.mode === 'custom' && engine.p1 ? ` · 我方 ${ally} 人` : '')
          : engine.phase === 'over' ? '本局结束' : '准备';
      } else if (engine.phase === 'fighting') {
        S.hud.sub.textContent = '对战中';
      }
    }
    if (S.hud.speed) {
      const ts = engine.timeScale || 1;
      const cineOn = !!(engine.hasActiveCinematic && engine.hasActiveCinematic());
      const pct = Math.round(ts * 100);
      if (isSpectatorConfig(S.config, engine)) {
        // v18 / v20: the spectator speed multiplier sits on top of the
        // engine's own tempo, so it is labelled separately from the
        // time-scale readout.
        S.hud.speed.textContent = `×${S.speedMul} ${S.speedMul > 1 ? '快进' : '正常'}${cineOn ? ' · 慢镜头' : engine.slowMode ? ' · 慢速' : ''}`;
        S.hud.speed.classList.toggle('is-slowmo', cineOn);
        S.hud.speed.classList.toggle('is-slow', !!engine.slowMode && !cineOn);
      } else {
        S.hud.speed.textContent = cineOn ? `慢镜头 · 时间 ${pct}%` : (engine.slowMode ? `慢速模式 · 时间 ${pct}%` : `时间 ${pct}%`);
        S.hud.speed.classList.toggle('is-slowmo', cineOn);
        S.hud.speed.classList.toggle('is-slow', !!engine.slowMode && !cineOn);
      }
    }
    // v18: 斗蛐蛐 spectator buttons + auto-rematch countdown.
    if (S.hud.specSpeed) {
      S.hud.specSpeed.textContent = `×${S.speedMul} ${S.speedMul > 1 ? '快进' : '正常'}`;
      S.hud.specSpeed.classList.toggle('is-on', S.speedMul > 1);
    }
    if (S.hud.specAuto) {
      S.hud.specAuto.textContent = `自动连斗：${S.autoNext ? '开' : '关'}`;
      S.hud.specAuto.classList.toggle('is-on', S.autoNext);
    }
    if (S.hud.nextIn && S.autoNext && S.resultShown) {
      const remain = S.autoNextAt ? Math.max(0, (S.autoNextAt - performance.now()) / 1000) : 5;
      S.hud.nextIn.textContent = Math.max(0, Math.ceil(remain)) + ' 秒后开始下一局';
    }
    // fighter cards
    engine.fighters.forEach((f) => {
      const card = U.$$(`[data-fcard="${f.id}"]`, $('#gameUI'));
      card.forEach((el) => {
        el.classList.toggle('is-dead', f.dead);
        const hpFill = el.querySelector('.hud-hp-fill');
        const shFill = el.querySelector('.hud-shield-fill');
        if (hpFill) hpFill.style.width = Math.max(0, f.hp / f.maxHp * 100) + '%';
        if (shFill) shFill.style.width = Math.max(0, Math.min(1, f.shield / f.maxHp) * 100) + '%';
        const hpText = el.querySelector('.hud-hp-text');
        if (hpText) hpText.textContent = `${Math.max(0, Math.ceil(f.hp))} / ${f.maxHp}`;
        const ehHp = el.querySelector('.eh-hp');
        if (ehHp) ehHp.textContent = Math.max(0, Math.ceil(f.hp));
        const ehFill = el.querySelector('.eh-fill');
        if (ehFill) ehFill.style.width = Math.max(0, f.hp / f.maxHp * 100) + '%';
        const status = el.querySelector('.hud-status-row');
        if (status) status.innerHTML = statusHTML(f, engine.time);
      });
    });
    // trays
    U.$$('.hud-skill', $('#gameUI')).forEach((slotEl) => {
      const owner = S.engine.getFighter(slotEl.getAttribute('data-skill-owner'));
      if (!owner) return;
      const slot = slotEl.getAttribute('data-slot');
      let cd = owner.cooldowns[slot] || 0;
      let base = slot === 'normal' ? Math.max(.25, 1 / Math.max(.2, owner.char.normal.attackSpeed || 1)) : Number(owner.char.skills[slot].cooldown) || 1;
      // Match the effective cooldown the engine actually assigned, so a
      // cooldown-reduction relic (or 便携式液氮 on the ultimate) starts its
      // sweep at 100% instead of already part-filled.
      base *= 1 - U.clamp(Number(owner.static && owner.static.cdrPct) || 0, 0, 75) / 100;
      if (slot === 'ultimate') base *= 1 - U.clamp(Number(owner.static && owner.static.ultCdrPct) || 0, 0, 90) / 100;
      const ratio = U.clamp(cd / Math.max(.2, base), 0, 1);
      const cdEl = slotEl.querySelector('.hs-cd');
      const cdText = slotEl.querySelector('.hs-cd-text');
      if (cdEl) cdEl.style.height = ratio > 0 ? Math.max(6, ratio * 100) + '%' : '0%';
      if (cdText) cdText.textContent = cd > 0.06 ? cd.toFixed(cd >= 3 ? 0 : 1) : '';
      slotEl.classList.toggle('is-cooling', cd > .06);
      slotEl.classList.toggle('is-ready', cd <= .06 && !slotEl.classList.contains('is-disabled'));
    });
    U.$$('[data-dash-fighter]', $('#gameUI')).forEach((el) => {
      const f = S.engine.getFighter(el.getAttribute('data-dash-fighter'));
      if (!f) return;
      const side = el.getAttribute('data-dash-side') || 'left';
      const cds = f.dashCds || { left: f.cooldowns.dash || 0, right: f.cooldowns.dash || 0, down: f.cooldowns.dash || 0 };
      const cd = Number(cds[side]) || 0;
      el.textContent = cd > .06 ? cd.toFixed(cd >= 3 ? 0 : 1) : '就绪';
      el.classList.toggle('ready', cd <= .06);
    });
    // 矢量之王: the passive counter sits directly under the cooldown bar and
    // follows the live dimension, including the +1 from 袖珍脉冲 at spawn.
    U.$$('[data-vector-fighter]', $('#gameUI')).forEach((el) => {
      const f = S.engine.getFighter(el.getAttribute('data-vector-fighter'));
      if (!f) return;
      const dim = Math.max(1, Number(f.vectorDim) || 1);
      const value = el.querySelector('b');
      if (value) value.textContent = '×' + dim;
      el.classList.toggle('is-ult', !!(f.vectorUltUntil > engine.time));
    });
    // 波澜: the 能量值 row under the cooldown bar. Pips are toggled rather than
    // rebuilt every frame, and the row lights up when the ultimate would hit
    // hard (half a pool or more) and again at a full pool.
    U.$$('[data-bolan-fighter]', $('#gameUI')).forEach((el) => {
      const f = S.engine.getFighter(el.getAttribute('data-bolan-fighter'));
      if (!f) return;
      const max = Math.max(1, Number(el.getAttribute('data-bolan-max')) || 50);
      const energy = U.clamp(Math.round(Number(f.bolanEnergy) || 0), 0, max);
      const value = el.querySelector('.hbe-value');
      if (value) value.textContent = String(energy);
      const pips = el.querySelectorAll('.hbe-pip');
      for (let i = 0; i < pips.length; i++) pips[i].classList.toggle('on', i < energy);
      el.classList.toggle('is-half', energy >= Math.ceil(max / 2));
      el.classList.toggle('is-full', energy >= max);
      el.classList.toggle('is-armed', !!(f.bolanQi && (f.bolanQi.count || f.bolanQi) > 0));
    });
    // v21: 力量. Every fighter can carry stacks; the tray row is hidden at 0.
    U.$$('[data-strength-fighter]', $('#gameUI')).forEach((el) => {
      const f = S.engine.getFighter(el.getAttribute('data-strength-fighter'));
      if (!f) return;
      const value = Math.max(0, Math.round(Number(f.strength) || 0));
      el.hidden = value <= 0;
      const b = el.querySelector('b');
      const i = el.querySelector('i');
      if (b) b.textContent = '×' + value;
      if (i) i.textContent = '直接伤害 +' + value;
    });
    // 大混战: the placement badge on an eliminated rival.
    if (isMultiMode(S.config.mode)) {
      U.$$('[data-place]', $('#gameUI')).forEach((el) => {
        const f = S.engine.getFighter(el.getAttribute('data-place'));
        if (!f) return;
        el.textContent = f.place ? '#' + f.place : '';
        el.classList.toggle('on', !!f.place);
      });
    }
    if (S.hud.fps && !S.hud.fps.hidden) {
      const ents = S.engine.fighters.length + S.engine.minions.filter((m) => !m.dead).length;
      S.hud.fps.textContent = `${Math.round(S.fps)} FPS · ${ents} 角色/小兵 · ${S.engine.projectiles.length} 投射物`;
    }
    if (S.training) updateTrainingPanel();
  }

  function updateTrainingPanel() {
    if (!S || !S.training || !S.hud.training || !S.hud.training.total) return;
    const engine = S.engine;
    const f = engine.p1;
    if (!f) return;
    if (!S.training.startAt && engine.phase === 'fighting') S.training.startAt = engine.time;
    const elapsed = S.training.startAt ? Math.max(0, engine.time - S.training.startAt) : 0;
    const now = engine.time;
    const recent = S.training.log.filter((e) => now - e.at <= 5);
    S.training.log = recent;
    const recentTotal = recent.reduce((sum, e) => sum + e.amount, 0);
    const window = Math.min(5, Math.max(.6, elapsed));
    const current = recentTotal / window;
    const total = f.stats.damageDealt || 0;
    const average = total / Math.max(.6, elapsed);
    S.training.peak = Math.max(S.training.peak || 0, current);
    const h = S.hud.training;
    h.time.textContent = elapsed.toFixed(1) + 's';
    h.dps.textContent = current.toFixed(1);
    h.avg.textContent = average.toFixed(1);
    h.peak.textContent = S.training.peak.toFixed(1);
    h.total.textContent = Math.round(total).toLocaleString();
    h.hits.textContent = String(f.stats.hits || 0);
    h.max.textContent = Math.round(f.stats.maxHit || 0).toLocaleString();
    const names = { normal: '普通攻击', skill1: '技能 1', skill2: '技能 2', ultimate: '大招', other: '其他' };
    const entries = Object.entries(f.stats.damageBySlot || {}).filter(([, value]) => value > 0).sort((a, b) => b[1] - a[1]);
    h.breakdown.textContent = entries.length
      ? entries.map(([slot, value]) => `${names[slot] || slot} ${Math.round(value / Math.max(1, total) * 100)}%`).join('  /  ')
      : '等待第一次命中。';
  }

  function resetTraining() {
    if (!S || !S.training) return;
    const p1 = S.engine.p1;
    if (p1) {
      p1.stats = { damageDealt: 0, damageTaken: 0, healing: 0, kills: 0, casts: 0, shieldGiven: 0, hits: 0, maxHit: 0, damageBySlot: {} };
      p1.hp = p1.maxHp;
      p1.shield = 0;
      Object.keys(p1.cooldowns || {}).forEach((k) => { p1.cooldowns[k] = 0; });
      p1.x = p1.startX;
      p1.y = p1.startY;
      p1.vx = 0; p1.vy = 0;
      p1.invulnUntil = 0;
      p1.hurtInvulnUntil = 0;
      // Clear the long-running buff visuals too, so a reset does not leave a
      // 御剑加速 / 潜能爆发 aura hanging on the training dummy screen.
      p1.newleafBoostUntil = 0;
      p1.ultUntil = 0;
      p1.speedUntil = 0;
      p1.hasteUntil = 0;
      // 矢量之王的维数在训练重置时回到开局值（袖珍脉冲仍然 +1）。
      p1.vectorDim = 1 + (Array.isArray(p1.relicData) && p1.relicData.some((r) => r && (r.id === 'relic_pocketpulse' || r.special === 'pocketPulse')) ? 1 : 0);
      p1.vectorUltUntil = 0;
      p1.vectorSurgeUntil = 0;
      p1.boxerBurstUntil = 0;
      p1.boxerUltUntil = 0;
      p1.boxerUltHealPool = 0;
    }
    if (S.engine.p2) {
      S.engine.p2.hp = S.engine.p2.maxHp;
      S.engine.p2.shield = 0;
    }
    S.training = { log: [], startAt: S.engine.phase === 'fighting' ? S.engine.time : null, peak: 0 };
    S.engine.cinematicTriggers = [];
    S.engine.timeScale = S.engine.baseTimeScale;
    updateHud(true);
  }

  function statusHTML(f, time) {
    if (f.dead) return '<span class="st-chip dead">倒地</span>';
    const parts = [];
    if (f.invulnUntil > time) parts.push(['invuln', '无敌']);
    if (f.shield > 0) {
      const shieldDr = Number(f.static && f.static.shieldDr) || 0;
      parts.push(['shield', '护盾 ' + Math.round(f.shield) + (shieldDr > 0 ? ' · 免伤 ' + Math.round(shieldDr) + '%' : '')]);
    }
    if (f.charId === 'char_dung' && f.ultUntil > time) parts.push(['ult', '潜能爆发']);
    if (f.char && f.char.mechanics && f.char.mechanics.vector && f.vectorUltUntil > time) parts.push(['ult', '矢量升维']);
    // 拳击手's own state comes first so 旧相片 / 杀死命运 are not pushed out
    // of the small chip row by the generic haste / speed chips.
    if (f.char && f.char.mechanics && f.char.mechanics.boxer) {
      if (f.boxerUltUntil > time) parts.push(['ult', '无终连打']);
      if (f.boxerBurstUntil > time) parts.push(['haste', '潜能爆发']);
      if (Array.isArray(f.relicData) && f.relicData.some((r) => r && (r.id === 'relic_oldphoto' || r.special === 'oldPhoto'))) {
        const missing = U.clamp(1 - (f.hp || 0) / Math.max(1, f.maxHp || 1), 0, 1);
        const dr = Math.round(missing * 50);
        if (dr > 0) parts.push(['dr', '旧相片 免伤 ' + dr + '%']);
      }
      if (f.static && f.static.missingHastePct > 0) {
        const missing = U.clamp(1 - (f.hp || 0) / Math.max(1, f.maxHp || 1), 0, 1);
        if (missing > .01) parts.push(['haste', '命运 +' + Math.round(f.static.missingHastePct * missing) + '% 攻速']);
      }
    }
    if (f.hasteUntil > time) parts.push(['haste', '攻击↑']);
    if (f.speedUntil > time) parts.push(['speedBoost', f.char && f.char.mechanics && f.char.mechanics.vector ? '矢量加速' : '速度↑']);
    if (f.newleafBoostUntil > time) parts.push(['speedBoost', '御剑加速']);
    if (f.roninUlt && f.roninUlt.until > time) parts.push(['dr', `送葬 · 免伤 ${D.RONIN_ULT_DR}%`]);
    if (f.roninFlurry) parts.push(['haste', '五连无明']);
    if (f.slowUntil > time) parts.push(['slow', '减速']);
    if (f.slowAtkUntil > time) parts.push(['slowAtk', '攻击↓']);
    if (f.dotUntil > time) parts.push(['dot', '持续伤害 ×' + ((f.dotStacks && f.dotStacks.length) || 1)]);
    if (f.dotVulnUntil > time) parts.push(['dotAmp', '持续伤害 +' + Math.round(f.dotVulnPct || 0) + '%']);
    if (f.stunUntil > time) parts.push(['stun', '眩晕']);
    const rawDr = Math.max(Number(f.static && f.static.dr) || 0, f.drUntil > time ? Number(f.drTimedAmount) || 0 : 0);
    if (rawDr > 0) parts.push(['dr', '减伤 ' + Math.round(D.drPercent(rawDr)) + '%']);
    return parts.slice(0, 6).map(([cls, label]) => `<span class="st-chip ${cls}">${label}</span>`).join('');
  }

  /* ============================================================
     game loop
     ============================================================ */
  function tick(t) {
    if (!S) return;
    S.raf = requestAnimationFrame(tick);
    if (!S.lastTime) S.lastTime = t;
    let dt = Math.min(.08, (t - S.lastTime) / 1000);
    S.lastTime = t;
    if (dt < 0) dt = 0;
    S.frames++;
    S.fpsTime += dt;
    if (S.fpsTime >= .5) { S.fps = S.frames / S.fpsTime; S.frames = 0; S.fpsTime = 0; }
    const engine = S.engine;

    if (!S.paused) {
      if (S.entry) {
        S.entry.t += dt;
        if (engine.phase === 'countdown') {
          // v17: the portraits now snap in much faster (about 0.2 s instead
          // of 0.62 s) so the countdown spends more time on the artwork and
          // less time on the slide.
          S.entry.enter = U.clamp((3.35 - engine.countdown) / .2, 0, 1);
          S.entry.exit = 0;
        } else if (engine.phase === 'fighting' || engine.phase === 'over') {
          S.entry.enter = 1;
          // ... and clear the screen just as quickly when 开打 appears.
          S.entry.exit = Math.min(1, S.entry.exit + dt / .15);
        }
        if (S.entry.exit >= 1) S.entry.visible = false;
        const uiRoot = $('#gameUI');
        if (uiRoot) uiRoot.classList.toggle('is-entry', S.entry.visible && (engine.phase === 'countdown' || S.entry.exit < 1));
      }
      if (engine.phase === 'countdown') {
        const count = Math.max(1, Math.ceil(engine.countdown - .35));
        showCountdown(count);
      } else if (engine.phase === 'fighting') {
        hideCountdown();
        if (!S.fightAnnounced) {
          S.fightAnnounced = true;
          announce('开打', S.config.arenaId ? '' : '', '#d8ff5f');
          U.Audio.play('go');
        }
      }
      if (S.hitstop > 0) {
        S.hitstop = Math.max(0, S.hitstop - dt);
      } else if (!S.resultShown) {
        // v18: 斗蛐蛐 fast-forward multiplies the accumulator, not the engine:
        // the simulation still runs in fixed 1/60 s steps, only more of them.
        S.acc += dt * (S.speedMul || 1);
        let steps = 0;
        while (S.acc >= FIXED && steps < 8) {
          applyLocalInputs();
          engine.update(FIXED);
          S.acc -= FIXED;
          steps++;
          if (engine.phase === 'over') break;
        }
        if (steps === 0) {
          // still send network/input state? no-op
        }
      }
      const events = engine.consumeEvents();
      if (events.length) handleEvents(events);
      if (S.networkHost) queueNetwork(events, dt);
      updateFx(dt * (engine.timeScale || 1) * (S.speedMul || 1));
      updateCamera(dt);
      S.shake = Math.max(0, S.shake - dt * 24);
      if (S.flash > 0) S.flash = Math.max(0, S.flash - dt * 2.4);
      if (engine.phase === 'over' && !S.ended) endGame();
      if (S.ended && !S.resultShown) {
        S.resultTimer += dt;
        if (S.resultTimer > .75) showResult();
      }
    } else {
      updateFx(dt * .15);
      if (S.networkHost) queueNetwork([], dt);
    }
    // v18: 斗蛐蛐 auto-rematch — keep dealing new rounds while the spectator
    // watches. The result screen pauses the match, so this has to sit outside
    // the running branch. Restarting replaces S, so this frame stops here.
    if (S.resultShown && S.autoNext && isSpectatorConfig(S.config, S.engine)) {
      if (!S.autoNextAt) S.autoNextAt = performance.now() + 5000;
      if (performance.now() >= S.autoNextAt) { restart(); return; }
    }
    draw();
    updateHud(false);
  }

  function queueNetwork(events, dt) {
    if (!S || !S.networkHost) return;
    if (events && events.length) {
      S.netQueue.push(...events.filter((e) => e.type !== 'gameOver').slice(0, 80));
      if (S.netQueue.length > 140) S.netQueue = S.netQueue.slice(-140);
    }
    S.netTimer += dt;
    if (S.netTimer < .05) return;
    S.netTimer = 0;
    try {
      S.networkHost.send({
        type: 'state',
        snapshot: S.engine.snapshot({ mode: S.config.mode }),
        events: S.netQueue
      });
      S.netQueue = [];
    } catch (err) {
      console.warn('network send failed', err);
    }
  }

  function showCountdown(n) {
    if (!S.hud.countdown) return;
    if (!S.lastCount || S.lastCount !== n) {
      if (S.lastCount !== null) U.Audio.play('count');
      S.hud.countdown.classList.remove('pop');
      void S.hud.countdown.offsetWidth;
      S.hud.countdown.classList.add('pop');
      S.hud.countdown.querySelector('span').textContent = n;
      S.hud.countdown.querySelector('small').textContent = n === 1 ? '最后一秒' : '准备';
      S.lastCount = n;
    }
    S.hud.countdown.hidden = false;
  }
  function hideCountdown() {
    if (S && S.hud.countdown) S.hud.countdown.hidden = true;
  }

  function announce(title, sub, color) {
    if (!S || !S.hud.announce) return;
    S.hud.announce.style.setProperty('--announce-color', color || 'var(--lime)');
    S.hud.announce.innerHTML = `<div class="announce-inner"><span>${U.esc(title)}</span>${sub ? `<small>${U.esc(sub)}</small>` : ''}</div>`;
    S.hud.announce.classList.remove('play');
    void S.hud.announce.offsetWidth;
    S.hud.announce.classList.add('play');
    clearTimeout(S.announceTimer);
    S.announceTimer = setTimeout(() => {
      if (S && S.hud.announce) S.hud.announce.classList.remove('play');
      if (S) S.announceTimer = null;
    }, 1400);
  }

  /* ============================================================
     events -> VFX
     ============================================================ */
  function addParticle(p) {
    if (!S || S.particles.length > 480) return;
    p.life = p.life || .5;
    p.maxLife = p.life;
    p.size = p.size || 2;
    p.vx = p.vx || 0;
    p.vy = p.vy || 0;
    p.gravity = p.gravity || 0;
    p.drag = p.drag == null ? .985 : p.drag;
    p.color = p.color || '#fff';
    p.kind = p.kind || 'spark';
    S.particles.push(p);
  }
  function addRing(x, y, maxR, color, width, life) {
    if (!S) return;
    S.rings.push({ x, y, r: Math.min(12, maxR * .2), maxR, color, width: width || 2, life: life || .4, maxLife: life || .4 });
  }
  function addText(x, y, text, color, size, weight) {
    if (!S) return;
    S.texts.push({ x, y, vy: -48, text: String(text), color: color || '#fff', size: size || 16, weight: weight || 700, life: .9, maxLife: .9, drift: U.rand(-10, 10) });
  }
  function addSlash(x, y, facing, range, color, shape, height, angle) {
    if (!S) return;
    S.slashes.push({ x, y, facing, range, color, shape: shape || 'arc', life: .24, maxLife: .24, height: height || 40, angle });
  }
  // 连打: a very short-lived burst of fists at random heights. Several of these
  // overlap at high attack speed, which is what reads as a JoJo-style rush.
  // v18: the four fists inside one burst use four different silhouettes
  // (直拳 / 刺拳 / 勾拳 / 上勾拳), continuing the same cycle as the projectile.
  function addPunch(x, y, facing, range, color, height, scale, seed, variant) {
    if (!S) return;
    S.slashes.push({
      x, y, facing, range, color, shape: 'punch', life: .18, maxLife: .18,
      height: height || 40, scale: scale || 1, seed: seed == null ? Math.random() * 100 : seed,
      variant: Math.max(0, Math.min(3, Math.round(Number(variant) || 0)))
    });
  }
  function sparkBurst(x, y, count, color, speed, gravity, kind) {
    for (let i = 0; i < count; i++) {
      const a = U.rand(0, Math.PI * 2);
      const sp = U.rand(speed * .25, speed);
      addParticle({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, size: U.rand(1.2, kind === 'shard' ? 4.5 : 3), color, life: U.rand(.24, .62), gravity: gravity == null ? 280 : gravity, kind: kind || 'spark' });
    }
  }
  function dust(x, y, count, color, up) {
    for (let i = 0; i < count; i++) {
      addParticle({ x: x + U.rand(-14, 14), y: y - U.rand(0, 6), vx: U.rand(-55, 55), vy: -U.rand(10, up || 65), size: U.rand(2, 6), color: color || '#aab6aa', life: U.rand(.3, .7), gravity: -18, kind: 'smoke' });
    }
  }

  function handleEvents(events) {
    const time = S.engine.time;
    events.forEach((e) => {
      switch (e.type) {
        case 'fight':
          S.fightAnnounced = true;
          announce('开打', '', '#d8ff5f');
          U.Audio.play('go');
          break;
        case 'cast':
          addRing(e.x, e.y, e.ultimate ? 130 : 78, e.color, e.ultimate ? 3.5 : 1.5, e.ultimate ? .65 : .38);
          sparkBurst(e.x, e.y, e.ultimate ? 28 : 10, e.color, e.ultimate ? 260 : 150, 220, 'spark');
          if (e.ultimate) {
            S.flash = .2; S.flashColor = e.color;
            S.shake = Math.max(S.shake, 5);
            announce(e.label + ' · ' + e.name, '最终形态已释放', e.color);
            U.Audio.play('ult');
          } else {
            U.Audio.play('skill');
          }
          break;
        case 'cinematic': {
          const cf = S.engine.getFighter(e.fighterId);
          const accent = cf ? cf.char.accent : e.color;
          const big = e.kind === 'skill' || e.kind === 'passive';
          addRing(e.x, e.y, big ? 128 : 92, e.color, 2.4, .58);
          addRing(e.x, e.y, big ? 168 : 122, accent, 1.1, .72);
          sparkBurst(e.x, e.y, big ? 24 : 14, e.color, big ? 250 : 180, 60, 'spark');
          if (e.kind === 'blink') {
            const dir = cf ? cf.facing : 1;
            addSlash(e.x, e.y, dir, 150, e.color, 'dash', 26);
            for (let i = 0; i < 8; i++) {
              addParticle({
                x: e.x - dir * U.rand(10, 90), y: e.y + U.rand(-38, 38),
                vx: -dir * U.rand(150, 420), vy: U.rand(-18, 18),
                size: U.rand(1, 2.6), color: accent, life: U.rand(.22, .46), gravity: 0
              });
            }
          } else if (e.kind === 'passive') {
            for (let i = 0; i < 10; i++) {
              const a = i / 10 * Math.PI * 2;
              addParticle({
                x: e.x + Math.cos(a) * 24, y: e.y + Math.sin(a) * 20,
                vx: Math.cos(a) * U.rand(50, 140), vy: Math.sin(a) * U.rand(50, 140) - 40,
                size: U.rand(1.2, 3), color: accent, life: U.rand(.3, .6), gravity: -50, kind: 'star'
              });
            }
          }
          S.flash = Math.max(S.flash, .06);
          S.flashColor = e.color;
          U.Audio.play('slowmo');
          break;
        }
        case 'swing':
          if (e.boxer) {
            addPunch(e.x, e.y, e.facing, e.range, e.color, e.height || 40, e.scale || 1, e.seed, e.fistVariant);
            // The punches come 6-30 times a second; playing the full swing
            // sound every time would turn into a buzzsaw.
            if (Math.random() < .45) U.Audio.play('attack');
          } else if (e.bolan) {
            // 剑影: a long, tall crescent of water instead of the thin arc.
            addSlash(e.x, e.y, e.facing, e.range, e.color, 'tide', e.height || 60);
            sparkBurst(e.x + e.facing * e.range * .62, e.y, 7, e.color, 200, 70, 'spark');
            U.Audio.play('attack');
          } else {
            addSlash(e.x, e.y, e.facing, e.range, e.color, e.ronin ? 'ronin' : 'normal', e.height || 28);
            if (e.ronin) {
              S.shake = Math.max(S.shake, 3.2);
              sparkBurst(e.x + e.facing * e.range * .55, e.y, 10, e.color, 220, 80, 'spark');
            }
            U.Audio.play('attack');
          }
          break;
        case 'slash':
          addSlash(e.x, e.y, e.facing, e.range, e.color, 'arc', e.height || 44);
          S.shake = Math.max(S.shake, 2.4);
          U.Audio.play('attack');
          break;
        case 'boxerGuard':
          // 杀死命运 / 受击护盾: a quick golden guard flash, not a full heal text.
          addRing(e.x, e.y, 24, e.color || '#ffd36e', 1.2, .2);
          for (let i = 0; i < 2; i++) {
            addParticle({
              x: e.x + U.rand(-10, 10), y: e.y + U.rand(-10, 10),
              vx: U.rand(-40, 40), vy: U.rand(-50, -10),
              size: U.rand(1, 2), color: e.color || '#ffd36e',
              life: U.rand(.18, .34), gravity: -40, kind: 'star'
            });
          }
          break;
        case 'dashSlash':
          addSlash(e.x, e.y, e.facing, Math.abs(e.x2 - e.x) + 20, e.color, 'dash', 36);
          for (let i = 0; i < 12 + Math.round((e.amp || 0) * .16); i++) addParticle({ x: U.rand(Math.min(e.x, e.x2), Math.max(e.x, e.x2)), y: e.y + U.rand(-22, 22), vx: U.rand(-80, 80), vy: U.rand(-70, 30), size: U.rand(1, 3.5) * (e.visualBoost || 1), color: e.color, life: U.rand(.2, .5), gravity: 60 });
          break;
        case 'roninBlinkSlash': {
          // The Ronin may now step in from any bearing, so the trail and the
          // slash are drawn along the actual (possibly diagonal) line.
          const y1 = e.y1 != null ? e.y1 : e.y;
          const y2 = e.y2 != null ? e.y2 : y1;
          const len = Math.hypot(e.x2 - e.x1, y2 - y1);
          const ang = Math.atan2(y2 - y1, e.x2 - e.x1);
          S.lines.push({
            x1: e.x1, y1, x2: e.x2, y2,
            color: e.color || '#ff6b3d', width: 2.6, life: .22, maxLife: .22
          });
          addSlash(e.x1, y1, 1, len + 28, e.color, 'dash', 46, ang);
          sparkBurst(e.x1, y1, 6, e.color, 150, 40, 'spark');
          sparkBurst(e.x2, y2, 9, e.color, 210, 40, 'spark');
          addRing(e.targetX, e.targetY != null ? e.targetY : y1, 26, e.color, 1.4, .18);
          S.shake = Math.max(S.shake, 2.2);
          U.Audio.play('dash');
          break;
        }
        case 'roninFlurryStart':
          addText(e.x, e.y - 42, '五连', e.color, 15, 700);
          addRing(e.x, e.y + 6, 52, e.color, 1.6, .35);
          break;
        case 'roninUltStart':
          S.flash = .16;
          S.flashColor = e.color;
          announce('七十五次送葬', '锁定剩余生命最低的敌人 · 15 秒', e.color);
          addRing(e.x, e.y, 140, e.color, 3, .8);
          sparkBurst(e.x, e.y, 26, e.color, 300, 160, 'spark');
          break;
        case 'roninUltEnd':
          addRing(e.x, e.y, 90, e.color, 2, .5);
          break;
        case 'vectorVolley':
          sparkBurst(e.x + e.facing * 20, e.y, Math.min(8, 3 + e.count), e.color, 100, 0);
          break;
        case 'vectorDimUp':
          // The dimension is a permanent, match-long stat: make the increase
          // read as a rank-up, not as another damage number.
          addRing(e.x, e.y, 118, e.color, 3, .7);
          addRing(e.x, e.y, 62, '#f4fffc', 1.4, .5);
          addText(e.x, e.y - 48, '矢量维数 ×' + e.dim, e.color, 18, 700);
          sparkBurst(e.x, e.y, 20, e.color, 260, -40, 'star');
          S.flash = Math.max(S.flash, .1);
          S.flashColor = e.color;
          S.shake = Math.max(S.shake, 4);
          break;
        case 'vectorPulseStart':
          S.lines.push({
            x1: e.x, y1: e.y, x2: e.x + (e.dir || 1) * (e.length || 1200), y2: e.y,
            color: e.color, width: Math.max(4, (e.width || 54) * .32), life: .2, maxLife: .2
          });
          addRing(e.x, e.y, (e.width || 54) * 1.3, e.color, 2.4, .38);
          sparkBurst(e.x + (e.dir || 1) * 30, e.y, 12, e.color, 220, 0, 'spark');
          S.flash = Math.max(S.flash, .06);
          S.flashColor = e.color;
          break;
        case 'vectorPulseHit':
          sparkBurst(e.x, e.y, 3, e.color, 90, 60, 'spark');
          break;
        case 'vectorRayTurn':
          addRing(e.x, e.y, 17, e.color, 1.2, .18);
          for (let i = 0; i < 3; i++) addParticle({ x: e.x, y: e.y, vx: U.rand(-50, 50), vy: U.rand(-50, 50), size: U.rand(1, 2), color: e.color, life: U.rand(.12, .25), gravity: 0 });
          break;
        case 'vectorSurge':
          addRing(e.x, e.y, 78, e.color, 2, .45);
          addText(e.x, e.y - 36, '矢量加护', e.color, 13, 700);
          for (let i = 0; i < 10; i++) {
            const a = i / 10 * Math.PI * 2;
            addParticle({
              x: e.x + Math.cos(a) * 26, y: e.y + Math.sin(a) * 22,
              vx: Math.cos(a) * U.rand(80, 210), vy: Math.sin(a) * U.rand(50, 140) - 30,
              size: U.rand(1.2, 2.8), color: i % 2 ? e.color : '#f4fffc',
              life: U.rand(.25, .55), gravity: -20, kind: 'star'
            });
          }
          break;
        /* ------------------------- v19: 波澜 / Bolan ------------------------- */
        case 'bolanEnergy': {
          // A single drop snaps into the pool. The floating number is what
          // makes the energy economy readable without looking at the HUD.
          addRing(e.x, e.y + 10, 16, e.color, 1, .22);
          for (let i = 0; i < 2; i++) {
            addParticle({
              x: e.x + U.rand(-8, 8), y: e.y + U.rand(-6, 6),
              vx: U.rand(-26, 26), vy: -U.rand(50, 100),
              size: U.rand(1, 2.2), color: i % 2 ? e.color : '#f2ffff',
              life: U.rand(.2, .4), gravity: -30
            });
          }
          break;
        }
        case 'bolanEnchant':
          // 水花刀: the blade is wrapped in water, and the remaining charges are
          // announced once so the player knows how long the buff lasts.
          addRing(e.x, e.y, 62, e.color, 2, .4);
          addRing(e.x, e.y, 92, '#f2ffff', 1, .5);
          addText(e.x, e.y - 40, '剑气 ×' + (e.count || 5), e.color, 14, 700);
          for (let i = 0; i < 14; i++) {
            const a = i / 14 * Math.PI * 2;
            addParticle({
              x: e.x + Math.cos(a) * 20, y: e.y + Math.sin(a) * 24,
              vx: Math.cos(a) * U.rand(50, 150), vy: Math.sin(a) * U.rand(40, 120) - 40,
              size: U.rand(1, 2.6), color: i % 2 ? e.color : '#f2ffff',
              life: U.rand(.24, .5), gravity: -30
            });
          }
          U.Audio.play('skill');
          break;
        case 'bolanQi':
          sparkBurst(e.x + e.facing * 22, e.y, 5, e.color, 120, 20, 'spark');
          break;
        case 'bolanSteam': {
          // 水瀑流朦: a burst of steam and mist that briefly hides her, then a
          // heal and the new energy total.
          addRing(e.x, e.y + 26, 96, '#dffcff', 2.4, .5);
          addRing(e.x, e.y + 10, 132, e.color, 1.2, .7);
          for (let i = 0; i < 20; i++) {
            const a = U.rand(0, Math.PI * 2);
            addParticle({
              x: e.x + Math.cos(a) * U.rand(4, 22), y: e.y + Math.sin(a) * U.rand(4, 30),
              vx: Math.cos(a) * U.rand(40, 170), vy: Math.sin(a) * U.rand(20, 90) - 60,
              size: U.rand(2, 6), color: i % 3 ? '#dffcff' : e.color,
              life: U.rand(.3, .7), gravity: -50, kind: 'smoke'
            });
          }
          if (e.heal > 0) addText(e.x, e.y - 34, '+' + e.heal, '#9dffb5', 15, 700);
          if (e.shield > 0) addText(e.x + 20, e.y - 52, '+' + e.shield + ' 盾', '#7ee3f2', 12, 700);
          addText(e.x - 24, e.y - 52, '能量 ' + e.energy, e.color, 12, 700);
          S.shake = Math.max(S.shake, 2);
          U.Audio.play('skill');
          break;
        }
        case 'bolanTide': {
          // 波塞冬之潮: one huge crescent leaves the blade. The closer to a
          // full pool, the bigger the flash and the longer the announce.
          S.flash = Math.min(.3, .16 + e.energy * .006);
          S.flashColor = e.color;
          S.shake = Math.max(S.shake, e.pierce ? 12 : 9);
          addRing(e.x, e.y, 90 + e.size * .5, e.color, 3.4, .8);
          addRing(e.x, e.y, 150 + e.size * .8, '#f2ffff', 1.4, 1);
          addSlash(e.x, e.y, e.facing, 90 + e.size * .7, e.color, 'tide', e.size * .9);
          sparkBurst(e.x + e.facing * 30, e.y, 26, e.color, 340, 120, 'spark');
          addText(e.x + e.facing * 60, e.y - 46, '能量 ' + e.energy + ' · ' + e.damage, e.color, 15, 700);
          announce('波塞冬之潮', e.energy > 0 ? '消耗 ' + e.energy + ' 点能量 · 伤害 ' + e.damage : '空能量 · 伤害 ' + e.damage, e.color);
          U.Audio.play('ult');
          break;
        }
        case 'bolanUltReady': {
          // 能量值满 -> 大招自动刷新. A bright rising ring plus a short
          // announce, so the player knows the ultimate came back without
          // watching the cooldown chip.
          addRing(e.x, e.y + 30, 120, e.color, 3, .7);
          addRing(e.x, e.y + 10, 78, '#f2ffff', 1.4, .55);
          addText(e.x, e.y - 52, '能量满 · 大招已刷新', e.color, 15, 700);
          for (let i = 0; i < 18; i++) {
            const a = i / 18 * Math.PI * 2;
            addParticle({
              x: e.x + Math.cos(a) * 26, y: e.y + Math.sin(a) * 30,
              vx: Math.cos(a) * U.rand(60, 200), vy: Math.sin(a) * U.rand(60, 160) - 90,
              size: U.rand(1.2, 3), color: i % 2 ? e.color : '#f2ffff',
              life: U.rand(.28, .6), gravity: -40
            });
          }
          S.flash = Math.max(S.flash, .12);
          S.flashColor = e.color;
          announce('波塞冬之潮 · 已刷新', '能量值 ' + e.energy + ' / ' + e.max, e.color);
          U.Audio.play('skill');
          break;
        }
        case 'relicProc':
          // 腐烂水果 / 仙人球: a small coloured tick so the wearer can see the
          // relic doing its job.
          addRing(e.x, e.y, 20, e.color || '#9acd32', 1.2, .24);
          addText(e.x, e.y - 22, e.label || '', e.color || '#9acd32', 10, 700);
          break;
        case 'burst':
          addRing(e.x, e.y, e.radius, e.color, 3.5, .48);
          sparkBurst(e.x, e.y, 26, e.color, 340, 250);
          S.shake = Math.max(S.shake, 4);
          break;
        case 'zone':
          addRing(e.x, e.y - 10, e.radius * .7, e.color, 2, .65);
          break;
        case 'buffBurst':
          addRing(e.x, e.y, 95, '#9ff7e2', 2, .45);
          sparkBurst(e.x, e.y, 12, '#9ff7e2', 130, -30, 'spark');
          break;
        case 'healBurst':
          addRing(e.x, e.y, 105, '#8cf7a5', 2, .5);
          sparkBurst(e.x, e.y, 12, '#8cf7a5', 110, -60, 'cross');
          break;
        case 'normalShot':
          sparkBurst(e.x + e.facing * 18, e.y - 22, 3, e.color, 90, 0);
          if (e.shape === 'fist') {
            // v18: the muzzle ring is tinted by the silhouette being thrown, so
            // the four fists read even at the very start of the punch.
            addRing(e.x + e.facing * 20, e.y - 22, 30, e.color, 1.6, .2);
            sparkBurst(e.x + e.facing * 24, e.y - 22, 5, e.color, 130, -20, 'spark');
            for (let i = 0; i < 2; i++) {
              addParticle({
                x: e.x + e.facing * (26 + i * 12), y: e.y - 22 + (i ? 7 : -7),
                vx: e.facing * U.rand(70, 150), vy: U.rand(-24, 24),
                size: U.rand(1.2, 2.4), color: e.color, life: U.rand(.14, .28), gravity: 0
              });
            }
          }
          U.Audio.play('attack');
          break;
        case 'impact':
          sparkBurst(e.x, e.y, e.terrain ? 7 : 5, e.terrain ? (e.mat || '#c6b18f') : e.color, 120, 260, e.terrain ? 'shard' : 'spark');
          break;
        case 'projectileFade':
          sparkBurst(e.x, e.y, e.shape === 'fist' ? 6 : 3, e.color, e.shape === 'fist' ? 90 : 60, -20, 'spark');
          if (e.shape === 'fist') addRing(e.x, e.y, 20, e.color, 1, .16);
          break;
        /* ------------------------- v21: 福音 / Gospel ------------------------- */
        case 'strength':
          addRing(e.x, e.y, 30, '#ffd36e', 1.4, .28);
          addText(e.x, e.y - 26, '+' + (e.amount || 1) + ' 力量', '#ffd36e', 13, 700);
          for (let i = 0; i < 5; i++) {
            const a = i / 5 * Math.PI * 2;
            addParticle({ x: e.x + Math.cos(a) * 12, y: e.y + Math.sin(a) * 12, vx: Math.cos(a) * 60, vy: Math.sin(a) * 40 - 30, size: U.rand(1, 2.2), color: '#fff2c4', life: U.rand(.2, .4), gravity: -30, kind: 'star' });
          }
          break;
        case 'prayer':
          addRing(e.x, e.y, 56, e.color, 2.2, .5);
          addRing(e.x, e.y, 84, '#fff2c4', 1, .65);
          addText(e.x, e.y - 44, '祈祷 · 全队 +' + (e.amount || 1) + ' 力量', e.color, 13, 700);
          for (let i = 0; i < 12; i++) {
            const a = i / 12 * Math.PI * 2;
            addParticle({ x: e.x + Math.cos(a) * 22, y: e.y + Math.sin(a) * 16, vx: Math.cos(a) * 80, vy: Math.sin(a) * 50 - 60, size: U.rand(1, 2.4), color: i % 2 ? e.color : '#fff2c4', life: U.rand(.3, .6), gravity: -40, kind: 'cross' });
          }
          break;
        case 'gospelMeteors':
          addRing(e.x, e.y + 40, 110, e.color, 1.8, .35);
          for (let i = 0; i < Math.min(8, 4 + (e.count || 5)); i++) {
            addParticle({ x: e.x + U.rand(-70, 70), y: e.y + U.rand(-10, 30), vx: U.rand(-20, 20), vy: U.rand(80, 180), size: U.rand(1.2, 2.6), color: i % 2 ? e.color : '#fff2c4', life: U.rand(.25, .5), gravity: 260, kind: 'spark' });
          }
          U.Audio.play('attack');
          break;
        case 'gospelBlock':
          addRing(e.x, e.y, 22, e.color, 1.5, .22);
          addText(e.x, e.y - 14, '抵挡 · +' + (e.heal || 2), '#ffe7a3', 11, 700);
          sparkBurst(e.x, e.y, 4, '#fff2c4', 100, 0, 'cross');
          U.Audio.play('shield');
          break;
        case 'gospelLaunch':
          addRing(e.x, e.y, 90, e.color, 2, .42);
          break;
        case 'gospelWell':
          addRing(e.x, e.y, e.radius || 46, e.color, 2.4, .65);
          addRing(e.x, e.y, (e.radius || 46) * 1.8, '#fff2c4', 1, .8);
          addText(e.x, e.y - 70, e.darkCross ? '圣井 · 黯淡十字' : '圣井', e.color, 15, 700);
          U.Audio.play('shield');
          break;
        case 'gospelKnights':
          S.flash = Math.max(S.flash, .12);
          S.flashColor = e.color;
          announce(e.awaken ? '血色军团' : '圣骑士团', e.awaken ? '更多、更快、更低的冷却' : '从背侧冲出', e.color);
          addRing(e.x, e.y, 130, e.color, 2.6, .7);
          sparkBurst(e.x, e.y, 18, e.color, 240, 60, 'spark');
          break;
        case 'orbitHit':
          sparkBurst(e.x, e.y, 5, e.color, 120, 120, 'spark');
          addRing(e.x, e.y, 18, e.color, 1.2, .18);
          U.Audio.play('attack');
          break;
        case 'hit':
          if (S.training && e.sourceId === S.engine.p1.id && e.targetId === S.engine.p2.id && e.amount > 0) {
            S.training.log.push({ at: e.at, amount: e.amount, slot: e.slot || 'other' });
          }
          handleHitEvent(e);
          break;
        case 'heal':
          addText(e.x, e.y, '+' + e.amount, '#8cf7a5', 17);
          sparkBurst(e.x, e.y + 10, 6, '#8cf7a5', 90, -70, 'cross');
          U.Audio.play('heal');
          break;
        case 'shield':
          addText(e.x, e.y - 12, '+' + e.amount, '#7ee3f2', 16, 600);
          addRing(e.x, e.y, 55, '#6ed7ff', 1.5, .3);
          U.Audio.play('shield');
          break;
        case 'status':
          handleStatusEvent(e);
          break;
        case 'immune':
          addText(e.x, e.y, '免疫', '#aef6eb', 13, 600);
          addRing(e.x, e.y, 38, '#aef6eb', 1, .22);
          break;
        case 'selfDamage':
          addText(e.x, e.y - 5, '-' + e.amount, '#ff677d', 12, 600);
          break;
        case 'jump':
          dust(e.x, e.y, 5, '#a8c4b0', 40);
          U.Audio.play('jump');
          break;
        case 'doubleJump':
          addRing(e.x, e.y, 28, e.color, 1.2, .25);
          dust(e.x, e.y, 6, '#b6e5cc', 55);
          U.Audio.play('doubleJump');
          break;
        case 'drop':
          dust(e.x, e.y, 4, '#9ec7dd', 25);
          break;
        case 'dash':
          addRing(e.x, e.y - 12, 30, e.color, 1.2, .25);
          for (let i = 0; i < 7; i++) addParticle({ x: e.x + U.rand(-30, 30), y: e.y - U.rand(8, 48), vx: -e.dir * U.rand(30, 130), vy: U.rand(-30, 30), size: U.rand(1.2, 3), color: e.color, life: U.rand(.15, .4), gravity: 20 });
          U.Audio.play('dash');
          break;
        case 'bounce':
          addRing(e.x, e.y, 38, e.color, 2, .3);
          dust(e.x, e.y, 8, e.color, 90);
          U.Audio.play('jump');
          break;
        case 'contact':
          addText(e.x, e.y - 28, '腐蚀', e.color, 13, 700);
          sparkBurst(e.x, e.y, 5, e.color, 70, 30);
          break;
        case 'hazard':
          sparkBurst(e.x, e.y - 16, 5, e.color || '#ff6d5a', 100, 150, 'shard');
          U.Audio.play('hurt');
          break;
        case 'pull':
          for (let i = 0; i < 6; i++) addParticle({ x: e.x + U.rand(-20, 20), y: e.y + U.rand(-15, 15), vx: U.rand(-40, 40), vy: U.rand(-30, 10), size: U.rand(1, 2.5), color: '#a9d4ff', life: U.rand(.2, .5), gravity: 0 });
          break;
        case 'thorns':
          addText(e.x, e.y, '反伤', '#ffb3b3', 12, 600);
          break;
        case 'ampBurst':
          addRing(e.x, e.y, 62, '#ffb35c', 2, .3);
          addParticle({ x: e.x, y: e.y, vx: 0, vy: -2, size: 22, color: '#ffb35c', life: .18, kind: 'star' });
          break;
        case 'meteor':
          addRing(e.x, e.y, 26, e.color || '#ffb35c', 1.6, .22);
          addParticle({ x: e.x, y: e.y, vx: 0, vy: -30, size: 14, color: e.color || '#ffb35c', life: .22, kind: 'star' });
          U.Audio.play('skill');
          break;
        case 'projBreak':
          addText(e.x, e.y - 10, '击落', '#ffd7a1', 12, 700);
          addRing(e.x, e.y, 30, e.color || '#ffd7a1', 1.4, .25);
          sparkBurst(e.x, e.y, 7, e.color || '#ffd7a1', 150, 120, 'spark');
          U.Audio.play('hit');
          break;
        case 'terrainBreak':
          if (e.changes) {
            e.changes.forEach((c) => {
              dust((c.x + .5) * D.TILE, (c.y + .5) * D.TILE, 3, c.color || '#bcae9f', 90);
              addParticle({ x: (c.x + .5) * D.TILE, y: (c.y + .5) * D.TILE, vx: U.rand(-90, 90), vy: U.rand(-140, -20), size: U.rand(2, 5), color: c.color || '#bcae9f', life: U.rand(.4, .8), gravity: 600, kind: 'shard' });
            });
          }
          addRing(e.x, e.y, (e.radius || 48) * .9, '#d6a77a', 2.5, .5);
          S.shake = Math.max(S.shake, 6);
          U.Audio.play('terrain');
          break;
        case 'terrainCreate':
          addRing(e.x, e.y - 8, 56, '#9cf0c5', 2, .45);
          e.cells && e.cells.forEach((c) => sparkBurst((c.x + .5) * D.TILE, (c.y + .3) * D.TILE, 3, '#9cf0c5', 80, -50, 'spark'));
          U.Audio.play('shield');
          break;
        case 'terrainExpire':
          dust(e.x, e.y, 4, '#9cf0c5', 40);
          break;
        case 'minionSpawn':
          dust(e.x, e.y, 7, e.color, 80);
          addRing(e.x, e.y - 8, 30, e.color, 1.2, .3);
          break;
        case 'minionDeath':
          sparkBurst(e.x, e.y, 12, e.color, 140, 300, 'shard');
          U.Audio.play('hit');
          break;
        case 'minionAttack':
          addSlash(e.x, e.y, S.engine.p1 && S.engine.p1.x > e.x ? 1 : -1, 24, e.color, 'normal', 16);
          break;
        case 'voidFall':
          addText(e.x, S.engine.arenaH - 80, '-' + e.amount, '#8fa2ff', 20);
          addRing(e.x, S.engine.arenaH - 40, 90, '#8fa2ff', 2, .6);
          U.Audio.play('hurt');
          break;
        case 'respawn':
          addRing(e.x, e.y, 70, e.color, 2, .5);
          sparkBurst(e.x, e.y, 16, e.color, 170, -50);
          break;
        case 'death':
          sparkBurst(e.x, e.y, 28, e.color, 260, 380, 'shard');
          addRing(e.x, e.y, 110, e.color, 3, .8);
          S.shake = Math.max(S.shake, 10);
          S.flash = .12; S.flashColor = e.color;
          U.Audio.play('ko');
          break;
        case 'gameOver':
          // handled by state change; reserve sound at endGame
          break;
        default: break;
      }
    });
  }

  function handleHitEvent(e) {
    const color = e.color || '#ffb37a';
    const isP1Hit = S.engine.p1 && e.targetId === S.engine.p1.id;
    if (e.shieldHit > 0 && e.hpLost <= 0) {
      addText(e.x, e.y, '护盾 -' + e.amount, '#7ee3f2', 14, 600);
      sparkBurst(e.x, e.y, 5, '#7ee3f2', 120, 120, 'shard');
    } else {
      addText(e.x, e.y, '-' + e.amount, e.heavy ? '#ffdf9d' : '#f3eee2', e.heavy ? 22 : 17, 700);
      sparkBurst(e.x, e.y - 4, e.heavy ? 15 : 8, color, e.heavy ? 260 : 160, 260, 'spark');
      addRing(e.x, e.y, e.heavy ? 48 : 30, color, e.heavy ? 2.4 : 1.4, .28);
    }
    S.shake = Math.max(S.shake, e.heavy ? 6 : 3);
    if (e.heavy) S.hitstop = Math.max(S.hitstop, .035);
    U.Audio.play(e.heavy ? 'heavy' : 'hit');
  }

  function handleStatusEvent(e) {
    if (e.quiet) {
      if (e.status === 'invuln') addRing(e.x, e.y + 18, 32, e.color, 1, .22);
      return;
    }
    const map = {
      invuln: ['无敌', '#9ff7e2'], stun: ['眩晕', '#ffd166'], slow: ['减速', '#87cfff'],
      slowAtk: ['攻击↓', '#9aa0c6'], haste: ['攻击↑', '#ffe46b'], dot: ['持续伤害', '#ff8a5b'],
      dotAmp: ['持续伤害↑', '#b7ff4a'],
      cdr: ['冷却↓', '#f4d06f'], refresh: ['刷新', '#e2a8ff'], dr: ['减伤', '#c5d1de'],
      speedBoost: ['移速↑', '#7fe6d2'], newleafBoost: ['御剑加速', '#d8ff5f'], dungUlt: ['潜能爆发', '#b7ff4a'],
      vectorUlt: ['矢量升维', '#5ff0d6'],
      boxerBurst: ['潜能爆发', '#ffd36e'], boxerUlt: ['无终连打', '#ffd36e']
    };
    const info = map[e.status];
    if (!info) return;
    addText(e.x, e.y - 8, info[0], info[1], 11, 600);
    if (e.status === 'refresh' || e.status === 'invuln') addRing(e.x, e.y + 12, 46, e.color, 1.2, .35);
    if (e.status === 'newleafBoost') {
      addRing(e.x, e.y + 10, 64, '#d8ff5f', 2, .5);
      for (let i = 0; i < 9; i++) {
        const a = U.rand(0, Math.PI * 2);
        addParticle({
          x: e.x, y: e.y - 10, vx: Math.cos(a) * U.rand(70, 190), vy: Math.sin(a) * U.rand(70, 160) - 30,
          size: U.rand(1.5, 3.4), color: i % 2 ? '#d8ff5f' : '#86c97b', life: U.rand(.3, .62), gravity: -20, kind: 'star'
        });
      }
    }
    if (e.status === 'dungUlt') {
      addRing(e.x, e.y + 14, 118, '#b7ff4a', 3.2, .7);
      S.flash = Math.max(S.flash, .1);
      S.flashColor = '#b7ff4a';
      for (let i = 0; i < 18; i++) {
        const a = U.rand(0, Math.PI * 2);
        addParticle({
          x: e.x + Math.cos(a) * U.rand(8, 30), y: e.y - U.rand(0, 40),
          vx: Math.cos(a) * U.rand(50, 200), vy: -U.rand(30, 130),
          size: U.rand(1.6, 4), color: i % 3 ? '#b7ff4a' : '#8fbe2f', life: U.rand(.4, .85), gravity: -30, kind: 'smoke'
        });
      }
    }
    if (e.status === 'vectorUlt') {
      addRing(e.x, e.y + 12, 96, e.color || '#5ff0d6', 2.6, .6);
      for (let i = 0; i < 14; i++) {
        const a = i / 14 * Math.PI * 2;
        addParticle({
          x: e.x + Math.cos(a) * 20, y: e.y + Math.sin(a) * 16 - 20,
          vx: Math.cos(a) * U.rand(90, 230), vy: Math.sin(a) * U.rand(50, 150) - 60,
          size: U.rand(1.2, 3), color: i % 2 ? (e.color || '#5ff0d6') : '#f4fffc',
          life: U.rand(.3, .65), gravity: -30, kind: 'star'
        });
      }
    }
    if (e.status === 'stun') {
      for (let i = 0; i < 4; i++) addParticle({ x: e.x + U.rand(-18, 18), y: e.y, vx: U.rand(-40, 40), vy: -U.rand(20, 60), size: 2, color: '#ffe27b', life: .4, gravity: -30 });
    }
    if (e.status === 'boxerBurst') {
      addRing(e.x, e.y + 12, 82, '#ffd36e', 2.6, .5);
      addRing(e.x, e.y + 6, 48, '#fff2c8', 1.2, .32);
      for (let i = 0; i < 14; i++) {
        const a = U.rand(0, Math.PI * 2);
        addParticle({
          x: e.x + Math.cos(a) * U.rand(8, 24), y: e.y - U.rand(0, 26),
          vx: Math.cos(a) * U.rand(90, 230), vy: -U.rand(20, 120),
          size: U.rand(1.4, 3), color: i % 2 ? '#ffd36e' : '#fff2c8',
          life: U.rand(.3, .6), gravity: -30, kind: 'star'
        });
      }
    }
    if (e.status === 'boxerUlt') {
      addRing(e.x, e.y + 10, 128, '#ffd36e', 3.4, .7);
      addRing(e.x, e.y + 4, 78, '#fff2c8', 1.8, .5);
      S.flash = Math.max(S.flash, .1);
      S.flashColor = '#ffd36e';
      for (let i = 0; i < 18; i++) {
        const a = U.rand(0, Math.PI * 2);
        addParticle({
          x: e.x + Math.cos(a) * U.rand(8, 34), y: e.y - U.rand(0, 34),
          vx: Math.cos(a) * U.rand(60, 200), vy: -U.rand(40, 140),
          size: U.rand(1.6, 3.6), color: i % 3 ? '#ffd36e' : '#ff9fb0',
          life: U.rand(.4, .8), gravity: -20, kind: 'star'
        });
      }
    }
  }

  /* ============================================================
     fx update and render
     ============================================================ */
  function updateFx(dt) {
    if (!S) return;
    S.particles.forEach((p) => {
      p.life -= dt;
      p.vy += p.gravity * dt;
      p.vx *= Math.pow(p.drag, dt * 60);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    });
    S.particles = S.particles.filter((p) => p.life > 0);
    S.rings.forEach((r) => {
      r.life -= dt;
      r.r += (r.maxR - r.r) * Math.min(1, dt * 12);
    });
    S.rings = S.rings.filter((r) => r.life > 0);
    S.slashes.forEach((s) => { s.life -= dt; });
    S.slashes = S.slashes.filter((s) => s.life > 0);
    S.texts.forEach((t) => {
      t.life -= dt;
      t.y += t.vy * dt;
      t.vy *= .94;
      t.x += t.drift * dt;
    });
    S.texts = S.texts.filter((t) => t.life > 0);
    S.lines.forEach((l) => { l.life -= dt; });
    S.lines = S.lines.filter((l) => l.life > 0);
  }

  function updateCamera(dt) {
    if (!S) return;
    const engine = S.engine;
    const arenaH = engine.arenaH || 720;
    const fullHeightScale = S.cssH / arenaH;
    const baseScale = fullHeightScale * 1.36;
    let desiredScale = baseScale;
    let focusX = engine.p1 ? engine.p1.x : engine.arenaW / 2;
    let focusY = engine.p1 ? engine.p1.y : arenaH - 100;
    if (S.config.mode === 'survival' || isMultiMode(S.config.mode)) {
      const p1 = engine.p1;
      if (p1 && !p1.dead) {
        // 大混战 / 围猎: follow the player and lean toward the closest threat.
        const near = engine.fighters.filter((f) => f !== p1 && !f.dead).sort((a, b) => Math.abs(a.x - p1.x) - Math.abs(b.x - p1.x))[0];
        if (near) focusX = p1.x + (near.x - p1.x) * .28;
        focusY = p1.y - 30;
      } else {
        // The player is out: frame the middle of whoever is still standing.
        const alive = engine.fighters.filter((f) => !f.dead);
        if (alive.length) {
          focusX = alive.reduce((n, f) => n + f.x, 0) / alive.length;
          focusY = alive.reduce((n, f) => n + f.y, 0) / alive.length - 30;
        }
      }
    } else if (engine.p1 && engine.p2) {
      focusX = (engine.p1.x + engine.p2.x) / 2;
      focusY = (engine.p1.y + engine.p2.y) / 2 - 40;
      const spread = Math.abs(engine.p1.x - engine.p2.x) + Math.max(engine.p1.w, engine.p2.w) + 230;
      const fit = Math.min(baseScale, S.cssW / Math.max(spread, 700));
      const minimum = Math.min(baseScale, S.cssW / engine.arenaW);
      desiredScale = Math.max(minimum, fit);
    }
    // Slow-motion camera: only a gentle nudge toward the trigger. The normal
    // two-fighter framing stays dominant so the opponent's position and
    // animation remain easy to read.
    const cine = engine.cinematicState ? engine.cinematicState() : null;
    const cineActive = !!(cine && cine.active);
    if (cineActive) {
      const focusFighters = cine.triggers
        .map((t) => engine.getFighter(t.fighterId))
        .filter((f) => f && !f.dead);
      if (focusFighters.length) {
        const triggerX = focusFighters.reduce((n, f) => n + f.x, 0) / focusFighters.length;
        const triggerY = focusFighters.reduce((n, f) => n + (f.y - f.h * .55), 0) / focusFighters.length;
        const focusBlend = focusFighters.length > 1 ? .06 : .12;
        focusX += U.clamp((triggerX - focusX) * focusBlend, -70, 70);
        focusY += U.clamp((triggerY - focusY) * focusBlend * .6, -40, 40);
        const zoomCap = Math.min(baseScale * (focusFighters.length > 1 ? 1.03 : 1.06), S.cssW / 1000);
        desiredScale = Math.max(desiredScale, Math.min(zoomCap, desiredScale * (focusFighters.length > 1 ? 1.015 : 1.03)));
      }
    }
    if (!S.initializedCamera) {
      S.zoomScale = desiredScale;
      S.initializedCamera = true;
    } else {
      S.zoomScale = U.lerp(S.zoomScale || desiredScale, desiredScale, 1 - Math.exp(-dt * (cineActive ? 6 : 3.5)));
    }
    const viewWorldW = S.cssW / S.zoomScale;
    const viewWorldH = S.cssH / S.zoomScale;
    // camera coordinates are the top-left corner of the world-space viewport
    let leftTarget;
    if (viewWorldW >= engine.arenaW) leftTarget = (engine.arenaW - viewWorldW) / 2;
    else leftTarget = U.clamp(focusX - viewWorldW / 2, 0, engine.arenaW - viewWorldW);
    let topTarget;
    if (viewWorldH >= arenaH) topTarget = 0;
    else topTarget = U.clamp(focusY - viewWorldH * .6, 0, arenaH - viewWorldH);
    if (!S.cameraInitialized) {
      S.camera = leftTarget;
      S.camY = topTarget;
      S.cameraInitialized = true;
    }
    S.camera = U.lerp(S.camera, leftTarget, 1 - Math.exp(-dt * (cineActive ? 8 : 6)));
    S.camera = U.clamp(S.camera, Math.min(0, engine.arenaW - viewWorldW), Math.max(0, engine.arenaW - viewWorldW));
    S.camY = U.lerp(S.camY, topTarget, 1 - Math.exp(-dt * (cineActive ? 8 : 5)));
    S.camY = U.clamp(S.camY, 0, Math.max(0, arenaH - viewWorldH));
  }

  function draw() {
    if (!S) return;
    const engine = S.engine;
    const ctx = S.ctx;
    const dpr = S.dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, S.cssW, S.cssH);
    const shake = S.shake;
    const sx = shake ? U.rand(-shake, shake) : 0;
    const sy = shake ? U.rand(-shake, shake) * .65 : 0;
    ctx.save();
    ctx.translate(sx, sy);
    const baseScale = (S.cssH / (engine.arenaH || 720)) * 1.36;
    const view = R.drawStage(ctx, S.config.project, engine.arena, {
      viewW: S.cssW, viewH: S.cssH, game: true, cameraX: S.camera, cameraY: S.camY || 0,
      time: engine.time, gameScale: S.zoomScale || baseScale
    });
    S.camera = view.camX;
    S.camY = view.camY;
    // Slow-motion close-up: dim only the battlefield. Actors, projectiles and
    // their skill colours are drawn after this layer, so they stay untouched.
    const cine = engine.cinematicState ? engine.cinematicState() : null;
    if (cine && cine.active) {
      let dimK = 0;
      cine.triggers.forEach((t) => { dimK = Math.max(dimK, R.cinematicIntensity(t)); });
      R.drawCinematicDim(ctx, S.cssW, S.cssH, dimK);
    }
    // v16: during the entry countdown the stage is a backdrop. The real
    // fighters would otherwise appear as tiny duplicates under the big
    // portraits, so they are held back until the fight starts.
    const entryHidden = engine.phase === 'countdown' && S.entry && S.entry.visible;
    if (!entryHidden) {
    ctx.save();
    ctx.translate(-view.camX * view.scale, view.offsetY - view.camY * view.scale);
    ctx.scale(view.scale, view.scale);
    // zoned effects below actors
    engine.zones.forEach((z) => R.drawZone(ctx, z, engine.time));
    // 矢量脉冲 is a wide battlefield beam: draw it under the actors so the
    // fighters stay readable inside the glow.
    engine.projectiles.forEach((p) => { if (p && p.beam) R.drawProjectile(ctx, p, engine.time); });
    const cineByFighter = new Map();
    if (cine && cine.active) cine.triggers.forEach((t) => cineByFighter.set(t.fighterId, t));
    if (cineByFighter.size) {
      engine.fighters.forEach((f) => {
        const entry = cineByFighter.get(f.id);
        if (entry && !f.dead) R.drawCinematicAura(ctx, f, engine.time, entry, 'back');
      });
    }
    // 八爪鱼干: the mirrored ghost sits behind the real fighters.
    engine.fighters.forEach((f) => {
      if (!f || f.dead || !f.phantom) return;
      const ph = f.phantom;
      ctx.save();
      ctx.globalAlpha = .2;
      ctx.strokeStyle = '#c58bff';
      ctx.shadowColor = '#c58bff';
      ctx.shadowBlur = 14;
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 5]);
      ctx.beginPath();
      ctx.ellipse(ph.x, ph.y - f.h * .5, f.w * .68, f.h * .56, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      const ghost = {
        x: ph.x, y: ph.y, w: f.w, h: f.h,
        facing: ph.facing || -f.facing, alpha: ph.alpha || .34,
        grounded: true, vx: 0, vy: 0, action: 'idle', actionTime: 0,
        animSeed: f.animSeed, hp: 1, maxHp: 1, shield: 0, dead: false,
        afterimages: [], hurtFlash: 0, invulnUntil: 0, stunUntil: 0,
        drUntil: 0, dotUntil: 0, speedUntil: 0, hasteUntil: 0, relics: []
      };
      // Tint the ghost violet so the player can tell it apart from the red
      // dash afterimages; enemy AI still treats its position as a target.
      const ghostChar = Object.assign({}, f.char, { color: '#564468', accent: '#c58bff' });
      R.drawFighter(ctx, ghostChar, ghost, engine.time, { showName: false, showRelics: false });
    });
    const actors = [];
    engine.fighters.forEach((f) => {
      if (f.dead) return;
      f._render = true;
      actors.push({ y: f.y, kind: 'fighter', obj: f });
    });
    engine.fighters.forEach((f) => { if (f.dead) actors.push({ y: f.y, kind: 'fighter', obj: f }); });
    engine.minions.forEach((m) => { if (!m.dead) actors.push({ y: m.y, kind: 'minion', obj: m }); });
    actors.sort((a, b) => a.y - b.y);
    actors.forEach((a) => {
      if (a.kind === 'fighter') {
        R.drawFighter(ctx, a.obj.char, a.obj, engine.time, {
          showRelics: true,
          showName: !a.obj.isPlayer1 && a.obj.team !== 'player'
        });
      } else {
        R.drawMinion(ctx, a.obj, engine.time);
      }
    });
    engine.projectiles.forEach((p) => { if (!p.beam) R.drawProjectile(ctx, p, engine.time); });
    (engine.orbits || []).forEach((o) => R.drawOrbit(ctx, o, engine.time));
    drawEffects(ctx);
    if (cineByFighter.size) {
      engine.fighters.forEach((f) => {
        const entry = cineByFighter.get(f.id);
        if (entry && !f.dead) R.drawCinematicAura(ctx, f, engine.time, entry, 'front');
      });
    }
    ctx.restore();
    }
    // 品粪师 · 潜能爆发: a persistent toxic wash over the whole battlefield.
    const dungUlt = engine.fighters.find((f) => !f.dead && f.charId === 'char_dung' && f.ultUntil > engine.time);
    if (dungUlt) {
      const pulse = .5 + .5 * Math.sin(engine.time * 3.2);
      const g = ctx.createRadialGradient(S.cssW * .5, S.cssH * .5, S.cssH * .25, S.cssW * .5, S.cssH * .5, S.cssW * .75);
      g.addColorStop(0, 'rgba(80,140,20,0)');
      g.addColorStop(.72, `rgba(90,150,20,${.05 + pulse * .03})`);
      g.addColorStop(1, `rgba(150,220,40,${.12 + pulse * .05})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, S.cssW, S.cssH);
    }
    // 矢量升维: a faint coordinate grid over the screen while the window is
    // open, so the homing-ray duration is visible even with no HUD reading.
    const vectorUlt = engine.fighters.find((f) => !f.dead && f.char && f.char.mechanics && f.char.mechanics.vector && f.vectorUltUntil > engine.time);
    if (vectorUlt) {
      const pulse = .5 + .5 * Math.sin(engine.time * 4);
      const g = ctx.createRadialGradient(S.cssW * .5, S.cssH * .5, S.cssH * .3, S.cssW * .5, S.cssH * .5, S.cssW * .78);
      g.addColorStop(0, 'rgba(95,240,214,0)');
      g.addColorStop(.75, `rgba(95,240,214,${.02 + pulse * .015})`);
      g.addColorStop(1, `rgba(123,108,255,${.06 + pulse * .02})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, S.cssW, S.cssH);
      ctx.save();
      ctx.strokeStyle = `rgba(95,240,214,${.035 + pulse * .02})`;
      ctx.lineWidth = 1;
      const gap = 76;
      const shift = (engine.time * 34) % gap;
      for (let x = -S.cssH + shift; x < S.cssW + S.cssH; x += gap) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + S.cssH * .55, S.cssH);
        ctx.stroke();
      }
      ctx.restore();
    }
    if (cine) R.drawCinematicFrame(ctx, S.cssW, S.cssH, cine);
    if (S.flash > 0) {
      ctx.globalAlpha = S.flash;
      ctx.fillStyle = S.flashColor;
      ctx.fillRect(0, 0, S.cssW, S.cssH);
      ctx.globalAlpha = 1;
    }
    // low health vignette (in 斗蛐蛐 either fighter can be the one in danger)
    const lowFighter = isSpectatorConfig(S.config, engine)
      ? engine.fighters.find((f) => !f.dead && f.hp / f.maxHp < .3)
      : (engine.p1 && !engine.p1.dead && engine.p1.hp / engine.p1.maxHp < .3 ? engine.p1 : null);
    if (lowFighter) {
      const g = ctx.createRadialGradient(S.cssW / 2, S.cssH / 2, S.cssH * .32, S.cssW / 2, S.cssH / 2, S.cssW * .7);
      g.addColorStop(0, 'rgba(255,50,40,0)');
      g.addColorStop(1, 'rgba(255,50,40,.22)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, S.cssW, S.cssH);
    }
    ctx.restore();
    // v16: countdown entry splashes slide in from both sides, then leave
    // once the fight starts. They are screen-space, so the camera shake does
    // not make the portraits wobble.
    if (S.entry && S.entry.visible) {
      R.drawEntryOverlay(ctx, {
        w: S.cssW, h: S.cssH, time: S.entry.t,
        enter: S.entry.enter, exit: S.entry.exit,
        left: S.entry.left, right: S.entry.right,
        modeLabel: S.entry.modeLabel
      });
    }
    if (!entryHidden) drawOffscreenMarkers(ctx, view);
  }
  function drawEffects(ctx) {
    const time = S.engine.time;
    // ring effects
    S.rings.forEach((r) => {
      const k = U.clamp(r.life / r.maxLife, 0, 1);
      ctx.save();
      ctx.globalAlpha = k * .7;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.width;
      ctx.shadowColor = r.color;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.ellipse(r.x, r.y, r.r, r.r * .52, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    });
    // slashes
    S.slashes.forEach((s) => {
      const k = U.clamp(s.life / s.maxLife, 0, 1);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = k * .85;
      ctx.strokeStyle = s.color;
      ctx.shadowColor = s.color;
      ctx.shadowBlur = 16;
      ctx.lineWidth = s.shape === 'normal' ? 3 : 5;
      ctx.beginPath();
      if (s.shape === 'dash') {
        if (s.angle != null) {
          // Free-angle dash slash (the Ronin's blink-slashes).
          ctx.translate(s.x, s.y);
          ctx.rotate(s.angle);
          ctx.moveTo(0, 0);
          ctx.lineTo(s.range, -8);
        } else {
          const dir = s.facing;
          ctx.moveTo(s.x, s.y);
          ctx.lineTo(s.x + dir * s.range, s.y - 8);
        }
      } else if (s.shape === 'ronin') {
        // The Doomsday Ronin's normal slash: a long, tall crescent with a
        // white-hot leading edge, not the thin arc used by the rest of the
        // roster.
        const dir = s.facing;
        const hgt = s.height || 110;
        const x0 = s.x + dir * s.range * .06;
        const g = ctx.createLinearGradient(x0, s.y - hgt, x0 + dir * s.range, s.y + hgt);
        g.addColorStop(0, R.rgba(s.color, 0));
        g.addColorStop(.35, R.rgba(s.color, .5));
        g.addColorStop(.7, R.rgba(s.color, .92));
        g.addColorStop(1, 'rgba(255,244,218,.95)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(x0, s.y - hgt);
        ctx.bezierCurveTo(x0 + dir * s.range * .55, s.y - hgt * .98, x0 + dir * s.range * .92, s.y - hgt * .5, x0 + dir * s.range, s.y);
        ctx.bezierCurveTo(x0 + dir * s.range * .92, s.y + hgt * .5, x0 + dir * s.range * .55, s.y + hgt * .98, x0, s.y + hgt);
        ctx.bezierCurveTo(x0 + dir * s.range * .42, s.y + hgt * .38, x0 + dir * s.range * .42, s.y - hgt * .38, x0, s.y - hgt);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,247,230,.9)';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(x0 + dir * s.range * .02, s.y - hgt * .97);
        ctx.bezierCurveTo(x0 + dir * s.range * .8, s.y - hgt * .82, x0 + dir * s.range * .98, s.y - hgt * .35, x0 + dir * s.range, s.y);
        ctx.stroke();
        ctx.strokeStyle = R.rgba(s.color, .5);
        ctx.beginPath();
        ctx.moveTo(x0 + dir * s.range * .2, s.y - hgt * .8);
        ctx.bezierCurveTo(x0 + dir * s.range * .62, s.y - hgt * .55, x0 + dir * s.range * .7, s.y + hgt * .2, x0 + dir * s.range * .48, s.y + hgt * .72);
        ctx.stroke();
        ctx.restore();
        return;
      } else if (s.shape === 'tide') {
        // 波澜's 剑影: a tall, thin crescent of water that sweeps out of the
        // blade, brighter than the Ronin's slash but much narrower at the
        // root, so the two long-reach normals still read differently.
        const dir = s.facing >= 0 ? 1 : -1;
        const hgt = s.height || 60;
        const x0 = s.x + dir * s.range * .1;
        const g = ctx.createLinearGradient(x0, s.y - hgt, x0 + dir * s.range, s.y + hgt);
        g.addColorStop(0, R.rgba(s.color, 0));
        g.addColorStop(.3, R.rgba(s.color, .35));
        g.addColorStop(.72, R.rgba(s.color, .85));
        g.addColorStop(1, 'rgba(244,255,255,.95)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(x0, s.y - hgt * .28);
        ctx.bezierCurveTo(x0 + dir * s.range * .5, s.y - hgt * 1.05, x0 + dir * s.range * .92, s.y - hgt * .55, x0 + dir * s.range * 1.02, s.y);
        ctx.bezierCurveTo(x0 + dir * s.range * .92, s.y + hgt * .55, x0 + dir * s.range * .5, s.y + hgt * 1.05, x0, s.y + hgt * .28);
        ctx.bezierCurveTo(x0 + dir * s.range * .34, s.y + hgt * .2, x0 + dir * s.range * .34, s.y - hgt * .2, x0, s.y - hgt * .28);
        ctx.closePath();
        ctx.fill();
        // white-hot leading edge
        ctx.strokeStyle = 'rgba(248,255,255,.92)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(x0 + dir * s.range * .18, s.y - hgt * .66);
        ctx.bezierCurveTo(x0 + dir * s.range * .82, s.y - hgt * .62, x0 + dir * s.range * 1.0, s.y - hgt * .18, x0 + dir * s.range * 1.02, s.y);
        ctx.stroke();
        // a second water line inside the crescent
        ctx.strokeStyle = R.rgba(s.color, .5);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x0 + dir * s.range * .1, s.y - hgt * .12);
        ctx.bezierCurveTo(x0 + dir * s.range * .6, s.y - hgt * .1, x0 + dir * s.range * .8, s.y + hgt * .18, x0 + dir * s.range * .72, s.y + hgt * .62);
        ctx.stroke();
        ctx.restore();
        return;
      } else if (s.shape === 'punch') {
        // 拳击手连打: four overlapping fists per swing, each at its own random
        // height and reach. The seed is fixed for the effect's lifetime so the
        // fists do not jitter between frames. Each fist is a dark-edged glove
        // silhouette rather than a glowing orb so the rush stays readable even
        // at six-to-thirty punches a second. v18: every fist in the burst uses
        // a different one of the four 拳影 silhouettes.
        ctx.shadowBlur = 0;
        ctx.globalCompositeOperation = 'source-over';
        const dir = s.facing >= 0 ? 1 : -1;
        const hgt = s.height || 40;
        const scale = s.scale || 1;
        for (let i = 0; i < 4; i++) {
          const r1 = R.hash((s.seed || 0) + i * 3.71);
          const r2 = R.hash((s.seed || 0) * 1.37 + i * 5.13);
          const yy = s.y + (r1 - .5) * hgt * .76;
          const reach = s.range * (.45 + .66 * r2);
          const fx = s.x + dir * reach;
          const r = Math.max(4, hgt * .145) * (.85 + r1 * .3) * scale;
          // forearm
          ctx.strokeStyle = 'rgba(48,25,18,.6)';
          ctx.lineWidth = Math.max(3, r * .72);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(s.x + dir * 3, yy + hgt * .12);
          ctx.quadraticCurveTo(s.x + dir * reach * .5, yy + (r2 - .5) * 7, fx - dir * r * .62, yy);
          ctx.stroke();
          ctx.strokeStyle = R.rgba(s.color, .85);
          ctx.lineWidth = Math.max(1.6, r * .3);
          ctx.beginPath();
          ctx.moveTo(s.x + dir * 5, yy + hgt * .1);
          ctx.quadraticCurveTo(s.x + dir * reach * .5, yy + (r2 - .5) * 7, fx - dir * r * .6, yy);
          ctx.stroke();
          // speed lines
          ctx.strokeStyle = R.rgba(s.color, .32);
          ctx.lineWidth = 1;
          for (let l = 0; l < 2; l++) {
            ctx.beginPath();
            ctx.moveTo(fx - dir * (r * 1.5 + l * 3), yy - r * .42 + l * r * .7);
            ctx.lineTo(fx - dir * (r * 2.6 + l * 7), yy - r * .46 + l * r * .72);
            ctx.stroke();
          }
          // the glove itself, one of four silhouettes
          ctx.save();
          ctx.translate(fx, yy);
          ctx.scale(dir, 1);
          R.drawPunchFist(ctx, r, s.color, ((s.variant || 0) + i) % 4);
          ctx.restore();
        }
        ctx.restore();
        return;
      } else {
        const dir = s.facing;
        ctx.ellipse(s.x + dir * s.range * .2, s.y, s.range * .78, s.height || 40, 0, dir > 0 ? -1.15 : Math.PI + 1.15, dir > 0 ? 1.0 : Math.PI - 1.0);
      }
      ctx.stroke();
      ctx.restore();
    });
    // particles
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    S.particles.forEach((p) => {
      const k = U.clamp(p.life / p.maxLife, 0, 1);
      ctx.globalAlpha = k;
      ctx.fillStyle = p.color;
      ctx.strokeStyle = p.color;
      if (p.kind === 'smoke') {
        ctx.globalAlpha = k * .24;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (1.6 - k * .7), 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'shard') {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(Math.atan2(p.vy, p.vx));
        ctx.fillRect(-p.size, -p.size * .35, p.size * 2, p.size * .7);
        ctx.restore();
      } else if (p.kind === 'cross') {
        ctx.globalAlpha = k * .85;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(p.x - p.size, p.y); ctx.lineTo(p.x + p.size, p.y);
        ctx.moveTo(p.x, p.y - p.size); ctx.lineTo(p.x, p.y + p.size);
        ctx.stroke();
      } else if (p.kind === 'star') {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(time * 2);
        ctx.fillRect(-p.size, -1.5, p.size * 2, 3);
        ctx.fillRect(-1.5, -p.size, 3, p.size * 2);
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
    });
    ctx.restore();
    // floating texts
    S.texts.forEach((t) => {
      const k = U.clamp(t.life / t.maxLife, 0, 1);
      ctx.save();
      ctx.globalAlpha = Math.min(1, k * 2.4);
      ctx.font = `700 ${t.size}px "Bahnschrift", "Microsoft YaHei UI", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(4,7,10,.65)';
      ctx.strokeText(t.text, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
      ctx.restore();
    });
    // lines
    S.lines.forEach((l) => {
      const k = U.clamp(l.life / l.maxLife, 0, 1);
      ctx.save();
      ctx.globalAlpha = k * .7;
      ctx.strokeStyle = l.color;
      ctx.lineWidth = l.width || 1.5;
      ctx.beginPath();
      ctx.moveTo(l.x1, l.y1);
      ctx.lineTo(l.x2, l.y2);
      ctx.stroke();
      ctx.restore();
    });
  }

  function drawOffscreenMarkers(ctx, view) {
    // 围猎 and 大混战 both scatter several fighters across the stage; the edge
    // markers tell the player where the ones outside the camera are.
    if (S.config.mode !== 'survival' && S.config.mode !== 'melee') return;
    const engine = S.engine;
    const leftWorld = view.camX;
    const rightWorld = view.camX + S.cssW / view.scale;
    ctx.save();
    engine.fighters.forEach((f) => {
      if (f.dead || f.isPlayer1) return;
      if (f.x >= leftWorld + 20 && f.x <= rightWorld - 20) return;
      const screenX = f.x < leftWorld ? 22 : S.cssW - 22;
      const screenY = U.clamp(view.offsetY + (f.y - 64 - view.camY) * view.scale, 120, S.cssH - 140);
      ctx.fillStyle = f.char.accent;
      ctx.shadowColor = f.char.accent;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      if (screenX < 40) { ctx.moveTo(screenX, screenY); ctx.lineTo(screenX + 14, screenY - 9); ctx.lineTo(screenX + 14, screenY + 9); }
      else { ctx.moveTo(screenX, screenY); ctx.lineTo(screenX - 14, screenY - 9); ctx.lineTo(screenX - 14, screenY + 9); }
      ctx.fill();
      ctx.font = '600 9px "Microsoft YaHei UI", sans-serif';
      ctx.textAlign = screenX < 40 ? 'left' : 'right';
      ctx.fillStyle = 'rgba(240,238,230,.82)';
      ctx.fillText(f.char.name, screenX < 40 ? screenX + 18 : screenX - 18, screenY + 3);
    });
    ctx.restore();
  }

  /* ============================================================
     pause / result / ui
     ============================================================ */
  function bindUi() {
    S.uiHandler = (e) => {
      const btn = e.target.closest('[data-game-action]');
      if (!btn) return;
      const action = btn.getAttribute('data-game-action');
      if (action === 'pause') togglePause();
      else if (action === 'sound') toggleSound();
      else if (action === 'fps') toggleFps();
      else if (action === 'quit') quitToLobby();
      else if (action === 'resume') togglePause();
      else if (action === 'restart') restart();
      else if (action === 'training-reset') resetTraining();
      else if (action === 'quit-result') quitToLobby();
      else if (action === 'speed') toggleSpeed();
      else if (action === 'autonext') toggleAutoNext();
    };
    $('#gameUI').addEventListener('click', S.uiHandler);
    const layer = $('#gameModalLayer');
    if (layer) {
      S.layerHandler = (e) => {
        const btn = e.target.closest('[data-game-action]');
        if (!btn) return;
        const action = btn.getAttribute('data-game-action');
        if (action === 'resume') togglePause();
        else if (action === 'restart') restart();
        else if (action === 'quit') quitToLobby();
        else if (action === 'sound') toggleSound(true);
        else if (action === 'speed') toggleSpeed();
        else if (action === 'autonext') toggleAutoNext();
      };
      layer.addEventListener('click', S.layerHandler);
    }
  }

  // v18: 斗蛐蛐 spectator controls.
  function toggleSpeed() {
    if (!S) return;
    S.speedMul = S.speedMul === 2 ? 1 : 2;
    S.acc = 0;
    S.lastTime = performance.now();
    updateHud(true);
    U.Audio.play('click');
  }
  function toggleAutoNext() {
    if (!S) return;
    S.autoNext = !S.autoNext;
    S.autoNextAt = 0;
    // The result screen shows the toggle too; re-render it so the label and
    // the countdown line follow immediately.
    if (S.resultShown) renderResult();
    updateHud(true);
    U.toast(S.autoNext ? '自动连斗已开启：每局结束后 5 秒开始下一局。' : '自动连斗已关闭。');
  }

  function togglePause(forceOpen) {
    if (!S || S.resultShown) return;
    if (!S.paused || forceOpen === true) openPause();
    else closePause();
  }
  function openPause() {
    if (!S) return;
    S.paused = true;
    S.keys = {};
    const layer = $('#gameModalLayer');
    layer.hidden = false;
    const project = S.config.project;
    // v19: 大混战 pause card — the key grid plus every seat's remaining health
    // and its placement once it has been knocked out.
    if (isMultiMode(S.config.mode)) {
      const engine = S.engine;
      const custom = S.config.mode === 'custom';
      const p1c = S.config.p1.controls || project.controls.p1;
      const p2c = S.config.p2 && S.config.p2.controls ? S.config.p2.controls : project.controls.p2;
      const seatRow = (f) => {
        const alive = !f.dead;
        const tag = f.isPlayer1 ? (custom && !f.human ? 'AI 1' : 'P1') : custom && f.human ? 'P2' : custom ? 'AI' : '斗士 ' + ((f.index || 0) + 1);
        return `<div class="pause-ai-row ${alive ? '' : 'is-dead'}" style="--fc:${f.char.color}">
          <span class="pai-tag">${tag}</span>
          <b class="pai-name">${U.esc(f.char.name)}${f.isPlayer1 && f.human ? '（你）' : ''}${custom ? ' · ' + (f.team === engine.p1.team ? '我方' : '对方') : ''}</b>
          <span class="pai-diff">${alive ? '剩余 ' + Math.max(0, Math.ceil(f.hp)) + ' / ' + f.maxHp : '已淘汰'}</span>
          <span class="pai-hp">${f.place ? '第 ' + f.place + ' 名' : ''}</span>
        </div>`;
      };
      const keyGrid = (c) => `<div class="pause-key-grid">${[
        ['移动', U.keyLabel(c.left) + ' / ' + U.keyLabel(c.right)],
        ['跳跃', U.keyLabel(c.jump)], ['下闪', U.keyLabel(c.down)],
        ['攻击', U.keyLabel(c.normal)], ['技能 1', U.keyLabel(c.skill1)],
        ['技能 2', U.keyLabel(c.skill2)], ['大招', U.keyLabel(c.ultimate)],
        ['左/右闪', U.keyLabel(c.dashLeft) + ' / ' + U.keyLabel(c.dashRight)]
      ].map(([k, v]) => `<span><em>${k}</em><b>${v}</b></span>`).join('')}</div>`;
      layer.innerHTML = `<div class="game-modal pause-modal is-melee">
        <div class="gm-kicker">${custom ? '对战位暂停' : '大混战暂停'}</div>
        <h2>${custom ? '这一场还没结束。' : '混战还没结束。'}</h2>
        <p class="gm-sub">${U.esc(engineArenaName())} · ${U.formatTime(engine.timeLeft)} 剩余 · 场上 ${engine.fighters.filter((f) => !f.dead).length} 人</p>
        <div class="pause-ai-list">${engine.fighters.map(seatRow).join('')}</div>
        <div class="pause-controls" style="margin-top:6px">
          ${engine.p1 && engine.p1.human ? `<div class="pause-control-col"><span class="eyebrow">玩家 1</span>${keyGrid(p1c)}</div>` : ''}
          ${engine.p2 && engine.p2.human ? `<div class="pause-control-col"><span class="eyebrow">玩家 2</span>${keyGrid(p2c)}</div>` : ''}
        </div>
        <div class="gm-actions">
          <button class="btn primary lg" type="button" data-game-action="resume">${U.icon('play')}继续对战</button>
          ${S.networkHost ? '' : `<button class="btn outline" type="button" data-game-action="restart">${U.icon('refresh')}重新开始</button>`}
          <button class="btn ghost" type="button" data-game-action="sound">${U.icon(U.Audio.isEnabled() ? 'sound' : 'mute')}声音</button>
          <button class="btn danger" type="button" data-game-action="quit">${U.icon('close')}退出对战</button>
        </div>
        <div class="gm-note">${custom ? '最后一支队伍获胜 · 同队不互相伤害 · Esc / P 继续' : '剩下最后一个人时回合结束 · Esc / P 继续 · 被打倒的斗士会标出名次'}</div>
      </div>`;
      U.Audio.play('close');
      return;
    }
    // v18: 斗蛐蛐 has no player controls, so the pause card lists both AI seats
    // and the spectator shortcuts instead of key grids.
    if (S.config.mode === 'ai') {
      const engine = S.engine;
      const diffOf = (f) => (D.DIFF_MAP[f.aiDifficulty] || D.DIFF_MAP[engine.difficulty] || D.DIFF_MAP.normal).name;
      const row = (f, i) => f ? `<div class="pause-ai-row" style="--fc:${f.char.color}">
        <span class="pai-tag">AI ${i + 1}</span>
        <b class="pai-name">${U.esc(f.char.name)}</b>
        <span class="pai-diff">${U.esc(diffOf(f))}难度</span>
        <span class="pai-hp">${Math.max(0, Math.ceil(f.hp))} / ${f.maxHp}</span>
      </div>` : '';
      layer.innerHTML = `<div class="game-modal pause-modal is-ai">
        <div class="gm-kicker">观战暂停</div>
        <h2>先看一眼。</h2>
        <p class="gm-sub">${U.esc(engineArenaName())} · 斗蛐蛐 · ${U.formatTime(engine.timeLeft)} 剩余</p>
        <div class="pause-ai-list">${row(engine.p1, 0)}${row(engine.p2, 1)}</div>
        <div class="pause-ai-note">${U.icon('keyboard')}<span><b>T</b> 时间 ×2 · <b>R</b> 重新开始 · <b>空格 / Esc</b> 继续</span></div>
        <div class="gm-actions">
          <button class="btn primary lg" type="button" data-game-action="resume">${U.icon('play')}继续观战</button>
          <button class="btn ${S.speedMul > 1 ? 'outline is-on' : 'ghost'}" type="button" data-game-action="speed">×${S.speedMul} ${S.speedMul > 1 ? '快进中' : '正常速度'}</button>
          <button class="btn outline" type="button" data-game-action="restart">${U.icon('refresh')}重新开始</button>
          <button class="btn ghost" type="button" data-game-action="sound">${U.icon(U.Audio.isEnabled() ? 'sound' : 'mute')}声音</button>
          <button class="btn danger" type="button" data-game-action="quit">${U.icon('close')}退出观战</button>
        </div>
        <div class="gm-note">双方 AI 全程自动对战 · 可以随时暂停、快进或重开</div>
      </div>`;
      U.Audio.play('close');
      return;
    }
    const p1c = S.config.p1.controls || project.controls.p1;
    const p2c = S.config.p2 && S.config.p2.controls ? S.config.p2.controls : project.controls.p2;
    const keys = (c) => `<div class="pause-key-grid">${[
      ['移动', U.keyLabel(c.left) + ' / ' + U.keyLabel(c.right)],
      ['跳跃', U.keyLabel(c.jump)], ['下闪', U.keyLabel(c.down)],
      ['攻击', U.keyLabel(c.normal)], ['技能 1', U.keyLabel(c.skill1)],
      ['技能 2', U.keyLabel(c.skill2)], ['大招', U.keyLabel(c.ultimate)],
      ['左/右闪', U.keyLabel(c.dashLeft) + ' / ' + U.keyLabel(c.dashRight)]
    ].map(([k, v]) => `<span><em>${k}</em><b>${v}</b></span>`).join('')}</div>`;
    layer.innerHTML = `<div class="game-modal pause-modal">
      <div class="gm-kicker">对战暂停</div>
      <h2>时间就此停住。</h2>
      <p class="gm-sub">${U.esc(S.config.mode === 'survival' ? '猎场' : '场地')} · ${U.esc(engineArenaName())}</p>
      <div class="pause-controls">
        <div class="pause-control-col"><span class="eyebrow">玩家 1</span>${keys(p1c)}</div>
        ${S.config.mode === 'local' ? `<div class="pause-control-col"><span class="eyebrow">玩家 2</span>${keys(p2c)}</div>` : ''}
      </div>
      <div class="gm-actions">
        <button class="btn primary lg" type="button" data-game-action="resume">${U.icon('play')}继续对战</button>
        ${S.networkHost ? '' : `<button class="btn outline" type="button" data-game-action="restart">${U.icon('refresh')}重新开始</button>`}
        <button class="btn ghost" type="button" data-game-action="sound">${U.icon(U.Audio.isEnabled() ? 'sound' : 'mute')}声音</button>
        <button class="btn danger" type="button" data-game-action="quit">${U.icon('close')}${S.networkHost ? '结束联机对战' : '退出对战'}</button>
      </div>
      <div class="gm-note">${S.networkHost ? '联机对战中，你暂停时挑战者需要等待。' : 'Esc / P 继续 · M 静音 · F 帧率'}</div>
    </div>`;
    U.Audio.play('close');
    if (S.networkHost) {
      try { S.networkHost.send({ type: 'hostPaused', paused: true }); } catch (_) {}
    }
  }
  function closePause() {
    if (!S) return;
    S.paused = false;
    S.lastTime = performance.now();
    S.acc = 0;
    S.keys = {};
    const layer = $('#gameModalLayer');
    if (layer) { layer.hidden = true; layer.innerHTML = ''; }
    if (S.networkHost) {
      try { S.networkHost.send({ type: 'hostPaused', paused: false }); } catch (_) {}
    }
    U.Audio.resume();
  }

  function engineArenaName() {
    if (!S) return '';
    return D.getArena(S.config.project, S.config.arenaId).name;
  }

  function toggleSound(force) {
    if (!S) return;
    const enabled = U.Audio.isEnabled();
    U.Audio.setEnabled(!enabled);
    if (S.config.project && S.config.project.settings) S.config.project.settings.sound = !enabled;
    const buttons = U.$$('[data-game-action="sound"]', $('#gameUI'));
    buttons.forEach((b) => { b.innerHTML = U.icon(U.Audio.isEnabled() ? 'sound' : 'mute'); });
    if (force) {
      const layer = $('#gameModalLayer');
      const btn = layer && layer.querySelector('[data-game-action="sound"]');
      if (btn) btn.innerHTML = U.icon(U.Audio.isEnabled() ? 'sound' : 'mute') + '声音';
    }
    if (S.resultShown) {
      // result overlay does not display sound button
    }
    if (!enabled) U.Audio.play('click');
  }

  function toggleFps() {
    if (!S) return;
    if (!S.hud.fps) return;
    S.hud.fps.hidden = !S.hud.fps.hidden;
    if (!S.hud.fps.hidden) {
      S.hud.fps.hidden = false;
    }
    updateHud(true);
  }

  function endGame() {
    if (!S || S.ended) return;
    S.ended = true;
    S.resultTimer = 0;
    S.keys = {};
    const engine = S.engine;
    if (S.config.project.settings && S.config.project.settings.sound !== false) {
      // v18: nobody "loses" in 斗蛐蛐 — the round just ends.
      if (isSpectatorConfig(S.config, S.engine)) U.Audio.play('win');
      else if (engine.winner === 'player') U.Audio.play('win');
      else if (engine.winner === 'draw') U.Audio.play('close');
      else U.Audio.play('lose');
    }
    addRing(engine.p1 ? engine.p1.x : engine.arenaW / 2, 600, 180, engine.winner === 'player' ? '#d8ff5f' : '#ff6d5a', 3, 1.4);
  }

  function showResult() {
    if (!S || S.resultShown) return;
    S.resultShown = true;
    S.paused = true;
    renderResult();
  }

  // v18: split out of showResult so the 斗蛐蛐 auto-rematch toggle can redraw
  // the same result card without resetting the "already shown" guard.
  function renderResult() {
    if (!S) return;
    const engine = S.engine;
    const layer = $('#gameModalLayer');
    if (!layer) return;
    layer.hidden = false;
    const mode = S.config.mode;
    const winner = engine.winner;
    const win = winner === 'player';
    const draw = winner === 'draw';
    const used = Math.max(0, Math.round(engine.duration - engine.timeLeft));

    // 斗蛐蛐 gets its own card: both sides are AI, so there is no "you lost" —
    // the winner is named and both score lines are shown side by side.
    if (mode === 'ai') {
      const winnerF = draw ? null : (win ? engine.p1 : engine.p2);
      const title = draw ? '平局' : `${winnerF && winnerF.char ? winnerF.char.name : ''} 获胜`;
      const kicker = draw ? 'AI VERSUS / 双双倒地' : `${winnerF && winnerF.isPlayer1 ? 'AI 1' : 'AI 2'} 胜 · AI VERSUS`;
      const diffOf = (f) => (D.DIFF_MAP[f.aiDifficulty] || D.DIFF_MAP[engine.difficulty] || D.DIFF_MAP.normal).name;
      const col = (f, i) => {
        if (!f) return '';
        const st = f.stats || {};
        const isWinner = f === winnerF;
        return `<div class="rv-col ${isWinner ? 'is-winner' : ''}" style="--fc:${f.char.color};--fa:${f.char.accent}">
          <div class="rv-head"><span class="rv-tag">AI ${i + 1}</span><b class="rv-name">${U.esc(f.char.name)}</b>${isWinner ? '<span class="rv-crown" title="本局胜者">✦</span>' : ''}</div>
          <div class="rv-meta">${U.esc(diffOf(f))} · 剩余 ${Math.max(0, Math.round(f.hp))} / ${f.maxHp}</div>
          <div class="rv-grid">
            <span>造成伤害</span><b>${Math.round(st.damageDealt || 0)}</b>
            <span>承受伤害</span><b>${Math.round(st.damageTaken || 0)}</b>
            <span>命中</span><b>${st.hits || 0}</b>
            <span>施放技能</span><b>${st.casts || 0}</b>
          </div>
        </div>`;
      };
      layer.innerHTML = `<div class="game-modal result-modal is-ai ${draw ? 'is-draw' : 'is-win'}">
        <div class="result-crest">${draw ? '◇' : '✦'}</div>
        <div class="gm-kicker">${U.esc(kicker)}</div>
        <h2>${U.esc(title)}</h2>
        <p class="gm-sub">${U.esc(engine.endReason || '')}</p>
        <div class="result-versus">${col(engine.p1, 0)}<div class="rv-vs">VS</div>${col(engine.p2, 1)}</div>
        <div class="gm-actions">
          <button class="btn primary lg" type="button" data-game-action="restart">${U.icon('refresh')}再来一局</button>
          <button class="btn ${S.autoNext ? 'outline is-on' : 'ghost'}" type="button" data-game-action="autonext">${S.autoNext ? '■ 关闭自动连斗' : '↻ 自动连斗'}</button>
          <button class="btn outline lg" type="button" data-game-action="quit">${U.icon('arrow-left')}返回准备开打</button>
        </div>
        <div class="gm-note" id="resultNextIn">${S.autoNext ? '5 秒后开始下一局' : '放两只进场，看谁先倒下。'}</div>
      </div>`;
      S.hud.nextIn = layer.querySelector('#resultNextIn');
      return;
    }

    // v19 / v20: 大混战 and 对战位 get a standing card. 对战位 groups the
    // rows by team and names the winning team instead of a single survivor.
    if (isMultiMode(mode)) {
      const custom = mode === 'custom';
      const ranks = engine.standings || [];
      const me = engine.p1;
      const myPlace = me && me.place ? me.place : 0;
      const total = engine.fighters.length;
      const first = ranks[0] || null;
      const winnerName = first ? (custom && first.teamName && first.teamName !== '单人' ? first.teamName : first.name) : '';
      const titleText = custom
        ? (draw ? '平局' : (me && me.human ? (win ? '你的队伍获胜' : (me.dead ? `你的队伍落败 · 你第 ${myPlace} 名` : '你的队伍落败')) : (winnerName ? winnerName + ' 获胜' : '对战结束')))
        : (myPlace === 1 ? '你站到了最后' : myPlace ? `你被淘汰 · 第 ${myPlace} 名` : '混战结束');
      const row = (r) => `<div class="melee-rank-row ${r.isPlayer ? 'is-me' : ''} ${r.dead ? 'is-dead' : ''} ${custom && r.group && me && r.group === me.team ? 'is-ally' : ''}" style="--fc:${r.color}">
        <span class="mrr-place">${r.place ? '#' + r.place : '—'}</span>
        <span class="mrr-name">${U.esc(r.name)}${r.isPlayer && me && me.human ? '<em>你</em>' : ''}${custom && r.teamName ? `<em class="mrr-team">${U.esc(r.teamName)}</em>` : ''}</span>
        <span class="mrr-kills">击杀 ${r.kills || 0}</span>
        <span class="mrr-hp">${r.dead ? '倒下' : Math.max(0, Math.round(r.hp)) + ' / ' + r.maxHp}</span>
      </div>`;
      const st = me ? me.stats : { damageDealt: 0, damageTaken: 0, healing: 0, kills: 0, casts: 0 };
      layer.innerHTML = `<div class="game-modal result-modal is-melee ${win ? 'is-win' : draw ? 'is-draw' : 'is-lose'}">
        <div class="result-crest">${win ? '✦' : draw ? '◇' : '✧'}</div>
        <div class="gm-kicker">${custom ? '对战位' : '大混战'} / ${total} 人 · ${custom ? (draw ? '平局' : (win ? '队伍胜利' : '队伍出局')) : (win ? '最后一人' : '你已出局')}</div>
        <h2>${U.esc(titleText)}</h2>
        <p class="gm-sub">${U.esc(engine.endReason || '')}</p>
        <div class="melee-ranks">${ranks.map(row).join('')}</div>
        <div class="result-stats">
          <div><span>造成伤害</span><b>${Math.round(st.damageDealt)}</b></div>
          <div><span>承受伤害</span><b>${Math.round(st.damageTaken)}</b></div>
          <div><span>击杀</span><b>${st.kills}</b></div>
          <div><span>治疗量</span><b>${Math.round(st.healing)}</b></div>
          <div><span>施放技能</span><b>${st.casts}</b></div>
          <div><span>对战时长</span><b>${U.formatTime(used)}</b></div>
        </div>
        <div class="gm-actions">
          ${S.networkHost ? '' : `<button class="btn primary lg" type="button" data-game-action="restart">${U.icon('refresh')}再来一局</button>`}
          <button class="btn outline lg" type="button" data-game-action="quit">${U.icon('arrow-left')}返回准备开打</button>
          ${custom && me && !me.human ? `<button class="btn ${S.autoNext ? 'outline is-on' : 'ghost'}" type="button" data-game-action="autonext">${S.autoNext ? '■ 关闭自动连斗' : '↻ 自动连斗'}</button>` : ''}
          <button class="btn ghost" type="button" data-game-action="sound">${U.icon(U.Audio.isEnabled() ? 'sound' : 'mute')}声音</button>
        </div>
        <div class="gm-note" id="resultNextIn">${U.esc(engineArenaName())} · ${custom ? '对战位 · 最后一支队伍获胜' : '大混战 · 剩最后一人时回合结束'}${custom && me && !me.human && S.autoNext ? ' · 5 秒后开始下一局' : ''}</div>
      </div>`;
      if (custom && me && !me.human) S.hud.nextIn = layer.querySelector('#resultNextIn');
      return;
    }

    let title, kicker, subtitle;
    if (draw) { title = '平局'; kicker = '双双倒地'; subtitle = engine.endReason || '没有人还站着。'; }
    else if (mode === 'local') { title = win ? '玩家 1 获胜' : '玩家 2 获胜'; kicker = 'LOCAL VERSUS / 对战结束'; subtitle = engine.endReason || ''; }
    else if (mode === 'survival') { title = win ? '你活下来了' : '围猎结束'; kicker = win ? 'HUNT / 围猎结束' : 'HUNTED / 你已倒下'; subtitle = engine.endReason || ''; }
    else { title = win ? '胜利' : '失败'; kicker = win ? '对手倒地' : '你已倒地'; subtitle = engine.endReason || ''; }
    const statsFighter = mode === 'local' ? (win ? engine.p1 : engine.p2) : engine.p1;
    const s = statsFighter ? statsFighter.stats : { damageDealt: 0, damageTaken: 0, healing: 0, kills: 0, casts: 0 };
    const mvp = statsFighter ? statsFighter.char : { name: '' };
    layer.innerHTML = `<div class="game-modal result-modal ${win ? 'is-win' : draw ? 'is-draw' : 'is-lose'}">
      <div class="result-crest">${draw ? '◇' : win ? '✦' : '✧'}</div>
      <div class="gm-kicker">${U.esc(kicker)}</div>
      <h2>${U.esc(title)}</h2>
      <p class="gm-sub">${U.esc(subtitle)}</p>
      <div class="result-fighter">${U.esc(mvp.name)} <span>· ${U.esc(mvp.title || '')}</span></div>
      <div class="result-stats">
        <div><span>造成伤害</span><b>${Math.round(s.damageDealt)}</b></div>
        <div><span>承受伤害</span><b>${Math.round(s.damageTaken)}</b></div>
        <div><span>治疗量</span><b>${Math.round(s.healing)}</b></div>
        <div><span>击杀</span><b>${s.kills}</b></div>
        <div><span>施放技能</span><b>${s.casts}</b></div>
        <div><span>对战时长</span><b>${U.formatTime(used)}</b></div>
      </div>
      <div class="gm-actions">
        ${S.networkHost ? '' : `<button class="btn primary lg" type="button" data-game-action="restart">${U.icon('refresh')}再来一局</button>`}
        <button class="btn ${S.networkHost ? 'primary' : 'outline'} lg" type="button" data-game-action="quit">${U.icon('arrow-left')}返回准备开打</button>
        <button class="btn ghost" type="button" data-game-action="sound">${U.icon(U.Audio.isEnabled() ? 'sound' : 'mute')}声音</button>
      </div>
      <div class="gm-note">${S.networkHost ? '联机对战已结束 · ' : ''}${U.esc(engineArenaName())} · ${U.esc(MODE_LABEL[mode] || '')}</div>
    </div>`;
  }

  function restart() {
    if (!S) return;
    const config = S.config;
    const options = S.options;
    // v18: keep the 斗蛐蛐 spectator settings across rounds.
    const keep = { autoNext: S.autoNext, speedMul: S.speedMul };
    stop({ silent: true });
    start(config, Object.assign({}, options, { silent: true }, keep));
  }
  function quitToLobby() {
    if (S && S.options && S.options.onQuit) {
      const fn = S.options.onQuit;
      stop({ silent: true });
      fn();
      return;
    }
    stop();
  }

  /* expose a small debug hook for automated smoke tests */
  function stepSimulation(seconds) {
    if (!S || !S.engine) return;
    const span = Math.max(0, Number(seconds) || 0);
    const steps = Math.max(0, Math.min(900, Math.round(span / FIXED)));
    for (let i = 0; i < steps; i++) {
      applyLocalInputs();
      S.engine.update(FIXED);
      const events = S.engine.consumeEvents();
      if (events.length) handleEvents(events);
      updateFx(FIXED * (S.engine.timeScale || 1));
      S.shake = Math.max(0, S.shake - FIXED * 24);
      if (S.flash > 0) S.flash = Math.max(0, S.flash - FIXED * 2.4);
      if (S.engine.phase === 'over') break;
    }
    updateCamera(span);
  }
  function redraw() {
    if (!S) return;
    draw();
    updateHud(true);
  }

  function setRemoteInput(input) {
    if (!S || !S.engine || !input) return;
    const f = S.engine.getFighter('f_p2');
    if (!f || f.dead || !f.remote) return;
    const inp = f.input;
    ['left', 'right', 'up', 'down', 'normal', 'jump', 'skill1', 'skill2', 'ultimate', 'dashLeft', 'dashRight'].forEach((k) => {
      if (Object.prototype.hasOwnProperty.call(input, k)) inp[k] = !!input[k];
    });
    if (input.pressed && typeof input.pressed === 'object') {
      ['jump', 'normal', 'skill1', 'skill2', 'ultimate', 'dashLeft', 'dashRight', 'down'].forEach((k) => {
        if (input.pressed[k]) inp.pressed[k] = true;
      });
    }
  }

  function networkNotice(title, message) {
    if (!S || S.resultShown) return;
    S.paused = true;
    const layer = $('#gameModalLayer');
    if (!layer) return;
    layer.hidden = false;
    layer.innerHTML = `<div class="game-modal">
      <div class="gm-kicker">CONNECTION LOST / 连接断开</div>
      <h2>${U.esc(title || '连接断开')}</h2>
      <p class="gm-sub">${U.esc(message || '对手离开了，或者连接已断开。')}</p>
      <div class="gm-actions">
        <button class="btn primary lg" type="button" data-game-action="quit">${U.icon('arrow-left')}返回准备开打</button>
      </div>
      <div class="gm-note">本场对战不会保存到本地项目。</div>
    </div>`;
  }

  SF.Battle = {
    start, stop, setRemoteInput, networkNotice,
    isRunning() { return !!S; },
    isOnlineHost() { return !!(S && S.networkHost); },
    debug() {
      if (!S) return null;
      return {
        state: S,
        engine: S.engine,
        skipCountdown() { S.engine.countdown = 0; },
        setPaused(v) { S.paused = !!v; },
        advance(seconds) { stepSimulation(seconds); redraw(); },
        // v18: used by the session14 checks to start a clean round (and by
        // anyone poking at 斗蛐蛐 from the console).
        restart,
        redraw,
        config: S.config
      };
    }
  };
})(window.SF);
