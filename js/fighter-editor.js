/* ============================================================
   BORING FIGHT — fighter designer
   ============================================================ */
window.SF = window.SF || {};
(function (SF) {
  'use strict';
  const D = SF.DATA;
  const U = SF.Util;
  const R = SF.Render;
  const $ = U.$;

  const state = {
    tab: 'basic',
    awakenTab: 'skill1',
    rosterQuery: '',
    bound: false,
    previewObserver: null,
    previewRaf: 0,
    previewRefreshTimer: 0
  };
  const root = () => $('#fightersRoot');
  const project = () => SF.App.project;
  function activeChar() {
    const p = project();
    let c = p.characters.find((x) => x.id === p.ui.activeFighterId);
    if (!c) { c = p.characters[0]; p.ui.activeFighterId = c.id; }
    return c;
  }
  function getByPath(obj, path) {
    return path.split('.').reduce((acc, key) => (acc == null ? undefined : acc[key]), obj);
  }
  function setByPath(obj, path, value) {
    const parts = path.split('.');
    let cur = obj;
    for (let i = 0; i < parts.length - 1; i++) {
      if (cur[parts[i]] == null) cur[parts[i]] = {};
      cur = cur[parts[i]];
    }
    cur[parts[parts.length - 1]] = value;
  }
  function abilityOf(key) { return activeChar().skills[key]; }
  function groupMods(group) {
    const c = activeChar();
    if (group === 'normal') return c.normal.mods;
    if (group === 'passive') return c.passive.mods;
    if (String(group).indexOf('awaken:') === 0) {
      const slot = String(group).slice(7);
      return c.awaken[slot] ? c.awaken[slot].mods : [];
    }
    return c.skills[group].mods;
  }
  function modeFor(group) {
    const key = String(group).indexOf('awaken:') === 0 ? String(group).slice(7) : group;
    return key === 'passive' ? 'passive' : 'active';
  }
  function previewSlotForTab(tab) {
    if (tab === 'skill1' || tab === 'skill2' || tab === 'ultimate') return tab;
    if (tab === 'passive') return 'passive';
    if (tab === 'awaken') return ['normal', 'skill1', 'skill2', 'ultimate', 'passive'].includes(state.awakenTab) ? state.awakenTab : 'skill1';
    return 'normal';
  }
  function rosterCard(ch, currentId) {
    return `<button type="button" class="fighter-roster-card ${ch.id === currentId ? 'is-active' : ''} ${ch.sealed ? 'is-sealed' : ''}" data-select-fighter="${ch.id}" data-roster-name="${U.esc([ch.name, ch.title, ch.handle, ...(ch.tags || [])].join(' ').toLowerCase())}">
      <span class="fsc-avatar"><canvas data-roster-avatar="${ch.id}"></canvas></span>
      <span class="fsc-info">
        <b>${U.esc(ch.name)} <em>${U.esc(ch.handle || '')}</em></b>
        <span>${U.esc(ch.title)}</span>
        ${fighterTags(ch)}
      </span>
      <span class="fr-side">${ch.sealed ? U.icon('lock') : U.icon('chevron')}</span>
    </button>`;
  }
  function effectSummaryHTML(c) {
    const rows = [
      { key: 'normal', name: c.normal.enabled ? (c.normal.name || '普通攻击') : '无普通攻击', text: D.normalEffectText(c) },
      { key: 'passive', name: c.passive.name || '被动', text: D.passiveEffectText(c) },
      { key: 'skill1', name: c.skills.skill1.name, text: D.skillEffectText(c, 'skill1') },
      { key: 'skill2', name: c.skills.skill2.name, text: D.skillEffectText(c, 'skill2') },
      { key: 'ultimate', name: c.skills.ultimate.name, text: D.skillEffectText(c, 'ultimate') }
    ];
    return `<details class="profile-effects">
      <summary>${U.icon('spark')}技能效果总览<span>展开 / 收起</span></summary>
      <div class="effect-lines">
        ${rows.map((r) => `<div class="effect-line" data-effect-slot="${r.key}"><b>${U.esc(r.name)}</b><p>${U.esc(r.text)}</p></div>`).join('')}
      </div>
    </details>`;
  }

  /* ------------------------------- render ------------------------------- */
  function render() {
    const mount = root();
    if (!mount) return;
    const p = project();
    const c = activeChar();
    const tab = state.tab;
    if (!['basic', 'normal', 'skill1', 'skill2', 'ultimate', 'passive', 'awaken'].includes(tab)) state.tab = 'basic';
    const awakenCount = D.awakenChangeCount(c);
    // v17: while the 觉醒 tab is open, the profile header shows the awakened
    // identity (and the large preview already paints the awakened body).
    const shown = state.tab === 'awaken' && !c.sealed && c.awaken.enabled && awakenCount
      ? D.awakenCharacter(c) : c;
    const tabs = [
      { id: 'basic', label: '基础', glyph: '◆', meta: `${c.size}px` },
      { id: 'normal', label: c.normal.enabled ? (c.normal.name || '普通攻击') : '无攻击', glyph: '✦', meta: c.normal.enabled ? c.normal.attackSpeed + '/s' : '关闭' },
      { id: 'skill1', label: '一技能', glyph: '1', meta: c.skills.skill1.cooldown + 's' },
      { id: 'skill2', label: '二技能', glyph: '2', meta: c.skills.skill2.cooldown + 's' },
      { id: 'ultimate', label: '大招', glyph: '★', meta: c.skills.ultimate.cooldown + 's' },
      { id: 'passive', label: '被动', glyph: '◈', meta: c.passive.mods.length + ' 个特性' },
      { id: 'awaken', label: '觉醒', glyph: '✧', meta: c.awaken.enabled === false ? '关' : (awakenCount ? awakenCount + ' 项' : '未设置') }
    ];
    const noAttack = !c.normal.enabled;
    const hasContact = (c.passive.mods || []).some((m) => m.id === 'contact' && c.passive.trigger === 'always');
    const modsCount = c.passive.mods.length + c.normal.mods.length + c.skills.skill1.mods.length + c.skills.skill2.mods.length + c.skills.ultimate.mods.length;

    mount.innerHTML = `
      <div class="fighters-page">
        <div class="page-head">
          <div class="page-head-copy">
            <span class="kicker">${U.icon('user')} 角色 / 角色编辑器</span>
            <h1 class="page-title">角色<span class="count-tag">${p.characters.length} 个角色</span></h1>
            <p class="page-desc">调整体型、生命、移动、普通攻击和技能。</p>
          </div>
          <div class="page-actions">
            <button class="btn ghost" type="button" data-action="duplicate-fighter">${U.icon('copy')}复制角色</button>
            <button class="btn outline" type="button" data-action="new-fighter">${U.icon('plus')}新建角色</button>
            <button class="btn ghost" type="button" data-action="test-dummy">${U.icon('target')}木桩测试</button>
            <button class="btn primary" type="button" data-action="test-fighter">${U.icon('play')}上场战斗</button>
          </div>
        </div>

        <div class="fighters-workspace">
          <aside class="fighter-roster" aria-label="角色名单">
            <div class="roster-panel-head">
              <div><span class="eyebrow">角色名单</span><b>${p.characters.length} 人</b></div>
              <label class="roster-search">${U.icon('target')}<input type="text" data-roster-search placeholder="搜索角色…" value="${U.esc(state.rosterQuery)}"></label>
            </div>
            <div class="roster-panel-list" data-roster-list>
              ${D.orderCharacters(p.characters).filter((ch) => !ch.sealed).map((ch) => rosterCard(ch, c.id)).join('')}
              ${p.characters.some((ch) => ch.sealed) ? `<div class="roster-divider"><span>${U.icon('lock')}已封存</span><em>${p.characters.filter((ch) => ch.sealed).length}</em></div>` : ''}
              ${D.orderCharacters(p.characters).filter((ch) => ch.sealed).map((ch) => rosterCard(ch, c.id)).join('')}
            </div>
            <button type="button" class="roster-add" data-action="new-fighter">${U.icon('plus')}新建角色</button>
          </aside>

          <div class="fighter-editor-layout">
          <div class="fighter-profile-col">
            <section class="card fighter-profile-card">
              <div class="fighter-profile-art">
                <span class="profile-no">${U.esc(c.handle || '角色')}</span>
                <span class="profile-form badge dark">${U.esc(D.FORM_MAP[c.form]?.name || '持刀者')} · ${c.size}px</span>
                ${state.tab === 'awaken' && !c.sealed && c.awaken.enabled && awakenCount ? `<span class="profile-awake badge">${U.icon('spark')}觉醒形态</span>` : ''}
                <canvas id="fighterProfileCanvas" aria-label="${U.esc(shown.name)} 预览"></canvas>
              </div>
              <div class="fighter-profile-body">
                <div class="fighter-profile-name"><h2 id="profileName">${U.esc(shown.name)}</h2><span>实时预览</span></div>
                <div class="fighter-profile-title" id="profileTitle">${U.esc(shown.title)}</div>
                ${c.sealed ? `<div class="profile-sealed">${U.icon('lock')}已封存 · 会排在角色选择列表末尾，暂不可选</div>` : ''}
                <div class="fighter-profile-tags" id="profileTags">${(c.tags || []).map((t) => `<span class="badge">${U.esc(t)}</span>`).join('') || '<span class="badge">未分类</span>'}</div>
                <div class="fighter-stat-grid">
                  <div class="fighter-stat-cell"><span>生命上限</span><b id="statHp">${c.hp}</b></div>
                  <div class="fighter-stat-cell"><span>移动速度</span><b id="statSpeed">${c.speed}<small> px/s</small></b></div>
                  <div class="fighter-stat-cell"><span>跳跃</span><b id="statJump">${c.jumpHeight}<small> px</small></b></div>
                  <div class="fighter-stat-cell"><span>普通攻击 DPS</span><b id="statDps">${c.normal.enabled ? (c.normal.damage * c.normal.attackSpeed).toFixed(1) : '—'}</b></div>
                </div>
                ${noAttack && !hasContact ? `<div class="profile-warning">${U.icon('spark')}<span>没有普通攻击，也没有常驻的碰触伤害被动。这个角色无法近身造成伤害。</span></div>` : ''}
                <div class="profile-quick" style="padding:10px 0 0">
                  <div class="quick-line"><span>一技能</span><b>${U.esc(c.skills.skill1.name)} · ${D.SHAPE_MAP[c.skills.skill1.shape]?.name || ''}</b></div>
                  <div class="quick-line"><span>二技能</span><b>${U.esc(c.skills.skill2.name)} · ${D.SHAPE_MAP[c.skills.skill2.shape]?.name || ''}</b></div>
                  <div class="quick-line"><span>大招</span><b>${U.esc(c.skills.ultimate.name)} · ${D.SHAPE_MAP[c.skills.ultimate.shape]?.name || ''}</b></div>
                  <div class="quick-line"><span>已装配特性</span><b class="lime">${modsCount} 个特性</b></div>
                  <div class="quick-line"><span>觉醒改动</span><b class="${awakenCount ? 'lime' : 'muted'}">${awakenCount ? awakenCount + ' 项 · ' + (c.awaken.enabled ? '已启用' : '已关闭') : '未设置'}</b></div>
                </div>
                ${effectSummaryHTML(c)}
                <div class="profile-actions">
                  <button type="button" class="btn ghost" data-action="duplicate-fighter">${U.icon('copy')}复制</button>
                  <button type="button" class="btn danger" data-action="delete-fighter">${U.icon('trash')}删除</button>
                </div>
              </div>
            </section>
            <section class="card practice-preview-card" id="practicePreviewMount" data-preview-slot="${previewSlotForTab(state.tab)}"></section>
          </div>

          <div class="fighter-main-col">
            <section class="card fighter-tab-card">
              <div class="editor-tabs" role="tablist">
                ${tabs.map((t) => `<button type="button" class="editor-tab ${state.tab === t.id ? 'is-active' : ''}" data-tab="${t.id}"><span class="et-glyph">${t.glyph}</span>${U.esc(t.label)}<span class="et-badge">${U.esc(t.meta)}</span></button>`).join('')}
              </div>
              <div class="tab-body" id="fighterTabBody">
                ${state.tab === 'basic' ? renderBasic(c) : ''}
                ${state.tab === 'normal' ? renderNormal(c) : ''}
                ${['skill1', 'skill2', 'ultimate'].includes(state.tab) ? renderAbility(c, state.tab) : ''}
                ${state.tab === 'passive' ? renderPassive(c) : ''}
                ${state.tab === 'awaken' ? renderAwaken(c) : ''}
              </div>
            </section>
          </div>
          </div>
        </div>
      </div>`;

    bindOnce();
    setupPreviewObserver();
    filterRoster(state.rosterQuery);
    requestAnimationFrame(() => {
      paintAll();
      mountPracticePreview();
    });
    if (state.tab === 'basic') updateBasicFootValues(c);
  }

  function fighterTags(c) {
    return (c.tags || []).slice(0, 2).map((t) => `<span class="fsc-tag">${U.esc(t)}</span>`).join('');
  }

  /* ------------------------------- tab: basic ------------------------------- */
  function statSlider(path, label, min, max, step, unit, hint, value) {
    const pct = Math.round((value - min) / (max - min) * 100);
    return `<div class="stat-slider" data-stat-row="${path}">
      <div class="slider-head">
        <label>${label}</label>
        <div class="slider-num"><input class="mini-num" type="number" data-field="${path}" min="${min}" max="${max}" step="${step}" value="${value}"><span>${unit}</span></div>
      </div>
      <input type="range" data-field="${path}" data-range-step="${step}" min="${min}" max="${max}" step="${step}" value="${value}" style="--pct:${pct}%">
      <div class="slider-foot"><span>${hint}</span><span data-foot-value>${value}${unit}</span></div>
    </div>`;
  }

  function renderBasic(c) {
    const p = project();
    return `
      <section class="tab-section">
        <div class="tab-section-head">
          <div><h3>名字与形态</h3><p>形态决定角色剪影和受击范围。名字、称号和标签会显示在战前角色卡上。</p></div>
          <span class="badge lime">${U.esc(c.handle || '新')}</span>
        </div>
        <div class="identity-fields">
          <label class="field"><span>名字</span><input class="input" data-field="name" maxlength="10" value="${U.esc(c.name)}"></label>
          <label class="field"><span>称号</span><input class="input" data-field="title" maxlength="16" value="${U.esc(c.title)}"></label>
          <label class="field"><span>文件编号 / 代号</span><input class="input" data-field="handle" maxlength="18" value="${U.esc(c.handle || '')}" placeholder="岚 / 01"></label>
          <label class="field"><span>风格标签 <span class="field-hint">用逗号分隔</span></span><input class="input" data-tags value="${U.esc((c.tags || []).join(', '))}" placeholder="突进, 空中, 均衡"></label>
          <label class="field span-2"><span>简介</span><textarea class="textarea" data-field="desc" maxlength="200" rows="2">${U.esc(c.desc || '')}</textarea></label>
        </div>
        <div class="seal-panel ${c.sealed ? 'is-sealed' : ''}">
          <div class="seal-copy">${U.icon(c.sealed ? 'lock' : 'user')}<span><b>${c.sealed ? '已封存' : '可选择'}</b><small>${c.sealed ? '这个角色会排在「准备开打」选人列表的末尾并显示为不可选，但仍保留在项目中，可以继续编辑。' : '封存后，这个角色会移动到对战选人列表末尾；随时可以在这里解封。'}</small></span></div>
          <label class="switch"><input type="checkbox" data-field="sealed" ${c.sealed ? 'checked' : ''}><span class="track"></span>${c.sealed ? '封存中' : '封存角色'}</label>
        </div>
        <div class="form-section" style="margin-top:18px">
          <div class="form-section-head"><div><h4>形态模板</h4><p>只改变身体轮廓和默认站姿，不影响属性。</p></div></div>
          <div class="choice-cards">
            ${D.FORMS.map((f) => `<button type="button" class="choice-card ${c.form === f.id ? 'is-active' : ''}" data-form="${f.id}"><span class="cc-glyph">${f.glyph}</span><strong>${f.name}</strong><small>${f.desc}</small></button>`).join('')}
          </div>
        </div>
        <div class="identity-fields" style="margin-top:14px">
          <label class="field"><span>主色</span><span class="color-input"><input type="color" data-field="color" value="${U.esc(c.color)}"><span>${U.esc(c.color)}</span></span></label>
          <label class="field"><span>点缀色 / 光晕</span><span class="color-input"><input type="color" data-field="accent" value="${U.esc(c.accent)}"><span>${U.esc(c.accent)}</span></span></label>
        </div>
      </section>

      <section class="tab-section">
        <div class="tab-section-head">
          <div><h3>基础移动</h3><p>这些数值决定角色的战斗节奏。跳跃间隔越短，越容易在空中抢先出手。</p></div>
          <span class="badge">${D.FORM_MAP[c.form]?.name || '持刀者'}</span>
        </div>
        ${statSlider('size', '体型', 28, 76, 1, 'px', '影响外观和受击范围，不影响伤害', c.size)}
        ${statSlider('hp', '生命上限', 40, 500, 5, 'HP', '归零就倒下；护盾可以额外吸收伤害', c.hp)}
        ${statSlider('speed', '移动速度', 100, 600, 5, 'px/s', '加速度和摩擦固定；这里决定最高速度', c.speed)}
        ${statSlider('jumpHeight', '跳跃高度', 50, 260, 2, 'px', '约 ' + (c.jumpHeight / D.TILE).toFixed(1) + ' 格高；空中可无限跳跃', c.jumpHeight)}
        ${statSlider('jumpInterval', '跳跃间隔', 60, 600, 10, 'ms', '两次跳跃之间的最短冷却', c.jumpInterval)}
        <div class="row wrap" style="gap:22px;margin-top:6px">
          <span class="field-hint">下方向现在是向下瞬移，不再快速下落。</span>
          <button type="button" class="text-link" data-action="open-keybinds">${U.icon('keyboard')}打开按键设置</button>
        </div>
        <div class="dash-panel" style="margin-top:16px">
          <div class="dash-panel-top">
            <h4>${U.icon('bolt')}左 / 右 / 下瞬移</h4>
            <label class="switch sm"><input type="checkbox" data-field="dash.enabled" ${c.dash.enabled ? 'checked' : ''}><span class="track"></span>启用</label>
          </div>
          <div class="dash-panel-body ${c.dash.enabled ? '' : 'disabled'}">
            <div class="field-grid four">
              <label class="field"><span>单侧瞬移距离 <span class="field-hint">px</span></span><input class="input" type="number" data-field="dash.distance" min="20" max="700" step="5" value="${c.dash.distance}"></label>
              <label class="field"><span>冷却 <span class="field-hint">秒 / 每个方向独立</span></span><input class="input" type="number" data-field="dash.cooldown" min=".3" max="15" step=".1" value="${c.dash.cooldown}"></label>
              <label class="field"><span>无敌时间 <span class="field-hint">秒</span></span><input class="input" type="number" data-field="dash.iframes" min="0" max="1.5" step=".05" value="${c.dash.iframes}"></label>
              <div class="field"><span>操作</span><div class="keycap" style="height:34px;justify-content:center">默认 Q / E / S</div></div>
            </div>
            <div class="section-note">${U.icon('spark')}默认 Q 向左、E 向右、S 向下瞬移。方向固定，但角色会转向瞬移的方向；三个方向各有独立冷却，用一个不会锁住另外两个。瞬移能穿过伤害和单向平台，但穿不过实体地面。</div>
          </div>
        </div>
      </section>`;
  }

  function projectileShapeOptions(selected) {
    return D.PROJECTILE_SHAPES.map((s) => `<option value="${s.id}" ${s.id === selected ? 'selected' : ''}>${U.esc(s.name)} ${s.glyph}</option>`).join('');
  }
  function shotConfigHTML(prefix, obj, shapeId) {
    const shape = shapeId || 'projectile';
    const isPulse = shape === 'pulse';
    const countMax = shape === 'barrage' ? 300 : shape === 'orbit' ? 60 : 30;
    const countLabel = shape === 'barrage' ? '飞刀总数' : shape === 'orbit' ? '环绕数量' : '弹体数量';
    const extra = shape === 'orbit'
      ? `<label class="field"><span>环绕持续时间 <span class="field-hint">秒</span></span><div class="input-group"><input class="input" type="number" data-field="${prefix}.effectDuration" min=".2" max="10" step=".1" value="${obj.effectDuration ?? 2}"><span class="unit">s</span></div></label>`
      : shape === 'barrage'
        ? `<label class="field"><span>生成间隔 <span class="field-hint">秒</span></span><div class="input-group"><input class="input" type="number" data-field="${prefix}.barrageInterval" min=".02" max="1" step=".01" value="${obj.barrageInterval ?? .05}"><span class="unit">s</span></div></label>
           <label class="field"><span>出现位置</span><select class="select" data-field="${prefix}.barrageFrom">
             <option value="edges" ${obj.barrageFrom !== 'top' ? 'selected' : ''}>场地四周</option>
             <option value="top" ${obj.barrageFrom === 'top' ? 'selected' : ''}>仅屏幕上方</option>
           </select></label>`
        : '';
    return `<div class="shot-config">
      <div class="shot-config-head">${U.icon('target')}<span><b>弹体设置</b><small>${isPulse ? '光束会朝面向方向极快展开，展开到射程后停留一小段时间；同一个目标每隔约 0.24 秒判定一次伤害。光束不可被击落，命中敌人也不会消失。' : `弹体呈扇形散开；外观形状只改变样子和大小，速度决定水平飞行快慢。弹体大小同时决定外观和判定范围，${D.PROJECTILE_SIZE_MIN}–${D.PROJECTILE_SIZE_MAX} px，每个角色的每一招都能单独设置。所有飞行弹体都不会被地形挡住，也不会在射程尽头消失——命中敌人或飞出场外一小段时间后才消失。`}</small></span></div>
      <div class="field-grid ${isPulse ? 'three' : 'four'}" style="margin-top:10px">
        ${isPulse ? '' : `<label class="field"><span>${countLabel}</span><div class="input-group"><input class="input" type="number" data-field="${prefix}.projectileCount" min="1" max="${countMax}" step="1" value="${obj.projectileCount ?? 1}"><span class="unit">发</span></div></label>`}
        <label class="field"><span>${isPulse ? '展开速度' : '弹体速度'} <span class="field-hint">px/s</span></span><div class="input-group"><input class="input" type="number" data-field="${prefix}.projectileSpeed" min="120" max="8000" step="10" value="${obj.projectileSpeed ?? 660}"><span class="unit">px/s</span></div></label>
        ${isPulse ? '' : `<label class="field"><span>弹体形状</span><select class="select" data-field="${prefix}.projectileShape">${projectileShapeOptions(obj.projectileShape || 'orb')}</select></label>`}
        <label class="field"><span>${isPulse ? '光束宽度' : '弹体大小'} <span class="field-hint">${D.PROJECTILE_SIZE_MIN}–${D.PROJECTILE_SIZE_MAX} px</span></span><div class="input-group"><input class="input" type="number" data-field="${prefix}.projectileSize" min="${D.PROJECTILE_SIZE_MIN}" max="${D.PROJECTILE_SIZE_MAX}" step="1" value="${obj.projectileSize ?? 10}"><span class="unit">px</span></div></label>
        ${isPulse ? `<label class="field"><span>光束持续 <span class="field-hint">秒</span></span><div class="input-group"><input class="input" type="number" data-field="${prefix}.effectDuration" min=".2" max="3" step=".05" value="${obj.effectDuration ?? .75}"><span class="unit">s</span></div></label>` : ''}
      </div>
      ${extra ? `<div class="field-grid four" style="margin-top:10px">${extra}</div>` : ''}
      ${isPulse ? '' : `<div class="row wrap" style="gap:18px;margin-top:12px;align-items:center">
        <label class="switch sm"><input type="checkbox" data-field="${prefix}.projectileBreaks" ${obj.projectileBreaks ? 'checked' : ''}><span class="track"></span>击落飞行物</label>
        <label class="switch sm"><input type="checkbox" data-field="${prefix}.projectileBreakable" ${obj.projectileBreakable !== false ? 'checked' : ''}><span class="track"></span>会被击落</label>
      </div>`}
      <div class="section-note">${isPulse ? '光束每次判定都会把碰到的敌人沿着光束方向推开；光束长度就是射程。' : shape === 'barrage' ? '按「出现位置」生成弹体：场地四周会从左右边缘飞出，仅屏幕上方则从画面顶部落下，都会径直飞向最近的敌人。' : shape === 'orbit' ? '弹体先绕着你旋转，然后逐个朝面朝方向飞出；碰到敌人造成伤害后消失。' : '多枚弹体在前方形成扇形攻击；每个目标只会受到第一枚飞刀伤害。'}</div>
    </div>`;
  }

  /* ------------------------------- tab: normal ------------------------------- */
  function renderNormal(c) {
    const n = c.normal;
    const isVector = !!(c.mechanics && c.mechanics.vector);
    const dps = (Number(n.damage) || 0) * (Number(n.attackSpeed) || 0);
    return `
      <section class="tab-section">
        <div class="tab-section-head">
          <div><h3>普通攻击</h3><p>没有普通攻击也是一种可行设计：关掉普通攻击，在被动里加碰触伤害，身体本身就是武器。</p></div>
          <div class="row wrap" style="gap:10px;align-items:center;flex:0 0 auto">
            <label class="switch sm" title="开启后每次普攻都会触发 1 秒慢镜头"><input type="checkbox" data-field="normal.slowmo" ${n.slowmo ? 'checked' : ''}><span class="track"></span>慢镜头</label>
            <label class="switch"><input type="checkbox" data-field="normal.enabled" ${n.enabled ? 'checked' : ''}><span class="track"></span>${n.enabled ? '已启用' : '关闭'}</label>
          </div>
        </div>
        ${!n.enabled ? `<div class="callout warn" style="margin-bottom:14px">${U.icon('spark')}<span><b>普通攻击已关闭。</b>按攻击键不会有任何动作。切换到被动页，添加碰触伤害，靠碰撞敌人来战斗。</span></div>` : ''}
        <div class="effect-callout"><span class="ec-label">客观效果</span><p>${U.esc(D.normalEffectText(c))}</p></div>
        <div class="field-grid">
          <label class="field"><span>普通攻击名字</span><input class="input" data-field="normal.name" maxlength="10" value="${U.esc(n.name)}"></label>
          <div class="field"><span>攻击方式</span>
            <div class="choice-cards two">
              <button type="button" class="choice-card ${n.style === 'melee' ? 'is-active' : ''}" data-style="melee"><span class="cc-glyph">◒</span><strong>近身挥击</strong><small>立刻命中身前</small></button>
              <button type="button" class="choice-card ${n.style === 'projectile' ? 'is-active' : ''}" data-style="projectile"><span class="cc-glyph">➤</span><strong>远程射击</strong><small>发射一枚弹体</small></button>
            </div>
          </div>
        </div>
        <div class="field-grid four" style="margin-top:14px">
          <label class="field"><span>伤害</span><div class="input-group"><input class="input" type="number" data-field="normal.damage" min="0" max="100" step="1" value="${n.damage}"><span class="unit">HP</span></div></label>
          <label class="field"><span>攻击速度</span><div class="input-group"><input class="input" type="number" data-field="normal.attackSpeed" min=".2" max="10" step=".1" value="${n.attackSpeed}"><span class="unit">/s</span></div></label>
          <label class="field"><span>${n.style === 'projectile' ? '射程' : '攻击范围'}</span><div class="input-group"><input class="input" type="number" data-field="normal.range" min="0" max="4000" step="10" value="${n.range}"><span class="unit">px</span></div></label>
          <label class="field"><span>击退</span><div class="input-group"><input class="input" type="number" data-field="normal.knockback" min="0" max="500" step="5" value="${n.knockback}"><span class="unit">px</span></div></label>
        </div>
        ${n.style === 'projectile' ? shotConfigHTML('normal', n, 'projectile') : ''}
        ${isVector && n.style === 'projectile' ? `<div class="section-note">被动「矢量维数」决定实际弹道数：当前维数 N 就会发射 N 条平行矢量射线，每条独立结算伤害。这里的「弹体数量」不会改变被动提供的额外射线。</div>` : ''}
        <div class="formula-strip" style="margin-top:13px">
          <span class="f-label">理论 DPS${isVector ? ' · 1 维' : ''}</span><b>${n.damage} × ${n.attackSpeed}/s</b>
          <span class="f-result">${dps.toFixed(1)}</span>
        </div>
      </section>
      <section class="tab-section">
        <div class="tab-section-head">
          <div><h3>普通攻击特性</h3><p>普通攻击命中时也能触发吸血、持续伤害、减速、破坏地形等效果。</p></div>
          <span class="badge">${n.mods.length}/6</span>
        </div>
        ${renderModsEditor(n.mods, 'normal', 'active')}
      </section>`;
  }

  /* ------------------------------- tab: ability ------------------------------- */
  function renderAbility(c, key) {
    const s = c.skills[key];
    const shape = D.SHAPE_MAP[s.shape] || D.SKILL_SHAPES[0];
    const type = D.TYPE_MAP[s.type] || D.SKILL_TYPES[0];
    const isRonin = c.id === 'char_ronin' || !!(c.mechanics && c.mechanics.ronin);
    const isVector = c.id === 'char_vector' || !!(c.mechanics && c.mechanics.vector);
    const shapes = D.SKILL_SHAPES.filter((sh) => (!sh.roninOnly || isRonin) && (!sh.vectorOnly || isVector));
    const label = key === 'skill1' ? '一技能' : key === 'skill2' ? '二技能' : '大招';
    const ultimate = key === 'ultimate';
    const presets = D.SKILL_PRESETS.slice(0, ultimate ? 4 : 5);
    return `
      <section class="tab-section">
        <div class="tab-section-head">
          <div><h3>创建${label}</h3><p>先选形状，再加类型和特性。技能类型会额外附带一个固定基础效果。</p></div>
          <span class="badge ${ultimate ? 'coral' : 'lime'}">${ultimate ? '大招' : '主动 / ' + (key === 'skill1' ? '01' : '02')}</span>
        </div>

        <div class="ability-hero-banner">
          <div class="ability-icon-big">${shape.glyph}</div>
          <div class="ability-hero-copy"><b>${U.esc(s.name)} <span class="muted">/ ${shape.name} · ${type.name}</span></b><p>${U.esc(shape.desc)}</p></div>
          <div class="ability-hero-meta"><span>冷却</span><b>${s.cooldown}<small>s</small></b></div>
        </div>
        <div class="effect-callout"><span class="ec-label">客观效果</span><p>${U.esc(D.skillEffectText(c, key))}</p></div>

        <div class="ability-name-row">
          <label class="field"><span>技能名字</span><input class="input" data-field="skills.${key}.name" maxlength="12" value="${U.esc(s.name)}"></label>
          <label class="field"><span>冷却 <span class="field-hint">秒</span></span><input class="input" type="number" data-field="skills.${key}.cooldown" min=".5" max="90" step=".5" value="${s.cooldown}"></label>
        </div>
        <div class="row wrap" style="gap:12px;align-items:center;margin-top:10px">
          <label class="switch sm" title="施放这个技能时触发 1 秒慢镜头"><input type="checkbox" data-field="skills.${key}.slowmo" ${s.slowmo !== false ? 'checked' : ''}><span class="track"></span>慢镜头特写</label>
          <span class="micro-note">触发时时间降到 40%，持续 1 秒；重复触发只刷新时间，不叠加。</span>
        </div>

        <div style="margin-top:14px">
          <span class="field-label">技能类型 <span class="field-hint">类型会附带一个基础效果，可与特性叠加</span></span>
          <div class="ability-type-row" style="margin-top:6px">
            ${D.SKILL_TYPES.map((t) => `<button type="button" class="type-pill ${s.type === t.id ? 'is-active' : ''}" data-type="${t.id}" style="--tc:${t.color}"><span class="tp-dot"></span>${U.esc(t.name)}</button>`).join('')}
          </div>
          <div class="section-note lime">${U.icon('spark')}<span><b>${type.name}基础效果：</b>${U.esc(type.desc)}</span></div>
        </div>

        <div style="margin-top:15px">
          <span class="field-label">技能形状 <span class="field-hint">决定命中方式和威力值的含义</span></span>
          <div class="shape-choice-grid">
            ${shapes.map((sh) => `<button type="button" class="choice-card ${s.shape === sh.id ? 'is-active' : ''}" data-shape="${sh.id}"><span class="cc-glyph">${sh.glyph}</span><strong>${sh.name}</strong><small>${sh.desc.split(/[,，]/)[0].replace(/[.。]$/, '')}</small></button>`).join('')}
          </div>
        </div>

        <div class="field-grid three" style="margin-top:14px">
          <label class="field"><span>${shape.powerLabel}</span><div class="input-group"><input class="input" type="number" data-field="skills.${key}.damage" min="0" max="200" step="1" value="${s.damage}"><span class="unit">${shape.id === 'heal' ? 'HP' : shape.id === 'buff' ? '护盾' : 'HP'}</span></div></label>
          <label class="field ${shape.usesRange ? '' : 'is-disabled'}"><span>${shape.id === 'burst' || shape.id === 'zone' ? '效果半径' : '范围 / 距离'} <span class="field-hint">px</span></span><div class="input-group"><input class="input" type="number" data-field="skills.${key}.range" min="0" max="4000" step="10" value="${s.range}" ${shape.usesRange ? '' : 'disabled'}><span class="unit">px</span></div></label>
          <div class="field"><span>技能定位</span><div class="formula-strip" style="height:36px;padding:0 9px"><span class="f-label" style="margin-right:auto">${type.name}</span><b style="color:${type.color};font-size:10px">${type.glyph}</b></div></div>
        </div>
        <div class="section-note">${U.icon('target')}${U.esc(shape.desc)}${ultimate ? ' 大招通常需要更长的冷却；可以用技能刷新或冷却特性换取爆发节奏。' : ''}</div>
        ${['projectile', 'orbit', 'barrage', 'pulse'].includes(shape.id) ? shotConfigHTML(`skills.${key}`, s, shape.id) : ''}
      </section>

      <section class="tab-section">
        <div class="tab-section-head">
          <div><h3>技能特性</h3><p>给技能附加额外行为。可以同时启用多个特性，效果会叠加。</p></div>
          <span class="badge lime">${s.mods.length}/6</span>
        </div>
        ${renderModsEditor(s.mods, key, 'active')}
      </section>

      <section class="tab-section">
        <div class="tab-section-head"><div><h3>快捷预设</h3><p>套用一套可直接使用的技能配置；之后仍可修改特性和数值。</p></div></div>
        <div class="preset-strip">
          ${presets.map((pr) => `<button type="button" class="preset-chip" data-preset="${pr.id}">${U.esc(pr.name)} <span>${U.esc(pr.note)}</span></button>`).join('')}
        </div>
      </section>`;
  }

  /* ------------------------------- tab: passive ------------------------------- */
  function renderPassive(c) {
    const pa = c.passive;
    const trigger = D.TRIGGER_MAP[pa.trigger] || D.TRIGGER_MAP.always;
    const noAttack = !c.normal.enabled;
    const contactMod = pa.mods.find((m) => m.id === 'contact');
    const options = D.TRIGGERS;
    return `
      <section class="tab-section">
        <div class="tab-section-head">
          <div><h3>角色被动</h3><p>被动由一个触发条件和一组特性组成。常驻属性整场战斗都生效；其他触发方式只在对应事件发生时生效。</p></div>
          <span class="badge lime">被动</span>
        </div>
        <div class="effect-callout"><span class="ec-label">客观效果</span><p>${U.esc(D.passiveEffectText(c))}</p></div>
        ${noAttack && !contactMod ? `<div class="callout warn" style="margin-bottom:14px">${U.icon('spark')}<span><b>这个角色没有普通攻击，也没有碰触伤害。</b>想保留“身体即武器”的玩法，可以一键把碰触伤害加到常驻被动里。</span><button class="btn sm primary" type="button" data-quick-contact>添加碰触伤害</button></div>` : ''}
        <div class="passive-trigger-panel">
          <div>
            <div class="identity-fields">
              <label class="field"><span>被动名字</span><input class="input" data-field="passive.name" maxlength="12" value="${U.esc(pa.name)}"></label>
              <label class="field"><span>触发条件</span><div class="trigger-pill is-active" style="pointer-events:none;width:100%;justify-content:center">${trigger.glyph} ${trigger.name}</div></label>
            </div>
            <label class="field" style="margin-top:12px"><span>简介</span><textarea class="textarea" data-field="passive.desc" maxlength="160" rows="2">${U.esc(pa.desc || '')}</textarea></label>
            <div style="margin-top:12px">
              <span class="field-label">更改触发条件</span>
              <div class="trigger-list">
                ${options.map((t) => `<button type="button" class="trigger-pill ${pa.trigger === t.id ? 'is-active' : ''}" data-passive-trigger="${t.id}">${t.glyph} ${t.name}</button>`).join('')}
              </div>
              <div class="trigger-explain">${U.esc(trigger.desc)}</div>
            </div>
            <div class="row wrap" style="gap:12px;align-items:center;margin-top:12px">
              <label class="switch sm" title="被动真正触发时开启 1 秒慢镜头"><input type="checkbox" data-field="passive.slowmo" ${pa.slowmo !== false ? 'checked' : ''}><span class="track"></span>慢镜头特写</label>
              <span class="micro-note">常驻被动不会触发；命中、受伤、击杀、施放和周期触发会。频繁触发的被动（如命中时）会反复刷新慢镜头，觉得太慢可以在这里关掉。</span>
            </div>
            ${pa.trigger === 'periodic' ? `<label class="field" style="margin-top:12px"><span>触发间隔 <span class="field-hint">秒</span></span><div class="input-group"><input class="input" type="number" data-field="passive.interval" min="2" max="30" step="1" value="${pa.interval || 8}"><span class="unit">s</span></div></label>` : ''}
          </div>
          <div class="passive-box">
            <div class="passive-head"><div class="passive-glyph">◈</div><div><b>${U.esc(pa.name)}</b><span>${trigger.name} · ${pa.mods.length} 个特性</span></div></div>
            <div class="modifier-list" style="margin-top:11px">${pa.mods.length ? U.traitTagsHTML(pa.mods, { permanent: pa.trigger === 'always' }) : '<span class="mod-empty">还没有装配特性</span>'}</div>
            <div class="section-note">${U.icon('spark')}触发条件为常驻时，常驻属性整场战斗都生效；触发类效果可以单独设置持续时间。减伤按递减曲线计算，点得越多，每点收益越低。</div>
          </div>
        </div>
      </section>
      <section class="tab-section">
        <div class="tab-section-head"><div><h3>被动特性</h3><p>最多 6 个。部分特性只适用于特定触发条件。</p></div><span class="badge lime">${pa.mods.length}/6</span></div>
        ${renderModsEditor(pa.mods, 'passive', 'passive', { permanent: pa.trigger === 'always' })}
      </section>`;
  }

  /* ------------------------------- tab: awaken ------------------------------- */
  function awakenValueText(v) {
    const n = Number(v) || 0;
    return Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10);
  }
  function awakenSlotInfo(c, slot) {
    if (slot === 'normal') return { name: c.normal.name || '普通攻击', sub: c.normal.enabled ? (c.normal.style === 'projectile' ? '远程普攻' : '近身普攻') : '已关闭' };
    if (slot === 'passive') return { name: c.passive.name || '被动', sub: (D.TRIGGER_MAP[c.passive.trigger] || D.TRIGGER_MAP.always).name + '触发' };
    const s = c.skills[slot];
    const shape = D.SHAPE_MAP[s.shape] || D.SKILL_SHAPES[0];
    const type = D.TYPE_MAP[s.type] || D.SKILL_TYPES[0];
    return { name: s.name, sub: shape.name + ' · ' + type.name };
  }
  function awakenSlotCount(c, slot) {
    const cfg = c.awaken[slot];
    if (!cfg) return 0;
    return (cfg.mods || []).length + Object.keys(cfg.set || {}).length;
  }
  function renderAwakenNums(c, slot) {
    const fields = D.awakenFields(c, slot);
    if (!fields.length) {
      return `<div class="section-note">${U.icon('spark')}被动没有独立数值。下面的觉醒词条会在被动触发时额外结算，和原被动叠加。</div>`;
    }
    const set = c.awaken[slot].set || {};
    const offNote = slot === 'normal' && !c.normal.enabled
      ? `<div class="callout warn" style="margin-bottom:12px">${U.icon('spark')}<span><b>普通攻击已关闭。</b>这里的觉醒数值不会生效；如果不需要，可以把这一页的改动清空。</span></div>`
      : '';
    return `${offNote}<div class="awaken-nums">${fields.map((f) => {
      const base = D.awakenBaseValue(c, slot, f.id);
      const over = set[f.id] != null;
      const shown = over ? set[f.id] : base;
      return `<div class="awaken-num ${over ? 'is-on' : ''}">
        <div class="an-top"><span>${U.esc(f.label)}</span><em class="an-base">基础 ${awakenValueText(base)}${U.esc(f.unit)}</em>${over ? '<b class="an-flag">已改写</b>' : ''}</div>
        <div class="an-control">
          <input class="input" type="number" data-awaken-num data-slot="${slot}" data-key="${f.id}" min="${f.min}" max="${f.max}" step="${f.step}" value="${awakenValueText(shown)}">
          <span class="an-unit">${U.esc(f.unit)}</span>
          <button type="button" class="an-reset" data-awaken-reset data-slot="${slot}" data-key="${f.id}" title="恢复基础值" ${over ? '' : 'disabled'}>↺</button>
        </div>
      </div>`;
    }).join('')}</div>`;
  }
  function renderAwaken(c) {
    const aw = c.awaken;
    const slot = D.AWAKEN_SLOT_MAP[state.awakenTab] ? state.awakenTab : 'skill1';
    const cfg = aw[slot];
    const info = awakenSlotInfo(c, slot);
    const total = D.awakenChangeCount(c);
    const isPassive = slot === 'passive';
    return `
      <section class="tab-section awaken-tab">
        <div class="tab-section-head">
          <div><h3>觉醒设置</h3><p>觉醒是角色的第二形态：每个技能都能追加词条、改写数值，原始技能完全不受影响。围猎模式里被围猎的一方（玩家）默认以觉醒状态出场，猎人保持普通状态；其他模式可以在「准备开打 → 觉醒状态」里切换。</p></div>
          <div class="row wrap" style="gap:10px;align-items:center;flex:0 0 auto">
            <span class="badge ${total ? 'lime' : ''}">${total ? total + ' 项改动' : '未设置'}</span>
            <label class="switch"><input type="checkbox" data-field="awaken.enabled" ${aw.enabled ? 'checked' : ''}><span class="track"></span>${aw.enabled ? '已启用' : '已关闭'}</label>
          </div>
        </div>

        <div class="awaken-identity">
          <div class="tab-section-head" style="margin-bottom:10px">
            <div><h3>觉醒身份</h3><p>角色进入觉醒后，战前立绘、对战 HUD 和准备开打角色卡会改用这里的名字、称号和介绍；基础身份不会被改写。</p></div>
            <span class="badge lime">${U.esc((c.awakenName || c.name) + (c.awakenTitle ? ' · ' + c.awakenTitle : ''))}</span>
          </div>
          <div class="identity-fields">
            <label class="field"><span>觉醒名</span><input class="input" data-field="awakenName" maxlength="10" value="${U.esc(c.awakenName || '')}" placeholder="${U.esc(c.name)}"></label>
            <label class="field"><span>觉醒称号 / 介绍</span><input class="input" data-field="awakenTitle" maxlength="28" value="${U.esc(c.awakenTitle || '')}" placeholder="${U.esc(c.title)}"></label>
            <label class="field span-2"><span>觉醒简介</span><textarea class="textarea" data-field="awakenDesc" maxlength="200" rows="2" placeholder="留空会沿用基础简介。">${U.esc(c.awakenDesc || '')}</textarea></label>
          </div>
          <div class="section-note">${U.icon('spark')}留空表示沿用基础名字 / 称号 / 简介。觉醒身份只影响觉醒状态下的显示，不会改变存档里原来的角色名。</div>
        </div>

        <div class="awaken-banner ${aw.enabled ? 'on' : 'off'}">
          ${U.icon('spark')}
          <span><b>${aw.enabled ? '觉醒可用' : '觉醒已关闭'}</b>${aw.enabled ? '：围猎中只有被围猎的一方（玩家）默认进入觉醒，猎人保持普通状态；其他模式在「准备开打 → 觉醒状态」里开启。' : '：这个角色在本场不会进入觉醒，即使战斗设置里打开了觉醒状态。'}</span>
        </div>

        <div class="effect-callout"><span class="ec-label">觉醒后效果</span><p>${U.esc(
          slot === 'passive' ? D.passiveEffectText(D.awakenCharacter(c))
            : slot === 'normal' ? D.normalEffectText(D.awakenCharacter(c))
              : D.skillEffectText(D.awakenCharacter(c), slot)
        )}</p></div>

        <div class="awaken-changer">
          ${D.AWAKEN_SLOTS.map((s) => {
            const n = awakenSlotCount(c, s.id);
            return `<button type="button" class="awaken-chip ${s.id === slot ? 'is-active' : ''} ${n ? 'has-change' : ''}" data-awaken-tab="${s.id}">
              <span class="ac-glyph">${s.glyph}</span><span class="ac-name">${s.name}</span><span class="ac-count">${n ? n : '—'}</span>
            </button>`;
          }).join('')}
        </div>

        <div class="awaken-slot-head">
          <div class="awaken-slot-icon">${D.AWAKEN_SLOT_MAP[slot].glyph}</div>
          <div class="awaken-slot-copy"><b>${U.esc(info.name)}</b><span>${U.esc(info.sub)} · ${isPassive ? '被动词条' : '觉醒数值与词条'}</span></div>
          <button type="button" class="text-link" data-awaken-clear="${slot}" ${(cfg.mods.length + Object.keys(cfg.set || {}).length) ? '' : 'disabled'}>清空这一项的觉醒</button>
        </div>

        ${renderAwakenNums(c, slot)}

        <div class="awaken-mods-head">
          <span class="mini-label">觉醒词条</span>
          <span class="badge">${cfg.mods.length}/${D.AWAKEN_MAX_MODS}</span>
        </div>
        ${renderModsEditor(cfg.mods, 'awaken:' + slot, modeFor(slot))}
        <div class="section-note">${U.icon('target')}这里的词条与数值只在觉醒状态生效；它们会和${isPassive ? '被动本身' : '技能原有的' + (slot === 'normal' ? '普攻' : '特性')}叠加。数值留空即使用基础值，点 ↺ 可以恢复。</div>
      </section>`;
  }

  /* ------------------------------- modifiers UI ------------------------------- */
  function renderModsEditor(mods, group, mode, context) {
    const rows = (mods || []).map((m, i) => {
      const t = D.TRAIT_MAP[m.id];
      if (!t) return '';
      return `<div class="mod-row ${t.noValue ? 'no-value' : ''}" style="--trait:${t.color}">
        <div class="mod-glyph">${t.glyph}</div>
        <div class="mod-copy"><b>${U.esc(t.name)}</b><small>${U.esc(t.desc)}</small></div>
        ${U.traitModControlsHTML(m, t, { group, index: i, permanent: context && context.permanent })}
        <button type="button" class="mod-rm" data-remove-mod data-group="${group}" data-index="${i}" aria-label="移除特性">×</button>
      </div>`;
    }).join('');
    return `<div class="modifier-editor">
      <div class="mod-header"><span class="mini-label">特性调整</span><span class="mod-count">${mods.length}/6</span></div>
      <div class="mod-editor-list">${rows || '<div class="mod-empty">还没有特性。点下面的按钮打开特性库。</div>'}</div>
      <button type="button" class="add-mod-btn" data-add-mod="${group}" data-mode="${mode}" ${mods.length >= 6 ? 'disabled' : ''}>${U.icon('plus')}添加特性${mods.length >= 6 ? '（已达上限）' : ''}</button>
      <div class="mod-helper">特性可以自由组合到技能、普通攻击和被动上。每类特性的参数含义不同；限时特性可以单独设置持续时间，常驻属性不会过期。</div>
    </div>`;
  }

  /* ------------------------------- preview ------------------------------- */
  function paintAll() {
    const p = project();
    const c = activeChar();
    const profile = $('#fighterProfileCanvas');
    // v16: on the 觉醒 tab the big preview shows the awakened form. It is a
    // derived copy — the stored character keeps every base number.
    const previewChar = state.tab === 'awaken' && !c.sealed && c.awaken.enabled && D.characterHasAwaken(c)
      ? D.awakenCharacter(c)
      : c;
    if (profile) R.paintPortrait(profile, previewChar, { bust: false, label: false });
    root()?.querySelectorAll('[data-roster-avatar]').forEach((canvas) => {
      const ch = p.characters.find((x) => x.id === canvas.getAttribute('data-roster-avatar'));
      if (ch) R.paintPortrait(canvas, ch, { label: false });
    });
  }
  function schedulePreview() {
    if (state.previewRaf) return;
    state.previewRaf = requestAnimationFrame(() => {
      state.previewRaf = 0;
      paintAll();
    });
  }
  function mountPracticePreview() {
    const mount = $('#practicePreviewMount');
    if (!mount || !SF.PracticePreview) return;
    const c = activeChar();
    const slot = mount.getAttribute('data-preview-slot') || 'normal';
    SF.PracticePreview.mount(mount, {
      char: c,
      slot,
      awaken: state.tab === 'awaken' && c.awaken.enabled && D.characterHasAwaken(c),
      target: 'dummy'
    });
  }
  function schedulePracticeRefresh() {
    if (state.previewRefreshTimer) clearTimeout(state.previewRefreshTimer);
    state.previewRefreshTimer = setTimeout(() => {
      state.previewRefreshTimer = 0;
      mountPracticePreview();
    }, 420);
  }
  function setupPreviewObserver() {
    if (state.previewObserver) state.previewObserver.disconnect();
    const art = root()?.querySelector('.fighter-profile-art');
    if (!art) return;
    const ro = new ResizeObserver(() => paintAll());
    ro.observe(art);
    state.previewObserver = ro;
  }

  /* ------------------------------- stats update ------------------------------- */
  function updateStatsDom() {
    const c = activeChar();
    const shown = state.tab === 'awaken' && !c.sealed && c.awaken.enabled && D.awakenChangeCount(c)
      ? D.awakenCharacter(c) : c;
    const set = (id, v) => { const el = $('#' + id); if (el) el.innerHTML = v; };
    set('statHp', String(c.hp));
    set('statSpeed', `${c.speed}<small> px/s</small>`);
    set('statJump', `${c.jumpHeight}<small> px</small>`);
    set('statDps', c.normal.enabled ? (Number(c.normal.damage) * Number(c.normal.attackSpeed)).toFixed(1) : '—');
    const name = $('#profileName'); if (name) name.textContent = shown.name;
    const title = $('#profileTitle'); if (title) title.textContent = shown.title;
    const tags = $('#profileTags');
    if (tags) tags.innerHTML = (c.tags || []).map((t) => `<span class="badge">${U.esc(t)}</span>`).join('') || '<span class="badge">未分类</span>';
    const warn = root()?.querySelector('.profile-warning');
    const noAttack = !c.normal.enabled;
    const hasContact = (c.passive.mods || []).some((m) => m.id === 'contact' && c.passive.trigger === 'always');
    if (warn && (!noAttack || hasContact)) warn.remove();
    if (!warn && noAttack && !hasContact) {
      const body = root()?.querySelector('.fighter-profile-body');
      if (body) {
        const div = document.createElement('div');
        div.className = 'profile-warning';
        div.innerHTML = `${U.icon('spark')}<span>没有普通攻击，也没有常驻的碰触伤害被动。这个角色无法近身造成伤害。</span>`;
        const quick = body.querySelector('.profile-quick');
        if (quick) body.insertBefore(div, quick);
      }
    }
  }

  function updateBasicFootValues(c) {
    root()?.querySelectorAll('[data-stat-row]').forEach((row) => {
      const path = row.getAttribute('data-stat-row');
      const value = getByPath(c, path);
      const foot = row.querySelector('[data-foot-value]');
      const unit = path === 'size' ? 'px' : path === 'hp' ? ' HP' : path === 'speed' ? ' px/s' : path === 'jumpHeight' ? ' px' : path === 'jumpInterval' ? ' ms' : '';
      if (foot) foot.textContent = `${value}${unit}`;
    });
    const jumpFoot = root()?.querySelector('[data-stat-row="jumpHeight"] .slider-foot span');
    if (jumpFoot) jumpFoot.textContent = `约 ${(c.jumpHeight / D.TILE).toFixed(1)} 格高；空中可无限跳跃`;
  }

  function syncFieldInputs(path, value) {
    const mount = root();
    if (!mount) return;
    mount.querySelectorAll(`[data-field="${path}"]`).forEach((el) => {
      if (el === document.activeElement) {
        if (el.type === 'range') el.style.setProperty('--pct', rangePercent(el));
        return;
      }
      if (el.type === 'checkbox') el.checked = !!value;
      else el.value = value;
      if (el.type === 'range') el.style.setProperty('--pct', rangePercent(el));
    });
    const row = mount.querySelector(`[data-stat-row="${path}"]`);
    if (row) {
      const v = Number(value);
      const unit = path === 'hp' ? ' HP' : path === 'speed' ? ' px/s' : path === 'jumpHeight' ? ' px' : path === 'jumpInterval' ? ' ms' : 'px';
      const foot = row.querySelector('[data-foot-value]');
      if (foot) foot.textContent = v + unit;
    }
  }
  function rangePercent(el) {
    const min = Number(el.min) || 0;
    const max = Number(el.max) || 100;
    return Math.max(0, Math.min(100, (Number(el.value) - min) / (max - min) * 100)) + '%';
  }

  /* ------------------------------- events ------------------------------- */
  function bindOnce() {
    const mount = root();
    if (!mount || mount.dataset.fighterBound) return;
    mount.dataset.fighterBound = '1';
    mount.addEventListener('click', onRootClick);
    mount.addEventListener('input', onRootInput);
    mount.addEventListener('change', onRootInput);
  }

  function onRootClick(e) {
    const select = e.target.closest('[data-select-fighter]');
    if (select) {
      const id = select.getAttribute('data-select-fighter');
      if (project().ui.activeFighterId !== id) {
        project().ui.activeFighterId = id;
        state.tab = 'basic';
        SF.App.markDirty();
        render();
      }
      return;
    }
    const tab = e.target.closest('[data-tab]');
    if (tab) { state.tab = tab.getAttribute('data-tab'); render(); return; }
    const form = e.target.closest('[data-form]');
    if (form) {
      activeChar().form = form.getAttribute('data-form');
      SF.App.markDirty();
      render();
      U.Audio.play('click');
      return;
    }
    const style = e.target.closest('[data-style]');
    if (style) {
      activeChar().normal.style = style.getAttribute('data-style');
      SF.App.markDirty();
      render();
      return;
    }
    const type = e.target.closest('[data-type]');
    if (type) {
      const s = abilityOf(state.tab);
      if (s) { s.type = type.getAttribute('data-type'); SF.App.markDirty(); render(); }
      return;
    }
    const shape = e.target.closest('[data-shape]');
    if (shape) {
      const s = abilityOf(state.tab);
      if (s) { s.shape = shape.getAttribute('data-shape'); SF.App.markDirty(); render(); }
      return;
    }
    const preset = e.target.closest('[data-preset]');
    if (preset) {
      const pr = D.SKILL_PRESETS.find((x) => x.id === preset.getAttribute('data-preset'));
      const s = abilityOf(state.tab);
      if (pr && s) {
        s.type = pr.type;
        s.shape = pr.shape;
        s.cooldown = pr.cooldown;
        s.damage = pr.damage;
        s.range = pr.range;
        s.mods = D.cloneTraitMods(pr.mods);
        SF.App.markDirty();
        render();
        U.toast('已套用预设“' + pr.name + '”。');
      }
      return;
    }
    const trigger = e.target.closest('[data-passive-trigger]');
    if (trigger) {
      activeChar().passive.trigger = trigger.getAttribute('data-passive-trigger');
      SF.App.markDirty();
      render();
      return;
    }
    const awakenTab = e.target.closest('[data-awaken-tab]');
    if (awakenTab) {
      state.awakenTab = awakenTab.getAttribute('data-awaken-tab');
      render();
      return;
    }
    const awakenReset = e.target.closest('[data-awaken-reset]');
    if (awakenReset) {
      const slot = awakenReset.getAttribute('data-slot');
      const key = awakenReset.getAttribute('data-key');
      const cfg = activeChar().awaken[slot];
      if (cfg && cfg.set) {
        delete cfg.set[key];
        SF.App.markDirty();
        render();
      }
      return;
    }
    const awakenClear = e.target.closest('[data-awaken-clear]');
    if (awakenClear) {
      const slot = awakenClear.getAttribute('data-awaken-clear');
      const cfg = activeChar().awaken[slot];
      if (cfg) {
        cfg.mods = [];
        cfg.set = {};
        SF.App.markDirty();
        render();
        U.toast('已清空这一项的觉醒改动。');
      }
      return;
    }
    const addMod = e.target.closest('[data-add-mod]');
    if (addMod) {
      const group = addMod.getAttribute('data-add-mod');
      const mode = addMod.getAttribute('data-mode');
      const mods = groupMods(group);
      U.traitPicker({
        mode,
        existing: mods.map((m) => m.id),
        title: group === 'passive' || group === 'awaken:passive' ? '添加被动特性' : (String(group).indexOf('awaken:') === 0 ? '添加觉醒词条' : '添加技能特性'),
        subtitle: group === 'passive' || group === 'awaken:passive' ? '被动可以携带常驻属性，或带触发条件的战斗效果。' : (String(group).indexOf('awaken:') === 0 ? '词条只在觉醒状态生效，会和技能原有的特性叠加。' : '给技能附加一个额外效果；添加后仍可调整数值。'),
        onPick(t) {
          if (mods.length >= 6) { U.toast('每个技能或被动最多 6 个特性。', 'warn'); return; }
          if (mods.some((m) => m.id === t.id)) { U.toast('这个特性已经在列表里了。', 'warn'); return; }
          mods.push(D.defaultModFor(t.id));
          SF.App.markDirty();
          render();
          U.toast('已添加“' + t.name + '”。');
        }
      });
      return;
    }
    const rm = e.target.closest('[data-remove-mod]');
    if (rm) {
      const group = rm.getAttribute('data-group');
      const index = Number(rm.getAttribute('data-index'));
      const mods = groupMods(group);
      if (mods[index]) {
        const name = D.TRAIT_MAP[mods[index].id]?.name || '特性';
        mods.splice(index, 1);
        SF.App.markDirty();
        render();
        U.toast('已移除“' + name + '”。');
      }
      return;
    }
    const quick = e.target.closest('[data-quick-contact]');
    if (quick) {
      const c = activeChar();
      if (!c.passive.mods.some((m) => m.id === 'contact')) c.passive.mods.push({ id: 'contact', value: 12 });
      c.passive.trigger = 'always';
      SF.App.markDirty();
      render();
      U.toast('碰触伤害已加到常驻被动。');
      return;
    }
    const action = e.target.closest('[data-action]');
    if (action) {
      const a = action.getAttribute('data-action');
      if (a === 'new-fighter') createCharacter();
      else if (a === 'duplicate-fighter') duplicateCharacter();
      else if (a === 'delete-fighter') deleteCharacter();
      else if (a === 'test-fighter') {
        project().lobby.p1CharId = activeChar().id;
        SF.App.markDirty();
        SF.App.go('battle');
      } else if (a === 'test-dummy') {
        if (SF.BattleSetup && SF.BattleSetup.startTraining) SF.BattleSetup.startTraining(activeChar().id);
      } else if (a === 'open-keybinds') {
        if (SF.BattleSetup && SF.BattleSetup.openKeybinds) SF.BattleSetup.openKeybinds();
      }
    }
  }

  function filterRoster(query) {
    const q = String(query || '').trim().toLowerCase();
    const list = root() && root().querySelector('[data-roster-list]');
    if (!list) return;
    list.querySelectorAll('[data-roster-name]').forEach((card) => {
      const hay = card.getAttribute('data-roster-name') || '';
      card.hidden = !!q && !hay.includes(q);
    });
  }

  function onRootInput(e) {
    const rosterSearch = e.target.closest('[data-roster-search]');
    if (rosterSearch) {
      state.rosterQuery = rosterSearch.value;
      filterRoster(state.rosterQuery);
      return;
    }
    const awNum = e.target.closest('[data-awaken-num]');
    if (awNum) {
      const slot = awNum.getAttribute('data-slot');
      const key = awNum.getAttribute('data-key');
      const def = D.AWAKEN_FIELD_MAP[key];
      const cfg = activeChar().awaken[slot];
      if (!cfg || !def) return;
      let v = Number(awNum.value);
      if (!Number.isFinite(v)) v = def.min;
      const clamped = U.clamp(v, def.min, def.max);
      cfg.set[key] = clamped;
      if (e.type === 'change') awNum.value = clamped;
      const row = awNum.closest('.awaken-num');
      if (row) row.classList.add('is-on');
      SF.App.markDirty();
      if (e.type === 'change') render();
      return;
    }
    const refreshTarget = e.target.closest('[data-mod-target]');
    if (refreshTarget) {
      const group = refreshTarget.getAttribute('data-group');
      const index = Number(refreshTarget.getAttribute('data-index'));
      const mods = groupMods(group);
      const mod = mods[index];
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
    const modDuration = e.target.closest('[data-mod-duration]');
    if (modDuration) {
      const group = modDuration.getAttribute('data-group');
      const index = Number(modDuration.getAttribute('data-index'));
      const mods = groupMods(group);
      const mod = mods[index];
      if (!mod) return;
      const t = D.TRAIT_MAP[mod.id];
      let v = Number(modDuration.value);
      if (!Number.isFinite(v)) v = D.traitDuration(mod);
      mod.duration = U.clamp(v, t.durationMin, t.durationMax);
      if (e.type === 'change') modDuration.value = mod.duration;
      SF.App.markDirty();
      return;
    }
    const modInput = e.target.closest('[data-mod-value]');
    if (modInput) {
      const group = modInput.getAttribute('data-group');
      const index = Number(modInput.getAttribute('data-index'));
      const mods = groupMods(group);
      const mod = mods[index];
      if (!mod) return;
      const t = D.TRAIT_MAP[mod.id];
      let v = Number(modInput.value);
      if (!Number.isFinite(v)) v = t.value;
      const clamped = U.clamp(v, t.min, t.max);
      mod.value = t.noValue ? 0 : clamped;
      if (e.type === 'change') modInput.value = clamped;
      const effective = modInput.closest('.mod-row')?.querySelector('[data-mod-effective]');
      if (effective) effective.textContent = D.traitEffectiveHint(mod);
      SF.App.markDirty();
      return;
    }
    const tags = e.target.closest('[data-tags]');
    if (tags) {
      activeChar().tags = tags.value.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 5);
      updateStatsDom();
      SF.App.markDirty();
      return;
    }
    const field = e.target.closest('[data-field]');
    if (!field) return;
    const path = field.getAttribute('data-field');
    const isNumber = field.type === 'number' || field.type === 'range';
    let value;
    if (field.type === 'checkbox') value = field.checked;
    else if (isNumber) {
      value = Number(field.value);
      if (!Number.isFinite(value)) return;
      const min = field.min !== '' ? Number(field.min) : -Infinity;
      const max = field.max !== '' ? Number(field.max) : Infinity;
      value = U.clamp(value, min === -Infinity ? -Infinity : min, max === Infinity ? Infinity : max);
    } else value = field.value;
    setByPath(activeChar(), path, value);
    SF.App.markDirty();
    syncFieldInputs(path, value);
    if (field.type === 'range') {
      field.style.setProperty('--pct', rangePercent(field));
    }
    if (path === 'name' || path === 'title' || path === 'tags') updateStatsDom();
    if (path === 'awakenName' || path === 'awakenTitle') {
      // The profile header shows the awakened identity while this tab is open;
      // keep it in sync without a full re-render.
      const el = path === 'awakenName' ? $('#profileName') : $('#profileTitle');
      const fallback = path === 'awakenName' ? activeChar().name : activeChar().title;
      if (el) el.textContent = String(value || fallback);
    }
    if (path === 'hp' || path === 'speed' || path === 'jumpHeight' || path === 'size') updateStatsDom();
    if (field.type === 'color') {
      const label = field.parentElement.querySelector('span');
      if (label) label.textContent = String(value).toUpperCase();
    }
    if (path === 'normal.damage' || path === 'normal.attackSpeed') {
      const dps = $('#statDps');
      if (dps) dps.textContent = activeChar().normal.enabled ? (activeChar().normal.damage * activeChar().normal.attackSpeed).toFixed(1) : '—';
    }
    if (path === 'name' || path === 'color' || path === 'accent' || path === 'title' || path === 'handle' || path === 'size' || path === 'form'
      || path === 'awakenName' || path === 'awakenTitle' || path === 'awakenDesc') schedulePreview();
    if (path === 'normal.enabled' || path === 'dash.enabled') {
      SF.App.markDirty();
      render();
      return;
    }
    if (path === 'sealed') {
      const c = activeChar();
      if (c.sealed && !project().characters.some((x) => x.id !== c.id && !x.sealed)) {
        c.sealed = false;
        SF.App.markDirty();
        render();
        U.toast('至少要保留一个可选择的角色。', 'warn');
        return;
      }
      ensureLobbyAfterSeal(c);
      SF.App.markDirty();
      SF.App.updateChrome();
      render();
      return;
    }
    if (path === 'awaken.enabled') {
      SF.App.markDirty();
      render();
      return;
    }
    if (path === 'passive.trigger') { render(); return; }
    if (state.tab === 'basic') updateBasicFootValues(activeChar());
    schedulePracticeRefresh();
  }

  /* ------------------------------- CRUD ------------------------------- */
  // v15: sealing a character must not leave the battle setup pointing at a
  // character that can no longer be picked.
  function ensureLobbyAfterSeal(c) {
    const p = project();
    const open = p.characters.filter((x) => !x.sealed);
    const pool = open.length ? open : p.characters;
    if (!c.sealed) return;
    if (p.lobby.p1CharId === c.id) p.lobby.p1CharId = pool[0].id;
    if (p.lobby.p2CharId === c.id) p.lobby.p2CharId = pool[Math.min(1, pool.length - 1)].id;
    p.lobby.enemyCharIds = (p.lobby.enemyCharIds || []).map((id) => (id === c.id ? pool[0].id : id));
  }

  function createCharacter() {
    const c = D.createCharacter(project());
    project().ui.activeFighterId = c.id;
    state.tab = 'basic';
    SF.App.markDirty();
    SF.App.updateChrome();
    if (SF.App.currentView === 'fighters') render();
    else SF.App.go('fighters');
    U.toast('新角色已加入角色列表。');
    return c;
  }
  function duplicateCharacter() {
    const p = project();
    const src = activeChar();
    const copy = D.clone(src);
    copy.id = D.uid('char');
    copy.name = (src.name + ' II').slice(0, 10);
    copy.handle = '副本 / ' + (p.characters.length + 1);
    p.characters.push(copy);
    p.ui.activeFighterId = copy.id;
    SF.App.markDirty();
    SF.App.updateChrome();
    render();
    U.toast('已复制为“' + copy.name + '”。');
  }
  async function deleteCharacter() {
    const p = project();
    if (p.characters.length <= 1) { U.toast('至少保留一个角色。', 'warn'); return; }
    const c = activeChar();
    const ok = await U.confirmDialog({
      title: '删除角色',
      message: `“${U.esc(c.name)}”以及所有引用它的技能、被动和配装都会被删除。`,
      confirmLabel: '删除这个角色',
      danger: true
    });
    if (!ok) return;
    p.characters = p.characters.filter((x) => x.id !== c.id);
    if (!p.characters.some((x) => x.id === p.lobby.p1CharId)) p.lobby.p1CharId = p.characters[0].id;
    if (!p.characters.some((x) => x.id === p.lobby.p2CharId)) p.lobby.p2CharId = p.characters[Math.min(1, p.characters.length - 1)].id;
    p.lobby.enemyCharIds = p.lobby.enemyCharIds.filter((id) => p.characters.some((x) => x.id === id));
    while (p.lobby.enemyCharIds.length < 2) p.lobby.enemyCharIds.push(p.characters[0].id);
    p.ui.activeFighterId = p.characters[0].id;
    state.tab = 'basic';
    SF.App.markDirty();
    SF.App.updateChrome();
    render();
    U.toast('角色已删除。');
  }

  function init() {
    // state is kept between visits so creators can resume the last tab.
  }

  SF.Fighters = { render, init, createCharacter };
})(window.SF);
