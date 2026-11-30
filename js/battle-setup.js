/* ============================================================
   BORING FIGHT — battle lobby / match setup
   ============================================================ */
window.SF = window.SF || {};
(function (SF) {
  'use strict';
  const D = SF.DATA;
  const U = SF.Util;
  const R = SF.Render;
  const $ = U.$;

  const state = { bound: false, loadoutTarget: 'p1', loadoutSlot: -1 };
  const root = () => $('#battleSetupRoot');
  const project = () => SF.App.project;
  const M = {
    // v20: 对战位 / battle slots. This is now the main versus mode: six seats,
    // empty seats allowed, per-seat character / awakening / AI switch / team.
    custom: { name: '对战位', short: '对战位', glyph: '▦', desc: '六个对战位，可以空着。每个位置单独设置角色、觉醒、AI 和分组；同一队的人互为队友，最后站着的一队获胜。' },
    duel: { name: '决斗', short: '决斗', glyph: '⚔', desc: '两名角色，一个场地。击败对手，或在时间结束时保持更高的生命百分比。' },
    survival: { name: '围猎', short: '围猎', glyph: '◇', desc: '独自面对两到三名角色，同时小兵会不断出现；只有被围猎的你默认进入觉醒。' },
    local: { name: '本地双人', short: '双人', glyph: '❖', desc: '一个键盘，两套按键，双方各自选择角色和三件饰品。' },
    // v19: 大混战 / free-for-all. 2-5 seats, everyone hostile to everyone.
    melee: { name: '大混战', short: '混战', glyph: '✹', desc: '二到五名角色同场，所有人都是敌人。只剩一个人站着时回合结束，倒下的斗士按淘汰顺序排名。' },
    // v18: 斗蛐蛐 / AI vs AI. Neither seat is human; the match plays itself and
    // the setup screen only decides who is put in the jar.
    ai: { name: '斗蛐蛐 · AI 对战', short: '斗蛐蛐', glyph: '⇄', desc: '两边都交给 AI，你只负责看。给两侧设不同难度，放两只进场，看谁先倒下。' },
    training: { name: '木桩测试', short: '木桩', glyph: '◎', desc: '一个不会还手的木桩。用来测试伤害、DPS 和技能命中。' }
  };
  const isAiMode = (l) => !!l && l.mode === 'ai';
  const isMeleeMode = (l) => !!l && l.mode === 'melee';
  const isCustomMode = (l) => !!l && l.mode === 'custom';
  const SLOT_COUNT = (D.CUSTOM_SLOT_COUNT || 6);
  const slotOf = (l, i) => (l.slots && l.slots[i]) || D.emptyLobbySlot();
  const filledSlotIndexes = (l) => (l.slots || []).map((s, i) => (s && s.charId ? i : -1)).filter((i) => i >= 0);
  const humanSlotIndexes = (l) => (l.slots || []).map((s, i) => (s && s.charId && s.ai === false ? i : -1)).filter((i) => i >= 0);
  const slotChar = (l, i) => {
    const s = slotOf(l, i);
    return s.charId ? safeChar(s.charId) : null;
  };
  const slotAwakens = (l, i) => {
    const s = slotOf(l, i);
    const ch = slotChar(l, i);
    return !!(s.awaken && ch && D.characterHasAwaken(ch));
  };
  const teamName = (id) => (D.CUSTOM_TEAM_MAP[id] || D.CUSTOM_TEAM_MAP[0]).name;
  const teamShort = (id) => (D.CUSTOM_TEAM_MAP[id] || D.CUSTOM_TEAM_MAP[0]).short;
  const teamColor = (id) => (D.CUSTOM_TEAM_MAP[id] || D.CUSTOM_TEAM_MAP[0]).color;
  // v19: 大混战 seats. Seat 1 is always the player and mirrors p1CharId; the
  // other seats live in meleeCharIds[1..4].
  const MELEE_MIN = 2;
  const MELEE_MAX = 5;
  const meleeSeatIds = (l) => (l.meleeCharIds || []).slice(0, MELEE_MAX);
  const meleeSeats = (l) => meleeSeatIds(l).slice(0, Math.max(MELEE_MIN, Math.min(MELEE_MAX, Number(l.meleeCount) || 3)));
  // v18: the labels used on both combatant cards, the loadout tabs and the
  // summary all follow the selected mode.
  const sideLabel = (l, side) => {
    if (isAiMode(l)) return side === 'p2' ? 'AI 2' : 'AI 1';
    return side === 'p2' ? (l.mode === 'local' ? '玩家 2' : '对手') : '玩家 1';
  };

  function lobby() { return project().lobby; }
  // v15: sealed characters are not selectable. If the player seals every
  // character we fall back to the full roster so the lobby still works.
  function openCharacters() {
    const p = project();
    const open = p.characters.filter((c) => !c.sealed);
    return open.length ? open : p.characters;
  }
  function safeChar(id) {
    if (id === 'char_dummy') return D.dummyCharacter();
    const p = project();
    return p.characters.find((c) => c.id === id) || p.characters[0];
  }
  function awakenOnFor(l) {
    if (!l) return false;
    if (l.mode === 'training') return false;
    return D.resolveAwaken(l.awakenMode, l.mode);
  }
  // In Hunt only the hunted side awakens: the player. The hunters keep their
  // base kits even when the battle-level awakening switch is on.
  function charAwakens(char, l, side) {
    if (!char || !awakenOnFor(l) || !D.characterHasAwaken(char)) return false;
    if (l.mode === 'survival' && side === 'enemy') return false;
    return true;
  }
  function safeRelicIds(ids, charId) {
    const p = project();
    return (ids || []).filter((id) => {
      const r = p.relics.find((x) => x.id === id);
      return r && !r.sealed && (!r.ownerId || r.ownerId === charId);
    }).slice(0, 3);
  }
  function availableRelics(charId) {
    return project().relics.filter((r) => !r.sealed && (!r.ownerId || r.ownerId === charId));
  }
  // v22: the menu keeps owner-relevant sealed relics visible for reference /
  // unsealing, but always after the usable ones.
  function menuRelicsFor(charId) {
    return D.orderRelicsForMenu(project().relics.filter((r) => !r.ownerId || r.ownerId === charId), charId);
  }
  function autoRelicsFor(index) {
    const p = project();
    const l = lobby();
    const charId = l.enemyCharIds[index % Math.max(1, l.enemyCharIds.length)];
    return autoRelicsForChar(charId, index);
  }
  // v19: 大混战 uses the same auto-loadout rule for every AI seat, keyed by the
  // seat's own character instead of the hunter slot.
  function autoRelicsForChar(charId, index) {
    const pool = availableRelics(charId);
    if (!pool.length) return [];
    const arr = [];
    for (let i = 0; i < 3 && i < pool.length; i++) arr.push(pool[(index * 2 + i) % pool.length].id);
    return Array.from(new Set(arr));
  }
  function ensureLobby() {
    const p = project();
    const l = p.lobby;
    if (!['custom', 'duel', 'survival', 'local', 'training', 'ai', 'melee'].includes(l.mode)) l.mode = 'custom';
    if (!p.arenas.some((a) => a.id === l.arenaId)) l.arenaId = p.arenas[0].id;
    // v15: sealed characters stay out of the selection; if every character is
    // sealed we fall back to the full roster so the lobby still opens.
    const open = openCharacters();
    // v20: the six-seat board. Normalise in place so the UI never has to
    // defend against a short / stale slot list.
    if (!Array.isArray(l.slots)) l.slots = [];
    while (l.slots.length < SLOT_COUNT) l.slots.push(D.emptyLobbySlot());
    l.slots = l.slots.slice(0, SLOT_COUNT);
    let humans = 0;
    l.slots = l.slots.map((raw) => {
      const s = Object.assign(D.emptyLobbySlot(), raw || {});
      if (!open.some((c) => c.id === s.charId)) s.charId = '';
      s.ai = s.ai !== false;
      s.team = [0, 1, 2, 3].includes(Number(s.team)) ? Number(s.team) : 0;
      s.awaken = s.awaken === true;
      s.relicIds = safeRelicIds(s.relicIds, s.charId);
      if (s.charId && !s.ai) {
        humans += 1;
        if (humans > 2) s.ai = true;
      }
      return s;
    });
    if (l.mode === 'custom') {
      const picked = l.slots.filter((s) => s.charId);
      const humansPicked = picked.filter((s) => !s.ai);
      const first = humansPicked[0] || picked[0] || null;
      const second = humansPicked[1] || picked[1] || null;
      if (first) { l.p1CharId = first.charId; l.p1Relics = first.relicIds.slice(); }
      if (second) { l.p2CharId = second.charId; l.p2Relics = second.relicIds.slice(); }
    }
    if (!open.some((c) => c.id === l.p1CharId)) l.p1CharId = open[0].id;
    if (!open.some((c) => c.id === l.p2CharId)) l.p2CharId = open[Math.min(1, open.length - 1)].id;
    l.enemyCount = Math.max(2, Math.min(3, Number(l.enemyCount) || 2));
    l.enemyCharIds = Array.isArray(l.enemyCharIds) ? l.enemyCharIds : [];
    for (let i = 0; i < 3; i++) {
      if (!open.some((c) => c.id === l.enemyCharIds[i])) l.enemyCharIds[i] = open[Math.min(i, open.length - 1)].id;
    }
    // v19: 大混战 lineup. Seat 1 mirrors the player's character; seats 2-5 are
    // independent picks and fall back to the open roster when a slot is empty
    // or points at a sealed character.
    l.meleeCount = Math.max(MELEE_MIN, Math.min(MELEE_MAX, Math.round(Number(l.meleeCount) || 3)));
    const seats = Array.isArray(l.meleeCharIds) ? l.meleeCharIds.slice(0, MELEE_MAX) : [];
    for (let i = 0; i < MELEE_MAX; i++) {
      if (!seats[i] || !open.some((c) => c.id === seats[i])) seats[i] = open[Math.min(i, open.length - 1)].id;
    }
    seats[0] = l.p1CharId;
    l.meleeCharIds = seats;
    if (!D.DIFF_MAP[l.difficulty]) l.difficulty = 'normal';
    // v18: 斗蛐蛐 keeps one difficulty per seat; every other mode keeps using
    // the single match-wide difficulty.
    if (!D.DIFF_MAP[l.ai1Difficulty]) l.ai1Difficulty = l.difficulty;
    if (!D.DIFF_MAP[l.ai2Difficulty]) l.ai2Difficulty = l.difficulty;
    l.aiAutoNext = l.aiAutoNext === true;
    if (!D.MINION_MAP[l.minionLevel]) l.minionLevel = 'light';
    l.duration = Math.max(30, Math.min(600, Number(l.duration) || 120));
    // v13: slow mode is a per-match tempo option, not a win condition.
    l.slowMode = l.slowMode === true;
    l.slowmo = l.slowmo !== false;
    l.aiSlowmo = l.aiSlowmo === true;
    // v15: auto = awakened only in 围猎 / Hunt.
    if (!['auto', 'on', 'off'].includes(l.awakenMode)) l.awakenMode = 'auto';
    l.p1Relics = safeRelicIds(l.p1Relics, l.p1CharId);
    l.p2Relics = safeRelicIds(l.p2Relics, l.p2CharId);
    if (!['p1', 'p2'].includes(state.loadoutTarget)) state.loadoutTarget = 'p1';
    if (['survival', 'training', 'melee'].includes(l.mode) && state.loadoutTarget === 'p2') state.loadoutTarget = 'p1';
    // v20: the slot whose relics are being edited. -1 means "all AI, nothing
    // manual to configure".
    const humanIdx = humanSlotIndexes(l);
    if (!humanIdx.includes(Number(state.loadoutSlot))) state.loadoutSlot = humanIdx[0] != null ? humanIdx[0] : -1;
  }

  function render() {
    const mount = root();
    if (!mount) return;
    ensureLobby();
    const p = project();
    const l = lobby();
    if (isCustomMode(l)) { renderCustom(p, l); return; }
    const aiMode = isAiMode(l);
    const arena = D.getArena(p, l.arenaId);
    const p1Char = safeChar(l.p1CharId);
    const p2Char = l.mode === 'training' ? D.dummyCharacter() : safeChar(l.p2CharId);
    const enemies = (l.enemyCharIds || []).slice(0, l.enemyCount).map((id, i) => ({ char: safeChar(id), relics: autoRelicsFor(i), index: i }));
    // v19: 大混战 lineup — seat 1 is the player, the rest are AI.
    const meleeSeatChars = isMeleeMode(l)
      ? meleeSeats(l).map((id, i) => ({ char: safeChar(id), relics: i === 0 ? l.p1Relics : autoRelicsForChar(safeChar(id).id, i), index: i }))
      : [];
    const minionInfo = D.MINION_MAP[l.minionLevel];
    const diffInfo = D.DIFF_MAP[l.difficulty];
    const resolvedMinions = l.mode === 'training' ? 'none' : l.mode === 'survival' ? (l.minionLevel === 'none' ? 'none' : l.minionLevel) : (l.minionAssist && l.minionLevel !== 'none' ? l.minionLevel : 'none');
    const targetKey = ['survival', 'training', 'melee'].includes(l.mode) ? 'p1' : state.loadoutTarget;
    const targetChar = targetKey === 'p1' ? p1Char : p2Char;
    const targetRelics = targetKey === 'p1' ? l.p1Relics : l.p2Relics;
    const onlineState = SF.Online && SF.Online.getState ? SF.Online.getState() : null;
    const onlineConnected = onlineState && onlineState.connected;
    // v15: 觉醒 state for this match. 围猎 turns it on automatically.
    const awakenOn = awakenOnFor(l);
    const p1Awaken = charAwakens(p1Char, l);
    const p2Awaken = l.mode === 'training' ? false : charAwakens(p2Char, l);
    // v16: an awakened card shows the awakened name / title, exactly like the
    // entry portrait and the in-battle HUD. These are derived copies, so the
    // stored character keeps its base identity and numbers.
    const p1Shown = p1Awaken ? D.awakenCharacter(p1Char) : p1Char;
    const p2Shown = p2Awaken ? D.awakenCharacter(p2Char) : p2Char;
    const rosterChars = l.mode === 'survival'
      ? [p1Char]
      : (l.mode === 'training' ? [p1Char] : [p1Char, p2Char]);
    const awakenRoster = [...new Set(rosterChars.filter((c) => charAwakens(c, l, 'p1')).map((c) => D.awakenCharacter(c).name))];
    const awakenModeNote = l.awakenMode === 'auto'
      ? '自动：围猎只有被围猎的一方（玩家）觉醒，其他模式关闭'
      : l.awakenMode === 'on'
        ? (l.mode === 'survival' ? '本场玩家（被围猎的一方）觉醒，猎人保持原样' : '本场所有角色以觉醒状态出战')
        : '本场不使用觉醒状态';

    mount.innerHTML = `
      <div class="battle-page">
        <div class="page-head">
          <div class="page-head-copy">
            <span class="kicker">${U.icon('swords')} 对战 / 准备开打</span>
            <h1 class="page-title">准备开打<span class="count-tag">${M[l.mode].short}</span></h1>
            <p class="page-desc">${aiMode ? '把两个角色放进场地，剩下的交给 AI。你可以只负责看，也可以随时暂停、快进、重开。' : '选择模式、场地和角色，给双方配好饰品，然后开始对战。'}</p>
          </div>
          <div class="page-actions">
            <button class="btn ghost" type="button" data-action="keybinds" ${aiMode ? 'disabled title="斗蛐蛐模式下双方都由 AI 操作"' : ''}>${U.icon('keyboard')}按键设置</button>
            <button class="btn ghost" type="button" data-action="effect-codex">${U.icon('layers')}技能效果表</button>
            <button class="btn outline" type="button" data-action="online">${U.icon('wifi')}联机房间${onlineConnected ? ' · 已连接' : ''}</button>
            <button class="btn primary" type="button" data-action="start-match">${U.icon('play')}${aiMode ? '开始观战' : '开始对战'}</button>
          </div>
        </div>

        <div class="battle-config-layout">
          <div class="battle-main-col">
            <section class="battle-hero">
              <div class="combatant-card p1">
                <div class="cc-tag">${aiMode ? 'AI 01' : '玩家 01'}</div>
                <div class="combatant-portrait"><canvas data-battle-portrait="${p1Char.id}" data-battle-side="p1"></canvas><span class="portrait-form badge dark">${U.esc(D.FORM_MAP[p1Char.form]?.name || '角色')}</span></div>
                <div class="combatant-copy">
                  <h2>${U.esc(p1Shown.name)}${p1Awaken ? '<span class="awaken-tag" title="围猎中被围猎的一方默认进入觉醒状态">觉醒</span>' : ''}</h2>
                  <p>${U.esc(p1Shown.title)}</p>
                  <div class="combatant-tags">${(p1Shown.tags || []).slice(0, 3).map((t) => `<span class="tag">${U.esc(t)}</span>`).join('')}</div>
                  <div class="combatant-relics" title="已佩戴饰品">${(l.p1Relics || []).map((id) => { const r = D.getRelic(p, id); return r ? `<span class="mini-relic" style="--rc:${r.color}" title="${U.esc(r.name)}">${R.relicIconSVG(r, 14) || U.esc(r.glyph)}</span>` : ''; }).join('') || '<span class="micro-note">未佩戴饰品</span>'}</div>
                  <button class="btn sm ghost" type="button" data-pick-side="p1">${U.icon('edit')}选择角色</button>
                </div>
              </div>
              <div class="versus-center">
                <div class="match-mode-kicker">${M[l.mode].short} / ${U.pad(l.duration / 60)} 分钟</div>
                <div class="vs-mark">${isMeleeMode(l) ? '✹' : 'VS'}<span>✦</span></div>
                <div class="versus-stage">${U.esc(arena.name)}</div>
                <div class="versus-rule">${U.esc(M[l.mode].name)} · ${aiMode ? '双方 AI 自动对战' : l.mode === 'survival' ? l.enemyCount + ' 名猎人' : isMeleeMode(l) ? l.meleeCount + ' 人自由混战' : (l.mode === 'local' ? '两名玩家，同屏对战' : '单人挑战')}</div>
                <div class="versus-rule dim">${U.esc(arena.tags?.[0] || '自定义地形')} · ${minionInfo.name}小兵</div>
              </div>
              ${isMeleeMode(l) ? `
                <div class="combatant-card enemy is-melee">
                  <div class="cc-tag">混战名单 / ${l.meleeCount}</div>
                  <div class="enemy-roster melee-roster">
                    ${meleeSeatChars.map(({ char, index, relics }) => {
                      const aw = charAwakens(char, l, index === 0 ? 'p1' : 'enemy');
                      const shown = aw ? D.awakenCharacter(char) : char;
                      return `<div class="enemy-row ${index === 0 ? 'is-me' : ''}">
                      <span class="enemy-seat">${index + 1}</span>
                      <span class="enemy-avatar"><canvas data-melee-portrait="${index}" data-char="${char.id}"></canvas></span>
                      <span class="enemy-copy"><b>${U.esc(shown.name)}${aw ? '<em class="eh-awaken" title="本场已开启觉醒状态">觉醒</em>' : ''}${index === 0 ? '<em class="eh-seat me">你</em>' : ''}</b><small>${U.esc(shown.title)}</small></span>
                      <span class="enemy-relics">${relics.map((id) => { const r = D.getRelic(p, id); return r ? `<i style="background:${r.color}" title="${U.esc(r.name)}"></i>` : ''; }).join('')}</span>
                      <button class="mini-edit" type="button" data-pick-side="m${index}" title="${index === 0 ? '更换你的角色' : '更换这名斗士'}">${U.icon('edit')}</button>
                    </div>`;
                    }).join('')}
                  </div>
                  <div class="enemy-foot"><span>胜利条件</span><b>只剩一个人站着 · 倒下的斗士按淘汰顺序排名</b></div>
                </div>` : l.mode === 'survival' ? `
                <div class="combatant-card enemy">
                  <div class="cc-tag">猎人小队 / ${l.enemyCount}</div>
                  <div class="enemy-roster">
                    ${enemies.map(({ char, index, relics }) => `<div class="enemy-row">
                      <span class="enemy-avatar"><canvas data-enemy-portrait="${index}" data-char="${char.id}"></canvas></span>
                      <span class="enemy-copy"><b>${U.esc(charAwakens(char, l, 'enemy') ? D.awakenCharacter(char).name : char.name)}${charAwakens(char, l, 'enemy') ? '<em class="eh-awaken" title="围猎中只有被围猎的一方会觉醒，猎人保持原样">觉醒</em>' : ''}</b><small>${U.esc(charAwakens(char, l, 'enemy') ? D.awakenCharacter(char).title : char.title)}</small></span>
                      <span class="enemy-relics">${relics.map((id) => { const r = D.getRelic(p, id); return r ? `<i style="background:${r.color}" title="${U.esc(r.name)}"></i>` : ''; }).join('')}</span>
                      <button class="mini-edit" type="button" data-pick-side="e${index}" title="更换">${U.icon('edit')}</button>
                    </div>`).join('')}
                  </div>
                  <div class="enemy-foot"><span>胜利条件</span><b>击败所有猎人，或坚持到计时结束</b></div>
                </div>` : `
                <div class="combatant-card p2">
                  <div class="cc-tag">${aiMode ? 'AI 02' : l.mode === 'training' ? '靶子 / 木桩' : l.mode === 'local' ? '玩家 02' : '对手 / AI'}</div>
                  <div class="combatant-portrait"><canvas data-battle-portrait="${p2Char.id}" data-battle-side="p2"></canvas><span class="portrait-form badge dark">${l.mode === 'training' ? '木桩' : U.esc(D.FORM_MAP[p2Char.form]?.name || '角色')}</span></div>
                  <div class="combatant-copy">
                    <h2>${U.esc(p2Shown.name)}${p2Awaken ? '<span class="awaken-tag" title="本场已开启觉醒状态">觉醒</span>' : ''}</h2>
                    <p>${U.esc(p2Shown.title)}</p>
                    <div class="combatant-tags">${(p2Shown.tags || []).slice(0, 3).map((t) => `<span class="tag">${U.esc(t)}</span>`).join('')}</div>
                    ${l.mode === 'training' ? '<span class="micro-note">它不会移动，也不会死亡。</span>' : `<div class="combatant-relics" title="已佩戴饰品">${(l.p2Relics || []).map((id) => { const r = D.getRelic(p, id); return r ? `<span class="mini-relic" style="--rc:${r.color}" title="${U.esc(r.name)}">${R.relicIconSVG(r, 14) || U.esc(r.glyph)}</span>` : ''; }).join('') || '<span class="micro-note">未佩戴饰品</span>'}</div>
                    <button class="btn sm ghost" type="button" data-pick-side="p2">${U.icon('edit')}选择角色</button>`}
                  </div>
                </div>`}
            </section>

            <section class="card battle-modes-card">
              <div class="card-head">
                <div><h3>规则与胜负</h3><p>规则决定谁能站着离场，谁会被抬出去。</p></div>
                <span class="badge">${U.icon('target')} ${M[l.mode].short}</span>
              </div>
              <div class="battle-modes-body">
                <div class="mode-grid">
                  ${['custom', 'survival', 'training'].map((id) => {
                    const m = M[id];
                    return `<button type="button" class="mode-card ${l.mode === id ? 'is-active' : ''}" data-mode="${id}">
                    <span class="mode-glyph">${m.glyph}</span>
                    <span class="mode-copy"><b>${m.name}</b><small>${m.desc}</small></span>
                    <span class="mode-check">${U.icon('check')}</span>
                  </button>`;
                  }).join('')}
                </div>
                <div class="battle-options">
                  ${l.mode !== 'training' ? `<label class="field" style="grid-column:1/-1"><span>觉醒状态 <span class="field-hint">${l.mode === 'survival' ? '围猎：只有被围猎的一方觉醒' : '围猎只有被围猎的一方觉醒，其他模式默认关闭'}</span></span>
                    <div class="settings-inline" style="gap:12px;height:auto;flex-wrap:wrap;align-items:center">
                      <div class="seg awaken-seg">
                        ${[['auto', '自动'], ['on', '开启'], ['off', '关闭']].map(([id, label]) => `<button type="button" class="${l.awakenMode === id ? 'is-active' : ''}" data-awaken-mode="${id}">${label}</button>`).join('')}
                      </div>
                      <span class="micro-note">${awakenModeNote}</span>
                      <span class="awaken-roster ${awakenRoster.length ? 'on' : ''}">${U.icon('spark')}${awakenRoster.length ? '本场觉醒：' + U.esc(awakenRoster.join(' / ')) : '本场没有角色进入觉醒'}</span>
                    </div>
                  </label>` : ''}
                  ${l.mode === 'survival' ? `<label class="field"><span>猎人数</span><div class="seg">
                    ${[2, 3].map((n) => `<button type="button" class="${l.enemyCount === n ? 'is-active' : ''}" data-enemy-count="${n}">${n} 名猎人</button>`).join('')}
                  </div></label>` : ''}
                  ${isMeleeMode(l) ? `<label class="field"><span>上阵人数</span><div class="seg">
                    ${[2, 3, 4, 5].map((n) => `<button type="button" class="${l.meleeCount === n ? 'is-active' : ''}" data-melee-count="${n}">${n} 人</button>`).join('')}
                  </div></label>
                  <div class="field"><span>混战规则</span><div class="rule-mini">${l.meleeCount} 名角色同时上场，所有人互为敌人（包括 AI 之间）。只剩一个人站着时回合结束；计时结束时生命比例最高的那名角色获胜。你只用第 1 号位的角色。</div></div>` : ''}
                  ${l.mode !== 'training' ? `<label class="field"><span>对战计时</span>
                    <select class="select" data-lobby-field="duration">
                      ${[60, 90, 120, 180, 300].map((s) => `<option value="${s}" ${Number(l.duration) === s ? 'selected' : ''}>${s / 60} 分钟 · ${s} 秒</option>`).join('')}
                    </select>
                  </label>` : `<div class="field"><span>测试规则</span><div class="rule-mini">不限时，也不会死亡——只统计你对木桩造成的伤害。</div></div>`}
                  ${aiMode ? `<label class="field"><span>AI 1 难度</span>
                    <select class="select" data-lobby-field="ai1Difficulty">
                      ${D.DIFFICULTIES.map((d) => `<option value="${d.id}" ${l.ai1Difficulty === d.id ? 'selected' : ''}>${d.name} · ${d.desc}</option>`).join('')}
                    </select>
                  </label>
                  <label class="field"><span>AI 2 难度</span>
                    <select class="select" data-lobby-field="ai2Difficulty">
                      ${D.DIFFICULTIES.map((d) => `<option value="${d.id}" ${l.ai2Difficulty === d.id ? 'selected' : ''}>${d.name} · ${d.desc}</option>`).join('')}
                    </select>
                  </label>` : l.mode !== 'local' && l.mode !== 'training' ? `<label class="field"><span>AI 难度</span>
                    <select class="select" data-lobby-field="difficulty">
                      ${D.DIFFICULTIES.map((d) => `<option value="${d.id}" ${l.difficulty === d.id ? 'selected' : ''}>${d.name} · ${d.desc}</option>`).join('')}
                    </select>
                  </label>` : l.mode === 'training' ? `<div class="field"><span>木桩</span><div class="input-group"><input class="input" value="不会移动 / 不会还手 / 不会死亡" disabled><span class="unit">木桩</span></div></div>` : `<div class="field"><span>本地操作</span><button class="btn outline sm" type="button" data-action="keybinds" style="height:36px">${U.icon('keyboard')}设置两套按键</button></div>`}
                  ${l.mode !== 'training' ? `<label class="field"><span>小兵强度</span>
                    <select class="select" data-lobby-field="minionLevel">
                      ${D.MINION_LEVELS.map((m) => `<option value="${m.id}" ${l.minionLevel === m.id ? 'selected' : ''}>${m.name} · ${m.label}</option>`).join('')}
                    </select>
                  </label>` : ''}
                  <label class="field" style="grid-column:1/-1"><span>战斗节奏</span><div class="settings-inline" style="gap:14px;height:auto;flex-wrap:wrap">
                    <label class="switch sm" title="整场对战的时间流速变成 75%"><input type="checkbox" data-lobby-field="slowMode" ${l.slowMode ? 'checked' : ''}><span class="track"></span>慢速模式 · 75%</label>
                    <label class="switch sm" title="技能、瞬闪和被动触发时的 1 秒慢镜头"><input type="checkbox" data-lobby-field="slowmo" ${l.slowmo ? 'checked' : ''}><span class="track"></span>慢镜头特写</label>
                    ${l.mode !== 'local' && l.mode !== 'training' ? `<label class="switch sm" title="让 AI 的动作也能触发慢镜头（默认关闭，避免整场都在慢动作）"><input type="checkbox" data-lobby-field="aiSlowmo" ${l.aiSlowmo ? 'checked' : ''}><span class="track"></span>AI 慢镜头</label>` : ''}
                    <span class="micro-note">${l.slowMode ? '本场时间流速 75%' : '本场时间流速 100%'}${l.slowmo ? ' · 玩家触发时降到 40% 持续 1 秒' : ' · 慢镜头关闭'}${l.aiSlowmo ? ' · AI 也会触发' : ''}</span>
                  </div></label>
                  ${aiMode ? `<label class="field" style="grid-column:1/-1"><span>观战</span><div class="settings-inline" style="gap:14px;height:auto;flex-wrap:wrap">
                    <label class="switch sm" title="每局结束后 5 秒自动开始下一局"><input type="checkbox" data-lobby-field="aiAutoNext" ${l.aiAutoNext ? 'checked' : ''}><span class="track"></span>自动连斗</label>
                    <span class="micro-note">进场后：T 时间 ×2 · R 重开 · 空格 / Esc 暂停 · 双方全程自动战斗</span>
                  </div></label>` : ''}
                  ${l.mode === 'survival' ? `<div class="field"><span>规则</span><div class="rule-mini">围猎模式会持续生成小兵；击败所有对手，或撑到倒计时结束即可获胜。</div></div>` : l.mode === 'training' ? '' : `<label class="field"><span>额外规则</span><div class="settings-inline"><label class="switch sm"><input type="checkbox" data-lobby-field="minionAssist" ${l.minionAssist ? 'checked' : ''}><span class="track"></span>小兵干扰</label>${aiMode ? '<span class="micro-note">斗蛐蛐里的小兵两边都打</span>' : ''}</div></label>`}
                </div>
                <div class="arena-choice-head">
                  <div><span class="eyebrow">场地 / 场景选择</span><p>地面效果立即生效：冰面、弹簧、跳板、尖刺、单向平台和可破坏地形。</p></div>
                  <button class="text-link" type="button" data-go-arena>编辑场地 ${U.icon('arrow-right')}</button>
                </div>
                <div class="arena-choice-grid">
                  ${project().arenas.map((ar) => `<button type="button" class="arena-choice ${ar.id === l.arenaId ? 'is-active' : ''}" data-arena-choice="${ar.id}">
                    <span class="arena-choice-canvas"><canvas data-arena-thumb="${ar.id}"></canvas><span class="ac-check">${U.icon('check')}</span></span>
                    <span class="arena-choice-copy"><b>${U.esc(ar.name)}</b><small>${U.esc(ar.subtitle || '未命名区域')}</small><span class="ac-meta">${ar.width}×${ar.height} · ${U.esc(D.BG_MAP[ar.background]?.name || '')}</span></span>
                  </button>`).join('')}
                </div>
              </div>
            </section>

            <section class="card loadout-card">
              <div class="card-head">
                <div><h3>饰品</h3><p>最多佩戴三件。它们会在整场对战中持续生效，或在关键时刻触发。</p></div>
                <div class="loadout-head-actions">
                  ${!['survival', 'training', 'melee'].includes(l.mode) ? `<div class="seg loadout-tabs">
                    <button type="button" class="${state.loadoutTarget === 'p1' ? 'is-active' : ''}" data-loadout-target="p1">${sideLabel(l, 'p1')}</button>
                    <button type="button" class="${state.loadoutTarget === 'p2' ? 'is-active' : ''}" data-loadout-target="p2">${sideLabel(l, 'p2')}</button>
                  </div>` : `<span class="badge">${l.mode === 'training' ? '仅玩家 1' : l.mode === 'melee' ? '你手动佩戴 · 其余斗士自动' : '猎人自动佩戴'}</span>`}
                  <button class="btn sm ghost" type="button" data-action="random-loadout">${U.icon('refresh')}随机</button>
                </div>
              </div>
              <div class="loadout-body">
                <div class="loadout-slots">
                  <div class="loadout-target-line"><span class="mini-label">佩戴于</span><b>${U.esc(targetChar.name)}</b><span class="muted">${targetRelics.length}/3</span></div>
                  ${[0, 1, 2].map((i) => {
                    const r = D.getRelic(p, targetRelics[i]);
                    return `<div class="loadout-slot ${r ? 'filled' : ''}" style="${r ? `--rc:${r.color}` : ''}">
                      <span class="ls-index">0${i + 1}</span>
                      ${r ? `<span class="ls-glyph">${R.relicIconSVG(r, 18) || U.esc(r.glyph || '✦')}</span><span class="ls-copy"><b>${U.esc(r.name)}</b><small>${U.esc(D.trigger(r.trigger).name)} · ${U.esc(D.relicEffectText(r))}</small></span><button type="button" class="ls-remove" data-toggle-relic="${r.id}" title="卸下">×</button>` : `<span class="ls-empty">${U.icon('plus')}<span>从下方选择饰品</span></span>`}
                    </div>`;
                  }).join('')}
                  <div class="loadout-note">${U.icon('spark')}饰品的被动会和角色被动一起生效，但不会替换技能。饰品光点会跟随角色出现在场地中。新通用饰品谁都能戴；旧通用饰品仍然封存，专属饰品只给对应角色。</div>
                </div>
                <div class="relic-library">
                  ${(() => {
                    const pool = menuRelicsFor(targetChar.id);
                    const usable = pool.filter((r) => D.relicMenuState(r, targetChar.id) === 'ok').length;
                    return `<div class="relic-library-head"><span class="mini-label">饰品库</span><span>可用 ${usable} 件 · 封存 ${pool.length - usable} 件 · 封存饰品排在末尾</span></div>
                  <div class="loadout-relic-grid">
                    ${pool.map((r) => {
                      const status = D.relicMenuState(r, targetChar.id);
                      const ok = status === 'ok';
                      const on = targetRelics.includes(r.id);
                      const rr = D.RARITY_MAP[r.rarity] || D.RARITY_MAP.common;
                      return `<button type="button" class="loadout-relic ${on ? 'is-equipped' : ''} ${ok ? '' : 'is-locked'}" data-toggle-relic="${r.id}" ${ok ? '' : 'disabled'} title="${U.esc(D.relicEffectText(r))}" style="--rc:${r.color};--rg:${rr.color}">
                        <span class="lr-glyph">${R.relicIconSVG(r, 18) || U.esc(r.glyph || '✦')}</span>
                        <span class="lr-copy"><b>${U.esc(r.name)}${ok ? '' : '<span class="lr-sealed">已封存</span>'}</b><small>${U.esc(D.relicEffectText(r))}</small><em>${rr.name} · ${ok ? '可装备' : '封存中'}</em></span>
                        <span class="lr-mark">${U.icon(ok ? 'check' : 'lock')}</span>
                      </button>`;
                    }).join('')}
                  </div>`;
                  })()}
                </div>
              </div>
            </section>
          </div>

          <aside class="battle-side-col">
            <section class="card match-summary">
              <div class="summary-head">
                <span class="eyebrow">出战确认</span>
                <h3>最后检查</h3>
                <p>进场前还可以继续调整。</p>
              </div>
              <div class="summary-list">
                <div class="summary-row"><span>模式</span><b>${M[l.mode].name}</b></div>
                <div class="summary-row"><span>场地</span><b>${U.esc(arena.name)}</b></div>
                <div class="summary-row"><span>${sideLabel(l, 'p1')}</span><b>${U.esc(p1Char.name)} · ${l.p1Relics.length}/3 件饰品</b></div>
                ${isMeleeMode(l) ? `<div class="summary-row"><span>混战名单</span><b>${meleeSeatChars.map((e, i) => (i === 0 ? '你·' : '') + U.esc(e.char.name)).join(' / ')}</b></div>` : l.mode === 'survival' ? `<div class="summary-row"><span>猎人</span><b>${enemies.map((e) => U.esc(e.char.name)).join(' / ')}</b></div>` : l.mode === 'training' ? `<div class="summary-row"><span>目标</span><b>木桩 · 不会还手</b></div>` : `<div class="summary-row"><span>${sideLabel(l, 'p2')}</span><b>${U.esc(p2Shown.name)} · ${l.p2Relics.length}/3 件饰品</b></div>`}
                <div class="summary-row"><span>计时</span><b>${l.mode === 'training' ? '不限时' : l.duration + ' 秒'}</b></div>
                <div class="summary-row"><span>时间流速</span><b>${l.slowMode ? '慢速 · 75%' : '常规 · 100%'}${l.slowmo ? ' · 慢镜头' : ' · 无慢镜头'}${l.aiSlowmo ? ' · AI' : ''}</b></div>
                <div class="summary-row"><span>觉醒</span><b>${l.mode === 'training' ? '不使用' : (awakenOn ? '开启 · ' + (awakenRoster.length || 0) + ' 名角色' : '关闭')}</b></div>
                <div class="summary-row"><span>小兵</span><b>${resolvedMinions === 'none' ? '无' : D.MINION_MAP[resolvedMinions].name + ' · ' + D.MINION_MAP[resolvedMinions].interval + ' 秒'}</b></div>
                <div class="summary-row"><span>难度</span><b>${aiMode ? `AI 1 ${D.DIFF_MAP[l.ai1Difficulty].name} / AI 2 ${D.DIFF_MAP[l.ai2Difficulty].name}` : l.mode === 'local' ? '本地 1v1' : l.mode === 'training' ? '木桩' : diffInfo.name}</b></div>
                ${aiMode ? `<div class="summary-row"><span>观战</span><b>${l.aiAutoNext ? '自动连斗 · 开' : '打完手动开下一局'}</b></div>` : ''}
              </div>
              <div class="summary-win">
                ${U.icon('target')}
                <p><b>胜负条件</b><br>${aiMode ? '两边 AI 自动打到分出胜负；时间结束时按剩余生命百分比判定。' : isMeleeMode(l) ? '只剩一个人站着时回合结束；计时结束时生命比例最高者获胜。' : l.mode === 'survival' ? '击败所有猎人，或坚持到计时结束。' : l.mode === 'local' ? '击败玩家 2，或在时间结束时保持更高的生命百分比。' : l.mode === 'training' ? '不判胜负，只看数据。' : '击败对手，或在时间结束时保持更高的生命百分比。'}</p>
              </div>
              <button class="btn primary lg wide" type="button" data-action="start-match">${U.icon('play')}${aiMode ? '开始观战' : '开始对战'}</button>
              <div class="summary-foot">${U.icon('keyboard')}${aiMode ? 'T 加速 · R 重开 · 空格 暂停' : 'Esc / P 暂停 · F 帧率'}</div>
            </section>

            <section class="card controls-summary">
              ${aiMode ? `<div class="card-head" style="padding:14px 15px 0"><div><h3>观战操作</h3><p>双方都由 AI 操作，你只需要一台舒服的椅子。</p></div></div>
              <div class="controls-body"><div class="spectator-help">
                <span><b>T</b> 时间 ×2 快进</span>
                <span><b>R</b> 重新开始这一局</span>
                <span><b>空格 / Esc</b> 暂停与继续</span>
                <span><b>M</b> 静音 · <b>F</b> 帧率</span>
                <p>可以在上方给两边设不同难度：难度只影响 AI 的反应、走位和技能选择，不改伤害。</p>
              </div></div>` : `<div class="card-head" style="padding:14px 15px 0"><div><h3>操作</h3><p>每名玩家有独立的按键设置</p></div><button class="icon-btn sm" type="button" data-action="keybinds" title="设置操作">${U.icon('settings')}</button></div>
              <div class="controls-body">
                ${['p1', ...(l.mode === 'local' ? ['p2'] : [])].map((player) => `
                  <div class="control-player">
                    <span class="control-player-label">${player === 'p1' ? '玩家 1' : '玩家 2'}</span>
                    <div class="control-keys">
                      ${[{ id: 'left', label: '左' }, { id: 'right', label: '右' }, { id: 'jump', label: '跳跃' }, { id: 'down', label: '下闪' }, { id: 'normal', label: '攻击' }, { id: 'skill1', label: '技能 1' }, { id: 'skill2', label: '技能 2' }, { id: 'ultimate', label: '大招' }, { id: 'dashLeft', label: '左瞬移' }, { id: 'dashRight', label: '右瞬移' }].map((a) => `<span class="key-line"><em>${a.label}</em><b>${U.keyLabel(project().controls[player][a.id])}</b></span>`).join('')}
                    </div>
                  </div>`).join('')}
              </div>`}
            </section>

            <section class="card online-summary">
              <div class="online-head"><span class="online-pulse ${onlineConnected ? 'on' : ''}"></span><span>${onlineConnected ? '已连接房间' : '联机房间'}</span><span class="badge ${onlineConnected ? 'lime' : ''}">${onlineConnected ? '在线' : '测试'}</span></div>
              <p>用房间码和其他玩家实时对战。对战通过 WebRTC 点对点同步；建议双方使用相同版本的浏览器。</p>
              <button class="btn outline wide sm" type="button" data-action="online">${U.icon('wifi')}${onlineConnected ? '查看房间' : '创建 / 加入房间'}</button>
              <div class="online-note">${onlineConnected ? '房主可以开始 1v1 联机对战。' : '需要启动自带服务器：start-game.bat（Node）或 start-python-server.bat（server.py）。'}</div>
            </section>
          </aside>
        </div>
      </div>`;

    bindOnce();
    requestAnimationFrame(paintCanvases);
  }

  // v20: the slot-based setup screen. It is intentionally one board instead
  // of separate duel / local / AI / free-for-all cards: the seat list is the
  // match. Empty seats are skipped, the first two human seats get P1 / P2, and
  // every seat carries its own awakening and AI switches.
  function renderCustom(p, l) {
    const mount = root();
    if (!mount) return;
    const arena = D.getArena(p, l.arenaId);
    const filled = filledSlotIndexes(l);
    const humanIdx = humanSlotIndexes(l);
    const allAi = filled.length > 0 && humanIdx.length === 0;
    const minionInfo = D.MINION_MAP[l.minionLevel] || D.MINION_MAP.none;
    const resolvedMinions = l.minionAssist && l.minionLevel !== 'none' ? l.minionLevel : 'none';
    const onlineState = SF.Online && SF.Online.getState ? SF.Online.getState() : null;
    const onlineConnected = onlineState && onlineState.connected;

    // Group the filled seats for the summary / team legend. Team 0 is "alone",
    // so every solo seat is its own row.
    const teamRows = [];
    l.slots.forEach((s, i) => {
      if (!s.charId) return;
      const key = s.team > 0 ? 'team' + s.team : 'solo' + i;
      const name = teamName(s.team);
      const row = teamRows.find((r) => r.key === key);
      if (row) row.names.push(slotChar(l, i).name);
      else teamRows.push({ key, team: s.team, name, names: [slotChar(l, i).name] });
    });

    const loadoutSlot = humanIdx.includes(Number(state.loadoutSlot)) ? Number(state.loadoutSlot) : (humanIdx[0] != null ? humanIdx[0] : -1);
    const targetChar = loadoutSlot >= 0 ? slotChar(l, loadoutSlot) : null;
    const targetRelics = loadoutSlot >= 0 ? slotOf(l, loadoutSlot).relicIds : [];
    const targetPool = targetChar ? menuRelicsFor(targetChar.id) : [];

    const slotCard = (s, i) => {
      const char = s.charId ? slotChar(l, i) : null;
      const aw = char && s.awaken && D.characterHasAwaken(char);
      const shown = aw ? D.awakenCharacter(char) : char;
      const order = humanIdx.indexOf(i);
      const badge = !char ? '空位' : s.ai ? 'AI' : order === 0 ? 'P1 · 玩家' : 'P2 · 玩家';
      const canAwaken = !!(char && D.characterHasAwaken(char));
      return `<article class="battle-slot ${char ? 'is-filled' : 'is-empty'} ${s.ai ? 'is-ai' : 'is-human'}" style="--sc:${char ? char.color : '#3b4652'};--tc:${teamColor(s.team)}">
        <div class="bs-head">
          <span class="bs-no">0${i + 1}</span>
          <span class="bs-badge">${badge}</span>
          ${char ? `<button class="bs-clear" type="button" data-slot-clear="${i}" title="清空这个对战位">×</button>` : ''}
        </div>
        <button class="bs-art" type="button" data-slot-pick="${i}" title="${char ? '更换角色' : '选择角色'}">
          ${char ? `<canvas data-slot-portrait="${i}" data-char="${char.id}"></canvas><span class="bs-form">${U.esc(D.FORM_MAP[char.form]?.name || '角色')}</span>` : `<span class="bs-empty">${U.icon('plus')}<em>选择角色</em></span>`}
        </button>
        <div class="bs-copy"><b>${U.esc(shown ? shown.name : '空位')}</b><small>${U.esc(shown ? shown.title : '这个位置不参战')}</small></div>
        <div class="bs-team" role="group" aria-label="分组">
          ${D.CUSTOM_TEAMS.map((t) => `<button type="button" class="bs-team-btn ${s.team === t.id ? 'is-on' : ''}" data-slot-team="${i}" data-team="${t.id}" ${char ? '' : 'disabled'} style="--tc:${t.color}">${t.short}</button>`).join('')}
        </div>
        <div class="bs-toggles">
          <button type="button" class="bs-toggle ${s.awaken ? 'is-on' : ''}" data-slot-awaken="${i}" ${canAwaken ? '' : 'disabled'} title="${canAwaken ? '本场是否以觉醒形态出战' : '这个角色没有可用的觉醒改动'}">${U.icon('spark')}觉醒</button>
          <button type="button" class="bs-toggle ${s.ai ? 'is-on' : ''}" data-slot-ai="${i}" ${char ? '' : 'disabled'} title="关闭后由键盘控制（最多两个玩家位）">${s.ai ? 'AI 控制' : '玩家控制'}</button>
        </div>
        ${char ? `<span class="bs-note">${s.ai ? 'AI 自动佩戴饰品' : '可在下方手动佩戴饰品'}</span>` : '<span class="bs-note">空位不进入场地</span>'}
      </article>`;
    };

    mount.innerHTML = `
      <div class="battle-page custom-battle-page">
        <div class="page-head">
          <div class="page-head-copy">
            <span class="kicker">${U.icon('swords')} 对战 / 对战位</span>
            <h1 class="page-title">准备开打<span class="count-tag">对战位</span></h1>
            <p class="page-desc">六个对战位，可以空着。每个位置单独选角色、开关觉醒、决定 AI 还是玩家，再给他们分组；同一队的人互为队友。</p>
          </div>
          <div class="page-actions">
            <button class="btn ghost" type="button" data-action="keybinds" ${allAi ? 'disabled title="全部由 AI 控制，不需要按键"' : ''}>${U.icon('keyboard')}按键设置</button>
            <button class="btn ghost" type="button" data-action="effect-codex">${U.icon('layers')}技能效果表</button>
            <button class="btn outline" type="button" data-action="online">${U.icon('wifi')}联机房间${onlineConnected ? ' · 已连接' : ''}</button>
            <button class="btn primary" type="button" data-action="start-match">${U.icon('play')}${allAi ? '开始观战' : '开始对战'}</button>
          </div>
        </div>

        <div class="battle-config-layout">
          <div class="battle-main-col">
            <section class="card custom-board-card">
              <div class="card-head">
                <div><h3>对战位</h3><p>已上阵 <b>${filled.length}</b> / ${SLOT_COUNT} 个位置。空位不参战，随时可以补上。</p></div>
                <span class="badge">${U.icon('target')}${filled.length} 人 · ${humanIdx.length} 名玩家 · ${filled.length - humanIdx.length} 名 AI</span>
              </div>
              <div class="slot-grid">
                ${l.slots.map(slotCard).join('')}
              </div>
              <div class="slot-legend">
                <span><i class="legend-dot" style="--tc:${teamColor(0)}"></i>单人：各自为战</span>
                <span><i class="legend-dot" style="--tc:${teamColor(1)}"></i>队 1</span>
                <span><i class="legend-dot" style="--tc:${teamColor(2)}"></i>队 2</span>
                <span><i class="legend-dot" style="--tc:${teamColor(3)}"></i>队 3</span>
                <em>同队不互相伤害；最后一队获胜。计时结束时按队伍总生命比例判定。</em>
              </div>
            </section>

            <section class="card battle-modes-card">
              <div class="card-head">
                <div><h3>规则与场地</h3><p>对战位负责人数和分组，这里负责计时、节奏和场地。</p></div>
                <span class="badge">${U.icon('target')} 对战位</span>
              </div>
              <div class="battle-modes-body">
                <div class="mode-grid">
                  ${['custom', 'survival', 'training'].map((id) => {
                    const m = M[id];
                    return `<button type="button" class="mode-card ${l.mode === id ? 'is-active' : ''}" data-mode="${id}">
                      <span class="mode-glyph">${m.glyph}</span>
                      <span class="mode-copy"><b>${m.name}</b><small>${m.desc}</small></span>
                      <span class="mode-check">${U.icon('check')}</span>
                    </button>`;
                  }).join('')}
                </div>
                <div class="battle-options">
                  <label class="field"><span>对战计时</span>
                    <select class="select" data-lobby-field="duration">
                      ${[60, 90, 120, 180, 300].map((s) => `<option value="${s}" ${Number(l.duration) === s ? 'selected' : ''}>${s / 60} 分钟 · ${s} 秒</option>`).join('')}
                    </select>
                  </label>
                  <label class="field"><span>AI 难度</span>
                    <select class="select" data-lobby-field="difficulty">
                      ${D.DIFFICULTIES.map((d) => `<option value="${d.id}" ${l.difficulty === d.id ? 'selected' : ''}>${d.name} · ${d.desc}</option>`).join('')}
                    </select>
                  </label>
                  <label class="field"><span>小兵强度</span>
                    <select class="select" data-lobby-field="minionLevel">
                      ${D.MINION_LEVELS.map((m) => `<option value="${m.id}" ${l.minionLevel === m.id ? 'selected' : ''}>${m.name} · ${m.label}</option>`).join('')}
                    </select>
                  </label>
                  <div class="field"><span>额外规则</span><div class="settings-inline">
                    <label class="switch sm"><input type="checkbox" data-lobby-field="minionAssist" ${l.minionAssist ? 'checked' : ''}><span class="track"></span>小兵干扰</label>
                  </div></div>
                  <label class="field" style="grid-column:1/-1"><span>战斗节奏</span><div class="settings-inline" style="gap:14px;height:auto;flex-wrap:wrap">
                    <label class="switch sm"><input type="checkbox" data-lobby-field="slowMode" ${l.slowMode ? 'checked' : ''}><span class="track"></span>慢速模式 · 75%</label>
                    <label class="switch sm"><input type="checkbox" data-lobby-field="slowmo" ${l.slowmo ? 'checked' : ''}><span class="track"></span>慢镜头特写</label>
                    <label class="switch sm"><input type="checkbox" data-lobby-field="aiSlowmo" ${l.aiSlowmo ? 'checked' : ''}><span class="track"></span>AI 慢镜头</label>
                    ${allAi ? `<label class="switch sm"><input type="checkbox" data-lobby-field="aiAutoNext" ${l.aiAutoNext ? 'checked' : ''}><span class="track"></span>自动连斗</label>` : ''}
                    <span class="micro-note">${l.slowMode ? '时间流速 75%' : '时间流速 100%'}${allAi ? ' · 观战：T 加速 / R 重开 / 空格暂停' : ''}</span>
                  </div></label>
                  <div class="field" style="grid-column:1/-1"><span>觉醒</span><div class="rule-mini">觉醒由每个对战位单独开关；全部关闭时就是一场普通对战。角色没有觉醒改动时，这一位不能开启觉醒。</div></div>
                </div>
                <div class="arena-choice-head">
                  <div><span class="eyebrow">场地 / 场景选择</span><p>地面效果立即生效：冰面、弹簧、跳板、尖刺、单向平台和可破坏地形。</p></div>
                  <button class="text-link" type="button" data-go-arena>编辑场地 ${U.icon('arrow-right')}</button>
                </div>
                <div class="arena-choice-grid">
                  ${p.arenas.map((ar) => `<button type="button" class="arena-choice ${ar.id === l.arenaId ? 'is-active' : ''}" data-arena-choice="${ar.id}">
                    <span class="arena-choice-canvas"><canvas data-arena-thumb="${ar.id}"></canvas><span class="ac-check">${U.icon('check')}</span></span>
                    <span class="arena-choice-copy"><b>${U.esc(ar.name)}</b><small>${U.esc(ar.subtitle || '未命名区域')}</small><span class="ac-meta">${ar.width}×${ar.height} · ${U.esc(D.BG_MAP[ar.background]?.name || '')}</span></span>
                  </button>`).join('')}
                </div>
              </div>
            </section>

            <section class="card loadout-card">
              <div class="card-head">
                <div><h3>饰品</h3><p>每个玩家位最多三件；AI 位会自动佩戴。饰品在整场对战中持续生效。</p></div>
                <div class="loadout-head-actions">
                  ${humanIdx.length ? `<div class="seg loadout-tabs">
                    ${humanIdx.map((i) => {
                      const ch = slotChar(l, i);
                      return `<button type="button" class="${Number(loadoutSlot) === i ? 'is-active' : ''}" data-loadout-slot="${i}">${U.esc(ch.name)}</button>`;
                    }).join('')}
                  </div>` : `<span class="badge">全部 AI · 自动佩戴</span>`}
                  <button class="btn sm ghost" type="button" data-action="random-loadout" ${targetChar ? '' : 'disabled'}>${U.icon('refresh')}随机</button>
                </div>
              </div>
              <div class="loadout-body">
                ${targetChar ? `<div class="loadout-slots">
                  <div class="loadout-target-line"><span class="mini-label">佩戴于</span><b>${U.esc(targetChar.name)}</b><span class="muted">${targetRelics.length}/3 · ${U.esc(teamName(slotOf(l, loadoutSlot).team))}</span></div>
                  ${[0, 1, 2].map((i) => {
                    const r = D.getRelic(p, targetRelics[i]);
                    return `<div class="loadout-slot ${r ? 'filled' : ''}" style="${r ? `--rc:${r.color}` : ''}">
                      <span class="ls-index">0${i + 1}</span>
                      ${r ? `<span class="ls-glyph">${R.relicIconSVG(r, 18) || U.esc(r.glyph || '✦')}</span><span class="ls-copy"><b>${U.esc(r.name)}</b><small>${U.esc(D.trigger(r.trigger).name)} · ${U.esc(D.relicEffectText(r))}</small></span><button type="button" class="ls-remove" data-toggle-relic="${r.id}" title="卸下">×</button>` : `<span class="ls-empty">${U.icon('plus')}<span>从下方选择饰品</span></span>`}
                    </div>`;
                  }).join('')}
                  <div class="loadout-note">${U.icon('spark')}AI 位不显示在这里，它们会在进场时自动佩戴三件可用饰品。</div>
                </div>
                <div class="relic-library">
                  <div class="relic-library-head"><span class="mini-label">饰品库</span><span>可用 ${targetPool.filter((r) => D.relicMenuState(r, targetChar.id) === 'ok').length} 件 · 封存 ${targetPool.filter((r) => D.relicMenuState(r, targetChar.id) !== 'ok').length} 件</span></div>
                  <div class="loadout-relic-grid">
                    ${targetPool.map((r) => {
                      const state = D.relicMenuState(r, targetChar.id);
                      const ok = state === 'ok';
                      const on = targetRelics.includes(r.id);
                      const rr = D.RARITY_MAP[r.rarity] || D.RARITY_MAP.common;
                      return `<button type="button" class="loadout-relic ${on ? 'is-equipped' : ''} ${ok ? '' : 'is-locked'}" data-toggle-relic="${r.id}" ${ok ? '' : 'disabled'} title="${U.esc(D.relicEffectText(r))}" style="--rc:${r.color};--rg:${rr.color}">
                        <span class="lr-glyph">${R.relicIconSVG(r, 18) || U.esc(r.glyph || '✦')}</span>
                        <span class="lr-copy"><b>${U.esc(r.name)}${ok ? '' : '<span class="lr-sealed">已封存</span>'}</b><small>${U.esc(D.relicEffectText(r))}</small><em>${rr.name} · ${ok ? '可装备' : '封存中'}</em></span>
                        <span class="lr-mark">${U.icon(ok ? 'check' : 'lock')}</span>
                      </button>`;
                    }).join('')}
                  </div>
                </div>` : `<div class="empty" style="grid-column:1/-1"><span class="em-icon">${U.icon('spark')}</span><strong>${filled.length ? '全部由 AI 控制' : '还没有上阵角色'}</strong><p>${filled.length ? '这一场是观战。AI 会自动佩戴饰品，你可以直接开始。' : '先点一个空位选择角色；至少两个不同分组才能开打。'}</p></div>`}
              </div>
            </section>
          </div>

          <aside class="battle-side-col">
            <section class="card match-summary">
              <div class="summary-head"><span class="eyebrow">出战确认</span><h3>最后检查</h3><p>空位不会进场；同队不互相伤害。</p></div>
              <div class="summary-list">
                <div class="summary-row"><span>模式</span><b>对战位</b></div>
                <div class="summary-row"><span>场地</span><b>${U.esc(arena.name)}</b></div>
                <div class="summary-row"><span>上阵</span><b>${filled.length} / ${SLOT_COUNT} 人 · ${humanIdx.length} 玩家 / ${filled.length - humanIdx.length} AI</b></div>
                ${teamRows.map((r) => `<div class="summary-row"><span>${U.esc(r.name)}</span><b>${r.names.map((n) => U.esc(n)).join(' / ')}</b></div>`).join('')}
                <div class="summary-row"><span>计时</span><b>${l.duration} 秒</b></div>
                <div class="summary-row"><span>时间流速</span><b>${l.slowMode ? '慢速 · 75%' : '常规 · 100%'}${l.slowmo ? ' · 慢镜头' : ' · 无慢镜头'}${l.aiSlowmo ? ' · AI' : ''}</b></div>
                <div class="summary-row"><span>小兵</span><b>${resolvedMinions === 'none' ? '无' : D.MINION_MAP[resolvedMinions].name + ' · ' + D.MINION_MAP[resolvedMinions].interval + ' 秒'}</b></div>
                <div class="summary-row"><span>难度</span><b>${D.DIFF_MAP[l.difficulty].name}</b></div>
              </div>
              <div class="summary-win">${U.icon('target')}<p><b>胜负条件</b><br>${allAi ? '所有位置都由 AI 操作，最后站着的一队获胜；计时结束时按队伍总生命比例判定。' : '最后一支还有人的队伍获胜；你的队伍全灭时本场立即结束。计时结束时按队伍总生命比例判定。'}</p></div>
              <button class="btn primary lg wide" type="button" data-action="start-match">${U.icon('play')}${allAi ? '开始观战' : '开始对战'}</button>
              <div class="summary-foot">${U.icon('keyboard')}${allAi ? 'T 加速 · R 重开 · 空格 暂停' : 'Esc / P 暂停 · F 帧率'}</div>
            </section>

            <section class="card controls-summary">
              ${allAi ? `<div class="card-head" style="padding:14px 15px 0"><div><h3>观战操作</h3><p>全部位置都是 AI，你只负责看。</p></div></div>
              <div class="controls-body"><div class="spectator-help">
                <span><b>T</b> 时间 ×2 快进</span><span><b>R</b> 重新开始这一局</span><span><b>空格 / Esc</b> 暂停与继续</span><span><b>M</b> 静音 · <b>F</b> 帧率</span>
                <p>每个位置的 AI 使用同一档难度；难度只影响反应、走位和技能选择，不改伤害。</p>
              </div></div>` : `<div class="card-head" style="padding:14px 15px 0"><div><h3>操作</h3><p>第一个玩家位使用 P1 按键，第二个使用 P2。</p></div><button class="icon-btn sm" type="button" data-action="keybinds" title="设置操作">${U.icon('settings')}</button></div>
              <div class="controls-body">
                ${humanIdx.map((i, order) => `<div class="control-player"><span class="control-player-label">${order === 0 ? '玩家 1' : '玩家 2'} · ${U.esc(slotChar(l, i).name)}</span><div class="control-keys">
                  ${[{ id: 'left', label: '左' }, { id: 'right', label: '右' }, { id: 'jump', label: '跳跃' }, { id: 'down', label: '下闪' }, { id: 'normal', label: '攻击' }, { id: 'skill1', label: '技能 1' }, { id: 'skill2', label: '技能 2' }, { id: 'ultimate', label: '大招' }, { id: 'dashLeft', label: '左瞬移' }, { id: 'dashRight', label: '右瞬移' }].map((a) => `<span class="key-line"><em>${a.label}</em><b>${U.keyLabel(project().controls[order === 0 ? 'p1' : 'p2'][a.id])}</b></span>`).join('')}
                </div></div>`).join('')}
              </div>`}
            </section>

            <section class="card online-summary">
              <div class="online-head"><span class="online-pulse ${onlineConnected ? 'on' : ''}"></span><span>${onlineConnected ? '已连接房间' : '联机房间'}</span><span class="badge ${onlineConnected ? 'lime' : ''}">${onlineConnected ? '在线' : '测试'}</span></div>
              <p>联机房间仍然是 1v1：房主和挑战者各用一个玩家位，其他对战位请留空或设为 AI。</p>
              <button class="btn outline wide sm" type="button" data-action="online">${U.icon('wifi')}${onlineConnected ? '查看房间' : '创建 / 加入房间'}</button>
            </section>
          </aside>
        </div>
      </div>`;

    bindOnce();
    requestAnimationFrame(paintCanvases);
  }

  function paintCanvases() {
    const mount = root();
    if (!mount) return;
    const p = project();
    const l = lobby();
    const awakenCopy = (c, side) => (c && charAwakens(c, l, side) && D.characterHasAwaken(c) ? D.awakenCharacter(c) : c);
    const p1 = awakenCopy(safeChar(l.p1CharId), 'p1');
    const p2 = l.mode === 'training' ? D.dummyCharacter() : awakenCopy(safeChar(l.p2CharId), 'p2');
    mount.querySelectorAll('[data-battle-portrait]').forEach((c) => {
      const ch = c.getAttribute('data-battle-side') === 'p2' ? p2 : p1;
      if (ch) R.paintPortrait(c, ch, { label: false, bust: false });
    });
    mount.querySelectorAll('[data-enemy-portrait]').forEach((c) => {
      const ch = safeChar(c.getAttribute('data-char'));
      if (ch) R.paintPortrait(c, ch, { label: false, bust: false });
    });
    // v19: 大混战 lineup portraits (one per seat).
    mount.querySelectorAll('[data-melee-portrait]').forEach((c) => {
      const ch = safeChar(c.getAttribute('data-char'));
      if (ch) R.paintPortrait(c, ch, { label: false, bust: false });
    });
    // v20: one portrait per filled battle seat, already awakened when the
    // seat's own 觉醒 switch is on.
    mount.querySelectorAll('[data-slot-portrait]').forEach((c) => {
      const i = Number(c.getAttribute('data-slot-portrait'));
      const ch = slotChar(l, i);
      if (!ch) return;
      const shown = slotAwakens(l, i) ? D.awakenCharacter(ch) : ch;
      R.paintPortrait(c, shown, { label: false, bust: false });
    });
    mount.querySelectorAll('[data-arena-thumb]').forEach((c) => {
      const ar = p.arenas.find((a) => a.id === c.getAttribute('data-arena-thumb'));
      if (ar) R.paintArenaPreview(c, p, ar);
    });
  }

  function bindOnce() {
    const mount = root();
    if (!mount || mount.dataset.battleBound) return;
    mount.dataset.battleBound = '1';
    mount.addEventListener('click', onRootClick);
    mount.addEventListener('change', onRootChange);
  }

  function onRootClick(e) {
    const slotPick = e.target.closest('[data-slot-pick]');
    if (slotPick) {
      openFighterPicker('s' + slotPick.getAttribute('data-slot-pick'));
      return;
    }
    const slotClear = e.target.closest('[data-slot-clear]');
    if (slotClear) {
      const l = lobby();
      const i = Number(slotClear.getAttribute('data-slot-clear'));
      if (l.slots[i]) {
        l.slots[i] = Object.assign(D.emptyLobbySlot(), { charId: '', ai: true, team: 0, relicIds: [] });
      }
      SF.App.markDirty();
      render();
      U.Audio.play('close');
      return;
    }
    const slotAwaken = e.target.closest('[data-slot-awaken]');
    if (slotAwaken) {
      const l = lobby();
      const i = Number(slotAwaken.getAttribute('data-slot-awaken'));
      const s = l.slots[i];
      const ch = s && s.charId ? safeChar(s.charId) : null;
      if (!s || !ch || !D.characterHasAwaken(ch)) {
        U.toast('这个角色没有可用的觉醒改动。', 'warn');
        return;
      }
      s.awaken = !s.awaken;
      SF.App.markDirty();
      render();
      U.Audio.play('pick');
      return;
    }
    const slotAi = e.target.closest('[data-slot-ai]');
    if (slotAi) {
      const l = lobby();
      const i = Number(slotAi.getAttribute('data-slot-ai'));
      const s = l.slots[i];
      if (!s || !s.charId) return;
      if (s.ai && humanSlotIndexes(l).length >= 2) {
        U.toast('最多只能有两个玩家位：一个用 P1 按键，一个用 P2 按键。', 'warn');
        return;
      }
      s.ai = !s.ai;
      SF.App.markDirty();
      render();
      U.Audio.play('click');
      return;
    }
    const slotTeam = e.target.closest('[data-slot-team]');
    if (slotTeam) {
      const l = lobby();
      const i = Number(slotTeam.getAttribute('data-slot-team'));
      const team = Number(slotTeam.getAttribute('data-team'));
      if (l.slots[i]) l.slots[i].team = [0, 1, 2, 3].includes(team) ? team : 0;
      SF.App.markDirty();
      render();
      U.Audio.play('click');
      return;
    }
    const loadoutSlot = e.target.closest('[data-loadout-slot]');
    if (loadoutSlot) {
      state.loadoutSlot = Number(loadoutSlot.getAttribute('data-loadout-slot'));
      render();
      return;
    }
    const mode = e.target.closest('[data-mode]');
    if (mode) {
      lobby().mode = mode.getAttribute('data-mode');
      if (['survival', 'melee'].includes(lobby().mode) && state.loadoutTarget === 'p2') state.loadoutTarget = 'p1';
      SF.App.markDirty();
      render();
      U.Audio.play('nav');
      return;
    }
    const count = e.target.closest('[data-enemy-count]');
    if (count) {
      lobby().enemyCount = Number(count.getAttribute('data-enemy-count'));
      SF.App.markDirty();
      render();
      return;
    }
    // v19: 大混战 — how many fighters enter (2-5).
    const meleeCount = e.target.closest('[data-melee-count]');
    if (meleeCount) {
      lobby().meleeCount = Number(meleeCount.getAttribute('data-melee-count'));
      SF.App.markDirty();
      render();
      U.Audio.play('click');
      return;
    }
    const awakenMode = e.target.closest('[data-awaken-mode]');
    if (awakenMode) {
      lobby().awakenMode = awakenMode.getAttribute('data-awaken-mode');
      SF.App.markDirty();
      render();
      U.Audio.play('click');
      return;
    }
    const arenaChoice = e.target.closest('[data-arena-choice]');
    if (arenaChoice) {
      lobby().arenaId = arenaChoice.getAttribute('data-arena-choice');
      SF.App.markDirty();
      render();
      return;
    }
    const pick = e.target.closest('[data-pick-side]');
    if (pick) {
      openFighterPicker(pick.getAttribute('data-pick-side'));
      return;
    }
    const target = e.target.closest('[data-loadout-target]');
    if (target) {
      state.loadoutTarget = target.getAttribute('data-loadout-target');
      render();
      return;
    }
    const relic = e.target.closest('[data-toggle-relic]');
    if (relic) {
      toggleRelic(relic.getAttribute('data-toggle-relic'));
      return;
    }
    const goArena = e.target.closest('[data-go-arena]');
    if (goArena) {
      const ar = project().arenas.find((a) => a.id === lobby().arenaId);
      if (ar) project().ui.activeArenaId = ar.id;
      SF.App.go('arena');
      return;
    }
    const action = e.target.closest('[data-action]');
    if (action) {
      const a = action.getAttribute('data-action');
      if (a === 'start-match') startMatch();
      else if (a === 'keybinds') openKeybinds();
      else if (a === 'effect-codex') openEffectCodex();
      else if (a === 'random-loadout') randomizeLoadout();
      else if (a === 'online') {
        if (SF.Online && SF.Online.openLobby) SF.Online.openLobby();
        else U.toast('联机模块尚未加载。', 'warn');
      }
    }
  }

  function onRootChange(e) {
    const field = e.target.closest('[data-lobby-field]');
    if (!field) return;
    const key = field.getAttribute('data-lobby-field');
    const val = field.type === 'checkbox' ? field.checked : (field.type === 'number' ? Number(field.value) : field.value);
    lobby()[key] = val;
    SF.App.markDirty();
    if (key === 'minionAssist' || key === 'minionLevel') render();
    else render();
  }

  function toggleRelic(id) {
    const l = lobby();
    if (isCustomMode(l)) {
      const i = Number(state.loadoutSlot);
      const s = l.slots[i];
      if (!s || !s.charId || s.ai) return;
      const list = Array.isArray(s.relicIds) ? s.relicIds : (s.relicIds = []);
      const idx = list.indexOf(id);
      if (idx >= 0) {
        list.splice(idx, 1);
        U.Audio.play('close');
      } else {
        if (list.length >= 3) { U.toast('最多只能佩戴三件饰品，请先卸下一件。', 'warn'); return; }
        const relic = D.getRelic(project(), id);
        if (relic && relic.ownerId && relic.ownerId !== s.charId) {
          U.toast('这件饰品只有 ' + safeChar(relic.ownerId).name + ' 能佩戴。', 'warn');
          return;
        }
        list.push(id);
        U.Audio.play('pick');
      }
      SF.App.markDirty();
      render();
      return;
    }
    const key = ['survival', 'melee'].includes(l.mode) ? 'p1Relics' : (state.loadoutTarget === 'p1' ? 'p1Relics' : 'p2Relics');
    const list = l[key] || (l[key] = []);
    const idx = list.indexOf(id);
    if (idx >= 0) {
      list.splice(idx, 1);
      U.Audio.play('close');
    } else {
      if (list.length >= 3) { U.toast('最多只能佩戴三件饰品，请先卸下一件。', 'warn'); return; }
      list.push(id);
      U.Audio.play('pick');
    }
    const p = project();
    const charId = key === 'p1Relics' ? l.p1CharId : l.p2CharId;
    const relic = D.getRelic(p, id);
    if (!relic) return;
    if (relic.ownerId && relic.ownerId !== charId) {
      U.toast('这件饰品只有 ' + safeChar(relic.ownerId).name + ' 能佩戴。', 'warn');
      return;
    }
    SF.App.markDirty();
    render();
  }

  function randomizeLoadout() {
    const p = project();
    const l = lobby();
    if (isCustomMode(l)) {
      const i = Number(state.loadoutSlot);
      const s = l.slots[i];
      if (!s || !s.charId || s.ai) return;
      const pool = availableRelics(s.charId);
      const ids = U.shuffle(pool.map((r) => r.id)).slice(0, Math.min(3, pool.length));
      s.relicIds = ids;
      SF.App.markDirty();
      render();
      U.toast('已随机佩戴 ' + ids.length + ' 件饰品。');
      return;
    }
    const key = ['survival', 'melee'].includes(l.mode) ? 'p1Relics' : (state.loadoutTarget === 'p1' ? 'p1Relics' : 'p2Relics');
    const charId = key === 'p1Relics' ? l.p1CharId : l.p2CharId;
    const pool = availableRelics(charId);
    const ids = U.shuffle(pool.map((r) => r.id)).slice(0, Math.min(3, pool.length));
    l[key] = ids;
    SF.App.markDirty();
    render();
    U.toast('已随机佩戴 ' + ids.length + ' 件饰品。');
  }

  function characterCardHTML(c, currentId) {
    const dps = c.normal.enabled ? (c.normal.damage * c.normal.attackSpeed).toFixed(1) : '接触';
    const sealed = !!c.sealed;
    const fullEffect = [
      `${c.normal.enabled ? c.normal.name : '无普通攻击'}：${D.normalEffectText(c)}`,
      `${c.passive.name}：${D.passiveEffectText(c)}`,
      `${c.skills.skill1.name}：${D.skillEffectText(c, 'skill1')}`,
      `${c.skills.skill2.name}：${D.skillEffectText(c, 'skill2')}`,
      `${c.skills.ultimate.name}：${D.skillEffectText(c, 'ultimate')}`
    ].join('\n');
    return `<div class="fighter-pick-card ${c.id === currentId ? 'is-active' : ''} ${sealed ? 'is-sealed' : ''}" data-choose-char="${c.id}" data-pick-name="${U.esc([c.name, c.title, c.handle, ...(c.tags || [])].join(' ').toLowerCase())}" role="button" tabindex="0" aria-disabled="${sealed ? 'true' : 'false'}" title="${U.esc(fullEffect)}">
      <span class="fpc-art"><canvas data-pick-portrait="${c.id}"></canvas><span class="fpc-form">${U.esc(D.FORM_MAP[c.form]?.name || '角色')}</span></span>
      <span class="fpc-copy">
        <b>${U.esc(c.name)}${sealed ? '<span class="fpc-sealed">已封存</span>' : ''}<em>${U.esc(c.handle || '')}</em></b>
        <span>${U.esc(c.title)}</span>
        <span class="fpc-stats"><i>${c.hp} HP</i><i>${dps} DPS</i><i>${c.size}px</i>${c.normal.enabled ? `<i>${U.esc(c.normal.name)}</i>` : '<i>无普攻</i>'}</span>
        <span class="fpc-tags">${(c.tags || []).slice(0, 3).map((t) => `<span>${U.esc(t)}</span>`).join('')}</span>
        <span class="fpc-line"><b>${U.esc(c.passive.name)}</b>${U.esc(D.passiveEffectText(c))}</span>
        <span class="fpc-line"><b>${U.esc(c.skills.skill1.name)}</b>${U.esc(D.skillEffectText(c, 'skill1'))}</span>
      </span>
      <span class="fpc-actions">
        <button type="button" class="fpc-effect-btn" data-show-effects="${c.id}">效果</button>
        <span class="fpc-check">${U.icon(sealed ? 'lock' : 'check')}</span>
      </span>
    </div>`;
  }

  function openFighterPicker(side) {
    const p = project();
    const l = lobby();
    let currentId = l.p1CharId;
    let activeEnemyIndex = -1;
    // v19: 大混战 seats. m0 is the player (mirrors p1CharId); m1-m4 are the
    // other fighters.
    let meleeSeat = -1;
    let slotIndex = -1;
    if (side === 'p2') currentId = l.p2CharId;
    if (side.startsWith('e')) { activeEnemyIndex = Number(side.slice(1)); currentId = l.enemyCharIds[activeEnemyIndex]; }
    if (side.startsWith('m')) { meleeSeat = Number(side.slice(1)); currentId = meleeSeat === 0 ? l.p1CharId : l.meleeCharIds[meleeSeat]; }
    if (side.startsWith('s')) {
      slotIndex = Number(side.slice(1));
      currentId = l.slots[slotIndex] && l.slots[slotIndex].charId;
    }
    const title = slotIndex >= 0
      ? (l.slots[slotIndex] && l.slots[slotIndex].charId ? '更换 ' + (slotIndex + 1) + ' 号对战位的角色' : '为 ' + (slotIndex + 1) + ' 号对战位选择角色')
      : side === 'p1' ? `为 ${sideLabel(l, 'p1')} 选择角色` : side === 'p2' ? `为 ${sideLabel(l, 'p2')} 选择角色` : meleeSeat >= 0 ? (meleeSeat === 0 ? '选择你的角色（1 号位）' : '选择 ' + (meleeSeat + 1) + ' 号位的斗士') : '选择猎人 ' + (activeEnemyIndex + 1);
    const ordered = D.orderCharacters(p.characters);
    const openChars = ordered.filter((c) => !c.sealed);
    const sealedChars = ordered.filter((c) => c.sealed);
    const m = U.openModal({
      title,
      subtitle: '竖向名单：可选角色在前，已封存角色默认排在末尾。点「效果」查看完整技能说明。',
      size: 'xl',
      body: `<div class="picker-toolbar">
          <label class="picker-search">${U.icon('target')}<input type="text" placeholder="搜索角色、称号或标签…" data-pick-search></label>
          <span class="badge">${openChars.length} 可选 · ${sealedChars.length} 封存</span>
        </div>
        <div class="fighter-pick-list" data-pick-list>
          ${openChars.map((c) => characterCardHTML(c, currentId)).join('')}
          ${sealedChars.length ? `<div class="pick-group-head sealed"><span>${U.icon('lock')}已封存 · 仍可编辑，解封后可选</span><em>${sealedChars.length}</em></div>` : ''}
          ${sealedChars.map((c) => characterCardHTML(c, currentId)).join('')}
        </div>
      <div class="picker-footnote">${U.icon('spark')}同一个角色可以在场上出现多次。封存只影响「准备开打」里的可选状态，不会删除角色，也不会清空技能；到「角色 → 基础 → 封存状态」可以随时解封。</div>`,
      onMount(rootEl, close) {
        requestAnimationFrame(() => {
          rootEl.querySelectorAll('[data-pick-portrait]').forEach((canvas) => {
            const ch = p.characters.find((x) => x.id === canvas.getAttribute('data-pick-portrait'));
            if (ch) R.paintPortrait(canvas, ch, { label: false, bust: false });
          });
        });
        const choose = (id) => {
          if (!id) return;
          const picked = p.characters.find((x) => x.id === id);
          if (!picked || picked.sealed) return;
          if (slotIndex >= 0) {
            const slot = l.slots[slotIndex] || (l.slots[slotIndex] = D.emptyLobbySlot());
            const wasEmpty = !slot.charId;
            slot.charId = id;
            if (wasEmpty) {
              slot.relicIds = autoRelicsForChar(id, slotIndex);
              // The first filled seat becomes the human player; later seats
              // default to AI unless the player already has two humans.
              if (!l.slots.some((x) => x.charId && x.ai === false)) slot.ai = false;
              else slot.ai = true;
              const filled = l.slots.filter((x) => x.charId).length;
              slot.team = filled === 1 ? 1 : filled === 2 ? 2 : 0;
            }
          } else if (meleeSeat >= 0) {
            // Seat 1 is the player and follows p1CharId; the other seats are
            // independent slots.
            if (meleeSeat === 0) l.p1CharId = id;
            else l.meleeCharIds[meleeSeat] = id;
          } else if (side === 'p1') l.p1CharId = id;
          else if (side === 'p2') l.p2CharId = id;
          else {
            l.enemyCharIds[activeEnemyIndex] = id;
            // avoid duplicates among the active lineup when possible
            while (new Set(l.enemyCharIds.slice(0, l.enemyCount)).size < l.enemyCount && p.characters.length >= l.enemyCount) {
              for (let i = 0; i < l.enemyCount; i++) {
                if (l.enemyCharIds.slice(0, l.enemyCount).filter((x) => x === l.enemyCharIds[i]).length > 1) {
                  const fallback = p.characters.find((c) => !l.enemyCharIds.slice(0, l.enemyCount).includes(c.id));
                  if (fallback) l.enemyCharIds[i] = fallback.id;
                }
              }
            }
          }
          SF.App.markDirty();
          close();
          render();
          U.Audio.play('pick');
        };
        rootEl.querySelector('[data-pick-list]').addEventListener('click', (e) => {
          const effects = e.target.closest('[data-show-effects]');
          if (effects) {
            const ch = p.characters.find((x) => x.id === effects.getAttribute('data-show-effects'));
            if (ch) {
              openCharacterEffects(ch, {
                onClose() { setTimeout(() => openFighterPicker(side), 80); }
              });
            }
            return;
          }
          const card = e.target.closest('[data-choose-char]');
          if (card) choose(card.getAttribute('data-choose-char'));
        });
        rootEl.querySelector('[data-pick-list]').addEventListener('keydown', (e) => {
          if (e.key !== 'Enter' && e.key !== ' ') return;
          const card = e.target.closest('[data-choose-char]');
          if (card) { e.preventDefault(); choose(card.getAttribute('data-choose-char')); }
        });
        const search = rootEl.querySelector('[data-pick-search]');
        search.addEventListener('input', () => {
          const q = search.value.trim().toLowerCase();
          rootEl.querySelectorAll('[data-pick-name]').forEach((card) => {
            card.hidden = !!q && !(card.getAttribute('data-pick-name') || '').includes(q);
          });
        });
        setTimeout(() => { try { search.focus(); } catch (_) {} }, 80);
      }
    });
    return m;
  }

  function openCharacterEffects(c, opts) {
    const rows = [
      { name: c.normal.enabled ? c.normal.name : '无普通攻击', text: D.normalEffectText(c) },
      { name: c.passive.name, text: D.passiveEffectText(c) },
      { name: c.skills.skill1.name, text: D.skillEffectText(c, 'skill1') },
      { name: c.skills.skill2.name, text: D.skillEffectText(c, 'skill2') },
      { name: c.skills.ultimate.name, text: D.skillEffectText(c, 'ultimate') }
    ];
    return U.openModal({
      title: `${c.name} · 技能效果`,
      subtitle: '这些文字由当前数值和词条自动生成，只描述实际效果，不改动角色简介和技能名。',
      size: 'lg',
      body: `<div class="effect-codex">
        <div class="effect-codex-head"><span class="badge">${U.esc(c.title)}</span><span class="badge">${U.esc(c.handle || '')}</span><span class="badge">${c.hp} HP · ${c.speed} px/s</span></div>
        <div class="effect-lines">
          ${rows.map((r) => `<div class="effect-line"><b>${U.esc(r.name)}</b><p>${U.esc(r.text)}</p></div>`).join('')}
        </div>
        <div class="effect-codex-tags">${(c.tags || []).map((t) => `<span class="badge">${U.esc(t)}</span>`).join('')}</div>
      </div>`,
      onClose: opts && opts.onClose
    });
  }

  function openEffectCodex() {
    const p = project();
    const chars = D.orderCharacters(p.characters);
    const relics = D.orderRelicsForMenu(p.relics, '');
    const charEntry = (c) => {
      const rows = [
        { name: c.normal.enabled ? c.normal.name : '无普通攻击', text: D.normalEffectText(c) },
        { name: c.passive.name, text: D.passiveEffectText(c) },
        { name: c.skills.skill1.name, text: D.skillEffectText(c, 'skill1') },
        { name: c.skills.skill2.name, text: D.skillEffectText(c, 'skill2') },
        { name: c.skills.ultimate.name, text: D.skillEffectText(c, 'ultimate') }
      ];
      const hay = [c.name, c.title, c.handle, ...(rows.map((r) => r.name + ' ' + r.text))].join(' ').toLowerCase();
      return `<details class="codex-entry ${c.sealed ? 'is-sealed' : ''}" data-codex-entry="${U.esc(hay)}">
        <summary><span class="ce-avatar"><canvas data-codex-portrait="${c.id}"></canvas></span><b>${U.esc(c.name)}</b><span>${U.esc(c.title)}</span>${c.sealed ? '<em class="fsc-sealed">封存</em>' : ''}</summary>
        <div class="effect-lines">${rows.map((r) => `<div class="effect-line"><b>${U.esc(r.name)}</b><p>${U.esc(r.text)}</p></div>`).join('')}</div>
      </details>`;
    };
    const relicEntry = (r) => {
      const hay = [r.name, r.desc, D.relicEffectText(r)].join(' ').toLowerCase();
      return `<div class="codex-relic ${r.sealed ? 'is-sealed' : ''}" data-codex-entry="${U.esc(hay)}">
        <span class="cr-icon">${R.relicIconSVG(r, 20) || U.esc(r.glyph || '✦')}</span>
        <span class="cr-copy"><b>${U.esc(r.name)}${r.ownerId ? `<em>${U.esc((p.characters.find((c) => c.id === r.ownerId) || {}).name || '')}专属</em>` : ''}${r.sealed ? '<em class="fsc-sealed">封存</em>' : ''}</b><p>${U.esc(D.relicEffectText(r))}</p></span>
      </div>`;
    };
    return U.openModal({
      title: '技能效果表 / 饰品效果',
      subtitle: '所有文字由当前数值、词条和引擎规则自动生成。只补齐客观效果，不改写角色简介、技能名或饰品名。',
      size: 'xl',
      body: `<div class="codex-toolbar">
          <label class="picker-search">${U.icon('target')}<input type="text" placeholder="搜索角色、技能或饰品…" data-codex-search></label>
          <span class="badge">${chars.filter((c) => !c.sealed).length} 个可选角色 · ${chars.filter((c) => c.sealed).length} 个封存</span>
          <span class="badge">${relics.filter((r) => !r.sealed).length} 件可用饰品 · ${relics.filter((r) => r.sealed).length} 件封存</span>
        </div>
        <div class="codex-layout">
          <section class="codex-col">
            <div class="codex-head">${U.icon('user')}角色技能<span>已封存角色排在末尾</span></div>
            ${chars.map(charEntry).join('')}
          </section>
          <section class="codex-col">
            <div class="codex-head">${U.icon('gem')}饰品效果<span>已封存饰品排在末尾</span></div>
            ${relics.map(relicEntry).join('')}
          </section>
        </div>`,
      onMount(rootEl) {
        requestAnimationFrame(() => {
          rootEl.querySelectorAll('[data-codex-portrait]').forEach((canvas) => {
            const ch = p.characters.find((x) => x.id === canvas.getAttribute('data-codex-portrait'));
            if (ch) R.paintPortrait(canvas, ch, { label: false, bust: false });
          });
        });
        const search = rootEl.querySelector('[data-codex-search]');
        search.addEventListener('input', () => {
          const q = search.value.trim().toLowerCase();
          rootEl.querySelectorAll('[data-codex-entry]').forEach((el) => {
            el.hidden = !!q && !(el.getAttribute('data-codex-entry') || '').includes(q);
          });
        });
      }
    });
  }

  function openKeybinds() {
    const p = project();
    const w = U.openModal({
      title: '按键设置',
      subtitle: '点击任意按键，然后按下新键。同一套按键内不能重复，本地双人的两套按键之间也不能重复。',
      size: 'xl',
      body: `<div class="keybind-layout">
        ${['p1', 'p2'].map((player) => `<section class="keybind-col">
          <div class="keybind-head"><div><span class="eyebrow">${player === 'p1' ? '玩家 1' : '玩家 2'}</span><h4>${player === 'p1' ? '玩家 1' : '玩家 2'}</h4></div><span class="badge ${player === 'p1' ? 'lime' : 'coral'}">${player === 'p1' ? '主玩家操作' : '本地双人'}</span></div>
          <div class="keybind-list">
            ${D.CONTROL_ACTIONS.map((a) => `<div class="keybind-row"><span><em>${a.glyph}</em>${a.name}</span><button type="button" class="keybind-key" data-bind-player="${player}" data-bind-action="${a.id}">${U.keyLabel(p.controls[player][a.id])}</button></div>`).join('')}
          </div>
        </section>`).join('')}
      </div>
      <div class="keybind-note">${U.icon('keyboard')}移动和技能立即响应。可以无限次空中跳跃（受跳跃冷却限制）；下方向是向下瞬移，和左右瞬移共用同一段冷却；向左/向右/向下瞬移都不会改变角色朝向。</div>`,
      footer: `<button class="btn ghost left" type="button" data-reset-keys>恢复默认按键</button><button class="btn primary" type="button" data-modal-close>完成</button>`,
      onMount(rootEl, close) {
        const refreshAll = () => {
          rootEl.querySelectorAll('[data-bind-player]').forEach((btn) => {
            const pl = btn.getAttribute('data-bind-player');
            const action = btn.getAttribute('data-bind-action');
            btn.textContent = U.keyLabel(p.controls[pl][action]);
            btn.classList.toggle('is-custom', p.controls[pl][action] !== D.DEFAULT_CONTROLS[pl][action]);
          });
        };
        rootEl.querySelectorAll('[data-bind-player]').forEach((btn) => btn.addEventListener('click', () => {
          const player = btn.getAttribute('data-bind-player');
          const action = btn.getAttribute('data-bind-action');
          btn.classList.add('is-listening');
          btn.textContent = '按下新键...';
          U.captureKey((code) => {
            btn.classList.remove('is-listening');
            let conflict = null;
            Object.keys(p.controls).forEach((pl) => {
              Object.entries(p.controls[pl]).forEach(([act, c]) => {
                if (c === code && !(pl === player && act === action)) conflict = { pl, act };
              });
            });
            if (conflict) {
              const pname = conflict.pl === 'p1' ? '玩家 1' : '玩家 2';
              const aname = D.ACTION_MAP[conflict.act]?.name || conflict.act;
              U.toast(`该键已绑定到 ${pname} · ${aname}。`, 'warn');
              refreshAll();
              return;
            }
            p.controls[player][action] = code;
            SF.App.markDirty();
            refreshAll();
            U.Audio.play('pick');
          }, () => { btn.classList.remove('is-listening'); refreshAll(); });
        }));
        rootEl.querySelector('[data-reset-keys]').addEventListener('click', () => {
          p.controls = D.clone(D.DEFAULT_CONTROLS);
          SF.App.markDirty();
          refreshAll();
          U.toast('已恢复默认按键。');
        });
      },
      onClose: () => { if (SF.App.currentView === 'battle') render(); }
    });
    return w;
  }

  function buildConfig() {
    const p = project();
    const l = lobby();
    const arena = D.getArena(p, l.arenaId);
    if (isCustomMode(l)) {
      const filled = (Array.isArray(l.slots) ? l.slots : []).map((s, i) => ({ s, i })).filter((x) => x.s && x.s.charId);
      const humans = filled.filter((x) => !x.s.ai);
      const teamGroups = {};
      const seats = filled.map(({ s, i }) => {
        const ch = safeChar(s.charId);
        const group = s.team > 0 ? 'team' + s.team : 'solo' + i;
        teamGroups[group] = group;
        const order = humans.findIndex((x) => x.i === i);
        return {
          charId: ch.id,
          relicIds: s.ai ? autoRelicsForChar(ch.id, i) : safeRelicIds(s.relicIds, ch.id),
          controls: order === 0 ? p.controls.p1 : order === 1 ? p.controls.p2 : null,
          human: !s.ai,
          ai: !!s.ai,
          aiDifficulty: l.difficulty,
          label: !s.ai ? (order === 0 ? '玩家 1' : '玩家 2') : ('AI ' + (i + 1)),
          team: group,
          group,
          awaken: s.awaken === true
        };
      });
      const p1Seat = humans.length ? seats[filled.findIndex((x) => x.i === humans[0].i)] : seats[0];
      const p2Seat = humans.length > 1 ? seats[filled.findIndex((x) => x.i === humans[1].i)] : null;
      return {
        mode: 'custom',
        arenaId: arena.id,
        duration: Number(l.duration) || 120,
        difficulty: l.difficulty,
        minionLevel: l.minionAssist && l.minionLevel !== 'none' ? l.minionLevel : 'none',
        slowMode: l.slowMode === true,
        slowmo: l.slowmo !== false,
        aiSlowmo: l.aiSlowmo === true,
        // Awakening is per seat; the mode-level flag stays off.
        awaken: false,
        spectator: humans.length === 0,
        project: p,
        slots: seats,
        teamGroups,
        p1: Object.assign({}, p1Seat, { human: humans.length > 0, controls: p.controls.p1 }),
        p2: p2Seat ? Object.assign({}, p2Seat, { human: true, controls: p.controls.p2 }) : null,
        enemies: [],
        melee: []
      };
    }
    const isTraining = l.mode === 'training';
    // v18: 斗蛐蛐 — both seats are AI. The engine keys off `mode === 'ai'`
    // anyway, but the explicit human flag keeps the config readable.
    const aiMode = isAiMode(l);
    const p1Char = safeChar(l.p1CharId);
    const dummy = isTraining ? D.dummyCharacter() : null;
    const p2Char = isTraining ? dummy : safeChar(l.p2CharId);
    const configProject = isTraining
      ? Object.assign({}, p, { characters: p.characters.concat([dummy]) })
      : p;
    const enemies = (l.enemyCharIds || []).slice(0, l.enemyCount).map((id, i) => ({ charId: safeChar(id).id, relicIds: autoRelicsFor(i), label: '猎人 ' + (i + 1) }));
    const isMelee = isMeleeMode(l);
    // v19: 大混战 config. Seat 1 is the human, every other seat is AI with its
    // own auto loadout. The engine gives each seat a unique team tag.
    const seats = isMelee ? meleeSeats(l) : [];
    const minionLevel = isTraining || (l.mode !== 'survival' && l.mode !== 'melee' && !l.minionAssist) ? 'none' : l.minionLevel;
    const config = {
      mode: l.mode,
      arenaId: arena.id,
      duration: isTraining ? 0 : (Number(l.duration) || 120),
      difficulty: l.difficulty,
      minionLevel,
      slowMode: l.slowMode === true,
      slowmo: l.slowmo !== false,
      aiSlowmo: l.aiSlowmo === true,
      // v15: the engine derives awakened fighter copies when this is true.
      awaken: awakenOnFor(l),
      project: configProject,
      p1: {
        charId: p1Char.id,
        relicIds: safeRelicIds(l.p1Relics, p1Char.id),
        controls: p.controls.p1,
        human: !aiMode,
        aiDifficulty: aiMode ? l.ai1Difficulty : l.difficulty,
        team: 'player',
        label: aiMode ? 'AI 1' : '玩家 1'
      },
      p2: null,
      enemies: [],
      // v19: 大混战 seats. Seat 1 is the player's entry; the rest are AI.
      // Kept separate from p1/p2 so older modes keep their exact config.
      melee: isMelee ? seats.map((id, i) => {
        const ch = safeChar(id);
        return {
          charId: ch.id,
          relicIds: i === 0 ? safeRelicIds(l.p1Relics, ch.id) : autoRelicsForChar(ch.id, i),
          controls: i === 0 ? p.controls.p1 : null,
          human: i === 0,
          ai: i !== 0,
          aiDifficulty: l.difficulty,
          label: i === 0 ? '玩家 1' : ('斗士 ' + (i + 1)),
          team: 'ffa' + i
        };
      }) : []
    };
    if (l.mode === 'survival') {
      config.enemies = enemies;
    } else if (isMelee) {
      // 大混战 carries everything in config.melee; p1 is only a mirror of seat
      // 1 so shared helpers (entry art, result stats) still have a player.
      config.p1 = Object.assign({}, config.melee[0], { human: true, label: '玩家 1', team: 'ffa0' });
    } else {
      config.p2 = {
        charId: p2Char.id,
        relicIds: isTraining ? [] : safeRelicIds(l.p2Relics, p2Char.id),
        controls: p.controls.p2,
        human: l.mode === 'local',
        ai: l.mode !== 'local' && !isTraining,
        aiDifficulty: aiMode ? l.ai2Difficulty : l.difficulty,
        dummy: isTraining,
        team: 'enemy',
        label: isTraining ? '木桩' : (l.mode === 'local' ? '玩家 2' : (aiMode ? 'AI 2' : '对手'))
      };
    }
    return config;
  }

  function startMatch() {
    ensureLobby();
    const p = project();
    const l = lobby();
    if (!p.characters.length) { U.toast('至少需要一个角色才能开始对战。', 'warn'); return; }
    if (!p.arenas.length) { U.toast('至少需要一个场地。', 'warn'); return; }
    if (l.mode === 'survival' && l.enemyCharIds.slice(0, l.enemyCount).length < l.enemyCount) {
      U.toast('猎人阵容还没满。', 'warn');
      return;
    }
    if (isMeleeMode(l) && meleeSeats(l).length < l.meleeCount) {
      U.toast('混战阵容还没满。', 'warn');
      return;
    }
    if (isCustomMode(l)) {
      const filled = filledSlotIndexes(l);
      if (filled.length < 2) { U.toast('至少需要两个对战位才能开始。空位可以先补上。', 'warn'); return; }
      const groups = new Set();
      filled.forEach((i) => {
        const s = slotOf(l, i);
        groups.add(s.team > 0 ? 'team' + s.team : 'solo' + i);
      });
      if (groups.size < 2) { U.toast('所有对战位都在同一队，没有人可以打。至少分出一个对手。', 'warn'); return; }
      if (humanSlotIndexes(l).length > 2) { U.toast('最多只能有两个玩家位（P1 / P2）。', 'warn'); return; }
    }
    U.Audio.resume();
    const config = buildConfig();
    SF.App.markDirty();
    if (SF.Online && SF.Online.beforeLocalStart) {
      const handled = SF.Online.beforeLocalStart(config);
      if (handled) return;
    }
    // v18 / v20: spectator modes remember whether they should deal the next
    // round by themselves.
    const customAllAi = isCustomMode(l) && filledSlotIndexes(l).length > 0 && humanSlotIndexes(l).length === 0;
    if (SF.Battle && SF.Battle.start) SF.Battle.start(config, { autoNext: (isAiMode(l) || customAllAi) && l.aiAutoNext === true });
    else U.toast('对战模块尚未加载。', 'error');
  }

  function startTraining(characterId) {
    const p = project();
    const l = lobby();
    if (characterId && p.characters.some((c) => c.id === characterId)) l.p1CharId = characterId;
    l.mode = 'training';
    state.loadoutTarget = 'p1';
    ensureLobby();
    SF.App.markDirty();
    const config = buildConfig();
    U.Audio.resume();
    if (SF.Battle && SF.Battle.start) SF.Battle.start(config);
    else U.toast('对战模块尚未加载。', 'error');
  }

  function init() {
    if (window.__sbLobbyOnlineInit) return;
    window.__sbLobbyOnlineInit = true;
    window.addEventListener('sf:online-state', () => {
      if (SF.App && SF.App.currentView === 'battle' && !document.querySelector('#gameRoot')?.hidden) return;
      if (SF.App && SF.App.currentView === 'battle' && (!document.querySelector('#modalRoot') || document.querySelector('#modalRoot').hidden)) render();
    });
  }

  SF.BattleSetup = { render, init, buildConfig, startTraining, openKeybinds, openFighterPicker, openEffectCodex, openCharacterEffects };
})(window.SF);
