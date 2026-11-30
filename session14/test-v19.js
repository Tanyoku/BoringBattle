/* Session14 (0.9.19 / save v18) checks:
   1. the save moves to v18 additively,
   2. 拳影 now has four silhouettes and the Boxer's normal attack cycles them,
   3. 斗蛐蛐 / AI vs AI actually fights itself,
   4. the lobby builds a two-AI config.
   Run: node session14/test-v19.js */
const path = require('path');

/* Minimal browser stubs so the browser modules can be loaded in node. */
global.window = {};
global.document = {
  querySelector: () => null,
  querySelectorAll: () => [],
  addEventListener: () => {},
  createElement: () => ({ getContext: () => null, style: {}, appendChild() {}, remove() {} }),
  body: { classList: { add() {}, remove() {} } }
};
global.performance = global.performance || { now: () => Date.now() };
global.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };

require('../js/data.js');
require('../js/util.js');
require('../js/render.js');
require('../js/engine.js');

const D = window.SF.DATA;
const U = window.SF.Util;
const R = window.SF.Render;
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
const clone = (v) => JSON.parse(JSON.stringify(v));

/* ------------------------------------------------------------------ */
section('1. save v18 and the new lobby fields');

const project = D.sampleProject();
eq('DATA.VERSION is 18', D.VERSION, 18);
eq('the sample project is stamped v18', project.version, 18);
check('the v18 lobby has per-seat AI difficulties',
  project.lobby.ai1Difficulty === 'normal' && project.lobby.ai2Difficulty === 'normal',
  [project.lobby.ai1Difficulty, project.lobby.ai2Difficulty]);
check('auto-rematch is off by default', project.lobby.aiAutoNext === false);
check('ai is a known battle mode', D.normalizeProject(clone(project)).lobby.mode === 'duel');

// A stored v17 save keeps its data and gains the new fields additively.
const old = D.normalizeProject(clone(project));
old.version = 17;
old.lobby.mode = 'ai';
delete old.lobby.ai1Difficulty;
delete old.lobby.ai2Difficulty;
delete old.lobby.aiAutoNext;
old.characters.find((c) => c.id === 'char_newleaf').hp = 333;
const upgraded = D.normalizeProject(old);
eq('a v17 save is normalised to 18', upgraded.version, 18);
eq('v18 keeps the ai battle mode', upgraded.lobby.mode, 'ai');
eq('the missing seat difficulties inherit the single difficulty', [upgraded.lobby.ai1Difficulty, upgraded.lobby.ai2Difficulty], ['normal', 'normal']);
eq('auto-rematch defaults to off', upgraded.lobby.aiAutoNext, false);
eq('the edited character survives the v17 -> v18 pass', upgraded.characters.find((c) => c.id === 'char_newleaf').hp, 333);
eq('the Boxer still ships with 拳影', upgraded.characters.find((c) => c.id === 'char_boxer').normal.name, '拳影');
const bogus = D.normalizeProject(Object.assign(clone(project), { lobby: { mode: 'nonsense' } }));
eq('an unknown mode falls back to duel', bogus.lobby.mode, 'duel');

/* ------------------------------------------------------------------ */
section('2. four 拳影 silhouettes');

eq('four silhouettes are exported', R.FIST_VARIANTS, ['直拳', '刺拳', '勾拳', '上勾拳']);
check('drawFistShadow is exported', typeof R.drawFistShadow === 'function');
check('drawPunchFist is exported', typeof R.drawPunchFist === 'function');

// A recording canvas context: enough of the 2D API for the fist artwork.
function makeCtx() {
  const ops = [];
  const nums = [];
  const ctx = {
    ops, nums,
    fillStyle: '', strokeStyle: '', lineWidth: 1, lineCap: 'butt', shadowColor: '', shadowBlur: 0,
    globalAlpha: 1, globalCompositeOperation: 'source-over',
    save() { ops.push(['save']); }, restore() { ops.push(['restore']); },
    translate(x, y) { ops.push(['translate', x, y]); nums.push(x, y); },
    rotate(a) { ops.push(['rotate', a]); nums.push(a); },
    scale(x, y) { ops.push(['scale', x, y]); nums.push(x, y); },
    beginPath() { ops.push(['beginPath']); }, closePath() { ops.push(['closePath']); },
    moveTo(x, y) { ops.push(['moveTo', x, y]); nums.push(x, y); },
    lineTo(x, y) { ops.push(['lineTo', x, y]); nums.push(x, y); },
    quadraticCurveTo(a, b, c, d) { ops.push(['quadraticCurveTo', a, b, c, d]); nums.push(a, b, c, d); },
    bezierCurveTo(a, b, c, d, e, f) { ops.push(['bezierCurveTo', a, b, c, d, e, f]); nums.push(a, b, c, d, e, f); },
    arc(x, y, r, s, e) { ops.push(['arc', x, y, r, s, e]); nums.push(x, y, r, s, e); },
    arcTo(x1, y1, x2, y2, r) { ops.push(['arcTo', x1, y1, x2, y2, r]); nums.push(x1, y1, x2, y2, r); },
    ellipse(x, y, rx, ry, rot, s, e) { ops.push(['ellipse', x, y, rx, ry, rot, s, e]); nums.push(x, y, rx, ry, rot); },
    fill() { ops.push(['fill']); }, stroke() { ops.push(['stroke']); },
    fillRect(x, y, w, h) { ops.push(['fillRect', x, y, w, h]); nums.push(x, y, w, h); },
    clearRect() {},
    createLinearGradient(x0, y0, x1, y1) { nums.push(x0, y0, x1, y1); return { addColorStop(o, c) { nums.push(o); } }; },
    createRadialGradient(x0, y0, r0, x1, y1, r1) { nums.push(x0, y0, r0, x1, y1, r1); return { addColorStop(o, c) { nums.push(o); } }; },
    fillText() {}, measureText() { return { width: 0 }; }, clip() {}, setTransform() {}
  };
  return ctx;
}

const recipes = R.FIST_VARIANTS.map((name, variant) => {
  const ctx = makeCtx();
  let threw = null;
  try {
    R.drawFistShadow(ctx, { size: 32, color: '#c76a5f', visualScale: 1 }, 1.2, variant);
  } catch (err) { threw = err; }
  const finite = ctx.nums.every((n) => Number.isFinite(n));
  const arcs = ctx.ops.filter((o) => o[0] === 'arc' && o[3] > 1).length;
  const ellipses = ctx.ops.filter((o) => o[0] === 'ellipse').length;
  const signature = JSON.stringify(ctx.ops);
  check(name + ': draws without throwing', !threw, threw && threw.message);
  check(name + ': every coordinate is finite', finite);
  check(name + ': has knuckles (3+ arcs) and a thumb (ellipse)', arcs >= 3 && ellipses >= 1, { arcs, ellipses });
  check(name + ': the drawing is not empty', ctx.ops.length > 40, ctx.ops.length);
  return { name, signature, ops: ctx.ops.length };
});
for (let i = 0; i < recipes.length; i++) {
  for (let j = i + 1; j < recipes.length; j++) {
    check(recipes[i].name + ' differs from ' + recipes[j].name, recipes[i].signature !== recipes[j].signature);
  }
}

// The compact melee glove uses the same four designs.
R.FIST_VARIANTS.forEach((name, variant) => {
  const ctx = makeCtx();
  let threw = null;
  try { R.drawPunchFist(ctx, 14, '#ffd36e', variant); } catch (err) { threw = err; }
  check(name + ': melee glove draws without throwing', !threw, threw && threw.message);
  check(name + ': melee glove has finite coordinates', ctx.nums.every((n) => Number.isFinite(n)));
});

/* ------------------------------------------------------------------ */
section('3. the Boxer cycles the four silhouettes');

function duelConfig(changes) {
  const p = D.normalizeProject(D.sampleProject());
  const cfg = {
    mode: 'duel',
    arenaId: p.arenas[0].id,
    duration: 120,
    difficulty: 'normal',
    minionLevel: 'none',
    slowMode: false,
    slowmo: false,
    aiSlowmo: false,
    awaken: false,
    project: p,
    p1: { charId: 'char_boxer', relicIds: [], controls: p.controls.p1, human: true, team: 'player', label: '玩家 1' },
    p2: { charId: 'char_ronin', relicIds: [], controls: p.controls.p2, human: false, ai: true, team: 'enemy', label: '对手' },
    enemies: []
  };
  return Object.assign(cfg, changes || {});
}

{
  const g = new Game(duelConfig());
  g.countdown = 0;
  g.phase = 'fighting';
  const variants = [];
  for (let i = 0; i < 5; i++) {
    g.p1.cooldowns.normal = 0;
    const before = g.projectiles.length;
    g.tryNormal(g.p1);
    const shot = g.projectiles[g.projectiles.length - 1];
    check('attack ' + (i + 1) + ' spawns a 拳影 projectile', g.projectiles.length > before && shot.shape === 'fist');
    variants.push(shot.fistVariant);
  }
  eq('four attacks use variants 0,1,2,3', variants.slice(0, 4), [0, 1, 2, 3]);
  eq('the fifth attack wraps back to 0', variants[4], 0);
  const shotData = g.projectiles.slice(-4).map((s) => ({ size: s.size, damage: s.damage, speed: s.speed, range: s.maxDistance, alpha: s.visualAlpha }));
  check('the variant only changes the artwork — size/damage/speed/range/alpha are identical',
    shotData.every((s) => JSON.stringify(s) === JSON.stringify(shotData[0])), shotData);
  check('all four variants appear in the projectile list',
    new Set(g.projectiles.filter((s) => s.shape === 'fist').map((s) => s.fistVariant)).size === 4);
}

{
  // A non-Boxer character that throws a fist projectile keeps the 原版 artwork.
  const p = D.normalizeProject(D.sampleProject());
  const leaf = p.characters.find((c) => c.id === 'char_newleaf');
  leaf.normal.projectileShape = 'fist';
  const g = new Game(duelConfig({
    project: p,
    p1: { charId: 'char_newleaf', relicIds: [], controls: p.controls.p1, human: true, team: 'player', label: '玩家 1' }
  }));
  g.countdown = 0; g.phase = 'fighting';
  const seen = [];
  for (let i = 0; i < 3; i++) {
    g.p1.cooldowns.normal = 0;
    g.tryNormal(g.p1);
    seen.push(g.projectiles[g.projectiles.length - 1].fistVariant);
  }
  eq('a non-Boxer fist stays on the 直拳 artwork', seen, [0, 0, 0]);
}

{
  // Melee punches also cycle, and the swing event carries the variant.
  const p = D.normalizeProject(D.sampleProject());
  const boxer = p.characters.find((c) => c.id === 'char_boxer');
  boxer.normal.style = 'melee';
  boxer.normal.range = 60;
  const g = new Game(duelConfig({ project: p }));
  g.countdown = 0; g.phase = 'fighting';
  const variants = [];
  for (let i = 0; i < 4; i++) {
    g.p1.cooldowns.normal = 0;
    g.events = [];
    g.tryNormal(g.p1);
    const swing = g.events.find((e) => e.type === 'swing');
    variants.push(swing && swing.fistVariant);
  }
  eq('melee punch swings cycle 0,1,2,3 too', variants, [0, 1, 2, 3]);
}

/* ------------------------------------------------------------------ */
section('4. 斗蛐蛐 / AI vs AI');

function aiConfig(opts) {
  opts = opts || {};
  return duelConfig(Object.assign({
    mode: 'ai',
    duration: 120,
    p1: {
      charId: 'char_boxer', relicIds: ['relic_oldphoto'], controls: null, human: false,
      aiDifficulty: 'easy', team: 'player', label: 'AI 1'
    },
    p2: {
      charId: 'char_dung', relicIds: [], controls: null, human: false, ai: true,
      aiDifficulty: 'hard', team: 'enemy', label: 'AI 2'
    }
  }, opts));
}

{
  const g = new Game(aiConfig());
  check('P1 is an AI fighter', g.p1.ai === true && g.p1.human === false, { ai: g.p1.ai, human: g.p1.human });
  check('P2 is an AI fighter', g.p2.ai === true && g.p2.human === false, { ai: g.p2.ai, human: g.p2.human });
  eq('P1 keeps its own difficulty', g.p1.aiDifficulty, 'easy');
  eq('P2 keeps its own difficulty', g.p2.aiDifficulty, 'hard');
  eq('the labels are AI 1 / AI 2', [g.p1.displayName, g.p2.displayName], ['AI 1', 'AI 2']);

  // Even if a caller forgets and marks P1 human, ai mode still hands it to the AI.
  const forced = new Game(aiConfig({ p1: Object.assign(aiConfig().p1, { human: true }) }));
  check('ai mode overrides a stale human flag on P1', forced.p1.ai === true && forced.p1.human === false);

  // Run the match with no input at all: both AIs must actually fight.
  g.countdown = 0;
  const step = 1 / 60;
  let elapsed = 0;
  while (elapsed < 150 && g.phase !== 'over') {
    g.update(step);
    elapsed += step;
  }
  const p1dmg = g.p1.stats.damageDealt;
  const p2dmg = g.p2.stats.damageDealt;
  check('AI 1 attacks on its own', p1dmg > 0, p1dmg);
  check('AI 2 attacks on its own', p2dmg > 0, p2dmg);
  check('the match reaches a result', g.phase === 'over' && !!g.winner, { phase: g.phase, winner: g.winner, t: +elapsed.toFixed(1) });
  check('both sides moved during the match', Math.abs(g.p1.x - g.p1.startX) > 2 || Math.abs(g.p2.x - g.p2.startX) > 2);
  check('the AI used skills', (g.p1.stats.casts + g.p2.stats.casts) > 0, g.p1.stats.casts + g.p2.stats.casts);
}

{
  // Death reasons name the AI seats.
  const g = new Game(aiConfig());
  g.countdown = 0; g.phase = 'fighting';
  g.die(g.p1, g.p2);
  eq('P1 dying ends the match as an AI 1 loss', g.endReason, 'AI 1 被击败');
  eq('the winner is the enemy side', g.winner, 'enemy');

  const h = new Game(aiConfig());
  h.countdown = 0; h.phase = 'fighting';
  h.die(h.p2, h.p1);
  eq('P2 dying ends the match as an AI 2 loss', h.endReason, 'AI 2 被击败');
  eq('the winner is the player side', h.winner, 'player');
}

{
  // The clock decides by remaining HP percentage, exactly like a duel.
  const g = new Game(aiConfig());
  g.countdown = 0; g.phase = 'fighting';
  g.p1.hp = g.p1.maxHp * .8;
  g.p2.hp = g.p2.maxHp * .3;
  g.timeLeft = 0;
  g.checkTimer();
  eq('time-out picks the healthier AI', g.winner, 'player');
  eq('the reason is shared with duel mode', g.endReason, '时间结束时生命比例更高');
}

{
  // AI difficulty only changes behaviour inputs, not damage numbers.
  const easy = new Game(aiConfig());
  const hard = new Game(aiConfig({ p1: Object.assign(aiConfig().p1, { aiDifficulty: 'hard' }), p2: Object.assign(aiConfig().p2, { aiDifficulty: 'hard' }) }));
  easy.countdown = 0; hard.countdown = 0;
  easy.p1.cooldowns.normal = 0; hard.p1.cooldowns.normal = 0;
  easy.tryNormal(easy.p1); hard.tryNormal(hard.p1);
  const a = easy.projectiles[easy.projectiles.length - 1];
  const b = hard.projectiles[hard.projectiles.length - 1];
  eq('difficulty does not touch 拳影 damage', a.damage, b.damage);
  eq('difficulty does not touch 拳影 size', a.size, b.size);
  check('difficulty is not baked into the fighter stats either', easy.p1.static.powerPct === hard.p1.static.powerPct);
}

/* ------------------------------------------------------------------ */
section('5. the lobby builds a two-AI match');

// The lobby module reads the live project through SF.App; stub just that.
const App = { project: D.normalizeProject(D.sampleProject()), markDirty() {}, currentView: 'battle' };
window.SF.App = App;
require('../js/battle-setup.js');
const Setup = window.SF.BattleSetup;

{
  const p = D.normalizeProject(D.sampleProject());
  p.lobby.mode = 'ai';
  p.lobby.p1CharId = 'char_boxer';
  p.lobby.p2CharId = 'char_ronin';
  p.lobby.ai1Difficulty = 'easy';
  p.lobby.ai2Difficulty = 'hard';
  p.lobby.aiAutoNext = true;
  App.project = p;
  const cfg = Setup.buildConfig();
  eq('the config is an ai match', cfg.mode, 'ai');
  eq('P1 is not human', cfg.p1.human, false);
  eq('P2 is not human', cfg.p2.human, false);
  eq('P1 carries its seat difficulty', cfg.p1.aiDifficulty, 'easy');
  eq('P2 carries its seat difficulty', cfg.p2.aiDifficulty, 'hard');
  eq('the seat labels are AI 1 / AI 2', [cfg.p1.label, cfg.p2.label], ['AI 1', 'AI 2']);
  check('both seats have characters', !!cfg.p1.charId && !!cfg.p2.charId);

  // The same lobby in duel mode is back to a human P1.
  p.lobby.mode = 'duel';
  const duel = Setup.buildConfig();
  eq('duel P1 is human again', duel.p1.human, true);
  eq('duel keeps the normal label', duel.p1.label, '玩家 1');
  eq('duel uses the single AI difficulty', duel.p2.aiDifficulty, p.lobby.difficulty);
}

/* ------------------------------------------------------------------ */
console.log('\n' + (failures ? 'FAILED ' + failures + ' / ' + checks : 'ALL OK — ' + checks + ' checks'));
process.exit(failures ? 1 : 0);
