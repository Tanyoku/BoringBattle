/* Minimal CDP driver for the headless Edge on port 9444 (session15 copy). */
const fs = require('fs');
const path = require('path');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function connect(opts) {
  opts = opts || {};
  const port = opts.port || 9444;
  const list = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
  const page = opts.wsUrl ? { webSocketDebuggerUrl: opts.wsUrl }
    : (list.find((p) => p.type === 'page' && p.url.includes('index.html'))
      || list.find((p) => p.type === 'page' && p.url.startsWith('http://127.0.0.1')));
  if (!page) throw new Error('no page target: ' + JSON.stringify(list.map((p) => p.url)));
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
  await send('Runtime.enable');
  await send('Page.enable');

  const evaluate = async (expression, awaitPromise) => {
    const r = await send('Runtime.evaluate', {
      expression, returnByValue: true, awaitPromise: !!awaitPromise, userGesture: true
    });
    if (r.exceptionDetails) {
      throw new Error((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text);
    }
    return r.result ? r.result.value : undefined;
  };

  const shot = async (file, shotOpts) => {
    const r = await send('Page.captureScreenshot', Object.assign({
      format: 'png', captureBeyondViewport: false
    }, shotOpts || {}));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
    return file;
  };

  const reload = async (waitMs) => {
    await send('Page.reload', { ignoreCache: true });
    await sleep(waitMs || 1800);
  };

  const key = async (type, keyDef) => {
    await send('Input.dispatchKeyEvent', Object.assign({ type }, keyDef));
  };

  const clickAt = async (x, y) => {
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  };

  const saveDataUrl = (file, dataUrl) => {
    const base64 = String(dataUrl).split(',')[1] || '';
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, Buffer.from(base64, 'base64'));
    return file;
  };

  return { ws, send, evaluate, shot, reload, key, clickAt, saveDataUrl, errors, close: () => ws.close() };
}

module.exports = { connect, sleep };

