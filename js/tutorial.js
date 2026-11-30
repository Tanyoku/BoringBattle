/* ============================================================
   BORING FIGHT — first-run tutorial
   A small spotlight guide: look at the roster, pick a fighter, and
   start one deliberately simple 1v1. The whole thing can be skipped or
   replayed from the project menu.
   ============================================================ */
window.SF = window.SF || {};
(function (SF) {
  'use strict';
  const D = SF.DATA;
  const U = SF.Util;
  const KEY = 'boringfight.tutorial.v1';
  const Tutorial = {
    active: false,
    step: 0,
    savedLobby: null,
    startedFight: false,
    timer: 0
  };
  let layer = null;
  let card = null;
  let spot = null;
  let positionTimer = 0;

  function safeGet() {
    try { return localStorage.getItem(KEY); } catch (_) { return null; }
  }
  function safeSet() {
    try { localStorage.setItem(KEY, 'done'); } catch (_) {}
  }

  function steps() {
    return [
      {
        title: '欢迎来到无聊的格斗',
        kicker: '新手引导 / 01',
        text: '这里不是一款要背出招表的游戏。场地、角色、技能和饰品都由你决定。先用一分钟看一遍最常用的三个地方：<b>角色</b>、<b>选人</b>、<b>开打</b>。',
        note: '随时可以跳过；之后也能从「项目文件 → 新手引导」重新播放。',
        primary: '开始引导',
        action() { go(1); }
      },
      {
        title: '先看看角色',
        kicker: '新手引导 / 02 · 角色',
        target: '[data-view="fighters"]',
        text: '侧栏的<b>角色</b>页是所有斗士的工作台。每个角色都有体型、生命、普攻、两个技能、一个大招和一个被动。',
        primary: '打开角色页',
        action() { SF.App.go('fighters'); go(2); }
      },
      {
        title: '从名单里选一个人',
        kicker: '新手引导 / 03 · 选择',
        target: '.fighter-roster',
        text: '角色名单现在是<b>竖向</b>的；角色很多时可以搜索。<b>已封存</b>的角色排在名单最后，仍然可以编辑，解封后才会出现在对战选人里。点一张卡，或直接点下面的按钮。',
        primary: '使用新叶忍者',
        action() {
          const p = SF.App.project;
          const pick = p.characters.find((c) => !c.sealed && c.id === 'char_newleaf')
            || p.characters.find((c) => !c.sealed)
            || p.characters[0];
          if (pick) {
            p.ui.activeFighterId = pick.id;
            SF.App.markDirty();
            if (SF.App.currentView !== 'fighters') SF.App.go('fighters');
            else if (SF.Fighters && SF.Fighters.render) SF.Fighters.render();
            requestAnimationFrame(() => {
              const cardEl = document.querySelector(`[data-select-fighter="${pick.id}"]`);
              if (cardEl && cardEl.scrollIntoView) cardEl.scrollIntoView({ block: 'center', behavior: 'smooth' });
            });
          }
          go(3);
        }
      },
      {
        title: '准备一场简单的对战',
        kicker: '新手引导 / 04 · 准备',
        target: '[data-view="battle"]',
        text: '接下来去<b>准备开打</b>。我会临时摆一个最简单的 1v1：你选中的角色对末日浪人，普通难度，120 秒，不开小兵。原来的对战位不会丢。',
        primary: '去准备开打',
        action() {
          prepareBeginnerBattle();
          SF.App.go('battle');
          go(4);
        }
      },
      {
        title: '开打',
        kicker: '新手引导 / 05 · 开打',
        target: '[data-action="start-match"]',
        text: '最后检查一眼：一个你控制的角色，一个 AI 对手，场地是平地。点<b>开始对战</b>，倒计时结束后就可以动了。',
        primary: '开始简单对战',
        action() {
          Tutorial.startedFight = true;
          if (SF.BattleSetup && SF.BattleSetup.startMatch) SF.BattleSetup.startMatch();
          setTimeout(() => {
            if (!document.querySelector('#gameRoot') || document.querySelector('#gameRoot').hidden) {
              U.toast('没有进入对战。回到准备页再点一次「开始对战」。', 'warn', 4200);
              go(4);
              return;
            }
            go(5);
          }, 360);
        }
      },
      {
        title: '你的按键',
        kicker: '新手引导 / 06 · 操作',
        ingame: true,
        text: `<div class="tut-keys">
          <span><b>A / D</b>移动</span><span><b>空格</b>跳跃</span><span><b>S</b>下闪</span>
          <span><b>J</b>普攻</span><span><b>K / L</b>技能 1 / 2</span><span><b>C</b>大招</span>
          <span><b>Q / E</b>左右瞬移</span><span><b>Esc / P</b>暂停</span>
        </div><p class="tut-inline-note">默认按键来自你的存档；如果改过键，以「按键设置」里显示的为准。先按 <b>J</b> 打一拳，再按 <b>K</b> 试试技能。</p>`,
        primary: '知道了，开打',
        action() { finish(true); U.toast('新手引导完成。祝你打得无聊。', '', 3800); }
      }
    ];
  }

  function prepareBeginnerBattle() {
    const p = SF.App.project;
    const open = p.characters.filter((c) => !c.sealed);
    const me = open.find((c) => c.id === p.ui.activeFighterId) || open.find((c) => c.id === 'char_newleaf') || open[0] || p.characters[0];
    const foe = open.find((c) => c.id === 'char_ronin' && c.id !== me.id)
      || open.find((c) => c.id !== me.id) || me;
    Tutorial.savedLobby = D.clone(p.lobby);
    p.lobby.mode = 'custom';
    p.lobby.arenaId = p.arenas.some((a) => a.id === 'arena_plain') ? 'arena_plain' : p.arenas[0].id;
    p.lobby.duration = 120;
    p.lobby.difficulty = 'easy';
    p.lobby.minionLevel = 'none';
    p.lobby.minionAssist = false;
    p.lobby.slowMode = false;
    p.lobby.slowmo = true;
    p.lobby.p1CharId = me.id;
    p.lobby.p2CharId = foe.id;
    p.lobby.p1Relics = [];
    p.lobby.p2Relics = [];
    p.lobby.slots = [
      { charId: me.id, awaken: false, ai: false, team: 1, relicIds: [] },
      { charId: foe.id, awaken: false, ai: true, team: 2, relicIds: [] },
      D.emptyLobbySlot(), D.emptyLobbySlot(), D.emptyLobbySlot(), D.emptyLobbySlot()
    ];
    SF.App.markDirty();
  }

  function restoreLobby() {
    if (!Tutorial.savedLobby || !SF.App.project) return;
    SF.App.project.lobby = Tutorial.savedLobby;
    Tutorial.savedLobby = null;
    SF.App.markDirty();
  }

  function maybeStart(loaded) {
    if (!loaded || loaded.fromStorage) return false;
    if (!U.storageAvailable) return false;
    if (safeGet()) return false;
    Tutorial.timer = setTimeout(() => start(), 1500);
    return true;
  }

  function start(opts) {
    if (Tutorial.active) return;
    if (Tutorial.timer) { clearTimeout(Tutorial.timer); Tutorial.timer = 0; }
    Tutorial.active = true;
    Tutorial.startedFight = false;
    Tutorial.savedLobby = null;
    document.body.classList.add('is-tutorial-open');
    layer = document.createElement('div');
    layer.className = 'tutorial-layer';
    layer.id = 'tutorialLayer';
    layer.innerHTML = '<div class="tutorial-spot" id="tutorialSpot"></div><div class="tutorial-card" id="tutorialCard" role="dialog" aria-live="polite"></div>';
    document.body.appendChild(layer);
    card = layer.querySelector('#tutorialCard');
    spot = layer.querySelector('#tutorialSpot');
    positionTimer = setInterval(positionSpot, 220);
    window.addEventListener('resize', positionSpot);
    document.addEventListener('click', onDocumentClick, true);
    if (SF.App.project && SF.App.currentView !== 'overview') SF.App.go('overview');
    go(0);
  }

  function onDocumentClick(e) {
    if (!Tutorial.active) return;
    if (Tutorial.step === 2 && e.target.closest('[data-select-fighter]')) {
      setTimeout(() => go(3), 260);
      return;
    }
    if (Tutorial.step === 4 && e.target.closest('[data-action="start-match"]')) {
      Tutorial.startedFight = true;
      setTimeout(() => {
        if (document.querySelector('#gameRoot') && !document.querySelector('#gameRoot').hidden) go(5);
      }, 500);
    }
  }

  function go(n) {
    const list = steps();
    if (n < 0 || n >= list.length) return;
    if (Tutorial.step === n && card && card.innerHTML) return;
    Tutorial.step = n;
    const step = list[n];
    const dots = list.map((_, i) => `<i class="${i < n ? 'is-done' : i === n ? 'is-on' : ''}"></i>`).join('');
    card.className = 'tutorial-card' + (step.ingame ? ' is-ingame' : '') + (n === 0 ? ' is-welcome' : '');
    card.innerHTML = `
      <div class="tut-top"><span class="tut-kicker">${step.kicker}</span><div class="tut-dots">${dots}</div></div>
      <h3>${step.title}</h3>
      <div class="tut-copy">${step.text}</div>
      ${step.note ? `<p class="tut-note">${step.note}</p>` : ''}
      <div class="tut-actions">
        <button type="button" class="btn ghost sm" data-tut-skip>跳过引导</button>
        <button type="button" class="btn primary" data-tut-next>${step.primary}</button>
      </div>`;
    card.querySelector('[data-tut-skip]').addEventListener('click', () => finish(false));
    card.querySelector('[data-tut-next]').addEventListener('click', () => {
      if (step.action) step.action();
      else go(n + 1);
    });
    positionSpot();
  }

  function targetRect() {
    const step = steps()[Tutorial.step];
    if (!step || !step.target) return null;
    const el = document.querySelector(step.target);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return null;
    return r;
  }

  function positionSpot() {
    if (!Tutorial.active || !spot) return;
    const r = targetRect();
    if (!r) {
      spot.style.opacity = '0';
      spot.style.boxShadow = 'none';
      return;
    }
    const pad = 8;
    spot.style.opacity = '1';
    spot.style.left = Math.round(r.left - pad) + 'px';
    spot.style.top = Math.round(r.top - pad) + 'px';
    spot.style.width = Math.round(r.width + pad * 2) + 'px';
    spot.style.height = Math.round(r.height + pad * 2) + 'px';
    spot.style.boxShadow = '0 0 0 9999px rgba(4, 7, 10, .72), 0 0 0 1px rgba(216,255,95,.55), 0 0 34px rgba(216,255,95,.12)';
  }

  function finish(done) {
    if (!Tutorial.active) return;
    Tutorial.active = false;
    if (positionTimer) clearInterval(positionTimer);
    positionTimer = 0;
    window.removeEventListener('resize', positionSpot);
    document.removeEventListener('click', onDocumentClick, true);
    if (layer) layer.remove();
    layer = null; card = null; spot = null;
    document.body.classList.remove('is-tutorial-open');
    // A skip also counts as seen; it can be replayed from the project menu.
    safeSet();
    // The tutorial battle borrows the board only for the first match; put the
    // player's saved setup back once the game is running.
    setTimeout(restoreLobby, Tutorial.startedFight ? 1800 : 0);
  }

  function restart() {
    safeSet();
    start({ force: true });
  }

  function snapshot() {
    return { active: Tutorial.active, step: Tutorial.step, card: card ? card.innerHTML : '', startedFight: Tutorial.startedFight };
  }

  SF.Tutorial = { maybeStart, start, finish, restart, snapshot, state: Tutorial };
})(window.SF);
