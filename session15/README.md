# Session 15 — 0.9.20 / save v19

Four things this round:

1. **波澜 / Bolan** — a new fighter with her own **能量值 / energy** resource, a
   long-reach sword-shadow normal attack, enchanted 剑气, a short steam burst
   and an energy-scaling giant wave ultimate.
2. **镜海 / Mirror Sea** — 波澜's awakened form, with its own **立绘** that
   carries a mirrored second self.
3. **大混战 / Free-for-All** — a new battle mode with **2–5 fighters**, everyone
   hostile to everyone, last-one-standing rounds and placement standings.
4. Three relics: **潮信歌 / Tide Song** (波澜 exclusive), **腐烂水果 / Rotten
   Fruit** and **仙人球 / Cactus**.

Everything lives in the parent project; this folder holds the checks and the
figures. No existing save value is rewritten — the v18 → v19 migration only
appends content and defaults.

---

## 1. 波澜 / Bolan

### The resource

`能量值` is a **match-long resource on the fighter**, not a save field:

| Rule | Value |
| --- | --- |
| Pool | **0 – 50** |
| Every hit of the blade | **+1** (the 剑气 it fires does **not** bank energy) |
| 水瀑流朦 (Skill 2) | **+5** |
| 镜海 (awakened) | every gain **×2** |
| Full pool | **自动刷新大招**: the ultimate's cooldown drops to **0** |
| Shown as | one pip per point, **directly under the cooldown row** in the HUD |

The HUD row reads the live total (`能量值 12`, one lit pip per point), turns
brighter at **half a pool**, brighter again at **50** — where the ultimate
refreshes by itself and the screen announces `波塞冬之潮 · 已刷新` — and tags
itself `能量值 · 剑气` while 水花刀 is armed. The body itself shows the pool too: a
water ring under the feet that brightens with the pool, and one orbiting
droplet per 2.5 points (`R.drawBolanAura`).

### The kit

| Slot | Name | Behaviour |
| --- | --- | --- |
| Normal | **剑影** | Melee, **150 px** reach (岚's 快斩 is 62 px), 10 damage, 2 attacks/s, **shoots hostile projectiles down**. Banks +1 energy per hit. |
| Skill 1 | **水花刀** (9 s) | Enchants the blade: the **next 5** normal attacks each also launch one **剑气** crescent. The 剑气 carries **the normal attack's damage**, is not consumed by other projectiles, and dies only on a body or off-screen. |
| Skill 2 | **水瀑流朦** (4.5 s) | Steam burst: heal **20**, +**5** energy, **0.5 s** invincibility. It no longer touches the ultimate's cooldown. |
| Ultimate | **波塞冬之潮** (40 s) | Spends the **whole pool**. Size = **70 + 5 × spent**, damage = **50 + 3 × spent**. It **shoots down** hostile projectiles and cannot itself be shot down. Consumed by the first body in the base form. |

So the ultimate is a 70 px / 50 damage wave at 0 energy and a **320 px / 200**
damage wave at a full 50-point pool, and the HUD's energy row is the only thing
the player has to watch to know how big it will be. Because a full pool
refreshes the ultimate, reaching the cap always upgrades the very next cast.

### 镜海 / Mirror Sea (awakened)

| Slot | Awakened change |
| --- | --- |
| Passive | energy gain **×2** (still capped at 50) |
| Normal | reach **150 → 210 px** (the awakening layer rewrites `normal.range`) |
| Skill 1 | 剑气 **5 → 10** charges |
| Skill 2 | cooldown **4.5 → 2.25 s** (the awakening layer rewrites `cooldown`) |
| Ultimate | the wave **pierces bodies**, **knocks** the victim along its travel direction (150 px) and settles damage on the same target every **0.35 s** |

### Art

- **Battle body**: `js/render.js → drawTide()`, a new form **`tide` / 执浪者** in
  `DATA.FORMS`. Split coat, ebb-tide hair veil, pointed shoes, long katana.
- **立绘**: `js/entry-art.js → tideHero()`, registered in `FORM_HERO.tide`.
  The **镜海** version turns the palette to pale water, redraws the pool as a
  mirror line and draws a **flipped second self** half a step behind her.
- **剑气**: a new projectile shape **`qi`** (`DATA.PROJECTILE_SHAPES`, drawn by
  the `qi` branch of `R.drawProjectile`), reused by the normal enchant and the
  giant ultimate — only `size` changes.
- **Awakened body layer**: `awakenKindOf()` gains `mirror`, which adds the
  mirror shards, the chest water line and the pool ring.
- **HUD**: `.hud-bolan-energy` (pips + total) under the cooldown row.

## 2. 大混战 / Free-for-All

- **Mode id** `melee`. Lobby: `lobby.meleeCount` (**2–5**, default 3) and
  `lobby.meleeCharIds` (five seat ids, **seat 1 always mirrors
  `lobby.p1CharId`**).
- **Engine**: `buildFighters()` spawns `config.melee` seats with their own team
  tags (`ffa0…ffa4`), so the existing hostility rule (`teamA !== teamB`) makes
  everyone a target for everyone — damage, minions, projectiles, zones and AI
  targeting need no special case. Seats are spread evenly across the arena
  floor (`meleeSpawnPoints`) instead of sharing the four named spawn points.
- **Round end**: last fighter standing wins. A fighter's **placement** is
  recorded when it dies (`fighters.filter(!dead).length + 1`), the survivors are
  ranked by remaining health at `endMatch`, and the snapshot carries
  `standings` + `place` so the HUD and result card read the same numbers. If the
  player falls, the round ends immediately and records the player's placement.
  On the clock the healthiest survivor takes the round.
- **Lobby UI**: a `大混战` mode card, a **上阵人数** 2/3/4/5 segmented control, a
  melee lineup card listing every seat with its own picker (`data-pick-side="m0…m4"`),
  a rule line, and a melee summary row. Seat 1 is the player; the other seats
  auto-equip relics.
- **Battle UI**: the right column lists every rival with a health bar and a
  `#place` badge once eliminated, the sub-line reads `场上还剩 N / M 人`, edge
  markers point at off-screen rivals, the pause card lists every seat, and the
  result card prints the full standing with the player's row highlighted.

## 3. The relics

| Relic | Rarity | Effect | How it is implemented |
| --- | --- | --- | --- |
| **潮信歌** | legendary, 波澜 exclusive | using 水瀑流朦 also grants **20 shield** | `special: 'tideSong'`, read by `castBolanSteam()` |
| **腐烂水果** | rare, general | **命中敌方或被敌方命中时**: the enemy loses **10% attack speed / 20% move speed for 3 s** | `special: 'rottenFruit'`, one rule in `damageFighter` → `applyRottenFruit()` covers both halves |
| **仙人球** | common, general | **被敌方命中时**: **1 point** of damage back to the attacker | `special: 'cactus'` → `applyCactus()`; the prick uses `ignoreInvuln` so it lands through 向死而生's i-frames, and never re-triggers |

All three ship with drawn vector icons (`tide` / `fruit` / `cactus`, added to
`RELIC_ICON_PATHS` and to the auto-icon rules).

---

## Verification

### Static / headless (`test-v20.js`)

```
node session15/test-v20.js      →  ALL OK — 167 checks
```

Covers:

- **v19 schema and migration**: a stored v18 project keeps its HP, skill value,
  relic value and loadout while gaining 波澜, the three relics and the melee
  fields; re-normalising does not duplicate content; a hand-made 腐烂水果 is not
  duplicated; an unknown mode still falls back to `duel`.
- **波澜's kit**: energy from hits and its 50 cap, the full-pool automatic
  ultimate refresh (and that a pool already at the cap does not refresh twice),
  剑气 charged 5 times and gone
  on the sixth swing, 剑气 damage == normal damage, steam heal/energy/shield/
  invincibility/ultimate refund/cooldown, ultimate size and damage at 0 / 10 /
  25 / 50 energy, the pool spent and the 40 s cooldown, the wave flying out of the
  arena.
- **镜海**: identity, 210 reach, 2.25 s steam, ×2 energy, 10 剑气, piercing
  wave that ticks the same target more than once and knocks back.
- **The relics**: 潮信歌 shield, 腐烂水果 in both directions with a 3 s window,
  仙人球 reflect through i-frames, and no ping-pong loop with two cacti.
- **大混战**: five seats, five unique teams, everyone hostile, spread spawn
  positions on solid ground, first death placed last, last survivor wins, the
  player's fall ending the round with a placement, the clock ranking, two-seat
  melee, wild minions, snapshot fields, and a five-AI brawl that settles itself.
- **Lobby config**: `buildConfig()` produces a four-seat melee config with
  unique teams, a human seat 1 with the player's relic, AI seats with their
  difficulty, no `p2`, and the config can drive the engine.
- **Art**: `drawTide` idle/attack/awakened all draw finite geometry,
  `drawBolanAura` draws only when there is something to show, the `qi`
  projectile draws at 20/70/170, both 立绘 draw (the awakened one draws more
  because of the mirrored self), and the three new icon path strings parse as
  SVG path data.
- **AI**: a 波澜 AI casts 水花刀, 水瀑流朦 and the ultimate on its own and banks
  energy before spending it.

### What could **not** be verified in this environment

**A live browser run was not possible.** Headless Edge starts but its
multi-process IPC (mojo named pipes) is denied by the sandbox:

```
ERROR:crashpad_client_win.cc(457)] OpenProcess: 拒绝访问。 (0x5)
```

and the CDP port never opens (`--headless=new`, `--headless`, `--single-process`,
`--disable-breakpad` and legacy flags were all tried). Session 14 already
documented this failure mode; this session hit it for every launch.

Because of that:

- **The figures in this folder (`shot-*.png`) are not browser screenshots.** They are rendered
  **offline from the game's own drawing code**: `render-art.js` loads
  `data.js` / `render.js` / `entry-art.js` in node, draws into
  `canvas-recorder.js` (a Canvas2D shim that flattens the transform stack into
  absolute polygons), and `rasterize.py` paints those polygons with Pillow.
  Gradients are sampled to one colour and dashes/shadows/composite modes are
  ignored, so the figures are a faithful **geometry** check, not a pixel-exact
  preview of the live canvas (a real canvas has soft gradients and glow).
- **The DOM-dependent surfaces were reviewed but not exercised**: the melee
  lobby markup, the HUD energy row, the placement badges, the pause card and
  the melee result card are plain template strings in `battle-setup.js` /
  `battle.js`. They reuse the existing survival/spectator markup and the new CSS
  classes (`.hud-bolan-energy`, `.eh-seat`, `.eh-place`, `.melee-ranks`, …) were
  added; the v19 engine fields they read (`bolanEnergy`, `bolanMax`, `bolanQi`,
  `place`, `standings`) are covered by the tests.
- Run `session15/art-check.js` and `session15/browser-check-v20.js` on a machine
  where Chromium can start (see “Re-running the browser checks”).

### Re-running the browser checks

On a machine where Chromium can start:

1. Start the game server from the project root (`node server.js`, port 8765).
2. Run `node session15/browser-check-v20.js` — it starts its own headless Edge
   through `browser.js`, drives the real page over CDP, and writes
   `shot-lobby-melee.png`, `shot-battle-melee.png`, `shot-result-melee.png`,
   `shot-battle-duel-bolan.png` and `shot-art-sheet.png` next to itself.
   `node session15/art-check.js` writes the art contact sheet only.

## Rebuilding the figures

```
node   session15/render-art.js     → session15/art/*.json (recorder op lists)
python session15/rasterize.py      → session15/art/*.png
python session15/make-figures.py   → session15/shot-*.png (labelled figures)
```

`render-art.js` needs no browser: it loads the real `js/data.js`,
`js/util.js`, `js/render.js` and `js/entry-art.js` with a small DOM stub.

## Files in this folder

| File | What it is |
| --- | --- |
| `test-v20.js` | The 167-check node suite (save, kit, relics, melee, lobby, art, AI) |
| `canvas-recorder.js` | Offline Canvas2D recorder (transform flattening, Path2D subset) |
| `render-art.js` | Draws 波澜 / 镜海 / 剑气 / icons through the recorder |
| `rasterize.py` | Recorder JSON → PNG (Pillow) |
| `make-figures.py` | Composes the labelled README figures |
| `art-check.js` | Browser art contact sheet (needs a working Chromium) |
| `browser-check-v20.js` | Browser functional pass (needs a working Chromium) |
| `cdp-lib.js`, `browser.js` | Minimal CDP driver / Edge launcher for the above |
| `art/` | Recorder JSON + flat PNGs of the art sheets |
