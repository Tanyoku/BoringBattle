/* Session15 helper: start a headless Edge with a CDP port from inside the same
   node process (so the sandbox keeps the process tree), wait for it, and hand
   back a connected CDP client. Everything is torn down on finish.

   Usage:
     const { launch } = require('./browser');
     const c = await launch();            // starts Edge, connects
     ...
     await c.dispose();                   // closes the tab + kills Edge
*/
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { connect, sleep } = require('./cdp-lib');

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9455;

async function poll(port, timeoutMs) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch('http://127.0.0.1:' + port + '/json/version');
      if (res.ok) return true;
    } catch (_) { /* not up yet */ }
    await sleep(250);
  }
  return false;
}

async function launch(opts) {
  opts = opts || {};
  const port = opts.port || PORT;
  const profile = path.join(os.tmpdir(), 'sf-session15-edge-' + Date.now());
  fs.mkdirSync(profile, { recursive: true });
  const args = [
    '--headless=new',
    '--remote-debugging-port=' + port,
    '--user-data-dir=' + profile,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--disable-gpu',
    '--hide-scrollbars',
    '--window-size=1600,900',
    '--autoplay-policy=no-user-gesture-required',
    'about:blank'
  ];
  // stdio: 'ignore' — the sandbox forbids piping another program's stdio.
  const proc = spawn(EDGE, args, { stdio: 'ignore', windowsHide: true });
  const up = await poll(port, 20000);
  if (!up) {
    try { proc.kill(); } catch (_) {}
    throw new Error('headless Edge did not open CDP on ' + port);
  }
  const c = await connect({ port });
  const dispose = async () => {
    try { c.close(); } catch (_) {}
    await sleep(150);
    try { proc.kill(); } catch (_) {}
    await sleep(300);
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch (_) {}
  };
  return Object.assign(c, { dispose, port, profile });
}

module.exports = { launch, sleep, EDGE, PORT };
