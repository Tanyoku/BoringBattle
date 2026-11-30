/* Session09 (v15): sealed fighters, awakening presets / engine behaviour,
   relic icon inference and the v14 → v15 migration.
   Run: node session09/test-v15.js */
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
  else { failures++; console.log('  FAIL ' + label + (detail !== undefined ? '  -> ' + JSON.stringify(detail) : '')); }
}
const near = (a, b, eps) => Math.abs(a - b) <= (eps == null ? 1e-6 : eps);

function makeGame(opts) {
  opts = opts || {};
  const project = opts.project || D.sampleProject();
  const g = new E.Game({
    project,
    mode: opts.mode || 'duel',
    duration: 600,
    difficulty: 'normal',
    minionLevel: 'none',
    arenaId: opts.arenaId || 'arena_plain',
    slowMode: false, slowmo: false, aiSlowmo: false,
    awaken: opts.awaken === true,
    p1: { charId: opts.p1 || 'char_newleaf', relicIds: opts.p1Relics || [], human: true, label: 'P1' },
    p2: { charId: opts.p2 || 'char_dung', relicIds: opts.p2Relics || [], human: true, label: 'P2' },
    enemies: (opts.enemies || []).map((id, i) => ({ charId: id, relicIds: [], label: 'H' + (i + 1) }))
  });
  g.startFight();
  const place = (f, x) => {
    f.ai = false;
    f.x = x; f.y = GROUND; f.grounded = true; f.vx = 0; f.vy = 0;
    f.invulnUntil = 0; f.hurtInvulnUntil = 0;
  };
  place(g.p1, 600);
  if (g.p2) place(g.p2, 1000);
  if (g.p2) { g.p2.hp = 9999; g.p2.maxHp = 9999; }
  return g;
}

console.log('\n[1] data: version 15, sealed roster, open roster');
{
  const p = D.sampleProject();
  check('project version is 15', p.version === 15, p.version);
  const sealed = p.characters.filter((c) => c.sealed);
  check('exactly four sealed fighters', sealed.length === 4, sealed.map((c) => c.name));
  check('sealed ids are 岚/蚀/砾/鸢', D.SEALED_CHARACTER_IDS.join(',') === 'char_lan,char_shi,char_li,char_yuan');
  check('the sealed names are the four originals', ['岚', '蚀', '砾', '鸢'].every((n) => sealed.some((c) => c.name === n)), sealed.map((c) => c.name));
  const open = p.characters.filter((c) => !c.sealed);
  check('four fighters stay selectable', open.length === 4, open.map((c) => c.name));
  check('default player is an open fighter', open.some((c) => c.id === p.lobby.p1CharId), p.lobby.p1CharId);
  check('default opponent is an open fighter', open.some((c) => c.id === p.lobby.p2CharId), p.lobby.p2CharId);
  check('default hunter squad is open', p.lobby.enemyCharIds.every((id) => open.some((c) => c.id === id)), p.lobby.enemyCharIds);
  check('awakening defaults to auto', p.lobby.awakenMode === 'auto', p.lobby.awakenMode);
  check('auto resolves to on in Hunt only', D.resolveAwaken('auto', 'survival') === true && D.resolveAwaken('auto', 'duel') === false);
  check('explicit on/off override the mode', D.resolveAwaken('on', 'duel') === true && D.resolveAwaken('off', 'survival') === false);
  check('sealed characters still exist as data (not deleted)', p.characters.length === 8, p.characters.length);
}

console.log('\n[2] data: awakening kits for every default fighter');
{
  const p = D.sampleProject();
  let allHave = true;
  p.characters.forEach((c) => { if (!(D.awakenChangeCount(c) > 0)) allHave = false; });
  check('every default fighter has awakening changes', allHave, p.characters.map((c) => c.name + ':' + D.awakenChangeCount(c)));
  const leaf = p.characters.find((c) => c.id === 'char_newleaf');
  check('newleaf awakening rewrites skill1 damage 6 -> 8', leaf.awaken.skill1.set.damage === 8, leaf.awaken.skill1.set.damage);
  check('newleaf awakening adds an extra skill1 trait', leaf.awaken.skill1.mods.length === 1, leaf.awaken.skill1.mods);
  check('newleaf awakening raises the knife ultimate to 180', leaf.awaken.ultimate.set.projectileCount === 180, leaf.awaken.ultimate.set.projectileCount);
  const ronin = p.characters.find((c) => c.id === 'char_ronin');
  check('ronin awakening changes normal attack numbers', ronin.awaken.normal.set.damage === 32 && ronin.awaken.normal.set.attackSpeed === .7, ronin.awaken.normal.set);
  check('awakened flag default is enabled', p.characters.every((c) => c.awaken.enabled === true));
  const custom = D.makeCharacter({ id: 'char_custom', name: '自定义' });
  check('a brand new character starts with an empty awakening', D.awakenChangeCount(custom) === 0);
  custom.awaken.skill1.set.damage = 9999;
  custom.awaken.skill1.set.garbage = 5;
  custom.awaken.skill1.mods = [{ id: 'amp', value: 9999 }, { id: 'not-a-trait', value: 3 }];
  const normalized = D.normalizeAwaken(custom.awaken);
  check('awaken normaliser clamps trait values', normalized.skill1.mods.length === 1 && normalized.skill1.mods[0].value === 100, normalized.skill1.mods);
  check('awaken normaliser clamps numeric overrides', normalized.skill1.set.damage === 400, normalized.skill1.set.damage);
  check('awaken normaliser drops unknown numeric keys', normalized.skill1.set.garbage === undefined);
  const fields = D.awakenFields(p.characters.find((c) => c.id === 'char_newleaf'), 'skill1');
  check('skill awakening exposes damage / cooldown / range / count', fields.map((f) => f.id).join(',') === 'damage,cooldown,range,projectileCount', fields.map((f) => f.id));
  check('passive awakening has no numeric fields', D.awakenFields(p.characters[0], 'passive').length === 0);
  const melee = D.awakenFields(p.characters.find((c) => c.id === 'char_ronin'), 'normal');
  check('melee normal awakening omits projectile count', !melee.some((f) => f.id === 'projectileCount'), melee.map((f) => f.id));
}

console.log('\n[3] data: awakenCharacter derives a copy without touching the base');
{
  const p = D.sampleProject();
  const base = p.characters.find((c) => c.id === 'char_newleaf');
  const before = JSON.stringify({ s1: base.skills.skill1, passive: base.passive, normal: base.normal });
  const awake = D.awakenCharacter(base);
  check('derived copy is flagged', awake.awakened === true);
  check('derived skill1 damage is 8', awake.skills.skill1.damage === 8, awake.skills.skill1.damage);
  check('derived skill1 keeps base 25% amp and adds 20%', awake.skills.skill1.mods.filter((m) => m.id === 'amp').length === 2, awake.skills.skill1.mods);
  check('derived normal damage is 12', awake.normal.damage === 12, awake.normal.damage);
  check('derived passive gained a cdr trait', awake.passive.mods.some((m) => m.id === 'cdr' && m.value === 12), awake.passive.mods);
  check('base character was not mutated', JSON.stringify({ s1: base.skills.skill1, passive: base.passive, normal: base.normal }) === before);
  const gear = D.awakenCharacter(p.characters.find((c) => c.id === 'char_li'));
  check('derived skill2 damage is 76', gear.skills.skill2.damage === 76, gear.skills.skill2.damage);
  check('derived ultimate range is 300', gear.skills.ultimate.range === 300, gear.skills.ultimate.range);
  check('derived passive still holds the base traits', gear.passive.mods.length === 3, gear.passive.mods);
}

console.log('\n[4] engine: awakening toggles which character the fighter uses');
{
  const p = D.sampleProject();
  let g = makeGame({ awaken: false, project: p });
  check('duel without awakening leaves p1 base', g.p1.awaken === false && g.p1.char.skills.skill1.damage === 6, g.p1.char.skills.skill1.damage);
  check('the project character stays base after a match', p.characters.find((c) => c.id === 'char_newleaf').skills.skill1.damage === 6);
  g = makeGame({ awaken: true, project: p });
  check('awakened duel gives p1 the derived kit', g.p1.awaken === true && g.p1.char.skills.skill1.damage === 8, g.p1.char.skills.skill1.damage);
  check('a duel with awakening on awakens both fighters', g.p2.awaken === true, g.p2.awaken);
  check('the awakened fighter keeps the same id / name', g.p1.char.id === 'char_newleaf' && g.p1.char.name === '新叶忍者');
  check('the base character reference is kept for the HUD', g.p1.baseChar && g.p1.baseChar.skills.skill1.damage === 6);
  check('the training dummy is never awakened', (() => {
    const tt = D.dummyCharacter();
    const gg = new E.Game({
      project: Object.assign({}, p, { characters: p.characters.concat([tt]) }),
      mode: 'training', duration: 0, difficulty: 'normal', minionLevel: 'none', arenaId: 'arena_plain',
      slowMode: false, slowmo: false, aiSlowmo: false, awaken: true,
      p1: { charId: 'char_newleaf', relicIds: [], human: true },
      p2: { charId: 'char_dummy', relicIds: [], human: false, dummy: true }
    });
    return gg.p2.awaken === false;
  })());

  // Awakened passives feed the static accumulator.
  g = makeGame({ awaken: true, p1: 'char_vector', p2: 'char_dung' });
  check('awakened vector passive adds 8% cdr', near(g.p1.static.cdrPct, 8), g.p1.static.cdrPct);
  check('awakened dung passive adds 8% power', near(g.p1.static.powerPct, 0) && near(g.p2.static.powerPct, 8), g.p2.static.powerPct);
  g = makeGame({ awaken: false, p1: 'char_vector', p2: 'char_dung' });
  check('without awakening the same passives are base', near(g.p1.static.cdrPct, 0) && near(g.p2.static.powerPct, 0), [g.p1.static.cdrPct, g.p2.static.powerPct]);
}

console.log('\n[5] engine: awakened numbers really fire');
{
  // Dung ultimate is a buff with an awakening shield trait.
  let g = makeGame({ awaken: true, p1: 'char_dung', p2: 'char_newleaf' });
  g.p1.shield = 0;
  g.tryCast(g.p1, 'ultimate');
  check('awakened dung ultimate grants the extra 40 shield', g.p1.shield >= 40, g.p1.shield);
  g = makeGame({ awaken: false, p1: 'char_dung', p2: 'char_newleaf' });
  g.p1.shield = 0;
  g.tryCast(g.p1, 'ultimate');
  check('base dung ultimate grants no shield', g.p1.shield === 0, g.p1.shield);

  // Newleaf skill1 (five knives) should deal more damage per hit when awakened.
  const damageOf = (awaken) => {
    const gg = makeGame({ awaken, p1: 'char_newleaf', p2: 'char_dung' });
    gg.p1.x = 700; gg.p1.y = GROUND; gg.p1.facing = 1;
    gg.p2.x = 1000; gg.p2.y = GROUND; gg.p2.hp = 9999; gg.p2.maxHp = 9999;
    gg.p1.cooldowns.skill1 = 0;
    gg.tryCast(gg.p1, 'skill1');
    for (let i = 0; i < 90; i++) gg.update(1 / 60);
    return gg.p1.stats.damageDealt;
  };
  const baseDmg = damageOf(false);
  const awakenDmg = damageOf(true);
  check('awakened five knives deal more damage', awakenDmg > baseDmg + 1, { baseDmg, awakenDmg });

  // Ronin normal attack: 26 -> 32 damage per swing.
  const hitOnce = (awaken) => {
    const gg = makeGame({ awaken, p1: 'char_ronin', p2: 'char_dung' });
    gg.p1.x = 700; gg.p1.y = GROUND; gg.p1.facing = 1; gg.p1.cooldowns.normal = 0;
    gg.p2.x = 790; gg.p2.y = GROUND; gg.p2.hp = 9999; gg.p2.maxHp = 9999;
    gg.tryNormal(gg.p1);
    gg.update(1 / 60);
    return gg.p2.maxHp - gg.p2.hp + (gg.p2.shield || 0);
  };
  check('awakened ronin normal hits harder', hitOnce(true) > hitOnce(false) + .5, { base: hitOnce(false), awaken: hitOnce(true) });

  // Newleaf ultimate knife count 150 -> 180.
  g = makeGame({ awaken: true, p1: 'char_newleaf', p2: 'char_dung' });
  g.p1.cooldowns.ultimate = 0;
  g.tryCast(g.p1, 'ultimate');
  check('awakened knife rain uses 180 knives', g.p1.char.skills.ultimate.projectileCount === 180 && g.barrages.length > 0, g.barrages.map((b) => b.count));
}

console.log('\n[6] engine: Hunt awakens only the hunted side (the player)');
{
  const p = D.sampleProject();
  const g = new E.Game({
    project: p, mode: 'survival', duration: 600, difficulty: 'normal', minionLevel: 'none',
    arenaId: 'arena_plain', slowMode: false, slowmo: false, aiSlowmo: false, awaken: true,
    p1: { charId: 'char_newleaf', relicIds: [], human: true },
    enemies: [
      { charId: 'char_dung', relicIds: [] },
      { charId: 'char_vector', relicIds: [] }
    ]
  });
  check('Hunt has three fighters', g.fighters.length === 3, g.fighters.length);
  check('Hunt awakens the player', g.p1.awaken === true, g.p1.awaken);
  check('Hunt does not awaken the first hunter', g.fighters[1].awaken === false, g.fighters[1].awaken);
  check('Hunt does not awaken the second hunter', g.fighters[2].awaken === false, g.fighters[2].awaken);
  check('a hunter keeps its base kit (dung skill1 = 12)', g.fighters[1].char.skills.skill1.damage === 12, g.fighters[1].char.skills.skill1.damage);
  const snap = g.snapshot();
  check('snapshot marks only the player as awakened', snap.fighters[0].awaken === true && snap.fighters[1].awaken === false && snap.fighters[2].awaken === false, snap.fighters.map((f) => f.awaken));
  const g2 = new E.Game({
    project: p, mode: 'survival', duration: 600, difficulty: 'normal', minionLevel: 'none',
    arenaId: 'arena_plain', slowMode: false, slowmo: false, aiSlowmo: false, awaken: false,
    p1: { charId: 'char_newleaf', relicIds: [], human: true },
    enemies: [{ charId: 'char_dung', relicIds: [] }]
  });
  check('turning awakening off keeps the whole Hunt base', g2.fighters.every((f) => !f.awaken));
}

console.log('\n[7] engine: a short AI Hunt match runs cleanly while awakened');
{
  const p = D.sampleProject();
  const g = new E.Game({
    project: p, mode: 'survival', duration: 60, difficulty: 'normal', minionLevel: 'light',
    arenaId: 'arena_pads', slowMode: false, slowmo: false, aiSlowmo: false, awaken: true,
    p1: { charId: 'char_ronin', relicIds: ['relic_octopus'], human: true },
    enemies: [
      { charId: 'char_dung', relicIds: [] },
      { charId: 'char_vector', relicIds: [] }
    ]
  });
  g.startFight();
  g.p1.ai = true;
  let crashed = null;
  try {
    for (let i = 0; i < 60 * 25; i++) g.update(1 / 60);
  } catch (err) { crashed = err; }
  check('25 s awakened Hunt simulation has no exception', !crashed, crashed && crashed.message);
  check('match still has fighters and a phase', g.fighters.length === 3 && ['fighting', 'over'].includes(g.phase), g.phase);
}

console.log('\n[8] data: relic icons (放大镜)');
{
  const p = D.sampleProject();
  const mag = p.relics.find((r) => r.id === 'relic_magnifier');
  check('放大镜 exists in the sample relic pool', !!mag, p.relics.length);
  check('放大镜 carries the magnifier icon', mag && D.relicIconOf(mag) === 'magnifier', mag && D.relicIconOf(mag));
  check('放大镜 keeps an effect description', mag && mag.mods.length === 1 && mag.mods[0].id === 'dotAmp', mag && mag.mods);
  const userMade = D.makeRelic({ id: 'user_relic_1', name: '放大镜', glyph: '✦', color: '#9fe3ff' });
  check('a hand-made relic named 放大镜 gets the icon automatically', D.relicIconOf(userMade) === 'magnifier', D.relicIconOf(userMade));
  const custom = D.makeRelic({ id: 'user_relic_2', name: '奇怪的盒子', glyph: '✦', color: '#fff' });
  check('an unknown relic has no forced icon', D.relicIconOf(custom) === null, D.relicIconOf(custom));
  custom.icon = 'star';
  check('an explicit icon wins', D.relicIconOf(custom) === 'star', D.relicIconOf(custom));
  custom.icon = 'not-real';
  check('an invalid icon falls back to inference / glyph', D.relicIconOf(custom) === null, D.relicIconOf(custom));
  const icons = p.relics.filter((r) => D.relicIconOf(r));
  check('most default relics have a drawn icon', icons.length >= p.relics.length - 2, icons.length + '/' + p.relics.length);
  check('every icon id is in the catalog', p.relics.every((r) => !D.relicIconOf(r) || !!D.RELIC_ICON_MAP[D.relicIconOf(r)]));
  const counted = D.RELIC_ICONS.length;
  check('the icon catalog is reasonably broad', counted >= 20, counted);
}

console.log('\n[9] migration: a v14 save becomes v15 without losing edits');
{
  const fresh = D.sampleProject();
  const old = JSON.parse(JSON.stringify(fresh));
  old.version = 14;
  delete old.lobby.awakenMode;
  old.characters.forEach((c) => { delete c.awaken; delete c.sealed; });
  old.relics = old.relics.filter((r) => r.id !== 'relic_magnifier');
  old.relics.forEach((r) => { delete r.icon; });
  // A v14 save still points the opponent slot at the (now sealed) 蚀 and
  // carries an edited health value plus a self-made relic named 放大镜.
  old.lobby.p1CharId = 'char_newleaf';
  old.lobby.p2CharId = 'char_shi';
  old.lobby.enemyCharIds = ['char_shi', 'char_li', 'char_yuan'];
  old.lobby.p2Relics = ['relic_bumpad'];
  old.characters.find((c) => c.id === 'char_newleaf').hp = 333;
  old.characters.find((c) => c.id === 'char_ronin').skills.ultimate.ultDuration = 9;
  old.relics.push(D.makeRelic({ id: 'my_magnifier', name: '放大镜', glyph: '⌕', color: '#00ff88', desc: '我自己的放大镜。' }));
  const p = D.normalizeProject(old);
  check('migrated project is v15', p.version === 15, p.version);
  check('the four originals are sealed after migration', p.characters.filter((c) => c.sealed).length === 4, p.characters.filter((c) => c.sealed).map((c) => c.name));
  check('an edited health value survives migration', p.characters.find((c) => c.id === 'char_newleaf').hp === 333);
  check('an edited ultimate duration survives migration', p.characters.find((c) => c.id === 'char_ronin').skills.ultimate.ultDuration === 9);
  check('awakening kits are installed on old characters', p.characters.every((c) => D.awakenChangeCount(c) > 0));
  check('a sealed opponent is replaced with an open one', !p.characters.find((c) => c.id === p.lobby.p2CharId).sealed, p.lobby.p2CharId);
  check('a sealed hunter squad is replaced with open fighters', p.lobby.enemyCharIds.every((id) => !p.characters.find((c) => c.id === id).sealed), p.lobby.enemyCharIds);
  check('the dead relic of the replaced opponent is cleaned up', p.lobby.p2Relics.length === 0, p.lobby.p2Relics);
  check('a hand-made 放大镜 is not duplicated', p.relics.filter((r) => (r.name || '').trim() === '放大镜').length === 1, p.relics.filter((r) => (r.name || '').trim() === '放大镜').map((r) => r.id));
  const userMag = p.relics.find((r) => r.id === 'my_magnifier');
  check('the hand-made 放大镜 keeps its own colour and gains the icon', userMag && userMag.color === '#00ff88' && D.relicIconOf(userMag) === 'magnifier', userMag && D.relicIconOf(userMag));
  check('awakening mode defaults to auto after migration', p.lobby.awakenMode === 'auto', p.lobby.awakenMode);
  check('migration is stable when saved and reloaded', (() => {
    const again = D.normalizeProject(JSON.parse(JSON.stringify(p)));
    return again.version === 15 && again.characters.filter((c) => c.sealed).length === 4 && D.awakenChangeCount(again.characters[0]) > 0;
  })());

  // A v13 save without the Vector King still migrates all the way to v15.
  const v13 = JSON.parse(JSON.stringify(old));
  v13.version = 13;
  v13.characters = v13.characters.filter((c) => c.id !== 'char_vector');
  v13.relics = v13.relics.filter((r) => !['relic_pocketpulse', 'relic_liquidnitrogen'].includes(r.id));
  const p13 = D.normalizeProject(v13);
  check('a v13 save reaches v15', p13.version === 15);
  check('the Vector King arrives with his awakening kit', p13.characters.some((c) => c.id === 'char_vector' && D.awakenChangeCount(c) > 0));
}

console.log('\n[10] sealing edge cases');
{
  const p = D.sampleProject();
  // Every character sealed: the lobby must still resolve to a real fighter.
  p.characters.forEach((c) => { c.sealed = true; });
  const normalized = D.normalizeProject(JSON.parse(JSON.stringify(p)));
  check('all-sealed project still has a valid lobby', !!normalized.characters.find((c) => c.id === normalized.lobby.p1CharId));
  // A character with awakening disabled is not awakened by the engine.
  const project = D.sampleProject();
  const ronin = project.characters.find((c) => c.id === 'char_ronin');
  ronin.awaken.enabled = false;
  const g = makeGame({ awaken: true, project, p1: 'char_ronin', p2: 'char_dung' });
  check('awaken.enabled = false keeps the fighter base', g.p1.awaken === false && g.p1.char.skills.skill1.damage === 55, g.p1.char.skills.skill1.damage);
  check('other fighters still awaken in the same match', g.p2.awaken === true);
}

console.log('\n' + (failures ? failures + ' CHECK(S) FAILED' : 'ALL V15 CHECKS PASSED'));
process.exit(failures ? 1 : 0);
