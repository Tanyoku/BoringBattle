# Session 20 — 0.9.5 / save v22

This round:

1. **Running save is the default** — extracted the newest v22 Edge save
   (`current-save.json`, updated 2026-11-30 21:10) and made it the shipped
   `sampleProject()`: the 4-filled-seat board on 平地, 300 s, no minions
   (末日浪人 player, awakened Vector AI on 队 2, Boxer + Bolan on 队 1),
   Space / C controls, Gospel's 3 s / 1 s awakened 圣井, 坚固护盾 and the
   save's own 放大镜.
2. **Reusable projectile 词条** — 矢量维数, 普攻弹道, 技能弹道 and 弹体穿透.
   Vector King, 袖珍脉冲 and the awakened +2 are now trait-driven through
   `Game.shotCount()`.
3. **Objective effect text** — generated for every normal / passive / skill /
   relic, shown in the editor, profile disclosure, relic cards and the
   searchable 技能效果表 codex.
4. **Vertical selection** — character editor roster (with search) and battle
   picker are vertical; sealed characters and relics go last.
5. **Practice preview** — a real-`Game` training match in the fighter editor
   with 木桩 / 杂兵, awaken toggle, pause and replay.
6. **First-run tutorial** — six spotlight steps through characters → picker →
   a simple 1v1; replay from 项目文件.
7. **UI pass** — `css/theme.css` layered over the existing studio styles.

---

## Save extraction

The Edge LevelDB snapshot was copied to `leveldb-snapshot/` and parsed with
`extract-save.py` (the same Snappy/LDB parser used in session 18). The newest
record is `003748.ldb`, version 22, `updatedAt = 1796044223094`. The resulting
`current-save.json` is 165 KB.

`diff-save.js` (run with the bundled Node) normalises both the save and
`sampleProject()` and prints the deep diff. After the v22 changes the only
remaining differences are `createdAt` / `updatedAt`; see
`diff-save-v22c.txt`.

## What changed in the data model

| Area | Change |
| --- | --- |
| `VERSION` | 21 → **22** |
| `DEFAULT_CONTROLS.p1` | jump `Space`, ultimate `KeyC` |
| `defaultLobby()` | newest save board, `arena_plain`, 300 s, no minions |
| `sampleProject().ui` | active fighter 矢量之王, active relic 坚固护盾 |
| `GOSPEL` | `wellCooldown: 3`, `wellAwakenCooldown: 1` |
| `relic_shieldsiphon` | default name **坚固护盾** |
| `relic_magnifier` | 常驻 +15 % 技能增幅 (save version) |
| `char_vector` | passive / ultimate / awakened ultimate carry `vectorDim` |
| `relic_pocketpulse` | `vectorDim: 1` instead of an engine special |
| `TRAITS` | `vectorDim`, `normalShots`, `skillShots`, `pierce` |
| `upgradeToV22()` | additive vector entries + old-default repairs |

## Engine

- `Game.shotCount(f, slot, base, mods)` is the one lane-count helper.
- `collectSources` accumulates `vectorDim` / `normalShots` / `skillShots`.
- `applyCastMods` handles `vectorDim`; the 矢量升维 branch now only owns the
  homing window and the rank-up event.
- Normal attacks use the shared lane count; vector normals still use one ray
  per dimension, and 普攻弹道 adds on top.
- Projectile, orbit and barrage skills all use the shared count.
- `弹体穿透` sets the same pierce path as the legacy `projectilePierce` flag.

## UI helpers

- `DATA.normalEffectText / skillEffectText / passiveEffectText / relicEffectText`
- `DATA.orderCharacters()` / `orderRelicsForMenu()` / `relicMenuState()`
- `SF.PracticePreview.mount / refresh / destroy / snapshot`
- `SF.Tutorial.maybeStart / start / restart / snapshot`

## Verification

All run from the parent project with the bundled Node:

```
node session20/smoke.js        → 119/119 OK
node session20/test-dom.js     → 34/34 OK
node session20/test-preview.js → 10/10 OK
node session20/test-boot.js    → 7/7 OK
```

The browser screenshot path is still blocked by Chromium's mojo IPC
(`platform_channel.cc: Check failed: 拒绝访问`). The UI is therefore verified
through the headless DOM markup assertions and the real-Engine preview test,
not a live screenshot.

## Files

| File | What it is |
| --- | --- |
| `current-save.json` | Newest v22 save extracted from Edge |
| `leveldb-snapshot/` | Copied LevelDB files |
| `extract-save.py`, `extract-log.py` | Save extractors |
| `diff-save.js`, `diff-save-v22c.txt` | Default-vs-save deep diff (2 timestamps only) |
| `smoke.js` | Data / engine / migration / effect-text checks |
| `test-dom.js` | Vertical roster, picker, codex and tutorial markup checks |
| `test-preview.js` | Real-Game practice preview checks |
| `test-boot.js` | `App.init()` startup check |
| `edge-dom.txt` | Chromium sandbox failure log |
| `无聊的格斗-0.9.5.zip` | Runnable packaged build (index + js + css + servers + docs) |
