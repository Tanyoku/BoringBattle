# Session 18 — 0.9.4 / save v21

This round:

1. **福音 / Gospel** — a new saint fighter with his own battle body, entry
   portrait, awakened **无能上帝** portrait, meteor normal, 20-meteor orbit,
   healing 圣井 and a 14/24-knight charge.
2. **力量 / Strength** — a new match-long stat: each point adds **+1** to all
   direct damage (normal, skills, projectile ticks, direct zone ticks); DoT,
   reflected damage and self-damage are excluded.
3. **Slow motion 50 % → 40 %** — one-second close-ups now run at 40 %.
4. **Running-save balance** — 春天芽 25 %, 新叶忍者's 0.5 s fan stun, plus
   repairs for a v20 save (波澜 20 s / 25 + 2, 矢量脉冲 76, 粪射线 56 +
   pierce, 杏子曲奇).
5. **黯淡十字 / Dim Cross** — 福音's exclusive relic, +70 % 圣井 radius.

Everything lives in the parent project; this folder holds the extracted v20
save, checks and offline art.

---

## 1. 福音 / Gospel

| Slot | Number |
| --- | --- |
| HP / speed / size | 300 / 300 / 44 |
| Normal | 5 meteors (13 awakened), **3** damage each, 2.6/s, same spawn height, equal spacing, diagonal fall |
| Passive | **祈祷**: every skill cast +1 力量 to every living ally; awakened normal also prays |
| Skill 1 | **环星祈愿**: 20 meteors, 1 s, 7 s (4.5 s awakened); blocks hostile projectiles, +2 HP and −2 % skill-1 cooldown per block; all launch tangentially at the end |
| Skill 2 | **圣井**: radius 46, 5 s, 6 s cooldown; allies heal 4 every .5 s; awakened deals 5 damage every .5 s; 黯淡十字 radius ×1.7 |
| Ultimate | **圣骑士团**: 14 knights (24 血色军团), 40 s (34 s awakened), pierce, tick 2 every .35 s, 90 knockback, spread bottom→top from behind |

The engine branch is `Game.isGospel` / `gospelNormal` / `castGospelOrbit` /
`castGospelWell` / `castGospelKnights`; the UI uses `FORM_HERO.saint` and
`drawSaint` with the `saint` body form.

## 2. 力量 / Strength

- `f.strength` is match state, not saved.
- `damageFighter` adds `source.strength` to every non-DoT, non-reflected direct
  hit; `damageMinion` does the same.
- `strength` trait = starting stacks; `teamStrength` = on-trigger team buff.
- 福音's 祈祷 is a `teamStrength` passive with trigger `onCast`.
- HUD: `力量 ×N` under the cooldown tray.

## 3. Slow motion

`CINEMATIC_TIME_SCALE = .4` in `js/engine.js`; the cinematic HUD, fighter
editor and Battle Setup notes read 40 %. Multiple triggers still keep one
window and one rate.

## 4. Running save

The current save was extracted from Edge's localStorage (key
`boringfight.project.zh.v2`, version 20) into `current-save.json`.

It now includes:

- 春天芽 25 % CDR;
- 新叶忍者 五把飞刀 +0.5 s stun;
- 福音 and 黯淡十字 added;
- 杏子曲奇 repaired;
- 波澜 20 s / 25 + 2, 矢量脉冲 76, 粪射线 56 + pierce + tick.

## 5. Verification

### Static / headless

```
node session18/test-v094.js   →  ALL OK — 83 checks
```

Covers the real v20 save migration, 40 % cinematic rate, strength direct /
DoT / reflected / minion rules, prayer ally targeting, all four Gospel
abilities, 黯淡十字 radius, and the offline body / entry / kit recorder.

### Art

```
node session18/render-art.js
python session18/rasterize.py
```

produces `art/body.png`, `art/entry.png`, `art/entry-awakened.png` and
`art/kit.png` from the game's own drawing functions. They are used in the
main README.

A live browser pass is still impossible in this sandbox: headless Edge fails
at Chromium's mojo IPC (`platform_channel.cc: Check failed: 拒绝访问`). The DOM
slot screen was previously smoke-tested through a document stub; the Gospel
logic is covered at the engine / recorder level.

### Files

| File | What it is |
| --- | --- |
| `current-save.json` | The running v20 save extracted from Edge |
| `extract-save.py`, `extract-log.py` | LevelDB save/log extractors |
| `render-art.js`, `rasterize.py` | Offline Canvas2D recorder and PNG rasterizer |
| `art/` | Body / entry / awakened entry / kit sheets |
| `test-v094.js` | 83-check node suite |
