/* Session17 (0.9.3 / save v20) checks.
   Run: node session17/test-v21.js

   Covers:
   1. the save moves to v20, keeps the running save's balance, adds 杏子曲奇,
      and converts the old fixed modes into six-seat battle slots;
   2. the 波澜 changes (25 / 50 energy cap, 20 s ultimate, 25 + 2 × spent
      damage per tick, both forms piercing, only 镜海 knocking back);
   3. 矢量之王 (+2 dimensions on the awakened ultimate, wider 矢量脉冲);
   4. 品粪师 (piercing laser, per-target tick, 56 px size);
   5. 生命回复效率 (+40 % from 杏子曲奇);
   6. the custom slot engine (teams, per-seat awakening / AI, empty seats,
      last team standing, timer ranking);
   7. the lobby buildConfig output and the cookie icon. */
const path = require('path');
const { Path2DShim, parsePathData } = require('../session15/canvas-recorder');

global.window = {};
function makeCanvasStub() {
  const rec = {
    width: 1, height: 1, style: {},
    save() {}, restore() {}, beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, arc() {},
    bezierCurveTo() {}, quadraticCurveTo() {}, rect() {}, fill() {}, stroke() {}, clip() {},
    translate() {}, rotate() {}, scale() {}, setTransform() {}, clearRect() {}, fillRect() {},
    strokeRect() {}, drawImage() {}, createLinearGradient() { return { addColorStop() {} }; },
    createRadialGradient() { return { addColorStop() {} }; },
    createPattern() { return null; }, measureText() { return { width: 10 }; }, fillText() {},
    setLineDash() {}, ellipse() {}, arcTo() {}
  };
  const obj = {
    style: {}, getContext: () => rec,
    getBoundingClientRect: () => ({ width: 1, height: 1 }),
    appendChild() {}, remove() {}
  };
  Object.defineProperty(obj, 'width', { get: () => 1, set() {} });
  Object.defineProperty(obj, 'height', { get: () => 1, set() {} });
  return obj;
}
global.document = {
  querySelector: () => null,
  querySelectorAll: () => [],
  addEventListener: () => {},
  createElement: (tag) => (tag === 'canvas' ? makeCanvasStub() : { getContext: () => null, style: {}, appendChild() {}, remove() {} }),
  body: { classList: { add() {}, remove() {} } }
};
global.performance = global.performance || { now: () => Date.now() };
global.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
global.Path2D = Path2DShim;

require('../js/data.js');
require('../js/util.js');
require('../js/render.js');
require('../js/engine.js');
require('../js/battle-setup.js');

const D = window.SF.DATA;
const U = window.SF.Util;
const { Game } = window.SF.Engine;
const BS = window.SF.BattleSetup;
const clone = (v) => JSON.parse(JSON.stringify(v));

let checks = 0, failures = 0;
function check(name, condition, detail) {
  checks++;
  if (condition) console.log('  ok  ' + name);
  else {
    failures++;
    console.log('  FAIL ' + name + (detail !== undefined ? '  [' + JSON.stringify(detail) + ']' : ''));
  }
}
function eq(name, actual, expected) {
  check(name, JSON.stringify(actual) === JSON.stringify(expected), { actual, expected });
}
function near(name, actual, expected, eps) {
  check(name, Math.abs(Number(actual) - Number(expected)) <= (eps == null ? 1e-6 : eps), { actual, expected });
}
function section(title) { console.log('\n[' + title + ']'); }

const project = D.normalizeProject(D.sampleProject());
const bolan = project.characters.find((c) => c.id === 'char_bolan');
const vector = project.characters.find((c) => c.id === 'char_vector');
const dung = project.characters.find((c) => c.id === 'char_dung');
const cookie = project.relics.find((r) => r.id === 'relic_cookie');

/* ------------------------------------------------------------------ */
section('1. save v20 — battle slots, running-save balance, 杏子曲奇');

eq('DATA.VERSION is 20', D.VERSION, 20);
eq('the sample project is stamped v20', project.version, 20);
eq('the sample lobby is the slot mode', project.lobby.mode, 'custom');
eq('the board has six seats', project.lobby.slots.length, 6);
eq('two default seats are filled', project.lobby.slots.filter((s) => s.charId).length, 2);
eq('seat 1 is the human player', project.lobby.slots[0].ai, false);
eq('seat 2 is AI', project.lobby.slots[1].ai, true);
eq('default teams are 1 and 2', [project.lobby.slots[0].team, project.lobby.slots[1].team], [1, 2]);
check('empty seats are allowed', project.lobby.slots.slice(2).every((s) => !s.charId));
eq('the relic board has 30 entries', project.relics.length, 30);
check('杏子曲奇 exists and is general', !!cookie && cookie.name === '杏子曲奇' && !cookie.ownerId, cookie && cookie.name);
eq('杏子曲奇 grants +40 % healing efficiency', cookie.mods, [{ id: 'healBoost', value: 40, duration: 0 }]);
eq('杏子曲奇 carries the cookie icon', cookie.icon, 'cookie');
check('the cookie icon path parses', !!parsePathData((window.SF.Render.relicIconPaths('cookie') || []).map((p) => p.d).filter(Boolean).join(' ')));

// The sample roster now carries the running save's balance numbers.
eq('末日浪人 HP is the running save value', project.characters.find((c) => c.id === 'char_ronin').hp, 220);
eq('品粪师 throw is 6 damage / 4 aps / 1000 range', [dung.normal.damage, dung.normal.attackSpeed, dung.normal.range], [6, 4, 1000]);
eq('品粪师 余臭 converts 50 %', dung.passive.mods[0].value, 50);
eq('拳击手 punch is 8 damage / 4 aps / 250 range', [
  project.characters.find((c) => c.id === 'char_boxer').normal.damage,
  project.characters.find((c) => c.id === 'char_boxer').normal.attackSpeed,
  project.characters.find((c) => c.id === 'char_boxer').normal.range
], [8, 4, 250]);
eq('新叶忍者 passive is the running save 150 %', project.characters.find((c) => c.id === 'char_newleaf').passive.mods[0].value, 150);

// A v19 save keeps every stored value it did not share with the reworked
// fighters, and only the targeted old defaults are rewritten.
const v19 = clone(project);
v19.version = 19;
v19.lobby = {
  mode: 'melee', arenaId: 'arena_neon', p1CharId: 'char_boxer', p2CharId: 'char_ronin',
  p1Relics: [], p2Relics: [], enemyCharIds: [], enemyCount: 2, minionAssist: false,
  minionLevel: 'light', difficulty: 'normal', duration: 120, slowMode: false, slowmo: true,
  aiSlowmo: false, awakenMode: 'auto', ai1Difficulty: 'normal', ai2Difficulty: 'normal',
  aiAutoNext: false, meleeCount: 3,
  meleeCharIds: ['char_boxer', 'char_bolan', 'char_ronin', 'char_vector', 'char_dung']
};
v19.characters.find((c) => c.id === 'char_ronin').hp = 377;
v19.characters.find((c) => c.id === 'char_boxer').normal.damage = 9;
v19.relics.find((r) => r.id === 'relic_feather').mods[0].value = 33;
v19.characters.find((c) => c.id === 'char_bolan').skills.ultimate.cooldown = 40;
v19.characters.find((c) => c.id === 'char_bolan').skills.ultimate.damage = 50;
v19.characters.find((c) => c.id === 'char_bolan').skills.ultimate.ultDamagePerEnergy = 3;
v19.characters.find((c) => c.id === 'char_dung').skills.skill2.projectileSize = 40;
v19.characters.find((c) => c.id === 'char_vector').skills.skill1.projectileSize = 54;
const up = D.normalizeProject(v19);
eq('a v19 save is normalised to v20', up.version, 20);
eq('the old fixed mode becomes the slot board', up.lobby.mode, 'custom');
eq('the melee lineup becomes the first three seats', up.lobby.slots.slice(0, 3).map((s) => s.charId), ['char_boxer', 'char_bolan', 'char_ronin']);
eq('the converted seats keep the all-solo grouping', up.lobby.slots.slice(0, 3).map((s) => s.team), [0, 0, 0]);
eq('stored HP is untouched', up.characters.find((c) => c.id === 'char_ronin').hp, 377);
eq('stored skill numbers are untouched', up.characters.find((c) => c.id === 'char_boxer').normal.damage, 9);
eq('stored relic numbers are untouched', up.relics.find((r) => r.id === 'relic_feather').mods[0].value, 33);
eq('the old 40 s Bolan ultimate becomes 20 s', up.characters.find((c) => c.id === 'char_bolan').skills.ultimate.cooldown, 20);
eq('the old 50 + 3 × spent Bolan ultimate becomes 25 + 2', [
  up.characters.find((c) => c.id === 'char_bolan').skills.ultimate.damage,
  up.characters.find((c) => c.id === 'char_bolan').skills.ultimate.ultDamagePerEnergy
], [25, 2]);
eq('the old 40 px laser becomes 56', up.characters.find((c) => c.id === 'char_dung').skills.skill2.projectileSize, 56);
eq('the old 54 px pulse becomes 76', up.characters.find((c) => c.id === 'char_vector').skills.skill1.projectileSize, 76);
check('v20 adds 杏子曲奇 to an old save', !!up.relics.find((r) => r.id === 'relic_cookie'));
eq('re-normalising keeps one cookie', D.normalizeProject(up).relics.filter((r) => r.id === 'relic_cookie').length, 1);
check('an all-AI custom board is accepted', (() => {
  const x = clone(project);
  x.lobby.slots[0].ai = true;
  x.lobby.slots[1].ai = true;
  return D.normalizeProject(x).lobby.mode === 'custom';
})());

/* ------------------------------------------------------------------ */
section('2. 波澜 — 25 / 50 energy, 20 s wave, per-tick damage');

eq('unawakened cap is 25', D.BOLAN.energyMax, 25);
eq('awakened cap is 50', D.BOLAN.awakenEnergyMax, 50);
eq('ultimate cooldown is 20', bolan.skills.ultimate.cooldown, 20);
eq('ultimate base damage is 25', bolan.skills.ultimate.damage, 25);
eq('ultimate damage per energy is 2', bolan.skills.ultimate.ultDamagePerEnergy, 2);

const baseProject = D.normalizeProject(D.sampleProject());
// Build a two-seat custom board: 波澜 (human) vs the training dummy.
function customConfig(seats, opts) {
  const p = D.normalizeProject(D.sampleProject());
  const dummy = D.dummyCharacter();
  p.characters.push(dummy);
  const slots = seats.map((s, i) => Object.assign({
    charId: 'char_bolan', relicIds: [], human: i === 0, ai: i !== 0,
    team: i === 0 ? 'team1' : 'team2', awaken: false
  }, s));
  const teamGroups = {};
  slots.forEach((s) => { teamGroups[s.team] = s.team; });
  const humans = slots.filter((s) => s.human);
  return Object.assign({
    mode: 'custom', arenaId: 'arena_plain', duration: 120, difficulty: 'normal',
    minionLevel: 'none', slowMode: false, slowmo: false, aiSlowmo: false,
    awaken: false, project: p, slots, teamGroups,
    p1: Object.assign({}, humans[0] || slots[0], { controls: p.controls.p1 }),
    p2: humans[1] ? Object.assign({}, humans[1], { controls: p.controls.p2 }) : null,
    enemies: [], melee: []
  }, opts || {});
}
function bolanGame(awaken, energy) {
  const cfg = customConfig([
    { charId: 'char_bolan', awaken: !!awaken, team: 'team1', human: true },
    { charId: 'char_dummy', team: 'team2', human: false, ai: true, dummy: true }
  ]);
  const g = new Game(cfg);
  g.phase = 'fighting';
  const b = g.fighters[0];
  b.bolanEnergy = energy == null ? 0 : energy;
  return { g, b, target: g.fighters[1] };
}
{
  const { g, b } = bolanGame(false, 0);
  eq('base form sees a 25-point pool', g.bolanMax(b), 25);
  g.addBolanEnergy(b, 24);
  eq('24 points do not refresh the ultimate', b.cooldowns.ultimate, 0);
  b.cooldowns.ultimate = 12;
  g.addBolanEnergy(b, 1);
  eq('the 25th point refreshes the ultimate', b.cooldowns.ultimate, 0);
  check('the full-pool event fires', g.consumeEvents().some((e) => e.type === 'bolanUltReady'));
  b.cooldowns.ultimate = 12;
  g.addBolanEnergy(b, 1);
  eq('a full pool does not refresh twice', b.cooldowns.ultimate, 12);
}
{
  const { g, b, target } = bolanGame(false, 25);
  g.tryCast(b, 'ultimate');
  const p = g.projectiles.find((x) => x.ultWave);
  check('base 波塞冬之潮 exists', !!p);
  eq('base wave pierces bodies', p.pierceFighters, true);
  eq('base wave does not knock back', p.knockback, 0);
  near('base 25-energy wave is 195 px', p.r, 195, .01);
  near('base 25-energy wave deals 75 per tick', p.damage, 75, .01);
  // Park the wave on the dummy and let it tick several times.
  target.hp = target.maxHp;
  const before = target.hp;
  p.x = target.x; p.y = target.y - target.h / 2; p.vx = 0; p.vy = 0;
  for (let i = 0; i < 80; i++) { g.time += 1 / 60; g.updateProjectiles(1 / 60); }
  check('the base wave survives a body and ticks it', target.hp < before - 100, { before, after: target.hp });
  check('the base wave projectile still exists', g.projectiles.some((x) => x === p));
}
{
  const { g, b, target } = bolanGame(true, 50);
  eq('镜海 sees a 50-point pool', g.bolanMax(b), 50);
  g.tryCast(b, 'ultimate');
  const p = g.projectiles.find((x) => x.ultWave);
  eq('镜海 wave pierces', p.pierceFighters, true);
  eq('镜海 wave knocks back', p.knockback, 150);
  near('镜海 50-energy wave is 320 px', p.r, 320, .01);
  near('镜海 50-energy wave deals 125 per tick', p.damage, 125, .01);
  target.hp = target.maxHp;
  p.x = target.x; p.y = target.y - target.h / 2; p.vx = 0; p.vy = 0;
  for (let i = 0; i < 80; i++) { g.time += 1 / 60; g.updateProjectiles(1 / 60); }
  check('the 镜海 wave also ticks multiple times', target.hp < target.maxHp - 200);
}

/* ------------------------------------------------------------------ */
section('3. 矢量之王 — +2 dimensions, wider pulse');

eq('矢量脉冲 is 76 px wide', vector.skills.skill1.projectileSize, 76);
eq('awakened vector volley has two rays', vector.awaken.normal.set.projectileCount, 2);
{
  const { g, b } = bolanGame(false, 0);
  // Use a fresh vector game instead of the bolan helper.
  const cfg = customConfig([
    { charId: 'char_vector', awaken: false, team: 'team1', human: true },
    { charId: 'char_dummy', team: 'team2', human: false, ai: true, dummy: true }
  ]);
  const gv = new Game(cfg); gv.phase = 'fighting';
  const v = gv.fighters[0];
  eq('base vector starts at dimension 1', v.vectorDim, 1);
  gv.tryCast(v, 'ultimate');
  eq('base ultimate adds one dimension', v.vectorDim, 2);
  const cfgA = customConfig([
    { charId: 'char_vector', awaken: true, team: 'team1', human: true },
    { charId: 'char_dummy', team: 'team2', human: false, ai: true, dummy: true }
  ]);
  const ga = new Game(cfgA); ga.phase = 'fighting';
  const va = ga.fighters[0];
  eq('awakened vector starts at dimension 1', va.vectorDim, 1);
  ga.tryCast(va, 'ultimate');
  eq('awakened ultimate adds two dimensions', va.vectorDim, 3);
}

/* ------------------------------------------------------------------ */
section('4. 品粪师 — piercing laser, 56 px, per-target tick');

eq('粪射线 is 56 px wide', dung.skills.skill2.projectileSize, 56);
eq('粪射线 pierces bodies', dung.skills.skill2.projectilePierce, true);
near('粪射线 ticks every .22 s', dung.skills.skill2.projectileTick, .22, .0001);
{
  const cfg = customConfig([
    { charId: 'char_dung', team: 'team1', human: true },
    { charId: 'char_dummy', team: 'team2', human: false, ai: true, dummy: true }
  ]);
  const g = new Game(cfg); g.phase = 'fighting';
  const d = g.fighters[0];
  const target = g.fighters[1];
  g.tryCast(d, 'skill2');
  const p = g.projectiles.find((x) => x.skillKey === 'skill2' && x.shape === 'laser');
  check('the laser projectile exists', !!p);
  eq('the laser is a piercing projectile', p.pierceFighters, true);
  target.hp = target.maxHp;
  p.x = target.x; p.y = target.y - target.h / 2; p.vx = 0; p.vy = 0;
  for (let i = 0; i < 80; i++) { g.time += 1 / 60; g.updateProjectiles(1 / 60); }
  check('the laser survives the body', g.projectiles.some((x) => x === p));
  check('the laser ticks the same target more than once', target.hp < target.maxHp - 24, { hp: target.hp });
}

/* ------------------------------------------------------------------ */
section('5. 杏子曲奇 — +40 % healing efficiency');

{
  const cfg = customConfig([
    { charId: 'char_boxer', team: 'team1', human: true, relicIds: ['relic_cookie'] },
    { charId: 'char_dummy', team: 'team2', human: false, ai: true, dummy: true }
  ]);
  const g = new Game(cfg); g.phase = 'fighting';
  const f = g.fighters[0];
  eq('the cookie is an always-on 40 % heal boost', f.static.healBoostPct, 40);
  f.hp = 100;
  const real = g.heal(f, 10, 'test', true);
  near('10 points of healing become 14', real, 14, .001);
  eq('the missing HP is restored by 14', f.hp, 114);
  f.hp = f.maxHp - 5;
  near('overheal is capped by missing HP', g.heal(f, 10, 'test', true), 5, .001);
}
{
  const cfg = customConfig([
    { charId: 'char_boxer', team: 'team1', human: true },
    { charId: 'char_dummy', team: 'team2', human: false, ai: true, dummy: true }
  ]);
  const g = new Game(cfg); g.phase = 'fighting';
  const f = g.fighters[0];
  f.hp = 100;
  near('without the cookie, 10 points stay 10', g.heal(f, 10, 'test', true), 10, .001);
}

/* ------------------------------------------------------------------ */
section('6. 对战位 engine — teams, per-seat awakening / AI, empty seats');

{
  const cfg = customConfig([
    { charId: 'char_boxer', team: 'team1', human: true, awaken: false },
    { charId: 'char_bolan', team: 'team1', human: false, ai: true, awaken: true },
    { charId: 'char_ronin', team: 'team2', human: false, ai: true, awaken: false },
    { charId: 'char_vector', team: 'team2', human: false, ai: true, awaken: true }
  ]);
  const g = new Game(cfg);
  eq('four filled seats spawn four fighters', g.fighters.length, 4);
  eq('the first human is f_p1', g.p1.id, 'f_p1');
  eq('one human means no p2', g.p2, null);
  eq('boxer and bolan are allies', g.hostile(g.fighters[0], g.fighters[1]), false);
  eq('boxer and ronin are enemies', g.hostile(g.fighters[0], g.fighters[2]), true);
  eq('the bolan seat is awakened', g.fighters[1].awaken, true);
  eq('the vector seat is awakened', g.fighters[3].awaken, true);
  eq('the ronin seat is not awakened', g.fighters[2].awaken, false);
  eq('the bolan seat is AI', g.fighters[1].human, false);
  // Last team standing.
  g.phase = 'fighting';
  g.die(g.fighters[2], null);
  eq('one rival down does not end a team battle', g.phase, 'fighting');
  g.die(g.fighters[3], null);
  eq('the last team wins', [g.phase, g.winner], ['over', 'player']);
  eq('the winning team is named in the reason', /队伍站到了最后/.test(g.endReason), true);
  eq('standings carry team names', g.standings[0].teamName, '队伍 1');
}
{
  // Empty seats are simply absent.
  const cfg = customConfig([
    { charId: 'char_boxer', team: 'team1', human: true },
    { charId: '', team: 'team2', human: false, ai: true },
    { charId: 'char_ronin', team: 'team2', human: false, ai: true }
  ]);
  const g = new Game(cfg);
  eq('an empty seat does not spawn', g.fighters.length, 2);
  eq('the empty seat leaves no team', g.fighters.map((f) => f.charId).sort(), ['char_boxer', 'char_ronin']);
}
{
  // All-AI board: no human seat, no early stop when the focus group dies.
  const cfg = customConfig([
    { charId: 'char_boxer', team: 'team1', human: false, ai: true },
    { charId: 'char_bolan', team: 'team1', human: false, ai: true },
    { charId: 'char_ronin', team: 'team2', human: false, ai: true },
    { charId: 'char_vector', team: 'team2', human: false, ai: true }
  ]);
  const g = new Game(cfg);
  eq('an all-AI board has no human', g.fighters.some((f) => f.human), false);
  g.phase = 'fighting';
  g.die(g.fighters[0], null);
  eq('the first AI death does not end the show', g.phase, 'fighting');
  g.die(g.fighters[1], null);
  eq('the all-AI round ends when one team remains', g.phase, 'over');
}
{
  // Three teams: the player's team falling ends the round, with the other two
  // teams still represented on the result snapshot.
  const cfg = customConfig([
    { charId: 'char_boxer', team: 'team1', human: true },
    { charId: 'char_ronin', team: 'team2', human: false, ai: true },
    { charId: 'char_vector', team: 'team3', human: false, ai: true }
  ]);
  const g = new Game(cfg); g.phase = 'fighting';
  g.die(g.fighters[0], null);
  eq('the player team wipe ends the round', g.phase, 'over');
  eq('the player team wipe is a loss', g.winner, 'enemy');
}
{
  // Timer: team with the best combined health ratio wins.
  const cfg = customConfig([
    { charId: 'char_boxer', team: 'team1', human: true },
    { charId: 'char_bolan', team: 'team1', human: false, ai: true },
    { charId: 'char_ronin', team: 'team2', human: false, ai: true },
    { charId: 'char_vector', team: 'team2', human: false, ai: true }
  ]);
  const g = new Game(cfg); g.phase = 'fighting'; g.timeLeft = 0;
  g.fighters[0].hp = 200; g.fighters[1].hp = 250;
  g.fighters[2].hp = 50; g.fighters[3].hp = 60;
  g.checkTimer();
  eq('the healthier team takes the clock', [g.phase, g.winner], ['over', 'player']);
}

/* ------------------------------------------------------------------ */
section('7. battle setup — buildConfig for the slot board');

{
  // Point the lobby helper at a real project.
  window.SF.App = { project: D.normalizeProject(D.sampleProject()), markDirty() {} };
  const p = window.SF.App.project;
  p.lobby.mode = 'custom';
  p.lobby.slots = [
    { charId: 'char_boxer', awaken: false, ai: false, team: 1, relicIds: [] },
    { charId: 'char_bolan', awaken: true, ai: true, team: 1, relicIds: [] },
    { charId: 'char_ronin', awaken: false, ai: true, team: 2, relicIds: [] },
    { charId: 'char_vector', awaken: true, ai: true, team: 2, relicIds: [] },
    D.emptyLobbySlot(), D.emptyLobbySlot()
  ];
  const cfg = BS.buildConfig();
  eq('buildConfig returns the custom mode', cfg.mode, 'custom');
  eq('buildConfig returns four seats', cfg.slots.length, 4);
  eq('the first seat is human', cfg.slots[0].human, true);
  eq('the second seat is AI', cfg.slots[1].ai, true);
  eq('the third seat is AI', cfg.slots[2].ai, true);
  eq('the team groups are shared by allies', cfg.teamGroups.team1, 'team1');
  eq('the first human is P1', cfg.p1.charId, 'char_boxer');
  eq('there is no second human', cfg.p2, null);
  eq('the Bolan seat carries its own awakening', cfg.slots[1].awaken, true);
  eq('the Ronin seat stays base', cfg.slots[2].awaken, false);
  check('the config drives the engine', (() => { const g = new Game(cfg); return g.fighters.length === 4; })());
}

/* ------------------------------------------------------------------ */
section('8. the actual running save (session17/current-save.json)');

{
  const fs = require('fs');
  const raw = JSON.parse(fs.readFileSync(path.join(__dirname, 'current-save.json'), 'utf8'));
  const migrated = D.normalizeProject(raw);
  eq('the running save normalises to v20', migrated.version, 20);
  eq('its 大混战 mode becomes the slot board', migrated.lobby.mode, 'custom');
  eq('its three melee seats become three filled seats', migrated.lobby.slots.filter((s) => s.charId).length, 3);
  eq('its first seat is the human Boxer', migrated.lobby.slots[0].charId, 'char_boxer');
  eq('its other seats are AI', [migrated.lobby.slots[1].ai, migrated.lobby.slots[2].ai], [true, true]);
  const mb = migrated.characters.find((c) => c.id === 'char_bolan');
  eq('its Bolan ultimate is the new 20 s / 25 + 2', [mb.skills.ultimate.cooldown, mb.skills.ultimate.damage, mb.skills.ultimate.ultDamagePerEnergy], [20, 25, 2]);
  eq('its laser is the new 56 px', migrated.characters.find((c) => c.id === 'char_dung').skills.skill2.projectileSize, 56);
  eq('its pulse is the new 76 px', migrated.characters.find((c) => c.id === 'char_vector').skills.skill1.projectileSize, 76);
  check('it receives 杏子曲奇', !!migrated.relics.find((r) => r.id === 'relic_cookie'));
}

/* ------------------------------------------------------------------ */
section('9. 对战位 lobby markup');

{
  const mount = { innerHTML: '', dataset: {}, addEventListener() {}, querySelectorAll() { return []; } };
  const oldQuery = global.document.querySelector;
  global.document.querySelector = (sel) => (sel === '#battleSetupRoot' ? mount : null);
  global.requestAnimationFrame = () => 0;
  window.SF.App.project = D.normalizeProject(D.sampleProject());
  window.SF.App.project.lobby.mode = 'custom';
  BS.render();
  global.document.querySelector = oldQuery;
  check('the slot screen renders six seat cards', (mount.innerHTML.match(/class="battle-slot/g) || []).length === 6);
  check('the slot screen has a picker for every seat', [0, 1, 2, 3, 4, 5].every((i) => mount.innerHTML.includes('data-slot-pick="' + i + '"')));
  check('the slot screen has per-seat awakening switches', mount.innerHTML.includes('data-slot-awaken="0"'));
  check('the slot screen has per-seat AI switches', mount.innerHTML.includes('data-slot-ai="0"'));
  check('the slot screen has four team choices', mount.innerHTML.includes('data-slot-team="0" data-team="3"'));
  check('the slot screen still has a start button', mount.innerHTML.includes('data-action="start-match"'));
}

/* ------------------------------------------------------------------ */

console.log(`\n${failures ? 'FAILED' : 'ALL OK'} — ${checks - failures}/${checks} checks`);
process.exit(failures ? 1 : 0);
