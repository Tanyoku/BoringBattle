# Session 06 — 0.9.13 更新验证

本次会话对应游戏 0.9.13 / 存档结构 v13。

## 实现了什么

1. **时间流速与慢镜头**：常态 100%；玩家角色的左右瞬闪、下闪、技能、被动触发时降到 50%，持续 1 秒。镜头只做很轻的牵引（小幅推近 + 有上限的横移/纵移），保持双方站位可见；角色高亮、环境压暗、技能颜色不变；多人同时触发只刷新时间，不叠加。
2. **慢速模式**：「准备开打 → 战斗节奏」里开启，整场 75%；慢镜头仍是 50%。
3. **默认血量**：默认角色平均约 303 HP，新角色 300 HP；旧存档只升级仍停在旧默认值的角色。
4. **新叶忍者**：御剑加速有风环、飘叶、残影、HUD 标签；大招飞刀只从屏幕上方落下。
5. **品粪师**：潜能爆发 10 秒内持续毒雾、毒池、气泡、苍蝇、绿色战场边缘和 HUD 标签。
6. **自伤规则**：无视自身无敌，仍受减伤 / 护盾免伤 / 浪人大招免伤影响，不会自杀死。
7. **锈蚀活塞**：攻速 +40%，每次普攻扣 5 HP。
8. **血符纹**：每次技能后回复 4 HP；瞬闪不算技能。

AI 默认不触发慢镜头（战斗节奏里的「AI 慢镜头」可开启），避免多个 AI 让整场都卡在慢动作。

## 验证

```powershell
# 纯引擎 / 数据 / 迁移
node session06/test-v13.js

# 需要 127.0.0.1:8765 的游戏服务，以及 9444 端口的无头 Edge
node session06/browser-check.js
```

结果：

- `test-v13.js` — ALL V13 ENGINE CHECKS PASSED
- `browser-check.js` — ALL V13 BROWSER CHECKS PASSED（含真实 v12 存档迁移、编辑器开关保存、截图）

## 截图

| 文件 | 内容 |
| --- | --- |
| `shot-newleaf-skill-slowmo.png` | 五把飞刀慢镜头：轻微牵引、压暗、光环、框架标签，双方仍在画面内 |
| `shot-blink-slowmo.png` | 右瞬闪慢镜头 |
| `shot-newleaf-ult.png` / `shot-newleaf-ult-rain.png` | 新叶忍者大招从上方落刀 |
| `shot-dung-ult.png` / `shot-dung-ult-aura.png` | 品粪师大招期间毒雾与光环 |
| `shot-slowmode.png` | 慢速模式 HUD（时间 75%） |
| `shot-battle-setup-rhythm.png` | 战斗节奏选项 |
| `shot-relic-pool.png` | 锈蚀活塞 / 血符纹在饰品库 |
| `shot-editor-normal-slowmo.png` | 普攻慢镜头开关 |

> 旧 session03 / session05 的 Ronin 测试仍按 v12 数值和「1 实际秒 = 1 游戏秒」断言，因此会对新的 v13 血量、慢镜头和版本号报错；当前版本请以 `test-v13.js` 为准。
