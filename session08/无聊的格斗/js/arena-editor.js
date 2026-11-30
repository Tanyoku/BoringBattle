/* ============================================================
   BORING FIGHT — terrain / stage editor
   ============================================================ */
window.SF = window.SF || {};
(function (SF) {
  'use strict';
  const D = SF.DATA;
  const U = SF.Util;
  const R = SF.Render;
  const $ = U.$;
  const T = D.TILE;

  const state = {
    tool: 'brush',
    selectedMaterialId: 'plate',
    brushSize: 1,
    spawnTarget: 'p1',
    hover: null,
    rect: null,
    painting: false,
    pendingSnapshot: null,
    undo: [],
    redo: [],
    active: false,
    raf: 0,
    lastFrame: 0,
    canvas: null,
    ctx: null,
    viewW: 0,
    viewH: 0,
    view: null,
    observer: null,
    bound: false,
    pointerId: null
  };
  const DEFAULT_IDS = ['ground', 'plate', 'glass', 'ice', 'spring', 'pad', 'spike', 'moss', 'goo', 'conveyor', 'temp'];

  const root = () => $('#arenaRoot');
  const project = () => SF.App.project;
  const arena = () => {
    const p = project();
    let a = p.arenas.find((x) => x.id === (p.ui.activeArenaId));
    if (!a) { a = p.arenas[0]; p.ui.activeArenaId = a.id; }
    return a;
  };
  const matById = (id) => project().materials.find((m) => m.id === id);

  function toolHint() {
    if (state.tool === 'spawn') return `点击画布放置 ${state.spawnTarget.toUpperCase()} 出生点`;
    if (state.tool === 'erase') return '拖动擦除地形';
    if (state.tool === 'rect') return '拖出方框，松开填充';
    return '拖动绘制选中的地形';
  }

  /* ------------------------------- render ------------------------------- */
  function render() {
    const mount = root();
    if (!mount) return;
    const p = project();
    const a = arena();
    const selected = matById(state.selectedMaterialId) || p.materials.find((m) => !m.hidden) || p.materials[0];
    state.selectedMaterialId = selected.id;
    const effect = D.EFFECT_MAP[selected.effect] || D.EFFECT_MAP.none;
    const tilesCount = a.tiles.flat().filter(Boolean).length;
    const undoDisabled = state.undo.length === 0;
    const redoDisabled = state.redo.length === 0;

    mount.innerHTML = `
      <div class="arena-page">
        <div class="page-head">
          <div class="page-head-copy">
            <span class="kicker">${U.icon('map')} 场地 / 场地编辑器</span>
            <h1 class="page-title"><span id="arenaTitleText">${U.esc(a.name)}</span><span class="count-tag">${p.arenas.length} 个场地</span></h1>
            <p class="page-desc">绘制地面、放置平台和出生点，再给地面加上特殊效果。</p>
          </div>
          <div class="page-actions">
            <button class="btn ghost" type="button" data-action="duplicate-arena">${U.icon('copy')}复制场地</button>
            <button class="btn outline" type="button" data-action="new-arena">${U.icon('plus')}新建场地</button>
            <button class="btn primary" type="button" data-action="test-arena">${U.icon('play')}在这里战斗</button>
          </div>
        </div>

        <div class="arena-workspace">
          <div class="arena-main">
            <section class="card stage-card">
              <div class="stage-topbar">
                <div class="arena-tabs">
                  ${p.arenas.map((ar) => `<button type="button" class="arena-tab ${ar.id === a.id ? 'is-active' : ''}" data-arena-tab="${ar.id}"><span class="at-dot"></span>${U.esc(ar.name)}${p.lobby.arenaId === ar.id ? ' <span class="badge lime" style="height:16px;font-size:7px;padding:0 4px">战斗</span>' : ''}</button>`).join('')}
                </div>
                <div class="stage-actions">
                  <button class="icon-btn sm" type="button" data-action="undo" title="撤销 Ctrl+Z" ${undoDisabled ? 'disabled' : ''}>${U.icon('undo')}</button>
                  <button class="icon-btn sm" type="button" data-action="redo" title="重做 Ctrl+Shift+Z" ${redoDisabled ? 'disabled' : ''}>${U.icon('redo')}</button>
                  <span class="divider"></span>
                  <button class="icon-btn sm" type="button" data-action="focus-spawn" title="重置出生点">${U.icon('pin')}</button>
                  <button class="icon-btn sm" type="button" data-action="delete-arena" title="删除这个场地">${U.icon('trash')}</button>
                </div>
              </div>
              <div class="stage-canvas-wrap">
                <canvas id="arenaCanvas" class="stage-canvas" aria-label="地形编辑画布"></canvas>
                <div class="stage-overlay">
                  <span class="stage-chip"><span class="dot"></span><b id="arenaHoverCoord">--</b></span>
                  <span class="stage-chip" id="arenaHoverMat">${U.esc(selected.name)}</span>
                  <span class="stage-chip" id="arenaHintChip">${U.icon('brush')} ${toolHint()}</span>
                </div>
                <div class="stage-zoom"><span class="stage-chip">画布自动缩放 · 48px 一格</span></div>
              </div>
              <div class="stage-toolbar">
                <div class="tool-group">
                  <button type="button" class="tool-btn ${state.tool === 'brush' ? 'is-active' : ''}" data-tool="brush" title="画笔 B">${U.icon('brush')}画笔</button>
                  <button type="button" class="tool-btn ${state.tool === 'rect' ? 'is-active' : ''}" data-tool="rect" title="矩形 R">${U.icon('square')}矩形</button>
                  <button type="button" class="tool-btn ${state.tool === 'erase' ? 'is-active' : ''}" data-tool="erase" title="橡皮 E">${U.icon('eraser')}橡皮</button>
                  <button type="button" class="tool-btn ${state.tool === 'spawn' ? 'is-active' : ''}" data-tool="spawn" title="出生点 P">${U.icon('pin')}出生点</button>
                </div>
                <div class="tool-group">
                  <div class="size-picks" title="画笔大小">
                    ${[1, 2, 3].map((n) => `<button type="button" class="${state.brushSize === n ? 'is-active' : ''}" data-brush-size="${n}">${n}×</button>`).join('')}
                  </div>
                </div>
                ${state.tool === 'spawn' ? `
                  <div class="seg" style="height:32px">
                    ${['p1', 'p2', 'e2', 'e3'].map((s) => `<button type="button" class="${state.spawnTarget === s ? 'is-active' : ''}" data-spawn-target="${s}">${s.toUpperCase()}</button>`).join('')}
                  </div>` : ''}
                <div class="selected-material-chip">
                  <span class="swatch" style="background:${U.esc(selected.color)};box-shadow:inset 0 3px 0 ${U.esc(selected.topColor)}"></span>
                  <span><b>${U.esc(selected.name)}</b> · ${U.esc(effect.name)}${selected.effectValue && effect.unit ? ` ${U.esc(selected.effectValue)}${U.esc(effect.unit)}` : ''}</span>
                </div>
                <div class="toolbar-stat">
                  <span><b>${a.width}×${a.height}</b> 格</span>
                  <span><b>${tilesCount}</b> 格地形</span>
                  <span><b>${a.tiles.flat().filter((x) => x === 'temp').length}</b> 个临时平台</span>
                </div>
              </div>
            </section>

            <div class="arena-meta-grid">
              <section class="card arena-info-card">
                <div class="arena-info-head">
                  <div><h3>场地信息</h3><p>名字、背景，以及它在战斗中的出场位置</p></div>
                  <button class="btn sm ${p.lobby.arenaId === a.id ? 'outline' : 'primary'}" type="button" data-action="set-lobby-arena">${p.lobby.arenaId === a.id ? U.icon('check') + '已设为战斗场地' : '设为战斗场地'}</button>
                </div>
                <div class="stack" style="gap:13px">
                  <div class="field-grid">
                    <label class="field"><span>场地名字</span><input class="input" data-arena-field="name" maxlength="18" value="${U.esc(a.name)}"></label>
                    <label class="field"><span>副标题 / 地点</span><input class="input" data-arena-field="subtitle" maxlength="30" value="${U.esc(a.subtitle || '')}"></label>
                  </div>
                  <div class="field">
                    <span class="field-label">背景氛围</span>
                    <div class="bg-choices">
                      ${D.BACKGROUNDS.map((b) => `<button type="button" class="bg-card ${a.background === b.id ? 'is-active' : ''}" data-bg="${b.id}"><span class="bg-thumb ${b.id}"></span><span><b>${U.esc(b.name)}</b><small>${U.esc(b.desc.slice(0, 14))}…</small></span></button>`).join('')}
                    </div>
                  </div>
                  <label class="field"><span>设计备注</span><textarea class="textarea" data-arena-field="note" rows="2" maxlength="180" placeholder="这个场地的节奏或打法…">${U.esc(a.note || '')}</textarea></label>
                  <label class="field"><span>标签 <span class="field-hint">用逗号分隔</span></span><input class="input" data-arena-field="tags" value="${U.esc((a.tags || []).join(', '))}" placeholder="多层, 冰面, 弹跳"></label>
                </div>
              </section>

              <section class="card spawn-card">
                <div class="arena-info-head">
                  <div><h3>出生点</h3><p>点一行，再点地形放置</p></div>
                  <button class="icon-btn sm" type="button" data-action="focus-spawn" title="自动重置到地面">${U.icon('refresh')}</button>
                </div>
                <div class="spawn-list">
                  ${[
                    { id: 'p1', label: 'P1 玩家 1', cls: 'p1' },
                    { id: 'p2', label: 'P2 玩家 2 / 对手', cls: '' },
                    { id: 'e2', label: 'E2 敌人', cls: 'e' },
                    { id: 'e3', label: 'E3 敌人', cls: 'e' }
                  ].map((s) => {
                    const pos = a.spawns[s.id] || { x: 0, y: 0 };
                    return `<div class="spawn-row">
                      <span class="spawn-key ${s.cls}">${s.id.toUpperCase()}</span>
                      <span>${s.label}</span>
                      <span class="spawn-coord">${Number(pos.x).toFixed(1)} · ${Number(pos.y).toFixed(1)}</span>
                      <button type="button" class="spawn-place" data-place-spawn="${s.id}">放置</button>
                    </div>`;
                  }).join('')}
                </div>
                <div class="spawn-hint">${U.icon('spark')}<span>出生点坐标以格为单位，Y 是角色脚底的位置。不同模式会从不同标记入场；对决模式优先使用 P1 和 P2。</span></div>
              </section>
            </div>
          </div>

          <aside class="arena-side">
            <section class="card material-panel">
              <div class="material-head">
                <div><h3>地面材料</h3><p>点一下选用画笔；铅笔图标可以编辑材料</p></div>
                <button class="icon-btn sm" type="button" data-action="add-material" title="添加自定义材料">${U.icon('plus')}</button>
              </div>
              <div class="material-list">
                ${p.materials.filter((m) => !m.hidden).map((m) => {
                  const ef = D.EFFECT_MAP[m.effect] || D.EFFECT_MAP.none;
                  return `<button type="button" class="material-card ${m.id === state.selectedMaterialId ? 'is-active' : ''}" data-mat="${m.id}">
                    <span class="mat-swatch" style="--mat-body:${U.esc(m.color)};--mat-top:${U.esc(m.topColor)}"><span class="mat-glyph">${U.esc(m.glyph || '·')}</span></span>
                    <span class="material-copy"><b>${U.esc(m.name)}</b><span>${m.oneWay ? '<em>单向</em>' : ''}${m.destructible ? '<em>可破坏</em>' : ''} ${ef.id === 'none' ? '普通地形' : U.esc(ef.name) + (m.effectValue ? ' ' + m.effectValue : '')}</span></span>
                    <span class="material-edit" data-edit-mat="${m.id}" title="编辑材料">${U.icon('edit')}</span>
                  </button>`;
                }).join('')}
              </div>
              <button class="material-add" type="button" data-action="add-material">${U.icon('plus')}新建材料</button>
            </section>

            <section class="card arena-tip-card">
              <h4>${U.icon('spark')}布局建议</h4>
              <p>平台间距取角色跳跃高度的 1.2–1.6 倍。主战场上方放单向平台，底层放钉刺或弹簧，让移动路线更清楚。</p>
              <div class="shortcut-list">
                <div class="shortcut-line"><span class="keycap"><b>B</b></span>画笔 <span class="keycap"><b>R</b></span>矩形</div>
                <div class="shortcut-line"><span class="keycap"><b>E</b></span>橡皮 <span class="keycap"><b>P</b></span>出生点</div>
                <div class="shortcut-line"><span class="keycap"><b>Ctrl</b> + <b>Z</b></span>撤销 <span class="keycap"><b>Shift</b></span>重做</div>
              </div>
            </section>
          </aside>
        </div>
      </div>`;

    bindOnce();
    setupCanvas();
    updateUndoUI();
    if (state.active) startLoop();
  }

  function bindOnce() {
    const mount = root();
    if (!mount || mount.dataset.arenaBound) return;
    mount.dataset.arenaBound = '1';
    mount.addEventListener('click', onRootClick);
    mount.addEventListener('input', onRootInput);
    mount.addEventListener('change', onRootInput);
  }

  function onRootClick(e) {
    const tab = e.target.closest('[data-arena-tab]');
    if (tab) {
      project().ui.activeArenaId = tab.getAttribute('data-arena-tab');
      state.undo = []; state.redo = []; state.hover = null; state.rect = null;
      SF.App.markDirty();
      render();
      return;
    }
    const toolBtn = e.target.closest('[data-tool]');
    if (toolBtn) {
      state.tool = toolBtn.getAttribute('data-tool');
      SF.App.markDirty();
      render();
      return;
    }
    const sizeBtn = e.target.closest('[data-brush-size]');
    if (sizeBtn) {
      state.brushSize = Number(sizeBtn.getAttribute('data-brush-size')) || 1;
      render();
      return;
    }
    const spawnTargetBtn = e.target.closest('[data-spawn-target]');
    if (spawnTargetBtn) {
      state.spawnTarget = spawnTargetBtn.getAttribute('data-spawn-target');
      state.tool = 'spawn';
      render();
      return;
    }
    const editMat = e.target.closest('[data-edit-mat]');
    if (editMat) {
      e.stopPropagation();
      openMaterialModal(editMat.getAttribute('data-edit-mat'));
      return;
    }
    const mat = e.target.closest('[data-mat]');
    if (mat) {
      state.selectedMaterialId = mat.getAttribute('data-mat');
      if (state.tool === 'erase' || state.tool === 'spawn') state.tool = 'brush';
      render();
      return;
    }
    const place = e.target.closest('[data-place-spawn]');
    if (place) {
      state.spawnTarget = place.getAttribute('data-place-spawn');
      state.tool = 'spawn';
      render();
      U.toast('出生点工具已启用：点击画布放置 ' + state.spawnTarget.toUpperCase() + '。');
      return;
    }
    const bg = e.target.closest('[data-bg]');
    if (bg) {
      arena().background = bg.getAttribute('data-bg');
      SF.App.markDirty();
      render();
      return;
    }
    const actionBtn = e.target.closest('[data-action]');
    if (actionBtn) {
      const action = actionBtn.getAttribute('data-action');
      if (action === 'undo') undo();
      else if (action === 'redo') redo();
      else if (action === 'new-arena') newArena();
      else if (action === 'duplicate-arena') duplicateArena();
      else if (action === 'delete-arena') deleteArena();
      else if (action === 'focus-spawn') resetSpawns();
      else if (action === 'test-arena') {
        const p = project();
        p.lobby.arenaId = arena().id;
        SF.App.markDirty();
        SF.App.go('battle');
        U.toast('已将“' + arena().name + '”设为战斗场地。');
      } else if (action === 'set-lobby-arena') {
        project().lobby.arenaId = arena().id;
        SF.App.markDirty();
        render();
        U.toast('战斗场地已切换为“' + arena().name + '”。');
      } else if (action === 'add-material') {
        openMaterialModal(null);
      }
    }
  }

  function onRootInput(e) {
    const el = e.target.closest('[data-arena-field]');
    if (!el) return;
    const a = arena();
    const field = el.getAttribute('data-arena-field');
    if (field === 'tags') {
      a.tags = el.value.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 5);
    } else {
      a[field] = el.value;
    }
    if (field === 'name') {
      const title = $('#arenaTitleText');
      if (title) title.textContent = el.value || '未命名场地';
      const activeTab = root().querySelector(`[data-arena-tab="${a.id}"]`);
      if (activeTab) {
        const hasBadge = !!activeTab.querySelector('.badge');
        activeTab.innerHTML = `<span class="at-dot"></span>${U.esc(el.value || '未命名场地')}` + (hasBadge ? ` <span class="badge lime" style="height:16px;font-size:7px;padding:0 4px">战斗</span>` : '');
      }
    }
    SF.App.markDirty();
  }

  /* ------------------------------ canvas setup ------------------------------ */
  function setupCanvas() {
    if (state.observer) state.observer.disconnect();
    const canvas = $('#arenaCanvas');
    if (!canvas) return;
    state.canvas = canvas;
    state.ctx = canvas.getContext('2d');
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);
    canvas.addEventListener('pointerleave', onPointerLeave);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    const wrap = canvas.parentElement;
    const ro = new ResizeObserver(() => { resizeCanvas(); draw(); });
    ro.observe(wrap);
    state.observer = ro;
    resizeCanvas();
    draw();
  }

  function resizeCanvas() {
    const canvas = state.canvas;
    if (!canvas) return;
    const rect = canvas.parentElement.getBoundingClientRect();
    const w = Math.max(80, Math.round(rect.width));
    const h = Math.max(80, Math.round(rect.height));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    state.viewW = w;
    state.viewH = h;
    state.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function draw() {
    if (!state.ctx || !state.canvas) return;
    const p = project();
    const a = arena();
    const time = performance.now() / 1000;
    const selected = state.tool === 'erase' ? '__erase' : state.selectedMaterialId;
    state.view = R.drawStage(state.ctx, p, a, {
      viewW: state.viewW, viewH: state.viewH, time,
      editor: true, pad: 18, showGrid: true, showSpawns: true,
      hover: state.hover, selectedMaterial: selected, brushSize: state.brushSize,
      spawnTool: state.tool === 'spawn' ? state.spawnTarget : null
    });
    drawRectPreview();
  }

  function drawRectPreview() {
    if (!state.rect || !state.view) return;
    const v = state.view;
    const ctx = state.ctx;
    const x1 = Math.min(state.rect.startX, state.rect.endX);
    const y1 = Math.min(state.rect.startY, state.rect.endY);
    const x2 = Math.max(state.rect.startX, state.rect.endX) + 1;
    const y2 = Math.max(state.rect.startY, state.rect.endY) + 1;
    const m = matById(state.selectedMaterialId);
    const erase = state.tool === 'erase';
    const px = v.offsetX + x1 * T * v.scale;
    const py = v.offsetY + y1 * T * v.scale;
    const pw = (x2 - x1) * T * v.scale;
    const ph = (y2 - y1) * T * v.scale;
    ctx.save();
    ctx.globalAlpha = .28;
    ctx.fillStyle = erase ? '#ff6d5a' : (m ? m.color : '#d8ff5f');
    ctx.fillRect(px, py, pw, ph);
    ctx.globalAlpha = .9;
    ctx.strokeStyle = erase ? '#ff6d5a' : (m ? m.topColor : '#d8ff5f');
    ctx.setLineDash([5, 4]);
    ctx.lineWidth = 1.5;
    ctx.strokeRect(px + .5, py + .5, pw - 1, ph - 1);
    ctx.restore();
  }

  function tileFromEvent(e) {
    const rect = state.canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    if (!state.view) return null;
    const wx = (sx - state.view.offsetX) / state.view.scale;
    const wy = (sy - state.view.offsetY) / state.view.scale;
    const tx = Math.floor(wx / T);
    const ty = Math.floor(wy / T);
    const a = arena();
    return {
      tx, ty, sx, sy,
      inside: tx >= 0 && ty >= 0 && tx < a.width && ty < a.height
    };
  }

  function onPointerDown(e) {
    if (e.button !== 0) return;
    const hit = tileFromEvent(e);
    if (!hit) return;
    state.canvas.setPointerCapture(e.pointerId);
    state.pointerId = e.pointerId;
    if (!hit.inside) return;
    const a = arena();
    if (state.tool === 'spawn') {
      const snapshot = makeSnapshot();
      state.spawnTarget = state.spawnTarget || 'p1';
      a.spawns[state.spawnTarget] = { x: Math.round((hit.tx + .5) * 10) / 10, y: hit.ty + 1 };
      commitChange(snapshot);
      updateSpawnUI();
      draw();
      return;
    }
    if (state.tool === 'rect') {
      state.pendingSnapshot = makeSnapshot();
      state.rect = { startX: hit.tx, startY: hit.ty, endX: hit.tx, endY: hit.ty };
      state.painting = true;
      draw();
      return;
    }
    state.pendingSnapshot = makeSnapshot();
    state.painting = true;
    paintCell(hit.tx, hit.ty);
    updateHoverInfo(hit);
    draw();
  }

  function onPointerMove(e) {
    const hit = tileFromEvent(e);
    if (!hit) return;
    state.hover = hit;
    updateHoverInfo(hit);
    if (state.painting) {
      if (state.tool === 'rect' && state.rect) {
        state.rect.endX = U.clamp(hit.tx, 0, arena().width - 1);
        state.rect.endY = U.clamp(hit.ty, 0, arena().height - 1);
        draw();
      } else if ((state.tool === 'brush' || state.tool === 'erase') && hit.inside) {
        paintCell(hit.tx, hit.ty);
        draw();
      }
    } else {
      draw();
    }
  }

  function onPointerUp(e) {
    if (!state.painting && !state.rect) return;
    state.painting = false;
    if (state.tool === 'rect' && state.rect) {
      const snapshot = state.pendingSnapshot || makeSnapshot();
      applyRect(state.rect);
      state.rect = null;
      state.pendingSnapshot = null;
      commitChange(snapshot);
    } else {
      const snapshot = state.pendingSnapshot;
      state.pendingSnapshot = null;
      commitChange(snapshot);
    }
    draw();
    updateInfoStats();
    try { state.canvas.releasePointerCapture(e.pointerId); } catch (_) {}
    state.pointerId = null;
  }

  function onPointerLeave() {
    if (!state.painting) {
      state.hover = null;
      draw();
      const coord = $('#arenaHoverCoord');
      if (coord) coord.textContent = '--';
      const mat = $('#arenaHoverMat');
      if (mat) mat.textContent = (matById(state.selectedMaterialId) || {}).name || '地形';
    }
  }

  function updateHoverInfo(hit) {
    const coord = $('#arenaHoverCoord');
    if (coord) coord.textContent = hit.inside ? `${hit.tx + 1} : ${hit.ty + 1}` : '画布外';
    const mat = $('#arenaHoverMat');
    if (mat) {
      const id = arena().tiles[hit.ty] && arena().tiles[hit.ty][hit.tx];
      const m = id ? matById(id) : null;
      mat.textContent = m ? m.name : '空';
    }
  }

  function paintCell(tx, ty) {
    const a = arena();
    const size = state.brushSize;
    const offset = Math.floor((size - 1) / 2);
    const startX = tx - offset;
    const startY = ty - offset;
    const id = state.tool === 'erase' ? null : state.selectedMaterialId;
    for (let y = startY; y < startY + size; y++) {
      if (y < 0 || y >= a.height) continue;
      for (let x = startX; x < startX + size; x++) {
        if (x < 0 || x >= a.width) continue;
        a.tiles[y][x] = id;
      }
    }
  }

  function applyRect(rect) {
    const a = arena();
    const x1 = Math.min(rect.startX, rect.endX);
    const y1 = Math.min(rect.startY, rect.endY);
    const x2 = Math.max(rect.startX, rect.endX);
    const y2 = Math.max(rect.startY, rect.endY);
    const id = state.tool === 'erase' ? null : state.selectedMaterialId;
    for (let y = y1; y <= y2; y++) for (let x = x1; x <= x2; x++) a.tiles[y][x] = id;
  }

  function updateInfoStats() {
    const stat = root().querySelector('.toolbar-stat');
    if (!stat) return;
    const a = arena();
    const tilesCount = a.tiles.flat().filter(Boolean).length;
    stat.innerHTML = `<span><b>${a.width}×${a.height}</b> 格</span><span><b>${tilesCount}</b> 格地形</span><span><b>${a.tiles.flat().filter((x) => x === 'temp').length}</b> 个临时平台</span>`;
    updateUndoUI();
  }
  function updateSpawnUI() {
    const a = arena();
    root().querySelectorAll('.spawn-row').forEach((row) => {
      const key = row.querySelector('.spawn-key')?.textContent?.toLowerCase();
      const pos = a.spawns[key];
      const coord = row.querySelector('.spawn-coord');
      if (pos && coord) coord.textContent = `${Number(pos.x).toFixed(1)} · ${Number(pos.y).toFixed(1)}`;
    });
  }

  /* ------------------------------ snapshots ------------------------------ */
  function makeSnapshot() {
    const a = arena();
    return { arenaId: a.id, tiles: D.clone(a.tiles), spawns: D.clone(a.spawns) };
  }
  function sameSnapshot(a, b) {
    if (!a || !b) return true;
    return JSON.stringify(a.tiles) === JSON.stringify(b.tiles) && JSON.stringify(a.spawns) === JSON.stringify(b.spawns);
  }
  function commitChange(snapshot) {
    const a = arena();
    if (snapshot && !sameSnapshot(snapshot, { tiles: a.tiles, spawns: a.spawns })) {
      state.undo.push(snapshot);
      if (state.undo.length > 40) state.undo.shift();
      state.redo = [];
      SF.App.markDirty();
      updateUndoUI();
    }
    draw();
  }
  function undo() {
    if (!state.undo.length) return;
    const snapshot = state.undo.pop();
    const a = project().arenas.find((x) => x.id === snapshot.arenaId) || arena();
    state.redo.push({ arenaId: a.id, tiles: D.clone(a.tiles), spawns: D.clone(a.spawns) });
    project().ui.activeArenaId = a.id;
    a.tiles = D.clone(snapshot.tiles);
    a.spawns = D.clone(snapshot.spawns);
    SF.App.markDirty();
    render();
    U.Audio.play('click');
  }
  function redo() {
    if (!state.redo.length) return;
    const snapshot = state.redo.pop();
    const a = project().arenas.find((x) => x.id === snapshot.arenaId) || arena();
    state.undo.push({ arenaId: a.id, tiles: D.clone(a.tiles), spawns: D.clone(a.spawns) });
    project().ui.activeArenaId = a.id;
    a.tiles = D.clone(snapshot.tiles);
    a.spawns = D.clone(snapshot.spawns);
    SF.App.markDirty();
    render();
    U.Audio.play('click');
  }
  function updateUndoUI() {
    const undoBtn = root()?.querySelector('[data-action="undo"]');
    const redoBtn = root()?.querySelector('[data-action="redo"]');
    if (undoBtn) undoBtn.disabled = state.undo.length === 0;
    if (redoBtn) redoBtn.disabled = state.redo.length === 0;
  }

  /* ------------------------------ arena ops ------------------------------ */
  function newArena() {
    const a = D.createArena(project());
    project().ui.activeArenaId = a.id;
    state.undo = []; state.redo = [];
    SF.App.markDirty();
    render();
    U.toast('已添加新场地“' + a.name + '”。');
  }
  function duplicateArena() {
    const src = arena();
    const copy = D.clone(src);
    copy.id = D.uid('arena');
    copy.name = src.name + ' 副本';
    copy.createdAt = Date.now();
    project().arenas.push(copy);
    project().ui.activeArenaId = copy.id;
    state.undo = []; state.redo = [];
    SF.App.markDirty();
    render();
    U.toast('场地已复制。');
  }
  async function deleteArena() {
    const p = project();
    if (p.arenas.length <= 1) { U.toast('至少保留一个场地。', 'warn'); return; }
    const a = arena();
    const ok = await U.confirmDialog({
      title: '删除场地',
      message: `“${U.esc(a.name)}”以及它的全部地形和出生点都会被删除。`,
      confirmLabel: '删除这个场地',
      danger: true
    });
    if (!ok) return;
    p.arenas = p.arenas.filter((x) => x.id !== a.id);
    if (p.lobby.arenaId === a.id) p.lobby.arenaId = p.arenas[0].id;
    p.ui.activeArenaId = p.arenas[0].id;
    state.undo = []; state.redo = [];
    SF.App.markDirty();
    render();
    U.toast('场地已删除。');
  }
  function resetSpawns() {
    const a = arena();
    const half = a.width / 2;
    const rowAt = (tx) => {
      const cleanTx = U.clamp(Math.floor(tx), 0, a.width - 1);
      for (let y = 0; y < a.height; y++) {
        const id = a.tiles[y][cleanTx];
        const m = matById(id);
        if (m && m.solid && !m.oneWay) return y;
      }
      return Math.floor(a.height * .86);
    };
    a.spawns.p1 = { x: Math.max(1.5, a.width * .09), y: rowAt(a.width * .09) };
    a.spawns.p2 = { x: Math.min(a.width - 1.5, a.width * .91), y: rowAt(a.width * .91) };
    a.spawns.e2 = { x: Math.min(a.width - 3, a.width * .79), y: rowAt(a.width * .79) };
    a.spawns.e3 = { x: Math.max(2, a.width * .21), y: rowAt(a.width * .21) };
    SF.App.markDirty();
    render();
    U.toast('出生点已重置到地面。');
  }

  /* ------------------------------ materials ------------------------------ */
  function openMaterialModal(id) {
    const p = project();
    const editing = id ? p.materials.find((m) => m.id === id) : null;
    const isNew = !editing;
    const draft = editing ? D.clone(editing) : D.makeMaterial({
      id: D.uid('mat'),
      name: '自定义地形',
      color: '#263238',
      topColor: '#79cdbf',
      edgeColor: '#d2fff2',
      glyph: '◆'
    });
    if (isNew) draft.effect = 'none';
    const isBuiltin = editing && DEFAULT_IDS.includes(editing.id);
    const renderEffectField = () => {
      const ef = D.EFFECT_MAP[draft.effect] || D.EFFECT_MAP.none;
      const row = $('#matEffectValueField');
      if (!row) return;
      if (ef.id === 'none' || !ef.unit) { row.hidden = true; row.innerHTML = ''; return; }
      row.hidden = false;
      row.innerHTML = `<label class="field"><span>${ef.name}强度 <span class="field-hint">${ef.unit}</span></span><input class="input" type="number" data-mat-v="effectValue" min="${ef.min}" max="${ef.max}" step="${ef.step || 1}" value="${draft.effectValue || ef.def}"><span class="field-hint">${ef.desc}</span></label>`;
      row.querySelector('input').addEventListener('input', (e) => { draft.effectValue = Number(e.target.value) || ef.def; });
      const dirRow = $('#matDirField');
      if (dirRow) dirRow.hidden = ef.id !== 'conveyor';
    };
    U.openModal({
      title: isNew ? '新建地面材料' : '编辑地面材料',
      subtitle: isNew ? '它会出现在每个场地的画笔面板里，特殊效果在战斗中生效。' : `${editing.name} · 每一格使用该材料的地形都会继承这些属性。`,
      size: 'lg',
      body: `<div class="mat-preview-row">
          <div class="mat-preview-big" id="matPreview" style="--mat-body:${U.esc(draft.color)};--mat-top:${U.esc(draft.topColor)}"><span>${U.esc(draft.glyph || '·')}</span></div>
          <div class="mat-preview-info"><b id="matPreviewName">${U.esc(draft.name)}</b><p id="matPreviewDesc">${U.esc((D.EFFECT_MAP[draft.effect] || D.EFFECT_MAP.none).desc)}</p><div class="row" style="margin-top:6px"><span class="badge">${draft.oneWay ? '单向平台' : '实体'}${draft.destructible ? ' · 可破坏' : ''}</span></div></div>
        </div>
        <div class="stack" style="gap:16px">
          <div class="field-grid three">
            <label class="field"><span>材料名字</span><input class="input" data-mat="name" maxlength="12" value="${U.esc(draft.name)}"></label>
            <label class="field"><span>标记字符 <span class="field-hint">1 个字符</span></span><input class="input" data-mat="glyph" maxlength="2" style="text-align:center;font-size:16px" value="${U.esc(draft.glyph || '◆')}"></label>
            <label class="field"><span>物理类型</span>
              <select class="select" data-mat="physical">
                <option value="solid" ${!draft.oneWay ? 'selected' : ''}>实体地面</option>
                <option value="oneway" ${draft.oneWay ? 'selected' : ''}>单向平台</option>
              </select>
            </label>
          </div>
          <div>
            <span class="field-label" style="margin-bottom:7px">地形特殊效果</span>
            <div class="effect-grid">
              ${D.TERRAIN_EFFECTS.map((ef) => `<button type="button" class="effect-pick ${draft.effect === ef.id ? 'is-active' : ''}" data-effect="${ef.id}"><span>${ef.glyph}</span><b>${ef.name}</b><small>${ef.unit || '无'}</small></button>`).join('')}
            </div>
            <div id="matEffectValueField" style="margin-top:10px"></div>
            <div id="matDirField" style="margin-top:8px" hidden><label class="field"><span>传送带方向</span><select class="select" data-mat="effectDir"><option value="1" ${draft.effectDir !== -1 ? 'selected' : ''}>向右推 →</option><option value="-1" ${draft.effectDir === -1 ? 'selected' : ''}>向左推 ←</option></select></label></div>
          </div>
          <div class="swatch-color-row">
            <label class="field"><span>主体颜色</span><span class="color-input"><input type="color" data-mat="color" value="${U.esc(draft.color)}"><span>${U.esc(draft.color)}</span></span></label>
            <label class="field"><span>顶部颜色</span><span class="color-input"><input type="color" data-mat="topColor" value="${U.esc(draft.topColor)}"><span>${U.esc(draft.topColor)}</span></span></label>
            <label class="field"><span>边缘光</span><span class="color-input"><input type="color" data-mat="edgeColor" value="${U.esc(draft.edgeColor)}"><span>${U.esc(draft.edgeColor)}</span></span></label>
          </div>
          <div class="row wrap" style="gap:18px">
            <label class="switch"><input type="checkbox" data-mat="solid" ${draft.solid ? 'checked' : ''}><span class="track"></span>阻挡角色</label>
            <label class="switch"><input type="checkbox" data-mat="oneWay" ${draft.oneWay ? 'checked' : ''}><span class="track"></span>只能从上方站立</label>
            <label class="switch"><input type="checkbox" data-mat="destructible" ${draft.destructible ? 'checked' : ''}><span class="track"></span>会被地形破坏摧毁</label>
          </div>
          <label class="field"><span>材料简介</span><input class="input" data-mat="desc" maxlength="70" value="${U.esc(draft.desc || '')}" placeholder="给创作者看的一行说明。"></label>
        </div>`,
      footer: `<button class="btn danger left" type="button" data-delete-material ${isBuiltin || isNew ? 'disabled' : ''} title="${isBuiltin ? '内置材料不能删除' : ''}">${U.icon('trash')}${isNew ? '新建材料' : '删除材料'}</button>
        <button class="btn ghost" type="button" data-modal-close>取消</button>
        <button class="btn primary" type="button" data-save-material>${isNew ? '加入画笔' : '保存材料'}</button>`,
      onMount(rootEl, close) {
        const preview = rootEl.querySelector('#matPreview');
        const previewName = rootEl.querySelector('#matPreviewName');
        const previewDesc = rootEl.querySelector('#matPreviewDesc');
        const refreshPreview = () => {
          preview.style.setProperty('--mat-body', draft.color);
          preview.style.setProperty('--mat-top', draft.topColor);
          preview.querySelector('span').textContent = draft.glyph || '·';
          previewName.textContent = draft.name;
          const ef = D.EFFECT_MAP[draft.effect] || D.EFFECT_MAP.none;
          previewDesc.textContent = ef.desc;
          const badges = preview.closest('.mat-preview-row').querySelector('.badge');
          if (badges) badges.textContent = (draft.oneWay ? '单向平台' : (draft.solid ? '实体' : '无碰撞')) + (draft.destructible ? ' · 可破坏' : '');
        };
        rootEl.querySelectorAll('[data-effect]').forEach((btn) => btn.addEventListener('click', () => {
          draft.effect = btn.getAttribute('data-effect');
          const ef = D.EFFECT_MAP[draft.effect] || D.EFFECT_MAP.none;
          draft.effectValue = ef.def;
          rootEl.querySelectorAll('[data-effect]').forEach((b) => b.classList.toggle('is-active', b === btn));
          renderEffectField();
          refreshPreview();
        }));
        renderEffectField();
        const dirRow = rootEl.querySelector('#matDirField');
        if (dirRow) dirRow.hidden = draft.effect !== 'conveyor';
        rootEl.querySelectorAll('[data-mat]').forEach((el) => {
          const bind = () => {
            const key = el.getAttribute('data-mat');
            if (key === 'physical') {
              draft.oneWay = el.value === 'oneway';
              draft.solid = true;
            } else if (el.type === 'checkbox') {
              draft[key] = el.checked;
              if (key === 'oneWay' && el.checked) { draft.solid = true; const solid = rootEl.querySelector('[data-mat="solid"]'); if (solid) solid.checked = true; }
              if (key === 'solid' && !el.checked) { draft.oneWay = false; const ow = rootEl.querySelector('[data-mat="oneWay"]'); if (ow) ow.checked = false; }
            } else if (el.type === 'color') {
              draft[key] = el.value;
              const label = el.parentElement.querySelector('span');
              if (label) label.textContent = el.value.toUpperCase();
            } else if (el.type === 'number') {
              draft[key] = Number(el.value) || 0;
            } else if (key === 'effectDir') {
              draft[key] = Number(el.value) === -1 ? -1 : 1;
            } else {
              draft[key] = el.value;
            }
            if (['color', 'topColor', 'edgeColor', 'glyph', 'name', 'desc'].includes(key)) refreshPreview();
          };
          el.addEventListener('input', bind);
          el.addEventListener('change', bind);
        });
        const del = rootEl.querySelector('[data-delete-material]');
        if (del && !del.disabled) {
          let armed = false;
          del.addEventListener('click', async () => {
            if (!armed) {
              armed = true;
              del.innerHTML = U.icon('trash') + '再点一次确认';
              setTimeout(() => { armed = false; del.innerHTML = U.icon('trash') + '删除材料'; }, 3000);
              return;
            }
            close();
            await removeMaterial(editing.id);
          });
        }
        rootEl.querySelector('[data-save-material]').addEventListener('click', () => {
          if (!draft.name.trim()) { U.toast('材料需要一个名字。', 'warn'); return; }
          draft.name = draft.name.trim().slice(0, 12);
          if (!draft.solid) draft.oneWay = false;
          if (!draft.effectValue && D.EFFECT_MAP[draft.effect] && D.EFFECT_MAP[draft.effect].def) draft.effectValue = D.EFFECT_MAP[draft.effect].def;
          if (isNew) p.materials.push(draft);
          else Object.assign(editing, draft);
          state.selectedMaterialId = draft.id;
          SF.App.markDirty();
          close();
          render();
          U.toast(isNew ? '新材料已加入画笔。' : '材料已更新。');
        });
      }
    });
  }

  async function removeMaterial(id) {
    const p = project();
    if (DEFAULT_IDS.includes(id)) { U.toast('内置材料不能删除。', 'warn'); return; }
    const used = p.arenas.some((a) => a.tiles.some((row) => row.includes(id)));
    const ok = await U.confirmDialog({
      title: '删除地形材料',
      message: used ? '这个材料正在使用中。它的地形格会被替换成旧石板。' : '这个材料没有被使用。删除后无法撤销。',
      confirmLabel: '删除',
      danger: true
    });
    if (!ok) return;
    p.arenas.forEach((a) => {
      for (let y = 0; y < a.height; y++) for (let x = 0; x < a.width; x++) if (a.tiles[y][x] === id) a.tiles[y][x] = 'plate';
    });
    p.materials = p.materials.filter((m) => m.id !== id);
    if (state.selectedMaterialId === id) state.selectedMaterialId = 'plate';
    SF.App.markDirty();
    render();
    U.toast('材料已删除。');
  }

  /* ------------------------------- animation ------------------------------- */
  function startLoop() {
    if (state.raf) return;
    state.lastFrame = 0;
    const tick = (t) => {
      if (!state.active) { state.raf = 0; return; }
      if (t - state.lastFrame > 80) {
        state.lastFrame = t;
        draw();
      }
      state.raf = requestAnimationFrame(tick);
    };
    state.raf = requestAnimationFrame(tick);
  }
  function enter() {
    state.active = true;
    resizeCanvas();
    draw();
    startLoop();
  }
  function leave() {
    state.active = false;
    if (state.raf) cancelAnimationFrame(state.raf);
    state.raf = 0;
  }

  function init() {
    if (state.bound) return;
    state.bound = true;
    document.addEventListener('keydown', (e) => {
      if (SF.App.currentView !== 'arena' || !$('#gameRoot').hidden) return;
      const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement && document.activeElement.tagName);
      if (typing || !$('#modalRoot').hidden) return;
      const key = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo(); else undo();
      } else if ((e.ctrlKey || e.metaKey) && key === 'y') {
        e.preventDefault();
        redo();
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        if (key === 'b') { state.tool = 'brush'; render(); }
        else if (key === 'e') { state.tool = 'erase'; render(); }
        else if (key === 'r') { state.tool = 'rect'; render(); }
        else if (key === 'p') { state.tool = 'spawn'; render(); }
        else if (key === '1' || key === '2' || key === '3') { state.brushSize = Number(key); render(); }
      }
    });
  }

  SF.ArenaEditor = { render, enter, leave, init };
})(window.SF);
