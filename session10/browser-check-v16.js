/* Session10 browser verification for 0.9.16:
   entry portraits slide in during the countdown and leave afterwards,
   awakened forms for the four open fighters, editor / setup previews, and
   save-value integrity (the project stays at v15).
   Run: node session10/browser-check-v16.js
   Requires the game server on 127.0.0.1:8765 and headless Edge on 9444. */
const fs = require('fs');
const path = require('path');
const { connect, sleep } = require('./cdp-lib');

const OUT = path.join(__dirname);
const lines = [];
const log = (s) => { lines.push(s); console.log(s); };
let failures = 0;
function check(label, condition, detail) {
  if (condition) log('  ok   ' + label);
  else { failures++; log('  FAIL ' + label + (detail !== undefined ? '  -> ' + JSON.stringify(detail) : '')); }
}

const saveSig = `(() => {
  const p = SF.App.project;
  return {
    version: p.version,
    chars: p.characters.map(c => ({ id: c.id, name: c.name, hp: c.hp, size: c.size, sealed: !!c.sealed,
      s1: c.skills.skill1.damage, cd: c.skills.skill1.cooldown, ult: c.skills.ultimate.damage,
      aw: SF.DATA.awakenChangeCount(c), awOn: !!c.awaken.enabled })),
    relics: p.relics.length, arenas: p.arenas.length,
    magnifier: !!p.relics.find(r => r.id === 'relic_magnifier')
  };
})()`;

async function startMatch(cdp, opts) {
  await cdp.evaluate(`(() => {
    const l = SF.App.project.lobby;
    Object.assign(l, ${JSON.stringify(opts.lobby || {})});
    SF.App.go('battle');
    return true;
  })()`);
  await sleep(500);
  await cdp.evaluate(`(() => { document.querySelector('[data-action="start-match"]').click(); return true; })()`);
  await sleep(opts.wait || 500);
}

async function stopBattle(cdp) {
  await cdp.evaluate(`(() => { if (SF.Battle && SF.Battle.isRunning()) SF.Battle.stop({ silent: true }); return true; })()`);
  await sleep(200);
}

async function main() {
  const cdp = await connect();
  await cdp.send('Page.navigate', { url: 'http://127.0.0.1:8765/' });
  await sleep(1500);
  await cdp.evaluate('localStorage.clear(); true');
  await cdp.reload(3400);
  await sleep(1500);

  log('[1] fresh boot on the v15 save');
  const boot = await cdp.evaluate(`(() => ({
    ready: !!(window.SF && SF.App && SF.App.project),
    version: SF.App.project.version,
    chars: SF.App.project.characters.map(c => ({ id: c.id, name: c.name, sealed: !!c.sealed, hp: c.hp })),
    rail: (document.querySelector('.rail-version') || {}).textContent,
    entry: !!SF.EntryArt && !!SF.Render.drawEntryOverlay,
    forms: SF.EntryArt ? SF.EntryArt.formHeroes : [],
    errors: 0
  }))()`);
  log('  ' + JSON.stringify({ ready: boot.ready, version: boot.version, rail: boot.rail, chars: boot.chars.length, entry: boot.entry, forms: boot.forms }));
  check('the app boots', boot.ready === true);
  check('save schema is still v15', boot.version === 15, boot.version);
  check('the rail shows 0.9.16', /0\.9\.16/.test(boot.rail || ''), boot.rail);
  check('entry art API is loaded', boot.entry === true);
  check('all seven body types are covered', ['ranger','wisp','golem','drifter','filth','ronin','vector'].every(f => boot.forms.includes(f)), boot.forms);
  const before = await cdp.evaluate(saveSig);

  log('\n[2] duel entry: slide in, hold, slide out, HUD returns');
  await startMatch(cdp, { lobby: { mode: 'duel', p1CharId: 'char_newleaf', p2CharId: 'char_ronin', p1Relics: [], p2Relics: [], awakenMode: 'off' }, wait: 450 });
  const duelEntry = await cdp.evaluate(`(() => {
    const d = SF.Battle.debug();
    if (!d) return null;
    return {
      phase: d.engine.phase,
      countdown: +d.engine.countdown.toFixed(2),
      entry: d.state.entry && { enter: +d.state.entry.enter.toFixed(2), exit: d.state.entry.exit, visible: d.state.entry.visible,
        left: d.state.entry.left.map(p => p.char.name), right: d.state.entry.right.map(p => p.char.name) },
      hudEntry: document.querySelector('#gameUI').classList.contains('is-entry')
    };
  })()`);
  log('  ' + JSON.stringify(duelEntry));
  check('the duel starts in the countdown', duelEntry && duelEntry.phase === 'countdown', duelEntry && duelEntry.phase);
  check('the player portrait is on the left', duelEntry.entry.left.join() === '新叶忍者', duelEntry.entry.left);
  check('the opponent portrait is on the right', duelEntry.entry.right.join() === '末日浪人', duelEntry.entry.right);
  check('the entry overlay is visible', duelEntry.entry.visible === true);
  check('the HUD has stepped aside for the countdown', duelEntry.hudEntry === true);
  check('the portraits have started sliding', duelEntry.entry.enter > 0 && duelEntry.entry.enter <= 1, duelEntry.entry.enter);
  // Freeze a deterministic mid-slide frame for the screenshot.
  await cdp.evaluate(`(() => { const d = SF.Battle.debug(); d.setPaused(true); d.state.entry.enter = .55; d.state.entry.exit = 0; d.redraw(); return true; })()`);
  await sleep(150);
  await cdp.shot(path.join(OUT, 'shot-entry-slide-in.png'));
  await cdp.evaluate(`(() => { SF.Battle.debug().setPaused(false); return true; })()`);
  await sleep(800);
  const held = await cdp.evaluate(`(() => { const d=SF.Battle.debug(); return d ? {phase:d.engine.phase, enter:+d.state.entry.enter.toFixed(2), hud:document.querySelector('#gameUI').classList.contains('is-entry')} : null; })()`);
  log('  ' + JSON.stringify(held));
  check('both portraits reach their mark', held.enter === 1, held.enter);
  check('the HUD stays hidden while the countdown holds', held.hud === true);
  await cdp.shot(path.join(OUT, 'shot-entry-duel.png'));

  await cdp.evaluate(`(() => { SF.Battle.debug().skipCountdown(); return true; })()`);
  await sleep(220);
  const exiting = await cdp.evaluate(`(() => { const d=SF.Battle.debug(); return d ? {phase:d.engine.phase, exit:+d.state.entry.exit.toFixed(2), visible:d.state.entry.visible, hud:document.querySelector('#gameUI').classList.contains('is-entry')} : null; })()`);
  log('  ' + JSON.stringify(exiting));
  check('the fight starts after the countdown', exiting.phase === 'fighting', exiting.phase);
  check('the portraits are sliding out', exiting.exit > 0 && exiting.visible === true, exiting.exit);
  await cdp.evaluate(`(() => { const d=SF.Battle.debug(); d.setPaused(true); d.state.entry.exit = .5; d.redraw(); return true; })()`);
  await sleep(120);
  await cdp.shot(path.join(OUT, 'shot-entry-slide-out.png'));
  await cdp.evaluate(`(() => { SF.Battle.debug().setPaused(false); return true; })()`);
  await sleep(900);
  const cleared = await cdp.evaluate(`(() => { const d=SF.Battle.debug(); return d ? {exit:d.state.entry.exit, visible:d.state.entry.visible, hud:document.querySelector('#gameUI').classList.contains('is-entry')} : null; })()`);
  log('  ' + JSON.stringify(cleared));
  check('the entry overlay is fully removed', cleared.visible === false && cleared.exit >= 1, cleared);
  check('the HUD comes back after the portraits leave', cleared.hud === false);
  await cdp.shot(path.join(OUT, 'shot-entry-cleared.png'));

  log('\n[3] hunt entry: the whole hunter squad lines up on the right');
  await stopBattle(cdp);
  await startMatch(cdp, {
    lobby: { mode: 'survival', p1CharId: 'char_newleaf', enemyCount: 3, enemyCharIds: ['char_dung', 'char_vector', 'char_ronin'], awakenMode: 'auto' },
    wait: 550
  });
  const hunt = await cdp.evaluate(`(() => {
    const d = SF.Battle.debug();
    return d ? {
      phase: d.engine.phase,
      fighters: d.engine.fighters.map(f => ({ name: f.char.name, awaken: !!f.awaken, team: f.team })),
      entry: d.state.entry && { left: d.state.entry.left.map(p => ({ name: p.char.name, awaken: p.awaken })), right: d.state.entry.right.map(p => ({ name: p.char.name, awaken: p.awaken })) },
      hud: document.querySelector('#gameUI').classList.contains('is-entry')
    } : null;
  })()`);
  log('  ' + JSON.stringify(hunt));
  check('hunt has one player and three hunters', hunt.fighters.length === 4, hunt.fighters.length);
  check('only the player is awakened', hunt.fighters.filter(f => f.awaken).length === 1 && hunt.fighters.find(f => f.team === 'player').awaken === true, hunt.fighters);
  check('the entry left side marks the player awakened', hunt.entry.left.length === 1 && hunt.entry.left[0].awaken === true, hunt.entry.left);
  check('all three hunters are on the right', hunt.entry.right.length === 3, hunt.entry.right);
  check('hunters stay base in the entry', hunt.entry.right.every(p => !p.awaken), hunt.entry.right);
  await cdp.evaluate(`(() => { const d=SF.Battle.debug(); d.setPaused(true); d.state.entry.enter = .8; d.state.entry.exit = 0; d.redraw(); return true; })()`);
  await sleep(140);
  await cdp.shot(path.join(OUT, 'shot-entry-hunt.png'));
  await cdp.evaluate(`(() => { SF.Battle.debug().setPaused(false); SF.Battle.debug().skipCountdown(); return true; })()`);
  await sleep(900);

  log('\n[3b] local versus and training dummy entries');
  await stopBattle(cdp);
  await startMatch(cdp, { lobby: { mode: 'local', p1CharId: 'char_newleaf', p2CharId: 'char_dung', awakenMode: 'on' }, wait: 500 });
  const localEntry = await cdp.evaluate(`(() => {
    const d = SF.Battle.debug();
    return d ? {
      phase: d.engine.phase,
      left: d.state.entry.left.map(p => ({ name: p.char.name, awaken: p.awaken, tag: p.tag })),
      right: d.state.entry.right.map(p => ({ name: p.char.name, awaken: p.awaken, tag: p.tag })),
      none: d.engine.fighters.length === 2
    } : null;
  })()`);
  log('  ' + JSON.stringify(localEntry));
  check('local versus shows P1 on the left and P2 on the right', localEntry.left[0].tag.indexOf('P1') === 0 && localEntry.right[0].tag.indexOf('P2') === 0, localEntry);
  check('local versus awakens both portraits when awakening is on', localEntry.left[0].awaken === true && localEntry.right[0].awaken === true, localEntry);
  await cdp.evaluate(`(() => { const d=SF.Battle.debug(); d.setPaused(true); d.state.entry.enter = .8; d.state.entry.exit = 0; d.redraw(); return true; })()`);
  await sleep(140);
  await cdp.shot(path.join(OUT, 'shot-entry-local.png'));
  await cdp.evaluate(`(() => { SF.Battle.debug().setPaused(false); return true; })()`);
  await stopBattle(cdp);
  await startMatch(cdp, { lobby: { mode: 'training', p1CharId: 'char_newleaf', awakenMode: 'auto' }, wait: 500 });
  const trainingEntry = await cdp.evaluate(`(() => {
    const d = SF.Battle.debug();
    return d ? { phase: d.engine.phase, right: d.state.entry.right.map(p => ({ name: p.char.name, tag: p.tag, awaken: p.awaken })) } : null;
  })()`);
  log('  ' + JSON.stringify(trainingEntry));
  check('training entry puts the dummy on the right', /训练木桩/.test(trainingEntry.right[0].name) && trainingEntry.right[0].awaken === false, trainingEntry);
  await cdp.evaluate(`(() => { const d=SF.Battle.debug(); d.setPaused(true); d.state.entry.enter = .8; d.state.entry.exit = 0; d.redraw(); return true; })()`);
  await sleep(140);
  await cdp.shot(path.join(OUT, 'shot-entry-training.png'));
  await cdp.evaluate(`(() => { SF.Battle.debug().setPaused(false); return true; })()`);
  await stopBattle(cdp);

  log('\n[4] awakened form appears in the editor preview');
  await stopBattle(cdp);
  const editorResults = {};
  for (const [id, name] of [['char_newleaf','newleaf'], ['char_dung','dung'], ['char_ronin','ronin'], ['char_vector','vector']]) {
    await cdp.evaluate(`(() => { SF.App.project.ui.activeFighterId = '${id}'; SF.App.go('fighters'); return true; })()`);
    await sleep(500);
    await cdp.evaluate(`(() => { const t = document.querySelector('[data-tab="basic"]'); if (t) t.click(); return true; })()`);
    await sleep(350);
    await cdp.evaluate(`(() => {
      const c = document.querySelector('#fighterProfileCanvas');
      window.__v16sel = { w: c.width, h: c.height, a: c.getContext('2d').getImageData(0, 0, c.width, c.height).data.slice() };
      return true;
    })()`);
    await sleep(320);
    const awakeStats = await cdp.evaluate(`(() => {
      const c = document.querySelector('#fighterProfileCanvas');
      const b = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      const a = window.__v16sel.a;
      let animDiff = 0;
      for (let i = 0; i < a.length; i += 4) animDiff += Math.abs(a[i] - b[i]) + Math.abs(a[i+1] - b[i+1]) + Math.abs(a[i+2] - b[i+2]);
      const t = document.querySelector('[data-tab="awaken"]');
      if (t) t.click();
      return { animDiff, w: c.width };
    })()`);
    await sleep(450);
    const awStats = await cdp.evaluate(`(() => {
      const c = document.querySelector('#fighterProfileCanvas');
      const aw = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      const base = window.__v16sel.a;
      let awakeDiff = 0;
      const n = Math.min(base.length, aw.length);
      for (let i = 0; i < n; i += 4) awakeDiff += Math.abs(base[i] - aw[i]) + Math.abs(base[i+1] - aw[i+1]) + Math.abs(base[i+2] - aw[i+2]);
      return {
        awakeDiff, w: c.width,
        badge: (document.querySelector('.profile-awake') || {}).textContent || ''
      };
    })()`);
    const bigger = awStats.awakeDiff > awakeStats.animDiff * 2.5 + 15000;
    editorResults[id] = { animDiff: awakeStats.animDiff, awakeDiff: awStats.awakeDiff, badge: awStats.badge };
    check('editor preview changes to the awakened form for ' + name, bigger, editorResults[id]);
    check('editor marks the preview as 觉醒形态 for ' + name, /觉醒形态/.test(awStats.badge), awStats.badge);
    await cdp.shot(path.join(OUT, 'shot-editor-awaken-' + name + '.png'));
  }
  await cdp.evaluate(`(() => { SF.App.project.ui.activeFighterId = 'char_lan'; SF.App.go('fighters'); return true; })()`);
  await sleep(500);
  await cdp.evaluate(`(() => { const t = document.querySelector('[data-tab="awaken"]'); if (t) t.click(); return true; })()`);
  await sleep(450);
  const sealedEditor = await cdp.evaluate(`(() => ({
    sealed: !!SF.App.project.characters.find(c => c.id === 'char_lan').sealed,
    badge: !!(document.querySelector('.profile-awake')),
    note: (document.querySelector('.profile-sealed') || {}).textContent || ''
  }))()`);
  log('  ' + JSON.stringify(sealedEditor));
  check('a sealed character keeps the base preview on the awaken tab', sealedEditor.sealed === true && sealedEditor.badge === false, sealedEditor);
  check('the sealed note is still visible', /已封存/.test(sealedEditor.note), sealedEditor.note);

  log('\n[5] battle setup cards use the awakened portrait');
  await cdp.evaluate(`(() => {
    const l = SF.App.project.lobby;
    l.mode = 'survival'; l.p1CharId = 'char_newleaf'; l.enemyCount = 2;
    l.enemyCharIds = ['char_dung', 'char_vector', 'char_ronin'];
    l.awakenMode = 'auto'; SF.App.go('battle'); return true;
  })()`);
  await sleep(650);
  const setupOn = await cdp.evaluate(`(() => {
    const c = document.querySelector('[data-battle-side="p1"]');
    return { same: false, data: c ? c.toDataURL() : '', tag: !!document.querySelector('.combatant-card.p1 .awaken-tag') };
  })()`);
  await cdp.evaluate(`(() => { const b = document.querySelector('[data-awaken-mode="off"]'); if (b) b.click(); return true; })()`);
  await sleep(650);
  const setupOff = await cdp.evaluate(`(() => {
    const c = document.querySelector('[data-battle-side="p1"]');
    return { same: false, data: c ? c.toDataURL() : '', tag: !!document.querySelector('.combatant-card.p1 .awaken-tag') };
  })()`);
  check('the Hunt player card shows the 觉醒 tag', setupOn.tag === true);
  check('turning awakening off removes the card tag', setupOff.tag === false);
  check('the setup portrait changes with awakening', setupOn.data !== setupOff.data, { same: setupOn.data === setupOff.data });
  await cdp.evaluate(`(() => { const b = document.querySelector('[data-awaken-mode="auto"]'); if (b) b.click(); return true; })()`);
  await sleep(650);
  await cdp.shot(path.join(OUT, 'shot-lobby-hunt-awakened.png'));

  log('\n[6] portraits can be painted for every character');
  const paints = await cdp.evaluate(`(() => {
    const p = SF.App.project;
    const out = [];
    for (const c of p.characters) {
      const cv = document.createElement('canvas');
      cv.width = 360; cv.height = 480;
      const ctx = cv.getContext('2d');
      SF.Render.drawEntryPortrait(ctx, c, { x: 180, y: 440, height: 410, dir: 1, time: 1.2 });
      const d = ctx.getImageData(0, 0, 360, 480).data;
      let n = 0;
      for (let i = 3; i < d.length; i += 4) if (d[i] > 8) n++;
      out.push({ name: c.name, pixels: n });
    }
    return out;
  })()`);
  log('  ' + JSON.stringify(paints));
  check('every character paints a non-empty portrait', paints.length === 8 && paints.every(x => x.pixels > 5000), paints);
  const open = await cdp.evaluate(`(() => {
    const p = SF.App.project;
    return p.characters.filter(c => !c.sealed).map(c => {
      const aw = SF.DATA.awakenCharacter(c);
      const a = document.createElement('canvas'); a.width = 360; a.height = 480;
      const b = document.createElement('canvas'); b.width = 360; b.height = 480;
      const ca = a.getContext('2d'), cb = b.getContext('2d');
      SF.Render.drawEntryPortrait(ca, c, { x: 180, y: 440, height: 410, dir: 1, time: 1.2 });
      SF.Render.drawEntryPortrait(cb, aw, { x: 180, y: 440, height: 410, dir: 1, time: 1.2, awakened: true });
      return { name: c.name, differs: a.toDataURL() !== b.toDataURL(), label: SF.EntryArt.awakenLabel(c) };
    });
  })()`);
  log('  ' + JSON.stringify(open));
  check('all four open fighters have an awakened label', open.every(x => x.label), open);
  check('all four open fighters paint a different awakened portrait', open.every(x => x.differs), open);

  log('\n[7] save values stayed untouched');
  const after = await cdp.evaluate(saveSig);
  check('the project stays at v15', after.version === 15, after.version);
  check('every character stat / awakening value is identical', JSON.stringify(before.chars) === JSON.stringify(after.chars), { before: before.chars, after: after.chars });
  check('relics and arenas are untouched', before.relics === after.relics && before.arenas === after.arenas, { before, after });
  check('放大镜 is still the same relic', before.magnifier === after.magnifier);
  const versionCheck = await cdp.evaluate(`(() => ({ v: SF.App.project.version, ls: localStorage.getItem('sf.project.v1') ? true : false }))()`);
  check('no save-schema bump was triggered', versionCheck.v === 15, versionCheck);

  log('\n[8] console');
  check('no browser exceptions or console errors', cdp.errors.length === 0, cdp.errors);

  log('\n' + (failures ? 'FAILURES: ' + failures : 'ALL V16 BROWSER CHECKS PASSED'));
  fs.writeFileSync(path.join(OUT, 'browser-check-v16.log'), lines.join('\n') + '\n');
  cdp.close();
  process.exit(failures ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
