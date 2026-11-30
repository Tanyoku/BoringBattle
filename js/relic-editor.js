/* ============================================================
   BORING FIGHT — relic / accessory atelier
   ============================================================ */
window.SF = window.SF || {};
(function (SF) {
  'use strict';
  const D = SF.DATA;
  const U = SF.Util;
  const R = SF.Render;
  const $ = U.$;

  const state = { bound: false };
  const root = () => $('#relicsRoot');
  const project = () => SF.App.project;
  function activeRelic() {
    const p = project();
    let r = p.relics.find((x) => x.id === p.ui.activeRelicId);
    if (!r) { r = p.relics[0]; p.ui.activeRelicId = r.id; }
    return r;
  }
  function relicVars(r) {
    return `--relic-color:${U.esc(r.color)};--relic-glow:${U.esc(r.color)}26;--relic-border:${U.esc(r.color)}55;`;
  }
  function triggerOf(r) { return D.TRIGGER_MAP[r.trigger] || D.TRIGGER_MAP.always; }
  function rarityOf(r) { return D.RARITY_MAP[r.rarity] || D.RARITY_MAP.common; }

  function render() {
    const mount = root();
    if (!mount) return;
    const p = project();
    const r = activeRelic();
    const rarity = rarityOf(r);
    const trig = triggerOf(r);
    const equipped = p.lobby.p1Relics || [];
    const equippedCount = equipped.length;
    const rares = p.relics.filter((x) => x.rarity === 'epic').length;
    const sealedCount = p.relics.filter((x) => x.sealed).length;

    mount.innerHTML = `
      <div class="relics-page">
        <div class="page-head">
          <div class="page-head-copy">
            <span class="kicker">${U.icon('gem')} 饰品 / 饰品编辑器</span>
            <h1 class="page-title">饰品<span class="count-tag">${p.relics.length} 件饰品</span></h1>
            <p class="page-desc">每个角色最多携带三件饰品。饰品会改变属性，或在满足条件时触发效果。</p>
          </div>
          <div class="page-actions">
            <button class="btn ghost" type="button" data-action="go-battle">${U.icon('swords')}装备饰品</button>
            <button class="btn outline" type="button" data-action="duplicate-relic">${U.icon('copy')}复制饰品</button>
            <button class="btn primary" type="button" data-action="new-relic">${U.icon('spark')}新建饰品</button>
          </div>
        </div>

        <div class="relic-workspace">
          <div class="relic-gallery">
            <div class="relic-stat-strip">
              <span>${U.icon('gem')}</span><span>已收集 <b>${p.relics.length}</b> 件</span>
              <i style="width:1px;height:12px;background:var(--line)"></i>
              <span><b>${rares}</b> 件史诗</span>
              <i style="width:1px;height:12px;background:var(--line)"></i>
              <span><b>${sealedCount}</b> 件暂时封存</span>
              <i style="width:1px;height:12px;background:var(--line)"></i>
              <span>玩家 1 已装备 <b>${equippedCount}/3</b></span>
              <span class="spacer"></span>
              <span class="muted">点击卡片编辑 · 每件最多 3 个被动特性</span>
            </div>
            <div class="relic-grid">
              ${D.orderRelicsForMenu(p.relics, '').map((x) => {
                const rr = rarityOf(x);
                const tg = triggerOf(x);
                return `<button type="button" class="relic-card ${x.id === r.id ? 'is-active' : ''} ${x.sealed ? 'is-sealed' : ''}" data-relic="${x.id}" style="${relicVars(x)}">
                  <span class="relic-rarity" style="--relic-color:${rr.color}">${rr.name}</span>
                  ${x.ownerId ? `<span class="relic-owner">${U.esc((p.characters.find((c) => c.id === x.ownerId) || {}).name || '角色')}专属</span>` : ''}
                  ${x.sealed ? `<span class="relic-owner relic-sealed">已封存</span>` : ''}
                  <div class="relic-hero-glyph">${R.relicIconSVG(x, 26) || U.esc(x.glyph || '✦')}</div>
                  <h4>${U.esc(x.name)}</h4>
                  <div class="relic-desc">${U.esc(x.desc || '还没有填写简介。')}</div>
                  <div class="relic-effect"><span>效果</span>${U.esc(D.relicEffectText(x))}</div>
                  <div class="relic-mods">${(x.mods || []).slice(0, 3).map((m) => `<span class="mini-trait">${D.TRAIT_MAP[m.id]?.name || ''}${D.TRAIT_MAP[m.id]?.noValue ? '' : ' ' + D.traitValueLabel(m, { permanent: x.trigger === 'always' })}</span>`).join('') || '<span class="mini-trait">没有额外词条</span>'}</div>
                  <div class="relic-trigger"><span class="glyph">${tg.glyph}</span>${tg.name}${x.trigger === 'periodic' ? ' · 每 ' + x.interval + ' 秒' : ''}</div>
                </button>`;
              }).join('')}
              <button type="button" class="relic-add-card" data-action="new-relic">${U.icon('plus')}继续新建饰品</button>
            </div>
            <section class="card arena-tip-card" style="margin-top:0">
              <h4>${U.icon('spark')}配装建议</h4>
              <p>三件饰品分别解决三个问题：怎么活下来、怎么打得更快、倒下前能留下什么。只堆一种属性，角色也会变得很脆。</p>
            </section>
          </div>

          <section class="card relic-editor" id="relicEditor" style="${relicVars(r)}">
            <div class="relic-editor-head">
              <div class="relic-big">
                <div class="relic-gem" id="relicGemBig">${R.relicIconSVG(r, 30) || U.esc(r.glyph || '✦')}</div>
                <div>
                  <div class="relic-rarity" style="--relic-color:${rarity.color}">${rarity.name}饰品 · ${U.esc(r.handle || '饰品')}</div>
                  <h2 id="relicNameBig">${U.esc(r.name)}</h2>                  <p id="relicTriggerBig">${trig.glyph} ${trig.name}${r.trigger === 'periodic' ? ' · 每 ' + r.interval + ' 秒' : ''}${r.ownerId ? ' · ' + U.esc((p.characters.find((c) => c.id === r.ownerId) || {}).name || '角色') + '专属' : ''}</p>
                </div>
                <div class="relic-actions">
                  <button class="icon-btn sm" type="button" data-action="duplicate-relic" title="复制饰品">${U.icon('copy')}</button>
                  <button class="icon-btn sm" type="button" data-action="delete-relic" title="删除饰品">${U.icon('trash')}</button>
                </div>
              </div>
            </div>
            <div class="relic-editor-body">
              <div class="field-grid">
                <label class="field"><span>饰品名字</span><input class="input" data-relic-field="name" maxlength="12" value="${U.esc(r.name)}"></label>
                <label class="field"><span>文件编号</span><input class="input" data-relic-field="handle" maxlength="18" value="${U.esc(r.handle || '')}" placeholder="饰品 / 10"></label>
              </div>
              <div class="relic-sigil-row">
                <label class="field"><span>标记字符</span><input class="input sigil-input" data-relic-field="glyph" maxlength="2" value="${U.esc(r.glyph || '✦')}"></label>
                <div class="field"><span>稀有度</span>
                  <div class="rarity-picker">
                    ${D.RELIC_RARITIES.map((rr) => `<button type="button" class="rarity-btn ${r.rarity === rr.id ? 'is-active' : ''}" data-rarity="${rr.id}" style="--rc:${rr.color}">${rr.name}</button>`).join('')}
                  </div>
                </div>
              </div>
              <label class="field"><span>主色</span><span class="color-input"><input type="color" data-relic-field="color" value="${U.esc(r.color)}"><span>${U.esc(r.color)}</span></span></label>
              <div class="field">
                <span>图标</span>
                <div class="relic-icon-picker">
                  <button type="button" class="ri-btn ${!r.icon ? 'is-active' : ''}" data-relic-icon="" title="自动匹配" style="color:${U.esc(r.color)}">
                    <span class="ri-auto">${U.esc(r.glyph || '✦')}</span><small>自动</small>
                  </button>
                  ${D.RELIC_ICONS.map((ic) => `<button type="button" class="ri-btn ${r.icon === ic.id ? 'is-active' : ''}" data-relic-icon="${ic.id}" title="${U.esc(ic.name)}" style="color:${U.esc(r.color)}">
                    ${R.relicIconSVG({ icon: ic.id, color: r.color }, 20)}<small>${U.esc(ic.name)}</small>
                  </button>`).join('')}
                </div>
                <div class="ri-status">${U.icon('spark')}当前显示：<b>${D.RELIC_ICONS.find((ic) => ic.id === D.relicIconOf(r))?.name || ('标记字符 ' + (r.glyph || '✦'))}</b>${r.icon ? ' · 已手动指定' : ' · 自动匹配'}</div>
              </div>
              <label class="field"><span>归属</span><select class="select" data-relic-field="ownerId"><option value="">通用 · 任何角色都能装备</option>${p.characters.map((c) => `<option value="${c.id}" ${r.ownerId === c.id ? 'selected' : ''}>${U.esc(c.name)}专属</option>`).join('')}</select></label>
              <label class="switch"><input type="checkbox" data-relic-field="sealed" ${r.sealed ? 'checked' : ''}><span class="track"></span>暂时封存（战斗中无法佩戴）</label>
              <label class="field"><span>饰品简介</span><textarea class="textarea" data-relic-field="desc" maxlength="100" rows="2">${U.esc(r.desc || '')}</textarea></label>
              <div class="effect-callout"><span class="ec-label">客观效果</span><p>${U.esc(D.relicEffectText(r))}</p></div>

              <div class="form-section">
                <div class="form-section-head"><div><h4>被动触发</h4><p>饰品被动在什么时候生效。</p></div><span class="badge" style="color:${trig.id === 'always' ? 'var(--lime)' : 'var(--ink-2)'}">${trig.glyph} ${trig.name}</span></div>
                <div class="trigger-list">
                  ${D.TRIGGERS.map((t) => `<button type="button" class="trigger-pill ${r.trigger === t.id ? 'is-active' : ''}" data-relic-trigger="${t.id}">${t.glyph} ${t.name}</button>`).join('')}
                </div>
                <div class="trigger-explain">${U.esc(trig.desc)}</div>
                ${r.trigger === 'periodic' ? `<label class="field" style="margin-top:9px"><span>触发间隔 <span class="field-hint">秒</span></span><div class="input-group"><input class="input" type="number" data-relic-field="interval" min="2" max="30" step="1" value="${r.interval}"><span class="unit">s</span></div></label>` : ''}
              </div>

              <div class="form-section">
                <div class="form-section-head"><div><h4>被动特性</h4><p>最多三个。常驻属性只在触发条件为常驻时生效；触发类效果最好搭配对应的触发方式。</p></div><span class="badge lime">${r.mods.length}/3</span></div>
                <div class="modifier-editor">
                  <div class="mod-editor-list">
                    ${(r.mods || []).map((m, i) => {
                      const t = D.TRAIT_MAP[m.id];
                      if (!t) return '';
                      return `<div class="mod-row ${t.noValue ? 'no-value' : ''}" style="--trait:${t.color}">
                        <div class="mod-glyph">${t.glyph}</div>
                        <div class="mod-copy"><b>${U.esc(t.name)}</b><small>${U.esc(t.desc)}</small></div>
                        ${U.traitModControlsHTML(m, t, { kind: 'relic', index: i, permanent: r.trigger === 'always' })}
                        <button type="button" class="mod-rm" data-remove-relic-mod data-index="${i}">×</button>
                      </div>`;
                    }).join('') || '<div class="mod-empty">这件饰品还没有被动效果。</div>'}
                  </div>
                  <button type="button" class="add-mod-btn" data-add-relic-mod ${r.mods.length >= 3 ? 'disabled' : ''}>${U.icon('plus')}添加被动特性${r.mods.length >= 3 ? '（已达上限）' : ''}</button>
                  <div class="mod-helper">不同特性的参数含义不同：减伤按递减曲线计算，限时特性可以单独设置持续时间，常驻属性整场战斗都有效。</div>
                </div>
              </div>

              <div class="relic-loadout-callout">
                ${U.icon('gem')}
                <p><b>玩家 1 已装备 ${equippedCount}/3 件饰品。</b><br>${r.sealed ? '这件饰品暂时封存，无法装备。' : (equipped.includes(r.id) ? '这件饰品已经装备。' : '现在装备，或开战前重新配装。')}</p>
                <button type="button" class="btn primary" data-action="equip-relic" ${r.sealed ? 'disabled' : ''}>${r.sealed ? '已封存' : (equipped.includes(r.id) ? '已装备' : '装备')}</button>
              </div>
              <button type="button" class="btn outline wide" data-action="go-battle">${U.icon('swords')}打开战斗大厅配装</button>
            </div>
          </section>
        </div>
      </div>`;
    bindOnce();
  }

  function bindOnce() {
    const mount = root();
    if (!mount || mount.dataset.relicBound) return;
    mount.dataset.relicBound = '1';
    mount.addEventListener('click', onRootClick);
    mount.addEventListener('input', onRootInput);
    mount.addEventListener('change', onRootInput);
  }

  function onRootClick(e) {
    const card = e.target.closest('[data-relic]');
    if (card) {
      const id = card.getAttribute('data-relic');
      if (project().ui.activeRelicId !== id) {
        project().ui.activeRelicId = id;
        SF.App.markDirty();
        render();
      }
      return;
    }
    const rarity = e.target.closest('[data-rarity]');
    if (rarity) {
      activeRelic().rarity = rarity.getAttribute('data-rarity');
      SF.App.markDirty();
      render();
      return;
    }
    const iconBtn = e.target.closest('[data-relic-icon]');
    if (iconBtn) {
      activeRelic().icon = iconBtn.getAttribute('data-relic-icon') || '';
      SF.App.markDirty();
      render();
      U.Audio.play('click');
      return;
    }
    const trigger = e.target.closest('[data-relic-trigger]');
    if (trigger) {
      activeRelic().trigger = trigger.getAttribute('data-relic-trigger');
      SF.App.markDirty();
      render();
      return;
    }
    const add = e.target.closest('[data-add-relic-mod]');
    if (add) {
      const r = activeRelic();
      U.traitPicker({
        mode: 'passive',
        existing: r.mods.map((m) => m.id),
        title: '添加饰品被动',
        subtitle: '饰品可以改变常驻属性，也可以在满足条件时触发治疗、护盾、刷新和地形效果。',
        onPick(t) {
          if (r.mods.length >= 3) { U.toast('每件饰品最多 3 个被动特性。', 'warn'); return; }
          if (r.mods.some((m) => m.id === t.id)) { U.toast('这个特性已经添加过了。', 'warn'); return; }
          r.mods.push(D.defaultModFor(t.id));
          SF.App.markDirty();
          render();
          U.toast('已添加“' + t.name + '”。');
        }
      });
      return;
    }
    const rm = e.target.closest('[data-remove-relic-mod]');
    if (rm) {
      const idx = Number(rm.getAttribute('data-index'));
      const r = activeRelic();
      if (r.mods[idx]) {
        const name = D.TRAIT_MAP[r.mods[idx].id]?.name || '特性';
        r.mods.splice(idx, 1);
        SF.App.markDirty();
        render();
        U.toast('已移除“' + name + '”。');
      }
      return;
    }
    const action = e.target.closest('[data-action]');
    if (action) {
      const act = action.getAttribute('data-action');
      if (act === 'new-relic') createRelic();
      else if (act === 'duplicate-relic') duplicateRelic();
      else if (act === 'delete-relic') deleteRelic();
      else if (act === 'go-battle') SF.App.go('battle');
      else if (act === 'equip-relic') equipRelic();
    }
  }

  function onRootInput(e) {
    const refreshTarget = e.target.closest('[data-relic-mod-target]');
    if (refreshTarget) {
      const r = activeRelic();
      const idx = Number(refreshTarget.getAttribute('data-index'));
      const mod = r.mods[idx];
      if (!mod || mod.id !== 'refresh') return;
      const slot = refreshTarget.value;
      const targets = new Set(D.refreshTargets(mod));
      if (refreshTarget.checked) targets.add(slot); else targets.delete(slot);
      if (!targets.size) {
        targets.add(slot);
        refreshTarget.checked = true;
      }
      mod.targets = Array.from(targets);
      SF.App.markDirty();
      return;
    }
    const duration = e.target.closest('[data-relic-mod-duration]');
    if (duration) {
      const r = activeRelic();
      const idx = Number(duration.getAttribute('data-index'));
      const m = r.mods[idx];
      if (!m) return;
      const t = D.TRAIT_MAP[m.id];
      let v = Number(duration.value);
      if (!Number.isFinite(v)) v = D.traitDuration(m);
      m.duration = U.clamp(v, t.durationMin, t.durationMax);
      if (e.type === 'change') duration.value = m.duration;
      SF.App.markDirty();
      return;
    }
    const mod = e.target.closest('[data-relic-mod-value]');
    if (mod) {
      const r = activeRelic();
      const idx = Number(mod.getAttribute('data-index'));
      const m = r.mods[idx];
      if (!m) return;
      const t = D.TRAIT_MAP[m.id];
      let v = Number(mod.value);
      if (!Number.isFinite(v)) v = t.value;
      m.value = U.clamp(v, t.min, t.max);
      if (e.type === 'change') mod.value = m.value;
      const effective = mod.closest('.mod-row')?.querySelector('[data-mod-effective]');
      if (effective) effective.textContent = D.traitEffectiveHint(m);
      SF.App.markDirty();
      updateRelicDom();
      return;
    }
    const field = e.target.closest('[data-relic-field]');
    if (!field) return;
    const r = activeRelic();
    const key = field.getAttribute('data-relic-field');
    if (key === 'interval') {
      const v = Number(field.value);
      r.interval = Number.isFinite(v) ? U.clamp(v, 2, 30) : 8;
      if (e.type === 'change') field.value = r.interval;
    } else if (field.type === 'color') {
      r.color = field.value;
      const label = field.parentElement.querySelector('span');
      if (label) label.textContent = field.value.toUpperCase();
    } else if (field.type === 'checkbox') {
      r[key] = field.checked;
    } else {
      r[key] = field.value;
    }
    SF.App.markDirty();
    if (key === 'sealed' && r.sealed) {
      const proj = project();
      proj.lobby.p1Relics = (proj.lobby.p1Relics || []).filter((id) => id !== r.id);
      proj.lobby.p2Relics = (proj.lobby.p2Relics || []).filter((id) => id !== r.id);
    }
    if (key === 'ownerId' || key === 'sealed') { render(); return; }
    updateRelicDom();
    if (key === 'name' || key === 'glyph' || key === 'color' || key === 'desc' || key === 'interval') updateRelicDom();
  }

  function updateRelicDom() {
    const r = activeRelic();
    const editor = $('#relicEditor');
    if (editor) {
      const vars = relicVars(r);
      editor.style.setProperty('--relic-color', r.color);
      editor.style.setProperty('--relic-glow', r.color + '26');
      editor.style.setProperty('--relic-border', r.color + '55');
    }
    const set = (sel, text) => { const el = $(sel); if (el) el.textContent = text; };
    set('#relicNameBig', r.name);
    const gem = $('#relicGemBig');
    if (gem) gem.innerHTML = R.relicIconSVG(r, 30) || U.esc(r.glyph || '✦');
    const trig = triggerOf(r);
    set('#relicTriggerBig', `${trig.glyph} ${trig.name}${r.trigger === 'periodic' ? ' · 每 ' + r.interval + ' 秒' : ''}`);
    const rarity = rarityOf(r);
    const rarityLine = root()?.querySelector('.relic-editor-head .relic-rarity');
    if (rarityLine) { rarityLine.textContent = `${rarity.name}饰品 · ${r.handle || '饰品'}`; rarityLine.style.setProperty('--relic-color', rarity.color); }
    const card = root()?.querySelector(`[data-relic="${r.id}"]`);
    if (card) {
      card.style.setProperty('--relic-color', r.color);
      card.style.setProperty('--relic-glow', r.color + '26');
      card.style.setProperty('--relic-border', r.color + '55');
      const name = card.querySelector('h4'); if (name) name.textContent = r.name;
      const glyph = card.querySelector('.relic-hero-glyph'); if (glyph) glyph.innerHTML = R.relicIconSVG(r, 26) || U.esc(r.glyph || '✦');
      const desc = card.querySelector('.relic-desc'); if (desc) desc.textContent = r.desc || '还没有填写简介。';
      const trigEl = card.querySelector('.relic-trigger'); if (trigEl) trigEl.innerHTML = `<span class="glyph">${trig.glyph}</span>${trig.name}${r.trigger === 'periodic' ? ' · 每 ' + r.interval + ' 秒' : ''}`;
    }
    const equipBtn = root()?.querySelector('[data-action="equip-relic"]');
    if (equipBtn) {
      const equipped = (project().lobby.p1Relics || []).includes(r.id);
      equipBtn.textContent = r.sealed ? '已封存' : (equipped ? '已装备' : '装备');
      equipBtn.disabled = !!r.sealed;
    }
  }

  function createRelic() {
    const r = D.createRelic(project());
    project().ui.activeRelicId = r.id;
    SF.App.markDirty();
    SF.App.updateChrome();
    render();
    U.toast('新饰品已加入收藏。');
  }
  function duplicateRelic() {
    const p = project();
    const src = activeRelic();
    const copy = D.clone(src);
    copy.id = D.uid('relic');
    copy.name = (src.name + ' II').slice(0, 12);
    copy.handle = '副本 / ' + (p.relics.length + 1);
    p.relics.push(copy);
    p.ui.activeRelicId = copy.id;
    SF.App.markDirty();
    SF.App.updateChrome();
    render();
    U.toast('饰品已复制。');
  }
  async function deleteRelic() {
    const p = project();
    if (p.relics.length <= 1) { U.toast('至少保留一件饰品。', 'warn'); return; }
    const r = activeRelic();
    const equipped = (p.lobby.p1Relics || []).includes(r.id);
    const ok = await U.confirmDialog({
      title: '删除饰品',
      message: `“${U.esc(r.name)}”会被永久删除${equipped ? '，并从玩家 1 的配装中卸下' : ''}。`,
      confirmLabel: '删除饰品',
      danger: true
    });
    if (!ok) return;
    p.relics = p.relics.filter((x) => x.id !== r.id);
    p.lobby.p1Relics = (p.lobby.p1Relics || []).filter((id) => id !== r.id);
    p.lobby.p2Relics = (p.lobby.p2Relics || []).filter((id) => id !== r.id);
    p.ui.activeRelicId = p.relics[0].id;
    SF.App.markDirty();
    SF.App.updateChrome();
    render();
    U.toast('饰品已删除。');
  }
  function equipRelic() {
    const p = project();
    const r = activeRelic();
    if (r.sealed) {
      U.toast('这件饰品暂时封存，无法佩戴。', 'warn');
      return;
    }
    const p1CharId = p.lobby.p1CharId;
    if (r.ownerId && r.ownerId !== p1CharId) {
      U.toast('这件饰品只属于“' + ((p.characters.find((c) => c.id === r.ownerId) || {}).name || '其他角色') + '”。', 'warn');
      return;
    }
    const list = p.lobby.p1Relics || (p.lobby.p1Relics = []);
    if (list.includes(r.id)) { U.toast('这件饰品已在玩家 1 的配装里。'); return; }
    if (list.length >= 3) { U.toast('玩家 1 已经装备三件饰品，请到战斗设置里调整。', 'warn'); return; }
    list.push(r.id);
    SF.App.markDirty();
    render();
    U.toast('已为玩家 1 装备“' + r.name + '”。');
  }

  function init() {}
  SF.Relics = { render, init };
})(window.SF);
