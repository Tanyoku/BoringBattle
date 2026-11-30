/* Session02: Newleaf's knife storms must not lock a fighter in place.
   Run: node session02/test-newleaf-knives.js */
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
const GROUND = 624; // arena_plain is 48x15 tiles of 48 px

let failures = 0;
function check(label, condition, detail) {
  if (condition) console.log('  ok   ' + label);
  else { failures++; console.log('  FAIL ' + label + (detail ? '  -> ' + detail : '')); }
}

function makeGame(p1Char, p2Char, relicIds) {
  const g = new E.Game({
    project: D.sampleProject(), mode: 'duel', duration: 600, difficulty: 'normal', minionLevel: 'none',
    arenaId: 'arena_plain',
    p1: { charId: p1Char, relicIds: relicIds || [], human: true, label: 'P1' },
    p2: { charId: p2Char, relicIds: [], human: true, label: 'P2' }
  });
  g.startFight();
  const a = g.p1, b = g.p2;
  a.ai = false; b.ai = false;
  a.x = 700; a.y = GROUND; a.vx = 0; a.vy = 0; a.facing = 1; a.grounded = true;
  b.x = 700 + 420; b.y = GROUND; b.vx = 0; b.vy = 0; b.facing = -1; b.grounded = true;
  a.invulnUntil = 0; b.invulnUntil = 0;
  a.hp = 9999; b.hp = 9999; b.maxHp = 9999;
  return { g, a, b };
}

// Runs the full loop and reports how often the victim is locked and how far it walked.
function play(g, target, seconds, input) {
  const out = { hits: 0, lockedFrames: 0, frames: 0, longestLock: 0, x0: target.x, hp0: target.hp };
  const emit = g.emit.bind(g);
  g.emit = (e) => { if (e.type === 'hit') out.hits++; emit(e); };
  let run = 0;
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    Object.assign(target.input, input || {});
    g.update(1 / 60);
    out.frames++;
    if (target.stunUntil > g.time || target.hitstunUntil > g.time) {
      out.lockedFrames++; run++; out.longestLock = Math.max(out.longestLock, run);
    } else run = 0;
  }
  out.moved = target.x - out.x0;
  out.damage = out.hp0 - target.hp;
  return out;
}

console.log('\n[1] the 150-knife ultimate is chip damage, not a lock');
{
  const { g, a, b } = makeGame('char_newleaf', 'char_lan');
  g.tryCast(a, 'ultimate');
  check('a barrage was created', g.barrages.length === 1, g.barrages.length);
  const r = play(g, b, 11, { left: true });
  check('the barrage still hits a lot', r.hits >= 60, r.hits);
  check('the barrage still deals damage', r.damage > 0, r.damage);
  check('the victim is almost never locked', r.lockedFrames / r.frames < .02, (100 * r.lockedFrames / r.frames).toFixed(1) + '%');
  check('the victim is never locked longer than a single hitstun', r.longestLock <= 12, r.longestLock);
  check('the victim can walk away while the knives fly', Math.abs(r.moved) > 400, r.moved.toFixed(0));

  // stationary target: same damage, still no lock
  const g2 = makeGame('char_newleaf', 'char_lan');
  g2.g.tryCast(g2.a, 'ultimate');
  const still = play(g2.g, g2.b, 11, {});
  check('a stationary target is never locked either', still.lockedFrames === 0, still.lockedFrames);
  check('a stationary target still takes knife damage', still.damage >= 150, still.damage.toFixed(0));
}

console.log('\n[2] the victim can still act during the barrage');
{
  const { g, a, b } = makeGame('char_newleaf', 'char_lan');
  g.tryCast(a, 'ultimate');
  let casts = 0;
  const emit = g.emit.bind(g);
  g.emit = (e) => { if (e.type === 'cast' && e.fighterId === 'f_p2') casts++; emit(e); };
  for (let i = 0; i < 60 * 9; i++) {
    b.input.left = i % 40 < 20;
    b.input.right = !b.input.left;
    if (i % 70 === 0) b.input.pressed.jump = true;
    if (i % 60 === 0) b.input.pressed.skill1 = true;
    if (i % 90 === 0) b.input.pressed.dashLeft = true;
    g.update(1 / 60);
  }
  check('the victim can cast its own skill1 during the barrage', casts > 0, casts);
  check('the victim keeps moving', Math.abs(b.x - (700 + 420)) > 50, (b.x - 1120).toFixed(0));
}

console.log('\n[3] orbiting knives are chip damage too');
{
  const { g, a, b } = makeGame('char_newleaf', 'char_lan');
  b.x = a.x + 110; // stand inside the ring
  g.tryCast(a, 'skill2');
  const r = play(g, b, 3, {});
  check('the ring still hits', r.hits >= 5, r.hits);
  check('the ring still deals damage', r.damage > 0, r.damage);
  check('the ring never locks the victim', r.lockedFrames === 0, r.lockedFrames);
  const walk = makeGame('char_newleaf', 'char_dung');
  walk.b.x = walk.a.x + 110;
  walk.g.tryCast(walk.a, 'skill2');
  const m = play(walk.g, walk.b, 2, { left: true });
  check('a victim can walk out of the ring', m.moved < -120, m.moved.toFixed(0));
}

console.log('\n[4] single-hit knives still stagger and use the configured 击退');
{
  // normal 飞刀: 9 damage, knockback 55 in the data
  const { g, a, b } = makeGame('char_newleaf', 'char_lan');
  const y = b.y - b.h * .6;
  g.spawnProjectile(a, { x: a.x + 30, y, vx: 1200, vy: 0, speed: 1200, damage: 9, normal: true, knockback: 55, mods: a.char.normal.mods, size: 9, shape: 'knife' });
  let vxAtHit = null;
  const emit = g.emit.bind(g);
  g.emit = (e) => { if (e.type === 'hit' && vxAtHit == null) vxAtHit = b.vx; emit(e); };
  let stunnedAtHit = 0;
  for (let i = 0; i < 60 && vxAtHit == null; i++) {
    g.updateProjectiles(1 / 60);
    if (vxAtHit == null && b.hp < 9999) stunnedAtHit = Math.max(0, b.hitstunUntil - g.time);
  }
  check('a normal knife lands', vxAtHit != null, vxAtHit);
  check('a normal knife still applies hitstun', b.hitstunUntil > g.time || stunnedAtHit > 0, stunnedAtHit);
  check('normal knife knockback is the character value (55), not the old 95',
    vxAtHit != null && Math.abs(vxAtHit - 55) < 1, vxAtHit);

  // a skill projectile (五把飞刀) is still a real hit
  const { g: g2, a: a2, b: b2 } = makeGame('char_newleaf', 'char_lan');
  b2.x = a2.x + 200;
  g2.tryCast(a2, 'skill1');
  const r = play(g2, b2, .6, {});
  check('五把飞刀 still staggers', r.lockedFrames > 0, r.lockedFrames);
}

console.log('\n[5] the chip flag is carried by the projectiles themselves');
{
  const { g, a } = makeGame('char_newleaf', 'char_lan');
  g.tryCast(a, 'ultimate');
  for (let i = 0; i < 30; i++) g.update(1 / 60);
  check('barrage knives are marked chip', g.projectiles.length > 0 && g.projectiles.every((p) => p.chip === true), g.projectiles.length);

  const g2 = makeGame('char_newleaf', 'char_lan');
  g2.b.x = g2.a.x + 110;
  g2.g.tryCast(g2.a, 'skill2');
  for (let i = 0; i < 110; i++) g2.g.update(1 / 60); // past the 1.3 s ring: knives are on their way
  check('launched orbit knives are marked chip', g2.g.projectiles.length > 0 && g2.g.projectiles.every((p) => p.chip === true), g2.g.projectiles.length);

  const g3 = makeGame('char_newleaf', 'char_lan');
  g3.g.tryNormal(g3.a);
  check('normal knives are not chip', g3.g.projectiles.length > 0 && g3.g.projectiles.every((p) => p.chip === false), g3.g.projectiles.length);
  check('normal knives carry their knockback', g3.g.projectiles.every((p) => p.knockback === 55), g3.g.projectiles.map((p) => p.knockback).join(','));
}

console.log('\n[6] chip damage still respects the global hit-invincibility setting');
{
  const project = D.sampleProject();
  project.settings.hurtInvuln = .25;
  const g = new E.Game({
    project, mode: 'duel', duration: 600, difficulty: 'normal', minionLevel: 'none', arenaId: 'arena_plain',
    p1: { charId: 'char_newleaf', relicIds: [], human: true, label: 'P1' },
    p2: { charId: 'char_lan', relicIds: [], human: true, label: 'P2' }
  });
  g.startFight();
  g.p2.ai = false;
  g.p2.invulnUntil = 0;
  const first = g.damageFighter(g.p1, g.p2, 3, { chip: true, slot: 'ultimate' });
  const second = g.damageFighter(g.p1, g.p2, 3, { chip: true, slot: 'ultimate' });
  check('a chip hit grants the configured hurt i-frames', first === 3 && second === 0, `${first}/${second}`);
  check('the chip hit did not stun', g.p2.hitstunUntil === 0, g.p2.hitstunUntil);
}

console.log('\n[7] AI-vs-AI matches still run with the knife storms');
{
  for (const arenaId of ['arena_plain', 'arena_steps', 'arena_pads']) {
    const g = new E.Game({
      project: D.sampleProject(), mode: 'duel', duration: 600, difficulty: 'normal', minionLevel: 'light', arenaId,
      p1: { charId: 'char_newleaf', relicIds: ['relic_springbud'], human: false, label: 'P1' },
      p2: { charId: 'char_dung', relicIds: ['relic_loop'], human: false, label: 'P2' }
    });
    let ok = true;
    for (let i = 0; i < 60 * 40 && ok; i++) {
      g.update(1 / 60);
      ok = g.fighters.every((f) => Number.isFinite(f.x) && Number.isFinite(f.y) && Number.isFinite(f.hp));
    }
    check(arenaId + ' runs a 40s AI duel with ults flying', ok);
  }
}

console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
