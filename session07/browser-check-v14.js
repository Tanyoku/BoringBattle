/* Session07 browser verification for v14: 矢量之王 editor, battlefield visuals,
   HUD dimension counter, pulse beam and the two new relics.
   Run: node session07/browser-check-v14.js */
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
  await cdp.reload(3400);
  await sleep(1400);

  log('[1] fresh boot on the v14 sample');
  const boot = await cdp.evaluate(`(() => ({
    ready: !!(window.SF && SF.App && SF.App.project),
    version: SF.App.project.version,
    chars: SF.App.project.characters.length,
    vector: SF.App.project.characters.find(c => c.id === 'char_vector') ? {
      name: SF.App.project.characters.find(c => c.id === 'char_vector').name,
      form: SF.App.project.characters.find(c => c.id === 'char_vector').form
    } : null,
    relics: SF.App.project.relics.filter(r => r.id === 'relic_pocketpulse' || r.id === 'relic_liquidnitrogen').map(r => r.name),
    rail: (document.querySelector('.rail-version') || {}).textContent
  }))()`);
  log('  ' + JSON.stringify(boot));
  check('the app boots at v14', boot.ready && boot.version === 14, boot.version);
  check('eight default fighters including Vector King', boot.chars === 8 && boot.vector && boot.vector.name === '矢量之王', boot);
  check('Vector King uses the new vector form', boot.vector && boot.vector.form === 'vector');
  check('both new relics are in the pool', boot.relics.includes('袖珍脉冲') && boot.relics.includes('便携式液氮'), boot.relics);
  check('the rail shows 0.9.14', boot.rail && boot.rail.includes('0.9.14'), boot.rail);

  log('\n[2] character editor exposes the new form and pulse skill');
  await cdp.evaluate(`(() => {
    SF.App.project.ui.activeFighterId = 'char_vector';
    SF.App.go('fighters');
    return true;
  })()`);
  await sleep(900);
  const editor = await cdp.evaluate(`(() => ({
    name: (document.querySelector('[data-field="name"]') || {}).value,
    activeForm: (document.querySelector('.choice-card[data-form].is-active') || {}).getAttribute ? document.querySelector('.choice-card[data-form].is-active').getAttribute('data-form') : null,
    vectorCard: !!document.querySelector('.choice-card[data-form="vector"]'),
    preview: !!document.querySelector('.fighter-preview canvas, #fighterPreview, canvas'),
    tabText: (document.querySelector('.editor-tabs') || {}).textContent
  }))()`);
  log('  ' + JSON.stringify(editor));
  check('the editor opens 矢量之王', editor.name === '矢量之王', editor.name);
  check('the vector form is selectable and active', editor.vectorCard && editor.activeForm === 'vector', editor);
  await cdp.shot(path.join(OUT, 'shot-vector-editor.png'));

  const skillTab = await cdp.evaluate(`(() => {
    const tab = document.querySelector('[data-tab="skill1"]');
    if (tab) tab.click();
    return true;
  })()`);
  await sleep(650);
  const skillEditor = await cdp.evaluate(`(() => ({
    body: (document.querySelector('#fighterTabBody') || {}).textContent || '',
    activeShape: (document.querySelector('.choice-card[data-shape].is-active') || {}).getAttribute ? document.querySelector('.choice-card[data-shape].is-active').getAttribute('data-shape') : null,
    pulseCard: !!document.querySelector('.choice-card[data-shape="pulse"]'),
    formCards: document.querySelectorAll('.choice-card[data-form]').length
  }))()`);
  log('  ' + JSON.stringify({ activeShape: skillEditor.activeShape, pulseCard: skillEditor.pulseCard, hasText: skillEditor.body.includes('矢量脉冲') }));
  check('skill 1 is the 矢量脉冲 shape', skillEditor.activeShape === 'pulse' && skillEditor.pulseCard);
  check('the editor explains the beam', skillEditor.body.includes('光束') && skillEditor.body.includes('不可被击落'), skillEditor.body.slice(0, 200));
  await cdp.shot(path.join(OUT, 'shot-vector-skill-editor.png'));

  const normalTab = await cdp.evaluate(`(() => {
    const tab = document.querySelector('[data-tab="normal"]');
    if (tab) tab.click();
    return true;
  })()`);
  await sleep(650);
  const normalEditor = await cdp.evaluate(`(() => {
    const body = (document.querySelector('#fighterTabBody') || {}).textContent || '';
    return {
      text: body.slice(0, 220),
      dimensionNote: body.includes('被动「矢量维数」决定实际弹道数'),
      oneDimDps: body.includes('理论 DPS · 1 维'),
      shape: (document.querySelector('[data-field="normal.projectileShape"]') || {}).value
    };
  })()`);
  log('  ' + JSON.stringify({ dimensionNote: normalEditor.dimensionNote, oneDimDps: normalEditor.oneDimDps, shape: normalEditor.shape }));
  check('the normal tab explains the dimension volley', normalEditor.dimensionNote && normalEditor.oneDimDps, normalEditor.text);
  check('the normal attack uses the vector ray shape', normalEditor.shape === 'vector', normalEditor.shape);
  await cdp.shot(path.join(OUT, 'shot-vector-normal-editor.png'));

  log('\n[3] relic editor shows 袖珍脉冲 and 便携式液氮');
  await cdp.evaluate(`(() => {
    SF.App.project.ui.activeRelicId = 'relic_pocketpulse';
    SF.App.go('relics');
    return true;
  })()`);
  await sleep(900);
  const relicEditor = await cdp.evaluate(`(() => {
    const text = document.body.textContent;
    return {
      pocket: text.includes('袖珍脉冲'),
      nitro: text.includes('便携式液氮'),
      pocketDesc: text.includes('初始矢量维数 +1'),
      nitroDesc: text.includes('大招冷却缩短 30%')
    };
  })()`);
  log('  ' + JSON.stringify(relicEditor));
  check('袖珍脉冲 exists with its description', relicEditor.pocket && relicEditor.pocketDesc, relicEditor);
  check('便携式液氮 exists with its description', relicEditor.nitro && relicEditor.nitroDesc, relicEditor);
  await cdp.shot(path.join(OUT, 'shot-vector-relics.png'));

  log('\n[4] training: HUD dimension counter under the cooldown bar');
  await cdp.evaluate(`(() => {
    SF.App.project.lobby.mode = 'training';
    SF.App.project.lobby.p1CharId = 'char_vector';
    SF.App.project.lobby.p1Relics = ['relic_pocketpulse', 'relic_liquidnitrogen'];
    SF.BattleSetup.startTraining('char_vector');
    return true;
  })()`);
  await sleep(1000);
  const hud = await cdp.evaluate(`(() => {
    const d = SF.Battle.debug();
    d.skipCountdown();
    d.advance(.4);
    const e = d.engine;
    e.p1.x = 600; e.p1.y = 624; e.p1.grounded = true; e.p1.vx = 0; e.p1.vy = 0;
    e.p2.startX = 1070; e.p2.startY = 624; e.p2.x = 1070; e.p2.y = 624;
    d.advance(.1);
    const row = document.querySelector('[data-vector-fighter]');
    return {
      dim: e.p1.vectorDim,
      rowText: row ? row.textContent.replace(/\\s+/g, ' ').trim() : null,
      rowHtml: row ? row.innerHTML.slice(0, 220) : null,
      underMoves: !!(row && row.previousElementSibling && row.previousElementSibling.classList.contains('hud-moves')),
      p1: { name: e.p1.char.name, hp: e.p1.hp },
      phase: e.phase
    };
  })()`);
  log('  ' + JSON.stringify(hud));
  check('袖珍脉冲 starts the battle at dimension 2', hud.dim === 2, hud.dim);
  check('矢量维数 is rendered under the cooldown bar', hud.underMoves && hud.rowText && hud.rowText.includes('矢量维数') && hud.rowText.includes('×2'), hud);
  await sleep(500);
  await cdp.shot(path.join(OUT, 'shot-vector-hud.png'));

  log('\n[5] normal attack fires two parallel vector rays');
  const rays = await cdp.evaluate(`(() => {
    const d = SF.Battle.debug();
    const e = d.engine;
    e.p1.facing = 1;
    e.p1.cooldowns.normal = 0;
    e.tryNormal(e.p1);
    d.advance(.22);
    const list = e.projectiles.filter(p => p.normal && p.shape === 'vector');
    return {
      count: list.length,
      ys: list.map(p => Math.round(p.y)),
      xs: list.map(p => Math.round(p.x)),
      damage: list.map(p => p.damage),
      p1Dim: e.p1.vectorDim
    };
  })()`);
  log('  ' + JSON.stringify(rays));
  check('two rays spawn at dimension 2', rays.count === 2, rays.count);
  check('the rays are parallel lanes', new Set(rays.ys).size === 2 && Math.abs(rays.xs[0] - rays.xs[1]) <= 2, rays);
  check('each ray books 8 damage separately', rays.damage.every(d => d === 8), rays.damage);
  await cdp.shot(path.join(OUT, 'shot-vector-rays.png'));

  log('\n[6] pulse beam: wide, multi-hit, forward knockback');
  const pulse = await cdp.evaluate(`(() => {
    const d = SF.Battle.debug();
    const e = d.engine;
    e.cinematicEnabled = false;
    e.cinematicTriggers = [];
    e.timeScale = e.baseTimeScale;
    e.p2.startX = 1020; e.p2.startY = 624; e.p2.x = 1020; e.p2.y = 624;
    e.p1.x = 480; e.p1.y = 624; e.p1.grounded = true; e.p1.vx = 0; e.p1.vy = 0;
    e.p1.facing = 1;
    e.p1.cooldowns.skill1 = 0;
    const before = e.p1.stats.damageBySlot.skill1 || 0;
    e.tryCast(e.p1, 'skill1');
    d.advance(.14);
    const beam = e.projectiles.find(p => p.beam);
    const frontAtShot = beam ? Math.round(beam.front) : 0;
    d.advance(.3);
    return {
      beam: beam ? {
        width: beam.beamWidth, length: beam.beamLength, frontAtShot,
        breakable: beam.destructible, dir: beam.beamDir
      } : null,
      dmg: (e.p1.stats.damageBySlot.skill1 || 0) - before,
      alive: e.projectiles.some(p => p.beam),
      hudDim: e.p1.vectorDim
    };
  })()`);
  log('  ' + JSON.stringify(pulse));
  check('the beam is wide and long', pulse.beam && pulse.beam.width >= 40 && pulse.beam.length >= 2000, pulse.beam);
  check('the beam is unbreakable', pulse.beam && pulse.beam.breakable === false);
  check('it lands several damage ticks', pulse.dmg >= 24, pulse.dmg);
  check('the beam is still alive on the training dummy', pulse.alive);
  await cdp.shot(path.join(OUT, 'shot-vector-pulse.png'));

  log('\n[7] 矢量升维: dimension +1, homing window and battlefield overlay');
  const ult = await cdp.evaluate(`(() => {
    const d = SF.Battle.debug();
    const e = d.engine;
    e.p1.x = 560; e.p1.y = 624; e.p2.startX = 1060; e.p2.startY = 624; e.p2.x = 1060; e.p2.y = 624;
    e.p1.cooldowns.ultimate = 0;
    const before = e.p1.vectorDim;
    e.tryCast(e.p1, 'ultimate');
    d.advance(.25);
    const row = document.querySelector('[data-vector-fighter]');
    const ultCell = document.querySelector('.hud-skill[data-slot="ultimate"] .hs-cd');
    return {
      before, after: e.p1.vectorDim,
      ultUntil: +(e.p1.vectorUltUntil - e.time).toFixed(2),
      ultCd: +e.p1.cooldowns.ultimate.toFixed(2),
      hudUltHeight: ultCell ? parseFloat(ultCell.style.height) : null,
      rowText: row ? row.textContent.replace(/\\s+/g, ' ').trim() : null,
      rowUlt: row ? row.classList.contains('is-ult') : false,
      chip: [...document.querySelectorAll('.st-chip')].map(x => x.textContent).filter(Boolean),
      wash: !!e.fighters.find(f => f.vectorUltUntil > e.time)
    };
  })()`);
  log('  ' + JSON.stringify(ult));
  check('the ultimate raises dimension from 2 to 3', ult.before === 2 && ult.after === 3, ult);
  check('the HUD counter follows immediately', ult.rowText && ult.rowText.includes('×3'), ult.rowText);
  check('the HUD gets the 矢量升维 chip and glow', ult.chip.includes('矢量升维') && ult.rowUlt, ult.chip);
  check('the homing window has ~9.75 s left', ult.ultUntil > 9 && ult.ultUntil <= 10, ult.ultUntil);
  check('便携式液氮 makes the ultimate cooldown 16.8 s', ult.ultCd > 16.3 && ult.ultCd <= 16.8, ult.ultCd);
  check('the ultimate cooldown sweep starts full', ult.hudUltHeight > 95, ult.hudUltHeight);
  await sleep(450);
  await cdp.shot(path.join(OUT, 'shot-vector-ult.png'));

  log('\n[8] 矢量加护: 40 shield + 50% speed + 2 s');
  const guard = await cdp.evaluate(`(() => {
    const d = SF.Battle.debug();
    const e = d.engine;
    e.p1.cooldowns.skill2 = 0;
    d.advance(1.2);
    e.tryCast(e.p1, 'skill2');
    d.advance(.05);
    const chip = [...document.querySelectorAll('.st-chip')].map(x => x.textContent).filter(Boolean);
    return {
      shield: e.p1.shield, speed: e.p1.speedAmount,
      remain: +(e.p1.speedUntil - e.time).toFixed(2),
      haste: e.p1.hasteUntil > e.time,
      chip
    };
  })()`);
  log('  ' + JSON.stringify(guard));
  check('the shield is 40', guard.shield === 40, guard.shield);
  check('the speed buff is +50% for ~2 s', guard.speed === 50 && guard.remain > 1.8 && guard.remain <= 2, guard);
  check('no hidden attack-speed buff', guard.haste === false);
  check('the HUD shows the shield and 矢量加速', guard.chip.some(x => x.includes('护盾 40')) && guard.chip.includes('矢量加速'), guard.chip);
  await cdp.shot(path.join(OUT, 'shot-vector-guard.png'));

  log('\n[9] no runtime errors');
  const errors = cdp.errors.filter((e) => e && !/favicon/i.test(e));
  check('no console exceptions during the run', errors.length === 0, errors.slice(0, 5));

  log('\n' + (failures ? 'FAILURES: ' + failures : 'ALL V14 BROWSER CHECKS PASSED'));
  fs.writeFileSync(path.join(OUT, 'browser-check-out.txt'), lines.join('\n') + '\n');
  await cdp.close();
  process.exit(failures ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  fs.writeFileSync(path.join(OUT, 'browser-check-out.txt'), lines.join('\n') + '\nERROR: ' + (err && err.stack || err) + '\n');
  process.exit(1);
});
