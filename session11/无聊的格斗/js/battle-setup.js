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

  const state = { bound: false, loadoutTarget: 'p1' };
  const root = () => $('#battleSetupRoot');
  const project = () => SF.App.project;
  const M = {
    duel: { name: '决斗', short: '决斗', glyph: '⚔', desc: '两名角色，一个场地。击败对手，或在时间结束时保持更高的生命百分比。' },
    survival: { name: '围猎', short: '围猎', glyph: '◇', desc: '独自面对两到三名角色，同时小兵会不断出现；只有被围猎的你默认进入觉醒。' },
    local: { name: '本地双人', short: '双人', glyph: '❖', desc: '一个键盘，两套按键，双方各自选择角色和三件饰品。' },
    training: { name: '木桩测试', short: '木桩', glyph: '◎', desc: '一个不会还手的木桩。用来测试伤害、DPS 和技能命中。' }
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
  function autoRelicsFor(index) {
    const p = project();
    const l = lobby();
    const charId = l.enemyCharIds[index % Math.max(1, l.enemyCharIds.length)];
    const pool = availableRelics(charId);
    if (!pool.length) return [];
    const arr = [];
    for (let i = 0; i < 3 && i < pool.length; i++) arr.push(pool[(index * 2 + i) % pool.length].id);
    return Array.from(new Set(arr));
  }
  function ensureLobby() {
    const p = project();
    const l = p.lobby;
    if (!['duel', 'survival', 'local', 'training'].includes(l.mode)) l.mode = 'duel';
    if (!p.arenas.some((a) => a.id === l.arenaId)) l.arenaId = p.arenas[0].id;
    // v15: sealed characters stay out of the selection; if every character is
    // sealed we fall back to the full roster so the lobby still opens.
    const open = openCharacters();
    if (!open.some((c) => c.id === l.p1CharId)) l.p1CharId = open[0].id;
    if (!open.some((c) => c.id === l.p2CharId)) l.p2CharId = open[Math.min(1, open.length - 1)].id;
    l.enemyCount = Math.max(2, Math.min(3, Number(l.enemyCount) || 2));
    l.enemyCharIds = Array.isArray(l.enemyCharIds) ? l.enemyCharIds : [];
    for (let i = 0; i < 3; i++) {
      if (!open.some((c) => c.id === l.enemyCharIds[i])) l.enemyCharIds[i] = open[Math.min(i, open.length - 1)].id;
    }
    if (!D.DIFF_MAP[l.difficulty]) l.difficulty = 'normal';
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
    if (['survival', 'training'].includes(l.mode) && state.loadoutTarget === 'p2') state.loadoutTarget = 'p1';
  }

  function render() {
    const mount = root();
    if (!mount) return;
    ensureLobby();
    const p = project();
    const l = lobby();
    const arena = D.getArena(p, l.arenaId);
    const p1Char = safeChar(l.p1CharId);
    const p2Char = l.mode === 'training' ? D.dummyCharacter() : safeChar(l.p2CharId);
    const enemies = (l.enemyCharIds || []).slice(0, l.enemyCount).map((id, i) => ({ char: safeChar(id), relics: autoRelicsFor(i), index: i }));
    const minionInfo = D.MINION_MAP[l.minionLevel];
    const diffInfo = D.DIFF_MAP[l.difficulty];
    const resolvedMinions = l.mode === 'training' ? 'none' : l.mode === 'survival' ? (l.minionLevel === 'none' ? 'none' : l.minionLevel) : (l.minionAssist && l.minionLevel !== 'none' ? l.minionLevel : 'none');
    const targetKey = ['survival', 'training'].includes(l.mode) ? 'p1' : state.loadoutTarget;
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
            <p class="page-desc">选择模式、场地和角色，给双方配好饰品，然后开始对战。</p>
          </div>
          <div class="page-actions">
            <button class="btn ghost" type="button" data-action="keybinds">${U.icon('keyboard')}按键设置</button>
            <button class="btn outline" type="button" data-action="online">${U.icon('wifi')}联机房间${onlineConnected ? ' · 已连接' : ''}</button>
            <button class="btn primary" type="button" data-action="start-match">${U.icon('play')}开始对战</button>
          </div>
        </div>

        <div class="battle-config-layout">
          <div class="battle-main-col">
            <section class="battle-hero">
              <div class="combatant-card p1">
                <div class="cc-tag">玩家 01</div>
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
                <div class="vs-mark">VS<span>✦</span></div>
                <div class="versus-stage">${U.esc(arena.name)}</div>
                <div class="versus-rule">${U.esc(M[l.mode].name)} · ${l.mode === 'survival' ? l.enemyCount + ' 名猎人' : (l.mode === 'local' ? '两名玩家，同屏对战' : '单人挑战')}</div>
                <div class="versus-rule dim">${U.esc(arena.tags?.[0] || '自定义地形')} · ${minionInfo.name}小兵</div>
              </div>
              ${l.mode === 'survival' ? `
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
                  <div class="cc-tag">${l.mode === 'training' ? '靶子 / 木桩' : l.mode === 'local' ? '玩家 02' : '对手 / AI'}</div>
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
                  ${Object.entries(M).map(([id, m]) => `<button type="button" class="mode-card ${l.mode === id ? 'is-active' : ''}" data-mode="${id}">
                    <span class="mode-glyph">${m.glyph}</span>
                    <span class="mode-copy"><b>${m.name}</b><small>${m.desc}</small></span>
                    <span class="mode-check">${U.icon('check')}</span>
                  </button>`).join('')}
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
                  ${l.mode !== 'training' ? `<label class="field"><span>对战计时</span>
                    <select class="select" data-lobby-field="duration">
                      ${[60, 90, 120, 180, 300].map((s) => `<option value="${s}" ${Number(l.duration) === s ? 'selected' : ''}>${s / 60} 分钟 · ${s} 秒</option>`).join('')}
                    </select>
                  </label>` : `<div class="field"><span>测试规则</span><div class="rule-mini">不限时，也不会死亡——只统计你对木桩造成的伤害。</div></div>`}
                  ${l.mode !== 'local' && l.mode !== 'training' ? `<label class="field"><span>AI 难度</span>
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
                    <span class="micro-note">${l.slowMode ? '本场时间流速 75%' : '本场时间流速 100%'}${l.slowmo ? ' · 玩家触发时降到 50% 持续 1 秒' : ' · 慢镜头关闭'}${l.aiSlowmo ? ' · AI 也会触发' : ''}</span>
                  </div></label>
                  ${l.mode === 'survival' ? `<div class="field"><span>规则</span><div class="rule-mini">围猎模式会持续生成小兵；击败所有对手，或撑到倒计时结束即可获胜。</div></div>` : l.mode === 'training' ? '' : `<label class="field"><span>额外规则</span><div class="settings-inline"><label class="switch sm"><input type="checkbox" data-lobby-field="minionAssist" ${l.minionAssist ? 'checked' : ''}><span class="track"></span>小兵干扰</label></div></label>`}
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
                  ${!['survival', 'training'].includes(l.mode) ? `<div class="seg loadout-tabs">
                    <button type="button" class="${state.loadoutTarget === 'p1' ? 'is-active' : ''}" data-loadout-target="p1">玩家 1</button>
                    <button type="button" class="${state.loadoutTarget === 'p2' ? 'is-active' : ''}" data-loadout-target="p2">${l.mode === 'local' ? '玩家 2' : '对手'}</button>
                  </div>` : `<span class="badge">${l.mode === 'training' ? '仅玩家 1' : '猎人自动佩戴'}</span>`}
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
                      ${r ? `<span class="ls-glyph">${R.relicIconSVG(r, 18) || U.esc(r.glyph || '✦')}</span><span class="ls-copy"><b>${U.esc(r.name)}</b><small>${U.esc(D.trigger(r.trigger).name)} · ${U.esc(D.describeEffects(r.mods, { permanent: r.trigger === 'always' }) || '无效果')}</small></span><button type="button" class="ls-remove" data-toggle-relic="${r.id}" title="卸下">×</button>` : `<span class="ls-empty">${U.icon('plus')}<span>从下方选择饰品</span></span>`}
                    </div>`;
                  }).join('')}
                  <div class="loadout-note">${U.icon('spark')}饰品的被动会和角色被动一起生效，但不会替换技能。饰品光点会跟随角色出现在场地中。新通用饰品谁都能戴；旧通用饰品仍然封存，专属饰品只给对应角色。</div>
                </div>
                <div class="relic-library">
                  <div class="relic-library-head"><span class="mini-label">饰品库</span><span>可用 ${availableRelics(targetChar.id).length} 件${p.relics.some((r) => r.sealed) ? ' · 旧通用饰品仍封存' : ''}</span></div>
                  <div class="loadout-relic-grid">
                    ${availableRelics(targetChar.id).map((r) => {
                      const on = targetRelics.includes(r.id);
                      const rr = D.RARITY_MAP[r.rarity] || D.RARITY_MAP.common;
                      return `<button type="button" class="loadout-relic ${on ? 'is-equipped' : ''}" data-toggle-relic="${r.id}" style="--rc:${r.color};--rg:${rr.color}">
                        <span class="lr-glyph">${R.relicIconSVG(r, 18) || U.esc(r.glyph || '✦')}</span>
                        <span class="lr-copy"><b>${U.esc(r.name)}</b><small>${U.esc(D.describeEffects(r.mods, { permanent: r.trigger === 'always' }) || '暂无被动')}</small><em>${rr.name} · ${U.esc(D.trigger(r.trigger).name)}</em></span>
                        <span class="lr-mark">${U.icon('check')}</span>
                      </button>`;
                    }).join('')}
                  </div>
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
                <div class="summary-row"><span>玩家 1</span><b>${U.esc(p1Char.name)} · ${l.p1Relics.length}/3 件饰品</b></div>
                ${l.mode === 'survival' ? `<div class="summary-row"><span>猎人</span><b>${enemies.map((e) => U.esc(e.char.name)).join(' / ')}</b></div>` : l.mode === 'training' ? `<div class="summary-row"><span>目标</span><b>木桩 · 不会还手</b></div>` : `<div class="summary-row"><span>${l.mode === 'local' ? '玩家 2' : '对手'}</span><b>${U.esc(p2Shown.name)} · ${l.p2Relics.length}/3 件饰品</b></div>`}
                <div class="summary-row"><span>计时</span><b>${l.mode === 'training' ? '不限时' : l.duration + ' 秒'}</b></div>
                <div class="summary-row"><span>时间流速</span><b>${l.slowMode ? '慢速 · 75%' : '常规 · 100%'}${l.slowmo ? ' · 慢镜头' : ' · 无慢镜头'}${l.aiSlowmo ? ' · AI' : ''}</b></div>
                <div class="summary-row"><span>觉醒</span><b>${l.mode === 'training' ? '不使用' : (awakenOn ? '开启 · ' + (awakenRoster.length || 0) + ' 名角色' : '关闭')}</b></div>
                <div class="summary-row"><span>小兵</span><b>${resolvedMinions === 'none' ? '无' : D.MINION_MAP[resolvedMinions].name + ' · ' + D.MINION_MAP[resolvedMinions].interval + ' 秒'}</b></div>
                <div class="summary-row"><span>难度</span><b>${l.mode === 'local' ? '本地 1v1' : l.mode === 'training' ? '木桩' : diffInfo.name}</b></div>
              </div>
              <div class="summary-win">
                ${U.icon('target')}
                <p><b>胜负条件</b><br>${l.mode === 'survival' ? '击败所有猎人，或坚持到计时结束。' : l.mode === 'local' ? '击败玩家 2，或在时间结束时保持更高的生命百分比。' : l.mode === 'training' ? '不判胜负，只看数据。' : '击败对手，或在时间结束时保持更高的生命百分比。'}</p>
              </div>
              <button class="btn primary lg wide" type="button" data-action="start-match">${U.icon('play')}开始对战</button>
              <div class="summary-foot">${U.icon('keyboard')}Esc / P 暂停 · F 帧率</div>
            </section>

            <section class="card controls-summary">
              <div class="card-head" style="padding:14px 15px 0"><div><h3>操作</h3><p>每名玩家有独立的按键设置</p></div><button class="icon-btn sm" type="button" data-action="keybinds" title="设置操作">${U.icon('settings')}</button></div>
              <div class="controls-body">
                ${['p1', ...(l.mode === 'local' ? ['p2'] : [])].map((player) => `
                  <div class="control-player">
                    <span class="control-player-label">${player === 'p1' ? '玩家 1' : '玩家 2'}</span>
                    <div class="control-keys">
                      ${[{ id: 'left', label: '左' }, { id: 'right', label: '右' }, { id: 'jump', label: '跳跃' }, { id: 'down', label: '下闪' }, { id: 'normal', label: '攻击' }, { id: 'skill1', label: '技能 1' }, { id: 'skill2', label: '技能 2' }, { id: 'ultimate', label: '大招' }, { id: 'dashLeft', label: '左瞬移' }, { id: 'dashRight', label: '右瞬移' }].map((a) => `<span class="key-line"><em>${a.label}</em><b>${U.keyLabel(project().controls[player][a.id])}</b></span>`).join('')}
                    </div>
                  </div>`).join('')}
              </div>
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
    const mode = e.target.closest('[data-mode]');
    if (mode) {
      lobby().mode = mode.getAttribute('data-mode');
      if (lobby().mode === 'survival' && state.loadoutTarget === 'p2') state.loadoutTarget = 'p1';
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
    const key = l.mode === 'survival' ? 'p1Relics' : (state.loadoutTarget === 'p1' ? 'p1Relics' : 'p2Relics');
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
    const key = l.mode === 'survival' ? 'p1Relics' : (state.loadoutTarget === 'p1' ? 'p1Relics' : 'p2Relics');
    const charId = key === 'p1Relics' ? l.p1CharId : l.p2CharId;
    const pool = availableRelics(charId);
    const ids = U.shuffle(pool.map((r) => r.id)).slice(0, Math.min(3, pool.length));
    l[key] = ids;
    SF.App.markDirty();
    render();
    U.toast('已随机佩戴 ' + ids.length + ' 件饰品。');
  }

  function openFighterPicker(side) {
    const p = project();
    const l = lobby();
    let currentId = l.p1CharId;
    let activeEnemyIndex = -1;
    if (side === 'p2') currentId = l.p2CharId;
    if (side.startsWith('e')) { activeEnemyIndex = Number(side.slice(1)); currentId = l.enemyCharIds[activeEnemyIndex]; }
    const title = side === 'p1' ? '为玩家 1 选择角色' : side === 'p2' ? (l.mode === 'local' ? '为玩家 2 选择角色' : '选择你的对手') : '选择猎人 ' + (activeEnemyIndex + 1);
    const m = U.openModal({
      title,
      subtitle: '体型、移动、技能和被动都会带入对战。选好后可以回到角色页继续微调。',
      size: 'xl',
      body: `<div class="fighter-pick-grid">
        ${p.characters.map((c) => {
          const dps = c.normal.enabled ? (c.normal.damage * c.normal.attackSpeed).toFixed(1) : '接触';
          const sealed = !!c.sealed;
          return `<button type="button" class="fighter-pick-card ${c.id === currentId ? 'is-active' : ''} ${sealed ? 'is-sealed' : ''}" data-choose-char="${c.id}" ${sealed ? 'disabled aria-disabled="true"' : ''}>
            <span class="fpc-art"><canvas data-pick-portrait="${c.id}"></canvas><span class="fpc-form">${U.esc(D.FORM_MAP[c.form]?.name || '角色')}</span></span>
            <span class="fpc-copy"><b>${U.esc(c.name)}${sealed ? '<span class="fpc-sealed">已封存</span>' : ''}</b><span>${U.esc(c.title)}</span><em>${U.esc(c.handle || '')}</em>
              <span class="fpc-stats"><i>${c.hp} HP</i><i>${dps} DPS</i><i>${c.size}px</i></span>
              <span class="fpc-tags">${(c.tags || []).slice(0, 3).map((t) => `<span>${U.esc(t)}</span>`).join('')}</span>
            </span>
            <span class="fpc-check">${U.icon(sealed ? 'lock' : 'check')}</span>
          </button>`;
        }).join('')}
      </div>
      <div class="picker-footnote">${U.icon('spark')}同一个角色可以在场上出现多次。已封存（${p.characters.filter((c) => c.sealed).length} 个）的角色不会出现在选择里，需要到「角色 → 基础 → 封存状态」里解封。${p.characters.some((c) => c.sealed) ? '' : '当前没有封存角色。'}</div>`,
      onMount(rootEl, close) {
        requestAnimationFrame(() => {
          rootEl.querySelectorAll('[data-pick-portrait]').forEach((canvas) => {
            const ch = p.characters.find((x) => x.id === canvas.getAttribute('data-pick-portrait'));
            if (ch) R.paintPortrait(canvas, ch, { label: false, bust: false });
          });
        });
        rootEl.querySelectorAll('[data-choose-char]').forEach((btn) => btn.addEventListener('click', () => {
          const id = btn.getAttribute('data-choose-char');
          if (side === 'p1') l.p1CharId = id;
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
        }));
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
    const isTraining = l.mode === 'training';
    const p1Char = safeChar(l.p1CharId);
    const dummy = isTraining ? D.dummyCharacter() : null;
    const p2Char = isTraining ? dummy : safeChar(l.p2CharId);
    const configProject = isTraining
      ? Object.assign({}, p, { characters: p.characters.concat([dummy]) })
      : p;
    const enemies = (l.enemyCharIds || []).slice(0, l.enemyCount).map((id, i) => ({ charId: safeChar(id).id, relicIds: autoRelicsFor(i), label: '猎人 ' + (i + 1) }));
    const minionLevel = isTraining || (l.mode !== 'survival' && !l.minionAssist) ? 'none' : l.minionLevel;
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
        human: true,
        team: 'player',
        label: '玩家 1'
      },
      p2: null,
      enemies: []
    };
    if (l.mode === 'survival') {
      config.enemies = enemies;
    } else {
      config.p2 = {
        charId: p2Char.id,
        relicIds: isTraining ? [] : safeRelicIds(l.p2Relics, p2Char.id),
        controls: p.controls.p2,
        human: l.mode === 'local',
        ai: l.mode !== 'local' && !isTraining,
        dummy: isTraining,
        team: 'enemy',
        label: isTraining ? '木桩' : (l.mode === 'local' ? '玩家 2' : '对手')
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
    U.Audio.resume();
    const config = buildConfig();
    SF.App.markDirty();
    if (SF.Online && SF.Online.beforeLocalStart) {
      const handled = SF.Online.beforeLocalStart(config);
      if (handled) return;
    }
    if (SF.Battle && SF.Battle.start) SF.Battle.start(config);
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

  SF.BattleSetup = { render, init, buildConfig, startTraining, openKeybinds };
})(window.SF);
