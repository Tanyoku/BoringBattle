const fs = require('fs');
const path = require('path');
global.window = {};
require('../js/data.js');
const D = window.SF.DATA;

const save = D.normalizeProject(JSON.parse(fs.readFileSync(path.join(__dirname, 'current-save.json'), 'utf8')));
const def = D.normalizeProject(D.sampleProject());

function diff(a, b, p, out) {
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b)) { out.push([p, a, b]); return; }
    if (a.length !== b.length) out.push([p + '.length', a.length, b.length]);
    const n = Math.min(a.length, b.length);
    for (let i = 0; i < n; i++) diff(a[i], b[i], p + '[' + i + ']', out);
    return;
  }
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    keys.forEach((k) => diff(a[k], b[k], p ? p + '.' + k : k, out));
    return;
  }
  if (JSON.stringify(a) !== JSON.stringify(b)) out.push([p, a, b]);
}

function summarize(label, p) {
  console.log('\n=== ' + label + ' ===');
  console.log('version', p.version, 'name', p.name, 'chars', p.characters.length, 'relics', p.relics.length, 'arenas', p.arenas.length);
  console.log('characters:');
  p.characters.forEach((c, i) => console.log(' ', i, c.id, c.name, 'sealed=' + c.sealed, 'hp=' + c.hp, 'skills=' + ['skill1','skill2','ultimate'].map((k) => c.skills[k].name).join('/')));
  console.log('relics:');
  p.relics.forEach((r, i) => console.log(' ', i, r.id, r.name, 'sealed=' + r.sealed, 'owner=' + (r.ownerId || '-')));
  console.log('lobby', JSON.stringify({ mode: p.lobby.mode, arenaId: p.lobby.arenaId, slots: p.lobby.slots, duration: p.lobby.duration, minionLevel: p.lobby.minionLevel, difficulty: p.lobby.difficulty }, null, 2));
}
summarize('SAVE', save);
summarize('DEFAULT', def);

const out = [];
diff(def, save, '', out);
console.log('\n=== DIFF default -> save (' + out.length + ') ===');
out.forEach(([p, a, b]) => {
  if (/^(createdAt|updatedAt)$/.test(p)) return;
  console.log(p, '\n  default:', JSON.stringify(a), '\n  save   :', JSON.stringify(b));
});
