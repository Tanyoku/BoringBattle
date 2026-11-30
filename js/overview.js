/* ============================================================
   BORING FIGHT — project overview
   ============================================================ */
window.SF = window.SF || {};
(function (SF) {
  'use strict';
  const D = SF.DATA;
  const U = SF.Util;
  const R = SF.Render;

  let state = { raf: 0, lastPaint: 0, active: false, bound: false };
  const root = () => U.$('#overviewRoot');

  function countMods(p) {
    let n = 0;
    p.characters.forEach((c) => {
      n += (c.passive.mods || []).length;
      n += (c.normal.mods || []).length;
      ['skill1', 'skill2', 'ultimate'].forEach((k) => { n += (c.skills[k].mods || []).length; });
    });
    p.relics.forEach((r) => { n += (r.mods || []).length; });
    return n;
  }

  function getProgress(p) {
    const goals = [
      { key: 'arenas', label: '至少画 2 个场地', done: p.arenas.length >= 2 },
      { key: 'fighters', label: '至少做 4 个角色', done: p.characters.length >= 4 },
      { key: 'relics', label: '至少收集 6 个饰品', done: p.relics.length >= 6 },
      {
        key: 'passives',
        label: '给每个角色配一个被动',
        // v19: a resource passive (波澜's 能量值) is still a passive even
        // though it carries no trait mods.
        done: p.characters.every((c) => c.passive && c.passive.name
          && (c.passive.mods.length > 0 || (c.mechanics && (c.mechanics.bolan || c.mechanics.ronin || c.mechanics.vector || c.mechanics.boxer))))
      },
      { key: 'loadout', label: '给玩家 1 佩戴饰品', done: (p.lobby.p1Relics || []).length >= 1 },
      { key: 'arena', label: '设置双方的出生点', done: !!p.arenas.find((a) => a.id === p.lobby.arenaId)?.spawns?.p1 && !!p.arenas.find((a) => a.id === p.lobby.arenaId)?.spawns?.p2 }
    ];
    return { goals, done: goals.filter((g) => g.done).length, total: goals.length };
  }

  function fighterTags(c) {
    const t = (c.tags || []).slice(0, 2);
    return t.length ? t.map((x) => `<span class="fsc-tag">${U.esc(x)}</span>`).join('') : `<span class="fsc-tag">原型</span>`;
  }

  function render() {
    const mount = root();
    if (!mount) return;
    const p = SF.App.project;
    const arena = D.getArena(p, p.lobby.arenaId) || p.arenas[0];
    const activeArena = D.getActiveArena(p);
    const mods = countMods(p);
    const prog = getProgress(p);
    const currentChar = D.getCharacter(p, p.ui.activeFighterId);
    const counts = {
      platforms: p.arenas.reduce((sum, a) => sum + a.tiles.flat().filter(Boolean).length, 0)
    };
    const roster = D.orderCharacters(p.characters).slice(0, 5);

    mount.innerHTML = `
      <div class="overview">
        <section class="overview-hero">
          <div class="hero-copy">
            <div class="hero-kicker"><span class="bar"></span> 无聊的格斗项目 / ${U.formatDate(p.updatedAt)}</div>
            <h1 class="hero-title">${U.esc(p.name)}<span class="slash">/</span></h1>
            <p class="hero-tagline">${U.esc(p.tagline)}</p>
            <div class="hero-actions">
              <button type="button" class="btn primary lg" data-overview-action="play">${U.icon('play')}去打一场</button>
              <button type="button" class="btn outline" data-overview-action="edit-arena">${U.icon('map')}重画这个场地</button>
            </div>
            <div class="hero-meta">
              <span>作者 ${U.esc(p.author || '匿名工作室')}</span><span class="dot"></span>
              <span>${p.arenas.length} 个场地</span><span class="dot"></span>
              <span>${p.characters.length} 个角色</span><span class="dot"></span>
              <span>${p.relics.length} 个饰品</span>
            </div>
          </div>
          <div class="hero-visual">
            <canvas id="heroArenaCanvas" aria-label="场地预览"></canvas>
            <div class="hero-floaters">
              <span class="float-chip c1"><span class="ic">✦</span><b>${mods}</b> 个词条已装备</span>
              <span class="float-chip c2"><span class="ic">▦</span>${arena.tags && arena.tags[0] ? U.esc(arena.tags[0]) : '地形可随意编辑'}</span>
              <span class="float-chip c3">${U.icon('wifi')}可开联机房间</span>
            </div>
            <div class="hero-visual-tag">
              <div class="vlabel"><span>正在预览 / ${U.esc(D.BG_MAP[arena.background]?.name || '自定义场景')}</span><strong>${U.esc(arena.name)}</strong></div>
              <button type="button" class="vlink" data-overview-action="edit-arena">重画这个场地 ${U.icon('arrow-right')}</button>
            </div>
          </div>
        </section>

        <section class="overview-stats">
          <div class="stat-cell">
            <div class="stat-main"><span class="stat-value">${U.pad(p.arenas.length)}</span><span class="stat-label">场地 / 数量</span></div>
            <span class="stat-note"><b>${counts.platforms}</b> 格<br>可继续修改</span>
            <span class="stat-ico">${U.icon('map')}</span>
          </div>
          <div class="stat-cell">
            <div class="stat-main"><span class="stat-value">${U.pad(p.characters.length)}</span><span class="stat-label">角色 / 数量</span></div>
            <span class="stat-note"><b>${p.characters.filter((c) => !c.normal.enabled).length}</b> 个<br>没有普攻</span>
            <span class="stat-ico">${U.icon('user')}</span>
          </div>
          <div class="stat-cell">
            <div class="stat-main"><span class="stat-value">${U.pad(p.relics.length)}</span><span class="stat-label">饰品 / 收藏</span></div>
            <span class="stat-note">最多带 <b>3</b> 个<br>进入对战</span>
            <span class="stat-ico">${U.icon('gem')}</span>
          </div>
          <div class="stat-cell">
            <div class="stat-main"><span class="stat-value">${U.pad(mods)}<em>词条</em></span><span class="stat-label">词条 / 总数</span></div>
            <span class="stat-note">技能、被动<br>和饰品合计</span>
            <span class="stat-ico">${U.icon('spark')}</span>
          </div>
        </section>

        <div class="overview-grid">
          <section class="card arena-board">
            <div class="card-head">
              <div><h3>这个场地</h3><p>${U.esc(arena.subtitle || '未命名场地')} · ${arena.width} × ${arena.height} 格</p></div>
              <div class="head-actions">
                <button class="icon-btn sm" type="button" data-overview-action="play" title="进入这个场地">${U.icon('play')}</button>
                <button class="icon-btn sm" type="button" data-overview-action="edit-arena" title="重画这个场地">${U.icon('edit')}</button>
              </div>
            </div>
            <div class="arena-stage-wrap">
              <canvas id="overviewArenaCanvas" class="arena-stage-canvas" aria-label="${U.esc(arena.name)} 预览"></canvas>
            </div>
            <div class="arena-foot">
              <div class="arena-meta">
                ${(arena.tags || []).map((t) => `<span class="badge">${U.esc(t)}</span>`).join('')}
                <span class="badge lime">${D.BG_MAP[arena.background]?.name || '自定义'}</span>
              </div>
              <div class="arena-legend">
                <span><i style="background:#d8ff5f"></i>出生点</span>
                <span><i style="background:#7bdcff"></i>单向平台</span>
                <span><i style="background:var(--coral)"></i>危险地形</span>
              </div>
            </div>
          </section>

          <section class="card roster-card">
            <div class="card-head">
              <div><h3>角色名单</h3><p>当前 ${U.esc(currentChar.name)} · ${U.esc(currentChar.title)}</p></div>
              <button class="icon-btn sm" type="button" data-overview-action="new-fighter" title="做一个新角色">${U.icon('plus')}</button>
            </div>
            <div class="roster-mini">
              ${roster.map((c) => `
                <button type="button" class="roster-row ${c.sealed ? 'is-sealed' : ''}" data-fighter="${c.id}">
                  <span class="roster-portrait"><canvas data-small-portrait="${c.id}"></canvas></span>
                  <span class="roster-info"><b>${U.esc(c.name)} <span class="roster-role">${U.esc(c.handle)}</span>${c.sealed ? '<span class="fsc-sealed">封存</span>' : ''}</b><span>${U.esc(c.title)} · ${U.esc((c.tags || [])[0] || '未分类')}</span></span>
                  <span class="roster-role">${U.icon('chevron')}</span>
                </button>`).join('')}
              <button type="button" class="roster-add" data-overview-action="new-fighter">${U.icon('plus')} 再做一个角色</button>
            </div>
          </section>
        </div>

        <div class="overview-lower">
          <section class="card progress-card">
            <div class="progress-header">
              <div><h3>场地进度</h3><p>先让它站得住。</p></div>
              <div class="progress-value">${Math.round(prog.done / prog.total * 100)}<small>%</small></div>
            </div>
            <div class="progress-track">${Array.from({ length: prog.total }, (_, i) => `<i class="${i < prog.done ? 'on' : ''}"></i>`).join('')}</div>
            <div class="progress-list">
              ${prog.goals.map((g) => `<div class="progress-check ${g.done ? 'done' : ''}"><span class="pc-dot">✓</span>${U.esc(g.label)}</div>`).join('')}
            </div>
          </section>
          <section class="card system-card">
            <div class="system-kicker">${U.icon('keyboard')} 开打之前</div>
            <h3>每个部分都能单独调。</h3>
            <p>在“准备开打”里选模式、场地和角色，给每个角色带三个饰品，然后开始。冰面、弹簧、尖刺、传送带和可破坏地板都会影响对战。</p>
            <div class="system-shortcuts">
              <span class="keycap"><b>A</b> / <b>D</b> 移动</span>
              <span class="keycap"><b>空格</b> 跳跃</span>
              <span class="keycap"><b>J</b> 普攻</span>
              <span class="keycap"><b>K</b> <b>L</b> 技能</span>
              <span class="keycap"><b>C</b> 终极技能</span>
              <span class="keycap"><b>Q</b> <b>E</b> 瞬身</span>
            </div>
            <div class="system-quote">每个场地都是一条规则，每条规则都由你定。</div>
            <div style="display:flex;gap:8px;margin-top:13px;position:relative;z-index:1;flex-wrap:wrap">
              <button class="btn sm outline" type="button" data-overview-action="help">${U.icon('spark')}制作手册</button>
              <button class="btn sm ghost" type="button" data-overview-action="online">${U.icon('wifi')}联机房间</button>
            </div>
          </section>
        </div>

        <div class="overview-footer-note">
          <span>${U.icon('save')}</span>
          <span>本地自动保存 · 最后编辑 ${U.formatDate(p.updatedAt)}</span>
          <span class="dot"></span>
          <b>${U.esc(p.description || '还没有填写项目描述。')}</b>
        </div>
      </div>`;
    paintCanvases();
    if (!mount.dataset.bound) {
      mount.dataset.bound = '1';
      bindEvents(mount);
    }
    if (state.active) startLoop();
  }

  function bindEvents(mount) {
    mount.addEventListener('click', (e) => {
      const actionEl = e.target.closest('[data-overview-action]');
      if (actionEl) {
        const action = actionEl.getAttribute('data-overview-action');
        if (action === 'play') { SF.App.go('battle'); return; }
        if (action === 'edit-arena') { SF.App.go('arena'); return; }
        if (action === 'new-fighter') {
          if (SF.Fighters && SF.Fighters.createCharacter) SF.Fighters.createCharacter();
          else SF.App.go('fighters');
          return;
        }
        if (action === 'help') { SF.App.openHelp(); return; }
        if (action === 'online') {
          SF.App.go('battle');
          setTimeout(() => { if (SF.Online) SF.Online.openLobby(); }, 220);
          return;
        }
      }
      const row = e.target.closest('[data-fighter]');
      if (row) {
        SF.App.project.ui.activeFighterId = row.getAttribute('data-fighter');
        SF.App.markDirty();
        SF.App.go('fighters');
      }
    });
  }

  function paintCanvases() {
    const p = SF.App.project;
    const mount = root();
    if (!mount) return;
    const arena = D.getArena(p, p.lobby.arenaId) || p.arenas[0];
    const hero = U.$('#heroArenaCanvas', mount);
    if (hero) paintHero(hero, p, arena, performance.now() / 1000);
    const preview = U.$('#overviewArenaCanvas', mount);
    if (preview) R.paintArenaPreview(preview, p, arena);
    mount.querySelectorAll('[data-small-portrait]').forEach((c) => {
      const char = D.getCharacter(p, c.getAttribute('data-small-portrait'));
      if (char) R.paintPortrait(c, char, { label: false });
    });
  }

  function paintHero(canvas, p, arena, time) {
    R.paintArenaPreview(canvas, p, arena, { time });
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 50 || rect.height < 50) return;
    const char = D.getCharacter(p, p.lobby.p1CharId);
    if (!char) return;
    const ctx = canvas.getContext('2d');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const cw = rect.width, ch = rect.height;
    const h = ch * .58;
    const w = h / 1.35;
    const x = cw * .79;
    const y = ch * .99;
    // hero lighting
    const halo = ctx.createRadialGradient(x, y - h * .44, 4, x, y - h * .44, h * .62);
    halo.addColorStop(0, R.rgba(char.accent, .16));
    halo.addColorStop(.45, R.rgba(char.color, .05));
    halo.addColorStop(1, R.rgba(char.color, 0));
    ctx.fillStyle = halo;
    ctx.fillRect(x - h, y - h * 1.1, h * 2, h * 1.3);
    ctx.save();
    ctx.strokeStyle = R.rgba(char.accent, .18);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x - w * 1.5, y - h * .76);
    ctx.lineTo(x + w * 1.1, y - h * .96);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x - w * 1.2, y - h * .18);
    ctx.lineTo(x + w * 1.35, y - h * .28);
    ctx.stroke();
    ctx.restore();
    const relics = (p.lobby.p1Relics || []).map((id) => D.getRelic(p, id)).filter(Boolean).map((r) => ({ id: r.id, name: r.name, color: r.color, glyph: r.glyph }));
    const synthetic = {
      x, y, w, h, facing: -1, grounded: true, vx: 0, vy: 0,
      action: 'idle', actionTime: 0, animSeed: 2.2, hp: 1, maxHp: 1,
      shield: 0, dead: false, alpha: 1, relics
    };
    R.drawFighter(ctx, char, synthetic, time, { showRelics: true, showName: false });
    // ground crown
    ctx.save();
    ctx.strokeStyle = R.rgba(char.accent, .32);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(x, y - 2, w * 1.1, 7, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  function startLoop() {
    if (state.raf) return;
    state.lastPaint = 0;
    const tick = (t) => {
      if (!state.active) { state.raf = 0; return; }
      if (t - state.lastPaint > 90) {
        state.lastPaint = t;
        const hero = U.$('#heroArenaCanvas', root());
        if (hero) {
          const p = SF.App.project;
          const arena = D.getArena(p, p.lobby.arenaId) || p.arenas[0];
          paintHero(hero, p, arena, t / 1000);
        }
      }
      state.raf = requestAnimationFrame(tick);
    };
    state.raf = requestAnimationFrame(tick);
  }
  function stopLoop() {
    state.active = false;
    if (state.raf) cancelAnimationFrame(state.raf);
    state.raf = 0;
  }
  function enter() {
    state.active = true;
    paintCanvases();
    startLoop();
  }
  function leave() {
    stopLoop();
  }

  function init() {
    if (state.bound) return;
    state.bound = true;
    window.addEventListener('resize', U.debounce(() => {
      if (!state.active) return;
      paintCanvases();
    }, 120));
  }

  SF.Overview = { render, enter, leave, init, paintCanvases };
})(window.SF);
