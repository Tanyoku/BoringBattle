/* ============================================================
   BORING FIGHT — data model, catalogs & sample project
   ============================================================ */
window.SF = window.SF || {};
(function (SF) {
  'use strict';

  // v22: the running save becomes the shipped default project (arena, seats,
  // controls, Gospel's 圣井 cooldown and the two custom relics), and the
  // projectile-like kit hooks become real, reusable 词条: 矢量维数, 普攻弹道,
  // 技能弹道 and 弹体穿透. Existing projects only receive the additive entries;
  // every stored number / name / description still wins.
  // v21: 福音 joins the roster with the 力量 / Strength mechanic, 黯淡十字
  // joins the relics, the running save's 春天芽 (25 %) and 新叶忍者 stun are
  // folded into the defaults, and the cinematic slow-motion rate drops from
  // 50 % to 40 %. The v20 slots / relics / characters are kept.
  // v20: the battle setup is rebuilt around 对战位 / battle slots. Six seats,
  // each with its own character, awakening switch, AI switch and team; empty
  // seats simply do not enter. Duel, local versus, AI-vs-AI and free-for-all
  // are all derived from the same slot list, so any 1v1, 2v2, 1v3 or 6-way
  // brawl can be created without a mode-specific UI. The balance numbers of
  // the running save are folded into the sample roster, 杏子曲奇 joins the
  // relics, and 波澜 / 矢量之王 / 品粪师 receive their kit changes.
  // v19: 波澜 joins the roster with her own 能量值 resource, 大混战 (free-for-all,
  // up to five seats) joins the battle modes, and three relics arrive. Every
  // number already stored in an older save is left exactly as it is; the
  // v18 -> v19 pass only appends content and defaults.
  // v18: 拳影 rotates through four hand-drawn silhouettes and 斗蛐蛐 / AI vs AI
  // joins the battle modes. Both changes are additive, so the v17 -> v18
  // normalisation needs no rewrite pass — only the new lobby fields exist.
  const VERSION = 22;
  const TILE = 48;
  const W = 48;
  const H = 15;
  const STORAGE_KEY = 'boringfight.project.zh.v2';
  const clone = (v) => JSON.parse(JSON.stringify(v));
  // v15: the four original fighters are sealed by default. They stay in the
  // project and remain fully editable; sealing only removes them from the
  // battle selection until the player unseals them in the character editor.
  const SEALED_CHARACTER_IDS = ['char_lan', 'char_shi', 'char_li', 'char_yuan'];

  // Projectile size is a per-attack setting ("弹体大小", px). The editor, the
  // save normaliser and the engine all use this one range. The old ceiling was
  // 40 px, which silently swallowed anything bigger — and because the Ronin's
  // 海啸斩 already sat exactly on 40, its size could not be changed at all.
  const PROJECTILE_SIZE_MIN = 4;
  const PROJECTILE_SIZE_MAX = 200;
  const clampProjectileSize = (v) => Math.max(PROJECTILE_SIZE_MIN, Math.min(PROJECTILE_SIZE_MAX, Number(v) || 10));

  // 七十五次送葬 keeps a flat damage reduction for its whole duration. The
  // value lives here so the engine and the battle HUD read the same number.
  const RONIN_ULT_DR = 80;

  // 波澜 / Bolan. The 能量值 pool is her own resource: it sits under the
  // cooldown row in the battle HUD, every normal-attack hit adds one point
  // (two while awakened, i.e. 镜海), and 水瀑流朦 adds five. 波塞冬之潮 spends
  // the whole pool and scales with it:
  //   size   = 70 + 5 × spent
  //   damage = 25 + 2 × spent   (per damage tick)
  // v20: the unawakened pool caps at 25 (镜海 keeps 50); reaching the cap
  // refreshes the ultimate immediately. Both forms now keep the wave alive
  // through bodies and tick damage on an interval; only 镜海 also knocks the
  // victim along the wave. The ultimate's cooldown is 20 s.
  const BOLAN = {
    id: 'char_bolan',
    energyName: '能量值',
    energyMax: 25,
    awakenEnergyMax: 50,
    energyPerHit: 1,
    steamEnergy: 5,
    ultSizeBase: 70,
    ultSizePerEnergy: 5,
    ultDamageBase: 25,
    ultDamagePerEnergy: 2,
    ultCooldown: 20,
    ultPierceTick: .35,
    ultKnockback: 150,
    // 能量值满时自动刷新大招（大招冷却清零）。
    ultRefreshOnFull: true,
    // 镜海 doubles every energy gain instead of adding a second number.
    awakenGainMult: 2,
    // 潮信歌: 水瀑流朦 also grants this much shield.
    tideSongShield: 20,
    // 腐烂水果: -10% attack speed, -20% move speed on the other side.
    rottenAtkSlow: 10,
    rottenMoveSlow: 20,
    rottenDuration: 3,
    // 仙人球: flat reflect on every real incoming hit.
    cactusReflect: 1
  };

  // 福音 / Gospel. The numbers that belong to his kit and the 力量 resource
  // live here so the engine, the HUD and the help text share one source.
  const GOSPEL = {
    id: 'char_gospel',
    strengthName: '力量',
    prayerStrength: 1,
    normalMeteors: 5,
    awakenMeteors: 13,
    meteorFallSpeed: 760,
    meteorDriftSpeed: 520,
    meteorHeight: 230,
    meteorSpread: 64,
    orbitCount: 20,
    orbitDuration: 1,
    orbitRadius: 72,
    orbitBlockHeal: 2,
    orbitBlockCdrPct: 2,
    wellCooldown: 3,
    wellAwakenCooldown: 1,
    wellDuration: 5,
    wellTick: .5,
    wellHeal: 4,
    wellRadius: 46,
    wellHeight: 640,
    wellAwakenDamage: 5,
    knightCount: 14,
    knightAwakenCount: 24,
    knightSpeed: 720,
    knightAwakenSpeed: 980,
    knightDamage: 2,
    knightTick: .35,
    knightKnockback: 90,
    darkCrossWellPct: 70
  };

  // v20: battle slots. A battle is a fixed board of six seats; a seat with no
  // character is simply empty and does not enter the arena. Team 0 means
  // "alone" (one unique team per seat, i.e. free-for-all); teams 1-3 group
  // seats into allied sides. This is a save field, so the same board can be
  // reopened and edited later.
  const CUSTOM_SLOT_COUNT = 6;
  const CUSTOM_TEAMS = [
    { id: 0, name: '单人', short: '单', color: '#ffb15e' },
    { id: 1, name: '队伍 1', short: '队 1', color: '#7ee7d3' },
    { id: 2, name: '队伍 2', short: '队 2', color: '#ff8d6d' },
    { id: 3, name: '队伍 3', short: '队 3', color: '#c9a7ff' }
  ];
  const CUSTOM_TEAM_MAP = Object.fromEntries(CUSTOM_TEAMS.map((t) => [t.id, t]));
  function emptyLobbySlot() {
    return { charId: '', awaken: false, ai: true, team: 0, relicIds: [] };
  }

  const FORMS = [
    { id: 'ranger', name: '持刀者', glyph: 'B', desc: '普通的身形，脖子上的围巾在身后拖得很长。' },
    { id: 'wisp', name: '无骨怪', glyph: 'N', desc: '完全没有骨头，只靠一口气撑着。被打中会散开。' },
    { id: 'golem', name: '背山者', glyph: 'M', desc: '又宽又重，像一块被雨淋黑的石碑。' },
    { id: 'drifter', name: '披风客', glyph: 'C', desc: '长布遮住手脚，方便赶路，也方便藏东西。' },
    { id: 'filth', name: '品粪师', glyph: 'F', desc: '身上总带着一股味道。他管这叫“发酵中的收藏”。' },
    { id: 'ronin', name: '末日浪人', glyph: 'R', desc: '斗笠压得很低，破刀拖在地上，披风边缘还带着没烧完的火。' },
    { id: 'vector', name: '矢量体', glyph: 'V', desc: '棱角分明的人形，身体像由几块会发光的箭头拼成，背后浮着一圈方向标。' },
    { id: 'boxer', name: '拳击手', glyph: '拳', desc: '低着肩，拳套举在脸前，像还站在一场没人记得的比赛的第十回合。' },
    { id: 'tide', name: '执浪者', glyph: '波', desc: '站在水面的静影里，长发像退落的潮，长刀垂在身侧；身上浮着几颗不肯落下的水珠。' },
    { id: 'saint', name: '圣徒', glyph: '福', desc: '白袍、金线、一本抱在胸前的经书；头顶有一圈不肯熄灭的光。' }
  ];

  const SKILL_TYPES = [
    { id: 'damage', name: '伤害', glyph: 'X', color: '#ff826e', desc: '直接造成伤害。所有伤害形状都按威力结算。' },
    { id: 'control', name: '控制', glyph: 'T', color: '#79d7ff', desc: '命中时附加 25% 减速，持续 1.5 秒。' },
    { id: 'buff', name: '增益', glyph: 'U', color: '#d8ff5f', desc: '施放时获得 20% 攻速，持续 4 秒。' },
    { id: 'sustain', name: '回复', glyph: 'S', color: '#84f6a1', desc: '施放时回复 5% 最大生命。' },
    { id: 'utility', name: '辅助', glyph: 'P', color: '#d5b4ff', desc: '施放时让其他技能的冷却缩短 8%。' },
    { id: 'special', name: '特殊', glyph: '◈', color: '#5ff0d6', desc: '没有固定附带效果；完全由技能形状、数值和特性决定。' }
  ];

  const SKILL_SHAPES = [
    { id: 'projectile', name: '投射物', glyph: '➤', powerLabel: '命中伤害', usesRange: true, desc: '朝面向方向发射一枚投射物，一直飞到场地外；打中第一个敌人后消失，没打中则飞出地图边缘一段时间后才消失。' },
    { id: 'arc', name: '近战', glyph: '◒', powerLabel: '命中伤害', usesRange: true, desc: '瞬间挥出一道近身弧光，命中范围内所有敌人。射程就是挥砍距离。' },
    { id: 'dash', name: '突进', glyph: '»', powerLabel: '路径伤害', usesRange: true, desc: '瞬间向前突进，对路径上每个敌人造成一次伤害。射程就是突进距离。' },
    { id: 'burst', name: '爆发', glyph: '✹', powerLabel: '爆发伤害', usesRange: true, desc: '以自己为中心放出一圈爆发，命中范围内所有敌人。射程就是半径。' },
    { id: 'buff', name: '增益', glyph: '◈', powerLabel: '护盾换算', usesRange: false, desc: '给自己一个等于威力的护盾，然后结算其他增益效果。' },
    { id: 'heal', name: '治疗', glyph: '✚', powerLabel: '治疗量', usesRange: false, desc: '回复等于威力的生命，然后结算其他效果。' },
    { id: 'zone', name: '区域', glyph: '⌘', powerLabel: '每跳伤害', usesRange: true, desc: '在前方生成一个持续区域，每 0.5 秒对区域内敌人造成伤害。射程就是区域半径。' },
    { id: 'orbit', name: '环绕飞刀', glyph: '↻', powerLabel: '每把刀伤害', usesRange: false, desc: '召唤一组投射物绕着自己转，持续时间结束后依次朝面向方向飞出。' },
    { id: 'barrage', name: '边缘飞刀', glyph: '⋮', powerLabel: '每把刀伤害', usesRange: false, desc: '在一段时间内从场地边缘生成投射物，每一枚都直线飞向敌人。' },
    { id: 'flurry', name: '五连普攻', glyph: '⫼', powerLabel: '单次伤害', usesRange: true, roninOnly: true, desc: '在一秒内连续打出五次普通攻击；每次都会触发普通攻击自带的被动与位移。' },
    { id: 'blinkstorm', name: '瞬身斩', glyph: '✧', powerLabel: '每次伤害', usesRange: true, roninOnly: true, desc: '锁定剩余生命最低的敌人，在一段时间内反复瞬身穿过目标；目标变化时会自动换人。' },
    { id: 'pulse', name: '矢量脉冲', glyph: '⇶', powerLabel: '每次判定伤害', usesRange: true, vectorOnly: true, desc: '朝面向方向射出一条极快展开的宽光束，持续片刻；光束不可被击落，命中敌人也不会消失，对同一目标有内置判定间隔，并把碰到的敌人沿着光束方向推开。射程是光束长度。' }
  ];

  const PROJECTILE_SHAPES = [
    { id: 'orb', name: '球体', glyph: '●' },
    { id: 'knife', name: '飞刀', glyph: '▷' },
    { id: 'shuriken', name: '手里剑', glyph: '✶' },
    { id: 'arrow', name: '箭矢', glyph: '➤' },
    { id: 'star', name: '星形', glyph: '✦' },
    { id: 'fist', name: '拳影', glyph: '拳' },
    { id: 'feces', name: '粪团', glyph: '●' },
    { id: 'laser', name: '粪射线', glyph: '═' },
    { id: 'wave', name: '斩浪', glyph: '◗' },
    { id: 'qi', name: '剑气', glyph: '☾' },
    { id: 'vector', name: '矢量射线', glyph: '⟶' },
    { id: 'meteor', name: '流星', glyph: '☄' },
    { id: 'knight', name: '圣骑士', glyph: '♞' }
  ];

  const TRIGGERS = [
    { id: 'always', name: '常驻', glyph: '∞', desc: '被动属性一直生效；护盾、治疗和无敌在开局时结算一次。' },
    { id: 'spawn', name: '开局', glyph: '◷', desc: '战斗开始时触发一次。' },
    { id: 'onHit', name: '命中时', glyph: '✦', desc: '普通攻击或技能命中敌人时触发。' },
    { id: 'onHurt', name: '受伤时', glyph: '◇', desc: '受到伤害后触发。' },
    { id: 'onKill', name: '击杀时', glyph: '☠', desc: '击败敌人时触发。' },
    { id: 'onCast', name: '施放时', glyph: '△', desc: '每次施放主动技能时触发。' },
    { id: 'periodic', name: '周期', glyph: '↻', desc: '战斗中每隔固定秒数触发一次。' }
  ];

  const TRAITS = [
    { id: 'invuln', name: '短暂无敌', glyph: '◇', color: '#9ff7e2', value: .8, min: .2, max: 5, step: .1, unit: 's', contexts: ['active', 'passive'], desc: '在指定秒数内完全免疫伤害；数值就是持续时间。', use: 'active' },
    { id: 'lifesteal', name: '吸血', glyph: '❥', color: '#ff8da4', value: 25, min: 2, max: 100, step: 1, unit: '%', contexts: ['active', 'passive'], desc: '按造成的伤害回复生命。', stat: true },
    { id: 'normalLifesteal', name: '普攻吸血', glyph: '❥', color: '#ffb1c1', value: 20, min: 1, max: 100, step: 1, unit: '%', contexts: ['passive'], stat: true, desc: '只有普通攻击的伤害会按给定比例回复生命。' },
    { id: 'heal', name: '治疗', glyph: '✚', color: '#87f7a2', value: 20, min: 1, max: 120, step: 1, unit: 'pt', contexts: ['active', 'passive'], desc: '立刻回复生命。' },
    { id: 'displace', name: '位移', glyph: '»', color: '#8fd3ff', value: 110, min: 20, max: 360, step: 10, unit: 'px', contexts: ['active', 'passive'], desc: '朝面向方向快速移动一段距离。' },
    { id: 'cdr', name: '冷却缩减', glyph: '↻', color: '#f4d06f', value: 15, min: 2, max: 60, step: 1, unit: '%', contexts: ['active', 'passive'], desc: '按百分比缩短其他技能的剩余冷却。', stat: true },
    { id: 'ultCdr', name: '大招冷却缩减', glyph: '⏱', color: '#f4d06f', value: 30, min: 5, max: 80, step: 1, unit: '%', contexts: ['passive'], desc: '只缩短大招的冷却，和通用冷却缩减相乘。', stat: true },
    { id: 'shield', name: '护盾', glyph: '⬡', color: '#7ee3f2', value: 35, min: 5, max: 200, step: 1, unit: 'pt', contexts: ['active', 'passive'], desc: '获得一个护盾，在掉生命之前先吸收伤害。', use: 'active' },
    { id: 'dr', name: '减伤', glyph: '⬢', color: '#c5d1de', value: 15, min: 3, max: 100, step: 1, unit: 'lv', contexts: ['active'], desc: '主动施放后按递减曲线降低伤害，最多 50%。多个减伤来源不叠加，只取最高值。', stat: true },
    { id: 'haste', name: '攻速提升', glyph: '⚡', color: '#ffe46b', value: 25, min: 5, max: 500, step: 1, unit: '%', contexts: ['active', 'passive'], desc: '短时间内提高普通攻击频率。', stat: true },
    { id: 'slowAtk', name: '攻速下降', glyph: '⌛', color: '#9aa0c6', value: 20, min: 5, max: 70, step: 1, unit: '%', contexts: ['active', 'passive'], desc: '在效果持续时间内降低敌人的普通攻击频率。' },
    { id: 'refresh', name: '技能刷新', glyph: '✦', color: '#e2a8ff', value: 0, min: 0, max: 0, step: 1, unit: '', noValue: true, contexts: ['active', 'passive'], desc: '重置勾选技能的冷却；默认勾选技能1、技能2和瞬身。正在施放的技能不会刷新自己。' },
    { id: 'pull', name: '拉拽敌人', glyph: '⟲', color: '#a9d4ff', value: 90, min: 20, max: 300, step: 5, unit: 'px', contexts: ['active', 'passive'], desc: '把命中的敌人拉向自己。' },
    { id: 'amp', name: '技能增幅', glyph: '✹', color: '#ffb35c', value: 35, min: 10, max: 100, step: 1, unit: '%', contexts: ['active', 'passive'], desc: '这个技能伤害更高、范围看起来更大，并多出一圈火花。', stat: true },
    { id: 'dot', name: '持续伤害', glyph: '☄', color: '#ff8a5b', value: 8, min: 1, max: 50, step: 1, unit: '/s', contexts: ['active', 'passive'], desc: '在效果持续时间内每秒对敌人造成伤害。多次施加会叠加。' },
    { id: 'dotEcho', name: '伤害转持续伤害', glyph: '≈', color: '#b7ff4a', value: 30, min: 1, max: 100, step: 1, unit: '%', contexts: ['passive'], desc: '攻击伤害会额外转化为相当于伤害量 30% 的持续伤害，在 2.5 秒内结算；每 0.5 秒一跳，每跳伤害向上取整且至少 1 点。这段持续伤害无视护盾。', stat: true },
    { id: 'ultDotHeal', name: '持续伤害回血', glyph: '↺', color: '#b7ff4a', value: 50, min: 1, max: 100, step: 1, unit: '%', contexts: ['passive'], desc: '在大招生效期间，把自己造成的持续伤害按比例转化为生命；每跳单独计算并向上取整。', stat: true },
    { id: 'dotAmp', name: '持续伤害易伤', glyph: '☣', color: '#9acd32', value: 50, min: 10, max: 150, step: 1, unit: '%', contexts: ['active', 'passive'], desc: '命中后使目标受到的持续伤害提高，持续数秒。', stat: false },
    { id: 'range', name: '射程提升', glyph: '⌖', color: '#b9e5ff', value: 20, min: 5, max: 100, step: 1, unit: '%', contexts: ['active', 'passive'], desc: '提高技能的射程、半径或突进距离。', stat: true },
    { id: 'selfDamage', name: '自伤', glyph: '♨', color: '#ff677d', value: 10, min: 1, max: 100, step: 1, unit: 'pt', contexts: ['active', 'passive'], desc: '施放时消耗生命，但不会把自己打死。' },
    { id: 'break', name: '破坏地形', glyph: '▰', color: '#d6a77a', value: 2, min: 1, max: 5, step: 1, unit: 'tile', contexts: ['active', 'passive'], desc: '在命中位置一定半径内清除可破坏地形。' },
    { id: 'create', name: '生成地形', glyph: '▤', color: '#9cf0c5', value: 6, min: 2, max: 20, step: 1, unit: 's', contexts: ['active', 'passive'], desc: '在前方生成一小段临时平台；数值是持续时间。' },
    { id: 'stun', name: '眩晕', glyph: '✧', color: '#ffd166', value: .5, min: .1, max: 3, step: .1, unit: 's', contexts: ['active', 'passive'], desc: '让敌人无法行动；数值就是持续时间。' },
    { id: 'slow', name: '减速', glyph: '❄', color: '#87cfff', value: 30, min: 5, max: 80, step: 1, unit: '%', contexts: ['active', 'passive'], desc: '在效果持续时间内降低敌人的移动速度。' },
    { id: 'maxHp', name: '最大生命', glyph: '♥', color: '#ff9a9a', value: 12, min: 2, max: 80, step: 1, unit: '%', contexts: ['passive'], stat: true, desc: '永久提高最大生命。' },
    { id: 'moveSpeed', name: '移速', glyph: '➜', color: '#9fe3ff', value: 8, min: 2, max: 60, step: 1, unit: '%', contexts: ['passive'], stat: true, desc: '永久提高移动速度。' },
    { id: 'speedBoost', name: '移速提升', glyph: '≫', color: '#7fe6d2', value: 35, min: 5, max: 150, step: 1, unit: '%', contexts: ['active', 'passive'], desc: '在持续时间内提高移动速度，适合追击、逃跑或御剑。' },
    { id: 'jump', name: '跳跃力', glyph: '↑', color: '#b9ffd3', value: 8, min: 2, max: 60, step: 1, unit: '%', contexts: ['passive'], stat: true, desc: '永久提高跳跃高度。' },
    { id: 'atkSpeed', name: '基础攻速', glyph: '↯', color: '#f8e582', value: 10, min: 2, max: 80, step: 1, unit: '%', contexts: ['passive'], stat: true, desc: '永久提高普通攻击频率。' },
    { id: 'power', name: '技能威力', glyph: '✹', color: '#ffc277', value: 10, min: 2, max: 80, step: 1, unit: '%', contexts: ['passive'], stat: true, desc: '永久提高所有技能和普通攻击的伤害。' },
    { id: 'regen', name: '生命回复', glyph: '♧', color: '#8fe3a5', value: 2, min: .5, max: 20, step: .5, unit: '/s', contexts: ['passive'], stat: true, desc: '永久每秒回复生命。' },
    { id: 'contact', name: '碰触伤害', glyph: '☠', color: '#ff9a67', value: 12, min: 2, max: 60, step: 1, unit: 'pt', contexts: ['passive'], desc: '不用普通攻击，靠身体碰触造成伤害；每个目标有短暂冷却。', stat: true },
    { id: 'thorns', name: '反伤', glyph: '✸', color: '#ffb3b3', value: 25, min: 5, max: 100, step: 1, unit: '%', contexts: ['passive'], desc: '被击中时把一部分伤害反弹给攻击者。', stat: true },
    { id: 'shieldDr', name: '护盾免伤', glyph: '◈', color: '#7ee3f2', value: 30, min: 5, max: 80, step: 1, unit: '%', contexts: ['passive'], desc: '只要身上还有护盾，受到的所有伤害就减少这个比例。', stat: true },
    { id: 'meteor', name: '施放流星', glyph: '✵', color: '#ffb35c', value: 5, min: 1, max: 40, step: 1, unit: '', contexts: ['passive'], desc: '每次施放技能时，朝最近的敌人发射一颗小型流星；数值是伤害。' },
    { id: 'castCdr', name: '施放返还冷却', glyph: '↻', color: '#f4d06f', value: 10, min: 1, max: 60, step: 1, unit: '%', contexts: ['passive'], desc: '施放技能后，立刻缩短这个技能自身的冷却。' },
    { id: 'castHeal', name: '施放回血', glyph: '✚', color: '#ff9aaa', value: 4, min: 1, max: 60, step: 1, unit: 'pt', contexts: ['passive'], desc: '每次施放技能后回复生命；瞬闪是移动动作，不算技能，不会触发。' },
    { id: 'normalSelfDamage', name: '普攻自伤', glyph: '♨', color: '#ff677d', value: 5, min: 1, max: 50, step: 1, unit: 'pt', contexts: ['passive'], desc: '每次发动普通攻击消耗自身生命。自伤无视自身无敌，但仍会被减伤和护盾免伤削减；不会把自己打死。', stat: true },
    // v16: 拳击手's 杀死命运. These are always-on passive stats: the
    // first two fire on every incoming attack whether or not it deals damage,
    // and the third scales the normal attack with missing health.
    { id: 'hitHeal', name: '受击回复', glyph: '✚', color: '#8cf7a5', value: 1, min: 1, max: 30, step: 1, unit: 'pt', contexts: ['passive'], desc: '常驻：每次受到攻击时回复生命，不论这次攻击是否造成伤害。持续伤害的单跳不算一次攻击。', stat: true },
    { id: 'hitShield', name: '受击护盾', glyph: '⬡', color: '#7ee3f2', value: 2, min: 1, max: 40, step: 1, unit: 'pt', contexts: ['passive'], desc: '常驻：每次受到攻击时获得护盾，不论这次攻击是否造成伤害。持续伤害的单跳不算一次攻击。', stat: true },
    { id: 'missingHaste', name: '已损攻速', glyph: '↯', color: '#f8e582', value: 100, min: 10, max: 300, step: 5, unit: '%', contexts: ['passive'], desc: '常驻：按已损生命 / 最大生命的比例提高普通攻击速度；这里的数值是生命见底时的上限。', stat: true },
    // v20: 杏子曲奇. Healing efficiency multiplies every point of health the
    // fighter actually receives: heals, lifesteal, regen, terrain moss and the
    // boxer's ultimate. It is applied inside Game.heal(), so no healing source
    // can forget it.
    { id: 'healBoost', name: '生命回复效率', glyph: '✚', color: '#ffcf8a', value: 40, min: 5, max: 100, step: 1, unit: '%', contexts: ['passive'], desc: '常驻：所有生命回复提高这个比例。例如原本回复 10 点，40% 会变成 14 点。', stat: true },
    // v21: 力量 / Strength. Every point adds 1 flat damage to every direct
    // hit the fighter deals. Damage-over-time ticks, reflected damage and
    // self-damage never receive it.
    { id: 'strength', name: '力量', glyph: '✦', color: '#ffd36e', value: 1, min: 1, max: 20, step: 1, unit: '点', contexts: ['passive'], desc: '常驻：每 1 点力量使自身造成的所有直接伤害 +1。持续伤害、反伤和自伤不计。', stat: true },
    { id: 'teamStrength', name: '全队力量', glyph: '✝', color: '#ffe7a3', value: 1, min: 1, max: 10, step: 1, unit: '点', contexts: ['passive'], desc: '触发时使同队所有存活角色获得等量力量。' },
    // v22: the projectile hooks that used to be hard-coded per character are
    // now ordinary 词条. A skill / normal attack can call the same engine
    // helper (Game.shotCount) to turn these entries into extra lanes, and the
    // editor / effect text read the same list. 矢量维数 is the special case:
    // every dimension is one normal-attack ray for the Vector King.
    { id: 'vectorDim', name: '矢量维数', glyph: '⊕', color: '#5ff0d6', value: 1, min: 1, max: 20, step: 1, unit: '维', contexts: ['active', 'passive'], desc: '常驻时提高初始矢量维数；放在主动技能上则施放时增加。每 1 维让矢量之王的普通攻击多发射 1 条射线，并永久保留到本场结束。', paramLabel: '维数' },
    { id: 'normalShots', name: '普攻弹道', glyph: '⇉', color: '#9fe3ff', value: 1, min: 1, max: 20, step: 1, unit: '条', contexts: ['active', 'passive'], desc: '每次远程普通攻击额外发射这个数量的弹道。放在普通攻击上只影响这一招；放在常驻被动或饰品上则一直生效。近战普攻没有弹道，不受影响。', paramLabel: '额外弹道', stat: true },
    { id: 'skillShots', name: '技能弹道', glyph: '⇶', color: '#b9e5ff', value: 1, min: 1, max: 20, step: 1, unit: '条', contexts: ['active', 'passive'], desc: '这个技能额外发射这个数量的弹道，只对投射物、环绕飞刀和边缘飞刀生效。放在常驻被动或饰品上时，影响所有这类技能。', paramLabel: '额外弹道' },
    { id: 'pierce', name: '弹体穿透', glyph: '➟', color: '#ffb35c', value: 0, min: 0, max: 0, step: 1, unit: '', noValue: true, contexts: ['active'], desc: '这个技能的弹体穿过敌人，每 0.22 秒对同一目标结算一次伤害，不会在第一个目标身上消失。', paramLabel: '穿透' }
  ];

  const REFRESH_SKILLS = [
    { id: 'skill1', name: '技能1', short: '1' },
    { id: 'skill2', name: '技能2', short: '2' },
    { id: 'dash', name: '瞬身', short: '瞬' },
    { id: 'ultimate', name: '大招', short: '大' }
  ];
  const DEFAULT_REFRESH_TARGETS = ['skill1', 'skill2', 'dash'];

  // Per-trait parameter semantics. The one-number mod schema stays compact,
  // but every trait now names its parameter and declares whether it has a
  // separate, editable duration. "inherent" means the value itself is time.
  const TRAIT_DETAILS = {
    invuln: { paramLabel: '无敌时间', durationMode: 'inherent', durationLabel: '免疫时间' },
    lifesteal: { paramLabel: '吸血比例', durationMode: 'triggered', durationLabel: '持续时间' },
    normalLifesteal: { paramLabel: '普攻吸血', durationMode: 'permanent' },
    heal: { paramLabel: '治疗量', durationMode: 'instant' },
    displace: { paramLabel: '位移距离', durationMode: 'instant' },
    cdr: { paramLabel: '冷却缩减', durationMode: 'instant' },
    ultCdr: { paramLabel: '大招冷却缩减', durationMode: 'permanent' },
    shield: { paramLabel: '护盾值', durationMode: 'permanent', durationLabel: '持续到被打破' },
    dr: { paramLabel: '减伤等级', durationMode: 'timed', duration: 3, durationMin: .5, durationMax: 12, durationStep: .5, durationLabel: '减伤持续时间', curve: 'armor' },
    haste: { paramLabel: '攻速加成', durationMode: 'timed', duration: 3, durationMin: .5, durationMax: 12, durationStep: .5, durationLabel: '加速持续时间' },
    slowAtk: { paramLabel: '攻速削减', durationMode: 'timed', duration: 3, durationMin: .5, durationMax: 12, durationStep: .5, durationLabel: '减速持续时间' },
    refresh: { paramLabel: '刷新目标', durationMode: 'instant' },
    pull: { paramLabel: '拉拽距离', durationMode: 'instant' },
    amp: { paramLabel: '增幅数值', durationMode: 'instant' },
    dot: { paramLabel: '每秒伤害', durationMode: 'timed', duration: 3.5, durationMin: 1, durationMax: 12, durationStep: .5, durationLabel: '灼烧持续时间' },
    dotEcho: { paramLabel: '伤害转化率', durationMode: 'permanent', durationLabel: '固定 2.5 秒' },
    ultDotHeal: { paramLabel: '转化比例', durationMode: 'permanent' },
    dotAmp: { paramLabel: '持续伤害提高', durationMode: 'timed', duration: 2.5, durationMin: .5, durationMax: 8, durationStep: .5, durationLabel: '易伤持续时间' },
    range: { paramLabel: '射程加成', durationMode: 'permanent' },
    selfDamage: { paramLabel: '自伤数值', durationMode: 'instant' },
    break: { paramLabel: '破坏半径', durationMode: 'instant' },
    create: { paramLabel: '平台持续时间', durationMode: 'inherent', durationLabel: '平台时间' },
    stun: { paramLabel: '眩晕时间', durationMode: 'inherent', durationLabel: '控制时间' },
    slow: { paramLabel: '减速幅度', durationMode: 'timed', duration: 2.5, durationMin: .5, durationMax: 12, durationStep: .5, durationLabel: '减速持续时间' },
    maxHp: { paramLabel: '最大生命', durationMode: 'permanent' },
    moveSpeed: { paramLabel: '移动速度', durationMode: 'permanent' },
    speedBoost: { paramLabel: '移速加成', durationMode: 'timed', duration: 2.5, durationMin: .5, durationMax: 12, durationStep: .5, durationLabel: '加速持续时间' },
    jump: { paramLabel: '跳跃高度', durationMode: 'permanent' },
    atkSpeed: { paramLabel: '基础攻速', durationMode: 'permanent' },
    power: { paramLabel: '技能威力', durationMode: 'permanent' },
    regen: { paramLabel: '每秒回复', durationMode: 'permanent' },
    contact: { paramLabel: '碰触伤害', durationMode: 'permanent' },
    thorns: { paramLabel: '反伤比例', durationMode: 'permanent' },
    shieldDr: { paramLabel: '免伤比例', durationMode: 'permanent' },
    meteor: { paramLabel: '流星伤害', durationMode: 'instant' },
    castCdr: { paramLabel: '冷却返还', durationMode: 'instant' },
    castHeal: { paramLabel: '回复量', durationMode: 'instant' },
    normalSelfDamage: { paramLabel: '每次自伤', durationMode: 'permanent' },
    hitHeal: { paramLabel: '每次回复', durationMode: 'permanent' },
    hitShield: { paramLabel: '每次护盾', durationMode: 'permanent' },
    missingHaste: { paramLabel: '满比例加成', durationMode: 'permanent' },
    healBoost: { paramLabel: '回复效率', durationMode: 'permanent' },
    strength: { paramLabel: '初始力量', durationMode: 'permanent' },
    teamStrength: { paramLabel: '全队力量', durationMode: 'instant' },
    vectorDim: { paramLabel: '维数', durationMode: 'permanent' },
    normalShots: { paramLabel: '额外弹道', durationMode: 'permanent' },
    skillShots: { paramLabel: '额外弹道', durationMode: 'instant' },
    pierce: { paramLabel: '穿透', durationMode: 'instant' }
  };
  TRAITS.forEach((t) => {
    Object.assign(t, {
      paramLabel: '数值',
      durationMode: t.stat ? 'permanent' : 'instant',
      duration: 0,
      durationMin: .5,
      durationMax: 12,
      durationStep: .5,
      durationLabel: '持续时间'
    }, TRAIT_DETAILS[t.id] || {});
  });
  const TRAIT_MAP = Object.fromEntries(TRAITS.map((t) => [t.id, t]));
  const TRIGGER_MAP = Object.fromEntries(TRIGGERS.map((t) => [t.id, t]));
  const SHAPE_MAP = Object.fromEntries(SKILL_SHAPES.map((s) => [s.id, s]));
  const PROJECTILE_SHAPE_MAP = Object.fromEntries(PROJECTILE_SHAPES.map((s) => [s.id, s]));
  const TYPE_MAP = Object.fromEntries(SKILL_TYPES.map((s) => [s.id, s]));
  const FORM_MAP = Object.fromEntries(FORMS.map((f) => [f.id, f]));

  const CONTROL_ACTIONS = [
    { id: 'left', name: '左移', glyph: '←' },
    { id: 'right', name: '右移', glyph: '→' },
    { id: 'jump', name: '跳跃 / 多段跳', glyph: '↑' },
    { id: 'down', name: '下闪 / 向下瞬移', glyph: '⇣' },
    { id: 'normal', name: '普通攻击', glyph: 'J' },
    { id: 'skill1', name: '技能1', glyph: 'K' },
    { id: 'skill2', name: '技能2', glyph: 'L' },
    { id: 'ultimate', name: '大招', glyph: 'U' },
    { id: 'dashLeft', name: '向左瞬移', glyph: 'Q' },
    { id: 'dashRight', name: '向右瞬移', glyph: 'E' }
  ];
  const ACTION_MAP = Object.fromEntries(CONTROL_ACTIONS.map((a) => [a.id, a]));

  const DEFAULT_CONTROLS = {
    // v22: the running save's P1 layout (Space jump, C ultimate) is the
    // shipped default. Every control remains rebindable.
    p1: { left: 'KeyA', right: 'KeyD', jump: 'Space', down: 'KeyS', normal: 'KeyJ', skill1: 'KeyK', skill2: 'KeyL', ultimate: 'KeyC', dashLeft: 'KeyQ', dashRight: 'KeyE' },
    p2: { left: 'ArrowLeft', right: 'ArrowRight', jump: 'ArrowUp', down: 'ArrowDown', normal: 'Comma', skill1: 'Period', skill2: 'Slash', ultimate: 'Semicolon', dashLeft: 'BracketLeft', dashRight: 'BracketRight' }
  };

  const TERRAIN_EFFECTS = [
    { id: 'none', name: '无', glyph: '·', unit: '', min: 0, max: 0, def: 0, desc: '普通地形，没有额外效果。' },
    { id: 'heal', name: '回血', glyph: '✚', unit: '生命/秒', min: 1, max: 15, step: 1, def: 3, desc: '站在上面会持续回复生命。' },
    { id: 'damage', name: '灼热钉刺', glyph: '⚠', unit: '伤害', min: 2, max: 30, step: 1, def: 10, desc: '碰到就造成伤害；每个目标有 0.65 秒冷却。' },
    { id: 'bounce', name: '弹跳', glyph: '↑', unit: '弹跳', min: 200, max: 1100, step: 20, def: 680, desc: '落在上面会被高高弹起。' },
    { id: 'ice', name: '冰面滑行', glyph: '❄', unit: '打滑', min: 20, max: 100, step: 5, def: 82, desc: '摩擦力小，起步和停下都会变迟钝。' },
    { id: 'slow', name: '黏着', glyph: '≈', unit: '减速%', min: 10, max: 70, step: 1, def: 40, desc: '站在上面会降低移动速度。' },
    { id: 'conveyor', name: '传送带', glyph: '➤', unit: '推力', min: 20, max: 260, step: 10, def: 110, desc: '持续把站在上面的人往一个方向推。' },
    { id: 'launch', name: '上升气流', glyph: '≋', unit: '升力', min: 100, max: 2000, step: 50, def: 950, desc: '碰到后持续向上托，足够把人送上高处的平台。' }
  ];
  const EFFECT_MAP = Object.fromEntries(TERRAIN_EFFECTS.map((e) => [e.id, e]));

  const BACKGROUNDS = [
    { id: 'neon', name: '霓虹裂隙', glyph: '▥', desc: '雨夜里被切开的城市天际线，冷光招牌和薄雾。' },
    { id: 'grove', name: '雾光庭院', glyph: '✽', desc: '沉在雾里的浮空庭院，暖绿的落花和飘动的灰尘。' },
    { id: 'foundry', name: '熔炉工厂', glyph: '⚙', desc: '老旧的工业中庭，火光从格栅之间往上冒。' }
  ];
  const BG_MAP = Object.fromEntries(BACKGROUNDS.map((b) => [b.id, b]));

  const RELIC_RARITIES = [
    { id: 'common', name: '普通', color: '#aeb7c2', weight: 1 },
    { id: 'rare', name: '稀有', color: '#78d8ff', weight: 2 },
    { id: 'epic', name: '史诗', color: '#e0a8ff', weight: 3 },
    { id: 'legendary', name: '传说', color: '#ffd36e', weight: 4 }
  ];
  const RARITY_MAP = Object.fromEntries(RELIC_RARITIES.map((r) => [r.id, r]));

  // v15: real vector artwork for relics. The free-text "标记字符" stays as a
  // fallback, but a relic may now carry a drawn icon that is used by the
  // editor, the loadout list and the battle HUD. Rules below let an existing
  // project relic (for example a hand-made 放大镜) pick up its icon by name.
  const RELIC_ICONS = [
    { id: 'magnifier', name: '放大镜', glyph: '⌕' },
    { id: 'feather', name: '羽毛', glyph: '❧' },
    { id: 'iron', name: '铁片', glyph: '⬢' },
    { id: 'prism', name: '棱镜', glyph: '◇' },
    { id: 'cocoon', name: '虫茧', glyph: '◒' },
    { id: 'hourglass', name: '沙漏', glyph: '⌛' },
    { id: 'bell', name: '铃铛', glyph: '♪' },
    { id: 'magnet', name: '磁石', glyph: '⌁' },
    { id: 'claw', name: '拳套', glyph: '爪' },
    { id: 'lamp', name: '灯芯', glyph: '✧' },
    { id: 'boot', name: '鞋', glyph: 'S' },
    { id: 'pad', name: '软垫', glyph: 'P' },
    { id: 'permit', name: '证件', glyph: 'D' },
    { id: 'spool', name: '线轴', glyph: 'L' },
    { id: 'bud', name: '芽', glyph: 'Y' },
    { id: 'loop', name: '回环', glyph: '↺' },
    { id: 'octopus', name: '八爪鱼', glyph: '✺' },
    { id: 'pulse', name: '脉冲', glyph: '⟡' },
    { id: 'meteor', name: '流星', glyph: '✵' },
    { id: 'shield', name: '护盾', glyph: '◈' },
    { id: 'gear', name: '齿轮', glyph: '⚙' },
    { id: 'rune', name: '符纹', glyph: 'ᛉ' },
    { id: 'snowflake', name: '雪花', glyph: '❄' },
    { id: 'star', name: '星', glyph: '✦' },
    { id: 'photo', name: '相片', glyph: '▣' },
    // v19 icons.
    { id: 'tide', name: '潮水', glyph: '≋' },
    { id: 'fruit', name: '果实', glyph: '◕' },
    { id: 'cactus', name: '仙人球', glyph: '✳' },
    // v20: 杏子曲奇.
    { id: 'cookie', name: '曲奇', glyph: '杏' },
    // v21: 黯淡十字.
    { id: 'cross', name: '十字', glyph: '✝' }
  ];
  const RELIC_ICON_MAP = Object.fromEntries(RELIC_ICONS.map((i) => [i.id, i]));
  const RELIC_ICON_RULES = [
    { icon: 'magnifier', test: /放大镜|镜子|镜片|镜|magnif/i },
    { icon: 'hourglass', test: /沙漏|hourglass/i },
    { icon: 'cocoon', test: /茧|cocoon/i },
    { icon: 'octopus', test: /八爪|章鱼|octo/i },
    { icon: 'meteor', test: /流星|陨|meteor/i },
    { icon: 'pulse', test: /脉冲|pulse/i },
    { icon: 'snowflake', test: /液氮|霜|雪|冰|nitrogen|frost|ice/i },
    { icon: 'gear', test: /活塞|齿轮|机械|piston|gear/i },
    { icon: 'rune', test: /符|血纹|rune/i },
    { icon: 'loop', test: /回环|循环|loop/i },
    { icon: 'bud', test: /芽|春天|嫩叶|bud/i },
    { icon: 'spool', test: /线轴|线|spool/i },
    { icon: 'permit', test: /证|执照|许可|券|permit|coupon/i },
    { icon: 'pad', test: /软垫|垫|pad/i },
    { icon: 'boot', test: /鞋|boot/i },
    { icon: 'lamp', test: /灯|芯|wick|lamp/i },
    { icon: 'claw', test: /拳套|爪|claw/i },
    { icon: 'magnet', test: /磁|magnet/i },
    { icon: 'bell', test: /铃|bell/i },
    { icon: 'shield', test: /护盾|盾|shield/i },
    { icon: 'feather', test: /羽毛|鸟毛|羽|feather/i },
    { icon: 'iron', test: /铁|重铁|iron/i },
    { icon: 'prism', test: /反光|棱镜|折射|prism|reflect/i },
    { icon: 'star', test: /星|奥义|star/i },
    { icon: 'photo', test: /相片|照片|旧照|合影|photo|picture/i },
    // v19: 潮信 / 腐烂水果 / 仙人球.
    { icon: 'tide', test: /潮|浪|水|海|tide|wave/i },
    { icon: 'cactus', test: /仙人球|仙人掌|刺球|cactus/i },
    { icon: 'fruit', test: /水果|果|腐烂|烂|fruit|rot/i },
    // v20: 杏子 / 曲奇.
    { icon: 'cookie', test: /曲奇|饼干|杏子|杏|cookie|biscuit|apricot/i },
    // v21: 十字 / 圣.
    { icon: 'cross', test: /十字|圣徽|圣|cross|crucifix/i }
  ];
  function relicIconOf(relic) {
    if (!relic) return null;
    if (relic.icon && RELIC_ICON_MAP[relic.icon]) return relic.icon;
    const hay = String((relic.id || '') + ' ' + (relic.name || '') + ' ' + (relic.glyph || ''));
    const rule = RELIC_ICON_RULES.find((r) => r.test.test(hay));
    return rule ? rule.icon : null;
  }

  // v15: 觉醒 (awakening). Every character owns a second layer of skill
  // numbers: extra traits plus explicit value overrides per slot. The base
  // skills are never rewritten; the engine derives an awakened copy of the
  // character at spawn time (see awakenCharacter). 围猎 / Hunt turns it on by
  // default; other modes use the battle-setup switch.
  const AWAKEN_SLOTS = [
    { id: 'normal', name: '普通攻击', short: '普攻', glyph: '✦', mode: 'active' },
    { id: 'skill1', name: '一技能', short: '技能1', glyph: '1', mode: 'active' },
    { id: 'skill2', name: '二技能', short: '技能2', glyph: '2', mode: 'active' },
    { id: 'ultimate', name: '大招', short: '大招', glyph: '★', mode: 'active' },
    { id: 'passive', name: '被动', short: '被动', glyph: '◈', mode: 'passive' }
  ];
  const AWAKEN_SLOT_MAP = Object.fromEntries(AWAKEN_SLOTS.map((s) => [s.id, s]));
  const AWAKEN_FIELD_MAP = {
    damage: { id: 'damage', label: '威力 / 伤害', min: 0, max: 400, step: 1, unit: 'HP' },
    attackSpeed: { id: 'attackSpeed', label: '攻击速度', min: .2, max: 10, step: .1, unit: '/s' },
    cooldown: { id: 'cooldown', label: '冷却', min: .5, max: 120, step: .5, unit: 's' },
    range: { id: 'range', label: '射程 / 半径', min: 0, max: 5000, step: 10, unit: 'px' },
    knockback: { id: 'knockback', label: '击退', min: 0, max: 500, step: 5, unit: 'px' },
    projectileCount: { id: 'projectileCount', label: '弹体数量', min: 1, max: 300, step: 1, unit: '发' }
  };
  const AWAKEN_MAX_MODS = 6;
  function emptyAwakenSlot() { return { mods: [], set: {} }; }
  function emptyAwaken() {
    return {
      enabled: true,
      normal: emptyAwakenSlot(),
      skill1: emptyAwakenSlot(),
      skill2: emptyAwakenSlot(),
      ultimate: emptyAwakenSlot(),
      passive: emptyAwakenSlot()
    };
  }
  function normalizeAwakenSet(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object') return out;
    Object.keys(AWAKEN_FIELD_MAP).forEach((key) => {
      if (raw[key] == null) return;
      const n = Number(raw[key]);
      if (!Number.isFinite(n)) return;
      const f = AWAKEN_FIELD_MAP[key];
      out[key] = Math.max(f.min, Math.min(f.max, n));
    });
    return out;
  }
  function normalizeAwaken(raw) {
    const source = raw && typeof raw === 'object' ? raw : {};
    const out = emptyAwaken();
    out.enabled = source.enabled !== false;
    AWAKEN_SLOTS.forEach((slot) => {
      const s = source[slot.id] || {};
      out[slot.id] = {
        mods: normalizeTraitMods(s.mods).slice(0, AWAKEN_MAX_MODS),
        set: normalizeAwakenSet(s.set)
      };
    });
    return out;
  }
  // Which numeric fields actually exist for this slot / shape. The editor and
  // the awakening derivation both use this so a stored override can never
  // write a field the engine does not read.
  function awakenFields(char, slot) {
    if (!char || slot === 'passive') return [];
    const list = [];
    if (slot === 'normal') {
      const n = char.normal || {};
      list.push(AWAKEN_FIELD_MAP.damage, AWAKEN_FIELD_MAP.attackSpeed, AWAKEN_FIELD_MAP.range, AWAKEN_FIELD_MAP.knockback);
      if (n.style === 'projectile') list.push(AWAKEN_FIELD_MAP.projectileCount);
      return list;
    }
    const s = (char.skills && char.skills[slot]) || {};
    list.push(AWAKEN_FIELD_MAP.damage, AWAKEN_FIELD_MAP.cooldown);
    const shape = SHAPE_MAP[s.shape];
    if (!shape || shape.usesRange) list.push(AWAKEN_FIELD_MAP.range);
    if (['projectile', 'orbit', 'barrage'].includes(s.shape)) list.push(AWAKEN_FIELD_MAP.projectileCount);
    return list;
  }
  function awakenBaseValue(char, slot, field) {
    if (!char) return 0;
    if (slot === 'normal') return Number((char.normal || {})[field]) || 0;
    if (slot === 'passive') return 0;
    return Number(((char.skills || {})[slot] || {})[field]) || 0;
  }
  // Build the awakened copy of a character. Base object is never mutated.
  function awakenCharacter(char) {
    if (!char) return char;
    const out = clone(char);
    const aw = char.awaken;
    if (!aw) return out;
    AWAKEN_SLOTS.forEach((slot) => {
      const cfg = aw[slot.id];
      if (!cfg) return;
      const target = slot.id === 'normal' ? out.normal : slot.id === 'passive' ? out.passive : (out.skills ? out.skills[slot.id] : null);
      if (!target) return;
      if (cfg.mods && cfg.mods.length) target.mods = normalizeTraitMods((target.mods || []).concat(cfg.mods));
      const allowed = awakenFields(char, slot.id);
      if (cfg.set) {
        allowed.forEach((f) => {
          if (cfg.set[f.id] == null) return;
          target[f.id] = Number(cfg.set[f.id]);
        });
      }
    });
    // v16: the awakened form owns its own display identity. The base name,
    // title and description on the stored character are never rewritten; only
    // the derived copy shown in battle / portraits changes.
    if (out.awakenName) out.name = out.awakenName;
    if (out.awakenTitle) out.title = out.awakenTitle;
    if (out.awakenDesc) out.desc = out.awakenDesc;
    out.awakened = true;
    return out;
  }
  function awakenChangeCount(char) {
    if (!char || !char.awaken) return 0;
    let n = 0;
    AWAKEN_SLOTS.forEach((slot) => {
      const cfg = char.awaken[slot.id];
      if (!cfg) return;
      n += (cfg.mods || []).length;
      n += Object.keys(cfg.set || {}).length;
    });
    return n;
  }
  function characterHasAwaken(char) {
    if (!char) return false;
    if (char.awaken && char.awaken.enabled === false) return false;
    return awakenChangeCount(char) > 0;
  }
  function awakenModeLabel(mode) {
    if (mode === 'on') return '开启';
    if (mode === 'off') return '关闭';
    return '自动';
  }
  function resolveAwaken(mode, battleMode) {
    if (mode === 'on') return true;
    if (mode === 'off') return false;
    return battleMode === 'survival';
  }

  const DIFFICULTIES = [
    { id: 'easy', name: '游荡', desc: '反应慢，会犹豫，还会漏看飞来的投射物。', react: .62, aggression: .5, skillChance: .48, dodge: .25, defense: .28, damage: .85 },
    { id: 'normal', name: '标准', desc: '会先看你的动作再反应，偶尔会抓破绽。', react: .44, aggression: .7, skillChance: .65, dodge: .45, defense: .45, damage: 1 },
    { id: 'hard', name: '激流', desc: '会贴身紧逼，但反应仍是人的速度。', react: .3, aggression: .88, skillChance: .82, dodge: .62, defense: .6, damage: 1.1 }
  ];
  const DIFF_MAP = Object.fromEntries(DIFFICULTIES.map((d) => [d.id, d]));

  const MINION_LEVELS = [
    { id: 'none', name: '无', cap: 0, interval: 0, label: '场地干净' },
    { id: 'light', name: '少量', cap: 3, interval: 13, label: '零星游荡' },
    { id: 'medium', name: '普通', cap: 5, interval: 9, label: '持续骚扰' },
    { id: 'heavy', name: '大量', cap: 8, interval: 6.5, label: '清场压力' }
  ];
  const MINION_MAP = Object.fromEntries(MINION_LEVELS.map((m) => [m.id, m]));

  const MINION_TYPES = [
    { id: 'crawler', name: '游荡者', color: '#ff8769', accent: '#ffd0a3', hp: 34, speed: 132, size: 23, damage: 7, mode: 'melee' },
    { id: 'spitter', name: '喷吐者', color: '#c0a2ff', accent: '#f0dcff', hp: 24, speed: 94, size: 21, damage: 6, mode: 'ranged' }
  ];
  const MINION_TYPE_MAP = Object.fromEntries(MINION_TYPES.map((m) => [m.id, m]));

  const SKILL_PRESETS = [
    { id: 'blink-strike', name: '闪现突袭', note: '突进 + 短暂无敌', shape: 'dash', type: 'damage', cooldown: 6, damage: 18, range: 170, mods: [{ id: 'invuln', value: .4 }, { id: 'cdr', value: 15 }] },
    { id: 'blood-dart', name: '血羽飞镖', note: '远程 + 吸血', shape: 'projectile', type: 'damage', cooldown: 7, damage: 22, range: 460, mods: [{ id: 'lifesteal', value: 30 }, { id: 'dot', value: 6 }] },
    { id: 'gravity-well', name: '落星井', note: '区域 + 拉拽', shape: 'zone', type: 'control', cooldown: 14, damage: 18, range: 160, mods: [{ id: 'pull', value: 120 }, { id: 'slow', value: 30 }] },
    { id: 'stone-wall', name: '石垒', note: '护盾 + 生成地形', shape: 'buff', type: 'sustain', cooldown: 11, damage: 45, range: 0, mods: [{ id: 'create', value: 7 }, { id: 'dr', value: 15 }] },
    { id: 'soul-feast', name: '噬魂', note: '爆发 + 治疗', shape: 'burst', type: 'sustain', cooldown: 12, damage: 26, range: 155, mods: [{ id: 'heal', value: 24 }, { id: 'stun', value: .35 }] },
    { id: 'fracture', name: '碎裂', note: '破坏地形 + 眩晕', shape: 'burst', type: 'control', cooldown: 16, damage: 30, range: 185, mods: [{ id: 'break', value: 2 }, { id: 'stun', value: .6 }] }
  ];

  function makeMaterial(overrides) {
    return Object.assign({
      id: 'material',
      name: '新地形',
      glyph: '▦',
      color: '#1f2932',
      topColor: '#5d6e79',
      edgeColor: '#a9c8c1',
      solid: true,
      oneWay: false,
      destructible: false,
      effect: 'none',
      effectValue: 0,
      desc: ''
    }, overrides);
  }

  function defaultMaterials() {
    return [
      makeMaterial({ id: 'ground', name: '普通的地', glyph: '■', color: '#34383b', topColor: '#a3aba3', edgeColor: '#dfe5d8', destructible: false, desc: '很普通的地面：结实、平整，打不碎，也没有任何额外效果。' }),
      makeMaterial({ id: 'plate', name: '旧石板', glyph: '▦', color: '#2b373d', topColor: '#809994', edgeColor: '#c5e9ce', destructible: true, desc: '普通石地板：站得稳，也能打碎。' }),
      makeMaterial({ id: 'glass', name: '玻璃板', glyph: '═', color: '#2b4e5b', topColor: '#8be8ff', edgeColor: '#ebfeff', oneWay: true, destructible: true, desc: '单向平台，可以从上面站，也能从下面跳上来。' }),
      makeMaterial({ id: 'ice', name: '冰面', glyph: '❄', color: '#2e5d67', topColor: '#d0f8ff', edgeColor: '#f4ffff', effect: 'ice', effectValue: 82, desc: '很滑的冰面，踩上去会滑。' }),
      makeMaterial({ id: 'spring', name: '弹簧', glyph: '↑', color: '#57392c', topColor: '#ffa06d', edgeColor: '#ffe1bc', effect: 'bounce', effectValue: 680, desc: '踩上去会被弹得很高。' }),
      makeMaterial({ id: 'pad', name: '跳板', glyph: '⇪', color: '#5a3a1f', topColor: '#ffc46b', edgeColor: '#ffe9b8', destructible: true, effect: 'bounce', effectValue: 760, desc: '可破坏的跳板：踩上去会被弹高，也会被地形破坏打碎。' }),
      makeMaterial({ id: 'spike', name: '钉刺', glyph: '▲', color: '#4b2b32', topColor: '#ff815f', edgeColor: '#ffccb9', effect: 'damage', effectValue: 10, desc: '碰到就造成伤害。' }),
      makeMaterial({ id: 'moss', name: '回血苔', glyph: '✚', color: '#294b31', topColor: '#8feda4', edgeColor: '#e2ffe9', effect: 'heal', effectValue: 3, desc: '站在上面会回复生命。' }),
      makeMaterial({ id: 'goo', name: '黏胶', glyph: '≈', color: '#3a4525', topColor: '#d1e767', edgeColor: '#f8ffba', effect: 'slow', effectValue: 40, desc: '踩上去会减速。' }),
      makeMaterial({ id: 'conveyor', name: '传送带', glyph: '➤', color: '#333b43', topColor: '#efddaa', edgeColor: '#fff5d3', effect: 'conveyor', effectValue: 110, desc: '持续把站在上面的人往一个方向推。' }),
      makeMaterial({ id: 'temp', name: '临时石台', glyph: '◇', color: '#285344', topColor: '#9dffd9', edgeColor: '#e3fff7', destructible: true, hidden: true, desc: '技能生成的临时平台，过一段时间会消失。' })
    ];
  }

  function emptyGrid(w, h) {
    return Array.from({ length: h }, () => Array(w).fill(null));
  }

  function fill(grid, x, y, w, h, id) {
    for (let yy = y; yy < y + h; yy++) {
      if (!grid[yy]) continue;
      for (let xx = x; xx < x + w; xx++) {
        if (xx >= 0 && xx < grid[yy].length) grid[yy][xx] = id;
      }
    }
  }

  function setTile(grid, x, y, id) {
    if (grid[y] && x >= 0 && x < grid[y].length) grid[y][x] = id;
  }

  function makeSpawns(defs) {
    return Object.assign({
      p1: { x: 5.5, y: 13 },
      p2: { x: 42.5, y: 13 },
      e2: { x: 38.5, y: 13 },
      e3: { x: 8.5, y: 13 }
    }, defs);
  }

  function buildNeonArena() {
    const tiles = emptyGrid(W, H);
    fill(tiles, 0, 13, W, 2, 'plate');
    // Surface variation
    for (let x = 6; x <= 11; x++) setTile(tiles, x, 13, 'ice');
    setTile(tiles, 18, 13, 'moss');
    setTile(tiles, 19, 13, 'moss');
    setTile(tiles, 23, 13, 'spike');
    setTile(tiles, 24, 13, 'spike');
    setTile(tiles, 33, 13, 'spring');
    for (let x = 38; x <= 41; x++) setTile(tiles, x, 13, 'goo');
    // Floating glass routes
    fill(tiles, 4, 10, 9, 1, 'glass');
    fill(tiles, 18, 8, 11, 1, 'glass');
    fill(tiles, 34, 10, 9, 1, 'glass');
    fill(tiles, 24, 5, 7, 1, 'glass');
    fill(tiles, 14, 5, 4, 1, 'ice');
    setTile(tiles, 20, 8, 'spring');
    setTile(tiles, 26, 5, 'moss');
    setTile(tiles, 38, 10, 'spring');
    return {
      id: 'arena_neon',
      name: '断顶楼',
      subtitle: '屋顶缺了一角',
      background: 'neon',
      width: W,
      height: H,
      tiles,
      spawns: makeSpawns(),
      tags: ['裂隙', '冰面', '弹簧'],
      note: '屋顶缺了一角，掉下去会掉血。地面上有冰、弹簧和几块平台。',
      createdAt: 1
    };
  }

  function buildGroveArena() {
    const tiles = emptyGrid(W, H);
    fill(tiles, 0, 13, W, 2, 'plate');
    for (let x = 0; x < W; x++) {
      if (x >= 21 && x <= 27) continue;
      setTile(tiles, x, 13, 'moss');
    }
    for (let x = 21; x <= 27; x++) setTile(tiles, x, 13, 'goo');
    setTile(tiles, 15, 13, 'spring');
    setTile(tiles, 32, 13, 'spring');
    setTile(tiles, 9, 13, 'spike');
    setTile(tiles, 38, 13, 'spike');
    fill(tiles, 6, 10, 9, 1, 'glass');
    fill(tiles, 33, 10, 9, 1, 'glass');
    fill(tiles, 19, 7, 10, 1, 'glass');
    fill(tiles, 3, 7, 5, 1, 'glass');
    fill(tiles, 40, 6, 5, 1, 'glass');
    setTile(tiles, 10, 10, 'moss');
    setTile(tiles, 24, 7, 'spring');
    setTile(tiles, 36, 10, 'moss');
    // Raised stone islands
    fill(tiles, 12, 11, 3, 2, 'plate');
    setTile(tiles, 12, 11, 'moss');
    setTile(tiles, 14, 11, 'moss');
    fill(tiles, 34, 11, 3, 2, 'plate');
    setTile(tiles, 34, 11, 'moss');
    setTile(tiles, 36, 11, 'moss');
    return {
      id: 'arena_grove',
      name: '黄昏庭院',
      subtitle: '草地、树和高低差',
      background: 'grove',
      width: W,
      height: H,
      tiles,
      spawns: makeSpawns({ p1: { x: 4.5, y: 13 }, p2: { x: 43.5, y: 13 }, e2: { x: 39, y: 13 }, e3: { x: 7.5, y: 13 } }),
      tags: ['回血苔', '高低差', '黏胶'],
      note: '大部分地面是回血苔，中间有一块黏胶。平台高低错开，适合绕后。',
      createdAt: 2
    };
  }

  function buildFoundryArena() {
    const tiles = emptyGrid(W, H);
    fill(tiles, 0, 13, W, 2, 'plate');
    for (let x = 10; x <= 21; x++) setTile(tiles, x, 13, 'conveyor');
    for (let x = 27; x <= 38; x++) setTile(tiles, x, 13, 'conveyor');
    for (let x = 22; x <= 26; x++) setTile(tiles, x, 13, 'spike');
    setTile(tiles, 5, 13, 'ice');
    setTile(tiles, 6, 13, 'ice');
    setTile(tiles, 42, 13, 'spring');
    fill(tiles, 12, 10, 7, 1, 'plate');
    fill(tiles, 29, 10, 7, 1, 'plate');
    fill(tiles, 20, 6, 8, 1, 'glass');
    fill(tiles, 3, 8, 6, 1, 'glass');
    fill(tiles, 39, 8, 6, 1, 'glass');
    setTile(tiles, 15, 10, 'spring');
    setTile(tiles, 32, 10, 'spring');
    return {
      id: 'arena_foundry',
      name: '废弃工厂',
      subtitle: '很多传送带和钉刺',
      background: 'foundry',
      width: W,
      height: H,
      tiles,
      spawns: makeSpawns({ p1: { x: 4.5, y: 13 }, p2: { x: 43.5, y: 13 }, e2: { x: 38.5, y: 13 }, e3: { x: 8.5, y: 13 } }),
      tags: ['传送带', '钉刺', '高地'],
      note: '地面传送带会把双方往中间推，那里有一排钉刺等着。',
      createdAt: 3
    };
  }

  // Three deliberately plain starter stages. They only use the ordinary,
  // indestructible ground material, so there is nothing to learn before the
  // first fight. One of them adds destructible jump pads and nothing else.
  function buildPlainArena() {
    const tiles = emptyGrid(W, H);
    fill(tiles, 0, 13, W, 2, 'ground');
    return {
      id: 'arena_plain',
      name: '平地',
      subtitle: '一块很普通的平地',
      background: 'grove',
      width: W,
      height: H,
      tiles,
      spawns: makeSpawns(),
      tags: ['普通的地', '平地'],
      note: '只有普通的地面，没有平台也没有特殊效果。适合先打一局。',
      createdAt: 4
    };
  }

  function buildStepsArena() {
    const tiles = emptyGrid(W, H);
    fill(tiles, 0, 13, W, 2, 'ground');
    // A shallow three-tier pyramid in the middle, made of ordinary ground.
    fill(tiles, 12, 12, 24, 1, 'ground');
    fill(tiles, 17, 11, 14, 1, 'ground');
    fill(tiles, 22, 10, 4, 1, 'ground');
    return {
      id: 'arena_steps',
      name: '台阶',
      subtitle: '普通地面堆出的三级台阶',
      background: 'neon',
      width: W,
      height: H,
      tiles,
      spawns: makeSpawns({ p1: { x: 4.5, y: 13 }, p2: { x: 43.5, y: 13 }, e2: { x: 40, y: 13 }, e3: { x: 7, y: 13 } }),
      tags: ['普通的地', '台阶'],
      note: '中间是三级普通地面台阶，两边是平地。只有高度差，没有别的花样。',
      createdAt: 5
    };
  }

  function buildPadsArena() {
    const tiles = emptyGrid(W, H);
    // Only two materials are allowed on this stage: ordinary ground and
    // destructible jump pads.
    fill(tiles, 0, 13, W, 2, 'ground');
    fill(tiles, 9, 13, 2, 1, 'pad');
    fill(tiles, 37, 13, 2, 1, 'pad');
    fill(tiles, 15, 10, 3, 1, 'pad');
    fill(tiles, 30, 10, 3, 1, 'pad');
    fill(tiles, 22, 7, 4, 1, 'pad');
    return {
      id: 'arena_pads',
      name: '跳板场',
      subtitle: '普通的地面，加上会被打碎的跳板',
      background: 'foundry',
      width: W,
      height: H,
      tiles,
      spawns: makeSpawns({ p1: { x: 4.5, y: 13 }, p2: { x: 43.5, y: 13 }, e2: { x: 40, y: 13 }, e3: { x: 7, y: 13 } }),
      tags: ['普通的地', '可破坏跳板'],
      note: '全场只有普通的地面和可破坏的跳板。跳板会被地形破坏打碎，位置就会空出来。',
      createdAt: 6
    };
  }

  function ability(name, type, shape, cooldown, damage, range, mods) {
    return {
      name, type, shape, cooldown, damage, range, mods: mods || [],
      projectileCount: 1, projectileSpeed: 660, projectileShape: 'orb', projectileSize: 10,
      effectDuration: 2, barrageInterval: .05, barrageFrom: 'edges', stackHits: false,
      // Slow-motion close-up switch for this skill (v13). Battle time drops
      // to 40% for one second when the skill is cast, unless the global
      // cinematic switch or this switch is off.
      slowmo: true,
      // Projectile-vs-projectile rules: does this attack shoot down enemy
      // projectiles, and can its own projectiles be shot down?
      projectileBreaks: false, projectileBreakable: true
    };
  }

  function makeNormal(overrides) {
    return Object.assign({
      enabled: true,
      name: '普通攻击',
      style: 'melee',
      damage: 8,
      attackSpeed: 2,
      range: 58,
      knockback: 120,
      mods: [],
      projectileCount: 1, projectileSpeed: 660, projectileShape: 'orb', projectileSize: 8,
      projectileBreaks: false, projectileBreakable: true,
      // Normal attacks do not trigger the close-up by default: with an
      // auto-attack character that would keep the whole match in slow motion.
      slowmo: false
    }, overrides);
  }

  function makeCharacter(def) {
    const base = {
      id: 'char',
      name: '未命名',
      title: '未命名角色',
      handle: '新 / 00',
      desc: '',
      form: 'ranger',
      color: '#7ee7d3',
      accent: '#d8ff5f',
      size: 42,
      hp: 300,
      speed: 300,
      jumpHeight: 126,
      jumpInterval: 150,
      fastFall: true,
      dash: { enabled: true, distance: 340, cooldown: 1.5, iframes: .2 },
      normal: makeNormal(),
      passive: { name: '无名被动', trigger: 'always', interval: 8, mods: [], slowmo: true },
      skills: {
        skill1: ability('技能1', 'damage', 'projectile', 6, 18, 380, []),
        skill2: ability('技能2', 'sustain', 'buff', 9, 30, 0, []),
        ultimate: ability('大招', 'damage', 'burst', 24, 34, 180, [])
      },
      // v15: a character can be sealed (hidden from battle selection) and owns
      // a full awakening layer. Both stay editable in the character editor.
      sealed: false,
      awaken: emptyAwaken(),
      // v16: the awakened form's own name / title / description. Empty means
      // "keep the base identity"; the base identity is never overwritten.
      awakenName: '',
      awakenTitle: '',
      awakenDesc: '',
      tags: ['原型']
    };
    const merged = Object.assign({}, base, def);
    merged.dash = Object.assign({}, base.dash, def && def.dash);
    merged.normal = Object.assign({}, base.normal, def && def.normal);
    merged.passive = Object.assign({}, base.passive, def && def.passive);
    merged.sealed = !!(def && def.sealed);
    merged.awaken = normalizeAwaken(def && def.awaken);
    merged.awakenName = String((def && def.awakenName) || '').slice(0, 16);
    merged.awakenTitle = String((def && def.awakenTitle) || '').slice(0, 28);
    merged.awakenDesc = String((def && def.awakenDesc) || '').slice(0, 220);
    merged.skills = {
      skill1: Object.assign({}, base.skills.skill1, def && def.skills && def.skills.skill1),
      skill2: Object.assign({}, base.skills.skill2, def && def.skills && def.skills.skill2),
      ultimate: Object.assign({}, base.skills.ultimate, def && def.skills && def.skills.ultimate)
    };
    if (def && def.skills) {
      for (const key of ['skill1', 'skill2', 'ultimate']) {
        if (def.skills[key] && def.skills[key].mods) merged.skills[key].mods = clone(def.skills[key].mods);
      }
    }
    if (def && def.normal && def.normal.mods) merged.normal.mods = clone(def.normal.mods);
    if (def && def.passive && def.passive.mods) merged.passive.mods = clone(def.passive.mods);
    merged.normal.mods = normalizeTraitMods(merged.normal.mods);
    merged.passive.mods = normalizeTraitMods(merged.passive.mods);
    merged.skills.skill1.mods = normalizeTraitMods(merged.skills.skill1.mods);
    merged.skills.skill2.mods = normalizeTraitMods(merged.skills.skill2.mods);
    merged.skills.ultimate.mods = normalizeTraitMods(merged.skills.ultimate.mods);
    return merged;
  }

  // Shared tuning for the default roster. v13 raises the average health pool
  // to roughly 300 points; the v8/v13 migrations apply the same numbers only
  // where a stored character still sits on its old default.
  const CHARACTER_TUNING = {
    char_lan: { hp: 300, dashDistance: 380 },
    char_shi: { hp: 312, dashDistance: 350 },
    char_li: { hp: 330, dashDistance: 240 },
    char_yuan: { hp: 285, dashDistance: 330 },
    char_newleaf: { hp: 295, dashDistance: 360 },
    char_dung: { hp: 300, dashDistance: 340 },
    char_ronin: { hp: 220, dashDistance: 390 },
    char_vector: { hp: 300, dashDistance: 360 },
    char_boxer: { hp: 300, dashDistance: 320 },
    char_bolan: { hp: 300, dashDistance: 350 },
    char_gospel: { hp: 300, dashDistance: 340 }
  };
  // The pre-v13 defaults. A stored character that still carries one of these
  // numbers is considered untouched and is raised to the v13 pool; a value the
  // player edited is left exactly as it is.
  const CHARACTER_HP_V8 = {
    char_lan: 200, char_shi: 210, char_li: 220, char_yuan: 190,
    char_newleaf: 195, char_dung: 205, char_ronin: 205, char_vector: 205,
    char_boxer: 205
  };

  // Default awakening kits. Every default fighter wakes up with a small,
  // thematic upgrade: a couple of extra traits per skill and one or two
  // rewritten numbers. Values stay inside the trait / field limits.
  const AWAKEN_PRESETS = {
    char_lan: {
      normal: { set: { damage: 12 }, mods: [{ id: 'normalLifesteal', value: 10 }] },
      passive: { mods: [{ id: 'haste', value: 20, duration: 2.5 }] },
      skill1: { set: { damage: 24 }, mods: [{ id: 'invuln', value: .6 }] },
      skill2: { set: { damage: 30 }, mods: [{ id: 'dot', value: 6, duration: 2 }] },
      ultimate: { set: { damage: 46 }, mods: [{ id: 'amp', value: 50 }] }
    },
    char_shi: {
      passive: { mods: [{ id: 'contact', value: 6 }, { id: 'maxHp', value: 8 }] },
      skill1: { set: { damage: 16 }, mods: [{ id: 'slow', value: 45 }] },
      skill2: { set: { damage: 54 }, mods: [{ id: 'heal', value: 20 }] },
      ultimate: { set: { damage: 54 }, mods: [{ id: 'dotAmp', value: 40, duration: 3 }] }
    },
    char_li: {
      normal: { set: { damage: 26 }, mods: [{ id: 'break', value: 1 }] },
      passive: { mods: [{ id: 'thorns', value: 20 }] },
      skill1: { set: { damage: 36 }, mods: [{ id: 'range', value: 15 }] },
      skill2: { set: { damage: 76 }, mods: [{ id: 'heal', value: 25 }] },
      ultimate: { set: { damage: 62, range: 300 }, mods: [{ id: 'range', value: 20 }] }
    },
    char_yuan: {
      normal: { set: { damage: 10, attackSpeed: 2.2 } },
      passive: { mods: [{ id: 'speedBoost', value: 25, duration: 2 }] },
      skill1: { set: { damage: 18 }, mods: [{ id: 'range', value: 25 }] },
      skill2: { set: { damage: 16 }, mods: [{ id: 'speedBoost', value: 30, duration: 2 }] },
      ultimate: { set: { damage: 21, range: 245 }, mods: [{ id: 'amp', value: 25 }] }
    },
    char_newleaf: {
      normal: { set: { damage: 9 }, mods: [] },
      passive: { mods: [{ id: 'cdr', value: 12 }] },
      skill1: { set: { damage: 6, projectileCount: 13 }, mods: [{ id: 'amp', value: 20 }] },
      skill2: { set: { damage: 2, cooldown: 4 }, mods: [{ id: 'amp', value: 35 }] },
      ultimate: { set: { damage: 1, projectileCount: 180 }, mods: [{ id: 'amp', value: 30 }] }
    },
    char_dung: {
      normal: { set: { damage: 6, projectileCount: 3 } },
      passive: { mods: [{ id: 'power', value: 8 }] },
      skill1: { set: { damage: 12 }, mods: [{ id: 'dotAmp', value: 100, duration: 5 }] },
      skill2: { set: { damage: 12, cooldown: 2 }, mods: [{ id: 'range', value: 20 }] },
      ultimate: { mods: [{ id: 'shield', value: 40 }] }
    },
    char_ronin: {
      normal: { set: { damage: 50, attackSpeed: 1.2 }, mods: [{ id: 'selfDamage', value: 4 }, { id: 'invuln', value: .8 }] },
      passive: { mods: [] },
      skill1: { set: { damage: 15, cooldown: 5 }, mods: [{ id: 'selfDamage', value: 8 }] },
      skill2: { set: { damage: 32, cooldown: 9 }, mods: [{ id: 'heal', value: 20 }] },
      ultimate: { set: { damage: 2 }, mods: [] }
    },
    char_vector: {
      normal: { set: { damage: 10, projectileCount: 2 }, mods: [{ id: 'lifesteal', value: 8 }] },
      passive: { mods: [{ id: 'amp', value: 30 }] },
      skill1: { set: { damage: 15 }, mods: [{ id: 'range', value: 20 }] },
      skill2: { set: { damage: 55 }, mods: [{ id: 'dr', value: 15 }] },
      // v22: +1 base from the ultimate and +1 awakened here = +2 for 相位神.
      ultimate: { mods: [{ id: 'haste', value: 20, duration: 12 }, { id: 'vectorDim', value: 1 }] }
    },
    // v16: 极限人. Every attack also grants 2 shield; 潜能爆发 reaches
    // +500% attack speed; during the ultimate he keeps a move-speed boost.
    // 普攻的图像变大 is a visual layer driven by the awakened flag, so the
    // normal slot has no numeric rewrite.
    char_boxer: {
      passive: { mods: [{ id: 'hitShield', value: 2 }] },
      skill1: { mods: [{ id: 'haste', value: 500, duration: 4 }] },
      ultimate: { mods: [{ id: 'speedBoost', value: 30, duration: 10 }] }
    },
    // v19: 镜海. 挥刀范围增加 (normal.range 150 → 210) and 水瀑流朦's cooldown
    // is halved (4.5 → 2.25) — both are real fields the editor exposes. The
    // other three upgrades are fixed-kit rules the engine reads from the
    // awakened copy itself: energy gain ×2, 剑气 5 → 10, and the ultimate
    // pierces, ticks and knocks back.
    char_bolan: {
      normal: { set: { range: 210 } },
      skill2: { set: { cooldown: 2.25 } }
    },
    // v21: 无能上帝. The passive also prays on every normal attack (engine
    // rule keyed by the character), the normal attack grows from 5 to 13
    // meteors (engine reads normal.meteorCountAwakened), the orbit skill gets
    // a shorter cooldown, the well's beam starts damaging enemies (skill2
    // damage 0 -> 5) and the knight charge is faster / larger / slightly
    // shorter cooldown.
    char_gospel: {
      skill1: { set: { cooldown: 4.5 } },
      // v22: the running save awakened the well to a 1 s cooldown as well.
      skill2: { set: { damage: GOSPEL.wellAwakenDamage, cooldown: GOSPEL.wellAwakenCooldown } },
      ultimate: { set: { cooldown: 34 } }
    }
  };
  function defaultAwakenFor(id) {
    return normalizeAwaken(AWAKEN_PRESETS[id] || {});
  }

  // v16: the awakened name and its introduction. These live beside the
  // awakening kit so the roster, portraits, battle cards and HUD all read the
  // same words. A stored project only receives them when the fields are empty,
  // so a player's own edits always survive.
  const AWAKEN_IDENTITY = {
    char_newleaf: {
      name: '枯影',
      title: '平静地用飞刀埋葬',
      desc: '叶落尽以后，剩下的那道影子还在磨刀。他不再报名字，也不再数自己埋过多少人。'
    },
    char_dung: {
      name: '欲望主厨',
      title: '人类有三大欲望…',
      desc: '他把食欲、色欲和支配欲一起端上桌，火候刚好。客人问这是什么肉，他只笑。'
    },
    char_ronin: {
      name: '最后剑豪',
      title: '我拒绝了结束',
      desc: '末日到了，他把刀横在时间前面，说还不到时候。于是世界只好再等他一会儿。'
    },
    char_vector: {
      name: '相位神',
      title: '↑↑↓↓←→←→',
      desc: '穿过所有相位之后，他发现自己只是被谁输入了一串指令。于是他开始重写指令。'
    },
    char_boxer: {
      name: '极限人',
      title: '纵横世界的花海，他最为热爱。',
      desc: '他打完了最后一场，走进一片没有裁判、没有观众、也没有人递水的花海。'
    },
    char_bolan: {
      name: '镜海',
      title: '今日方知我是我',
      // v19: the requested 介绍 line closes the bio, so it is visible both as
      // the awakened title and inside the awakened description.
      desc: '水面静下来，静到能看见自己的脸。今日方知我是我。'
    },
    char_gospel: {
      name: '无能上帝',
      title: '胆怯的神明',
      desc: '他是一位胆怯的神明……此刻他瘫坐在王座上，浑身血色。'
    }
  };

  function sampleCharacters() {
    const list = [
      makeCharacter({
        id: 'char_lan',
        name: '岚',
        title: '快刀客',
        handle: '岚 / 01',
        desc: '她跑得很快，出刀也快。风还没反应过来，人已经过去了。',
        form: 'ranger',
        color: '#7ee7d3',
        accent: '#d8ff5f',
        size: 42,
        hp: CHARACTER_TUNING.char_lan.hp,
        speed: 325,
        jumpHeight: 132,
        jumpInterval: 140,
        fastFall: true,
        dash: { enabled: true, distance: CHARACTER_TUNING.char_lan.dashDistance, cooldown: 1.3, iframes: .22 },
        normal: makeNormal({ name: '快斩', damage: 9, attackSpeed: 2.2, range: 62, knockback: 145 }),
        passive: {
          name: '连击冷却',
          desc: '每次命中都会缩短其他技能的冷却。',
          trigger: 'onHit',
          interval: 8,
          mods: [{ id: 'cdr', value: 10 }]
        },
        skills: {
          skill1: ability('突进斩', 'damage', 'dash', 5, 17, 220, [
            { id: 'invuln', value: .4 },
            { id: 'cdr', value: 18 }
          ]),
          skill2: ability('风刃', 'damage', 'projectile', 7.5, 23, 460, [
            { id: 'range', value: 18 },
            { id: 'lifesteal', value: 25 }
          ]),
          ultimate: ability('千刃斩', 'damage', 'burst', 24, 36, 188, [
            { id: 'amp', value: 35 },
            { id: 'refresh' },
            { id: 'stun', value: .35 }
          ])
        },
        tags: ['快刀客', '突进', '近战']
      }),
      makeCharacter({
        id: 'char_shi',
        name: '蚀',
        title: '无骨怪',
        handle: '蚀 / 02',
        desc: '它没有骨头，靠碰人造成伤害。被打中时会散开，再慢慢聚回来。',
        form: 'wisp',
        color: '#ef8cff',
        accent: '#ff7ab3',
        size: 45,
        hp: CHARACTER_TUNING.char_shi.hp,
        speed: 288,
        jumpHeight: 118,
        jumpInterval: 120,
        fastFall: false,
        dash: { enabled: true, distance: CHARACTER_TUNING.char_shi.dashDistance, cooldown: 2.0, iframes: .12 },
        normal: makeNormal({ enabled: false, name: '无', damage: 0, attackSpeed: 1, range: 0, knockback: 0 }),
        passive: {
          name: '碰触腐蚀',
          desc: '它没有普通攻击，用身体碰敌人，并把造成的伤害变成自己的生命。',
          trigger: 'always',
          interval: 8,
          mods: [
            { id: 'contact', value: 15 },
            { id: 'lifesteal', value: 18 }
          ]
        },
        skills: {
          skill1: ability('碰触', 'control', 'arc', 4.5, 12, 84, [
            { id: 'slow', value: 35 },
            { id: 'dot', value: 7 }
          ]),
          skill2: ability('脱壳', 'sustain', 'buff', 9.5, 38, 0, [
            { id: 'dr', value: 18 },
            { id: 'invuln', value: .55 },
            { id: 'displace', value: 120 }
          ]),
          ultimate: ability('黑水', 'control', 'zone', 26, 42, 172, [
            { id: 'pull', value: 120 },
            { id: 'slow', value: 40 },
            { id: 'dot', value: 8 }
          ])
        },
        tags: ['无骨怪', '碰触', '无普攻']
      }),
      makeCharacter({
        id: 'char_li',
        name: '砾',
        title: '背石头的巨人',
        handle: '砾 / 03',
        desc: '他背着很多石头，走得慢，但打人很重，还能拆掉地板。',
        form: 'golem',
        color: '#ffb15e',
        accent: '#ff7257',
        size: 58,
        hp: CHARACTER_TUNING.char_li.hp,
        speed: 222,
        jumpHeight: 96,
        jumpInterval: 240,
        fastFall: true,
        dash: { enabled: false, distance: CHARACTER_TUNING.char_li.dashDistance, cooldown: 4, iframes: 0 },
        normal: makeNormal({ name: '重拳', damage: 20, attackSpeed: .92, range: 70, knockback: 230 }),
        passive: {
          name: '石皮',
          desc: '身子很重，推不动，也不容易受伤。',
          trigger: 'always',
          interval: 8,
          mods: [
            { id: 'dr', value: 7 },
            { id: 'contact', value: 7 }
          ]
        },
        skills: {
          skill1: ability('裂地', 'control', 'burst', 6.5, 27, 142, [
            { id: 'break', value: 2 },
            { id: 'stun', value: .5 }
          ]),
          skill2: ability('石墙', 'sustain', 'buff', 10.5, 58, 0, [
            { id: 'create', value: 8 },
            { id: 'dr', value: 18 }
          ]),
          ultimate: ability('山崩', 'damage', 'burst', 31, 48, 252, [
            { id: 'amp', value: 50 },
            { id: 'pull', value: 160 },
            { id: 'break', value: 3 },
            { id: 'stun', value: .7 }
          ])
        },
        tags: ['重型', '拆地', '近战']
      }),
      makeCharacter({
        id: 'char_yuan',
        name: '鸢',
        title: '放线人',
        handle: '鸢 / 04',
        desc: '她用线拖住敌人，再往后退。线断了就换一根。',
        form: 'drifter',
        color: '#ffd36e',
        accent: '#ff9c7a',
        size: 40,
        hp: CHARACTER_TUNING.char_yuan.hp,
        speed: 298,
        jumpHeight: 140,
        jumpInterval: 160,
        fastFall: true,
        dash: { enabled: true, distance: CHARACTER_TUNING.char_yuan.dashDistance, cooldown: 1.5, iframes: .26 },
        normal: makeNormal({ name: '牵线', style: 'projectile', damage: 7, attackSpeed: 1.9, range: 390, knockback: 80, projectileSpeed: 760, projectileShape: 'star', projectileSize: 7 }),
        passive: {
          name: '后撤',
          desc: '命中敌人后会自动后退一小段。',
          trigger: 'onHit',
          interval: 8,
          mods: [
            { id: 'displace', value: 38 },
            { id: 'haste', value: 12 }
          ]
        },
        skills: {
          skill1: ability('缠线', 'control', 'projectile', 6, 13, 480, [
            { id: 'slow', value: 45 },
            { id: 'pull', value: 100 },
            { id: 'stun', value: .25 }
          ]),
          skill2: ability('后跳', 'buff', 'dash', 8, 10, 180, [
            { id: 'invuln', value: .5 },
            { id: 'haste', value: 30 },
            { id: 'selfDamage', value: 8 }
          ]),
          ultimate: ability('羽毛雨', 'damage', 'zone', 25, 15, 205, [
            { id: 'range', value: 25 },
            { id: 'slow', value: 28 },
            { id: 'dot', value: 9 }
          ])
        },
        tags: ['线', '远程', '后撤']
      }),
      makeCharacter({
        id: 'char_newleaf',
        name: '新叶忍者',
        title: '山里的飞刀手',
        handle: '叶 / 05',
        desc: '他用飞刀和御术战斗。刀是自己磨的，手艺比名字可靠。',
        form: 'ranger',
        color: '#86c97b',
        accent: '#d8ff5f',
        size: 40,
        hp: CHARACTER_TUNING.char_newleaf.hp,
        speed: 320,
        jumpHeight: 138,
        jumpInterval: 130,
        fastFall: true,
        dash: { enabled: true, distance: CHARACTER_TUNING.char_newleaf.dashDistance, cooldown: 1.4, iframes: .22 },
        normal: makeNormal({
          name: '飞刀', style: 'projectile', damage: 9, attackSpeed: 1.9, range: 3200, knockback: 55,
          projectileCount: 1, projectileSpeed: 1350, projectileShape: 'knife', projectileSize: 9
        }),
        passive: {
          name: '御剑加速',
          desc: '每次施放技能后，移速会在短时间内大幅提高。',
          trigger: 'onCast',
          interval: 8,
          mods: [{ id: 'speedBoost', value: 150, duration: 2.5 }]
        },
        skills: {
          skill1: Object.assign(ability('五把飞刀', 'damage', 'projectile', 3, 6, 1000, [
            { id: 'amp', value: 25 },
            { id: 'lifesteal', value: 15 },
            // v21: the running save added a brief stagger to the fan.
            { id: 'stun', value: .5 }
          ]), {
            projectileCount: 5, projectileSpeed: 1080, projectileShape: 'knife', projectileSize: 18, stackHits: true,
            projectileBreaks: true, projectileBreakable: false
          }),
          skill2: Object.assign(ability('环绕飞刀', 'damage', 'orbit', 7, 2, 0, []), {
            projectileCount: 30, projectileSpeed: 1200, projectileShape: 'knife', projectileSize: 8, effectDuration: 1.3,
            projectileBreaks: true, projectileBreakable: false
          }),
          ultimate: Object.assign(ability('一百五十把飞刀', 'damage', 'barrage', 40, 1, 0, []), {
            projectileCount: 150, projectileSpeed: 1150, projectileShape: 'knife', projectileSize: 7, barrageInterval: .05,
            // v13: the knife rain now falls from above the screen instead of
            // streaming in from all four edges.
            barrageFrom: 'top'
          })
        },
        tags: ['飞刀', '御剑加速', '远程']
      }),
      makeCharacter({
        id: 'char_dung',
        name: '品粪师',
        title: '不嫌脏的人',
        handle: '粪 / 06',
        desc: '世人不喜欢自己的排泄物，他却不以为然。',
        form: 'filth',
        color: '#8a5a33',
        accent: '#b7ff4a',
        size: 46,
        hp: CHARACTER_TUNING.char_dung.hp,
        speed: 298,
        jumpHeight: 126,
        jumpInterval: 150,
        fastFall: true,
        dash: { enabled: true, distance: CHARACTER_TUNING.char_dung.dashDistance, cooldown: 1.6, iframes: .16 },
        normal: makeNormal({
          name: '扔粪', style: 'projectile', damage: 6, attackSpeed: 4, range: 1000, knockback: 45,
          projectileCount: 1, projectileSpeed: 340, projectileShape: 'feces', projectileSize: 11
        }),
        passive: {
          name: '余臭',
          desc: '所有攻击伤害都会额外附加其伤害量 50% 的持续伤害，在 2.5 秒内结算。每 0.5 秒一跳，每跳伤害向上取整且至少 1 点。持续伤害无视护盾。',
          trigger: 'always',
          interval: 8,
          mods: [{ id: 'dotEcho', value: 50 }]
        },
        skills: {
          skill1: Object.assign(ability('大粪弹', 'damage', 'projectile', 8, 12, 4000, [
            { id: 'dotAmp', value: 50, duration: 2.5 }
          ]), { projectileCount: 1, projectileSpeed: 330, projectileShape: 'feces', projectileSize: 28 }),
          // v20: 粪射线 keeps travelling through bodies, damaging the same
          // target on an interval. `projectilePierce` turns on the engine's
          // per-target tick path; `projectileTick` is the interval.
          skill2: Object.assign(ability('粪射线', 'damage', 'projectile', 3.2, 12, 1000, [
            { id: 'dot', value: 6, duration: 2.5 }
          ]), {
            projectileCount: 1, projectileSpeed: 2400, projectileShape: 'laser', projectileSize: 56,
            projectileBreakable: false,
            projectilePierce: true, projectileTick: .22, pierceMinions: true
          }),
          ultimate: ability('潜能爆发', 'buff', 'buff', 30, 0, 0, [])
        },
        tags: ['粪便', '持续伤害', '远程']
      }),
      makeCharacter({
        id: 'char_ronin',
        name: '末日浪人',
        title: '只等一场像样的死',
        handle: '浪人 / 07',
        desc: '一位身处末世的武士，只期待着一个像样的死亡。',
        form: 'ronin',
        mechanics: { ronin: true },
        color: '#77685b',
        accent: '#ff6b3d',
        size: 44,
        hp: CHARACTER_TUNING.char_ronin.hp,
        speed: 305,
        jumpHeight: 132,
        jumpInterval: 145,
        fastFall: true,
        dash: { enabled: true, distance: 390, cooldown: 1.6, iframes: .22 },
        normal: makeNormal({
          name: '断末斩',
          style: 'melee',
          damage: 21,
          attackSpeed: .62,
          range: 250,
          knockback: 220,
          mods: [{ id: 'displace', value: 100 }],
          slowmo: true,
          projectileBreaks: true,
          projectileBreakable: false
        }),
        passive: {
          name: '向死而生',
          desc: '每次普通攻击都会获得 0.5 秒无敌；浪人的所有攻击都能击落飞行物。',
          trigger: 'always',
          interval: 8,
          mods: []
        },
        skills: {
          skill1: Object.assign(ability('海啸斩', 'damage', 'projectile', 18, 15, 2600, [
            { id: 'amp', value: 35 }
          ]), {
            projectileCount: 1,
            projectileSpeed: 130,
            projectileShape: 'wave',
            projectileSize: 70,
            projectileBreaks: true,
            projectileBreakable: false,
            pierceMinions: true
          }),
          skill2: Object.assign(ability('五连无明', 'damage', 'flurry', 17, 21, 250, []), {
            flurryCount: 5,
            flurryInterval: .2
          }),
          ultimate: Object.assign(ability('七十五次送葬', 'damage', 'blinkstorm', 60, 1, 500, []), {
            // 7 s, shortened from 15 s. The 75 slashes are unchanged, so they
            // are spread across the shorter window (~10.7 per second).
            ultDuration: 7,
            ultHits: 75,
            ultStandoff: 340
          })
        },
        tags: ['浪人', '无敌', '瞬身斩']
      }),
      makeCharacter({
        id: 'char_vector',
        name: '矢量之王',
        title: '凡事有方向',
        handle: '矢量 / 08',
        desc: '凡事有方向，他是矢量之王。',
        form: 'vector',
        color: '#7b6cff',
        accent: '#5ff0d6',
        size: 42,
        hp: CHARACTER_TUNING.char_vector.hp,
        speed: 306,
        jumpHeight: 134,
        jumpInterval: 145,
        fastFall: true,
        dash: { enabled: true, distance: CHARACTER_TUNING.char_vector.dashDistance, cooldown: 1.4, iframes: .2 },
        mechanics: { vector: true },
        normal: makeNormal({
          name: '矢量射线', style: 'projectile', damage: 7, attackSpeed: 2.1, range: 3600, knockback: 55,
          projectileCount: 1, projectileSpeed: 880, projectileShape: 'vector', projectileSize: 10,
          projectileBreaks: false, projectileBreakable: true
        }),
        passive: {
          name: '矢量维数',
          desc: '初始 1 维。每释放一次大招，矢量维数 +1；觉醒后每次 +2（本场永久保留）。每 +1 维，普通攻击多发射一条矢量射线，每条射线分别结算伤害。',
          trigger: 'always',
          interval: 8,
          // v22: 矢量维数 is a real 词条 now. The passive gives the starting
          // dimension; the ultimate (and its awakened copy) adds more.
          mods: [{ id: 'vectorDim', value: 1 }]
        },
        skills: {
          skill1: Object.assign(ability('矢量脉冲', 'damage', 'pulse', 8, 12, 2400, []), {
            projectileSpeed: 3200,
            // v20: the beam is wider in both forms (54 -> 76 px).
            projectileSize: 76,
            projectileBreakable: false,
            effectDuration: .75
          }),
          skill2: ability('矢量加护', 'special', 'buff', 6.5, 40, 0, [
            { id: 'speedBoost', value: 50, duration: 2 }
          ]),
          ultimate: Object.assign(ability('矢量升维', 'special', 'buff', 24, 0, 0, [
            { id: 'vectorDim', value: 1 }
          ]), {
            ultDuration: 10
          })
        },
        tags: ['矢量', '远程', '升维']
      }),
      makeCharacter({
        id: 'char_boxer',
        name: '拳击手',
        title: '因为被诱骗吸毒而失去了人生',
        handle: '拳 / 09',
        desc: '他本来可以成为世界冠军。有人在更衣室里递给他一瓶水，之后的人生就不属于他了。现在他只剩下拳头，和一张旧相片。',
        form: 'boxer',
        mechanics: { boxer: true },
        color: '#c76a5f',
        accent: '#ffd36e',
        size: 41,
        hp: CHARACTER_TUNING.char_boxer.hp,
        speed: 318,
        jumpHeight: 128,
        jumpInterval: 145,
        fastFall: true,
        dash: { enabled: true, distance: CHARACTER_TUNING.char_boxer.dashDistance, cooldown: 1.35, iframes: .18 },
        normal: makeNormal({
          name: '拳影',
          // v18: the punch is now a fist-shaped projectile, about half the
          // height of the Ronin's normal slash and with the same 250 px range.
          style: 'projectile',
          damage: 8,
          attackSpeed: 4,
          // The fist shadow travels forward for 250 px, then vanishes. For
          // the Boxer the normal's range is also the projectile's travel limit.
          range: 250,
          knockback: 0,
          projectileCount: 1,
          projectileSpeed: 720,
          projectileShape: 'fist',
          projectileSize: 32,
          // 无法击落飞行物: the fist shadows never destroy other projectiles.
          // They are ordinary projectiles themselves and can be shot down.
          projectileBreaks: false,
          projectileBreakable: true
        }),
        passive: {
          name: '杀死命运',
          desc: '每次受到攻击（不论是否造成伤害）回复 1 点生命；按已损生命 / 最大生命的比例获得额外攻速。',
          trigger: 'always',
          interval: 8,
          mods: [
            { id: 'hitHeal', value: 1 },
            { id: 'missingHaste', value: 100 }
          ]
        },
        skills: {
          skill1: ability('潜能爆发', 'buff', 'buff', 10, 0, 0, [
            { id: 'haste', value: 300, duration: 4 }
          ]),
          skill2: ability('贴身闪', 'special', 'dash', 2.5, 0, 150, []),
          ultimate: Object.assign(ability('无终连打', 'special', 'buff', 34, 0, 0, []), {
            ultDuration: 10,
            ultHeal: 150
          })
        },
        tags: ['拳击', '连打', '近战']
      }),
      // v19: 波澜. The passive is a resource, not a trait list: every
      // normal-attack hit banks one 能量值, 水瀑流朦 banks five, and the
      // ultimate spends the whole pool on a bigger, harder 剑气. All of the
      // numbers that belong to the resource live in DATA.BOLAN; the per-skill
      // extras below are what the engine reads for this kit only.
      makeCharacter({
        id: 'char_bolan',
        name: '波澜',
        title: '沉默的水面下',
        handle: '波 / 10',
        desc: '沉默的水面下，是一颗躁动的心。',
        form: 'tide',
        mechanics: { bolan: true },
        color: '#3f7f9e',
        accent: '#bff0ff',
        size: 43,
        hp: CHARACTER_TUNING.char_bolan.hp,
        speed: 302,
        jumpHeight: 130,
        jumpInterval: 148,
        fastFall: true,
        dash: { enabled: true, distance: CHARACTER_TUNING.char_bolan.dashDistance, cooldown: 1.5, iframes: .2 },
        normal: makeNormal({
          name: '剑影',
          style: 'melee',
          // 伤害一般 / 攻速一般: 10 damage at 2 swings a second, the same
          // band as the other mid-weight fighters.
          damage: 11,
          attackSpeed: 2,
          // The longest ordinary melee reach on the roster (岚's 快斩 is 62).
          range: 150,
          knockback: 130,
          // 可以击落飞行物: the crescent itself clears shots in its arc.
          projectileBreaks: true,
          projectileBreakable: false
        }),
        passive: {
          name: '潮心',
          desc: '拥有「能量值」，显示在冷却条下方。未觉醒上限 25 点，觉醒（镜海）上限 50 点；普攻命中 +1 能量。能量值会增幅技能并触发额外效果；能量值填满时自动刷新大招。',
          trigger: 'always',
          interval: 8,
          mods: []
        },
        skills: {
          // 剑气 count and size are per-kit extras; the engine falls back to
          // DATA.BOLAN when a copy of the character does not carry them.
          skill1: Object.assign(ability('水花刀', 'special', 'buff', 9, 0, 0, []), {
            qiCount: 5,
            qiAwakenCount: 10,
            qiSize: 20,
            qiSpeed: 1000
          }),
          skill2: Object.assign(ability('水瀑流朦', 'special', 'heal', 4.5, 20, 0, []), {
            steamEnergy: 5,
            steamInvuln: .5
            // The old `steamUltCdr: 1` is gone — 水瀑流朦 no longer
            // touches the ultimate's cooldown at all.
          }),
          ultimate: Object.assign(ability('波塞冬之潮', 'damage', 'projectile', BOLAN.ultCooldown, BOLAN.ultDamageBase, 2400, []), {
            projectileCount: 1,
            projectileSpeed: 460,
            projectileShape: 'qi',
            projectileSize: BOLAN.ultSizeBase,
            projectileBreaks: true,
            projectileBreakable: false,
            // Energy scaling: size = base + perEnergy × spent,
            // damage = 25 + 2 × spent (per tick).
            ultSizeBase: BOLAN.ultSizeBase,
            ultSizePerEnergy: BOLAN.ultSizePerEnergy,
            ultDamagePerEnergy: BOLAN.ultDamagePerEnergy,
            // Both forms keep the wave alive through bodies and tick them on
            // this interval. 镜海 also shoves them along the wave; the base
            // form deals the same tick damage without knockback.
            ultPierceTick: BOLAN.ultPierceTick,
            ultKnockback: BOLAN.ultKnockback
          })
        },
        tags: ['能量', '剑气', '近战']
      }),
      // v21: 福音 / Gospel. The kit is engine-driven because it uses the new
      // 力量 resource, meteor volleys, a projectile-blocking orbit and a
      // friendly healing well. The numbers live in DATA.GOSPEL and in the
      // per-skill fields below so the editor still exposes them.
      makeCharacter({
        id: 'char_gospel',
        name: '福音',
        title: '心中充满渴望',
        handle: '福 / 11',
        desc: '他的心中充满渴望，他的信仰无比高尚。',
        form: 'saint',
        mechanics: { gospel: true },
        color: '#e6d7ae',
        accent: '#ffd36e',
        size: 44,
        hp: CHARACTER_TUNING.char_gospel.hp,
        speed: 300,
        jumpHeight: 128,
        jumpInterval: 150,
        fastFall: true,
        dash: { enabled: true, distance: CHARACTER_TUNING.char_gospel.dashDistance, cooldown: 1.5, iframes: .2 },
        normal: makeNormal({
          name: '福音',
          style: 'projectile',
          damage: 3,
          attackSpeed: 2.6,
          range: 900,
          knockback: 20,
          projectileCount: GOSPEL.normalMeteors,
          projectileSpeed: GOSPEL.meteorFallSpeed,
          projectileShape: 'meteor',
          projectileSize: 13,
          projectileBreaks: false,
          projectileBreakable: true,
          // The engine's 福音 normal branch reads these extras.
          meteorCount: GOSPEL.normalMeteors,
          meteorCountAwakened: GOSPEL.awakenMeteors,
          meteorHeight: GOSPEL.meteorHeight,
          meteorSpread: GOSPEL.meteorSpread,
          meteorDriftSpeed: GOSPEL.meteorDriftSpeed
        }),
        passive: {
          name: '祈祷',
          desc: '每次释放技能时，使同一队伍的所有人（包括自己）获得 1 点力量。觉醒后每次普通攻击也会触发祈祷。',
          trigger: 'onCast',
          interval: 8,
          mods: [{ id: 'teamStrength', value: GOSPEL.prayerStrength }]
        },
        skills: {
          skill1: Object.assign(ability('环星祈愿', 'special', 'orbit', 7, 3, 0, []), {
            projectileCount: GOSPEL.orbitCount,
            projectileSpeed: 900,
            projectileShape: 'meteor',
            projectileSize: 10,
            effectDuration: GOSPEL.orbitDuration,
            gospelOrbit: true,
            blockHeal: GOSPEL.orbitBlockHeal,
            blockCdrPct: GOSPEL.orbitBlockCdrPct,
            orbitRadius: GOSPEL.orbitRadius
          }),
          skill2: Object.assign(ability('圣井', 'special', 'zone', GOSPEL.wellCooldown, 0, 90, []), {
            wellHeal: GOSPEL.wellHeal,
            wellDuration: GOSPEL.wellDuration,
            wellTick: GOSPEL.wellTick,
            wellHeight: GOSPEL.wellHeight,
            wellRadius: GOSPEL.wellRadius
          }),
          ultimate: Object.assign(ability('圣骑士团', 'special', 'barrage', 40, GOSPEL.knightDamage, 0, []), {
            projectileCount: GOSPEL.knightCount,
            projectileSpeed: GOSPEL.knightSpeed,
            projectileSize: 30,
            projectileShape: 'knight',
            effectDuration: GOSPEL.knightTick,
            knightCount: GOSPEL.knightCount,
            knightCountAwakened: GOSPEL.knightAwakenCount,
            knightSpeedAwakened: GOSPEL.knightAwakenSpeed,
            knightTick: GOSPEL.knightTick,
            knightKnockback: GOSPEL.knightKnockback
          })
        },
        tags: ['圣徒', '力量', '流星']
      })
    ];
    // v15: seal the four original fighters and give the default roster its
    // awakening kit. Both fields remain editable in the character editor.
    // v16: each default fighter also owns the display identity of its
    // awakened form; the base name / title / description stay untouched.
    list.forEach((c) => {
      c.sealed = SEALED_CHARACTER_IDS.includes(c.id);
      c.awaken = defaultAwakenFor(c.id);
      const identity = AWAKEN_IDENTITY[c.id];
      if (identity) {
        c.awakenName = identity.name;
        c.awakenTitle = identity.title;
        c.awakenDesc = identity.desc;
      }
    });
    return list;
  }

  function dummyCharacter() {
    return makeCharacter({
      id: 'char_dummy',
      name: '训练木桩',
      title: '不还手',
      handle: '木桩 / 00',
      desc: '测试用的木桩。不会移动，不会攻击，也不会死。',
      form: 'golem',
      color: '#a88158',
      accent: '#e2c18d',
      size: 58,
      hp: 9999,
      speed: 0,
      jumpHeight: 70,
      jumpInterval: 500,
      fastFall: false,
      dash: { enabled: false, distance: 0, cooldown: 9, iframes: 0 },
      normal: makeNormal({ enabled: false, name: '从不攻击', damage: 0, attackSpeed: 1, range: 0, knockback: 0 }),
      passive: { name: '沉默', desc: '没有被动。', trigger: 'always', interval: 8, mods: [] },
      skills: {
        skill1: ability('无', 'damage', 'buff', 999, 0, 0, []),
        skill2: ability('无', 'damage', 'buff', 999, 0, 0, []),
        ultimate: ability('无', 'damage', 'buff', 999, 0, 0, [])
      },
      tags: ['训练木桩']
    });
  }

  function makeRelic(def) {
    const r = Object.assign({
      id: 'relic',
      name: '未命名饰品',
      handle: '饰品 / 00',
      rarity: 'common',
      glyph: '✦',
      color: '#b9c4cf',
      desc: '',
      trigger: 'always',
      interval: 8,
      ownerId: '',
      sealed: false,
      // v15: drawn icon id (see RELIC_ICONS). Empty means "infer from the
      // name / id / glyph, otherwise fall back to the glyph itself".
      icon: '',
      mods: []
    }, def);
    r.mods = normalizeTraitMods(r.mods);
    return r;
  }

  function sampleRelics() {
    return [
      makeRelic({
        id: 'relic_feather', name: '红羽毛', handle: '饰品 / 01', rarity: 'rare', glyph: '❖', color: '#ff8d6d',
        desc: '攻速 +12%，移速 +4%。',
        sealed: true, trigger: 'always', mods: [{ id: 'atkSpeed', value: 12 }, { id: 'moveSpeed', value: 4 }]
      }),
      makeRelic({
        id: 'relic_iron', name: '重铁片', handle: '饰品 / 02', rarity: 'rare', glyph: '⬢', color: '#81d9ef',
        desc: '开局获得 35 点护盾和 8 级减伤。',
        sealed: true, trigger: 'always', mods: [{ id: 'shield', value: 35 }, { id: 'dr', value: 5 }]
      }),
      makeRelic({
        id: 'relic_prism', name: '反光片', handle: '饰品 / 03', rarity: 'epic', glyph: '◇', color: '#d4a9ff',
        desc: '冷却缩减 10%，射程 +10%，技能伤害 +8%。',
        sealed: true, trigger: 'always', mods: [{ id: 'cdr', value: 10 }, { id: 'range', value: 10 }, { id: 'power', value: 8 }]
      }),
      makeRelic({
        id: 'relic_cocoon', name: '虫茧', handle: '饰品 / 04', rarity: 'rare', glyph: '◒', color: '#a7e66c',
        desc: '吸血 +12%，最大生命 +12%。',
        sealed: true, trigger: 'always', mods: [{ id: 'lifesteal', value: 12 }, { id: 'maxHp', value: 12 }]
      }),
      makeRelic({
        id: 'relic_hourglass', name: '逆流沙漏', handle: '饰品 / 05', rarity: 'epic', glyph: '⌛', color: '#ffdb7d',
        desc: '每 9 秒刷新勾选的技能，并获得 0.35 秒无敌。',
        sealed: true, trigger: 'periodic', interval: 9, mods: [{ id: 'refresh' }, { id: 'invuln', value: .35 }]
      }),
      makeRelic({
        id: 'relic_bell', name: '铃铛', handle: '饰品 / 06', rarity: 'common', glyph: '♪', color: '#ffa6b8',
        desc: '击杀时回复 26 生命，并获得 20% 攻速，持续 3 秒。',
        sealed: true, trigger: 'onKill', mods: [{ id: 'heal', value: 26 }, { id: 'haste', value: 20 }]
      }),
      makeRelic({
        id: 'relic_coil', name: '磁石', handle: '饰品 / 07', rarity: 'rare', glyph: '⌁', color: '#8fb8ff',
        desc: '命中时把敌人拉向自己，并降低其移速。',
        sealed: true, trigger: 'onHit', mods: [{ id: 'pull', value: 38 }, { id: 'slow', value: 12 }]
      }),
      makeRelic({
        id: 'relic_claw', name: '裂地拳套', handle: '饰品 / 08', rarity: 'rare', glyph: 'C', color: '#e8b079',
        desc: '命中时破坏地形，并获得 8% 技能伤害。',
        sealed: true, trigger: 'onHit', mods: [{ id: 'break', value: 1 }, { id: 'power', value: 8 }]
      }),
      makeRelic({
        id: 'relic_wick', name: '长明灯芯', handle: '饰品 / 09', rarity: 'common', glyph: '✧', color: '#f7cf82',
        desc: '每 10 秒获得 28 点护盾，回复 8 生命。',
        sealed: true, trigger: 'periodic', interval: 10, mods: [{ id: 'shield', value: 28 }, { id: 'heal', value: 8 }]
      }),
      makeRelic({
        id: 'relic_fastshoe', ownerId: 'char_lan', name: '疾行鞋', handle: '专属 / 01', rarity: 'epic', glyph: 'S', color: '#7ee7d3',
        desc: '移速 +14%，攻速 +10%。',
        trigger: 'always', mods: [{ id: 'moveSpeed', value: 14 }, { id: 'atkSpeed', value: 10 }]
      }),
      makeRelic({
        id: 'relic_bumpad', ownerId: 'char_shi', name: '软垫', handle: '专属 / 02', rarity: 'epic', glyph: 'P', color: '#ef8cff',
        desc: '最大生命 +14%，碰触伤害 +7。',
        trigger: 'always', mods: [{ id: 'maxHp', value: 14 }, { id: 'contact', value: 7 }]
      }),
      makeRelic({
        id: 'relic_permit', ownerId: 'char_li', name: '拆地证', handle: '专属 / 03', rarity: 'epic', glyph: 'D', color: '#ffb15e',
        desc: '技能伤害 +12%，减伤 +10 级。',
        trigger: 'always', mods: [{ id: 'power', value: 12 }, { id: 'dr', value: 6 }]
      }),
      makeRelic({
        id: 'relic_spool', ownerId: 'char_yuan', name: '线轴', handle: '专属 / 04', rarity: 'epic', glyph: 'L', color: '#ffd36e',
        desc: '攻速 +10%，每秒回复 2 生命。',
        trigger: 'always', mods: [{ id: 'atkSpeed', value: 10 }, { id: 'regen', value: 2 }]
      }),
      makeRelic({
        id: 'relic_springbud', ownerId: 'char_newleaf', name: '春天芽', handle: '专属 / 05', rarity: 'legendary', glyph: 'Y', color: '#9ee67f',
        desc: '御剑加速还会缩短所有技能 25% 的冷却。',
        trigger: 'always', mods: [{ id: 'cdr', value: 25 }]
      }),
      makeRelic({
        id: 'relic_loop', ownerId: 'char_dung', name: '回环之物', handle: '专属 / 06', rarity: 'legendary', glyph: '↺', color: '#b7ff4a',
        desc: '大招生效期间，将自己造成的持续伤害的 50% 转化为生命（向上取整）。',
        trigger: 'always', mods: [{ id: 'ultDotHeal', value: 50 }]
      }),
      makeRelic({
        id: 'relic_octopus', ownerId: 'char_ronin', name: '八爪鱼干', handle: '专属 / 07', rarity: 'legendary', glyph: '✺', color: '#c58bff',
        desc: '大招期间，以被锁定的敌人为轴，在另一侧制造一个与自己对称的虚影，干扰敌人的判断。',
        special: 'octoPhantom', trigger: 'always', mods: []
      }),
      makeRelic({
        id: 'relic_pocketpulse', ownerId: 'char_vector', name: '袖珍脉冲', handle: '专属 / 08', rarity: 'legendary', glyph: '⟡', color: '#5ff0d6',
        desc: '初始矢量维数 +1（开局即为 2 维）。',
        // v22: the +1 dimension is an ordinary 词条, not an engine special.
        special: 'pocketPulse', trigger: 'always', mods: [{ id: 'vectorDim', value: 1 }]
      }),
      // v16: 拳击手's exclusive relic. The damage reduction is half of the
      // missing-health ratio (at 1 HP it is 50%), applied as its own multiplier
      // so it does not compete with the armour-curve DR sources.
      makeRelic({
        id: 'relic_oldphoto', ownerId: 'char_boxer', name: '旧相片', handle: '专属 / 09', rarity: 'legendary', glyph: '▣', color: '#d8c39a', icon: 'photo',
        desc: '按已损生命 / 最大生命的比例获得一半的免伤（最多 50%）。',
        special: 'oldPhoto', trigger: 'always', mods: []
      }),
      // v9 general relics. They stay unsealed: the older general relics are
      // still tucked away, but these four are part of the test build.
      makeRelic({
        id: 'relic_birdfeather', name: '鸟毛', handle: '饰品 / 10', rarity: 'rare', glyph: '❧', color: '#9fe3ff',
        desc: '常驻移速 +20%。',
        trigger: 'always', mods: [{ id: 'moveSpeed', value: 20 }]
      }),
      makeRelic({
        id: 'relic_meteor', name: '奥义流星', handle: '饰品 / 11', rarity: 'epic', glyph: '✵', color: '#ffb35c',
        desc: '每次施放技能时，朝最近的敌人发射一颗 5 点伤害的小流星。',
        trigger: 'onCast', mods: [{ id: 'meteor', value: 5 }]
      }),
      makeRelic({
        id: 'relic_shieldsiphon', name: '坚固护盾', handle: '饰品 / 12', rarity: 'epic', glyph: '◈', color: '#7ee3f2',
        desc: '身上有护盾时，受到的所有伤害减少 30%。',
        trigger: 'always', mods: [{ id: 'shieldDr', value: 30 }]
      }),
      makeRelic({
        id: 'relic_coupon', name: '折扣券', handle: '饰品 / 13', rarity: 'rare', glyph: '%', color: '#f4d06f',
        desc: '施放技能后，这个技能的冷却立刻缩短 10%。',
        trigger: 'onCast', mods: [{ id: 'castCdr', value: 10 }]
      }),
      // v13 relics. Both stay unsealed and can be worn by anyone.
      makeRelic({
        id: 'relic_piston', name: '锈蚀活塞', handle: '饰品 / 14', rarity: 'epic', glyph: '⚙', color: '#c98a5a',
        desc: '攻速 +40%。每次发动普通攻击都会扣掉自身 5 点生命；这部分自伤无视无敌，但仍受减伤和护盾免伤影响。',
        trigger: 'always', mods: [{ id: 'atkSpeed', value: 40 }, { id: 'normalSelfDamage', value: 5 }]
      }),
      makeRelic({
        id: 'relic_bloodrune', name: '血符纹', handle: '饰品 / 15', rarity: 'rare', glyph: 'ᛉ', color: '#ff7a8a',
        desc: '每次施放技能后回复 4 点生命。瞬闪不算技能，不会触发。',
        trigger: 'onCast', mods: [{ id: 'castHeal', value: 4 }]
      }),
      // v14 relics. 便携式液氮 is a general relic; 袖珍脉冲 is the
      // Vector King's exclusive and lives with the other exclusives above.
      makeRelic({
        id: 'relic_liquidnitrogen', name: '便携式液氮', handle: '饰品 / 16', rarity: 'epic', glyph: '❄', color: '#8fe8ff',
        desc: '大招冷却缩短 30%。',
        trigger: 'always', mods: [{ id: 'ultCdr', value: 30 }]
      }),
      // v15 relic. It also exists for projects that never created their own
      // 放大镜; a stored project that already has a relic by that name keeps
      // its own version (see upgradeToV15).
      // v22: the sample 放大镜 now carries the running save's own version
      // (常驻 +15% 技能增幅) instead of the old hand-written dotAmp sample.
      makeRelic({
        id: 'relic_magnifier', name: '放大镜', handle: '饰品 / 17', rarity: 'rare', glyph: '⌕', color: '#9fe3ff', icon: 'magnifier',
        desc: '获得15%技能增幅',
        trigger: 'always', mods: [{ id: 'amp', value: 15 }]
      }),
      // v19 relics. 潮信歌 is 波澜's exclusive; the other two are general and
      // stay unsealed. Both new general relics are handled by the engine
      // through their `special` id, because each one cares about a pair of
      // events (hit / being hit) rather than a single trigger slot.
      makeRelic({
        id: 'relic_tidesong', ownerId: 'char_bolan', name: '潮信歌', handle: '专属 / 10', rarity: 'legendary', glyph: '≋', color: '#bff0ff', icon: 'tide',
        desc: '使用二技能「水瀑流朦」时，额外获得 20 点护盾。',
        special: 'tideSong', trigger: 'always', mods: []
      }),
      makeRelic({
        id: 'relic_rottenfruit', name: '腐烂水果', handle: '饰品 / 18', rarity: 'rare', glyph: '◕', color: '#9acd32', icon: 'fruit',
        desc: '命中敌方或被敌方命中时，降低敌方 10% 攻速和 20% 移速，持续 3 秒。',
        special: 'rottenFruit', trigger: 'onHit', mods: []
      }),
      makeRelic({
        id: 'relic_cactus', name: '仙人球', handle: '饰品 / 19', rarity: 'common', glyph: '✳', color: '#7fc98b', icon: 'cactus',
        desc: '被敌方命中时，对敌方造成 1 点反伤。',
        special: 'cactus', trigger: 'onHurt', mods: []
      }),
      // v20: 杏子曲奇. A general relic: every point of health actually
      // recovered is multiplied by 1.4, whether it comes from a heal skill,
      // lifesteal, regen, terrain moss or the boxer's ultimate.
      makeRelic({
        id: 'relic_cookie', name: '杏子曲奇', handle: '饰品 / 20', rarity: 'rare', glyph: '杏', color: '#f5b971', icon: 'cookie',
        desc: '生命回复效率 +40%：原本回复 10 点，会变成 14 点。',
        trigger: 'always', mods: [{ id: 'healBoost', value: 40 }]
      }),
      // v21: 福音's exclusive relic. The well radius multiplier is read by
      // the engine when the 圣井 is created.
      makeRelic({
        id: 'relic_darkcross', ownerId: 'char_gospel', name: '黯淡十字', handle: '专属 / 11', rarity: 'legendary', glyph: '✝', color: '#ffd36e', icon: 'cross',
        desc: '圣井半径大幅增大（+70%），光柱覆盖更宽。',
        special: 'darkCross', trigger: 'always', mods: []
      })
    ];
  }

  function migrateProject(p) {
    const characterInfo = {
      char_lan: {
        names: ['岚', '飞快'], titles: ['快刀客', '斩风的人', '破风者', '顺风之刃', '极快之刃'], handles: ['岚 / 01', '快 / 01'],
        descs: ['比自己的念头还快。她总是在出刀之后才想明白为什么出刀，通常想不明白。', '她经过的地方，风会停半拍。没人知道她为什么一直走。', '她经过的地方，风会停半拍。后来风学会了绕开她走。'],
        desc: '她跑得很快，出刀也快。风还没反应过来，人已经过去了。'
      },
      char_shi: {
        names: ['蚀', '碰碰'], titles: ['无骨怪', '无骨租客', '无骨之触', '无骨碰碰'], handles: ['蚀 / 02', '弹 / 02'],
        descs: ['没有普通攻击，用身体撞人。撞完还会问你怎么打它。', '一个没有骨架的东西，靠模仿活物学会了站立，站得还有点不稳。', '一个没有骨架的东西，靠模仿活物学会了站立。它会开门，但还是不会敲门。'],
        desc: '它没有骨头，靠碰人造成伤害。被打中时会散开，再慢慢聚回来。'
      },
      char_li: {
        names: ['砾', '大块头'], titles: ['背石头的巨人', '山上那扇门', '背山者', '会走路的山崩', '拆地壮汉'], handles: ['砾 / 03', '巨 / 03'],
        descs: ['两步下去地板就没了；他主要靠体重和拆东西过活。', '他背了很久的山，后来忘了山该放哪儿。', '他背了很久的山。有人在顶上敲门，他没敢回头。'],
        desc: '他背着很多石头，走得慢，但打人很重，还能拆掉地板。'
      },
      char_yuan: {
        names: ['鸢', '收线'], titles: ['放线人', '另一头还没回来', '拉线人', '线上的雨', '边跑边放风筝的医生'], handles: ['鸢 / 04', '医 / 04'],
        descs: ['她一边放线一边扎自己。整个计划就是让你打不到她。', '线的另一头等着什么，她从没说过。也没人敢问。', '另一头是什么，她从没说过。每天收线时，线都会短一点。'],
        desc: '她用线拖住敌人，再往后退。线断了就换一根。'
      },
      char_newleaf: {
        names: ['新叶忍者'], titles: ['山里的飞刀手', '山不知道他的名字', '山里最后一片叶子', '在山里练了多年还是没钱'], handles: ['叶 / 05'],
        descs: ['在山里练了多年，飞刀和御术都很熟。买不起好剑，每把飞刀都是自己削的。', '他在山里练了很多年。刀是自己磨的，名字已经忘了。', '他在山里练了很多年。刀是自己磨的，名字已经忘了。山还记得他，但山不说话。'],
        desc: '他用飞刀和御术战斗。刀是自己磨的，手艺比名字可靠。'
      }
    };
    p.characters.forEach((c) => {
      const m = characterInfo[c.id];
      if (!m) return;
      if (m.names.includes(c.name)) c.name = m.names[0];
      if (m.titles.includes(c.title)) c.title = m.titles[0];
      if (m.handles.includes(c.handle)) c.handle = m.handles[0];
      if (m.descs.includes(c.desc)) c.desc = m.desc;
    });
    const skillNames = {
      char_lan: { normal: ['快斩', '一瞬', '斩风', '随手一刀'], passive: ['连击冷却', '风隙', '打完就跑'], skill1: ['突进斩', '破风', '闪现', '冲锋斩'], skill2: ['风刃', '回风', '逆风刃', '丢一把风刃'], ultimate: ['千刃斩', '千刀过', '千刃一心', '旋斩'] },
      char_shi: { normal: ['无', '从不攻击'], passive: ['碰触腐蚀', '骨蚀', '腐蚀之触', '碰碰'], skill1: ['碰触', '溃烂', '溃烂之触', '碰一下'], skill2: ['脱壳', '蜕皮', '散架', '散开再回血'], ultimate: ['黑水', '黑潮', '黑潮走廊', '黑水拖拽'] },
      char_li: { normal: ['重拳', '落石', '碎岩', '一拳'], passive: ['石皮', '山体', '铁身', '厚皮'], skill1: ['裂地', '掀地板'], skill2: ['石墙', '壁垒', '石垒', '石头守卫'], ultimate: ['山崩', '天塌', '天地裂'] },
      char_yuan: { normal: ['牵线', '拉线', '风线', '拨弦'], passive: ['后撤', '松线', '顺风', '打完就退'], skill1: ['缠线', '风缚', '风缚绳', '捆住'], skill2: ['后跳', '燕回', '往回跑'], ultimate: ['羽毛雨', '万羽归', '下羽毛雨'] },
      char_newleaf: { normal: ['飞刀', '一片叶', '扔飞刀'], passive: ['御剑加速', '御风', '御剑飞行'], skill1: ['五把飞刀', '五叶落', '五把大刀'], skill2: ['环绕飞刀', '叶影环绕', '三十把飞刀转圈'], ultimate: ['一百五十把飞刀', '万叶归'] }
    };
    p.characters.forEach((c) => {
      const m = skillNames[c.id];
      if (!m) return;
      const pick = (value, list) => list.includes(value) ? list[0] : value;
      if (m.normal) c.normal.name = pick(c.normal.name, m.normal);
      if (m.passive) c.passive.name = pick(c.passive.name, m.passive);
      Object.keys(c.skills).forEach((k) => { if (m[k]) c.skills[k].name = pick(c.skills[k].name, m[k]); });
      if (c.id === 'char_newleaf') c.skills.skill1.stackHits = true;
    });
    const arenaNames = {
      arena_neon: ['断顶楼', '断脊峰', '霓虹裂隙', '楼顶乱斗'],
      arena_grove: ['黄昏庭院', '暮色庭院', '雾光庭院', '阳光院子'],
      arena_foundry: ['废弃工厂', '冷炉', '熔炉工厂', '非常热的厂子']
    };
    p.arenas.forEach((a) => {
      const list = arenaNames[a.id];
      if (list && list.includes(a.name)) a.name = list[0];
    });
    const materialNames = {
      plate: ['旧石板', '霓虹地板', '普通地板'], glass: ['玻璃板', '碎光板', '折射板', '能站上去的玻璃'], ice: ['冰面', '霜面', '霜晶', '特别滑的冰'],
      spring: ['弹簧', '回弹弹簧', '跳跃弹簧'], spike: ['钉刺', '刺床', '倒刺', '扎脚钉'], moss: ['回血苔', '发光苔', '回血草'],
      goo: ['黏胶', '黏胶冻', '黏鞋胶'], conveyor: ['传送带', '运输轨'], temp: ['临时石台', '临时水晶台', '临时垫脚石']
    };
    p.materials.forEach((m) => {
      const list = materialNames[m.id];
      if (list && list.includes(m.name)) m.name = list[0];
    });
    const relicNames = {
      relic_feather: ['红羽毛', '赤羽', '赤羽胸针'], relic_iron: ['重铁片', '沉铁', '沉铁护符'], relic_prism: ['反光片', '折射棱镜', '镜片'],
      relic_cocoon: ['虫茧', '空梦茧', '空茧', '睡虫茧'], relic_hourglass: ['逆流沙漏', '倒着走的沙漏'], relic_bell: ['铃铛', '总览铃', '会响的铃'],
      relic_coil: ['磁石', '磁线圈', '吸铁石'], relic_claw: ['裂地拳套', '裂地指虎', '裂地钉', '砸地拳套'], relic_wick: ['长明灯芯', '不灭的灯芯'],
      relic_fastshoe: ['疾行鞋', '不停的鞋', '跑到鞋掉'], relic_bumpad: ['软垫', '无骨软垫', '特制软垫'],
      relic_permit: ['拆地证', '破土许可证', '拆迁执照'], relic_spool: ['线轴', '断线轴', '风筝线轴'], relic_springbud: ['春天芽']
    };
    p.relics.forEach((r) => {
      const list = relicNames[r.id];
      if (list && list.includes(r.name)) r.name = list[0];
    });
    const relicDescs = {
      relic_feather: ['攻速 +12%，移速 +4%。', ['一片不肯落地的羽毛。它记得风往哪边吹。', '它是从一只不肯落地的鸟身上掉下来的。鸟一直没发现。', '一根来路不明的红羽毛。握着它确实会快一点。']],
      relic_iron: ['开局获得 35 点护盾和 8 级减伤。', ['从一把断剑上掉下来的配重。它还记得自己挡过什么。', '一把断剑留下的配重。剑已经忘了自己断在哪。', '一块很重的铁。没人知道它为什么能挡伤害，但它就是能。']],
      relic_prism: ['冷却缩减 10%，射程 +10%，技能伤害 +8%。', ['它把光折成另一条路。盯着看久了，会忘了哪边是出口。', '它把光折成另一条路。路的尽头是一堵墙。', '一块反光的玻璃。看得人头晕，但技能确实回得更快。']],
      relic_cocoon: ['吸血 +12%，最大生命 +12%。', ['里面的东西已经不做梦了。它会替你分担一部分疼痛。', '里面的虫睡了很久，梦见自己醒着。', '里面的虫一直睡着。它帮不上忙，但会替你挨一点打。']],
      relic_hourglass: ['每 9 秒刷新勾选的技能，并获得 0.35 秒无敌。', ['沙子从下面往上漏。它记得时间本来该往哪边走。', '沙子往上漏。它对此没有意见。', '沙子从下面往上漏。每过九秒，你的技能就像从没进过冷却。']],
      relic_bell: ['击杀时回复 26 生命，并获得 20% 攻速，持续 3 秒。', ['铃响之前，没人听见过它。', '摇铃的人听不见。听见的人已经不在了。', '击杀一个人，它响一下。然后你会回一点血。没什么道理，但有用。']],
      relic_coil: ['命中时把敌人拉向自己，并降低其移速。', ['铁记得谁握过它。这块也记得。', '每块铁都想回到它身边，那把断剑除外。', '磁场不稳的磁石。被你打中的人会往你这边靠。']],
      relic_claw: ['命中时破坏地形，并获得 8% 技能伤害。', ['戴过它的人，手最后都不完整。', '戴过它的人都少了一根手指。他们觉得值。', '一副旧指虎。打人好使，拆地板更好使。']],
      relic_wick: ['每 10 秒获得 28 点护盾，回复 8 生命。', ['它烧了很久。灯油早就不算油了。', '它烧了很久，火光里有时有人影。灯芯说不是它点的。', '它不用油也能烧。隔一阵就在你身上补一层护盾，像随手照顾一下。']],
      relic_fastshoe: ['移速 +14%，攻速 +10%。', ['岚穿过的旧鞋。鞋底磨穿了，脚步却从没慢下来。', '岚穿过的旧鞋。鞋底磨穿了，脚还停在原地。', '岚的专属跑鞋。跑得够快鞋真的会掉，但速度是真的。']],
      relic_bumpad: ['最大生命 +14%，碰触伤害 +7。', ['蚀随身带的软垫。它没有骨头，所以懂怎么挨打。', '蚀随身带的软垫。它没有骨头，所以懂怎么被压扁。', '碰碰的专属软垫。被打时看起来更惨，碰人时却更疼。']],
      relic_permit: ['技能伤害 +12%，减伤 +10 级。', ['砾背上的石碑。它证明这座山曾经属于他。', '砾背上的石碑。它证明这座山曾经属于他。山不同意。', '大块头的专属许可证。拿着它拆地板，没人会多说什么。']],
      relic_spool: ['攻速 +10%，每秒回复 2 生命。', ['鸢的线轴。线断了，她还是每天仔细收好。', '鸢的线轴。线断了，她还是每天收回来。', '给放线人做的线轴。线更长，主人更烦，回血也快一点。']],
      relic_springbud: ['攻速 +18%，普攻吸血 25%。', ['从石缝里长出来的芽。它还活着。', '从石缝里长出来的芽。石缝说不是它干的。', '新叶忍者的专属芽。飞刀更快，打中还能吸回生命。']]
    };
    p.relics.forEach((r) => {
      const item = relicDescs[r.id];
      if (item && item[1].includes(r.desc)) r.desc = item[0];
    });
    if (p.name === '断层总览') p.name = '无聊的格斗';
    if (['闲着也是闲着，打一场吧。', '一个还没有名字的场地故事。', '灯灭了以后，路还是没有尽头。', '灯都灭了，裁判还在念规则。'].includes(p.tagline)) {
      p.tagline = '画场地、做角色、配饰品，然后开打。';
    }
    if (['一个很直白的横版格斗游戏：画点地面，做个角色，扔几把飞刀，然后开打。', '断墙下面，旧场地还在呼吸。来的人没有名字，走的人没有声音。', '场地早就空了。看台上还坐着几个人，他们没有影子。'].includes(p.description)) {
      p.description = '一个在浏览器里制作的横版格斗游戏。';
    }
    if (p.author === '刚做完工作室' || p.author === '新工坊') p.author = '无光工作室';
    if (!p.characters.some((c) => c.id === 'char_newleaf')) {
      const leaf = sampleCharacters().find((c) => c.id === 'char_newleaf');
      if (leaf) p.characters.push(leaf);
    }
    const exclusives = sampleRelics().filter((r) => r.ownerId && p.characters.some((c) => c.id === r.ownerId));
    exclusives.forEach((r) => {
      const existing = p.relics.find((x) => x.id === r.id);
      if (!existing) p.relics.push(r);
      else if (relicNames[r.id] && relicNames[r.id].includes(existing.name)) existing.name = relicNames[r.id][0];
    });
  }

  // v7 upgrade: three plain starter stages and the retuned Newleaf Ninja.
  // Both run once per stored project (the project version is bumped by
  // normalizeProject), so later edits to these arenas or to the ninja survive.
  function addV7StarterArenas(p) {
    if (!Array.isArray(p.arenas) || !p.arenas.length) return;
    [buildPlainArena(), buildStepsArena(), buildPadsArena()].forEach((arena) => {
      if (!p.arenas.some((a) => a.id === arena.id)) p.arenas.push(arena);
    });
  }

  function retuneNewleaf(p) {
    const leaf = p.characters.find((c) => c.id === 'char_newleaf');
    if (!leaf || !leaf.skills) return;
    const s1 = leaf.skills.skill1;
    const s2 = leaf.skills.skill2;
    const ult = leaf.skills.ultimate;
    if (s1) { s1.damage = 6; s1.cooldown = 3; }
    if (s2) { s2.damage = 3; s2.cooldown = 7; s2.effectDuration = 1.3; }
    if (ult) ult.damage = Math.max(0, Math.round((Number(ult.damage) || 0) - 1));
  }

  // v8 upgrade: bigger health pools, longer blinks, sealed general relics,
  // the reworked 春天芽 and 品粪师's new exclusive relic.
  function upgradeToV8(p) {
    p.characters.forEach((c) => {
      const tuning = CHARACTER_TUNING[c.id];
      if (!tuning) return;
      c.hp = tuning.hp;
      c.dash = Object.assign({}, c.dash || {});
      c.dash.distance = tuning.dashDistance;
    });
    // Temporarily seal every relic that is not tied to one character.
    p.relics.forEach((r) => { if (!r.ownerId) r.sealed = true; });
    const bud = p.relics.find((r) => r.id === 'relic_springbud');
    if (bud) {
      bud.trigger = 'always';
      bud.mods = normalizeTraitMods([{ id: 'cdr', value: 15 }]);
      bud.desc = '御剑加速还会缩短所有技能 15% 的冷却。';
    }
    if (p.characters.some((c) => c.id === 'char_dung') && !p.relics.some((r) => r.id === 'relic_loop')) {
      const loop = sampleRelics().find((r) => r.id === 'relic_loop');
      if (loop) p.relics.push(loop);
    }
  }

  // v9 upgrade: four new general relics plus the projectile-clash fields.
  // The new relic objects are copied from the sample so a stored project that
  // predates them still gets them, without touching relics the user edited.
  const V9_RELICS = ['relic_birdfeather', 'relic_meteor', 'relic_shieldsiphon', 'relic_coupon'];
  function upgradeToV9(p) {
    const sample = sampleRelics();
    V9_RELICS.forEach((id) => {
      if (p.relics.some((r) => r.id === id)) return;
      const relic = sample.find((r) => r.id === id);
      if (relic) p.relics.push(clone(relic));
    });
  }

  // v10 upgrade: the Doomsday Ronin and his exclusive relic. This is purely
  // additive: every stored character keeps its current skill values and
  // projectile settings, which is why v10 never rewrites an existing kit.
  function upgradeToV10(p) {
    if (!p.characters.some((c) => c.id === 'char_ronin')) {
      const ronin = sampleCharacters().find((c) => c.id === 'char_ronin');
      if (ronin) p.characters.push(clone(ronin));
    }
    if (p.characters.some((c) => c.id === 'char_ronin') && !p.relics.some((r) => r.id === 'relic_octopus')) {
      const relic = sampleRelics().find((r) => r.id === 'relic_octopus');
      if (relic) p.relics.push(clone(relic));
    }
  }

  // v11 upgrade: the Ronin's blink-slashes reach twice as far. A v10 save
  // already carries him with the old 170 px standoff, so it is doubled in
  // place; an older save gets him fresh from the sample (already at 340) and
  // is skipped, which is why the guard is `>= 10`.
  function upgradeToV11(p) {
    const ronin = p.characters.find((c) => c.id === 'char_ronin');
    const ult = ronin && ronin.skills && ronin.skills.ultimate;
    if (!ult) return;
    const standoff = Number(ult.ultStandoff);
    ult.ultStandoff = Math.round(Math.min(700, Math.max(90, standoff > 0 ? standoff : 170) * 2));
  }

  // v12 upgrade: 七十五次送葬 runs for 7 s instead of 15 s. Only a save that
  // still carries the old default is rewritten; a duration the player chose
  // themselves is left alone. The hit count, standoff and cooldown are not
  // touched — the 75 slashes are simply spread across the shorter window.
  const RONIN_ULT_OLD_DURATION = 15;
  function upgradeToV12(p) {
    const ronin = p.characters.find((c) => c.id === 'char_ronin');
    const ult = ronin && ronin.skills && ronin.skills.ultimate;
    if (!ult) return;
    if (Number(ult.ultDuration) === RONIN_ULT_OLD_DURATION) ult.ultDuration = 7;
  }

  // v13 upgrade: bigger health pools for the default roster, the Newleaf
  // Ninja's top-down knife rain, and two new general relics. Only a stored
  // character that still carries its pre-v13 default health is raised, so a
  // player's own health tuning always survives the migration.
  const V13_RELICS = ['relic_piston', 'relic_bloodrune'];
  function upgradeToV13(p) {
    p.characters.forEach((c) => {
      const tuning = CHARACTER_TUNING[c.id];
      const oldHp = CHARACTER_HP_V8[c.id];
      if (!tuning || oldHp == null) return;
      if (Math.round(Number(c.hp) || 0) === oldHp) c.hp = tuning.hp;
    });
    const leaf = p.characters.find((c) => c.id === 'char_newleaf');
    const leafUlt = leaf && leaf.skills && leaf.skills.ultimate;
    if (leafUlt && leafUlt.shape === 'barrage') leafUlt.barrageFrom = 'top';
    const sample = sampleRelics();
    V13_RELICS.forEach((id) => {
      if (p.relics.some((r) => r.id === id)) return;
      const relic = sample.find((r) => r.id === id);
      if (relic) p.relics.push(clone(relic));
    });
  }

  // v14 upgrade: the Vector King, his exclusive relic and 便携式液氮. Like
  // v10 this is purely additive: an existing roster and every edited value
  // are left exactly as they are, and the new character only joins a stored
  // project that does not have him yet.
  const V14_RELICS = ['relic_pocketpulse', 'relic_liquidnitrogen'];
  function upgradeToV14(p) {
    if (!p.characters.some((c) => c.id === 'char_vector')) {
      const vector = sampleCharacters().find((c) => c.id === 'char_vector');
      if (vector) p.characters.push(clone(vector));
    }
    const sample = sampleRelics();
    V14_RELICS.forEach((id) => {
      if (p.relics.some((r) => r.id === id)) return;
      const relic = sample.find((r) => r.id === id);
      if (relic) p.relics.push(clone(relic));
    });
  }

  // v15 upgrade: seal the four original fighters, install the default
  // awakening kits, and make sure 放大镜 exists. Sealing is a default, not a
  // deletion: the characters keep every edited value and can be unsealed in
  // the character editor. An existing relic named 放大镜 is never duplicated —
  // it simply gains the magnifier icon through relicIconOf().
  function upgradeToV15(p) {
    const sample = sampleCharacters();
    p.characters.forEach((c) => {
      if (SEALED_CHARACTER_IDS.includes(c.id)) c.sealed = true;
      const preset = sample.find((s) => s.id === c.id);
      if (preset) c.awaken = clone(preset.awaken);
    });
    const hasMagnifier = p.relics.some((r) => r.id === 'relic_magnifier' || (r.name || '').trim() === '放大镜');
    if (!hasMagnifier) {
      const relic = sampleRelics().find((r) => r.id === 'relic_magnifier');
      if (relic) p.relics.push(clone(relic));
    }
  }

  // v16 upgrade: the Boxer and 旧相片, plus the awakened identities of the
  // open roster. This is purely additive — every stored HP, skill, awakening
  // number, relic and loadout is left exactly as it is. An existing awakened
  // name / title / description is never overwritten.
  function upgradeToV16(p) {
    p.characters.forEach((c) => {
      const identity = AWAKEN_IDENTITY[c.id];
      if (!identity) return;
      if (!c.awakenName) c.awakenName = identity.name;
      if (!c.awakenTitle) c.awakenTitle = identity.title;
      if (!c.awakenDesc) c.awakenDesc = identity.desc;
    });
    if (!p.characters.some((c) => c.id === 'char_boxer')) {
      const boxer = sampleCharacters().find((c) => c.id === 'char_boxer');
      if (boxer) p.characters.push(clone(boxer));
    }
    if (p.characters.some((c) => c.id === 'char_boxer') && !p.relics.some((r) => r.id === 'relic_oldphoto')) {
      const relic = sampleRelics().find((r) => r.id === 'relic_oldphoto');
      if (relic) p.relics.push(clone(relic));
    }
  }

  // v17 upgrade: the Boxer's normal attack changed from an instant melee
  // punch into the fist-shaped 拳影 projectile. Only the untouched old default
  // is rewritten; a player who already edited his normal attack keeps it.
  function upgradeToV17(p) {
    const boxer = p.characters.find((c) => c.id === 'char_boxer');
    if (!boxer || !boxer.normal) return;
    const n = boxer.normal;
    const oldDefault = n.name === '连打' && n.style === 'melee'
      && Math.round(Number(n.damage) || 0) === 6
      && Math.round(Number(n.attackSpeed) || 0) === 6
      && Math.round(Number(n.range) || 0) === 52;
    if (!oldDefault) return;
    const preset = sampleCharacters().find((c) => c.id === 'char_boxer');
    if (preset) boxer.normal = clone(preset.normal);
  }

  // v19 upgrade: 波澜, her exclusive relic 潮信歌, the two general relics
  // 腐烂水果 / 仙人球, and the 大混战 mode. This is purely additive: every
  // stored HP, skill, awakening number, relic and loadout is left exactly as
  // it was, and nothing is rewritten in place. A relic that already exists
  // under the same id or the same name is never duplicated.
  const V19_RELICS = ['relic_tidesong', 'relic_rottenfruit', 'relic_cactus'];
  function upgradeToV19(p) {
    if (!p.characters.some((c) => c.id === BOLAN.id)) {
      const bolan = sampleCharacters().find((c) => c.id === BOLAN.id);
      if (bolan) p.characters.push(clone(bolan));
    }
    const sample = sampleRelics();
    V19_RELICS.forEach((id) => {
      const preset = sample.find((r) => r.id === id);
      if (!preset) return;
      const exists = p.relics.some((r) => r.id === id || String(r.name || '').trim() === preset.name);
      if (!exists) p.relics.push(clone(preset));
    });
  }

  // v20: build the first six-seat board from a v19 lobby. This is a one-way
  // conversion for the old fixed modes; the original fields are kept so an
  // imported older project can still be read by the legacy helpers.
  function slotsFromLegacyLobby(p) {
    const l = p.lobby || {};
    const slots = [];
    for (let i = 0; i < CUSTOM_SLOT_COUNT; i++) slots.push(emptyLobbySlot());
    const mode = l.mode || 'duel';
    const globalAwaken = resolveAwaken(l.awakenMode || 'auto', mode === 'melee' ? 'melee' : mode);
    const hasAw = (id) => {
      const c = p.characters.find((x) => x.id === id);
      return !!(c && characterHasAwaken(c));
    };
    const put = (index, charId, human, team, relicIds, awaken) => {
      if (!charId || index >= CUSTOM_SLOT_COUNT) return;
      slots[index] = {
        charId,
        awaken: !!awaken && hasAw(charId),
        ai: !human,
        team,
        relicIds: Array.isArray(relicIds) ? relicIds.slice(0, 3) : []
      };
    };
    if (mode === 'melee') {
      const count = Math.max(2, Math.min(5, Math.round(Number(l.meleeCount) || 3)));
      const ids = (Array.isArray(l.meleeCharIds) ? l.meleeCharIds : []).slice(0, count);
      ids.forEach((id, i) => put(i, id, i === 0, 0, i === 0 ? l.p1Relics : [], globalAwaken));
    } else if (mode === 'survival') {
      put(0, l.p1CharId, true, 1, l.p1Relics, globalAwaken);
      const enemies = (l.enemyCharIds || []).slice(0, Math.max(2, Math.min(3, Number(l.enemyCount) || 2)));
      enemies.forEach((id, i) => put(i + 1, id, false, 2, [], false));
    } else if (mode === 'training') {
      put(0, l.p1CharId, true, 1, l.p1Relics, false);
    } else {
      // duel / local / ai
      const p1Human = mode !== 'ai';
      const p2Human = mode === 'local';
      // In duel / local / AI-vs-AI the old global 觉醒 switch applied to both
      // seats, whether they were human or AI.
      put(0, l.p1CharId, p1Human, 1, l.p1Relics, globalAwaken);
      put(1, l.p2CharId, p2Human, 2, l.p2Relics, globalAwaken);
    }
    return slots;
  }

  // v20: keep the six-seat board healthy after a load. Empty seats are
  // allowed; at most two seats can be human (the first two get P1 / P2
  // controls), and a seat pointing at a sealed / missing character is cleared.
  function normalizeLobbySlots(p) {
    const l = p.lobby;
    if (!l) return;
    const open = p.characters.filter((c) => !c.sealed);
    const roster = open.length ? open : p.characters;
    if (!Array.isArray(l.slots)) l.slots = slotsFromLegacyLobby(p);
    const src = Array.isArray(l.slots) ? l.slots.slice(0, CUSTOM_SLOT_COUNT) : [];
    while (src.length < CUSTOM_SLOT_COUNT) src.push(emptyLobbySlot());
    let humans = 0;
    l.slots = src.map((raw) => {
      const s = Object.assign(emptyLobbySlot(), raw && typeof raw === 'object' ? raw : {});
      const char = roster.find((c) => c.id === s.charId);
      s.charId = char ? char.id : '';
      s.awaken = s.awaken === true && !!(char && characterHasAwaken(char));
      s.ai = s.ai !== false;
      s.team = [0, 1, 2, 3].includes(Number(s.team)) ? Number(s.team) : 0;
      s.relicIds = (Array.isArray(s.relicIds) ? s.relicIds : []).filter((id) => {
        const r = p.relics.find((x) => x.id === id);
        return r && !r.sealed && (!r.ownerId || r.ownerId === s.charId);
      }).slice(0, 3);
      if (s.charId && !s.ai) {
        humans += 1;
        if (humans > 2) s.ai = true;
      }
      return s;
    });
    // The legacy p1 / p2 fields mirror the first two human seats (or the first
    // two filled seats for an all-AI spectator board). 围猎 / 木桩 keep their
    // own legacy fields untouched.
    if (l.mode === 'custom') {
      const picked = l.slots.filter((s) => s.charId);
      const humanPicked = picked.filter((s) => !s.ai);
      const first = humanPicked[0] || picked[0] || null;
      const second = humanPicked[1] || picked[1] || null;
      if (first) {
        l.p1CharId = first.charId;
        l.p1Relics = first.relicIds.slice();
      }
      if (second) {
        l.p2CharId = second.charId;
        l.p2Relics = second.relicIds.slice();
      }
    }
  }

  // v20 upgrade. Adds 杏子曲奇, converts the fixed modes to the six-seat board,
  // rewrites only the untouched old defaults of the three reworked fighters,
  // and leaves every other stored HP / skill / relic / loadout value as it is.
  const V20_RELICS = ['relic_cookie'];
  function upgradeToV20(p) {
    if (!p.lobby || typeof p.lobby !== 'object') p.lobby = {};
    const sample = sampleRelics();
    V20_RELICS.forEach((id) => {
      const preset = sample.find((r) => r.id === id);
      if (!preset) return;
      const exists = p.relics.some((r) => r.id === id || String(r.name || '').trim() === preset.name);
      if (!exists) p.relics.push(clone(preset));
    });
    if (!Array.isArray(p.lobby.slots) || !p.lobby.slots.some((s) => s && s.charId)) {
      const derived = slotsFromLegacyLobby(p);
      if (derived.some((s) => s.charId)) p.lobby.slots = derived;
    }
    // Duel / local / AI-vs-AI / free-for-all all become the same slot board.
    // 围猎 and 木桩 keep their special rules and their own UI.
    if (['duel', 'local', 'ai', 'melee'].includes(p.lobby.mode)) p.lobby.mode = 'custom';
    // 波澜: the 40 s ultimate with 50 + 3 × spent damage becomes a 20 s
    // ultimate with 25 + 2 × spent per tick. Only the old default is rewritten.
    const bolan = p.characters.find((c) => c.id === BOLAN.id);
    const ult = bolan && bolan.skills && bolan.skills.ultimate;
    if (ult) {
      const cd = Number(ult.cooldown) || 0;
      const dmg = Number(ult.damage) || 0;
      const per = Number(ult.ultDamagePerEnergy);
      if (Math.round(cd) === 40) ult.cooldown = BOLAN.ultCooldown;
      if (Math.round(dmg) === 50) ult.damage = BOLAN.ultDamageBase;
      if (per === 3) ult.ultDamagePerEnergy = BOLAN.ultDamagePerEnergy;
      if (Number(ult.ultSizeBase) === 70) ult.ultSizeBase = BOLAN.ultSizeBase;
      if (Number(ult.ultSizePerEnergy) === 5) ult.ultSizePerEnergy = BOLAN.ultSizePerEnergy;
      if (Number(ult.projectileSize) === 70) ult.projectileSize = BOLAN.ultSizeBase;
    }
    // 矢量之王: the awakened ultimate now adds +2 dimensions (engine rule), and
    // 矢量脉冲 is wider. Only the old 54 px default is rewritten.
    const vector = p.characters.find((c) => c.id === 'char_vector');
    const pulse = vector && vector.skills && vector.skills.skill1;
    if (pulse && Math.round(Number(pulse.projectileSize) || 0) === 54) pulse.projectileSize = 76;
    // 品粪师: the laser now pierces and ticks, and is visibly thicker. The old
    // sample was 15 px; the running save had already grown it to 40 px.
    const dung = p.characters.find((c) => c.id === 'char_dung');
    const laser = dung && dung.skills && dung.skills.skill2;
    if (laser) {
      const size = Math.round(Number(laser.projectileSize) || 0);
      if (size === 15 || size === 40) laser.projectileSize = 56;
      // The v19 save predates the piercing-laser fields; the engine also
      // recognises the laser by shape, but storing the flags keeps the saved
      // character consistent with the new default.
      if (laser.projectileShape === 'laser') {
        laser.projectilePierce = true;
        laser.projectileTick = Math.max(.1, Number(laser.projectileTick) || .22);
        laser.pierceMinions = true;
      }
    }
    // Keep the stored description in step with the running save's 50 % 余臭.
    if (dung && dung.passive && Number(dung.passive.mods && dung.passive.mods[0] && dung.passive.mods[0].value) >= 50
      && /30%/.test(String(dung.passive.desc || ''))) {
      dung.passive.desc = String(dung.passive.desc).replace('30%', '50%');
    }
    // The old passive description predates the full-pool automatic refresh.
    if (bolan && bolan.passive && !/自动刷新/.test(String(bolan.passive.desc || ''))) {
      bolan.passive.desc = '拥有「能量值」，显示在冷却条下方。未觉醒上限 25 点，觉醒（镜海）上限 50 点；普攻命中 +1 能量。能量值会增幅技能并触发额外效果；能量值填满时自动刷新大招。';
    }
  }

  // v21 upgrade. Adds 福音 / 黯淡十字, folds the running save's 春天芽 25 %
  // and 新叶忍者 stagger into the defaults, and re-runs the v20 repair pass so
  // a project already stamped v20 (like the running save) also receives the
  // cookie and the three reworked-default fixes.
  const V21_RELICS = ['relic_darkcross'];
  function upgradeToV21(p) {
    // Repair a v20 save that was written before the v20 fix pass completed.
    upgradeToV20(p);
    const sampleChars = sampleCharacters();
    if (!p.characters.some((c) => c.id === GOSPEL.id)) {
      const gospel = sampleChars.find((c) => c.id === GOSPEL.id);
      if (gospel) p.characters.push(clone(gospel));
    }
    const relicSamples = sampleRelics();
    V21_RELICS.forEach((id) => {
      const preset = relicSamples.find((r) => r.id === id);
      if (!preset) return;
      const exists = p.relics.some((r) => r.id === id || String(r.name || '').trim() === preset.name);
      if (!exists) p.relics.push(clone(preset));
    });
    // 春天芽: the running save runs 25 % cooldown reduction, not the old 15 %.
    const bud = p.relics.find((r) => r.id === 'relic_springbud');
    if (bud && Number(bud.mods && bud.mods[0] && bud.mods[0].value) === 15) {
      bud.mods[0].value = 25;
      bud.desc = '御剑加速还会缩短所有技能 25% 的冷却。';
    }
    // 新叶忍者's fan gained a short stagger in the running save. Only the
    // untouched amp + lifesteal fan is upgraded; a custom move keeps its own
    // traits.
    const leaf = p.characters.find((c) => c.id === 'char_newleaf');
    const leafFan = leaf && leaf.skills && leaf.skills.skill1;
    if (leafFan && Array.isArray(leafFan.mods)) {
      const ids = leafFan.mods.map((m) => m.id);
      if (ids.includes('amp') && ids.includes('lifesteal') && !ids.includes('stun')) {
        leafFan.mods.push({ id: 'stun', value: .5, duration: 0 });
      }
    }
  }

  // v22 upgrade. Two kinds of change, both additive:
  //  1. the 矢量维数 / 普攻弹道 hooks become real 词条, so an older Vector King
  //     receives the same starting / ultimate dimensions as traits;
  //  2. the running save's small default tweaks are filled in only where the
  //     old default is still untouched (Gospel's 圣井 6 s -> 3 s, the awakened
  //     1 s, and the old 护盾吸取 name).
  function ensureTraitEntry(owner, id, value) {
    if (!owner) return false;
    if (!Array.isArray(owner.mods)) owner.mods = [];
    if (owner.mods.some((m) => m && m.id === id)) return false;
    const mod = normalizeTraitMod({ id, value });
    if (!mod) return false;
    owner.mods.push(mod);
    return true;
  }
  function upgradeToV22(p) {
    upgradeToV21(p);
    const vector = p.characters.find((c) => c.id === 'char_vector');
    if (vector) {
      ensureTraitEntry(vector.passive, 'vectorDim', 1);
      if (vector.skills && vector.skills.ultimate) ensureTraitEntry(vector.skills.ultimate, 'vectorDim', 1);
      if (vector.awaken && vector.awaken.ultimate) ensureTraitEntry(vector.awaken.ultimate, 'vectorDim', 1);
    }
    const pocket = p.relics.find((r) => r.id === 'relic_pocketpulse');
    if (pocket) ensureTraitEntry(pocket, 'vectorDim', 1);
    // The sample 坚固护盾 was called 护盾吸取 before v22; only the untouched
    // old name is renamed, a player's own rename survives.
    const shield = p.relics.find((r) => r.id === 'relic_shieldsiphon');
    if (shield && shield.name === '护盾吸取') shield.name = '坚固护盾';
    // 圣井: the running save runs 3 s (1 s awakened). Only the old 6 s default
    // and a missing awakened override are written.
    const gospel = p.characters.find((c) => c.id === GOSPEL.id);
    if (gospel && gospel.skills && gospel.skills.skill2) {
      const well = gospel.skills.skill2;
      if (Math.round(Number(well.cooldown) || 0) === 6) well.cooldown = GOSPEL.wellCooldown;
      const set = gospel.awaken && gospel.awaken.skill2 && gospel.awaken.skill2.set;
      if (set) {
        if (set.damage == null) set.damage = GOSPEL.wellAwakenDamage;
        if (set.cooldown == null) set.cooldown = GOSPEL.wellAwakenCooldown;
      }
    }
  }

  function makeArenaBlank(name) {
    const tiles = emptyGrid(W, H);
    fill(tiles, 0, 13, W, 2, 'plate');
    fill(tiles, 9, 9, 7, 1, 'glass');
    fill(tiles, 32, 9, 7, 1, 'glass');
    fill(tiles, 20, 6, 8, 1, 'glass');
    return {
      id: 'arena_' + Math.random().toString(36).slice(2, 9),
      name: name || '未命名场地',
      subtitle: '新场地 · 草稿',
      background: 'neon',
      width: W,
      height: H,
      tiles,
      spawns: makeSpawns(),
      tags: ['草稿'],
      note: '',
      createdAt: Date.now()
    };
  }

  function defaultLobby() {
    return {
      // v22: this is the running save's latest board (2026-11-30 21:10):
      // the player is 末日浪人 alone (单人), the awakened Vector King is an AI
      // on 队 2, and the Boxer + Bolan AI pair share 队 1 on the plain stage.
      mode: 'custom',
      arenaId: 'arena_plain',
      p1CharId: 'char_ronin',
      // v15: the four original fighters are sealed, so the default opponent
      // and the default hunter squad are drawn from the open roster.
      p2CharId: 'char_vector',
      p1Relics: ['relic_octopus', 'relic_birdfeather', 'relic_meteor'],
      p2Relics: ['relic_shieldsiphon', 'relic_liquidnitrogen', 'relic_meteor'],
      enemyCharIds: ['char_dung', 'char_vector', 'char_ronin'],
      enemyCount: 2,
      minionAssist: false,
      minionLevel: 'none',
      difficulty: 'normal',
      duration: 300,
      // v13 battle tempo options. Slow mode runs the match at 75% speed;
      // the cinematic switch enables the one-second 40% close-ups.
      slowMode: false,
      slowmo: true,
      aiSlowmo: false,
      // v15: auto = awakened only in 围猎 / Hunt. Kept for 围猎 and for
      // loading older saves; the v20 slot board owns awakening per seat.
      awakenMode: 'auto',
      // v18: 斗蛐蛐 / AI vs AI. Each seat is an independent AI difficulty, and
      // autoNext deals the next round five seconds after the result screen.
      ai1Difficulty: 'normal',
      ai2Difficulty: 'normal',
      aiAutoNext: false,
      // v19: 大混战 fields are kept so a v19 save can be converted into slots
      // without losing its lineup.
      meleeCount: 3,
      meleeCharIds: ['char_ronin', 'char_bolan', 'char_ronin', 'char_vector', 'char_boxer'],
      // v20: six battle seats. charId '' is empty. `ai` false means a human
      // seat (the first two humans get P1 / P2 controls), `team` 0 means each
      // seat fights alone, 1-3 group seats into allied teams.
      slots: [
        { charId: 'char_ronin', awaken: false, ai: false, team: 0, relicIds: ['relic_octopus', 'relic_birdfeather', 'relic_meteor'] },
        { charId: 'char_vector', awaken: true, ai: true, team: 2, relicIds: ['relic_shieldsiphon', 'relic_liquidnitrogen', 'relic_meteor'] },
        { charId: 'char_boxer', awaken: false, ai: true, team: 1, relicIds: ['relic_coupon', 'relic_piston', 'relic_bloodrune'] },
        { charId: 'char_bolan', awaken: false, ai: true, team: 1, relicIds: ['relic_liquidnitrogen', 'relic_magnifier', 'relic_tidesong'] },
        emptyLobbySlot(),
        emptyLobbySlot()
      ]
    };
  }

  function sampleProject() {
    return {
      version: VERSION,
      id: 'project_echo',
      name: '无聊的格斗',
      tagline: '画场地、做角色、配饰品，然后开打。',
      author: '无光工作室',
      description: '一个在浏览器里制作的横版格斗游戏。',
      createdAt: Date.now() - 86400000 * 12,
      updatedAt: Date.now(),
      materials: defaultMaterials(),
      arenas: [buildNeonArena(), buildGroveArena(), buildFoundryArena(), buildPlainArena(), buildStepsArena(), buildPadsArena()],
      characters: sampleCharacters(),
      relics: sampleRelics(),
      controls: clone(DEFAULT_CONTROLS),
      lobby: defaultLobby(),
      ui: {
        activeArenaId: 'arena_neon',
        activeFighterId: 'char_vector',
        activeRelicId: 'relic_shieldsiphon',
        skillTab: 'skill1'
      },
      settings: {
        sound: true,
        music: true,
        showFps: false,
        autoSave: true,
        // Seconds of invincibility after a fighter is hit. 0 cancels it.
        hurtInvuln: 0
      }
    };
  }

  function blankProject() {
    const p = sampleProject();
    p.name = '未命名项目';
    p.tagline = '从第一块石头开始。';
    p.author = '无光工作室';
    p.description = '';
    p.createdAt = Date.now();
    p.arenas = [makeArenaBlank('第一块空地')];
    p.characters = [makeCharacter({
      id: 'char_starter', name: '零号单元', title: '新角色', handle: '测试 / 00',
      desc: '一个刚学会站立的角色。', tags: ['草稿']
    })];
    p.relics = sampleRelics().slice(0, 3);
    p.lobby = defaultLobby();
    p.lobby.mode = 'custom';
    p.lobby.p1CharId = 'char_starter';
    p.lobby.p2CharId = 'char_starter';
    p.lobby.enemyCharIds = ['char_starter'];
    p.lobby.p1Relics = [];
    p.lobby.p2Relics = [];
    p.lobby.slots = [
      { charId: 'char_starter', awaken: false, ai: false, team: 1, relicIds: [] },
      Object.assign(emptyLobbySlot(), { charId: 'char_starter', ai: true, team: 2 }),
      emptyLobbySlot(), emptyLobbySlot(), emptyLobbySlot(), emptyLobbySlot()
    ];
    p.lobby.arenaId = p.arenas[0].id;
    p.ui = { activeArenaId: p.arenas[0].id, activeFighterId: 'char_starter', activeRelicId: p.relics[0].id };
    return p;
  }

  /* Ensure imported / older projects have every required branch. */
  function normalizeProject(raw) {
    if (!raw || typeof raw !== 'object') throw new Error('项目数据为空');
    const sourceVersion = Number(raw.version) || 1;
    const p = clone(raw);
    p.version = VERSION;
    p.id = p.id || 'project_' + Math.random().toString(36).slice(2, 9);
    p.name = String(p.name || '未命名项目').slice(0, 30);
    p.tagline = String(p.tagline || '还没点灯的场地。').slice(0, 80);
    p.author = String(p.author || '未命名工作室').slice(0, 30);
    p.description = String(p.description || '').slice(0, 300);
    p.createdAt = p.createdAt || Date.now();
    p.updatedAt = p.updatedAt || Date.now();
    if (!Array.isArray(p.materials) || !p.materials.length) p.materials = defaultMaterials();
    defaultMaterials().forEach((m) => {
      if (!p.materials.some((x) => x.id === m.id)) p.materials.push(m);
    });
    p.materials = p.materials.map((m) => makeMaterial(m));
    if (sourceVersion < 7) addV7StarterArenas(p);
    if (!Array.isArray(p.arenas) || !p.arenas.length) p.arenas = [buildNeonArena()];
    p.arenas = p.arenas.map((a) => {
      const width = Math.max(24, Math.min(72, Number(a.width) || W));
      const height = Math.max(10, Math.min(24, Number(a.height) || H));
      let tiles = Array.isArray(a.tiles) ? a.tiles : [];
      const fixed = emptyGrid(width, height);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) fixed[y][x] = tiles[y] && tiles[y][x] ? tiles[y][x] : null;
      }
      const validIds = new Set(p.materials.map((m) => m.id));
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (fixed[y][x] && !validIds.has(fixed[y][x])) fixed[y][x] = null;
      return Object.assign({
        id: 'arena_' + Math.random().toString(36).slice(2, 9),
        name: '未命名场地',
        subtitle: '未登记区域',
        background: 'neon',
        width, height,
        tiles: fixed,
        spawns: makeSpawns(),
        tags: [],
        note: '',
        createdAt: Date.now()
      }, a, { width, height, tiles: fixed, spawns: makeSpawns(a.spawns) });
    });
    if (!Array.isArray(p.characters) || !p.characters.length) p.characters = sampleCharacters().slice(0, 1);
    p.characters = p.characters.map((c) => {
      const n = makeCharacter(c);
      n.id = c.id || 'char_' + Math.random().toString(36).slice(2, 9);
      n.name = String(c.name || n.name).slice(0, 16);
      n.title = String(c.title || n.title).slice(0, 28);
      n.handle = String(c.handle || n.handle).slice(0, 20);
      n.desc = String(c.desc || '').slice(0, 220);
      n.awakenName = String(c.awakenName || '').slice(0, 16);
      n.awakenTitle = String(c.awakenTitle || '').slice(0, 28);
      n.awakenDesc = String(c.awakenDesc || '').slice(0, 220);
      n.size = Math.max(28, Math.min(76, Number(c.size) || n.size));
      n.hp = Math.max(40, Math.min(500, Number(c.hp) || n.hp));
      n.speed = Math.max(100, Math.min(600, Number(c.speed) || n.speed));
      n.jumpHeight = Math.max(50, Math.min(260, Number(c.jumpHeight) || n.jumpHeight));
      n.jumpInterval = Math.max(60, Math.min(600, Number(c.jumpInterval) || n.jumpInterval));
      n.tags = Array.isArray(c.tags) ? c.tags.slice(0, 5) : [];
      n.passive.mods = normalizeTraitMods(n.passive.mods);
      n.skills.skill1.mods = normalizeTraitMods(n.skills.skill1.mods);
      n.skills.skill2.mods = normalizeTraitMods(n.skills.skill2.mods);
      n.skills.ultimate.mods = normalizeTraitMods(n.skills.ultimate.mods);
      n.normal.mods = normalizeTraitMods(n.normal.mods);
      const normShot = (obj) => {
        obj.projectileCount = Math.max(1, Math.min(300, Number(obj.projectileCount) || 1));
        obj.projectileSpeed = Math.max(120, Math.min(3200, Number(obj.projectileSpeed) || 660));
        obj.projectileShape = PROJECTILE_SHAPE_MAP[obj.projectileShape] ? obj.projectileShape : 'orb';
        obj.projectileSize = clampProjectileSize(obj.projectileSize);
        obj.effectDuration = Math.max(.2, Math.min(10, Number(obj.effectDuration) || 2));
        obj.barrageInterval = Math.max(.02, Math.min(1, Number(obj.barrageInterval) || .05));
        obj.barrageFrom = obj.barrageFrom === 'top' ? 'top' : 'edges';
        obj.stackHits = !!obj.stackHits;
        obj.projectileBreaks = !!obj.projectileBreaks;
        obj.projectileBreakable = obj.projectileBreakable !== false;
      };
      normShot(n.normal);
      Object.keys(n.skills).forEach((k) => normShot(n.skills[k]));
      n.normal.range = Math.max(0, Math.min(4000, Number(n.normal.range) || 0));
      return n;
    });
    if (!Array.isArray(p.relics) || !p.relics.length) p.relics = sampleRelics().slice(0, 3);
    p.relics = p.relics.map((r) => {
      const n = makeRelic(r);
      n.mods = normalizeTraitMods(n.mods);
      n.interval = Math.max(3, Math.min(30, Number(n.interval) || 8));
      n.ownerId = p.characters.some((c) => c.id === n.ownerId) ? n.ownerId : '';
      n.sealed = !!r.sealed;
      n.icon = RELIC_ICON_MAP[r.icon] ? r.icon : '';
      return n;
    });
    if (sourceVersion < 5) migrateProject(p);
    if (sourceVersion < 7) retuneNewleaf(p);
    if (sourceVersion < 8) upgradeToV8(p);
    if (sourceVersion < 9) upgradeToV9(p);
    if (sourceVersion < 10) upgradeToV10(p);
    if (sourceVersion >= 10 && sourceVersion < 11) upgradeToV11(p);
    if (sourceVersion < 12) upgradeToV12(p);
    if (sourceVersion < 13) upgradeToV13(p);
    if (sourceVersion < 14) upgradeToV14(p);
    if (sourceVersion < 15) upgradeToV15(p);
    if (sourceVersion < 16) upgradeToV16(p);
    if (sourceVersion < 17) upgradeToV17(p);
    if (sourceVersion < 19) upgradeToV19(p);
    if (sourceVersion < 20) upgradeToV20(p);
    if (sourceVersion < 21) upgradeToV21(p);
    if (sourceVersion < 22) upgradeToV22(p);
    p.controls = Object.assign({}, clone(DEFAULT_CONTROLS), p.controls || {});
    p.controls.p1 = Object.assign({}, DEFAULT_CONTROLS.p1, p.controls.p1 || {});
    p.controls.p2 = Object.assign({}, DEFAULT_CONTROLS.p2, p.controls.p2 || {});
    const lobby = Object.assign(defaultLobby(), p.lobby || {});
    // v15: sealed characters cannot be selected. A stored loadout that points
    // at one (the old default put 蚀 in the opponent slot) is moved to the
    // first open character instead of being lost.
    const openChars = p.characters.filter((c) => !c.sealed);
    const pickOpen = (id, fallbackIndex) => {
      if (openChars.some((c) => c.id === id)) return id;
      if (openChars.length) return openChars[Math.min(fallbackIndex, openChars.length - 1)].id;
      return id;
    };
    lobby.p1CharId = pickOpen(lobby.p1CharId, 0);
    lobby.p2CharId = pickOpen(lobby.p2CharId, Math.min(1, Math.max(0, openChars.length - 1)));
    if (!p.arenas.some((a) => a.id === lobby.arenaId)) lobby.arenaId = p.arenas[0].id;
    if (!p.characters.some((c) => c.id === lobby.p1CharId)) lobby.p1CharId = p.characters[0].id;
    if (!p.characters.some((c) => c.id === lobby.p2CharId)) lobby.p2CharId = p.characters[Math.min(1, p.characters.length - 1)].id;
    lobby.enemyCharIds = (Array.isArray(lobby.enemyCharIds) ? lobby.enemyCharIds : []).filter((id) => openChars.some((c) => c.id === id) || !openChars.length);
    const enemyPool = openChars.length ? openChars : p.characters;
    while (lobby.enemyCharIds.length < 3 && enemyPool.length) {
      const candidate = enemyPool[lobby.enemyCharIds.length % enemyPool.length].id;
      lobby.enemyCharIds.push(candidate);
    }
    lobby.enemyCount = Math.max(2, Math.min(3, Number(lobby.enemyCount) || 2));
    // v19: 大混战 seats. 2-5 fighters, one character per seat; seat 1 is the
    // player and therefore always mirrors p1CharId. A seat that points at a
    // sealed / deleted character is moved to the open roster instead of being
    // dropped.
    lobby.meleeCount = Math.max(2, Math.min(5, Math.round(Number(lobby.meleeCount) || 3)));
    const meleeIds = Array.isArray(lobby.meleeCharIds) ? lobby.meleeCharIds.slice(0, 5) : [];
    const meleePool = openChars.length ? openChars : p.characters;
    for (let i = 0; i < 5; i++) {
      if (meleeIds[i] && meleePool.some((c) => c.id === meleeIds[i])) continue;
      meleeIds[i] = meleePool.length ? meleePool[i % meleePool.length].id : lobby.p1CharId;
    }
    meleeIds[0] = lobby.p1CharId;
    lobby.meleeCharIds = meleeIds;
    const cleanRelicIds = (arr, charId) => (Array.isArray(arr) ? arr : []).filter((id) => {
      const relic = p.relics.find((r) => r.id === id);
      return relic && !relic.sealed && (!relic.ownerId || relic.ownerId === charId);
    }).slice(0, 3);
    lobby.p1Relics = cleanRelicIds(lobby.p1Relics, lobby.p1CharId);
    lobby.p2Relics = cleanRelicIds(lobby.p2Relics, lobby.p2CharId);
    if (!['custom', 'duel', 'survival', 'local', 'training', 'ai', 'melee'].includes(lobby.mode)) lobby.mode = 'custom';
    if (!DIFF_MAP[lobby.difficulty]) lobby.difficulty = 'normal';
    // v18: 斗蛐蛐 per-seat difficulties. Older saves inherit the single value.
    if (!DIFF_MAP[lobby.ai1Difficulty]) lobby.ai1Difficulty = lobby.difficulty;
    if (!DIFF_MAP[lobby.ai2Difficulty]) lobby.ai2Difficulty = lobby.difficulty;
    lobby.aiAutoNext = lobby.aiAutoNext === true;
    if (!MINION_MAP[lobby.minionLevel]) lobby.minionLevel = 'light';
    lobby.duration = Math.max(45, Math.min(600, Number(lobby.duration) || 120));
    lobby.slowMode = lobby.slowMode === true;
    lobby.slowmo = lobby.slowmo !== false;
    lobby.aiSlowmo = lobby.aiSlowmo === true;
    lobby.awakenMode = ['auto', 'on', 'off'].includes(lobby.awakenMode) ? lobby.awakenMode : 'auto';
    p.lobby = lobby;
    normalizeLobbySlots(p);
    p.ui = Object.assign({
      activeArenaId: p.arenas[0].id,
      activeFighterId: p.characters[0].id,
      activeRelicId: p.relics[0].id,
      skillTab: 'skill1'
    }, p.ui || {});
    if (!p.arenas.some((a) => a.id === p.ui.activeArenaId)) p.ui.activeArenaId = p.arenas[0].id;
    if (!p.characters.some((c) => c.id === p.ui.activeFighterId)) p.ui.activeFighterId = p.characters[0].id;
    if (!p.relics.some((r) => r.id === p.ui.activeRelicId)) p.ui.activeRelicId = p.relics[0].id;
    p.settings = Object.assign({ sound: true, music: true, showFps: false, autoSave: true, hurtInvuln: 0 }, p.settings || {});
    // Global post-hit invincibility window: 0 disables it entirely.
    p.settings.hurtInvuln = Math.max(0, Math.min(2, Number(p.settings.hurtInvuln) || 0));
    return p;
  }

  function getActiveArena(project) {
    return project.arenas.find((a) => a.id === project.ui.activeArenaId) || project.arenas[0];
  }
  function getArena(project, id) {
    return project.arenas.find((a) => a.id === id) || project.arenas[0];
  }
  function getCharacter(project, id) {
    return project.characters.find((c) => c.id === id) || project.characters[0];
  }
  function getRelic(project, id) {
    return project.relics.find((r) => r.id === id) || null;
  }
  function getMaterial(project, id) {
    return project.materials.find((m) => m.id === id) || project.materials.find((m) => m.id === 'plate') || project.materials[0];
  }
  function trait(id) { return TRAIT_MAP[id] || null; }
  function type(id) { return TYPE_MAP[id] || TYPE_MAP.damage; }
  function shape(id) { return SHAPE_MAP[id] || SHAPE_MAP.projectile; }
  function trigger(id) { return TRIGGER_MAP[id] || TRIGGER_MAP.always; }
  function num(v, fallback) {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }
  function clampNum(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }
  function normalizeTraitMod(m) {
    const t = m && TRAIT_MAP[m.id];
    if (!t) return null;
    let value = t.noValue ? 0 : num(m.value, t.value);
    if (!t.noValue) value = clampNum(value, t.min, t.max);
    let duration = 0;
    if (t.durationMode === 'timed') {
      duration = num(m.duration, t.duration);
      if (duration <= 0) duration = t.duration || 3;
      duration = clampNum(duration, t.durationMin, t.durationMax);
    }
    const mod = { id: t.id, value, duration: Math.round(duration * 10) / 10 };
    if (t.id === 'refresh') {
      const valid = (Array.isArray(m.targets) ? m.targets : []).filter((s) => REFRESH_SKILLS.some((x) => x.id === s));
      mod.targets = valid.length ? Array.from(new Set(valid)) : DEFAULT_REFRESH_TARGETS.slice();
    }
    return mod;
  }
  function normalizeTraitMods(mods) {
    return (Array.isArray(mods) ? mods : []).map(normalizeTraitMod).filter(Boolean);
  }
  // Damage reduction is deliberately scarce: sources do not stack, the
  // curve is harsher than before, and the hard cap is 50%.
  // 15 levels => 11.1%, 30 => 20%, 60 => 33.3%, 120 => 50%.
  function drPercent(raw) {
    const n = Math.max(0, Number(raw) || 0);
    return Math.min(50, 100 * n / (n + 120));
  }
  function traitDuration(mod) {
    const t = TRAIT_MAP[mod && mod.id];
    if (!t) return 0;
    if (t.durationMode === 'timed') {
      const d = num(mod.duration, t.duration);
      return d > 0 ? clampNum(d, t.durationMin, t.durationMax) : (t.duration || 0);
    }
    return 0;
  }
  function traitDurationMode(t) { return t && t.durationMode || 'instant'; }
  function traitModeLabel(t) {
    if (!t) return '';
    if (t.durationMode === 'timed') return `持续 ${num(t.duration, 0)} 秒`;
    if (t.durationMode === 'inherent') return '数值即持续时间';
    if (t.durationMode === 'permanent') return t.id === 'shield' ? '持续到被打破' : '常驻';
    if (t.durationMode === 'triggered') return '触发 / 常驻';
    return '立即';
  }
  function refreshTargets(mod) {
    const valid = (mod && Array.isArray(mod.targets) ? mod.targets : []).filter((s) => REFRESH_SKILLS.some((x) => x.id === s));
    return valid.length ? valid : DEFAULT_REFRESH_TARGETS.slice();
  }
  function refreshLabel(mod, short) {
    return refreshTargets(mod).map((id) => {
      const s = REFRESH_SKILLS.find((x) => x.id === id);
      return s ? (short ? s.short : s.name) : '';
    }).filter(Boolean).join(short ? '' : ' + ');
  }
  function traitEffectiveHint(mod) {
    const t = TRAIT_MAP[mod && mod.id];
    if (!t) return '';
    if (t.id === 'dr') {
      const v = Number(mod.value) || 0;
      return `实际减伤约 ${Math.round(drPercent(v) * 10) / 10}%`;
    }
    if (t.durationMode === 'timed') {
      return `${t.durationLabel || '持续时间'} ${(Math.round(traitDuration(mod) * 10) / 10)} 秒`;
    }
    return '';
  }
  function formatTrait(mod, opts) {
    const t = TRAIT_MAP[mod && mod.id];
    if (!t) return '';
    if (t.id === 'refresh') return `${t.name} (${refreshLabel(mod)})`;
    if (t.noValue) return t.name;
    const permanent = !!(opts && opts.permanent);
    const timed = t.durationMode === 'timed' && !permanent;
    const v = Number(mod.value);
    const val = Number.isInteger(v) ? String(v) : String(Math.round(v * 10) / 10);
    let base;
    if (t.unit === '%') base = t.name + ' ' + val + '%';
    else if (t.unit === 's') base = t.name + ' ' + val + 's';
    else if (t.unit === '/s') base = t.name + ' ' + val + '/s';
    else if (t.unit === 'pt' || t.unit === 'lv') base = t.name + ' ' + val + (t.unit === 'lv' ? ' 级' : '');
    else if (t.unit === 'px') base = t.name + ' ' + val + 'px';
    else if (t.unit === 'tile') base = t.name + ' ' + val + ' 格';
    else if (t.unit === '条' || t.unit === '维' || t.unit === '点') base = t.name + ' ' + val + t.unit;
    else base = t.name + (val ? ' ' + val : '');
    if (t.id === 'dr') base += ' ≈' + Math.round(drPercent(v)) + '%';
    if (timed) base += ' / ' + (Math.round(traitDuration(mod) * 10) / 10) + 's';
    return base;
  }
  function traitValueLabel(mod, opts) {
    const t = TRAIT_MAP[mod && mod.id];
    if (!t) return '';
    if (t.id === 'refresh') return refreshLabel(mod, true);
    if (t.noValue) return '';
    const permanent = !!(opts && opts.permanent);
    const timed = t.durationMode === 'timed' && !permanent;
    const v = Number(mod.value);
    if (t.id === 'dr') return Math.round(drPercent(v) * 10) / 10 + '%' + (timed ? ' · ' + (Math.round(traitDuration(mod) * 10) / 10) + 's' : '');
    const base = (Number.isInteger(v) ? v : Math.round(v * 10) / 10) + (t.unit || '');
    if (timed) return base + ' · ' + (Math.round(traitDuration(mod) * 10) / 10) + 's';
    return base;
  }
  function uid(prefix) {
    return (prefix || 'id') + '_' + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-3);
  }
  function cloneTraitMods(mods) {
    return normalizeTraitMods(mods);
  }
  function defaultModFor(id) {
    const t = TRAIT_MAP[id];
    if (!t) return null;
    return normalizeTraitMod({
      id,
      value: t.noValue ? 0 : t.value,
      duration: t.durationMode === 'timed' ? t.duration : 0
    });
  }
  function createArena(project) {
    const a = makeArenaBlank('场地 ' + (project.arenas.length + 1));
    project.arenas.push(a);
    return a;
  }
  function createCharacter(project) {
    const n = project.characters.length + 1;
    const palettes = [
      ['#7ee7d3', '#d8ff5f'], ['#ffa9d2', '#ff6d5a'], ['#9fb9ff', '#cda1ff'], ['#ffd36e', '#7ce8ff'], ['#ff8c6a', '#ffe4a6']
    ];
    const pal = palettes[(n - 1) % palettes.length];
    const c = makeCharacter({
      id: uid('char'), name: '新角色 ' + n, title: '未命名角色', handle: '新 / ' + String(n).padStart(2, '0'),
      color: pal[0], accent: pal[1], tags: ['草稿']
    });
    project.characters.push(c);
    return c;
  }
  function createRelic(project) {
    const n = project.relics.length + 1;
    const r = makeRelic({ id: uid('relic'), name: '新饰品 ' + n, handle: '饰品 / ' + String(n).padStart(2, '0'), glyph: '✦', color: '#8fd3ff', desc: '一个故事还没写完的饰品。' });
    project.relics.push(r);
    return r;
  }
  function describeEffects(mods, opts) {
    return (mods || []).map((m) => formatTrait(m, opts)).filter(Boolean).join(' · ');
  }

  /* ------------------------- objective effect text ------------------------- */
  // v22: every skill / passive / relic gets a generated, purely objective
  // effect line. The hand-written names and 简介 are never rewritten: these
  // helpers only read the stored numbers and 词条 and print what they do.
  const SKILL_TYPE_EFFECT_TEXT = {
    damage: '命中直接结算伤害',
    control: '命中附加 25% 减速，持续 1.5 秒',
    buff: '施放时额外获得 20% 攻速，持续 4 秒',
    sustain: '施放时额外回复 5% 最大生命',
    utility: '施放时使其他技能冷却缩短 8%',
    special: '没有固定的类型附效'
  };
  const RELIC_SPECIAL_EFFECT_TEXT = {
    octoPhantom: '大招期间，以被锁定的敌人为轴，在另一侧生成一个与自己对称的虚影；虚影不造成伤害，只干扰判断。',
    pocketPulse: '初始矢量维数 +1（开局即为 2 维）。',
    oldPhoto: '按已损生命 / 最大生命的比例获得一半免伤，最多 50%。',
    tideSong: '施放二技能「水瀑流朦」时，额外获得 20 点护盾。',
    rottenFruit: '命中敌方或被敌方命中时，使敌方攻速 -10%、移速 -20%，持续 3 秒。',
    cactus: '被敌方命中时，对敌方造成 1 点反伤；这点反伤无视无敌。',
    darkCross: '圣井半径 +70%，光柱覆盖更宽。'
  };
  function effectNum(v) {
    const n = Number(v) || 0;
    return Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10);
  }
  function projectileShapeName(id) {
    return (PROJECTILE_SHAPE_MAP[id] && PROJECTILE_SHAPE_MAP[id].name) || '弹体';
  }
  function effectModsText(mods, opts) {
    return (mods || []).map((m) => formatTrait(m, opts)).filter(Boolean).join(' · ');
  }
  function normalEffectText(char) {
    const c = char || {};
    const n = c.normal || {};
    if (!n.enabled) return '普通攻击已关闭：按攻击键不会出手；伤害只能来自技能、被动或碰触。';
    const p = [];
    p.push(n.style === 'projectile' ? '远程弹道' : '近身挥击');
    p.push(`每次 ${effectNum(n.damage)} 伤害`);
    p.push(`攻速 ${effectNum(n.attackSpeed)} 次/秒（理论 ${effectNum((Number(n.damage) || 0) * (Number(n.attackSpeed) || 0))} DPS）`);
    p.push(n.style === 'projectile' ? `射程 ${effectNum(n.range)}px` : `挥击范围 ${effectNum(n.range)}px`);
    if (n.style === 'projectile') {
      p.push(`${effectNum(n.projectileCount || 1)} 条${projectileShapeName(n.projectileShape)}弹道`);
      p.push(`弹速 ${effectNum(n.projectileSpeed)}px/s`);
      p.push(`弹体 ${effectNum(n.projectileSize)}px`);
      if (n.projectileBreaks) p.push('可击落敌方飞行物');
      if (n.projectileBreakable === false) p.push('自身弹体不会被击落');
      if (n.stackHits) p.push('同一目标可被多发命中');
    }
    p.push(`击退 ${effectNum(n.knockback)}px`);
    const mt = effectModsText(n.mods, { permanent: true });
    if (mt) p.push(`词条：${mt}`);
    if (c.mechanics && c.mechanics.vector) {
      p.push('实际弹道数 = 当前矢量维数：每 1 维多 1 条平行射线，每条独立结算');
    }
    return p.join('；') + '。';
  }
  function skillEffectText(char, slot) {
    const c = char || {};
    const s = (c.skills || {})[slot];
    if (!s) return '';
    const sh = SHAPE_MAP[s.shape] || SKILL_SHAPES[0];
    const ty = TYPE_MAP[s.type] || SKILL_TYPES[0];
    const p = [];
    p.push(`${sh.name} / ${ty.name}`);
    p.push(`冷却 ${effectNum(s.cooldown)} 秒`);
    if (s.damage != null && Number(s.damage) > 0) p.push(`${sh.powerLabel} ${effectNum(s.damage)}`);
    if (sh.usesRange) p.push(`范围 / 距离 ${effectNum(s.range)}px`);
    const projectiles = ['projectile', 'orbit', 'barrage'].includes(sh.id);
    if (projectiles) {
      p.push(`${effectNum(s.projectileCount || 1)} 条${projectileShapeName(s.projectileShape)}弹道`);
      p.push(`弹速 ${effectNum(s.projectileSpeed)}px/s`);
      p.push(`弹体 ${effectNum(s.projectileSize)}px`);
    }
    if (sh.id === 'projectile') {
      if (s.projectilePierce || s.projectileTick || (s.mods || []).some((m) => m.id === 'pierce')) {
        p.push(`穿透敌人，每 ${effectNum(s.projectileTick || .22)} 秒对同一目标结算一次`);
      }
      if (s.projectileBreaks) p.push('可击落敌方飞行物');
      if (s.projectileBreakable === false) p.push('自身弹体不会被击落');
      if (s.stackHits) p.push('同一目标可被多发命中');
    } else if (sh.id === 'orbit') {
      p.push(`环绕 ${effectNum(s.effectDuration)} 秒后依次朝面向方向飞出`);
      if (s.gospelOrbit) p.push('环绕期间拦截敌方飞行物；每次拦截回复 2 生命并缩短 2% 一技能冷却');
    } else if (sh.id === 'barrage') {
      p.push(`在 ${effectNum(s.barrageInterval)} 秒间隔内从${s.barrageFrom === 'top' ? '屏幕上方' : '场地四周'}生成，逐枚飞向敌人`);
    } else if (sh.id === 'pulse') {
      p.push(`光束宽 ${effectNum(s.projectileSize)}px，持续 ${effectNum(s.effectDuration)} 秒，每个目标约每 0.24 秒判定一次并被沿光束推开`);
    } else if (sh.id === 'zone') {
      p.push('每 0.5 秒对区域内敌人结算一次伤害');
    } else if (sh.id === 'arc') {
      p.push('瞬间挥出弧光，命中范围内所有敌人');
    } else if (sh.id === 'dash') {
      p.push('向面向方向突进，对路径上的敌人结算一次伤害');
    } else if (sh.id === 'burst') {
      p.push('以自身为中心爆发，命中范围内所有敌人');
    } else if (sh.id === 'buff') {
      p.push(Number(s.damage) > 0 ? '获得等于威力的护盾' : '本身不提供护盾，只结算类型与词条效果');
    } else if (sh.id === 'heal') {
      p.push(Number(s.damage) > 0 ? '回复等于威力的生命' : '本身不回复生命，只结算类型与词条效果');
    }
    if (sh.id === 'flurry') p.push(`在 1 秒内连续打出 ${effectNum(s.flurryCount || 5)} 次普通攻击，间隔 ${effectNum(s.flurryInterval || .2)} 秒`);
    if (sh.id === 'blinkstorm') p.push(`锁定剩余生命最低的敌人，在 ${effectNum(s.ultDuration || 7)} 秒内瞬身斩 ${effectNum(s.ultHits || 75)} 次，瞬身距离 ${effectNum(s.ultStandoff || 340)}px`);
    if (s.qiCount) p.push(`接下来 ${effectNum(s.qiCount)} 次普攻（觉醒 ${effectNum(s.qiAwakenCount || s.qiCount * 2)} 次）各多射出一道剑气`);
    if (s.steamEnergy) p.push(`额外获得 ${effectNum(s.steamEnergy)} 点能量和 ${effectNum(s.steamInvuln || .5)} 秒无敌`);
    if (s.wellHeal != null) {
      p.push(`光柱半径 ${effectNum(s.wellRadius || 46)}px，持续 ${effectNum(s.wellDuration || 5)} 秒，每 ${effectNum(s.wellTick || .5)} 秒为友方回复 ${effectNum(s.wellHeal)} 生命`);
      if (Number(s.damage) > 0) p.push(`同时每 ${effectNum(s.wellTick || .5)} 秒对敌人造成 ${effectNum(s.damage)} 伤害`);
    }
    if (s.knightCount) {
      p.push(`${effectNum(s.knightCount)} 名圣骑士（觉醒 ${effectNum(s.knightCountAwakened || s.knightCount)} 名），速度 ${effectNum(s.projectileSpeed)}px/s（觉醒 ${effectNum(s.knightSpeedAwakened || s.projectileSpeed)}px/s）`);
      p.push(`穿透敌人，每 ${effectNum(s.knightTick || .35)} 秒造成 ${effectNum(s.damage)} 伤害并击退 ${effectNum(s.knightKnockback || 90)}px`);
    }
    if (s.ultSizeBase != null) {
      p.push(`消耗全部能量：大小 ${effectNum(s.ultSizeBase)}+${effectNum(s.ultSizePerEnergy)}×能量，每段伤害 ${effectNum(s.damage)}+${effectNum(s.ultDamagePerEnergy)}×能量`);
      p.push(`每 ${effectNum(s.ultPierceTick || .35)} 秒对同一目标结算一次；镜海额外击退 ${effectNum(s.ultKnockback || 150)}px`);
    }
    if (s.ultHeal) p.push(`持续 ${effectNum(s.ultDuration || 10)} 秒，分批回复共 ${effectNum(s.ultHeal)} 生命`);
    if (s.ultDuration && (c.mechanics && c.mechanics.vector)) p.push(`持续 ${effectNum(s.ultDuration)} 秒；期间普通攻击的射线可以转向敌人一次`);
    if (s.ultDuration && c.id === 'char_dung') p.push(`持续 ${effectNum(s.ultDuration)} 秒，期间攻速提高、冷却加快`);
    if (s.ultDuration && (c.mechanics && c.mechanics.boxer) && slot === 'ultimate') p.push(`持续 ${effectNum(s.ultDuration)} 秒，拳影变大`);
    const dimGain = (s.mods || []).filter((m) => m.id === 'vectorDim').reduce((n, m) => n + (Number(m.value) || 0), 0);
    if (dimGain > 0) p.push(`施放时矢量维数 +${effectNum(dimGain)}（本场永久保留）`);
    if (ty.id !== 'damage' && ty.id !== 'special' && SKILL_TYPE_EFFECT_TEXT[ty.id]) p.push(`类型附效：${SKILL_TYPE_EFFECT_TEXT[ty.id]}`);
    const mt = effectModsText(s.mods, { permanent: false });
    if (mt) p.push(`词条：${mt}`);
    return p.join('；') + '。';
  }
  function passiveEffectText(char) {
    const c = char || {};
    const pa = c.passive || {};
    const tg = TRIGGER_MAP[pa.trigger] || TRIGGER_MAP.always;
    const p = [`${tg.name}触发`];
    const mt = effectModsText(pa.mods, { permanent: pa.trigger === 'always' });
    if (mt) p.push(mt);
    const m = c.mechanics || {};
    if (m.vector || c.id === 'char_vector') {
      p.push((pa.mods || []).some((mod) => mod.id === 'vectorDim')
        ? '每 1 维使普通攻击多发射 1 条射线；主动技能上的矢量维数词条会在施放时增加维数'
        : '初始矢量维数 1；每次大招 +1（觉醒 +2），每 1 维让普攻多 1 条射线');
    }
    if (m.bolan || c.id === BOLAN.id) {
      p.push(`拥有能量值：上限 ${BOLAN.energyMax}（镜海 ${BOLAN.awakenEnergyMax}），普攻命中 +${BOLAN.energyPerHit} 能量，二技能 +${BOLAN.steamEnergy}；满能量刷新大招`);
    }
    if (m.gospel || c.id === GOSPEL.id) {
      p.push(`每次施放技能使同队所有存活角色获得 ${GOSPEL.prayerStrength} 点力量；觉醒后每次普攻也触发`);
    }
    if (m.ronin || c.id === 'char_ronin') {
      p.push('每次普攻获得 0.5 秒无敌；所有攻击都能击落飞行物');
    }
    if (m.boxer || c.id === 'char_boxer') {
      p.push('每次受到攻击回复 1 生命，并按已损生命提高攻速');
    }
    if (p.length === 1) p.push('没有额外效果');
    return p.join('；') + '。';
  }
  function relicSpecialEffectText(relic) {
    if (!relic) return '';
    return RELIC_SPECIAL_EFFECT_TEXT[relic.special] || '';
  }
  function relicEffectText(relic, opts) {
    if (!relic) return '';
    const tg = TRIGGER_MAP[relic.trigger] || TRIGGER_MAP.always;
    const when = relic.trigger === 'periodic' ? `每 ${effectNum(relic.interval || 8)} 秒` : tg.name;
    const parts = [];
    const mods = describeEffects(relic.mods, { permanent: relic.trigger === 'always' });
    if (mods) parts.push(mods);
    const special = relicSpecialEffectText(relic);
    if (special) parts.push(special);
    if (!parts.length) parts.push('没有额外效果');
    return `${when}：${parts.join('；')}` + (opts && opts.noStop ? '' : '。');
  }
  // Menu ordering: usable entries first, sealed / owner-locked entries last.
  // The sort is stable, so the authored order inside each group survives.
  function orderCharacters(list) {
    return (Array.isArray(list) ? list : []).map((c, i) => ({ c, i }))
      .sort((a, b) => (a.c.sealed ? 1 : 0) - (b.c.sealed ? 1 : 0) || a.i - b.i)
      .map((x) => x.c);
  }
  function relicMenuState(relic, charId) {
    if (!relic) return 'locked';
    if (relic.sealed) return 'sealed';
    if (relic.ownerId && relic.ownerId !== charId) return 'owner';
    return 'ok';
  }
  function orderRelicsForMenu(list, charId) {
    // Sealed entries go last. Owner-locked relics are already filtered out by
    // the battle menus, so they do not participate in this sort.
    return (Array.isArray(list) ? list : []).map((r, i) => ({ r, i }))
      .sort((a, b) => (a.r.sealed ? 1 : 0) - (b.r.sealed ? 1 : 0) || a.i - b.i)
      .map((x) => x.r);
  }

  SF.DATA = {
    VERSION, TILE, W, H, STORAGE_KEY, SEALED_CHARACTER_IDS,
    PROJECTILE_SIZE_MIN, PROJECTILE_SIZE_MAX, clampProjectileSize, RONIN_ULT_DR, BOLAN, GOSPEL,
    CUSTOM_SLOT_COUNT, CUSTOM_TEAMS, CUSTOM_TEAM_MAP, emptyLobbySlot,
    FORMS, FORM_MAP, SKILL_TYPES, TYPE_MAP, SKILL_SHAPES, SHAPE_MAP, PROJECTILE_SHAPES, PROJECTILE_SHAPE_MAP,
    TRIGGERS, TRIGGER_MAP, REFRESH_SKILLS, DEFAULT_REFRESH_TARGETS,
    RELIC_ICONS, RELIC_ICON_MAP, relicIconOf,
    AWAKEN_SLOTS, AWAKEN_SLOT_MAP, AWAKEN_FIELD_MAP, AWAKEN_MAX_MODS, AWAKEN_IDENTITY,
    emptyAwaken, normalizeAwaken, awakenCharacter, awakenFields, awakenBaseValue,
    awakenChangeCount, characterHasAwaken, defaultAwakenFor, awakenModeLabel, resolveAwaken,
    TRAITS, TRAIT_MAP, CONTROL_ACTIONS, ACTION_MAP, DEFAULT_CONTROLS,
    TERRAIN_EFFECTS, EFFECT_MAP, BACKGROUNDS, BG_MAP, RELIC_RARITIES, RARITY_MAP,
    DIFFICULTIES, DIFF_MAP, MINION_LEVELS, MINION_MAP, MINION_TYPES, MINION_TYPE_MAP,
    SKILL_PRESETS, clone, cloneTraitMods, defaultModFor, normalizeTraitMods, traitDuration, drPercent, traitModeLabel, traitEffectiveHint, refreshTargets, refreshLabel, sampleProject, blankProject, normalizeProject,
    defaultMaterials, makeMaterial, makeArenaBlank, emptyGrid,
    getActiveArena, getArena, getCharacter, getRelic, getMaterial, trait, type, shape, trigger,
    formatTrait, traitValueLabel, uid, createArena, createCharacter, createRelic, describeEffects,
    normalEffectText, skillEffectText, passiveEffectText, relicEffectText, relicSpecialEffectText,
    orderCharacters, orderRelicsForMenu, relicMenuState,
    makeCharacter, makeRelic, dummyCharacter, defaultLobby
  };
})(window.SF);
