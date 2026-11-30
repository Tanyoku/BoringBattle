/* Startup smoke test: load every studio script and run App.init() against a
   tiny DOM stub. Catches missing globals / template-time exceptions. */
class FakeEl {
  constructor(tag) {
    this.tagName = String(tag || 'div').toUpperCase();
    this._html = '';
    this.hidden = false;
    this.dataset = {};
    this.style = { setProperty() {} };
    this.children = [];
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
  getBoundingClientRect() { return { left: 0, top: 0, right: 300, bottom: 200, width: 300, height: 200 }; }
  setAttribute() {}
  getAttribute() { return null; }
  closest() { return null; }
  contains() { return true; }
  getContext() { return new Proxy({}, { get: () => () => ({ addColorStop() {} }) }); }
}
const body = new FakeEl('body');
const doc = {
  body,
  title: '',
  activeElement: null,
  querySelector(sel) { if (!this._q) this._q = new Map(); if (!this._q.has(sel)) this._q.set(sel, new FakeEl(sel === '#gameCanvas' ? 'canvas' : 'div')); return this._q.get(sel); },
  querySelectorAll() { return []; },
  addEventListener() {},
  removeEventListener() {},
  createElement(tag) { return new FakeEl(tag); }
};
global.document = doc;
global.window = { addEventListener() {}, removeEventListener() {}, devicePixelRatio: 1 };
global.navigator = { clipboard: null };
global.performance = { now: () => 0 };
global.requestAnimationFrame = () => 1;
global.cancelAnimationFrame = () => {};
global.ResizeObserver = class { observe() {} disconnect() {} };
const store = {};
global.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = v; }, removeItem: (k) => { delete store[k]; } };
global.Path2D = class {};

require('../js/data.js');
require('../js/util.js');
window.SF.Render = {
  paintPortrait() {}, paintArenaPreview() {}, paintHero() {}, relicIconSVG() { return ''; },
  rgba: () => 'rgba(0,0,0,0)',
  drawStage() { return { camX: 0, camY: 0, scale: 1, offsetY: 0 }; },
  drawZone() {}, drawProjectile() {}, drawFighter() {}, drawMinion() {}, drawOrbit() {}
};
require('../js/overview.js');
require('../js/arena-editor.js');
require('../js/fighter-editor.js');
require('../js/relic-editor.js');
require('../js/battle-setup.js');
require('../js/app.js');

let checks = 0, fails = 0;
function check(name, cond, detail) { checks++; if (cond) console.log('  ok  ' + name); else { fails++; console.log('  FAIL ' + name, detail === undefined ? '' : detail); } }

try {
  window.SF.App.init();
  check('App.init runs without throwing', true);
  check('project loaded at v22', window.SF.App.project.version === 22, window.SF.App.project.version);
  check('starter title rendered', doc.title.includes('无聊的格斗'), doc.title);
  check('overview rendered', doc.querySelector('#overviewRoot').innerHTML.includes('overview-hero'));
  check('rail counts updated', doc.querySelector('#navFighterCount').textContent === '11', doc.querySelector('#navFighterCount').textContent);
  check('sample save fell back to defaults', window.SF.App.project.lobby.arenaId === 'arena_plain');
} catch (err) {
  fails++;
  console.error(err);
}
setTimeout(() => {
  check('boot reveals the app shell', doc.querySelector('#appShell').hidden === false);
  console.log(`\n${checks - fails}/${checks} OK`);
  if (fails) process.exit(1);
}, 650);
