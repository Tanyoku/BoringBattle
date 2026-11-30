/* Session07 (v14): 矢量之王 — data, dimension volley, pulse beam, shield /
   speed skill, ultimate homing window, 袖珍脉冲 and 便携式液氮.
   Run: node session07/test-v14.js */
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
  const project = p1.project || p2.project || D.sampleProject();
  const g = new E.Game({
    project,
    mode: 'duel', duration: 600,
    difficulty: 'normal', minionLevel: 'none', arenaId: opts.arenaId || 'arena_plain',
    slowMode: false, slowmo: false, aiSlowmo: false,
    p1: { charId: p1.charId || 'char_vector', relicIds: p1.relicIds || [], human: true, label: 'P1' },
    p2: { charId: p2.charId || 'char_shieldtest', relicIds: p2.relicIds || [], human: true, label: 'P2' }
  });
  g.startFight();
  g.p1.ai = false; g.p2.ai = false;
  g.p1.x = 700; g.p1.y = GROUND; g.p1.grounded = true; g.p1.vx = 0; g.p1.vy = 0;
  g.p2.x = 1120; g.p2.y = GROUND; g.p2.grounded = true; g.p2.vx = 0; g.p2.vy = 0;
  g.p1.invulnUntil = 0; g.p2.invulnUntil = 0;
  g.p1.hurtInvulnUntil = 0; g.p2.hurtInvulnUntil = 0;
  g.p2.hp = 9999; g.p2.maxHp = 9999;
  return g;
}

function dummyChar(project, id, extra) {
  const c = D.makeCharacter(Object.assign({
    id, name: id, title: '', handle: '', form: 'ranger', hp: 9999
  }, extra || {}));
  project.characters.push(c);
  return c;
}

console.log('\n[1] data: version 14, Vector King kit, relics and shapes');
{
  const p = D.sampleProject();
  check('project version is 14', p.version === 14, p.version);
  const v = p.characters.find((c) => c.id === 'char_vector');
  check('Vector King exists', !!v);
  check('name / title / handle', v && v.name === '矢量之王' && v.title === '凡事有方向' && v.handle === '矢量 / 08', v && `${v.name}/${v.title}/${v.handle}`);
  check('new body form is vector', v && v.form === 'vector' && !!D.FORM_MAP.vector, v && v.form);
  check('vector mechanics flag', v && v.mechanics && v.mechanics.vector === true, v && v.mechanics);
  check('passive is 矢量维数', v && v.passive.name === '矢量维数', v && v.passive.name);
  check('normal is a 矢量射线 projectile', v && v.normal.style === 'projectile' && v.normal.projectileShape === 'vector' && v.normal.projectileBreakable === true, v && v.normal.projectileShape);
  check('normal range is longer than the stage (' + (v.normal.range / 48).toFixed(1) + ' tiles)', v.normal.range > 48 * 48, v.normal.range);
  check('skill1 is the vector pulse', v && v.skills.skill1.shape === 'pulse' && D.SHAPE_MAP.pulse && D.SHAPE_MAP.pulse.vectorOnly === true);
  check('skill1 is unbreakable and wide', v && v.skills.skill1.projectileBreakable === false && v.skills.skill1.projectileSize >= 40, v && v.skills.skill1.projectileSize);
  check('skill2 gives +50% speed for 2 s', v && v.skills.skill2.mods.some((m) => m.id === 'speedBoost' && m.value === 50 && m.duration === 2), v && JSON.stringify(v.skills.skill2.mods));
  check('skill2 shield value is 40', v && v.skills.skill2.damage === 40, v && v.skills.skill2.damage);
  check('ultimate lasts 10 s and raises dimension', v && v.skills.ultimate.ultDuration === 10, v && v.skills.ultimate.ultDuration);
  check('projectile shapes include 矢量射线', !!D.PROJECTILE_SHAPE_MAP.vector);
  const pocket = p.relics.find((r) => r.id === 'relic_pocketpulse');
  check('袖珍脉冲 is Vector King exclusive + pocketPulse', pocket && pocket.ownerId === 'char_vector' && pocket.special === 'pocketPulse', pocket && `${pocket.ownerId}/${pocket.special}`);
  const nitro = p.relics.find((r) => r.id === 'relic_liquidnitrogen');
  check('便携式液氮 gives 30% ultimate cooldown', nitro && nitro.mods.some((m) => m.id === 'ultCdr' && m.value === 30), nitro && JSON.stringify(nitro.mods));

  // v13 save migration
  const old = D.clone(p);
  old.version = 13;
  old.characters = old.characters.filter((c) => c.id !== 'char_vector');
  old.relics = old.relics.filter((r) => r.id !== 'relic_pocketpulse' && r.id !== 'relic_liquidnitrogen');
  const oldLanHp = old.characters.find((c) => c.id === 'char_lan').hp;
  const migrated = D.normalizeProject(old);
  check('v13 -> v14 migration adds Vector King', migrated.characters.some((c) => c.id === 'char_vector'));
  check('v13 -> v14 migration adds the two relics', migrated.relics.some((r) => r.id === 'relic_pocketpulse') && migrated.relics.some((r) => r.id === 'relic_liquidnitrogen'));
  check('migration leaves edited characters alone', migrated.characters.find((c) => c.id === 'char_lan').hp === oldLanHp, `${migrated.characters.find((c) => c.id === 'char_lan').hp}/${oldLanHp}`);
}

console.log('\n[2] 矢量维数: 1 by default, +1 per ultimate, one ray per dimension');
{
  const g = makeGame();
  check('starts at dimension 1', g.p1.vectorDim === 1, g.p1.vectorDim);
  g.p1.cooldowns.normal = 0;
  g.tryNormal(g.p1);
  const rays1 = g.projectiles.filter((p) => p.normal && p.shape === 'vector');
  check('dimension 1 fires one ray', rays1.length === 1, rays1.length);
  check('the ray can be shot down', rays1[0] && rays1[0].destructible === true && rays1[0].destroysProjectiles === false);
  check('the ray damage is separate (' + rays1[0].damage + ' per lane)', near(rays1[0].damage, 8, 1e-6));
  g.projectiles = [];
  g.p1.vectorDim = 3;
  g.p1.cooldowns.normal = 0;
  g.tryNormal(g.p1);
  const rays3 = g.projectiles.filter((p) => p.normal && p.shape === 'vector');
  check('dimension 3 fires three parallel rays', rays3.length === 3, rays3.length);
  const ys = rays3.map((p) => p.y).sort((a, b) => a - b);
  check('the rays are parallel, different vertical lanes', Math.abs(ys[0] - ys[2]) >= 10 && new Set(ys.map((y) => y.toFixed(1))).size === 3, ys.join(','));

  // Damage per lane: put the target in all three lanes and count.
  const before = g.p2.hp;
  g.p2.x = g.p1.x + 200;
  g.p2.y = GROUND;
  for (let i = 0; i < 30; i++) g.update(1 / 60);
  const lost = before - g.p2.hp;
  check('all three lanes can hit one target (' + lost.toFixed(0) + ' damage)', lost >= 22, lost);
}

console.log('\n[3] ultimate: dimension increase, homing turn, pocket pulse');
{
  const g = makeGame();
  g.p1.cooldowns.ultimate = 0;
  g.tryCast(g.p1, 'ultimate');
  check('ultimate raises dimension to 2', g.p1.vectorDim === 2, g.p1.vectorDim);
  check('ultimate opens a homing window', g.p1.vectorUltUntil > g.time && g.p1.ultUntil >= g.p1.vectorUltUntil, `${g.p1.vectorUltUntil}/${g.p1.ultUntil}`);
  const dimEvent = g.consumeEvents().find((e) => e.type === 'vectorDimUp');
  check('the dimension-up event carries the new count', dimEvent && dimEvent.dim === 2, dimEvent && dimEvent.dim);

  // Fire away from the enemy; during the ultimate the ray must turn once.
  g.p1.facing = -1;
  g.p1.cooldowns.normal = 0;
  g.tryNormal(g.p1);
  const ray = g.projectiles.find((p) => p.normal && p.shape === 'vector');
  check('the ray starts flying away from the enemy', ray && ray.vx < 0, ray && ray.vx);
  for (let i = 0; i < 28; i++) g.update(1 / 60);
  check('after the flight delay the ray turns toward the enemy', ray && ray.turned === true && ray.vx > 0, ray && `${ray.turned}/${ray.vx.toFixed(0)}`);
  for (let i = 0; i < 80; i++) g.update(1 / 60);
  check('the turned ray eventually hits', g.p2.hp < 9999, g.p2.hp);

  // Without the ultimate it never turns.
  const g2 = makeGame();
  g2.p1.facing = -1;
  g2.p1.cooldowns.normal = 0;
  g2.tryNormal(g2.p1);
  const ray2 = g2.projectiles.find((p) => p.normal && p.shape === 'vector');
  for (let i = 0; i < 40; i++) g2.update(1 / 60);
  check('outside the ultimate the ray keeps its course', ray2 && !ray2.turned && ray2.vx < 0, ray2 && `${ray2.turned}/${ray2.vx.toFixed(0)}`);

  // Pocket pulse adds one initial dimension.
  const g3 = makeGame({ relicIds: ['relic_pocketpulse'] });
  check('袖珍脉冲 starts at dimension 2', g3.p1.vectorDim === 2, g3.p1.vectorDim);
  g3.p1.cooldowns.normal = 0;
  g3.tryNormal(g3.p1);
  check('袖珍脉冲 fires two rays immediately', g3.projectiles.filter((p) => p.normal && p.shape === 'vector').length === 2);
}

console.log('\n[4] 矢量脉冲: wide, unbreakable, piercing multi-hit, forward knockback');
{
  const g = makeGame();
  g.p1.x = 480; g.p2.x = 860;
  g.p1.cooldowns.skill1 = 0;
  g.tryCast(g.p1, 'skill1');
  const beam = g.projectiles.find((p) => p.beam);
  check('the pulse spawns as a beam', !!beam);
  check('the beam is unbreakable and does not destroy shots', beam && beam.destructible === false && beam.destroysProjectiles === false, beam && `${beam.destructible}/${beam.destroysProjectiles}`);
  check('the beam is wide and long', beam && beam.beamWidth >= 40 && beam.beamLength >= 2000, beam && `${beam.beamWidth}/${beam.beamLength}`);
  const startHp = g.p2.hp;
  const startX = g.p2.x;
  let vxSeen = 0;
  for (let i = 0; i < 52; i++) {
    g.update(1 / 60);
    if (g.p2.vx > vxSeen) vxSeen = g.p2.vx;
    if (i === 20) check('the beam is still alive after touching the enemy', g.projectiles.some((p) => p.beam));
  }
  const dmg = startHp - g.p2.hp;
  check('multi-hit internal cooldown lands several ticks (' + dmg.toFixed(0) + ' damage)', dmg >= 24, dmg);
  check('the victim is knocked along the beam direction', vxSeen > 100 && g.p2.x > startX, `${vxSeen.toFixed(0)}px/s / ${g.p2.x.toFixed(0)}`);
  check('the beam expires after its linger time', !g.projectiles.some((p) => p.beam));
  check('pulse damage is booked to skill1', (g.p1.stats.damageBySlot.skill1 || 0) > 0, JSON.stringify(g.p1.stats.damageBySlot));

  // A destroyer shot cannot shoot the beam down.
  const g2 = makeGame();
  g2.p1.cooldowns.skill1 = 0;
  g2.tryCast(g2.p1, 'skill1');
  const beam2 = g2.projectiles.find((p) => p.beam);
  g2.spawnProjectile(g2.p2, {
    x: beam2.x + beam2.beamDir * 80, y: beam2.y, vx: 0, vy: 0, speed: 100,
    damage: 1, size: 10, shape: 'orb', color: '#fff',
    destroysProjectiles: true, destructible: true
  });
  g2.updateProjectileClashes(1 / 60);
  check('an enemy destroyer shot cannot break the pulse', g2.projectiles.includes(beam2), g2.projectiles.length);
  g2.destroyProjectilesInRect(g2.p2, {
    left: beam2.x - 20, right: beam2.x + beam2.beamDir * 300,
    top: beam2.y - 40, bottom: beam2.y + 40
  });
  check('a Ronin-style slash cannot break the pulse either', g2.projectiles.includes(beam2), g2.projectiles.length);

  // The same rule must not stop a normal destructible ray from being shot down.
  const g3 = makeGame();
  g3.p1.cooldowns.normal = 0;
  g3.tryNormal(g3.p1);
  const normalRay = g3.projectiles.find((p) => p.normal && p.shape === 'vector');
  g3.destroyProjectilesInRect(g3.p2, {
    left: normalRay.x - 20, right: normalRay.x + 20,
    top: normalRay.y - 20, bottom: normalRay.y + 20
  });
  check('a normal vector ray can still be shot down', !g3.projectiles.includes(normalRay), g3.projectiles.length);
}

console.log('\n[5] 矢量加护: +50% move speed for 2 s, 40 shield, no hidden haste');
{
  const g = makeGame();
  g.p1.cooldowns.skill2 = 0;
  g.tryCast(g.p1, 'skill2');
  check('the shield is exactly 40', near(g.p1.shield, 40, .01), g.p1.shield);
  check('the speed buff lasts 2 s', g.p1.speedUntil > g.time && near(g.p1.speedUntil - g.time, 2, .02), g.p1.speedUntil - g.time);
  check('the speed amount is +50%', g.p1.speedAmount === 50, g.p1.speedAmount);
  check('the buff type does not add hidden attack speed', !(g.p1.hasteUntil > g.time), g.p1.hasteUntil);
  check('skill2 cooldown is 6.5', near(g.p1.cooldowns.skill2, 6.5, 1e-6), g.p1.cooldowns.skill2);
  // Shield absorbs 40 before HP.
  g.p1.invulnUntil = 0; g.p1.hurtInvulnUntil = 0;
  const hp = g.p1.hp;
  g.damageFighter(g.p2, g.p1, 40, { ignoreIframes: true, noKnockback: true, sourceX: g.p2.x });
  check('40 damage is fully eaten by the shield', near(g.p1.hp, hp, .01) && g.p1.shield === 0, `${g.p1.hp}/${g.p1.shield}`);
}

console.log('\n[6] 便携式液氮: ultimate cooldown -30%');
{
  const g = makeGame();
  g.p1.cooldowns.ultimate = 0;
  g.tryCast(g.p1, 'ultimate');
  check('base ultimate cooldown is 24 s', near(g.p1.cooldowns.ultimate, 24, 1e-6), g.p1.cooldowns.ultimate);
  const g2 = makeGame({ relicIds: ['relic_liquidnitrogen'] });
  check('the relic is on the fighter', g2.p1.static.ultCdrPct === 30, g2.p1.static.ultCdrPct);
  g2.p1.cooldowns.ultimate = 0;
  g2.tryCast(g2.p1, 'ultimate');
  check('liquid nitrogen cuts it to 16.8 s', near(g2.p1.cooldowns.ultimate, 16.8, .01), g2.p1.cooldowns.ultimate);
}

console.log('\n[7] snapshot carries the new state');
{
  const g = makeGame();
  g.p1.cooldowns.skill1 = 0;
  g.tryCast(g.p1, 'skill1');
  g.p1.cooldowns.ultimate = 0;
  g.tryCast(g.p1, 'ultimate');
  const s = g.snapshot();
  const sf = s.fighters.find((f) => f.charId === 'char_vector');
  check('snapshot has vectorDim', sf && sf.vectorDim === 2, sf && sf.vectorDim);
  check('snapshot has the ultimate window', sf && sf.vectorUltUntil > s.time, sf && sf.vectorUltUntil);
  const beam = s.projectiles.find((p) => p.beam);
  check('snapshot has beam geometry', beam && beam.beamLength > 0 && beam.beamWidth > 0 && beam.front >= 0, beam && JSON.stringify(beam));
}

console.log('\n[8] AI can spend the ultimate as an opener');
{
  const g = makeGame();
  g.p1.ai = true;
  g.p1.x = 700; g.p2.x = 1000;
  g.p2.hp = 300; g.p2.maxHp = 300;
  g.p1.cooldowns.ultimate = 0;
  let cast = false;
  for (let i = 0; i < 240; i++) {
    g.updateAI(g.p1, 1 / 60);
    if (g.p1.input.pressed.ultimate) { cast = true; break; }
    g.p1.aiThink = 0;
    g.p1.input.pressed.ultimate = false;
  }
  check('the AI presses the ultimate in range', cast);
}

console.log('\n[9] full AI-vs-AI battle smoke test');
{
  const g = makeGame(null, { charId: 'char_ronin' });
  g.p1.ai = true;
  g.p2.ai = true;
  g.p2.hp = 300; g.p2.maxHp = 300;
  g.p1.x = 520; g.p2.x = 1180;
  let error = null;
  try {
    for (let i = 0; i < 1800; i++) {
      g.update(1 / 60);
      if (g.phase === 'over') break;
    }
  } catch (err) {
    error = err;
  }
  check('the full simulation runs without throwing', !error, error && error.stack);
  check('the Vector King AI casts and raises its dimension', !error && g.p1.stats.casts > 0 && g.p1.vectorDim >= 2, error ? '' : `${g.p1.stats.casts}/${g.p1.vectorDim}`);
  check('the AI battle produces damage', !error && (g.p1.stats.damageDealt > 0 || g.p2.stats.damageDealt > 0));
}

console.log('\n' + (failures ? 'FAILURES: ' + failures : 'ALL V14 VECTOR KING CHECKS PASSED'));
process.exit(failures ? 1 : 0);
