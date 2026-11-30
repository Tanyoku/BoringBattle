/* Session15 (0.9.20 / save v19) checks:
   1. the save moves to v19 additively and keeps every stored number,
   2. 波澜's kit (能量值, 剑影, 水花刀 / 剑气, 水瀑流朦, 波塞冬之潮, 镜海),
   3. the three new relics (潮信歌 / 腐烂水果 / 仙人球),
   4. 大混战 / free-for-all: 2-5 seats, everyone hostile, last-man-standing,
      placement and timeout ranking,
   5. the lobby builds a melee config, and the new art draws finite geometry.
   Run: node session15/test-v20.js */
const path = require('path');
const { Recorder, Path2DShim, parsePathData } = require('./canvas-recorder');

/* Minimal browser stubs so the browser modules can be loaded in node. */
global.window = {};
// A recorder-backed canvas stub: the entry art caches itself into an offscreen
// canvas and blits it, so createElement('canvas') must hand back something the
// recorder can replay.
function makeCanvasStub() {
  const rec = new Recorder(1, 1);
  const obj = {
    style: {},
    getContext: () => rec,
    __recorder: rec,
    getBoundingClientRect: () => ({ width: rec.width, height: rec.height }),
    appendChild() {}, remove() {}
  };
  Object.defineProperty(obj, 'width', { get: () => rec.width, set: (v) => { rec.width = v; } });
  Object.defineProperty(obj, 'height', { get: () => rec.height, set: (v) => { rec.height = v; } });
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
require('../js/entry-art.js');
require('../js/engine.js');
require('../js/battle-setup.js');

const D = window.SF.DATA;
const U = window.SF.Util;
const R = window.SF.Render;
const { Game } = window.SF.Engine;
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
function section(title) { console.log('\n[' + title + ']'); }

const project = D.sampleProject();
const bolan = project.characters.find((c) => c.id === 'char_bolan');

/* ------------------------------------------------------------------ */
section('1. save v19 — additive only');

eq('DATA.VERSION is 19', D.VERSION, 19);
eq('the sample project is stamped v19', project.version, 19);
check('波澜 ships in the roster', !!bolan && bolan.name === '波澜' && bolan.form === 'tide', bolan && bolan.form);
check('BOLAN constants are exported', !!D.BOLAN && D.BOLAN.energyMax === 50, D.BOLAN);
eq('the three v19 relics exist', project.relics.filter((r) => ['relic_tidesong', 'relic_rottenfruit', 'relic_cactus'].includes(r.id)).length, 3);
eq('the melee lobby defaults to 3 seats', project.lobby.meleeCount, 3);
eq('melee has five seat slots', project.lobby.meleeCharIds.length, 5);
check('melee seat 1 mirrors the player character', project.lobby.meleeCharIds[0] === project.lobby.p1CharId);

// A stored v18 project keeps every number and only gains the new content.
const v18 = clone(project);
v18.version = 18;
v18.characters = v18.characters.filter((c) => c.id !== 'char_bolan');
v18.relics = v18.relics.filter((r) => !['relic_tidesong', 'relic_rottenfruit', 'relic_cactus'].includes(r.id));
delete v18.lobby.meleeCount;
delete v18.lobby.meleeCharIds;
v18.characters.find((c) => c.id === 'char_ronin').hp = 377;
v18.characters.find((c) => c.id === 'char_boxer').normal.damage = 9;
v18.relics.find((r) => r.id === 'relic_feather').mods[0].value = 33;
v18.lobby.p1CharId = 'char_boxer';
v18.lobby.p2CharId = 'char_vector';
v18.lobby.p1Relics = [];
const up = D.normalizeProject(v18);
eq('a v18 save is normalised to v19', up.version, 19);
check('v19 adds 波澜 to an old save', !!up.characters.find((c) => c.id === 'char_bolan'));
eq('v19 adds the three relics', up.relics.filter((r) => ['relic_tidesong', 'relic_rottenfruit', 'relic_cactus'].includes(r.id)).length, 3);
eq('stored HP is untouched', up.characters.find((c) => c.id === 'char_ronin').hp, 377);
eq('stored skill numbers are untouched', up.characters.find((c) => c.id === 'char_boxer').normal.damage, 9);
eq('stored relic numbers are untouched', up.relics.find((r) => r.id === 'relic_feather').mods[0].value, 33);
eq('the stored loadout is untouched', [up.lobby.p1CharId, up.lobby.p2CharId], ['char_boxer', 'char_vector']);
eq('melee defaults appear on an old save', up.lobby.meleeCount, 3);
eq('melee seats fall back to the open roster', up.lobby.meleeCharIds.filter((id) => !up.characters.some((c) => c.id === id)), []);
eq('melee seat 1 mirrors p1', up.lobby.meleeCharIds[0], 'char_boxer');

// Re-normalising twice must not duplicate content.
const twice = D.normalizeProject(up);
eq('re-normalising keeps one 波澜', twice.characters.filter((c) => c.id === 'char_bolan').length, 1);
eq('re-normalising keeps three new relics', twice.relics.filter((r) => ['relic_tidesong', 'relic_rottenfruit', 'relic_cactus'].includes(r.id)).length, 3);

// A relic with the same name but a different id is never duplicated.
const named = clone(project);
named.relics = named.relics.filter((r) => r.id !== 'relic_rottenfruit');
named.relics.push(D.makeRelic({ id: 'relic_custom_fruit', name: '腐烂水果', glyph: '◕', mods: [] }));
const namedUp = D.normalizeProject(named);
eq('a hand-made 腐烂水果 is not duplicated', namedUp.relics.filter((r) => (r.name || '').trim() === '腐烂水果').length, 1);
check('an unknown mode still falls back to duel', D.normalizeProject(Object.assign(clone(project), { lobby: { mode: 'nope' } })).lobby.mode === 'duel');
check('melee is a known battle mode', D.normalizeProject(Object.assign(clone(project), { lobby: { mode: 'melee' } })).lobby.mode === 'melee');

/* ------------------------------------------------------------------ */
section('2. 波澜 — 能量值 and the sword kit');

const dummy = D.dummyCharacter();
const projWithDummy = Object.assign({}, project, { characters: project.characters.concat([dummy]) });
function trainingGame(opts) {
  opts = opts || {};
  const g = new Game({
    mode: 'training', project: projWithDummy, arenaId: 'arena_plain', duration: 0,
    difficulty: 'normal', minionLevel: 'none',
    p1: { charId: 'char_bolan', relicIds: opts.relics || [] },
    p2: { charId: 'char_dummy', dummy: true, human: false },
    awaken: !!opts.awaken
  });
  g.startFight();
  const me = g.p1, target = g.p2;
  me.x = target.x - 110;
  me.y = target.y;
  me.facing = 1;
  // step past the spawn invincibility window
  for (let i = 0; i < 60; i++) { g.update(1 / 60); g.consumeEvents(); }
  me.x = target.x - 110;
  return { g, me, target };
}

check('波澜 has the bolan mechanic flag', !!(bolan.mechanics && bolan.mechanics.bolan));
check('波澜 is not sealed', bolan.sealed === false);
check('波澜 has a resource passive with no trait mods', bolan.passive.name === '潮心' && bolan.passive.mods.length === 0);
eq('普攻 is melee with 150 px reach', [bolan.normal.style, bolan.normal.range], ['melee', 150]);
eq('普攻 can shoot down projectiles', bolan.normal.projectileBreaks, true);
eq('一技能 is 5 charges at 9 s', [bolan.skills.skill1.qiCount, bolan.skills.skill1.cooldown], [5, 9]);
eq('二技能 heals 20 / +5 energy at 4.5 s', [bolan.skills.skill2.damage, bolan.skills.skill2.steamEnergy, bolan.skills.skill2.cooldown], [20, 5, 4.5]);
check('二技能 no longer carries an ultimate-cooldown refund', bolan.skills.skill2.steamUltCdr === undefined, bolan.skills.skill2.steamUltCdr);
eq('大招 is 40 s with 70 px / 50 damage base', [bolan.skills.ultimate.cooldown, bolan.skills.ultimate.ultSizeBase, bolan.skills.ultimate.damage], [40, 70, 50]);
check('大招 uses the 剑气 projectile shape', bolan.skills.ultimate.projectileShape === 'qi' && D.PROJECTILE_SHAPE_MAP.qi, bolan.skills.ultimate.projectileShape);

// energy from normal hits
let { g, me } = trainingGame();
const hitsBefore = me.stats.hits;
for (let i = 0; i < 120; i++) {
  me.input.normal = true;
  me.x = g.p2.x - 110;
  g.update(1 / 60);
  g.consumeEvents();
}
const landed = me.stats.hits - hitsBefore;
eq('every normal hit banks one 能量值', me.bolanEnergy, landed);
check('energy is capped at 50', me.bolanEnergy <= 50, me.bolanEnergy);
me.bolanEnergy = 55;
g.addBolanEnergy(me, 1);
check('addBolanEnergy clamps to the pool', me.bolanEnergy === 50, me.bolanEnergy);
me.bolanEnergy = 0;

// v19.1: 能量值满 -> 大招自动刷新
{
  const t = trainingGame();
  const f = t.me;
  f.bolanEnergy = 49;
  f.cooldowns.ultimate = 40;
  t.g.addBolanEnergy(f, 1);
  let events = t.g.consumeEvents();
  eq('filling the pool refreshes the ultimate', [f.bolanEnergy, f.cooldowns.ultimate], [50, 0]);
  check('reaching the cap emits the refresh event', events.some((e) => e.type === 'bolanUltReady'), events.map((e) => e.type));
  // already full: another gain is clamped, so nothing is refreshed again
  f.cooldowns.ultimate = 40;
  t.g.addBolanEnergy(f, 1);
  events = t.g.consumeEvents();
  eq('a full pool does not refresh twice', [f.bolanEnergy, f.cooldowns.ultimate], [50, 40]);
  check('the second gain emits no refresh event', !events.some((e) => e.type === 'bolanUltReady'));
  // 水瀑流朦 crossing the cap also refreshes (it is the same addBolanEnergy path)
  f.bolanEnergy = 48;
  f.cooldowns.ultimate = 40;
  f.input.pressed.skill2 = true;
  t.g.update(1 / 60);
  events = t.g.consumeEvents();
  eq('水瀑流朦 that fills the pool also refreshes the ultimate', [f.bolanEnergy, f.cooldowns.ultimate], [50, 0]);
  check('the steam refresh emits the event', events.some((e) => e.type === 'bolanUltReady'));
  // 镜海 uses the same rule
  const aw = trainingGame({ awaken: true });
  aw.me.bolanEnergy = 48;
  aw.me.cooldowns.ultimate = 40;
  aw.g.addBolanEnergy(aw.me, 2);
  eq('镜海 also refreshes at the cap', [aw.me.bolanEnergy, aw.me.cooldowns.ultimate], [50, 0]);
  // the ultimate can be cast immediately and still spends the whole pool
  aw.me.cooldowns.ultimate = 0;
  aw.me.facing = 1;
  aw.me.input.pressed.ultimate = true;
  aw.g.update(1 / 60);
  aw.g.consumeEvents();
  const fullShot = aw.g.projectiles.find((p) => p.ultWave);
  eq('a refreshed ultimate at a full pool is 320 px / 200 damage', [fullShot && fullShot.size, fullShot && Math.round(fullShot.damage)], [320, 200]);
  eq('casting it still spends the whole pool', aw.me.bolanEnergy, 0);
}

// 水花刀 arms the next five swings and each adds one 剑气
({ g, me } = trainingGame());
me.input.pressed.skill1 = true;
g.update(1 / 60);
g.consumeEvents();
check('水花刀 arms five charges', me.bolanQi && me.bolanQi.count === 5, me.bolanQi);
let qiSpawns = 0;
let qiPeak = 0;
for (let i = 0; i < 6; i++) {
  me.cooldowns.normal = 0;
  me.input.normal = true;
  me.x = g.p2.x - 110;
  g.update(1 / 60);
  const events = g.consumeEvents();
  qiSpawns += events.filter((e) => e.type === 'bolanQi').length;
  qiPeak = Math.max(qiPeak, g.projectiles.filter((p) => p.shape === 'qi').length);
}
check('the first five swings each fire a 剑气', qiSpawns === 5, { qiSpawns, qiPeak });
check('the sixth swing is back to a plain slash', !me.bolanQi, me.bolanQi);

// 剑气 damage equals the normal attack and disappears on a body
({ g, me } = trainingGame());
const foeChar = project.characters.find((c) => c.id === 'char_ronin');
const duel = new Game({
  mode: 'duel', project, arenaId: 'arena_plain', duration: 120, difficulty: 'normal', minionLevel: 'none',
  p1: { charId: 'char_bolan', relicIds: [] },
  p2: { charId: 'char_ronin', relicIds: [], human: false }
});
duel.startFight();
const b = duel.p1, r = duel.p2;
r.ai = false;
r.updateAI = () => {};
for (let i = 0; i < 60; i++) { duel.update(1 / 60); duel.consumeEvents(); }
b.x = 400; b.y = 600; r.x = 760; r.y = 600; b.facing = 1;
b.input.pressed.skill1 = true;
duel.update(1 / 60);
duel.consumeEvents();
const hp0 = r.hp;
b.cooldowns.normal = 0;
b.input.normal = true;
b.x = 400;
duel.update(1 / 60);
let qi = duel.projectiles.find((p) => p.shape === 'qi');
check('剑气 spawned as a projectile', !!qi, qi && qi.shape);
for (let i = 0; i < 90 && qi && duel.projectiles.includes(qi); i++) {
  b.x = 400;
  duel.update(1 / 60);
  duel.consumeEvents();
}
const qiDamage = Math.round(hp0 - r.hp);
check('剑气 deals the normal attack damage', qiDamage >= Math.round(bolan.normal.damage) - 1 && qiDamage <= Math.round(bolan.normal.damage) + 1, { qiDamage, normal: bolan.normal.damage });

// 水瀑流朦: heal / +5 energy / 0.5 s invuln / -1 s ult cd / 潮信歌 shield
({ g, me } = trainingGame({ relics: ['relic_tidesong'] }));
me.hp = 100;
me.cooldowns.ultimate = 30;
me.input.pressed.skill2 = true;
g.update(1 / 60);
g.consumeEvents();
eq('水瀑流朦 heals 20', Math.round(me.hp), 120);
eq('水瀑流朦 banks 5 energy', me.bolanEnergy, 5);
eq('水瀑流朦 grants 20 shield with 潮信歌', Math.round(me.shield), 20);
check('水瀑流朦 grants ~0.5 s invincibility', me.invulnUntil - g.time >= .45, me.invulnUntil - g.time);
check('水瀑流朦 no longer takes a second off the ultimate', me.cooldowns.ultimate > 29.9, me.cooldowns.ultimate);
eq('水瀑流朦 has a short cooldown', +me.cooldowns.skill2.toFixed(2), 4.5);
({ g, me } = trainingGame());
me.input.pressed.skill2 = true;
g.update(1 / 60);
eq('without 潮信歌 there is no shield', Math.round(me.shield), 0);

// 波塞冬之潮: size 70+5E, damage 50+3E, spends the pool, 40 s cooldown
[0, 25, 50].forEach((energy) => {
  const t = trainingGame();
  const f = t.me;
  f.bolanEnergy = energy;
  f.cooldowns.ultimate = 0;
  f.facing = 1;
  f.input.pressed.ultimate = true;
  t.g.update(1 / 60);
  t.g.consumeEvents();
  const shot = t.g.projectiles.find((p) => p.ultWave);
  eq(`大招 at ${energy} energy has size ${Math.min(320, 70 + 5 * energy)} and damage ${50 + 3 * energy}`,
    [shot && shot.size, shot && Math.round(shot.damage)], [Math.min(320, 70 + 5 * energy), 50 + 3 * energy]);
  eq(`大招 spends the whole pool at ${energy}`, f.bolanEnergy, 0);
  check(`大招 goes on a 40 s cooldown at ${energy} energy`, Math.abs(f.cooldowns.ultimate - 40) < .05, f.cooldowns.ultimate);
});
const t0 = trainingGame();
t0.me.input.pressed.ultimate = true;
t0.g.update(1 / 60);
const baseShot = t0.g.projectiles.find((p) => p.ultWave);
check('大招 can shoot down projectiles', baseShot && baseShot.destroysProjectiles === true && baseShot.destructible === false);
check('the base 大招 is consumed by the first body', baseShot && baseShot.pierceFighters === false);

/* ------------------------------------------------------------------ */
section('3. 镜海 — the awakened form');

const awed = D.awakenCharacter(bolan);
eq('觉醒 name / title', [awed.name, awed.title], ['镜海', '今日方知我是我']);
eq('镜海 widens the normal attack to 210', awed.normal.range, 210);
eq('镜海 halves 水瀑流朦 cooldown', awed.skills.skill2.cooldown, 2.25);
check('镜海 keeps the 剑气 count at 10', awed.skills.skill1.qiAwakenCount === 10);

({ g, me } = trainingGame({ awaken: true }));
check('镜海 spawns awakened', me.char.awakened === true && me.char.name === '镜海');
const h0 = me.stats.hits;
for (let i = 0; i < 90; i++) {
  me.input.normal = true;
  me.x = g.p2.x - 110;
  g.update(1 / 60);
  g.consumeEvents();
}
const hitCount = me.stats.hits - h0;
eq('镜海 doubles energy gain', me.bolanEnergy, Math.min(50, hitCount * 2));
me.bolanEnergy = 0;
me.input.pressed.skill1 = true;
g.update(1 / 60);
check('镜海 arms ten 剑气 instead of five', me.bolanQi && me.bolanQi.count === 10, me.bolanQi);
me.bolanEnergy = 12;
me.cooldowns.ultimate = 0;
me.facing = 1;
me.input.pressed.ultimate = true;
g.update(1 / 60);
g.consumeEvents();
const awShot = g.projectiles.find((p) => p.ultWave);
check('镜海 大招 pierces bodies', awShot && awShot.pierceFighters === true);
check('镜海 大招 ticks on an interval and knocks back', awShot && Math.abs(awShot.tickRate - .35) < .01 && awShot.knockback === 150);
eq('镜海 大招 still scales with energy', [awShot && awShot.size, awShot && Math.round(awShot.damage)], [130, 86]);

// The piercing wave keeps travelling and damages the same target repeatedly.
{
  const pierceGame = new Game({
    mode: 'duel', project, arenaId: 'arena_plain', duration: 120, difficulty: 'normal', minionLevel: 'none',
    p1: { charId: 'char_bolan', relicIds: [] },
    p2: { charId: 'char_ronin', relicIds: [], human: false },
    awaken: true
  });
  pierceGame.startFight();
  const p1 = pierceGame.p1, p2 = pierceGame.p2;
  p2.ai = false;
  p2.updateAI = () => {};
  for (let i = 0; i < 60; i++) { pierceGame.update(1 / 60); pierceGame.consumeEvents(); }
  p1.x = 300; p2.x = 700; p1.y = p2.y = 600; p1.facing = 1;
  // give the target a huge pool so the round does not end while the wave is
  // still travelling out of the arena
  p2.maxHp = 9000; p2.hp = 9000;
  p1.bolanEnergy = 20;
  p1.cooldowns.ultimate = 0;
  p1.input.pressed.ultimate = true;
  pierceGame.update(1 / 60);
  pierceGame.consumeEvents();
  const wave = pierceGame.projectiles.find((p) => p.ultWave);
  let ticks = 0;
  let maxVx = 0;
  let startX = p2.x;
  for (let i = 0; i < 600 && wave && pierceGame.projectiles.includes(wave); i++) {
    p1.x = 300;
    pierceGame.update(1 / 60);
    maxVx = Math.max(maxVx, Math.abs(p2.vx));
    const events = pierceGame.consumeEvents();
    if (events.some((e) => e.type === 'hit' && e.targetId === p2.id)) ticks++;
  }
  check('the piercing wave hits the same target more than once', ticks >= 2, ticks);
  check('the piercing wave knocks the target back', maxVx > 20 || Math.abs(p2.x - startX) > 20, { maxVx: Math.round(maxVx), moved: Math.round(p2.x - startX) });
  check('the piercing wave does not lock the target in hitstun', p2.hitstunUntil - pierceGame.time < .5, p2.hitstunUntil - pierceGame.time);
  check('the wave survives the body and leaves the arena', !!wave && !pierceGame.projectiles.includes(wave), pierceGame.projectiles.length);
}

/* ------------------------------------------------------------------ */
section('4. The three v19 relics');

const relicById = (id) => project.relics.find((r) => r.id === id);
check('潮信歌 is 波澜 exclusive', relicById('relic_tidesong').ownerId === 'char_bolan');
check('潮信歌 grants 20 shield on 水瀑流朦', relicById('relic_tidesong').desc.includes('20'));
eq('腐烂水果 is a special relic', relicById('relic_rottenfruit').special, 'rottenFruit');
eq('仙人球 is a special relic', relicById('relic_cactus').special, 'cactus');
check('the new relics carry drawn icons', ['tide', 'fruit', 'cactus'].every((id) => D.RELIC_ICON_MAP[id]));
check('the new relics pickle into the icon rules', ['relic_tidesong', 'relic_rottenfruit', 'relic_cactus']
  .every((id) => !!D.relicIconOf(relicById(id))));

function relicDuel(p1Relics, p2Relics) {
  const g = new Game({
    mode: 'duel', project, arenaId: 'arena_plain', duration: 120, difficulty: 'normal', minionLevel: 'none',
    p1: { charId: 'char_ronin', relicIds: p1Relics },
    p2: { charId: 'char_boxer', relicIds: p2Relics, human: false }
  });
  g.startFight();
  const a = g.p1, b = g.p2;
  b.ai = false;
  b.updateAI = () => {};
  for (let i = 0; i < 60; i++) { g.update(1 / 60); g.consumeEvents(); }
  a.x = 600; b.x = 700; a.y = b.y = 600; a.facing = 1;
  return { g, a, b };
}

// 腐烂水果 debuffs the other fighter both when it deals and when it takes a hit.
{
  const { g, a, b } = relicDuel(['relic_rottenfruit'], []);
  a.cooldowns.normal = 0;
  a.input.normal = true;
  g.update(1 / 60);
  g.consumeEvents();
  check('腐烂水果 slows the target it hits', b.slowAtkAmount >= 10 && b.slowAmount >= 20, { atk: b.slowAtkAmount, spd: b.slowAmount });
  check('腐烂水果 lasts about three seconds', b.slowUntil - g.time > 2.5 && b.slowUntil - g.time <= 3.1, b.slowUntil - g.time);
}
{
  const { g, a, b } = relicDuel([], ['relic_rottenfruit']);
  // b hits a
  b.ai = false;
  b.x = 700;
  a.x = 600;
  for (let i = 0; i < 20; i++) {
    b.cooldowns.normal = 0;
    b.input.normal = true;
    b.facing = -1;
    g.update(1 / 60);
    g.consumeEvents();
  }
  check('腐烂水果 also slows the fighter that hit its wearer', a.slowAtkAmount >= 10 && a.slowAmount >= 20, { atk: a.slowAtkAmount, spd: a.slowAmount });
}

// 仙人球 reflects 1 point per incoming real hit, even through i-frames.
{
  const { g, a, b } = relicDuel([], ['relic_cactus']);
  const aHp0 = a.hp;
  for (let i = 0; i < 30; i++) {
    a.cooldowns.normal = 0;
    a.input.normal = true;
    g.update(1 / 60);
    g.consumeEvents();
  }
  check('仙人球 reflects damage back at the attacker', aHp0 - a.hp >= 1, aHp0 - a.hp);
  check('仙人球 does not loop', a.hp > 0 && b.hp > 0);
}
{
  const { g, a, b } = relicDuel(['relic_cactus'], ['relic_cactus']);
  const aHp0 = a.hp, bHp0 = b.hp;
  for (let i = 0; i < 20; i++) {
    a.cooldowns.normal = 0;
    a.input.normal = true;
    g.update(1 / 60);
    g.consumeEvents();
  }
  check('two 仙人球 do not ping-pong forever', aHp0 - a.hp < 60 && bHp0 - b.hp < 60, { a: aHp0 - a.hp, b: bHp0 - b.hp });
}

/* ------------------------------------------------------------------ */
section('5. 大混战 — free-for-all');

function meleeGame(n, opts) {
  opts = opts || {};
  const ids = ['char_bolan', 'char_boxer', 'char_ronin', 'char_vector', 'char_newleaf'];
  const seats = [];
  for (let i = 0; i < n; i++) {
    seats.push({ charId: opts.ids ? opts.ids[i] : ids[i % ids.length], relicIds: [], human: i === 0, ai: i !== 0, aiDifficulty: 'normal', label: '斗士 ' + (i + 1), team: 'ffa' + i });
  }
  const g = new Game({
    mode: 'melee', project, arenaId: 'arena_neon', duration: 120,
    difficulty: 'normal', minionLevel: 'none', melee: seats, p1: seats[0], awaken: !!opts.awaken
  });
  g.startFight();
  for (let i = 0; i < 60; i++) { g.update(1 / 60); g.consumeEvents(); }
  return g;
}

{
  const g = meleeGame(5);
  eq('大混战 fields five fighters', g.fighters.length, 5);
  eq('every seat has its own team', new Set(g.fighters.map((f) => f.team)).size, 5);
  check('seat 1 is the human player', g.p1 && g.p1.human === true && g.fighters[0] === g.p1);
  check('the other seats are AI', g.fighters.slice(1).every((f) => f.ai && !f.human));
  check('everyone is hostile to everyone', g.fighters.every((a) => g.fighters.every((b) => a === b || g.hostile(a, b))));
  const xs = g.fighters.map((f) => Math.round(f.x));
  eq('the seats start spread across the stage', new Set(xs).size, 5, xs);
  check('each fighter starts on solid ground', g.fighters.every((f) => !g.collidesRect(f.x - f.w / 2, f.y - f.h, f.w, f.h)));

  // last fighter standing
  const alive = g.fighters.slice();
  g.damageFighter(g.p1, alive[1], 9999, { trueDamage: true, ignoreInvuln: true });
  check('a knocked-out seat is marked dead', alive[1].dead === true);
  eq('the first to fall is placed last', alive[1].place, 5);
  for (let i = 2; i < 4; i++) g.damageFighter(g.p1, alive[i], 9999, { trueDamage: true, ignoreInvuln: true });
  check('the round is still running while two remain', g.phase === 'fighting', g.phase);
  g.damageFighter(g.p1, alive[4], 9999, { trueDamage: true, ignoreInvuln: true });
  eq('the last survivor wins', g.winner, 'player');
  eq('the winner is placed first', g.p1.place, 1);
  eq('the round ends', g.phase, 'over');
  check('the standings list every seat', g.standings.length === 5, g.standings.length);
  eq('the standings are ordered by place', g.standings.map((s) => s.place), [1, 2, 3, 4, 5]);
  check('the reason names the survivor', /站到了最后/.test(g.endReason), g.endReason);
}

{
  // the player falling ends the round with a placement
  const g = meleeGame(4);
  g.damageFighter(g.fighters[2], g.p1, 9999, { trueDamage: true, ignoreInvuln: true });
  eq('the player falling ends the round', g.phase, 'over');
  eq('the player is placed fourth', g.p1.place, 4);
  check('the reason reports the placement situation', /你已倒下/.test(g.endReason), g.endReason);
}

{
  // timeout ranking
  const g = meleeGame(3);
  g.fighters[1].hp = 10;
  g.fighters[2].hp = 200;
  g.timeLeft = .005;
  g.update(1 / 60);
  eq('on the clock the healthiest survivor wins', g.winner, g.p1 === g.fighters[0] ? 'player' : 'enemy');
  check('the clock reason names the winner', /生命比例最高/.test(g.endReason), g.endReason);
  eq('the clock standing starts at 1', g.standings[0].place, 1);
}

{
  // a two-seat melee is a duel with unique teams
  const g = meleeGame(2);
  eq('two seats work', g.fighters.length, 2);
  g.damageFighter(g.p1, g.fighters[1], 9999, { trueDamage: true, ignoreInvuln: true });
  eq('two seats end on a knockout', [g.phase, g.winner], ['over', 'player']);
}

{
  // minions are hostile to every seat
  const g = meleeGame(3);
  g.minionLevel = 'light';
  g.spawnMinion();
  const m = g.minions[g.minions.length - 1];
  check('minions are wild in 大混战', !!m && m.team === 'wild');
  check('minions are hostile to every seat', g.fighters.every((f) => g.hostileTeams(m.team, f.team)));
}

{
  // the snapshot carries what the HUD needs
  const g = meleeGame(4);
  const snap = g.snapshot();
  eq('the snapshot reports the mode', [snap.mode, snap.melee], ['melee', true]);
  check('the snapshot carries 波澜 energy fields', snap.fighters.some((f) => f.bolanMax === 50));
  check('the snapshot exposes standings once the round ends', snap.standings === null);
}

{
  // AI-only free-for-all: five AIs settle it without any human input
  const seats = ['char_bolan', 'char_boxer', 'char_ronin', 'char_vector', 'char_newleaf'].map((id, i) => ({
    charId: id, relicIds: [], human: false, ai: true, aiDifficulty: 'hard', label: 'AI ' + (i + 1), team: 'ffa' + i
  }));
  const g = new Game({ mode: 'melee', project, arenaId: 'arena_plain', duration: 120, difficulty: 'hard', minionLevel: 'none', melee: seats, p1: seats[0] });
  g.startFight();
  let steps = 0;
  while (g.phase === 'fighting' && steps < 60 * 180) { g.update(1 / 60); g.consumeEvents(); steps++; }
  eq('a five-AI 大混战 reaches a result on its own', g.phase, 'over');
  check('the AI brawl produces damage', g.fighters.reduce((n, f) => n + f.stats.damageDealt, 0) > 100);
  check('the AI brawl records a full standing', g.standings.length === 5 && g.standings.every((s) => s.place >= 1));
}

/* ------------------------------------------------------------------ */
section('6. The lobby builds a 大混战 config');

window.SF.App = window.SF.App || {};
window.SF.App.project = project;
window.SF.App.markDirty = () => {};
project.lobby.mode = 'melee';
project.lobby.meleeCount = 4;
project.lobby.meleeCharIds = ['char_bolan', 'char_boxer', 'char_ronin', 'char_vector', 'char_newleaf'];
project.lobby.p1CharId = 'char_bolan';
project.lobby.p1Relics = ['relic_tidesong'];
const cfg = window.SF.BattleSetup.buildConfig();
eq('the config carries the mode', cfg.mode, 'melee');
eq('the config carries four seats', cfg.melee.length, 4);
eq('seat teams are unique', cfg.melee.map((s) => s.team), ['ffa0', 'ffa1', 'ffa2', 'ffa3']);
check('seat 1 is human with the player relic', cfg.melee[0].human === true && cfg.melee[0].relicIds.includes('relic_tidesong'), cfg.melee[0]);
check('the p1 mirror matches seat 1', cfg.p1.charId === cfg.melee[0].charId && cfg.p1.human === true);
check('the AI seats carry the difficulty', cfg.melee.slice(1).every((s) => s.ai === true && s.aiDifficulty));
check('a melee match does not spawn a p2 seat', cfg.p2 === null);
check('the melee config can drive the engine', (() => {
  const g = new Game(cfg);
  return g.fighters.length === 4 && g.mode === 'melee';
})());
// Regression: the other modes still build exactly the configs they used to.
project.lobby.mode = 'duel';
project.lobby.p2CharId = 'char_ronin';
const duelCfg = window.SF.BattleSetup.buildConfig();
eq('duel still builds a p2 seat', [duelCfg.mode, duelCfg.melee.length, !!duelCfg.p2], ['duel', 0, true]);
check('duel keeps the human player', duelCfg.p1.human === true && duelCfg.p2.human === false);
project.lobby.mode = 'survival';
project.lobby.enemyCount = 2;
const huntCfg = window.SF.BattleSetup.buildConfig();
eq('survival still builds its hunters', [huntCfg.mode, huntCfg.enemies.length, huntCfg.melee.length], ['survival', 2, 0]);
project.lobby.mode = 'local';
const localCfg = window.SF.BattleSetup.buildConfig();
eq('local still builds two humans', [localCfg.p1.human, localCfg.p2.human, localCfg.melee.length], [true, true, 0]);
project.lobby.mode = 'training';
const trainCfg = window.SF.BattleSetup.buildConfig();
eq('training still builds a dummy', [trainCfg.p2.dummy, trainCfg.duration, trainCfg.melee.length], [true, 0, 0]);
project.lobby.mode = 'duel';
project.lobby.meleeCount = 3;

/* ------------------------------------------------------------------ */
section('7. Art — 立绘, battle body, 剑气, energy aura, icons');

function makeCtx() {
  const ops = [];
  const nums = [];
  const ctx = {
    ops, nums,
    fillStyle: '', strokeStyle: '', lineWidth: 1, lineCap: 'butt', lineJoin: 'miter',
    shadowColor: '', shadowBlur: 0, globalAlpha: 1, globalCompositeOperation: 'source-over',
    font: '', textAlign: 'left', textBaseline: 'alphabetic', lineDashOffset: 0,
    save() { ops.push(['save']); }, restore() { ops.push(['restore']); },
    translate(x, y) { ops.push(['translate', x, y]); nums.push(x, y); },
    rotate(a) { ops.push(['rotate', a]); nums.push(a); },
    scale(x, y) { ops.push(['scale', x, y]); nums.push(x, y); },
    beginPath() { ops.push(['beginPath']); }, closePath() { ops.push(['closePath']); },
    moveTo(x, y) { ops.push(['moveTo', x, y]); nums.push(x, y); },
    lineTo(x, y) { ops.push(['lineTo', x, y]); nums.push(x, y); },
    quadraticCurveTo(a, b, c2, d) { ops.push(['quadraticCurveTo']); nums.push(a, b, c2, d); },
    bezierCurveTo(a, b, c2, d, e, f) { ops.push(['bezierCurveTo']); nums.push(a, b, c2, d, e, f); },
    arc(x, y, r, s, e) { ops.push(['arc']); nums.push(x, y, r, s, e); },
    arcTo() {},
    ellipse(x, y, rx, ry, rot, s, e) { ops.push(['ellipse']); nums.push(x, y, rx, ry, rot, s, e); },
    fill() { ops.push(['fill']); }, stroke() { ops.push(['stroke']); },
    fillRect(x, y, w, h) { ops.push(['fillRect']); nums.push(x, y, w, h); },
    strokeRect(x, y, w, h) { ops.push(['strokeRect']); nums.push(x, y, w, h); },
    clearRect() {}, clip() {}, setLineDash() {}, setTransform() {},
    createLinearGradient(x0, y0, x1, y1) { nums.push(x0, y0, x1, y1); return { addColorStop(o, c2) { nums.push(o); } }; },
    createRadialGradient(x0, y0, r0, x1, y1, r1) { nums.push(x0, y0, r0, x1, y1, r1); return { addColorStop(o, c2) { nums.push(o); } }; },
    fillText() {}, measureText() { return { width: 0 }; }
  };
  return ctx;
}

function drawBodySprite(ch, opts) {
  opts = opts || {};
  const ctx = makeCtx();
  let threw = null;
  const f = {
    x: 0, y: 0, w: ch.size, h: ch.size * 1.35, facing: opts.facing || 1, grounded: true, vx: 0,
    action: opts.action || 'idle', actionTime: opts.actionTime || 0, animSeed: 1,
    hp: 1, maxHp: 1, shield: 0, dead: false, afterimages: [], hurtFlash: 0,
    bolanEnergy: opts.energy == null ? 6 : opts.energy, bolanQi: opts.armed ? { count: 5 } : null, relics: []
  };
  try { R.drawFighter(ctx, ch, f, 1.2, { showName: false, showRelics: false }); } catch (err) { threw = err; }
  return { ctx, threw };
}
{
  const base = drawBodySprite(bolan);
  check('the 波澜 battle body draws without throwing', !base.threw, String(base.threw));
  check('every body coordinate is finite', base.ctx.nums.every((n) => Number.isFinite(n)));
  check('the body produces a real silhouette', base.ctx.ops.filter((o) => o[0] === 'fill').length > 10);
  const attack = drawBodySprite(bolan, { action: 'attack', actionTime: .12 });
  check('the attack pose draws', !attack.threw && attack.ctx.nums.every((n) => Number.isFinite(n)));
  const mirror = drawBodySprite(awed, { energy: 20, armed: true });
  check('镜海 draws its awakened layer', !mirror.threw && mirror.ctx.ops.length > base.ctx.ops.length, [base.ctx.ops.length, mirror.ctx.ops.length]);
  check('the energy aura is exported', typeof R.drawBolanAura === 'function');
  const auraCtx = makeCtx();
  R.drawBolanAura(auraCtx, { x: 0, y: 0, w: 43, h: 58, char: bolan, charId: 'char_bolan', bolanEnergy: 12 }, 1.2, 'front');
  check('the energy aura draws droplets', auraCtx.ops.some((o) => o[0] === 'arc'));
  const auraEmpty = makeCtx();
  R.drawBolanAura(auraEmpty, { x: 0, y: 0, w: 43, h: 58, char: bolan, charId: 'char_bolan', bolanEnergy: 0 }, 1.2, 'front');
  check('no energy and no 剑气 means no aura', auraEmpty.ops.length === 0);
}
{
  // 剑气 projectile at three sizes
  [20, 70, 170].forEach((size) => {
    const ctx = makeCtx();
    let threw = null;
    try {
      R.drawProjectile(ctx, { x: 0, y: 0, vx: 900, vy: 0, r: size, size, shape: 'qi', color: '#bff0ff', seed: 1, visualAlpha: 1, visualScale: 1 }, 1.1);
    } catch (err) { threw = err; }
    check(`the 剑气 projectile draws at size ${size}`, !threw && ctx.nums.every((n) => Number.isFinite(n)));
  });
}
{
  // 立绘 (entry art) for both forms
  const entrySheet = (ch) => {
    const rec = new Recorder(460, 620);
    let threw = null;
    try { window.SF.EntryArt.drawEntryPortrait(rec, ch, { x: 230, y: 580, height: 520, dir: 1, time: 1.2 }); } catch (err) { threw = err; }
    const finite = rec.ops.every((op) => op.pts.every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1])));
    return { rec, threw, finite };
  };
  const main = entrySheet(bolan);
  const mirror = entrySheet(awed);
  check('the 立绘 draws for 波澜', !main.threw, String(main.threw));
  check('the 立绘 draws for 镜海', !mirror.threw, String(mirror.threw));
  check('the 立绘 geometry is finite', main.finite && mirror.finite);
  check('镜海 立绘 draws more than 波澜 (the mirrored self)', mirror.rec.ops.length > main.rec.ops.length, [main.rec.ops.length, mirror.rec.ops.length]);
  check('the 立绘 really paints', main.rec.ops.length > 40, main.rec.ops.length);
}
{
  // relic icon path data is valid SVG path syntax
  ['tide', 'fruit', 'cactus'].forEach((id) => {
    const paths = R.relicIconPaths(id);
    check(`the ${id} relic icon exists`, Array.isArray(paths) && paths.length > 0);
    const allCmds = paths.filter((p) => p.d).map((p) => parsePathData(p.d));
    check(`the ${id} icon path data parses`, allCmds.length > 0 && allCmds.every((cmds) => cmds.length > 0 && cmds.every((c) => c.length >= 1)));
  });
}
{
  // forms / projectile shapes are registered
  check('tide is a registered form', !!D.FORM_MAP.tide && D.FORMS.some((f) => f.id === 'tide'));
  check('qi is a registered projectile shape', !!D.PROJECTILE_SHAPE_MAP.qi);
}

/* ------------------------------------------------------------------ */
section('8. AI can play 波澜');

{
  const g = new Game({
    mode: 'duel', project, arenaId: 'arena_plain', duration: 120, difficulty: 'normal', minionLevel: 'none',
    p1: { charId: 'char_bolan', relicIds: ['relic_tidesong'], human: false, aiDifficulty: 'hard' },
    p2: { charId: 'char_ronin', relicIds: [], human: false, aiDifficulty: 'normal' }
  });
  g.startFight();
  let casts = { skill1: 0, skill2: 0, ultimate: 0 };
  let maxEnergy = 0;
  for (let i = 0; i < 60 * 40; i++) {
    g.update(1 / 60);
    const events = g.consumeEvents();
    events.forEach((e) => { if (e.type === 'cast' && e.fighterId === g.p1.id && casts[e.slot] != null) casts[e.slot]++; });
    maxEnergy = Math.max(maxEnergy, g.p1.bolanEnergy);
  }
  check('the 波澜 AI casts 水花刀', casts.skill1 > 0, casts);
  check('the 波澜 AI casts 水瀑流朦', casts.skill2 > 0, casts);
  check('the 波澜 AI spends energy on the ultimate', casts.ultimate > 0, casts);
  check('the AI builds energy before the ultimate', maxEnergy >= 4, maxEnergy);
}

/* ------------------------------------------------------------------ */
console.log('\n' + (failures ? 'FAILURES: ' + failures : 'ALL OK') + ' — ' + checks + ' checks');
process.exit(failures ? 1 : 0);
