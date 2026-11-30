/* ============================================================
   BORING FIGHT — live practice preview
   A tiny local match that runs the real Game with one fighter and a
   training dummy / minions, so a DIY kit can be checked without leaving
   the character editor.
   ============================================================ */
window.SF = window.SF || {};
(function (SF) {
  'use strict';
  const D = SF.DATA;
  const U = SF.Util;
  const R = SF.Render;
  let active = null;

  const SLOT_LABEL = { normal: '普通攻击', skill1: '一技能', skill2: '二技能', ultimate: '大招', passive: '被动' };

  function effectText(char, slot) {
    if (slot === 'normal' || slot === 'basic') return D.normalEffectText(char);
    if (slot === 'passive') return D.passiveEffectText(char);
    return D.skillEffectText(char, slot);
  }

  function template(state) {
    const char = state.opts.char;
    const slot = state.opts.slot;
    const hasAwaken = D.characterHasAwaken(char);
    return `<div class="pp-head">
        <div><span class="eyebrow">实时预览</span><h3>对靶试招</h3></div>
        <span class="badge lime">${U.icon('target')}${SLOT_LABEL[slot] || SLOT_LABEL.normal}</span>
      </div>
      <div class="pp-canvas-wrap" data-preview-wrap>
        <canvas data-preview-canvas aria-label="${U.esc(char.name)} 技能预览"></canvas>
        <div class="pp-hud"><span data-preview-readout>准备</span><b data-preview-total>0</b><em>累计伤害</em></div>
      </div>
      <div class="pp-controls">
        <div class="seg pp-target" role="group" aria-label="靶子">
          <button type="button" class="${state.target === 'dummy' ? 'is-active' : ''}" data-preview-target="dummy">木桩</button>
          <button type="button" class="${state.target === 'minion' ? 'is-active' : ''}" data-preview-target="minion">杂兵</button>
        </div>
        <label class="switch sm" title="用觉醒后的数值和形象预览"><input type="checkbox" data-preview-awaken ${state.awaken ? 'checked' : ''} ${hasAwaken ? '' : 'disabled'}><span class="track"></span>觉醒</label>
        <button class="icon-btn sm" type="button" data-preview-restart title="重新开始">${U.icon('refresh')}</button>
        <button class="icon-btn sm" type="button" data-preview-pause title="暂停 / 继续">${U.icon('pause')}</button>
      </div>
      <div class="pp-effect" data-preview-effect>${U.esc(effectText(char, slot))}</div>
      <div class="pp-note">${U.icon('spark')}预览使用真实战斗引擎：技能会按冷却自动施放，伤害、弹道、冷却和词条都与实战一致。拖动数值后稍等片刻即可看到新效果。</div>`;
  }

  function mount(host, opts) {
    if (!host) return;
    if (active && active.host !== host) active.destroy();
    if (active) active.destroy();
    const state = {
      host,
      opts: Object.assign({}, opts),
      target: opts.target || 'dummy',
      awaken: opts.awaken === true,
      paused: false,
      raf: 0,
      last: 0,
      sim: 0,
      game: null,
      fx: { texts: [], rings: [], slashes: [] },
      total: 0,
      readout: '准备'
    };
    active = state;
    host.innerHTML = template(state);
    state.destroy = () => {
      if (state.raf) cancelAnimationFrame(state.raf);
      state.raf = 0;
      if (active === state) active = null;
    };
    bind(state);
    build(state);
    state.raf = requestAnimationFrame((t) => loop(state, t));
    return state;
  }

  function bind(state) {
    const host = state.host;
    host.addEventListener('click', (e) => {
      const target = e.target.closest('[data-preview-target]');
      if (target) {
        state.target = target.getAttribute('data-preview-target');
        host.querySelectorAll('[data-preview-target]').forEach((b) => b.classList.toggle('is-active', b === target));
        build(state);
        return;
      }
      if (e.target.closest('[data-preview-restart]')) { build(state); return; }
      if (e.target.closest('[data-preview-pause]')) {
        state.paused = !state.paused;
        const btn = host.querySelector('[data-preview-pause]');
        if (btn) btn.classList.toggle('is-active', state.paused);
        return;
      }
    });
    host.addEventListener('change', (e) => {
      if (!e.target.closest('[data-preview-awaken]')) return;
      state.awaken = e.target.checked;
      build(state);
    });
  }

  function build(state) {
    const host = state.host;
    if (!host || !document.body.contains(host)) return;
    const base = state.opts.char;
    const char = state.awaken && D.characterHasAwaken(base) ? D.awakenCharacter(base) : D.clone(base);
    const project = D.clone(SF.App.project);
    project.characters = project.characters.filter((c) => c.id !== char.id);
    project.characters.push(char);
    if (!project.characters.some((c) => c.id === 'char_dummy')) project.characters.push(D.dummyCharacter());
    const arena = project.arenas.find((a) => a.id === 'arena_plain') || project.arenas[0];
    const config = {
      mode: 'training',
      arenaId: arena.id,
      duration: 0,
      difficulty: 'normal',
      minionLevel: 'none',
      slowMode: false,
      slowmo: false,
      aiSlowmo: false,
      awaken: false,
      project,
      p1: { charId: char.id, relicIds: [], controls: project.controls.p1, human: true, label: '预览' },
      p2: { charId: 'char_dummy', relicIds: [], controls: project.controls.p2, human: false, ai: false, dummy: true, team: 'enemy', label: '木桩' },
      enemies: [],
      melee: []
    };
    const game = new SF.Engine.Game(config);
    game.cinematicEnabled = false;
    // Use the real fight-start pass so spawn shields / heals / periodic timers
    // are applied exactly like a match. The spawn invulnerability is cleared
    // because a practice preview should see the first hit land.
    game.startFight();
    game.timeLeft = 999;
    const p1 = game.p1;
    const dummy = game.p2;
    if (p1) p1.invulnUntil = 0;
    if (dummy) dummy.invulnUntil = 0;
    const y = (arena.spawns && arena.spawns.p1 ? arena.spawns.p1.y : arena.height - 2) * D.TILE;
    const slot = state.opts.slot;
    const n = char.normal || {};
    const s = slot === 'skill1' || slot === 'skill2' || slot === 'ultimate' ? (char.skills || {})[slot] : null;
    let dist = 250;
    if (slot === 'normal' || slot === 'basic' || slot === 'passive') {
      dist = Math.max(90, Math.min(420, (n.style === 'melee' ? Number(n.range) || 58 : 300) * .9));
    } else if (s) {
      const shape = D.SHAPE_MAP[s.shape] || D.SHAPE_MAP.projectile;
      dist = shape.usesRange ? Math.max(100, Math.min(430, (Number(s.range) || 140) * .72)) : 260;
    }
    if (p1) {
      p1.x = 760; p1.y = y; p1.startX = p1.x; p1.startY = y; p1.facing = 1;
      p1.vx = 0; p1.vy = 0;
      p1.cooldowns = { normal: 0, skill1: 0, skill2: 0, ultimate: 0, dash: 0 };
    }
    if (dummy) {
      dummy.x = 760 + dist; dummy.y = y; dummy.startX = dummy.x; dummy.startY = y;
      dummy.facing = -1;
    }
    if (state.target === 'minion') {
      for (let i = 0; i < 2; i++) {
        game.spawnMinion();
        const m = game.minions[game.minions.length - 1];
        if (!m) continue;
        m.x = 760 + dist + (i ? 115 : -120);
        m.y = y;
        m.hp = 9999; m.maxHp = 9999;
        m.speed = 0; m.damage = 0; m.cooldown = 999;
        m.team = 'wild';
        m.w = Math.max(24, m.w); m.h = Math.max(28, m.h);
      }
    }
    state.game = game;
    state.sim = 0;
    state.fx = { texts: [], rings: [], slashes: [] };
    state.total = 0;
    state.readout = '准备';
    const eff = host.querySelector('[data-preview-effect]');
    if (eff) eff.textContent = effectText(char, slot);
  }

  function addText(state, x, y, text, color, size) {
    state.fx.texts.push({ x, y, text: String(text), color: color || '#fff', size: size || 14, life: .9, max: .9, vy: -42 });
  }
  function addRing(state, x, y, r, color, width, life) {
    state.fx.rings.push({ x, y, r, color: color || '#fff', width: width || 1.5, life: life || .35, max: life || .35 });
  }
  function addSlash(state, x, y, dir, range, color, life) {
    state.fx.slashes.push({ x, y, dir, range, color: color || '#fff', life: life || .24, max: life || .24 });
  }

  function consume(state) {
    const g = state.game;
    if (!g) return;
    g.consumeEvents().forEach((e) => {
      switch (e.type) {
        case 'cast':
          addRing(state, e.x, e.y, e.ultimate ? 110 : 66, e.color, 2, .45);
          break;
        case 'swing':
          addSlash(state, e.x, e.y, e.facing, e.range, e.color, .22);
          break;
        case 'slash':
          addSlash(state, e.x, e.y, e.facing, e.range, e.color, .24);
          break;
        case 'dashSlash':
          addSlash(state, (e.x + e.x2) / 2, e.y, Math.sign(e.x2 - e.x) || 1, Math.abs(e.x2 - e.x) + 24, e.color, .28);
          break;
        case 'roninBlinkSlash':
          addSlash(state, e.x1, e.y1 != null ? e.y1 : e.y, 1, Math.hypot(e.x2 - e.x1, (e.y2 || e.y1) - e.y1) + 30, e.color, .24);
          break;
        case 'hit':
          addText(state, e.x, e.y, '-' + Math.round(e.amount || 0), e.heavy ? '#ffdf9d' : '#f3eee2', e.heavy ? 19 : 15);
          addRing(state, e.x, e.y, e.heavy ? 40 : 26, e.color || '#ffb37a', e.heavy ? 2.2 : 1.3, .26);
          state.total += Number(e.amount) || 0;
          break;
        case 'heal':
          addText(state, e.x, e.y, '+' + Math.round(e.amount || 0), '#8cf7a5', 15);
          break;
        case 'shield':
          addText(state, e.x, e.y - 10, '+' + Math.round(e.amount || 0), '#7ee3f2', 14);
          addRing(state, e.x, e.y, 44, '#6ed7ff', 1.4, .28);
          break;
        case 'immune':
          addText(state, e.x, e.y, '免疫', '#aef6eb', 12);
          break;
        case 'projBreak':
          addText(state, e.x, e.y - 8, '击落', '#ffd7a1', 12);
          break;
        case 'vectorDimUp':
          addText(state, e.x, e.y - 6, '矢量维数 ×' + e.dim, e.color, 16);
          break;
        case 'status':
          if (!e.quiet && e.label) addText(state, e.x, e.y - 4, e.label, e.color || '#ffe46b', 11);
          break;
        case 'meteor':
          addRing(state, e.x, e.y, 20, e.color || '#ffb35c', 1.2, .2);
          break;
        default:
          break;
      }
    });
  }

  function castSelected(state) {
    const g = state.game;
    const p1 = g && g.p1;
    if (!p1 || p1.dead) return;
    const slot = state.opts.slot;
    p1.facing = 1;
    if (slot === 'normal' || slot === 'basic') {
      p1.input.normal = true;
    } else if (slot === 'passive') {
      p1.input.normal = true;
      ['skill1', 'skill2', 'ultimate'].forEach((k) => { if ((p1.cooldowns[k] || 0) <= .02) p1.input.pressed[k] = true; });
    } else {
      // One cast is enough to read the effect: the preview resets the selected
      // cooldown after a short beat instead of waiting the real 40 s ultimate.
      if ((p1.cooldowns[slot] || 0) <= .02) p1.input.pressed[slot] = true;
      if (state.sim > 2.6 && (p1.cooldowns[slot] || 0) > 0.8) p1.cooldowns[slot] = 0;
    }
  }

  function step(state, dt) {
    const g = state.game;
    if (!g) return;
    state.sim += dt;
    castSelected(state);
    g.update(dt);
    consume(state);
    // A light, bounded effect simulation.
    state.fx.texts.forEach((t) => { t.life -= dt; t.y += t.vy * dt; });
    state.fx.rings.forEach((r) => { r.life -= dt; });
    state.fx.slashes.forEach((s) => { s.life -= dt; });
    state.fx.texts = state.fx.texts.filter((t) => t.life > 0);
    state.fx.rings = state.fx.rings.filter((r) => r.life > 0);
    state.fx.slashes = state.fx.slashes.filter((s) => s.life > 0);
  }

  function draw(state) {
    const host = state.host;
    const canvas = host && host.querySelector('[data-preview-canvas]');
    const g = state.game;
    if (!canvas || !g) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cssW = Math.max(120, canvas.clientWidth || host.clientWidth || 320);
    const cssH = Math.max(90, canvas.clientHeight || 190);
    const bw = Math.round(cssW * dpr), bh = Math.round(cssH * dpr);
    if (canvas.width !== bw || canvas.height !== bh) { canvas.width = bw; canvas.height = bh; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);
    const arenaW = g.arenaW, arenaH = g.arenaH;
    const scale = Math.max(.45, Math.min(1.15, cssH / 230));
    const p1 = g.p1, dummy = g.p2;
    const focusX = p1 && dummy ? (p1.x + dummy.x) / 2 : (p1 ? p1.x : arenaW / 2);
    const camX = U.clamp(focusX - cssW / (2 * scale), 0, Math.max(0, arenaW - cssW / scale));
    const camY = U.clamp(arenaH - cssH / scale, 0, Math.max(0, arenaH - cssH / scale));
    const view = R.drawStage(ctx, g.project, g.arena, {
      viewW: cssW, viewH: cssH, game: true, gameScale: scale,
      cameraX: camX, cameraY: camY, time: g.time
    });
    ctx.save();
    ctx.translate(-view.camX * view.scale, view.offsetY - view.camY * view.scale);
    ctx.scale(view.scale, view.scale);
    g.zones.forEach((z) => R.drawZone(ctx, z, g.time));
    g.projectiles.forEach((p) => { if (p && p.beam) R.drawProjectile(ctx, p, g.time); });
    const actors = [];
    g.fighters.forEach((f) => { if (!f.dead) actors.push({ y: f.y, kind: 'fighter', obj: f }); });
    g.minions.forEach((m) => { if (!m.dead) actors.push({ y: m.y, kind: 'minion', obj: m }); });
    actors.sort((a, b) => a.y - b.y);
    actors.forEach((a) => {
      if (a.kind === 'fighter') R.drawFighter(ctx, a.obj.char, a.obj, g.time, { showRelics: false, showName: false });
      else R.drawMinion(ctx, a.obj, g.time);
    });
    g.projectiles.forEach((p) => { if (!p.beam) R.drawProjectile(ctx, p, g.time); });
    (g.orbits || []).forEach((o) => R.drawOrbit(ctx, o, g.time));
    // Lightweight slash / ring / number layer.
    state.fx.slashes.forEach((s) => {
      const a = Math.max(0, s.life / s.max);
      ctx.save();
      ctx.globalAlpha = a * .9;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      const x = s.x, y = s.y;
      ctx.arc(x, y, Math.max(18, s.range * .68), s.dir > 0 ? -.9 : Math.PI - .9, s.dir > 0 ? .9 : Math.PI + .9);
      ctx.stroke();
      ctx.restore();
    });
    state.fx.rings.forEach((r) => {
      const a = Math.max(0, r.life / r.max);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.width;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r * (1.15 - a * .25), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    });
    state.fx.texts.forEach((t) => {
      const a = Math.max(0, t.life / t.max);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.font = `700 ${t.size}px "Microsoft YaHei UI", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(5,7,10,.85)';
      ctx.strokeText(t.text, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
      ctx.restore();
    });
    ctx.restore();
    // Readout overlay.
    const readout = host.querySelector('[data-preview-readout]');
    if (readout) {
      const slot = state.opts.slot;
      const g2 = state.game;
      if (slot === 'skill1' || slot === 'skill2' || slot === 'ultimate') {
        const cd = g2.p1 ? g2.p1.cooldowns[slot] : 0;
        readout.textContent = cd > .05 ? `${SLOT_LABEL[slot]}冷却 ${cd.toFixed(1)}s` : `${SLOT_LABEL[slot]}就绪`;
      } else {
        readout.textContent = state.paused ? '已暂停' : (state.target === 'dummy' ? '木桩 · 自动循环' : '杂兵 · 自动循环');
      }
    }
    const total = host.querySelector('[data-preview-total]');
    if (total) total.textContent = String(Math.round(state.total));
  }

  function loop(state, t) {
    if (!state.host || !document.body.contains(state.host)) { state.destroy(); return; }
    const view = state.host.closest ? state.host.closest('.view') : null;
    if (view && view.hidden) { state.destroy(); return; }
    const canvas = state.host.querySelector('[data-preview-canvas]');
    if (!canvas) { state.destroy(); return; }
    const dt = state.last ? Math.min(.05, (t - state.last) / 1000) : .016;
    state.last = t;
    if (!state.paused) step(state, dt);
    draw(state);
    state.raf = requestAnimationFrame((n) => loop(state, n));
  }

  function refresh() {
    if (!active) return;
    build(active);
  }

  function destroy() {
    if (active) active.destroy();
  }

  function snapshot() {
    if (!active) return null;
    return {
      slot: active.opts.slot,
      target: active.target,
      paused: active.paused,
      awaken: active.awaken,
      total: active.total,
      sim: active.sim,
      fighters: active.game ? active.game.fighters.length : 0,
      minions: active.game ? active.game.minions.length : 0,
      projectiles: active.game ? active.game.projectiles.length : 0,
      zones: active.game ? active.game.zones.length : 0,
      orbits: active.game ? (active.game.orbits || []).length : 0,
      dim: active.game && active.game.p1 ? active.game.p1.vectorDim : 0,
      text: active.host ? (active.host.querySelector('[data-preview-effect]') || {}).textContent || '' : ''
    };
  }

  SF.PracticePreview = { mount, refresh, destroy, snapshot, effectText };
})(window.SF);
