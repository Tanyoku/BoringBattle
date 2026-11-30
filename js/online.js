/* ============================================================
   BORING FIGHT — online rooms, WebRTC transport & guest client
   ============================================================ */
window.SF = window.SF || {};
(function (SF) {
  'use strict';
  const D = SF.DATA;
  const U = SF.Util;
  const R = SF.Render;
  const $ = U.$;
  const ICE = {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' }
    ]
  };

  const NET = {
    role: null,
    code: null,
    token: null,
    since: 0,
    connected: false,
    connecting: false,
    server: null,
    channel: null,
    pc: null,
    pollTimer: null,
    pollBusy: false,
    error: '',
    inMatch: false,
    offerStarted: false,
    remoteCandidates: [],
    pendingRemote: false,
    modal: null,
    modalRoot: null,
    modalOpen: false,
    serverAvailable: null,
    checkedAt: 0,
    latency: 0,
    guest: null,
    hostBattle: false,
    lastSignalAt: 0
  };

  const root = () => NET.modalRoot;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  function isHttp() { return /^https?:$/.test(location.protocol); }
  async function api(path, options) {
    const res = await fetch(path, Object.assign({ cache: 'no-store' }, options || {}));
    let data = null;
    try { data = await res.json(); } catch (_) {}
    if (!res.ok) throw new Error((data && data.error) || ('HTTP ' + res.status));
    return data;
  }
  async function checkServer(force) {
    if (!isHttp()) {
      NET.serverAvailable = false;
      NET.error = '当前页面是以文件方式打开的。联机需要先启动服务器：启动后打开 http://127.0.0.1:8765/。';
      return false;
    }
    if (!force && NET.serverAvailable !== null && Date.now() - NET.checkedAt < 15000) return NET.serverAvailable;
    NET.checkedAt = Date.now();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2600);
    try {
      const res = await fetch('/api/health', { cache: 'no-store', signal: controller.signal });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      NET.serverAvailable = !!data.ok;
      if (!data.ok) NET.error = '联机服务没有响应。';
    } catch (err) {
      NET.serverAvailable = false;
      NET.error = '未找到房间服务。请运行 “start-game.bat”（Node server.js）或 “start-python-server.bat”（server.py），然后打开 http://127.0.0.1:8765/。';
    } finally {
      clearTimeout(timeout);
    }
    return NET.serverAvailable;
  }

  /* ============================================================
     room lobby modal
     ============================================================ */
  async function openLobby() {
    if (NET.guest) { U.toast('已有联机对战正在进行。', 'warn'); return; }
    if (NET.modalOpen) { paintLobby(); return; }
    U.openModal({
      title: '联机房间',
      subtitle: '以房主为准的 1v1。房主配置双方角色、场地和饰品；挑战者使用分配好的 P2 配装。',
      size: 'lg',
      body: `<div class="online-room"><div class="online-loading">${U.icon('wifi')}<span>正在查找房间服务...</span></div></div>`,
      onMount(rootEl, close) {
        NET.modalRoot = rootEl;
        NET.modalOpen = true;
        NET.modal = { close };
        rootEl.addEventListener('click', onLobbyClick);
        rootEl.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' && e.target.matches('[data-join-code]')) {
            e.preventDefault(); joinRoom(String(e.target.value || ''));
          }
        });
        (async () => {
          await checkServer();
          paintLobby();
        })();
      },
      onClose() {
        NET.modalOpen = false;
        NET.modalRoot = null;
      }
    });
  }
  function closeLobby() {
    if (NET.modal && NET.modal.close) {
      const fn = NET.modal.close;
      NET.modal = null;
      fn();
    }
  }

  function paintLobby() {
    const mount = root();
    if (!mount) return;
    const box = mount.querySelector('.online-room');
    if (!box) return;
    const role = NET.role;
    const code = NET.code;
    let html = '';
    if (!NET.serverAvailable) {
      html = `<div class="online-status error">
          <span class="online-big-icon">${U.icon('wifi')}</span>
          <h4>联机服务尚未启动</h4>
          <p>${U.esc(NET.error || '用自带的启动器启动游戏，然后重试。')}</p>
          <div class="online-inline-actions">
            <button class="btn sm outline" data-oaction="retry">${U.icon('refresh')}重新检查</button>
            <span class="online-hint">在项目文件夹中运行 <code>start-game.bat</code>（Node server.js）或 <code>start-python-server.bat</code>（server.py）</span>
          </div>
        </div>`;
    } else if (!role) {
      html = `<div class="online-intro">
          <div class="online-intro-copy">
            <span class="eyebrow">点对点 / WEBRTC</span>
            <h4>把房间码发给对手。</h4>
            <p>房主选择场地、角色，并为双方各配三件饰品。挑战者只需输入房间码，加入同一套规则。对战数据通过浏览器之间的点对点连接同步；房间服务只负责握手。要当房主，请运行 start-game.bat（Node server.js）或 start-python-server.bat（server.py）。</p>
            <div class="online-tips">
              <span>${U.icon('wifi')}建议在同一网络下</span>
              <span>${U.icon('check')}无需账号</span>
              <span>${U.icon('target')}1v1 决斗</span>
            </div>
          </div>
        </div>
        <div class="online-split">
          <div class="online-choice">
            <span class="online-choice-no">01 / 房主</span>
            <h5>创建房间</h5>
            <p>你将成为房主。创建房间后，把 6 位房间码发给挑战者，然后在准备开打页配置双方。</p>
            <button class="btn primary wide" data-oaction="create">${U.icon('plus')}创建联机房间</button>
          </div>
          <div class="online-choice">
            <span class="online-choice-no">02 / 加入</span>
            <h5>加入房间</h5>
            <p>输入房主给你的房间码。连接成功后，等待房主开始对战。</p>
            <div class="join-row">
              <input class="input mono" data-join-code maxlength="6" placeholder="ABC123" autocomplete="off" style="text-transform:uppercase">
              <button class="btn outline" data-oaction="join">加入</button>
            </div>
            <div class="join-note">${U.icon('keyboard')}按回车也可以加入</div>
          </div>
        </div>`;
    } else {
      const isHost = role === 'host';
      const roleLabel = isHost ? '房主' : '挑战者';
      html = `<div class="online-room-head">
          <div class="room-identity">
            <span class="room-role ${NET.connected ? 'is-live' : ''}">${U.icon(NET.connected ? 'wifi' : 'refresh')}<span>${roleLabel}</span></span>
            <div class="room-code-block">
              <span class="eyebrow">房间码</span>
              <b>${U.esc(code || '—')}</b>
            </div>
            <span class="room-state-pill ${NET.connected ? 'live' : ''}">${NET.connected ? '已连接' : (NET.connecting ? '握手中...' : '等待连接')}</span>
          </div>
          <div class="room-actions">
            <button class="btn sm ghost" data-oaction="copy">${U.icon('copy')}复制房间码</button>
            <button class="btn sm danger" data-oaction="disconnect">${U.icon('close')}断开</button>
          </div>
        </div>
        ${NET.error ? `<div class="online-callout error">${U.icon('spark')}${U.esc(NET.error)}</div>` : ''}
        <div class="room-body">
          <div class="room-main">
            ${NET.connected ? (isHost ? `<div class="online-status live">
                <span class="online-big-icon">${U.icon('swords')}</span>
                <h4>双方已连接</h4>
                <p>关闭这个房间窗口，回到准备开打页。选择决斗、场地和双方配装，然后点击开始对战。挑战者会自动进入对战；房主使用自己的按键操作 P1。</p>
                <div class="online-inline-actions">
                  <button class="btn primary" data-oaction="gotobattle">${U.icon('swords')}前往准备开打</button>
                  <button class="btn ghost" data-oaction="close">关闭房间窗口</button>
                </div>
              </div>` : `<div class="online-status live waiting">
                <span class="online-big-icon">${U.icon('wifi')}</span>
                <h4>已连接到房主</h4>
                <p>房主正在设置对战。请保持此页面打开——房主开始后，对战会自动启动。</p>
                <div class="online-pulse-line"><span></span><span></span><span></span></div>
                <div class="online-inline-actions">
                  <button class="btn ghost" data-oaction="close">关闭窗口并继续等待</button>
                </div>
              </div>`) : (isHost ? `<div class="online-status waiting">
                <span class="online-big-icon">${U.icon('wifi')}</span>
                <h4>等待挑战者</h4>
                <p>让挑战者用同一个服务器地址打开游戏，在联机房间里输入房间码 <b>${U.esc(code)}</b>。连接成功后即可配置对战。</p>
                <div class="online-wait-row"><span class="spinner-dot"></span>等待对方...</div>
              </div>` : `<div class="online-status waiting">
                <span class="online-big-icon">${U.icon('wifi')}</span>
                <h4>正在连接房主</h4>
                <p>已找到房间码。正在通过房间服务交换 WebRTC 握手信息——请稍候。</p>
                <div class="online-wait-row"><span class="spinner-dot"></span>连接中...</div>
              </div>`)}
          </div>
          <aside class="room-side">
            <div class="room-help-block">
              <span class="eyebrow">使用说明</span>
              <ol class="room-steps">
                <li><b>连接</b><span>用房间码握手，无需账号。</span></li>
                <li><b>配置</b><span>房主选择双方角色和饰品。</span></li>
                <li><b>开始</b><span>房主开始后，对战实时同步。</span></li>
              </ol>
            </div>
            <div class="room-network"><span class="dot"></span><span>${NET.serverAvailable ? '房间服务在线' : '房间服务离线'}</span><span class="room-latency">${NET.latency ? '延迟 ' + NET.latency + 'ms' : 'P2P WEBRTC'}</span></div>
            ${NET.connected ? `<div class="room-note">${isHost ? '挑战者使用 P2 的按键。' : '你使用房主配置里的 P2 按键。'}联机对战不能暂停；如果房主暂停，对战会冻结。</div>` : ''}
          </aside>
        </div>`;
    }
    box.innerHTML = html;
    if (NET.modalRoot) {
      const codeInput = NET.modalRoot.querySelector('[data-join-code]');
      if (codeInput) {
        codeInput.addEventListener('input', () => { codeInput.value = codeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6); });
      }
    }
  }

  async function onLobbyClick(e) {
    const btn = e.target.closest('[data-oaction]');
    if (!btn) return;
    const action = btn.getAttribute('data-oaction');
    if (action === 'retry') {
      setBusy(btn, true);
      await checkServer(true);
      paintLobby();
      if (NET.serverAvailable) U.toast('联机服务已就绪。');
    } else if (action === 'create') {
      await createRoom(btn);
    } else if (action === 'join') {
      const input = NET.modalRoot.querySelector('[data-join-code]');
      await joinRoom(input ? input.value : '', btn);
    } else if (action === 'copy') {
      const ok = await U.copyText(NET.code);
      U.toast(ok ? '已复制房间码：' + NET.code : '复制失败——请手动记下房间码。', ok ? '' : 'warn');
    } else if (action === 'disconnect') {
      await disconnectRoom(true);
      paintLobby();
    } else if (action === 'close') {
      closeLobby();
    } else if (action === 'gotobattle') {
      closeLobby();
      SF.App.go('battle');
    }
  }
  function setBusy(btn, busy) {
    if (!btn) return;
    if (busy) { btn.disabled = true; btn.dataset.label = btn.innerHTML; btn.innerHTML = '请稍候...'; }
    else if (btn.dataset.label) { btn.disabled = false; btn.innerHTML = btn.dataset.label; }
  }

  async function createRoom(btn) {
    if (!(await checkServer())) { NET.serverAvailable = false; paintLobby(); return; }
    setBusy(btn, true);
    try {
      const data = await api('/api/room/create', { method: 'POST' });
      NET.role = 'host'; NET.code = data.code; NET.token = data.token;
      NET.since = 0; NET.error = ''; NET.connected = false; NET.connecting = true;
      startPolling();
      startHandshakeTimeout();
      paintLobby();
      U.toast('房间已创建：' + data.code);
    } catch (err) {
      NET.error = err.message; paintLobby();
    } finally { setBusy(btn, false); }
  }
  async function joinRoom(code, btn) {
    code = String(code || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(code)) { U.toast('请输入 6 位房间码。', 'warn'); return; }
    if (!(await checkServer())) { NET.serverAvailable = false; paintLobby(); return; }
    setBusy(btn, true);
    try {
      const data = await api('/api/room/join', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) });
      NET.role = 'guest'; NET.code = data.code; NET.token = data.token;
      NET.since = 0; NET.error = ''; NET.connected = false; NET.connecting = true;
      startPolling();
      startHandshakeTimeout();
      paintLobby();
      U.toast('已加入房间，等待房主握手...');
    } catch (err) {
      NET.error = err.message; paintLobby();
    } finally { setBusy(btn, false); }
  }

  /* ============================================================
     signaling
     ============================================================ */
  let handshakeTimer = null;
  function startHandshakeTimeout() {
    clearTimeout(handshakeTimer);
    handshakeTimer = setTimeout(() => {
      if (!NET.connected && NET.role) {
        NET.connecting = false;
        NET.error = '连接超时。请确认双方都能访问同一个服务器地址；在限制较多的网络中，WebRTC 可能需要 TURN 服务器。';
        paintLobby();
      }
    }, 30000);
  }
  function stopPolling() {
    if (NET.pollTimer) clearTimeout(NET.pollTimer);
    NET.pollTimer = null;
  }
  function startPolling() {
    stopPolling();
    NET.pollBusy = false;
    const tick = async () => {
      if (!NET.role || NET.connected) return;
      if (!NET.pollBusy) {
        NET.pollBusy = true;
        try {
          const res = await api(`/api/room/poll?code=${encodeURIComponent(NET.code)}&token=${encodeURIComponent(NET.token)}&since=${NET.since}`);
          if (res.messages && res.messages.length) {
            for (const m of res.messages) {
              NET.since = Math.max(NET.since, m.id);
              await handleSignal(m.payload);
            }
          } else if (res.next != null) NET.since = Math.max(NET.since, res.next);
          if (res.messages && res.messages.some((m) => m.payload?.type === 'host-left')) {
            NET.error = '房主关闭了房间。';
            await disconnectRoom(false);
            paintLobby();
          }
        } catch (err) {
          if (!NET.connected) NET.error = '房间信令中断：' + err.message;
          paintLobby();
        } finally {
          NET.pollBusy = false;
        }
      }
      if (!NET.connected && NET.role) NET.pollTimer = setTimeout(tick, 380);
    };
    NET.pollTimer = setTimeout(tick, 20);
  }

  async function postSignal(payload) {
    if (!NET.token) throw new Error('尚未加入房间');
    await api('/api/room/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: NET.code, token: NET.token, to: NET.role === 'host' ? 'guest' : 'host', payload })
    });
    NET.lastSignalAt = Date.now();
  }

  async function handleSignal(payload) {
    if (!payload || !payload.type) return;
    if (payload.type === 'peer-joined' && NET.role === 'host') {
      if (!NET.offerStarted) {
        NET.offerStarted = true;
        await createOffer();
      }
      paintLobby();
    } else if (payload.type === 'offer' && NET.role === 'guest') {
      await acceptOffer(payload.sdp);
    } else if (payload.type === 'answer' && NET.role === 'host') {
      if (NET.pc) {
        try {
          await NET.pc.setRemoteDescription(payload.sdp);
          await flushCandidates();
        } catch (err) { NET.error = 'WebRTC 应答失败：' + err.message; paintLobby(); }
      }
    } else if (payload.type === 'ice') {
      if (!payload.candidate) return;
      if (NET.pc && NET.pc.remoteDescription && NET.pc.remoteDescription.type) {
        try { await NET.pc.addIceCandidate(payload.candidate); } catch (_) {}
      } else {
        NET.remoteCandidates.push(payload.candidate);
      }
    } else if (payload.type === 'peer-left') {
      if (NET.role === 'host' && !NET.connected) {
        NET.connecting = false;
        NET.error = '挑战者离开了房间。正在等待新的挑战者。';
        paintLobby();
      }
    } else if (payload.type === 'host-left') {
      NET.error = '房主关闭了房间。';
      if (NET.guest) guestDisconnected('房主关闭了房间。');
      await disconnectRoom(false);
      paintLobby();
    }
  }

  async function createOffer() {
    ensurePeer(true);
    try {
      const offer = await NET.pc.createOffer();
      await NET.pc.setLocalDescription(offer);
      await postSignal({ type: 'offer', sdp: NET.pc.localDescription });
    } catch (err) {
      NET.error = '创建 WebRTC 提议失败：' + err.message;
      paintLobby();
    }
  }
  async function acceptOffer(sdp) {
    ensurePeer(false);
    try {
      await NET.pc.setRemoteDescription(sdp);
      NET.pendingRemote = true;
      await flushCandidates();
      const answer = await NET.pc.createAnswer();
      await NET.pc.setLocalDescription(answer);
      await postSignal({ type: 'answer', sdp: NET.pc.localDescription });
    } catch (err) {
      NET.error = '接受 WebRTC 提议失败：' + err.message;
      paintLobby();
    }
  }
  async function flushCandidates() {
    if (!NET.pc || !NET.pc.remoteDescription) return;
    const pending = NET.remoteCandidates.splice(0);
    for (const c of pending) {
      try { await NET.pc.addIceCandidate(c); } catch (_) {}
    }
  }
  function ensurePeer(asHost) {
    if (NET.pc) return NET.pc;
    const pc = new RTCPeerConnection(ICE);
    NET.pc = pc;
    pc.onicecandidate = (e) => {
      if (e.candidate) postSignal({ type: 'ice', candidate: e.candidate.toJSON ? e.candidate.toJSON() : e.candidate }).catch(() => {});
    };
    pc.onconnectionstatechange = () => {
      if (!NET.pc) return;
      if (NET.pc.connectionState === 'failed') {
        NET.error = 'WebRTC 直连失败。请尝试在同一网络下连接，或重新创建房间。';
        NET.connecting = false;
        paintLobby();
      } else if (NET.pc.connectionState === 'disconnected' && !NET.connected) {
        NET.error = 'WebRTC 连接已断开。';
        paintLobby();
      }
    };
    pc.ondatachannel = (ev) => setupChannel(ev.channel);
    if (asHost) {
      const channel = pc.createDataChannel('sidebrawl', { ordered: true });
      setupChannel(channel);
    }
    return pc;
  }
  function setupChannel(channel) {
    NET.channel = channel;
    channel.onopen = () => {
      NET.connected = true;
      NET.connecting = false;
      NET.error = '';
      clearTimeout(handshakeTimer);
      stopPolling();
      NET.latency = 0;
      sendData({ type: 'hello', role: NET.role });
      if (NET.role === 'host' && SF.Battle && SF.Battle.isRunning()) {
        // no-op, host started from beforeLocalStart
      }
      paintLobby();
      window.dispatchEvent(new CustomEvent('sf:online-state'));
      U.toast('联机连接已建立。');
      if (NET.role === 'guest') {
        U.toast('已连接到房主，等待对战开始。');
      }
      startPingLoop();
    };
    channel.onmessage = (ev) => {
      let msg = null;
      try { msg = JSON.parse(ev.data); } catch (_) { return; }
      handleData(msg);
    };
    channel.onclose = () => handleChannelClosed();
    channel.onerror = () => { /* close event follows */ };
  }
  function sendData(obj) {
    if (!NET.channel || NET.channel.readyState !== 'open') return false;
    try { NET.channel.send(JSON.stringify(obj)); return true; } catch (_) { return false; }
  }
  let pingTimer = null;
  function startPingLoop() {
    clearInterval(pingTimer);
    pingTimer = setInterval(() => {
      if (!NET.channel || NET.channel.readyState !== 'open') return;
      sendData({ type: 'ping', at: Date.now() });
    }, 2800);
  }
  function handleData(msg) {
    if (!msg || !msg.type) return;
    if (msg.type === 'ping') { sendData({ type: 'pong', at: msg.at }); return; }
    if (msg.type === 'pong') {
      NET.latency = Math.max(0, Date.now() - Number(msg.at || Date.now()));
      if (NET.modalOpen) paintLobby();
      if (NET.guest) NET.guest.latency = NET.latency;
      return;
    }
    if (NET.role === 'host') {
      if (msg.type === 'input') {
        if (SF.Battle && SF.Battle.setRemoteInput) SF.Battle.setRemoteInput(msg.input);
      } else if (msg.type === 'leave') {
        U.toast('挑战者离开了对战。', 'warn');
        handleChannelClosed(true);
      }
      return;
    }
    if (NET.role === 'guest') {
      if (msg.type === 'matchStart') {
        if (msg.project && msg.config) startGuestBattle(msg.project, msg.config);
      } else if (msg.type === 'state') {
        if (NET.guest) guestReceiveState(msg);
      } else if (msg.type === 'hostPaused') {
        if (NET.guest) guestHostPaused(!!msg.paused);
      } else if (msg.type === 'bye') {
        if (NET.guest) guestDisconnected(msg.message || '房主结束了房间。');
      }
    }
  }
  function handleChannelClosed(fromLeave) {
    const wasConnected = NET.connected || !!NET.channel;
    NET.connected = false;
    NET.connecting = false;
    NET.channel = null;
    clearInterval(pingTimer);
    stopPolling();
    if (NET.guest) guestDisconnected('与房主的连接已断开。');
    else if (fromLeave === true) {
      if (SF.Battle && SF.Battle.isRunning()) SF.Battle.networkNotice('挑战者离开', '对手离开了房间。你可以返回准备开打。');
    } else if (SF.Battle && SF.Battle.isOnlineHost && SF.Battle.isOnlineHost()) {
      SF.Battle.networkNotice('连接断开', '挑战者已断开连接。');
    }
    window.dispatchEvent(new CustomEvent('sf:online-state'));
    if (NET.modalOpen) {
      NET.error = wasConnected ? '连接已关闭。' : NET.error;
      paintLobby();
    }
  }

  async function disconnectRoom(notify) {
    const had = NET.role;
    const code = NET.code;
    const token = NET.token;
    const ch = NET.channel;
    if (ch && ch.readyState === 'open' && had) {
      try { ch.send(JSON.stringify({ type: 'leave' })); } catch (_) {}
    }
    stopPolling();
    clearInterval(pingTimer);
    clearTimeout(handshakeTimer);
    if (NET.pc) { try { NET.pc.close(); } catch (_) {} }
    NET.pc = null;
    NET.channel = null;
    NET.connected = false;
    NET.connecting = false;
    NET.offerStarted = false;
    NET.remoteCandidates = [];
    NET.role = null;
    NET.code = null;
    NET.token = null;
    NET.since = 0;
    NET.inMatch = false;
    NET.latency = 0;
    if (had && code && token && isHttp()) {
      try {
        await api('/api/room/leave', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, token }) });
      } catch (_) {}
    }
    if (NET.guest) {
      guestExit(false);
    }
    if (notify) U.toast('已离开联机房间。');
    window.dispatchEvent(new CustomEvent('sf:online-state'));
    if (NET.modalOpen) paintLobby();
  }

  /* ============================================================
     host match start & network bridge
     ============================================================ */
  function beforeLocalStart(config) {
    if (!NET.connected || !NET.role) return false;
    if (NET.role !== 'host') {
      U.toast('你是挑战者——请等待房主开始对战。', 'warn');
      return true;
    }
    if (NET.inMatch || (SF.Battle && SF.Battle.isRunning())) {
      U.toast('已有联机对战正在进行。', 'warn');
      return true;
    }
    if (config.mode !== 'duel') {
      U.toast('联机房间目前只支持 1v1 决斗。请先切换模式。', 'warn', 4500);
      return true;
    }
    config.p2 = Object.assign({}, config.p2, {
      human: true,
      remote: true,
      ai: false,
      label: '挑战者',
      team: 'enemy'
    });
    const wireConfig = Object.assign({}, config, {
      p2: Object.assign({}, config.p2),
      project: undefined
    });
    const payload = {
      type: 'matchStart',
      project: config.project,
      config: JSON.parse(JSON.stringify(wireConfig))
    };
    if (!sendData(payload)) {
      U.toast('联机通道尚未就绪，无法开始对战。', 'error');
      return true;
    }
    NET.inMatch = true;
    closeLobby();
    const bridge = {
      send(obj) { sendData(obj); },
      onBattleClosed() {
        NET.inMatch = false;
        disconnectRoom(false);
      }
    };
    setTimeout(() => {
      SF.Battle.start(config, { networkHost: bridge });
      U.toast('联机对战已开始。');
    }, 80);
    return true;
  }

  function getState() {
    return {
      connected: NET.connected,
      role: NET.role,
      code: NET.code,
      inMatch: NET.inMatch,
      latency: NET.latency,
      serverAvailable: NET.serverAvailable
    };
  }

  /* ============================================================
     guest renderer
     ============================================================ */
  function startGuestBattle(project, wireConfig) {
    if (!project || !wireConfig) return;
    closeLobby();
    if (SF.Battle && SF.Battle.isRunning()) SF.Battle.stop({ silent: true });
    const cfg = Object.assign({}, wireConfig);
    cfg.project = project;
    if (!cfg.p2) cfg.p2 = {};
    if (!cfg.p2.controls) cfg.p2.controls = project.controls.p2;
    NET.inMatch = true;
    NET.guestConfig = cfg;
    const chars = {};
    project.characters.forEach((c) => { chars[c.id] = c; });
    const arenaBase = D.getArena(project, cfg.arenaId);
    const arena = Object.assign({}, arenaBase, { tiles: D.clone(arenaBase.tiles), spawns: D.clone(arenaBase.spawns) });
    const canvas = $('#gameCanvas');
    const ctx = canvas.getContext('2d');
    const G = {
      project, config: cfg, chars, arena,
      canvas, ctx, raf: 0, lastTime: 0,
      dpr: 1, cssW: 0, cssH: 0,
      snapshot: null, fighters: [], minions: [], projectiles: [], zones: [], orbits: [],
      camera: 0, camY: 0, zoom: 0, camInit: false,
      keys: {}, pressed: {}, codeMap: {}, controls: cfg.p2.controls,
      sendTimer: 0, lastSnapAt: 0, lastCount: null, fightAnnounced: false,
      particles: [], texts: [], rings: [], shake: 0, flash: 0,
      resultShown: false, resultTimer: 0, overlayOpen: false, hostPaused: false,
      latency: NET.latency || 0, hintTimer: 0,
      uiBound: false, keyHandler: null, keyUpHandler: null, resizeHandler: null,
      rafStarted: 0
    };
    NET.guest = G;
    // v16: guest-side countdown splashes. The host is the left fighter and
    // the challenger is the right fighter; the awakened copies mirror the
    // host's awaken flag without needing any new match data.
    const gAwaken = !!cfg.awaken;
    const gP1Base = G.chars[cfg.p1.charId] || G.project.characters[0];
    const gP2Base = G.chars[cfg.p2.charId] || G.project.characters[0];
    const gP1 = gAwaken && D.characterHasAwaken(gP1Base) ? D.awakenCharacter(gP1Base) : gP1Base;
    const gP2 = gAwaken && D.characterHasAwaken(gP2Base) ? D.awakenCharacter(gP2Base) : gP2Base;
    G.entry = {
      left: [{ char: gP1, awaken: !!gP1.awakened, tag: '对手 · P1' }],
      right: [{ char: gP2, awaken: !!gP2.awakened, tag: '你 · P2' }],
      modeLabel: '联机 · 1V1 · ' + (arena.name || ''),
      t: 0, enter: 0, exit: 0, visible: true
    };
    $('#gameRoot').hidden = false;
    document.body.classList.add('in-game');
    buildGuestHud();
    $('#gameUI').classList.add('is-entry');
    setupGuestCanvas();
    bindGuestInput();
    const layer = $('#gameModalLayer');
    if (layer) { layer.hidden = true; layer.innerHTML = ''; }
    $('#gameUI').addEventListener('click', guestUiClick);
    G.lastSnapAt = performance.now();
    G.raf = requestAnimationFrame(guestTick);
    U.toast('已进入联机对战。');
  }

  function guestHudCard(f, side, label) {
    const char = f ? f.char || D.getCharacter(NET.guest.project, f.charId) : null;
    if (!char) return `<div class="hud-player ${side}"></div>`;
    return `<div class="hud-player ${side}" data-gcard="${side}">
      <div class="hud-portrait"><canvas data-gportrait="${char.id}"></canvas></div>
      <div class="hud-player-body">
        <div class="hud-player-top"><span class="hud-side-tag">${label}</span><span class="hud-player-name">${U.esc(char.name)}</span>${f && f.awaken ? '<span class="hud-awaken-tag" title="觉醒状态">觉醒</span>' : ''}<span class="hud-player-title">${U.esc(char.title)}</span></div>
        <div class="hud-hp-track"><i class="hud-hp-fill"></i><i class="hud-shield-fill"></i></div>
        <div class="hud-player-bottom"><span class="hud-hp-text">-- / --</span><span class="hud-status-row"></span></div>
      </div>
    </div>`;
  }
  function buildGuestHud() {
    const G = NET.guest;
    if (!G) return;
    const awakenOn = !!(G.config && G.config.awaken);
    const p1Base = G.chars[G.config.p1.charId] || G.project.characters[0];
    const p2Base = G.chars[G.config.p2.charId] || G.project.characters[0];
    const p1Char = awakenOn && D.characterHasAwaken(p1Base) ? D.awakenCharacter(p1Base) : p1Base;
    const p2Char = awakenOn && D.characterHasAwaken(p2Base) ? D.awakenCharacter(p2Base) : p2Base;
    const fake1 = { charId: p1Char.id, char: p1Char, side: 'p1', awaken: p1Char.awakened, relics: (G.config.p1.relicIds || []).map((id) => D.getRelic(G.project, id)).filter(Boolean) };
    const fake2 = { charId: p2Char.id, char: p2Char, side: 'p2', awaken: p2Char.awakened, relics: (G.config.p2.relicIds || []).map((id) => D.getRelic(G.project, id)).filter(Boolean) };
    const controls = G.controls || G.project.controls.p2;
    const slots = [
      { id: 'normal', name: p2Char.normal.enabled ? p2Char.normal.name : '无普通攻击', glyph: p2Char.normal.enabled ? (p2Char.normal.style === 'projectile' ? '➤' : '⚔') : '—', key: controls.normal, disabled: !p2Char.normal.enabled },
      { id: 'skill1', name: p2Char.skills.skill1.name, glyph: '1', key: controls.skill1 },
      { id: 'skill2', name: p2Char.skills.skill2.name, glyph: '2', key: controls.skill2 },
      { id: 'ultimate', name: p2Char.skills.ultimate.name, glyph: '★', key: controls.ultimate }
    ];
    const arena = G.arena;
    $('#gameUI').innerHTML = `<div class="hud guest-hud">
      <div class="hud-top">
        <div class="hud-panel-col hud-panel-left">
          ${guestHudCard(fake1, 'p1', '对手 · P1')}
        </div>
        <div class="hud-center">
          <span class="hud-mode-badge">联机 · 1V1</span>
          <div class="hud-timer" id="gTimer">--:--</div>
          <div class="hud-sub" id="gSub">${U.esc(arena.name)} · 连接中</div>
        </div>
        <div class="hud-panel-col hud-panel-right">
          ${guestHudCard(fake2, 'p2', '你 · P2')}
          <div class="hud-tray p2 guest-own-tray">
            <div class="hud-tray-head"><span class="tray-tag">你</span><span class="tray-name">${U.esc(p2Char.name)}</span><span class="tray-dash"><span class="dash-cell"><b>${U.keyLabel(controls.dashLeft)}</b><em class="dash-cd" data-gdash-side="left"></em></span><span class="dash-cell"><b>${U.keyLabel(controls.dashRight)}</b><em class="dash-cd" data-gdash-side="right"></em></span><span class="dash-cell"><b>${U.keyLabel(controls.down)}</b><em class="dash-cd" data-gdash-side="down"></em></span><span class="dash-label">瞬身</span></span></div>
            <div class="hud-moves">
              ${slots.map((s) => `<div class="hud-skill ${s.disabled ? 'is-disabled' : ''}" data-gslot="${s.id}"><span class="hs-glyph">${s.glyph}</span><span class="hs-key">${U.keyLabel(s.key)}</span><span class="hs-name">${U.esc(s.name)}</span><span class="hs-cd" style="height:0%"></span><span class="hs-cd-text"></span></div>`).join('')}
            </div>
            ${p2Char.mechanics && p2Char.mechanics.vector ? `<div class="hud-vector-dim" data-guest-vector-dim><span>矢量维数</span><b>×1</b><i>每 +1 维，普攻 +1 道射线</i></div>` : ''}
          </div>
        </div>
      </div>
      <div class="hud-bottom">
        <div class="hud-center-bottom">
          <div class="hud-hint"><span class="hint-group"><em>联机</em><span><b>${U.keyLabel(controls.left)}</b><b>${U.keyLabel(controls.right)}</b> 移动</span><span><b>${U.keyLabel(controls.jump)}</b> 跳跃</span><span><b>${U.keyLabel(controls.normal)}</b> 攻击</span><span><b>${U.keyLabel(controls.skill1)}</b><b>${U.keyLabel(controls.skill2)}</b> 技能</span><span><b>${U.keyLabel(controls.ultimate)}</b> 大招</span><span class="hint-faint">Esc 菜单</span></span></div>
          <div class="hud-utils">
            <span class="ping-pill" id="gPing">${NET.latency ? NET.latency + 'ms' : 'P2P'}</span>
            <button type="button" class="hud-icon-btn" data-guest-action="sound" title="声音">${U.icon('sound')}</button>
            <button type="button" class="hud-icon-btn" data-guest-action="menu" title="菜单">${U.icon('pause')}</button>
            <button type="button" class="hud-icon-btn danger" data-guest-action="exit" title="退出对战">${U.icon('close')}</button>
          </div>
        </div>
      </div>
      <div class="guest-loading" id="guestLoading"><span class="spinner-dot"></span><b>正在同步对战...</b><small>以房主为准的模拟 / 首次同步可能需要几秒</small></div>
      <div class="game-countdown" id="gCountdown" hidden><span>3</span><small>准备</small></div>
      <div class="game-announce" id="gAnnounce"></div>
      <div class="host-paused-banner" id="gHostPaused" hidden>${U.icon('pause')}房主暂停了对战</div>
      <div class="hud-vignette"></div>
      <div class="hud-scanlines"></div>
    </div>`;
    requestAnimationFrame(() => {
      U.$$('[data-gportrait]', $('#gameUI')).forEach((canvas) => {
        const ch = G.chars[canvas.getAttribute('data-gportrait')];
        if (ch) R.paintPortrait(canvas, ch, { label: false });
      });
    });
  }

  function setupGuestCanvas() {
    const G = NET.guest;
    if (!G) return;
    const fit = () => {
      if (!NET.guest) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(320, Math.round(window.innerWidth));
      const h = Math.max(240, Math.round(window.innerHeight));
      G.canvas.width = Math.round(w * dpr);
      G.canvas.height = Math.round(h * dpr);
      G.cssW = w; G.cssH = h; G.dpr = dpr;
    };
    G.resizeHandler = U.debounce(fit, 80);
    window.addEventListener('resize', G.resizeHandler);
    fit();
  }
  function bindGuestInput() {
    const G = NET.guest;
    if (!G) return;
    const controls = G.controls;
    const actions = ['left', 'right', 'jump', 'down', 'normal', 'skill1', 'skill2', 'ultimate', 'dashLeft', 'dashRight'];
    actions.forEach((action) => {
      const code = controls[action];
      if (code) {
        if (!G.codeMap[code]) G.codeMap[code] = [];
        G.codeMap[code].push(action);
      }
    });
    G.keyHandler = (e) => {
      if (!NET.guest || NET.guest !== G) return;
      if (G.codeMap[e.code]) {
        e.preventDefault();
        if (e.repeat) return;
        if (G.overlayOpen || G.hostPaused) return;
        G.keys[e.code] = true;
        G.codeMap[e.code].forEach((a) => {
          if (['jump', 'normal', 'skill1', 'skill2', 'ultimate', 'dashLeft', 'dashRight', 'down'].includes(a)) G.pressed[a] = true;
        });
        return;
      }
      if (e.code === 'Escape') {
        e.preventDefault();
        if (!G.resultShown) toggleGuestMenu();
      } else if (e.code === 'KeyM') {
        toggleSound();
      }
    };
    G.keyUpHandler = (e) => {
      if (!NET.guest || NET.guest !== G) return;
      if (G.codeMap[e.code]) { e.preventDefault(); G.keys[e.code] = false; }
    };
    G.blurHandler = () => { if (NET.guest === G) G.keys = {}; };
    document.addEventListener('keydown', G.keyHandler);
    document.addEventListener('keyup', G.keyUpHandler);
    window.addEventListener('blur', G.blurHandler);
  }
  function guestReceiveState(msg) {
    const G = NET.guest;
    if (!G || !msg.snapshot) return;
    const snap = msg.snapshot;
    G.lastSnapAt = performance.now();
    if (snap.arenaW && !G.arenaW) { G.arenaW = snap.arenaW; G.arenaH = snap.arenaH; }
    // terrain deltas (the host sends the authoritative changed-cell set)
    if (snap.terrain) {
      snap.terrain.forEach((c) => {
        if (c && c.y >= 0 && c.y < G.arena.height && c.x >= 0 && c.x < G.arena.width) G.arena.tiles[c.y][c.x] = c.id;
      });
    }
    // actors: preserve smoothed display x/y while updating authoritative fields
    const incoming = new Set();
    (snap.fighters || []).forEach((sf) => {
      incoming.add(sf.id);
      const baseChar = G.chars[sf.charId] || G.project.characters[0];
      const char = sf.awaken ? D.awakenCharacter(baseChar) : baseChar;
      let d = G.fighters.find((f) => f.id === sf.id);
      if (!d) {
        d = Object.assign({}, sf, { char, tx: sf.x, ty: sf.y, x: sf.x, y: sf.y });
        G.fighters.push(d);
      } else {
        const dx = d.x, dy = d.y;
        Object.assign(d, sf, { char, tx: sf.x, ty: sf.y });
        d.x = dx; d.y = dy;
      }
    });
    G.fighters = G.fighters.filter((f) => incoming.has(f.id));
    G.minions = snap.minions || [];
    G.projectiles = snap.projectiles || [];
    G.zones = snap.zones || [];
    G.orbits = snap.orbits || [];
    G.snapshot = snap;
    G.hostPaused = false;
    const hp = $('#gHostPaused');
    if (hp) hp.hidden = true;
    if (G.loading !== false) {
      G.loading = false;
      const loading = $('#guestLoading');
      if (loading) loading.hidden = true;
    }
    if (snap.phase === 'over') {
      if (!G.resultShown) { G.resultTimer += .001; }
      showGuestResult(false);
    } else if (snap.phase === 'countdown') {
      showGuestCountdown(snap.countdown);
    } else {
      hideGuestCountdown();
      if (!G.fightAnnounced) {
        G.fightAnnounced = true;
        guestAnnounce('开打', '对手已入场', '#d8ff5f');
        U.Audio.play('go');
      }
    }
    if (msg.events) guestEvents(msg.events);
    updateGuestHud();
  }

  function guestEvents(events) {
    const G = NET.guest;
    if (!G) return;
    events.forEach((e) => {
      switch (e.type) {
        case 'hit':
          gText(e.x, e.y, '-' + e.amount, e.shieldHit > 0 && e.hpLost <= 0 ? '#7ee3f2' : '#f2eee3', e.heavy ? 22 : 16);
          gBurst(e.x, e.y, e.heavy ? 10 : 5, e.color || '#ffb37a');
          G.shake = Math.max(G.shake, e.heavy ? 6 : 3);
          U.Audio.play(e.heavy ? 'heavy' : 'hit');
          break;
        case 'cast':
          gRing(e.x, e.y, e.ultimate ? 100 : 55, e.color, .35);
          if (e.ultimate) { G.flash = .12; gAnnounce(e.name, '最终形态已释放', e.color); U.Audio.play('ult'); }
          else U.Audio.play('skill');
          break;
        case 'cinematic':
          gRing(e.x, e.y, e.kind === 'skill' ? 110 : 78, e.color, .55);
          gRing(e.x, e.y, e.kind === 'skill' ? 150 : 100, e.color, .4);
          U.Audio.play('slowmo');
          break;
        case 'swing': case 'slash':
          if (e.boxer) {
            for (let i = 0; i < 3; i++) {
              gBurst(e.x + e.facing * U.rand(8, e.range || 50), e.y + U.rand(-18, 18), 2, e.color || '#ffd36e');
            }
          } else {
            gRing(e.x + e.facing * (e.range || 50) * .4, e.y, 24, e.color || '#ffffff', .18);
          }
          U.Audio.play('attack');
          break;
        case 'boxerGuard':
          gRing(e.x, e.y, 20, e.color || '#ffd36e', .15);
          break;
        case 'projectileFade':
          gBurst(e.x, e.y, e.shape === 'fist' ? 3 : 1, e.color || '#ffd36e');
          break;
        case 'burst':
          gRing(e.x, e.y, e.radius || 100, e.color, .4);
          G.shake = Math.max(G.shake, 4);
          break;
        case 'dashSlash':
          gRing((e.x + e.x2) / 2, e.y, 32, e.color, .25);
          break;
        case 'heal':
          gText(e.x, e.y, '+' + e.amount, '#8cf7a5', 15);
          U.Audio.play('heal');
          break;
        case 'shield':
          gText(e.x, e.y - 10, '护盾 +' + e.amount, '#7ee3f2', 12);
          U.Audio.play('shield');
          break;
        case 'status':
          if (e.status === 'refresh' || e.status === 'invuln') gRing(e.x, e.y, 36, e.color, .25);
          break;
        case 'vectorDimUp':
          gText(e.x, e.y - 30, '矢量维数 ×' + e.dim, e.color || '#5ff0d6', 16);
          gRing(e.x, e.y, 80, e.color || '#5ff0d6', .55);
          G.flash = Math.max(G.flash, .08);
          break;
        case 'vectorPulseStart':
          gRing(e.x, e.y, Math.max(40, (e.width || 54) * 1.2), e.color, .4);
          gBurst(e.x + (e.dir || 1) * 30, e.y, 9, e.color);
          G.shake = Math.max(G.shake, 2);
          break;
        case 'vectorRayTurn':
          gRing(e.x, e.y, 16, e.color, .18);
          break;
        case 'vectorSurge':
          gText(e.x, e.y - 24, '矢量加护', e.color || '#5ff0d6', 12);
          gRing(e.x, e.y, 60, e.color || '#5ff0d6', .4);
          break;
        case 'death':
          gBurst(e.x, e.y, 18, e.color);
          G.flash = .15; G.shake = Math.max(G.shake, 8);
          U.Audio.play('ko');
          break;
        case 'terrainBreak':
          (e.changes || []).forEach((c) => gBurst((c.x + .5) * D.TILE, (c.y + .5) * D.TILE, 3, c.color));
          G.shake = Math.max(G.shake, 5);
          U.Audio.play('terrain');
          break;
        case 'terrainCreate':
          gRing(e.x, e.y, 40, '#9cf0c5', .35);
          break;
        case 'jump': U.Audio.play('jump'); break;
        case 'doubleJump': U.Audio.play('doubleJump'); break;
        case 'dash': U.Audio.play('dash'); break;
        case 'minionSpawn':
          gRing(e.x, e.y - 10, 24, e.color, .2);
          break;
        case 'gameOver':
          break;
        default: break;
      }
    });
  }
  function gText(x, y, text, color, size) {
    const G = NET.guest;
    if (!G) return;
    G.texts.push({ x, y, vy: -46, text, color, size, life: .85, maxLife: .85, drift: U.rand(-8, 8) });
  }
  function gBurst(x, y, n, color) {
    const G = NET.guest;
    if (!G) return;
    for (let i = 0; i < n; i++) {
      const a = U.rand(0, Math.PI * 2), sp = U.rand(30, 170);
      G.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, size: U.rand(1, 3.2), color, life: U.rand(.2, .5), maxLife: .5, gravity: 250 });
    }
  }
  function gRing(x, y, r, color, life) {
    const G = NET.guest;
    if (!G) return;
    G.rings.push({ x, y, r: 10, maxR: r, color, life, maxLife: life, width: 1.6 });
  }
  function guestUpdateFx(dt) {
    const G = NET.guest;
    if (!G) return;
    G.particles.forEach((p) => { p.life -= dt; p.vy += p.gravity * dt; p.x += p.vx * dt; p.y += p.vy * dt; });
    G.particles = G.particles.filter((p) => p.life > 0);
    G.rings.forEach((r) => { r.life -= dt; r.r += (r.maxR - r.r) * Math.min(1, dt * 12); });
    G.rings = G.rings.filter((r) => r.life > 0);
    G.texts.forEach((t) => { t.life -= dt; t.y += t.vy * dt; t.vy *= .94; t.x += t.drift * dt; });
    G.texts = G.texts.filter((t) => t.life > 0);
    G.shake = Math.max(0, G.shake - dt * 22);
    if (G.flash > 0) G.flash = Math.max(0, G.flash - dt * 2.6);
  }

  function guestTick(t) {
    const G = NET.guest;
    if (!G) return;
    G.raf = requestAnimationFrame(guestTick);
    if (!G.lastTime) G.lastTime = t;
    let dt = Math.min(.08, (t - G.lastTime) / 1000);
    G.lastTime = t;
    // v16: countdown entry timing (frozen while the host has the match paused)
    if (G.entry && !G.hostPaused) {
      G.entry.t += dt;
      const phase = G.snapshot ? G.snapshot.phase : 'countdown';
      if (phase === 'countdown') {
        const cd = G.snapshot && G.snapshot.countdown != null ? G.snapshot.countdown : 3.35;
        G.entry.enter = U.clamp((3.35 - cd) / .62, 0, 1);
        G.entry.exit = 0;
      } else {
        G.entry.enter = 1;
        G.entry.exit = Math.min(1, G.entry.exit + dt / .46);
      }
      if (G.entry.exit >= 1) G.entry.visible = false;
      const uiRoot = $('#gameUI');
      if (uiRoot) uiRoot.classList.toggle('is-entry', G.entry.visible && (phase === 'countdown' || G.entry.exit < 1));
    }
    // input send at 30Hz
    G.sendTimer += dt;
    if (G.sendTimer >= .033) {
      G.sendTimer = 0;
      sendGuestInput();
    }
    // synthetic interpolation
    G.fighters.forEach((f) => {
      if (!G.config.mode) {
        // no-op
      }
      const k = 1 - Math.exp(-dt * 22);
      if (Math.abs(f.tx - f.x) > 180 || Math.abs(f.ty - f.y) > 180) { f.x = f.tx; f.y = f.ty; }
      else {
        f.x += (f.tx - f.x) * k;
        f.y += (f.ty - f.y) * k;
      }
      if (f.actionTime != null) f.actionTime += dt;
    });
    guestUpdateFx(dt);
    updateGuestCamera(dt);
    drawGuest();
    if (performance.now() - G.lastSnapAt > 4500 && !G.resultShown) {
      if (!G.overlayOpen) guestDisconnected('房主的数据流停止同步。请检查网络。');
    }
    if (G.snapshot && G.snapshot.phase === 'over' && !G.resultShown) {
      G.resultTimer += dt;
      if (G.resultTimer > .75) showGuestResult(true);
    }
    updateGuestHudThrottled();
  }

  function updateGuestCamera(dt) {
    const G = NET.guest;
    if (!G) return;
    const engineW = G.arenaW || G.arena.width * D.TILE;
    const engineH = G.arenaH || G.arena.height * D.TILE;
    const base = (G.cssH / engineH) * 1.36;
    let scale = base;
    let fx = G.cssW / 2, fy = engineH - 120;
    const p1 = G.fighters.find((f) => f.side === 'p1');
    const p2 = G.fighters.find((f) => f.side === 'p2');
    if (p1 && p2) {
      fx = (p1.x + p2.x) / 2;
      fy = (p1.y + p2.y) / 2 - 40;
      const spread = Math.abs(p1.x - p2.x) + Math.max(p1.w, p2.w) + 230;
      scale = Math.max(Math.min(base, G.cssW / engineW), Math.min(base, G.cssW / Math.max(700, spread)));
    }
    const cine = G.snapshot && G.snapshot.cinematic;
    const cineActive = !!(cine && cine.active);
    if (cineActive) {
      const focusFighters = (cine.triggers || [])
        .map((t) => G.fighters.find((f) => f.id === t.fighterId))
        .filter((f) => f && !f.dead);
      if (focusFighters.length) {
        const triggerX = focusFighters.reduce((n, f) => n + f.x, 0) / focusFighters.length;
        const triggerY = focusFighters.reduce((n, f) => n + (f.y - f.h * .55), 0) / focusFighters.length;
        const focusBlend = focusFighters.length > 1 ? .06 : .12;
        fx += U.clamp((triggerX - fx) * focusBlend, -70, 70);
        fy += U.clamp((triggerY - fy) * focusBlend * .6, -40, 40);
        const zoomCap = Math.min(base * (focusFighters.length > 1 ? 1.03 : 1.06), G.cssW / 1000);
        scale = Math.max(scale, Math.min(zoomCap, scale * (focusFighters.length > 1 ? 1.015 : 1.03)));
      }
    }
    if (!G.camInit) { G.zoom = scale; G.camInit = true; }
    else G.zoom = U.lerp(G.zoom, scale, 1 - Math.exp(-dt * (cineActive ? 6 : 3.5)));
    const vw = G.cssW / G.zoom, vh = G.cssH / G.zoom;
    let tx = vw >= engineW ? (engineW - vw) / 2 : U.clamp(fx - vw / 2, 0, engineW - vw);
    let ty = vh >= engineH ? 0 : U.clamp(fy - vh * .6, 0, engineH - vh);
    if (!G.camXInit) { G.camera = tx; G.camY = ty; G.camXInit = true; }
    G.camera = U.lerp(G.camera, tx, 1 - Math.exp(-dt * (cineActive ? 8 : 6)));
    G.camY = U.lerp(G.camY, ty, 1 - Math.exp(-dt * (cineActive ? 8 : 5)));
    G.camera = U.clamp(G.camera, Math.min(0, engineW - vw), Math.max(0, engineW - vw));
    G.camY = U.clamp(G.camY, 0, Math.max(0, engineH - vh));
  }

  function drawGuest() {
    const G = NET.guest;
    if (!G) return;
    const ctx = G.ctx;
    ctx.setTransform(G.dpr, 0, 0, G.dpr, 0, 0);
    ctx.clearRect(0, 0, G.cssW, G.cssH);
    const shake = G.shake;
    const sx = shake ? U.rand(-shake, shake) : 0;
    const sy = shake ? U.rand(-shake, shake) * .6 : 0;
    ctx.save();
    ctx.translate(sx, sy);
    const view = R.drawStage(ctx, G.project, G.arena, {
      viewW: G.cssW, viewH: G.cssH, game: true, cameraX: G.camera, cameraY: G.camY,
      time: G.snapshot ? G.snapshot.time : 0, gameScale: G.zoom
    });
    G.camera = view.camX; G.camY = view.camY;
    const snap = G.snapshot;
    const cine = snap && snap.cinematic;
    if (cine && cine.active) {
      let dimK = 0;
      (cine.triggers || []).forEach((t) => { dimK = Math.max(dimK, R.cinematicIntensity(t)); });
      R.drawCinematicDim(ctx, G.cssW, G.cssH, dimK);
    }
    // v16: no tiny host / guest fighters under the big countdown portraits.
    const entryHidden = !!(G.entry && G.entry.visible && snap && snap.phase === 'countdown');
    if (!entryHidden) {
    ctx.save();
    ctx.translate(-view.camX * view.scale, view.offsetY - view.camY * view.scale);
    ctx.scale(view.scale, view.scale);
    G.zones.forEach((z) => R.drawZone(ctx, z, G.snapshot ? G.snapshot.time : 0));
    G.projectiles.forEach((p) => { if (p && p.beam) R.drawProjectile(ctx, p, G.snapshot ? G.snapshot.time : 0); });
    const cineByFighter = new Map();
    if (cine && cine.active) (cine.triggers || []).forEach((t) => cineByFighter.set(t.fighterId, t));
    if (cineByFighter.size) {
      G.fighters.forEach((f) => {
        const entry = cineByFighter.get(f.id);
        if (entry && !f.dead) R.drawCinematicAura(ctx, f, snap.time, entry, 'back');
      });
    }
    // Mirrored ghost from 八爪鱼干, included in the host snapshot.
    G.fighters.forEach((f) => {
      if (!f || f.dead || !f.phantom) return;
      const ghost = {
        x: f.phantom.x, y: f.phantom.y, w: f.w, h: f.h,
        facing: f.phantom.facing || -f.facing, alpha: f.phantom.alpha || .34,
        grounded: true, vx: 0, vy: 0, action: 'idle', actionTime: 0,
        animSeed: f.animSeed, hp: 1, maxHp: 1, shield: 0, dead: false,
        afterimages: [], hurtFlash: 0, invulnUntil: 0, stunUntil: 0,
        drUntil: 0, dotUntil: 0, speedUntil: 0, hasteUntil: 0, relics: []
      };
      const ghostChar = Object.assign({}, f.char, { color: '#564468', accent: '#c58bff' });
      R.drawFighter(ctx, ghostChar, ghost, G.snapshot ? G.snapshot.time : 0, { showName: false, showRelics: false });
    });
    const actors = [];
    G.fighters.forEach((f) => { actors.push({ y: f.y, kind: 'fighter', obj: f }); });
    G.minions.forEach((m) => { actors.push({ y: m.y, kind: 'minion', obj: m }); });
    actors.sort((a, b) => a.y - b.y);
    actors.forEach((a) => {
      if (a.kind === 'fighter') R.drawFighter(ctx, a.obj.char, a.obj, G.snapshot ? G.snapshot.time : 0, { showName: false, showRelics: true });
      else R.drawMinion(ctx, a.obj, G.snapshot ? G.snapshot.time : 0);
    });
    G.projectiles.forEach((p) => { if (!p.beam) R.drawProjectile(ctx, p, G.snapshot ? G.snapshot.time : 0); });
    (G.orbits || []).forEach((o) => R.drawOrbit(ctx, o, G.snapshot ? G.snapshot.time : 0));
    // guest-local lightweight vfx
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    G.particles.forEach((p) => {
      const k = p.life / Math.max(.001, p.maxLife);
      ctx.globalAlpha = Math.max(0, k);
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
    });
    ctx.restore();
    G.rings.forEach((r) => {
      const k = r.life / r.maxLife;
      ctx.globalAlpha = Math.max(0, k) * .65;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.width;
      ctx.beginPath(); ctx.ellipse(r.x, r.y, r.r, r.r * .52, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 1;
    });
    G.texts.forEach((t) => {
      const k = t.life / t.maxLife;
      ctx.globalAlpha = Math.min(1, k * 2.5);
      ctx.font = `700 ${t.size}px "Bahnschrift", "Microsoft YaHei UI", sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(4,7,10,.65)';
      ctx.strokeText(t.text, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
      ctx.globalAlpha = 1;
    });
    if (cineByFighter.size) {
      G.fighters.forEach((f) => {
        const entry = cineByFighter.get(f.id);
        if (entry && !f.dead) R.drawCinematicAura(ctx, f, snap.time, entry, 'front');
      });
    }
    ctx.restore();
    }
    if (snap && snap.cinematic) R.drawCinematicFrame(ctx, G.cssW, G.cssH, snap.cinematic);
    if (G.flash > 0) {
      ctx.globalAlpha = G.flash;
      ctx.fillStyle = '#fff3c9';
      ctx.fillRect(0, 0, G.cssW, G.cssH);
      ctx.globalAlpha = 1;
    }
    ctx.restore();
    // v16: countdown entry splashes for the challenger's client.
    if (G.entry && G.entry.visible) {
      R.drawEntryOverlay(ctx, {
        w: G.cssW, h: G.cssH, time: G.entry.t,
        enter: G.entry.enter, exit: G.entry.exit,
        left: G.entry.left, right: G.entry.right,
        modeLabel: G.entry.modeLabel
      });
    }
  }

  function updateGuestHudThrottled() {
    const G = NET.guest;
    if (!G) return;
    if (G.hintTimer > 0) G.hintTimer -= 1;
    updateGuestHud();
  }
  let lastGuestHud = 0;
  function updateGuestHud(force) {
    const G = NET.guest;
    if (!G) return;
    const now = performance.now();
    if (!force && now - lastGuestHud < 90) return;
    lastGuestHud = now;
    const snap = G.snapshot;
    if (!snap) return;
    const timer = $('#gTimer');
    if (timer) {
      timer.textContent = U.formatTime(snap.timeLeft);
      timer.classList.toggle('low', snap.phase === 'fighting' && snap.timeLeft <= 20);
    }
    const sub = $('#gSub');
    if (sub) {
      const speed = snap.timeScale ? Math.round(snap.timeScale * 100) : 100;
      const flow = snap.cinematic && snap.cinematic.active ? `慢镜头 ${speed}%` : (snap.slowMode ? `慢速 ${speed}%` : '');
      sub.textContent = `${G.arena.name} · ${NET.latency ? '延迟 ' + NET.latency + 'ms' : 'P2P 同步'}${flow ? ' · ' + flow : ''}`;
    }
    const p1 = snap.fighters.find((f) => f.side === 'p1');
    const p2 = snap.fighters.find((f) => f.side === 'p2');
    [['p1', p1], ['p2', p2]].forEach(([side, f]) => {
      const card = $(`[data-gcard="${side}"]`);
      if (!card || !f) return;
      card.classList.toggle('is-dead', !!f.dead);
      const hp = card.querySelector('.hud-hp-fill');
      const sh = card.querySelector('.hud-shield-fill');
      if (hp) hp.style.width = Math.max(0, f.hp / f.maxHp * 100) + '%';
      if (sh) sh.style.width = Math.max(0, Math.min(1, f.shield / f.maxHp) * 100) + '%';
      const txt = card.querySelector('.hud-hp-text');
      if (txt) txt.textContent = `${Math.max(0, Math.ceil(f.hp))} / ${f.maxHp}`;
      const st = card.querySelector('.hud-status-row');
      if (st) {
        const chips = [];
        if (f.dead) chips.push('<span class="st-chip dead">倒地</span>');
        else {
          if (f.shield > 0) chips.push('<span class="st-chip shield">护盾 ' + Math.ceil(f.shield) + '</span>');
          if (f.invulnUntil > snap.time) chips.push('<span class="st-chip invuln">无敌</span>');
          if (f.stunUntil > snap.time) chips.push('<span class="st-chip stun">眩晕</span>');
          if (f.hasteUntil > snap.time) chips.push('<span class="st-chip haste">攻击↑</span>');
          if (f.speedUntil > snap.time) chips.push('<span class="st-chip speedBoost">速度↑</span>');
          if (f.boxerBurstUntil > snap.time) chips.push('<span class="st-chip haste">潜能爆发</span>');
          if (f.boxerUltUntil > snap.time) chips.push('<span class="st-chip ult">无终连打</span>');
          const guestChar = G.chars && G.chars[f.charId];
          if (guestChar && guestChar.mechanics && guestChar.mechanics.boxer) {
            const missing = U.clamp(1 - (f.hp || 0) / Math.max(1, f.maxHp || 1), 0, 1);
            if (missing > .01) chips.push('<span class="st-chip haste">命运 · 已损 ' + Math.round(missing * 100) + '%</span>');
          }
          if (guestChar && guestChar.mechanics && guestChar.mechanics.vector) {
            chips.push('<span class="st-chip ult">矢量维数 ×' + (f.vectorDim || 1) + '</span>');
            if (f.vectorUltUntil > snap.time) chips.push('<span class="st-chip ult">矢量升维</span>');
          }
          const rawDr = (Number(f.drStatic) || 0) + (f.drUntil > snap.time ? Number(f.drTimedAmount) || 0 : 0);
          if (rawDr > 0) chips.push('<span class="st-chip dr">减伤 ' + Math.round(D.drPercent(rawDr)) + '%</span>');
        }
        st.innerHTML = chips.join('');
      }
    });
    U.$$('[data-gslot]', $('#gameUI')).forEach((el) => {
      const slot = el.getAttribute('data-gslot');
      if (!p2) return;
      const cd = p2.cooldowns && p2.cooldowns[slot] || 0;
      // v15: when the host runs an awakened match, the tray must count down
      // against the awakened cooldown, not the base one.
      const p2Base = G.chars[p2.charId];
      const p2Def = p2.awaken && p2Base && D.characterHasAwaken(p2Base) ? D.awakenCharacter(p2Base) : p2Base;
      let base = slot === 'normal' ? Math.max(.2, 1 / Math.max(.2, (p2Def || {}).normal?.attackSpeed || 1)) : Number((p2Def?.skills[slot] || {}).cooldown) || 1;
      base *= 1 - U.clamp(Number(p2.cdrPct) || 0, 0, 75) / 100;
      if (slot === 'ultimate') base *= 1 - U.clamp(Number(p2.ultCdrPct) || 0, 0, 90) / 100;
      const ratio = U.clamp(cd / Math.max(.2, base), 0, 1);
      const fill = el.querySelector('.hs-cd');
      const text = el.querySelector('.hs-cd-text');
      if (fill) fill.style.height = ratio > 0 ? Math.max(6, ratio * 100) + '%' : '0%';
      if (text) text.textContent = cd > .06 ? cd.toFixed(cd >= 3 ? 0 : 1) : '';
      el.classList.toggle('is-cooling', cd > .06);
    });
    const ping = $('#gPing');
    if (ping) ping.textContent = NET.latency ? NET.latency + 'ms' : 'P2P';
    if (p2) {
      const cds = p2.dashCds || { left: p2.cooldowns?.dash || 0, right: p2.cooldowns?.dash || 0, down: p2.cooldowns?.dash || 0 };
      U.$$('[data-gdash-side]', $('#gameUI')).forEach((dashEl) => {
        const side = dashEl.getAttribute('data-gdash-side') || 'left';
        const cd = Number(cds[side]) || 0;
        dashEl.textContent = cd > .06 ? cd.toFixed(cd >= 3 ? 0 : 1) : '就绪';
        dashEl.classList.toggle('ready', cd <= .06);
      });
      const dimRow = $('[data-guest-vector-dim]');
      if (dimRow) {
        const b = dimRow.querySelector('b');
        if (b) b.textContent = '×' + (p2.vectorDim || 1);
        dimRow.classList.toggle('is-ult', !!(p2.vectorUltUntil > snap.time));
      }
    }
  }

  function sendGuestInput() {
    const G = NET.guest;
    if (!G || !NET.channel || NET.channel.readyState !== 'open') return;
    if (G.overlayOpen || G.hostPaused || G.resultShown) return;
    const controls = G.controls;
    const input = {
      left: !!G.keys[controls.left], right: !!G.keys[controls.right],
      up: !!G.keys[controls.up], down: !!G.keys[controls.down],
      jump: !!G.keys[controls.jump], normal: !!G.keys[controls.normal],
      skill1: !!G.keys[controls.skill1], skill2: !!G.keys[controls.skill2],
      ultimate: !!G.keys[controls.ultimate], dashLeft: !!G.keys[controls.dashLeft], dashRight: !!G.keys[controls.dashRight],
      pressed: Object.assign({}, G.pressed)
    };
    G.pressed = {};
    sendData({ type: 'input', input });
  }

  function showGuestCountdown(countdown) {
    const G = NET.guest;
    const el = $('#gCountdown');
    if (!el || !G) return;
    const n = Math.max(1, Math.ceil(countdown - .35));
    if (G.lastCount !== n) {
      el.hidden = false;
      el.querySelector('span').textContent = n;
      el.querySelector('small').textContent = n === 1 ? '最后一秒' : '准备';
      el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
      G.lastCount = n;
      U.Audio.play('count');
    }
    el.hidden = false;
  }
  function hideGuestCountdown() {
    const el = $('#gCountdown');
    if (el) el.hidden = true;
  }
  function guestAnnounce(title, sub, color) {
    const el = $('#gAnnounce');
    if (!el) return;
    el.innerHTML = `<div class="announce-inner"><span style="color:${color || 'var(--lime)'}">${U.esc(title)}</span>${sub ? `<small>${U.esc(sub)}</small>` : ''}</div>`;
    el.classList.remove('play'); void el.offsetWidth; el.classList.add('play');
    clearTimeout(NET.guestAnnounceTimer);
    NET.guestAnnounceTimer = setTimeout(() => { if (NET.guest) el.classList.remove('play'); }, 1400);
  }

  function guestHostPaused(paused) {
    const G = NET.guest;
    if (!G) return;
    G.hostPaused = !!paused;
    const el = $('#gHostPaused');
    if (el) el.hidden = !G.hostPaused;
  }

  function guestReceiveStateEventsOnly(events) {
    guestEvents(events);
  }

  function showGuestResult(force) {
    const G = NET.guest;
    if (!G || G.resultShown || !G.snapshot) return;
    if (!force) return;
    G.resultShown = true;
    const snap = G.snapshot;
    const win = snap.winner === 'enemy';
    const draw = snap.winner === 'draw';
    const s = (snap.statsById && snap.statsById.f_p2) || { damageDealt: 0, damageTaken: 0, healing: 0, kills: 0, casts: 0 };
    const layer = $('#gameModalLayer');
    if (!layer) return;
    layer.hidden = false;
    const p2 = G.chars[G.config.p2.charId];
    const used = Math.max(0, Math.round((snap.duration || 120) - snap.timeLeft));
    layer.innerHTML = `<div class="game-modal result-modal ${win ? 'is-win' : draw ? 'is-draw' : 'is-lose'}">
      <div class="result-crest">${draw ? '◇' : win ? '✦' : '✧'}</div>
      <div class="gm-kicker">联机 / ${win ? '你赢下了这场对战' : draw ? '平局' : '对手赢下了这场对战'}</div>
      <h2>${draw ? '平局' : win ? '胜利' : '失败'}</h2>
      <p class="gm-sub">${U.esc(snap.reason || '联机对战结束')}</p>
      <div class="result-fighter">${U.esc(p2 ? p2.name : 'P2')} <span>· 挑战者</span></div>
      <div class="result-stats">
        <div><span>造成伤害</span><b>${Math.round(s.damageDealt)}</b></div>
        <div><span>承受伤害</span><b>${Math.round(s.damageTaken)}</b></div>
        <div><span>治疗量</span><b>${Math.round(s.healing)}</b></div>
        <div><span>击杀</span><b>${s.kills}</b></div>
        <div><span>施放技能</span><b>${s.casts}</b></div>
        <div><span>对战时长</span><b>${U.formatTime(used)}</b></div>
      </div>
      <div class="gm-actions">
        <button class="btn primary lg" type="button" data-guest-action="exit">${U.icon('arrow-left')}离开联机房间</button>
      </div>
      <div class="gm-note">${U.esc(G.arena.name)} · ${NET.latency ? '延迟 ' + NET.latency + 'ms' : 'P2P 直连'}</div>
    </div>`;
    if (win) U.Audio.play('win'); else if (draw) U.Audio.play('close'); else U.Audio.play('lose');
  }

  function toggleGuestMenu() {
    const G = NET.guest;
    if (!G) return;
    if (G.overlayOpen) { closeGuestMenu(); return; }
    if (G.resultShown) return;
    G.overlayOpen = true;
    const layer = $('#gameModalLayer');
    if (!layer) return;
    layer.hidden = false;
    layer.innerHTML = `<div class="game-modal">
      <div class="gm-kicker">联机对战 / 1V1</div>
      <h2>联机对战不能暂停</h2>
      <p class="gm-sub">如果挑战者离开，房主会收到断开提示。请决定是否结束这场对战。</p>
      <div class="gm-actions">
        <button class="btn primary lg" type="button" data-guest-action="menu-resume">${U.icon('play')}继续对战</button>
        <button class="btn danger" type="button" data-guest-action="exit">${U.icon('close')}离开对战</button>
      </div>
      <div class="gm-note">Esc / P 也可以关闭此菜单</div>
    </div>`;
    layer.addEventListener('click', guestLayerClick);
  }
  function closeGuestMenu() {
    const G = NET.guest;
    if (!G) return;
    G.overlayOpen = false;
    const layer = $('#gameModalLayer');
    if (layer) { layer.hidden = true; layer.innerHTML = ''; layer.removeEventListener('click', guestLayerClick); }
  }
  function guestLayerClick(e) {
    const btn = e.target.closest('[data-guest-action]');
    if (!btn) return;
    const action = btn.getAttribute('data-guest-action');
    if (action === 'menu-resume') closeGuestMenu();
    else if (action === 'exit') guestExit(true);
    else if (action === 'sound') toggleSound();
  }
  function guestUiClick(e) {
    const btn = e.target.closest('[data-guest-action]');
    if (!btn) return;
    const action = btn.getAttribute('data-guest-action');
    if (action === 'sound') toggleSound();
    else if (action === 'menu') toggleGuestMenu();
    else if (action === 'exit') guestExit(true);
  }
  function toggleSound() {
    const enabled = U.Audio.isEnabled();
    U.Audio.setEnabled(!enabled);
    U.$$('[data-guest-action="sound"]').forEach((b) => { b.innerHTML = U.icon(!enabled ? 'sound' : 'mute'); });
    U.$$('[data-game-action="sound"]').forEach((b) => { b.innerHTML = U.icon(!enabled ? 'sound' : 'mute'); });
  }

  function guestDisconnected(message) {
    const G = NET.guest;
    if (!G || G.resultShown) return;
    G.overlayOpen = true;
    const layer = $('#gameModalLayer');
    if (!layer) return;
    layer.hidden = false;
    layer.innerHTML = `<div class="game-modal">
      <div class="gm-kicker">连接断开</div>
      <h2>连接断开</h2>
      <p class="gm-sub">${U.esc(message || '房主离开了，或者连接已断开。')}</p>
      <div class="gm-actions"><button class="btn primary lg" type="button" data-guest-action="exit">${U.icon('arrow-left')}返回准备开打</button></div>
    </div>`;
    layer.addEventListener('click', guestLayerClick);
  }

  function guestExit(sendLeave) {
    const G = NET.guest;
    if (!G) return;
    if (sendLeave && NET.channel && NET.channel.readyState === 'open') {
      try { NET.channel.send(JSON.stringify({ type: 'leave' })); } catch (_) {}
    }
    cancelAnimationFrame(G.raf);
    document.removeEventListener('keydown', G.keyHandler);
    document.removeEventListener('keyup', G.keyUpHandler);
    window.removeEventListener('blur', G.blurHandler);
    window.removeEventListener('resize', G.resizeHandler);
    $('#gameUI').removeEventListener('click', guestUiClick);
    const layer = $('#gameModalLayer');
    if (layer) { layer.hidden = true; layer.innerHTML = ''; layer.removeEventListener('click', guestLayerClick); }
    NET.guest = null;
    NET.inMatch = false;
    $('#gameRoot').hidden = true;
    document.body.classList.remove('in-game');
    $('#gameUI').innerHTML = '';
    $('#gameUI').classList.remove('is-entry');
    if (NET.channel) { try { NET.channel.close(); } catch (_) {} }
    NET.channel = null;
    NET.connected = false;
    if (NET.pc) { try { NET.pc.close(); } catch (_) {} }
    NET.pc = null;
    if (isHttp() && NET.code && NET.token) {
      try { navigator.sendBeacon('/api/room/leave', new Blob([JSON.stringify({ code: NET.code, token: NET.token })], { type: 'application/json' })); } catch (_) {}
    }
    NET.role = null; NET.code = null; NET.token = null;
    window.dispatchEvent(new CustomEvent('sf:online-state'));
    if (SF.App) SF.App.go('battle');
  }

  function init() {
    if (window.__sidebrawlOnlineInit) return;
    window.__sidebrawlOnlineInit = true;
    window.addEventListener('online', () => {});
  }

  function debug() {
    return {
      role: NET.role,
      code: NET.code,
      connected: NET.connected,
      connecting: NET.connecting,
      inMatch: NET.inMatch,
      channel: NET.channel ? NET.channel.readyState : null,
      pc: NET.pc ? NET.pc.connectionState : null,
      latency: NET.latency,
      error: NET.error,
      serverAvailable: NET.serverAvailable,
      guest: NET.guest ? {
        phase: NET.guest.snapshot ? NET.guest.snapshot.phase : null,
        fighters: NET.guest.fighters.map((f) => ({ id: f.id, x: Math.round(f.x), y: Math.round(f.y), hp: Math.round(f.hp), side: f.side })),
        lastSnapAt: NET.guest.lastSnapAt,
        overlay: NET.guest.overlayOpen,
        result: NET.guest.resultShown,
        arena: NET.guest.arena ? NET.guest.arena.name : null,
        hostPaused: !!NET.guest.hostPaused,
        entry: NET.guest.entry ? {
          t: +NET.guest.entry.t.toFixed(2),
          enter: +NET.guest.entry.enter.toFixed(2),
          exit: +NET.guest.entry.exit.toFixed(2),
          visible: NET.guest.entry.visible,
          left: NET.guest.entry.left.map((p) => ({ name: p.char.name, awaken: p.awaken })),
          right: NET.guest.entry.right.map((p) => ({ name: p.char.name, awaken: p.awaken }))
        } : null
      } : null
    };
  }

  SF.Online = {
    init, openLobby, getState, beforeLocalStart, disconnectRoom, debug
  };
})(window.SF);
