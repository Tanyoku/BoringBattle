/* End-to-end storage migration check with a fake localStorage.
   Run: node session01/test-load.js */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const gameDir = path.resolve(__dirname, '..');
const store = new Map();
const noop = () => {};
const sandbox = {
  console,
  window: {},
  document: {
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: noop,
    createElement: () => ({ style: {}, appendChild: noop, remove: noop, click: noop, setAttribute: noop, addEventListener: noop }),
    body: { appendChild: noop }
  },
  localStorage: {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k)
  },
  navigator: { clipboard: null, userAgent: 'node' },
  performance: { now: () => 0 },
  setTimeout, clearTimeout,
  URL: { createObjectURL: () => 'blob:x', revokeObjectURL: noop },
  Blob: class Blob {},
  FileReader: class FileReader {},
  Audio: class Audio {}
};
vm.createContext(sandbox);
for (const f of ['js/data.js', 'js/util.js']) {
  vm.runInContext(fs.readFileSync(path.join(gameDir, f), 'utf8'), sandbox, { filename: f });
}
const SF = sandbox.window.SF;
const D = SF.DATA;
const U = SF.Util;

let failures = 0;
const check = (label, cond, detail) => {
  if (cond) console.log('  ok   ' + label);
  else { failures++; console.log('  FAIL ' + label + (detail ? ' -> ' + detail : '')); }
};

console.log('\n[1] first run without a save');
const first = U.loadProject();
check('falls back to the sample project', first.fromStorage === false && first.project.version === D.VERSION);
check('sample project ships the new arenas', ['arena_plain', 'arena_steps', 'arena_pads'].every((id) => first.project.arenas.some((a) => a.id === id)));

console.log('\n[2] opening a v6 save');
const old = JSON.parse(JSON.stringify(D.sampleProject()));
old.version = 6;
old.arenas = old.arenas.filter((a) => !['arena_plain', 'arena_steps', 'arena_pads'].includes(a.id));
old.arenas[0].name = '我自己改过的场地';
const oldLeaf = old.characters.find((c) => c.id === 'char_newleaf');
oldLeaf.skills.skill1.damage = 16;
oldLeaf.skills.skill1.cooldown = 7;
oldLeaf.skills.skill2.damage = 7;
oldLeaf.skills.skill2.cooldown = 16;
oldLeaf.skills.skill2.effectDuration = 2;
oldLeaf.skills.ultimate.damage = 4;
store.set(D.STORAGE_KEY, JSON.stringify(old));

const loaded = U.loadProject();
check('reads the stored project', loaded.fromStorage === true);
check('migrates to the current version', loaded.project.version === D.VERSION, loaded.project.version);
check('adds the plain starter arenas', ['arena_plain', 'arena_steps', 'arena_pads'].every((id) => loaded.project.arenas.some((a) => a.id === id)));
check('keeps the user edited arena', loaded.project.arenas[0].name === '我自己改过的场地');
const leaf = loaded.project.characters.find((c) => c.id === 'char_newleaf');
check('retunes the ninja skills', leaf.skills.skill1.damage === 6 && leaf.skills.skill2.effectDuration === 1.3 && leaf.skills.ultimate.damage === 3);
check('adds the new materials', ['ground', 'pad'].every((id) => loaded.project.materials.some((m) => m.id === id)));

console.log('\n[3] migration is written back');
const saved = JSON.parse(store.get(D.STORAGE_KEY));
check('localStorage now holds version 7', saved.version === D.VERSION, saved.version);
check('saved project has the new arenas', ['arena_plain', 'arena_steps', 'arena_pads'].every((id) => saved.arenas.some((a) => a.id === id)));
const again = U.loadProject();
const stillThree = again.project.arenas.filter((a) => a.id === 'arena_pads').length;
check('reopening does not duplicate arenas', stillThree === 1, stillThree);
const leafAgain = again.project.characters.find((c) => c.id === 'char_newleaf');
check('reopening does not subtract ult damage again', leafAgain.skills.ultimate.damage === 3, leafAgain.skills.ultimate.damage);

console.log('\n' + (failures === 0 ? 'ALL STORAGE CHECKS PASSED' : failures + ' STORAGE CHECK(S) FAILED'));
process.exit(failures === 0 ? 0 : 1);
