/* Session14 browser verification for 0.9.19 / save v18.
   - the four 拳影 silhouettes (art sheet + in-battle rotation)
   - 斗蛐蛐 / AI vs AI: lobby, spectator HUD, pause, result, speed, auto-rematch
   - duel mode regression
   Run: node session14/browser-check-v19.js
   Needs the game server on 127.0.0.1:8765 and headless Edge on 9444. */
const path = require('path');
const { connect, sleep } = require('./cdp-lib');

const OUT = __dirname;
let checks = 0, failures = 0;
function log(s) { console.log(s); }
function check(name, ok, detail) {
  checks++;
  if (ok) log('  ok  ' + name);
  else { failures++; log('  FAIL ' + name + (detail !== undefined ? '  [' + JSON.stringify(detail) + ']' : '')); }
}
function eq(name, actual, expected) { check(name, JSON.stringify(actual) === JSON.stringify(expected), { actual, expected }); }

async function startMatch(cdp) {
  await cdp.evaluate(`(() => { document.querySelector('[data-action="start-match"]').click(); return true; })()`);
  await sleep(500);
}
async function cleanStage(cdp) {
  await cdp.evaluate(`(() => {
    const d = SF.Battle.debug(); if (!d) return false;
    d.setPaused(true);
    d.state.entry.visible = false;
    d.state.entry.exit = 1;
    const cd = document.querySelector('#gameCountdown'); if (cd) cd.hidden = true;
    const an = document.querySelector('#gameAnnounce'); if (an) an.classList.remove('play');
    const ui = document.querySelector('#gameUI'); if (ui) ui.classList.remove('is-entry');
    d.redraw();
    return true;
  })()`);
  await sleep(140);
}

(async () => {
  const cdp = await connect();
  await cdp.send('Page.bringToFront');
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  await cdp.send('Page.navigate', { url: 'http://127.0.0.1:8765/?v=' + Date.now() });
  await sleep(1600);
  await cdp.evaluate('localStorage.clear(); true');
  await cdp.reload(3400);
  await sleep(1600);

  log('\n[1] fresh boot on the v18 sample');
  const fresh = await cdp.evaluate(`(() => {
    const p = SF.App.project;
    return {
      version: p.version,
      rail: document.querySelector('.rail-version').textContent,
      mode: p.lobby.mode,
      ai1: p.lobby.ai1Difficulty, ai2: p.lobby.ai2Difficulty, autoNext: p.lobby.aiAutoNext,
      variants: SF.Render.FIST_VARIANTS
    };
  })()`);
  eq('save schema is v18', fresh.version, 18);
  check('the rail shows 0.9.19', /版本 0\.9\.19/.test(fresh.rail), fresh.rail);
  eq('the lobby starts in duel', fresh.mode, 'duel');
  eq('the seat difficulties exist', [fresh.ai1, fresh.ai2], ['normal', 'normal']);
  eq('auto-rematch starts off', fresh.autoNext, false);
  eq('four fist silhouettes are exposed', fresh.variants, ['直拳', '刺拳', '勾拳', '上勾拳']);

  log('\n[2] 拳影 art sheet');
  const art = await cdp.evaluate(`(() => {
    const R = SF.Render;
    const cv = document.createElement('canvas');
    cv.width = 1440; cv.height = 830;
    const c = cv.getContext('2d');
    c.fillStyle = '#0a0e13';
    c.fillRect(0, 0, cv.width, cv.height);
    // subtle grid
    c.strokeStyle = 'rgba(255,255,255,.045)';
    c.lineWidth = 1;
    for (let x = 0; x < cv.width; x += 72) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, cv.height); c.stroke(); }
    for (let y = 0; y < cv.height; y += 72) { c.beginPath(); c.moveTo(0, y); c.lineTo(cv.width, y); c.stroke(); }
    const cells = R.FIST_VARIANTS.map((name, i) => ({ name, i }));
    const shot = (list, color, label, top) => {
      c.fillStyle = '#f4efe3';
      c.font = '600 22px "Microsoft YaHei UI", sans-serif';
      c.fillText(label, 40, top + 34);
      list.forEach(({ name, i }, k) => {
        const cx = 300 + k * 335;
        const cy = top + 190;
        c.save();
        c.translate(cx, cy);
        c.globalAlpha = .96;
        c.shadowColor = color;
        c.shadowBlur = 18;
        R.drawFistShadow(c, { size: 38, color, visualScale: 1.42 }, 1.3, i);
        c.restore();
        c.fillStyle = '#d8ff5f';
        c.font = '600 19px "Microsoft YaHei UI", sans-serif';
        c.fillText('0' + (i + 1) + ' · ' + name, cx - 78, cy + 152);
      });
    };
    shot(cells, '#c76a5f', '拳击手 / 拳影 · 普攻四张图轮流出现', 16);
    shot(cells, '#ffd36e', '极限人（觉醒）/ 同一套四张图，金色的冠军拳套', 424);
    c.fillStyle = 'rgba(231,225,213,.5)';
    c.font = '15px "Microsoft YaHei UI", sans-serif';
    c.fillText('每张图都是同一个拳套语言：深色描边、皮革渐变、指关节、拇指与腕带；只有剪影、方向和拖尾不同。', 40, 812);
    return cv.toDataURL('image/png');
  })()`);
  cdp.saveDataUrl(path.join(OUT, 'shot-fist-variants.png'), art);
  const artFile = path.join(OUT, 'shot-fist-variants.png');
  check('the art sheet was written', require('fs').statSync(artFile).size > 20000, require('fs').statSync(artFile).size);

  log('\n[3] 斗蛐蛐 in the lobby');
  await cdp.evaluate(`(() => { SF.App.go('battle'); return true; })()`);
  await sleep(800);
  const modeCards = await cdp.evaluate(`(() => {
    const cards = Array.from(document.querySelectorAll('.mode-card'));
    return { count: cards.length, names: cards.map(c => (c.querySelector('b') || {}).textContent || ''), active: cards.filter(c => c.classList.contains('is-active')).map(c => c.getAttribute('data-mode')) };
  })()`);
  eq('the lobby lists five modes', modeCards.count, 5);
  check('the mode list includes 斗蛐蛐', modeCards.names.some(n => /斗蛐蛐/.test(n)), modeCards.names);
  eq('duel is the active mode card', modeCards.active, ['duel']);
  await cdp.evaluate(`(() => { document.querySelector('[data-mode="ai"]').click(); return true; })()`);
  await sleep(600);
  const aiLobby = await cdp.evaluate(`(() => {
    const q = (s) => document.querySelector(s);
    const cards = Array.from(document.querySelectorAll('.combatant-card'));
    return {
      active: q('.mode-card.is-active') ? q('.mode-card.is-active').getAttribute('data-mode') : '',
      tags: Array.from(document.querySelectorAll('.cc-tag')).map(e => e.textContent.trim()),
      selects: Array.from(document.querySelectorAll('select[data-lobby-field]')).map(s => s.getAttribute('data-lobby-field')),
      start: Array.from(document.querySelectorAll('[data-action="start-match"]')).map(b => b.textContent.trim()),
      autoNext: !!q('[data-lobby-field="aiAutoNext"]'),
      summary: Array.from(document.querySelectorAll('.summary-row')).map(r => r.textContent.replace(/\\s+/g, ' ').trim()),
      p2Name: cards[1] ? cards[1].querySelector('h2').textContent.trim() : ''
    };
  })()`);
  eq('the ai mode card becomes active', aiLobby.active, 'ai');
  eq('both combatant tags are AI seats', aiLobby.tags, ['AI 01', 'AI 02']);
  check('both seats have their own difficulty select', aiLobby.selects.includes('ai1Difficulty') && aiLobby.selects.includes('ai2Difficulty'), aiLobby.selects);
  check('the start button reads 开始观战', aiLobby.start.every(t => /开始观战/.test(t)), aiLobby.start);
  check('the auto-rematch switch exists', aiLobby.autoNext);
  check('the summary shows both AI difficulties', aiLobby.summary.some(r => r.includes('AI 1 标准') && r.includes('AI 2 标准')), aiLobby.summary);
  check('the summary shows the spectator row', aiLobby.summary.some(r => /观战/.test(r)), aiLobby.summary);
  await cdp.shot(path.join(OUT, 'shot-lobby-ai.png'));

  log('\n[4] an AI vs AI match starts and fights itself');
  // Give each seat a different difficulty so the two seats are visibly independent.
  await cdp.evaluate(`(() => {
    const s1 = document.querySelector('select[data-lobby-field="ai1Difficulty"]');
    const s2 = document.querySelector('select[data-lobby-field="ai2Difficulty"]');
    s1.value = 'easy'; s1.dispatchEvent(new Event('change', { bubbles: true }));
    const s2b = document.querySelector('select[data-lobby-field="ai2Difficulty"]');
    s2b.value = 'hard'; s2b.dispatchEvent(new Event('change', { bubbles: true }));
    const cb = document.querySelector('[data-lobby-field="aiAutoNext"]');
    cb.checked = true; cb.dispatchEvent(new Event('change', { bubbles: true }));
    return { mode: SF.App.project.lobby.mode, d1: SF.App.project.lobby.ai1Difficulty, d2: SF.App.project.lobby.ai2Difficulty };
  })()`);
  await sleep(400);
  await startMatch(cdp);
  await sleep(500);
  const aiBattle = await cdp.evaluate(`(() => {
    const d = SF.Battle.debug(); if (!d) return null;
    const e = d.engine;
    return {
      mode: e.mode,
      p1: { ai: e.p1.ai, human: e.p1.human, diff: e.p1.aiDifficulty, label: e.p1.displayName },
      p2: { ai: e.p2.ai, human: e.p2.human, diff: e.p2.aiDifficulty, label: e.p2.displayName },
      autoNext: d.state.autoNext,
      speed: d.state.speedMul,
      spectator: !!document.querySelector('#spectatorBar'),
      specButtons: Array.from(document.querySelectorAll('.spec-btn')).map(b => b.textContent.trim()),
      tags: Array.from(document.querySelectorAll('.hud-side-tag')).map(t => t.textContent.trim()),
      autoKeys: Array.from(document.querySelectorAll('.hs-key.is-auto')).map(k => k.textContent.trim()),
      hintVisible: (() => { const h = document.querySelector('[data-hint]'); return !!(h && !h.hidden && h.textContent.trim()); })(),
      trayCount: document.querySelectorAll('.hud-tray.is-ai').length,
      localPlayers: d.state.localPlayers.length
    };
  })()`);
  check('the battle config is an ai match', aiBattle.mode === 'ai', aiBattle.mode);
  eq('both seats are AI', [aiBattle.p1.ai, aiBattle.p1.human, aiBattle.p2.ai, aiBattle.p2.human], [true, false, true, false]);
  eq('each seat keeps its own difficulty', [aiBattle.p1.diff, aiBattle.p2.diff], ['easy', 'hard']);
  eq('the seat labels are AI 1 / AI 2', [aiBattle.p1.label, aiBattle.p2.label], ['AI 1', 'AI 2']);
  check('the auto-rematch setting reached the battle', aiBattle.autoNext === true, aiBattle.autoNext);
  check('the spectator bar is on screen', aiBattle.spectator);
  check('the spectator bar has speed + auto-rematch buttons', aiBattle.specButtons.length === 2, aiBattle.specButtons);
  eq('the HUD tags both sides as AI', aiBattle.tags, ['AI 1', 'AI 2']);
  check('both cooldown trays are AI trays', aiBattle.trayCount === 2, aiBattle.trayCount);
  check('every skill chip reads AUTO', aiBattle.autoKeys.length >= 8 && aiBattle.autoKeys.every(t => t === 'AUTO'), aiBattle.autoKeys);
  check('no keyboard hint is shown', aiBattle.hintVisible === false);
  eq('no local player is registered', aiBattle.localPlayers, 0);

  const fight = await cdp.evaluate(`(() => {
    const d = SF.Battle.debug(); const e = d.engine;
    d.skipCountdown();
    const t0 = e.time;
    d.advance(10);
    return {
      t0, t1: e.time,
      p1x: e.p1.x, p1start: e.p1.startX,
      p2x: e.p2.x, p2start: e.p2.startX,
      dmg1: e.p1.stats.damageDealt, dmg2: e.p2.stats.damageDealt,
      shots: (e.projectiles || []).filter(p => p.shape === 'fist').map(p => p.fistVariant),
      casts: e.p1.stats.casts + e.p2.stats.casts,
      phase: e.phase
    };
  })()`);
  check('the simulation advances with no input', fight.t1 > fight.t0 + 5, { t0: fight.t0, t1: fight.t1 });
  check('AI 1 moves on its own', Math.abs(fight.p1x - fight.p1start) > 4 || fight.dmg1 > 0, fight);
  check('AI 2 moves on its own', Math.abs(fight.p2x - fight.p2start) > 4 || fight.dmg2 > 0, fight);
  check('both AIs deal damage', fight.dmg1 > 0 && fight.dmg2 > 0, [fight.dmg1, fight.dmg2]);
  await cleanStage(cdp);
  await cdp.shot(path.join(OUT, 'shot-battle-ai.png'));

  log('\n[5] the four fists rotate in the live battle');
  // The rotation needs the Boxer in seat 1, so deal one more 斗蛐蛐 round with
  // 拳击手 vs 品粪师 and keep the spectator settings.
  await cdp.evaluate(`(() => {
    if (SF.Battle.isRunning()) SF.Battle.stop({ silent: true });
    const l = SF.App.project.lobby;
    l.mode = 'ai'; l.p1CharId = 'char_boxer'; l.p2CharId = 'char_dung';
    l.p1Relics = ['relic_oldphoto']; l.p2Relics = [];
    SF.App.go('battle'); return true;
  })()`);
  await sleep(700);
  await startMatch(cdp);
  await sleep(500);
  await cdp.evaluate(`(() => { const d = SF.Battle.debug(); d.skipCountdown(); return true; })()`);
  await sleep(200);
  const rotation = await cdp.evaluate(`(() => {
    const d = SF.Battle.debug(); const e = d.engine;
    d.setPaused(true);
    e.projectiles.length = 0;
    const p1 = e.p1; const p2 = e.p2;
    p2.ai = false; p2.stunUntil = 9999;
    p1.hitstunUntil = 0; p1.stunUntil = 0;
    p2.x = Math.min(e.arenaW - 60, p1.x + 760); p2.y = p1.y;
    const seen = [];
    for (let i = 0; i < 8; i++) { p1.cooldowns.normal = 0; e.tryNormal(p1); }
    e.projectiles.forEach(p => { if (p.shape === 'fist') seen.push(p.fistVariant); });
    // Stage one of each silhouette in a row for the screenshot.
    e.projectiles.length = 0;
    p1.ai = false; p1.stunUntil = 0; p1.action = 'idle';
    p1.x = 320; p2.x = 860;
    d.setPaused(false);
    return { seen, staged: [] };
  })()`);
  check('eight punches rotate through all four variants', new Set(rotation.seen).size === 4, rotation.seen);
  // Let the camera refit to the staged distance, then freeze and place the four
  // silhouettes between the two fighters.
  await sleep(800);
  const staged = await cdp.evaluate(`(() => {
    const d = SF.Battle.debug(); const e = d.engine;
    d.setPaused(true);
    e.projectiles.length = 0;
    const p1 = e.p1;
    const baseY = p1.y - p1.h * .58;
    for (let v = 0; v < 4; v++) {
      const shot = e.spawnProjectile(p1, {
        x: p1.x + 80 + v * 108, y: baseY + (v % 2 ? 26 : -22), vx: 0, vy: 0, speed: 1, size: 32,
        shape: 'fist', fistVariant: v, color: '#c76a5f', visualAlpha: .6, visualScale: 1.12,
        damage: 0, maxDistance: 0
      });
      shot.speed = 1; shot.life = 99999; shot.maxLife = 99999;
    }
    d.redraw();
    return e.projectiles.map(p => p.fistVariant);
  })()`);
  eq('one of each silhouette is staged for the shot', staged, [0, 1, 2, 3]);
  await cleanStage(cdp);
  await cdp.shot(path.join(OUT, 'shot-battle-fist-variants.png'));

  log('\n[6] spectator controls: speed, pause, auto-rematch');
  const speed = await cdp.evaluate(`(() => {
    const d = SF.Battle.debug();
    d.setPaused(false);
    const before = d.state.speedMul;
    document.querySelector('#spectatorBar [data-game-action="speed"]').click();
    return { before, after: d.state.speedMul, label: document.querySelector('#specSpeed').textContent.trim(), hudSpeed: document.querySelector('#hudSpeed').textContent.trim() };
  })()`);
  eq('the speed starts at x1', speed.before, 1);
  eq('the speed button switches to x2', speed.after, 2);
  check('the speed button label follows', /×2/.test(speed.label), speed.label);
  check('the HUD speed readout follows', /快进/.test(speed.hudSpeed), speed.hudSpeed);
  await cdp.evaluate(`(() => { document.querySelector('#spectatorBar [data-game-action="speed"]').click(); return true; })()`);
  await sleep(200);

  await cdp.evaluate(`(() => { document.querySelector('[data-game-action="pause"]').click(); return true; })()`);
  await sleep(500);
  const pause = await cdp.evaluate(`(() => {
    const m = document.querySelector('.pause-modal');
    if (!m) return null;
    return {
      aiRows: m.querySelectorAll('.pause-ai-row').length,
      hasKeyGrid: !!m.querySelector('.pause-key-grid'),
      text: m.textContent.replace(/\\s+/g, ' ').trim(),
      paused: SF.Battle.debug().state.paused
    };
  })()`);
  check('the pause card is the spectator version', pause && pause.aiRows === 2 && !pause.hasKeyGrid, pause);
  check('the pause card lists both AI seats', /AI 1/.test(pause.text) && /AI 2/.test(pause.text), pause.text);
  check('pausing stops the simulation flag', pause.paused === true);
  await cdp.shot(path.join(OUT, 'shot-pause-ai.png'));
  await cdp.evaluate(`(() => { document.querySelector('.pause-modal [data-game-action="resume"]').click(); return true; })()`);
  await sleep(400);
  const resumed = await cdp.evaluate(`(() => ({ paused: SF.Battle.debug().state.paused, hidden: document.querySelector('#gameModalLayer').hidden }))()`);
  eq('resume clears the pause state', [resumed.paused, resumed.hidden], [false, true]);

  const auto = await cdp.evaluate(`(() => {
    const d = SF.Battle.debug();
    const before = d.state.autoNext;
    document.querySelector('#spectatorBar [data-game-action="autonext"]').click();
    return { before, after: d.state.autoNext, label: document.querySelector('#specAutoNext').textContent.trim() };
  })()`);
  eq('the auto-rematch toggle turns off', [auto.before, auto.after], [true, false]);
  check('the toggle label follows', /关/.test(auto.label), auto.label);

  log('\n[6b] spectator keyboard shortcuts and the real fast-forward rate');
  await cdp.key('keyDown', { code: 'KeyT', key: 't', windowsVirtualKeyCode: 84 });
  await cdp.key('keyUp', { code: 'KeyT', key: 't', windowsVirtualKeyCode: 84 });
  await sleep(200);
  const afterT = await cdp.evaluate(`(() => ({ speed: SF.Battle.debug().state.speedMul, label: document.querySelector('#specSpeed').textContent.trim() }))()`);
  eq('T switches the fast-forward on', afterT.speed, 2);
  check('the speed button label follows T', /×2/.test(afterT.label), afterT.label);
  await cdp.evaluate(`(() => {
    const d = SF.Battle.debug();
    d.restart();               // a clean round so the measurement cannot hit the result screen
    return true;
  })()`);
  await sleep(450);
  const rate = await cdp.evaluate(`(() => {
    const d = SF.Battle.debug(); const e = d.engine;
    d.skipCountdown();
    d.state.speedMul = 1;
    if (e.__origUpdate) e.update = e.__origUpdate;
    e.__origUpdate = e.update;
    e.__upd = 0;
    e.update = function (dt) { e.__upd++; return e.__origUpdate.call(e, dt); };
    return { n: e.__upd };
  })()`);
  await sleep(1300);
  const rate2 = await cdp.evaluate(`(() => ({ n: SF.Battle.debug().engine.__upd }))()`);
  const rate3 = await cdp.evaluate(`(() => { const e = SF.Battle.debug().engine; e.__upd = 0; SF.Battle.debug().state.speedMul = 2; return { n: 0 }; })()`);
  await sleep(1300);
  const rate4 = await cdp.evaluate(`(() => { const e = SF.Battle.debug().engine; const n = e.__upd; e.update = e.__origUpdate; delete e.__origUpdate; return { n }; })()`);
  const slowSteps = rate2.n - rate.n;
  const fastSteps = rate4.n - rate3.n;
  check('×2 really runs about twice as many fixed simulation steps', fastSteps > slowSteps * 1.5, { slowSteps, fastSteps });
  await cdp.evaluate(`(() => { SF.Battle.debug().state.speedMul = 1; return true; })()`);

  await cdp.key('keyDown', { code: 'Escape', key: 'Escape', windowsVirtualKeyCode: 27 });
  await cdp.key('keyUp', { code: 'Escape', key: 'Escape', windowsVirtualKeyCode: 27 });
  await sleep(400);
  const escPaused = await cdp.evaluate(`(() => ({ modal: !!document.querySelector('.pause-modal'), paused: SF.Battle.debug().state.paused }))()`);
  eq('Esc opens the spectator pause card', [escPaused.modal, escPaused.paused], [true, true]);
  await cdp.key('keyDown', { code: 'Escape', key: 'Escape', windowsVirtualKeyCode: 27 });
  await cdp.key('keyUp', { code: 'Escape', key: 'Escape', windowsVirtualKeyCode: 27 });
  await sleep(400);
  const escResumed = await cdp.evaluate(`(() => ({ modal: !!document.querySelector('.pause-modal'), paused: SF.Battle.debug().state.paused }))()`);
  eq('Esc resumes the spectator view', [escResumed.modal, escResumed.paused], [false, false]);

  log('\n[7] the 斗蛐蛐 result card');
  // A clean round guarantees the deliberate kill lands during a live fight.
  await cdp.evaluate(`(() => { SF.Battle.debug().restart(); return true; })()`);
  await sleep(450);
  await cdp.evaluate(`(() => {
    const d = SF.Battle.debug(); const e = d.engine;
    d.skipCountdown();
    d.setPaused(false);
    e.p2.hp = 0; e.die(e.p2, e.p1);
    return true;
  })()`);
  await sleep(1900);
  const diag = await cdp.evaluate(`(() => {
    const d = SF.Battle.debug();
    const layer = document.querySelector('#gameModalLayer');
    return {
      paused: d.state.paused, ended: d.state.ended, resultShown: d.state.resultShown,
      phase: d.engine.phase, winner: d.engine.winner, dead2: d.engine.p2.dead,
      layerHidden: layer.hidden, layerLen: layer.innerHTML.length,
      modal: !!document.querySelector('.game-modal'), result: !!document.querySelector('.result-modal')
    };
  })()`);
  if (!diag.result) log('    result diagnostics ' + JSON.stringify(diag));
  const result = await cdp.evaluate(`(() => {
    const m = document.querySelector('.result-modal');
    if (!m) return null;
    return {
      isAi: m.classList.contains('is-ai'),
      title: m.querySelector('h2').textContent.trim(),
      kicker: m.querySelector('.gm-kicker').textContent.trim(),
      cols: Array.from(m.querySelectorAll('.rv-col')).map(c => c.textContent.replace(/\\s+/g, ' ').trim()),
      winnerCols: m.querySelectorAll('.rv-col.is-winner').length,
      actions: Array.from(m.querySelectorAll('[data-game-action]')).map(b => b.getAttribute('data-game-action')),
      reason: m.querySelector('.gm-sub').textContent.trim()
    };
  })()`);
  check('the result card is the AI version', result && result.isAi, result);
  check('the winner is named in the title', /获胜/.test(result.title), result.title);
  eq('both score lines are shown', result.cols.length, 2);
  eq('the winner column is highlighted once', result.winnerCols, 1);
  check('the reason names AI 2', /AI 2 被击败/.test(result.reason), result.reason);
  check('the result offers restart / auto-rematch / quit', ['restart', 'autonext', 'quit'].every(a => result.actions.includes(a)), result.actions);
  await cdp.shot(path.join(OUT, 'shot-result-ai.png'));

  log('\n[7b] auto-rematch deals the next round');
  const autoOn = await cdp.evaluate(`(() => {
    const d = SF.Battle.debug();
    document.querySelector('.result-modal [data-game-action="autonext"]').click();
    return { autoNext: d.state.autoNext, label: (document.querySelector('.result-modal [data-game-action="autonext"]') || {}).textContent || '' };
  })()`);
  eq('the result card turns auto-rematch on', autoOn.autoNext, true);
  check('the result card shows the closing label', /关闭自动连斗/.test(autoOn.label), autoOn.label);
  let nextRound = null;
  for (let i = 0; i < 14; i++) {
    await sleep(1000);
    nextRound = await cdp.evaluate(`(() => {
      const d = SF.Battle.debug();
      return {
        time: +d.engine.time.toFixed(2), phase: d.engine.phase, autoNext: d.state.autoNext,
        resultShown: d.state.resultShown, hp1: d.engine.p1.hp,
        nextIn: (document.querySelector('#resultNextIn') || {}).textContent || ''
      };
    })()`);
    if (i === 2) check('the result card counts down', /秒后开始下一局/.test(nextRound.nextIn), nextRound.nextIn);
    if (!nextRound.resultShown || nextRound.phase !== 'over') break;
  }
  check('a new round started by itself', nextRound.phase !== 'over' && nextRound.time < 6 && !nextRound.resultShown, nextRound);
  check('the new round is fresh (full health)', nextRound.hp1 > 0 && !nextRound.resultShown, nextRound);
  check('auto-rematch survives the restart', nextRound.autoNext === true, nextRound.autoNext);

  log('\n[8] duel mode regression');
  await cdp.evaluate(`(() => { if (SF.Battle.isRunning()) SF.Battle.stop({ silent: true }); return true; })()`);
  await sleep(300);
  await cdp.evaluate(`(() => {
    const l = SF.App.project.lobby;
    l.mode = 'duel'; l.p1CharId = 'char_boxer'; l.p2CharId = 'char_ronin';
    l.p1Relics = ['relic_oldphoto']; l.p2Relics = []; l.awakenMode = 'off';
    SF.App.go('battle'); return true;
  })()`);
  await sleep(800);
  const duelLobby = await cdp.evaluate(`(() => ({
    tag: document.querySelector('.combatant-card.p1 .cc-tag').textContent.trim(),
    start: document.querySelector('[data-action="start-match"]').textContent.trim(),
    selects: Array.from(document.querySelectorAll('select[data-lobby-field]')).map(s => s.getAttribute('data-lobby-field')),
    autoNext: !!document.querySelector('[data-lobby-field="aiAutoNext"]')
  }))()`);
  eq('duel still shows 玩家 01', duelLobby.tag, '玩家 01');
  check('duel start button reads 开始对战', /开始对战/.test(duelLobby.start), duelLobby.start);
  check('duel uses the single AI difficulty', duelLobby.selects.includes('difficulty') && !duelLobby.selects.includes('ai1Difficulty'), duelLobby.selects);
  check('duel hides the auto-rematch switch', duelLobby.autoNext === false);
  await startMatch(cdp);
  await sleep(500);
  const duel = await cdp.evaluate(`(() => {
    const d = SF.Battle.debug(); if (!d) return null;
    const e = d.engine;
    return {
      mode: e.mode, p1ai: e.p1.ai, p1human: e.p1.human,
      localPlayers: d.state.localPlayers.length,
      spectator: !!document.querySelector('#spectatorBar'),
      hint: (() => { const h = document.querySelector('[data-hint]'); return h ? h.textContent.trim().slice(0, 40) : ''; })(),
      tags: Array.from(document.querySelectorAll('.hud-side-tag')).map(t => t.textContent.trim())
    };
  })()`);
  eq('duel P1 is human again', [duel.p1ai, duel.p1human], [false, true]);
  eq('the keyboard player is registered', duel.localPlayers, 1);
  eq('the HUD tag is P1 / 对手 again', duel.tags, ['P1', '对手']);
  check('the spectator bar is gone', duel.spectator === false);
  check('the key hints are back', duel.hint.length > 0, duel.hint);

  const duelFist = await cdp.evaluate(`(() => {
    const d = SF.Battle.debug(); const e = d.engine;
    d.skipCountdown(); d.setPaused(true);
    e.projectiles.length = 0;
    const p2 = e.p2;
    p2.ai = false; p2.stunUntil = 9999; p2.x = Math.min(e.arenaW - 60, e.p1.x + 500); p2.y = e.p1.y;
    const seen = [];
    for (let i = 0; i < 5; i++) { e.p1.cooldowns.normal = 0; e.tryNormal(e.p1); }
    e.projectiles.forEach(p => { if (p.shape === 'fist') seen.push(p.fistVariant); });
    d.redraw();
    return { seen, size: (e.projectiles.find(p => p.shape === 'fist') || {}).size };
  })()`);
  eq('duel punches still cycle the four images', duelFist.seen.slice(0, 4), [0, 1, 2, 3]);
  eq('the fist hitbox is still 32 px', duelFist.size, 32);
  await cdp.shot(path.join(OUT, 'shot-battle-boxer-duel.png'));

  log('\n[9] console / page errors');
  check('no console or page errors', cdp.errors.length === 0, cdp.errors);

  console.log('\n' + (failures ? 'FAILED ' + failures + ' / ' + checks : 'ALL OK — ' + checks + ' checks'));
  cdp.close();
  process.exit(failures ? 1 : 0);
})().catch((err) => {
  console.error('browser-check crashed:', err && err.stack || err);
  process.exit(1);
});
