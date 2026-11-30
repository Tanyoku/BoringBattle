/* ============================================================
   BORING FIGHT — application shell, project IO, navigation
   ============================================================ */
window.SF = window.SF || {};
(function (SF) {
  'use strict';
  const D = SF.DATA;
  const U = SF.Util;
  const $ = U.$;
  const $$ = U.$$;
  let saveTimer = null;
  let pendingSave = false;
  let storageWarned = false;

  const VIEW_META = {
    overview: { crumb: '总览', module: 'Overview' },
    arena: { crumb: '场地', module: 'ArenaEditor' },
    fighters: { crumb: '角色', module: 'Fighters' },
    relics: { crumb: '饰品', module: 'Relics' },
    battle: { crumb: '准备开打', module: 'BattleSetup' }
  };

  const App = {
    project: null,
    currentView: 'overview',
    booted: false
  };

  const GAME_TITLE = '无聊的格斗';

  function formatTitle(project) {
    return project.name === GAME_TITLE || project.name === 'Boring Fight'
      ? GAME_TITLE
      : project.name + ' · ' + GAME_TITLE;
  }

  function init() {
    const loaded = U.loadProject();
    App.project = loaded.project;
    U.Audio.setEnabled(App.project.settings.sound !== false);
    document.title = formatTitle(App.project);
    updateChrome();
    setSaveState(loaded.fromStorage ? 'saved' : 'saved', loaded.fromStorage ? '已保存' : '示例项目');
    bindGlobal();
    bindViewNav();
    if (SF.Overview && SF.Overview.init) SF.Overview.init();
    if (SF.ArenaEditor && SF.ArenaEditor.init) SF.ArenaEditor.init();
    if (SF.Fighters && SF.Fighters.init) SF.Fighters.init();
    if (SF.Relics && SF.Relics.init) SF.Relics.init();
    if (SF.BattleSetup && SF.BattleSetup.init) SF.BattleSetup.init();
    if (SF.Online && SF.Online.init) SF.Online.init();
    switchView('overview', { initial: true });
    setTimeout(() => {
      const boot = $('#bootScreen');
      if (boot) boot.classList.add('is-done');
      $('#appShell').hidden = false;
      setTimeout(() => { if (boot) boot.remove(); }, 700);
    }, 430);
    if (loaded.error) setTimeout(() => U.toast(loaded.error, 'warn', 4800), 900);
    else if (!loaded.fromStorage) setTimeout(() => U.toast('示例项目已载入。可以直接开打，也可以动手修改。', '', 3400), 950);
    if (SF.Tutorial) SF.Tutorial.maybeStart(loaded);
    App.booted = true;
  }

  function bindViewNav() {
    document.addEventListener('click', (e) => {
      // The view containers themselves also carry data-view. Only treat the
      // sidebar/topbar navigation controls as navigation, otherwise every
      // click inside an editor would re-render that view and swallow input.
      const viewEl = e.target.closest('[data-view]');
      if (viewEl && !viewEl.classList.contains('view')) {
        e.preventDefault();
        const view = viewEl.getAttribute('data-view');
        if (VIEW_META[view] && view !== App.currentView) {
          U.Audio.play('nav');
          switchView(view);
        }
        return;
      }
      const actionEl = e.target.closest('[data-action]');
      if (!actionEl) return;
      const action = actionEl.getAttribute('data-action');
      handleAction(action, actionEl);
    });
  }

  function handleAction(action, el) {
    switch (action) {
      case 'toggle-rail':
        $('#rail').classList.toggle('is-open');
        $('#railScrim').classList.toggle('is-open');
        break;
      case 'close-sidebar':
      case 'close-rail':
        closeRail();
        break;
      case 'open-project-menu': openProjectMenu(); break;
      case 'project-settings': openProjectSettings(); break;
      case 'open-help': openHelp(); break;
      case 'import-project': $('#importFile').click(); break;
      case 'export-project': exportProject(); break;
      case 'save-project': saveNow(true); U.toast('项目已保存到当前浏览器。'); break;
      case 'toggle-sound': toggleSound(); break;
      case 'restart-tutorial':
        if (SF.Tutorial) SF.Tutorial.restart();
        break;
      default: break;
    }
  }

  function closeRail() {
    $('#rail').classList.remove('is-open');
    $('#railScrim').classList.remove('is-open');
  }

  function bindGlobal() {
    $('#railScrim').addEventListener('click', closeRail);
    $('#importFile').addEventListener('change', onImportFile);
    window.addEventListener('beforeunload', () => {
      if (pendingSave || saveTimer) {
        try { U.saveProject(App.project); } catch (_) {}
      }
    });
    document.addEventListener('keydown', (e) => {
      const inGame = !$('#gameRoot').hidden;
      const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement && document.activeElement.tagName);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (!inGame) saveNow(true);
        return;
      }
      if (e.key === 'Escape' && !inGame) {
        const modal = $('#modalRoot');
        if (!modal.hidden) return; // modal itself closes through its own path
        closeRail();
      }
    });
    document.addEventListener('pointerdown', () => U.Audio.resume(), { once: true });
    document.addEventListener('click', (e) => {
      if (e.target.closest('.btn, .nav-item, .top-btn, .tool-btn, .editor-tab, .realm-tab, .arena-tab')) U.Audio.play('click');
    });
    // global modal escape and backdrop
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (!$('#gameRoot').hidden) return;
      const modalRoot = $('#modalRoot');
      if (!modalRoot.hidden && !document.querySelector('.key-capture')) {
        const closeBtn = modalRoot.querySelector('[data-modal-close]');
        if (closeBtn) closeBtn.click();
      }
    });
  }

  function switchView(view, opts) {
    if (!VIEW_META[view]) return;
    const prevMeta = VIEW_META[App.currentView];
    if (prevMeta && prevMeta.module && SF[prevMeta.module] && SF[prevMeta.module].leave) {
      try { SF[prevMeta.module].leave(); } catch (_) {}
    }
    App.currentView = view;
    $$('.view').forEach((v) => { v.hidden = v.getAttribute('data-view') !== view; });
    $$('.nav-item').forEach((n) => n.classList.toggle('is-active', n.getAttribute('data-view') === view));
    $('#crumbSection').textContent = '无聊的格斗';
    $('#crumbDetail').textContent = VIEW_META[view].crumb;
    const scroll = $(`.view[data-view="${view}"] .view-scroll`);
    if (scroll) scroll.scrollTop = 0;
    closeRail();
    const module = SF[VIEW_META[view].module];
    if (module) {
      if (module.render) {
        try { module.render(opts || {}); }
        catch (err) {
          console.error(err);
          U.toast('这个编辑器加载时出错了：' + err.message, 'error', 5000);
        }
      }
      if (module.enter) {
        try { module.enter(opts || {}); } catch (_) {}
      }
    } else {
      const root = $('#' + ({ overview: 'overviewRoot', arena: 'arenaRoot', fighters: 'fightersRoot', relics: 'relicsRoot', battle: 'battleSetupRoot' }[view]));
      if (root) root.innerHTML = `<div class="empty"><span class="em-icon">${U.icon('spark')}</span><strong>编辑器还在组装中</strong><p>刷新页面，稍后再试。</p></div>`;
    }
    updateChrome();
  }

  function updateChrome() {
    const p = App.project;
    if (!p) return;
    const nameEl = $('#railProjectName');
    if (nameEl) nameEl.textContent = p.name;
    const navArena = $('#navArenaCount');
    const navFighter = $('#navFighterCount');
    const navRelic = $('#navRelicCount');
    if (navArena) navArena.textContent = p.arenas.length;
    if (navFighter) navFighter.textContent = p.characters.length;
    if (navRelic) navRelic.textContent = p.relics.length;
    const railMeta = $('#railProjectMeta');
    if (railMeta) railMeta.textContent = `${p.arenas.length} 个场地 · ${p.characters.length} 个角色`;
    document.title = formatTitle(p);
  }

  function setSaveState(kind, label) {
    const root = $('#saveState');
    const text = $('#saveStateText');
    if (!root || !text) return;
    root.classList.remove('is-saved', 'is-saving', 'is-error');
    root.classList.add(kind === 'saved' ? 'is-saved' : kind === 'saving' ? 'is-saving' : 'is-error');
    text.textContent = label;
  }

  function markDirty() {
    if (!App.project) return;
    pendingSave = true;
    updateChrome();
    setSaveState('saving', '保存中…');
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = null;
      saveNow(false);
    }, 520);
  }

  function saveNow(showToast) {
    if (!App.project) return;
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
    try {
      U.saveProject(App.project);
      pendingSave = false;
      setSaveState('saved', '已保存');
      if (showToast) U.toast('项目已保存。');
      updateChrome();
    } catch (err) {
      setSaveState('error', '保存失败');
      if (!storageWarned) {
        storageWarned = true;
        U.toast('无法写入浏览器存储。请导出一份项目备份。', 'error', 5200);
      }
    }
  }

  function exportProject() {
    if (!App.project) return;
    const p = JSON.parse(JSON.stringify(App.project));
    p.updatedAt = Date.now();
    const safe = (p.name || 'sidebrawl').replace(/[\\/:*?"<>|]/g, '_');
    U.downloadFile(`${safe}.sidebrawl.json`, JSON.stringify(p, null, 2));
    U.toast('项目文件已导出。');
    U.Audio.play('pick');
  }

  async function onImportFile(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await U.readFile(file);
      const raw = JSON.parse(text);
      const p = D.normalizeProject(raw);
      const ok = await U.confirmDialog({
        title: '导入项目',
        message: `这会把当前项目替换成“${U.esc(p.name)}”。还没导出的改动都会丢失。`,
        confirmLabel: '导入并打开',
        cancelLabel: '取消',
        danger: false
      });
      if (!ok) return;
      applyProject(p);
      U.toast('项目已导入。');
    } catch (err) {
      console.error(err);
      U.toast('导入失败：这不是有效的无聊的格斗项目文件。', 'error', 4400);
    }
  }

  function applyProject(p, opts) {
    App.project = p;
    U.saveProject(p);
    pendingSave = false;
    updateChrome();
    setSaveState('saved', '已保存');
    U.Audio.setEnabled(p.settings.sound !== false);
    if (SF.Overview && SF.Overview.render && App.currentView === 'overview') {
      SF.Overview.render();
      SF.Overview.enter();
    } else {
      switchView('overview');
    }
    if (!(opts && opts.silent)) U.toast('已切换项目。');
  }

  async function newBlankProject() {
    const ok = await U.confirmDialog({
      title: '新建空白项目',
      message: '这会把所有内容清空为一个空场地、一个未成形的角色和三个饰品。请先导出当前项目。',
      confirmLabel: '创建空白项目',
      cancelLabel: '取消'
    });
    if (!ok) return;
    applyProject(D.blankProject(), { silent: true });
    U.toast('空白项目已创建。先画一块能站的地面。');
  }

  async function restoreSample() {
    const ok = await U.confirmDialog({
      title: '恢复示例项目',
      message: '这会重新加载无聊的格斗示例项目，并覆盖当前项目。',
      confirmLabel: '恢复示例',
      cancelLabel: '取消',
      danger: true
    });
    if (!ok) return;
    applyProject(D.sampleProject(), { silent: true });
    U.toast('示例项目已恢复。');
  }

  function openProjectMenu() {
    const p = App.project;
    U.openModal({
      title: '项目文件',
      subtitle: '所有内容都会自动保存在这个浏览器里。项目文件是唯一能跨浏览器带走的备份。',
      size: 'lg',
      body: `<div class="project-menu">
        <div class="project-menu-hero">
          <div class="pm-mark">${U.icon('layers')}</div>
          <div class="pm-copy"><span class="eyebrow">当前项目</span><h4>${U.esc(p.name)}</h4><p>${U.esc(p.tagline)}</p><div class="pm-meta"><span>${p.arenas.length} 个场地</span><i></i><span>${p.characters.length} 个角色</span><i></i><span>${p.relics.length} 个饰品</span><i></i><span>更新于 ${U.formatDate(p.updatedAt)}</span></div></div>
          <button class="btn sm outline" type="button" data-menu-action="settings">${U.icon('settings')}项目设置</button>
        </div>
        <div class="project-menu-grid">
          <button class="menu-action" type="button" data-menu-action="export"><span class="ma-icon">${U.icon('download')}</span><span><b>导出项目</b><small>下载 .sidebrawl.json 备份，或分享给别人</small></span></button>
          <button class="menu-action" type="button" data-menu-action="import"><span class="ma-icon">${U.icon('upload')}</span><span><b>导入项目</b><small>打开收到的项目文件</small></span></button>
          <button class="menu-action" type="button" data-menu-action="blank"><span class="ma-icon">${U.icon('plus')}</span><span><b>新建空白项目</b><small>从一个空场地重新开始</small></span></button>
          <button class="menu-action" type="button" data-menu-action="sample"><span class="ma-icon">${U.icon('refresh')}</span><span><b>恢复示例项目</b><small>重新加载无聊的格斗示例</small></span></button>
          <button class="menu-action" type="button" data-menu-action="tutorial"><span class="ma-icon">${U.icon('keyboard')}</span><span><b>新手引导</b><small>再看一遍角色、选人和第一场战斗</small></span></button>
        </div>
        <div class="project-menu-note">${U.icon('save')}<span>项目保存在 <code>localStorage</code> 里。清理浏览器数据、使用无痕模式或换浏览器，都可能丢失项目。经常导出是最稳妥的备份。</span></div>
      </div>`,
      onMount(root, close) {
        root.querySelectorAll('[data-menu-action]').forEach((b) => b.addEventListener('click', async () => {
          const act = b.getAttribute('data-menu-action');
          if (act === 'export') { exportProject(); }
          else if (act === 'import') { close(); setTimeout(() => $('#importFile').click(), 80); }
          else if (act === 'blank') { close(); setTimeout(newBlankProject, 80); }
          else if (act === 'sample') { close(); setTimeout(restoreSample, 80); }
          else if (act === 'tutorial') { close(); setTimeout(() => { if (SF.Tutorial) SF.Tutorial.restart(); }, 100); }
          else if (act === 'settings') { close(); setTimeout(openProjectSettings, 80); }
        }));
      }
    });
  }

  function openProjectSettings() {
    const p = App.project;
    const m = U.openModal({
      title: '项目设置',
      subtitle: '项目文字、文件信息，以及受击无敌这类全局对战参数。',
      size: 'lg',
      body: `<div class="modal-form-grid">
        <label class="field"><span>项目名称</span><input class="input" data-ps="name" maxlength="24" value="${U.esc(p.name)}"></label>
        <label class="field"><span>作者 / 工作室</span><input class="input" data-ps="author" maxlength="24" value="${U.esc(p.author)}"></label>
        <label class="field" style="grid-column:1/-1"><span>一句话简介</span><input class="input" data-ps="tagline" maxlength="80" value="${U.esc(p.tagline)}"></label>
        <label class="field" style="grid-column:1/-1"><span>项目描述</span><textarea class="textarea" data-ps="description" maxlength="280">${U.esc(p.description)}</textarea></label>
        <label class="field" style="grid-column:1/-1"><span>受击无敌时间 <span class="field-hint">秒 · 0 表示取消</span></span>
          <div class="input-group"><input class="input" type="number" data-ps="hurtInvuln" min="0" max="2" step="0.05" value="${Math.max(0, Math.min(2, Number(p.settings.hurtInvuln) || 0))}"><span class="unit">s</span></div>
          <span class="field-hint">被打中后的短暂无敌。设为 0 时完全取消，同一发攻击里的多枚弹体、每一跳持续伤害都能独立命中。</span>
        </label>
      </div>
      <div class="settings-options">
        <label class="switch"><input type="checkbox" data-ps="sound" ${p.settings.sound !== false ? 'checked' : ''}><span class="track"></span>开启界面和对战音效</label>
        <label class="switch"><input type="checkbox" data-ps="showFps" ${p.settings.showFps ? 'checked' : ''}><span class="track"></span>对战时显示帧率和实体数量</label>
      </div>
      <div class="project-menu-note" style="margin-top:15px">${U.icon('wifi')}<span>联机对战需要随包附带的 <b>server.js</b> 启动器。离线单人和本地双人不需要它。</span></div>`,
      footer: `<button class="btn ghost" type="button" data-modal-close>取消</button><button class="btn primary" type="button" data-save-project-settings>保存设置</button>`,
      onMount(root, close) {
        root.querySelector('[data-save-project-settings]').addEventListener('click', () => {
          const get = (key) => {
            const el = root.querySelector(`[data-ps="${key}"]`);
            if (!el) return '';
            return el.type === 'checkbox' ? el.checked : el.value.trim();
          };
          const name = get('name') || '未命名项目';
          p.name = name.slice(0, 24);
          p.author = (get('author') || '匿名工作室').slice(0, 24);
          p.tagline = (get('tagline') || '一句还没想好的简介。').slice(0, 80);
          p.description = get('description').slice(0, 280);
          p.settings.sound = !!get('sound');
          p.settings.showFps = !!get('showFps');
          p.settings.hurtInvuln = Math.max(0, Math.min(2, Number(get('hurtInvuln')) || 0));
          U.Audio.setEnabled(p.settings.sound);
          markDirty();
          close();
          updateChrome();
          const module = SF[VIEW_META[App.currentView].module];
          if (module && module.render) module.render();
          U.toast('项目设置已更新。');
        });
      }
    });
    return m;
  }

  function openHelp() {
    U.openModal({
      title: '制作手册 / 现场手册',
      subtitle: '从场地、角色到饰品和对战。',
      size: 'xl',
      body: `<div class="help-hero"><span class="help-mark">BF</span><div><h4>画场地、做角色，然后开打。</h4><p>无聊的格斗有四个部分：场地、角色、饰品和对战。每一部分都能单独编辑。最快的上手方式：画一个有高低差的场地，做一个手感合适的角色，带三个饰品，开一局 1v1 试试。</p></div></div>
      <div class="help-grid">
        <section class="help-section">
          <div class="help-section-head">${U.icon('map')}<div><span>01 / 场地</span><b>画地形</b></div></div>
          <ul class="rule-list">
            <li>拖动画笔可以连续涂；拉一个矩形可以一次填满一块区域；用橡皮擦清除。</li>
            <li>每种地面的效果不同：冰面会打滑，弹簧和跳板会把人弹高，尖刺会扣生命。</li>
            <li>普通的地打不碎、也没有任何效果；跳板会被地形破坏打碎，打碎后位置就空出来了。</li>
            <li>玻璃板是单向平台：可以从上面落上去，地形破坏会把它打碎。</li>
            <li>P1 / P2 / E2 / E3 是出生位置。选出生点工具，然后点画布。</li>
          </ul>
        </section>
        <section class="help-section">
          <div class="help-section-head">${U.icon('user')}<div><span>02 / 角色</span><b>做角色</b></div></div>
          <ul class="rule-list">
            <li>身体大小会改变判定框和外观。身体越大，越难躲开飞行道具。</li>
            <li>移动、跳跃和瞬身分别调整。空中跳跃次数不限，但受跳跃间隔限制。</li>
            <li>普攻可以关掉。把碰触伤害放进常驻被动，角色就能靠身体接触造成伤害。</li>
            <li>技能 1、技能 2 和终极技能各有自己的冷却和形态。形态决定怎么打中，词条决定额外效果。</li>
            <li><b>封存</b>：角色编辑器「基础」页可以把角色封存。封存的角色仍然存在、也能继续编辑，只是会排在对战选人列表末尾并显示为不可选；随时可以解封。默认封存了岚、蚀、砾、鸢。角色名单、对战选人和饰品库都是竖排的，封存项默认排在最后。</li>
            <li><b>角色名单</b>：左边是竖排名单，角色多的时候可以直接搜索。名单上方是角色预览和「对靶试招」小窗口：它会用真实战斗引擎自动施放当前页的普攻 / 技能，对着木桩或杂兵演示弹道、范围和命中，改完数值稍等片刻就会重放。</li>
            <li><b>技能效果</b>：每个技能页都会自动生成一段「客观效果」，只读当前伤害、冷却、弹道、词条和引擎规则，不改写技能名或角色简介。点「技能效果总览」可以一次看完整套技能。</li>
            <li><b>觉醒</b>：角色编辑器「觉醒」页给每个技能追加词条、改写数值。觉醒只在这个角色进入觉醒状态时生效；围猎模式默认让被围猎的一方（玩家）觉醒，猎人保持普通状态。对战位则在每个位置单独开关觉醒：同一场里可以只有一个人觉醒。</li>
            <li><b>觉醒名字</b>：角色进入觉醒后会改用「觉醒」页里的名字、称号和介绍：新叶忍者 → <b>枯影</b>（平静地用飞刀埋葬）、品粪师 → <b>欲望主厨</b>（人类有三大欲望…）、末日浪人 → <b>最后剑豪</b>（我拒绝了结束）、矢量之王 → <b>相位神</b>（↑↑↓↓←→←→）、拳击手 → <b>极限人</b>（纵横世界的花海）、波澜 → <b>镜海</b>（今日方知我是我）、福音 → <b>无能上帝</b>（胆怯的神明）。这些身份只影响觉醒状态下的显示，基础角色名不会被改写。</li>
            <li><b>觉醒形象</b>：没有封存的角色有专属的觉醒外观——枯影的枯叶兜帽与暗影刀、欲望主厨的金冠与三颗欲望球、最后剑豪的七把幽灵刀与冷色刀光、相位神的青色相位残影与指令冠、极限人的花海与冠军腰带、镜海的静水倒影与镜面碎片、无能上帝的血色王座与碎裂光环。角色编辑器停在「觉醒」页时，左侧大预览会直接显示觉醒形象；准备开打页的角色卡也会在对局开启觉醒时使用觉醒名字和觉醒形象。封存角色不会显示觉醒形象，解封后恢复。</li>
            <li><b>波澜</b>：形态模板是「执浪者」。被动「潮心」是一套<b>能量值</b>：能量条显示在冷却条下方，普攻命中 +1，二技能 +5（觉醒后所有获取翻倍）。<b>未觉醒上限 25</b>，<b>镜海上限 50</b>；能量值填满上限时会自动刷新大招（大招冷却立刻清零）。普攻「剑影」是很快的长距离近战挥刀（150 px），可以击落飞行物。一技能「水花刀」给刀附魔，接下来 5 次普攻各多射出一道剑气（觉醒后 10 次）。二技能「水瀑流朦」短冷却：回 20 生命、+5 能量、0.5 秒无敌。大招「波塞冬之潮」（20 秒冷却）消耗全部能量，挥出巨型剑气：大小 70 + 5×消耗能量，每段伤害 25 + 2×消耗能量；未觉醒和镜海都会让剑气穿过敌人，每 0.35 秒对同一目标结算一次伤害；只有镜海额外附加 150 px 击退。未觉醒攒满 25 时是 195 px、每段 75 伤害；镜海攒满 50 时是 320 px、每段 125 伤害。专属饰品「潮信歌」让二技能额外获得 20 护盾。觉醒为「镜海」：能量获取翻倍、挥刀范围 150 → 210、剑气 5 → 10 道、二技能冷却减半。</li>
            <li><b>福音</b>：形态模板是「圣徒」。被动「祈祷」：每次释放技能使同队所有存活角色（包括自己）+1 <b>力量</b>；觉醒后每次普攻也触发。力量每点使所有直接伤害 +1，持续伤害 / 反伤 / 自伤不计，HUD 会显示「力量 ×N」。普攻是 5 颗同高度等距流星斜向前下砸（觉醒 13 颗），每颗 3 伤害、独立结算、碰到敌人或离开屏幕才消失。一技能「环星祈愿」（7 秒 / 觉醒 4.5 秒）：20 颗流星环绕 1 秒，拦截敌方飞行物，每次拦截回 2 生命并减 2% 一技能冷却，结束时按各自切向同时射出。二技能「圣井」（3 秒 / 觉醒 1 秒，0.9.5 存档默认）：46px 半径光柱，队友和自己每 0.5 秒回 4 生命，持续 5 秒；觉醒后光柱每 0.5 秒对敌人造成 5 伤害。大招「圣骑士团」（40 秒）：14 名圣骑士从背侧屏幕外由下到上冲出，穿透敌人、按 0.35 秒结算 2 伤害并击退；觉醒「血色军团」为 24 名、速度更快、冷却 34 秒。专属饰品「黯淡十字」使圣井半径 +70%。觉醒为「无能上帝」。</li>
            <li><b>拳击手</b>：普攻「拳影」向前打出一个半透明的拳头形状飞行物，大小约为末日浪人普攻斩击的一半（32 px），向前飞 250 px 后消失；伤害 8、攻速 4 次/秒，命中时才结算伤害。它是真实飞行物，可以被击落，但自己无法击落别的飞行物。普攻会按「直拳 → 刺拳 → 勾拳 → 上勾拳」四张拳影图轮流出拳，图像只影响外观。被动「杀死命运」每次受到攻击回复 1 生命，并按已损生命提高攻速；一技能「潜能爆发」+300% 攻速、4 秒；二技能「贴身闪」向敌人所在方向瞬身（2.5 秒冷却）；大招「无终连打」10 秒内让拳影图像变大并分批回复共 150 生命。专属饰品「旧相片」按已损生命比例提供一半的免伤。觉醒为「极限人」：受击额外获得 2 护盾，潜能爆发提升到 +500%，大招期间移速增加。</li>
            <li>木桩测试会直接进入测试场地，显示当前 DPS、平均 DPS、峰值、总伤害、命中次数和技能占比。</li>
          </ul>
        </section>
        <section class="help-section">
          <div class="help-section-head">${U.icon('spark')}<div><span>03 / 词条</span><b>组合词条</b></div></div>
          <ul class="rule-list">
            <li>词条可以直接放在技能上，也可以放在被动或饰品上，在命中、受击、击杀或每隔一段时间触发。</li>
            <li>带时间的词条可以分别调数值和持续时间。减伤是递减的：叠得越多，每层给的越少。</li>
            <li>“技能刷新”可以指定技能 1、技能 2、瞬身或终极技能。正在施放的技能不能刷新自己。</li>
            <li>“地形破坏 / 地形生成”会改写碰撞层：打穿脚下的地面，或者在面前升起一块临时石台。</li>
            <li>远程普攻和飞行道具技能可以分别设置数量、速度、形状和大小。</li>
            <li><b>弹道 / 维度词条</b>：<b>矢量维数</b>（常驻给初始维数，主动技能施放时+维数；每维多一条矢量普攻射线）、<b>普攻弹道</b>（常驻，远程普攻额外+弹道）、<b>技能弹道</b>（这个技能额外+弹道，放在被动 / 饰品上影响所有投射物类技能）、<b>弹体穿透</b>（弹体穿人，每 0.22 秒对同一目标结算一次）。这些都在词条库的「弹道 / 维度」分类里。</li>
            <li><b>力量</b>：每 1 点使这个角色造成的所有直接伤害 +1；持续伤害、反伤 / 荆棘、自伤不吃。常驻「力量」词条给初始层数，触发「全队力量」词条给同队所有人加层。</li>
            <li>饰品可以选一个矢量图标（放大镜、羽毛、沙漏、旧相片、潮水、果实、仙人球、曲奇、十字等），显示在饰品卡、配装栏和战斗 HUD；选「自动」时会按饰品名字或标记字符匹配，例如名为「放大镜」的饰品会自动使用放大镜图标。</li>
            <li><b>新饰品</b>：腐烂水果（命中敌方或被敌方命中时，降低敌方 10% 攻速和 20% 移速，持续 3 秒）、仙人球（被敌方命中时对敌方造成 1 点反伤，这点反伤无视无敌）、潮信歌（波澜专属，二技能额外获得 20 护盾）、杏子曲奇（生命回复效率 +40%，10 点回血变 14 点）、黯淡十字（福音专属，圣井半径 +70%）。</li>
          </ul>
        </section>
        <section class="help-section">
          <div class="help-section-head">${U.icon('swords')}<div><span>04 / 对战</span><b>开打</b></div></div>
          <ul class="rule-list">
            <li><b>对战位</b>：六个位置，可以空着。每个位置单独选角色、开关觉醒、选玩家还是 AI、选分组（单人 / 队 1 / 队 2 / 队 3）。第一个玩家位用 P1 按键，第二个用 P2 按键，其余位置自动由 AI 操作。同队的人不会互相伤害，最后一支还有人的队伍获胜；计时结束时按队伍总生命比例判定。全部位置都是 AI 时进入观战：<b>T</b> 加速、<b>R</b> 重开、<b>空格 / Esc</b> 暂停。</li>
            <li><b>1vN 围猎</b>：击败所有角色，或者撑到计时结束。两边会不断刷出小怪；围猎默认让被围猎的一方（玩家）进入觉醒，猎人保持普通状态。</li>
            <li><b>木桩测试</b>：没有计时，也不会死。只有你和一个不会还手的木桩。</li>
            <li><b>进场立绘</b>：每场对战倒计时 3 秒时，双方的大幅立绘会从左右两侧快速滑入，显示角色名、称号和觉醒形态；倒计时结束立绘快速滑出，HUD 回到屏幕上。围猎模式右侧会依次排开全部猎人；木桩测试右侧是木桩。</li>
            <li><b>受击无敌</b>：在“项目设置”里调整，默认 0（取消）；想保留传统格斗的连击保护可以设成 0.2 秒。</li>
            <li><b>新手引导</b>：第一次进入游戏会自动出现，依次带你看角色、选角色，再打一场最简单的 1v1。跳过后不会反复弹出；想重看可以从「项目文件 → 新手引导」重新播放。</li>
            <li><b>技能效果表</b>：准备开打页右上角的「技能效果表」会列出全部角色技能和饰品的客观效果，支持搜索；封存项同样排在每个列表的末尾。</li>
          </ul>
        </section>
      </div>
      <div class="help-controls">
        <div>
          <span class="eyebrow">默认按键 / 玩家 1</span>
          <div class="help-key-grid">
            <span><b>A / D</b> 移动</span><span><b>空格</b> 多段跳</span><span><b>S</b> 下闪</span>
            <span><b>J</b> 普攻</span><span><b>K / L</b> 技能 1 / 2</span><span><b>C</b> 终极技能</span>
            <span><b>Q / E / S</b> 左闪 / 右闪 / 下闪</span><span><b>Esc / P</b> 暂停</span>
          </div>
        </div>
        <div>
          <span class="eyebrow">联机 / BETA</span>
          <p class="help-online">联机对战使用点对点 WebRTC。主机和客机通过 <b>server.js</b> 里的房间信令握手，之后对战数据走浏览器之间的直连数据通道。先启动服务，再在两台设备上打开同一个地址；如果连不上，先在同一局域网里试，或者检查浏览器是否拦截了局域网 / WebRTC。</p>
          <div class="help-note">${U.icon('wifi')}房间码 · 主机权威同步 · 推荐 Edge 或 Chrome</div>
        </div>
      </div>
      <div class="help-foot"><span>${U.icon('keyboard')}编辑器快捷键：Ctrl/Cmd + S 保存 · 场地编辑器里 Ctrl/Cmd + Z 撤销，Shift + Z 重做</span></div>`,
      footer: `<button class="btn primary" type="button" data-modal-close>开始制作</button>`
    });
  }

  function toggleSound() {
    const p = App.project;
    p.settings.sound = !(p.settings.sound !== false);
    U.Audio.setEnabled(p.settings.sound);
    markDirty();
    U.toast(p.settings.sound ? '音效已开启。' : '音效已静音。');
  }

  App.init = init;
  App.switchView = switchView;
  App.go = switchView;
  App.markDirty = markDirty;
  App.saveNow = saveNow;
  App.updateChrome = updateChrome;
  App.exportProject = exportProject;
  App.openHelp = openHelp;
  App.openProjectSettings = openProjectSettings;
  App.openProjectMenu = openProjectMenu;
  App.applyProject = applyProject;
  App.closeRail = closeRail;

  window.addEventListener('DOMContentLoaded', init);
  SF.App = App;
})(window.SF);
