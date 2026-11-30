/* Session05 browser check: the editor's 弹体大小 field, and the moved skill
   cooldown tray. Writes screenshots + a text log into session05/.
   Run: node session05/browser-verify.js  */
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

  log('[1] boot + data');
  check('the app booted', await cdp.evaluate('!!(window.SF && SF.App && SF.App.project)'));
  check('the project is v12', await cdp.evaluate('SF.App.project.version') === 12);
  check('弹体大小 tops out at 200', await cdp.evaluate('SF.DATA.PROJECTILE_SIZE_MAX') === 200);
  check('the Ronin ult ships at 7 s',
    await cdp.evaluate("SF.App.project.characters.find(c=>c.id==='char_ronin').skills.ultimate.ultDuration") === 7);
  check('the 80% reduction constant is exported', await cdp.evaluate('SF.DATA.RONIN_ULT_DR') === 80);

  log('\n[2] the editor field for two different characters');
  const edit = await cdp.evaluate(`(() => {
    const out = [];
    const targets = [
      { id: 'char_newleaf', tab: 'skill1', field: 'skills.skill1.projectileSize', size: 120 },
      { id: 'char_dung', tab: 'skill1', field: 'skills.skill1.projectileSize', size: 88 },
      { id: 'char_ronin', tab: 'skill1', field: 'skills.skill1.projectileSize', size: 150 }
    ];
    SF.App.go('fighters');
    for (const t of targets) {
      const c = SF.App.project.characters.find(x => x.id === t.id);
      SF.App.project.ui.activeFighterId = c.id;
      SF.Fighters.render();
      const tabBtn = [...document.querySelectorAll('[data-tab]')].find(x => x.getAttribute('data-tab') === t.tab);
      tabBtn.click();
      const el = document.querySelector('[data-field="' + t.field + '"]');
      if (!el) { out.push({ id: t.id, err: 'no input' }); continue; }
      const before = t.field.split('.').reduce((o, k) => o[k], c);
      el.value = String(t.size);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      const after = t.field.split('.').reduce((o, k) => o[k], c);
      const rect = (() => { const b = el.getBoundingClientRect(); return [Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height)]; })();
      out.push({ id: t.id, before, after, wanted: t.size, max: el.max, min: el.min, dom: el.value, rect });
    }
    return out;
  })()`);
  for (const e of edit) {
    if (e.err) { failures++; log('  FAIL ' + e.id + ': ' + e.err); continue; }
    check(`${e.id}: ${e.before} → ${e.after} px (input max ${e.max}, field shows ${e.dom})`,
      e.after === e.wanted && e.max === '200', JSON.stringify(e));
  }
  await cdp.shot(path.join(OUT, 'shot-editor-projsize.png'));

  log('\n[3] the sizes survive a save + reload');
  await sleep(900); // let the autosave debounce fire
  await cdp.reload(2800);
  await sleep(900);
  const after = await cdp.evaluate(`(() => {
    const g = (id) => SF.App.project.characters.find(c => c.id === id).skills.skill1.projectileSize;
    return { newleaf: g('char_newleaf'), dung: g('char_dung'), ronin: g('char_ronin'), version: SF.App.project.version };
  })()`);
  check('新叶忍者 keeps 120 px', after.newleaf === 120, after.newleaf);
  check('品粪师 keeps 88 px', after.dung === 88, after.dung);
  check('末日浪人 keeps 150 px', after.ronin === 150, after.ronin);
  check('the save is still v12', after.version === 12, after.version);

  log('\n[4] the battle HUD');
  await cdp.evaluate("SF.App.go('battle'); true");
  await sleep(500);
  await cdp.evaluate("SF.BattleSetup.startTraining('char_newleaf'); true");
  await sleep(1600);
  const hud = await cdp.evaluate(`(() => {
    const d = SF.Battle.debug();
    if (d) d.skipCountdown();
    const tray = document.querySelector('.hud-tray.p1');
    const card = document.querySelector('.hud-player.p1');
    const bottomTrays = document.querySelectorAll('.hud-bottom .hud-tray').length;
    const leftTrays = document.querySelectorAll('.hud-panel-left .hud-tray').length;
    const r = (el) => { const b = el.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), bottom: Math.round(b.bottom) }; };
    return {
      hasTray: !!tray, hasCard: !!card,
      tray: tray ? r(tray) : null, card: card ? r(card) : null,
      bottomTrays, leftTrays,
      viewport: [window.innerWidth, window.innerHeight],
      skills: [...document.querySelectorAll('.hud-skill')].map((el) => ({
        slot: el.getAttribute('data-slot'),
        owner: el.getAttribute('data-skill-owner'),
        cdText: (el.querySelector('.hs-cd-text') || {}).textContent,
        cdHeight: (el.querySelector('.hs-cd') || {}).style && el.querySelector('.hs-cd').style.height
      }))
    };
  })()`);
  log('  ' + JSON.stringify(hud));
  check('the P1 tray exists', hud.hasTray);
  check('no tray is left in the bottom bar', hud.bottomTrays === 0, hud.bottomTrays);
  check('the P1 tray lives in the top-left panel column', hud.leftTrays === 1, hud.leftTrays);
  check('the tray sits under the health bar', !!hud.tray && !!hud.card
    && hud.tray.y >= hud.card.bottom - 1
    && Math.abs(hud.tray.x - hud.card.x) <= 1, JSON.stringify([hud.card, hud.tray]));
  check('the tray is in the top-left of the screen', !!hud.tray
    && hud.tray.x < hud.viewport[0] * 0.25 && hud.tray.y < hud.viewport[1] * 0.3,
    JSON.stringify(hud.tray));
  check('all four skill boxes are present', hud.skills.length >= 4, hud.skills.length);

  // cast something so the cooldown numbers are visible in the screenshot
  await cdp.evaluate(`(() => {
    const d = SF.Battle.debug(); if (!d) return;
    const e = d.engine; e.phase = 'fighting';
    const p1 = e.p1; p1.cooldowns.skill1 = 0; p1.cooldowns.skill2 = 3.4; p1.cooldowns.ultimate = 41.2;
    e.tryCast(p1, 'skill1');
    d.advance(0.4);
  })()`);
  await sleep(500);
  await cdp.shot(path.join(OUT, 'shot-hud-cooldowns.png'));
  const cd = await cdp.evaluate(`(() => [...document.querySelectorAll('.hud-skill')].map(el => ({
    slot: el.getAttribute('data-slot'),
    text: el.querySelector('.hs-cd-text').textContent,
    h: el.querySelector('.hs-cd').style.height
  })))()`);
  log('  cooldown readout: ' + JSON.stringify(cd));
  check('cooldown text is live', cd.some((s) => s.text !== ''), JSON.stringify(cd));

  log('\n[5] a local-versus HUD puts each tray under its own health bar');
  await cdp.evaluate(`(() => {
    SF.Battle.stop();
    const cfg = SF.BattleSetup.buildConfig();
    cfg.mode = 'local';
    cfg.p1 = Object.assign({}, cfg.p1, { charId: 'char_newleaf', human: true });
    cfg.p2 = Object.assign({}, cfg.p2, { charId: 'char_dung', human: true });
    SF.Battle.start(cfg);
    return true;
  })()`);
  await sleep(1500);
  const local = await cdp.evaluate(`(() => {
    const d = SF.Battle.debug(); if (d) d.skipCountdown();
    const tray = (side) => { const el = document.querySelector('.hud-tray.' + side); if (!el) return null; const b = el.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y) }; };
    const card = (side) => { const el = document.querySelector('.hud-player.' + side); if (!el) return null; const b = el.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), bottom: Math.round(b.bottom) }; };
    return { p1t: tray('p1'), p1c: card('p1'), p2t: tray('p2'), p2c: card('p2'),
      bottomTrays: document.querySelectorAll('.hud-bottom .hud-tray').length,
      viewport: [window.innerWidth, window.innerHeight] };
  })()`);
  log('  ' + JSON.stringify(local));
  check('local versus shows both trays', !!local.p1t && !!local.p2t);
  check('both trays are under their own card',
    local.p1t && local.p1c && local.p1t.y >= local.p1c.bottom - 1
    && local.p2t && local.p2c && local.p2t.y >= local.p2c.bottom - 1,
    JSON.stringify(local));
  check('P2 tray is on the right half', !!local.p2t && local.p2t.x > local.viewport[0] / 2, local.p2t && local.p2t.x);
  check('nothing left at the bottom', local.bottomTrays === 0, local.bottomTrays);
  await sleep(400);
  await cdp.shot(path.join(OUT, 'shot-hud-local.png'));

  log('\n[6] console errors');
  check('no page errors were raised', cdp.errors.length === 0, cdp.errors.join(' | '));

  log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);
  fs.writeFileSync(path.join(OUT, 'browser-verify-out.txt'), lines.join('\n'), 'utf8');
  cdp.close();
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  lines.push('ERROR ' + (e && e.stack || e));
  fs.writeFileSync(path.join(OUT, 'browser-verify-out.txt'), lines.join('\n'), 'utf8');
  process.exit(1);
});
