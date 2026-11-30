/* Session11 browser verification for 0.9.18 / save v17.
   Run: node session11/browser-check-v18.js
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
  await sleep(400);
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
  await sleep(120);
}

(async () => {
  const cdp = await connect();
  await cdp.send('Page.bringToFront');
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  await cdp.send('Page.navigate', { url: 'http://127.0.0.1:8765/?v=' + Date.now() });
  await sleep(1500);
  await cdp.evaluate('localStorage.clear(); true');
  await cdp.reload(3200);
  await sleep(1500);

  log('\n[1] fresh boot on the v17 sample');
  const fresh = await cdp.evaluate(`(() => {
    const p = SF.App.project;
    return {
      version: p.version,
      rail: document.querySelector('.rail-version').textContent,
      count: p.characters.length,
      boxer: !!p.characters.find(c => c.id === 'char_boxer'),
      names: p.characters.filter(c => c.awakenName).map(c => [c.id, c.name, c.awakenName]),
      relic: p.relics.find(r => r.id === 'relic_oldphoto') || null,
      relicIcon: (() => { const r = p.relics.find(x => x.id === 'relic_oldphoto'); return r ? SF.DATA.relicIconOf(r) : ''; })()
    };
  })()`);
  eq('save schema is v17', fresh.version, 17);
  check('the rail shows 0.9.18', /版本 0\.9\.18/.test(fresh.rail), fresh.rail);
  eq('the sample has 9 characters', fresh.count, 9);
  check('the Boxer is present', fresh.boxer);
  check('the five awakened identities are present', fresh.names.length === 5, fresh.names);
  eq('newleaf awakened name', fresh.names.find(n => n[0] === 'char_newleaf') && fresh.names.find(n => n[0] === 'char_newleaf')[2], '枯影');
  eq('boxer awakened name', fresh.names.find(n => n[0] === 'char_boxer') && fresh.names.find(n => n[0] === 'char_boxer')[2], '极限人');
  check('旧相片 exists with the photo icon', fresh.relic && fresh.relic.name === '旧相片' && fresh.relicIcon === 'photo', fresh.relicIcon);

  log('\n[2] a stored v15 project migrates additively');
  const mig = await cdp.evaluate(`(() => {
    const D = SF.DATA;
    const p = D.normalizeProject(D.clone(SF.App.project));
    p.version = 15;
    p.characters = p.characters.filter(c => c.id !== 'char_boxer');
    p.relics = p.relics.filter(r => r.id !== 'relic_oldphoto');
    p.characters.forEach(c => { delete c.awakenName; delete c.awakenTitle; delete c.awakenDesc; });
    const leaf = p.characters.find(c => c.id === 'char_newleaf');
    leaf.hp = 321;
    leaf.normal.damage = 11;
    const ronin = p.characters.find(c => c.id === 'char_ronin');
    ronin.skills.ultimate.damage = 3;
    localStorage.setItem(D.STORAGE_KEY, JSON.stringify(p));
    return { version: p.version, leafHp: leaf.hp, roninUlt: ronin.skills.ultimate.damage, count: p.characters.length };
  })()`);
  eq('the injected save is v15', mig.version, 15);
  await cdp.reload(3200);
  await sleep(1600);
  const after = await cdp.evaluate(`(() => {
    const p = SF.App.project;
    const leaf = p.characters.find(c => c.id === 'char_newleaf');
    const ronin = p.characters.find(c => c.id === 'char_ronin');
    return {
      version: p.version,
      count: p.characters.length,
      boxer: !!p.characters.find(c => c.id === 'char_boxer'),
      relic: p.relics.some(r => r.id === 'relic_oldphoto'),
      leafHp: leaf.hp, leafBaseName: leaf.name, leafAwaken: leaf.awakenName,
      leafNormal: leaf.normal.damage, roninUlt: ronin.skills.ultimate.damage,
      boxerNormal: (() => { const b = p.characters.find(c => c.id === 'char_boxer'); return b ? b.normal.name + '/' + b.normal.projectileShape : ''; })()
    };
  })()`);
  eq('the migrated save is v17', after.version, 17);
  eq('the Boxer joins the old save', after.boxer, true);
  eq('旧相片 joins the old save', after.relic, true);
  eq('the migrated Boxer uses 拳影', after.boxerNormal, '拳影/fist');
  eq('the edited health survives', after.leafHp, 321);
  eq('the edited normal damage survives', after.leafNormal, 11);
  eq('the edited ultimate damage survives', after.roninUlt, 3);
  eq('the base name is untouched', after.leafBaseName, '新叶忍者');
  eq('the awakened identity is filled', after.leafAwaken, '枯影');
  check('only the Boxer was added', after.count === 9, after.count);

  // Return to a clean sample for the visual checks.
  await cdp.evaluate('localStorage.clear(); true');
  await cdp.reload(3200);
  await sleep(1500);

  log('\n[3] editor: awakened identity and preview');
  await cdp.evaluate(`(() => { SF.App.project.ui.activeFighterId = 'char_boxer'; SF.App.go('fighters'); return true; })()`);
  await sleep(600);
  await cdp.evaluate(`(() => { const t = document.querySelector('[data-tab="awaken"]'); if (t) t.click(); return true; })()`);
  await sleep(700);
  const editor = await cdp.evaluate(`(() => {
    const q = (s) => document.querySelector(s);
    const fields = {};
    ['awakenName', 'awakenTitle', 'awakenDesc'].forEach(k => { const el = q('[data-field="' + k + '"]'); fields[k] = el ? el.value : null; });
    const cv = q('#fighterProfileCanvas');
    let painted = false;
    if (cv) {
      const c = cv.getContext('2d');
      const d = c.getImageData(0, 0, cv.width, cv.height).data;
      for (let i = 3; i < d.length; i += 4) { if (d[i] > 0) { painted = true; break; } }
    }
    return {
      fields, painted,
      profileName: q('#profileName') ? q('#profileName').textContent.trim() : '',
      badge: q('.profile-awake') ? q('.profile-awake').textContent.trim() : '',
      label: SF.EntryArt.awakenLabel(SF.DATA.awakenCharacter(SF.App.project.characters.find(c => c.id === 'char_boxer')))
    };
  })()`);
  eq('editor shows the awakened name', editor.fields.awakenName, '极限人');
  eq('the editor profile header uses 极限人', editor.profileName, '极限人');
  eq('editor shows the awakened intro', editor.fields.awakenTitle, '纵横世界的花海，他最为热爱。');
  check('the awakened preview canvas is not empty', editor.painted);
  check('the editor shows the 觉醒形态 badge', /觉醒形态/.test(editor.badge), editor.badge);
  eq('portrait badge label is 极限人', editor.label, '极限人');
  await cdp.shot(path.join(OUT, 'shot-editor-awaken-boxer.png'));

  log('\n[4] battle setup shows awakened names');
  await cdp.evaluate(`(() => {
    const l = SF.App.project.lobby;
    l.mode = 'duel'; l.p1CharId = 'char_boxer'; l.p2CharId = 'char_ronin';
    l.p1Relics = ['relic_oldphoto']; l.p2Relics = []; l.awakenMode = 'on';
    SF.App.go('battle'); return true;
  })()`);
  await sleep(850);
  const lobby = await cdp.evaluate(`(() => {
    const cards = document.querySelectorAll('.combatant-card');
    const names = Array.from(cards).map(c => { const h = c.querySelector('h2'); return h ? h.textContent.trim() : ''; });
    const portraits = Array.from(document.querySelectorAll('[data-battle-portrait]')).map(cv => {
      const c = cv.getContext('2d'); const d = c.getImageData(0, 0, cv.width, cv.height).data;
      for (let i = 3; i < d.length; i += 4) if (d[i] > 0) return true;
      return false;
    });
    return { names, portraits };
  })()`);
  check('P1 card uses 极限人', /极限人/.test(lobby.names[0] || ''), lobby.names);
  check('P2 card uses 最后剑豪', /最后剑豪/.test(lobby.names[1] || ''), lobby.names);
  check('both battle portraits are painted', lobby.portraits.length >= 2 && lobby.portraits.every(Boolean), lobby.portraits);

  log('\n[5] countdown entry speed and awakened names');
  await startMatch(cdp);
  await sleep(420);
  const entryFast = await cdp.evaluate(`(() => { const d = SF.Battle.debug(); return { phase: d.engine.phase, enter: d.state.entry.enter, left: d.state.entry.left[0].char.name, right: d.state.entry.right[0].char.name }; })()`);
  // Exact frame timing can wobble in headless Edge; test-v18 statically checks
  // the 0.2 s slide constant. Here we only require the slide to be nearly done
  // after ~0.4 s (the old 0.62 s slide would still be mid-way).
  check('the slide is nearly complete after ~0.4s', entryFast.enter > .6, entryFast.enter);
  eq('entry left name is 极限人', entryFast.left, '极限人');
  eq('entry right name is 最后剑豪', entryFast.right, '最后剑豪');
  await cdp.evaluate(`(() => {
    const d = SF.Battle.debug(); d.setPaused(true);
    d.state.entry.enter = 1; d.state.entry.exit = 0; d.state.entry.visible = true; d.redraw(); return true;
  })()`);
  await sleep(200);
  await cdp.shot(path.join(OUT, 'shot-entry-duel-awakened.png'));
  await cdp.evaluate(`(() => { const d = SF.Battle.debug(); d.setPaused(false); d.skipCountdown(); return true; })()`);
  await sleep(420);
  const entryGone = await cdp.evaluate(`(() => { const d = SF.Battle.debug(); return { visible: d.state.entry.visible, exit: d.state.entry.exit, phase: d.engine.phase }; })()`);
  eq('the portraits have cleared after 0.42s', entryGone.visible, false);
  check('the fight phase has started', entryGone.phase === 'fighting', entryGone.phase);

  log('\n[6] Boxer 拳影 projectile in the browser');
  const combat = await cdp.evaluate(`(() => {
    const d = SF.Battle.debug(); const e = d.engine; const p1 = e.p1, p2 = e.p2;
    d.setPaused(true);
    p2.ai = false; p2.stunUntil = 9999; p2.roninUlt = null;
    p1.invulnUntil = 0; p2.invulnUntil = 0;
    p1.hitstunUntil = 0; p2.hitstunUntil = 0;
    p2.static.thorns = 0;
    p2.x = p1.x + 100; p2.y = p1.y;
    p1.facing = 1; p1.cooldowns.normal = 0;
    const beforeHp = p2.hp;
    e.tryNormal(p1);
    const fist = e.projectiles.filter(p => p.shape === 'fist').slice(-1)[0] || null;
    const immediateHp = p2.hp;
    d.advance(.2);
    const afterMoveHp = p2.hp;
    // Now the awakened burst + ultimate: the next fist image is enlarged.
    p1.hitstunUntil = 0; p1.stunUntil = 0; p1.cooldowns.skill1 = 0; p1.cooldowns.ultimate = 0;
    e.tryCast(p1, 'skill1'); e.tryCast(p1, 'ultimate');
    p1.cooldowns.normal = 0; e.tryNormal(p1);
    const ultFist = e.projectiles.filter(p => p.shape === 'fist').slice(-1)[0] || null;
    d.redraw();
    return {
      beforeHp, immediateHp, afterMoveHp,
      fist: fist ? { shape: fist.shape, size: fist.size, chip: fist.chip, damage: fist.damage, visualScale: fist.visualScale, visualAlpha: fist.visualAlpha, maxDistance: fist.maxDistance } : null,
      ultFist: ultFist ? { size: ultFist.size, damage: ultFist.damage, visualScale: ultFist.visualScale, visualAlpha: ultFist.visualAlpha } : null,
      haste: p1.hasteAmount,
      burst: p1.boxerBurstUntil > e.time,
      ult: p1.boxerUltUntil > e.time,
      healPool: p1.boxerUltHealPool,
      speed: p1.speedUntil > e.time
    };
  })()`);
  check('the punch spawns a 拳影 projectile', combat.fist && combat.fist.shape === 'fist', combat.fist);
  eq('the 拳影 is 32 px (about half the Ronin slash)', combat.fist && combat.fist.size, 32);
  eq('the 拳影 carries the 6 damage', combat.fist && combat.fist.damage, 6);
  check('the 拳影 is chip damage', combat.fist && combat.fist.chip === true, combat.fist && combat.fist.chip);
  check('the 拳影 is semi-transparent', combat.fist && Math.abs(combat.fist.visualAlpha - .58) < 1e-6, combat.fist && combat.fist.visualAlpha);
  eq('the 拳影 has a 150 px travel limit', combat.fist && combat.fist.maxDistance, 150);
  eq('the damage is not instant', combat.immediateHp, combat.beforeHp);
  eq('the flying 拳影 deals the damage', combat.beforeHp - combat.afterMoveHp, 6);
  eq('awakened 潜能爆发 is 500%', combat.haste, 500);
  check('the burst window is live', combat.burst);
  check('the ultimate window is live', combat.ult);
  check('the ultimate starts with a 150 HP pool', combat.healPool >= 149.8, combat.healPool);
  check('the awakened ultimate grants move speed', combat.speed);
  check('the ultimate enlarges the 拳影 image past 2x', combat.ultFist && combat.ultFist.visualScale > 2, combat.ultFist);
  eq('the enlarged image keeps the 32 px hitbox', combat.ultFist && combat.ultFist.size, 32);
  eq('the enlarged image keeps the 6 damage', combat.ultFist && combat.ultFist.damage, 6);
  check('the enlarged 拳影 is still semi-transparent', combat.ultFist && Math.abs(combat.ultFist.visualAlpha - .58) < 1e-6, combat.ultFist && combat.ultFist.visualAlpha);
  await cleanStage(cdp);
  await cdp.shot(path.join(OUT, 'shot-battle-punch.png'));

  await cdp.evaluate(`(() => {
    const d = SF.Battle.debug(); const e = d.engine; const p1 = e.p1;
    p1.hitstunUntil = 0; p1.cooldowns.normal = 0; e.tryNormal(p1);
    d.advance(.1); d.redraw(); return true;
  })()`);
  await sleep(100);
  await cdp.shot(path.join(OUT, 'shot-battle-ult.png'));

  log('\n[7] HUD and status chips');
  const hud = await cdp.evaluate(`(() => {
    const d = SF.Battle.debug(); const p1 = d.engine.p1;
    p1.hp = p1.maxHp * .5;
    d.redraw();
    const chips = Array.from(document.querySelectorAll('.hud-status-row .st-chip')).map(e => e.textContent.trim());
    return { p1Name: document.querySelector('.hud-player-name') ? document.querySelector('.hud-player-name').textContent.trim() : '', chips };
  })()`);
  eq('the HUD player name is 极限人', hud.p1Name, '极限人');
  check('the HUD shows 潜能爆发 / 无终连打', hud.chips.some(c => /潜能爆发/.test(c)) && hud.chips.some(c => /无终连打/.test(c)), hud.chips);
  check('the HUD shows 旧相片 damage reduction', hud.chips.some(c => /旧相片/.test(c)), hud.chips);
  await cdp.shot(path.join(OUT, 'shot-hud-boxer.png'));

  log('\n[8] other awakened portraits');
  await cdp.evaluate(`(() => { if (SF.Battle && SF.Battle.isRunning()) SF.Battle.stop({ silent: true }); return true; })()`);
  await sleep(300);
  for (const [id, name] of [['char_newleaf', 'newleaf'], ['char_dung', 'dung'], ['char_ronin', 'ronin'], ['char_vector', 'vector']]) {
    await cdp.evaluate(`(() => { SF.App.project.ui.activeFighterId = '${id}'; SF.App.go('fighters'); return true; })()`);
    await sleep(500);
    await cdp.evaluate(`(() => { const t = document.querySelector('[data-tab="awaken"]'); if (t) t.click(); return true; })()`);
    await sleep(600);
    await cdp.shot(path.join(OUT, 'shot-editor-awaken-' + name + '.png'));
  }

  log('\n[9] console / page errors');
  check('no console or page errors', cdp.errors.length === 0, cdp.errors);

  log('\n' + (failures ? 'FAILURES: ' + failures : 'ALL V18 BROWSER CHECKS PASSED') + '  (' + checks + ' checks)');
  cdp.close();
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
