/* Session15 art sheet: renders 娉㈡緶 (base + 闀滄捣) as a battle body, as a
   portrait thumbnail and as the big entry 绔嬬粯, then screenshots the page.
   Run: node session15/art-check.js  (needs the game on :8765 and Edge CDP :9444) */
const { launch, sleep } = require('./browser');
const path = require('path');

const OUT = path.join(__dirname, 'shots');

async function main() {
  const c = await launch();
  await c.send('Page.navigate', { url: 'http://127.0.0.1:8765/index.html' });
  await sleep(2500);
  const title = await c.evaluate('document.title');
  console.log('page title:', title);
  const build = await c.evaluate('(window.SF && SF.DATA && SF.DATA.VERSION) || "no SF"');
  console.log('save version:', build);

  await c.evaluate(`(() => {
    localStorage.clear();
    document.body.innerHTML = '';
    document.body.style.cssText = 'margin:0;background:#0b0e13;color:#dfe6ea;font-family:sans-serif';
    const root = document.createElement('div');
    root.id = 'art';
    root.style.cssText = 'display:flex;flex-wrap:wrap;gap:14px;padding:18px;align-items:flex-start';
    document.body.appendChild(root);
  })()`);

  await c.evaluate(`(async () => {
    const D = SF.DATA, R = SF.Render;
    const project = D.sampleProject();
    const base = project.characters.find((ch) => ch.id === 'char_bolan');
    const awed = D.awakenCharacter(base);
    const root = document.getElementById('art');
    const card = (label, w, h, draw) => {
      const wrap = document.createElement('div');
      wrap.style.cssText = 'background:#0d1319;border:1px solid #1d2833;border-radius:10px;padding:8px';
      const cap = document.createElement('div');
      cap.textContent = label;
      cap.style.cssText = 'font:600 12px sans-serif;color:#9fb3c0;margin-bottom:6px';
      const cv = document.createElement('canvas');
      cv.width = w; cv.height = h;
      wrap.appendChild(cap); wrap.appendChild(cv); root.appendChild(wrap);
      draw(cv.getContext('2d'), w, h);
      return cv;
    };
    // battle body, base and awakened, at two sizes
    const body = (cv, w, h, ch, scale) => {
      cv.fillStyle = '#0d1319'; cv.fillRect(0, 0, w, h);
      const g = cv.createRadialGradient(w/2, h*0.7, 4, w/2, h*0.6, w*0.7);
      g.addColorStop(0, 'rgba(63,127,158,.18)'); g.addColorStop(1, 'rgba(13,19,25,0)');
      cv.fillStyle = g; cv.fillRect(0, 0, w, h);
      const s = scale * Math.min(w / 120, h / 150);
      cv.save(); cv.translate(w/2, h*0.9); cv.scale(s, s);
      const f = { x: 0, y: 0, w: ch.size, h: ch.size*1.35, facing: 1, grounded: true, vx: 0,
        action: 'idle', actionTime: 0, animSeed: 1, hp: 1, maxHp: 1, shield: 0, dead: false,
        afterimages: [], hurtFlash: 0, bolanEnergy: ch.awakened ? 14 : 7, relics: [] };
      R.drawFighter(cv, ch, f, 1.2, { showName: false, showRelics: false });
      cv.restore();
    };
    card('body 娉㈡緶', 190, 260, (c2, w, h) => body(c2, w, h, base, 1.5));
    card('body 闀滄捣 (awakened)', 190, 260, (c2, w, h) => body(c2, w, h, awed, 1.5));
    card('attack pose', 190, 260, (c2, w, h) => {
      c2.fillStyle = '#0d1319'; c2.fillRect(0, 0, w, h);
      const s = 1.5 * Math.min(w / 120, h / 150);
      c2.save(); c2.translate(w/2, h*0.9); c2.scale(s, s);
      R.drawFighter(c2, base, { x: 0, y: 0, w: base.size, h: base.size*1.35, facing: 1, grounded: true,
        vx: 0, action: 'attack', actionTime: .12, animSeed: 1, hp: 1, maxHp: 1, shield: 0, dead: false,
        afterimages: [], hurtFlash: 0, bolanEnergy: 20, relics: [] }, 1.2, { showName: false, showRelics: false });
      c2.restore();
    });
    // portraits
    card('portrait 娉㈡緶', 150, 200, (c2, w, h) => {
      const cv = c2.canvas; R.paintPortrait(cv, base, { width: w, height: h, label: false, bust: false });
    });
    card('portrait 闀滄捣', 150, 200, (c2, w, h) => {
      const cv = c2.canvas; R.paintPortrait(cv, awed, { width: w, height: h, label: false, bust: false });
    });
    // big entry 绔嬬粯
    card('绔嬬粯 娉㈡緶', 420, 560, (c2, w, h) => {
      c2.fillStyle = '#080c11'; c2.fillRect(0, 0, w, h);
      SF.EntryArt.drawEntryPortrait(c2, base, { x: w/2, y: h*0.94, height: h*0.9, dir: 1, time: 1.2 });
    });
    card('绔嬬粯 闀滄捣', 420, 560, (c2, w, h) => {
      c2.fillStyle = '#080c11'; c2.fillRect(0, 0, w, h);
      SF.EntryArt.drawEntryPortrait(c2, awed, { x: w/2, y: h*0.94, height: h*0.9, dir: 1, time: 1.2 });
    });
    // relic icons
    card('new relics', 300, 90, (c2, w, h) => {
      c2.fillStyle = '#0d1319'; c2.fillRect(0, 0, w, h);
      const ids = ['relic_tidesong', 'relic_rottenfruit', 'relic_cactus'];
      ids.forEach((id, i) => {
        const r = project.relics.find((x) => x.id === id);
        c2.save(); c2.translate(40 + i * 95, 45); c2.scale(2.2, 2.2);
        R.drawRelicIcon(c2, r, 0, 0, 22);
        c2.restore();
        c2.fillStyle = '#bff0ff'; c2.font = '12px sans-serif'; c2.textAlign = 'center';
        c2.fillText(r.name, 40 + i * 95, 84);
      });
    });
  })()`);

  await sleep(400);
  await c.shot(path.join(OUT, 'art-bolan.png'));
  console.log('shot -> shots/art-bolan.png');
  const errs = c.errors.slice(0, 6);
  console.log('js errors:', errs.length ? errs : 'none');
  await c.dispose();
}
main().catch((e) => { console.error('FAIL', e); process.exit(1); });

