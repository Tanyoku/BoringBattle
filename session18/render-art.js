/* Session18: draw 福音 / 无能上帝 and the new kit through the offline Canvas2D
   recorder. Run: node session18/render-art.js  then  python session18/rasterize.py */
'use strict';
const fs = require('fs');
const path = require('path');
const { Recorder, Path2DShim } = require('../session15/canvas-recorder');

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
const project = D.normalizeProject(D.sampleProject());
const base = project.characters.find((c) => c.id === 'char_gospel');
const awed = D.awakenCharacter(base);
const OUT = path.join(__dirname, 'art');
fs.mkdirSync(OUT, { recursive: true });

function sheet(name, w, h, draw) {
  const rec = new Recorder(w, h);
  rec.fillStyle = '#0b0f14';
  rec.fillRect(0, 0, w, h);
  draw(rec, w, h);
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
    strength: opts.strength || 0, afterimages: [], hurtFlash: 0, relics: []
  };
  R.drawFighter(rec, ch, f, opts.time == null ? 1.2 : opts.time, { showName: false, showRelics: false });
  rec.restore();
}

sheet('body', 900, 400, (rec) => {
  const cells = [
    ['idle', base, {}],
    ['point', base, { action: 'attack', actionTime: .12 }],
    ['awakened idle', awed, {}],
    ['awakened point', awed, { action: 'attack', actionTime: .18 }]
  ];
  cells.forEach(([label, ch, opts], i) => body(rec, 130 + i * 210, 360, 2.65, ch, opts));
});

sheet('entry', 460, 640, (rec) => {
  rec.save();
  SF.EntryArt.drawEntryPortrait(rec, base, { x: 230, y: 590, height: 530, dir: 1, time: 1.2 });
  rec.restore();
});
sheet('entry-awakened', 460, 640, (rec) => {
  rec.save();
  SF.EntryArt.drawEntryPortrait(rec, awed, { x: 230, y: 590, height: 530, dir: 1, time: 1.2 });
  rec.restore();
});

sheet('kit', 1000, 420, (rec) => {
  // 5 meteors
  for (let i = 0; i < 5; i++) {
    rec.save();
    R.drawProjectile(rec, { x: 90 + i * 34, y: 80, vx: 520, vy: 760, r: 13, size: 13, shape: 'meteor', color: '#ffd36e', seed: i, visualAlpha: 1 }, 1.2);
    rec.restore();
  }
  // 20-meteor orbit
  R.drawOrbit(rec, {
    gospel: true, x: 500, y: 160, radius: 72, count: 20, size: 10, color: '#ffd36e',
    startAngle: -Math.PI / 2, alive: Array(20).fill(true)
  }, 1.2);
  // holy well
  R.drawZone(rec, {
    kind: 'holyWell', x: 760, y: 360, r: 46, visualR: 46, height: 300,
    life: 4, maxLife: 5, color: '#ffd36e', damage: 0, seed: 1
  }, 1.2);
  // knights (base + awakened)
  R.drawProjectile(rec, { x: 900, y: 120, vx: 720, vy: 0, r: 30, size: 30, shape: 'knight', color: '#ffd36e', seed: 2, visualAlpha: 1 }, 1.2);
  R.drawProjectile(rec, { x: 900, y: 210, vx: 980, vy: 0, r: 30, size: 30, shape: 'knight', color: '#ff5a56', seed: 3, visualAlpha: 1 }, 1.2);
});

console.log('done');
