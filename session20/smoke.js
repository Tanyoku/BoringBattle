const fs = require('fs');
const path = require('path');
global.window = {};
global.document = { querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, createElement: () => ({ style: {}, appendChild() {}, remove() {} }), body: { classList: { add() {}, remove() {} } } };
global.performance = global.performance || { now: () => 0 };
global.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
require('../js/data.js');
require('../js/util.js');
require('../js/engine.js');
const D = window.SF.DATA;
const { Game } = window.SF.Engine;

let checks = 0, fails = 0;
function check(name, cond, detail) { checks++; if (cond) console.log('  ok  ' + name); else { fails++; console.log('  FAIL ' + name, detail === undefined ? '' : detail); } }
function eq(name, a, b) { check(name, JSON.stringify(a) === JSON.stringify(b), { a, b }); }

const sample = D.normalizeProject(D.sampleProject());
check('version 22', D.VERSION === 22);
eq('default lobby seats', sample.lobby.slots.map((s) => [s.charId, s.ai, s.team, s.awaken]), [
  ['char_ronin', false, 0, false], ['char_vector', true, 2, true], ['char_boxer', true, 1, false],
  ['char_bolan', true, 1, false], ['', true, 0, false], ['', true, 0, false]
]);
eq('default mirror fields', [sample.lobby.p1CharId, sample.lobby.p2CharId, sample.lobby.meleeCharIds[0]], ['char_ronin', 'char_vector', 'char_ronin']);
eq('default p1 relics', sample.lobby.p1Relics, ['relic_octopus', 'relic_birdfeather', 'relic_meteor']);
eq('default controls', [sample.controls.p1.jump, sample.controls.p1.ultimate], ['Space', 'KeyC']);
eq('gospel well cooldown', [sample.characters.find((c) => c.id === 'char_gospel').skills.skill2.cooldown, sample.characters.find((c) => c.id === 'char_gospel').awaken.skill2.set.cooldown], [3, 1]);
eq('shield relic name', sample.relics.find((r) => r.id === 'relic_shieldsiphon').name, '坚固护盾');
eq('magnifier is save version', sample.relics.find((r) => r.id === 'relic_magnifier').mods, [{ id: 'amp', value: 15, duration: 0 }]);

const save = D.normalizeProject(JSON.parse(fs.readFileSync(path.join(__dirname, 'current-save.json'), 'utf8')));
const sv = save.characters.find((c) => c.id === 'char_vector');
eq('save vector passive dim', sv.passive.mods.filter((m) => m.id === 'vectorDim').length, 1);
eq('save vector ult dim', sv.skills.ultimate.mods.filter((m) => m.id === 'vectorDim').length, 1);
eq('save vector awakened ult dim', sv.awaken.ultimate.mods.filter((m) => m.id === 'vectorDim').length, 1);
eq('save pocket pulse dim', save.relics.find((r) => r.id === 'relic_pocketpulse').mods.filter((m) => m.id === 'vectorDim').length, 1);
const twice = D.normalizeProject(save);
eq('idempotent vector dims', twice.characters.find((c) => c.id === 'char_vector').passive.mods.filter((m) => m.id === 'vectorDim').length, 1);

function config(charId, opts) {
  const p = D.normalizeProject(D.sampleProject());
  const slot2 = opts && opts.targetCharId ? opts.targetCharId : 'char_dummy';
  if (!p.characters.some((c) => c.id === 'char_dummy')) p.characters.push(D.dummyCharacter());
  return Object.assign({
    mode: 'custom', arenaId: 'arena_plain', duration: 120, difficulty: 'normal', minionLevel: 'none',
    slowMode: false, slowmo: false, aiSlowmo: false, awaken: false, project: p,
    slots: [
      { charId, awaken: false, human: true, team: 'team1', relicIds: [] },
      { charId: slot2, human: false, ai: false, dummy: true, team: 'team2', relicIds: [] }
    ],
    teamGroups: { team1: 'team1', team2: 'team2' },
    p1: { charId, relicIds: [], human: true, team: 'team1' },
    p2: null, enemies: [], melee: []
  }, opts && opts.config || {});
}
function gameFor(charId) { const g = new Game(config(charId)); g.phase = 'fighting'; return g; }

const g = gameFor('char_vector');
const v = g.fighters[0];
eq('vector starts at 1 dimension', v.vectorDim, 1);
eq('vector normal lane count = dimension', g.shotCount(v, 'normal', 1, []), 1);
v.vectorDim = 4;
eq('vector normal lanes follow dimension', g.shotCount(v, 'normal', 1, []), 4);
v.static.normalShots = 2;
eq('normalShots adds to vector lanes', g.shotCount(v, 'normal', 1, []), 6);
const other = gameFor('char_newleaf').fighters[0];
eq('newleaf base lanes', g.shotCount(other, 'normal', 5, []), 5);
other.static.normalShots = 3;
eq('normalShots adds for non-vector', g.shotCount(other, 'normal', 5, []), 8);
eq('skillShots on a skill', g.shotCount(other, 'skill1', 5, [{ id: 'skillShots', value: 2 }]), 7);
other.static.skillShots = 1;
eq('skillShots on the passive also applies', g.shotCount(other, 'skill1', 5, [{ id: 'skillShots', value: 2 }]), 8);

// vector ultimate uses the trait: base +1, awakened +2 total
const gv = gameFor('char_vector');
gv.fighters[0].cooldowns.ultimate = 0;
gv.tryCast(gv.fighters[0], 'ultimate');
eq('vector ultimate +1 dimension', gv.fighters[0].vectorDim, 2);
const gp = D.normalizeProject(D.sampleProject());
const vector = gp.characters.find((c) => c.id === 'char_vector');
const gvAw = new Game(Object.assign(config('char_vector'), {
  project: (() => { const p = D.normalizeProject(D.sampleProject()); p.characters.find((c) => c.id === 'char_vector').sealed = false; return p; })()
}));
// Build an awakened vector manually via the custom seat flag.
const pAw = D.normalizeProject(D.sampleProject());
const gAw = new Game(Object.assign(config('char_vector'), {
  project: pAw,
  slots: [
    { charId: 'char_vector', awaken: true, human: true, team: 'team1', relicIds: [] },
    { charId: 'char_dummy', human: false, ai: false, dummy: true, team: 'team2', relicIds: [] }
  ]
}));
gAw.phase = 'fighting';
gAw.fighters[0].cooldowns.ultimate = 0;
gAw.tryCast(gAw.fighters[0], 'ultimate');
eq('awakened vector ultimate +2 dimensions', gAw.fighters[0].vectorDim, 3);

// pierce trait
const gd = gameFor('char_dung');
gd.fighters[0].cooldowns.skill2 = 0;
const s2 = gd.fighters[0].char.skills.skill2;
s2.mods = [{ id: 'pierce', value: 0, duration: 0 }];
const before = gd.projectiles.length;
gd.tryCast(gd.fighters[0], 'skill2');
check('pierce skill spawns a projectile', gd.projectiles.length > before);

// simulate an untouched v21 project and verify the v22 repair pass
const legacy = D.normalizeProject(D.sampleProject());
legacy.version = 21;
const lv = legacy.characters.find((c) => c.id === 'char_vector');
lv.passive.mods = lv.passive.mods.filter((m) => m.id !== 'vectorDim');
lv.skills.ultimate.mods = lv.skills.ultimate.mods.filter((m) => m.id !== 'vectorDim');
lv.awaken.ultimate.mods = lv.awaken.ultimate.mods.filter((m) => m.id !== 'vectorDim');
const lp = legacy.relics.find((r) => r.id === 'relic_pocketpulse');
lp.mods = lp.mods.filter((m) => m.id !== 'vectorDim');
const lg = legacy.characters.find((c) => c.id === 'char_gospel');
lg.skills.skill2.cooldown = 6;
delete lg.awaken.skill2.set.cooldown;
legacy.relics.find((r) => r.id === 'relic_shieldsiphon').name = '护盾吸取';
const repaired = D.normalizeProject(legacy);
const rv = repaired.characters.find((c) => c.id === 'char_vector');
eq('v21 -> v22 adds vector passive dim', rv.passive.mods.filter((m) => m.id === 'vectorDim').length, 1);
eq('v21 -> v22 adds vector ultimate dim', rv.skills.ultimate.mods.filter((m) => m.id === 'vectorDim').length, 1);
eq('v21 -> v22 adds awakened ultimate dim', rv.awaken.ultimate.mods.filter((m) => m.id === 'vectorDim').length, 1);
eq('v21 -> v22 adds pocket pulse dim', repaired.relics.find((r) => r.id === 'relic_pocketpulse').mods.filter((m) => m.id === 'vectorDim').length, 1);
eq('v21 -> v22 repairs Gospel well', [repaired.characters.find((c) => c.id === 'char_gospel').skills.skill2.cooldown, repaired.characters.find((c) => c.id === 'char_gospel').awaken.skill2.set.cooldown], [3, 1]);
eq('v21 -> v22 renames old shield', repaired.relics.find((r) => r.id === 'relic_shieldsiphon').name, '坚固护盾');

// effect text
for (const c of sample.characters) {
  for (const slot of ['normal', 'skill1', 'skill2', 'ultimate']) {
    const text = slot === 'normal' ? D.normalEffectText(c) : D.skillEffectText(c, slot);
    check(`effect text ${c.name}/${slot}`, typeof text === 'string' && text.length > 8 && text.endsWith('。'));
  }
  check(`passive text ${c.name}`, D.passiveEffectText(c).length > 5);
}
for (const r of sample.relics) check(`relic text ${r.name}`, D.relicEffectText(r).length > 5);
const order = D.orderCharacters(sample.characters);
eq('sealed characters last', order.slice(-4).every((c) => c.sealed), true);
eq('open characters first', order.slice(0, 7).every((c) => !c.sealed), true);
const relicOrder = D.orderRelicsForMenu(sample.relics, '');
eq('sealed relics last', relicOrder.slice(-9).every((r) => r.sealed), true);

console.log(`\n${checks - fails}/${checks} OK`);
if (fails) process.exit(1);
