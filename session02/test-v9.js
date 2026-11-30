/* Session02 (v9): projectile destruction + four new relics.
   Run: node session02/test-v9.js */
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

function makeGame(p1, p2) {
  p1 = p1 || {};
  p2 = p2 || {};
  const g = new E.Game({
    project: p1.project || p2.project || D.sampleProject(), mode: 'duel', duration: 600,
    difficulty: 'normal', minionLevel: 'none', arenaId: 'arena_plain',
    p1: { charId: p1.charId || 'char_newleaf', relicIds: p1.relicIds || [], human: true, label: 'P1' },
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

/* ---------------------------------------------------------------- */
console.log('\n[1] projectile-vs-projectile rules');
function clash(overridesA, overridesB) {
  const g = makeGame();
  const a = g.spawnProjectile(g.p1, Object.assign({ x: 600, y: 400, vx: 600, vy: 0, speed: 600, damage: 5, size: 9, normal: false }, overridesA));
  const b = g.spawnProjectile(g.p2, Object.assign({ x: 620, y: 400, vx: -600, vy: 0, speed: 600, damage: 5, size: 9, normal: false }, overridesB));
  g.updateProjectileClashes(1 / 60);
  return { g, a, b };
}
{
  const { g, a, b } = clash({ destroysProjectiles: true }, {});
  check('the destroyer removes the enemy projectile', b.gone === true, b.gone);
  check('the destroyer keeps flying', a.gone !== true, a.gone);
  check('destroyed projectiles leave the field', g.projectiles.length === 1 && g.projectiles[0] === a, g.projectiles.length);
}
{
  // events are emitted on the break
  const g = makeGame();
  const a = g.spawnProjectile(g.p1, { x: 600, y: 400, vx: 0, speed: 0, damage: 5, size: 9, destroysProjectiles: true });
  const b = g.spawnProjectile(g.p2, { x: 610, y: 400, vx: 0, speed: 0, damage: 5, size: 9 });
  const broke = [];
  const emit = g.emit.bind(g);
  g.emit = (e) => { if (e.type === 'projBreak') broke.push(e); emit(e); };
  g.updateProjectileClashes(1 / 60);
  check('the clash emits a projBreak event', broke.length === 1, broke.length);
}
{
  const { a, b } = clash({ destroysProjectiles: true, destructible: false }, { destroysProjectiles: true });
  check('an unbreakable destroyer survives a clash', a.gone !== true && b.gone === true, `${a.gone}/${b.gone}`);
}
{
  const { a, b } = clash({ destroysProjectiles: true }, { destroysProjectiles: true });
  check('two breakable destroyers cancel each other', a.gone === true && b.gone === true, `${a.gone}/${b.gone}`);
}
{
  const { a, b } = clash({}, {});
  check('two ordinary projectiles pass through each other', !a.gone && !b.gone);
}
{
  const { a, b } = clash({ destroysProjectiles: true }, { destructible: false });
  check('a destroyer cannot break an unbreakable target', !a.gone && !b.gone);
}
{
  const g = makeGame();
  const x1 = g.spawnProjectile(g.p1, { x: 600, y: 400, vx: 0, speed: 1, size: 9, damage: 1, destroysProjectiles: true });
  const x2 = g.spawnProjectile(g.p1, { x: 601, y: 400, vx: 0, speed: 1, size: 9, damage: 1, destroysProjectiles: true });
  g.updateProjectileClashes(1 / 60);
  check('friendly projectiles never clash', !x1.gone && !x2.gone);
}

console.log('\n[2] the flags come from the skill / normal data');
{
  const project = D.sampleProject();
  const leaf = project.characters.find((c) => c.id === 'char_newleaf');
  leaf.skills.skill1.projectileBreaks = true;
  leaf.skills.skill1.projectileBreakable = false;
  const g = makeGame({ project });
  g.p1.cooldowns.skill1 = 0;
  g.tryCast(g.p1, 'skill1');
  const shots = g.projectiles.filter((p) => p.skillKey === 'skill1');
  check('skill projectiles inherit 击落飞行物', shots.length > 0 && shots.every((p) => p.destroysProjectiles === true), shots.length);
  check('skill projectiles inherit 会被击落 off', shots.length > 0 && shots.every((p) => p.destructible === false));
}
{
  const project = D.sampleProject();
  project.characters.find((c) => c.id === 'char_newleaf').normal.projectileBreaks = true;
  const g = makeGame({ project });
  g.tryNormal(g.p1);
  check('normal projectiles inherit the flags too', g.projectiles.length > 0 && g.projectiles.every((p) => p.destroysProjectiles === true));
}
{
  const g = makeGame();
  g.tryNormal(g.p1);
  check('默认不击落、会被击落', g.projectiles.every((p) => !p.destroysProjectiles && p.destructible), g.projectiles.length);
}

console.log('\n[3] 鸟毛: +20% move speed');
{
  const g = makeGame({ relicIds: ['relic_birdfeather'] });
  const base = D.sampleProject().characters.find((c) => c.id === 'char_newleaf').speed;
  check('鸟毛 is always-on', g.p1.sources.some((s) => s.relic && s.relic.id === 'relic_birdfeather' && s.trigger === 'always'));
  check('move speed is 1.2x', Math.abs(g.p1.static.speed - base * 1.2) < 1e-6, g.p1.static.speed);
  const plain = makeGame();
  check('without the relic the speed is the base value', Math.abs(plain.p1.static.speed - base) < 1e-6, plain.p1.static.speed);
}

console.log('\n[4] 奥义流星: a 5-damage meteor on every skill cast');
{
  const g = makeGame({ relicIds: ['relic_meteor'] });
  const a = g.p1, b = g.p2;
  g.projectiles = [];
  a.cooldowns.skill1 = 0;
  g.tryCast(a, 'skill1');
  const meteors = g.projectiles.filter((p) => p.label === '奥义流星');
  check('casting skill1 fires one meteor', meteors.length === 1, meteors.length);
  const m = meteors[0];
  check('the meteor deals 5 damage', m && m.damage === 5, m && m.damage);
  check('the meteor is small', m && m.size <= 7, m && m.size);
  check('the meteor flies toward the enemy', m && m.vx > 0 && m.vy > -0.6, m && `${m.vx.toFixed(0)},${m.vy.toFixed(0)}`);

  g.projectiles = [];
  a.cooldowns.ultimate = 0;
  g.tryCast(a, 'ultimate');
  check('casting the ultimate fires another meteor', g.projectiles.some((p) => p.label === '奥义流星'));

  g.projectiles = [];
  a.cooldowns.dash = 0;
  g.tryDash(a, 1);
  check('dash does not fire a meteor', !g.projectiles.some((p) => p.label === '奥义流星'), g.projectiles.length);

  const plain = makeGame();
  plain.projectiles = [];
  plain.p1.cooldowns.skill1 = 0;
  plain.tryCast(plain.p1, 'skill1');
  check('without the relic no meteor appears', !plain.projectiles.some((p) => p.label === '奥义流星'));
}
{
  // the meteor actually hits and hurts the target
  const g = makeGame({ relicIds: ['relic_meteor'] });
  g.p1.x = 700; g.p2.x = 1000;
  g.p1.cooldowns.skill1 = 0;
  g.tryCast(g.p1, 'skill1');
  const hp0 = g.p2.hp;
  for (let i = 0; i < 60; i++) g.update(1 / 60);
  check('the meteor damages the target', g.p2.hp < hp0, hp0 - g.p2.hp);
}

console.log('\n[5] 护盾吸取: 30% DR while a shield is up');
{
  const g = makeGame({}, { relicIds: ['relic_shieldsiphon'] });
  const p2 = g.p2;
  check('shieldDr is read from the relic', p2.static.shieldDr === 30, p2.static.shieldDr);
  p2.shield = 100;
  p2.hp = 500; p2.maxHp = 500;
  const hp0 = p2.hp;
  g.damageFighter(g.p1, p2, 10, { ignoreIframes: true, ignoreShield: true });
  check('a 10 damage hit becomes 7 while shielded', Math.abs((hp0 - p2.hp) - 7) < 1e-6, hp0 - p2.hp);
  p2.shield = 0;
  const hp1 = p2.hp;
  g.damageFighter(g.p1, p2, 10, { ignoreIframes: true, ignoreShield: true });
  check('without a shield the full 10 lands', Math.abs((hp1 - p2.hp) - 10) < 1e-6, hp1 - p2.hp);

  // the shield is still the first thing to eat the hit
  p2.shield = 100;
  const sh1 = p2.shield;
  g.damageFighter(g.p1, p2, 10, { ignoreIframes: true });
  check('the reduced hit is taken out of the shield first', Math.abs((sh1 - p2.shield) - 7) < 1e-6, sh1 - p2.shield);

  const plain = makeGame();
  plain.p2.shield = 100; plain.p2.hp = 500; plain.p2.maxHp = 500;
  const ph = plain.p2.hp;
  plain.damageFighter(plain.p1, plain.p2, 10, { ignoreIframes: true, ignoreShield: true });
  check('without the relic a shielded target still takes 10', Math.abs((ph - plain.p2.hp) - 10) < 1e-6, ph - plain.p2.hp);
}

console.log('\n[6] 折扣券: 10% of the cast skill\'s cooldown comes back');
{
  const g = makeGame({ relicIds: ['relic_coupon'] });
  const a = g.p1;
  a.cooldowns.skill1 = 0; a.cooldowns.skill2 = 0;
  g.tryCast(a, 'skill1');
  const base1 = D.sampleProject().characters.find((c) => c.id === 'char_newleaf').skills.skill1.cooldown;
  check('skill1 cooldown is 10% shorter (2.7 instead of 3)', Math.abs(a.cooldowns.skill1 - base1 * .9) < 1e-6, a.cooldowns.skill1);
  check('other skills keep their full cooldown', a.cooldowns.skill2 === 0, a.cooldowns.skill2);

  g.tryCast(a, 'skill2');
  const base2 = D.sampleProject().characters.find((c) => c.id === 'char_newleaf').skills.skill2.cooldown;
  check('skill2 cooldown is 10% shorter too', Math.abs(a.cooldowns.skill2 - base2 * .9) < 1e-6, a.cooldowns.skill2);

  const plain = makeGame();
  plain.p1.cooldowns.skill1 = 0;
  plain.tryCast(plain.p1, 'skill1');
  check('without the relic the cooldown stays full', Math.abs(plain.p1.cooldowns.skill1 - base1) < 1e-6, plain.p1.cooldowns.skill1);
}
{
  // stacking with the Spring Bud's 15% CDR: 3 * .85 - 3 * .10 = 2.25
  const g = makeGame({ relicIds: ['relic_coupon', 'relic_springbud'] });
  g.p1.cooldowns.skill1 = 0;
  g.tryCast(g.p1, 'skill1');
  check('折扣券 stacks with 春天芽', Math.abs(g.p1.cooldowns.skill1 - 2.25) < 1e-6, g.p1.cooldowns.skill1);
}

console.log('\n[7] the four relics in the project data');
{
  const p = D.sampleProject();
  const ids = ['relic_birdfeather', 'relic_meteor', 'relic_shieldsiphon', 'relic_coupon'];
  check('all four exist', ids.every((id) => p.relics.some((r) => r.id === id)), p.relics.map((r) => r.id).join(','));
  check('they are general (no owner)', ids.every((id) => !p.relics.find((r) => r.id === id).ownerId));
  check('they are not sealed', ids.every((id) => p.relics.find((r) => r.id === id).sealed === false));
  check('project version is current', p.version === D.VERSION, p.version);

  // an existing v8 save picks them up on load
  const old = JSON.parse(JSON.stringify(p));
  old.version = 8;
  old.relics = old.relics.filter((r) => !ids.includes(r.id));
  old.characters.forEach((c) => {
    delete c.normal.projectileBreaks;
    delete c.normal.projectileBreakable;
    delete c.skills.skill1.projectileBreaks;
    Object.keys(c.skills).forEach((k) => { delete c.skills[k].projectileBreakable; });
  });
  const migrated = D.normalizeProject(old);
  check('v8 saves gain the four relics', ids.every((id) => migrated.relics.some((r) => r.id === id)));
  check('v8 saves gain the projectile flags with defaults',
    migrated.characters.every((c) => c.normal.projectileBreaks === false && c.normal.projectileBreakable === true &&
      ['skill1', 'skill2', 'ultimate'].every((k) => c.skills[k].projectileBreaks === false && c.skills[k].projectileBreakable === true)));
  check('the migration is idempotent', D.normalizeProject(migrated).relics.filter((r) => r.id === 'relic_meteor').length === 1);
}

console.log('\n[8] the new relics run inside a real battle');
{
  const g = makeGame({ relicIds: ['relic_birdfeather', 'relic_meteor', 'relic_shieldsiphon', 'relic_coupon'] });
  g.p1.hp = 9999; g.p1.maxHp = 9999;
  let ok = true;
  for (let i = 0; i < 60 * 20 && ok; i++) {
    if (i % 30 === 0) g.p1.cooldowns.skill1 = 0;
    if (i % 45 === 0) g.p1.input.pressed.skill1 = true;
    if (i % 120 === 0) g.p1.input.pressed.ultimate = true;
    g.update(1 / 60);
    ok = g.fighters.every((f) => Number.isFinite(f.x) && Number.isFinite(f.y) && Number.isFinite(f.hp));
  }
  check('a 20s battle with all four relics runs clean', ok);
  check('no orphaned projectiles pile up', g.projectiles.length < 200, g.projectiles.length);
}

console.log('\n[9] a destroyer shots down a real knife storm');
{
  const realRandom = Math.random;
  let seed = 42;
  Math.random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const project = D.sampleProject();
  const lan = project.characters.find((c) => c.id === 'char_lan');
  lan.normal = Object.assign({}, lan.normal, {
    style: 'projectile', damage: 1, attackSpeed: 3, range: 1200,
    projectileCount: 1, projectileSpeed: 1300, projectileShape: 'orb', projectileSize: 8,
    projectileBreaks: true, projectileBreakable: false
  });
  const g = makeGame({ charId: 'char_lan', project }, { charId: 'char_newleaf', project });
  g.p1.x = 1200; g.p1.facing = -1;
  g.p2.x = 600; g.p2.facing = 1;
  g.p1.hp = 99999; g.p1.maxHp = 99999;
  let breaks = 0, destroyedKnives = 0;
  const emit = g.emit.bind(g);
  g.emit = (e) => {
    if (e.type === 'projBreak') breaks++;
    emit(e);
  };
  g.tryCast(g.p2, 'ultimate');
  let ok = true;
  for (let i = 0; i < 60 * 9 && ok; i++) {
    g.p1.cooldowns.normal = 0;
    g.p1.input.pressed.normal = true;
    g.update(1 / 60);
    ok = Number.isFinite(g.p1.x) && Number.isFinite(g.p2.x);
  }
  Math.random = realRandom;
  check('the battle stays finite', ok);
  check('the destroyer shoots knives down', breaks > 0, breaks);
  check('the destroyer survives its own breaks', g.p1.hp > 0, g.p1.hp);
}

console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
