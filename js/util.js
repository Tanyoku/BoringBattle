/* ============================================================
   BORING FIGHT — utilities, storage, audio, modals
   ============================================================ */
window.SF = window.SF || {};
(function (SF) {
  'use strict';
  const D = SF.DATA;

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const rand = (min, max) => min + Math.random() * (max - min);
  const randInt = (min, max) => Math.floor(rand(min, max + 1));
  const choice = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const pad = (n, len) => String(n).padStart(len || 2, '0');
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clampRound = (v, step) => {
    step = step || 1;
    return Math.round(v / step) * step;
  };
  const formatNum = (n, digits) => {
    const v = Number(n) || 0;
    if (Math.abs(v) >= 10000) return (v / 1000).toFixed(1) + 'k';
    return digits ? v.toFixed(digits) : String(Math.round(v));
  };
  const formatTime = (sec) => {
    sec = Math.max(0, Math.ceil(sec));
    return Math.floor(sec / 60) + ':' + pad(sec % 60);
  };
  const formatDate = (ts) => {
    const d = new Date(ts || Date.now());
    return d.getFullYear() + '.' + pad(d.getMonth() + 1) + '.' + pad(d.getDate());
  };
  const debounce = (fn, wait) => {
    let timer = null;
    const wrapped = function (...args) {
      clearTimeout(timer);
      timer = setTimeout(() => fn.apply(this, args), wait);
    };
    wrapped.cancel = () => clearTimeout(timer);
    wrapped.flush = function (...args) { clearTimeout(timer); fn.apply(this, args); };
    return wrapped;
  };
  const throttle = (fn, wait) => {
    let last = 0, timer = null;
    return function (...args) {
      const now = performance.now();
      const remain = wait - (now - last);
      if (remain <= 0) {
        last = now;
        fn.apply(this, args);
      } else {
        clearTimeout(timer);
        timer = setTimeout(() => { last = performance.now(); fn.apply(this, args); }, remain);
      }
    };
  };
  const shuffle = (arr) => {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };

  const icon = (name, cls) => `<svg class="icon ${cls || ''}" aria-hidden="true"><use href="#i-${name}"></use></svg>`;

  /* Keyboard display -------------------------------------------------- */
  const KEY_LABELS = {
    ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓',
    ShiftLeft: '左Shift', ShiftRight: '右Shift', ControlLeft: '左Ctrl', ControlRight: '右Ctrl',
    AltLeft: '左Alt', AltRight: '右Alt', Space: '空格', Enter: '回车', Escape: 'Esc', Tab: 'Tab',
    Backspace: '退格', Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']',
    Backslash: '\\', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/',
    CapsLock: '大写', PageUp: '上页', PageDown: '下页', Home: 'Home', End: 'End', Insert: '插入', Delete: '删除'
  };
  function keyLabel(code) {
    if (!code) return '未绑定';
    if (KEY_LABELS[code]) return KEY_LABELS[code];
    if (code.indexOf('Key') === 0) return code.slice(3);
    if (code.indexOf('Digit') === 0) return code.slice(5);
    if (code.indexOf('Numpad') === 0) return '小键盘 ' + code.slice(6);
    if (code.indexOf('F') === 0 && /^F\d+$/.test(code)) return code;
    return code.replace(/(Left|Right)$/, (m) => (m === 'Left' ? ' 左' : ' 右'));
  }
  function keyNameForCapture(e) {
    if (['ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'MetaLeft', 'MetaRight'].includes(e.code)) return e.code;
    if (['Escape', 'Tab'].includes(e.code)) return e.code;
    return e.code;
  }
  function captureKey(onCapture, onCancel) {
    const previous = document.activeElement;
    const overlay = document.createElement('div');
    overlay.className = 'key-capture';
    overlay.innerHTML = `<div class="key-capture-box"><span>请按下要绑定的按键</span><b>按 Esc 取消</b><small>同一控制方案中的按键不能重复</small></div>`;
    document.body.appendChild(overlay);
    const handler = (e) => {
      e.preventDefault();
      e.stopPropagation();
      cleanup();
      if (e.code === 'Escape') { if (onCancel) onCancel(); }
      else onCapture(e.code);
    };
    const cleanup = () => {
      window.removeEventListener('keydown', handler, true);
      overlay.remove();
      if (previous && previous.focus) try { previous.focus(); } catch (_) {}
    };
    window.addEventListener('keydown', handler, true);
    overlay.addEventListener('mousedown', (e) => {
      if (e.target === overlay) { cleanup(); if (onCancel) onCancel(); }
    });
    return cleanup;
  }

  /* Trait helpers ----------------------------------------------------- */
  function modsHTML(mods, options) {
    const opts = options || {};
    if (!mods || !mods.length) {
      return `<span class="mod-empty">${opts.empty || '尚未添加特性'}</span>`;
    }
    return `<span class="modifier-list">${mods.map((m, i) => {
      const t = D.TRAIT_MAP[m.id];
      if (!t) return '';
      return `<span class="trait-tag" style="--trait:${t.color}" title="${esc(t.name)}: ${esc(t.desc)}">
        <span class="ti">${esc(t.glyph)}</span><span><b>${esc(t.name)}</b>${t.noValue ? '' : ` <em>${esc(D.traitValueLabel(m))}</em>`}</span>
        ${opts.removable ? `<button type="button" class="rm" data-remove-mod="${i}" aria-label="移除${esc(t.name)}">×</button>` : ''}
      </span>`;
    }).join('')}</span>`;
  }

  function traitTagsHTML(mods, opts) {
    if (!mods || !mods.length) return '';
    return mods.map((m) => {
      const t = D.TRAIT_MAP[m.id];
      if (!t) return '';
      return `<span class="trait-tag" style="--trait:${t.color}"><span class="ti">${esc(t.glyph)}</span><span><b>${esc(t.name)}</b>${t.noValue && t.id !== 'refresh' ? '' : ` <em>${esc(D.traitValueLabel(m, opts))}</em>`}</span></span>`;
    }).join('');
  }

  function traitModControlsHTML(m, t, opts) {
    opts = opts || {};
    const kind = opts.kind === 'relic' ? 'relic' : 'fighter';
    const group = opts.group || '';
    const index = opts.index;
    const valueAttr = kind === 'relic' ? 'data-relic-mod-value' : 'data-mod-value';
    const durationAttr = kind === 'relic' ? 'data-relic-mod-duration' : 'data-mod-duration';
    const owner = kind === 'relic' ? `data-index="${index}"` : `data-group="${group}" data-index="${index}"`;
    const unit = t.unit || '';
    const val = Number(m.value) || 0;
    const timed = t.durationMode === 'timed';
    const permanent = !!opts.permanent;
    if (t.id === 'refresh') {
      const targetAttr = kind === 'relic' ? 'data-relic-mod-target' : 'data-mod-target';
      const targets = D.refreshTargets(m);
      const picks = D.REFRESH_SKILLS.map((s) => `<label class="refresh-pick"><input type="checkbox" ${targetAttr} ${owner} value="${s.id}" ${targets.includes(s.id) ? 'checked' : ''}>${s.name}</label>`).join('');
      return `<div class="mod-controls refresh-controls"><div class="refresh-picks">${picks}</div>${permanent ? '<span class="mod-mode">需要触发</span>' : ''}</div>`;
    }
    let controls = '';
    if (!t.noValue) {
      controls += `<label class="mod-param"><span>${esc(t.paramLabel || '数值')}</span><span class="mod-value"><input type="number" ${valueAttr} ${owner} min="${t.min}" max="${t.max}" step="${t.step || 1}" value="${val}" inputmode="decimal"><em>${esc(unit)}</em></span></label>`;
    }
    if (timed && !permanent) {
      controls += `<label class="mod-param mod-duration"><span>${esc(t.durationLabel || '持续时间')}</span><span class="mod-value"><input type="number" ${durationAttr} ${owner} min="${t.durationMin}" max="${t.durationMax}" step="${t.durationStep || .5}" value="${D.traitDuration(m)}" inputmode="decimal"><em>s</em></span></label>`;
    } else if (permanent) {
      const staticTimed = ['dr', 'haste', 'speedBoost'].includes(t.id);
      const label = timed ? (staticTimed ? '常驻' : '需要触发') : (t.stat || t.noValue ? '常驻' : D.traitModeLabel(t));
      controls += `<span class="mod-mode" title="${permanent ? '常驻来源忽略额外持续时间' : '该特性的生效方式'}">${esc(label)}</span>`;
    } else {
      controls += `<span class="mod-mode" title="该特性的生效方式">${esc(D.traitModeLabel(t))}</span>`;
    }
    return `<div class="mod-controls">${controls}${t.id === 'dr' ? `<em class="mod-effective" data-mod-effective>${esc(D.traitEffectiveHint(m))}</em>` : ''}</div>`;
  }

  /* Storage ----------------------------------------------------------- */
  const storageAvailable = (() => {
    try {
      const k = '__sb_test__';
      localStorage.setItem(k, '1');
      localStorage.removeItem(k);
      return true;
    } catch (_) { return false; }
  })();

  function loadProject() {
    if (!storageAvailable) return { project: D.sampleProject(), fromStorage: false, error: '此浏览器已禁用本地存储，本次改动不会被保存。' };
    try {
      const txt = localStorage.getItem(D.STORAGE_KEY);
      if (!txt) return { project: D.sampleProject(), fromStorage: false };
      const raw = JSON.parse(txt);
      const project = D.normalizeProject(raw);
      // Persist a one-time migration (new stages, retuned skills, new
      // materials) so it is not replayed over later edits on every load.
      if (Number(raw.version) !== D.VERSION) {
        try { saveProject(project); } catch (_) {}
      }
      return { project, fromStorage: true };
    } catch (err) {
      return { project: D.sampleProject(), fromStorage: false, error: '无法读取本地项目，已改为加载示例项目。' };
    }
  }

  function saveProject(project) {
    project.updatedAt = Date.now();
    if (!storageAvailable) throw new Error('本地存储不可用');
    localStorage.setItem(D.STORAGE_KEY, JSON.stringify(project));
    return true;
  }

  function clearProject() {
    if (!storageAvailable) return;
    localStorage.removeItem(D.STORAGE_KEY);
  }

  /* Files ------------------------------------------------------------- */
  function downloadFile(name, content, type) {
    const blob = new Blob([content], { type: type || 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }
  function readFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('无法读取文件'));
      reader.readAsText(file, 'utf-8');
    });
  }
  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext !== false) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (_) {}
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (_) { return false; }
  }

  /* Toast ------------------------------------------------------------- */
  function toast(message, type, ms) {
    const root = $('#toastRoot');
    if (!root) return;
    const node = document.createElement('div');
    node.className = 'toast ' + (type || '');
    node.innerHTML = `<span class="toast-mark"></span><span>${esc(message)}</span>`;
    root.appendChild(node);
    const life = ms || (type === 'error' ? 4200 : 2800);
    setTimeout(() => {
      node.classList.add('out');
      setTimeout(() => node.remove(), 260);
    }, life);
    while (root.children.length > 4) root.firstElementChild.remove();
  }

  /* Modals ------------------------------------------------------------ */
  let activeModal = null;
  function openModal(opts) {
    const root = $('#modalRoot');
    if (!root) return null;
    closeModal(true);
    root.hidden = false;
    document.body.classList.add('is-modal-open');
    const sizeClass = opts.size === 'sm' ? 'sm' : opts.size === 'lg' ? 'lg' : opts.size === 'xl' ? 'xl' : '';
    const bodyClass = opts.flush ? 'modal-body flush' : 'modal-body';
    root.innerHTML = `
      <div class="modal ${sizeClass}" role="dialog" aria-modal="true" aria-label="${esc(opts.title || '对话框')}">
        <div class="modal-head">
          <div><h3>${esc(opts.title || '')}</h3>${opts.subtitle ? `<p>${opts.subtitle}</p>` : ''}</div>
          <button class="icon-btn modal-close" type="button" data-modal-close aria-label="关闭">${icon('close')}</button>
        </div>
        <div class="${bodyClass}">${opts.body || ''}</div>
        ${opts.footer ? `<div class="modal-foot">${opts.footer}</div>` : ''}
      </div>`;
    activeModal = { root, opts };
    const close = (result) => {
      if (!activeModal) return;
      root.hidden = true;
      root.innerHTML = '';
      document.body.classList.remove('is-modal-open');
      activeModal = null;
      if (opts.onClose) opts.onClose(result);
      window.dispatchEvent(new CustomEvent('sf:modal-close'));
    };
    activeModal.close = close;
    root.querySelectorAll('[data-modal-close]').forEach((b) => b.addEventListener('click', () => close()));
    if (!opts.noBackdropClose) {
      root.addEventListener('mousedown', (e) => {
        if (e.target === root) close();
      }, { once: true });
    }
    if (opts.onMount) opts.onMount(root, close);
    const firstInput = root.querySelector('input:not([type="hidden"]), select, textarea');
    if (firstInput) setTimeout(() => { try { firstInput.focus(); } catch (_) {} }, 60);
    return { root, close };
  }
  function closeModal(silent) {
    if (!activeModal) return;
    const root = activeModal.root;
    const opts = activeModal.opts;
    const close = activeModal.close;
    activeModal = null;
    root.hidden = true;
    root.innerHTML = '';
    document.body.classList.remove('is-modal-open');
    if (!silent && opts && opts.onClose) opts.onClose();
  }
  function confirmDialog(opts) {
    return new Promise((resolve) => {
      let resolved = false;
      const done = (v) => { if (!resolved) { resolved = true; resolve(v); } };
      const m = openModal({
        title: opts.title || '确认操作',
        subtitle: opts.message || '',
        size: 'sm',
        body: opts.extra || '',
        footer: `${opts.cancelLabel ? `<button type="button" class="btn ghost" data-confirm-cancel>${esc(opts.cancelLabel)}</button>` : '<button type="button" class="btn ghost" data-confirm-cancel>取消</button>'}
          <button type="button" class="btn ${opts.danger ? 'coral' : 'primary'}" data-confirm-ok>${esc(opts.confirmLabel || '确定')}</button>`,
        onMount(root, close) {
          root.querySelector('[data-confirm-ok]').addEventListener('click', () => { done(true); close(); });
          root.querySelector('[data-confirm-cancel]').addEventListener('click', () => { done(false); close(); });
        },
        onClose() { done(false); }
      });
      if (!m) resolve(false);
    });
  }
  function traitPicker(opts) {
    let close = () => {};
    const mode = opts.mode || 'active';
    const allow = D.TRAITS.filter((t) => t.contexts.indexOf(mode) !== -1);
    const categories = [
      { id: 'all', name: '全部', filter: () => true },
      { id: 'stat', name: '常驻属性', filter: (t) => !!t.stat },
      { id: 'shot', name: '弹道 / 维度', filter: (t) => ['vectorDim', 'normalShots', 'skillShots', 'pierce'].includes(t.id) },
      { id: 'combat', name: '战斗效果', filter: (t) => !t.stat },
      { id: 'terrain', name: '地形改变', filter: (t) => ['break', 'create'].includes(t.id) }
    ];
    let cat = 'all';
    let q = '';
    const render = (root) => {
      const grid = root.querySelector('[data-trait-grid]');
      if (!grid) return;
      const list = allow.filter((t) => {
        const c = categories.find((x) => x.id === cat);
        const matchesCat = c ? c.filter(t) : true;
        const matchesQ = !q || (t.name + t.desc + t.id).toLowerCase().includes(q);
        return matchesCat && matchesQ;
      });
      grid.innerHTML = list.length ? list.map((t) => {
        const isAlready = (opts.existing || []).includes(t.id);
        return `<button type="button" class="trait-card" data-pick-trait="${t.id}" style="--trait:${t.color}">
          <span class="tc-top"><span class="tc-glyph">${esc(t.glyph)}</span>${isAlready ? '<span class="tc-added">已添加</span>' : ''}</span>
          <strong>${esc(t.name)}</strong>
          <small>${esc(t.desc)}</small>
          <span class="tc-meta">${t.id === 'refresh' ? '选择刷新目标' : t.noValue ? '开关' : '默认 ' + esc(t.value + (t.unit || '')) + (t.id === 'dr' ? ' · 实际 ' + Math.round(D.drPercent(t.value)) + '%' : '') + (t.durationMode === 'timed' ? ' · 持续 ' + t.duration + 's' : t.durationMode === 'inherent' ? ' · 数值即持续时间' : '')}</span>
        </button>`;
      }).join('') : `<div class="empty" style="grid-column:1/-1"><span class="em-icon">${icon('spark')}</span><strong>没有匹配的特性</strong><p>换个分类或关键词试试。</p></div>`;
      grid.querySelectorAll('[data-pick-trait]').forEach((b) => {
        b.addEventListener('click', () => {
          const t = D.TRAIT_MAP[b.getAttribute('data-pick-trait')];
          close();
          if (opts.onPick) opts.onPick(t);
        });
      });
    };
    openModal({
      title: opts.title || '添加特性',
      subtitle: opts.subtitle || '选择一个特性，之后可以微调数值。',
      size: 'lg',
      body: `<div class="trait-picker-head">
          <div class="picker-cats">${categories.map((c) => `<button type="button" class="${c.id === cat ? 'is-active' : ''}" data-cat="${c.id}">${c.name}</button>`).join('')}</div>
          <label class="picker-search">${icon('target')}<input type="text" placeholder="搜索特性…" data-trait-q></label>
        </div>
        <div class="trait-picker-grid" data-trait-grid></div>`,
      onMount(root, close2) {
        close = close2;
        render(root);
        root.querySelectorAll('[data-cat]').forEach((b) => b.addEventListener('click', () => {
          cat = b.getAttribute('data-cat');
          root.querySelectorAll('[data-cat]').forEach((x) => x.classList.toggle('is-active', x === b));
          render(root);
        }));
        const input = root.querySelector('[data-trait-q]');
        input.addEventListener('input', () => { q = input.value.trim().toLowerCase(); render(root); });
      }
    });
  }

  /* Audio ------------------------------------------------------------- */
  const Audio = (() => {
    let ctx = null;
    let master = null;
    let enabled = true;
    let noiseBuf = null;
    function ensure() {
      if (ctx) return ctx;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.19;
      master.connect(ctx.destination);
      const len = ctx.sampleRate * .5;
      noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      return ctx;
    }
    function resume() {
      const c = ensure();
      if (c && c.state === 'suspended') c.resume().catch(() => {});
    }
    function tone(freq, dur, type, vol, slide, delay) {
      if (!enabled) return;
      const c = ensure();
      if (!c) return;
      const t0 = c.currentTime + (delay || 0);
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(Math.max(.0002, vol == null ? .12 : vol), t0 + .008);
      g.gain.exponentialRampToValueAtTime(.0001, t0 + dur);
      osc.connect(g);
      g.connect(master);
      osc.start(t0);
      osc.stop(t0 + dur + .02);
    }
    function noise(dur, vol, freq, type) {
      if (!enabled) return;
      const c = ensure();
      if (!c) return;
      const t0 = c.currentTime;
      const src = c.createBufferSource();
      src.buffer = noiseBuf;
      const filter = c.createBiquadFilter();
      filter.type = type || 'bandpass';
      filter.frequency.value = freq || 1200;
      filter.Q.value = .7;
      const g = c.createGain();
      g.gain.setValueAtTime(vol == null ? .16 : vol, t0);
      g.gain.exponentialRampToValueAtTime(.0001, t0 + dur);
      src.connect(filter); filter.connect(g); g.connect(master);
      src.start(t0); src.stop(t0 + dur + .02);
    }
    const play = (name) => {
      if (!enabled) return;
      try {
        switch (name) {
          case 'click': tone(480, .04, 'triangle', .03, -60); break;
          case 'nav': tone(300, .08, 'sine', .035, 80); break;
          case 'jump': tone(340, .11, 'triangle', .055, 180); break;
          case 'doubleJump': tone(460, .1, 'triangle', .05, 220); break;
          case 'dash': tone(170, .14, 'sawtooth', .045, 260); noise(.1, .04, 1800); break;
          case 'attack': noise(.08, .05, 900); tone(210, .06, 'square', .025, -40); break;
          case 'hit': noise(.09, .11, 1000); tone(120, .1, 'square', .06, -30); break;
          case 'heavy': noise(.16, .16, 500); tone(70, .18, 'sawtooth', .08, -20); break;
          case 'skill': tone(300, .15, 'sine', .06, 280); tone(600, .12, 'triangle', .03, 160); break;
          case 'ult': tone(80, .5, 'sawtooth', .08, 70); tone(420, .45, 'sine', .06, 380); noise(.35, .06, 600); break;
          case 'heal': tone(520, .2, 'sine', .06, 180); tone(780, .25, 'sine', .035, 160, .05); break;
          case 'shield': tone(280, .2, 'triangle', .05, 150); tone(420, .18, 'sine', .035, 100, .03); break;
          case 'terrain': noise(.18, .08, 300); tone(90, .2, 'square', .05, -25); break;
          case 'hurt': tone(160, .12, 'sawtooth', .04, -50); break;
          case 'ko': noise(.35, .15, 300); tone(150, .4, 'sawtooth', .07, -110); tone(80, .5, 'sine', .08, -40); break;
          case 'count': tone(460, .07, 'square', .035); break;
          case 'go': tone(620, .16, 'square', .05, 180); break;
          case 'slowmo': tone(118, .55, 'sine', .045, 42); tone(236, .4, 'triangle', .018, -60, .04); noise(.28, .025, 420, 'lowpass'); break;
          case 'win': [392, 523, 659, 784].forEach((f, i) => tone(f, .35, 'triangle', .055, 10, i * .1)); break;
          case 'lose': [330, 294, 247, 196].forEach((f, i) => tone(f, .3, 'sine', .05, -10, i * .12)); break;
          case 'pick': tone(700, .06, 'triangle', .03, 80); break;
          case 'close': tone(380, .05, 'sine', .025, -60); break;
          default: break;
        }
      } catch (_) {}
    };
    return {
      play,
      resume,
      setEnabled(v) { enabled = !!v; if (enabled) resume(); },
      isEnabled() { return enabled; }
    };
  })();

  /* DOM helpers ------------------------------------------------------- */
  function setLoading(button, loading, label) {
    if (!button) return;
    if (loading) {
      button.dataset.original = button.innerHTML;
      button.disabled = true;
      button.innerHTML = `<span class="tiny">${label || '处理中…'}</span>`;
    } else {
      button.disabled = false;
      if (button.dataset.original) button.innerHTML = button.dataset.original;
    }
  }
  function on(el, ev, fn, opts) { if (el) el.addEventListener(ev, fn, opts); }
  function delegate(root, selector, ev, fn) {
    if (!root) return;
    root.addEventListener(ev, (e) => {
      const found = e.target.closest(selector);
      if (found && root.contains(found)) fn(e, found);
    });
  }

  SF.Util = {
    $, $$, clamp, lerp, rand, randInt, choice, pad, esc, clampRound, formatNum, formatTime, formatDate,
    debounce, throttle, shuffle, icon, keyLabel, keyNameForCapture, captureKey,
    modsHTML, traitTagsHTML, traitModControlsHTML, storageAvailable, loadProject, saveProject, clearProject,
    downloadFile, readFile, copyText, toast, openModal, closeModal, confirmDialog, traitPicker,
    Audio, setLoading, on, delegate
  };
  SF.Audio = Audio;
})(window.SF);
