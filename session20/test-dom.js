/* Headless DOM smoke test for the 0.9.5 editor / picker / codex / tutorial.
   No real browser: a tiny element stub captures the rendered markup. */
const fs = require('fs');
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
    this.id = '';
    this.className = '';
    this.classList = {
      _set: new Set(),
      add(...xs) { xs.forEach((x) => this._set.add(x)); },
      remove(...xs) { xs.forEach((x) => this._set.delete(x)); },
      toggle(x, on) { if (on === undefined) { if (this._set.has(x)) this._set.delete(x); else this._set.add(x); } else if (on) this._set.add(x); else this._set.delete(x); },
      contains(x) { return this._set.has(x); }
    };
  }
  set innerHTML(v) { this._html = String(v); }
  get innerHTML() { return this._html; }
  set textContent(v) { this._text = String(v); }
  get textContent() { return this._text || ''; }
  querySelector() { return new FakeEl('div'); }
  querySelectorAll() { return []; }
  addEventListener() {}
  removeEventListener() {}
  appendChild(el) { el.parent = this; this.children.push(el); return el; }
  remove() {
    this.removed = true;
    if (this.parent && Array.isArray(this.parent.children)) {
      const i = this.parent.children.indexOf(this);
      if (i >= 0) this.parent.children.splice(i, 1);
    }
  }
  focus() {}
  scrollIntoView() {}
  getBoundingClientRect() { return { left: 20, top: 20, right: 180, bottom: 120, width: 160, height: 100 }; }
  setAttribute() {}
  getAttribute() { return null; }
  closest() { return null; }
  contains() { return true; }
}

const bySelector = new Map();
function elFor(sel) {
  if (!bySelector.has(sel)) bySelector.set(sel, new FakeEl(sel === '#gameCanvas' ? 'canvas' : 'div'));
  return bySelector.get(sel);
}
const body = new FakeEl('body');
global.window = { addEventListener() {}, removeEventListener() {}, devicePixelRatio: 1 };
global.document = {
  body,
  activeElement: null,
  querySelector(sel) { return elFor(sel); },
  querySelectorAll(sel) { return []; },
  addEventListener() {},
  removeEventListener() {},
  createElement(tag) { return new FakeEl(tag); }
};
global.requestAnimationFrame = (fn) => { fn(0); return 1; };
global.cancelAnimationFrame = () => {};
global.ResizeObserver = class { observe() {} disconnect() {} };
global.performance = global.performance || { now: () => 0 };
const store = {};
global.localStorage = {
  getItem: (k) => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = String(v); },
  removeItem: (k) => { delete store[k]; }
};
global.navigator = { clipboard: null };

require('../js/data.js');
require('../js/util.js');
window.SF.Render = {
  paintPortrait() {}, paintArenaPreview() {}, relicIconSVG() { return ''; },
  drawStage() { return { camX: 0, camY: 0, scale: 1, offsetY: 0 }; },
  drawZone() {}, drawProjectile() {}, drawFighter() {}, drawMinion() {}, drawOrbit() {}
};
require('../js/fighter-editor.js');
require('../js/battle-setup.js');
require('../js/tutorial.js');

const D = window.SF.DATA;
const SF = window.SF;
let checks = 0, fails = 0;
function check(name, cond, detail) { checks++; if (cond) console.log('  ok  ' + name); else { fails++; console.log('  FAIL ' + name, detail === undefined ? '' : detail); } }

const project = D.normalizeProject(D.sampleProject());
SF.App = {
  project,
  currentView: 'fighters',
  markDirty() {},
  updateChrome() {},
  go(view) { this.currentView = view; },
  saveNow() {},
  applyProject() {}
};

/* ------------------------------ fighter page ------------------------------ */
SF.Fighters.render();
const fightersHtml = elFor('#fightersRoot').innerHTML;
check('fighter page renders', fightersHtml.includes('fighters-page') && fightersHtml.includes('fighter-roster'));
check('vertical roster container', fightersHtml.includes('roster-panel-list'));
check('all 11 roster cards', (fightersHtml.match(/data-select-fighter=/g) || []).length === 11, (fightersHtml.match(/data-select-fighter=/g) || []).length);
check('sealed divider exists', fightersHtml.includes('roster-divider') && fightersHtml.includes('已封存'));
const firstSealedPos = fightersHtml.indexOf('roster-divider');
const lastOpenPos = fightersHtml.lastIndexOf('data-select-fighter="char_gospel"');
check('sealed group is after open roster', lastOpenPos > 0 && firstSealedPos > lastOpenPos, { lastOpenPos, firstSealedPos });
check('practice preview mount exists', fightersHtml.includes('practicePreviewMount') && fightersHtml.includes('data-preview-slot='));
check('effect summary exists', fightersHtml.includes('技能效果总览') && fightersHtml.includes('effect-line'));
check('effect text is objective', fightersHtml.includes('理论') && fightersHtml.includes('DPS'));

/* ------------------------------ battle page ------------------------------ */
SF.App.currentView = 'battle';
SF.BattleSetup.render();
const battleHtml = elFor('#battleSetupRoot').innerHTML;
check('battle page renders custom board', battleHtml.includes('custom-battle-page') && battleHtml.includes('slot-grid'));
check('battle page has effect codex button', battleHtml.includes('data-action="effect-codex"'));
check('battle page has six slots', (battleHtml.match(/class="battle-slot /g) || []).length === 6, (battleHtml.match(/class="battle-slot /g) || []).length);
const cfg = SF.BattleSetup.buildConfig();
check('default config has four filled seats', cfg.slots && cfg.slots.length === 4, cfg.slots && cfg.slots.length);
check('default config has one human seat', cfg.slots.filter((s) => s.human).length === 1);
check('default human is the Ronin', cfg.slots.find((s) => s.human).charId === 'char_ronin');
check('default awakened vector seat is AI', cfg.slots.some((s) => s.charId === 'char_vector' && s.awaken && s.ai));
check('default relic loadout is safe', cfg.slots.find((s) => s.charId === 'char_vector').relicIds.length === 3);

/* ------------------------------ fighter picker ------------------------------ */
SF.BattleSetup.openFighterPicker('s1');
const modalHtml = elFor('#modalRoot').innerHTML;
check('picker opens', modalHtml.includes('fighter-pick-list') && modalHtml.includes('data-pick-list'));
check('picker is vertical list', !modalHtml.includes('fighter-pick-grid'));
check('picker has all cards', (modalHtml.match(/data-choose-char=/g) || []).length === 11, (modalHtml.match(/data-choose-char=/g) || []).length);
check('picker has sealed section', modalHtml.includes('pick-group-head') && modalHtml.includes('已封存'));
check('picker has effect buttons', (modalHtml.match(/data-show-effects=/g) || []).length === 11, (modalHtml.match(/data-show-effects=/g) || []).length);
check('picker explains sealed at end', modalHtml.includes('已封存角色默认排在末尾'));
const sealedPos = modalHtml.indexOf('pick-group-head');
const gospelPos = modalHtml.indexOf('data-choose-char="char_gospel"');
check('picker sealed group after open cards', sealedPos > gospelPos && gospelPos > 0, { sealedPos, gospelPos });

/* ------------------------------ effect codex ------------------------------ */
SF.BattleSetup.openEffectCodex();
const codexHtml = elFor('#modalRoot').innerHTML;
check('codex opens', codexHtml.includes('技能效果表') && codexHtml.includes('codex-layout'));
check('codex lists every character', project.characters.every((c) => codexHtml.includes(c.name)));
check('codex lists every relic', project.relics.every((r) => codexHtml.includes(r.name)));
check('codex has objective effects', codexHtml.includes('客观效果') || codexHtml.includes('自动生成'));
check('codex mentions vector dimension', codexHtml.includes('矢量维数'));
check('codex mentions normal shots', codexHtml.includes('普攻弹道') || codexHtml.includes('实际弹道'));

/* ------------------------------ tutorial ------------------------------ */
SF.App.currentView = 'overview';
SF.Tutorial.start();
check('tutorial layer opens', body.children.some((el) => el.className && el.className.includes('tutorial-layer')));
const tutSnap = SF.Tutorial.snapshot();
check('tutorial first step copy', tutSnap.card.includes('欢迎来到无聊的格斗'));
check('tutorial progress dots', tutSnap.card.includes('tut-dots'));
SF.Tutorial.finish(false);
check('tutorial closes', !body.children.some((el) => el.className && el.className.includes('tutorial-layer')));
check('tutorial seen flag stored', store['boringfight.tutorial.v1'] === 'done', store);

/* ------------------------------ result ------------------------------ */
console.log(`\n${checks - fails}/${checks} OK`);
if (fails) process.exit(1);
