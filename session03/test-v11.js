/* Session03 (v11): Doomsday Ronin, independent blink cooldowns, facing fix.
   Run: node session03/test-v11.js */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const gameDir = path.resolve(__dirname, '..');
const context = { window: {}, console };
vm.createContext(context);
for (const file of ['js/data.js', 'js/engine.js']) {
  vm.runInContext(fs.readFileSync(path.join(gameDir, file), 'utf8'), context, { filename: file });
}
// Deterministic randomness keeps the AI checks repeatable.
vm.runInContext(`Math.random = (function(){ let s = 20261129; return function(){
  s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x80000000;
}; })();`, context);
const SF = context.window.SF;
const D = SF.DATA;
const E = SF.Engine;
const GROUND = 624;
const clone = (v) => JSON.parse(JSON.stringify(v));

let failures = 0;
function check(label, condition, detail) {
  if (condition) console.log('  ok   ' + label);
  else { failures++; console.log('  FAIL ' + label + (detail !== undefined ? '  -> ' + detail : '')); }
}
function near(a, b, eps) { return Math.abs(a - b) <= (eps == null ? 1e-6 : eps); }

function makeGame(opts) {
  opts = opts || {};
  const project = opts.project || D.sampleProject();
  const config = {
    project, mode: opts.mode || 'duel', duration: 600,
    difficulty: opts.difficulty || 'normal', minionLevel: 'none',
    arenaId: opts.arenaId || 'arena_plain',
    p1: { charId: opts.p1 || 'char_lan', relicIds: opts.p1Relics || [], human: true, label: 'P1' },
    p2: { charId: opts.p2 || 'char_shi', relicIds: opts.p2Relics || [], human: false, label: 'P2' }
  };
  if (opts.mode === 'survival') config.enemies = opts.enemies || [];
  const g = new E.Game(config);
  g.startFight();
  g.p1.ai = false;
  if (g.p2) g.p2.ai = false;
  g.fighters.forEach((f) => { if (f !== g.p1) f.ai = false; });
  g.p1.invulnUntil = 0;
  g.p1.hurtInvulnUntil = 0;
  g.events = [];
  return g;
}

function place(g, a, b, ay, by) {
  a.x = 700; a.y = ay || GROUND; a.grounded = true; a.vx = 0; a.vy = 0;
  b.x = 900; b.y = by || GROUND; b.grounded = true; b.vx = 0; b.vy = 0;
  a.invulnUntil = 0; b.invulnUntil = 0;
  a.hurtInvulnUntil = 0; b.hurtInvulnUntil = 0;
}

function eventsOf(g, type) { return g.events.filter((e) => e.type === type); }

// Only the values the request promises to preserve: skill numbers and the
// projectile settings. Newly filled defaults such as effectDuration on a
// melee normal are not a behaviour change.
function kitOf(c) {
  const shot = (o) => ({
    damage: o.damage, cooldown: o.cooldown, range: o.range,
    projectileCount: o.projectileCount, projectileSpeed: o.projectileSpeed,
    projectileShape: o.projectileShape, projectileSize: o.projectileSize,
    projectileBreaks: !!o.projectileBreaks, projectileBreakable: o.projectileBreakable !== false,
    mods: o.mods
  });
  return {
    hp: c.hp, speed: c.speed, jumpHeight: c.jumpHeight, jumpInterval: c.jumpInterval,
    dash: { enabled: c.dash.enabled, distance: c.dash.distance, cooldown: c.dash.cooldown, iframes: c.dash.iframes },
    normal: Object.assign(shot(c.normal), { style: c.normal.style, attackSpeed: c.normal.attackSpeed, knockback: c.normal.knockback }),
    passive: { trigger: c.passive.trigger, interval: c.passive.interval, mods: c.passive.mods },
    skills: { skill1: shot(c.skills.skill1), skill2: shot(c.skills.skill2), ultimate: shot(c.skills.ultimate) }
  };
}

/* ================================================================ */
console.log('\n[1] version, sample roster and additive v10/v11 migration');
{
  const p = D.sampleProject();
  const ronin = p.characters.find((c) => c.id === 'char_ronin');
  const octo = p.relics.find((r) => r.id === 'relic_octopus');
  check('project version is at least 11', D.VERSION >= 11, D.VERSION);
  check('sample project ships 末日浪人', !!ronin && ronin.name === '末日浪人');
  check('末日浪人 has its own body form', ronin.form === 'ronin' && !!D.FORM_MAP.ronin);
  check('sample project ships 八爪鱼干', !!octo && octo.ownerId === 'char_ronin' && octo.special === 'octoPhantom');
  check('the new skill shapes exist', !!D.SHAPE_MAP.flurry && !!D.SHAPE_MAP.blinkstorm);
  check('the wave projectile shape exists', !!D.PROJECTILE_SHAPE_MAP.wave);
}
{
  const old = D.sampleProject();
  old.version = 9;
  old.characters = old.characters.filter((c) => c.id !== 'char_ronin');
  old.relics = old.relics.filter((r) => r.id !== 'relic_octopus');
  // Deliberately unusual but valid values: the v10/v11 migration must not retune
  // any of them.
  const lan = old.characters.find((c) => c.id === 'char_lan');
  lan.normal.damage = 13;
  lan.normal.attackSpeed = 1.73;
  lan.normal.range = 97;
  lan.normal.projectileSpeed = 811;
  lan.normal.projectileShape = 'star';
  lan.normal.projectileSize = 14;
  lan.normal.projectileBreaks = true;
  lan.normal.projectileBreakable = false;
  lan.skills.skill1.damage = 21;
  lan.skills.skill1.cooldown = 6.25;
  lan.skills.skill1.projectileCount = 4;
  lan.skills.skill1.projectileSpeed = 733;
  lan.skills.skill1.projectileShape = 'arrow';
  lan.skills.skill1.projectileSize = 17;
  lan.skills.skill1.projectileBreaks = true;
  lan.skills.skill1.projectileBreakable = false;
  lan.skills.ultimate.damage = 44;
  lan.skills.ultimate.cooldown = 31;
  const beforeChars = clone(old.characters);
  const beforeRelics = clone(old.relics);
  const loaded = D.normalizeProject(old);
  check('the stored project is stamped as the current version', loaded.version === D.VERSION, loaded.version);
  check('the new character is added to an old save', loaded.characters.some((c) => c.id === 'char_ronin'));
  check('the new relic is added to an old save', loaded.relics.some((r) => r.id === 'relic_octopus'));
  const afterChars = loaded.characters.filter((c) => beforeChars.some((b) => b.id === c.id));
  const afterRelics = loaded.relics.filter((r) => beforeRelics.some((b) => b.id === r.id));
  check('existing characters keep every skill value and projectile setting',
    JSON.stringify(afterChars.map(kitOf)) === JSON.stringify(beforeChars.map(kitOf)));
  check('existing relics keep every modifier and field',
    JSON.stringify(afterRelics) === JSON.stringify(beforeRelics));
  const lane = loaded.characters.find((c) => c.id === 'char_lan');
  check('normal attack projectile settings survive', lane.normal.projectileSpeed === 811
    && lane.normal.projectileShape === 'star' && lane.normal.projectileBreaks === true
    && lane.normal.projectileBreakable === false);
  check('skill 1 projectile settings survive', lane.skills.skill1.projectileSpeed === 733
    && lane.skills.skill1.projectileCount === 4 && lane.skills.skill1.damage === 21);
  check('skill cooldowns survive', lane.skills.skill1.cooldown === 6.25 && lane.skills.ultimate.cooldown === 31);
  const again = D.normalizeProject(loaded);
  check('reopening does not duplicate the new character',
    again.characters.filter((c) => c.id === 'char_ronin').length === 1);
  check('reopening does not duplicate the new relic',
    again.relics.filter((r) => r.id === 'relic_octopus').length === 1);
}
{
  // v11 doubles the blink-storm standoff once for v10 saves, but must not
  // double the 340 px sample value again on a v9 or v11 save.
  const v10 = D.sampleProject();
  v10.version = 10;
  const r10 = v10.characters.find((c) => c.id === 'char_ronin');
  r10.skills.ultimate.ultStandoff = 170;
  const n10 = D.normalizeProject(v10);
  const u10 = n10.characters.find((c) => c.id === 'char_ronin').skills.ultimate;
  check('a v10 save doubles the old 170 px standoff once', u10.ultStandoff === 340, u10.ultStandoff);
  const n10again = D.normalizeProject(n10);
  check('reopening a v11 save does not double the standoff again',
    n10again.characters.find((c) => c.id === 'char_ronin').skills.ultimate.ultStandoff === 340);
  const v9 = D.sampleProject();
  v9.version = 9;
  v9.characters = v9.characters.filter((c) => c.id !== 'char_ronin');
  v9.relics = v9.relics.filter((r) => r.id !== 'relic_octopus');
  const n9 = D.normalizeProject(v9);
  check('a v9 save gets the new sample standoff, not a doubled one',
    n9.characters.find((c) => c.id === 'char_ronin').skills.ultimate.ultStandoff === 340);
}

/* ================================================================ */
console.log('\n[2] facing is resolved before the action runs');
{
  const g = makeGame({ p1: 'char_lan', p2: 'char_shi' });
  const a = g.p1, b = g.p2;
  place(g, a, b);
  a.x = 700; b.x = 760;
  a.facing = 1;
  b.hp = 900; b.maxHp = 900;
  const hp0 = b.hp;
  a.input.left = true;
  a.input.pressed.normal = true;
  g.updateFighter(a, 1 / 60);
  const swing = eventsOf(g, 'swing').slice(-1)[0];
  check('turning left and attacking on the same frame slashes left', swing && swing.facing === -1, swing && swing.facing);
  check('the target that was only in front is not hit', b.hp === hp0, b.hp);
  check('the body also ends up facing left', a.facing === -1, a.facing);
}
{
  const g = makeGame({ p1: 'char_lan', p2: 'char_shi' });
  const a = g.p1;
  place(g, a, g.p2);
  a.facing = 1;
  const okLeft = g.tryDash(a, -1);
  check('left blink succeeds and turns the body left', okLeft && a.facing === -1, a.facing);
  const okRight = g.tryDash(a, 1);
  check('right blink still succeeds while left is cooling', okRight && a.facing === 1, a.facing);
  a.y = 100; a.grounded = false;
  const okDown = g.tryDashDown(a);
  check('down blink succeeds while left and right are cooling', okDown === true);
  check('all three direction timers run independently',
    a.dashCds.left > 0 && a.dashCds.right > 0 && a.dashCds.down > 0,
    JSON.stringify(a.dashCds));
  check('using left again is blocked by the left timer only', g.tryDash(a, -1) === false);
  check('the legacy dash summary is the longest remaining timer',
    near(a.cooldowns.dash, Math.max(a.dashCds.left, a.dashCds.right, a.dashCds.down), 1e-9),
    a.cooldowns.dash);
}
{
  const g = makeGame({ p1: 'char_ronin', p2: 'char_lan' });
  const a = g.p1;
  place(g, a, g.p2);
  const l = g.tryDash(a, -1);
  const r = g.tryDash(a, 1);
  check('a fresh direction is not blocked by the other side', l && r);
  check('the two blink sides show different cooldown keys', a.dashCds.left > 0 && a.dashCds.right > 0);
}

/* ================================================================ */
console.log('\n[3] 末日浪人 data and basic kit');
{
  const p = D.sampleProject();
  const r = p.characters.find((c) => c.id === 'char_ronin');
  check('the normal attack is long, wide and slow', r.normal.style === 'melee' && r.normal.range >= 240
    && r.normal.damage >= 25 && r.normal.attackSpeed <= .7);
  check('the normal attack is a projectile destroyer', r.normal.projectileBreaks === true);
  check('skill 1 is a huge slow wave', r.skills.skill1.shape === 'projectile'
    && r.skills.skill1.projectileShape === 'wave' && r.skills.skill1.projectileSize >= 36
    && r.skills.skill1.projectileSpeed <= 220);
  check('skill 1 destroys projectiles and cannot be shot down',
    r.skills.skill1.projectileBreaks === true && r.skills.skill1.projectileBreakable === false);
  check('skill 2 is the five-hit normal flurry', r.skills.skill2.shape === 'flurry'
    && r.skills.skill2.flurryCount === 5 && r.skills.skill2.flurryInterval === .2);
  // session05 shortened the window from 15 s to 7 s and kept the 75 slashes.
  check('the ultimate is the 7 s / 75 hit blink-storm', r.skills.ultimate.shape === 'blinkstorm'
    && r.skills.ultimate.ultDuration === 7 && r.skills.ultimate.ultHits === 75
    && r.skills.ultimate.damage === 1,
    JSON.stringify([r.skills.ultimate.ultDuration, r.skills.ultimate.ultHits, r.skills.ultimate.damage]));
  check('the blink-storm standoff is the v11 340 px', r.skills.ultimate.ultStandoff === 340, r.skills.ultimate.ultStandoff);
  check('the ultimate has a long cooldown', r.skills.ultimate.cooldown >= 50, r.skills.ultimate.cooldown);
}

/* ================================================================ */
console.log('\n[4] normal attack: high damage, 0.5 s invincibility, forward blink, projectile break');
{
  const g = makeGame({ p1: 'char_ronin', p2: 'char_lan' });
  const a = g.p1, b = g.p2;
  place(g, a, b);
  a.x = 700; b.x = 880; b.hp = 900; b.maxHp = 900;
  a.facing = 1;
  a.invulnUntil = 0;
  const x0 = a.x;
  const hp0 = b.hp;
  g.tryNormal(a);
  check('the slash deals its full high damage', nearby(b.hp, hp0 - 26), hp0 - b.hp);
  check('the normal attack grants exactly 0.5 s of invincibility', near(a.invulnUntil - g.time, .5), a.invulnUntil - g.time);
  check('the Ronin blinks forward by one third of the blink distance',
    near(a.x - x0, a.char.dash.distance / 3, 1.5), a.x - x0);
  const swing = eventsOf(g, 'swing').slice(-1)[0];
  check('the slash is emitted as a tall Ronin slash', swing && swing.ronin === true && swing.height > a.h * 2, swing && swing.height);
  check('the normal attack cooldown is the slow value', a.cooldowns.normal > 1.5, a.cooldowns.normal);

  // Melee slashes also clear hostile projectiles.
  a.cooldowns.normal = 0;
  const shot = g.spawnProjectile(g.p2, {
    x: a.x + 80, y: a.y - a.h * .5, vx: -300, speed: 300, damage: 1, size: 8, normal: true
  });
  g.tryNormal(a);
  check('the melee slash destroys a hostile projectile in its arc', shot.gone === true);
  check('the destroyed shot is removed from the field', !g.projectiles.includes(shot));
}

function nearby(a, b, eps) { return Math.abs(a - b) <= (eps == null ? .75 : eps); }

/* ================================================================ */
console.log('\n[5] skill 1: 海啸斩, a slow wall of water');
{
  const g = makeGame({ p1: 'char_ronin', p2: 'char_lan' });
  const a = g.p1, b = g.p2;
  place(g, a, b);
  a.x = 700; b.x = 1700;
  b.invulnUntil = 0;
  a.cooldowns.skill1 = 0;
  g.tryCast(a, 'skill1');
  const wave = g.projectiles.find((p) => p.shape === 'wave');
  check('the wave is spawned', !!wave);
  check('the wave is huge and slow', wave && wave.size >= 36 && wave.speed <= 220, wave && `${wave.size}/${wave.speed}`);
  check('the wave destroys projectiles and is unbreakable', wave && wave.destroysProjectiles && !wave.destructible);
  check('the wave passes through minions without vanishing', wave && wave.pierceMinions === true);
  check('the skill has a long cooldown', a.cooldowns.skill1 >= 15, a.cooldowns.skill1);
  // It is not removed by range: after 4 s it is still on the field.
  for (let i = 0; i < 240; i++) g.update(1 / 60);
  check('the wave is still alive after flying for 4 seconds', g.projectiles.includes(wave));
  // Put a hostile shot in front of it and let the clash happen.
  const shot = g.spawnProjectile(g.p2, { x: wave.x + 80, y: wave.y, vx: -200, speed: 200, damage: 1, size: 8 });
  for (let i = 0; i < 30 && !shot.gone; i++) g.update(1 / 60);
  check('the wave shoots the hostile projectile down', shot.gone === true);
}

/* ================================================================ */
console.log('\n[6] skill 2: five normal attacks inside one second');
{
  const g = makeGame({ p1: 'char_ronin', p2: 'char_lan' });
  const a = g.p1, b = g.p2;
  place(g, a, b);
  a.x = 700; b.x = 810; b.hp = 9000; b.maxHp = 9000;
  a.facing = 1;
  a.cooldowns.skill2 = 0;
  g.tryCast(a, 'skill2');
  check('the flurry skill does not spawn a projectile', g.projectiles.length === 0, g.projectiles.length);
  const times = [];
  const invulns = [];
  const hp0 = b.hp;
  for (let i = 0; i < 72; i++) {
    g.update(1 / 60);
    eventsOf(g, 'swing').forEach((e) => { if (e.ronin) times.push(e.at); });
    eventsOf(g, 'status').forEach((e) => { if (e.label === '向死而生') invulns.push(e.at); });
    g.events = [];
  }
  check('exactly five normal attacks are replayed', times.length === 5, times.length);
  check('all five happen inside one second', times.length === 5 && times[times.length - 1] - times[0] <= 1.0 + 1e-6,
    times.length ? (times[times.length - 1] - times[0]).toFixed(2) : '');
  check('every replay grants the passive invincibility', invulns.length === 5, invulns.length);
  check('the flurry actually damages the target', hp0 - b.hp >= 100, hp0 - b.hp);
  check('the flurry does not put the normal attack on its own cooldown', a.cooldowns.normal === 0, a.cooldowns.normal);
}

/* ================================================================ */
console.log('\n[7] ultimate: 75 blink-slashes in 7 s, 80% DR, can still act');
{
  const g = makeGame({ p1: 'char_ronin', p2: 'char_lan' });
  const a = g.p1, b = g.p2;
  place(g, a, b);
  a.x = 700; b.x = 1100; b.hp = 9999; b.maxHp = 9999;
  a.cooldowns.ultimate = 0;
  g.tryCast(a, 'ultimate');
  check('the ultimate starts and locks the weakest living enemy', !!a.roninUlt && a.roninUlt.targetId === b.id);
  check('it is configured for 75 hits over 7 seconds', a.roninUlt.hits === 75 && a.roninUlt.duration === 7,
    a.roninUlt.hits + '/' + a.roninUlt.duration);
  check('the cooldown is the long ultimate cooldown', a.cooldowns.ultimate >= 50, a.cooldowns.ultimate);

  // 80% flat damage reduction while the ultimate runs.
  a.invulnUntil = 0;
  a.hp = a.maxHp = 500;
  const hp0 = a.hp;
  g.damageFighter(b, a, 10, { ignoreIframes: true, ignoreShield: true });
  check('incoming damage is cut to 20% during the ultimate', near(hp0 - a.hp, 2, 1e-6), hp0 - a.hp);
  // ...and the reduction disappears after the ultimate.
  const savedHp = a.hp;
  a.roninUlt.until = g.time - 1;
  g.damageFighter(b, a, 10, { ignoreIframes: true, ignoreShield: true });
  check('the reduction ends with the ultimate', near(savedHp - a.hp, 10, 1e-6), savedHp - a.hp);
  a.roninUlt.until = g.time + 7;

  // The player can still cast and attack normally while the ult is up.
  a.hitstunUntil = 0; a.stunUntil = 0;
  a.cooldowns.skill1 = 0;
  const castOk = g.tryCast(a, 'skill1');
  check('skills can be cast during the ultimate', castOk === true && g.projectiles.some((p) => p.shape === 'wave'));
  a.cooldowns.normal = 0;
  const xBefore = a.x;
  g.tryNormal(a);
  check('normal attacks can be used during the ultimate', a.cooldowns.normal > 0 && Math.abs(a.x - xBefore) > 10);

  // Reset the contamination from the "can still act" checks, then let the
  // full 15-second state machine run.
  g.projectiles = [];
  b.hp = 9999; b.maxHp = 9999; b.invulnUntil = 0;
  a.hp = a.maxHp;
  a.invulnUntil = 0;
  let slashes = 0;
  for (let i = 0; i < 60 * 16 && a.roninUlt; i++) {
    g.update(1 / 60);
    slashes += eventsOf(g, 'roninBlinkSlash').length;
    g.events = [];
  }
  check('the full ultimate performs exactly 75 blink-slashes', slashes === 75, slashes);
  check('the ultimate ends by itself', !a.roninUlt);
  check('75 one-damage hits deal exactly 75 damage', near(9999 - b.hp, 75, 1e-6), 9999 - b.hp);
}
{
  const project = D.sampleProject();
  const g = makeGame({ project, mode: 'survival', p1: 'char_ronin', enemies: [
    { charId: 'char_lan', relicIds: [], label: 'E1' },
    { charId: 'char_shi', relicIds: [], label: 'E2' }
  ] });
  const a = g.p1;
  const e1 = g.fighters.find((f) => f.label === 'E1');
  const e2 = g.fighters.find((f) => f.label === 'E2');
  a.x = 700; a.y = GROUND;
  e1.x = 1100; e1.y = GROUND; e1.hp = 500; e1.maxHp = 500;
  e2.x = 1400; e2.y = GROUND; e2.hp = 400; e2.maxHp = 400;
  [a, e1, e2].forEach((f) => { f.invulnUntil = 0; });
  a.cooldowns.ultimate = 0;
  g.tryCast(a, 'ultimate');
  check('the initial lock is the lowest-health enemy', a.roninUlt.targetId === e2.id, a.roninUlt.targetId);
  g.time += .21;
  g.updateRoninAbilities(a, .21, true);
  check('the first slash still targets the lowest-health enemy', a.roninUlt && a.roninUlt.targetId === e2.id, a.roninUlt && a.roninUlt.targetId);
  e1.hp = 300; // now E1 is the lowest
  g.time += .2;
  g.updateRoninAbilities(a, .2, true);
  check('the lock switches when the lowest-health enemy changes', a.roninUlt && a.roninUlt.targetId === e1.id,
    a.roninUlt && a.roninUlt.targetId);
}
{
  // Every Ronin attack destroys projectiles, including the blink-slashes.
  const g = makeGame({ p1: 'char_ronin', p2: 'char_lan' });
  const a = g.p1, b = g.p2;
  place(g, a, b);
  a.x = 700; b.x = 1100; b.hp = 9999;
  a.cooldowns.ultimate = 0;
  g.tryCast(a, 'ultimate');
  const shot = g.spawnProjectile(b, {
    x: b.x, y: b.y - b.h * .5, vx: 0, speed: 1, damage: 1, size: 8
  });
  g.time += .21;
  g.updateRoninAbilities(a, .21, true);
  check('a blink-slash destroys a hostile projectile in its path', shot.gone === true);
  check('the destroyed shot leaves the projectile list', !g.projectiles.includes(shot));
}

/* ================================================================ */
console.log('\n[8] 八爪鱼干: the mirrored ghost');
{
  const g = makeGame({ p1: 'char_ronin', p2: 'char_lan', p1Relics: ['relic_octopus'] });
  const a = g.p1, b = g.p2;
  place(g, a, b);
  a.x = 700; b.x = 1100;
  a.cooldowns.ultimate = 0;
  g.tryCast(a, 'ultimate');
  check('the ghost exists during the ultimate', !!a.phantom);
  check('the ghost is mirrored through the locked enemy', a.phantom && near(a.phantom.x, 2 * b.x - a.x, .01),
    a.phantom && `${a.phantom.x} vs ${2 * b.x - a.x}`);
  check('the ghost is not a real hitbox', !g.fighters.some((f) => f !== a && f.x === a.phantom.x && f.y === a.phantom.y));
  const ghostTarget = g.aiPickTarget(b, D.DIFF_MAP.normal, { decoyUntil: g.time + 1 }, g.time);
  check('an enemy AI can mistake the ghost for the Ronin', ghostTarget && ghostTarget.isPhantom === true);
  a.roninUlt.until = g.time - 1;
  g.updateRoninAbilities(a, .01, true);
  check('the ghost disappears when the ultimate ends', !a.phantom);
}
{
  const g = makeGame({ p1: 'char_ronin', p2: 'char_lan' });
  const a = g.p1;
  place(g, a, g.p2);
  a.cooldowns.ultimate = 0;
  g.tryCast(a, 'ultimate');
  check('without 八爪鱼干 there is no ghost', !a.phantom);
}

/* ================================================================ */
console.log('\n[9] AI keeps moving, jumping and blinking');
{
  const g = makeGame({ p1: 'char_lan', p2: 'char_newleaf', difficulty: 'hard' });
  g.p1.ai = true;
  g.p2.ai = true;
  const startX = g.p2.x;
  let dashEvents = 0, jumpEvents = 0;
  for (let i = 0; i < 60 * 8; i++) {
    g.update(1 / 60);
    dashEvents += eventsOf(g, 'dash').length;
    jumpEvents += eventsOf(g, 'jump').length + eventsOf(g, 'doubleJump').length;
    g.events = [];
    if (g.phase === 'over') break;
  }
  check('an eight-second AI-vs-AI match runs cleanly', g.phase !== 'over' || g.winner != null);
  check('the AI does not stay rooted in place', Math.abs(g.p2.x - startX) > 40, g.p2.x - startX);
  check('the AI uses jumps or blinks instead of only walking', dashEvents + jumpEvents > 0, `${dashEvents}/${jumpEvents}`);
  check('fighter positions stay finite', g.fighters.every((f) => Number.isFinite(f.x) && Number.isFinite(f.y)));
}
{
  // The more flexible AI jumps off ledges and uses the three blinks; run it
  // on every starter stage to catch a stuck or NaN state.
  let clean = true;
  for (const arenaId of ['arena_neon', 'arena_grove', 'arena_foundry', 'arena_steps', 'arena_pads']) {
    const g = makeGame({ p1: 'char_ronin', p2: 'char_lan', difficulty: 'hard', arenaId });
    g.p1.ai = true;
    g.p2.ai = true;
    for (let i = 0; i < 60 * 12 && g.phase !== 'over'; i++) {
      g.update(1 / 60);
      g.events = [];
      if (!g.fighters.every((f) => Number.isFinite(f.x) && Number.isFinite(f.y))) { clean = false; break; }
    }
    if (g.phase === 'over' && !g.winner) clean = false;
  }
  check('12 s of AI on all five starter stages stays clean', clean);
}

console.log('\n' + (failures === 0 ? 'ALL V11 CHECKS PASSED' : failures + ' V11 CHECK(S) FAILED'));
process.exit(failures === 0 ? 0 : 1);
