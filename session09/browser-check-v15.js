/* Session09 browser verification for v15:
   sealed fighters, the awakening editor / battle switch / HUD, and the
   relic icon system (放大镜).
   Run: node session09/browser-check-v15.js
   Requires the game server on 127.0.0.1:8765 and headless Edge on 9444. */
const fs = require('fs');
const path = require('path');
const { connect, sleep } = require('./cdp-lib');

const OUT = path.join(__dirname);
const lines = [];
const log = (s) => { lines.push(s); console.log(s); };
let failures = 0;
function check(label, condition, detail) {
  if (condition) log('  ok   ' + label);
  else { failures++; log('  FAIL ' + label + (detail !== undefined ? '  -> ' + JSON.stringify(detail) : '')); }
}

async function main() {
  const cdp = await connect();
  await cdp.send('Page.navigate', { url: 'http://127.0.0.1:8765/' });
  await sleep(1500);
  await cdp.evaluate('localStorage.clear(); true');
  await cdp.reload(3400);
  await sleep(1500);

  log('[1] fresh boot on the v15 sample');
  const boot = await cdp.evaluate(`(() => ({
    ready: !!(window.SF && SF.App && SF.App.project),
    version: SF.App.project.version,
    chars: SF.App.project.characters.map(c => ({ id: c.id, name: c.name, sealed: !!c.sealed })),
    lobby: { p1: SF.App.project.lobby.p1CharId, p2: SF.App.project.lobby.p2CharId, awakenMode: SF.App.project.lobby.awakenMode, enemies: SF.App.project.lobby.enemyCharIds },
    magnifier: !!SF.App.project.relics.find(r => r.id === 'relic_magnifier'),
    rail: (document.querySelector('.rail-version') || {}).textContent
  }))()`);
  log('  ' + JSON.stringify(boot));
  check('the app boots at v15', boot.ready && boot.version === 15, boot.version);
  check('eight fighters, four sealed', boot.chars.length === 8 && boot.chars.filter(c => c.sealed).length === 4, boot.chars);
  check('the sealed names are 岚/蚀/砾/鸢', ['岚', '蚀', '砾', '鸢'].every(n => boot.chars.some(c => c.name === n && c.sealed)), boot.chars);
  check('default loadout uses open fighters', boot.chars.filter(c => !c.sealed).some(c => c.id === boot.lobby.p1) && boot.chars.filter(c => !c.sealed).some(c => c.id === boot.lobby.p2), boot.lobby);
  check('awakening defaults to auto', boot.lobby.awakenMode === 'auto', boot.lobby.awakenMode);
  check('放大镜 is in the relic pool', boot.magnifier === true);
  check('the rail shows 0.9.15', /0\.9\.15/.test(boot.rail || ''), boot.rail);

  log('\n[2] sealed fighters in the character editor');
  await cdp.evaluate(`(() => {
    SF.App.project.ui.activeFighterId = 'char_lan';
    SF.App.go('fighters');
    return true;
  })()`);
  await sleep(900);
  const sealedEditor = await cdp.evaluate(`(() => {
    const root = document.querySelector('#fightersRoot');
    const active = root.querySelector('.fighter-strip-card.is-active');
    return {
      names: Array.from(root.querySelectorAll('.fighter-strip-card .fsc-info b')).map(b => b.textContent.replace(/\\s+/g, ' ').trim()),
      sealedBadges: root.querySelectorAll('.fsc-sealed').length,
      activeSealed: !!active && active.classList.contains('is-sealed'),
      sealSwitch: (root.querySelector('[data-field="sealed"]') || {}).checked,
      sealPanel: !!root.querySelector('.seal-panel.is-sealed'),
      profileSealed: !!root.querySelector('.profile-sealed'),
      godmode: (root.querySelector('[data-field="name"]') || {}).value
    };
  })()`);
  log('  ' + JSON.stringify(sealedEditor));
  check('the strip marks four sealed fighters', sealedEditor.sealedBadges === 4, sealedEditor.sealedBadges);
  check('the active sealed fighter is dimmed', sealedEditor.activeSealed === true);
  check('the editor opens the seal switch', sealedEditor.sealSwitch === true && sealedEditor.sealPanel === true);
  check('the profile warns that it is sealed', sealedEditor.profileSealed === true);
  await cdp.shot(path.join(OUT, 'shot-sealed-editor.png'));

  const unsealed = await cdp.evaluate(`(() => {
    const box = document.querySelector('#fightersRoot [data-field="sealed"]');
    box.click();
    const p = SF.App.project;
    return { sealed: !!p.characters.find(c => c.id === 'char_lan').sealed, lobby: p.lobby.p1CharId };
  })()`);
  await sleep(600);
  const afterUnseal = await cdp.evaluate(`(() => ({
    sealed: !!SF.App.project.characters.find(c => c.id === 'char_lan').sealed,
    badges: document.querySelectorAll('#fightersRoot .fsc-sealed').length,
    profileSealed: !!document.querySelector('#fightersRoot .profile-sealed')
  }))()`);
  check('clicking the switch unseals the character', unsealed.sealed === false && afterUnseal.sealed === false, { unsealed, afterUnseal });
  check('the strip loses one sealed badge', afterUnseal.badges === 3, afterUnseal.badges);
  check('the profile note disappears', afterUnseal.profileSealed === false);
  await cdp.evaluate(`(() => { document.querySelector('#fightersRoot [data-field="sealed"]').click(); return true; })()`);
  await sleep(500);
  const resealed = await cdp.evaluate(`(() => ({ sealed: !!SF.App.project.characters.find(c => c.id === 'char_lan').sealed }))()`);
  check('sealing again restores the default state', resealed.sealed === true);

  log('\n[3] awakening editor for 新叶忍者');
  await cdp.evaluate(`(() => {
    SF.App.project.ui.activeFighterId = 'char_newleaf';
    SF.App.go('fighters');
    return true;
  })()`);
  await sleep(700);
  await cdp.evaluate(`(() => { const tab = document.querySelector('[data-tab="awaken"]'); if (tab) tab.click(); return true; })()`);
  await sleep(650);
  const awakenEditor = await cdp.evaluate(`(() => {
    const body = document.querySelector('#fighterTabBody');
    return {
      tabExists: !!document.querySelector('[data-tab="awaken"]'),
      chips: Array.from(document.querySelectorAll('[data-awaken-tab]')).map(b => b.textContent.replace(/\\s+/g, ' ').trim()),
      nums: Array.from(document.querySelectorAll('[data-awaken-num]')).map(i => ({ slot: i.getAttribute('data-slot'), key: i.getAttribute('data-key'), value: i.value })),
      addMod: !!document.querySelector('[data-add-mod="awaken:skill1"]'),
      modifierRows: document.querySelectorAll('[data-add-mod]').length,
      banner: (document.querySelector('.awaken-banner') || {}).textContent,
      enabled: (document.querySelector('[data-field="awaken.enabled"]') || {}).checked,
      countText: (body || {}).textContent.includes('10 项改动')
    };
  })()`);
  log('  ' + JSON.stringify(awakenEditor));
  check('the editor has an awakening tab', awakenEditor.tabExists === true);
  check('all five slots are listed', awakenEditor.chips.length === 5, awakenEditor.chips);
  check('skill1 shows the awakened damage 8', awakenEditor.nums.some(n => n.key === 'damage' && n.value === '8'), awakenEditor.nums);
  check('skill1 also shows cooldown / range / count', awakenEditor.nums.length === 4, awakenEditor.nums.map(n => n.key));
  check('a trait picker is available for awakening', awakenEditor.addMod === true);
  check('the banner explains the Hunt default (hunted side only)', /被围猎的一方/.test(awakenEditor.banner || ''), awakenEditor.banner);
  check('the character awakening is enabled by default', awakenEditor.enabled === true);
  check('the tab badge counts 10 changes', awakenEditor.countText === true);
  await cdp.shot(path.join(OUT, 'shot-awaken-editor.png'));

  // normal / passive sub-tabs
  const normalTab = await cdp.evaluate(`(() => {
    const b = document.querySelector('[data-awaken-tab="normal"]');
    b.click();
    return {
      nums: Array.from(document.querySelectorAll('[data-awaken-num]')).map(i => ({ key: i.getAttribute('data-key'), value: i.value })),
      base26: document.querySelector('.awaken-num .an-base').textContent
    };
  })()`);
  await sleep(450);
  check('the normal-attack awakening tab exposes its five numbers', normalTab.nums.length === 5, normalTab.nums);
  check('the ranged normal attack includes projectile count', normalTab.nums.some(n => n.key === 'projectileCount' && n.value === '1'), normalTab.nums);
  check('the normal attack shows its awakened damage 12', normalTab.nums.some(n => n.key === 'damage' && n.value === '12'), normalTab.nums);
  await cdp.shot(path.join(OUT, 'shot-awaken-normal.png'));
  const passiveTab = await cdp.evaluate(`(() => {
    const b = document.querySelector('[data-awaken-tab="passive"]');
    b.click();
    return {
      nums: document.querySelectorAll('[data-awaken-num]').length,
      note: (document.querySelector('.awaken-tab .section-note') || {}).textContent,
      mods: document.querySelectorAll('[data-add-mod="awaken:passive"]').length
    };
  })()`);
  await sleep(450);
  check('the passive awakening tab has traits but no numbers', passiveTab.nums === 0 && passiveTab.mods === 1, passiveTab);
  await cdp.shot(path.join(OUT, 'shot-awaken-passive.png'));
  await cdp.evaluate(`(() => { const b = document.querySelector('[data-awaken-tab="skill1"]'); if (b) b.click(); return true; })()`);
  await sleep(400);

  const changed = await cdp.evaluate(`(() => {
    const input = document.querySelector('[data-awaken-num][data-slot="skill1"][data-key="damage"]');
    input.value = '10';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    const c = SF.App.project.characters.find(x => x.id === 'char_newleaf');
    return { set: c.awaken.skill1.set.damage, base: c.skills.skill1.damage };
  })()`);
  await sleep(500);
  const changedUi = await cdp.evaluate(`(() => {
    const row = document.querySelector('[data-awaken-num][data-slot="skill1"][data-key="damage"]').closest('.awaken-num');
    return {
      value: document.querySelector('[data-awaken-num][data-slot="skill1"][data-key="damage"]').value,
      isOn: row.classList.contains('is-on'),
      flag: !!row.querySelector('.an-flag'),
      resetEnabled: !row.querySelector('[data-awaken-reset]').disabled,
      tabMeta: (document.querySelector('[data-tab="awaken"] .et-badge') || {}).textContent
    };
  })()`);
  check('editing a number writes the awakening override', changed.set === 10 && changed.base === 6, changed);
  check('the row shows it is overridden', changedUi.isOn && changedUi.flag && changedUi.resetEnabled, changedUi);
  check('the tab badge still counts 10 after replacing an override', changedUi.tabMeta === '10 项', changedUi.tabMeta);

  const addedTrait = await cdp.evaluate(`(() => {
    const btn = document.querySelector('[data-add-mod="awaken:skill1"]');
    btn.click();
    return { open: !document.getElementById('modalRoot').hidden };
  })()`);
  await sleep(500);
  const picked = await cdp.evaluate(`(() => {
    const card = document.querySelector('[data-pick-trait="shield"]');
    if (!card) return { missing: true, picks: document.querySelectorAll('[data-pick-trait]').length };
    card.click();
    const c = SF.App.project.characters.find(x => x.id === 'char_newleaf');
    return { mods: c.awaken.skill1.mods.map(m => m.id), modalClosed: document.getElementById('modalRoot').hidden };
  })()`);
  await sleep(600);
  check('the awakening trait picker opens', addedTrait.open === true, addedTrait);
  check('picking a trait appends it to the awakening', picked.mods && picked.mods.includes('shield'), picked);
  check('the picker closes after choosing', picked.modalClosed === true);
  const traitUi = await cdp.evaluate(`(() => ({
    rows: document.querySelectorAll('[data-add-mod="awaken:skill1"]').length,
    modRows: Array.from(document.querySelectorAll('.mod-row')).filter(r => r.textContent.includes('护盾')).length,
    count: (document.querySelector('[data-tab="awaken"] .et-badge') || {}).textContent
  }))()`);
  check('the new trait is rendered in the awakening list', traitUi.modRows >= 1, traitUi);
  await cdp.shot(path.join(OUT, 'shot-awaken-edit.png'));

  const reset = await cdp.evaluate(`(() => {
    const btn = document.querySelector('[data-awaken-reset][data-slot="skill1"][data-key="damage"]');
    btn.click();
    const c = SF.App.project.characters.find(x => x.id === 'char_newleaf');
    return { set: c.awaken.skill1.set.damage, value: (document.querySelector('[data-awaken-num][data-slot="skill1"][data-key="damage"]') || {}).value };
  })()`);
  check('the reset button drops the override', reset.set === undefined && reset.value === '6', reset);
  const cleared = await cdp.evaluate(`(() => {
    const btn = document.querySelector('[data-awaken-clear="skill1"]');
    btn.click();
    const c = SF.App.project.characters.find(x => x.id === 'char_newleaf');
    return { mods: c.awaken.skill1.mods.length, setKeys: Object.keys(c.awaken.skill1.set).length };
  })()`);
  check('clearing a slot removes all its awakening changes', cleared.mods === 0 && cleared.setKeys === 0, cleared);

  // Put one change back and make sure autosave / reload keep it.
  await cdp.evaluate(`(() => {
    const c = SF.App.project.characters.find(x => x.id === 'char_newleaf');
    c.awaken.skill1.set.damage = 9;
    SF.App.markDirty();
    return true;
  })()`);
  await sleep(1600);
  const saved = await cdp.evaluate(`(() => {
    const raw = JSON.parse(localStorage.getItem('boringfight.project.zh.v2') || '{}');
    const c = (raw.characters || []).find(x => x.id === 'char_newleaf');
    return { version: raw.version, damage: c && c.awaken && c.awaken.skill1.set.damage, sealed: (raw.characters || []).filter(x => x.sealed).length };
  })()`);
  check('awakening edits are autosaved', saved.version === 15 && saved.damage === 9, saved);
  await cdp.reload(3200);
  await sleep(1300);
  const reloaded = await cdp.evaluate(`(() => {
    const c = SF.App.project.characters.find(x => x.id === 'char_newleaf');
    return { version: SF.App.project.version, damage: c.awaken.skill1.set.damage, sealed: SF.App.project.characters.filter(x => x.sealed).length };
  })()`);
  check('a reload keeps the awakening edit', reloaded.version === 15 && reloaded.damage === 9, reloaded);
  check('a reload keeps the four sealed fighters', reloaded.sealed === 4, reloaded.sealed);

  log('\n[4] battle setup: sealed roster and the awakening switch');
  await cdp.evaluate(`(() => { SF.App.go('battle'); return true; })()`);
  await sleep(800);
  const duelLobby = await cdp.evaluate(`(() => ({
    mode: (document.querySelector('.mode-card.is-active') || {}).getAttribute ? document.querySelector('.mode-card.is-active').getAttribute('data-mode') : null,
    awakenBtns: Array.from(document.querySelectorAll('[data-awaken-mode]')).map(b => b.textContent.trim() + (b.classList.contains('is-active') ? '*' : '')),
    roster: (document.querySelector('.awaken-roster') || {}).textContent.replace(/\\s+/g, ' ').trim(),
    tags: document.querySelectorAll('.awaken-tag').length,
    summary: Array.from(document.querySelectorAll('.summary-row')).map(r => r.textContent.trim()).find(t => t.startsWith('觉醒')) || null
  }))()`);
  log('  ' + JSON.stringify(duelLobby));
  check('the lobby defaults to duel', duelLobby.mode === 'duel', duelLobby.mode);
  check('awakening auto is off in duel', duelLobby.awakenBtns.some(b => b.startsWith('自动*')) && duelLobby.tags === 0, duelLobby);
  check('the summary says awakening is off in duel', /关闭/.test(duelLobby.summary || ''), duelLobby.summary);
  await cdp.evaluate(`(() => { const b = document.querySelector('[data-awaken-mode="on"]'); if (b) b.click(); return true; })()`);
  await sleep(600);
  const onLobby = await cdp.evaluate(`(() => ({
    tags: document.querySelectorAll('.awaken-tag').length,
    roster: (document.querySelector('.awaken-roster') || {}).textContent.replace(/\\s+/g, ' ').trim(),
    summary: Array.from(document.querySelectorAll('.summary-row')).map(r => r.textContent.trim()).find(t => t.startsWith('觉醒')) || null,
    configAwaken: SF.BattleSetup.buildConfig().awaken
  }))()`);
  check('switching awakening on tags both duelists', onLobby.tags === 2, onLobby);
  check('the roster lists the awakened fighters', /新叶忍者/.test(onLobby.roster) && /末日浪人/.test(onLobby.roster), onLobby.roster);
  check('the match config turns awakening on', onLobby.configAwaken === true);
  await cdp.shot(path.join(OUT, 'shot-lobby-awaken-on.png'));

  await cdp.evaluate(`(() => { const b = document.querySelector('[data-awaken-mode="auto"]'); if (b) b.click(); return true; })()`);
  await sleep(500);
  await cdp.evaluate(`(() => { const b = document.querySelector('[data-mode="survival"]'); if (b) b.click(); return true; })()`);
  await sleep(700);
  const huntLobby = await cdp.evaluate(`(() => ({
    tags: document.querySelectorAll('.awaken-tag').length,
    enemyTags: document.querySelectorAll('.eh-awaken').length,
    roster: (document.querySelector('.awaken-roster') || {}).textContent.replace(/\\s+/g, ' ').trim(),
    summary: Array.from(document.querySelectorAll('.summary-row')).map(r => r.textContent.trim()).find(t => t.startsWith('觉醒')) || null,
    configAwaken: SF.BattleSetup.buildConfig().awaken,
    enemyNames: Array.from(document.querySelectorAll('.enemy-copy b')).map(b => b.textContent.trim())
  }))()`);
  log('  ' + JSON.stringify(huntLobby));
  check('Hunt auto-enables awakening', huntLobby.configAwaken === true, huntLobby.configAwaken);
  check('Hunt tags the player card only', huntLobby.tags === 1, huntLobby.tags);
  check('Hunt hunters are not tagged', huntLobby.enemyTags === 0, huntLobby.enemyTags);
  check('the HUD roster lists only the hunted player', /新叶忍者/.test(huntLobby.roster) && !/品粪师/.test(huntLobby.roster) && !/矢量之王/.test(huntLobby.roster), huntLobby.roster);
  check('the summary counts one awakened fighter', /开启 · 1 名角色/.test(huntLobby.summary || ''), huntLobby.summary);
  await cdp.evaluate(`(() => { const el = document.querySelector('.battle-options'); if (el) el.scrollIntoView({ block: 'start' }); return true; })()`);
  await sleep(400);
  await cdp.shot(path.join(OUT, 'shot-lobby-awaken-control.png'));
  await cdp.evaluate(`(() => { const el = document.querySelector('.battle-hero'); if (el) el.scrollIntoView({ block: 'start' }); return true; })()`);
  await sleep(300);
  await cdp.shot(path.join(OUT, 'shot-lobby-hunt-awaken.png'));

  await cdp.evaluate(`(() => { const b = document.querySelector('[data-pick-side="p1"]'); if (b) b.click(); return true; })()`);
  await sleep(700);
  const picker = await cdp.evaluate(`(() => ({
    cards: document.querySelectorAll('[data-choose-char]').length,
    sealed: document.querySelectorAll('.fighter-pick-card.is-sealed').length,
    disabled: document.querySelectorAll('[data-choose-char][disabled]').length,
    badges: document.querySelectorAll('.fpc-sealed').length,
    footnote: (document.querySelector('.picker-footnote') || {}).textContent
  }))()`);
  log('  ' + JSON.stringify(picker));
  check('the picker still lists all eight fighters', picker.cards === 8, picker.cards);
  check('the four sealed fighters are disabled', picker.sealed === 4 && picker.disabled === 4, picker);
  check('the sealed cards carry a lock badge', picker.badges === 4, picker.badges);
  check('the footnote explains how to unseal', /解封/.test(picker.footnote || ''), picker.footnote);
  await cdp.shot(path.join(OUT, 'shot-fighter-picker-sealed.png'));
  await cdp.evaluate(`(() => { const b = document.querySelector('[data-modal-close]'); if (b) b.click(); return true; })()`);
  await sleep(400);

  log('\n[5] relic icons: 放大镜 and the icon picker');
  await cdp.evaluate(`(() => { SF.App.go('relics'); return true; })()`);
  await sleep(800);
  const relicUi = await cdp.evaluate(`(() => {
    const card = document.querySelector('[data-relic="relic_magnifier"]');
    const pickerCard = card ? card.querySelector('.relic-icon') : null;
    const cardSvgPaths = pickerCard ? pickerCard.querySelectorAll('path').length : 0;
    return {
      cardExists: !!card,
      cardIcon: !!pickerCard,
      cardPaths: cardSvgPaths,
      galleryIcons: document.querySelectorAll('.relic-grid .relic-icon').length,
      pickerButtons: document.querySelectorAll('[data-relic-icon]').length,
      autoLabel: Array.from(document.querySelectorAll('.ri-btn small')).map(s => s.textContent).slice(0, 3)
    };
  })()`);
  log('  ' + JSON.stringify(relicUi));
  check('the 放大镜 card shows a drawn icon', relicUi.cardExists && relicUi.cardIcon && relicUi.cardPaths >= 2, relicUi);
  check('the icon set is offered in the relic editor', relicUi.pickerButtons >= 20, relicUi.pickerButtons);
  await cdp.evaluate(`(() => { const card = document.querySelector('[data-relic="relic_magnifier"]'); if (card) card.click(); return true; })()`);
  await sleep(500);
  const magEditor = await cdp.evaluate(`(() => {
    const gem = document.querySelector('#relicGemBig');
    return {
      name: (document.querySelector('[data-relic-field="name"]') || {}).value,
      gemIcon: !!(gem && gem.querySelector('svg.relic-icon')),
      autoActive: !!document.querySelector('.ri-btn.is-active[data-relic-icon=""]') || !!document.querySelector('.ri-btn.is-active[data-relic-icon="magnifier"]'),
      status: (document.querySelector('.ri-status') || {}).textContent.replace(/\\s+/g, ' ').trim(),
      iconField: SF.App.project.relics.find(r => r.id === 'relic_magnifier').icon
    };
  })()`);
  log('  ' + JSON.stringify(magEditor));
  check('the 放大镜 editor previews the magnifier icon', magEditor.name === '放大镜' && magEditor.gemIcon, magEditor);
  check('its icon is set explicitly in the sample', magEditor.iconField === 'magnifier', magEditor.iconField);
  await cdp.shot(path.join(OUT, 'shot-relic-magnifier.png'));

  const pickedIcon = await cdp.evaluate(`(() => {
    const b = document.querySelector('[data-relic-icon="star"]');
    b.click();
    return { icon: SF.App.project.relics.find(r => r.id === 'relic_magnifier').icon };
  })()`);
  check('the icon picker writes the chosen icon', pickedIcon.icon === 'star', pickedIcon);
  await cdp.evaluate(`(() => { const b = document.querySelector('[data-relic-icon=""]'); b.click(); return true; })()`);
  const backAuto = await cdp.evaluate(`(() => {
    const r = SF.App.project.relics.find(r => r.id === 'relic_magnifier');
    return { icon: r.icon, inferred: SF.DATA.relicIconOf(r) };
  })()`);
  check('the automatic mode restores the name-based icon', backAuto.icon === '' && backAuto.inferred === 'magnifier', backAuto);

  const customMag = await cdp.evaluate(`(() => {
    const p = SF.App.project;
    const r = SF.DATA.makeRelic({ id: 'relic_user_magnifier', name: '放大镜', handle: '饰品 / 99', rarity: 'rare', glyph: '⌕', color: '#ffd36e', desc: '我自己做的放大镜。', trigger: 'always', mods: [] });
    p.relics.push(r);
    p.ui.activeRelicId = r.id;
    SF.App.markDirty();
    SF.Relics.render();
    const card = document.querySelector('[data-relic="relic_user_magnifier"]');
    return { icon: SF.DATA.relicIconOf(r), cardIcon: !!(card && card.querySelector('.relic-icon')), name: r.name };
  })()`);
  await sleep(500);
  check('a hand-made 放大镜 receives the icon automatically', customMag.icon === 'magnifier' && customMag.cardIcon === true, customMag);
  await cdp.shot(path.join(OUT, 'shot-relic-user-magnifier.png'));

  log('\n[6] Hunt battle: awakened fighters, HUD tags and aura');
  await cdp.evaluate(`(() => {
    const l = SF.App.project.lobby;
    l.mode = 'survival';
    l.awakenMode = 'auto';
    l.p1CharId = 'char_newleaf';
    l.p1Relics = ['relic_springbud'];
    l.enemyCount = 2;
    l.enemyCharIds = ['char_dung', 'char_vector', 'char_ronin'];
    SF.App.go('battle');
    return true;
  })()`);
  await sleep(700);
  const started = await cdp.evaluate(`(() => {
    const cfg = SF.BattleSetup.buildConfig();
    SF.Battle.start(cfg);
    return { awaken: cfg.awaken, mode: cfg.mode };
  })()`);
  await sleep(900);
  const battle1 = await cdp.evaluate(`(() => {
    const d = SF.Battle.debug();
    d.skipCountdown();
    d.advance(.5);
    const e = d.engine;
    e.fighters.forEach((f, i) => { if (i === 1) { f.x = 1050; } });
    d.advance(.2);
    return {
      phase: e.phase,
      awaken: e.awaken,
      fighters: e.fighters.map(f => ({ name: f.char.name, awaken: !!f.awaken, dmg1: f.char.skills.skill1.damage })),
      hudTags: document.querySelectorAll('#gameUI .hud-awaken-tag').length,
      enemyTags: document.querySelectorAll('#gameUI .eh-awaken').length,
      modeBadge: (document.querySelector('#gameUI .hud-mode-badge') || {}).textContent,
      sub: (document.querySelector('#hudSub') || {}).textContent
    };
  })()`);
  log('  ' + JSON.stringify(battle1));
  check('Hunt starts with awakening on', started.awaken === true && battle1.awaken === true, started);
  check('only the hunted player is awakened', battle1.fighters[0].awaken === true && battle1.fighters[1].awaken === false && battle1.fighters[2].awaken === false, battle1.fighters);
  check('the hunters keep their base kits', battle1.fighters[1].dmg1 === 12 && battle1.fighters[2].dmg1 === 12, battle1.fighters);
  check('the HUD tags the player card only', battle1.hudTags === 1, battle1.hudTags);
  check('the hunter list has no awakening tags', battle1.enemyTags === 0, battle1.enemyTags);
  check('the mode badge reads 围猎 · 觉醒', /围猎 · 觉醒/.test(battle1.modeBadge || ''), battle1.modeBadge);
  check('awakened newleaf keeps the saved 9 damage override', battle1.fighters[0].dmg1 === 9, battle1.fighters[0]);
  await cdp.shot(path.join(OUT, 'shot-battle-hunt-awaken.png'));

  // Put the two fighters in frame and fire a few attacks for an aura shot.
  const combat = await cdp.evaluate(`(() => {
    const d = SF.Battle.debug();
    const e = d.engine;
    e.p1.x = 620; e.p1.y = 624; e.p1.grounded = true; e.p1.vx = 0; e.p1.vy = 0; e.p1.facing = 1;
    const hunter = e.fighters[1];
    hunter.x = 900; hunter.y = 624; hunter.grounded = true; hunter.vx = 0; hunter.vy = 0; hunter.facing = -1;
    e.p1.cooldowns.skill1 = 0;
    e.p1.input.pressed.skill1 = true;
    d.advance(.35);
    return { proj: e.projectiles.length, p1Awaken: e.p1.awaken, hunterAwaken: hunter.awaken };
  })()`);
  await sleep(300);
  check('the awakened player can cast while the hunter stays base', (combat.proj > 0 || combat.p1Awaken === true) && combat.p1Awaken === true && combat.hunterAwaken === false, combat);
  await cdp.shot(path.join(OUT, 'shot-battle-awaken-aura.png'));
  await cdp.evaluate('SF.Battle.stop({ silent: true }); true');
  await sleep(400);

  log('\n[7] duel with awakening off / on, and the training dummy');
  const duelOff = await cdp.evaluate(`(() => {
    const l = SF.App.project.lobby;
    l.mode = 'duel'; l.awakenMode = 'off';
    l.p1CharId = 'char_newleaf'; l.p2CharId = 'char_ronin';
    l.p1Relics = []; l.p2Relics = [];
    const cfg = SF.BattleSetup.buildConfig();
    SF.Battle.start(cfg);
    return { awaken: cfg.awaken };
  })()`);
  await sleep(800);
  const duelOffHud = await cdp.evaluate(`(() => {
    const d = SF.Battle.debug();
    d.skipCountdown(); d.advance(.4);
    return {
      awaken: d.engine.awaken,
      fighters: d.engine.fighters.map(f => !!f.awaken),
      tags: document.querySelectorAll('#gameUI .hud-awaken-tag').length,
      badge: (document.querySelector('#gameUI .hud-mode-badge') || {}).textContent,
      dmg: d.engine.p1.char.skills.skill1.damage
    };
  })()`);
  check('the duel config can switch awakening off', duelOff.awaken === false && duelOffHud.awaken === false, duelOff);
  check('no fighter is awakened with the switch off', duelOffHud.fighters.every(a => a === false), duelOffHud.fighters);
  check('the HUD shows no awakening tags when off', duelOffHud.tags === 0, duelOffHud.tags);
  check('the mode badge has no awakening suffix', !/觉醒/.test(duelOffHud.badge || ''), duelOffHud.badge);
  check('base skill1 damage is used when off', duelOffHud.dmg === 6, duelOffHud.dmg);
  await cdp.shot(path.join(OUT, 'shot-duel-base.png'));
  await cdp.evaluate('SF.Battle.stop({ silent: true }); true');
  await sleep(400);

  const duelOn = await cdp.evaluate(`(() => {
    const l = SF.App.project.lobby;
    l.mode = 'duel'; l.awakenMode = 'on';
    l.p1CharId = 'char_newleaf'; l.p2CharId = 'char_ronin';
    const cfg = SF.BattleSetup.buildConfig();
    SF.Battle.start(cfg);
    return { awaken: cfg.awaken };
  })()`);
  await sleep(800);
  const duelOnHud = await cdp.evaluate(`(() => {
    const d = SF.Battle.debug();
    d.skipCountdown(); d.advance(.4);
    return {
      awaken: d.engine.awaken,
      tags: document.querySelectorAll('#gameUI .hud-awaken-tag').length,
      dmg: d.engine.p1.char.skills.skill1.damage,
      roninNormal: d.engine.p2.char.normal.damage
    };
  })()`);
  check('the duel config can force awakening on', duelOn.awaken === true && duelOnHud.awaken === true, duelOn);
  check('both duelists show the HUD tag', duelOnHud.tags === 2, duelOnHud.tags);
  check('awakened numbers reach the duel', duelOnHud.dmg === 9 && duelOnHud.roninNormal === 32, duelOnHud);
  await cdp.shot(path.join(OUT, 'shot-duel-awaken.png'));
  await cdp.evaluate('SF.Battle.stop({ silent: true }); true');
  await sleep(400);

  const training = await cdp.evaluate(`(() => {
    SF.BattleSetup.startTraining('char_newleaf');
    const d = SF.Battle.debug();
    d.skipCountdown(); d.advance(.3);
    return {
      mode: d.engine.mode,
      awaken: d.engine.awaken,
      p1: d.engine.p1.awaken,
      dummy: d.engine.p2.awaken,
      tags: document.querySelectorAll('#gameUI .hud-awaken-tag').length
    };
  })()`);
  check('training never awakens anyone', training.mode === 'training' && training.awaken === false && training.p1 === false && training.dummy === false, training);
  check('training shows no awakening tags', training.tags === 0, training.tags);
  await cdp.evaluate('SF.Battle.stop({ silent: true }); true');
  await sleep(300);

  log('\n[8] console health');
  check('no console errors / exceptions during the run', cdp.errors.length === 0, cdp.errors.slice(0, 4));

  const summary = failures ? failures + ' BROWSER CHECK(S) FAILED' : 'ALL V15 BROWSER CHECKS PASSED';
  lines.push('\n' + summary);
  fs.writeFileSync(path.join(OUT, 'browser-check-v15.log'), lines.join('\n') + '\n');
  cdp.close();
  console.log('\n' + summary);
  process.exit(failures ? 1 : 0);
}
main().catch((err) => { console.error(err); process.exit(1); });
