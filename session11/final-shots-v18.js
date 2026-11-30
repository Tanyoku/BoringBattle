/* Final screenshots for 0.9.17. Run after browser-check-v17.js:
   node session11/final-shots-v17.js */
const path = require('path');
const { connect, sleep } = require('./cdp-lib');

async function stopBattle(cdp) {
  await cdp.evaluate(`(() => { if (SF.Battle && SF.Battle.isRunning()) SF.Battle.stop({ silent: true }); return true; })()`);
  await sleep(250);
}
async function goLobby(cdp, lobby) {
  await stopBattle(cdp);
  await cdp.evaluate(`(() => {
    Object.assign(SF.App.project.lobby, ${JSON.stringify(lobby)});
    SF.App.go('battle'); return true;
  })()`);
  await sleep(650);
}
async function start(cdp) {
  await cdp.evaluate(`(() => { document.querySelector('[data-action="start-match"]').click(); return true; })()`);
  await sleep(400);
}
async function freezeEntry(cdp) {
  await cdp.evaluate(`(() => {
    const d = SF.Battle.debug(); d.setPaused(true);
    d.state.entry.enter = 1; d.state.entry.exit = 0; d.state.entry.visible = true;
    d.redraw(); return true;
  })()`);
  await sleep(180);
}
async function hideEntry(cdp) {
  await cdp.evaluate(`(() => {
    const d = SF.Battle.debug(); if (!d) return false;
    d.state.entry.visible = false; d.state.entry.exit = 1;
    const cd = document.querySelector('#gameCountdown'); if (cd) cd.hidden = true;
    const an = document.querySelector('#gameAnnounce'); if (an) an.classList.remove('play');
    const ui = document.querySelector('#gameUI'); if (ui) ui.classList.remove('is-entry');
    return true;
  })()`);
}
async function prepFight(cdp, training) {
  const r = await cdp.evaluate(`(() => {
    const d = SF.Battle.debug(); const e = d.engine;
    d.setPaused(true);
    const p1 = e.p1, p2 = e.p2;
    // Keep the player at their spawn (so the camera does not need to pan) and
    // bring the target to them. The training dummy snaps back to its startX
    // every frame, so move that as well. This has to happen before the advance
    // below so the camera zooms to the new, close framing.
    if (p2) {
      p1.facing = 1;
      // Move the pair to the middle of the stage so the battle camera frames
      // them instead of clamping against the left arena edge.
      p1.x = e.arenaW * .42; p1.y = p1.y; p1.grounded = true;
      p2.ai = false; p2.stunUntil = 9999; p2.roninUlt = null; p2.action = 'idle'; p2.static.thorns = 0;
      // 拳影 travels; leave room for the projectile to be visible in flight.
      p2.startX = p1.x + 250; p2.startY = p1.y;
      p2.invulnUntil = 0; p2.hitstunUntil = 0; p2.stunUntil = 9999;
      p2.x = p2.startX; p2.y = p2.startY;
    }
    d.skipCountdown(); d.advance(.8);
    e.cinematicEnabled = false; e.cinematicTriggers = []; e.timeScale = 1;
    p1.invulnUntil = 0; p1.hitstunUntil = 0; p1.stunUntil = 0;
    return { p1: p1.char.name, p2: p2 && p2.char.name, phase: e.phase };
  })()`, training);
  await hideEntry(cdp);
  await sleep(100);
  return r;
}
async function punchRush(cdp, count, before) {
  const r = await cdp.evaluate(`(() => {
    const d = SF.Battle.debug(); const e = d.engine; const p1 = e.p1;
    if (${before || 0}) p1.hp = Math.round(p1.maxHp * .5);
    p1.cooldowns.normal = 0; p1.hitstunUntil = 0; p1.stunUntil = 0;
    for (let i = 0; i < ${count}; i++) {
      p1.cooldowns.normal = 0;
      e.tryNormal(p1);
      d.advance(.14);
    }
    d.redraw();
    return { fists: d.engine.projectiles.filter(p => p.shape === 'fist').length, hp: p1.hp, chips: Array.from(document.querySelectorAll('.hud-status-row .st-chip')).map(x => x.textContent.trim()) };
  })()`);
  await sleep(80);
  return r;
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

  // 1. Battle setup cards with awakened names.
  await goLobby(cdp, {
    mode: 'duel', p1CharId: 'char_boxer', p2CharId: 'char_ronin',
    p1Relics: ['relic_oldphoto'], p2Relics: [], awakenMode: 'on'
  });
  await cdp.shot(path.join(__dirname, 'shot-lobby-awakened.png'));

  // 2. Awakened duel entry.
  await start(cdp);
  await freezeEntry(cdp);
  await cdp.shot(path.join(__dirname, 'shot-entry-duel-awakened.png'));

  // 3. Base Boxer 拳影 in flight against the smaller Ronin body.
  await goLobby(cdp, {
    mode: 'duel', p1CharId: 'char_boxer', p2CharId: 'char_ronin',
    p1Relics: ['relic_oldphoto'], p2Relics: [], awakenMode: 'off',
    arenaId: 'arena_plain'
  });
  await start(cdp);
  const basePrep = await prepFight(cdp, false);
  console.log('base prep', basePrep);
  const basePunch = await punchRush(cdp, 1, false);
  console.log('base punch', basePunch);
  await cdp.shot(path.join(__dirname, 'shot-battle-boxer-base.png'));

  // 4. Awakened Boxer: 无终连打 with a larger 拳影 image.
  await goLobby(cdp, {
    mode: 'duel', p1CharId: 'char_boxer', p2CharId: 'char_ronin',
    p1Relics: ['relic_oldphoto'], p2Relics: [], awakenMode: 'on',
    arenaId: 'arena_plain'
  });
  await start(cdp);
  const ultPrep = await prepFight(cdp, false);
  console.log('ult prep', ultPrep);
  await cdp.evaluate(`(() => {
    const d = SF.Battle.debug(); const e = d.engine; const p1 = e.p1;
    p1.cooldowns.ultimate = 0; p1.hitstunUntil = 0;
    e.tryCast(p1, 'ultimate');
    d.advance(1 / 60);
    d.redraw();
    return true;
  })()`);
  const ultPunch = await punchRush(cdp, 1, true);
  console.log('ult punch', ultPunch);
  await cdp.evaluate(`(() => { const an = document.querySelector('#gameAnnounce'); if (an) an.classList.remove('play'); return true; })()`);
  await sleep(120);
  await cdp.shot(path.join(__dirname, 'shot-battle-boxer-ult.png'));

  // 5. Hunt entry with the awakened player and three hunters.
  await goLobby(cdp, {
    mode: 'survival', p1CharId: 'char_boxer', enemyCount: 3,
    enemyCharIds: ['char_dung', 'char_vector', 'char_ronin'], awakenMode: 'auto'
  });
  await start(cdp);
  await freezeEntry(cdp);
  await cdp.shot(path.join(__dirname, 'shot-entry-hunt.png'));

  // 6. Responsive entry checks.
  await goLobby(cdp, {
    mode: 'duel', p1CharId: 'char_boxer', p2CharId: 'char_newleaf',
    p1Relics: ['relic_oldphoto'], p2Relics: [], awakenMode: 'on'
  });
  await start(cdp);
  await freezeEntry(cdp);
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1024, height: 600, deviceScaleFactor: 1, mobile: false });
  await sleep(450);
  await freezeEntry(cdp);
  await cdp.shot(path.join(__dirname, 'shot-entry-1024x600.png'));
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await sleep(500);
  await freezeEntry(cdp);
  await cdp.shot(path.join(__dirname, 'shot-entry-1920x1080.png'));
  await cdp.send('Emulation.clearDeviceMetricsOverride');
  await sleep(300);

  // 7. Character editor awakened previews (battle must be stopped first).
  await stopBattle(cdp);
  const editorIds = [
    ['char_boxer', 'boxer'], ['char_newleaf', 'newleaf'], ['char_dung', 'dung'],
    ['char_ronin', 'ronin'], ['char_vector', 'vector']
  ];
  for (const [id, name] of editorIds) {
    await cdp.evaluate(`(() => { SF.App.project.ui.activeFighterId = '${id}'; SF.App.go('fighters'); return true; })()`);
    await sleep(500);
    await cdp.evaluate(`(() => { const t = document.querySelector('[data-tab="awaken"]'); if (t) t.click(); return true; })()`);
    await sleep(650);
    await cdp.shot(path.join(__dirname, 'shot-editor-awaken-' + name + '.png'));
  }

  // 8. Full-height portrait plates for the README.
  for (const [name, query] of [['boxer-base', 'id=char_boxer&aw=0'], ['boxer-awakened', 'id=char_boxer&aw=1']]) {
    await cdp.send('Page.navigate', { url: 'http://127.0.0.1:8765/session10/entry-big.html?' + query + '&v=' + Date.now() });
    await sleep(1300);
    await cdp.shot(path.join(__dirname, 'shot-portrait-' + name + '.png'));
  }

  console.log('errors', cdp.errors);
  cdp.close();
})().catch((e) => { console.error(e); process.exit(1); });



