/* Session06 (v13): time flow / cinematic slow-motion, slow mode, 300 HP,
   Newleaf + filth ultimate clarity, self-damage rules and the two new relics.
   Run: node session06/test-v13.js */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const gameDir = path.resolve(__dirname, '..');
const context = { window: {}, console };
vm.createContext(context);
for (const file of ['js/data.js', 'js/engine.js']) {
  vm.runInContext(fs.readFileSync(path.join(gameDir, file), 'utf8'), context, { filename: file });
}
const SF = context.window.SF;
const D = SF.DATA;
const E = SF.Engine;
const GROUND = 624;

let failures = 0;
function check(label, condition, detail) {
  if (condition) console.log('  ok   ' + label);
  else { failures++; console.log('  FAIL ' + label + (detail !== undefined ? '  -> ' + detail : '')); }
}
const near = (a, b, eps) => Math.abs(a - b) <= (eps == null ? 1e-6 : eps);

function makeGame(p1, p2, opts) {
  p1 = p1 || {};
  p2 = p2 || {};
  opts = opts || {};
  const g = new E.Game({
    project: p1.project || p2.project || D.sampleProject(),
    mode: 'duel', duration: 600,
    difficulty: 'normal', minionLevel: 'none', arenaId: 'arena_plain',
    slowMode: !!opts.slowMode,
    slowmo: opts.slowmo !== false,
    aiSlowmo: !!opts.aiSlowmo,
    p1: { charId: p1.charId || 'char_lan', relicIds: p1.relicIds || [], human: true, label: 'P1' },
    p2: { charId: p2.charId || 'char_lan', relicIds: p2.relicIds || [], human: true, label: 'P2' }
  });
  g.startFight();
  g.p1.ai = false; g.p2.ai = false;
  g.p1.x = 700; g.p1.y = GROUND; g.p1.grounded = true; g.p1.vx = 0; g.p1.vy = 0;
  g.p2.x = 1120; g.p2.y = GROUND; g.p2.grounded = true; g.p2.vx = 0; g.p2.vy = 0;
  g.p2.invulnUntil = 0;
  g.p2.hp = 9999; g.p2.maxHp = 9999;
  return g;
}

console.log('\n[1] data: version, health pool, slow-mo switches, relics');
{
  const p = D.sampleProject();
  check('project version is 13', p.version === 13, p.version);
  const roster = p.characters.filter((c) => c.id !== 'char_dummy');
  const avg = roster.reduce((n, c) => n + c.hp, 0) / roster.length;
  check('the default roster averages ~300 HP (' + avg.toFixed(1) + ')', avg >= 290 && avg <= 310, avg);
  check('every default fighter is near 300', roster.every((c) => c.hp >= 280 && c.hp <= 335), roster.map((c) => c.hp).join(','));
  check('new characters start at 300 HP too', D.blankProject().characters[0].hp === 300, D.blankProject().characters[0].hp);
  check('normal attacks are opt-in for slow-mo', p.characters.every((c) => c.normal.slowmo === false));
  check('skills default to slow-mo on', p.characters.every((c) => c.skills.skill1.slowmo !== false && c.skills.ultimate.slowmo !== false));
  check('passives default to slow-mo on', p.characters.every((c) => c.passive.slowmo !== false));
  check('slow mode + cinematic ship in the lobby', p.lobby.slowMode === false && p.lobby.slowmo === true);
  const ninjaUlt = p.characters.find((c) => c.id === 'char_newleaf').skills.ultimate;
  check('the ninja ultimate falls from the top', ninjaUlt.barrageFrom === 'top', ninjaUlt.barrageFrom);
  check('piston exists: +40% attack speed and 5 self damage',
    (() => { const r = p.relics.find((x) => x.id === 'relic_piston'); return r && r.mods.some((m) => m.id === 'atkSpeed' && m.value === 40) && r.mods.some((m) => m.id === 'normalSelfDamage' && m.value === 5); })());
  check('blood rune exists: on-cast heal 4',
    (() => { const r = p.relics.find((x) => x.id === 'relic_bloodrune'); return r && r.trigger === 'onCast' && r.mods.some((m) => m.id === 'castHeal' && m.value === 4); })());
}

console.log('\n[2] normal tempo is 100%, cinematic drops to exactly 50%');
{
  const g = makeGame();
  check('base time scale is 1', g.baseTimeScale === 1 && g.timeScale === 1, `${g.baseTimeScale}/${g.timeScale}`);
  g.p1.cooldowns.skill1 = 0;
  g.tryCast(g.p1, 'skill1');
  check('casting a skill starts a cinematic', g.hasActiveCinematic() && g.timeScale === .5, g.timeScale);
  const entry = g.cinematicState().triggers[0];
  check('the entry lasts one real second', entry && entry.remaining > .99 && entry.remaining <= 1, entry && entry.remaining);
  check('the entry names the skill', entry && entry.kind === 'skill' && entry.label === g.p1.char.skills.skill1.name, entry && entry.label);
  // game time advances at half speed while the trigger is active
  g.cinematicTriggers = [];
  g.timeScale = 1;
  g.triggerCinematic(g.p1, 'skill', { slot: 'skill1', label: '测试', color: '#fff' });
  const t0 = g.time;
  for (let i = 0; i < 30; i++) g.update(1 / 60);
  const spent = g.time - t0;
  check('30 real frames advance ~0.25 s of game time', near(spent, .25, .03), spent.toFixed(3));
  for (let i = 0; i < 40; i++) g.update(1 / 60);
  check('the world returns to 100% after the close-up', g.timeScale === 1 && !g.hasActiveCinematic(), `${g.timeScale}/${g.hasActiveCinematic()}`);
}

console.log('\n[3] simultaneous triggers refresh, never stack');
{
  const g = makeGame();
  g.triggerCinematic(g.p1, 'blink', { label: '左瞬闪', color: '#aaf' });
  for (let i = 0; i < 30; i++) g.update(1 / 60);
  g.triggerCinematic(g.p2, 'skill', { slot: 'skill1', label: '对手技能', color: '#faa' });
  check('two fighters still mean 50%, not 25%', g.timeScale === .5, g.timeScale);
  check('both close-ups are tracked', g.cinematicState().triggers.length === 2, g.cinematicState().triggers.length);
  for (let i = 0; i < 35; i++) g.update(1 / 60);
  check('the first trigger expires while the refreshed one continues', g.timeScale === .5 && g.cinematicState().triggers.length === 1, `${g.timeScale}/${g.cinematicState().triggers.length}`);
  for (let i = 0; i < 40; i++) g.update(1 / 60);
  check('the last trigger also expires', g.timeScale === 1 && g.cinematicState().triggers.length === 0);
  // refreshing the same fighter does not add a second entry
  const g2 = makeGame();
  g2.triggerCinematic(g2.p1, 'blink', { label: '左瞬闪', color: '#aaf' });
  for (let i = 0; i < 30; i++) g2.update(1 / 60);
  g2.triggerCinematic(g2.p1, 'blink', { label: '右瞬闪', color: '#aaf' });
  check('same fighter keeps one entry and refreshes it', g2.cinematicState().triggers.length === 1 && g2.cinematicState().triggers[0].label === '右瞬闪', JSON.stringify(g2.cinematicState().triggers));
}

console.log('\n[4] blink / skill / passive / normal switches');
{
  const g = makeGame();
  check('right blink triggers a close-up', g.tryDash(g.p1, 1) && g.cinematicState().triggers[0].kind === 'blink', g.cinematicState().triggers[0]);
  const g2 = makeGame();
  g2.p1.y = 200; g2.p1.grounded = false;
  check('down blink triggers a close-up', g2.tryDashDown(g2.p1) && g2.cinematicState().triggers[0].label === '下瞬闪', g2.cinematicState().triggers[0]);
  const g3 = makeGame();
  g3.p1.char.skills.skill1.slowmo = false;
  g3.p1.cooldowns.skill1 = 0;
  g3.tryCast(g3.p1, 'skill1');
  check('a skill with its close-up switch off does not slow time', !g3.hasActiveCinematic(), g3.cinematicState().triggers);
  const g4 = makeGame();
  g4.p1.char.normal.slowmo = false;
  g4.p1.cooldowns.normal = 0;
  g4.tryNormal(g4.p1);
  check('normal attack is silent by default', !g4.hasActiveCinematic());
  g4.p1.char.normal.slowmo = true;
  g4.p1.cooldowns.normal = 0;
  g4.tryNormal(g4.p1);
  check('normal attack triggers when its switch is on', g4.cinematicState().triggers[0] && g4.cinematicState().triggers[0].kind === 'normal', g4.cinematicState().triggers[0]);
  const g5 = makeGame();
  g5.hitFighter(g5.p1, g5.p2, 5, { slot: 'normal' });
  check('a passive trigger starts a close-up', g5.cinematicState().triggers[0] && g5.cinematicState().triggers[0].kind === 'passive', g5.cinematicState().triggers[0]);
  const g6 = makeGame();
  g6.p1.char.passive.slowmo = false;
  g6.hitFighter(g6.p1, g6.p2, 5, { slot: 'normal' });
  check('the passive switch can turn it off', !g6.hasActiveCinematic());
  const g7 = makeGame({ charId: 'char_newleaf' });
  g7.p1.cooldowns.skill1 = 0;
  g7.tryCast(g7.p1, 'skill1');
  check('a skill keeps priority over its on-cast passive', g7.cinematicState().triggers[0].kind === 'skill' && g7.cinematicState().triggers[0].label === '五把飞刀', g7.cinematicState().triggers[0]);
}

console.log('\n[5] slow mode runs at 75%');
{
  const g = makeGame(null, null, { slowMode: true });
  check('slow mode base is 0.75', g.baseTimeScale === .75 && g.timeScale === .75, g.timeScale);
  g.update(1 / 60);
  const t0 = g.time; g.update(1 / 60);
  check('the world clock advances 0.75x', near(g.time - t0, .75 / 60, 1e-6), (g.time - t0).toFixed(5));
  g.triggerCinematic(g.p1, 'blink', { label: '左瞬闪', color: '#fff' });
  check('a close-up still drops to exactly 50%', g.timeScale === .5, g.timeScale);
  const off = makeGame(null, null, { slowMode: true, slowmo: false });
  off.triggerCinematic(off.p1, 'blink', { label: 'x', color: '#fff' });
  check('the global cinematic switch disables triggers', !off.hasActiveCinematic() && off.timeScale === .75, `${off.timeScale}/${off.hasActiveCinematic()}`);
  check('snapshots expose time flow and cinematic state', (() => {
    const s = g.snapshot();
    return s.baseTimeScale === .75 && s.timeScale === .5 && s.cinematic.active === true && s.cinematic.triggers.length === 1;
  })());
}

console.log('\n[6] self damage ignores invincibility but respects damage reduction');
{
  const g = makeGame();
  g.p1.invulnUntil = g.time + 99;
  g.p1.hp = 300;
  const lost = g.damageSelf(g.p1, 10, { source: 'test' });
  check('self damage ignores invincibility', near(lost, 10, 1e-6) && near(g.p1.hp, 290, 1e-6), `${lost}/${g.p1.hp}`);
  const p = D.sampleProject();
  p.characters.find((c) => c.id === 'char_lan').passive = {
    name: '铁皮', desc: '', trigger: 'always', interval: 8, slowmo: true,
    mods: [{ id: 'dr', value: 60 }]
  };
  const g2 = makeGame({ project: p });
  g2.p1.invulnUntil = g2.time + 99;
  g2.p1.hp = 300;
  const lost2 = g2.damageSelf(g2.p1, 30, { source: 'test' });
  const expected = 30 * (1 - D.drPercent(60) / 100);
  check('damage reduction curbs self damage', near(lost2, expected, .01), `${lost2.toFixed(2)} vs ${expected.toFixed(2)}`);
  const p2 = D.sampleProject();
  p2.characters.find((c) => c.id === 'char_lan').skills.skill1.mods = [{ id: 'selfDamage', value: 30 }];
  const g3 = makeGame({ project: p2 });
  g3.p1.invulnUntil = g3.time + 99;
  g3.p1.hp = 300;
  g3.p1.cooldowns.skill1 = 0;
  g3.tryCast(g3.p1, 'skill1');
  check('a skill self-damage term lands through invincibility', near(g3.p1.hp, 270, .01), g3.p1.hp);
  g3.p1.hp = 2;
  g3.p1.cooldowns.skill1 = 0;
  g3.tryCast(g3.p1, 'skill1');
  check('self damage never kills', g3.p1.hp === 1, g3.p1.hp);
  const pShield = D.sampleProject();
  pShield.characters.find((c) => c.id === 'char_lan').passive = {
    name: '护盾膜', desc: '', trigger: 'always', interval: 8, slowmo: true,
    mods: [{ id: 'shieldDr', value: 50 }]
  };
  const g4 = makeGame({ project: pShield });
  g4.p1.hp = 300;
  g4.p1.shield = 40;
  const lostShield = g4.damageSelf(g4.p1, 10, { source: 'test' });
  check('shield-gated damage reduction also applies', near(lostShield, 5, 1e-6) && near(g4.p1.shield, 40, 1e-6), `${lostShield}/${g4.p1.shield}`);
}

console.log('\n[7] 锈蚀活塞: +40% attack speed, 5 HP per normal attack');
{
  const g = makeGame({ relicIds: ['relic_piston'] });
  check('the engine sees +40% attack speed', g.p1.static.atkSpeedPct === 40, g.p1.static.atkSpeedPct);
  const baseCd = 1 / Math.max(.15, g.p1.char.normal.attackSpeed);
  const expectedCd = 1 / Math.max(.15, g.p1.char.normal.attackSpeed * 1.4);
  g.p1.hp = 200;
  g.p1.invulnUntil = g.time + 99;
  g.p1.cooldowns.normal = 0;
  g.tryNormal(g.p1);
  check('every normal attack pays 5 HP', near(g.p1.hp, 195, 1e-6), g.p1.hp);
  check('and the attack is 40% faster', near(g.p1.cooldowns.normal, expectedCd, 1e-6), `${g.p1.cooldowns.normal} vs ${expectedCd} (base ${baseCd})`);
  g.p1.hp = 1;
  g.p1.cooldowns.normal = 0;
  g.tryNormal(g.p1);
  check('the piston cannot kill its owner', g.p1.hp === 1, g.p1.hp);
}

console.log('\n[8] 血符纹: +4 HP after a skill, not after a blink');
{
  const g = makeGame({ relicIds: ['relic_bloodrune'] });
  g.p1.hp = 200;
  g.p1.cooldowns.skill1 = 0;
  g.tryCast(g.p1, 'skill1');
  check('casting a skill heals 4', near(g.p1.hp, 204, 1e-6), g.p1.hp);
  const before = g.p1.hp;
  g.p1.dashCds.right = 0;
  g.tryDash(g.p1, 1);
  check('blink is not a skill and does not heal', near(g.p1.hp, before, 1e-6), g.p1.hp - before);
  g.p1.hp = g.p1.maxHp - 1;
  g.p1.cooldowns.skill2 = 0;
  g.tryCast(g.p1, 'skill2');
  check('healing is capped at max HP', g.p1.hp === g.p1.maxHp, g.p1.hp);
}

console.log('\n[9] Newleaf passive and top-down ultimate');
{
  const g = makeGame({ charId: 'char_newleaf' });
  g.p1.cooldowns.skill1 = 0;
  const hp0 = g.p1.hp;
  g.tryCast(g.p1, 'skill1');
  check('御剑加速 marks a long, visible buff', g.p1.newleafBoostUntil > g.time + 2, g.p1.newleafBoostUntil - g.time);
  check('御剑加速 still grants the speed boost', g.p1.speedUntil > g.time && g.p1.speedAmount === 80, `${g.p1.speedUntil - g.time}/${g.p1.speedAmount}`);
  check('the aura survives the snapshot', g.snapshot().fighters[0].newleafBoostUntil > g.time);
  g.p1.cooldowns.ultimate = 0;
  g.tryCast(g.p1, 'ultimate');
  const barrage = g.barrages[0];
  check('the ultimate creates a top-down barrage', barrage && barrage.from === 'top', barrage && barrage.from);
  g.updateBarrages(1 / 60);
  const shots = g.projectiles.filter((p) => p.skillKey === 'ultimate');
  check('the first knives spawn above the screen', shots.length === 1 && shots[0].y < 0 && shots[0].vy > 0, shots[0] && `${shots[0].x},${shots[0].y},${shots[0].vy}`);
  check('the camera can still see them coming down', shots.length === 1 && shots[0].x >= 0 && shots[0].x <= g.arenaW, shots[0] && shots[0].x);
}

console.log('\n[10] 品粪师 ultimate state is visible in the snapshot');
{
  const g = makeGame({ charId: 'char_dung' });
  g.p1.cooldowns.ultimate = 0;
  g.tryCast(g.p1, 'ultimate');
  check('潜能爆发 runs for 10 s', g.p1.ultUntil > g.time + 9.5, g.p1.ultUntil - g.time);
  check('the HUD state is snapshot for the guest', g.snapshot().fighters[0].ultUntil > g.time);
  check('the skill cast also triggers a close-up', g.hasActiveCinematic());
}

console.log('\n[11] v12 save migration keeps edited values');
{
  const old = D.sampleProject();
  old.version = 12;
  const lan = old.characters.find((c) => c.id === 'char_lan');
  lan.hp = 200;
  const ronin = old.characters.find((c) => c.id === 'char_ronin');
  ronin.hp = 205;
  const leaf = old.characters.find((c) => c.id === 'char_newleaf');
  leaf.skills.ultimate.barrageFrom = undefined;
  old.relics = old.relics.filter((r) => !['relic_piston', 'relic_bloodrune'].includes(r.id));
  const edited = D.clone(lan);
  edited.id = 'char_custom';
  edited.name = '我自己调过血量的角色';
  edited.hp = 480;
  edited.normal.slowmo = undefined;
  edited.passive.slowmo = undefined;
  old.characters.push(edited);
  const p = D.normalizeProject(old);
  check('migration bumps the project to v13', p.version === 13, p.version);
  check('untouched default HP rises to ~300', p.characters.find((c) => c.id === 'char_lan').hp === 300 && p.characters.find((c) => c.id === 'char_ronin').hp === 300);
  check('an edited HP value is not rewritten', p.characters.find((c) => c.id === 'char_custom').hp === 480, p.characters.find((c) => c.id === 'char_custom').hp);
  check('the ninja ultimate migrates to the top', p.characters.find((c) => c.id === 'char_newleaf').skills.ultimate.barrageFrom === 'top');
  check('both v13 relics are added', ['relic_piston', 'relic_bloodrune'].every((id) => p.relics.some((r) => r.id === id)));
  check('old saves get slow-mo switches with safe defaults',
    p.characters.find((c) => c.id === 'char_custom').normal.slowmo === false
    && p.characters.find((c) => c.id === 'char_custom').skills.skill1.slowmo === true
    && p.characters.find((c) => c.id === 'char_custom').passive.slowmo === true);
  // second normalization is idempotent
  const again = D.normalizeProject(p);
  check('reopening does not duplicate v13 relics', again.relics.filter((r) => r.id === 'relic_piston').length === 1 && again.relics.filter((r) => r.id === 'relic_bloodrune').length === 1);
  check('reopening does not raise edited HP again', again.characters.find((c) => c.id === 'char_custom').hp === 480);
}

console.log('\n[12] an edited default HP is preserved on a real v12 save');
{
  const old = D.sampleProject();
  old.version = 12;
  const shi = old.characters.find((c) => c.id === 'char_shi');
  shi.hp = 260; // player tuned this one
  const p = D.normalizeProject(old);
  check('customised 260 HP survives', p.characters.find((c) => c.id === 'char_shi').hp === 260, p.characters.find((c) => c.id === 'char_shi').hp);
  check('other untouched fighters still reach 300', p.characters.find((c) => c.id === 'char_li').hp === 330, p.characters.find((c) => c.id === 'char_li').hp);
}

console.log('\n[13] duration-based Ronin skills still finish under slow-mo');
{
  const g = makeGame({ charId: 'char_ronin' });
  g.p1.x = 980; g.p2.x = 1120;
  g.p1.cooldowns.skill2 = 0;
  const swings = [];
  g.tryCast(g.p1, 'skill2');
  for (let i = 0; i < 60 * 4; i++) {
    g.update(1 / 60);
    g.events.forEach((e) => { if (e.type === 'swing' && e.ronin) swings.push(e.at); });
    g.events = [];
    if (!g.p1.roninFlurry) break;
  }
  check('五连无明 still replays five normal attacks', swings.length === 5, swings.length);
  check('all five happen within one second of GAME time', swings.length === 5 && swings[swings.length - 1] - swings[0] <= 1 + 1e-6,
    swings.length ? (swings[swings.length - 1] - swings[0]).toFixed(3) : '');
  const g2 = makeGame({ charId: 'char_ronin' });
  g2.p2.x = 1000; g2.p2.y = GROUND;
  g2.p1.cooldowns.ultimate = 0;
  const before = g2.p1.stats.hits;
  g2.tryCast(g2.p1, 'ultimate');
  for (let i = 0; i < 60 * 10 && g2.p1.roninUlt; i++) g2.update(1 / 60);
  check('七十五次送葬 still lands all 75 slashes', g2.p1.stats.hits - before === 75, g2.p1.stats.hits - before);
}

console.log('\n[14] AI does not steal the camera unless the option is on');
{
  const g = makeGame({ charId: 'char_newleaf' }, { charId: 'char_dung' });
  g.p1.human = false; g.p2.human = false;
  g.p1.ai = true; g.p2.ai = true;
  let aiShots = 0;
  for (let i = 0; i < 60 * 10; i++) {
    g.update(1 / 60);
    g.events.forEach((e) => { if (e.type === 'cinematic') aiShots++; });
    g.events = [];
  }
  check('AI-only fighters trigger no close-ups by default', aiShots === 0 && g.timeScale === 1, `${aiShots}/${g.timeScale}`);
  const g2 = makeGame({ charId: 'char_newleaf' }, { charId: 'char_dung' }, { aiSlowmo: true });
  g2.p1.human = false; g2.p2.human = false;
  g2.p1.ai = true; g2.p2.ai = true;
  let optShots = 0, sawSlow = false;
  for (let i = 0; i < 60 * 20; i++) {
    g2.update(1 / 60);
    g2.events.forEach((e) => { if (e.type === 'cinematic') optShots++; });
    g2.events = [];
    if (g2.timeScale === .5) sawSlow = true;
  }
  check('the AI close-up switch lets AI trigger them', optShots > 0 && sawSlow, `${optShots}/${sawSlow}`);
  check('AI matches stay finite with close-ups on', Number.isFinite(g2.p1.x) && Number.isFinite(g2.p2.y));
}

console.log('\n' + (failures === 0 ? 'ALL V13 ENGINE CHECKS PASSED' : failures + ' V13 CHECK(S) FAILED'));
process.exit(failures === 0 ? 0 : 1);

