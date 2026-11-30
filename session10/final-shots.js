/* Final screenshots for session10. Run after the checks:
   node session10/final-shots.js */
const path = require('path');
const { connect, sleep } = require('./cdp-lib');

async function freeze(cdp, enter, exit) {
  await cdp.evaluate(`(() => {
    const d = SF.Battle.debug();
    if (!d) return false;
    d.setPaused(true);
    d.state.entry.enter = ${enter};
    d.state.entry.exit = ${exit};
    d.state.entry.visible = true;
    d.redraw();
    return true;
  })()`);
  await sleep(180);
}
async function goBattle(cdp, lobby) {
  await cdp.evaluate(`(() => {
    if (SF.Battle && SF.Battle.isRunning()) SF.Battle.stop({ silent: true });
    Object.assign(SF.App.project.lobby, ${JSON.stringify(lobby)});
    SF.App.go('battle');
    return true;
  })()`);
  await sleep(500);
  await cdp.evaluate(`(() => { document.querySelector('[data-action="start-match"]').click(); return true; })()`);
  await sleep(600);
}

(async () => {
  const cdp = await connect();
  await cdp.send('Page.bringToFront');
  await cdp.send('Page.navigate', { url: 'http://127.0.0.1:8765/' });
  await sleep(1400);
  await cdp.evaluate('localStorage.clear(); true');
  await cdp.reload(3200);
  await sleep(1300);

  // 1. Duel base: slide in / in place / slide out / cleared
  await goBattle(cdp, { mode: 'duel', p1CharId: 'char_newleaf', p2CharId: 'char_ronin', p1Relics: [], p2Relics: [], awakenMode: 'off' });
  await freeze(cdp, .55, 0);
  await cdp.shot(path.join(__dirname, 'shot-entry-slide-in.png'));
  await freeze(cdp, 1, 0);
  await cdp.shot(path.join(__dirname, 'shot-entry-duel.png'));
  await cdp.evaluate(`(() => { const d=SF.Battle.debug(); d.setPaused(false); d.skipCountdown(); d.advance(.25); return true; })()`);
  await sleep(250);
  await freeze(cdp, 1, .5);
  await cdp.shot(path.join(__dirname, 'shot-entry-slide-out.png'));
  await cdp.evaluate(`(() => { const d=SF.Battle.debug(); d.setPaused(false); return true; })()`);
  await sleep(900);
  await cdp.shot(path.join(__dirname, 'shot-entry-cleared.png'));

  // 2. Duel awakened: both sides in their awakened splash
  await goBattle(cdp, { mode: 'duel', p1CharId: 'char_ronin', p2CharId: 'char_vector', awakenMode: 'on' });
  await freeze(cdp, .9, 0);
  await cdp.shot(path.join(__dirname, 'shot-entry-duel-awakened.png'));

  // 3. Hunt: player + three hunters
  await goBattle(cdp, { mode: 'survival', p1CharId: 'char_newleaf', enemyCount: 3, enemyCharIds: ['char_dung', 'char_vector', 'char_ronin'], awakenMode: 'auto' });
  await freeze(cdp, .85, 0);
  await cdp.shot(path.join(__dirname, 'shot-entry-hunt.png'));

  // 3b. Clean awakened duel for the battle-body showcase
  await goBattle(cdp, { mode: 'duel', p1CharId: 'char_newleaf', p2CharId: 'char_ronin', awakenMode: 'on' });
  await cdp.evaluate(`(() => { SF.Battle.debug().skipCountdown(); return true; })()`);
  await sleep(260);
  await cdp.evaluate(`(() => {
    const d = SF.Battle.debug();
    d.setPaused(true);
    d.state.entry.visible = false;
    const cd = document.querySelector('#gameCountdown'); if (cd) cd.hidden = true;
    document.querySelector('#gameUI').classList.remove('is-entry');
    d.redraw();
    return true;
  })()`);
  await sleep(200);
  await cdp.shot(path.join(__dirname, 'shot-battle-awakened.png'));

  // 4. Local two-player, both awakened
  await goBattle(cdp, { mode: 'local', p1CharId: 'char_newleaf', p2CharId: 'char_dung', awakenMode: 'on' });
  await freeze(cdp, .85, 0);
  await cdp.shot(path.join(__dirname, 'shot-entry-local.png'));

  // 5. Training dummy
  await goBattle(cdp, { mode: 'training', p1CharId: 'char_newleaf', awakenMode: 'auto' });
  await freeze(cdp, .85, 0);
  await cdp.shot(path.join(__dirname, 'shot-entry-training.png'));

  // 6. Battle setup with awakened player card
  await cdp.evaluate(`(() => {
    if (SF.Battle && SF.Battle.isRunning()) SF.Battle.stop({ silent: true });
    const l = SF.App.project.lobby;
    l.mode = 'survival'; l.p1CharId = 'char_newleaf'; l.enemyCount = 2;
    l.enemyCharIds = ['char_dung', 'char_vector', 'char_ronin'];
    l.awakenMode = 'auto'; SF.App.go('battle'); return true;
  })()`);
  await sleep(900);
  await cdp.shot(path.join(__dirname, 'shot-lobby-hunt-awakened.png'));

  // 7. Character editor awakened previews
  for (const [id, name] of [['char_newleaf', 'newleaf'], ['char_dung', 'dung'], ['char_ronin', 'ronin'], ['char_vector', 'vector']]) {
    await cdp.evaluate(`(() => { SF.App.project.ui.activeFighterId = '${id}'; SF.App.go('fighters'); return true; })()`);
    await sleep(500);
    await cdp.evaluate(`(() => { const t = document.querySelector('[data-tab="awaken"]'); if (t) t.click(); return true; })()`);
    await sleep(500);
    await cdp.shot(path.join(__dirname, `shot-editor-awaken-${name}.png`));
  }

  console.log('errors', cdp.errors);
  cdp.close();
})().catch((e) => { console.error(e); process.exit(1); });
