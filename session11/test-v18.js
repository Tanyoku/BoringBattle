/* Session11 (0.9.18 / save v17): Boxer mechanics and the new 拳影 projectile,
   awakened identities, awakened portraits, and the additive v15 -> v17 /
   targeted v16 -> v17 migrations.
   Run: node session11/test-v18.js */
const path = require('path');
const fs = require('fs');
global.window = {};
require('../js/data.js');
require('../js/engine.js');
const D = window.SF.DATA;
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
function section(title) { console.log('\n[' + title + ']'); }

/* ------------------------------------------------------------------ */
section('1. roster, names and the new body type');
const project = D.sampleProject();
const boxer = project.characters.find((c) => c.id === 'char_boxer');
check('project version is 17', project.version === 17, project.version);
check('the sample now has 9 characters', project.characters.length === 9, project.characters.length);
check('the Boxer exists', !!boxer);
eq('Boxer name', boxer.name, '拳击手');
eq('Boxer intro line', boxer.title, '因为被诱骗吸毒而失去了人生');
eq('Boxer awakened name', boxer.awakenName, '极限人');
eq('Boxer awakened intro', boxer.awakenTitle, '纵横世界的花海，他最为热爱。');
check('Boxer uses the boxer body type', boxer.form === 'boxer' && D.FORM_MAP.boxer, boxer.form);
check('Boxer has its own mechanics flag', boxer.mechanics && boxer.mechanics.boxer === true);
eq('there are now 8 body types', D.FORMS.length, 8);
const identities = {
  char_newleaf: ['枯影', '平静地用飞刀埋葬'],
  char_dung: ['欲望主厨', '人类有三大欲望…'],
  char_ronin: ['最后剑豪', '我拒绝了结束'],
  char_vector: ['相位神', '↑↑↓↓←→←→']
};
Object.entries(identities).forEach(([id, [name, title]]) => {
  const c = project.characters.find((x) => x.id === id);
  eq(id + ' awakened name', c.awakenName, name);
  eq(id + ' awakened intro', c.awakenTitle, title);
  // The base identity is still untouched.
  check(id + ' base name is still the original', c.name === ({ char_newleaf: '新叶忍者', char_dung: '品粪师', char_ronin: '末日浪人', char_vector: '矢量之王' })[id], c.name);
});

section('2. Boxer kit values and the exclusive relic');
eq('normal damage', boxer.normal.damage, 6);
eq('normal speed', boxer.normal.attackSpeed, 6);
eq('normal is now a projectile', boxer.normal.style, 'projectile');
eq('normal name is 拳影', boxer.normal.name, '拳影');
eq('normal range is the 150 px fist travel', boxer.normal.range, 150);
eq('normal projectile shape is fist', boxer.normal.projectileShape, 'fist');
eq('normal projectile size is half the Ronin slash', boxer.normal.projectileSize, 32);
eq('normal projectile speed', boxer.normal.projectileSpeed, 720);
check('normal cannot shoot down projectiles', boxer.normal.projectileBreaks === false);
check('the fist shadow can itself be shot down', boxer.normal.projectileBreakable === true);
check('fist is a known projectile shape', !!D.PROJECTILE_SHAPE_MAP.fist);
check('passive heals 1 when hit', JSON.stringify(boxer.passive.mods.find((m) => m.id === 'hitHeal')) === JSON.stringify({ id: 'hitHeal', value: 1, duration: 0 }));
check('passive scales attack speed with missing health', boxer.passive.mods.some((m) => m.id === 'missingHaste' && m.value === 100));
eq('skill 1 cooldown', boxer.skills.skill1.cooldown, 10);
eq('skill 1 haste', boxer.skills.skill1.mods.find((m) => m.id === 'haste').value, 300);
eq('skill 1 duration', boxer.skills.skill1.mods.find((m) => m.id === 'haste').duration, 4);
eq('skill 2 range', boxer.skills.skill2.range, 150);
eq('skill 2 cooldown', boxer.skills.skill2.cooldown, 4.5);
eq('ultimate cooldown', boxer.skills.ultimate.cooldown, 34);
eq('ultimate duration', boxer.skills.ultimate.ultDuration, 10);
eq('ultimate heal', boxer.skills.ultimate.ultHeal, 150);
const oldPhoto = project.relics.find((r) => r.id === 'relic_oldphoto');
check('旧相片 exists and belongs to the Boxer', oldPhoto && oldPhoto.ownerId === 'char_boxer', oldPhoto && oldPhoto.ownerId);
check('旧相片 has the oldPhoto special', oldPhoto.special === 'oldPhoto');
check('旧相片 uses the photo icon', D.relicIconOf(oldPhoto) === 'photo', D.relicIconOf(oldPhoto));

section('3. awakening layer');
const awBoxer = D.awakenCharacter(boxer);
eq('awakened display name', awBoxer.name, '极限人');
eq('awakened display title', awBoxer.title, '纵横世界的花海，他最为热爱。');
check('base Boxer name is untouched by the derivation', boxer.name === '拳击手');
check('awakened passive gains 2 shield per hit', awBoxer.passive.mods.some((m) => m.id === 'hitShield' && m.value === 2));
eq('awakened skill 1 reaches 500% haste', awBoxer.skills.skill1.mods.find((m) => m.id === 'haste' && m.value === 500).value, 500);
eq('awakened ultimate adds 30% move speed for 10s', awBoxer.skills.ultimate.mods.find((m) => m.id === 'speedBoost').value, 30);
check('base ultimate has no move-speed mod', !boxer.skills.ultimate.mods.some((m) => m.id === 'speedBoost'));
const awLeaf = D.awakenCharacter(project.characters.find((c) => c.id === 'char_newleaf'));
eq('newleaf awakens into 枯影', awLeaf.name, '枯影');
eq('newleaf base name remains 新叶忍者', project.characters.find((c) => c.id === 'char_newleaf').name, '新叶忍者');

section('4. v15 -> v17 and v16 -> v17 migrations');
// A real save has already been through the normaliser (the pulse speed is
// clamped to 3200 and the shot fields exist), so start from a normalised
// project and turn it back into the stored version before migrating.
const raw = D.normalizeProject(D.clone(project));
raw.version = 15;
raw.characters = raw.characters.filter((c) => c.id !== 'char_boxer');
raw.relics = raw.relics.filter((r) => r.id !== 'relic_oldphoto');
raw.characters.forEach((c) => { delete c.awakenName; delete c.awakenTitle; delete c.awakenDesc; });
const leaf = raw.characters.find((c) => c.id === 'char_newleaf');
leaf.hp = 321;
leaf.normal.damage = 11;
leaf.awaken.skill1.set.damage = 99;
const ronin = raw.characters.find((c) => c.id === 'char_ronin');
ronin.skills.ultimate.damage = 3;
ronin.awaken.ultimate.set.damage = 7;
const beforeChars = {};
raw.characters.forEach((c) => { beforeChars[c.id] = D.clone(c); });
const migrated = D.normalizeProject(raw);
check('migrated project is v17', migrated.version === 17, migrated.version);
check('the Boxer joins the old project', migrated.characters.some((c) => c.id === 'char_boxer'));
check('旧相片 joins the old project', migrated.relics.some((r) => r.id === 'relic_oldphoto'));
const mLeaf = migrated.characters.find((c) => c.id === 'char_newleaf');
const mRonin = migrated.characters.find((c) => c.id === 'char_ronin');
const mBoxer = migrated.characters.find((c) => c.id === 'char_boxer');
eq('the new Boxer ships with 拳影', mBoxer.normal.name, '拳影');
eq('the new Boxer ships with the fist projectile', mBoxer.normal.projectileShape, 'fist');
eq('edited health survives', mLeaf.hp, 321);
eq('edited normal damage survives', mLeaf.normal.damage, 11);
eq('edited awakening value survives', mLeaf.awaken.skill1.set.damage, 99);
eq('edited ultimate damage survives', mRonin.skills.ultimate.damage, 3);
eq('edited ultimate awakening survives', mRonin.awaken.ultimate.set.damage, 7);
eq('awakened identity is filled', mLeaf.awakenName, '枯影');
eq('the base name is not overwritten', mLeaf.name, '新叶忍者');
// Compare every existing character after removing only the three identity
// fields. No numeric value may differ.
let same = true, diffId = '';
migrated.characters.forEach((c) => {
  const old = beforeChars[c.id];
  if (!old) return;
  const a = D.clone(c), b = D.clone(old);
  delete a.awakenName; delete a.awakenTitle; delete a.awakenDesc;
  if (JSON.stringify(a) !== JSON.stringify(b)) { same = false; diffId = c.id; }
});
check('every stored numeric / skill value is unchanged', same, diffId);

// v16 -> v17: an untouched old melee Boxer is upgraded to 拳影, everything
// else (including an edited leaf / ronin) is preserved.
const v16 = D.normalizeProject(D.clone(project));
v16.version = 16;
const oldBoxer = v16.characters.find((c) => c.id === 'char_boxer');
oldBoxer.normal = Object.assign({}, oldBoxer.normal, {
  name: '连打', style: 'melee', damage: 6, attackSpeed: 6, range: 52,
  projectileBreaks: false, projectileBreakable: false
});
v16.characters.find((c) => c.id === 'char_newleaf').hp = 288;
const v17 = D.normalizeProject(v16);
eq('a stored v16 untouched Boxer becomes 拳影', v17.characters.find((c) => c.id === 'char_boxer').normal.name, '拳影');
eq('the v16 Boxer keeps its damage', v17.characters.find((c) => c.id === 'char_boxer').normal.damage, 6);
eq('other v16 edits are untouched', v17.characters.find((c) => c.id === 'char_newleaf').hp, 288);

// A Boxer whose normal attack the player already edited is left alone.
const edited = D.normalizeProject(D.clone(project));
edited.version = 16;
const editedBoxer = edited.characters.find((c) => c.id === 'char_boxer');
editedBoxer.normal.name = '我的拳';
editedBoxer.normal.range = 380;
const editedAfter = D.normalizeProject(edited);
eq('an edited v16 Boxer normal is preserved', editedAfter.characters.find((c) => c.id === 'char_boxer').normal.name, '我的拳');
eq('an edited v16 Boxer range is preserved', editedAfter.characters.find((c) => c.id === 'char_boxer').normal.range, 380);

const again = D.normalizeProject(migrated);
check('a second load does not duplicate the Boxer', again.characters.filter((c) => c.id === 'char_boxer').length === 1);
check('a second load does not duplicate 旧相片', again.relics.filter((r) => r.id === 'relic_oldphoto').length === 1);
check('a second load keeps the edited health', again.characters.find((c) => c.id === 'char_newleaf').hp === 321);

section('5. engine: missing-health speed, hit heal/shield and 旧相片');
function makeGame(awaken) {
  const p = D.clone(project);
  const g = new Game({
    project: p, mode: 'duel', arenaId: 'arena_plain', duration: 120, awaken,
    p1: { charId: 'char_boxer', relicIds: ['relic_oldphoto'], label: 'P1' },
    p2: { charId: 'char_ronin', relicIds: [], label: 'P2' }
  });
  g.startFight();
  g.time = 2; g.timeLeft = 118;
  g.p1.invulnUntil = 0; g.p2.invulnUntil = 0;
  g.p2.ai = false; g.p2.stunUntil = 9999;
  return g;
}
const g = makeGame(true);
const a = g.p1, b = g.p2;
eq('awakened fighter uses the new name', a.char.name, '极限人');
eq('the opponent also uses its awakened name', b.char.name, '最后剑豪');
function apsNow(p) { p.cooldowns.normal = 0; g.tryNormal(p); return 1 / Math.max(.0001, p.cooldowns.normal); }
const fullAps = apsNow(a);
a.hp = a.maxHp * .25;
const lowAps = apsNow(a);
check('missing health raises attack speed', lowAps > fullAps + .5, { fullAps, lowAps });
eq('at 75% missing HP the bonus is 75%', +lowAps.toFixed(2), 10.5);

// 拳影: the normal attack now spawns a travelling fist, and only the fist
// deals the damage. It is a chip projectile, so it never locks the target.
const pg = makeGame(true);
const pa = pg.p1, pb = pg.p2;
pa.hitstunUntil = 0; pa.stunUntil = 0; pa.invulnUntil = 0;
pb.invulnUntil = 0; pb.hitstunUntil = 0; pb.static.thorns = 0;
pa.facing = 1; pb.x = pa.x + 100; pb.y = pa.y;
pa.cooldowns.normal = 0;
const hpBeforeFist = pb.hp;
pg.tryNormal(pa);
const fist = pg.projectiles.find((p) => p.shape === 'fist');
check('normal attack spawns a fist projectile', !!fist, pg.projectiles.map((p) => p.shape));
check('the fist carries the normal damage', fist && fist.damage === 6, fist && fist.damage);
check('the fist is chip damage', fist && fist.chip === true);
check('the fist is the half-Ronin-size projectile', fist && fist.size === 32, fist && fist.size);
check('the awakened fist image is 1.3x', fist && Math.abs(fist.visualScale - 1.3) < 1e-6, fist && fist.visualScale);
check('the fist is semi-transparent', fist && Math.abs(fist.visualAlpha - .58) < 1e-6, fist && fist.visualAlpha);
eq('the fist knows its 150 px travel limit', fist && fist.maxDistance, 150);
eq('the damage is not applied before the fist lands', pb.hp, hpBeforeFist);
for (let i = 0; i < 30; i++) pg.update(1 / 60);
eq('the flying fist deals the damage', pb.hp, hpBeforeFist - 6);
check('chip fist damage does not stun the target', pb.hitstunUntil <= pg.time, pb.hitstunUntil);
check('the fist is consumed on hit', !pg.projectiles.some((p) => p.shape === 'fist'));

// Distance limit: a target far outside 150 px is never hit, and the shadow
// disappears instead of flying across the stage.
const lg = makeGame(true);
const la = lg.p1, lb = lg.p2;
la.invulnUntil = 0; lb.invulnUntil = 0; lb.static.thorns = 0;
la.facing = 1; lb.x = la.x + 400; lb.y = la.y;
const lbHp = lb.hp;
la.cooldowns.normal = 0;
lg.tryNormal(la);
for (let i = 0; i < 30; i++) lg.update(1 / 60);
check('the fist vanishes after about 150 px', !lg.projectiles.some((p) => p.shape === 'fist'), lg.projectiles.map((p) => [p.shape, +p.traveled.toFixed(1)]));
eq('a target beyond 150 px is not hit', lb.hp, lbHp);
// 无终连打 enlarges the drawn fist again, but not its 32 px hitbox or damage.
pa.hitstunUntil = 0; pa.stunUntil = 0; pa.cooldowns.ultimate = 0;
pg.tryCast(pa, 'ultimate');
pa.cooldowns.normal = 0; pa.hitstunUntil = 0;
pg.tryNormal(pa);
const ultFist = pg.projectiles.filter((p) => p.shape === 'fist').slice(-1)[0];
check('the ultimate enlarges the fist image past 2x', ultFist && ultFist.visualScale > 2, ultFist && ultFist.visualScale);
eq('the enlarged image keeps the 32 px hitbox', ultFist && ultFist.size, 32);
eq('the enlarged image keeps the 6 damage', ultFist && ultFist.damage, 6);
check('the enlarged fist is still semi-transparent', ultFist && Math.abs(ultFist.visualAlpha - .58) < 1e-6, ultFist && ultFist.visualAlpha);

a.hp = 200; a.shield = 0;
g.damageFighter(b, a, 0, { color: '#fff' });
eq('a 0-damage hit still heals 1', a.hp, 201);
eq('a 0-damage hit still grants 2 shield', a.shield, 2);
a.hp = a.maxHp * .5; a.shield = 0;
eq('旧相片 halves the missing-health ratio at 50% missing', +g.damageFighter(b, a, 100, { color: '#fff' }).toFixed(2), 75);
const noPhoto = makeGame(true);
noPhoto.p1.relicData = [];
noPhoto.p1.hp = noPhoto.p1.maxHp * .5;
check('without 旧相片 the same hit takes full damage', +noPhoto.damageFighter(noPhoto.p2, noPhoto.p1, 100, { color: '#fff' }).toFixed(2) === 100);
a.hitstunUntil = 0; a.stunUntil = 0; a.cooldowns.skill1 = 0;
g.tryCast(a, 'skill1');
eq('潜能爆发 reaches 500% in the awakened form', a.hasteAmount, 500);
a.hitstunUntil = 0; a.stunUntil = 0;
a.facing = 1; b.x = a.x - 160; a.cooldowns.skill2 = 0;
const beforeX = a.x;
g.tryCast(a, 'skill2');
check('贴身闪 turns toward an enemy behind', a.facing === -1 && a.x < beforeX - 100, { facing: a.facing, dx: a.x - beforeX });
a.hitstunUntil = 0; a.stunUntil = 0; a.hp = 100; a.cooldowns.ultimate = 0;
b.roninUlt = null; b.action = 'idle';
g.tryCast(a, 'ultimate');
check('the ultimate opens a 10s window', a.boxerUltUntil - g.time >= 9.9, a.boxerUltUntil - g.time);
for (let i = 0; i < 1200; i++) g.update(1 / 60);
eq('the ultimate restores exactly 150 HP in total', +a.hp.toFixed(2), 250);

section('6. versioned documentation hooks');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
check('the rail shows 0.9.18', /版本 0\.9\.18/.test(html), (html.match(/版本 [\d.]+/) || [])[0]);
const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'battle.js'), 'utf8');
check('the entry slide uses a fast 0.2s window', /3\.35 - engine\.countdown\) \/ \.2/.test(src));
check('the entry exit uses a fast 0.15s window', /dt \/ \.15/.test(src));
const readme = fs.readFileSync(path.join(__dirname, '..', 'README.md'), 'utf8');
check('README names the Boxer', /拳击手/.test(readme));
check('README describes 拳影', /拳影/.test(readme));

console.log('\n' + (failures ? 'FAILURES: ' + failures : 'ALL V18 CHECKS PASSED') + '  (' + checks + ' checks)');
process.exit(failures ? 1 : 0);
