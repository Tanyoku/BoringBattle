# Session 17 — 0.9.3 / save v20

This round:

1. **对战位 / battle slots** — the fixed duel / local / AI / free-for-all
   modes are replaced by a six-seat board. Empty seats are allowed; every
   seat has its own character, awakening switch, AI switch and team.
2. **Running-save balance** — the sample roster now carries the character
   numbers from the running save (`session17/current-save.json`), and the
   existing relic values already matched it.
3. **Character changes** — 波澜 (25-point base / 50 awakened pool, 20 s
   ultimate, 25 + 2 × energy per tick, both forms pierce and tick, only 镜海
   knocks back), 矢量之王 (awakened ultimate +2 dimensions, 76 px pulse) and
   品粪师 (56 px piercing laser with a 0.22 s tick).
4. **杏子曲奇 / Apricot Cookie** — a new general relic granting +40 %
   healing efficiency.

Everything lives in the parent project; this folder holds the extracted save,
the checks and the notes.

---

## 1. Battle slots

- Save field: `lobby.slots` — six entries, each
  `{ charId, awaken, ai, team, relicIds }`. `charId: ''` is an empty seat.
  `team` is `0` (solo) or `1–3` (allied).
- Lobby mode: `custom` is the main versus mode. `survival` (围猎) and
  `training` (木桩测试) keep their special rules.
- Engine: `Game.buildFighters()` has a custom branch. The first human seat
  becomes `f_p1`, the second `f_p2`; every other seat is AI. `teamGroups`
  maps each seat's team tag to a group; `hostileTeams()` treats two seats in
  the same group as allies and everything else as enemies.
- Win condition: last team standing. On the clock, the team with the highest
  combined remaining-health ratio wins. If the player's whole team falls the
  round ends immediately; an all-AI board is a spectator show with no early
  stop.
- Lobby UI: six slot cards with portrait, character picker, 觉醒 / AI
  switches, 单人 / 队 1–3 grouping and a clear button; a per-human-seat relic
  panel; summary rows for every team.

## 2. Running-save balance

The current save was read from Edge's localStorage (leveldb key
`boringfight.project.zh.v2`, version 19). Its meaningful character numbers
were folded into `sampleCharacters()`:

| Character | Running-save values |
| --- | --- |
| 末日浪人 | 220 HP; 断末斩 21 damage; 海啸斩 15 / 70 px / 130 speed; 五连无明 21; 送葬 range 500 |
| 品粪师 | normal 6 damage / 4 aps / 1000 range; 余臭 50 %; 大粪弹 range 4000; 粪射线 12 damage / 40 px / 2400 speed |
| 拳击手 | normal 8 damage / 4 aps / 250 range; 贴身闪 2.5 s |
| 新叶忍者 | 御剑加速 150 %; 五把飞刀 6 damage; 环绕飞刀 2; 大招 1 |
| 矢量之王 | normal 7 damage; pulse speed 3200; awakened normal 2 rays; passive amp 30 % |
| 波澜 | 剑影 11 damage |

The relic values in the save already matched the sample (重铁片 5 DR,
拆地证 6 DR, 春天芽 15 % CDR, etc.), so no relic number was changed. The
save's hand-made 放大镜 is kept as a player relic; the sample magnifier is
unchanged.

## 3. Character changes

### 波澜

| Rule | v20 |
| --- | --- |
| Unawakened pool | **25** (镜海 **50**) |
| Full pool | refreshes the ultimate |
| Ultimate cooldown | **20 s** (was 40) |
| Damage per tick | **25 + 2 × spent** (was 50 + 3 × spent) |
| Base wave | pierces bodies, ticks every 0.35 s, **no** knockback |
| 镜海 wave | pierces, ticks, **150 px** knockback |
| Size | 70 + 5 × spent (195 px at 25, 320 px at 50) |

### 矢量之王

- Awakened 矢量升维 adds **+2** dimensions (base still +1).
- 矢量脉冲 width **54 → 76 px** in both forms.

### 品粪师

- 粪射线 `projectilePierce` (the engine also recognises the laser by shape /
  slot for v19 saves); same target ticks every **0.22 s**.
- Size **40 → 56 px** (the old sample was 15 px; the running save had already
  grown it to 40).

### 杏子曲奇

- General relic, rare, `healBoost` **+40 %**.
- Applied inside `Game.heal()`: 10 points restore 14, overheal still capped by
  missing health.

## 4. Verification

### Static / headless

```
node session17/test-v21.js   →  ALL OK — 121 checks
```

Covers:

- v20 schema, six-seat board, empty seats, all-AI board, v19 → v20 migration
  from 大混战, the actual running save (`current-save.json`), cookie migration;
- 波澜 25 / 50 caps, full-pool refresh, 20 s / 25 + 2 × spent, base and 镜海
  pierce + tick + knockback, base wave not consumed;
- 矢量之王 +1 / +2 dimensions, 76 px pulse;
- 品粪师 56 px laser, pierce and multi-tick;
- 杏子曲奇 10 → 14, overheal cap, no relic = 10;
- custom engine teams, allies, per-seat awakening, AI seats, empty seats,
  last-team-standing, player-team wipe, all-AI continuation, timer ranking;
- `buildConfig()` for a four-seat 2v2, and the rendered six-card lobby markup.

### Browser

**A live browser pass was not possible in this environment.** Headless Edge
still fails at Chromium's mojo IPC:

```
[FATAL:mojo\public\cpp\platform\platform_channel.cc:187] Check failed: . : 拒绝访问。 (0x5)
```

so the CDP port never opens. The DOM-dependent slot markup was rendered
through a small `document` stub (`render()` with a fake `#battleSetupRoot`)
and checked for six cards / pickers / switches / team buttons; the battle
screen itself was exercised at the engine / HUD-data level only.

### Files

| File | What it is |
| --- | --- |
| `current-save.json` | The running save extracted from Edge localStorage |
| `test-v21.js` | 121-check node suite |
| `diff-save-default.txt`, `diff-normalized.txt` | Save vs sample diffs used to pick the balance values |
| `kits.txt` | Side-by-side kit dump for the six changed characters |
| `relics-dump.txt` | Save relic dump |
| `default-project.json`, `default-normalized.json`, `save-normalized.json` | Extraction artefacts |
