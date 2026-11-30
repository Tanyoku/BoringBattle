/* Session05: 七十五次送葬 runs 7 s instead of 15 s, and its flat damage
   reduction is 80% instead of 50%. Every other Ronin number is untouched.
   Run: node session05/test-ronin-7s.js */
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

function makeGame(opts) {
  opts = opts || {};
  const g = new E.Game({
    project: opts.project || D.sampleProject(), mode: opts.mode || 'duel', duration: 600,
    difficulty: 'normal', minionLevel: 'none', arenaId: 'arena_plain',
    p1: { charId: opts.p1 || 'char_ronin', relicIds: opts.p1Relics || [], human: true, label: 'P1' },
    p2: { charId: opts.p2 || 'char_lan', relicIds: opts.p2Relics || [], human: true, label: 'P2' }
  });
  g.startFight();
  const a = g.p1, b = g.p2;
  a.ai = false; b.ai = false;
  a.x = 700; a.y = GROUND; a.vx = 0; a.vy = 0; a.grounded = true;
  b.x = 1100; b.y = GROUND; b.vx = 0; b.vy = 0; b.grounded = true;
  b.hp = 99999; b.maxHp = 99999;
  // Spawn invincibility would eat the first few slashes / test hits.
  a.invulnUntil = 0; a.hurtInvulnUntil = 0;
  b.invulnUntil = 0; b.hurtInvulnUntil = 0;
  g.events = [];
  return { g, a, b };
}

const roninOf = (p) => p.characters.find((c) => c.id === 'char_ronin');

console.log('\n[1] the data: 7 s, 80% reduction, nothing else moved');
{
  const p = D.sampleProject();
  const ult = roninOf(p).skills.ultimate;
  check('the sample ult lasts 7 s', ult.ultDuration === 7, ult.ultDuration);
  check('still 75 blink-slashes', ult.ultHits === 75, ult.ultHits);
  check('still a 340 px standoff', ult.ultStandoff === 340, ult.ultStandoff);
  check('the ultimate cooldown is still 60 s', ult.cooldown === 60, ult.cooldown);
  check('each slash still deals 1 damage', ult.damage === 1, ult.damage);
  check('the reduction is 80%', D.RONIN_ULT_DR === 80, D.RONIN_ULT_DR);
  check('the data version is 12', D.VERSION === 12, D.VERSION);

  // the rest of his kit is unchanged
  const ronin = roninOf(p);
  check('normal attack 断末斩 is still 26 damage / 0.62 aps',
    ronin.normal.damage === 26 && ronin.normal.attackSpeed === .62, ronin.normal.damage + '/' + ronin.normal.attackSpeed);
  check('海啸斩 is still 55 damage / 18 s cooldown',
    ronin.skills.skill1.damage === 55 && ronin.skills.skill1.cooldown === 18,
    ronin.skills.skill1.damage + '/' + ronin.skills.skill1.cooldown);
  check('五连无明 is still 5 hits of 26 over 1 s',
    ronin.skills.skill2.damage === 26 && ronin.skills.skill2.flurryCount === 5
    && ronin.skills.skill2.flurryInterval === .2);
  check('205 HP / 305 speed are untouched', ronin.hp === 205 && ronin.speed === 305, ronin.hp + '/' + ronin.speed);
}

console.log('\n[2] the v11 -> v12 migration');
{
  const p = D.sampleProject();

  // a v11 save still stores the old 15 s default -> rewritten
  const old = JSON.parse(JSON.stringify(p));
  old.version = 11;
  roninOf(old).skills.ultimate.ultDuration = 15;
  const loaded = D.normalizeProject(old);
  check('a v11 save is migrated to 7 s', roninOf(loaded).skills.ultimate.ultDuration === 7,
    roninOf(loaded).skills.ultimate.ultDuration);
  check('the save is stamped as v12', loaded.version === 12, loaded.version);
  check('reopening a v12 save keeps 7 s',
    roninOf(D.normalizeProject(loaded)).skills.ultimate.ultDuration === 7);

  // a duration the player chose is not silently rewritten
  const custom = JSON.parse(JSON.stringify(p));
  custom.version = 11;
  roninOf(custom).skills.ultimate.ultDuration = 20;
  check('a customised 20 s duration is left alone',
    roninOf(D.normalizeProject(custom)).skills.ultimate.ultDuration === 20,
    roninOf(D.normalizeProject(custom)).skills.ultimate.ultDuration);

  // a v9 save gets him fresh from the sample: already 7 s
  const older = JSON.parse(JSON.stringify(p));
  older.version = 9;
  older.characters = older.characters.filter((c) => c.id !== 'char_ronin');
  older.relics = older.relics.filter((r) => r.id !== 'relic_octopus');
  check('a save without the Ronin gets him at 7 s',
    roninOf(D.normalizeProject(older)).skills.ultimate.ultDuration === 7);

  // 75 hits, 340 standoff and 1 damage survive the round trip
  const u = roninOf(loaded).skills.ultimate;
  check('the migration leaves hits / standoff / damage alone',
    u.ultHits === 75 && u.ultStandoff === 340 && u.damage === 1, JSON.stringify([u.ultHits, u.ultStandoff, u.damage]));
}

console.log('\n[3] the engine: 7 seconds, 75 slashes');
{
  const { g, a, b } = makeGame();
  b.x = 1100;
  a.cooldowns.ultimate = 0;
  const t0 = g.time;
  g.tryCast(a, 'ultimate');
  check('the ultimate started', !!a.roninUlt);
  check('it lasts 7 s', Math.abs(a.roninUlt.until - (t0 + 7)) < 1e-6, a.roninUlt.until - t0);
  check('the interval is 7 s / 75 hits', Math.abs(a.roninUlt.interval - 7 / 75) < 1e-9, a.roninUlt.interval);
  const label = g.events.filter((e) => e.type === 'status' && e.status === 'ronin').pop();
  check('the start label says 80%', !!label && label.label.includes('80%') && label.value === 80, label && label.label);

  const hp0 = b.hp;
  let slashes = 0;
  let endAt = null;
  for (let i = 0; i < 60 * 12 && a.roninUlt; i++) {
    g.update(1 / 60);
    slashes += g.events.filter((e) => e.type === 'roninBlinkSlash').length;
    g.events = [];
    endAt = g.time;
  }
  check('all 75 slashes land', slashes === 75, slashes);
  check('75 one-damage hits still deal exactly 75', Math.abs((hp0 - b.hp) - 75) < 1e-6, hp0 - b.hp);
  check('the ultimate is over after ~7 s', Math.abs((endAt - t0) - 7) < .25, (endAt - t0).toFixed(2));
  check('the 15 s duration is gone', endAt - t0 < 9, (endAt - t0).toFixed(2));
}

console.log('\n[4] the flat damage reduction is 80%');
{
  const { g, a, b } = makeGame();
  // Taking a hit puts the target in hitstun for 0.14 s, and a stunned fighter
  // cannot cast, so every measurement clears that first.
  const clearStun = () => { a.hitstunUntil = 0; a.stunUntil = 0; };

  a.hp = a.maxHp;
  a.shield = 0;
  const before = a.hp;
  g.damageFighter(b, a, 100, { ignoreIframes: true });
  check('no ultimate: 100 damage lands', Math.abs((before - a.hp) - 100) < 1e-6, before - a.hp);

  clearStun();
  a.cooldowns.ultimate = 0;
  a.hp = a.maxHp;
  g.tryCast(a, 'ultimate');
  check('the ultimate is running', !!a.roninUlt);
  clearStun();
  const mid = a.hp;
  g.damageFighter(b, a, 100, { ignoreIframes: true });
  check('during the ultimate 100 damage is cut to 20', Math.abs((mid - a.hp) - 20) < 1e-6, mid - a.hp);

  // it still stacks with the normal DR curve, on top of the flat cut
  clearStun();
  a.hp = a.maxHp;
  a.drTimedAmount = 60; a.drUntil = g.time + 5;
  const withDr = a.hp;
  g.damageFighter(b, a, 100, { ignoreIframes: true });
  const after = withDr - a.hp;
  check('the flat 80% is applied before the DR curve', after > 0 && after < 20, after.toFixed(2));

  // and it ends with the ultimate
  a.drUntil = 0;
  a.roninUlt = null;
  a.hp = a.maxHp;
  const afterUlt = a.hp;
  g.damageFighter(b, a, 100, { ignoreIframes: true });
  check('after the ultimate full damage returns', Math.abs((afterUlt - a.hp) - 100) < 1e-6, afterUlt - a.hp);
}

console.log('\n[5] a 12 s AI duel with the shortened ultimate runs clean');
{
  const realRandom = Math.random;
  let s = 4242;
  Math.random = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  const g = new E.Game({
    project: D.sampleProject(), mode: 'duel', duration: 600, difficulty: 'normal', minionLevel: 'light',
    arenaId: 'arena_steps',
    p1: { charId: 'char_ronin', relicIds: ['relic_octopus'], human: false, label: 'P1' },
    p2: { charId: 'char_newleaf', relicIds: ['relic_springbud'], human: false, label: 'P2' }
  });
  let ok = true;
  for (let i = 0; i < 60 * 30 && ok; i++) {
    g.update(1 / 60);
    ok = g.fighters.every((f) => Number.isFinite(f.x) && Number.isFinite(f.y) && Number.isFinite(f.hp));
  }
  Math.random = realRandom;
  check('a 30 s duel on 台阶 runs clean', ok);
}

console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
