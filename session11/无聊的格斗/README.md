# Boring Fight

A browser tool for building side-view fighting games. Draw a stage, shape a character, equip relics, and fight.

Everything you edit is saved locally; projects can be exported as `.json` backups or shared with others.

> **Current build: 0.9.18.** This update adds the **Boxer**, gives every open fighter an **awakened name and identity**, redraws the awakened splash art for those names, and makes the countdown portraits slide in and out much faster. The Boxer's normal attack now throws a **semi-transparent 拳影 / fist shadow** projectile that fades after 150 px instead of hitting instantly in melee. The save structure moves to **v17**; the v15 → v17 migration is additive, and the only targeted rewrite is an untouched old Boxer normal attack (edited ones are left alone).

![Project overview](screenshots/final-overview.png)

| Stage | Character |
| --- | --- |
| ![Stage editor](screenshots/final-arena.png) | ![Character editor](screenshots/final-fighters.png) |

| Relics | Battle Setup |
| --- | --- |
| ![Relic editor](screenshots/final-relics.png) | ![Battle screen](screenshots/final-lobby.png) |

| Duel | Training Dummy |
| --- | --- |
| ![Battle](screenshots/final-game.png) | ![Training Dummy](screenshots/final-training.png) |

## Launch

### With Node.js: start server.js

Double-click **`start-game.bat`**. The script starts the local server, then opens
`http://127.0.0.1:8765/`.

You can also start it manually: open PowerShell in this folder and run

```powershell
node server.js
```

Then open `http://127.0.0.1:8765/`.

If double-clicking does nothing, run **`check-environment.bat`** first. It reports whether `node` is installed, which Python version is available, whether `server.js` has syntax errors, and whether port 8765 is taken. Common problems:

- **Node.js is not installed.** Install the [Node.js LTS](https://nodejs.org/en) build, keep the default options during setup, then reopen the folder and try again.
- **`'node' is not recognized`.** Node is not on your PATH. Reinstall and tick **Add to PATH**.
- **`EADDRINUSE`.** Port 8765 is already in use. Close the previous server window, or run `$env:PORT=8877; node server.js` in PowerShell.
- **Double-clicking `server.js` only opens it in an editor.** It does not start the service; run it through the `.bat` file or the command line.
- **Friends on your LAN cannot connect.** Allow Node through Windows Firewall for **Private networks**, and give them the `http://192.168.x.x:8765/` address printed in the launcher window.

### Without Node.js: run the same room service with Python

The project includes a Python version with the same features. It uses only the standard library, so no `pip install` is needed.

Double-click **`start-python-server.bat`**. It looks for Python 3, starts
`server.py`, then opens `http://127.0.0.1:8765/`.

You can also run it manually:

```powershell
python server.py
```

Python 3.8 or newer is required. The Python version offers the same room codes, WebRTC signaling, and static file serving as
`server.js`; players still connect directly through browser WebRTC.

Common Python problems:

- **Python was not found.** Install Python 3.8+ from [python.org](https://www.python.org/downloads/windows/) and tick **Add Python to PATH** during setup.
- **`python` opens the Microsoft Store or the wrong version.** Run `py -3 server.py`, or reinstall Python with the PATH option enabled.
- **Port 8765 is busy.** Close the previous server, or run `$env:PORT=8877; python server.py` in PowerShell.
- **A missing module is reported.** This should not happen: both server scripts need only their language's standard library, and the Python server uses no third-party packages.

> Only the host needs to run one service (`server.js` or `server.py`) for online play. Challengers do not need Node or Python; they just open the LAN address the host prints. The service only issues room codes and exchanges WebRTC handshakes. Match data travels over a peer-to-peer connection between browsers. The same Wi-Fi needs no port forwarding; playing over the internet needs a public server or a tunnel.

### Offline

Open `index.html` directly. Solo and local two-player work; online play needs one of the local services above.

> A recent Edge or Chrome is recommended. The game is keyboard-only and does not support touch controls.

## Stage

- Brush, rectangle, eraser, and 1×1 / 2×2 / 3×3 brushes, with undo / redo and spawn placement.
- Six starter stages: the three original gimmick stages (断顶楼 / 黄昏庭院 / 废弃工厂) plus three deliberately plain ones — **平地** (one flat strip of ordinary ground), **台阶** (ordinary ground stacked into three steps) and **跳板场** (ordinary ground plus destructible jump pads, nothing else).
- Multiple stages, duplicate / delete stage, and three background moods: Broken Roof, Twilight Courtyard, Abandoned Foundry.
- Custom ground materials: solid / one-way, destructible or not, surface color, edge glow.
  - **普通的地** (ordinary ground): plain, solid, and indestructible — it can never be cleared by terrain break.
  - **跳板** (jump pad): a destructible bounce pad. Terrain break can smash it, leaving a gap.
  - **旧石板** (old slab): the original destructible stone floor.
- Each material can carry one trait that really affects combat:
  - Revive: slowly restores health while standing on it.
  - Burning Spikes: deals damage on contact.
  - Bounce: launches you high when you land on it.
  - Ice: low friction.
  - Sticky: movement slows down.
  - Conveyor: constantly pushes you to one side.
  - Updraft: lifts you upward.
  - Destructible marker: cleared by terrain break.
- Spawn points `P1 / P2 / E2 / E3` decide where fighters start in Duel, Hunt, and local versus.

## Character

Each character can be tuned separately:

- Name, title, bio, file number, style tags, main / accent colors.
- Eight body types: Bladebearer, Boneless, Stoneback, Cloaked, Filth Taster, Ronin, Vector, Boxer.
- **Body size**: changes both the visuals and the hitbox.
- Max health, move speed, jump height, jump interval. The default roster now sits around **300 HP** each, and newly created characters start at 300 HP.
- **Unlimited air jumps**, limited only by the jump interval.
- **Left / right / down blink**: one shared distance, invincibility window, and enable toggle, with an **independent cooldown for each direction**. Using one blink does not lock the other two. Down is no longer a fast fall — it is the third blink direction.
- Normal attack: on / off, melee / ranged, damage, attack speed, range, knockback.
- **Projectile settings** (ranged normal attack and projectile skills): projectile count, speed, shape, and size.
  - **Projectile size** is 4–200 px and is set per attack, so every character can have its own projectile sizes. The size drives both the drawing and the hitbox radius.
- Passive: trigger timing (always on, on start, on hit, on being hit, on kill, on cast, interval) + up to 6 modifiers.
- Skill 1 / Skill 2 / Ultimate: each has its own name, type, form, cooldown, power, range, and up to 6 modifiers.
- **Seal**: the **基础** tab has a **封存角色** switch. A sealed character stays in the project and remains fully editable, but it is left out of the battle character picker until it is unsealed. **岚 / 蚀 / 砾 / 鸢 are sealed by default in this build**; the picker shows them greyed out with a lock badge, and the seal switch is the only place to bring them back.
- **Awakening**: the **觉醒** tab is a second layer for every skill (normal attack, Skill 1, Skill 2, Ultimate, passive). For each one you can add extra traits and rewrite its numbers. The base skill is never modified — see the Awakening section below.
- Global bindings can be rebound for P1 / P2 in Battle Setup or the character editor.

> **Characters without a normal attack**: turn off the normal attack, then put **Contact Damage** in an always-on passive. The character will deal damage by body contact.

### Skill forms

Projectile, melee, dash, ring, buff, heal, field, **orbiting projectiles**, **edge knives**, **five-hit normal flurry**, **blink-storm**, **vector pulse**.

- **Orbiting projectiles**: orbit the caster for a while, then fly out one by one toward the facing direction. The orbiting blades also hit and are consumed; Newleaf Ninja has a wider orbit and noticeably longer knives.
- **Edge knives**: continuously spawn projectiles from the edges of the map, flying toward the nearest enemy. Each barrage skill chooses **场地四周** (all four edges) or **仅屏幕上方** (top of the screen only); the Newleaf Ninja's ultimate uses the top.
- **Five-hit normal flurry**: replays the character's normal attack five times in one second. Each replay counts as a real normal attack, so its passive, on-hit effects and built-in movement all trigger.
- **Blink-storm**: locks the living enemy with the lowest remaining health, then repeatedly blinks through them for a fixed duration. The lock follows a new lowest-health target if it changes mid-ultimate.
- **Vector pulse**: unfolds a very fast, very wide beam to its full length, then keeps it on the field for a short while. The beam cannot be shot down, is not consumed by hitting an enemy, damages the same target on an internal cooldown, and knocks the victim along the beam's own direction. The character editor only offers this shape to the Vector King (and to a copy that keeps his mechanics).
- **Five-hit normal flurry** and **blink-storm** are the Doomsday Ronin's signature shapes; the character editor only offers them to him (and to a copy that keeps his mechanics).
- **Chip damage**: attacks that hit many times per second (the orbiting blades, the barrage knives) deal damage but **never** apply hitstun or knockback. Without this rule a knife storm would refresh the 0.14 s hitstun faster than it expires and leave the victim unable to move or act for the whole attack. Chip hits still flash, show damage numbers, and respect the project's hit-invincibility setting.
- Projectile count fans out in an arc; shapes include orb, knife, shuriken, long arrow, star, **fist shadow / 拳影**, filth lump, thick beam, and vector ray.

### Default characters

| Character | Profile |
| --- | --- |
| **Lan** | Quick Blade. Runs fast, strikes fast. |
| **Shi** | Boneless. No normal attack; deals damage by touch. |
| **Li** | Stoneback. A giant hauling stone. Slow, heavy hits, can break floors. |
| **Yuan** | String Walker. Snags enemies with a line, then retreats. |
| **Newleaf Ninja** | Knife thrower from the mountains. Fights with throwing knives and sword control. |
| **品粪师** | A man who is not bothered by what everyone else finds disgusting. Throws slow filth, stacks damage over time, and grins through it. |
| **末日浪人** | A samurai at the end of the world, waiting for a decent death. Long, wide, slow slashes; a five-hit flurry; and a 7-second blink-storm that hunts the weakest enemy. |
| **矢量之王** | Everything has a direction. A ranged geometric duelist whose normal rays multiply every time he raises his own dimension. |
| **拳击手** | A champion who was tricked into drugs and lost the life he could have had. Fights with a very fast rush of fist-shaped 拳影 projectiles; survives by healing on every hit he takes; awakens as **极限人**. |

> **This build seals the four original fighters — 岚, 蚀, 砾 and 鸢.** They remain in the project, keep their profiles and can be edited or unsealed at any time, but the battle character picker lists them as locked and refuses to select them. The two starter loadouts now use 新叶忍者 versus 末日浪人, and the default Hunt squad is 品粪师 + 矢量之王. The four sealed fighters are also the only ones whose awakening kits are not reachable until they are unsealed.

**品粪师**'s passive **余臭** turns 30% of every attack's damage into a shield-ignoring damage-over-time effect over 2.5 seconds. It ticks every 0.5 seconds, and each tick is rounded **up** to at least 1 point, so the passive always shows up in the damage numbers and in the Training Dummy panel. The damage over time also keeps ticking on the training dummy. DoT ticks never grant hit invincibility or hitstun, so a stack of echoes cannot make the target immune to his own throws. His normal throw is slow but has a fast attack rate; **大粪弹** is a huge green lump that makes the target take 150% damage-over-time for 2.5 seconds; **粪射线** is a thick, fast, low-damage laser on a short cooldown. **潜能爆发** grants 10 seconds of +50% attack speed and doubled skill-cooldown recovery, turns 大粪弹 into three projectiles, and makes 粪射线 faster and thicker. For those 10 seconds he carries an obvious toxic aura, a green ground puddle, rising bubbles, orbiting flies and a green battlefield wash, plus a **潜能爆发** HUD chip, so the buff is visible at a glance.

**Newleaf Ninja**'s normal attack is a fast throwing knife. Skill 1, **Five Knives**, fans five knives forward for 6 damage each on a 3-second cooldown; **several can hit the same target at once and their damage stacks; one hit does not make the other knives disappear**. Skill 2, **Orbiting Knives**, summons 30 knives to orbit for 1.3 seconds on a 7-second cooldown, 3 damage per blade; **the orbiting blades also hit, and touching one costs health and consumes that knife**, after which the remaining knives fly out one by one. The Ultimate, **One Hundred Fifty Knives**, summons one knife from the **top of the screen** every 0.05 seconds for 7.5 seconds, 150 in total, 3 damage each; the knives no longer come in from all four edges. The orbited blades and the ultimate's knives are chip damage: they never stagger or knock the target back, so being caught in a knife storm costs health but the victim can always keep moving, jumping, and fighting back. The passive **Sword Acceleration** raises move speed after each skill cast, and now shows a strong green wind aura, dense afterimages, a **御剑加速** HUD chip and a burst of leaves so the buff is easy to see.

**末日浪人**'s passive **向死而生** grants 0.5 seconds of invincibility on every normal attack, and **all of his attacks destroy hostile projectiles**. His normal attack, **断末斩**, is a very long and tall slash with high damage and a very slow attack rate; after each swing he blinks forward for about one third of a left/right blink. Skill 1, **海啸斩**, sends a huge, slow wave that only disappears when it hits an enemy or leaves the screen; it destroys projectiles on contact and cannot be shot down. Skill 2, **五连无明**, replays the normal attack five times in one second (each replay still gives the passive invincibility and the forward step). The Ultimate, **七十五次送葬**, locks the living enemy with the lowest remaining health for 7 seconds and performs 75 blink-slashes (one every 0.093 seconds, 1 damage each), re-locking if the lowest-health enemy changes. **Each slash enters from a random bearing around the locked enemy — above, below, or any diagonal, not only in front of or behind it — from 340 px out, and cuts straight through the target for 680 px.** During the ultimate he takes 80% less damage and can still move, jump, use skills and normal attacks normally. His exclusive relic, **八爪鱼干 / Dried Octopus**, creates a ghost mirrored through the locked enemy for the duration of the ultimate, giving enemy AI a second silhouette to misread.

**矢量之王**'s passive **矢量维数 / Vector Dimension** starts at 1 and permanently gains +1 every time he casts his ultimate. The counter is shown under his cooldown tray as **矢量维数 ×N**. Every dimension adds one parallel ray to his normal attack and each ray settles its own damage, so dimension 2 doubles his normal-attack DPS and dimension 3 triples it. His normal attack, **矢量射线**, is a medium-speed, medium-rate, medium-damage vector ray whose configured range is longer than the stage; the ray **can be shot down**. Skill 1, **矢量脉冲**, unfolds a 54-px-wide beam at 4600 px/s and keeps it on the field for 0.75 seconds on an 8-second cooldown. The beam cannot be shot down, does not disappear when it touches an enemy, hits the same target at most once every 0.24 seconds (12 damage per tick), and knocks the victim **along the beam's direction**. Skill 2, **矢量加护**, grants +50% move speed for 2 seconds and a 40-point shield on a 6.5-second cooldown. The Ultimate, **矢量升维**, adds one dimension and opens a 10-second window (24-second cooldown) in which every normal-attack ray that has flown for 0.34 seconds without hitting anything turns once to face an enemy. His exclusive relic, **袖珍脉冲 / Pocket Pulse**, starts him at dimension 2. The general relic **便携式液氮 / Portable Liquid Nitrogen** cuts ultimate cooldown by 30%.

**拳击手 / The Boxer** is a rush fighter whose normal attack now throws a **拳影 / fist shadow**. Each punch still nudges him a short step forward, but the damage is carried by a **semi-transparent** fist-shaped projectile: it is about **half the size** of the Ronin's normal slash (32 px radius), flies at 720 px/s, travels **150 px forward and then vanishes**, and is thrown on a very fast 6 attacks/s clock. Its damage is ordinary (6), hits are **chip damage** so the target is never locked in hitstun, the 拳影 **cannot shoot down other projectiles**, and it **can itself be shot down** because it is a real projectile. The old instant melee hitbox is gone; if the fist shadow misses or fades before reaching the enemy, nothing is damaged. His passive, **杀死命运 / Kill Fate**, restores **1 HP every time he is attacked, whether or not that attack deals damage**, and adds extra normal-attack speed equal to the missing-health ratio (up to +100% at 1 HP). Skill 1, **潜能爆发 / Potential Burst**, gives **+300% attack speed for 4 seconds** on a 10-second cooldown. Skill 2, **贴身闪 / Close Step**, turns toward the nearest enemy — wherever that enemy is — and blinks 150 px that way on a 4.5-second cooldown. The Ultimate, **无终连打 / Endless Rush**, runs for 10 seconds on a 34-second cooldown: the drawn 拳影 grows (its 32 px hitbox, 6 damage and 150 px travel are unchanged) and he recovers **150 HP gradually over the ten seconds**. His exclusive relic, **旧相片 / Old Photo**, gives damage reduction equal to **half of the missing-health ratio** (25% at half health, 50% at 1 HP), applied as its own multiplier.

His awakened form is **极限人 / The Limit**. The passive also grants **2 shield every time he is attacked**, 潜能爆发 reaches **+500% attack speed**, and the ultimate adds **+30% move speed for its 10 seconds**. The awakened normal attack also draws larger fists permanently.

## Awakening

Every character owns an **awakening** layer, edited in **Character → 觉醒**. It is the character's second form: extra words and rewritten numbers for the same kit.

- **Five sub-tabs**: normal attack, Skill 1, Skill 2, Ultimate and passive. Each carries its own changes.
- **Rewrite numbers** — for a skill you can set damage, cooldown and range; projectile skills also expose projectile count; the normal attack exposes damage, attack speed, range and knockback. The base value is shown next to the field (`基础 6`), a changed one is tagged **已改写**, **↺** restores the base value, and **清空这一项的觉醒** clears the whole slot.
- **Add traits** — each slot can carry up to 6 awakening-only traits on top of its base traits. They are edited exactly like normal traits (value + duration).
- **Nothing is destructive**: awakening never edits the base skill. The engine derives an awakened copy of the character when a match starts, so leaving Hunt restores the original kit.
- **Per-character switch**: the 觉醒 tab has an enable switch. A character with the switch off never awakens; a character with no awakening changes stays base.
- **Hunt awakens only the hunted side**: 围猎 / Hunt turns awakening on for the player — the side being hunted — while the hunters keep their base kits. Other modes use **Battle Setup → 觉醒状态** with three choices: **自动** (Hunt player only, everything else off — the default), **开启** (in Hunt the player only; in Duel / Local Versus both sides), and **关闭** (never).
- **Awakened identity**: an awakened fighter uses its own **name, title and bio**, edited in Character → 觉醒 → 觉醒身份. The base identity is never rewritten. Presets: **新叶忍者 → 枯影** (“平静地用飞刀埋葬”), **品粪师 → 欲望主厨** (“人类有三大欲望…”), **末日浪人 → 最后剑豪** (“我拒绝了结束”), **矢量之王 → 相位神** (“↑↑↓↓←→←→”), **拳击手 → 极限人** (“纵横世界的花海，他最为热爱。”).
- **In battle**: an awakened fighter carries a **觉醒** tag next to the name, a rune ring under the feet and a slowly turning diamond above the head, and the mode badge reads **围猎 · 觉醒** / **决斗 · 觉醒**. Hunters never awaken in Hunt, so their cards and kits stay base. The training dummy never awakens.
- Sealed characters keep their awakening settings; unsealing them brings the awakened version back with them.

Default awakening kits (all editable):

| Character | Awakening highlights |
| --- | --- |
| **岚** | normal 9→12 + normal lifesteal; 突进斩 17→24 + longer invulnerability; 风刃 23→30 + burn; 千刃斩 36→46 + amp |
| **蚀** | more contact damage and max health; 碰触 12→16 + slow; 脱壳 38→54 + heal; 黑水 42→54 + DoT vulnerability |
| **砾** | 重拳 20→26 + terrain break; 20% thorns; 裂地 27→36; 石墙 58→76 + heal; 山崩 48→62 + extra range |
| **鸢** | 牵线 7→10 / 2.2 aps; on-hit speed boost; 缠线 13→18 + range; 后跳 10→16 + speed; 羽毛雨 15→21 + amp |
| **新叶忍者 → 枯影** | 飞刀 9→12 + lifesteal; +12% cooldown refund on cast; 五把飞刀 6→8 + amp; 环绕飞刀 3→4 + amp; 一百五十把飞刀 150→180 knives, 3→4 damage |
| **品粪师 → 欲望主厨** | 扔粪 5→7; +8% power / +1.5 regen; 大粪弹 12→18 + burn; 粪射线 7→10 + range; 潜能爆发 grants a 40 shield |
| **末日浪人 → 最后剑豪** | 断末斩 26→32 / faster + longer invincibility; +8% move speed / 15% thorns; 海啸斩 55→70 + amp; 五连无明 26→32 + cooldown refund; 送葬 1→2 + speed during the ultimate |
| **矢量之王 → 相位神** | 射线 8→10 + lifesteal; +8% cooldown reduction; 矢量脉冲 12→15 + longer beam; 矢量加护 40→55 + damage reduction; 升维 also grants attack speed |
| **拳击手 → 极限人** | 被动 also grants 2 shield per incoming attack; 潜能爆发 +300%→+500%; 无终连打 also grants +30% move speed; normal punch image permanently larger |

## Entry Portraits

Every fighter owns a large entry portrait, drawn from the same character data as the in-match body. The art keeps the game's flat geometric language but turns the figure into a three-quarter view with a near side and a far side, a foreshortened weapon arm, a cast shadow and layered background planes, in the spirit of a Slay the Spire character-select splash.

- **Countdown entrance**: when a match starts, the player's portrait slides in from the left and the opponent's portrait slides in from the right. Hunt lines up the whole hunter squad on the right, with each later hunter slightly smaller and further in. The slide now takes about **0.2 s** (it was 0.62 s) and the exit about **0.15 s**, so the countdown spends almost all of its time showing the finished artwork; the top HUD fades out for the countdown and returns when the portraits clear after `开打`.
- **What the portrait shows**: the fighter number (`叶 / 05`), the P1 / opponent / hunter tag, name, title, a character-colour rule, and — for an awakened fighter — a glowing **觉醒形态** badge.
- **Eight body types** each get their own composition (bladebearer, boneless, stoneback, cloaked, filth, ronin, vector, boxer); a character's colours, weapon type and projectile style select the props. Custom fighters therefore get a portrait too, with no extra save fields.
- **Awakened forms** appear in the entry portrait, the battle body, HUD portraits and the Battle Setup cards. They are redrawn around the awakened identity, not just the old body with a new label:
  - **新叶忍者 → 枯影** — the green palette drains to autumn shadow, a torn dark cloak and hood swallow the silhouette, the blade wings droop like dead branches, dead leaves fall from a withered crown, one pale mask eye remains.
  - **品粪师 → 欲望主厨** — the work coat turns banquet brown, the apron becomes pristine white, gold replaces toxic green, a cutlery crown sits over the toque, and three desire orbs (appetite, lust, dominion) circle the figure among gold plates and steam.
  - **末日浪人 → 最后剑豪** — the burning orange turns cold slate and bone-white, the straw hat goes dark lacquer, seven spectral katana fan out behind the shoulders, and a cracked halo replaces the bonfire.
  - **矢量之王 → 相位神** — the purple duelist resolves into a white-cyan phase body, three offset phase outlines flicker behind it, scan-line glitches cross the chest, and the command string `↑↑↓↓←→←→` hangs above a brighter arrow crown.
  - **拳击手 → 极限人** — the dim club ring becomes a flower sea; the gloves turn from red leather to champion gold, a flower crown and champion belt appear, the eyes close, and petals drift through the spotlight.
- **Where it shows**: the character editor's large preview switches to the awakened form while the **觉醒** tab is open (with an **觉醒形态** badge); Battle Setup cards use the awakened name, title and portrait whenever the match turns awakening on; a sealed character never shows an awakened form until it is unsealed.
- **Additive save**: the project moves to **v17**, but a 0.9.17 project keeps every HP, skill, awakening number, relic and loadout. The update only adds the Boxer, his relic and the awakened identity fields when they are empty, and upgrades an **untouched** old melee Boxer normal to 拳影; a Boxer normal the player already edited is left alone.

| Countdown entry (awakened duel) | Hunt squad entry |
| --- | --- |
| ![Duel entry portraits](session11/shot-entry-duel-awakened.png) | ![Hunt entry portraits](session11/shot-entry-hunt.png) |

| Boxer awakened editor preview | 极限人's enlarged 拳影 |
| --- | --- |
| ![Boxer awakened preview](session11/shot-editor-awaken-boxer.png) | ![Boxer ultimate 拳影](session11/shot-battle-boxer-ult.png) |

| Awakened roster names in Battle Setup | Boxer's base 拳影 |
| --- | --- |
| ![Awakened lobby](session11/shot-lobby-awakened.png) | ![Boxer base 拳影](session11/shot-battle-boxer-base.png) |

| Boxer entry portrait | 极限人 entry portrait |
| --- | --- |
| ![Boxer base portrait](session11/shot-portrait-boxer-base.png) | ![Boxer awakened portrait](session11/shot-portrait-boxer-awakened.png) |

## Training Dummy

It is a static post for damage testing. It does not move, attack, or die.

Ways to enter:

1. Click **Training Dummy** in the top-right of **Character**.
2. Or switch the rule to **Training Dummy** in **Battle Setup**, then start.

The bottom of the screen shows live numbers:

- **Current DPS**: the last 5-second damage window.
- **Average DPS**: from the start of the match to now.
- **Peak DPS**: the highest window recorded in this test.
- **Total damage**, **hit count**, **largest single hit**.
- **Skill damage share**: how much normal attack, Skill 1, Skill 2, and Ultimate each contributed.

The dummy has no hit-invincibility frames, so every knife and every damage tick counts. Click **Reset** on the panel to clear damage, cooldowns, and position and start over.

## Relics

- Create relics freely: name, ID, rarity (Common / Rare / Epic / Legendary), glyph, color, description.
- **Icons**: a relic can pick a drawn vector icon (**放大镜 / 羽毛 / 铁片 / 沙漏 / 铃铛 / 磁石 / 拳套 / 灯 / 鞋 / 线轴 / 芽 / 八爪鱼 / 脉冲 / 流星 / 护盾 / 齿轮 / 符纹 / 雪花 / 旧相片 …**) in the relic editor. The icon is used on the relic card, in the loadout slot / relic library and on the battle HUD relic pips. **自动** keeps the glyph but matches an icon by name or ID first — a relic named **放大镜** (or `relic_magnifier`) automatically shows the magnifier icon, including a relic the player created before this update, without renaming or duplicating it.
- Each relic has its own trigger timing and up to 3 passive modifiers.
- You can assign an **owner character**. An exclusive relic only appears in that character's equip list.
- **The old non-exclusive relics are still sealed for this build.** They stay in the project and can be edited, but the battle loadout does not list them. Use the **暂时封存** switch in the relic editor to seal / unseal a relic. The general relics below ship unsealed and are available to every character.
- Each character can equip up to three relics. Relic lights on the stage follow the carrier.
- Every default character has one exclusive relic:
  - Lan: **Swift Boots** (move speed + attack speed)
  - Shi: **Soft Pad** (max health + contact damage)
  - Li: **Demolition Permit** (skill power + damage reduction)
  - Yuan: **Spool** (attack speed + health regen)
  - Newleaf Ninja: **Spring Bud** (Sword Acceleration also cuts every skill cooldown by 15%)
  - 品粪师: **回环之物 / Loopback** (while his ultimate is active, 50% of all damage-over-time he deals is converted to healing, rounded up per tick)
  - 末日浪人: **八爪鱼干 / Dried Octopus** (during the ultimate, a mirrored ghost appears opposite the locked enemy to confuse enemy AI)
  - 矢量之王: **袖珍脉冲 / Pocket Pulse** (initial vector dimension +1, so he opens at dimension 2)
  - 拳击手: **旧相片 / Old Photo** (damage reduction equal to half of the missing-health ratio: 25% at half health, 50% at 1 HP; its own multiplier)
- General relics, usable by anyone:
  - **鸟毛 / Bird Feather**: +20 % move speed, always on.
  - **奥义流星 / Meteor**: every skill cast fires one small 5-damage meteor in a straight line at the nearest enemy. Dash is not a skill and does not fire it.
  - **护盾吸取 / Shield Siphon**: while the carrier still has any shield, incoming damage is reduced by a flat 30 %. It is checked before the hit eats the shield, and it stacks with the normal damage-reduction curve.
  - **折扣券 / Discount Coupon**: the skill that was just cast immediately gets 10 % of its own base cooldown back. It stacks with cooldown reduction such as Spring Bud.
  - **锈蚀活塞 / Rusted Piston**: +40 % attack speed, but every normal attack costs the carrier 5 HP. That self-damage **ignores invincibility** and is still reduced by damage reduction / shield-gated damage reduction. It cannot kill its owner.
  - **血符纹 / Blood Rune**: every skill cast restores 4 HP. Blink is a movement action, not a skill, so it does not heal.
  - **便携式液氮 / Portable Liquid Nitrogen**: ultimate cooldown -30%. It multiplies with general cooldown reduction rather than stacking with it.
  - **放大镜 / Magnifier** (rare, v15): on hit, the target takes **+25% damage over time** for 3 seconds. It pairs with 品粪师's 余臭 and any DoT build. A stored project that already owns a relic named 放大镜 keeps its own effect and simply gains the magnifier icon; the sample 放大镜 only joins projects that do not have one.

## Rules

- **Duel**: defeat your opponent; when the timer ends, the higher health percentage wins.
- **Hunt**: face 2–3 characters while minions keep arriving from both sides. Defeat every character, or survive until the timer ends. **Hunt is the awakened mode for the hunted side**: only the player starts in the awakened state, using the traits and numbers from Character → 觉醒; the hunters stay on their base kits. Switch **觉醒状态** to off in Battle Setup if a plain Hunt is wanted.
- **Local Versus**: one keyboard, two control sets, each player picks a character and relics.
- Each match can set minion strength, AI difficulty, timer length, time flow, and extra minions.
- **Time flow and slow motion**: normal battles run at **100 %** speed. Turn on **慢速模式 / Slow Mode** in **Battle Setup → 战斗节奏** to run the whole match at **75 %**. Separately, a left/right/down blink, a skill cast, or a real passive trigger starts a **one-second 50 % slow-motion close-up**: the camera gives a slight nudge toward the triggering fighter while keeping the normal two-fighter framing, the fighter is highlighted with an aura and the skill's own colour, the battlefield is dimmed, and a cinematic frame names the action. The camera pull is deliberately weak (a few percent of zoom and a capped pan) so the opponent's position and animation stay readable. Multiple triggers refresh the one-second window and never stack (two simultaneous triggers are still 50 %, not 25 %). A repeat trigger from the same fighter refreshes that fighter's entry instead of adding another.
  - Every skill, the passive, and the normal attack have their own **慢镜头 / slow-mo** switch in the character editor. Skills and the passive are on by default; the normal attack is off by default so an auto-attack character does not hold the whole match in slow motion.
  - A passive with an **on-hit / on-hurt** trigger can fire very often and will keep refreshing its second; turn that character's passive switch off if a permanently slow battle is not what you want.
  - **慢镜头特写** in Battle Setup is a global master switch for the close-ups.
  - AI fighters do **not** trigger close-ups by default, otherwise several AI characters blinking and casting would keep the match permanently slow. The **AI 慢镜头** switch in Battle Setup turns AI triggers back on.
  - During slow mode, a close-up is still the same **50 %** absolute rate, not 75 % × 50 %.
- **Skill tray**: the four skill boxes with their cooldown sweeps and countdown numbers sit directly under **your** health bar in the top-left corner. In Local Versus the right-hand player's tray sits under their own bar, and the online challenger's tray follows their own card as well. The bottom bar keeps only the hints and the sound / FPS / pause / quit buttons.
- **Hit invincibility** (受击无敌) is a project-level setting in **Project settings**: seconds of immunity after a fighter is hit. It defaults to **0 (off)**, so multiple knives, fan projectiles, and every DoT tick can land independently. Set it to something like 0.2 s if you want classic fighting-game combo protection.
- **Online room (experimental)**: the host creates a 6-digit room code.
  - WebRTC peer-to-peer sync; the host runs the authoritative simulation, and the challenger sends input and receives state snapshots.
  - Only 1v1 is supported for now.
  - The host configures both loadouts in **Battle Setup**; the challenger uses the P2 loadout.
  - Both sides need to reach the same `server.js` or `server.py` address; there is no TURN relay.

## Modifiers and projectiles

Skills, normal attacks, passives, and relics share the same modifier system:

| Category | Modifiers |
| --- | --- |
| Survival | Brief invincibility, lifesteal, normal-attack lifesteal, heal, **cast heal**, shield, damage reduction, **shield-gated damage reduction**, self-damage, **normal-attack self-damage** |
| Tempo | Cooldown reduction, **ultimate cooldown reduction**, **cooldown refund on cast**, skill refresh (optional target), attack speed up / down, move speed up |
| Mobility / control | Dash, pull enemies, stun, slow |
| Damage | Skill amp, stacking damage over time, damage-to-DoT conversion, DoT vulnerability, range up, reflect, **meteor on cast** |
| Terrain | Terrain break, terrain create |
| Permanent stats | Max health, move speed, jump power, base attack speed, skill power, health regen, contact damage |

- **Skill refresh** can target Skill 1, Skill 2, Dash, or Ultimate separately. A skill that is currently being cast cannot refresh itself.
- **Move speed up** is a separate timed modifier; **normal-attack lifesteal** applies only to the normal attack.
- Timed modifiers can adjust value and duration separately.
- Damage reduction uses a harsh diminishing curve: the actual reduction is about `level / (level + 120)`, capped at 50%. Level 30 gives 20%, and level 60 gives 33.3%. Multiple damage-reduction sources do **not** stack; only the strongest source applies, and the generic DR trait can only be placed on an active skill.
- **Shield-gated damage reduction** is a separate flat percentage, not part of the DR curve: it multiplies incoming damage by `1 - pct` while the fighter's shield is above zero.
- **Self-damage** (自伤 / 普攻自伤) bypasses the owner's invincibility entirely, does not eat a shield, and cannot reduce them below 1 HP. Damage reduction still applies: the armour curve, timed DR, shield-gated DR, and the Ronin's ultimate reduction all scale the self-inflicted number.
- **施放回血 / cast heal** only fires on a real skill cast (Skill 1, Skill 2, Ultimate). Blink is a movement action and does not trigger it.
- **Cooldown refund on cast** returns a percentage of the cast skill's own base cooldown right after it is used, so it works on the skill that triggered it (unlike **cooldown reduction**, which shortens the other skills).
- Projectile count, speed, shape, and size are all configurable; count fans out in an arc.
- **Projectile size** is a per-attack number from **4 to 200 px**; it is stored per character and per skill, so several characters can each keep their own projectile sizes. The number is both the drawn size and the collision radius, and **skill amp** still scales it on top of the configured value.
- **Projectile vs projectile:** every projectile-producing attack (normal attack, projectile skills, orbiting blades, barrage knives) has two switches in **弹体设置**:
  - **击落飞行物** — this attack's projectiles destroy hostile projectiles they touch.
  - **会被击落** — this attack's projectiles can be destroyed by such an attack.
  - A destroyer keeps flying after the clash unless the other projectile is also a destroyer (then both are destroyed) or it is hit by something it cannot break. Turning both switches off means the projectile passes through everything, which is the default.
  - Destroyed projectiles burst with a 击落 effect. The clash is swept over the frame's travel distance, so fast lasers do not tunnel through small knives.
- **Every flying projectile outlives its range.** A projectile is only removed when it hits a hostile target, or after it has flown past the arena edge and spent a short grace period outside the stage (1.5 s). Terrain does not block projectiles, so a knife fired across the stage keeps going even if a platform or slab is in the way. Range still guides the AI and the editor readout, but it no longer cuts a projectile short.
- **Skill amp** increases size and damage, and adds a star burst with a short stun. **Terrain break / Terrain create** directly rewrites the collision layer.

## AI

The AI no longer reads inputs frame by frame. It sees an attack first, waits through a reaction time, and only then decides whether to dodge or spend a defensive skill; defense is a response, not a loop. Difficulty changes reaction, aggression, and defensive tendencies.

Movement is more varied now. Each AI gets a loose personality (rush / keep-away / trickster), strafes inside its preferred range, and uses the full blink kit: it can jump over low projectiles, drop under high ones, blink sideways out of a shot, blink in to close a long gap, or blink away when cornered. It no longer freezes at a ledge when the target is below; it steps off or jumps the gap. AI facing follows its target even while it backpedals, so it never turns its back mid-attack.

Movement logic handles platforms and gaps: it tries to jump and keep climbing when the target is above, stops or leaps over a missing foothold ahead, jumps when pressed against a wall, and tries to drop down when the target is below. It still misjudges and hesitates.

## Default controls

| Action | Player 1 | Player 2 |
| --- | --- | --- |
| Left / right | A / D | ← / → |
| Multi-jump | W | ↑ |
| Down blink | S | ↓ |
| Normal attack | J | , |
| Skill 1 | K | . |
| Skill 2 | L | / |
| Ultimate | U | ; |
| Blink left / right | Q / E | [ / ] |
| Pause / menu | Esc / P | — |

All bindings can be rebound in **Battle Setup → Controls**. Duplicate keys are not allowed within one control scheme. Left, right, and down blink are separate actions; their direction is independent of the character's facing and the character turns to face the blink. **Each direction has its own cooldown, so using left blink does not put right or down blink on cooldown.** Down blink can pass through one-way platforms and stops before solid ground.
Air jumps are unlimited, but every jump is limited by the **jump interval**.

## Editor shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl / Cmd + S` | Save the project now |
| `Ctrl / Cmd + Z` | Undo in the stage editor |
| `Ctrl / Cmd + Shift + Z` | Redo in the stage editor |
| `B / R / E / P` | Stage editor: brush / rectangle / eraser / spawn |
| `1 / 2 / 3` | Stage editor: brush size |
| `M` | Mute during battle |
| `F` | Show FPS / entity count during battle |
| `Esc` | Close a modal, pause, or open the online menu |

## Project and data

- Autosaves to `localStorage` under the key `boringfight.project.zh.v2`.
- This build uses a new storage key, so it starts from the Chinese sample instead of loading an older local project. The old save is not deleted.
- In-game text is Chinese. README, launchers, and server output remain English for troubleshooting.
- Export / import the full project JSON (from **Project files** or the topbar buttons).
- **New blank project** and **Restore sample project** both live in the Project files menu.
- Online play only syncs the current match; it does not overwrite the challenger's local save.
- Match results are not uploaded to any server.
- Older projects migrate to the current text and data structure on load; if an old default name was never customized, it is replaced with the current name.
- **v13 migration**: default characters whose health still equals the old default (about 200) are raised to the ~300 pool, the Newleaf Ninja's ultimate is switched to the top-down knife rain, and 锈蚀活塞 / 血符纹 are added. If you edited a character's health, name, skills, relics or loadout, those values are left exactly as they are.
- **v14 migration**: 矢量之王, 袖珍脉冲 and 便携式液氮 are added to a stored project. The migration is purely additive, so existing characters, relics, edits and loadouts are left exactly as they are.
- **v15 migration**: 岚 / 蚀 / 砾 / 鸢 are sealed, every default character receives its awakening kit, and 放大镜 joins only a project that has no relic by that name (an existing 放大镜 keeps its own numbers and simply gains the icon). A stored loadout that points at a sealed fighter is moved to the first open fighter so the battle setup never starts with a locked character. Edited names, health, skills, relics and loadouts are left as they are.
- **v16 migration**: purely additive. 拳击手 and 旧相片 join a project that does not have them yet; every default fighter receives its awakened name / title / bio only when those fields are empty. No stored HP, skill damage, cooldown, awakening number, relic effect or loadout is rewritten, so a 0.9.16 project opens with exactly the same numbers plus the new roster entry.
- **v17 migration**: the Boxer's default melee normal (`连打`, 52 px, 6 damage, 6/s) is replaced by the travelling **拳影** projectile (150 px travel, semi-transparent fist shape, 32 px, 720 px/s); a stored Boxer normal that no longer matches that old default is preserved as-is. No other character, relic or loadout number is rewritten.

## File structure

```text
sidebrawl/
├─ index.html                App shell and icons
├─ css/
│  ├─ base.css               Base styles, modals, forms
│  ├─ studio.css             Rail, overview
│  ├─ editor.css             Stage / character / relic editors
│  └─ battle.css             Battle screen, HUD, dummy panel, online room
├─ js/
│  ├─ data.js                Data model, modifiers, default characters and relics
│  ├─ util.js                Storage, sound, modals, key capture
│  ├─ render.js              Canvas scenes, characters, knives, effects
│  ├─ entry-art.js           Countdown splash portraits (base and awakened)
│  ├─ overview.js            Overview
│  ├─ arena-editor.js        Stage editor
│  ├─ fighter-editor.js      Character editor
│  ├─ relic-editor.js        Relic editor
│  ├─ battle-setup.js        Battle Setup, loadouts, dummy entry
│  ├─ engine.js              Physics, skills, modifiers, AI, minions, training dummy
│  ├─ battle.js              Input, HUD, DPS panel, online host bridge
│  ├─ online.js              Room signaling, WebRTC, challenger client
│  └─ app.js                 Navigation, import/export, project-level actions
├─ server.js                 Node.js static server + room signaling
├─ server.py                 Python static server + room signaling (no Node needed)
├─ start-game.bat
├─ start-python-server.bat
├─ check-environment.bat
└─ screenshots/
```

## Known limits

- Online play is experimental and has no reconnect, spectating, TURN relay, or rollback netcode.
- The online challenger cannot edit their loadout yet; the host picks both loadouts before the match.
- Ground materials are shared project-wide; every stage uses the same set.
- The editor is built for fast prototyping; input controls cap the values.
- Training Dummy is a local feature and is not part of online play.
- Mobile touch controls are not supported.
- A match is not written to the save; refreshing returns you to the editor, but project content autosaves.

If saving ever fails, export the project JSON first. It is the most reliable backup.
