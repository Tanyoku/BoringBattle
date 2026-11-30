/* Session10 online guest smoke test: host on one target, challenger on a
   second target, then check that the challenger also gets the countdown
   entry splashes. Run: node session10/online-entry-check.js */
const path = require('path');
const { connect, sleep } = require('./cdp-lib');

async function targets() {
  const list = await (await fetch('http://127.0.0.1:9444/json/list')).json();
  return list.filter((p) => p.type === 'page' && p.url.startsWith('http://127.0.0.1:8765'));
}
async function waitFor(cdp, expr, timeout) {
  const end = Date.now() + (timeout || 15000);
  while (Date.now() < end) {
    const v = await cdp.evaluate(expr);
    if (v) return v;
    await sleep(300);
  }
  return null;
}

(async () => {
  let list = await targets();
  if (list.length < 2) {
    await fetch('http://127.0.0.1:9444/json/new?http://127.0.0.1:8765/', { method: 'PUT' });
    await sleep(1500);
    list = await targets();
  }
  if (list.length < 2) throw new Error('need two game targets, got ' + list.length);
  const host = await connect({ wsUrl: list[0].webSocketDebuggerUrl });
  const guest = await connect({ wsUrl: list[1].webSocketDebuggerUrl });
  console.log('targets', list.length);

  await host.send('Page.navigate', { url: 'http://127.0.0.1:8765/' });
  await sleep(1400);
  await host.evaluate('localStorage.clear(); true');
  await host.reload(3000);
  await sleep(1200);
  await guest.send('Page.navigate', { url: 'http://127.0.0.1:8765/' });
  await sleep(2600);

  await host.evaluate(`(() => { SF.App.go('battle'); SF.Online.openLobby(); return true; })()`);
  await sleep(1000);
  const hostState = await host.evaluate(`(() => SF.Online.debug())()`);
  console.log('host lobby', { server: hostState.serverAvailable, role: hostState.role });
  if (!hostState.serverAvailable) throw new Error('room server unavailable');
  await host.evaluate(`(() => { const b = document.querySelector('[data-oaction="create"]'); if (b) b.click(); return true; })()`);
  const code = await waitFor(host, `(() => { const s = SF.Online.debug(); return s.code || null; })()`, 10000);
  console.log('room code', code);
  if (!code) throw new Error('no room code');

  await guest.evaluate(`(() => { SF.App.go('battle'); SF.Online.openLobby(); return true; })()`);
  await sleep(900);
  await guest.evaluate(`(() => {
    const i = document.querySelector('[data-join-code]');
    if (i) { i.value = '${code}'; i.dispatchEvent(new Event('input', { bubbles: true })); }
    const b = document.querySelector('[data-oaction="join"]');
    if (b) b.click();
    return true;
  })()`);
  const connected = await waitFor(host, `(() => { const s = SF.Online.debug(); return s.connected ? true : null; })()`, 20000);
  console.log('connected', connected);
  if (!connected) throw new Error('peers did not connect');
  await sleep(500);

  await host.evaluate(`(() => {
    const l = SF.App.project.lobby;
    l.mode = 'duel'; l.p1CharId = 'char_newleaf'; l.p2CharId = 'char_ronin'; l.p1Relics = []; l.p2Relics = []; l.awakenMode = 'off';
    const close = document.querySelector('[data-oaction="close"]'); if (close) close.click();
    SF.App.go('battle');
    return true;
  })()`);
  await sleep(700);
  await host.evaluate(`(() => { const b = document.querySelector('[data-action="start-match"]'); if (b) b.click(); return true; })()`);
  await sleep(1400);
  const guestState = await waitFor(guest, `(() => { const s = SF.Online.debug(); return s.guest ? s.guest : null; })()`, 12000);
  console.log('guest', guestState);
  const guestEntry = guestState && guestState.entry;
  if (!guestEntry) throw new Error('guest entry missing');
  if (guestEntry.left[0].name !== '新叶忍者' || guestEntry.right[0].name !== '末日浪人') {
    throw new Error('guest entry sides wrong: ' + JSON.stringify(guestEntry));
  }
  const hudEntry = await guest.evaluate(`document.querySelector('#gameUI').classList.contains('is-entry')`);
  console.log('guest hudEntry', hudEntry);
  await guest.shot(path.join(__dirname, 'shot-entry-online-guest.png'));
  await host.shot(path.join(__dirname, 'shot-entry-online-host.png'));

  // Headless Edge throttles rAF in background tabs, so only one of the two
  // pages can animate at full speed. Skip the host countdown, then bring the
  // challenger to the front to let its overlay run its exit animation.
  await host.evaluate(`(() => { const d = SF.Battle.debug(); if (d) { d.skipCountdown(); d.advance(.25); } return true; })()`);
  await guest.send('Page.bringToFront');
  await sleep(1800);
  const guestAfter = await guest.evaluate(`(() => { const s = SF.Online.debug(); return s.guest ? { phase: s.guest.phase, entry: s.guest.entry, hud: document.querySelector('#gameUI').classList.contains('is-entry') } : null; })()`);
  console.log('guest after', guestAfter);
  console.log('host errors', host.errors);
  console.log('guest errors', guest.errors);
  if (host.errors.length || guest.errors.length) process.exitCode = 1;
  if (!guestAfter || guestAfter.entry.visible !== false || guestAfter.hud !== false) process.exitCode = 1;
  if (guestAfter.phase !== 'fighting') process.exitCode = 1;
  guest.close();
  host.close();
  process.exit(process.exitCode || 0);
})().catch((e) => { console.error(e); process.exit(1); });
