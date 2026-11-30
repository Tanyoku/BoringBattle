/* Session06 browser verification for v13: slow motion, slow mode, the two
   new relics, and the Newleaf / filth visual upgrades.
   Run: node session06/browser-check.js */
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

async function main() {
  const cdp = await connect();
  await cdp.evaluate('localStorage.clear(); true');
  await cdp.reload(3200);
  await sleep(1200);

  log('[1] fresh boot on the v13 sample');
  const boot = await cdp.evaluate(`(() => ({
    ready: !!(window.SF && SF.App && SF.App.project),
    version: SF.App.project.version,
    chars: SF.App.project.characters.length,
    hp: SF.App.project.characters.map(c => c.hp),
    rail: (document.querySelector('.rail-version') || {}).textContent,
    slowmo: SF.App.project.lobby.slowmo,
    slowMode: SF.App.project.lobby.slowMode
  }))()`);
  log('  ' + JSON.stringify(boot));
  check('the app boots at v13', boot.ready && boot.version === 13, boot.version);
  check('seven default fighters at ~300 HP', boot.chars === 7 && boot.hp.every((h) => h >= 280 && h <= 335), boot.hp);
  check('the lobby ships the new tempo fields', boot.slowmo === true && boot.slowMode === false);

  log('\n[2] battle setup exposes slow mode + cinematic toggles');
  await cdp.evaluate("SF.App.go('battle'); true");
  await sleep(700);
  const setup = await cdp.evaluate(`(() => {
    const byField = (k) => document.querySelector('[data-lobby-field="' + k + '"]');
    const summary = [...document.querySelectorAll('.summary-row')].map(r => r.textContent.trim());
    return {
      slowMode: !!byField('slowMode'), slowmo: !!byField('slowmo'), aiSlowmo: !!byField('aiSlowmo'),
      summary: summary.find(t => t.includes('时间流速')) || null,
      optionsText: (document.querySelector('.battle-options') || {}).textContent || ''
    };
  })()`);
  log('  ' + JSON.stringify(setup));
  check('a slow-mode switch exists', setup.slowMode);
  check('a cinematic switch exists', setup.slowmo);
  check('an AI-cinematic switch exists', setup.aiSlowmo);
  check('the summary shows 100% + slow motion', !!setup.summary && setup.summary.includes('100%') && setup.summary.includes('慢镜头'), setup.summary);
  check('the options explain the 75% rule', setup.optionsText.includes('75%'), setup.optionsText);

  log('\n[3] slow mode: 75% world speed');
  const toggled = await cdp.evaluate(`(() => {
    const el = document.querySelector('[data-lobby-field="slowMode"]');
    el.checked = true;
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return {
      lobby: SF.App.project.lobby.slowMode,
      active: el.checked,
      text: (document.querySelector('.battle-options') || {}).textContent
    };
  })()`);
  log('  ' + JSON.stringify({ lobby: toggled.lobby, active: toggled.active }));
  check('the slow-mode switch writes the lobby value', toggled.lobby === true && toggled.active === true, toggled);
  check('the options explain the new 75% state', toggled.text.includes('本场时间流速 75%'), toggled.text);
  await cdp.evaluate("SF.BattleSetup.startTraining('char_newleaf'); true");
  await sleep(900);
  const slow = await cdp.evaluate(`(() => {
    const d = SF.Battle.debug(); d.skipCountdown(); d.advance(.3);
    return {
      base: d.engine.baseTimeScale, scale: d.engine.timeScale,
      slowMode: d.engine.slowMode,
      hud: (document.querySelector('#hudSpeed') || {}).textContent,
      cls: (document.querySelector('#hudSpeed') || {}).className
    };
  })()`);
  log('  ' + JSON.stringify(slow));
  check('slow mode base is 75%', slow.base === .75 && slow.scale === .75, slow);
  check('the HUD says 慢速模式 · 时间 75%', slow.hud && slow.hud.includes('慢速模式') && slow.hud.includes('75%'), slow.hud);
  await sleep(1500);
  await cdp.shot(path.join(OUT, 'shot-slowmode.png'));

  log('\n[4] skill close-up: 50%, dim stage, highlighted character');
  await cdp.evaluate(`(() => {
    const d = SF.Battle.debug();
    const e = d.engine;
    e.p1.x = 620; e.p1.y = 624; e.p1.grounded = true; e.p1.vx = 0; e.p1.vy = 0;
    e.p2.x = 1320; e.p2.y = 624; e.p2.startX = 1320; e.p2.startY = 624; e.p2.grounded = true;
    d.advance(.2);
    return true;
  })()`);
  await sleep(800);
  const skill = await cdp.evaluate(`(() => {
    const d = SF.Battle.debug();
    const e = d.engine;
    const preZoom = d.state.zoomScale;
    e.p1.cooldowns.skill1 = 0;
    e.tryCast(e.p1, 'skill1');
    d.advance(.12);
    return {
      scale: e.timeScale, cine: e.cinematicState(),
      hud: (document.querySelector('#hudSpeed') || {}).textContent,
      cls: (document.querySelector('#hudSpeed') || {}).className,
      boost: e.p1.newleafBoostUntil > e.time,
      preZoom
    };
  })()`);
  log('  ' + JSON.stringify(skill));
  check('skill cast drops the world to 50%', skill.scale === .5, skill.scale);
  check('the cinematic is active for the Newleaf Ninja', skill.cine.active && skill.cine.triggers[0].kind === 'skill', skill.cine);
  check('the HUD reports the slow-motion state', skill.hud && skill.hud.includes('慢镜头') && skill.hud.includes('50%'), skill.hud);
  check('the passive aura is up at the same time', skill.boost);
  await sleep(330);
  const framing = await cdp.evaluate(`(() => {
    const d = SF.Battle.debug();
    const e = d.engine;
    const S = d.state;
    const view = SF.Render.computeView(S.config.project, e.arena, {
      viewW: S.cssW, viewH: S.cssH, game: true,
      cameraX: S.camera, cameraY: S.camY, gameScale: S.zoomScale
    });
    const sx = (f) => view.offsetX + (f.x - view.camX) * view.scale;
    return {
      zoom: S.zoomScale,
      p1x: sx(e.p1), p2x: sx(e.p2), w: S.cssW,
      camera: S.camera
    };
  })()`);
  log('  framing: ' + JSON.stringify(framing));
  check('the camera only nudges in slightly (<= +10% zoom)', framing.zoom <= skill.preZoom * 1.1 + .01,
    `${skill.preZoom} -> ${framing.zoom}`);
  check('both fighters stay on screen during the close-up',
    framing.p1x > 10 && framing.p1x < framing.w - 10 && framing.p2x > 10 && framing.p2x < framing.w - 10,
    framing);
  await cdp.shot(path.join(OUT, 'shot-newleaf-skill-slowmo.png'));

  // blink close-up too
  const blink = await cdp.evaluate(`(() => {
    const d = SF.Battle.debug();
    d.advance(1.1);
    const e = d.engine;
    e.p1.dashCds.right = 0;
    const ok = e.tryDash(e.p1, 1);
    d.advance(.12);
    return { ok, scale: e.timeScale, kind: e.cinematicState().triggers[0] && e.cinematicState().triggers[0].kind };
  })()`);
  log('  blink: ' + JSON.stringify(blink));
  check('right blink also triggers the close-up', blink.ok && blink.scale === .5 && blink.kind === 'blink', blink);
  await sleep(330);
  await cdp.shot(path.join(OUT, 'shot-blink-slowmo.png'));

  log('\n[5] Newleaf ultimate rains knives from above');
  const ult = await cdp.evaluate(`(() => {
    const d = SF.Battle.debug();
    d.advance(1.1);
    const e = d.engine;
    e.p1.cooldowns.ultimate = 0;
    e.tryCast(e.p1, 'ultimate');
    e.updateBarrages(1 / 60);
    const first = e.projectiles.filter(p => p.skillKey === 'ultimate');
    const spawnTop = first.length > 0 && first.every(p => p.y < 0 && p.vy > 0);
    d.advance(.7);
    const knives = e.projectiles.filter(p => p.skillKey === 'ultimate');
    return {
      scale: e.timeScale,
      from: e.barrages[0] ? e.barrages[0].from : null,
      spawnTop,
      count: knives.length,
      allTop: knives.length > 0 && knives.every(p => p.y < e.arenaH * .75),
      minY: Math.min(...knives.map(p => p.y)), maxY: Math.max(...knives.map(p => p.y)),
      xs: knives.slice(0, 5).map(p => Math.round(p.x))
    };
  })()`);
  log('  ' + JSON.stringify(ult));
  check('the barrage is configured to fall from the top', ult.from === 'top', ult.from);
  check('150-knife ultimate spawns knives', ult.count > 5, ult.count);
  check('new knives spawn above the screen moving down', ult.spawnTop);
  check('all knives enter from the upper half', ult.allTop, ult.minY + '..' + ult.maxY);
  await sleep(300);
  await cdp.shot(path.join(OUT, 'shot-newleaf-ult.png'));
  await sleep(1600);
  await cdp.shot(path.join(OUT, 'shot-newleaf-ult-rain.png'));

  log('\n[6] 品粪师 ultimate: 10 s toxic state');
  await cdp.evaluate("SF.Battle.stop({ silent: true }); SF.BattleSetup.startTraining('char_dung'); true");
  await sleep(900);
  await cdp.evaluate(`(() => {
    const d = SF.Battle.debug();
    d.skipCountdown();
    d.advance(.3);
    const e = d.engine;
    e.p1.x = 900; e.p1.y = 624; e.p1.grounded = true;
    e.p2.x = 1120; e.p2.y = 624; e.p2.grounded = true;
    return true;
  })()`);
  await sleep(1600);
  const dung = await cdp.evaluate(`(() => {
    const d = SF.Battle.debug();
    const e = d.engine;
    e.p1.cooldowns.ultimate = 0;
    e.tryCast(e.p1, 'ultimate');
    d.advance(.4);
    const chip = document.querySelector('[data-fcard="f_p1"] .hud-status-row');
    return {
      ult: e.p1.ultUntil > e.time,
      remaining: e.p1.ultUntil - e.time,
      scale: e.timeScale,
      cinematic: e.cinematicState().active,
      chip: chip ? chip.textContent : null
    };
  })()`);
  log('  ' + JSON.stringify(dung));
  check('潜能爆发 is active for 10 seconds', dung.ult && dung.remaining > 9, dung.remaining);
  check('the HUD shows a 潜能爆发 chip', dung.chip && dung.chip.includes('潜能爆发'), dung.chip);
  check('the ultimate also gets a close-up', dung.cinematic);
  await sleep(300);
  await cdp.shot(path.join(OUT, 'shot-dung-ult.png'));
  await sleep(1600);
  await cdp.shot(path.join(OUT, 'shot-dung-ult-aura.png'));

  log('\n[7] editor slow-mo switches and the two new relics');
  await cdp.evaluate("SF.Battle.stop({ silent: true }); SF.App.go('fighters'); true");
  await sleep(700);
  const editor = await cdp.evaluate(`(() => {
    SF.App.project.ui.activeFighterId = 'char_newleaf';
    SF.Fighters.render();
    const tab = (id) => { const b = document.querySelector('[data-tab="' + id + '"]'); if (b) b.click(); };
    const fields = {};
    const fire = (el, checked) => {
      el.checked = checked;
      el.dispatchEvent(new Event('change', { bubbles: true }));
    };
    tab('normal');
    const normalEl = document.querySelector('[data-field="normal.slowmo"]');
    fields.normal = !!normalEl;
    if (normalEl) fire(normalEl, true);
    tab('skill1');
    const skillEl = document.querySelector('[data-field="skills.skill1.slowmo"]');
    fields.skill1 = !!skillEl;
    if (skillEl) fire(skillEl, false);
    tab('passive');
    const passiveEl = document.querySelector('[data-field="passive.slowmo"]');
    fields.passive = !!passiveEl;
    if (passiveEl) fire(passiveEl, false);
    if (passiveEl) passiveEl.scrollIntoView({ block: 'center' });
    const scroller = document.querySelector('.view-scroll');
    if (scroller) scroller.scrollTop = 240;
    const c = SF.App.project.characters.find(x => x.id === 'char_newleaf');
    const relicNames = SF.App.project.relics.filter(r => !r.sealed).map(r => r.name);
    return {
      fields, relicNames,
      values: { normal: c.normal.slowmo, skill1: c.skills.skill1.slowmo, passive: c.passive.slowmo }
    };
  })()`);
  log('  ' + JSON.stringify(editor));
  check('normal attack has a slow-mo switch', editor.fields.normal);
  check('each skill has a slow-mo switch', editor.fields.skill1);
  check('the passive has a slow-mo switch', editor.fields.passive);
  check('the switches really edit the character data',
    editor.values.normal === true && editor.values.skill1 === false && editor.values.passive === false,
    editor.values);
  check('锈蚀活塞 and 血符纹 are in the available relic pool', editor.relicNames.includes('锈蚀活塞') && editor.relicNames.includes('血符纹'), editor.relicNames);
  await cdp.shot(path.join(OUT, 'shot-editor-slowmo-switch.png'));

  log('\n[7b] the new switches survive a save + reload');
  await sleep(1300);
  await cdp.reload(3200);
  await sleep(1200);
  const savedSwitches = await cdp.evaluate(`(() => {
    const c = SF.App.project.characters.find(x => x.id === 'char_newleaf');
    return { normal: c.normal.slowmo, skill1: c.skills.skill1.slowmo, passive: c.passive.slowmo, version: SF.App.project.version };
  })()`);
  log('  ' + JSON.stringify(savedSwitches));
  check('normal attack keeps its enabled switch', savedSwitches.normal === true, savedSwitches.normal);
  check('skill 1 keeps its disabled switch', savedSwitches.skill1 === false, savedSwitches.skill1);
  check('the passive keeps its disabled switch', savedSwitches.passive === false, savedSwitches.passive);

  log('\n[8] a v12 save opens with edited values intact');
  await cdp.evaluate(`(() => {
    const p = JSON.parse(JSON.stringify(SF.App.project));
    p.version = 12;
    const lan = p.characters.find(c => c.id === 'char_lan');
    lan.hp = 200;
    const shi = p.characters.find(c => c.id === 'char_shi');
    shi.hp = 260;
    shi.name = '我改过的蚀';
    const leaf = p.characters.find(c => c.id === 'char_newleaf');
    delete leaf.skills.ultimate.barrageFrom;
    p.relics = p.relics.filter(r => r.id !== 'relic_piston' && r.id !== 'relic_bloodrune');
    localStorage.setItem(SF.DATA.STORAGE_KEY, JSON.stringify(p));
    return true;
  })()`);
  await cdp.reload(3400);
  await sleep(1400);
  const migrated = await cdp.evaluate(`(() => {
    const p = SF.App.project;
    const by = (id) => p.characters.find(c => c.id === id);
    return {
      version: p.version,
      lanHp: by('char_lan').hp,
      shiHp: by('char_shi').hp,
      shiName: by('char_shi').name,
      leafFrom: by('char_newleaf').skills.ultimate.barrageFrom,
      relics: p.relics.filter(r => r.id === 'relic_piston' || r.id === 'relic_bloodrune').map(r => r.name),
      hpAll: p.characters.map(c => c.hp)
    };
  })()`);
  log('  ' + JSON.stringify(migrated));
  check('the stored v12 save becomes v13', migrated.version === 13, migrated.version);
  check('an untouched default HP becomes 300', migrated.lanHp === 300, migrated.lanHp);
  check('the player-edited 260 HP is preserved', migrated.shiHp === 260, migrated.shiHp);
  check('the player-edited name is preserved', migrated.shiName === '我改过的蚀', migrated.shiName);
  check('the ninja ultimate migrates to the top', migrated.leafFrom === 'top', migrated.leafFrom);
  check('the two new relics are added to the save', migrated.relics.length === 2, migrated.relics);

  log('\n[9] console errors');
  check('no page errors were raised', cdp.errors.length === 0, cdp.errors.join(' | '));

  log(failures === 0 ? '\nALL V13 BROWSER CHECKS PASSED' : `\n${failures} BROWSER CHECK(S) FAILED`);
  fs.writeFileSync(path.join(OUT, 'browser-check-out.txt'), lines.join('\n'), 'utf8');
  cdp.close();
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  lines.push('ERROR ' + (e && e.stack || e));
  fs.writeFileSync(path.join(OUT, 'browser-check-out.txt'), lines.join('\n'), 'utf8');
  console.error(e.stack || e);
  process.exit(1);
});
