/* Session15: draws 娉㈡緶 (base + 闀滄捣) through the offline recorder and writes
   one JSON file per sheet for rasterize.py.
   Run: node session15/render-art.js  then  python session15/rasterize.py */
'use strict';
const fs = require('fs');
const path = require('path');
const { Recorder, Path2DShim } = require('./canvas-recorder');

global.window = {};
function makeCanvasStub() {
  const rec = new Recorder(1, 1);
  const obj = {
    style: {},
    getContext: () => rec,
    __recorder: rec,
    getBoundingClientRect: () => ({ width: rec.width, height: rec.height }),
    appendChild() {}, remove() {}
  };
  Object.defineProperty(obj, 'width', { get: () => rec.width, set: (v) => { rec.width = v; } });
  Object.defineProperty(obj, 'height', { get: () => rec.height, set: (v) => { rec.height = v; } });
  Object.defineProperty(obj, 'clientWidth', { get: () => rec.width });
  Object.defineProperty(obj, 'clientHeight', { get: () => rec.height });
  return obj;
}
global.document = {
  querySelector: () => null,
  querySelectorAll: () => [],
  addEventListener: () => {},
  createElement: (tag) => (tag === 'canvas' ? makeCanvasStub() : { style: {}, appendChild() {}, remove() {} }),
  body: { classList: { add() {}, remove() {} } }
};
global.performance = global.performance || { now: () => 0 };
global.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
global.Path2D = Path2DShim;

require('../js/data.js');
require('../js/util.js');
require('../js/render.js');
require('../js/entry-art.js');

const SF = global.window.SF;
const D = SF.DATA;
const R = SF.Render;
const project = D.sampleProject();
const base = project.characters.find((c) => c.id === 'char_bolan');
const awed = D.awakenCharacter(base);

const OUT = path.join(__dirname, 'art');

function sheet(name, w, h, draw) {
  const rec = new Recorder(w, h);
  rec.fillStyle = '#0b0f14';
  rec.fillRect(0, 0, w, h);
  draw(rec, w, h);
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, name + '.json'), JSON.stringify(rec.toJSON()));
  console.log(name, '->', rec.ops.length, 'ops');
}

function body(rec, x, y, scale, ch, opts) {
  opts = opts || {};
  rec.save();
  rec.translate(x, y);
  rec.scale(scale, scale);
  const f = {
    x: 0, y: 0, w: ch.size, h: ch.size * 1.35, facing: opts.facing || 1,
    grounded: true, vx: opts.moving ? 90 : 0,
    action: opts.action || 'idle', actionTime: opts.actionTime || 0,
    animSeed: 1, hp: 1, maxHp: 1, shield: opts.shield || 0, dead: false,
    afterimages: [], hurtFlash: 0, bolanEnergy: opts.energy == null ? 8 : opts.energy,
    bolanQi: opts.armed ? { count: 5 } : null, relics: []
  };
  R.drawFighter(rec, ch, f, opts.time == null ? 1.2 : opts.time, { showName: false, showRelics: false });
  rec.restore();
}

// --- 1. battle bodies: idle / attack / 闀滄捣 ---------------------------
sheet('body', 900, 380, (rec) => {
  const gy = 340;
  const cells = [
    ['idle', base, {}],
    ['attack', base, { action: 'attack', actionTime: .1 }],
    ['attack2', base, { action: 'attack', actionTime: .22 }],
    ['idle 闀滄捣', awed, { energy: 12 }],
    ['attack 闀滄捣', awed, { action: 'attack', actionTime: .16, energy: 18, armed: true }]
  ];
  cells.forEach(([label, ch, opts], i) => {
    body(rec, 90 + i * 175, gy, 2.6, ch, opts);
  });
});

// --- 2. big entry 绔嬬粯 ------------------------------------------------------
sheet('entry', 460, 620, (rec) => {
  rec.save();
  SF.EntryArt.drawEntryPortrait(rec, base, { x: 230, y: 580, height: 520, dir: 1, time: 1.2 });
  rec.restore();
});
sheet('entry-awakened', 460, 620, (rec) => {
  rec.save();
  SF.EntryArt.drawEntryPortrait(rec, awed, { x: 230, y: 580, height: 520, dir: 1, time: 1.2 });
  rec.restore();
});

// --- 3. portraits (the small HUD cards) ------------------------------------
sheet('portrait', 420, 260, (rec) => {
  // paintPortrait needs a DOM canvas; draw the same background + body by hand
  [base, awed].forEach((ch, i) => {
    const ox = 20 + i * 200, oy = 10, w = 180, h = 240;
    rec.save();
    rec.translate(ox, oy);
    rec.fillStyle = '#0b1015';
    rec.fillRect(0, 0, w, h);
    rec.fillStyle = 'rgba(63,127,158,.14)';
    rec.fillRect(0, 0, w, h);
    rec.restore();
    body(rec, ox + w / 2, oy + h * 0.92, 1.5, ch, { energy: ch.awakened ? 14 : 7 });
  });
});

// --- 4. the 鍓戞皵 projectile + the ult at three sizes ------------------------
sheet('projectiles', 900, 300, (rec) => {
  const mk = (x, y, size) => ({
    x, y, vx: 900, vy: 0, r: size, size, shape: 'qi', color: '#bff0ff',
    seed: 1, visualAlpha: 1, visualScale: 1
  });
  rec.save();
  R.drawProjectile(rec, mk(90, 90, 20), 1.2);
  R.drawProjectile(rec, mk(260, 130, 40), 1.2);
  R.drawProjectile(rec, mk(560, 150, 70), 1.2);
  rec.restore();
});

// --- 5. relic icons --------------------------------------------------------
sheet('relics', 420, 110, (rec) => {
  const ids = ['relic_tidesong', 'relic_rottenfruit', 'relic_cactus'];
  ids.forEach((id, i) => {
    const r = project.relics.find((x) => x.id === id);
    rec.save();
    rec.translate(60 + i * 130, 50);
    rec.scale(3, 3);
    R.drawRelicIcon(rec, r, 0, 0, 22);
    rec.restore();
  });
});

console.log('done');

