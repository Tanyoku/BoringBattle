/* Headless data/engine checks for the session01 update.
   Run: node session01/test-engine.js */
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

let failures = 0;
function check(label, condition, detail) {
  if (condition) {
    console.log('  ok   ' + label);
  } else {
    failures++;
    console.log('  FAIL ' + label + (detail ? '  -> ' + detail : ''));
  }
}

console.log('\n[1] materials');
const project = D.sampleProject();
const ground = project.materials.find((m) => m.id === 'ground');
const pad = project.materials.find((m) => m.id === 'pad');
check('普通的地 exists and is indestructible', !!ground && ground.destructible === false && ground.solid === true && ground.effect === 'none');
check('普通的地 is named 普通的地', !!ground && ground.name === '普通的地', ground && ground.name);
check('跳板 exists and is destructible', !!pad && pad.destructible === true && pad.effect === 'bounce');
check('spring renders through bounce effect data', !!project.materials.find((m) => m.id === 'spring' && m.effect === 'bounce'));

console.log('\n[2] starter arenas');
const arenaIds = project.arenas.map((a) => a.id);
for (const id of ['arena_plain', 'arena_steps', 'arena_pads']) check('project contains ' + id, arenaIds.includes(id));
const idsOf = (arena) => Array.from(new Set(arena.tiles.flat().filter(Boolean))).sort();
const plain = project.arenas.find((a) => a.id === 'arena_plain');
const steps = project.arenas.find((a) => a.id === 'arena_steps');
const pads = project.arenas.find((a) => a.id === 'arena_pads');
check('平地 only uses 普通的地', JSON.stringify(idsOf(plain)) === JSON.stringify(['ground']), JSON.stringify(idsOf(plain)));
check('台阶 only uses 普通的地', JSON.stringify(idsOf(steps)) === JSON.stringify(['ground']), JSON.stringify(idsOf(steps)));
check('跳板场 uses exactly ground + pad', JSON.stringify(idsOf(pads)) === JSON.stringify(['ground', 'pad']), JSON.stringify(idsOf(pads)));
check('跳板场 actually contains a pad', pads.tiles.flat().filter((id) => id === 'pad').length >= 5, pads.tiles.flat().filter((id) => id === 'pad').length);
check('跳板场 only has destructible pads, ground is not destructible', (() => {
  const padCount = pads.tiles.flat().filter((id) => id === 'pad').length;
  const others = pads.tiles.flat().filter((id) => id && id !== 'pad' && id !== 'ground').length;
  return padCount > 0 && others === 0 && pad.destructible && !ground.destructible;
})());
for (const arena of [plain, steps, pads]) {
  const grounded = ['p1', 'p2', 'e2', 'e3'].every((key) => {
    const s = arena.spawns[key];
    const id = arena.tiles[Math.floor(s.y)][Math.floor(s.x)];
    const mat = project.materials.find((m) => m.id === id);
    return mat && mat.solid;
  });
  check(arena.name + ' spawns stand on solid ground', grounded);
}
check('new arenas do not overlap the old ones', ['arena_neon', 'arena_grove', 'arena_foundry'].every((id) => arenaIds.includes(id)));

console.log('\n[3] Newleaf Ninja');
const leaf = project.characters.find((c) => c.id === 'char_newleaf');
check('skill1 damage 6', leaf.skills.skill1.damage === 6, leaf.skills.skill1.damage);
check('skill1 cooldown 3', leaf.skills.skill1.cooldown === 3, leaf.skills.skill1.cooldown);
check('skill2 damage 3', leaf.skills.skill2.damage === 3, leaf.skills.skill2.damage);
check('skill2 cooldown 7', leaf.skills.skill2.cooldown === 7, leaf.skills.skill2.cooldown);
check('skill2 orbit duration 1.3', leaf.skills.skill2.effectDuration === 1.3, leaf.skills.skill2.effectDuration);
check('ultimate damage 3', leaf.skills.ultimate.damage === 3, leaf.skills.ultimate.damage);
check('ultimate still 150 knives', leaf.skills.ultimate.projectileCount === 150);

console.log('\n[4] migration from a v6 project');
const old = JSON.parse(JSON.stringify(D.sampleProject()));
old.version = 6;
old.arenas = old.arenas.filter((a) => !['arena_plain', 'arena_steps', 'arena_pads'].includes(a.id));
const oldLeaf = old.characters.find((c) => c.id === 'char_newleaf');
oldLeaf.skills.skill1.damage = 16;
oldLeaf.skills.skill1.cooldown = 7;
oldLeaf.skills.skill2.damage = 7;
oldLeaf.skills.skill2.cooldown = 16;
oldLeaf.skills.skill2.effectDuration = 2;
oldLeaf.skills.ultimate.damage = 4;
const migrated = D.normalizeProject(old);
check('v6 project gains the new arenas', ['arena_plain', 'arena_steps', 'arena_pads'].every((id) => migrated.arenas.some((a) => a.id === id)));
check('v6 project gains the new materials', ['ground', 'pad'].every((id) => migrated.materials.some((m) => m.id === id)));
const mLeaf = migrated.characters.find((c) => c.id === 'char_newleaf');
check('v6 ninja gets the new skill numbers',
  mLeaf.skills.skill1.damage === 6 && mLeaf.skills.skill1.cooldown === 3 &&
  mLeaf.skills.skill2.damage === 3 && mLeaf.skills.skill2.cooldown === 7 && mLeaf.skills.skill2.effectDuration === 1.3);
check('v6 ult damage drops by exactly 1', mLeaf.skills.ultimate.damage === 3, mLeaf.skills.ultimate.damage);
const migratedAgain = D.normalizeProject(migrated);
check('v7 project is not migrated twice', migratedAgain.characters.find((c) => c.id === 'char_newleaf').skills.ultimate.damage === 3 && migratedAgain.version === D.VERSION);
check('migration is idempotent for arenas', migratedAgain.arenas.filter((a) => a.id === 'arena_pads').length === 1);

console.log('\n[5] projectile lifecycle');
function makeGame() {
  return new E.Game({
    project, mode: 'duel', duration: 120, difficulty: 'normal', minionLevel: 'none',
    arenaId: 'arena_plain',
    p1: { charId: 'char_newleaf', relicIds: [], human: true, label: 'P1' },
    p2: { charId: 'char_shi', relicIds: [], human: false, label: 'P2' }
  });
}
const arenaW = 48 * D.TILE;
const arenaH = 15 * D.TILE;

// A. configured range no longer ends a projectile in mid air
let game = makeGame();
game.startFight();
game.p2.dead = true; // keep it out of the projectile path for this test
const far = game.spawnProjectile(game.p1, { x: 100, y: 300, vx: 1000, vy: 0, range: 100, speed: 1000, damage: 1, normal: true });
for (let i = 0; i < 36; i++) game.updateProjectiles(1 / 60);
check('projectile outlives its old 100px range', game.projectiles.includes(far) && far.x > 560, 'x=' + far.x);
check('projectile life is not range based', far.life > 100, far.life);
check('projectile passes through solid terrain', (() => {
  game.projectiles = [];
  const inside = game.spawnProjectile(game.p1, { x: 100, y: arenaH - 20, vx: 500, vy: 0, speed: 500, damage: 1, normal: true });
  for (let i = 0; i < 30; i++) game.updateProjectiles(1 / 60);
  return game.projectiles.includes(inside) && inside.x > 300;
})());

// B. leaving the arena edge keeps it alive for a grace period, then removes it
game.projectiles = [];
const edge = game.spawnProjectile(game.p1, { x: arenaW - 200, y: 300, vx: 1000, vy: 0, speed: 1000, damage: 1, normal: true });
let leftAt = -1, removedAt = -1;
for (let frame = 0; frame < 240; frame++) {
  game.updateProjectiles(1 / 60);
  if (leftAt < 0 && edge.x > arenaW) leftAt = frame;
  if (removedAt < 0 && !game.projectiles.includes(edge)) removedAt = frame;
}
check('projectile leaves the arena edge', leftAt >= 0);
check('projectile survives briefly outside the arena', leftAt >= 0 && removedAt > leftAt, `left=${leftAt} removed=${removedAt}`);
check('projectile disappears about 1.5s after leaving', leftAt >= 0 && Math.abs((removedAt - leftAt) / 60 - 1.5) < 0.12, ((removedAt - leftAt) / 60).toFixed(2) + 's');

// C. hitting an enemy removes it and deals damage
game = makeGame();
game.startFight();
game.p2.invulnUntil = 0;
game.p2.hurtInvulnUntil = 0;
game.p2.x = 900;
game.p2.y = 624;
game.p2.vx = 0; game.p2.vy = 0;
const hpBefore = game.p2.hp;
const shot = game.spawnProjectile(game.p1, { x: 100, y: 624 - game.p2.h * 0.5, vx: 1200, vy: 0, speed: 1200, damage: 5, normal: true });
let hitFrame = -1;
for (let frame = 0; frame < 120; frame++) {
  game.updateProjectiles(1 / 60);
  if (hitFrame < 0 && !game.projectiles.includes(shot)) hitFrame = frame;
}
check('projectile is consumed by the enemy hit', hitFrame >= 0, 'frame=' + hitFrame);
check('enemy took damage from the projectile', game.p2.hp < hpBefore, `${hpBefore} -> ${game.p2.hp}`);
check('projectile does not survive behind the enemy', !game.projectiles.includes(shot));

console.log('\n[6] full battle loop');
game = makeGame();
for (let i = 0; i < 360; i++) game.update(1 / 60);
check('game loop runs without throwing', game.time > 4);
check('fighters remain finite', game.fighters.every((f) => Number.isFinite(f.x) && Number.isFinite(f.y) && Number.isFinite(f.hp)));

console.log('\n[7] terrain destruction rules');
{
  game = new E.Game({
    project, mode: 'duel', duration: 120, difficulty: 'ease', minionLevel: 'none',
    arenaId: 'arena_pads',
    p1: { charId: 'char_li', relicIds: [], human: true, label: 'P1' },
    p2: { charId: 'char_shi', relicIds: [], human: false, label: 'P2' }
  });
  check('跳板场 loaded', game.arena.id === 'arena_pads');
  const padX = 9, padY = 13;
  check('pad tile exists before destruction', game.arena.tiles[padY][padX] === 'pad');
  game.breakTerrain(padX * D.TILE + 24, padY * D.TILE + 24, 1, []);
  check('destructible pad is destroyed by terrain break', game.arena.tiles[padY][padX] === null, String(game.arena.tiles[padY][padX]));
  check('ground below the pad survives', game.arena.tiles[padY + 1][padX] === 'ground', String(game.arena.tiles[padY + 1][padX]));
  const groundX = 20, groundY = 13;
  check('ordinary ground exists before break', game.arena.tiles[groundY][groundX] === 'ground');
  game.breakTerrain(groundX * D.TILE + 24, groundY * D.TILE + 24, 2, []);
  check('普通的地 is indestructible', game.arena.tiles[groundY][groundX] === 'ground', String(game.arena.tiles[groundY][groundX]));
  for (const id of ['arena_plain', 'arena_steps', 'arena_pads']) {
    const g = new E.Game({
      project, mode: 'duel', duration: 120, difficulty: 'normal', minionLevel: 'light',
      arenaId: id,
      p1: { charId: 'char_newleaf', relicIds: ['relic_springbud'], human: true, label: 'P1' },
      p2: { charId: 'char_li', relicIds: [], human: false, label: 'P2' }
    });
    for (let i = 0; i < 600; i++) g.update(1 / 60);
    const ok = g.fighters.every((f) => Number.isFinite(f.x) && Number.isFinite(f.y) && f.y < g.arenaH + 200);
    check(id + ' runs a 10s AI battle', ok);
  }
}

console.log('\n[8] 品粪师 passive (dotEcho) on dummy and fighters');
{
  const projectWithDummy = D.sampleProject();
  projectWithDummy.characters.push(D.dummyCharacter());
  const makeDungGame = (dummy) => new E.Game({
    project: projectWithDummy, mode: dummy ? 'training' : 'duel', duration: 120, difficulty: 'normal', minionLevel: 'none',
    arenaId: 'arena_plain',
    p1: { charId: 'char_dung', relicIds: [], human: true, label: 'P1' },
    p2: { charId: dummy ? 'char_dummy' : 'char_shi', relicIds: [], human: false, dummy: !!dummy, label: 'P2' }
  });

  // dummy target: DoT must tick, at least 1 point per tick, and be logged
  let g = makeDungGame(true);
  g.startFight();
  const p1 = g.p1;
  const p2 = g.p2;
  p2.invulnUntil = 0;
  check('品粪师 has dotEcho 30%', p1.static.dotEchoPct === 30, p1.static.dotEchoPct);
  const dotHits = [];
  const originalEmit = g.emit.bind(g);
  g.emit = (e) => { if (e.type === 'hit' && e.dot) dotHits.push(e); originalEmit(e); };
  g.damageFighter(p1, p2, 5, { slot: 'normal', ignoreIframes: true });
  check('a 5 damage hit creates one DoT stack', p2.dotStacks.length === 1, p2.dotStacks.length);
  for (let i = 0; i < 200; i++) g.update(1 / 60);
  check('training dummy takes DoT ticks', dotHits.length === 5, dotHits.length);
  check('every DoT tick is at least 1 whole point', dotHits.length > 0 && dotHits.every((e) => e.amount === 1), dotHits.map((e) => e.amount).join(','));
  check('DoT ticks carry source and target for the DPS panel', dotHits.every((e) => e.sourceId === 'f_p1' && e.targetId === 'f_p2'));
  check('training stats include direct + DoT damage', Math.abs(p1.stats.damageDealt - 10) < 1e-6, p1.stats.damageDealt);
  check('DoT stacks expire on the dummy', p2.dotStacks.length === 0, p2.dotStacks.length);

  // normal fighter target: 5 direct + 5 DoT
  g = makeDungGame(false);
  g.startFight();
  g.p2.ai = false;
  const f1 = g.p1;
  const f2 = g.p2;
  f2.invulnUntil = 0;
  const hpBefore = f2.hp;
  g.damageFighter(f1, f2, 5, { slot: 'normal', ignoreIframes: true });
  for (let i = 0; i < 200; i++) g.update(1 / 60);
  check('normal fighter loses direct + DoT health', Math.abs(f2.hp - (hpBefore - 10)) < .01, `${hpBefore} -> ${f2.hp}`);

  // big hit keeps the 30% ratio (6 per tick, 5 ticks); checked on the dummy so
  // the target cannot heal or attack during the window
  g = makeDungGame(true);
  g.startFight();
  const b1 = g.p1;
  const b2 = g.p2;
  b2.invulnUntil = 0;
  const bigTicks = [];
  const emitBig = g.emit.bind(g);
  g.emit = (e) => { if (e.type === 'hit' && e.dot) bigTicks.push(e.amount); emitBig(e); };
  g.damageFighter(b1, b2, 100, { slot: 'skill1', ignoreIframes: true });
  for (let i = 0; i < 200; i++) g.update(1 / 60);
  check('100 damage gives 5 DoT ticks of 6', bigTicks.length === 5 && bigTicks.every((v) => v === 6), bigTicks.join(','));
  check('100 damage totals 130 direct + DoT', Math.abs(b1.stats.damageDealt - 130) < 1e-6, b1.stats.damageDealt);

  // DoT bypasses shields
  g = makeDungGame(false);
  g.startFight();
  g.p2.ai = false;
  const s1 = g.p1;
  const s2 = g.p2;
  s2.invulnUntil = 0;
  s2.shield = 50;
  const shieldHp = s2.hp;
  g.damageFighter(s1, s2, 5, { slot: 'normal', ignoreIframes: true });
  for (let i = 0; i < 200; i++) g.update(1 / 60);
  check('direct hit is absorbed by the shield', s2.shield === 45, s2.shield);
  check('DoT ignores the shield and hits health', Math.abs(s2.hp - (shieldHp - 5)) < .01, `${shieldHp} -> ${s2.hp}`);

  // real normal throw through the projectile path
  g = makeDungGame(true);
  g.startFight();
  const n1 = g.p1;
  const nd = g.p2;
  nd.startX = n1.x + 260;
  nd.x = nd.startX;
  nd.y = n1.y;
  nd.startY = n1.y;
  nd.invulnUntil = 0;
  n1.facing = 1;
  const throwHits = [];
  const emitThrow = g.emit.bind(g);
  g.emit = (e) => { if (e.type === 'hit' && e.targetId === 'f_p2') throwHits.push({ amount: e.amount, dot: !!e.dot }); emitThrow(e); };
  g.tryNormal(n1);
  for (let i = 0; i < 240; i++) g.update(1 / 60);
  check('real 飞粪 projectile hits the dummy', throwHits.some((h) => !h.dot && h.amount === 5), JSON.stringify(throwHits));
  check('real projectile triggers DoT ticks on the dummy', throwHits.filter((h) => h.dot).length === 5, JSON.stringify(throwHits));
  check('real projectile totals 10 damage', Math.abs(n1.stats.damageDealt - 10) < 1e-6, n1.stats.damageDealt);

  // DoT ticks must not hand out hurt invincibility or hitstun
  g = makeDungGame(false);
  g.startFight();
  g.p2.ai = false;
  const t1 = g.p1;
  const t2 = g.p2;
  t2.invulnUntil = 0;
  t2.hp = 500;
  t2.maxHp = 500;
  t2.hurtInvulnUntil = 0;
  t2.hitstunUntil = 0;
  g.damageFighter(t1, t2, 100, { slot: 'skill1', ignoreIframes: true });
  const iframesFromHit = t2.hurtInvulnUntil;
  const stunFromHit = t2.hitstunUntil;
  for (let i = 0; i < 36; i++) g.update(1 / 60); // a DoT tick lands at +0.5s
  check('DoT tick does not refresh hurt i-frames', t2.hurtInvulnUntil <= iframesFromHit + 1e-6, `${iframesFromHit} -> ${t2.hurtInvulnUntil}`);
  check('DoT tick does not refresh hitstun', t2.hitstunUntil <= stunFromHit + 1e-6, `${stunFromHit} -> ${t2.hitstunUntil}`);
  const duringDot = g.damageFighter(t1, t2, 5, { slot: 'normal', ignoreIframes: false });
  check('direct attacks still land while DoT is ticking', duringDot > 0, duringDot);
}

console.log('\n[9] global hit invincibility setting');
{
  const sample = D.sampleProject();
  check('sample project turns hit invincibility off by default', sample.settings.hurtInvuln === 0, sample.settings.hurtInvuln);

  const makeHurtGame = (seconds) => {
    const proj = D.sampleProject();
    proj.settings.hurtInvuln = seconds;
    const g = new E.Game({
      project: proj, mode: 'duel', duration: 120, difficulty: 'normal', minionLevel: 'none',
      arenaId: 'arena_plain',
      p1: { charId: 'char_lan', relicIds: [], human: true, label: 'P1' },
      p2: { charId: 'char_shi', relicIds: [], human: false, label: 'P2' }
    });
    g.startFight();
    g.p2.ai = false;
    g.p2.invulnUntil = 0;
    g.p2.hp = 500;
    g.p2.maxHp = 500;
    return g;
  };

  let g = makeHurtGame(0);
  check('engine reads the project setting', g.hurtInvuln === 0, g.hurtInvuln);
  const h1 = g.damageFighter(g.p1, g.p2, 5, { slot: 'normal' });
  const h2 = g.damageFighter(g.p1, g.p2, 5, { slot: 'normal' });
  check('0 = every hit lands (no per-hit i-frames)', h1 === 5 && h2 === 5 && g.p2.hp === 490, `${h1}/${h2} hp=${g.p2.hp}`);

  g = makeHurtGame(0.3);
  check('engine reads a non-zero setting', g.hurtInvuln === 0.3, g.hurtInvuln);
  const a1 = g.damageFighter(g.p1, g.p2, 5, { slot: 'normal' });
  const a2 = g.damageFighter(g.p1, g.p2, 5, { slot: 'normal' });
  check('0.3s window blocks an immediate second hit', a1 === 5 && a2 === 0, `${a1}/${a2}`);
  for (let i = 0; i < 19; i++) g.update(1 / 60);
  const a3 = g.damageFighter(g.p1, g.p2, 5, { slot: 'normal' });
  check('the window expires after 0.3s', a3 === 5, a3);

  // normalization / clamping
  const raw = JSON.parse(JSON.stringify(D.sampleProject()));
  raw.settings = { sound: true, hurtInvuln: '0.15' };
  const norm = D.normalizeProject(raw);
  check('string values normalize to numbers', norm.settings.hurtInvuln === 0.15, norm.settings.hurtInvuln);
  raw.settings.hurtInvuln = -4;
  check('negative values clamp to 0', D.normalizeProject(raw).settings.hurtInvuln === 0);
  raw.settings.hurtInvuln = 99;
  check('huge values clamp to 2s', D.normalizeProject(raw).settings.hurtInvuln === 2);
  const old = JSON.parse(JSON.stringify(D.sampleProject()));
  old.settings = { sound: true };
  check('old projects without the field default to 0', D.normalizeProject(old).settings.hurtInvuln === 0);
}

console.log('\n[10] sealed relics, Spring Bud, Loopback');
{
  const p = D.sampleProject();
  const general = ['relic_feather', 'relic_iron', 'relic_prism', 'relic_cocoon', 'relic_hourglass', 'relic_bell', 'relic_coil', 'relic_claw', 'relic_wick'];
  check('all non-exclusive sample relics are sealed', general.every((id) => (p.relics.find((r) => r.id === id) || {}).sealed === true));
  check('exclusive sample relics stay usable', p.relics.filter((r) => r.ownerId).every((r) => !r.sealed));
  const sealedEquipped = p.lobby.p1Relics.concat(p.lobby.p2Relics).filter((id) => (p.relics.find((r) => r.id === id) || {}).sealed);
  check('default loadouts contain no sealed relics', sealedEquipped.length === 0, sealedEquipped.join(','));
  const bud = p.relics.find((r) => r.id === 'relic_springbud');
  check('Spring Bud is 15% CDR', bud.trigger === 'always' && bud.mods.length === 1 && bud.mods[0].id === 'cdr' && bud.mods[0].value === 15);
  const loop = p.relics.find((r) => r.id === 'relic_loop');
  check('Loopback relic exists for 品粪师', !!loop && loop.ownerId === 'char_dung' && loop.mods[0].id === 'ultDotHeal' && loop.mods[0].value === 50);

  const old = JSON.parse(JSON.stringify(p));
  old.version = 7;
  old.relics.forEach((r) => { r.sealed = false; });
  const oldBud = old.relics.find((r) => r.id === 'relic_springbud');
  oldBud.mods = [{ id: 'atkSpeed', value: 18 }, { id: 'normalLifesteal', value: 25 }];
  oldBud.desc = '攻速 +18%，普攻吸血 25%。';
  old.relics = old.relics.filter((r) => r.id !== 'relic_loop');
  old.lobby.p1Relics = ['relic_springbud', 'relic_feather', 'relic_iron'];
  old.lobby.p2Relics = ['relic_bumpad', 'relic_iron', 'relic_coil'];
  const mig = D.normalizeProject(old);
  check('v7 general relics become sealed', mig.relics.find((r) => r.id === 'relic_feather').sealed === true);
  check('v7 exclusive relics stay unsealed', mig.relics.filter((r) => r.ownerId).every((r) => !r.sealed));
  check('v7 loadout drops sealed relics', mig.lobby.p1Relics.length === 1 && mig.lobby.p1Relics[0] === 'relic_springbud', mig.lobby.p1Relics.join(','));
  check('v7 loadout keeps 软垫', mig.lobby.p2Relics.length === 1 && mig.lobby.p2Relics[0] === 'relic_bumpad', mig.lobby.p2Relics.join(','));
  check('v7 Spring Bud is retuned', mig.relics.find((r) => r.id === 'relic_springbud').mods[0].id === 'cdr');
  check('v7 gains 回环之物', mig.relics.some((r) => r.id === 'relic_loop'));
}

console.log('\n[11] HP and blink range');
{
  const p = D.sampleProject();
  const byId = Object.fromEntries(p.characters.map((c) => [c.id, c]));
  const ids = ['char_lan', 'char_shi', 'char_li', 'char_yuan', 'char_newleaf', 'char_dung'];
  check('all default characters sit around 200 HP', ids.every((id) => byId[id].hp >= 190 && byId[id].hp <= 220), ids.map((id) => byId[id].hp).join(','));
  check('left/right blink range increased', ['char_lan', 'char_shi', 'char_yuan', 'char_newleaf', 'char_dung'].every((id) => byId[id].dash.distance >= 330), ids.map((id) => byId[id].dash.distance).join(','));
  const old = JSON.parse(JSON.stringify(p));
  old.version = 7;
  old.characters.find((c) => c.id === 'char_lan').hp = 148;
  old.characters.find((c) => c.id === 'char_lan').dash.distance = 290;
  const mig = D.normalizeProject(old);
  const lan = mig.characters.find((c) => c.id === 'char_lan');
  check('v7 HP migrates to ~200', lan.hp === 200, lan.hp);
  check('v7 blink migrates to the longer range', lan.dash.distance === 380, lan.dash.distance);
}

console.log('\n[12] Spring Bud cooldown reduction in combat');
{
  const proj = D.sampleProject();
  const g = new E.Game({
    project: proj, mode: 'duel', duration: 120, difficulty: 'normal', minionLevel: 'none', arenaId: 'arena_plain',
    p1: { charId: 'char_newleaf', relicIds: ['relic_springbud'], human: true, label: 'P1' },
    p2: { charId: 'char_shi', relicIds: [], human: false, label: 'P2' }
  });
  g.startFight();
  check('Spring Bud grants 15% global CDR', g.p1.static.cdrPct === 15, g.p1.static.cdrPct);
  g.p1.cooldowns.skill1 = 0;
  g.tryCast(g.p1, 'skill1');
  check('skill1 cooldown is 15% shorter', Math.abs(g.p1.cooldowns.skill1 - 2.55) < 1e-6, g.p1.cooldowns.skill1);
  g.p1.cooldowns.skill2 = 0;
  g.tryCast(g.p1, 'skill2');
  check('skill2 cooldown is 15% shorter', Math.abs(g.p1.cooldowns.skill2 - 5.95) < 1e-6, g.p1.cooldowns.skill2);
}

console.log('\n[13] 回环之物 heals DoT during the ultimate');
{
  const proj = D.sampleProject();
  proj.characters.push(D.dummyCharacter());
  const g = new E.Game({
    project: proj, mode: 'training', duration: 0, difficulty: 'normal', minionLevel: 'none', arenaId: 'arena_plain',
    p1: { charId: 'char_dung', relicIds: ['relic_loop'], human: true, label: 'P1' },
    p2: { charId: 'char_dummy', relicIds: [], dummy: true, label: '木桩' }
  });
  g.startFight();
  const p1 = g.p1;
  const p2 = g.p2;
  p2.invulnUntil = 0;
  p1.hp = 100;
  check('Loopback static value is 50%', p1.static.ultDotHeal === 50, p1.static.ultDotHeal);

  // outside the ultimate: no healing
  g.damageFighter(p1, p2, 5, { slot: 'normal', ignoreIframes: true });
  for (let i = 0; i < 200; i++) g.update(1 / 60);
  check('no healing outside the ultimate', p1.hp === 100, p1.hp);

  // during the ultimate: 5 DoT ticks of 1 heal ceil(0.5)=1 each
  p1.ultUntil = g.time + 10;
  g.damageFighter(p1, p2, 5, { slot: 'normal', ignoreIframes: true });
  const beforeSmall = p1.hp;
  for (let i = 0; i < 200; i++) g.update(1 / 60);
  check('Loopback heals 1 per 1-damage tick', Math.abs(p1.hp - (beforeSmall + 5)) < 1e-6, `${beforeSmall} -> ${p1.hp}`);

  // big hit: 100 damage -> 30 DoT -> 6 per tick -> 3 healing per tick
  p1.ultUntil = g.time + 10;
  g.damageFighter(p1, p2, 100, { slot: 'skill1', ignoreIframes: true });
  const beforeBig = p1.hp;
  for (let i = 0; i < 200; i++) g.update(1 / 60);
  check('Loopback heals 3 per 6-damage tick', Math.abs(p1.hp - (beforeBig + 15)) < 1e-6, `${beforeBig} -> ${p1.hp}`);
}

console.log('\n[14] down blink');
{
  const project = D.sampleProject();
  const make = (arenaId) => new E.Game({
    project, mode: 'duel', duration: 120, difficulty: 'normal', minionLevel: 'none', arenaId: arenaId || 'arena_plain',
    p1: { charId: 'char_lan', relicIds: [], human: true, label: 'P1' },
    p2: { charId: 'char_shi', relicIds: [], human: false, label: 'P2' }
  });
  let g = make();
  g.startFight();
  g.p2.ai = false;
  let f = g.p1;
  f.cooldowns.dash = 0;
  f.invulnUntil = 0;
  f.x = 400; f.y = 624; f.grounded = true;
  const grounded = g.tryDashDown(f);
  check('down blink does not fire into solid ground', grounded === false && f.cooldowns.dash === 0 && f.y === 624, `${grounded} cd=${f.cooldowns.dash} y=${f.y}`);

  f.y = 100; f.grounded = false; f.cooldowns.dash = 0;
  const startY = f.y;
  const air = g.tryDashDown(f);
  check('down blink moves down in the air', air === true && f.y - startY > 300, f.y - startY);
  check('down blink spends the shared cooldown', f.cooldowns.dash > 0, f.cooldowns.dash);
  check('down blink grants the blink i-frames', f.invulnUntil >= g.time + 0.2, f.invulnUntil - g.time);

  const g2 = make('arena_neon');
  g2.startFight();
  g2.p2.ai = false;
  const f2 = g2.p1;
  f2.cooldowns.dash = 0;
  f2.x = 5 * D.TILE; f2.y = 480; f2.grounded = true;
  const throughGlass = g2.tryDashDown(f2);
  check('down blink passes through one-way platforms', throughGlass === true && f2.y > 540 && f2.y <= 624, f2.y);

  const g3 = make();
  g3.startFight();
  g3.p2.ai = false;
  const f3 = g3.p1;
  f3.x = 400; f3.y = 100; f3.vy = 0; f3.grounded = false; f3.input.down = true;
  for (let i = 0; i < 30; i++) g3.updateFighter(f3, 1 / 60);
  check('holding down no longer fast-falls', f3.vy < 1300, f3.vy);

  const g4 = make();
  g4.startFight();
  g4.p2.ai = false;
  const f4 = g4.p1;
  f4.x = 400; f4.y = 624; f4.grounded = true; f4.nextJumpAt = 0; f4.vy = 0;
  f4.input.pressed.jump = true;
  g4.updateFighter(f4, 1 / 60);
  check('jump still works after the change', f4.vy < 0, f4.vy);

  const g5 = make();
  g5.startFight();
  g5.p2.ai = false;
  const f5 = g5.p1;
  f5.x = 400; f5.y = 100; f5.vy = 0; f5.grounded = false; f5.cooldowns.dash = 0;
  f5.input.pressed.down = true;
  g5.updateFighter(f5, 1 / 60);
  check('down input triggers the down blink', f5.y > 300 && f5.cooldowns.dash > 0, `y=${f5.y} cd=${f5.cooldowns.dash}`);
}

console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
