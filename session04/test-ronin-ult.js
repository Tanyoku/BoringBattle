/* Session04: the Doomsday Ronin's blink-slashes come in from any bearing and
   reach twice as far.
   Run: node session04/test-ronin-ult.js */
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

function makeGame() {
  const g = new E.Game({
    project: D.sampleProject(), mode: 'duel', duration: 600, difficulty: 'normal', minionLevel: 'none',
    arenaId: 'arena_plain',
    p1: { charId: 'char_ronin', relicIds: [], human: true, label: 'P1' },
    p2: { charId: 'char_lan', relicIds: [], human: true, label: 'P2' }
  });
  g.startFight();
  const a = g.p1, b = g.p2;
  a.ai = false; b.ai = false;
  a.x = 700; a.y = GROUND; a.vx = 0; a.vy = 0; a.grounded = true;
  b.x = 1100; b.y = GROUND; b.vx = 0; b.vy = 0; b.grounded = true;
  b.invulnUntil = 0;
  b.hp = 99999; b.maxHp = 99999;
  return { g, a, b };
}

function seededRandom(seed) {
  let s = seed;
  return () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
}

/* ---------------------------------------------------------------- */
console.log('\n[1] the doubled standoff in the data and the migration');
{
  const p = D.sampleProject();
  const ult = p.characters.find((c) => c.id === 'char_ronin').skills.ultimate;
  check('the sample Ronin stands off at 340 (was 170)', ult.ultStandoff === 340, ult.ultStandoff);
  check('the data version is at least v11', D.VERSION >= 11, D.VERSION);

  // a v10 save keeps its 170 and must be doubled in place
  const old = JSON.parse(JSON.stringify(p));
  old.version = 10;
  old.characters.find((c) => c.id === 'char_ronin').skills.ultimate.ultStandoff = 170;
  let loaded = D.normalizeProject(old);
  let v10ult = loaded.characters.find((c) => c.id === 'char_ronin').skills.ultimate;
  check('a v10 save is doubled to 340', v10ult.ultStandoff === 340, v10ult.ultStandoff);
  check('reloading a v11 save does not double it again',
    D.normalizeProject(loaded).characters.find((c) => c.id === 'char_ronin').skills.ultimate.ultStandoff === 340);

  // a v9 save gets the Ronin fresh from the sample: already 340, not 680
  const older = JSON.parse(JSON.stringify(p));
  older.version = 9;
  older.characters = older.characters.filter((c) => c.id !== 'char_ronin');
  older.relics = older.relics.filter((r) => r.id !== 'relic_octopus');
  const fresh = D.normalizeProject(older).characters.find((c) => c.id === 'char_ronin');
  check('a save without the Ronin gets him at 340', fresh && fresh.skills.ultimate.ultStandoff === 340,
    fresh && fresh.skills.ultimate.ultStandoff);

  // custom values are doubled, not reset
  const custom = JSON.parse(JSON.stringify(p));
  custom.version = 10;
  custom.characters.find((c) => c.id === 'char_ronin').skills.ultimate.ultStandoff = 210;
  check('an edited standoff doubles too',
    D.normalizeProject(custom).characters.find((c) => c.id === 'char_ronin').skills.ultimate.ultStandoff === 420);
}

console.log('\n[2] the blink geometry: any bearing, twice the distance');
{
  const { g, a, b } = makeGame();
  const realRandom = Math.random;
  Math.random = seededRandom(2024);
  // Pin the "safe teleport" so the raw geometry can be measured exactly.
  g.findSafeTeleport = (f, x, y) => ({ x, y });
  a.cooldowns.ultimate = 0;
  g.tryCast(a, 'ultimate');
  check('the ultimate started', !!a.roninUlt);
  check('the engine reads the doubled standoff', a.roninUlt.standoff === 340, a.roninUlt.standoff);

  const samples = [];
  for (let i = 0; i < 40; i++) {
    b.x = 1100; b.y = GROUND; b.grounded = true;
    g.events = [];
    g.performRoninUltSlash(a);
    const e = g.events.find((x) => x.type === 'roninBlinkSlash');
    if (!e) continue;
    const cx = b.x, cy = b.y - b.h * .5;
    const startDist = Math.hypot(e.x1 - cx, (e.y1) - cy);
    const length = Math.hypot(e.x2 - e.x1, e.y2 - e.y1);
    const midX = (e.x1 + e.x2) / 2, midY = (e.y1 + e.y2) / 2;
    const midOff = Math.hypot(midX - cx, midY - cy);
    samples.push({ startDist, length, midOff, dx: e.x2 - e.x1, dy: e.y2 - e.y1, angle: Math.atan2(e.y2 - e.y1, e.x2 - e.x1) });
  }
  Math.random = realRandom;
  check('40 slashes were measured', samples.length === 40, samples.length);
  check('every entry point sits 340px from the target',
    samples.every((s) => Math.abs(s.startDist - 340) < 1e-6), samples.map((s) => s.startDist.toFixed(1)).join(','));
  check('every slash travels 680px (double the old 340)',
    samples.every((s) => Math.abs(s.length - 680) < 1e-6), samples.map((s) => s.length.toFixed(1)).join(','));
  check('every slash passes through the target',
    samples.every((s) => s.midOff < 1e-6), samples.map((s) => s.midOff.toFixed(2)).join(','));

  const vertical = samples.filter((s) => Math.abs(s.dy) > 100).length;
  const upward = samples.filter((s) => s.dy < -100).length;
  const downward = samples.filter((s) => s.dy > 100).length;
  const bearings = new Set(samples.map((s) => Math.round((s.angle + Math.PI) / (Math.PI / 8))));
  check('slashes are not limited to left/right', vertical >= 10, vertical);
  check('both upward and downward entries happen', upward > 0 && downward > 0, `${upward}/${downward}`);
  check('entries come from many directions', bearings.size >= 6, bearings.size);
}

console.log('\n[3] the full ult still runs 75 hits, now with diagonal trails');
{
  const realRandom = Math.random;
  Math.random = seededRandom(7);
  const { g, a, b } = makeGame();
  b.x = 1100; b.hp = 99999; b.maxHp = 99999;
  a.cooldowns.ultimate = 0;
  const hp0 = b.hp;
  g.tryCast(a, 'ultimate');
  let slashes = 0, diagonal = 0, outside = 0;
  for (let i = 0; i < 60 * 16 && a.roninUlt; i++) {
    g.update(1 / 60);
    g.events.forEach((e) => {
      if (e.type !== 'roninBlinkSlash') return;
      slashes++;
      if (Math.abs((e.y2 - e.y1)) > 40) diagonal++;
    });
    g.events = [];
    if (!Number.isFinite(a.x) || !Number.isFinite(a.y)) outside++;
    if (a.x < 0 || a.x > g.arenaW || a.y < 0 || a.y > g.arenaH) outside++;
  }
  Math.random = realRandom;
  check('exactly 75 blink-slashes', slashes === 75, slashes);
  check('75 one-damage hits deal exactly 75 damage', Math.abs((hp0 - b.hp) - 75) < 1e-6, hp0 - b.hp);
  check('most slashes now travel on a diagonal', diagonal > 20, diagonal);
  check('the Ronin never leaves the arena', outside === 0, outside);

  // the player can still act during the ultimate
  a.hitstunUntil = 0; a.stunUntil = 0; a.cooldowns.skill1 = 0;
  check('skills still cast during the ultimate', g.tryCast(a, 'skill1') === true);
}

console.log('\n[4] a 15 s AI duel with the new blink-storm runs clean');
{
  const realRandom = Math.random;
  Math.random = seededRandom(99);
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
