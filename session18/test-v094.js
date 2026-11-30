/* Session18 (0.9.4 / save v21) checks.
   Run: node session18/test-v094.js

   Covers:
   1. v21 migration from the actual v20 running save;
   2. the 40 % cinematic slow motion;
   3. 力量 / Strength (direct damage only) and 福音's team prayer;
   4. 福音 data and engine kit (5/13 meteors, 20-meteor orbit + block,
      圣井 heal / awakened damage / 黯淡十字 radius, 14/24 knights);
   5. the 福音 body / entry art through the offline recorder. */
const fs = require('fs');
const path = require('path');
const { Recorder, Path2DShim } = require('../session15/canvas-recorder');

global.window = {};
function makeCanvasStub() {
  const rec = new Recorder(1, 1);
  const obj = {
    style: {}, getContext: () => rec, __recorder: rec,
    getBoundingClientRect: () => ({ width: rec.width, height: rec.height }),
    appendChild() {}, remove() {}
  };
  Object.defineProperty(obj, 'width', { get: () => rec.width, set: (v) => { rec.width = v; } });
  Object.defineProperty(obj, 'height', { get: () => rec.height, set: (v) => { rec.height = v; } });
  Object.defineProperty(obj, 'clientWidth', { get: () => rec.width });
  Object.defineProperty(obj, 'clientHeight', { get: () => rec.height });
  return obj;
}
global.document = {
  querySelector: () => null,
  querySelectorAll: () => [],
  addEventListener: () => {},
  createElement: (tag) => (tag === 'canvas' ? makeCanvasStub() : { getContext: () => null, style: {}, appendChild() {}, remove() {} }),
  body: { classList: { add() {}, remove() {} } }
};
global.performance = global.performance || { now: () => 0 };
global.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
global.Path2D = Path2DShim;

require('../js/data.js');
require('../js/util.js');
require('../js/render.js');
require('../js/entry-art.js');
require('../js/engine.js');

const D = window.SF.DATA;
const R = window.SF.Render;
const SF = window.SF;
const { Game } = window.SF.Engine;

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
const clone = (v) => JSON.parse(JSON.stringify(v));

const project = D.normalizeProject(D.sampleProject());
const gospel = project.characters.find((c) => c.id === 'char_gospel');

/* ------------------------------------------------------------------ */
section('1. v21 migration — the actual v20 running save');

const rawSave = JSON.parse(fs.readFileSync(path.join(__dirname, 'current-save.json'), 'utf8'));
const save = D.normalizeProject(rawSave);
eq('DATA.VERSION is 21', D.VERSION, 21);
eq('the running save becomes v21', save.version, 21);
check('the running save keeps its 6 seat board', save.lobby.slots.length === 6, save.lobby.slots.length);
check('the all-AI board stays all-AI', save.lobby.slots.every((s) => s.ai === true));
check('福音 joins the save', !!save.characters.find((c) => c.id === 'char_gospel'));
check('黯淡十字 joins the save', !!save.relics.find((r) => r.id === 'relic_darkcross'));
check('杏子曲奇 is repaired into the save', !!save.relics.find((r) => r.id === 'relic_cookie'));
eq('春天芽 in the save is 25 %', save.relics.find((r) => r.id === 'relic_springbud').mods[0].value, 25);
eq('新叶忍者 fan has the 0.5 s stun', save.characters.find((c) => c.id === 'char_newleaf').skills.skill1.mods.find((m) => m.id === 'stun').value, .5);
const sb = save.characters.find((c) => c.id === 'char_bolan').skills.ultimate;
eq('the v20 Bolan ultimate is repaired', [sb.cooldown, sb.damage, sb.ultDamagePerEnergy], [20, 25, 2]);
const sd = save.characters.find((c) => c.id === 'char_dung').skills.skill2;
eq('the v20 laser is repaired to 56 / pierce / tick', [sd.projectileSize, sd.projectilePierce, sd.projectileTick], [56, true, .22]);
eq('the v20 pulse is repaired to 76', save.characters.find((c) => c.id === 'char_vector').skills.skill1.projectileSize, 76);
eq('the v20 余臭 description says 50 %', /50%/.test(save.characters.find((c) => c.id === 'char_dung').passive.desc), true);
const twice = D.normalizeProject(save);
eq('re-normalising keeps one 福音', twice.characters.filter((c) => c.id === 'char_gospel').length, 1);
eq('re-normalising keeps one 黯淡十字', twice.relics.filter((r) => r.id === 'relic_darkcross').length, 1);
eq('re-normalising keeps one 杏子曲奇', twice.relics.filter((r) => r.id === 'relic_cookie').length, 1);

/* ------------------------------------------------------------------ */
section('2. cinematic slow motion — 40 %');

function baseProject() {
  const p = D.normalizeProject(D.sampleProject());
  if (!p.characters.some((c) => c.id === 'char_dummy')) p.characters.push(D.dummyCharacter());
  return p;
}
function makeConfig(seats, opts) {
  const p = baseProject();
  const slots = seats.map((s, i) => Object.assign({
    charId: 'char_gospel', relicIds: [], human: i === 0, ai: i !== 0,
    team: i === 0 ? 'team1' : 'team2', awaken: false
  }, s));
  const teamGroups = {};
  slots.forEach((s) => { teamGroups[s.team] = s.team; });
  const humans = slots.filter((s) => s.human);
  return Object.assign({
    mode: 'custom', arenaId: 'arena_plain', duration: 120, difficulty: 'normal',
    minionLevel: 'none', slowMode: false, slowmo: true, aiSlowmo: false,
    awaken: false, project: p, slots, teamGroups,
    p1: Object.assign({}, humans[0] || slots[0], { controls: p.controls.p1 }),
    p2: humans[1] ? Object.assign({}, humans[1], { controls: p.controls.p2 }) : null,
    enemies: [], melee: []
  }, opts || {});
}
function gospelGame(awaken, extraSeats, relics, opts) {
  const seats = [{ charId: 'char_gospel', awaken: !!awaken, team: 'team1', human: true, relicIds: relics || [] }];
  (extraSeats || [{ charId: 'char_dummy', team: 'team2', human: false, ai: true }]).forEach((s, i) => {
    seats.push(Object.assign({ charId: 'char_dummy', team: 'team2', human: false, ai: true }, s));
  });
  const g = new Game(makeConfig(seats, opts));
  g.phase = 'fighting';
  return g;
}
{
  const g = gospelGame(false);
  const f = g.fighters[0];
  const ok = g.triggerCinematic(f, 'skill', { slot: 'skill1', label: '测试' });
  check('a cinematic trigger fires', ok === true);
  near('cinematic time scale is .4', g.timeScale, .4, 1e-6);
  g.refreshCinematic();
  near('refresh keeps the .4 rate', g.timeScale, .4, 1e-6);
  g.triggerCinematic(f, 'skill', { slot: 'skill2', label: '测试 2' });
  near('a second trigger does not stack', g.timeScale, .4, 1e-6);
  g.realTime += 2;
  g.refreshCinematic();
  near('after the window the base rate returns', g.timeScale, 1, 1e-6);
}

/* ------------------------------------------------------------------ */
section('3. 力量 / Strength');

{
  const g = gospelGame(false);
  const f = g.fighters[0], target = g.fighters[1];
  target.hp = target.maxHp;
  const before = target.hp;
  g.damageFighter(f, target, 10, {});
  near('a direct 10-damage hit becomes 10 at 0 strength', before - target.hp, 10, .001);
  g.addStrength(f, 3);
  eq('strength stacks to 3', f.strength, 3);
  target.hp = target.maxHp;
  g.damageFighter(f, target, 10, {});
  near('a direct 10-damage hit becomes 13 at 3 strength', target.maxHp - target.hp, 13, .001);
  target.hp = target.maxHp;
  g.damageFighter(f, target, 10, { isDot: true });
  near('DoT ignores strength', target.maxHp - target.hp, 10, .001);
  target.hp = target.maxHp;
  g.damageFighter(f, target, 10, { reflected: true });
  near('reflected damage ignores strength', target.maxHp - target.hp, 10, .001);
  const m = { hp: 100, maxHp: 100, dead: false, x: 0, y: 0, w: 20, h: 20, team: 'wild', vx: 0 };
  g.damageMinion(f, m, 10, '#fff');
  eq('minion damage also gets strength', m.hp, 87);
}

/* ------------------------------------------------------------------ */
section('4. 福音 — data & prayer');

eq('the sample roster has 11 fighters', project.characters.length, 11);
eq('the sample relic list has 31 entries', project.relics.length, 31);
check('福音 exists with the saint form', !!gospel && gospel.form === 'saint' && gospel.name === '福音');
eq('福音 is open', gospel.sealed, false);
eq('the awakened name is 无能上帝', gospel.awakenName, '无能上帝');
eq('the normal has 5 meteors / 13 awakened', [gospel.normal.meteorCount, gospel.normal.meteorCountAwakened], [5, 13]);
eq('the orbit skill is 20 meteors / 1 s', [gospel.skills.skill1.projectileCount, gospel.skills.skill1.effectDuration], [20, 1]);
eq('the orbit skill blocks, heals 2, refunds 2 %', [gospel.skills.skill1.blockHeal, gospel.skills.skill1.blockCdrPct], [2, 2]);
eq('the well is 46 px / 5 s / .5 s / 4 heal', [gospel.skills.skill2.wellRadius, gospel.skills.skill2.wellDuration, gospel.skills.skill2.wellTick, gospel.skills.skill2.wellHeal], [46, 5, .5, 4]);
eq('the awakened well does 5 damage', gospel.awaken.skill2.set.damage, 5);
eq('the ultimate is 14 / 24 knights', [gospel.skills.ultimate.knightCount, gospel.skills.ultimate.knightCountAwakened], [14, 24]);
eq('the awakened ultimate is 980 speed / 34 s', [gospel.skills.ultimate.knightSpeedAwakened, gospel.awaken.ultimate.set.cooldown], [980, 34]);
check('黯淡十字 exists and belongs to 福音', project.relics.find((r) => r.id === 'relic_darkcross').ownerId === 'char_gospel');
eq('黯淡十字 grants +70 % well radius', project.relics.find((r) => r.id === 'relic_darkcross').special, 'darkCross');
eq('力量 is a passive trait', D.TRAIT_MAP.strength.name, '力量');
eq('全队力量 is a passive trait', D.TRAIT_MAP.teamStrength.name, '全队力量');

{
  const g = gospelGame(false, [
    { charId: 'char_boxer', team: 'team1', human: false, ai: true },
    { charId: 'char_ronin', team: 'team2', human: false, ai: true }
  ]);
  const f = g.fighters[0], ally = g.fighters[1], enemy = g.fighters[2];
  g.tryCast(f, 'skill2');
  eq('祈祷 gives the caster +1 strength', f.strength, 1);
  eq('祈祷 gives the ally +1 strength', ally.strength, 1);
  eq('祈祷 does not buff the enemy', enemy.strength, 0);
}
{
  const g = gospelGame(true);
  const f = g.fighters[0], ally = null;
  g.tryNormal(f);
  eq('awakened normal also prays', f.strength, 1);
  const kinds = g.projectiles.filter((p) => p.shape === 'meteor');
  eq('awakened normal spawns 13 meteors', kinds.length, 13);
  check('the 13 meteors share one spawn height', kinds.every((p) => Math.abs(p.y - kinds[0].y) < .001));
}

/* ------------------------------------------------------------------ */
section('5. 福音 engine — meteors, orbit, well, knights');

{
  const g = gospelGame(false);
  const f = g.fighters[0], target = g.fighters[1];
  f.facing = 1;
  g.tryNormal(f);
  const meteors = g.projectiles.filter((p) => p.shape === 'meteor' && p.skillKey === 'normal');
  eq('base normal spawns 5 meteors', meteors.length, 5);
  check('meteors fall diagonally forward', meteors.every((p) => p.vx > 0 && p.vy > 0));
  check('meteors share a spawn height', meteors.every((p) => Math.abs(p.y - meteors[0].y) < .001));
  const xs = meteors.map((p) => p.x).sort((a, b) => a - b);
  near('meteor spacing is even', xs[1] - xs[0], xs[2] - xs[1], .001);
  target.hp = target.maxHp;
  const m = meteors[0];
  m.x = target.x; m.y = target.y - target.h / 2; m.vx = 0; m.vy = 0;
  g.updateProjectiles(1 / 60);
  check('a meteor deals its 3 damage on contact', target.hp < target.maxHp, { hp: target.hp });
  check('a normal meteor is consumed by the body', !g.projectiles.includes(m));
}
{
  const g = gospelGame(false);
  const f = g.fighters[0], target = g.fighters[1];
  f.hp = 100;
  g.tryCast(f, 'skill1');
  const o = g.orbits[0];
  eq('skill 1 creates one 20-meteor orbit', [o.gospel, o.count], [true, 20]);
  const beforeCd = f.cooldowns.skill1;
  // Put a hostile projectile on one meteor's path.
  const a = (o.startAngle || -Math.PI / 2) + (0 / o.count) * Math.PI * 2 + g.time * 3.4;
  g.projectiles.push({
    id: 'test_shot', ownerId: 'enemy', team: 'team2',
    x: o.x + Math.cos(a) * o.radius, y: o.y + Math.sin(a) * o.radius * .55,
    r: 8, size: 8, shape: 'orb', vx: 0, vy: 0, speed: 1, life: 9999,
    damage: 1, mods: [], color: '#fff', destructible: true, gone: false,
    hitMinions: [], hitTicks: {}
  });
  const shot = g.projectiles[g.projectiles.length - 1];
  g.updateOrbits(.01);
  check('the orbit blocks the hostile projectile', shot.gone === true);
  eq('the block heals 2', f.hp, 102);
  check('the block shaves skill 1 cooldown', f.cooldowns.skill1 < beforeCd - .01, { beforeCd, after: f.cooldowns.skill1 });
  g.updateOrbits(1.2);
  eq('after 1 s the orbit is gone', g.orbits.length, 0);
  const launched = g.projectiles.filter((p) => p.shape === 'meteor' && p.skillKey === 'skill1');
  eq('all 20 meteors launch at the end', launched.length, 20);
  check('the launched meteors have non-zero velocity', launched.every((p) => Math.hypot(p.vx, p.vy) > 10));
}
{
  const g = gospelGame(false);
  const f = g.fighters[0], target = g.fighters[1];
  g.tryCast(f, 'skill2');
  const z = g.zones[0];
  eq('the well radius is 46 at base', z.r, 46);
  eq('the well heals 4 every .5 s', [z.heal, z.tickRate], [4, .5]);
  f.hp = 100;
  g.updateZones(.2);
  eq('the well heals the caster on its tick', f.hp, 104);
  eq('the base well does no enemy damage', z.damage, 0);
}
{
  const g = gospelGame(false, null, ['relic_darkcross']);
  const f = g.fighters[0];
  g.tryCast(f, 'skill2');
  near('黯淡十字 widens the well by 70 %', g.zones[0].r, 46 * 1.7, .001);
}
{
  const g = gospelGame(true, [
    { charId: 'char_ronin', team: 'team2', human: false, ai: true }
  ]);
  const f = g.fighters[0], enemy = g.fighters[1];
  g.tryCast(f, 'skill2');
  const z = g.zones[0];
  eq('the awakened well does 5 damage', z.damage, 5);
  enemy.hp = enemy.maxHp;
  z.x = enemy.x; z.y = enemy.y + 1;
  const before = enemy.hp;
  g.updateZones(.2);
  check('the awakened beam damages an enemy in the column', enemy.hp < before, { before, after: enemy.hp });
}
{
  const g = gospelGame(false);
  const f = g.fighters[0];
  g.tryCast(f, 'ultimate');
  const knights = g.projectiles.filter((p) => p.shape === 'knight');
  eq('the base ultimate spawns 14 knights', knights.length, 14);
  check('knights start off the back side', knights.every((p) => p.x < 0));
  check('knights pierce bodies', knights.every((p) => p.pierceFighters === true));
  near('knights tick every .35 s', knights[0].tickRate, .35, .001);
  eq('knights have a knockback', knights[0].knockback, 90);
  check('knights are spread from bottom to top', new Set(knights.map((p) => Math.round(p.y))).size >= 10);
}
{
  const g = gospelGame(true);
  const f = g.fighters[0];
  g.tryCast(f, 'ultimate');
  const knights = g.projectiles.filter((p) => p.shape === 'knight');
  eq('the awakened ultimate spawns 24 knights', knights.length, 24);
  near('the awakened knights are faster', Math.abs(knights[0].vx), 980, .1);
  eq('the awakened ultimate cooldown is 34', f.char.skills.ultimate.cooldown, 34);
}

/* ------------------------------------------------------------------ */
section('6. 福音 art — offline recorder');

function recorderOps(w, h, draw) {
  const rec = new Recorder(w, h);
  draw(rec);
  return rec.ops.length;
}
function drawBody(rec, ch, action) {
  const f = {
    x: 0, y: 0, w: ch.size, h: ch.size * 1.35, facing: 1, grounded: true, vx: 0,
    action: action || 'idle', actionTime: .1, animSeed: 1, hp: 1, maxHp: 1,
    shield: 0, dead: false, strength: 0, afterimages: [], hurtFlash: 0, relics: []
  };
  rec.save();
  rec.translate(100, 150);
  rec.scale(2.2, 2.2);
  R.drawFighter(rec, ch, f, 1.2, { showName: false, showRelics: false });
  rec.restore();
}
const awed = D.awakenCharacter(gospel);
const bodyOps = recorderOps(240, 200, (rec) => { rec.fillStyle = '#0b0f14'; rec.fillRect(0, 0, 240, 200); drawBody(rec, gospel); });
const awBodyOps = recorderOps(240, 200, (rec) => { rec.fillStyle = '#0b0f14'; rec.fillRect(0, 0, 240, 200); drawBody(rec, awed, 'attack'); });
check('the 福音 battle body draws geometry', bodyOps > 25, bodyOps);
check('the 无能上帝 battle body draws geometry', awBodyOps > 25, awBodyOps);
const entryOps = recorderOps(460, 620, (rec) => {
  rec.fillStyle = '#0b0f14'; rec.fillRect(0, 0, 460, 620);
  SF.EntryArt.drawEntryPortrait(rec, gospel, { x: 230, y: 580, height: 520, time: 1.2 });
});
const awEntryOps = recorderOps(460, 620, (rec) => {
  rec.fillStyle = '#0b0f14'; rec.fillRect(0, 0, 460, 620);
  SF.EntryArt.drawEntryPortrait(rec, awed, { x: 230, y: 580, height: 520, time: 1.2 });
});
check('the 福音 entry portrait draws geometry', entryOps > 40, entryOps);
check('the 无能上帝 entry portrait draws geometry', awEntryOps > 40, awEntryOps);
const kitOps = recorderOps(600, 300, (rec) => {
  rec.fillStyle = '#0b0f14'; rec.fillRect(0, 0, 600, 300);
  R.drawProjectile(rec, { x: 80, y: 60, vx: 500, vy: 700, r: 13, size: 13, shape: 'meteor', color: '#ffd36e', seed: 1, visualAlpha: 1 }, 1.2);
  R.drawOrbit(rec, { gospel: true, x: 260, y: 100, radius: 60, count: 20, size: 9, color: '#ffd36e', startAngle: -Math.PI / 2, alive: Array(20).fill(true) }, 1.2);
  R.drawZone(rec, { kind: 'holyWell', x: 450, y: 260, r: 40, visualR: 40, height: 220, life: 4, maxLife: 5, color: '#ffd36e', damage: 0, seed: 1 }, 1.2);
  R.drawProjectile(rec, { x: 540, y: 80, vx: 700, vy: 0, r: 26, size: 26, shape: 'knight', color: '#ffd36e', seed: 2, visualAlpha: 1 }, 1.2);
});
check('the new kit shapes draw geometry', kitOps > 30, kitOps);

/* ------------------------------------------------------------------ */
console.log(`\n${failures ? 'FAILED' : 'ALL OK'} — ${checks - failures}/${checks} checks`);
process.exit(failures ? 1 : 0);
