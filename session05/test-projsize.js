/* Session05: 弹体大小 can really be changed for every character.
   The old ceiling was 40 px and the save normaliser clamped back to it, so a
   bigger number silently reverted — and the Ronin's 海啸斩 already sat on 40.
   Run: node session05/test-projsize.js */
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

const SHOT_KEYS = ['normal', 'skill1', 'skill2', 'ultimate'];
const shotOf = (char, key) => (key === 'normal' ? char.normal : char.skills[key]);

console.log('\n[1] the shared range');
{
  check('the minimum is still 4 px', D.PROJECTILE_SIZE_MIN === 4, D.PROJECTILE_SIZE_MIN);
  check('the ceiling is 200 px, not 40', D.PROJECTILE_SIZE_MAX === 200, D.PROJECTILE_SIZE_MAX);
  check('clampProjectileSize keeps a legal value', D.clampProjectileSize(90) === 90, D.clampProjectileSize(90));
  check('clampProjectileSize caps at 200', D.clampProjectileSize(9999) === 200, D.clampProjectileSize(9999));
  check('clampProjectileSize floors at 4', D.clampProjectileSize(-30) === 4, D.clampProjectileSize(-30));
  check('a missing or zero value falls back to 10', D.clampProjectileSize(undefined) === 10 && D.clampProjectileSize(0) === 10,
    D.clampProjectileSize(undefined) + '/' + D.clampProjectileSize(0));
}

console.log('\n[2] every character can be given a big projectile');
{
  const p = D.sampleProject();
  // Put a deliberately big, per-character value on every attack that can
  // actually fire a projectile.
  const targets = [];
  p.characters.forEach((c) => {
    SHOT_KEYS.forEach((key) => {
      const s = shotOf(c, key);
      const isShot = key === 'normal'
        ? c.normal.style === 'projectile'
        : ['projectile', 'orbit', 'barrage'].includes(s.shape);
      if (isShot) targets.push({ id: c.id, key, size: 90 + targets.length });
    });
  });
  check('several characters have editable projectiles', targets.length >= 6, targets.length);
  targets.forEach((t) => { shotOf(p.characters.find((c) => c.id === t.id), t.key).projectileSize = t.size; });

  const loaded = D.normalizeProject(JSON.parse(JSON.stringify(p)));
  const wrong = targets.filter((t) => shotOf(loaded.characters.find((c) => c.id === t.id), t.key).projectileSize !== t.size);
  check('a save round trip keeps every big size', wrong.length === 0,
    wrong.map((t) => `${t.id}/${t.key}=${shotOf(loaded.characters.find((c) => c.id === t.id), t.key).projectileSize} want ${t.size}`).join(', '));

  const ronin = loaded.characters.find((c) => c.id === 'char_ronin');
  check('海啸斩 is no longer pinned to 40', ronin.skills.skill1.projectileSize > 40, ronin.skills.skill1.projectileSize);

  // out-of-range values are still brought back into the legal window
  const wild = JSON.parse(JSON.stringify(p));
  wild.characters[0].normal.projectileSize = 5000;
  wild.characters[1].normal.projectileSize = -12;
  const fixed = D.normalizeProject(wild);
  check('5000 is capped at 200', fixed.characters[0].normal.projectileSize === 200, fixed.characters[0].normal.projectileSize);
  check('-12 is floored at 4', fixed.characters[1].normal.projectileSize === 4, fixed.characters[1].normal.projectileSize);
}

console.log('\n[3] old saves keep the sizes they already had');
{
  const old = D.sampleProject();
  old.version = 11;
  const newleaf = old.characters.find((c) => c.id === 'char_newleaf');
  newleaf.normal.projectileSize = 9;
  newleaf.skills.skill1.projectileSize = 18;
  newleaf.skills.skill2.projectileSize = 8;
  newleaf.skills.ultimate.projectileSize = 7;
  const ronin = old.characters.find((c) => c.id === 'char_ronin');
  ronin.skills.skill1.projectileSize = 40;
  const loaded = D.normalizeProject(old);
  const n2 = loaded.characters.find((c) => c.id === 'char_newleaf');
  check('existing sizes are untouched by the v12 migration',
    n2.normal.projectileSize === 9 && n2.skills.skill1.projectileSize === 18
    && n2.skills.skill2.projectileSize === 8 && n2.skills.ultimate.projectileSize === 7,
    [n2.normal.projectileSize, n2.skills.skill1.projectileSize, n2.skills.skill2.projectileSize, n2.skills.ultimate.projectileSize].join(','));
  check('the Ronin keeps his 40 px wave',
    loaded.characters.find((c) => c.id === 'char_ronin').skills.skill1.projectileSize === 40);
}

console.log('\n[4] the size reaches the real projectile');
{
  const p = D.sampleProject();
  const newleaf = p.characters.find((c) => c.id === 'char_newleaf');
  // drop the amp mod so the size is exactly what was configured
  newleaf.skills.skill1.mods = [];
  newleaf.skills.skill1.projectileSize = 120;
  newleaf.normal.projectileSize = 64;
  newleaf.normal.style = 'projectile';

  const g = new E.Game({
    project: p, mode: 'duel', duration: 600, difficulty: 'normal', minionLevel: 'none',
    arenaId: 'arena_plain',
    p1: { charId: 'char_newleaf', relicIds: [], human: true, label: 'P1' },
    p2: { charId: 'char_lan', relicIds: [], human: true, label: 'P2' }
  });
  g.startFight();
  const a = g.p1;
  a.ai = false;
  a.x = 700; a.y = GROUND; a.grounded = true;
  a.hitstunUntil = 0; a.stunUntil = 0; a.invulnUntil = 0;

  a.cooldowns.skill1 = 0;
  a.cooldowns.normal = 0;
  g.projectiles = [];
  g.tryCast(a, 'skill1');
  const skill = g.projectiles.map((pr) => pr.size);
  check('the skill fires five 120 px knives', skill.length === 5 && skill.every((s) => Math.abs(s - 120) < 1e-6), skill.join(','));

  g.projectiles = [];
  g.tryNormal(a);
  const normal = g.projectiles.map((pr) => pr.size);
  check('the normal attack fires a 64 px knife', normal.length === 1 && Math.abs(normal[0] - 64) < 1e-6, normal.join(','));

  g.projectiles = [];
  g.tryCast(a, 'skill1');
  const hitR = g.projectiles.map((pr) => pr.r);
  check('the hitbox radius follows the size', hitR.every((r) => Math.abs(r - 120) < 1e-6), hitR.join(','));

  // and the amp modifier still scales it from there
  a.cooldowns.skill1 = 0;
  newleaf.skills.skill1.mods = [{ id: 'amp', value: 90 }];
  g.projectiles = [];
  g.tryCast(a, 'skill1');
  const amped = g.projectiles[0] ? g.projectiles[0].size : 0;
  check('skill amp scales the bigger size', Math.abs(amped - 120 * (1 + 90 / 180)) < 1e-6, amped);
}

console.log('\n[5] the orbit and barrage paths read the same field');
{
  const p = D.sampleProject();
  const newleaf = p.characters.find((c) => c.id === 'char_newleaf');
  newleaf.skills.skill2.projectileSize = 150;
  newleaf.skills.skill2.mods = [];
  newleaf.skills.ultimate.projectileSize = 70;
  newleaf.skills.ultimate.mods = [];

  const g = new E.Game({
    project: p, mode: 'duel', duration: 600, difficulty: 'normal', minionLevel: 'none',
    arenaId: 'arena_plain',
    p1: { charId: 'char_newleaf', relicIds: [], human: true, label: 'P1' },
    p2: { charId: 'char_lan', relicIds: [], human: true, label: 'P2' }
  });
  g.startFight();
  const a = g.p1;
  a.ai = false; a.x = 700; a.y = GROUND; a.grounded = true;
  a.hitstunUntil = 0; a.stunUntil = 0; a.invulnUntil = 0;
  a.cooldowns.skill2 = 0;
  g.tryCast(a, 'skill2');
  check('环绕飞刀 carries the 150 px size', g.orbits.length === 1 && Math.abs(g.orbits[0].size - 150) < 1e-6,
    g.orbits[0] && g.orbits[0].size);

  a.cooldowns.ultimate = 0;
  g.tryCast(a, 'ultimate');
  check('一百五十把飞刀 carries the 70 px size', g.barrages.length === 1 && Math.abs(g.barrages[0].size - 70) < 1e-6,
    g.barrages[0] && g.barrages[0].size);
}

console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
