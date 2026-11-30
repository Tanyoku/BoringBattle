/* Headless test for the live practice preview: real Game, fake DOM/canvas. */
const path = require('path');
class FakeEl {
  constructor(tag) {
    this.tagName = String(tag || 'div').toUpperCase();
    this._html = '';
    this.hidden = false;
    this.dataset = {};
    this.style = { setProperty() {} };
    this.children = [];
    this.value = '';
    this.checked = false;
    this.type = '';
    this.clientWidth = 320;
    this.clientHeight = 190;
    this.width = 320;
    this.height = 190;
    this.classList = { add() {}, remove() {}, toggle() {}, contains() { return false; } };
    this._qs = new Map();
  }
  set innerHTML(v) { this._html = String(v); }
  get innerHTML() { return this._html; }
  set textContent(v) { this._text = String(v); }
  get textContent() { return this._text || ''; }
  querySelector(sel) {
    if (!this._qs.has(sel)) this._qs.set(sel, new FakeEl(sel.includes('canvas') ? 'canvas' : 'div'));
    return this._qs.get(sel);
  }
  querySelectorAll() { return []; }
  addEventListener() {}
  removeEventListener() {}
  appendChild(el) { el.parent = this; this.children.push(el); return el; }
  remove() { this.removed = true; }
  focus() {}
  scrollIntoView() {}
  getBoundingClientRect() { return { left: 0, top: 0, right: 320, bottom: 190, width: 320, height: 190 }; }
  setAttribute() {}
  getAttribute() { return null; }
  closest() { return null; }
  contains() { return true; }
  getContext() {
    const noop = () => {};
    return {
      setTransform: noop, clearRect: noop, save: noop, restore: noop, translate: noop, scale: noop,
      beginPath: noop, arc: noop, stroke: noop, fill: noop, fillRect: noop, strokeRect: noop,
      fillText: noop, strokeText: noop, moveTo: noop, lineTo: noop, closePath: noop,
      setLineDash: noop, createRadialGradient: () => ({ addColorStop: noop }),
      createLinearGradient: () => ({ addColorStop: noop })
    };
  }
}
const body = new FakeEl('body');
global.window = { addEventListener() {}, removeEventListener() {}, devicePixelRatio: 1 };
global.document = {
  body,
  querySelector() { return new FakeEl(); },
  querySelectorAll() { return []; },
  addEventListener() {},
  removeEventListener() {},
  createElement(tag) { return new FakeEl(tag); }
};
let raf = [];
global.requestAnimationFrame = (fn) => { raf.push(fn); return raf.length; };
global.cancelAnimationFrame = () => {};
global.performance = global.performance || { now: () => 0 };
const store = {};
global.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = v; }, removeItem: (k) => { delete store[k]; } };
global.Path2D = class {};

require('../js/data.js');
require('../js/util.js');
window.SF.Render = {
  paintPortrait() {}, paintArenaPreview() {}, relicIconSVG() { return ''; },
  drawStage() { return { camX: 0, camY: 0, scale: 1, offsetY: 0 }; },
  drawZone() {}, drawProjectile() {}, drawFighter() {}, drawMinion() {}, drawOrbit() {}
};
require('../js/engine.js');
require('../js/preview.js');

const D = window.SF.DATA;
const SF = window.SF;
let checks = 0, fails = 0;
function check(name, cond, detail) { checks++; if (cond) console.log('  ok  ' + name); else { fails++; console.log('  FAIL ' + name, detail === undefined ? '' : detail); } }
function frame(t) { const q = raf; raf = []; q.forEach((fn) => fn(t)); }

const project = D.normalizeProject(D.sampleProject());
SF.App = { project, markDirty() {}, currentView: 'fighters', go() {} };
const newleaf = project.characters.find((c) => c.id === 'char_newleaf');
const vector = project.characters.find((c) => c.id === 'char_vector');
const gospel = project.characters.find((c) => c.id === 'char_gospel');

const host = new FakeEl();
SF.PracticePreview.mount(host, { char: newleaf, slot: 'skill1', target: 'dummy' });
check('preview renders its card', host.innerHTML.includes('对靶试招') && host.innerHTML.includes('实时预览'));
check('preview shows objective effect', host.innerHTML.includes('弹道') || host.innerHTML.includes('冷却'));
let snap = SF.PracticePreview.snapshot();
check('preview starts one fighter + one dummy', snap && snap.fighters === 2, snap);
for (let i = 0; i < 8; i++) frame(i * 16);
snap = SF.PracticePreview.snapshot();
check('skill preview casts a projectile', snap && (snap.projectiles > 0 || snap.total > 0), snap);
check('preview effect text is set', snap && snap.text.length > 20, snap && snap.text);

SF.PracticePreview.destroy();
const host2 = new FakeEl();
SF.PracticePreview.mount(host2, { char: vector, slot: 'ultimate', target: 'minion', awaken: true });
for (let i = 0; i < 10; i++) frame(200 + i * 16);
const snap2 = SF.PracticePreview.snapshot();
check('minion target adds minions', snap2 && snap2.minions >= 2, snap2);
check('awakened vector preview uses awakened form', snap2 && snap2.awaken === true, snap2);
check('awakened vector ultimate raises dimension to 3', snap2 && snap2.dim === 3, snap2);

SF.PracticePreview.destroy();
const host3 = new FakeEl();
SF.PracticePreview.mount(host3, { char: gospel, slot: 'normal', target: 'dummy' });
for (let i = 0; i < 10; i++) frame(400 + i * 16);
const snap3 = SF.PracticePreview.snapshot();
check('Gospel normal spawns meteors', snap3 && snap3.projectiles >= 1, snap3);
SF.PracticePreview.destroy();
check('preview can be destroyed', SF.PracticePreview.snapshot() === null, SF.PracticePreview.snapshot());

console.log(`\n${checks - fails}/${checks} OK`);
if (fails) process.exit(1);
