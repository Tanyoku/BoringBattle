/* Session05 final browser sweep: fresh boot, every editor view, survival HUD,
   and no console errors.
   Run: node session05/browser-final.js  */
const fs = require('fs');
const path = require('path');
const { connect, sleep } = require('./cdp-lib');

const OUT = path.join(__dirname);
const lines = [];
const log = (s) => { lines.push(s); };
let failures = 0;
function check(label, condition, detail) {
  if (condition) log('  ok   ' + label);
  else { failures++; log('  FAIL ' + label + (detail !== undefined ? '  -> ' + detail : '')); }
}

async function main() {
  const cdp = await connect();
  await cdp.evaluate('localStorage.clear(); true');
  await cdp.reload(3000);
  await sleep(1200);

  log('[1] fresh boot on the sample project');
  const boot = await cdp.evaluate(`(() => ({
    version: SF.App.project.version,
    chars: SF.App.project.characters.length,
    roninUlt: SF.App.project.characters.find(c => c.id === 'char_ronin').skills.ultimate.ultDuration,
    maxSize: SF.DATA.PROJECTILE_SIZE_MAX,
    dr: SF.DATA.RONIN_ULT_DR,
    rail: (document.querySelector('.rail-version') || {}).textContent
  }))()`);
  log('  ' + JSON.stringify(boot));
  check('boots at v12', boot.version === 12, boot.version);
  check('the roster is intact', boot.chars === 7, boot.chars);
  check('the Ronin ult is 7 s out of the box', boot.roninUlt === 7, boot.roninUlt);
  check('the rail shows 0.9.12', String(boot.rail).includes('0.9.12'), boot.rail);

  log('\n[2] every editor view renders');
  for (const [view, sel] of [['overview', '#overviewRoot'], ['arena', '#arenaRoot'], ['fighters', '#fightersRoot'], ['relics', '#relicsRoot'], ['battle', '#battleSetupRoot']]) {
    await cdp.evaluate(`SF.App.go('${view}'); true`);
    await sleep(400);
    const info = await cdp.evaluate(`(() => {
      const el = document.querySelector('${sel}');
      return { found: !!el, html: el ? el.innerHTML.length : 0 };
    })()`);
    check(`${view} renders content`, info.found && info.html > 200, JSON.stringify(info));
  }

  log('\n[3] survival HUD keeps the enemy list top-right and no tray');
  await cdp.evaluate(`(() => {
    SF.App.go('battle');
    const cfg = SF.BattleSetup.buildConfig();
    cfg.mode = 'survival';
    cfg.p1 = Object.assign({}, cfg.p1, { charId: 'char_ronin', human: true });
    cfg.enemies = [
      Object.assign({}, cfg.p2, { charId: 'char_newleaf', human: false, label: '围猎者 1' }),
      Object.assign({}, cfg.p2, { charId: 'char_dung', human: false, label: '围猎者 2' })
    ];
    SF.Battle.start(cfg);
    return true;
  })()`);
  await sleep(1600);
  const survival = await cdp.evaluate(`(() => {
    const d = SF.Battle.debug(); if (d) d.skipCountdown();
    const right = document.querySelector('.hud-panel-right');
    const r = right ? right.getBoundingClientRect() : null;
    return {
      enemies: document.querySelectorAll('.hud-enemy-row').length,
      rightCol: r ? { x: Math.round(r.x), w: Math.round(r.width) } : null,
      trays: document.querySelectorAll('.hud-tray').length,
      bottomTrays: document.querySelectorAll('.hud-bottom .hud-tray').length,
      win: window.innerWidth
    };
  })()`);
  log('  ' + JSON.stringify(survival));
  check('two hunter rows are listed', survival.enemies === 2, survival.enemies);
  check('only the player tray exists in survival', survival.trays === 1, survival.trays);
  check('that tray is not in the bottom bar', survival.bottomTrays === 0, survival.bottomTrays);
  check('the hunter list is on the right', !!survival.rightCol && survival.rightCol.x > survival.win / 2,
    JSON.stringify(survival.rightCol));
  await cdp.shot(path.join(OUT, 'shot-hud-survival.png'));

  log('\n[4] no console errors anywhere');
  check('no page errors were raised', cdp.errors.length === 0, cdp.errors.join(' | '));

  log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);
  fs.writeFileSync(path.join(OUT, 'browser-final-out.txt'), lines.join('\n'), 'utf8');
  cdp.close();
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  lines.push('ERROR ' + (e && e.stack || e));
  fs.writeFileSync(path.join(OUT, 'browser-final-out.txt'), lines.join('\n'), 'utf8');
  process.exit(1);
});
