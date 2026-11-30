/* Canvas-free render smoke test: paint the new stages through the real
   renderer with a validating fake 2D context.
   Run: node session01/test-render.js */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const gameDir = path.resolve(__dirname, '..');

let drawingCalls = 0;
const problems = [];
function finiteArgs(name, args) {
  for (const a of args) {
    if (typeof a === 'number' && !Number.isFinite(a)) {
      problems.push(name + ' got non-finite number');
      return;
    }
  }
}
function makeGradient(kind) {
  return {
    addColorStop(offset, color) {
      drawingCalls++;
      if (!Number.isFinite(offset) || offset < 0 || offset > 1) problems.push(kind + ' bad stop offset ' + offset);
      if (typeof color !== 'string' || !color) problems.push(kind + ' bad stop color ' + String(color));
    }
  };
}
const gradientProps = {};
const fake = new Proxy(gradientProps, {
  get(target, prop) {
    if (prop in target) return target[prop];
    if (prop === 'canvas') return { clientWidth: 1500, clientHeight: 940, width: 1500, height: 940 };
    if (prop === 'createLinearGradient' || prop === 'createRadialGradient' || prop === 'createConicGradient') {
      return (...args) => { finiteArgs(String(prop), args); return makeGradient(String(prop)); };
    }
    if (prop === 'measureText') return (text) => { finiteArgs('measureText', [text]); return { width: String(text || '').length * 6 }; };
    if (prop === 'createPattern') return () => null;
    if (prop === 'getImageData') return () => ({ data: new Uint8ClampedArray(4) });
    return (...args) => { drawingCalls++; finiteArgs(String(prop), args); };
  },
  set(target, prop, value) {
    if (typeof value === 'number' && !Number.isFinite(value)) problems.push('set ' + String(prop) + ' = ' + value);
    if ((prop === 'fillStyle' || prop === 'strokeStyle' || prop === 'shadowColor') && typeof value !== 'string' && !(value && typeof value.addColorStop === 'function')) {
      problems.push('set ' + String(prop) + ' to bad color ' + String(value));
    }
    target[prop] = value;
    return true;
  }
});

const sandbox = {
  console,
  performance: { now: () => 1250 },
  window: { SF: { Util: { clamp: (v, a, b) => Math.max(a, Math.min(b, v)) } } }
};
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(gameDir, 'js/data.js'), 'utf8'), sandbox, { filename: 'data.js' });
vm.runInContext(fs.readFileSync(path.join(gameDir, 'js/render.js'), 'utf8'), sandbox, { filename: 'render.js' });
const SF = sandbox.window.SF;
const D = SF.DATA;
const R = SF.Render;
const project = D.sampleProject();

let failures = 0;
function check(label, cond, detail) {
  if (cond) console.log('  ok   ' + label);
  else { failures++; console.log('  FAIL ' + label + (detail ? ' -> ' + detail : '')); }
}
function paintStage(arenaId, opts) {
  const before = problems.length;
  const beforeCalls = drawingCalls;
  const arena = project.arenas.find((a) => a.id === arenaId);
  try {
    R.drawStage(fake, project, arena, Object.assign({
      viewW: 1500, viewH: 940, time: 2.25, editor: true, showSpawns: true
    }, opts || {}));
  } catch (err) {
    problems.push(arenaId + ' threw: ' + err.message);
  }
  return { problems: problems.length - before, calls: drawingCalls - beforeCalls };
}

console.log('\n[1] stage painting');
for (const id of ['arena_plain', 'arena_steps', 'arena_pads', 'arena_neon', 'arena_grove', 'arena_foundry']) {
  const r = paintStage(id);
  check(id + ' paints through the renderer', r.problems === 0 && r.calls > 100, `problems=${r.problems} calls=${r.calls}`);
}

console.log('\n[2] pad / ground visuals');
{
  const before = problems.length;
  const pads = project.arenas.find((a) => a.id === 'arena_pads');
  const padTile = [];
  pads.tiles.forEach((row, y) => row.forEach((id, x) => { if (id === 'pad') padTile.push({ x, y }); }));
  check('跳板场 has pads to paint', padTile.length >= 5, padTile.length);
  // draw with the pad under the viewport and confirm the bounce effect branch runs
  const callsBefore = drawingCalls;
  R.drawTiles(fake, project, pads, 3.1, { camX: 0, viewW: 2304, viewH: 720, scale: 1 }, {});
  check('pad tiles emit draw calls (bounce coils)', drawingCalls > callsBefore + 50, drawingCalls - callsBefore);
  const groundMat = project.materials.find((m) => m.id === 'ground');
  check('ground material survives a full draw with a valid color', /^#[0-9a-f]{6}$/i.test(groundMat.topColor) && /^#[0-9a-f]{6}$/i.test(groundMat.edgeColor));
  check('no invalid draw arguments', problems.length === before, problems.slice(before).join(' | '));
}

console.log('\n[3] projectiles & fighters');
{
  const before = problems.length;
  const shapes = ['orb', 'knife', 'shuriken', 'arrow', 'star', 'feces', 'laser'];
  shapes.forEach((shape) => {
    try { R.drawProjectile(fake, { x: 300, y: 300, vx: 600, vy: 0, size: 12, shape, color: '#d8ff5f', seed: 3 }, 1.5); }
    catch (err) { problems.push('projectile ' + shape + ' threw ' + err.message); }
  });
  const leaf = project.characters.find((c) => c.id === 'char_newleaf');
  const arena = project.arenas.find((a) => a.id === 'arena_pads');
  const fakeFighter = {
    id: 'f_x', char: leaf, x: 600, y: 624, w: 40, h: 54, vx: 120, vy: 0, facing: 1,
    grounded: true, hp: 138, maxHp: 138, shield: 0, action: 'run', actionTime: .3, animSeed: 2,
    hurtFlash: 0, dead: false, relics: [], afterimages: []
  };
  try { R.drawFighter(fake, leaf, fakeFighter, 1.5, { showRelics: true, showName: true }); }
  catch (err) { problems.push('drawFighter threw ' + err.message); }
  check('all projectile shapes draw', problems.length === before, problems.slice(before).join(' | '));
  check('Newleaf Ninja fighter draws', problems.length === before || !problems.slice(before).some((p) => p.includes('drawFighter')), problems.slice(before).join(' | '));
  check('arena cameras compute sane views', !!R.computeView(project, arena, { viewW: 1500, viewH: 940, game: true }) && Number.isFinite(R.computeView(project, arena, { viewW: 1500, viewH: 940 }).scale));
}

console.log('\n' + (failures === 0 ? 'ALL RENDER CHECKS PASSED (drawing calls: ' + drawingCalls + ')' : failures + ' RENDER CHECK(S) FAILED'));
if (problems.length) console.log('problems:', problems.slice(0, 10));
process.exit(failures === 0 ? 0 : 1);
