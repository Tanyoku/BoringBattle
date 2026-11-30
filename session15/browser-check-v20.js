/* Session15 browser verification for 0.9.20 / save v19.
   - fresh boot: v19 save, 波澜 in the roster, three new relics
   - 波澜 art sheet (battle body, 立绘, 镜海, 剑气, icons)
   - 大混战 / free-for-all: lobby (2-5 seats), lineup card, live HUD, energy row,
     placement badges, result standings
   - duel regression: p2 card, key hints, 拳影 rotation untouched

   Run: node session15/browser-check-v20.js
   Needs the game server on 127.0.0.1:8765; it starts its own headless Edge
   (browser.js) so no manual debug browser is needed.
   NOTE: this machine's sandbox blocks Chromium IPC, so this script was written
   to be run elsewhere; see session15/README.md. */
const path = require('path');
const { launch, sleep } = require('./browser');

const OUT = __dirname;
let checks = 0, failures = 0;
const log = (s) => console.log(s);
function check(name, ok, detail) {
  checks++;
  if (ok) log('  ok  ' + name);
  else { failures++; log('  FAIL  ' + name + (detail !== undefined ? '  [' + JSON.stringify(detail) + ']' : '')); }
}
function eq(name, actual, expected) { check(name, JSON.stringify(actual) === JSON.stringify(expected), { actual, expected }); }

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
  const cdp = await launch();
  await cdp.send('Page.bringToFront');
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  await cdp.send('Page.navigate', { url: 'http://127.0.0.1:8765/?v=' + Date.now() });
  await sleep(1600);
  await cdp.evaluate('localStorage.clear(); true');
  await cdp.reload(3400);
  await sleep(1600);

  log('\n[1] fresh boot on the v19 sample');
  const fresh = await cdp.evaluate(`(() => {
    const p = SF.App.project;
    const bolan = p.characters.find(c => c.id === 'char_bolan');
    return {
      version: p.version,
      rail: document.querySelector('.rail-version').textContent,
      bolan: bolan && { name: bolan.name, form: bolan.form, hp: bolan.hp, energy: bolan.passive.name },
      relics: p.relics.filter(r => ['relic_tidesong','relic_rottenfruit','relic_cactus'].includes(r.id)).map(r => r.name),
      melee: { count: p.lobby.meleeCount, ids: p.lobby.meleeCharIds },
      modes: Array.from(document.querySelectorAll('[data-mode]')).map(b => b.getAttribute('data-mode'))
    };
  })()`);
  eq('save schema is v19', fresh.version, 19);
  check('the rail shows 0.9.20', /版本 0\.9\.20/.test(fresh.rail), fresh.rail);
  check('波澜 is in the roster with the tide form', fresh.bolan && fresh.bolan.name === '波澜' && fresh.bolan.form === 'tide', fresh.bolan);
  check('潮信歌 / 腐烂水果 / 仙人球 are present', ['潮信歌', '腐烂水果', '仙人球'].every(n => fresh.relics.includes(n)), fresh.relics);
  eq('the melee lobby defaults to 3 seats', fresh.melee.count, 3);
  eq('melee seat 1 mirrors p1', fresh.melee.ids[0], 'char_newleaf');
  check('大混战 is a mode card', fresh.modes.includes('melee'), fresh.modes);

  log('\n[2] 波澜 art sheet');
  await cdp.evaluate(`(() => {
    const D = SF.DATA, R = SF.Render, EA = SF.EntryArt;
    const p = SF.App.project;
    const base = p.characters.find(c => c.id === 'char_bolan');
    const awed = D.awakenCharacter(base);
    const cv = document.createElement('canvas');
    cv.id = 'artSheet';
    cv.width = 1500; cv.height = 900;
    cv.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;background:#0a0e13';
    document.body.appendChild(cv);
    const c = cv.getContext('2d');
    c.fillStyle = '#0a0e13'; c.fillRect(0, 0, cv.width, cv.height);
    c.fillStyle = '#f2f6f8'; c.font = '700 26px "Microsoft YaHei UI", sans-serif';
    c.fillText('波澜 / Bolan · 0.9.20', 40, 46);
    const body = (x, y, s, ch, opts) => {
      opts = opts || {};
      c.save(); c.translate(x, y); c.scale(s, s);
      R.drawFighter(c, ch, {
        x: 0, y: 0, w: ch.size, h: ch.size * 1.35, facing: 1, grounded: true, vx: 0,
        action: opts.action || 'idle', actionTime: opts.actionTime || 0, animSeed: 1,
        hp: 1, maxHp: 1, shield: 0, dead: false, afterimages: [], hurtFlash: 0,
        bolanEnergy: opts.energy == null ? 8 : opts.energy, bolanQi: opts.armed ? { count: 5 } : null, relics: []
      }, 1.2, { showName: false, showRelics: false });
      c.restore();
    };
    body(160, 330, 2.4, base, {});
    body(360, 330, 2.4, base, { action: 'attack', actionTime: .14 });
    body(560, 330, 2.4, awed, { energy: 14 });
    EA.drawEntryPortrait(c, base, { x: 820, y: 400, height: 350, dir: 1, time: 1.2 });
    EA.drawEntryPortrait(c, awed, { x: 1180, y: 400, height: 350, dir: 1, time: 1.2 });
    c.fillStyle = '#8fa2ab'; c.font = '600 15px "Microsoft YaHei UI", sans-serif';
    c.fillText('idle', 110, 380); c.fillText('剑影', 310, 380);
    c.fillText('镜海 (awakened)', 500, 380);
    c.fillText('立绘 · 波澜', 760, 460); c.fillText('立绘 · 镜海', 1120, 460);
    // 剑气 at three sizes
    [20, 40, 70].forEach((size, i) => {
      const p0 = { x: 180 + i * 260, y: 560, vx: 900, vy: 0, r: size, size, shape: 'qi', color: '#bff0ff', seed: 1, visualAlpha: 1, visualScale: 1 };
      R.drawProjectile(c, p0, 1.2);
    });
    // relic icons
    ['relic_tidesong', 'relic_rottenfruit', 'relic_cactus'].forEach((id, i) => {
      const r = p.relics.find(x => x.id === id);
      c.save(); c.translate(980 + i * 150, 600); c.scale(2.4, 2.4);
      R.drawRelicIcon(c, r, 0, 0, 22);
      c.restore();
      c.fillStyle = '#bff0ff'; c.font = '600 14px "Microsoft YaHei UI", sans-serif';
      c.fillText(r.name, 950 + i * 150, 660);
    });
    return true;
  })()`);
  await sleep(200);
  const artUrl = await cdp.evaluate(`document.getElementById('artSheet').toDataURL('image/png')`);
  cdp.saveDataUrl(path.join(OUT, 'shot-art-sheet.png'), artUrl);
  check('the art sheet rendered', !!artUrl && artUrl.length > 1000, artUrl && artUrl.length);
  await cdp.evaluate(`(() => { const el = document.getElementById('artSheet'); if (el) el.remove(); return true; })()`);

  log('\n[3] 大混战 lobby');
  await cdp.evaluate(`(() => {
    const p = SF.App.project;
    p.lobby.mode = 'melee';
    p.lobby.meleeCount = 5;
    p.lobby.meleeCharIds = ['char_bolan', 'char_boxer', 'char_ronin', 'char_vector', 'char_newleaf'];
    p.lobby.p1CharId = 'char_bolan';
    p.lobby.p1Relics = ['relic_tidesong'];
    SF.App.go('battle');
    return true;
  })()`);
  await sleep(700);
  const lobby = await cdp.evaluate(`(() => ({
    mode: SF.App.project.lobby.mode,
    lineup: document.querySelectorAll('.melee-roster .enemy-row').length,
    countButtons: Array.from(document.querySelectorAll('[data-melee-count]')).map(b => b.textContent.trim()),
    activeCount: (document.querySelector('[data-melee-count].is-active') || {}).textContent,
    hasMeleeRule: !!document.querySelector('.battle-options .rule-mini') && /混战/.test(document.body.textContent),
    summary: /混战名单/.test(document.body.textContent)
  }))()`);
  eq('the lobby is in 大混战', lobby.mode, 'melee');
  eq('five lineup rows are drawn', lobby.lineup, 5);
  eq('the seat count offers 2-5', lobby.countButtons, ['2 人', '3 人', '4 人', '5 人']);
  eq('five seats are active', lobby.activeCount, '5 人');
  check('the melee rule text is shown', lobby.hasMeleeRule);
  check('the summary lists the lineup', lobby.summary);
  await cdp.shot(path.join(OUT, 'shot-lobby-melee.png'));

  await cdp.evaluate(`(() => { document.querySelector('[data-melee-count="3"]').click(); return true; })()`);
  await sleep(500);
  eq('switching to 3 seats redraws three rows', await cdp.evaluate(`document.querySelectorAll('.melee-roster .enemy-row').length`), 3);
  await cdp.evaluate(`(() => { document.querySelector('[data-melee-count="5"]').click(); return true; })()`);
  await sleep(400);

  log('\n[4] a live five-seat free-for-all');
  await cdp.evaluate(`(() => { document.querySelector('[data-action="start-match"]').click(); return true; })()`);
  await sleep(900);
  const started = await cdp.evaluate(`(() => {
    const d = SF.Battle.debug();
    return d && { mode: d.engine.mode, fighters: d.engine.fighters.length, teams: d.engine.fighters.map(f => f.team) };
  })()`);
  eq('the match is a melee', started && started.mode, 'melee');
  eq('five fighters are in the arena', started && started.fighters, 5);
  eq('every seat is its own team', started && new Set(started.teams).size, 5);
  await cleanStage(cdp);
  await cdp.evaluate(`(() => { SF.Battle.debug().advance(6); return true; })()`);
  await sleep(300);
  const hud = await cdp.evaluate(`(() => {
    const d = SF.Battle.debug();
    const rows = document.querySelectorAll('.hud-enemies.is-melee .hud-enemy-row');
    return {
      rivals: rows.length,
      energyRow: !!document.querySelector('[data-bolan-fighter]'),
      pips: document.querySelectorAll('[data-bolan-fighter] .hbe-pip').length,
      lit: document.querySelectorAll('[data-bolan-fighter] .hbe-pip.on').length,
      sub: (document.querySelector('#hudSub') || {}).textContent,
      p2card: !!document.querySelector('[data-fcard="f_p2"]')
    };
  })()`);
  eq('the HUD lists the four rivals', hud.rivals, 4);
  check('the 能量值 row is under the cooldown row', hud.energyRow);
  eq('the energy row has 50 pips', hud.pips, 50);
  check('the sub line counts the survivors', /场上还剩/.test(hud.sub || ''), hud.sub);
  await cdp.evaluate(`(() => { const d = SF.Battle.debug(); d.engine.p1.bolanEnergy = 14; d.redraw(); return true; })()`);
  await sleep(200);
  const lit = await cdp.evaluate(`document.querySelectorAll('[data-bolan-fighter] .hbe-pip.on').length`);
  eq('the energy row lights one pip per point', lit, 14);
  await cdp.shot(path.join(OUT, 'shot-battle-melee.png'));

  log('\n[5] 大招 scales with the pool');
  const ult = await cdp.evaluate(`(() => {
    const d = SF.Battle.debug();
    const f = d.engine.p1;
    const out = [];
    [0, 50].forEach(energy => {
      f.bolanEnergy = energy;
      f.cooldowns.ultimate = 0;
      f.facing = 1;
      d.engine.tryCast(f, 'ultimate');
      const shot = d.engine.projectiles.find(p => p.ultWave);
      out.push({ energy, size: shot && shot.size, damage: shot && Math.round(shot.damage) });
      d.engine.projectiles = d.engine.projectiles.filter(p => !p.ultWave);
    });
    d.redraw();
    return out;
  })()`);
  eq('大招 at 0 energy is 70 px / 50 damage', ult && ult[0], { energy: 0, size: 70, damage: 50 });
  eq('大招 at 50 energy is 320 px / 200 damage', ult && ult[1], { energy: 50, size: 320, damage: 200 });

  log('\n[6] knock-outs, placement badges and the result card');
  const places = await cdp.evaluate(`(() => {
    const d = SF.Battle.debug();
    const g = d.engine;
    const others = g.fighters.filter(f => f !== g.p1);
    others.slice(0, 2).forEach(f => g.damageFighter(g.p1, f, 99999, { trueDamage: true, ignoreInvuln: true }));
    d.redraw();
    return {
      badges: Array.from(document.querySelectorAll('[data-place]')).map(el => el.textContent.trim()).filter(Boolean),
      alive: g.fighters.filter(f => !f.dead).length
    };
  })()`);
  eq('two rivals are down', places && places.alive, 3);
  eq('their placement badges are shown', places && places.badges.length, 2);
  await cdp.evaluate(`(() => {
    const d = SF.Battle.debug();
    const g = d.engine;
    g.fighters.filter(f => f !== g.p1).forEach(f => { if (!f.dead) g.damageFighter(g.p1, f, 99999, { trueDamage: true, ignoreInvuln: true }); });
    d.advance(0.2);
    return true;
  })()`);
  await sleep(900);
  const result = await cdp.evaluate(`(() => ({
    rows: document.querySelectorAll('.melee-ranks .melee-rank-row').length,
    title: (document.querySelector('.result-modal h2') || {}).textContent,
    kicker: (document.querySelector('.result-modal .gm-kicker') || {}).textContent,
    mine: !!document.querySelector('.melee-rank-row.is-me'),
    winner: SF.Battle.debug().engine.winner
  }))()`);
  eq('the result card prints the full standing', result && result.rows, 5);
  check('the player row is highlighted', result && result.mine);
  check('the card names the win', /站到了最后/.test(result && result.title), result && result.title);
  eq('the player won', result && result.winner, 'player');
  await cdp.shot(path.join(OUT, 'shot-result-melee.png'));

  log('\n[7] duel regression');
  await cdp.evaluate(`(() => {
    const p = SF.App.project;
    p.lobby.mode = 'duel';
    p.lobby.p1CharId = 'char_bolan';
    p.lobby.p2CharId = 'char_bolan';
    SF.App.go('battle');
    return true;
  })()`);
  await sleep(600);
  await cdp.evaluate(`(() => { document.querySelector('[data-action="start-match"]').click(); return true; })()`);
  await sleep(800);
  const duel = await cdp.evaluate(`(() => {
    const d = SF.Battle.debug();
    return {
      mode: d.engine.mode,
      fighters: d.engine.fighters.length,
      p2card: !!document.querySelector('[data-fcard="f_p2"]'),
      hints: (document.querySelector('[data-hint]') || {}).textContent,
      meleeRoster: !!document.querySelector('.hud-enemies.is-melee')
    };
  })()`);
  eq('duel still runs two fighters', duel && duel.fighters, 2);
  check('duel keeps the p2 card', duel && duel.p2card);
  check('duel keeps the key hints', /攻击/.test(duel && duel.hints), duel && duel.hints);
  check('duel has no melee roster column', duel && !duel.meleeRoster);
  await cleanStage(cdp);
  await cdp.evaluate(`(() => { SF.Battle.debug().advance(4); return true; })()`);
  await cdp.shot(path.join(OUT, 'shot-battle-duel-bolan.png'));
  await cdp.evaluate(`(() => { SF.Battle.stop({ silent: true }); return true; })()`);

  const errs = cdp.errors.slice(0, 8);
  check('no runtime errors were logged', errs.length === 0, errs);
  log('\n' + (failures ? 'FAILURES: ' + failures : 'ALL OK') + ' — ' + checks + ' checks');
  await cdp.dispose();
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
