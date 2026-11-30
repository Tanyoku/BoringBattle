/* Session05 visual check 2: the 弹体设置 panel with the new 4–200 range, and
   the Ronin's ultimate status chip reading 80%.
   Run: node session05/browser-verify2.js  */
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
  await cdp.reload(2800);
  await sleep(900);

  log('[1] the shot-config panel');
  await cdp.evaluate(`(() => {
    SF.App.go('fighters');
    const c = SF.App.project.characters.find(x => x.id === 'char_ronin');
    SF.App.project.ui.activeFighterId = c.id;
    SF.Fighters.render();
    [...document.querySelectorAll('[data-tab]')].find(x => x.getAttribute('data-tab') === 'skill1').click();
    return true;
  })()`);
  await sleep(300);
  await cdp.evaluate(`(() => {
    const el = document.querySelector('[data-field="skills.skill1.projectileSize"]');
    if (!el) return false;
    let scroller = el.parentElement;
    while (scroller && scroller !== document.body) {
      if (scroller.scrollHeight > scroller.clientHeight + 8) break;
      scroller = scroller.parentElement;
    }
    if (scroller && scroller !== document.body) {
      const box = el.getBoundingClientRect();
      const top = scroller.getBoundingClientRect().top;
      scroller.scrollTop += box.top - top - 260;
    }
    return true;
  })()`);
  await sleep(500);
  const panel = await cdp.evaluate(`(() => {
    const el = document.querySelector('[data-field="skills.skill1.projectileSize"]');
    if (!el) return { err: 'no field' };
    const label = el.closest('label');
    const hint = label.querySelector('.field-hint');
    const box = el.getBoundingClientRect();
    return {
      max: el.max, min: el.min, value: el.value,
      hint: hint ? hint.textContent.trim() : null,
      rect: [Math.round(box.x), Math.round(box.y), Math.round(box.width), Math.round(box.height)],
      head: (document.querySelector('.shot-config-head small') || {}).textContent
    };
  })()`);
  log('  ' + JSON.stringify(panel));
  check('the size field exists with the 4–200 range', panel.max === '200' && panel.min === '4', JSON.stringify([panel.min, panel.max]));
  check('its range says 4–200', panel.hint && panel.hint.includes('4') && panel.hint.includes('200'), panel.hint);
  check('the panel copy mentions the per-character range',
    !!panel.head && panel.head.includes('200') && panel.head.includes('每一招'), panel.head && panel.head.slice(0, 80));
  await sleep(300);
  // The editor scrolls inside .view-scroll, so capture the whole surface.
  await cdp.shot(path.join(OUT, 'shot-editor-shotconfig.png'), { captureBeyondViewport: true });

  log('\n[2] the Ronin ultimate in the HUD');
  await cdp.evaluate("SF.App.go('battle'); true");
  await sleep(400);
  await cdp.evaluate("SF.BattleSetup.startTraining('char_ronin'); true");
  await sleep(1600);
  const ult = await cdp.evaluate(`(() => {
    const d = SF.Battle.debug(); if (!d) return { err: 'no battle' };
    const e = d.engine; d.skipCountdown(); e.phase = 'fighting';
    const p1 = e.p1;
    p1.invulnUntil = 0; p1.hitstunUntil = 0; p1.cooldowns.ultimate = 0;
    e.tryCast(p1, 'ultimate');
    d.advance(1.2);
    const status = [...document.querySelectorAll('.hud-player.p1 .st-chip')].map(x => x.textContent.trim());
    return {
      running: !!p1.roninUlt,
      remaining: p1.roninUlt ? +(p1.roninUlt.until - e.time).toFixed(2) : null,
      duration: p1.roninUlt ? p1.roninUlt.duration : null,
      count: p1.roninUlt ? p1.roninUlt.count : null,
      status,
      trayCd: [...document.querySelectorAll('.hud-skill')].map(el => el.querySelector('.hs-cd-text').textContent)
    };
  })()`);
  log('  ' + JSON.stringify(ult));
  check('the ultimate runs', ult.running);
  check('it is a 7 s window', ult.duration === 7, ult.duration);
  check('the status chip says 免伤 80%', ult.status.some((s) => s.includes('80%')), JSON.stringify(ult.status));
  check('the ultimate cooldown shows in the tray', ult.trayCd.some((t) => t !== ''), JSON.stringify(ult.trayCd));
  await sleep(300);
  await cdp.shot(path.join(OUT, 'shot-hud-ronin-ult.png'));

  log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);
  fs.writeFileSync(path.join(OUT, 'browser-verify2-out.txt'), lines.join('\n'), 'utf8');
  cdp.close();
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  lines.push('ERROR ' + (e && e.stack || e));
  fs.writeFileSync(path.join(OUT, 'browser-verify2-out.txt'), lines.join('\n'), 'utf8');
  process.exit(1);
});
