/* Drives the running headless Edge through CDP, takes the current screenshots and
   reports console errors. Edge must be started separately with
   --remote-debugging-port=9222. Run: node session03/browser-check.js */
const fs = require('fs');
const path = require('path');

const OUT = path.resolve(__dirname);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const listRes = await fetch('http://127.0.0.1:9222/json/list');
  const pages = await listRes.json();
  const page = pages.find((p) => p.type === 'page' && p.url.includes('index.html'))
    || pages.find((p) => p.type === 'page' && !p.url.startsWith('edge://'));
  if (!page) throw new Error('no page target');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let seq = 0;
  const pending = new Map();
  const errors = [];
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id) {
      const p = pending.get(msg.id);
      if (p) {
        pending.delete(msg.id);
        if (msg.error) p.reject(new Error(msg.error.message));
        else p.resolve(msg.result);
      }
      return;
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      const d = msg.params.exceptionDetails;
      errors.push((d.exception && (d.exception.description || d.exception.value)) || d.text || 'exception');
    }
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      errors.push(msg.params.args.map((a) => a.value || a.description || '').join(' '));
    }
  };
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = () => reject(new Error('ws error'));
  });
  const send = (method, params) => new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params: params || {} }));
  });
  const evaluate = async (expression, awaitPromise) => {
    const r = await send('Runtime.evaluate', {
      expression, returnByValue: true, awaitPromise: !!awaitPromise, userGesture: true
    });
    if (r.exceptionDetails) {
      throw new Error((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text);
    }
    return r.result ? r.result.value : undefined;
  };
  const shot = async (name) => {
    const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    const file = path.join(OUT, name);
    fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
    console.log('screenshot', file);
  };

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.__shotErrs = [];
      window.addEventListener('error', (e) => window.__shotErrs.push(String(e.message)));
      window.addEventListener('unhandledrejection', (e) => window.__shotErrs.push('rejection: ' + String(e.reason)));
      (function(){ const ce = console.error; console.error = function(){ try { window.__shotErrs.push(Array.from(arguments).map(String).join(' ')); } catch(_){} return ce.apply(console, arguments); }; })();`
  });
  await evaluate('localStorage.clear(); true');
  await send('Page.reload', { ignoreCache: true });
  // Page.reload resolves before the navigation commits. Wait out the old
  // document first, then poll the new one.
  await sleep(1600);
  let boot = false;
  for (let i = 0; i < 25; i++) {
    await sleep(250);
    try {
      boot = await evaluate('!!(window.SF && window.SF.DATA && window.SF.App && window.SF.App.booted && document.readyState === "complete")', true);
    } catch (_) { boot = false; }
    if (boot) break;
  }
  console.log('app booted:', boot);
  if (!boot) throw new Error('app did not boot');

  const meta = await evaluate(`(() => {
    const p = window.SF.App.project;
    const r = p.characters.find(c => c.id === 'char_ronin');
    return { version: window.SF.DATA.VERSION, chars: p.characters.length, relics: p.relics.length,
      ronin: !!r, form: r && r.form, relic: p.relics.some(x => x.id === 'relic_octopus') };
  })()`, true);
  console.log('project:', JSON.stringify(meta));

  // Character editor portrait for the new fighter.
  await evaluate(`document.querySelector('[data-view="fighters"]').click(); true`, true);
  await sleep(300);
  await evaluate(`window.SF.App.project.ui.activeFighterId = 'char_ronin'; window.SF.Fighters.render(); true`, true);
  await sleep(450);
  await shot('01-ronin-editor.png');

  // Start a controlled duel with the Ronin in control. The battle loop is
  // paused and advanced manually so every screenshot is deterministic.
  await evaluate(`(() => {
    const p = window.SF.App.project;
    p.lobby.p1CharId = 'char_ronin';
    p.lobby.p2CharId = 'char_lan';
    p.lobby.p1Relics = ['relic_octopus'];
    p.lobby.p2Relics = [];
    p.lobby.mode = 'duel';
    p.lobby.arenaId = 'arena_plain';
    p.lobby.difficulty = 'normal';
    p.lobby.minionLevel = 'none';
    const config = {
      mode: 'duel', arenaId: 'arena_plain', duration: 600, difficulty: 'normal', minionLevel: 'none',
      project: p,
      p1: { charId: 'char_ronin', relicIds: ['relic_octopus'], human: true, label: '玩家 1' },
      p2: { charId: 'char_lan', relicIds: [], human: false, ai: false, label: '对手' }
    };
    window.SF.Battle.start(config);
    const d = window.SF.Battle.debug();
    d.skipCountdown();
    d.setPaused(true);
    d.advance(.08);
    const e = d.engine;
    e.p1.x = 560; e.p1.y = 624; e.p1.grounded = true; e.p1.facing = 1; e.p1.invulnUntil = 0;
    e.p2.x = 830; e.p2.y = 624; e.p2.grounded = true; e.p2.invulnUntil = 0; e.p2.ai = false;
    e.p2.hp = 9999; e.p2.maxHp = 9999;
    if (d.state.hud.countdown) d.state.hud.countdown.hidden = true;
    if (d.state.hud.announce) d.state.hud.announce.classList.remove('play');
    const toast = document.getElementById('toastRoot');
    if (toast) toast.innerHTML = '';
    window.__v10reset = () => {
      const st = d.state;
      st.slashes.length = 0; st.particles.length = 0; st.texts.length = 0;
      st.rings.length = 0; st.lines.length = 0;
      e.projectiles = [];
      e.zones = [];
      e.p1.afterimages = [];
      e.p2.afterimages = [];
    };
    d.redraw();
    return true;
  })()`, true);
  await sleep(60);

  const before = await evaluate(`(() => { const d = window.SF.Battle.debug(), S = d.state; return {flash:S.flash, flashColor:S.flashColor, paused:S.paused, time:d.engine.time, phase:d.engine.phase}; })()`, true);
  console.log('before normal:', JSON.stringify(before));
  await shot('00-ronin-idle.png');

  // Normal slash.
  await evaluate(`(() => {
    const d = window.SF.Battle.debug(), e = d.engine;
    window.__v10reset();
    e.p1.facing = 1; e.p1.cooldowns.normal = 0; e.tryNormal(e.p1);
    d.advance(.1);
    return {flash:d.state.flash, slashes:d.state.slashes.length, time:e.time};
  })()`, true).then((v) => console.log('after normal:', JSON.stringify(v)));
  await sleep(60);
  await shot('02-ronin-normal.png');

  // Skill 1 wave.
  await evaluate(`(() => {
    const d = window.SF.Battle.debug(), e = d.engine;
    window.__v10reset();
    e.p1.x = 420; e.p1.y = 624; e.p1.facing = 1;
    e.p2.x = 1500; e.p2.y = 624; e.p2.hp = 9999;
    e.p1.cooldowns.skill1 = 0;
    e.tryCast(e.p1, 'skill1');
    d.advance(.9);
    return {flash:d.state.flash, projectiles:e.projectiles.length, time:e.time};
  })()`, true).then((v) => console.log('after wave:', JSON.stringify(v)));
  await sleep(60);
  await shot('03-ronin-wave.png');

  // Skill 2 flurry.
  await evaluate(`(() => {
    const d = window.SF.Battle.debug(), e = d.engine;
    window.__v10reset();
    e.p1.x = 540; e.p1.y = 624; e.p1.facing = 1;
    e.p2.x = 700; e.p2.y = 624; e.p2.hp = 9999;
    e.p1.cooldowns.skill2 = 0;
    e.p1.invulnUntil = 0;
    e.tryCast(e.p1, 'skill2');
    d.advance(.3);
    return {flash:d.state.flash, swings:d.state.slashes.length, time:e.time};
  })()`, true).then((v) => console.log('after flurry:', JSON.stringify(v)));
  await sleep(60);
  await shot('04-ronin-flurry.png');

  // Ultimate + mirrored ghost.
  await evaluate(`(() => {
    const d = window.SF.Battle.debug(), e = d.engine;
    window.__v10reset();
    e.p1.roninFlurry = null;
    e.p1.x = 520; e.p1.y = 624; e.p1.facing = 1;
    e.p1.hp = e.p1.maxHp; e.p1.invulnUntil = 0;
    e.p2.x = 1100; e.p2.y = 624; e.p2.hp = 9999; e.p2.maxHp = 9999;
    e.p1.cooldowns.ultimate = 0;
    e.tryCast(e.p1, 'ultimate');
    d.advance(.7);
    return {
      flash: d.state.flash, time: e.time,
      roninUlt: e.p1.roninUlt, phantom: e.p1.phantom,
      slashes: e.events.filter(x => x.type === 'roninBlinkSlash').length
    };
  })()`, true).then((v) => console.log('after ult:', JSON.stringify(v)));
  await sleep(60);
  await shot('05-ronin-ultimate.png');

  // Independent blink HUD: stagger the three directions so the three cells
  // show different remaining times.
  const cdSnap = await evaluate(`(() => {
    const d = window.SF.Battle.debug(), e = d.engine;
    window.__v10reset();
    e.p1.roninUlt = null; e.p1.phantom = null;
    e.p1.dashCds.left = e.p1.dashCds.right = e.p1.dashCds.down = 0;
    e.p1.invulnUntil = 0; e.p2.invulnUntil = 0;
    e.p1.x = 700; e.p1.y = 624; e.p1.grounded = true;
    e.tryDash(e.p1, -1);
    d.advance(.5);
    e.tryDash(e.p1, 1);
    d.advance(.3);
    e.p1.y = 300; e.p1.grounded = false;
    e.tryDashDown(e.p1);
    e.p1.x = 650; e.p1.y = 624; e.p1.grounded = true; e.p1.vy = 0; e.p1.vx = 0;
    e.p2.x = 900; e.p2.y = 624; e.p2.grounded = true; e.p2.vy = 0; e.p2.vx = 0;
    e.p1.afterimages = [];
    e.p2.afterimages = [];
    if (d.state.hud.announce) d.state.hud.announce.classList.remove('play');
    d.advance(.05);
    return { cds: e.p1.dashCds, labels: Array.from(document.querySelectorAll('[data-dash-fighter]')).map(x => x.getAttribute('data-dash-side') + ':' + x.textContent) };
  })()`, true);
  console.log('dash state:', JSON.stringify(cdSnap));
  await sleep(60);
  await shot('06-ronin-hud.png');

  // Real storage migration: write a v9 project with edited values, reload the
  // page, and let the app's own loader migrate it.
  await evaluate(`(() => {
    const D = window.SF.DATA;
    const p = JSON.parse(JSON.stringify(D.sampleProject()));
    p.version = 9;
    p.characters = p.characters.filter(c => c.id !== 'char_ronin');
    p.relics = p.relics.filter(r => r.id !== 'relic_octopus');
    const lan = p.characters.find(c => c.id === 'char_lan');
    lan.skills.skill1.damage = 21;
    lan.skills.skill1.projectileSpeed = 733;
    lan.skills.skill1.projectileBreaks = true;
    lan.skills.skill1.projectileBreakable = false;
    const dung = p.characters.find(c => c.id === 'char_dung');
    dung.skills.skill2.projectileSpeed = 2500;
    localStorage.setItem(D.STORAGE_KEY, JSON.stringify(p));
    return true;
  })()`, true);
  await send('Page.reload', { ignoreCache: true });
  await sleep(1800);
  let migrated = null;
  for (let i = 0; i < 20; i++) {
    try {
      migrated = await evaluate(`(() => {
        const p = window.SF && window.SF.App && window.SF.App.project;
        if (!p) return null;
        const lan = p.characters.find(c => c.id === 'char_lan');
        const dung = p.characters.find(c => c.id === 'char_dung');
        return {
          version: p.version,
          ronin: p.characters.filter(c => c.id === 'char_ronin').length,
          relic: p.relics.filter(r => r.id === 'relic_octopus').length,
          lanDamage: lan && lan.skills.skill1.damage,
          lanSpeed: lan && lan.skills.skill1.projectileSpeed,
          lanBreaks: lan && lan.skills.skill1.projectileBreaks,
          lanBreakable: lan && lan.skills.skill1.projectileBreakable,
          dungSpeed: dung && dung.skills.skill2.projectileSpeed
        };
      })()`, true);
    } catch (_) { migrated = null; }
    if (migrated && migrated.version >= 10 && migrated.ronin === 1) break;
    await sleep(250);
  }
  console.log('storage migration:', JSON.stringify(migrated));

  const errs = await evaluate('window.__shotErrs || []', true);
  console.log('page errors:', JSON.stringify(errs));
  console.log('runtime errors:', JSON.stringify(errors));
  ws.close();
  setTimeout(() => process.exit(0), 50);
}

main().catch((e) => { console.error('FAILED', e); process.exit(1); });
