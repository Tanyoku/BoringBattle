# Session 14 — 0.9.19 / save v18

Two changes:

1. **拳击手's 普攻 now has four different fist shadows** instead of one stamped
   image, and the normal attack rotates through them on every punch.
2. **斗蛐蛐 / AI vs AI** is a new battle mode where both seats are played by
   the AI, with a spectator HUD, ×2 fast-forward, per-seat AI difficulty and an
   optional auto-rematch.

Everything below lives in the parent project; this folder holds the checks and
the screenshots only.

---

## 1. Four 拳影 silhouettes

`js/render.js` gained a shared fist renderer:

| Variant | Name | Silhouette |
| --- | --- | --- |
| 0 | 直拳 | The original broad fist: taped wrist cuff, three knuckles, long pointed speed wake |
| 1 | 刺拳 | Long thin taped piston arm, narrow tall fist, four small knuckles stacked on the leading edge |
| 2 | 勾拳 | Bent wrist swung in from below, wide crescent smear behind the glove, three oversized knuckles |
| 3 | 上勾拳 | Fist tilted up with a rising trail, sparks and upward motion chevrons |

- `R.drawFistShadow(ctx, p, time, variant)` draws a projectile-sized fist (wake
  included); `R.drawPunchFist(ctx, r, color, variant)` is the compact version
  used by the melee 连打 burst, where the four overlapping fists of one swing
  each use a different silhouette.
- All four keep the same glove language (dark rim, leather gradient, knuckle
  bumps, thumb, tape band, white highlight) so they read as the same fighter's
  fist, and the awakened **极限人** draws the same four in champion gold.
- **Only the artwork changes.** Damage, size, speed, 150 px travel, 58 %
  transparency and the 32 px hitbox are identical across variants.

### Rotation

`js/engine.js` keeps `f.fistCycle` and calls `cycleFistVariant(f)` once per
normal attack (both the projectile branch and the melee branch). Attack 1 uses
variant 0, attack 2 variant 1, … attack 5 wraps to 0. The counter lives on the
fighter, so any replay (the Ronin's five-hit flurry, a fan of lanes) keeps
advancing the same cycle, and one fan of projectiles shares one variant because
it is one punch. A non-Boxer character using the fist shape stays on variant 0.

`fistVariant` is stored on the projectile and included in the network snapshot,
so an online guest draws the same four fists as the host.

## 2. 斗蛐蛐 / AI vs AI

- **Mode id**: `ai`. Lobby additions: `lobby.ai1Difficulty`,
  `lobby.ai2Difficulty` (easy / normal / hard, falling back to
  `lobby.difficulty`) and `lobby.aiAutoNext`. The save moves to **v18**;
  the migration is purely additive.
- **Lobby**: a fifth mode card (`斗蛐蛐 · AI 对战`), both combatant cards tagged
  **AI 01 / AI 02**, one difficulty select per seat, an **观战** switch for
  auto-rematch, the loadout tabs renamed **AI 1 / AI 2**, the header keybind
  button disabled, and every start button reading **开始观战**.
- **Engine**: `buildFighters` gives P1 `human: false` in ai mode (even if a
  caller passes `human: true`), and each fighter carries `aiDifficulty`, which
  `updateAI` prefers over the match-wide setting. `checkDeaths` names the seats
  (`AI 1 被击败` / `AI 2 被击败`).
- **Battle screen**: no key hints, both cooldown trays read **AUTO**, and a
  spectator bar shows `观战中`, the shortcut hints, `×1 / ×2 快进` and
  `自动连斗：开 / 关`.
- **Spectator controls**: `T` toggles ×2 (the accumulator runs more fixed 1/60 s
  steps per frame, the engine is untouched), `R` restarts the round,
  `Space / Esc` pause and resume; pause opens a card that lists both AI seats
  and their remaining health instead of a key grid.
- **Result card**: names the winning AI, highlights its column with ✦ and shows
  both score lines (damage dealt / taken, hits, casts, remaining health).
  Auto-rematch counts down five wall-clock seconds, then starts the next round
  with the same two AIs and spectator settings.

---

## Verification

### Static / headless (`test-v19.js`)

```
node session14/test-v19.js      →  ALL OK — 86 checks
```

Covers the v18 schema and v17 → v18 normalisation, all four silhouettes (each
draws, all coordinates finite, has knuckles + thumb, every pair differs), the
melee glove variants, the 0…3 → 0 rotation, artwork-only invariance, melee swing
cycling, the two-AI engine (both AIs fight to a result on their own, seat
difficulty labels, death reasons, timeout rule, difficulty not baked into
damage) and the lobby `buildConfig()` output for ai vs duel.

### Browser (`browser-check-v19.js`)

```
node session14/browser-check-v19.js   →  ALL OK — 74 checks
```

Recorded output: `browser-check-v19.log`. The check boots the real page against
`http://127.0.0.1:8765`, clears localStorage, verifies the rail version and v18
save, draws the four-fist art sheet, walks the 斗蛐蛐 lobby, starts an AI match,
lets it fight with no input, stages one of each silhouette for a screenshot,
exercises the speed / pause / Esc / T / auto-rematch paths, checks the AI result
card, and confirms duel mode still has a human P1, key hints and the four-fist
rotation.

The recorded run is from the final functional build. The only edits after it
were a comment, the entry-art version header, an unused helper removal, a
picker title string, the FX time-scale simplification in `tick` (×1 in every
mode except the 斗蛐蛐 fast-forward) and doc text — all syntax-checked, and the
node suite was re-run afterwards (86/86).

### Screenshots

| File | What it shows |
| --- | --- |
| `shot-fist-variants.png` | The four silhouettes in red (base) and gold (awakened) |
| `shot-battle-fist-variants.png` | The four silhouettes rendered in a live 斗蛐蛐 round |
| `shot-lobby-ai.png` | Battle Setup in 斗蛐蛐 mode |
| `shot-lobby-ai-options.png` | Per-seat difficulty, 自动连斗, 小兵干扰 |
| `shot-entry-ai.png` | Countdown splash tagged AI 1 / AI 2 |
| `shot-battle-ai.png` | A live AI vs AI match with the spectator HUD |
| `shot-pause-ai.png` | Spectator pause card |
| `shot-result-ai.png` | 斗蛐蛐 result card with both score lines |
| `shot-entry-duel.png` | Duel regression: P1 · 玩家 拳击手 vs 对手 末日浪人 |

## Notes for re-running the browser check

1. Start the game server from the project root (`node server.js`, port 8765).
2. Start a headless Edge with a debug port:
   `msedge --headless=new --remote-debugging-port=9444 --user-data-dir=<temp dir> about:blank`
3. Run `node session14/browser-check-v19.js` (it looks for a page whose URL
   contains `index.html`, then navigates to the game itself).

If the environment blocks Chromium's IPC (the sandbox can deny the named pipes
Chromium uses for its child processes — `mojo ... platform_channel.cc: Check
failed: 拒绝访问`), the browser step cannot run even though the page is fine; the
node suite and `node --check` still cover the code.
