/* Session10 (0.9.16): visual-only update — entry portraits, awakened forms,
   and save-value integrity. Run: node session10/test-v16.js */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const gameDir = path.resolve(__dirname, '..');

/* A no-op 2D context is enough to execute every drawing path: the test is
   checking that the art module exists, covers every form, and never mutates
   the project data. Pixel quality is checked by the browser test. */
function fakeContext() {
  const grad = { addColorStop() {} };
  return new Proxy({}, {
    get(target, prop) {
      if (prop === 'createLinearGradient' || prop === 'createRadialGradient' || prop === 'createPattern') return () => grad;
      if (prop === 'measureText') return () => ({ width: 24 });
      if (prop === 'canvas') return null;
      if (prop === 'getImageData') return () => ({ data: new Uint8ClampedArray(4) });
      if (prop in target) return target[prop];
      return () => {};
    },
    set(target, prop, value) { target[prop] = value; return true; }
  });
}
function fakeCanvas() {
  const ctx = fakeContext();
  return { width: 0, height: 0, getContext: () => ctx, getBoundingClientRect: () => ({ width: 320, height: 320 }) };
}
const context = {
  window: { devicePixelRatio: 1 },
  console,
  document: { createElement: () => fakeCanvas(), querySelector: () => null, querySelectorAll: () => [] },
  performance: { now: () => 1000 },
  setTimeout, clearTimeout
};
vm.createContext(context);
for (const file of ['js/data.js', 'js/util.js', 'js/render.js', 'js/entry-art.js', 'js/engine.js']) {
  vm.runInContext(fs.readFileSync(path.join(gameDir, file), 'utf8'), context, { filename: file });
}
const SF = context.window.SF;
const D = SF.DATA;
const R = SF.Render;
const E = SF.Engine;
const GROUND = 624;

let failures = 0;
function check(label, condition, detail) {
  if (condition) console.log('  ok   ' + label);
  else { failures++; console.log('  FAIL ' + label + (detail !== undefined ? '  -> ' + JSON.stringify(detail) : '')); }
}

function snapshotValues(p) {
  return {
    version: p.version,
    lobby: JSON.parse(JSON.stringify(p.lobby)),
    chars: p.characters.map((c) => ({
      id: c.id, name: c.name, sealed: !!c.sealed, hp: c.hp, size: c.size,
      skill1: c.skills.skill1.damage, ult: c.skills.ultimate.damage,
      awaken: D.awakenChangeCount(c), awakenEnabled: !!c.awaken.enabled
    })),
    relics: p.relics.length,
    arenas: p.arenas.length
  };
}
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
    p1: { charId: opts.p1 || 'char_newleaf', relicIds: [], human: true, label: 'P1' },
    p2: { charId: opts.p2 || 'char_dung', relicIds: [], human: true, label: 'P2' },
    enemies: (opts.enemies || []).map((id, i) => ({ charId: id, relicIds: [], label: 'H' + (i + 1) }))
  });
  g.startFight();
  return g;
}

console.log('\n[1] save values are untouched by the visual update');
{
  const p = D.sampleProject();
  check('save schema is still v15', p.version === 15, p.version);
  check('DATA.VERSION is still 15', D.VERSION === 15, D.VERSION);
  const before = snapshotValues(p);
  check('eight default fighters', before.chars.length === 8, before.chars.length);
  check('default HP values unchanged', before.chars.map((c) => c.hp).join(',') === '300,312,330,285,295,300,300,300', before.chars.map((c) => c.hp));
  check('the four originals are sealed', before.chars.filter((c) => c.sealed).map((c) => c.name).join(',') === '岚,蚀,砾,鸢', before.chars.filter((c) => c.sealed));
  check('sealed fighters keep their awakening kits', before.chars.filter((c) => c.sealed).every((c) => c.awaken > 0), before.chars.filter((c) => c.sealed));
  check('newleaf awakening still has 10 changes', before.chars.find((c) => c.id === 'char_newleaf').awaken === 10, before.chars.find((c) => c.id === 'char_newleaf').awaken);

  // Route the actual drawing through a fake canvas, then snapshot again. A
  // single mutated field here would mean the visual update touched the save.
  const fakeCtx = fakeContext();
  const p2 = D.sampleProject();
  p2.characters.forEach((c) => {
    R.drawEntryPortrait(fakeCtx, c, { x: 300, y: 500, height: 420, dir: 1, time: 1.3 });
    if (D.characterHasAwaken(c)) {
      const aw = D.awakenCharacter(c);
      R.drawEntryPortrait(fakeCtx, aw, { x: 300, y: 500, height: 420, dir: 1, time: 1.3, awakened: true });
    }
    R.paintPortrait(fakeCanvas(), c, { label: false });
  });
  R.drawEntryOverlay(fakeCtx, {
    w: 1566, h: 756, time: 1.2, enter: 1, exit: 0, modeLabel: '决斗 / 断顶楼',
    left: [{ char: p2.characters[0], tag: 'P1 · 玩家' }],
    right: [{ char: p2.characters[1], tag: '对手' }]
  });
  const after = snapshotValues(p2);
  check('drawing does not change the project data', JSON.stringify(before) === JSON.stringify(after), { before, after });
  check('drawing does not create a saved entry field', !Object.keys(p2.characters[0]).some((k) => /entry|portrait/i.test(k)), Object.keys(p2.characters[0]));
}

console.log('\n[2] entry-art module covers every character form');
{
  check('entry-art is exposed', !!(SF.EntryArt && SF.EntryArt.drawEntryPortrait && SF.EntryArt.drawEntryOverlay));
  check('rendered portraits are exposed on SF.Render', typeof R.drawEntryPortrait === 'function' && typeof R.drawEntryOverlay === 'function');
  const forms = ['ranger', 'wisp', 'golem', 'drifter', 'filth', 'ronin', 'vector'];
  check('all seven body types have a hero composition', forms.every((f) => SF.EntryArt.formHeroes.includes(f)), SF.EntryArt.formHeroes);
  const p = D.sampleProject();
  p.characters.forEach((c) => check('form ' + c.form + ' resolves for ' + c.name, typeof SF.EntryArt.heroFor(c) === 'function'));
  check('training dummy also resolves', typeof SF.EntryArt.heroFor(D.dummyCharacter()) === 'function');
}

console.log('\n[3] awakened signatures exist for the four open fighters');
{
  const expect = { char_newleaf: '万刃', char_dung: '腐宴', char_ronin: '黄泉', char_vector: '升维' };
  Object.entries(expect).forEach(([id, label]) => check(id + ' awakening label is ' + label, SF.EntryArt.awakenLabel({ id }) === label, SF.EntryArt.awakenLabel({ id })));
  check('sealed 岚 has no featured awakening label', SF.EntryArt.awakenLabel({ id: 'char_lan' }) === '');
  const p = D.sampleProject();
  const open = p.characters.filter((c) => !c.sealed);
  check('exactly four open characters', open.length === 4, open.map((c) => c.name));
  check('all four open characters have a featured label', open.every((c) => SF.EntryArt.awakenLabel(c)), open.map((c) => SF.EntryArt.awakenLabel(c)));
  // The awakened form is a derived copy only.
  const base = p.characters.find((c) => c.id === 'char_dung');
  const aw = D.awakenCharacter(base);
  check('awakened copy is flagged', aw.awakened === true);
  check('base fighter is not flagged', !base.awakened);
  check('base numbers survive the copy', aw.hp === base.hp && aw.skills.ultimate.cooldown === base.skills.ultimate.cooldown, { hp: [aw.hp, base.hp] });
}

console.log('\n[4] engine still awakens only the intended side');
{
  const hunt = makeGame({ mode: 'survival', awaken: true, p1: 'char_newleaf', enemies: ['char_dung', 'char_vector'] });
  check('hunt player awakens', hunt.p1.awaken === true);
  check('hunt hunters stay base', hunt.fighters.filter((f) => f.team === 'enemy').every((f) => !f.awaken));
  check('hunt player uses the awakened copy', hunt.p1.char.awakened === true);
  const duel = makeGame({ mode: 'duel', awaken: true, p1: 'char_ronin', p2: 'char_vector' });
  check('duel awakens both sides', duel.p1.awaken && duel.p2.awaken);
  const off = makeGame({ mode: 'duel', awaken: false, p1: 'char_newleaf', p2: 'char_dung' });
  check('awaken off uses base characters', !off.p1.char.awakened && !off.p2.char.awakened);
}

console.log('\n[5] every form paints in base and awakened state');
{
  const p = D.sampleProject();
  const ctx = fakeContext();
  let painted = 0;
  p.characters.concat([D.dummyCharacter()]).forEach((c) => {
    R.drawEntryPortrait(ctx, c, { x: 200, y: 500, height: 380, dir: 1, time: 2 });
    painted++;
    if (D.characterHasAwaken(c)) {
      R.drawEntryPortrait(ctx, D.awakenCharacter(c), { x: 200, y: 500, height: 380, dir: -1, time: 2 });
      painted++;
    }
  });
  check('all characters painted without throwing', painted >= 12, painted);
  const hunt = makeGame({ mode: 'survival', awaken: true, p1: 'char_newleaf', enemies: ['char_dung', 'char_vector', 'char_ronin'] });
  const entries = hunt.fighters.map((f) => ({ char: f.char, awaken: !!f.awaken, tag: 'T' }));
  R.drawEntryOverlay(ctx, {
    w: 1566, h: 756, time: 1, enter: .45, exit: 0, modeLabel: '围猎 · 觉醒',
    left: [entries[0]], right: entries.slice(1)
  });
  R.drawEntryOverlay(ctx, {
    w: 1566, h: 756, time: 1, enter: 1, exit: .55, modeLabel: '围猎 · 觉醒',
    left: [entries[0]], right: entries.slice(1)
  });
  check('three-hunter overlay + exit path runs without throwing', true);
}

console.log('\n[6] build version and docs');
{
  const html = fs.readFileSync(path.join(gameDir, 'index.html'), 'utf8');
  check('rail shows 0.9.16', /版本 0\.9\.16/.test(html), (html.match(/版本 [\d.]+/) || [])[0]);
  check('entry-art script is loaded', /js\/entry-art\.js/.test(html));
  const testTxt = fs.readFileSync(path.join(gameDir, '测试说明.txt'), 'utf8');
  check('test notes are titled 0.9.16', /测试版 0\.9\.16/.test(testTxt));
  check('test notes mention the v15 save is unchanged', /存档结构仍然是 v15/.test(testTxt));
  const readme = fs.readFileSync(path.join(gameDir, 'README.md'), 'utf8');
  check('README documents Entry Portraits', /## Entry Portraits/.test(readme));
}

console.log('\n' + (failures ? 'FAILURES: ' + failures : 'ALL V16 CHECKS PASSED'));
process.exit(failures ? 1 : 0);
