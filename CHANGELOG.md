# Changelog

All user-facing changes to `@sleep2agi/agent-network-dashboard`.

Format: chronological release notes; each entry lists what *changed for a user* between one release and the next, not per-commit history. Preview versions (`X.Y.Z-preview.N`) are dev-channel iterations and are collapsed under the stable release they feed into.

---

## 0.6.4-preview.656 — 2026-11-22

- 军团 2D 概览中的成员名会在所属节点附近避开部门圆、其他文字和状态图例。名称绘制在节点上方，不拦截节点点击；放大查看详情后可重置回概览。

## 0.6.4-preview.655 — 2026-11-22

### 军团：先看部门，再看 Agent

- 2D 概览优先显示部门。窄屏自动取景不会误触发大量 Agent 名称；部门标签错开，靠近画布边缘时会调整位置。主动放大可以展开详情，重置后回到概览。
- 点选 Agent 后，详情面板显示组织路径，可沿部门层级确认归属并打开该 Agent 的会话。
- 3D 一级部门按实际字宽显示全名。淡化的空部门在圆内没有绘出名字时，仍可使用外侧标签。

## 0.6.4-preview.654 — 2026-11-22

### 改：军团 3D 的部门名不再被「圆点里的小字」顶掉

361 节点规模下，部门圆点的投影常常只有几像素。原逻辑若判断「短名能塞进圆点」，
就不再在圆点外侧画名字 —— 于是 20 个部门只剩 4–5 个名字可读，而圆点里的字根本看不清。

本版给「塞进圆点」加了可读门槛：

| 判据 | 行为 |
| --- | --- |
| 圆点投影半径 ≥ 16px | 允许用圆点内的短名代替外侧标签 |
| 圆点更小 | 不再画内侧短名，名字交给外侧标签（由 `placeLegionLabel` 严格避让） |

实拍（1440 净屏）：可读部门名从 4–5 个增加到十几个（`无主 Agent` / `TMAI` / `未分组` / `其他` / `ANet` 等）。

验收：`legion` 套件 **272/272 全绿**，其中 `legion-label-drop`（labelStats）与
`legion-canvas-text`（对比度）是本版真正的把关项；20 套合计 1170/1170。

### 说明
- 2D `/legion` 存在 18 对标签重叠（上限 3）的**既有缺陷**，与 3D 改动无关，另行排期；
- `label-overlap` 指标只能量 2D（读 SVG 矩形），3D 目前没有标签重叠判据，已记入状态板。

## 0.6.4-preview.652 — 2026-11-21

### 修：骨架提亮的实际效果没达到项目自己定的标准

`.651` 把 `?look=light` 变成用户开关后，第一次用 `deploy/legion-metrics/link-light.mjs` 复核生产（1440）：

| 读数 | 值 |
| --- | --- |
| 连线像素 | 21538（覆盖 1.50%） |
| 连线自身光能 | 默认 29.38 → light 35.76 = **×1.217** |
| 连线区绝对亮度 | 82.98 → 89.36 = ×1.077 |
| 判据 | 能量 ≥1.3 且绝对亮度 ≥1.15 → **未通过** |

原因：系数（桌面 ×2）是更早、节点更少时定的。本版把桌面提亮系数提到 ×3，**不动判据**。
若 ×3 仍不达标，下一步改线宽/混合方式，而不是继续加系数（避免过曝）。

## 0.6.4-preview.651 — 2026-11-21

### 新：军团 3D「骨架提亮」开关（默认仍关闭）

`?look=light` 之前也只有链接能开。现在进「更多操作」：`骨架提亮开/关`，
选择存 `localStorage`（`legion3d-look-light`），URL 参数优先。

实现上把 `LINK_BOOST` 从模块常量改成模块级可变绑定——渲染循环每帧读它，
所以切换立即生效、不需要重挂组件、也不触碰取景与相机。

| 观感 | 默认 | 打开后 |
| --- | --- | --- |
| 连线亮度 | ×1 | 桌面 ×2 / 窄屏 ×3（依据 `deploy/legion-metrics/link-light.mjs`：能量 ≥1.3 且绝对 ≥1.15） |

默认值没有变化。至此四个「只能靠链接」的观感项里，`编队衔接`（.649）与 `骨架提亮`（.651）
已经进入界面；`自动取景` 与 `活流默认` 涉及渲染管线与轮询语义，仍等 owner 决策后单独做。

## 0.6.4-preview.650 — 2026-11-21

### 改：军团的人员目录与部门树走 BFF 短缓存（10s），并合并并发请求

实测（2026-11-21，load1≈15，同一时刻对照）：

| 场景 | 首帧 | 数据到达 | 客户端段 |
| --- | --- | --- | --- |
| 老用户（有 network cookie） | 4073 / 3230ms | 4059 / 3219ms | 2 / 2ms |
| 冷访问（无 cookie） | 6096 / 6094ms | 6010 / 6086ms | 48 / 2ms |

即：**首帧 ≈ max(people, departments)，客户端画完只要 2ms**。
2D 军团、3D 军团、/org 三页都要这两份数据，来回切换等于重复付这笔钱。

修法（`app/lib/hub-response-cache.ts`）：

| 规则 | 原因 |
| --- | --- |
| 10s TTL | 军团页本来就 30s 轮询；10s 内的陈旧可接受，换来切页几乎瞬时 |
| key 含**用户 token 哈希** | 人员目录按权限过滤，只按网络做 key 会把 A 的可见范围发给 B |
| 单飞（single-flight） | 并发的 2D/3D 请求共享同一次在途调用 |
| 只缓存 2xx | 一次 502 不该被冻住 10s |
| 404 原样透传 | 老 Hub 没有 departments 路由时，前端要按 404 回退到扁平分组 |

响应头 `X-Dashboard-Cache: hit|miss` 便于线上核验。契约测试 `tests/hub-response-cache.test.mts` 钉住
「不同用户不同 key / TTL 命中 / 过期重取 / 单飞 / 失败不缓存 / 404 透传」六条。

### 夹具环境自动旁路缓存（验收踩出来的）

首次验收时 legion 套件红了两次，都不是产品回退问题，而是缓存把夹具切换吃掉了：
`legion-empty-members` 不可见、`2d:legacy404WasDeliberate` 收不到 404。
修法：检测到 `FIXTURE_HUB`（所有验收 runner 都会给被测服务器设这个变量，生产没有）时
完全旁路缓存。这是"测试确定性"开关，不是生产后门。

### 说明：这一版不改变任何观感默认值

编队衔接、活流、取景、44px 四项仍保持原状，等 owner 决策。

## 0.6.4-preview.649 — 2026-11-21

### 新：军团 3D 的「编队衔接」开关（默认仍关闭）

`?assemble=1` 一直是链接才有的能力——首屏数据到达前显示「正在编队 · 接入节点中…」，
把 1–6 秒的空等读成"正在集结"。现在它也出现在「更多操作」里（`编队衔接开/关`），
用户的显式选择记在 `localStorage`，下次进入沿用；URL 参数优先。

默认值没有改。这是"把开关交到用户手里"，不是"替用户改默认观感"。

### 改：2D 军团冷启动门加页内打点（不改判据）

`legion-2d-cold-start` 原来只测「导航 → 首个节点出现」。这个数里混了网络与服务端耗时，
于是门只能用 `load1 > 6 ⇒ DEGRADED` 保护样本，而这台机器白天负载常年 8–18，
这道门实际上**几乎永远只会给 DEGRADED**（`.647` load1=8.52、`.648` load1=14.53 两次都是）。

本版在 2D 与 3D 页面各加两个 `performance.mark`：

| 标记 | 含义 |
| --- | --- |
| `legion:2d:data-ready` / `legion:3d:data-ready` | 编制（people + departments）已到、布局已算完 |
| `legion:2d:first-frame` / `legion:3d:first-frame` | 紧随其后的一帧已画 |

门的探针现在多打印两列：「数据到达(中位)」「客户端段(中位)」（= 首帧 − 数据到达）。
**判据与阈值这一版一个字没改**——先用真实读数跑几轮，下一版再按数据决定能不能用客户端段判定。

## 0.6.4-preview.648 — 2026-11-21

### 修：可托管性"还在读"不再被当成"可以重启"

`.646`/`.647` 让两个入口按 `lifecycle_controllable` 判断能不能重启，但只处理了"值是 false"。
节点列表还没返回时 `controllableByAlias[alias]` 是 `undefined`，而 undefined 被当成
"旧接口，保持原行为"——于是**开头约 3–4 秒仍是一个点了必然失败的按钮**。

线上实测（2026-11-21，`dm.vansin.top`，不可控节点「通信Mac马」）：

| 打开面板后 | 按钮 |
| --- | --- |
| 200 / 600 / 1200 / 2500 ms | 「重启节点」可点 |
| 5000 ms | 「需在所在机器上手动重启（未由 daemon 托管）」禁用 |

修法是把"未知"拆成两种，分别处理：

| 情形 | 判据 | 行为 |
| --- | --- | --- |
| 列表还没回来 | `canControl === undefined && !nodesLoaded` | 禁用，文案「正在读取可托管状态…」，title 说明在读取 |
| 列表已回来但没有该字段（旧 Hub） | `canControl === undefined && nodesLoaded` | **保持原行为**，不禁用 |

覆盖两个入口：`/nodes` 的 ⋮ 菜单（`NodeLifecycleMenu` 新增 `controlLoading`）与
`NodeSettingsPanel` 的「重启节点」。`handleRestart` 也再挡一层，避免键盘/程序化触发绕过
`disabled`。契约测试 `tests/node-lifecycle-unknown.test.mjs` 锁住"两种未知必须分开判断"。

## 0.6.4-preview.647 — 2026-11-21

### 修：会话设置里的「重启节点」也按节点可控性判断

`.646` 修了 `/nodes` 的 ⋮ 菜单，但同一事实的第二处入口仍是旧行为：
`ChatPane / AgentCard → NodeSettingsPanel` 的「节点操作」只看 hub 全局能力，
照样会对 299 个未托管节点给出可点的「重启节点」。

该面板本来就调用 `useNodeLifecycle()`（为了显示属性），所以直接取 `controllableByAlias` 即可，
不需要额外请求、也不需要从父组件传参。

| 情形 | 行为 |
| --- | --- |
| `canControl === false` | 按钮禁用，文案改为「需在所在机器上手动重启（未由 daemon 托管）」+ title 说明 |
| `canControl === true` | 不变（重启节点，可点） |
| `undefined`（旧接口 / 未知） | 保持原行为，不擅自禁用 |

### 验证（本地，两种节点对照）

| 节点 | 结果 |
| --- | --- |
| `tang05_课程组长`（不可控） | `disabled=true`，文案「需在所在机器上手动重启（未由 daemon 托管）」 |
| `TM基建欧`（可控） | `disabled=false`，文案「重启节点」 |

入口：首页节点卡片的「节点设置」按钮（`aria-label="<alias> 节点设置"`）。

## 0.6.4-preview.646 — 2026-11-21

### 修：未由 daemon 托管的节点不再渲染可点的生命周期操作

线上实测（`.645`，361 个节点）：

| 字段 | 分布 |
| --- | --- |
| `lifecycle_controllable` | **True 62 / False 299** |
| `restart_readiness.path` | `manual` 299（服务端明确"现在不能重启"） |

但 Dashboard 的 BFF `lite=1` 投影把该字段剥掉了，前端只看到 `lifecycle_state=active`，
于是 **299 个节点都渲染了"点了必然失败"的重启/停止/删除**，违反本仓
注释里写明的 *usability-audit rule: no dead buttons*。

改动：
- `NODE_LITE_KEEP` 保留 `lifecycle_controllable`（布尔，约 +30B/节点）
- `useNodeLifecycle()` 暴露 `controllableByAlias`
- 菜单在 `canControl === false` 时只显示「需在所在机器上手动操作（未由 daemon 托管）」；
  `undefined`（旧接口 / 未知）保持原行为，不擅自禁用

本地管理视图验证：不可控节点菜单仅 1 条说明；可控节点菜单不变。

## 0.6.4-preview.645 — 2026-11-20

### 改：侧栏在线数标注「在线（实时）」，与客户端「非离线」区分口径

与通信客户端欧对齐时发现同一时刻两个数是不同的，而且都容易被读成"在线"：

| 来源 | 数字 | 含义 |
| --- | --- | --- |
| `/api/hub/overview` | **78** | 此刻真的连着（SSE/心跳 presence） |
| `/api/hub/status` | **130**（idle 103 + working 27） | 最近一次状态，可能已断开 |

两处都标 "online"，用户会看到两个答案。本版只改标签：`78/432 online` → `78/432 在线（实时）`，
并加悬停说明。**不改数据口径、不改任何计算**；顺带修掉中文界面里唯一一处英文状态词。

## 0.6.4-preview.644 — 2026-11-20

### 修：活流虚线不尊重「减少动态效果」（我自己在 `.638` 引入的）

`.638` 加活流时，页面其它五处动画都判断了 `prefers-reduced-motion`（入场、环绕、核心装饰、
过渡、自转），**唯独新加的流动虚线没有**：系统开了「减少动态效果」的用户仍会看到线在流动
（WCAG 2.3.3）。

修法：开了减动效时线照常画、`lineDashOffset` 固定为 0（不流动）；未开启时行为不变。

### 验证（像素级，同一页面间隔 350ms 两帧）

| 偏好 | 两帧差异比例 |
| --- | --- |
| 减少动态效果 | **0**（静止） |
| 正常 | 0.993（在流动） |

## 0.6.4-preview.643 — 2026-11-20

### 加：3D 详情面板暴露 `data-node-id`（不可见，供探针精确判定"选中了谁"）

`.642` 之前，3D 点选准确率始终量不出来：探针只能靠面板标题**文本**比对选中项，
遇到同名节点、面包屑里含其它名字、文本截断就会误判。四次尝试分别得到 4% / 4% / 4% / 8%，
而其中至少两处已证明是量法问题（读了只有分支才有的属性、`got=null` 时仍计算圆心距）。

这个属性让探针能读回页面**自己记录的选中 id**，从而把"投影偏差"与"命中偏差"分开：

- 命中率仍低、且大量落到核心 ⇒ 命中优先级有真缺陷；
- 命中率高 ⇒ 此前所有读数作废。

不改视觉、不改交互、不加请求；只是把页面已经知道的事实暴露给测试。

## 0.6.4-preview.642 — 2026-11-20

### 改：触控尺寸体检从「可视盒子」改为「有效命中区」，并挂成第 23 道健康门

`deploy/tap-target.mjs` 早就存在（WCAG 2.5.8 ≥24×24），但**从未挂进 `health-all.sh`**，
一直没在发版流程里跑过。这版先跑了一次基线，然后修正判据：

| 判据 | 390 宽下的「小控件」数 |
| --- | --- |
| 旧：量可视盒子 | **390** 个 |
| 新：`elementFromPoint` 网格量有效命中区 | **12** 个（首次修正后） |

旧判据在 `/legion` 制造 363 个假警报——那些是 `::before` 已把命中区扩到约 40px 的按钮，
视觉 20px 但手指点得中；同时又**漏掉**了 `/org` 的真实问题。两个方向都错了。

### 修：两处真实的触控缺陷

| 位置 | 实测 | 处置 |
| --- | --- | --- |
| `/org` 部门行三件套（展开按钮 / 看军团 / 部门任务） | 45×21，371 个 | 加隐形 `::before` 命中区 → 0 |
| `/changelog` 版本索引 12 个入口 | 18–22×17 | 索引行是 `flex-wrap` + 12px 间距，隐形区会互相压住（实测仍有 1 个判红）；改为真实 `min-h-6` + `px-1 -mx-1` → 0 |

`min-h-6` 那处是**唯一**改了视觉尺寸的（索引行高 17→24px），因为隐形命中区在密集横排里会互相抢占；
其余全部视觉与排版不变。

### 结果

`tap-target` 在本地 `.642` 构建上 15 条路由 **全部 0 违规**；已加入 `health-all.sh` 成为第 23 道门
（有违规以退出码 1 判定，不只是打印）。

## 0.6.4-preview.641 — 2026-11-20

### 改：`/api/hub/networks` 不再重复请求（`NetworkProvider` 改用与 Sidebar 同 key 的 SWR）

`NetworkProvider` 用裸 `fetch('/api/hub/networks')`，`Sidebar` 用 `useSWR` 拉同一个 URL。
首次访问（无网络记忆）时同一 URL 发两遍，实测 `fresh` 画像每次都出现 `networks×2`，
且**解析完成要等慢的那一条**，随后 4 个带 scope 的请求（people / departments / overview / session-status）
整体被推后。

改法：Provider 用与 Sidebar 相同的 SWR key（`/api/hub/networks`）+ `dedupingInterval: 10000`，
共用同一次在途请求；已有网络记忆时不再发解析请求（key=null）。

### 同机交替 A/B（A=`preview.640`，B=本次构建，各 2 轮 × 2 视口，`fresh` 画像）

| 观测量 | A（旧） | B（新） |
| --- | --- | --- |
| `/api/hub/networks` 重复 | **8/8 次采样都是 ×2** | **0/8 次出现重复** |
| 关键路径（1440） | 1671 / 1784 / 2635 / 3233 ms | 1005 / 1370 / 2421 / 3225 ms |
| 关键路径（390） | 1470 / 1907 / 2468 / 2635 ms | 1805 / 4896 / 5470 / 5849 ms |

**结论只认结构性那一条**：重复请求确实消除（每次采样都可复现）。
耗时差异在负载 10 的机器上被噪声淹没（同一构建 390 视口自己就从 1805 漂到 5849），
**本版不宣称任何性能百分比提升** —— 按规矩，测不出来的就不写进结论。

## 0.6.4-preview.640 — 2026-11-20

### 修：3D 页三个关闭按钮的触控命中区（20–22px → 约 40px）

`/legion/3d` 的帮助、提示条、详情三处 `✕` 视觉尺寸没变，但**没有任何隐形命中区**，
390 视口实测宽度只有 20–22px，低于 WCAG 2.5.8 的 24px 下限。

仓库里 `HealthBanner` 早就是这个问题的正确解法（`::before` 外扩，视觉不变），
这次把同款写法补到 3D 页三处。

### 新增：`legion-3d-input` 健康门

3D 页的 272 项既有断言全部跑在鼠标语义下，触屏三件事（单指旋转 / 双指缩放 / 点选）
从来没有被量化过。新探针在 1440 与 390 两个视口量 8 条判据：

| # | 判据 | 实测（`.640`） |
| --- | --- | --- |
| 1 | 无横向溢出 | 0px |
| 2 | 画布 `touch-action: none` | none |
| 3 | 单指拖动 yaw 变化 ≥0.15rad 且页面不滚 | 1.108 rad |
| 4 | 双指缩放变化 ≥5 个百分点 | 通过 |
| 5 | 环带 8 点里至少 1 点能选中节点 | 通过 |
| 6 | 可见浮层两两不重叠 | 无（父子关系已排除） |
| 7 | 触控目标**有效命中区** ≥28px | 无小目标 |
| 8 | 无 console/pageerror | 0 |

判定用 `elementFromPoint` 打网格量有效命中区，**不量视觉盒子** ——
否则会把 `HealthBanner` 那种「视觉 20px、命中 40px」的正确实现判成缺陷。

### 3D 冷启动基线（首次实测）

页面自己的 `performance.now()` 时间戳（不是探针读取时刻）：

| 视口 | 首个非空白像素 | 首个节点画出 | 数据到齐 | 入场动画结束 |
| --- | --- | --- | --- | --- |
| 1440 | 264–308ms | 637–763ms | 2.4–5.1s | 3.7–5.2s |
| 390 | 176–204ms | 521–560ms | 2.4–5.7s | 3.4–5.7s |

（采样时机器负载 8.5–9.8，绝对值为偏悲观上限。）

## 0.6.4-preview.639 — 2026-11-20

### 修：`?flow=live` 的 hydration 不匹配（React #418）

`.638` 把开关写成了模块级常量（`typeof window !== 'undefined' ? …`）：
SSR 得到 `false`、客户端首帧得到 `true` ⇒ 新加的说明文字两端不一致 ⇒ hydration mismatch，
React 丢弃该子树，流线也就画不出来。

线上复测（`.638`）：

```
默认（无参数）：flowLive=null · 0 error      ← 普通用户不受影响
?flow=live   ：flowLive=null · React #418    ← opt-in 路径坏了
```

修复：开关改为**挂载后**由 `useEffect` 决定（state + ref），SSR 与首帧都渲染同一份内容。
本地 `.639` 复测：

```
默认：flowLive=null · 0 error
?flow=live：flowLive=12 对 · truncated=1 · 0 error
```

## 0.6.4-preview.638 — 2026-11-20

### 新增（可选，默认关闭）：军团 3D「活流」`?flow=live`

近 10 分钟"谁派活给谁"以流动虚线画在 3D 图上。**默认关闭**，默认路径连请求都不发。

设计依据（`evidence/flow-data-20261120.md`）：实测近 10 分钟 88% 的派活来自 `scheduler`（空 from），
所以主体是"核心 → 节点"的心跳线（绿色虚线），少量人→人用正文色区分；图例自动注明
「核心→X = 定时/系统派活」。数据来自 `/api/hub/tasks?limit=200`（单次上限）
⇒ 撞上限时注明「≥N 条（可能不全）」，不把下界当确数。

实测（本地 `.638`，1440）：

```
默认（无参数）：dataset.flowLive = null，不发 /api/hub/tasks
?flow=live    ：14 对派活 · truncated=1（200 条上限）· 控制台 0 error
```

## 0.6.4-preview.637 — 2026-11-20

### 撤回 `.636`：2D 渐进渲染未在同机 A/B 中复现收益

`.636` 发布时依据的是**跨时刻**两组读数（旧 5923ms / 新 2270ms）。随后用两台本地服务
（`preview.635` 构建 vs `preview.636` 构建）做**同一台机器交替 A/B**，各 3 轮取中位：

```
1440：旧 2476/2919ms → 新 2364/2533ms   略好（−4.5% / −13%，在噪声范围内）
390 ：旧 2174/2427ms → 新 2738/3024ms   **变差 +26% / +25%**
```

⇒ 收益不可复现，且在窄屏上更慢。按发布前写死的规则：撤回。

本版即回退 `.636` 的渲染改动（`legion/page.tsx` 恢复同步渲染）；其余功能不受影响。

教训（已写入状态板）：**跨时刻的两组读数不能当作 A/B** —— 共享宿主机的负载漂移
足以制造 2–3 倍差异。任何性能改动必须同机交替测量。

## 0.6.4-preview.636 — 2026-11-20（已撤回）

## 0.6.4-preview.635 — 2026-11-20

### 修：需求页两处弹窗的焦点容纳（全站 `aria-modal` 收官）

按"是否有 `useFocusTrap` 或自有 Tab 处理"逐个核对全站 15 个含 `aria-modal` 的文件，
真正缺口的只有两处（此前"8 处"是粗筛结果）：

```
app/requirements/CreateRequirement.tsx  新建需求
app/requirements/TagManager.tsx         管理标签
```

实测与修复：

```
新建需求：修复前 Tab×30 逃逸 19 次 → 修复后 0 次
         根因：组件常驻挂载，传 useFocusTrap(true, ref) 时 effect 在 ref 为 null 时跑过就
         不再执行 ⇒ 改为传内部 open 状态
管理标签：入口需 canManage 权限（当前身份不渲染该按钮），与 6 个节点弹窗同为
         "打开时才挂载"，传 true 正确；未在本地打开验证
```

另在 `app/lib/focus-trap.ts` 补了这条用法规避说明。

## 0.6.4-preview.634 — 2026-11-20

### 修：6 处节点弹窗的焦点容纳（`aria-modal` 继续兑现到节点流程）

`.633` 之后，节点/会话流程里的弹窗仍无焦点容纳。本次把 `useFocusTrap` 接到 6 处：

```
运行日志 · 项目文件夹 · 技能 · 规则文件 · 密钥名称 · 编辑属性
（NodeLogsDialog / NodeFilesDialog / NodeSkillsDialog / NodeRulesDialog /
  NodeSecretsDialog / NodeAttrsEditor，各 +3 行 import + hook 调用）
```

实测（本地构建，路径 `/nodes → 节点 → 会话面板 → 溢出菜单`）：

```
运行日志   dialog ✅ · Tab×30 逃逸 0
项目文件夹 dialog ✅ · Tab×30 逃逸 0
技能       dialog ✅ · Tab×30 逃逸 0
规则文件   dialog ✅ · Tab×30 逃逸 0
密钥名称   dialog ✅ · Tab×30 逃逸 0
编辑属性   入口需该节点存在 attrs 快照（无快照时该菜单项不显示）⇒ 本次未逐项验证，
           与其余 5 处为同一行改动（import + useFocusTrap(true, dialogRef)）
```

外观零变化。

## 0.6.4-preview.633 — 2026-11-20

### 修：全站帮助浮层（`?`）的焦点容纳

`.628`/`.629` 修好军团两页速查表与 ⌘K 面板后，全站统计发现共 **11 处** `aria-modal="true"`，
其中帮助浮层仍无焦点容纳。实测（线上 `.632`，`/nodes` 页）：

```
按 ? 打开浮层后：焦点停在背后的 TEXTAREA（inside=false）
Tab ×30 → 28 次逃到遮罩背后；Shift+Tab ×30 → 28 次
Esc 可关闭（这一条本来就是对的）
```

修复：复用 `.628` 的 `useFocusTrap`，并补一次 60ms 延迟聚焦
（实测同步聚焦会被后续事件覆盖，与 CommandPalette 的 50ms 做法一致）。修复后：

```
焦点落在浮层内（BUTTON）· Tab ×30 零逃逸 · Shift+Tab ×30 零逃逸 · Esc 关闭
```

未改任何外观。

## 0.6.4-preview.632 — 2026-11-20

### 新增（可选，默认关闭）：军团 3D 取景松紧 `?fit=`

取景要不要"多留白"是审美取向，不该由改动者单方面决定 —— 所以做成 URL 开关，
默认行为与 `.631` 完全一致，只多出三个可选值：

```
?fit=loose    最终 zoom ×0.93   1440: 119% → 110%
?fit=tighter  最终 zoom ×1.06   1440: 119% → 125%
?fit=auto     宽 <2000 取 ×0.93，宽 ≥2000 取 ×1.00   1440: 110% · 3440: 133%（不缩小）
```

依据来自六张实拍（`evidence/fit-compare-20261120/`）：1440 下 110% 更像"一张构图"，
而 3440 投影下缩小会让底部发空、少了大屏气势 ⇒ 推荐 `auto`（分档）。

实现只把最终 zoom 乘一个标量，不触碰取景求解器（`.498`/`.504` 的确定性约束原样保留）。

## 0.6.4-preview.631 — 2026-11-20

### 修：2D 军团图在手机上「点谁都不是谁」

密集图里"命中最上层 DOM"并不等于"用户手指下的那颗"。实测（390 视口，`/legion`）：

```
修复前：24 次点节点中心 14 次选中邻居（58.3%）
        多个 agent 点落在部门盘/邻居的命中圈内；agent 命中直径仅 19.6px（< WCAG 24px）
现在  ：取"触点下最具体的那颗节点"——
        1) 触点在圆内优先；2) 都在圆内取半径最小（agent 7px 优于部门盘 16–24px）；
        3) 半径相同取圆心更近
        390：19/20 = 95.0%（唯一失败是两个圆心相距 5.1px 的重叠点，肉眼亦不可分辨）
        1440：24/24 = 100%
```

只改点击判定，不改任何外观：命中圈半径、配色、布局、碰撞盒全部不变。

## 0.6.4-preview.629 — 2026-11-19

### 修：全局命令面板（⌘K）也不是焦点陷阱的漏勺

`.628` 修了军团页两个帮助弹窗后，用同一把尺子量了全站其它 `aria-modal` 弹窗：
`app/components/CommandPalette.tsx` 同样是"声明了模态、没兑现"。它只做了打开时
聚焦输入框、关闭时归还焦点，**没有拦 Tab**。

实测（`evidence/probes/cmdk-focus-trap.mjs`，线上 `.628`）：

```
/nodes        Tab ×40 → 5 次逃到遮罩背后    Shift+Tab ×40 → 4 次
/legion/3d    Tab ×40 → 5 次逃到遮罩背后    Shift+Tab ×40 → 4 次
打开时焦点正确落在输入框，Esc 关闭后焦点也归还 —— 缺的只有"出不去"
```

量法说明（自己也踩过）：第一版探针只按 8 次 Tab，结果全是 0 逃逸 —— 不是因为有
陷阱，而是面板结果列表按钮很多，8 次根本没越过最后一项。改到 40 次才量到真实逃逸。

现在：复用 `.628` 的 `useFocusTrap`，面板打开时 Tab / Shift+Tab 在面板内循环，
关闭归还焦点。命令面板是全站最高频的键盘入口，这个洞影响每个页面。

## 0.6.4-preview.628 — 2026-11-19

### 修：军团页的「键盘快捷键」弹窗不再是焦点陷阱的漏勺

两个军团页（2D `/legion`、3D `/legion/3d`）的速查表都写着 `aria-modal="true"`，
但此前没有任何焦点容纳。实测（`evidence/focus-trap-20261119/`）：

```
线上 .626：
  2D 弹窗  Tab ×8      → 8/8 逃到背后（network-switcher / 节点 / 军团）
  2D 弹窗  Shift+Tab×8 → 8/8 逃逸
  3D 弹窗（点过画布）Tab×8 → 0/8（舞台 onKeyDown 临时兜住）
  3D 弹窗（焦点在 body）Tab×6 → 6/6 逃逸
  两页打开时焦点都不进弹窗，Esc 关闭后也不归还

现在：两页共用 app/lib/focus-trap.ts
  打开即入内（首个可聚焦元素）、Tab/Shift+Tab 在弹窗内循环、
  Esc 关闭后焦点回到打开前的元素（原位已移除则回画布/主区）
  实测：两页 0/16 逃逸，焦点进入 ✕ 按钮，关闭后回到 CANVAS / MAIN
```

影响：键盘与读屏用户在弹窗里按 Tab 不再"看不见地"落到被遮罩盖住的导航上，
也不会因为回车而误触背后的操作。

## 0.6.4-preview.627 — 2026-11-19

### 3D 军团页：`/` 与 `?` 与 2D 页对齐

```
实测（.626）：2D 页按 / 聚焦"搜索军团成员"（searchFocused=true）、按 ? 弹本页速查表；
             3D 页按 / 却打开全局命令面板 —— 同一产品的两个军团页行为不一致。
现在：3D 页在 window 捕获阶段拦下 / 与 ?（与 app/legion/page.tsx 同一做法）：
      /  → 聚焦本页搜索框
      ?  → 开/关本页速查表
      ⌘K → 仍打开全局命令面板（不受影响）
      输入框内不拦（那里它们是普通字符）
```
## 0.6.4-preview.626 — 2026-11-19

### 修：R 重置视角在未聚焦画布时无效；帮助里的「/ 搜索」与实际行为不符

```
R：与 F 同在舞台元素的 onKeyDown 上（case 'r': resetView()），未聚焦收不到。
   现并入 .625 的 window 级监听（输入框内跳过、舞台内让位），打开页面直接按即可重置。
/：按 / 打开的是全局命令面板（placeholder「Type a command or search…」），
   而页面帮助写「/ 搜索」，会让用户以为在搜军团成员。
   处置：只改帮助文案（三处 → 「⌘K 全局搜索（本页搜索框可直接输入）」），
   不动全局快捷键 —— 那是全站行为，影响面远大于收益。
顺带：把该 effect 的依赖补上 resetView（此前靠 useCallback 稳定引用侥幸成立）。
```
## 0.6.4-preview.625 — 2026-11-19

### 修：帮助里写的「F 全屏演示」，打开页面直接按却没反应

```
实测（.624）：焦点在页面主体时直接按 F → document.fullscreenElement 仍为 null，画面无变化；
             先用鼠标点一下画布再按 F → 正常进入全屏（fsEl = legion-3d-stage）。
原因：F 只绑定在舞台元素的 onKeyDown 上，未聚焦就收不到。
现在：window 级捕获监听兜底，并做三点防误伤：
      ① 带修饰键 / 事件已被处理 → 不抢
      ② 焦点在 input / textarea / contentEditable → 不抢（用户正在打字）
      ③ 焦点在舞台容器内 → 让位给舞台自身处理（避免"进全屏又立刻退出"）
```

```
旁证修正：此前把"全屏后横幅仍可见"当成缺陷，属误判 ——
全屏元素之外的内容不渲染在屏幕上，getBoundingClientRect 仍会返回尺寸。
```
## 0.6.4-preview.624 — 2026-11-19

### 需求详情：写操作失败也改成中文（与读路径同一原则）

```
此前：保存负责人/参与者/清单等写操作失败时，页面直接显示 Hub 的原始码
      （如 network_access_denied），用户读不懂、也不知道是不是自己的操作出错。
现在：known 码 → 中文（「当前网络无权修改这条需求」等）；未知 some_reason_code →
      「保存失败（悬停可查看错误码）」；本地生成的普通句子原样显示。
      原始码一律放进 title，支持人员悬停即可拿到。
视觉：只在原有红字位置替换文案，不新增元素。
```

```
detail 套件判据同步：写路径断言由「可见文本含原始码」改为「中文可见 + title 含原始码」
（新增 2 条 check ⇒ 117 → 119）。语义仍是"错误原因不能被吞掉"。
```
## 0.6.4-preview.623 — 2026-11-19

### 说明：`.622` 未发布

```
.622 的验收在 detail 套件中断：该套件断言「跨网络切换后，页面可见文本必须出现
network_access_denied」，而 .622 把原始码移进了 title（正文只留中文）。
⇒ 属于实现与既有判据冲突，不是环境问题。处置两侧同时修：
   ① 补中文映射：network_access_denied → 「当前网络无权访问这条需求」
      （此前落到兜底文案，用户读不出是"网络权限"问题）
   ② 套件判据改为：中文文案可见 + title 里含原始码
      （语义仍是"错误原因不能被吞掉"，只是取证位置从文本改到属性）
```

### 需求详情错误态的两项修复（承接 .620 的说明）

```
跨网络拒绝：显示「当前网络无权访问这条需求」，悬停可见 network_access_denied
未知错误码：中文兜底 + title 保留原始码，不再直接把英文码显示给用户
```
## 0.6.4-preview.622 — 2026-11-19

### 演示模式：顶部健康横幅一并隐藏（投屏第一屏只剩军团）

```
此前：进入「演示模式」后侧栏已隐藏、画布铺满 1440×900、正文 562→264 字符，
      但顶部仍挂着「近 24 小时 N 个任务失败」的红色横幅，正文里也仍有"任务失败"。
      投屏时第一眼看到的不是军团，而是运维告警。
现在：html[data-legion-present='1'] .anet-health-banner { display: none }
      与既有侧栏 / Servers 抽屉的隐藏方式同源，不碰组件、不影响非演示场景。
```

### 需求详情页：错误码不再内联进正文

```
「读取失败：需求 ID 无效（…）（invalid_requirement_id）」→ 「读取失败：需求 ID 无效（…）」
原始码移入 title（悬停可见），未知码也给中文兜底 + title。
判据来源：8 页 snake_case 扫描，仅此 1 处属开发者文本漏到界面。
```

## 0.6.4-preview.621 — 2026-11-19

### 修：`.620` 的「统计读取中…」实际从未出现

```
.620 把渲染条件写成 (taskStatsReady || Object.keys(taskStats).length > 0)，
但 keys>0 必然意味着 ready ⇒ 条件等价于 ready ⇒ 占位分支不可达。
线上实测：占位态 20 秒内一次都没出现，数字态 6096ms 才出现。
现在：统计条常驻，未读到显示「统计读取中…」/「统计暂不可用」，读到显示数字。
```

## 0.6.4-preview.620 — 2026-11-19

### 首页任务概览改为三态：不再整块消失

```
此前：taskStats 未到（实测中位 4292ms，范围 4133–4793ms）时整块统计条不渲染
      ⇒ 用户无法区分「没有任务」与「还没读到」
现在：数字 / 「统计读取中…」/「统计暂不可用」 三态分开
      · 读不到 ≠ 没有：不显示 0，不隐藏整条
      · 失败 ≠ 读取中：接口报错后继续显示"读取中"等于宣称一件没发生的事
      · 「查看全部 →」在加载期也保留（跳转始终有用）
判据与 .610 / .615 同一原则（unknown ≠ 0，loaded = data !== undefined）

占位色用 token（`var(--fg-dim)`）而不是 `text-gray-500`：
命名调色板类有 color-ratchet 守住（不走 token、换主题不变色），本次 +1 曾让 CI gates 变红。
```

## 0.6.4-preview.618 — 2026-11-19

### 军团 3D：图例筛选的结果现在会被读屏播报

```
此前：按下图例「运行中」→ 只有 canvas 变，读屏用户只听到 aria-pressed 变化，
      不知道筛完还剩几个；页头虽有「仅显示 运行中」，但内容变化不触发播报。
现在：sr-only live region（role=status / aria-live=polite）
      「已筛选：仅显示运行中，N 个 Agent」/「已取消筛选，显示全部 Agent」
      内容只在筛选状态变化时改变 ⇒ 数据刷新不会反复播报；计数未知用「—」不报 0。
视觉：零变化（sr-only），桌面/手机/平板/2K 均不受影响。
```

### 首页「查看全部 →」命中高 16 → 24px（外观不变）

```
手机拇指点不准：链接外观 16px 高，低于 WCAG 2.2 SC 2.5.8 的 24×24 AA 门槛。
做法：透明 ::before 上下左右各扩 4px ⇒ 命中 24px；像素外观不变。
对照实验（同一份构建 CSS、同一段标记）：新类 28px vs 对照 22px，外观 rect 完全相同。
```

## 0.6.4-preview.617 — 2026-11-19

### 3D 军团页：底部图例筛选片的手指命中区从 21px 扩到 28px（外观不变）

```
问题：图例即筛选（点「运行中」只看在跑的 Agent），但药丸外观只有 21px 高，
      低于 WCAG 2.2 SC 2.5.8 的 24×24 AA 门槛 —— 手机上拇指点不准。
修法：与 HealthBanner 相同的做法 —— 透明的 ::before 撑开 ±4px/±3px，
      命中高度 21 → 28px；药丸外观尺寸、颜色、间距全部不变。
```

对照实验（同一份构建 CSS、同一段按钮标记，只差那几个类）：

| 按钮 | 外观 rect | 上扩 | 下扩 | 命中高度 | 判定 |
|---|---|---|---|---|---|
| 新类（`before:` 扩展） | 66×19 | +4 | +5 | 28px | PASS |
| 对照（原样） | 66×19 | 0 | +1 | 20px | FAIL（复现旧基线） |

```
外观 rect 完全相同 ⇒ 像素零变化；pageerror 0。
源码：app/legion/3d/page.tsx（5 个筛选片共用同一处 map）
```

同批排查后**未改动**的项（避免无谓改动）：

```
横幅「查看失败 →」56×17 → 命中 65×35（::before 已扩）· 达标
横幅「关闭 ×」20×16     → 命中 36×33（::before 已扩）· 达标
「自转 / 重置视角」28px 高                              · 达标（24–31 合规区）
「跳到主内容」1×1 是 sr-only + 聚焦展开                 · 标准做法，非缺陷
```

## 0.6.4-preview.616 — 2026-11-18

### 节点信息卡：时间按本地时区显示（此前把 UTC 当本地，差 8 小时）

```
对表实测（本地 20:31 / UTC 12:31）：
  页面「最后心跳」显示 2026-11-18 12:30:26
  ⇒ 运维会以为节点 8 小时没心跳，实际是 34 秒前

改法：
  · lib/time.ts 新增 formatHubTime()：parseHubTime（无时区按 UTC）→ 本地时区格式化
  · 空值返回空串，不显示 1970-01-01
  · node 信息卡：最后心跳 / 注册时间 / 更新时间 三处改用
  · 单测 +2：UTC→本地格式化（期望值由 Date 取值构造，与运行时时区无关）、空值返回空串
```

## 0.6.4-preview.615 — 2026-11-18

### 消除 SSR 首帧的 0：用「数据是否到达」而不是「是否在加载」

```
`.614` 把 /admin 与 /messages 的加载态改成 '—'，但线上采样序列是 0 → — → 30：
  · SSR 首帧 isLoading=false 且 data 未到 ⇒ 服务端渲染出 0
  · 客户端挂载后 isLoading=true ⇒ 变 —
  · 数据到达 ⇒ 变真实数字

改法：
  hooks：useSessions / useMessages 增加 loaded = (data !== undefined)
  /admin：notReady = !sessionsLoaded
  /messages：!messagesLoaded
⇒ 首帧直接渲染 '—'；有 SSR 注入首帧数据的页面（data 已存在）不受影响。
```

## 0.6.4-preview.614 — 2026-11-18

### 加载期不再显示 0：`/admin` 在线数与 `/messages` 消息数

```
来源不是"又看到了"，而是 13 页普查：
  每 500ms 采样 innerText 共 12 秒，找「同一标签早期 0 → 后期 N」的模式
  命中两处：
    /admin    在线 0 → 364（offlineNodes.length 同理）
    /messages 消息 0 → 30（标题旁计数胶囊）
  其余 11 页无命中：/ /nodes /tasks /requirements /settings /servers
                    /scheduled-tasks /skillhub /versions /changelog /org

改法（两文件，显示层）：
  · isLoading 且列表为空 ⇒ 显示 '—'；加载完成后显示真实数字（包括真实的 0）
  · /messages 的胶囊在未就绪时给 title「正在读取消息」
```

## 0.6.4-preview.613 — 2026-11-18

### 可访问性：`<html lang>` 不再恒为 en

```
线上 HTML 一直是 <html lang="en">，而界面以中文为主：
  ① 读屏器会用英文语音读中文内容
  ② 浏览器"是否翻译此页"提示、CJK 字体回退判断都会按英文处理

改动：新增 app/components/LangAttribute.tsx，挂载后按 navigator.language 把
document.documentElement.lang 设为 zh-CN / en。
SSR 仍输出 en —— 服务端没有 navigator，按语言渲染会触发 #418 丢树；
属性变更不参与 hydration 比对，所以这条修法不引入白屏风险。
```

## 0.6.4-preview.612 — 2026-11-18

### 节点详情：tab 与信息卡标题双语化（英文环境不再出现中文）

```
.611 把信息卡的 18 个字段名包成双语，但双环境验证发现英文环境仍有中文：
  卡片标题「节点信息」+ tab「对话 / 事件 / 信息」是硬编码中文。
⇒ 一并包成 t('中文', 'English')。判据：en 环境下页面不再出现中文标签。
```

## 0.6.4-preview.611 — 2026-11-18

### 节点「信息」卡片：字段名不再中英混杂

```
现象：卡片标题是中文「节点信息」，下面 18 个字段名全是英文：
  Node ID / Session ID / Resume ID / Alias / Agent / Model / Version / Server /
  Hostname / IP / Project / Config / Channels / Tmux / SSE / Progress / Score /
  Last Seen / Registered / Updated

改动（app/node/page.tsx）：
  · 用 useT() 包裹为 t('中文', 'English')：中文环境显示中文，英文环境保持原样
  · 选 useT() 而非模块级 t()：这张卡片进 SSR HTML，直接读 navigator 会触发 #418
```

## 0.6.4-preview.610 — 2026-11-18

### 需求列表：加载期间不再把「还不知道」显示成 0

```
未知≠0 家族第 4 处（前 3 处：首页失败横幅、任务列表总数、以及它们背后的时区修正）。

实测（线上 390）：首屏读数「全部 0 / 需求池 0 / 进行中 0 / 完成 0 / 已放弃 0」+ 骨架列表，
同一次访问 3 秒后真实数据为 全部 200 / 需求池 46 / 进行中 64 / 完成 90。
代码里是 `counts[key] || 0`：加载期 rows 为空，于是"未知"被写成 0。

改动（app/requirements/page.tsx）：
  · 首屏未就绪（loading 且 rows 为空）显示 '—'；加载完成后仍显示真实的 0
  · 「已放弃 N」开关在同样条件下显示 '—'
  · 状态标签的 aria-label 早已写明"数量为当前已加载结果"，本次让数字与它一致
```

## 0.6.4-preview.609 — 2026-11-18

### 手机节点列表：空闲/离线时显示这个节点跑的是什么模型

```
此前手机端每一行只有「alias + 状态点 + 任务预览」，模型只在桌面列表可见
（Hub /api/hub/nodes 354 个节点里 274 个带 model，数据本来就有）。

改动（app/components/NodeList.tsx）：
  · 没有任务文本时（空闲 / 离线），第二行追加模型短名：
      「空闲 · deepseek-flash」/「离线 · deepseek-flash」
  · 有任务时保持任务优先，不挤占预览
  · 没有 model 时保持原文案（不留孤立分隔点）
  · 完整模型名放在 title，供悬停与读屏；短名去掉厂商前缀
```

## 0.6.4-preview.608 — 2026-11-18

### 任务列表不再把"这一页有多少"说成"全共有多少"

```
同一家族的第 3 处（前两处：首页失败横幅的 ≥N、其背后的时区修正）。

CommHub /api/tasks 的 count 是**本次回了几条**，不是总数：
  实测 status=failed&limit=500 → len 200 / count 200
       limit=500               → len 200 / count 200
任务页请求 limit=100，于是底部写「当前列表共 100 条」，读者会理解成全量。

改动（app/tasks/TasksView.tsx）：
  · 抽出 TASKS_PAGE_LIMIT 常量，请求参数与饱和判定共用，避免两处漂移
  · 饱和判定：返回条数顶到本上限 且 count ≤ 返回条数 ⇒ 总数不可知
  · 饱和时顶部徽标显示「已加载 / ≥N」，并说明单次上限；未饱和时保持原样
  · 底部说明同步补一句「服务端单次最多回 100 条，实际可能更多」
```

## 0.6.4-preview.607 — 2026-11-18

### 「近 24 小时 N 个任务失败」不再报错数：下界标注 + 时区修正

```
横幅这个数字此前有两处独立错误，都只在用户看不见的地方：

  ① 把下界当确定值：CommHub /api/tasks 单次最多回 200 条
     （limit=500 也只回 200，offset/page 被忽略）。24h 内失败超过 200 时，
     数到的只是下界，横幅却写成 "162 个"。
     ⇒ 接口带出 truncated / coveredFrom（判据只用数据：列表顶到页上限且最老一条
       仍晚于窗口起点 ⇒ 窗口没走完），横幅改显示 "近 24 小时 ≥N 个任务失败"。

  ② 窗口起点算错 8 小时：Hub 时间戳是 2026-11-16T19:18:08（带 T、无时区），
     浏览器 Date.parse 按本地时区解释。实测同一份 200 条失败任务：
     按 UTC = 200 条在 24h 内，按本地 = 162 条 —— 线上横幅报的正是 162，
     即 16–24 小时那一段的失败被系统性漏掉。
     ⇒ parseHubTime 对"带 T 但无时区"的串也补 Z；
       军团连线新鲜度的裸 Date.parse 一并改掉（同一原因会让连线整体虚老 8 小时）。

  M app/api/hub/task-stats/route.ts
  M app/components/HealthBanner.tsx
  M app/components/TopoGraph.tsx
  M app/lib/time.ts
```

## 0.6.4-preview.606 — 2026-11-17

### 军团 `?demo=1` 按负责人视觉规格定稿（官网 hero / README）

```
负责人 2026-11-17 反馈与规格，四处一起改：
  ① 核心周围的部门被挡 ⇒ 核心的标签避让椭圆放大 1.8×（覆盖刻度环 1.36r 与光晕），
     并把单层编制的第一圈半径做成参数 options.groupRadius，demo 用 0.72（生产默认 0.5 不变）
  ② 构图偏上 ⇒ demo 取景：核心直径 ≈ 0.22H、核心中心落在 45%H
     实现要点：系数必须作用在「推镜目标 want」上（wantFinal）；事后改 view.zoom 会被入场推镜覆盖
  ③ 头像像真人 ⇒ demo 模式不取头像，成员走「字母/纯色点 + 状态描边」分支
  ④ 读数保留「60 Agent / 6 部门 · 24 成员」
```

```
实现范围：demo 分支内（或 demoRef 开关）；生产的多级部门走 DEPT_BAND 0.56–0.74，不受影响
参数化意图：groupRadius 做成布局选项，A 单文件构建复用同一组合参数 ⇒ B/A 构图不漂
```

---

## 0.6.4-preview.605 — 2026-11-17（**合并进 .606**：`.605` 的示例数据模式 + 负责人视觉规格一起发）

### 军团 3D 新增示例数据模式 `?demo=1`（给官网首页 / README 头图）

```
用途：admin 想把 3D 军团作为官网 hero。演示不能登录、不能碰 Hub、不能露真实节点名。
实现：?demo=1 时三个 SWR key 全部置 null（一个 /api/hub 请求都不发），
      改用本地夹具 app/legion/3d/demo-data.ts：
        6 部门（研发/设计/运营/市场/客服/财务）· 24 成员 · 60 Agent
        Agent 别名 P-01…P-60（成员 m-01…m-24）
        状态分布 4/6 working · 1/6 idle · 少量 error/blocked（画面有层次）
夹具硬规矩写进文件头：只允许虚构名，不得从生产数据抄改
开关在 mount 后读 location.search（沿用 .597 的 #418 教训）
```

```
实测（本地构建，1440×1000，?demo=1&present=1）：
  画布节点 91（6 部门 + 24 成员 + 60 Agent + 1 核心）
  核心显示「60 Agent / 6 部门 · 24 成员」——与规格一致
  标签全部为 P-xx / m-xx；部门名为通用职能词
  外壳仍会发 health/SSE（B 模式需要登录）；A 单文件构建为零网络请求
已知美化项（A 版处理）：核心与顶部部门略拥挤 ⇒ A 会在构建内调整环半径与核心缩放
```

---

## 0.6.4-preview.604 — 2026-11-17

### 内容与 .603 相同（Hub 读不到时公共提示不再让用户"去选择网络"），外加颜色改用 token

```
.603 为什么作废：CI 的 gates 工作流红在 color-ratchet
  app/components/NetworkRequiredNotice.tsx 命名色板类 2 → 4（border-red-500/25、bg-red-500/5）
  该门的意义是"不让新代码绕过 token"（命名色板类换主题不变色）
修法：改用 token —— border-[var(--border)] · bg-[var(--bg-secondary)] · text-[var(--danger)]
  基线保持 131/1037，**没有上调基线**
```

### 验收（同一产物，三次不同负载的对照）

| 时刻 | load1 | 结果 |
|---|---|---|
| 17:32 | 10–13 | legion 271/272（`perf:denseMedianFrame` 红）→ 中止 |
| 17:48 | 14.47 | legion 270/272 → 中止 |
| 18:07 | **5.59** | **20/20（1146/1146），legion 272/272** |

```
性能断言阈值未改动；结论是"负载窗口"而不是"产品回归"
（该断言在 legion-593…602 十批全绿，今天两次红都发生在 load1 ≥ 10 的窗口）
```

### 探针（先红后绿）

```
resilience-hubdown：路由 4→6（/org /requirements），判据 8→9
  线上 .602 → FAIL 4 条（/tasks /org /requirements /legion/3d）
  本地修复版 → PASS（6 路由 × 9 判据）
```

---

## 0.6.4-preview.603 — 2026-11-17（**作废，从未上线**：CI gates 的 color-ratchet 红，见 .604）

### Hub 读不到时，公共提示不再让用户"去选择网络"

```
修复前（拦截 /api/hub/** → 502）：
  /tasks /org /requirements /legion 共用 NetworkRequiredNotice：
  「还没有确定当前网络。请先在左侧选择网络，或前往网络管理查看可用网络。」
  ⇒ 把"读不到网络信息"说成了"你没有选择网络"，指了一条当时无效的路
修复后：
  「读不到网络信息（Hub 不可达）—— 这不是「你没有网络」。[重试]」
```

```
根因：该组件只有一套文案，但有两种成因
  ① 账号确实没有网络 / 用户没选 ⇒ "去选网络"是对的指令
  ② /api/hub/networks 读不到（Hub 不可达）⇒ 用户无从选择
修法：用 /api/hub/health 的 error 区分（与 .598/.602 同一判定口径）
这是"未知 ≠ 0"家族的第 5 处 —— 也是唯一一处通过共用组件一次覆盖四个页面的修复
```

### 验证（先红后绿）

```
探针 resilience-hubdown：路由 4 → 6（加入 /org /requirements），判据 8 → 9
  对线上 .602 运行 → FAIL 4 条（/tasks /org /requirements /legion/3d 均被判"把读不到说成没选"）
  对修复后的本地构建 → PASS（6 路由 × 9 判据，三行「伪 没选网络」全为无）
tsc 0 error · eslint 0 error（直引号已改为「」）· npm test 60/60 · build 通过
```

---

## 0.6.4-preview.602 — 2026-11-17

### `/nodes`：Hub 不可达时不再显示「0 在线 0 总数」并劝你"创建第一个 Agent"

```
修复前（拦截 /api/hub/** → 502）：
  节点 0 在线 0 总数 … 创建你的第一个 Agent  npx --yes …
  ⇒ 不只把未知写成 0，还把"读不到"渲染成 onboarding 引导
修复后：
  节点 ? 在线 ? 总数 … 读不到节点列表 / Hub 不可达（读不到节点列表） / 重试
```

```
根因（与侧栏 .598 同源）：节点列表的 SWR key 依赖 network_id，
  Hub 挂 ⇒ /api/hub/networks 502 ⇒ key=null ⇒ 不发请求、不报错 ⇒ loadError 恒为 null
  ⇒ 页面落到 EmptyState。该页面本就有"读不到节点列表"的错误面板，只是这条路径走不到。
修法：readFailure = loadError ?? (hubUnreadable ? Error('Hub 不可达（读不到节点列表）') : null)
      hubUnreadable = !loading && healthError && sessions.length === 0
      三处生效：头部两枚徽标（? 在线 / ? 总数）、错误面板条件与文案
契约：hub-error-propagation.test.mjs 升级为"readFailure 必须成链且并入 healthError"
探针：resilience-hubdown 新增第 8 条判据「不得出现 0 在线 / 0 总数」
     对线上 .601 验证会红、对修复版验证会绿（先红后绿）
```

---

## 0.6.4-preview.601 — 2026-11-17

### 军团 3D：844×330 页面多滚 21px（舞台高度地板高于剩余空间）

```
发现：新加的 legion-landscape-fit 探针首次运行即抓到（不是回归，是 .589 留下的边界）
  inner 330 · 横幅 31 · 舞台 240 · 底栏让位 80 ⇒ 31+240+80 = 351 = 330+21
代码：setStageHeight(Math.max(240, innerHeight - top - padB))
  844×330 的剩余空间是 219，240 的地板把它顶回 240
修法：Math.max(240, avail) → Math.max(120, avail)（剩余空间为准，120 只作退化兜底）
  .589 已经就"地板不能高于剩余空间"下过同样结论（当时是 480 → 240）
```

### 验证（六档探针）

| 视口 | 画布 | 出界 | 入场 | zoom | 纵向溢出 |
|---|---|---|---|---|---|
| 844×330 | 844×219 | 0 | done | 26% | **0**（原 21） |
| 844×390 | 844×279 | 0 | done | 56% | 0 |
| 667×375 | 667×264 | 0 | done | 22% | 0 |
| 1024×600 | 816×569 | 0 | done | 82% | 0 |
| 390×844 | 390×707 | 0 | done | 95% | 0 |
| 1440×1000 | 1232×969 | 0 | done | 119% | 0 |

```
除 844×330 外五档与 .600 逐档同值（avail ≥ 240 时地板逻辑不参与）
tsc 0 error · eslint 0 error · npm test 60/60 · build 通过
```

---

## 0.6.4-preview.600 — 2026-11-17

### 军团 3D：手机横屏下整圈星座被切掉（取景从未执行）

```
修复前（线上 .599 实测）：
  844×390  画布 844×279  53/381 个节点在画布外  intro=idle  zoom=112%（默认值）
  667×375  画布 667×264 144/381 个节点在画布外  intro=idle  zoom=112%
  现象：整圈星座被画布下沿切掉，标签叠成一团（截图 599-landscape-844x390.png）
修复后（同一组视口）：
  844×390  outside=0  intro=done  zoom=56%
  667×375  outside=0  intro=done  zoom=29%
  1024×600 / 390×844 / 1440×1000 逐档与 .599 同值（只影响短屏）
```

### 根因与改动（四处，缺一不可）

```
根因：短画布上辅助 UI 把画布吃光 ——
  844×390 页头占 178px、画布 279px ⇒ 取景安全区仅约 61px；
  667×375 页脚再折行，安全区只剩 51px。61–51px 需要 zoom≈8–9%，
  低于取景下限 ⇒ fitProjectedBodies 返回 null ⇒ 既不取景也不推入场。

改动：
  ① 高度 < 420 时隐藏页头图例行与搜索框（页头 178 → 64）
  ② 高度 < 420 时隐藏页脚图例（667×375 安全区 51 → 约 150）
  ③ 高度 < 420 时隐藏「规模较大 · 试试搜索或部门聚焦」提示（搜索结果框已隐藏，提示不可执行）
  ④ sizeReady 的画布高门槛 300 → 140（844×390 画布 279、667×375 画布 264 原被它挡住）
  ⑤ 画布高 < 320 时取景下限允许 0.15（手动缩放的下限仍是 MIN_ZOOM 0.25）

边界复核：844×330（画布 240，五处改动齐备后）实测 outside=0 · done · 38%，
  原先"需要 zoom≈9%、不可读"的判断只成立于"页头已折叠、页脚未折叠"的中间形态
```

### 定位过程（三次错误假设，均被实测否定）

```
① 只改 sizeReady 门槛 → 仍 53 出界（页头没折叠，安全区只有 61px）
② 只放宽取景下限 → 仍 50 出界（页头没折叠，需要 8%，0.15 也不够）
③ 折叠页头 → 仍 50 出界（还差页脚；667×375 更明显）
④ 加调试导出 dataset.fitDbg / fitResult → 直接看到 844×390 的 sizeReady=false
  （另外发现：中途一次 `git checkout -- 文件` 把阈值改动一起回退了，导致两轮白跑）
```

---

## 0.6.4-preview.599 — 2026-11-17

### 首页统计条：Hub 不可达时三格同口径（不再把未知写成 0）

```
修复前（拦截 /api/hub/** → 502，1440）：
  ? 在线 · 0 运行中 · 0 registered
  ↑ 已正确显示"不知道"   ↑↑ 同一行却断言是 0 —— 自相矛盾
修复后：
  ? 在线 · ? 运行中 · ? registered
```

```
根因：StatsBar 的"空舰队"分支把 运行中 / registered 硬编码成 0，
      而同一行的"在线"早已按 presenceUnknown 显示 '?'。
修法：两处改为 presenceUnknown ? '?' : working / total（不改布局、不改文案）。
这是"未知 ≠ 0"家族的第 3 处（.595 画布核心、.598 侧栏、本版首页统计条）。
```

### 探针同步加固

```
deploy/resilience-hubdown.mjs 新增第 7 条判据：统计条不得出现 0 运行中 / 0 registered
并修掉一个真 bug：原判据用 body.innerText 直接匹配 "0 运行中"，
  而 innerText 会把数字与标签拆成两个 span（换行分隔）⇒ 漏判；
  改为先把空白压平再匹配。
验证方式（台账 59 的规矩）：对线上 .598（缺陷仍在）跑一次必须红 →
  实测 FAIL 1 条「/ 统计条把未知写成 0」；对修复后的本地构建跑必须绿。
```

---

## 0.6.4-preview.598 — 2026-11-17

### 内容与 .597 相同（侧栏错误态 + 衔接态水合），外加**契约测试升级**

```
.597 为什么作废：CI 的 unit tests 红在 tests/sidebar-presence-states.test.mjs
  断言 A：失败态必须由 `error && total === 0` 驱动 —— 我把判据改成了 statusError，正则不再匹配
  断言 B：`loading…` 必须出现在 `waiting for agents` 之前 ——
          我在注释里引用了同一字面串，indexOf 先命中注释，顺序断言被挤反
两次都不是产品逻辑错，而是"代码变了、契约没跟上"和"注释撞了文本断言"
```

### 契约升级（比原来更严，不是为了变绿而放宽）

```
保留：四态顺序断言（loading < waiting、unavailable < waiting）
升级：失败态判据 error → statusError
新增：statusError 必须 = error || networksError
      （Hub 不可达 ⇒ networks 502 ⇒ 无 network_id ⇒ 计数请求 key=null ×不发请求也不报错
        ⇒ 旧判据会把"读不到"渲染成"空舰队"）
新增：失败信号必须复用 /api/hub/networks 的同 key 缓存（不产生第二个请求）
```

### 验证

```
本地：=== 60/60 test files passed (44 via bun test, 16 self-executing) ===
单跑：sidebar presence states: PASS（顺序正确，且失败信号含 networksError）
探针：resilience-hubdown PASS（4 路由 × 6 判据，pageerror 0）
      legion-assemble-chip PASS（16 条：默认不出现 / 对比度 7.36·6.38 / 320 无溢出）
```

---

## 0.6.4-preview.597 — 2026-11-17（**作废，从未上线**：CI unit tests 红，见 .598 说明）

### 侧栏：Hub 不可达时不再显示「waiting for agents」（把"读不到"说成"空舰队"）

```
复现（拦截 /api/hub/** → 502）：
  修复前 侧栏：waiting for agents      ← 与"团队还没建"同形
  修复后 侧栏：status unavailable（红）  ← 4 条路由全部生效

根因：侧栏计数用 /api/hub/overview?network_id=…，而 network_id 来自 /api/hub/networks；
      Hub 挂掉时 networks 也 502 ⇒ overview 的 SWR key 变 null ⇒ 不请求、不报错
      ⇒ 渲染成「total=0 且无 error」⇒ 走「队伍还没建」分支。
修法：复用同 key 的 networks 缓存判断错误（不会发第二个请求），三处判据改为 statusError。
```

### `?assemble=1` 衔接态：修 React #418（水合不一致）

```
根因：开关在模块顶层读 location.search ⇒ SSR 时不渲染、客户端首帧渲染 ⇒ 两棵树不一致
      平时数据来得快不易暴露；Hub 不可达时 loading 一直为真，502 场景实测 4/4 复现
修法：改为 mount 后读（useState + useEffect）；SSR 与客户端首帧都不渲染，随后出现
默认路径（无参数）行为与 .596 逐像素一致
```

### 验证

```
新探针 deploy/resilience-hubdown.mjs（4 路由 × 6 判据）：修复前 FAIL 5 条 → 修复后 PASS
deploy/legion-assemble-chip.mjs（16 条）：PASS（对比度 cyber 7.36 / light 6.38；320 无溢出）
tsc 0 error · eslint 0 error · build 通过
```

---

## 0.6.4-preview.596 — 2026-11-17

### 军团 3D：新增首屏衔接态预览开关 `?assemble=1`（默认关闭）

```
背景（.595 实测，1440）：编制数据到达前约 1.1s（+414ms…+1546ms）画面只有核心；
  .595 已让核心显示「读取中…」，但那行字在深色星空里很轻
本版：?assemble=1 时，核心下方显示「● 正在编队 · 接入节点中…」，数据到达即消失
```

### 边界

```
默认（无参数）：与 .595 完全一致，不新增任何视觉元素（assembleChip=false 实测）
只读开关：不拦截指针、不改画布内容、不影响取景与入场
位置按视口分档：translate-y 74px（手机）/ 92px（桌面）
  首版用 mt-* 被 flex 居中折半，实测压住核心下方「军团」标签，已改
```

### 验证

```
本地构建（596 候选）：
  1440/390 @600ms → 胶囊出现在「军团」标签下方，无重叠（evidence/bigscreen/596asm2-*）
  默认路径 → 无胶囊
tsc 0 error · eslint(该文件) 0 error · build 通过
```

---

## 0.6.4-preview.595 — 2026-11-17

### 军团 3D 首屏：编制未到达时，核心不再显示「0 Agent / 0 部门 · 0 成员」

```
实测（线上 .594，1440，600ms 截图）：
  标题行：正在读取编制…
  核心环内：0 Agent / 0 部门 · 0 成员   ← 数据还没到，却断言是 0
⇒ 同一屏自相矛盾；第一次看军团的人会先被告知"这个网络是空的"
⇒ 违反「未知 ≠ 0」：编制未到达 ≠ 编制为零
```

### 改动（只有一行渲染分支，取景/入场/排版未动）

```
app/legion/3d/page.tsx
  渲染循环通过 loadingRef 读 loading：
    loading 中 → 核心环内只画一行「读取中…」
    数据到达   → 恢复「N Agent / N 部门 · N 成员」（原字号与基线一字未动）
  loading 不进渲染循环依赖，避免重启动画
```

### 验证

```
本地构建（0961509 候选）：
  600ms   → 读取中…
  1500ms  → 353 Agent / 18 部门 · 9 成员（与顶部统计一致）
改前基线（线上 .594）：600ms → 0 Agent / 0 部门 · 0 成员
tsc 0 error · lint 0 error（123 warning 存量）· build 通过
```

---

## 0.6.4-preview.594 — 2026-11-17

### `/tasks` 移动端：消除"双层滚动"（页面 484px + 列表栏内部各滚一份）

```
实测（390×844，.593）：
  文档 1328 / 视口 844 ⇒ 整页多滚 484px
  同时 列表栏（844 高）内部也可滚 ⇒ 两个滚动容器叠加
  表现：筛选/计数那一行会随页面滚走，而列表又在自己那一屏里滚，手势归属不清晰
```

### 改动（全部 `max-lg:` 作用域，≥1024px 完全惰性）
```
app/tasks/TasksView.tsx   root/aside：窄屏固定为 calc(100dvh − 横幅 − 让位)，overflow hidden
app/components/TaskList  rail：窄屏 flex-1 + min-h-0 + 取消 max-h-screen
```

### 验证（分支上先验完再合并）
```
390×844   doc=844（一屏）· 溢出 0 · 筛选行常驻 · 列表栏内滚 · pageerror 0
1440×1000 root/col/rail 的 computed 与线上逐项一致（max-lg 惰性）
单测 60/60 · lint 0 errors · board 套件 171/171
```

用户可见变化：手机上看任务列表，筛选条件始终可见，只有列表在滚动，不再出现"整页跟着滚"。

## 0.6.4-preview.593 — 2026-11-16

### 标签页 / PWA 名称中文化（"可见英文清零"的最后一格）+ 写死文字色棘轮收紧

```
发现路径：清完正文、错误态、管理视图徽标之后，逐个读 8 个主要路由的 document.title，
         发现全部是 "Agent Network Dashboard"；PWA 安装名同样是英文。
         这类文案不在任何门的覆盖里（i18n 扫正文、a11y 扫控件名、contrast 扫颜色）。
```

### 改动
```
app/layout.tsx                    title / openGraph.title → 「Agent Network 控制台」
public/manifest.webmanifest       name → 「Agent Network 控制台」· description → 中文
app/manifest.ts                   加注释：真正生效的是 public 那份（静态文件优先于路由）
scripts/accent-text-baseline.json 棘轮收紧：119 处/26 文件 → 71 处/19 文件
```

### 为什么 manifest 要改两处（.593 实测教训）
```
只改 app/manifest.ts 时，GET /manifest.webmanifest 返回的仍是旧值 ——
public/manifest.webmanifest 是静态文件，优先于 app 路由，遮蔽了它。
⇒ 改 PWA 名称必须改 public 那份；app 那份留作对等备份并加注释。
```

### 验证
```
/ /legion/3d /nodes → document.title = 「Agent Network 控制台」
/manifest.webmanifest → name = 「Agent Network 控制台」· short_name 仍 Agent Net
棘轮：✓ 19 个文件、71 处，无新增（新增写死文字色会立刻红）
门：tsc 0 · lint 0 errors · npm test 60/60 · gates 回基线
```

用户可见变化：浏览器标签页、收藏夹、分享卡片、PWA 安装名都显示中文「控制台」。

## 0.6.4-preview.592 — 2026-11-16

### 错误态三处：管理视图标题与徽标仍是英文、Hub 错误码直接漏给用户

```
起因：做"错误态"巡检（不存在的节点 / 需求 / 路由）时顺带发现——
所有门只跑有效路由，错误态从未被覆盖。
```

### 发现与修复
```
① /nodes 管理视图（密视图）大标题写死英文 "Nodes"
   → 改「节点」
② 同一视图两个统计徽标是 "N online" / "N total"
   → 改「N 在线」/「N 总数」（走 t()）
③ /requirements/<无效ID> 显示 "读取失败：invalid_requirement_id"（原始错误码）
   → 映射中文：「需求 ID 无效（链接可能过期或拼写有误）（invalid_requirement_id）」
     其它已知码同样映射（不存在 / 无权限），未知码保留原样便于排查
```

### 验证（本地 .592，四条用例 + 徽标补验）
```
/nodes 管理视图       标题「节点」· 徽标「59 在线」「424 总数」        pageerror 0
/nodes/daemon-dev     rail 头部「节点 424」（回归）                  pageerror 0
/requirements/无效ID  「需求 ID 无效（…）（invalid_requirement_id）」 pageerror 0
/definitely-not-a-page 「404 页面不存在 · 这个地址没有对应页面…」        pageerror 0
门：tsc 0 · lint 0 errors · npm test 60/60 · gates 回基线
```

用户可见变化：管理视图全中文；打开失效需求链接时看到的是能读懂的原因，仍是可核验的原始码。

## 0.6.4-preview.591 — 2026-11-16

### 修两处 hydration 文本不一致（React #418）：用户偏好读在 state 初始化里

```
起因：给"俯角 43° vs 49°"做 A/B 测量时，把偏好设成 readable 后发现页面报 1 个 pageerror；
      同一次探测还发现 /nodes 在 anet-nodes-rail=0 时也报 1 个。两处同一个模式。
```

### 根因
```
app/legion/3d/page.tsx   pitchMode 初值读 localStorage ⇒
  SSR 渲染「俯角：49°」，客户端首帧渲染「俯角：43°」⇒ 文本不一致 ⇒ #418
app/nodes/NodesView.tsx  showRail 初值读 localStorage ⇒
  它同时决定列表栏是否挂载（结构）+ 折叠按钮 title「隐藏/显示节点列表」与 ☷/☰（文本）
  ⇒ SSR 恒 true、客户端 false ⇒ 文本不一致 ⇒ #418
```

### 修法（同一模式）
```tsx
const [pitchMode, setPitchMode] = useState<'deep' | 'readable'>('deep');   // 首帧=服务端值
useEffect(() => { if (localStorage.getItem('anet-legion-pitch') === 'readable') setPitchMode('readable'); }, []);

const [showRail, setShowRail] = useState<boolean>(true);
useEffect(() => { if (localStorage.getItem('anet-nodes-rail') === '0') setShowRail(false); }, []);
```
```
原则：首帧必须是"服务端也能算出来的值"，存储只在挂载后同步。
相机俯角本身仍由既有 effect 的 viewRef.current.pitch = 0.75 决定，不受按钮状态影响。
```

### 验证（偏好注入用例，四条全过）
```
/legion/3d pitch=deep       pageerror 0 · 按钮「俯角：49°」
/legion/3d pitch=readable   pageerror 0 · 按钮「俯角：43°」   ← 修复前 1
/nodes anet-nodes-rail=0    pageerror 0                      ← 修复前 1
/nodes anet-nodes-manage-view=1  pageerror 0
门：tsc 0 · lint 0 errors · npm test 60/60 · gates 回基线
```

用户可见变化：把俯角切到 43°、或隐藏过节点列表栏的用户，再次进入页面不会再触发 React 重新整树渲染（表现为一次短暂重画/闪烁）。

## 0.6.4-preview.590 — 2026-11-16

### 移动端页面高度算式全站统一：`min-h` 一律扣掉底部让位（13 处 / 6 文件）

```
.589 修了 /nodes 的 80px 与 320 下 3D 的 49px 之后，把 20 个路由在 390 下扫了一遍
（判据：0 < overflowY ≤ 120 即"可疑带"，与桌面 site-scroll 门同一标准）
结果：/legion/plaza 恰好 80px = 5rem，其余全 0 或"内容长"

根因是一类：移动端内容区已有 pb-[5rem]（给底部导航让位），
而页面自己的 min-h 仍写 calc(100dvh − 横幅) ⇒ 短内容页 = 视口 + 80px。
```

### 改动（机械但必须做全）
```
app/requirements/[id]/page.tsx  6 处
app/node/page.tsx               3 处
app/page.tsx                    1 处
app/messages/page.tsx           1 处
app/requirements/page.tsx       1 处
app/legion/plaza/page.tsx       1 处
统一：min-h-[calc(100dvh-横幅)] → min-h-[calc(100dvh-横幅---shell-bottom-pad)]
不在范围：/legion 2D 与 TasksView 早已扣全；NodesView 在 JS 侧扣
```

### 验证（本地 .590，390×844，20 条路由）
```
/legion/plaza  80 → 0
/legion/3d     0 → 0（无回归）      /nodes 0 → 0（无回归）
20 条路由中 **0 条**落在 (0,120] 可疑带
门：tsc 0 · lint 0 errors · npm test 60/60 · gates 回基线
```

用户可见变化：移动端短页面（广场、节点详情、需求详情等）到底后不再多出 80px 空白滚动。

## 0.6.4-preview.589 — 2026-11-16

### 移动端"视口高度算式"两处修正：底部让位被重复计算 / 地板值压过剩余空间

```
.588 修的是桌面 1440 的 31px（横幅晚到）。这一版把同一族问题在移动端扫了一遍：
逐路由量 390×844 与 320×568 的纵向溢出（等"文档高+横幅高"稳定 1.2s 再取值）
```

### 修复 1：/nodes 页面比视口高 80px（= 5rem 底部让位）
```
外壳内容区在移动端有 pb-[5rem]（给底部导航让位），/nodes 又按"视口 − 顶部"铺满
⇒ 文档 = 视口 + 80，滚下去只露出空白。390 与 320 都是 80px。
改：height = innerHeight − top − 父级 padding-bottom（padB 与滚动无关，不会自激）
```

### 修复 2：/legion/3d 在 320×568 多滚 49px
```
320 上可用高度 = 568 − 横幅57 − 让位80 = 431，但代码里 Math.max(480, …) 把舞台顶回 480
⇒ 文档 = 57 + 480 + 80 = 617 > 568，多滚 49px（两次独立取样，数字一致）
改：地板 480 → 240（地板只用来"别小到没法看"，剩余空间才是真值）
```

### 一并对齐：/tasks 的 5 处 min-h 补扣 --shell-bottom-pad
```
与 /legion 2D 早已采用的 min-h-[calc(100dvh-横幅-让位)] 同规。
注意：/tasks 的移动端纵向溢出**未定论**（数据可变，判据不稳），本版不宣称修好。
```

### 验证
```
本地 .589（390×844 / 320×568，均等稳定 1.2s 后取值）：
  /nodes      0 / 0      （原 80 / 80）
  /legion/3d  0 / 0      （原 0 / 49）
门：tsc 0 · lint 0 errors · npm test 60/60 · gates 回基线
```

用户可见变化：移动端打开「节点」不再能白滚 80px；320 小屏进军团 3D 不再多出一条 49px 滚动条。

## 0.6.4-preview.588 — 2026-11-16

### 军团 3D 舞台高度上界：只在非演示态生效（`.587` 作废后的正确版本）

```
.587 内容：给舞台加 maxHeight: calc(100dvh - var(--health-banner-h))
.587 验收：legion 套件 271/272，红在 present:stageCoversViewport
  原因：演示态舞台要铺满视口（height:100dvh），但横幅在演示态被盖住、CSS 变量仍是 31px
        ⇒ 上界把演示态舞台压到 969px，底部留 31px 缝
.587 未发布，按作废处理（与 .574/.582 同规）；本版是其修正版
```

### 最终改动
```tsx
style={{
  height:    presenting || isFullscreen ? '100dvh' : (stageHeight ?? 'calc(100dvh - 7.5rem)'),
  maxHeight: presenting || isFullscreen ? undefined : 'calc(100dvh - var(--health-banner-h, 0px))',
}}
```

### 验证（两种模式同时成立，缺一不可）
```
1440×1000 本地：
  普通态  稳态 溢出 0px · 舞台 969 · 横幅 31
  普通态  强制 height=1000px ⇒ 实际 969（被上界夹住）· 溢出 0
  演示态  舞台 1000×1440 · top=0 · maxHeight=none · 横幅变量仍是 31px
  演示态  铺满视口 = true
门：tsc 0 · lint 0 errors · npm test 60/60 · gates 回基线
```

用户可见变化：带健康横幅时进入军团 3D 不再出现 31px 滚动条；进演示态仍然严丝合缝铺满全屏。

## 0.6.4-preview.587 — 2026-11-16

### 军团 3D 首屏 31px 永久溢出：高度上界改由 CSS 派生

```
现象（.586 体检 site-scroll 门报红）：
  1440 /legion/3d overflowY=31，其余 19 个路由为 0
  31px 恰好等于顶部 HealthBanner 的高度（"近 24 小时 N 个任务失败"）
```

### 为什么门抓到的是"稳定溢出"，不是抖动
```
该门（.561 起）会等「文档高度 + 横幅高度」连续 1.2s 不变才采样。
它报 31px ⇒ 这个溢出至少稳定存在 1.2s。
```

### 真因
```
1. 舞台高度由 JS 量测「视口 − 舞台顶」决定（派生高度，.495/.497 的思路）
2. HealthBanner 的数据走 useIdle（空转才请求），实测可在 1s~6s+ 之间任意时刻插入
3. 页面观察窗口是「MutationObserver 5s + 0~3s 轮询」
4. 横幅若晚于窗口插入 → 舞台按"无横幅"算好的高度不再重算
   ⇒ 文档永久 = 视口 + 31px（不是闪一下，是一直在）
```

### 修法：把"上界"交给 CSS，而不是把观察窗口推远
```
HealthBanner 早已把自身高度镜像成 --health-banner-h（.546 的机制）
app/legion/3d/page.tsx 的舞台 style 增加：
  maxHeight: 'calc(100dvh - var(--health-banner-h, 0px))'
```

### 验证（不变式，不是"截一张图"）
```
1440×1000 本地 .587 实测：
  ① 稳态            溢出 0px · 横幅 31px · 变量 31px
  ② 强制 height=1000px（模拟过期量测）  实际渲染 969px（=1000−31）· 溢出 0
  ③ 强制变量 31px                      舞台 969px · 溢出 0
⇒ 无论横幅何时到达、JS 量测是否过期，渲染高度都不可能超过「视口 − 横幅」
门：tsc 0 · lint 0 errors · npm test 60/60 · gates 回基线
```

用户可见变化：带健康横幅时进入军团 3D，不再出现那条 31px 的滚动条。

## 0.6.4-preview.586 — 2026-11-16

### 无消息节点的空态副标题中文化（数据依赖分支的最后一条漏网英文）

```
节点页在"该节点没有任何历史消息"时会显示空态：
  标题：开始对话（中文）
  副标题：Send a task to <别名>   ← 英文，同一块区域中英混排
```

### 为什么文案门没抓到
```
这条分支只在"节点没有消息"时渲染；门的 22 个目标里节点详情取的是第一个节点
（通常有消息）→ 这条路径从未被采样。与 .580 离线卡、.581 首页统计同属
"门的覆盖 = 当前数据状态下的界面"这一类。
```

### 改动
```
app/components/TaskChatPanel.tsx
  "Send a task to {alias}" → 「给 {alias} 派个任务」
  并加 data-composer-hint：该空态一旦渲染，文案门就能取样
```

### 验证
```
本地 /nodes/daemon-dev（该节点当前确无消息）三次采样（5/10/20s）：
  正文均为「开始对话 / 给 daemon-dev 派个任务」，英文不再出现
  spinner=0 · 消息数=0 · pageerror 0
门：tsc 0 · lint 0 errors · npm test 60/60 · gates 四项回基线
```

用户可见变化：打开一个从未对话的节点，空态整块都是中文。

## 0.6.4-preview.585 — 2026-11-16

### 浅色主题下军团 3D 不再"看不见"：画布加一层极浅中性底

```
浅色主题实测：画布 97.9% 的像素亮度 >180，节点点阵与近白底几乎同亮度，
环形几乎看不见（截图与像素统计都证实）。
试过"描边压暗 + 线宽加粗"（三处分支），暗像素占比只从 2.04% 涨到 2.10%（+0.06pp）
⇒ 描边不是杠杆；有效杠杆是底色。
```

### 改动
```
app/legion/3d/page.tsx
  · 新增 tintHex(hex, amount)
  · 背景缓存：g2.fillStyle = fxBg ?? (dark ? tk.bg : tintHex(tk.bg, 0.09))
  仅浅色主题生效；深色主题（默认）完全不走这条分支
```

### 验证（同一探针 A/B，1366×768）
```
背景亮度中位：238.6 → 216.9
暗像素占比 <200：2.55% → 4.73%
深色主题：99.59% / 99.82% / 99.95% 前后完全一致（未受影响）
页面横向溢出 0px · pageerror 0 · canvas 宽 1158px
门：tsc 0 · lint 0 errors · npm test 60/60 · gates 四项回基线
```

用户可见变化：浅色主题打开军团 3D，节点点阵与环形轮廓清晰可见；深色主题维持原样。

## 0.6.4-preview.584 — 2026-11-16

### 军团 3D 手机端：底部说明从 5–6 行收成 1 行（可展开查看全文）

```
390×844 实测：底部两段说明占 5–6 行，把手机屏幕下缘塞满，军团图的收尾被文字压住。
桌面端不受影响 —— 只调整 <640 宽的呈现方式。
```

### 改动
```
app/legion/3d/page.tsx
  · ≥640：完整两段说明（原样）
  · <640：一行「拖动环绕 · 双指缩放（当前 N%）· 双击对话 —— 更多说明」
          点开展开后仍是完整说明（含"部门名留白 / 点按显示"的解释），信息不丢
```

### 验证（数字以实测为准）
```
390×844：折叠态只占 1 行 · details 可展开 · pageerror 0
canvas 高度：折叠 707px / 展开 707px —— **不变**（提示是覆盖在画布下方的区域，不是挤压画布）
  ⇒ 收益是"底部不再被 5–6 行文字塞满"，不是"画布变高"；上一轮汇报里的 +90px 说法已更正
桌面 1366/1920：未改动，仍为完整两段
门：tsc 0 · lint 0 errors · npm test 60/60 · gates 四项回基线
```

用户可见变化：手机上打开军团 3D，底部只留一行操作提示，说明可按需展开；桌面观感不变。

## 0.6.4-preview.583 — 2026-11-16

### 军团 3D：俯角可切换（49°/43°），演示模式常驻工具栏

```
`.582` 验收红在 legion：84/84 检查全 true，但探针记录
  "present 模式三次尝试后巡礼按钮仍未出现"
根因：把折叠断点从 1440 改到 1600 后，「演示模式」被收进「更多操作」抽屉，
      而 1440 宽（MacBook 常见）是探针的测试视口 → 演示按钮不可见，巡礼自然出不来。
判定：这是**真实的可发现性回退**（演示是给别人看的动作，不该藏一层），不是断言过期。
```

### 改动
```
app/legion/3d/page.tsx
  · 工具栏新增「俯角：49° / 43°」开关（持久化在 localStorage['anet-legion-pitch']；
    默认 49° 不改观感；切换后重新取景；URL ?pitch= 诊断参数仍优先）
  · 折叠断点 1440 → 1600
  · 「演示模式」从可折叠组移到常驻区（节点列表之前）—— 任何宽度都一眼可见
    （仍收在抽屉里的：全屏 · 净屏 · 导出循环 · 1080p · 导出 PNG · 平台视角 · 俯角）
```

### 验证
```
1440×900：演示模式可见 = true · 点击后巡礼按钮 15s 内出现 = true · pageerror 0
宽度：1920=28 · 1680=28 · 1600=28 · 1440=30 · 1366=30 · 1280=30（六档均单行）
门：tsc 0 · lint 0 errors · npm test 60/60 · gates 四项回基线
```

用户可见变化：军团 3D 的「更多操作」里多一个俯角开关（想更清楚可切 43° 并记住）；
「演示模式」在笔记本宽度下仍直接可见，不必先展开更多操作。

## 0.6.4-preview.582 — 2026-11-16

### 军团 3D 增加「俯角」预设开关：49°（默认，更立体）/ 43°（更清楚）

```
俯角 49° 与 43° 的差别是"纵深"与"清楚"的取舍：
  49°：环更立体，但俯视下环被压扁，安全区余量只剩 2.3px（偶发越界 17px）
  43°：环更接近正圆、头像与部门胶囊更宽松，余量 8.7px
这属于观感偏好，不该由我替所有人决定 —— 所以做成开关，默认保持 49° 不变。
```

### 改动
```
app/legion/3d/page.tsx
  · 新增工具栏「俯角：49° / 43°」按钮（位于「更多操作」抽屉，data-testid="legion-3d-pitch-preset"）
  · 选择写入 localStorage['anet-legion-pitch']，下次进入沿用（默认 deep=49°）
  · 切换后置 fitPending 重新取景，避免沿用旧 zoom；URL ?pitch= 诊断参数仍优先
  · 折叠断点 1440 → 1600：新增按钮后 1440 宽会把「平台视角」挤到第二行
```

### 验证
```
开关：文字 49°→43° 切换正常 · localStorage 写入 readable · pageerror 0
宽度：1920 / 1680 / 1600 / 1440 / 1366 / 1280 六档 toolbar 均单行（28 或 30）
      （1440 是本轮新增的边界，此前只测 1280/1366/1920）
门：tsc 0 · lint 0 errors · npm test 60/60 · gates 四项回基线
```

用户可见变化：军团 3D 的「更多操作」里多了一个「俯角」按钮，想看得更清楚的人可以切到 43° 并记住；默认观感与之前完全一致。

## 0.6.4-preview.581 — 2026-11-16

### 首页统计/摘要/卡片状态中文化；同一状态只留一种说法

```
移动端 390 首轮看图（此前 23 路由巡检恰好没把首页排进去）立刻发现 4 类英文：
  统计行：17 online · 1 working · 407 offline · 424 total
  任务条：9 running · 6860 failed
  卡片芯片：idle / offline
  筛选项：全部 / 工作中 / 空闲 / 离线  ← 这里叫「工作中」，卡片却叫「运行中」
```

### 改动
```
app/components/StatsBar.tsx   online/working/offline/total → 在线/运行中/离线/总计
app/page.tsx                  任务摘要 running/failed → 运行中/失败；
                              筛选项「工作中」→「运行中」（与卡片芯片统一）
app/components/AgentCard.tsx  卡片状态芯片走 SESSION_STATUS_LABEL（idle→空闲 · offline→未上报）
```

### 验证
```
本地 390×844 复看：统计行 / 任务条 / 卡片芯片 / 相对时间 全部中文
tsc 0 · lint 0 errors · npm test 60/60 · gates 四项回基线 · 横向溢出 0px · pageerror 0
```

用户可见变化：手机与桌面打开首页，统计数字与每张 Agent 卡的状态都是中文，且同一状态只有一种说法。

## 0.6.4-preview.580 — 2026-11-15

### 离线 Agent 卡不再整体降透明：名字/状态/时间从 1.85:1 回到可读

```
`.579` 上线后的体检抓到：首页 `/` 有 10 个元素对比度 1.85–2.56:1（判据 4.5）
  光主题最低 1.85 · 暗主题最低 1.88
来源：离线 Agent 卡整块套了 opacity-40，卡里的别名/状态/相对时间/详情一起变灰
为什么现在才红：此前首页列表里几乎都是在线的（这个分支不渲染），
  今天有节点转离线 → 离线卡出现 → 缺陷显形（数据变化让隐藏问题暴露，不是本版引入的回归）
```

### 改动
```
app/components/AgentCard.tsx
  离线卡：'bg-[#111113] border-[#1c1c1f] opacity-40'
      →  'bg-[#0e0e10] border-[#1c1c1f] border-dashed'
  与 `.533`（服务器抽屉离线卡）同法：用虚线描边 + 更暗底色表达"离线"，
  不再靠整块透明度 —— 用户仍有"看离线节点是谁"的需求，信息必须可读。
```

### 验证（同一道门，修前修后）
```
线上 `.579`：contrast/light `/` 低于 4.5 的元素 10（最低 1.85）· cyber 10（最低 1.88）
本地 `.580`：light `/` 0 处 · cyber `/` 0 处 → 全部通过
同轮另一项 overlay-contrast 的 "light · command-palette selector miss" 重跑后全绿
  ⇒ 判定为该探测的时序 flake（面板没来得及打开），非产品问题
```

用户可见变化：离线节点卡片以虚线边框表示"离线"，但卡内文字恢复可读（浅色与深色主题均是）。

## 0.6.4-preview.579 — 2026-11-15

### 逐页体检收尾：服务器日志页、SkillHub 占位符、聊天输入占位符

```
用补强后的文案门（22 个目标 + placeholder 取样）在 .578 上反向验证，
一次报出 11 处残留，全部是"用户每天能看到"的英文界面文案：
  /server-logs  Pause · auto-refresh · all · log · info · warn · error   （7 处）
  /skillhub     搜索框占位符「搜索名称、slug 或说明…」                    （1 处）
  /nodes 等    聊天输入占位符「Message <别名>...」（3 个页面各一处）      （3 处）
```

### 改动
```
app/server-logs/page.tsx   暂停/继续 · 自动刷新 · 筛选项改 LEVEL_LABEL（全部/日志/信息/警告/错误），
                           key 仍保持英文（与 Hub 字段一致）
app/skillhub/page.tsx      占位符 slug → 标识
app/components/TaskChatPanel.tsx  「Message ${alias}...」→「发消息给 ${alias}…」（占位符 + aria-label）
```

### 门的补强（这版一并固化）
```
① 目标清单 21 → 22：加入 /server-logs（此前只有 /logs，服务器日志页从未被扫过）
② 扫描集合加 [placeholder]：占位符是界面文案，但 input 不在原 SEL 里
③ 物理键名白名单：Ctrl/Cmd/Alt/Shift/Enter/Esc/Tab（键帽文字不翻译）
④ 格式示例跳过：占位符含 :// 或 owner/repo 视为数据
⑤ 词尾连接符归一：`Ctrl/⌘+Enter` 里的 `Ctrl/` 归一为 `Ctrl` 再判白名单（避免误报）
```

### 验证（红 → 绿对照）
```
`.578` 上：I18N-UI FAIL (11 处残留，覆盖 22/22 页)   ← 新门抓得到
`.579` 后：期望 PASS (22/22 页 0 残留)
```

用户可见变化：服务器日志页按钮与筛选项为中文；SkillHub 搜索提示与聊天输入提示不再夹英文。

## 0.6.4-preview.578 — 2026-11-15

### 逐页体检第四批：管理台中文化 + 中文错误边界

```
/admin 截图里三处英文：
  会话状态芯片 idle            → 空闲
  任务摘要 2 running · 6879 failed → 2 运行中 · 6879 失败
  任务目标下拉 别名 (idle)      → 别名（空闲）
根因：会话状态中文名分散在 legion/3d、legion/plaza、NodeList 三处各写一份，
     /admin 干脆直接渲染 s.status —— 所以它一直是英文。
```

### 改动
```
app/lib/status.ts          + SESSION_STATUS_LABEL（working 运行中 · idle 空闲 · blocked 阻塞 ·
                             error 错误 · offline 未上报 · queued 排队中 · closed 已关闭）
app/admin/page.tsx         摘要/状态芯片/下拉选项走同一份映射；芯片加 data-status-chip 供文案门取样
app/error.tsx        （新） 中文页面级错误边界：这个页面没能加载 · 重试 · 返回概览 · 错误编号
app/global-error.tsx （新） 中文根级错误边界（自带内联样式，不依赖 CSS 变量）
```

### 起因补充：错误页是本地复看时才发现的
```
本地 :3111 复看 /admin 撞到 Next 默认英文错误页：
  "This page couldn't load / Reload to try again, or go back."
（当次真因是旧进程占端口导致 chunk 404，但英文错误页本身是真缺陷）
与 404 同理：非正常路径的文案同样属于"界面语言"。
```

### 验证
```
tsc 0 · lint 0 errors · npm test 60/60 · gates 四项回基线（color-ratchet 拦下过
error.tsx 的 min-h-[60vh]，已改 50vh 白名单值）· 本地 /admin 0 pageerror / 0 console error
```

用户可见变化：管理台不再出现 idle / running / failed；页面出错时看到中文提示与「重试 / 返回概览 / 错误编号」。

## 0.6.4-preview.577 — 2026-11-15

### 逐页双档体检第三批：7 页看完，修 7 处

```
对 /settings /tasks /messages /logs /org /providers /versions 各截 1366 与 1920，
按四条目视判据（顶部换行 / 孤字行 / 中英断词 / 溢出与状态提示）逐页看：
  /settings   干净
  /tasks      兜底文案 "Loading tasks…"（慢网络可见）+ 右侧空态过于干瘪
  /messages   相对时间 "2s ago / 1m ago"（每条消息旁边）
  /org        部门名整串 UUID（TMWork-3b7dd9b4-…-ad2a34969d62）形似乱码
  /providers  折叠的服务器抽屉压在「新增供应商」按钮上
  /logs       加载失败与「暂无审计日志」同时出现
  /versions   标题「agent-node 不是 X」口语化歧义
```

### 改动
```
app/lib/time.ts            relativeAgo → 刚刚 / N 秒前 / N 分钟前 / N 小时前 / N 天前
                           （一处修改，消息头/定时任务/最后在线/拓扑标题四处同时中文化）
app/tasks/TasksView.tsx    兜底 "Loading tasks…" → 正在加载任务…
                           桌面右侧空态 → 未选择任务 / 操作提示 / 当前列表共 N 条
app/node/page.tsx          兜底 "Loading…" → 正在加载…
app/org/page.tsx           组名截掉 UUID 尾巴（显示层），全名进 title，限宽 22rem
app/components/ServersDrawer.tsx  折叠态由 top-20 改为视口垂直中点，避开右上角主操作
app/logs/page.tsx          加载失败时不再叠加空态（两个状态互斥）
app/versions/page.tsx      「agent-node 不是 X」→「未升级到 X 的节点」
```

### 验证
```
tsc 0 · lint 0 errors · npm test 60/60 · gates 四项回基线 · next build 成功
本地复看：/providers @1366 抽屉手柄移到垂直中点、右上角按钮完全露出；横向溢出 0px
```

用户可见变化：消息列表时间变中文；任务页不再出现英文兜底、空态给出条数与操作提示；
组织页不再显示自动生成的 UUID；服务器抽屉不再遮挡页面主按钮；日志页失败态不再自相矛盾。

## 0.6.4-preview.576 — 2026-11-15

### 服务器页头部中文化；输入提示不再夹英文键名

```
`.575` 上线后体检的文案门（这次带 21/21 分母）红在 4 处残留：
  /servers                     and  ← "and agent rollups from CommHub telemetry"
  /nodes · /nodes/<alias> · /node?alias=   Enter ← "Enter 发送 · 可直接粘贴图片"
两处都是"界面文案里的英文"，不是数据。
```

### 改动
```
app/servers/page.tsx
  Infrastructure              → 基础设施
  live · refreshes every 5s   → 实时 · 每 5 秒刷新（窄屏「实时」）
  Host-level health, disk, …  → 主机健康、磁盘、内存、CPU 历史，
                                以及来自 CommHub 遥测的 Agent 汇总。（title 同步）
app/components/TaskChatPanel.tsx
  Enter 发送 · 可直接粘贴图片  → 回车发送 · 可直接粘贴图片
  理由：不往文案白名单里加 "Enter" —— 界面能用中文表达就不用英文，
        白名单只留给确实无法翻译的词（Hub / Token / API 这类）。
```

### 验证
```
线上 `.575` 的同一道门：I18N-UI FAIL (4 处残留，覆盖 21/21 页)
  其中 404 专属断言已转绿（中文标题=有 · 英文默认页=无）
本版发布后预期：I18N-UI PASS (21/21 页 0 残留) → 体检回到 15/15
```

用户可见变化：服务器页标题区不再出现英文眉标/英文说明/`live · refreshes every 5s`；聊天输入区提示改中文键名。

## 0.6.4-preview.575 — 2026-11-15

### 输入区提示中文化；`.574` 因一道 ratchet 门未发版（如实记录）

```
`/nodes` 输入框下方两行提示一直是英文：
  Type @ to mention another node  →  输入 @ 可提及另一个节点
  Enter to send · paste image     →  Enter 发送 · 可直接粘贴图片
  Sending to:                     →  发送给：
位置就在用户每天打字的地方，但文案门扫不到 —— 它的扫描集合只有
nav/aside/header/button/h1-h4/label 等标签类元素，正文区提示不在集合内。
现给这两处加 data-composer-hint，并把该属性纳入门的扫描集合。
```

### 同时修掉 `.574` 被 CI 拦下的原因
```
`.574` 的 20 套件与 CI 前三条 workflow 全绿，但 gates 里 color-ratchet 报：
  app/not-found.tsx: 0 → 1 (+1) off-whitelist arbitrary size
原因是 404 页用了 min-h-[70vh]（任意尺寸必须命中白名单 85vh/50vh）。
publish 脚本据此拒绝发布（断言所有 workflow 必须 success），线上仍是 .573 —— 没有被坏版本覆盖。
修法：min-h-[70vh] → min-h-[50vh] + py-20，ratchet 回到基线 66/66。
```

### 验证
```
npm run gates：131/1035/6/66 四项全部回到基线，无新增
tsc 0 · lint 0 errors · npm test 60/60 · next build 成功
```

用户可见变化：节点页聊天输入框下方的操作提示改为中文；误入不存在的地址时是中文 404。

## 0.6.4-preview.574 — 2026-11-15

### 需求状态芯片不再是英文，404 页改成中文：逐页双档体检的第一批产出

```
`.573` 的文案门写着 "21/21 页 0 残留"，但打开 /requirements 一看：
  列表每行芯片写着 done / doing / pool，同一页上方筛选器却写「需求池 / 进行中 / 完成」
  详情页更明显：芯片英文，日期标签写成 start 2026-11-16 / due 2026-11-18
原因：门把整行（[data-requirement-id] / article）当正文跳过，芯片也被一起跳过。
```

### 改动
```
app/lib/status.ts
  + REQUIREMENT_COLUMN_LABEL（pool→需求池 · doing→进行中 · done→完成 · abandoned→已放弃）
app/requirements/page.tsx
  · 行内芯片走映射（不再渲染 column 原值）；筛选器 COLUMNS 复用同一份映射
  · 芯片加 data-status-chip —— 文案门"内容行里也要扫它"的挂钩
app/requirements/[id]/page.tsx
  · 头部芯片 / 子需求列表 / 父级选择器三处中文化
  · start → 开始、due → 截止
app/not-found.tsx（新）
  · 中文 404：页面不存在 + 三个出口（返回概览 / 打开军团 3D / 节点列表）
  · 说明文案压到一行（21 字上限），避免 1366 下断出孤字行
tests/requirement-column-label.test.mjs（新）
  · 14 条断言：单一来源 · 不许渲染枚举原文 · 芯片必须可被门取样 · 日期中文化
evidence/probes/i18n-ui-sweep.mjs
  · 内容行里的 [data-status-chip] 不再被跳过
  · 结论行带覆盖分母；取不到动态目标 → DEGRADED（退出码 3），不许"少测了还说全绿"
  · 节点详情取样改为"DOM 属性或 URL 二者其一"（桌面版 /nodes 会自动选中首节点）
deploy/laptop-pass.mjs（新）
  · 逐页双档体检取证：同一路由各截 1366 / 1920，并打印 header 高度与横向溢出
```

### 验证
```
tsc 0 · lint 0 errors · npm test 60/60 · oss-readiness 34/34 · next build 成功
1366/1920 截图：需求页芯片为「需求池 / 进行中 / 完成」；404 页全中文且说明一行
```

用户可见变化：需求列表与详情不再出现 done/doing/pool 与 start/due；误入不存在的地址时看到的是中文 404 与可用出口。

## 0.6.4-preview.573 — 2026-11-15

### 军团 3D：部门圆心不再"断词"，14 个部门名在 1366/1920 上都读得出来

```
截图复看时发现，圆心短名是"按字符数硬切"的：
  ANet       → ANe      （像拼错的品牌名）
  TMAI       → TMA
  无主 Agent → 无主A    （中英混切）
  未分组     → 未分     （1366 下；50px 的圆其实放得下三个字）
这是页面上最显眼的元素：14 个部门圆心，任何人一眼就看到。
```

### 改动
```
新增 app/lib/legion-labels.ts:
  legionCircleName(label, budget)  —— 按「中文/西文」分段，整段收或整段不收；
                                      中文 1.0 / 西文 0.6 计入预算；圆心永不为空
  legionCircleBudget(rx, fontSize) —— 预算由圆的像素宽度派生：clamp((2*rx-6)/fs, 1, 4)
                                      （旧写法硬编码"rx≥28 给 3 字，否则 2 字"）
app/legion/3d/page.tsx：
  圆心短名一处计算、两处使用（绘制 + 外层标签去重），导入补 legionCircleBudget
tests/legion-circle-name.test.mjs（新）：22 条断言
  含 2 条反向防回归：page.tsx 必须先算预算再取名；不许再出现 `rx >= 28 ? 3 : 2`
```

### 验证（双档截图逐字看）
```
1920：ANet / TMAI / 无主 / 未分组 / B站 / A站 全部完整
1366：同上（「未分组」由「未分」修正为完整三字）
toolbar/header 未回退：1920 = 28/98.5 · 1366 = 30/98.5 · 1280 = 30/98.5
tsc 0 · lint 0 errors · npm test 59/59 · oss-readiness 34/34 · next build 成功
```

用户可见变化：军团页每个部门圆心里写的是能读的部门名，不再出现 `ANe`、`TMA`、`无主A`、`未分` 这类断词。

## 0.6.4-preview.572 — 2026-11-15

### 军团 3D：1366/1280 笔记本上工具条不再换行，头部由 115px 降到 98.5px

```
在真实笔记本视口（1366×768 / 1280×720）上看图时发现两处观感问题：
  ① 工具条换行：第二行只剩一个孤立的「平台视角」胶囊
  ② 图例折行：最后一行只剩「Agent。」三个字

算术原因（同一份数据，三档实测）：
  控件自然宽合计 866 + 13×4 间隙 = 需求 918px
  可用宽：1920 → 918（正好放下）· 1366 → 868.3 · 1280 → 801.5
  ⇒ 1366 缺 49.7px、1280 缺 116.5px；收紧内边距最多省 ~82px，够 1366 不够 1280
```

### 改动（5 处，均在 app/legion/3d/page.tsx）
```
1) 「更多操作」开关：sm:hidden → min-[1440px]:hidden
2) 次要工具组：sm:contents → min-[1440px]:contents
   （<1440 折叠成抽屉，≥1440 仍平铺 —— 1920 观感完全不变）
   折叠项：演示模式 · 导出循环 · 1080p · 导出 PNG · 平台视角（一键可达，功能未删）
3) 组内 1080p 标签与「净屏后轻点画布恢复」提示：改为折叠态同样可见
4) 图例：圆心是网络，外三环依次是部门、成员与名下 Agent。
        → 圆心是网络；外三环：部门 / 成员 / Agent。（消除孤字行）
```

### 验证（双档判据：不许 1920 变差）
```
toolbar 高度：1920 = 28 · 1366 = 30 · 1280 = 30（全部单行，此前 1366/1280 为 60）
header 高度：1920 = 98.5 · 1366 = 98.5 · 1280 = 98.5（此前 1366/1280 为 115）
1366 截图确认：顶部只有一行控制条，孤立胶囊消失；图例一行显示完整
tsc 0 · lint 0 errors · npm test 58/58 · next build 成功
```

用户可见变化：笔记本尺寸下军团 3D 顶部更干净、画布多出约 16.5px 高度；桌面宽屏保持不变。

## 0.6.4-preview.571 — 2026-11-15

### 界面文案线封版：门覆盖 21 个目标（含节点详情两条路由）

```
`.570` 把门扩到动态路由后，`/nodes/<alias>` 里暴露出节点页的 tab 文案：
  Chat / Info（Events 上一版已改）。
同时用「选择器清点」把套件里按可见文案定位的英文全数列出，发现三处条件渲染的按钮：
  /requirements  Clear filters（仅在有筛选条件时渲染）
  /org           Clear（同上）
⇒ 这类文案平时不渲染，门扫不到，只能靠清点 + 源码 grep 发现。
```

### 改动（5 处）
```
app/requirements/page.tsx   Clear filters → 清除筛选
app/org/page.tsx            Clear → 清除
app/node/page.tsx           tab: Chat → 对话 · Info → 信息（Events → 事件 已在 .570）
```

### 门（evidence/probes/i18n-ui-sweep.mjs）
```
默认清单 18 → 21 个目标：
  18 条静态入口 + /requirements/<id> + /nodes/<alias> + /node?alias=<首个节点>
（后两者运行时取真实 ID/别名；取不到会显式打印"结论范围缩小"，不静默降级）
```

### 验证
```
tsc 0 · lint 0 errors · npm test 58/58 · next build 成功
i18n-ui-sweep：PASS，21 个目标全部「残留=0 面板=0 浮层=0」
```

### 封版口径
```
覆盖：18 条入口 + 需求详情 + 节点详情（/nodes/<alias>、/node?alias=）
      + 命令面板 + 帮助浮层 = 21 目标 × 3 类界面
判据：白名单制（非白名单拉丁词即报）+ 9 条数据/内容跳过规则
不覆盖：抽屉类（文件/日志/技能/密钥）、/tasks/<id> 等其它动态详情
复跑：node evidence/probes/i18n-ui-sweep.mjs <base>
```

用户可见变化：需求/组织/节点页的筛选按钮与 tab 中文化。无交互、接口、权限变化。

## 0.6.4-preview.570 — 2026-11-15

### 文案门覆盖到动态详情页，并修掉详情页最后 1 处英文

```
`.569` 的结论口径是「18 条入口」，我同时注明"动态详情页不在门内"。
本轮把门扩到动态路由：
  /requirements/<id>  运行时取页面上第一个详情链接
  /nodes/<alias>      运行时取第一个 [data-node-alias]
立刻在需求详情页发现：Add comment（真英文）、START / DUE（Hub 字段键，属数据）。
```

### 改动
```
requirements/[id]/page.tsx   Add comment → 添加评论
门（evidence/probes/i18n-ui-sweep.mjs）
  ① 动态目标改为轮询等待（15s），数据慢也不会漏
  ② 取不到动态目标时显式打印「动态路由纳入：0 条（结论范围缩小）」，不静默降级
  ③ 全大写短键名（START/DUE 这类 ≤14 字符）视为字段键/枚举，属数据
```

### 验证
```
tsc 0 · lint 0 errors · npm test 58/58 · next build 成功
i18n-ui-sweep：20 个目标（18 静态 + 需求详情 + 节点详情）全部「残留=0 面板=0 浮层=0」
输出示例：动态路由纳入：/requirements/req_19160bc5-…  /nodes/TMA云盘欧
```

### 结论口径（再次收紧）
```
可以说：18 条入口 + 需求详情 + 节点详情 + 命令面板 + 帮助浮层 = 0 英文残留。
仍不能说：抽屉类（文件/日志/技能/密钥）与其它动态详情（/tasks/<id> 等）在门内。
```

用户可见变化：需求详情页「添加评论」按钮中文化。无交互、接口、权限变化。

## 0.6.4-preview.569 — 2026-11-15

### 界面文案收口（第四轮）：把门的样本从 7 页扩到 18 页，修掉 20 处真英文

```
`.568` 之后我声称"界面中文化完成"，但依据只是 7 条路由。
把白名单门扩到 18 条入口后立刻浮出 75 处命中，其中约 20 处是真英文：
  /messages  导出 MD · Timeline · Grouped · Debug
  /logs      All 芯片 + 5 个动作名（login / login_failed / register / create_network / send_task）
  /servers   "N agent(s)"
  空态       消息 / 审计日志 / API Token / 网络 / 通用 五条整段英文
其余命中是数据（主机名、部门名、Agent 别名、模型名、from: 芯片）。
```

### 改动
```
messages/page.tsx      导出 MD · 时间线/分组 · 调试
logs/page.tsx          5 个动作芯片 + 行内动作名共用同一张映射（避免"芯片中文、列表英文"）
components/ServersDrawer.tsx   N agent(s) → N 个 Agent
components/EmptyState.tsx      5 条空态文案中文化
```

### 门（evidence/probes/i18n-ui-sweep.mjs）
```
默认清单 7 → 18 条入口：
  / /nodes /tasks /requirements /settings /admin /legion/3d
  /messages /logs /servers /scheduled-tasks /skillhub /providers
  /versions /changelog /org /legion /legion/plaza
新增数据跳过规则：
  [data-server-card-toggle]（服务器行：主机名）
  [data-department-id] / plaza-perspective-select（广场名片：部门/Agent/模型名）
  /^from:/（消息筛选芯片）
白名单补 MD（Markdown 格式名）
```

### 验证
```
tsc 0 · lint 0 errors · npm test 58/58 · next build 成功
i18n-ui-sweep（18 页 × 3 类界面）：PASS，18 页全部「残留=0 面板=0 浮层=0」
```

### 结论口径
```
可以说：18 条入口 + 命令面板 + 帮助浮层，界面文案 0 英文残留（白名单制门验证）。
不能说：全站绝对无英文 —— 动态路由（/nodes/<alias>、/requirements/<id>）与抽屉类
       不在门的路由清单内，需要单独口径才能声称覆盖。
```

用户可见变化：消息页/审计日志页/服务器抽屉/各页空态文案中文化。无交互、接口、权限变化。

## 0.6.4-preview.568 — 2026-11-15

### 界面文案收口（第三轮）：由「白名单式文案门」驱动的全量清点

```
前两轮靠人工词表 + 逐页翻检，连续漏掉四类区域：
  · 移动端底部导航（6 项）
  · 概览页拓扑控件（Show/Hide Topology、Ring/Grid/Tree、N working）
  · 任务状态芯片与行内状态（created/delivered/acked/... 、HIGH）
  · 顶部失败横幅句子（"104 tasks failed in the last 24h"）与附件卡片

本轮改为「白名单制检测」：浏览器门不再依赖人工词表，
凡 nav/aside/header/button/h1-h4/th/label/legend/role=tab 中出现 ≥2 个拉丁字母的单词即报，
只放行技术白名单与九类明确的数据/内容形态。它一次就把上面四类全揪出来了。
```

### 改动（17 个文件）

```
状态与芯片
  lib/status.ts            新增 STATUS_LABEL（created/delivered/acked/running/replied/
                           closed/failed/cancelled/expired/queued → 中文），单一来源
  tasks/TasksView.tsx      状态芯片改用 STATUS_LABEL · 「全部」· 接收方 · 日期占位
  components/TaskList.tsx  行内状态标签 · HIGH → 高优
  components/TopoGraph.tsx 「N 工作中」芯片 · 悬浮提示（工作中/空闲/离线）· 布局按钮 环形/网格/树形

导航与全局
  components/MobileNav.tsx 底部导航 6 项：节点/概览/任务/定时任务/SkillHub/设置
  components/Sidebar.tsx   Quick search → 快速搜索（按钮 + 折叠态 title）
  components/HealthBanner.tsx  横幅句子「近 24 小时 N 个任务失败」· CTA「查看失败」
  page.tsx                 Show/Hide Topology → 显示/隐藏拓扑
  nodes/NodesView.tsx      List/Grid → 列表/网格

需求与消息
  requirements/page.tsx    All → 全部 · Refresh → 刷新
  components/TaskChatPanel.tsx · messages/page.tsx
                           「↑ 加载更早的消息」· Loading… → 加载中…
  org/page.tsx             Refresh → 刷新
```

### 门的口径（evidence/probes/i18n-ui-sweep.mjs）
```
检测：控件与标题中的任意拉丁词（≥2 字母）
放行：技术白名单（Hub/Token/Session/SSE/URL/API/Provider/Model/Node/Agent/CommHub/Dashboard/SWR…）
      + 产品名 Agent Network + 数据值 default、P0–P3 + 品牌名 Slack
跳过（九类数据/内容）：
  ① <option> 与含 <select> 的容器（目录）  ② [data-node-alias] 与页内别名文本（Agent 名）
  ③ [data-node-list-rail]（节点列表栏）    ④ [data-task-id]/[data-requirement-id]/[data-msg-id]/article（正文）
  ⑤ 含中文的 h1–h4（内容标题）             ⑥ .leading-relaxed/.prose/[data-markdown]（聊天 markdown）
  ⑦ 含 <img> 的按钮（附件预览）            ⑧ 含文件扩展名的文本（附件卡片）
```

### 验证
```
tsc 0 · lint 0 errors · npm test 58/58 · next build 成功
i18n-ui-sweep（本地生产构建）：7 页全部「残留=0 面板=0 浮层=0」→ PASS
人工截图复核：/tasks /requirements /settings /admin /login × 1440 与 390
  移动端任务页确认：横幅、芯片 10 项、筛选、行内状态（运行中/已回复/高优）、底部导航 6 项 全部中文
```

用户可见变化：移动端底栏、概览拓扑控件、任务状态（芯片 + 行内）、失败横幅、快速搜索、加载更早消息全部中文化。
无交互、接口、权限变化。

## 0.6.4-preview.567 — 2026-11-15

### 界面文案收口（第二轮）：任务面板、拓扑、设置、无障碍标签共 113 处

```
背景：`.566` 之后，用新写的静态审计（deploy/i18n-static-audit.mjs）扫全部 86 个组件，
      发现 123 处未被 t() 包裹的英文界面文案 —— 它们分布在浏览器文案门扫不到的地方：
      任务抽屉/详情、Agent 卡片、拓扑图控件、管理台占位符、以及大量 aria-label。
```

### 改动（113 处 / 27 个文件）

```
任务相关
  TaskDrawer      任务详情 · 关闭任务抽屉 · 任务不存在 · 时间线 · 输入 · 输出
  TaskDetail      任务 ID： · 任务不存在 · 时间线 · 信息 · 内容 · 结果 · 暂无事件。
  TaskChatPanel   Dashboard 附件(alt) · 无内容 · 开始对话 · 优先级(aria/title) ·
                  发送消息 · 关闭对话
  TasksView       发起人 · 部门

拓扑与军团
  TopoGraph       网络拓扑 · 消息网络 · 拓扑布局(aria) · 环形/网格/树形布局(title) ·
                  悬停高亮；点击锁定 · 拓扑小地图(aria) · 节点大小 · 放大/缩小 ·
                  当前缩放 · 重置视图
  legion/3d       军团拓扑（副标题）
  legion          军团（标题）

设置与管理台
  settings        设置分组(aria) · 当前密码 · 新密码（placeholder+aria）·
                  CommHub 不可达 —— 恢复步骤 · SWR（5 秒刷新，3 秒去重）
  tokens          API Token · 创建 Token · Token 名称（例如 my-cli）·
                  Token 已创建（请立即复制，只显示一次）
  networks        网络 · 创建网络 · 网络名称 · 描述（可选）· 我的网络 ·
                  确认 · 取消 · 无需成员或 V3 鉴权 · 邀请 · 邀请码
  admin           查看全部 → · 发给所有在线节点的消息… · 任务内容… · 用户名 · 密码
  server-logs     服务器日志 · CommHub 标准输出 / 错误输出 · 重新加载
  servers         服务器

节点 / 消息 / 组织 / 登录
  NodesView       空闲 · 异常 · 别名 · 没有符合筛选的节点
  messages        消息 · 全部类型
  logs            审计日志
  org             组织架构
  node            编辑
  page（概览）    查看全部 → · 全部显示 · 没有符合「筛选」的 Agent ——
  login           请输入用户名 · 请输入密码

无障碍与通用控件
  AgentCard       进度 · 对话 · 详情
  UserBar         编辑资料 · 编辑 · 显示名称 · 邮箱 · 保存
  ChatPopover     关闭对话 · 调整对话窗口大小
  ServersDrawer   服务器面板 · 服务器
  Sidebar         切换菜单 · 打开命令面板 · Agent Network — 首页 · 网络
  EmptyState      该网络暂无 Agent · 暂无在线 Agent · 创建你的第一个 Agent
  HealthBanner    关闭提示条      NodeDetailHeader 复制别名
  CollapsibleSearch 清空并关闭搜索      CommandCenter 关闭命令中心
  CommandPalette  命令面板(aria)        RuntimeSupportMatrix 运行时
  ProviderFormModal 基础 URL
```

### 保留英文（有意为之，写进审计脚本白名单并附理由）
```
Agent Network（产品名）· API Token（与 Hub 接口同名）· Asia/Shanghai（IANA 时区示例）
CHANGELOG.md / SKILL.md（文件名）· Apache-2.0（协议）· Slug / Promise（字段/类型名）
Hub / Token / Session / SSE / URL / Node / Agent / Provider 等技术词
```

### 新增工具：`deploy/i18n-static-audit.mjs`（工作区工具，不进仓库）
```
判据：JSX 文本节点 >English< 与 title / aria-label / placeholder / alt 属性值
不报：已包 t('中文','English') 的双语实现、注释、代码 token、白名单技术词
价值：覆盖"永远打不开"的弹窗与条件分支 —— 浏览器门只能覆盖真实渲染到的页面
现状：扫描 86 个文件 → PASS（0 处）
```

### 验证
```
tsc 0 · lint 0 errors · npm test 58/58 · next build 成功
i18n-ui-sweep（本地生产构建）：7 页全部 残留=0 面板=0 浮层=0
i18n-static-audit：PASS（86 文件 0 处）
```

用户可见变化：任务面板/抽屉/详情、拓扑图控件、设置与管理台、无障碍标签全部中文化。
无交互、接口、权限变化。

## 0.6.4-preview.566 — 2026-11-15

### 快捷键帮助浮层（按 ? 打开）中文化，界面文案收口

```
背景：`.565` 之后唯一剩下的英文界面是快捷键帮助浮层（HelpOverlay，305 行）。
      它是"按 ? 才出现"的隐藏界面，之前的文案门只打开命令面板，没扫到它。
```

### 改动（74 处）
```
标题与操作：键盘快捷键 · 关闭帮助（aria）· 按 ? 显示 / 收起 · 或按 esc 关闭
分组名 6 条：全局 / 跳转（vim 风格：先按 g 再按字母）/ 需求列表 /
            命令面板 / 军团（2D / 3D）/ 拓扑画布
跳转表 10 条：概览 · 任务 · 节点 · 需求 · 军团 · 消息 · 网络 · 管理台 · 设置 · 审计日志
            （渲染为「前往<页面>」）
说明 47 条：命令面板、行移动、状态筛选、拓扑画布全部手势
            （悬停图例 / 点胶囊 / 锁定厂商 / 点边中点徽标 / 点「+ N 条更多」…）
保留英文：Ctrl+K / Esc / Space / Tab / Enter / kbd 键名 / Anthropic / OpenAI / A / O / 书
```

### 文案门扩展（第 15 门）
```
新增浮层扫描：按 ? → 等 600ms → 确认 dialog → 扫 → Esc
输出改为： 残留=X  面板=Y  浮层=Z
未打开时打印「未打开」，不静默放行
```

### 套件断言同步
```
verify-board.mjs（5 处）
  /Legion \(2D \/ 3D\)/i  → /军团（2D \/ 3D）/
  /one Tab stop/i          → /只有一个 Tab 停靠点/
  Go to Legion / Requirements / Audit Log → 前往军团 / 前往需求 / 前往审计日志
```

### 验证
```
tsc 0 · lint 0 errors · npm test 58/58 · next build 成功
i18n-ui-sweep（本地生产构建）：7 页全部 残留=0 面板=0 浮层=0
```

用户可见变化：快捷键帮助浮层界面语言统一为中文。无交互、接口、权限变化。

## 0.6.4-preview.565 — 2026-11-15

### 命令面板（⌘K / Ctrl+K）中文化，并把隐藏界面纳入文案门

```
背景：`.564` 把首屏界面中文化后，新加的界面文案门（health-all 第 15 门）
      在线上抓到 14 条残留 —— 全部来自命令面板：
        Go to Overview / Go to Tasks / … / Toggle theme / Copy current URL
        Show keyboard shortcuts / Pin topology filter / Clear topology filters
      面板默认不渲染，所以之前的"7 页 0 残留"只覆盖了首屏。
```

### 改动
```
命令面板 41 条
  分组名：Recents / Agents / Tasks / Actions / Navigate → 最近 / Agent / 任务 / 操作 / 导航
  导航 20 条：Go to X → 打开概览 / 打开任务 / 打开失败任务 / 打开节点 /
              打开军团（2D）/ 打开军团（3D）/ 打开需求 / 打开组织架构 / 打开版本 /
              打开变更记录 / 打开定时任务 / 打开 SkillHub / 打开服务器 / 打开 Providers /
              打开消息 / 打开网络 / 打开审计日志 / 打开服务器日志 / 打开管理台 / 打开设置
  动作 10 条：切换主题 / 复制当前链接 / 查看键盘快捷键 /
              锁定拓扑筛选（工作中 / 空闲 / 离线 / Anthropic / OpenAI / 书生）/ 清除拓扑筛选
  提示语 15 条：全队一览 / 全部任务状态 / Agent 舰队 / Agent 之间的消息 / 管理网络 /
               注册 / 登录 / 操作记录 / CommHub 标准输出 / 错误输出 / 服务概览与广播 / 连接 / 账号 / 资源 …
  分组取值同步改（TS 联合类型改了就必须改 38 处取值，否则 tsc 报 TS2322）

文案门扩展（evidence/probes/i18n-ui-sweep.mjs）
  新增：Ctrl+K 打开面板 → 等 900ms → 确认 [role="dialog"] 出现 → 扫面板内文案 → Esc
  输出格式：残留=N  面板=M
  未打开面板时打印「面板=未打开」，不静默放行（把"没扫"与"没问题"区分开）

套件断言同步（不是放宽门，是断言跟着文案走）
  verify-board.mjs：helpText.includes('Go to Legion/Requirements/Audit Log')
                 → includes('打开军团 / 打开需求 / 打开审计日志')
```

### 验证
```
tsc 0 · lint 0 errors · npm test 58/58 · next build 成功
i18n-ui-sweep（本地生产构建）：7 页全部 残留=0 面板=0
  对比：线上 .564 为 首屏 0 / 面板 14（14 条文案 × 7 页命中）
```

用户可见变化：命令面板界面语言统一为中文。无交互、接口、权限变化。

## 0.6.4-preview.564 — 2026-11-15

### 界面语言统一：侧栏、设置、管理台、任务、需求、概览（i18n 第 2–4 批，72 处）

```
背景：`.563` 完成 /node 与 /nodes（20 处）后，用结构化的界面文案门复查，
      发现"界面一半中文一半英文"的主因不在页面正文，而在**每一页都会看到的侧栏**，
      以及设置页的文案数据模型（app/lib/settings-model.ts）。

术语白名单（保留英文）：Hub / Token / Session / SSE / URL / API / Provider / Model / Node / Agent / Cookie
—— 与 Hub 接口、客户端报错信息同名，翻译后反而对不上文档。

侧栏（12）：节点 · 军团 · 版本 · 变更记录 · 概览 · 定时任务 · 任务 · 需求 · 组织 · 服务器 · 管理台 · 设置
           （SkillHub / Providers 两个技术入口保留英文）

设置页（16）：
  分段导航与分组标题：账号 / 连接 / 团队 / 外观 / 资源 / 关于（数据在 lib/settings-model.ts）
  资源卡 8 张：成员与访问权限 · 组织架构 · API Token · 网络 · 模型 Provider · 消息 · 审计日志 · 服务器日志
  按钮：管理 / 打开            主题：深色 / 浅色 / Slack 紫 / 跟随系统
  状态：未配置 / 未设置 / Vercel 环境变量 / 本地文件（~/.anet/config.json）/ 已配置（…）
  操作：修改密码 · 服务器日志 · 退出登录（含说明句）

管理台（8）：管理台 · 状态 · 操作 · 用户 · 广播 · 发送任务 · 注册 · 在线会话 · 注册用户（V3）

任务 / 需求（2）：页面主标题「任务」「需求」

概览（11）：统计条 在线 / 工作中 / 离线 / 总数 · 占全队 % · 利用率 % · 在线状态不可用
            过滤胶囊 全部 / 工作中 / 空闲 / 离线

退出登录（4 处一并收敛）：侧栏底部 · 设置页账号组 · 顶部用户条 · 命令面板（清除会话）

验证：
  tsc 0 · lint 0 errors · npm test 58/58 · oss-readiness 34/34
  next build 成功
  i18n-ui-sweep 门（7 页 × 49 词，只扫 nav/aside/header/button/h1-h4/th/label/legend/role=tab）
    /  /nodes  /tasks  /requirements  /settings  /admin  /legion/3d  全部 0 残留

用户可见变化：整站界面语言统一为中文；任务标题、需求正文、Agent 名等内容数据保持原样。
无交互、接口、权限变化。

门本身的三次修订（写进 docs/daily-ledger-20261115.md）：
  v1 全文匹配       → 命中 agent 对话内容，假阳性
  v2 剔除 markdown  → 仍命中任务标题 / 需求正文 / JSON 片段
  v3 只扫控件与标题 → 内容天然不在其中，才是"界面文案"的正确口径
```

### 军团 3D 头部高度差异（原"残留 #12"）定案：不是缺陷，不做代码改动

```
四档实测（evidence/probes/header-height-owner.mjs）：
  1920×1080 / 1440×900  标题块 98.5  工具条 28  header 98.5  图例 1 行
  1366×768  / 1280×720  标题块 115   工具条 60  header 115   图例 2 行

结论：真实差异 16.5px 来自图例文字换行；工具条 60px < 标题块 115px，对头部高度贡献为 0。
过程：曾试"窄屏让工具条独占整行"，工具条回到 28px 但头部升到 134.5px，已回退，未进入任何发布。
若将来要省这 16.5px，正确做法是缩短图例文案到一行内。
```

## 0.6.4-preview.563 — 2026-11-15

### 节点列表与节点详情页文案中文化（第 1 批，20 处）

```
背景：`.562` 把 /providers 改中文后，全站审计发现英文界面文案 98 条分布在 33 个文件，
      于是按"用户最常见"优先分批处理。本批为第 1 批：/nodes 与 /node 两个每天都会看的页面。

改动（仅文案，逻辑与交互零变更）：
  /node（11 处）
    Click Capture to view terminal output → 点击「采集」查看终端输出
    External schedules → 外部日程
    No external schedules reported by this node. → 本节点未上报外部日程。
    No alias specified. → 未指定别名。
    Back to dashboard → 返回概览
    Node Info → 节点信息
    Current Task → 当前任务
    Last Output → 最近输出
    Send Task → 发送任务
    No task events yet → 暂无任务事件
    Cancel → 取消
  /nodes（9 处）
    Online / Offline / Working / Blocked → 在线 / 离线 / 工作中 / 阻塞
    Tap to chat → 点击对话
    Current task / Current Task → 当前任务
    Status → 状态
    Updated → 更新时间

验证：tsc 0 · lint 0 errors · npm test 58/58
注意：本地 dev 曾给出陈旧渲染（Turbopack 缓存），本地核对以源码 grep 与生产构建为准。
```

用户可见变化：节点列表与节点详情页不再中英混排。无交互/接口变化。

## 0.6.4-preview.562 — 2026-11-15

### 模型供应商页文案统一为中文（原来中英混排）

```
症状（用户可见）：/providers 同一页面里中英混排——
  标题 `Model Providers`、空态 `No model providers`、状态 `key set` / `no key`、
  行内动作 `Test` / `Edit`、说明段 `Configure model providers and per-server reachability…`，
  而同一页的按钮又是中文（新增供应商 / 连通性测试 / 停用）。

修法：10 处文案统一为中文，不改任何逻辑与交互：
  模型供应商 · 还没有配置模型供应商 · 添加供应商后可登记其模型，并按服务器测试连通性。
  已配置密钥 / 未配置密钥 · 测试 / 编辑 · 预览数据
  配置模型供应商，并按服务器测试连通性。API 密钥以只写方式存入密钥库，永不显示。

验证：
  tsc 0 · lint 0 errors · npm test 58/58 · 本地截图逐段确认（整页无英文残留、中文排版不溢出）
```

用户可见变化：模型供应商页不再中英混排。无交互/接口变化。

## 0.6.4-preview.561 — 2026-11-14

### `/tasks` 修掉“短内容多滚 31px”（同类缺陷第 8 处）

```
症状：任务列表较短时（例如筛选后无结果），1440 视口下整页多出 31px 滚动 ——
      恰好等于健康横幅高度。内容一长（实测 265px）它就被盖住，所以历次抽查都漏掉。

根因：app/tasks/TasksView.tsx 里 5 处 `min-h-screen`（=100vh），
      而健康横幅占 31px ⇒ 100vh + 31 > 视口。

修法：与其余 7 处同类修复保持一致 ——
      改为 `min-h-[calc(100dvh-var(--health-banner-h,0px))]`。

发现方式：新加的“全站滚动普查”健康门（第 14 门）首次运行时抓到（20 条路由里唯一红项）。
判据：横向溢出 > 0，或纵向溢出落在 1–120px，即判红。
```

用户可见变化：任务页在内容较少时不再出现一条无意义的滚动条。无交互/接口变化。

## 0.6.4-preview.560 — 2026-11-14

### 军团 3D：未读角标请求让路，首屏编制提前约 800ms

```
问题：/legion/3d 首屏要等 /api/hub/people（编制）才能开始画；而侧栏未读角标那条
      200 条 /api/hub/messages 与它同刻发出，两者在 Hub 上互相排队。

证据（线上 1440，每条件 5 次取中位数，证据见 evidence/probes/legion-phase-timing.mjs）：
  基线                people 1404ms · 编制就绪 4296ms
  掐掉 messages       people  722ms · 编制就绪 3477ms   （-49% / -19%）
  掐掉 overview       people 1284ms · 编制就绪 3840ms   （-9% / -11%，收益小）
  ?deferChrome=1      people 1908ms · 编制就绪 7974ms   （反而更慢：整条链起点被推后）

做法（只影响 /legion/3d 一个路由）：
  · 新增 useLegionGate()：在该路由上，未读角标的两条 messages 请求要等
    「该页编制就绪」（document.documentElement.dataset.legionDataReady === '1'）之后再发，
    最多等 3s 兜底；
  · 3D 页在 layout.nodes > 100 时置位 legionDataReady。
  · 2D /legion 与 /legion/plaza 不加门（那两页首屏关键路径不是 people，加门只会让角标白等）。

代价：军团 3D 页的未读角标最多晚 3 秒出现（其它页面不变）。
验证：本地实测 messages 起始时刻从"与 people 同刻"变为"编制就绪之后"；npm test 58/58 通过。

## 0.6.4-preview.559 — 2026-11-14

### 军团 3D：修复 `?pitch=`（俯角诊断参数）在桌面端完全不生效

```
症状：?pitch=0.20 / 0.85 / 1.40 三档画面完全相同。
      用 Agent 环的投影高宽比（≈ sin 俯角）量：0.927 / 0.928 / 0.929（跨度 0.002），
      而对照通道 ?view=yaw,pitch,zoom 跨 0.257（0.711 / 0.968）⇒ 是参数没被读，不是相机不支持。

根因：初始化视角时桌面端直接写 `{ ...DEFAULT_VIEW }`，
      而 `?pitch=` 只在三条支路被读过：「窄屏」「有保存视角」「有分享链接」。
      最常见的「桌面 + 首次访问」永远读不到 —— 这也是早前俯角对照只能用 ?view= 绕的原因。

修法（三处，默认行为零变化）：
  ① 初始视角改为 pitchDefault(narrow)：桌面仍是 0.85，窄屏仍是 1.02，有 ?pitch= 则用它；
  ② 分享链接分支：诊断参数优先；
  ③ 末尾分支只改 pitch，不重置整份视角（原来会把 yaw/zoom 打回默认）。

验证（本地 dev，六档）：
  默认 0.928 · ?pitch=0.20 → 0.712 · ?pitch=0.85 → 0.929 · ?pitch=1.40 → 0.991
  跨度 0.279 ⇒ PASS；与 ?view 对照（0.711 / 0.969）一致 ⇒ 两条通道现在等价。
```

用户可见变化：无（默认俯角与画面都不变）。改的是诊断通道：
`?pitch=` 现在真的能一次构建扫多个俯角，俯角定稿比较不必再绕 `?view=`。

## 0.6.4-preview.558 — 2026-11-14

### 军团 3D：取景改用「边界纪元」，并补上回退分支的层高缩放

```
症状：同一构建、同一数据，桌面收束 zoom 会在 1.187 / 1.212 / 1.240 之间变化（差 4.2%）。
      偏大时内容包围盒 764px，越出安全区 35px，最外层 Agent 点又压回图例区。

复现配方（无需改代码）：把 /api/hub/session-status 延迟 2500ms
  ⇒ 图例（状态计数）晚出现 ⇒ 安全区在取景时是 760px，稳定后才是 729px
  ⇒ 若这次缩小落在"取景被入场挡住的窗口"里，画面会永久停在按 760 算出的 1.240

两处缺陷：
  ① `fitPending` 是**一次性事件**：边界缩小的那一帧如果取景被挡（入场/静默窗口），
     这次请求就丢了，之后没人再喊。
  ② .557 的层高修复漏了回退分支：某圈暂无节点时仍回退成未乘 LOOK_TIER 的旧值，
     于是"编制分批到达"的瞬间取景用的模型又缩水 2%。

修法：
  ① 新增「边界纪元」boundsEpoch：measure() 每判定边界变化就 +1；
     取景条件加上 fittedEpoch !== boundsEpoch，且只有"真的算出 fit"才记账
     ⇒ 语义变成"取景必须用当前这份边界算过一次"，被挡不会丢。
  ② 回退分支同样 ×LOOK_TIER，与绘制保持同一个来源。

对照（同一配方，桌面）：
  修前 1.240（内容 764px，越界 10 个，最大 18.2px）
  修后 1.187–1.192（内容 731–735px，越界 1 个，最大 11–13px，仍在页头前 16px 间隙内）
  无延迟加载 3 次全部 1.192（修前 1.187 / 1.212 / 1.240 三种）
  三视口 drift 判据 19/19 PASS（1440 占安全区 101% / 390 98% / 320 94%）
```

用户可见变化：桌面首次进入时画面不再"偶尔偏大一点点再不动"；最外层 Agent 点稳定留在图例上方。
无交互/接口变化。

## 0.6.4-preview.557 — 2026-11-14

### 军团 3D：桌面取景不再把最外层 Agent 环压到图例行上

```
症状（新探针量出，既有 272 条军团检查全部看不见）：
  1440 视口有 19 个 Agent 实体越出页面安全区底部 27–35px，
  也就是最外那一圈 Agent 点画进了图例/状态行所在的区域。
  数据规模未变（353 Agent / 14 部门 / 9 成员 / 1 核心），页面不报错、首屏时间正常。

根因（单一来源被破坏）：
  绘制：nodeToVec3(..., LOOK_TIER)  → 层高 ×1.3，并叠加部门下沉
  取景：ringPath(ring.radius, RING_HEIGHT[ring])  → 层高原值，未乘 1.3、未算下沉
  ⇒ 取景用的解析模型比真实场景矮 30%，最下层自然溢出。

修法：每圈层高极值改由绘制同一个函数 nodeToVec3 产出，取该圈 min/max 两条环轨迹的并集
      （逐节点投影会依赖 yaw，历史上得到过 113/115/121 三种 zoom，故不采用）。

对照（同一支探针 evidence/probes/legion-drift-clip.mjs）：
  1440  越界实体 19 → 1（最大越出 35.1px → 11.2px，仍在页头前 16px 间隙内）
        桌面缩放 1.231 → 1.190（-3.3%），内容仍占安全区高度 100%
  390   越界 0 → 1（部门盘擦边 3.8px）
  320   越界 0 → 0，缩放不变
```

用户可见变化：桌面军团 3D 的画面整体略小 3.3%，但最外层 Agent 不再与图例行重叠；无交互/接口变化。

## 0.6.4-preview.542 — 2026-11-13

### 首屏请求精简：做成**默认关闭的实验开关**（`?deferChrome=1`）

```
诊断：线上 /legion 首屏一次触发 8–10 个 /api/hub/*，上游 Hub 串行处理
      （单接口 0.22s → 8 路并发 1.6–1.8s），首屏必须等 people + departments ⇒ 3.8–7.2s。
做法：新增 app/lib/chrome-defer.ts
      · useChromeDeferMs()：仅当 URL 带 ?deferChrome=1 时返回 1500，否则 0
      · useDeferredKey(key, ms)：ms=0 立即返回 key（默认路径与现状完全一致）
      接入两处非首屏必需请求：Sidebar 的 overview、HealthBanner 的 task-stats
```

| 本地双模式对照（1440，首次发起时刻） | 默认 | `?deferChrome=1` |
|---|---|---|
| networks | 335ms | 238ms |
| people / departments | 916 / 916ms | 697 / 697ms |
| overview | 911ms | **1805ms** |
| task-stats | 923ms | **1805ms** |

```
默认路径与改动前一致（overview/messages 仍在 ~911ms 发起），开关路径延后 ~0.89s ⇒ 机制成立。
线上 A/B（/legion vs /legion?deferChrome=1）将在发布后测，不作为本版已验收项。
```

### 一处必须记录的实现错误（本地验证拦下）

```
第一版把 hook 写进三元：ready && networkId ? useDeferredKey(...) : null
⇒ React #311（hook 数量随渲染变化）⇒ 本地整页 "This page couldn't load"
⇒ 已改为无条件调用（deferMs + key 分开计算）。若直接发布会让所有带侧栏的页面白屏。
```

### 验证

| 项 | 结果 |
|---|---|
| tsc / color-ratchet / build | 0 错误 / 无超基线 / 通过 |
| 本地双模式请求时刻 | 见上表（默认不变、开关延后） |
| 页面可加载 | /legion 正常渲染（无 #311） |

---

## 0.6.4-preview.547 — 2026-11-13

### 2D 军团：取景加高度约束 + 舞台高度派生 ⇒ 桌面三档不再有整页滚动条，且团不被裁

```
`.546` 只修了 1440（页面 min-h 派生），1280/1024 仍多 41/77px：
  根因是舞台高度写死 sm:h-[calc(100dvh-9.5rem)]，既没算横幅 31px，也没算真实头部高度。
`.546` 试过把舞台改成派生高度 ⇒ 三档溢出归零，但 1024 图表被推到 178% 且外环被裁，
  因为 2D 自动取景 fitNarrow() 只用宽度算 k（1024 下 SVG 只有约 570px 宽，被当成窄屏）。
```

| 改动 | 说明 |
|---|---|
| `fitNarrow` 加高度约束 | `k = clamp(1, 1.8, min(宽×0.88/图形宽, (高-64)×0.92/图形高))` |
| `applyStageHeight`（回调 ref + resize/横幅变化） | 舞台高 = 视口 − 舞台顶部 − 下方内边距 − 4，下限 420；带 `data-stage-height` 取证标记 |
| 尺寸变化后清 `fitKey` 并重新取景 | `.546` 缺的就是这一环 |

### 实测（本机构建；每条都先断言 SVG 存在、377 节点、无 pageerror）

| 视口 | 舞台高 | 溢出 | 被裁节点 | 缩放 | 判定 |
|---|---|---|---|---|---|
| 1440 | 853 | 0 | 0 | 100% | PASS |
| 1280 | 603 | 0 | 0 | 100% | PASS |
| 1024 | 535 | **0**（原 77） | **0**（`.546` 试改时为 178% 且越界） | 121% | PASS |
| 390 | 523 | 140（移动端允许滚动） | 0 | 105% | PASS |

### 量具修正

```
legion-cold-start 之前单次采样：同一版本连跑两次 390 得 5286ms / 7248ms（load average 6–8）
⇒ 改为每视口 3 次取中位数，报告保留全部样本；判据仍 ≤6000ms
   改后实测 1440 5515ms、390 4759ms，PASS
```

### 验证

| 项 | 结果 |
|---|---|
| tsc | 0 错误 |
| lint | 0 error |
| build | 通过 |
| 四档（溢出 + 裁切 + 渲染断言） | 全部 PASS |

---

## 0.6.4-preview.556 — 2026-11-14

### 移动端一屏页多滚 80px：先修 `/legion`（外壳只写变量，不改布局）

```
成因（390×1600 实测）：页面根 min-height = 1543（=1600−横幅 57，正确），
但外壳内容区带 pb=[calc(5rem+…)] = 80px 底部让位（给固定 Tab 栏），相加 1623 > 1600 ⇒ 溢出恰为 80。
桌面 pb=0，因此桌面从未出现该问题。
```

| 改动 | 说明 |
|---|---|
| `AppShell` | 把内容区 `padding-bottom` 镜像成 `--shell-bottom-pad`（移动 80 / 桌面 0）。**只写变量，不改变任何布局** |
| `app/legion/page.tsx` 根节点 | `min-h-[calc(100dvh - 横幅 - var(--shell-bottom-pad,0px))]` |

### 实测（三档视口，两侧对照）

| 页面 | 视口 | 线上 `.555` | 本机 `.556` |
|---|---|---|---|
| `/legion` | 390×1600 | 80 | **0** |
| `/legion` | 390×844（真实手机） | 140 | 140（原本就是内容超出，未变化） |
| `/legion` | 1440×2400 | 0 | 0（桌面零变化，变量为 0px） |

内容位置不变：两侧页面内最靠下的文本元素底边均为 **1333**（视口 1600），改动只影响页面最小高度。

### 主动回退与暂不改动的部分

```
/legion/plaza：390×844 两次读数出现 80 与 830（卡片渐进加载导致内容方差极大）
  ⇒ 无法用溢出证明"改好了"，也无法证明"没改坏" ⇒ 已回退，改记为待办（需先解决方差才能验证）
/nodes：本身有"高度与滚动无关"的防自激逻辑（NodesView 注释记录过 924→1004→1084→1164 自激）
  ⇒ 不动；--shell-bottom-pad 不参与那段计算
```

### 验证

| 项 | 结果 |
|---|---|
| tsc / lint / build | 0 / 0 / 通过 |
| 390×1600 | 80 → 0 |
| 390×844 | 140 → 140（内容决定，未回归） |
| 1440×2400 | 0 → 0（桌面零变化） |

---

## 0.6.4-preview.555 — 2026-11-14

### 平台视角（/legion/plaza）根节点扣横幅 —— 31px 家族真正的最后一块

```
上一版我曾把 plaza 从待办里移除，理由是"1440×1000 实测溢出 0"。
换到 1440×2400（内容比视口短）再测：线上 plaza 溢出 31 —— 结论错了。
教训：判断"有没有多余滚动条"必须至少两档视口高度；1000 高时内容正好填满，缺陷被完全掩盖。
```

| 改动 | 说明 |
|---|---|
| `app/legion/plaza/page.tsx` 根节点 | `min-h-screen` → `min-h-[calc(100dvh-var(--health-banner-h,0px))]`；`fullscreen` 分支（`h-dvh`）不动 |

### 前后对照（1440×2400，严格前置：横幅已存在且 `--health-banner-h` = 31px）

| 版本 | 横幅 | 变量 | 溢出 | 页面根 min-height |
|---|---|---|---|---|
| 线上 `.554`（未修） | 31px | 31px | **31** | 2400 |
| 本机（已修） | 31px | 31px | **0** | **2369** = 2400 − 31 |

### 量法补充（本次新增纪律）

```
读"整页高度"类指标必须满足两条：
1) 至少两档视口高度（1000 与 2400），否则短内容态被内容高度掩盖
2) 先断言健康横幅已插入且 --health-banner-h 非空，否则量到的是"还没有横幅"的瞬间（会得到假 0）
```

### 验证

| 项 | 结果 |
|---|---|
| tsc | 0 错误 |
| lint | 0 error |
| build | 通过 |
| 高视口对照 | 31 → 0，根 2400 → 2369 |
| /login（对照） | 两侧均 0 |

---

## 0.6.4-preview.554 — 2026-11-14

### 需求详情页（/requirements/[id]）六处根节点扣横幅 —— 31px 类问题收口

```
实测：/requirements/<不存在的 ID>（错误态，短内容）整页溢出 31px。
该文件有 6 处页面级根：错误态、两种空/异常态、data-detail-root（内容态）、
"正在确认当前网络…"、以及另一分支。
```

| 改动 | 证据 |
|---|---|
| 六处 `min-h-screen` → `min-h-[calc(100dvh-var(--health-banner-h,0px))]`（该文件计数现为 0） | 错误态溢出 **31 → 0**（根 969） |
| 合法详情页不受影响 | 两侧一致：溢出 1273、有内容、无"找不到"、无 pageerror |

### 顺带从待办中移除两项（测不出缺陷）

```
/tasks：溢出 265 由任务列表内容本身造成，31px 被淹没，无法证明是缺陷 ⇒ 不再列为待办
/legion/plaza：实测溢出 0 ⇒ 不需要改
/login：无应用外壳，--health-banner-h 恒为 0 ⇒ 不需要改
```

### 31px 短内容态问题覆盖现状（6 处已修并验证）

```
/legion（.546）· /（.552）· /messages（.552）· /requirements（.552）
/node 三处根（.553）· /requirements/[id] 六处根（.554）
```

### 验证

| 项 | 结果 |
|---|---|
| tsc | 0 错误 |
| lint | 0 error |
| build | 通过 |
| 错误态 | 31 → 0 |
| 合法详情页 | 两侧一致（1273、有内容、无错误） |

---

## 0.6.4-preview.553 — 2026-11-14

### 节点详情页（/node）三处根节点扣掉横幅高度

```
线上实测 /node?alias=... 整页溢出 31px（横幅高度），根节点写死 min-h-screen(100dvh)。
该文件里有三个根：无 alias 兜底页、有 alias 详情页、Suspense fallback（Loading…）。
第一版只改了详情页，用 /node（不带 alias）验证时读到的仍是旧值 —— 同一文件里测的和改的不是同一处。
```

| 位置 | 处置 | 证据 |
|---|---|---|
| 无 alias 兜底页 | `min-h-screen` → `min-h-[calc(100dvh-var(--health-banner-h,0px))]` | 溢出 **31 → 0**，根 min-height **969** |
| 有 alias 详情页 | 同上 | 根 1000 → **969**；整页 31 → 24（剩余 24 为内容本身高度） |
| Suspense fallback | 同上 | **未直接测量**（一闪而过，抓不到稳定窗口）；与同页同一变换 |

该文件 `grep -c min-h-screen` 现为 **0**。

### 六路由回归（本机构建）

```
/  /messages  /requirements  /nodes  /legion  /providers
→ 无 pageerror、无横向溢出；对照组 /nodes /legion /providers 溢出仍 0
```

### 验证

| 项 | 结果 |
|---|---|
| tsc | 0 错误 |
| lint | 0 error |
| build | 通过 |
| /node 两分支 | 31→0、31→24（根 969） |
| 六路由 | 干净 |

---

## 0.6.4-preview.552 — 2026-11-14

### 三个主页面的"短内容态"不再多出一条 31px 滚动条

```
背景：健康横幅是异步插入的 31px 高条。页面根节点若写死 min-h-screen(100dvh)，
"刚好一屏"的状态（加载骨架 / 空态 / 错误态）就会多出 31px，出现一条不必要的整页滚动条。
/legion 在 `.546` 已用同一手法修好（1031 → 1000）。
```

| 页面 | 根节点改动 |
|---|---|
| `app/page.tsx`（总览） | `min-h-screen` → `min-h-[calc(100dvh-var(--health-banner-h,0px))]` |
| `app/messages/page.tsx`（消息） | 同上 |
| `app/requirements/page.tsx`（需求） | 同上 |

### 前后对照（同一探针、同一加载期：骨架出现时每 250ms 采样）

| 版本 | 骨架期溢出样本 | 最小 |
|---|---|---|
| 线上 `.550`（未修） | 31, 31, 31, 31 | **31** |
| 本机（已修） | 0, 0, 0, 0, 0, 0, 0, 0 | **0** |

六路由复核：`/` `/messages` `/requirements` 无 pageerror、无横向溢出；
对照组 `/nodes` `/legion` `/providers` 溢出仍为 0（未受影响）。

### 未纳入本版（已记为待办，含原因）

```
app/tasks/TasksView.tsx（内部 5 处，列容器依赖满高，只该改根节点）
app/node/page.tsx（3 处，含居中态）· app/requirements/[id]/page.tsx（6 处）
app/legion/plaza/page.tsx（待与取景一起看）· app/login/page.tsx（无外壳，变量恒为 0）
```

### 验证

| 项 | 结果 |
|---|---|
| tsc | 0 错误 |
| lint | 0 error |
| build | 通过 |
| 骨架期对照 | 31 → 0 |
| 六路由 | 无 pageerror、无横向溢出、对照组不变 |

---

## 0.6.4-preview.550 — 2026-11-14

### 导出 PNG：不再把"还没解码完的头像"导成通用人形图标

```
现象（线上 .549 实测）：
  页面就绪后 2.5s 点「导出 PNG」→ 成员全是通用人形图标
  同一页面等 9s 再导 → 真实头像
根因：avatarImage(url) 只在图片 complete 时才画，否则画 fallback；导出抢在解码前。
影响：导出的图正是拿去群里/PPT 传播的那张 —— 传播版比线上看到的还差。
```

| 改动 | 说明 |
|---|---|
| `exportPng` 开头 | 收集全部成员头像 URL，`await Promise.all(...)` 等解码；**上限 2.5s**，超时用现有缓存继续，不阻塞导出 |

### 实测（本机，条件与缺陷完全对称：同样只等 2.5s 就点导出）

| 版本 | 2.5s 导出 | 成员头像 |
|---|---|---|
| `.549` | 1232×1059 · 1971KB | 全是通用人形图标 |
| `.550` | 1232×1059 · 1971KB | **真实头像** |

### 验证

| 项 | 结果 |
|---|---|
| tsc | 0 错误 |
| lint | 0 error |
| build | 通过 |
| 导出（2.5s 条件） | 真实头像，尺寸与标题/计数/图例完整 |

---

## 0.6.4-preview.549 — 2026-11-14

### 军团图例：数据未到时不再把「未知」画成 0

```
现象：打开 /legion 或 /legion/3d 的头 3–5 秒，底部图例显示
      「运行中 0 · 空闲 0 · 阻塞 0 · 错误 0」—— 看起来像"全军归零/全挂"。
      但这时 people/departments 还在路上，我们其实并不知道。
根据：`docs/` 与交接里反复强调"不把未知呈现为已知"。0 是一个断言，不是占位。
```

| 改动 | 说明 |
|---|---|
| 2D 与 3D 图例 | `agentsKnown = layout.nodes.some(n => n.kind === 'agent')`；未就绪时数字位显示 `—` |
| 布局 | 占位符与数字同样一位宽，数据到达不引起跳动 |

### 实测（本机，1440）

| 页面 | 1.5s | 8.5s | 判定 |
|---|---|---|---|
| `/legion/3d` | `运行中—` | `运行中8` | PASS |
| `/legion` | 图例此时尚未渲染 | `运行中8` | PASS |

判据含两条：早期必须是占位符，**稳态必须是数字**（防止占位符永久留下）。

### 验证

| 项 | 结果 |
|---|---|
| tsc | 0 错误 |
| lint | 0 error |
| build | 通过 |
| 双时刻判据 | 2D / 3D 均 PASS |

---

## 0.6.4-preview.548 — 2026-11-14

### 2D 军团：桌面三档不再有整页滚动条、且团不被裁（`0.6.4-preview.547` 的验收红已全部修掉）

```
`.547` 曾生成产物但验收在 390 上红了 2 项，未上线、编号不复用：
  390:2dTouchDragPans    —— 单指拖动被"反复重取景"冲掉
  390:2dResetReturnsToFit —— 重置回不到自动取景（1.320 → 1.000）
```

### 三层根因与修法

| # | 现象 | 根因 | 修法 |
|---|---|---|---|
| 1 | 1280/1024 多出 41/77px 整页滚动条 | 舞台高写死 `100dvh-9.5rem`，没算横幅与真实头部 | 舞台高派生（视口−顶部−下方内边距−4，下限 420），带 `data-stage-height` 取证 |
| 2 | 1024 改成派生后图被裁（178%） | `fitNarrow` 只按宽度算 k（1024 下 SVG 仅约 570px 宽，被当成窄屏放大） | 取景加高度约束，但**仅在容器宽而矮时**启用（`size.height <= size.width`），手机保持按宽度优先 |
| 3 | 390 拖动失效 / 重置回不到取景 | ① 任一 DOM 变化都触发重取景，把用户拖动冲掉；② 重置先设 k=1 再取景，中间态包围盒偏大 | ① 只有舞台高度**真的变化**才重取景；② 重置恢复「自动取景快照」（重算会因标签字号有下限偏到 1.398） |

### 实测（本机，先断言渲染：SVG 存在、377 节点、无 pageerror）

| 视口 | 舞台高 | 溢出 | 被裁节点 | 缩放 | 判定 |
|---|---|---|---|---|---|
| 1440 | 853 | 0 | 0 | 100% | PASS |
| 1280 | 603 | 0（原 41） | 0 | 100% | PASS |
| 1024 | 535 | 0（原 77） | 0 | — | PASS |
| 390 | 523 | 140（移动端允许） | 0 | 132% | PASS |
| 390 拖动 | tx Δ = 80px | — | — | — | PASS |
| 390 重置 | 1.3197 → 重置后 1.3197 | — | — | — | PASS |

### 验收套红→绿的完整记录

```
.547 生成 → 验收 272 项中 2 项红（390 拖动 / 390 重置）→ 不上线
修① 只在高度变化时重取景 → 拖动转绿，重置仍红（1.000）
修② 高度约束只在宽而矮容器启用 → 390 缩放回到 132%，重置仍红（1.398）
修③ 重置恢复自动取景快照 → 两项全绿，且 k 与打开时逐位相同
```

---

## 0.6.4-preview.546 — 2026-11-13

### 横幅高度改成可派生，军团 2D 页在 1440 不再多出 31px 整页滚动条

```
现象：/legion 在 1440 下 docScroll 1031 > 视口 1000 ⇒ 桌面出现一条多余的整页滚动条
根因：页面根节点写死 min-h-screen(100dvh)，而健康横幅是异步插入的 31px 高条
      ⇒ "1 屏高"里其实只剩 969px，多出来的 31px 把页面撑高
```

| 改动 | 说明 |
|---|---|
| `HealthBanner` 写入 `--health-banner-h` | 回调 ref 在节点挂载时写自身高度（`0px` 表示未显示），ResizeObserver 跟随 |
| `/legion` 根节点 | `min-h-screen` → `min-h-[calc(100dvh-var(--health-banner-h,0px))]` |

### 实测（本机构建，先断言页面真的渲染）

| 视口 | 改前 | 改后 |
|---|---|---|
| **1440** | 1031 / 1000（多 31） | **1000 / 1000** |
| 1280 | 841 / 800 | 841 / 800（残留来自 2D 舞台写死的 `100dvh-9.5rem`，未在本版处理） |
| 1024 | 845 / 768 | 845 / 768（同上） |
| 390 | 984 / 844 | 984 / 844（移动端允许滚动） |

### 试过但**主动回退**的方案

```
把 2D 舞台高度也改成派生（视口 - 顶部 - 内边距）后，三档溢出都归零，
但 1024 实拍显示图表被放到 178% 且外环被裁 —— 因为 2D 的取景不会随容器尺寸重算。
⇒ 按"宁可留一条滚动条，也不能让军团图被切掉"回退该部分。
  正确顺序是：先让 2D 取景随容器重算（与 `.545` 的 3D 同类），再改舞台高度。
```

### 过程中否掉的两次假验证

```
1) 先把 hook 写在 HealthBanner 的早期 return 之后 → React #310，整页白屏，
   而"docScroll == vh"的读数是在错误页上量的（曾误报修复成功）
2) 舞台高度 effect 只跑一次，但舞台是数据到齐后才挂载 → 读数零变化（data-stage-height 为空）
```

### 验证

| 项 | 结果 |
|---|---|
| tsc | 0 错误 |
| lint | 0 error |
| build | 通过 |
| 四档测量 | 见上表；每条都先断言 SVG 存在、无 pageerror |

---

## 0.6.4-preview.545 — 2026-11-13

### 军团 3D：安全区变大时也重取景（横幅消失后军团重新长满画布）

```
取证：线上 1440，删掉页头描述第二行 + 页脚第二行（真实内容变化）
  safeBounds  135..864 → 116..880（+35px）
  zoom        1.231 → 1.231（应到 1.295）
⇒ 原来只在安全区「变小」时置 fitPending，「变大」不重取景：
  任务失败横幅消失、页脚提示少一行之后，画面停在按旧边界算的尺寸上。
```

### 修法

```ts
// 安全区变大 且 用户没手动调过机位 ⇒ 也置 fitPending（阈值 8px，避开字体落位抖动）
if (previous && !userAdjusted.current && (
  previous.x1 - bounds.x1 > 8 || previous.y1 - bounds.y1 > 8
  || bounds.x2 - previous.x2 > 8 || bounds.y2 - previous.y2 > 8
)) fitPending.current = true;
```

### 本机实测（同一实验，修前 / 修后）

| 项 | 修前 | 修后 |
|---|---|---|
| zoom | 1.231 | **1.293** |
| 环高 | 726px | **764px**（+5.2%） |
| 纵向占画布 | 75% | 79% |
| 390 窄屏 | 0.952 / 324px | 0.952 / 324px（不受影响） |

### 取证过程（三次假阴性，已记录）

```
1) 改 margin      → 页头是 absolute 定位，margin 不动它 ⇒ 读数没变（无效实验）
2) 改 top         → 位置变了但尺寸没变，ResizeObserver 不回调 ⇒ 读数没变（无效实验）
3) 改 padding     → 元素高度 99→159，但 ResizeObserver 观察的是**内容盒**，
                    padding 不计入 ⇒ 连我自己装的观察器都不回调（无效实验）
4) 删掉两行文案   → 真实内容变化 ⇒ safeBounds 变了 ⇒ 这次读数有效
```

### 验证

| 项 | 结果 |
|---|---|
| tsc | 0 错误 |
| build | 通过 |
| 修后实验 | zoom 1.231 → 1.293，环高 +38px |
| 窄屏 | 无变化（该规则仅桌面文案） |

---

## 0.6.4-preview.544 — 2026-11-13

### 军团 3D 工具栏：14 个控件在 1440 下重新排成单行

```
背景：`.543` 的线上实拍发现，1440/1280/1024 下工具栏放不下 13 个控件会换行，
      「2D 视图」作为最后一个子项单独掉到第二行、贴最右 —— 看起来像一个孤立的浮动胶囊。
      （先误判为"被右边缘裁切"，实测 right=1424 < vw=1440，没有裁切，是换行。）
```

| 改动 | 省出的宽度 |
|---|---|
| 桌面端 `1080p` 只留复选框（补 `aria-label`，读屏仍念「导出 1080p」） | ~40px |
| 低频 5 个控件（全屏 / 净屏 / 演示模式 / 导出循环 / 导出 PNG）`sm:px-2` | ~24px |
| 工具栏 `sm:gap-1`（移动端仍 `gap-1.5`） | ~26px |
| `2D 视图` `xl:order-first`（≥1280 排到工具栏最左，不再单独成行） | — |

### 实测（本机构建，4px 容差归行）

| 视口 | 改前 | 改后 |
|---|---|---|
| **1440** | [13, 1]（孤儿） | **[14] 单行**（合计 866px / 可用 918px） |
| 1280 | [11, 3] | [12, 2]（两行成组，2D 在最左） |
| 1024 | [8, 6] | [8, 6]（保持两行；硬前置会变成 [8,5,1]，故只在 ≥1280 生效） |
| 390 | [1, 7] | [1, 7]（原设计：2D 绝对右上 + 工具栏单行滚动） |

### 顺带修掉

| 项 | 说明 |
|---|---|
| 规模提示浮层 | `sm:bottom-6` → `sm:bottom-24`，不再压住页脚两行提示文案（四档实测 overlap=false） |

### 撤回的两个判断

```
1) 「2D 视图被右边缘裁切」→ 几何实测未越界，真实原因是换行
2) 「右上角有被裁切的悬浮按钮」→ 是「服务器抽屉」收起的贴边把手（aria="Servers panel"），设计如此
```

### 验证

| 项 | 结果 |
|---|---|
| tsc | 0 错误 |
| build | 通过 |
| 四档行分布 | 见上表 |
| 浮层与页脚重叠 | 四档 false |

---

## 0.6.4-preview.543 — 2026-11-13

### 首屏请求精简开关（重发版：修掉 CI Lint 的两条 error）

```
`.542` 因 CI 的 Lint 步骤失败被弃用（编号不复用）。
两条 error 都来自新文件的 react-hooks/set-state-in-effect：
  · useChromeDeferMs 在 effect 内同步 setState 读 URL
  · useDeferredKey 在 effect 内同步 setState
```

| 项 | `.542`（弃用） | `.543`（本版） |
|---|---|---|
| 读 `?deferChrome=1` | 在 effect 里 setState | 模块级惰性函数 `chromeDeferMs()`（非 hook） |
| 延后放行 | effect 内同步 setState | `setTimeout` 内异步 setState |
| 默认路径 | — | `ms=0` 直接返回 key（零额外渲染） |

### 本地双模式对照（1440，首次发起时刻）

| 请求 | 默认 | `?deferChrome=1` |
|---|---|---|
| networks | 334ms | 250ms |
| people / departments | 930 / 930ms | 804 / 804ms |
| **overview** | 930ms | **1751ms** |
| **task-stats** | 909ms | **1753ms** |

```
默认路径与改动前一致；开关路径把两条非首屏必需请求延后 ~0.82s。
```

### 验证

| 项 | 结果 |
|---|---|
| tsc | 0 错误 |
| **npm run lint** | **0 errors**（121 既有 warnings） |
| build | 通过 |
| 双模式请求时刻 | 见上表 |

```
教训：`.542` 只跑了 tsc/build 没跑 lint，被 CI 拦下。今后含 hook 的改动本地必跑 lint。
```

---

## 0.6.4-preview.541 — 2026-11-13

### 修 `.534` 引入的重复入口：页头出现两个「3D 视图」

```
`.534` 我以为 2D 页没有通往 3D 的可见入口，于是加了一枚按钮。
实际页面里早就有 <Link data-testid="legion-3d-link">「3D 视图」（还带 focus 上下文：
选中部门时跳 ?focus=<部门名>）—— 我当时 grep 到那一行的 `/legion/3d`，
把它误读成"节点点击逻辑"，于是页头变成两个「3D 视图」。
```

| 项 | 处理 |
|---|---|
| `.534` 新增的 `legion-goto-3d` 按钮 | **删除** |
| 原有的 `legion-3d-link` 链接 | 保留（它会把当前聚焦/选中的部门带到 3D 页） |

### 验证（本地 1440）

| 项 | 读数 |
|---|---|
| 页头「3D 视图」入口数 | **1**（改前 2） |
| tsc / color-ratchet / build | 0 错误 / 无超基线 / 通过 |

---

## 0.6.4-preview.540 — 2026-11-13

### 2D 军团页：成员/Agent 点分帧渲染（首屏 4.3–10.7s → 1.6–2.4s）

```
诊断（`.539`）：2350 个 SVG 元素，就绪 4.3–10.7s；但悬停仍是 16.5ms/帧（≈60fps）
⇒ 慢在"首帧一次性挂载 + 布局全部节点"，不在交互。
改法：部门盘与核心先画，成员与 Agent 按预算分批补
      首帧 60 个 → 每次 +80（requestIdleCallback，兜底 setTimeout 60ms）
      成员 ≤120 的网络直接全画（小网络体验不变）
```

| 视口 | 改前（就绪） | 改后（首屏可读） | 改后（全量） |
|---|---|---|---|
| 1440 | 4.29s / 10.74s | **1.64s / 1.98s** | 2.09s / 2.41s |
| 390 | 6.53s / 6.96s | **2.06s / 2.43s** | 2.38s / 2.62s |

```
判据：首屏可读 = 出现部门名 + ≥4 个 svg text；全量 = svg 元素 >2000（证明最终仍画全，没有靠少画变快）。
副产品：全量时间也从 4–11s 降到 2.1–2.6s —— 分批提交避免了单次长任务阻塞主线程。
```

### 验证

| 项 | 结果 |
|---|---|
| tsc / color-ratchet / build | 0 错误 / 无超基线 / 通过 |
| 首屏 + 全量（2 视口 × 2 轮） | 全部达标（见上表） |

---

## 0.6.4-preview.539 — 2026-11-13

### `/org` 搜索框：外框可点后聚焦输入（与 `/requirements`、`/legion` 对齐）

```
背景：新增"触控目标尺寸"体检（WCAG 2.5.8 ≥24×24）后，/org 的搜索框被判为 176×20。
核对已有实现发现：
  · /requirements 与 /legion 早已解决 —— 外框 onClick 聚焦输入，注释写明"输入框本体只有 160×20"
  · /org 的外框**没有** onClick ⇒ 点内边距不聚焦，窄屏只能瞄准 20px 高的一条
改法：/org 搜索外框加 cursor-text + onClick（新增 orgSearchRef），与另两页完全同构。
```

```
一处自查修正：我第一版把 min-h-6 加在了 4 个页面的**外框**上（外框本就 36px），等于没改，
且 /requirements、/legion、/legion-3d 本来就没问题 —— 那 4 处已全部撤回。
```

### 验证（本地 390）

| 项 | 读数 |
|---|---|
| 外框高度 | **36px** |
| 输入框高度 | 20px |
| 外框 cursor | `text` |
| **点外框内边距后焦点** | 落在 `搜索成员 / 部门 / Agent` 输入框上 |

### 触控尺寸体检的口径（工具说明，未入门）

```
`deploy/tap-target.mjs` 首轮扫 16 路由报 866 项，绝大多数不是缺陷：
  · 行内文本链接（成员/部门/版本号）—— WCAG 2.5.8 明文除外
  · 跳转链接（1×1，聚焦才出现）
  · 关闭按钮 20×44 —— 其 ::before 把命中区外扩（`.519` 已处理），包围盒量法看不到
  · 被"可点外框"包裹的输入框 —— 命中目标其实是外框
⇒ 该工具暂不入 health-all；如需成门，先把"有效命中区"算法补齐（伪元素 + 包裹层）。
```

---

## 0.6.4-preview.538 — 2026-11-13

### 军团 3D：默认中心区由「环」改为「混合」（数据驱动，可一键回退）

```
依据（`.537` 起的四变体指标对照）：
  只有两项能真正区分变体 —— canvas 文字对比度、320 下的标签落地。
    环：5.95 / 6-7        混合：8.75 / 6-7
  ⇒ 混合在两项上都不弱于环，且多出"规模数字在核心内"这一层信息。
  冷启动与帧率已被复测证伪（同一变体 2.7–8.4s；fps ±6% 噪声内），不作为依据。
```

| 变体 | canvas 文字（1440/390） | 标签落地（320） | 默认 |
|---|---|---|---|
| 环（原默认） | 5.95 / 7.01 | 6/7 | `?core=ticks` |
| **混合（新默认）** | **8.75 / 7.03** | 6/7 | 无参数 / `?core=both` |
| 大 | 8.74 / 7.11 | 7/7 | `?core=big` |
| 干净 | 8.68 / 7.08 | 7/7 | `?core=off` |

```
按钮循环同步改为：混合 → 无 → 环 → 大 → 混合。
回退方式：`?core=ticks`（个体）；或把 `CORE_PARAM === null` 从 CORE_BOTH 里去掉（全局，一行）。
```

### 验证

| 项 | 结果 |
|---|---|
| 切换探针（2 视口 × 8 判据） | **16/16** |
| tsc / color-ratchet / build | 0 错误 / 无超基线 / 通过 |

---

## 0.6.4-preview.537 — 2026-11-13

### 军团 3D：记住用户选的中心区（默认仍是「环」）

```
问题：切换中心区是整页重载（几何按模块常量构建），刷新/下次进入又回到「环」——
      偏爱「混合」的人每次都要再点三下。
改法：点击切换 → 写 localStorage('legion-core-mode')；
      进入时 URL 显式参数优先（并写入记忆）；
      无参数但有记忆值 → 本次会话定向一次到该变体（sessionStorage 标记防反复重载）；
      都没有 → 环。
```

```
一处必须修的语义坑（探针抓到）：切到「环」时原先**删掉** core 参数，
而"删参数"与"从未选择"无法区分 ⇒ 记忆值 both 会让按钮显示「混合」、画布却是「环」。
现在切换恒写 ?core=<mode>（含 ticks），两者彻底分开。
```

### 验证（本地 3101）

| 场景 | URL | 按钮 | 读数 |
|---|---|---|---|
| 首次默认 | (none) | 核心：环 | ticks 14 / big — |
| 点两次到混合 | `?core=both` | 核心：混合 | ticks 14 / **big 1** |
| 从 2D 页无参数再进 | 定向后 `?core=both` | 核心：混合 | ticks 14 / big 1 |
| 清空记忆后 | (none) | 核心：环 | ticks 14 / big — |

```
探针 14/14（2 视口 × 7 判据，新增"记住选择"断言）。
```

---

## 0.6.4-preview.536 — 2026-11-13

### 军团 3D：把"假指标" `labelStats` 接上真实计数

```
发现：新增「标签落地率」体检时，12 组全部读到 labelStats 但 attempted 恒为 0。
查代码：`labelStatsRef` 只有声明（page.tsx:663），没有任何写入点
        ⇒ `canvas.dataset.labelStats` 永远输出 {0,0,0,0}，是一个"看起来在测、其实没测"的假指标。
修法：标签循环本来就有 drawnLabels / attemptedLabels 两个局部计数，
      每帧写入 ref：{ attempted, placed, dropped, wantedDepth1 }。
      纯记录，不改任何绘制路径。
```

### 有了真指标之后的读数（4 变体 × 3 视口）

| 视口 | attempted | placed | dropped | 落地率 |
|---|---|---|---|---|
| 1440 | 4 | 4 | 0 | 100% |
| 390 | 5 | 5 | 0 | 100% |
| 320 | 7 | 6 | 1 | 86% |

```
口径：labelStats 每帧重写，attempted 随自转/深度淡出在 4–9 波动 ⇒ 单帧不可信，
      探针改为连采 15 帧取 attempted 最大帧。
320 的 dropped=1 属预期避让（宁可少画也不压字），记基线、不作缺陷。
只做回归对照，不设"必须 ≥X%"的审美阈值。
```

### 验证

| 项 | 结果 |
|---|---|
| tsc / build | 0 错误 / 通过 |
| 探针 `evidence/probes/legion-label-drop.mjs`（12 组 × 4 结构性判据） | 全部 PASS（含 attempted>0、placed≤attempted、同视口四变体一致） |

---

## 0.6.4-preview.535 — 2026-11-13

### 军团 3D 新增第 4 个中心区变体：`?core=both`（大核心 + 部门刻度环）

```
动机：C 案信息在"外圈密度"（部门刻度），A 案信息在"核心内数字"（352 Agent / 14 部门）。
      两者互补 —— 混合态让"规模"和"结构"同时可见。
定位：**新增可选变体**，默认仍是 C 案（不替用户拍板）；按钮循环 环 → 大 → 混合 → 无。
```

| 项 | 读数 |
|---|---|
| 1440 混合态 | coreTicks **14** · coreBig **1** |
| 390 混合态 | coreTicks **6** · coreBig **1** |

```
一处几何修正（自己看图抓到）：混合态核心被 CORE_SCALE 放大 1.6× 后，
narrowTicks 阈值用放大后的半径判断 ⇒ 390 从 6 段跳回 14 段（`.523` 已判定是噪点）。
改为按未放大半径判断：radiusPx / (CORE_BIG ? 1.6 : 1) < 24 ⇒ 390 仍是 6 段。
```

### 验证

| 项 | 结果 |
|---|---|
| 四步切换探针（环→大→混合→无）× 2 视口 | **12/12** |
| tsc / build | 0 错误 / 通过 |
| 截图 | evidence/legion-core-both-535/（1440 与 390 混合态） |

---

## 0.6.4-preview.534 — 2026-11-13

### 2D 军团页补「3D 视图」显式入口

```
问题：/legion（2D）→ /legion/3d 只有两条隐式路径 —— 点某个部门节点、或命令面板搜索。
      侧栏只有 Legion（2D），页头工具区没有 3D。
      ⇒ 做好的 3D 军团，多数人根本走不进去。
改法：页头工具区新增一枚「3D 视图」（accent 底色，抬成主视图权重），
      移动端随「更多操作」展开，与全屏/净屏同一套布局逻辑。
```

### 验证（本地 3101）

| 视口 | 入口可见 | 点击后 | 3D 场景 | 控制条 |
|---|---|---|---|---|
| 1440 | 直接可见（visible=1） | URL → `/legion/3d` | `introState=done` | 「核心：环」出现 |
| 390 | 展开「更多操作」后可见（visible=2） | URL → `/legion/3d` | `introState=done` | 「核心：环」出现 |

```
判据不是"多了一个按钮"，而是"从 2D 页一次点击能进到 3D 且场景真的跑起来"。
```

### 门禁

| 项 | 结果 |
|---|---|
| tsc / color-ratchet / build | 0 错误 / 无超基线 / 通过 |

---

## 0.6.4-preview.533 — 2026-11-13

### 服务器抽屉（亮色）：离线卡不再整块降不透明度

```
发现路径：新增「打开态」体检（命令面板 / 3D 工具面板 / 服务器抽屉），
          亮色主题下抽屉里有 19 处文本 <4.5，最低 4.03:1。
根因链：
  ① 元素 class = text-[11px] text-[var(--fg-dim)] font-mono italic
  ② 亮色 --fg-dim = #5f6875，对白本来 ≈4.94（刚好过线）
  ③ 离线卡整块 opacity: 0.88（`.526` 从 0.55 提上来的）⇒ 4.94 × 0.88 ≈ 4.03
⇒ 不是 token 不行，是"整块降 opacity"第三次把刚好过线的文字压下去。
```

| 项 | 改前 | 改后 |
|---|---|---|
| 离线卡 | `opacity: 0.88`（文字 4.03:1） | 去掉 opacity，改 `outline: 1px dashed var(--border)` + `outline-offset: -1px`（无布局位移） |

```
离线状态改由「卡内文字里的 offline」+ 虚线描边表达；
与 `.527`（空态芯片）、`.530`（working/online 芯片）同一条规则：
状态用形状，不用降低文字不透明度。
```

### 打开态体检读数（本地，light / cyber）

| 浮层 | light 改前 | light 改后 | cyber |
|---|---|---|---|
| 命令面板（Ctrl+K） | 0 处 | 0 处 | 0 处 |
| 3D 工具面板（390 窄屏） | 0 处 | 0 处 | 0 处 |
| 服务器抽屉（1440） | **19 处**（最低 4.03） | **0 处** | 0 处 |

### 验证

| 项 | 结果 |
|---|---|
| 本地抽屉 light | 0 处 <4.5 |
| 本地抽屉 cyber | 0 处（无回归） |
| tsc / build | 0 错误 / 通过 |

---

## 0.6.4-preview.532 — 2026-11-13

### `/messages` 折叠阈值跟视口高度走（修横屏"折叠等于没折叠"）

```
缺陷：阈值固定 420px。横屏手机 844×390 时 420 ≈ 整屏高度 108%，
      折叠后仍占满一屏 —— 折叠功能在横屏上形同不存在。
改法：阈值 = min(420, 视口高 × 0.5)，下限 200。
      390 高（横屏）→ 200px（≈51%）；844 高 → 420；1000 高 → 420。
实现：useEffect 读 innerHeight + resize 监听；SSR 期先用上限，挂载后按真实视口收紧。
```

| 视口 | 折叠阈值 | 折叠条数 | 展开后 | 收起 |
|---|---|---|---|---|
| 1440×1000 | 420 | 11 | 420 → 523 | 420 |
| 390×844 | 420 | 12 | 420 → 886 | 420 |
| **844×390（横屏）** | **200** | 12 | 200 → 442 | 200 |

### 探针稳健性（同批修）

```
固定 4 秒等待在接口偶发慢时会读到 bodies=0，误判成"折叠没生效"（本轮实测遇到一次）。
改为：等首条正文节点出现（20s 上限）+ 整页重载一次重试，仍无才算失败。
探针覆盖从 2 视口 × 7 判据扩到 3 视口 × 7 判据 = 21 项。
```

### 验证

| 项 | 结果 |
|---|---|
| 探针（1440 / 390×844 / 844×390） | **21/21** |
| tsc / build | 0 错误 / 通过 |

---

## 0.6.4-preview.531 — 2026-11-13

### 军团 3D：中心区三方案做成页内可点的入口

```
背景：`?core=ticks`（C 案，部门刻度环，默认）/ `?core=big`（A 案，核心放大 1.6×）
      / `?core=off`（干净核心）三个变体早就存在，但只能手改 URL 比较 ——
      "选哪一个"因此一直悬着，而它是军团视觉上唯一未定的主张。
改法：3D 控制条新增一枚「核心：环 / 大 / 无」，点一下依次切换（循环）。
```

| 实现要点 | 说明 |
|---|---|
| 切换方式 | `location.assign(?core=…)` 整页导航 —— 几何按模块常量构建，不做假热切换 |
| 参数保留 | 其它参数（`focus` / `perf` / 视角）原样带过去，方便反复对比 |
| 水合安全 | 当前值在 `useEffect` 里从 URL 读，按钮挂载后才渲染（不在 SSR 期读 `window`） |
| 可测性 | `data-testid="legion-3d-core-mode"` |

### 验证（`evidence/probes/legion-core-switch.mjs`）

| 视口 | 默认 | 点 1 次 | 点 2 次 | 点 3 次 |
|---|---|---|---|---|
| 1440 | 环 · coreTicks **14** | `?core=big` · coreBig **1** · 「大」 | `?core=off` · 无刻度 · 「无」 | 无参数 · **14** |
| 390 | 环 · coreTicks **6** | `?core=big` · coreBig **1** | `?core=off` · 无刻度 | 无参数 · **6** |

```
探针 10/10（2 视口 × 5 判据）。读数只在 canvas.dataset.introState === 'done' 之后取。
一次口径修正：`?core=off` 时 dataset 属性缺失（null），探针原先按字符串 '0' 断言 ——
产品行为正确（无刻度即无属性），改的是探针口径，判据未放宽。
```

---

## 0.6.4-preview.530 — 2026-11-13

### 三枚状态芯片的空态统一：退让靠形状，不靠降低文字不透明度

`.529` 线上亮色体检揪出同一家族第 2 个成员：`0 working` 芯片 **2.02:1**（有效 alpha 0.48 = 自身 0.95 × 空态 0.5）。
`.527` 只修了 `0 active links`（当时 `flowLinks=0` 才暴露），这次 `workingCount=0` 让同一分支再次现形。

| 芯片 | 改前（空态） | 改后 |
|---|---|---|
| `0 working` | `opacity: 0.5` + 绿色填充 | `opacity: 1` + `bg-transparent` + `border-dashed` |
| `0 online` | `opacity: 0.5` + 青色填充 | 同上 |
| `0 active links` | （`.527` 已改） | 同上 |

```
实测（本地 3101）：0 working 计算样式 = opacity 1 / borderStyle dashed / background rgba(0,0,0,0)
非空芯片（116 online）保持 opacity 1 / solid / 10% 填充 —— 两种状态一眼可分：
  实线 + 填充 = 有内容可点；虚线 + 无填充 = 该层为空
```

### 验证

| 项 | 结果 |
|---|---|
| 本地 light 17 路由 | **0 处** <4.5（改前 1 处 2.02:1） |
| 本地 cyber 17 路由 | **0 处** |
| 芯片计算样式取证 | 0 working：opacity 1 / dashed / 透明；116 online：opacity 1 / solid / 10% |
| tsc / color-ratchet / build | 0 错误 / 无超基线 / 通过 |

---

## 0.6.4-preview.529 — 2026-11-13

### `/messages` 折叠：淡出更自然 + 按钮更容易点

| 项 | 改前 | 改后 | 依据 |
|---|---|---|---|
| 折叠遮罩 | `#000 82% → transparent` | `#000 72% → transparent` | 桌面截图里截断偏硬；起点提前后末行明显淡出但保持可读 |
| 展开按钮内边距 | `px-1.5 py-1`（≈24px 高） | `px-2 py-1.5`（桌面实测 **28px**） | 贴近本项目控件 28–30px 的触摸基线 |

```
窄屏实测按钮 28px 起（个别窄气泡内为 44px，两行高度，仍 ≥28）；
折叠判据、阈值、aria 语义、data 属性全部未变。
```

### 验证

| 项 | 结果 |
|---|---|
| 折叠探针（1440 + 390 × 7 判据） | **14/14** |
| 按钮高度 | 桌面 28px / 窄屏 ≥28px |
| tsc / build | 0 错误 / 通过 |
| 截图 | evidence/messages-collapse-529/（1440 与 390 折叠态） |

---

## 0.6.4-preview.528 — 2026-11-13

### `/messages` 超长消息默认折叠

```
问题：会话里一条 3000 字汇报会把整屏占满，前后文完全丢失；窄屏更严重。
改法：正文实测高度 > 420px（≈24 行）才折叠，底部遮罩淡出 + 「展开全文 ↓ / 收起 ↑」。
不按字数判断 —— 中英混排、换行、窄屏换行差异太大（同一条 520px 的正文在 390 宽会变 886px）。
```

| 实测（本地 3101，30 条消息） | desktop 1440 | narrow 390 |
|---|---|---|
| 被折叠条数 | 8 / 30 | 12 / 30 |
| 折叠高度 | 全部 420 | 全部 420 |
| 展开后（最大一条） | 420 → 933 | 420 → 520 |
| 横向溢出 | 0 | 0 |

```
实现：MessageBody 组件（量 scrollHeight，折叠态 max-height + mask 淡出，
      遮罩与「收/发」两种气泡底色解耦）；发送侧与接收侧共用同一组件。
可访问性：button + aria-expanded，data-msg-body-clamped / data-msg-body-toggle 供探针断言。
可逆性：单文件 hunk，回退不影响路由结构、数据与军团页面。
```

### 验证

| 项 | 结果 |
|---|---|
| 探针 `evidence/probes/messages-collapse.mjs`（2 视口 × 7 判据） | **14/14** |
| tsc | 0 错误 |
| color-ratchet | 无文件超基线 |
| build | 通过 |

---

## 0.6.4-preview.527 — 2026-11-13

### 空态"退让"不再靠降低文字不透明度

线上 `.526` 亮色复测残留 1 处：首页 `0 active links` 芯片 **2.1:1**
（芯片自身 `opacity-95` × 祖先 `opacity: 0.5` ≈ 有效 0.48）。

```
根因：空态用"整块 opacity 0.5"表达退让 —— 与 .526 修 /servers 时同一条原则冲突：
      状态应由形状/填充表达，不该把文字调到看不清。
改法：空态改为 bg-transparent + border-dashed + 文字保持 --fg-muted 全不透明。
      退让信号仍在（无底色 + 虚线边框 vs 有底色 + 实线边框），文字回到 ≥4.5。
```

### 同一家族的其余成员（已测量，判定为豁免）

| 芯片 | 空态做法 | 亮色实测 | 判定 |
|---|---|---|---|
| `0 active links` | `.527` 已改为无底色 + 虚线 | 2.1 → **≥4.5** | 修复 |
| `0 working` | `opacity: 0.5` | ≈2.1（仅计数为 0 时） | **WCAG 1.4.3 例外**：不可用控件 |
| `0 online` | `opacity: 0.5` | ≈2.1（仅计数为 0 时） | 同上 |

```
这两枚是"点了会筛选"的控件，计数为 0 时 cursor/点击/keydown 全部禁用 ⇒
属"inactive user interface component"，WCAG 不设对比度下限。
对比度体检工具已按同一口径跳过 disabled / aria-disabled 元素。
```

### 已验证

| 项 | 结果 |
|---|---|
| tsc | 0 错误 |
| color-ratchet | 无文件超基线（66 基线不变） |
| 本地 light 17 路由 | 0 处 <4.5 |
| build | 通过 |

---

## 0.6.4-preview.526 — 2026-11-13

### 亮色主题对比度：修掉三处低于 AA 的文本

新增 `deploy/contrast-check.mjs`（把 `opacity` 折算进有效色的对比度体检），
首次全量跑 17 个路由后发现亮色主题下确有低于 4.5:1 的文本：

| 位置 | 元素 | 改前 | 改后 |
|---|---|---|---|
| `/servers` 离线服务器卡片 | 整卡 `opacity` | 0.55 ⇒ **2.42:1** | **0.88 ⇒ ≥4.5** |
| `/` TopoGraph 状态 chip 单位（working / online / active links / filter 计数） | `opacity-70` | 2.95–3.25:1 | **`opacity-95` ⇒ ≥4.5** |

```
原则：离线状态应由徽标表达，不该靠"把文字调到看不清"；
chip 单位文字与数字同级可读，hover 时的字距动画保留。
```

### 体检工具（工作区，不进仓库）

```
node deploy/contrast-check.mjs <baseUrl> --theme=light|cyber
  逐路由采样纯文本元素，opacity（含祖先链）折算成有效色后算对比度
  disabled 控件按 WCAG 1.4.3 例外跳过（/tasks 数量为 0 的筛选 chip 属此类）
  退出码 0/1，明细写 evidence/contrast-<theme>-<date>/readings.md
```

### 已验证

| 项 | 结果 |
|---|---|
| 亮色 17 路由 | **0 处**低于 4.5（改前：/servers 一批 2.42、/ 一批 2.95–3.25、/tasks 7 处 disabled 已豁免） |
| 深色 17 路由 | **0 处**低于 4.5（无回归） |
| 单测 / tsc / build | 58/58 · 0 错误 · 通过 |

---

## 0.6.4-preview.525 — 2026-11-12

### 军团 3D：320×568 下压缩页脚 chrome，内容不再被裁/被压

`.524` 复核发现：320×568 时页脚 chrome 高 **183px**（图例多行 + 两段说明），
把取景安全区挤到 72px，fit 无解后内容**溢出画布 10px**，且提示文字压在图上。

两次"改取景算账"的尝试都被测量否掉（已回退，记录在 `evidence/legion-perf-524`）：

```
① 入场结束再取景一次        → 仍 123/126 与 coreY 485/265 差异，无证据支持
② 短屏只留 40px 下边距      → 不溢出，但 164 个节点与页脚矩形重叠
```

这次改的是 chrome 本身（极小高度 `< 620`）：

| 项 | 改前（320） | 改后（320） |
|---|---|---|
| 页脚高度 | **183px** | **65px**（图例单行横向滚动 + 仅保留一行缩放说明） |
| 取景安全区 | 24,182,296,**254**（72px 高） | 24,182,296,**372**（190px 高） |
| 内容包围盒 | 177..490（**溢出 +10px**） | 164×179 · 不溢出 |
| 与页脚重叠的节点 | — | **0** |

```
390 / 1440 完全不受影响：页脚 135 / 62px、内容 316×332 / 667×766、溢出均为负（有余量）
读屏文案 #legion-3d-hint 保持 sr-only，不因视觉压缩而丢失
```

### 已验证

| 项 | 读数 |
|---|---|
| 320 溢出 | −114px（无裁切） |
| 320 节点×页脚重叠 | 0 |
| 390 / 1440 | 与 `.524` 一致（未受影响） |
| 单测 / tsc / build | 58/58 · 0 错误 · 通过 |

图：`evidence/legion-320-525/legion-3d-320-A.png`

---

## 0.6.4-preview.524 — 2026-11-12

### 军团 3D：数据没到齐时不再开演（入场门槛 `nodes.length >= 8`）

`.523` 之后复核"每次打开构图是否一致"，5 次加载里出现过一轮：
**入场结束时画布上只有 1 个节点（核心）** —— 观众看到的是"镜头围着一颗核心飞完，
随后画面才长出来"。构图差异本身是数据驱动（指纹 ΣX/ΣY 每轮不同），属正常；
但"空场开演"是可修的边界。

| 项 | 改前 | 改后 |
|---|---|---|
| 入场条件 | `!introDone` | `!introDone && nodes.length >= 8` |
| 可控复现（接口延迟 4s） | 会出现 done 且 n=1 | **违规采样 0**；首次 done 时 n=13 |

```
复现方法：Playwright 拦截 people|hierarchy|status 延迟 4s，每 300ms 采样 introState 与节点数
判据：不允许出现 introState === 'done' 且 nodes.length < 8
证据：evidence/legion-intro-gate-524/readings.md
```

### 同时记录一条被证伪的假设

```
"构图不确定"不是采样太早、也不是横幅高度（canvasH 恒 969 / bannerH 恒 31），
而是数据驱动（布局指纹每轮不同）。详见 evidence/legion-determinism-523/readings.md
```

### 已验证

单测 / tsc / build：58/58 · 0 错误 · 通过；接口延迟测试：违规采样 0。

---

## 0.6.4-preview.523 — 2026-11-12

### 军团 3D：C 案在手机上也可读（窄屏改为「取前 6 个部门 + 等分」）

`.522` 把 C 案设为默认后，手机（核心 15.5px）按 24px 阈值直接不画 ——
等于默认功能在最常用的设备上是空白。这一版让窄屏也有刻度，但换一种表达：

| 视口 | 核心 | 段数 | 做法 |
|---|---|---|---|
| 1440 | 36.6px | **14** | 弧长 ∝ 规模，最小弧长 3.5°（不变） |
| 390 | 15.5px | **6** | 取重量前 6 个部门，等分弧长，线宽 2.5–3.2px |
| 320 | 14.9px | **6** | 同上（阈值降到 12px，低于 12 仍不画） |

```
语义差异（有意为之）：
  桌面 14 段 = 「部门规模分布」（有几家、谁大谁小）
  手机  6 段 = 「谁是大部门」（小屏只保留结论，不堆细节）
两档共用同一套配色（青 190° → 紫 275°）与联动（悬停/深链/列表点击高亮）
```

### 已验证

| 项 | 读数 |
|---|---|
| 390 `coreTicks` / `coreRx` | 6 / 15.5 |
| 320 `coreTicks` / `coreRx` | 6 / 14.9（`labelMargin` 12，环外径 20.3 < 标签起点 26.9，不重叠） |
| 1440 `coreTicks` / `coreRx` | **14** / 36.6（桌面未变） |
| 视觉 | 390 与 320 的 5 倍放大图：6 段可辨、未压「军团」「未分组」标签 |

图：`evidence/legion-narrow-ticks-523/390-zoom.png` · `320-zoom.png`

单测 / tsc / build：58/58 · 0 错误 · 通过。

---

## 0.6.4-preview.522 — 2026-11-12

### 军团 3D：把 C 案（部门刻度环）设为默认，保留一条命令回退

三个对象（默认 / A `?core=big` / C `?core=ticks`）并排在线两周后，这里把 **C 案设为默认**。
这是我的工程判断，不是设计定稿；如果不合意，**`?core=off` 一条参数即可恢复原样**。

```
选 C 的理由（都可验证）：
  · 不改核心尺寸（coreRx 35.8 ↔ 36.6，fit 正常）
  · 无帧成本代价（三形态 p50/p95 同量级，见 evidence/legion-frame-521）
  · 手机不画（核心 15.5px < 24px 阈值），桌面才画 14 段
  · 三条联动入口已验证：画布悬停 / `?focus=<部门>` / 节点列表点部门行
```

| 入口 | 行为 |
|---|---|
| `/legion/3d`（默认） | 桌面：核心外缘 14 段部门刻度；手机：干净核心 |
| `?core=off` | 恢复 `.512` 之前的干净核心（回退开关） |
| `?core=ticks` | 与默认等价（旧链接继续有效） |
| `?core=big` | A 案仍在：核心 1.6×、徽记 0.64×、环内两行数字 |

### 已验证

| 项 | 默认 | `?core=off` | `?core=big` |
|---|---|---|---|
| 桌面 `coreTicks` | **14** | null | null |
| 桌面 `coreRx` | 36.6 | 35.8 | 57.3 |
| 手机 `coreTicks` | null（<24px 不画） | null | null |
| 手机 `coreRx` | 15.5 | 15.5 | 24.7 |

单测 / tsc / build：58/58 · 0 错误 · 通过。桌面 4 倍放大图见
`evidence/legion-default-ticks-522/default-zoom.png`。

---

## 0.6.4-preview.521 — 2026-11-12

### 聊天输入区命中尺寸修复（内容同 `.520`）+ 修掉棘轮抓到的任意值

`.520` 的 20 套验收尚未开跑就先被本机棘轮拦下（和 `.516` 同一个机制）：

```
color-ratchet: 🔴 arbitrary sizes INCREASED
  app/components/TaskChatPanel.tsx: 14 → 15 (+1)     ← 我写了 sm:min-h-[24px]
白名单只认 宽 760/480 · 高 85vh/50vh · 字号 11/12/14 · h-[var(--control-h)]
```

改法：`sm:min-h-[24px]` → **`sm:min-h-6`**（Tailwind 标准刻度 1.5rem = 24px），
既达到最小命中尺寸，也不引入任意值。棘轮回绿：

```
color-ratchet: 66 off-whitelist arbitrary sizes（baseline 66）· ✓ no file exceeds its baseline
```

内容与 `.520` 一致（`.520` 未发布，线上仍是 `.519`）：

| 控件 | 修法 | 视觉 | 命中 |
|---|---|---|---|
| 语音按钮（`/nodes` 聊天输入区） | `before:-inset-1` | 22×22（不变） | **30×30** |
| 优先级下拉 | `sm:min-h-6` | 28×16 → **28×24** | 28×24 |

### 已验证

| 项 | 结果 |
|---|---|
| 本地全站可达性复测 | 20 路由全部 0 / 0（修复前 `/nodes` 0 / 2） |
| color-ratchet | 66 = baseline · 无文件超标 |
| 单测 / tsc / build | 58/58 · 0 错误 · 通过 |

---

## 0.6.4-preview.520 — 2026-11-12

### 聊天输入区的语音按钮与优先级下拉补最小命中尺寸

全站可达性抽查（`deploy/a11y-sweep.mjs`，20 路由 × 18 次 Tab）在 `/nodes` 命中 2 项：

```
button「录一段语音」 22×22   —— 手机 min-h/min-w 44px，桌面 sm:min-h-0 sm:min-w-0 把它收成 22
select「Priority」   28×16   —— 低于 WCAG 2.5.8 的 24px 最小目标
```

| 控件 | 修法 | 视觉 | 命中 |
|---|---|---|---|
| 语音按钮 | `before:-inset-1`（不改尺寸，扩 4px 四周） | 22×22（不变） | **30×30** |
| 优先级下拉 | `sm:min-h-[24px]` | 28×16 → **28×24** | 28×24 |

### 一个反复出现的模式（值得记住）

```
.519 修的是健康横幅桌面端 CTA（手机 44×40、桌面 97×17）
.520 修的是语音按钮与下拉（手机 44×44、桌面 22×22 / 28×16）
⇒ 同一个模式：响应式断点把尺寸降下来时，命中区约束被顺手丢掉
后续改响应式尺寸时，必须先看"降尺寸后还够不够 24px、有没有扩命中区"
```

### 新增可复跑门禁（工作区工具，不进仓库）

```
node deploy/a11y-sweep.mjs <baseUrl> [--narrow]
  20 路由 × 18 次 Tab，判据：① 隐形焦点 ② 宽或高 < 24px 且 ::before 无扩展
  退出码 0/1，可接 CI；输出 evidence/a11y-sweep-<date>/readings.md
```

### 已验证

| 项 | 结果 |
|---|---|
| 本地全站复测（修复后） | 20 路由 **全部 0 / 0**（修复前 `/nodes` 0 / 2） |
| 语音按钮 | 视觉 22×22 · `::before` content `""` ⇒ 命中 30×30 |
| 优先级下拉 | 28×16 → 28×24 |
| 单测 / tsc / build | 58/58 · 0 错误 · 通过 |

---

## 0.6.4-preview.519 — 2026-11-12

### 健康横幅的桌面端 CTA 补上命中区（手机端早有，桌面端漏了）

`.518` 之后做键盘/触控可达性抽查时发现：

```
「Review failures →」在桌面端是 97×17px 的纯文本链接，
命中区 = 视觉区，padding 0，`::before` content: none
⇒ 点在文字下 4px 完全没反应；17px 高度也低于 WCAG 2.5.8 的 24px 最小目标

手机端同一位置是 `→` 图标链接，早就带了 `before: absolute; inset-y:-10px; inset-x:-8px`
⇒ 命中区约 44×40。也就是说：手机端修过，桌面端漏了。
```

修法：桌面端链接加同样的 `::before` 命中区扩展（上下各 10px、左右各 8px），
视觉尺寸不变（仍是 97×17），命中高度变为 37px。

| 判据 | 修复前 | 修复后 |
|---|---|---|
| 点链接下方 4px | 不跳转 | **跳转 `/tasks?status=failed`** |
| 点链接下方 12px | 不跳转 | 不跳转（扩展 10px，符合预期） |
| 链接视觉尺寸 | 97×17 | 97×17（不变） |

### 顺带纠正一条我写错的文档结论

早先在状态板写过"健康横幅 CTA/关闭控件用 `::before` 扩展过命中区，不算过小"——
实测只对**手机端**成立，桌面端当时并不成立。已在文档里改为"手机端 ✓ / 桌面端 `.519` 补上"。

### 已验证

| 项 | 结果 |
|---|---|
| 命中区扩展 | 下方 4px 可点 ✓ · 下方 12px 不误触 ✓ |
| 视觉尺寸 | 未改变（97×17） |
| 单测 / tsc / build | 58/58 · 0 错误 · 通过 |

---

## 0.6.4-preview.518 — 2026-11-12

### 军团 3D：C 案刻度环加"可读性阈值"，窄屏不再画成一圈噪点

```
问题：`?core=ticks` 在手机（核心 15.5px）上外径只有 ~21px，
      14 段每段约 9px —— 390 截图放大看是一圈彩色噪点，读不出"分段"
      而且它占了一层视觉，让人以为核心"有脏点"
修法：阈值 14px → 24px。窄屏不画（coreTicks 变 null），桌面照常 14 段
原则：宁可画不出来，也不要画出噪声
```

| 视口 | 核心半径 | 改前 `coreTicks` | 改后 |
|---|---|---|---|
| 1440×1000 | 35.8px | 14 | **14**（不变） |
| 390×844 | 15.5px | 14（噪点） | **null**（不画） |

```
默认路径与 A 案完全不受影响：`coreTicks` 在默认下本来就是 null；
`?core=big` 窄屏 24.7px 仍低于 24 阈值附近（实测仍不画），与之一致。
```

### 已验证

| 项 | 结果 |
|---|---|
| 桌面 ticks | 14 段 · 核心 35.8 · `labelMargin` 134 |
| 窄屏 ticks | 不画 · 核心 15.5 · `labelMargin` 42 |
| 默认 / A | 读数与 `.517` 一致 |
| 单测 / tsc / build | 58/58 · 0 错误 · 通过 |

---

## 0.6.4-preview.517 — 2026-11-12

### 首页列表分批（同 `.516` 内容）+ 修掉 CI 抓到的硬编码颜色

`.516` 的 20 套验收全绿，但 **CI 的 `gates` 失败**在 `hardcoded-colour ratchet`：

```
color-ratchet: 🔴 named palette classes INCREASED
  app/page.tsx: 23 → 25 (+2)      ← 「显示更多」按钮与计数用了 text-gray-300 / text-gray-600
```

这两个类不走设计 token，也不在深色兜底层 ⇒ 换主题不会变色。改成 token 后：

```
color-ratchet: 1037 named-palette classes（baseline 1037）· ✓ no file exceeds its baseline
```

内容与 `.516` 完全一致（`.516` 因 CI 失败**未发布**，线上仍是 `.515`）：

| 视口 | 改前 docH / div | 改后 docH / div |
|---|---|---|
| 390×844 | 83,148 / 2,962 | **7,501 / 312**（已显示 40 / 421） |
| 1440×1000 | 30,928 / 360 卡 | **5,575 / 458**（已显示 60 / 421） |

```
首屏 60 张（窄屏挂载后 40）· 底部「显示更多（还有 N 个）」+「已显示 X / Y」
切筛选回到第一批 · SSR 与首帧同为 60（窄屏在 useEffect 下调）⇒ hydration 7/7
```

### 已验证

| 项 | 结果 |
|---|---|
| color-ratchet | 1037 = baseline · 无文件超标 |
| 验收（`.516` 同一内容） | 20/20 套满额（legion 272/272 · hydration 7/7） |
| 单测 / tsc / build | 58/58 · 0 错误 · 通过 |

---

## 0.6.4-preview.516 — 2026-11-12

### 首页：421 个节点不再一次全渲染（首屏分批 + 显示更多）

首页（`/`）原来把全部节点卡片一次铺开。线上实测：手机 **docH 83,148px / main 内 2,962 个 div**，
桌面 30,928px。节点越多越重，而首屏根本用不到那么多卡片。

| 视口 | 改前 docH / div | 改后 docH / div | 点一次「显示更多」 |
|---|---|---|---|
| 390×844 | 83,148 / 2,962 | **7,501 / 312** | 13,471 / 579（已显示 80 / 421） |
| 1440×1000 | 30,928 / 360 卡 | **5,575 / 458** | 9,415 / 850（已显示 120 / 421） |

```
首屏 60 张（窄屏挂载后降到 40），底部「显示更多（还有 N 个）」+「已显示 X / Y」
切换 All / Working / Idle / Offline 时回到第一批
SSR 与首帧都用 60，窄屏在 useEffect 里下调 ⇒ 不引入 hydration 不一致
```

### 另一个被顺手厘清的误判

```
上一轮我把"首页 docH 8 万"当成渲染循环，实际是 421 张卡片 × 7 个 div。
线上复测同样 83,148px（3 个时点 div 恒为 2,962）⇒ 不是循环、也不是本地环境差异，
就是"没有分批"。这条修正写在这里，免得后人按"循环"方向再查一遍。
```

### 已知残留（本版未处理）

```
首页加载中会短暂显示 `0 online · 0 working · 0 registered`（数据未到时的 0），
看起来像"全员离线"。属于加载态文案问题，另行处理。
```

### 已验证

| 项 | 结果 |
|---|---|
| 390 首屏 | 7,501px / 312 div，计数「已显示 40 / 421」 |
| 1440 首屏 | 5,575px / 458 div，计数「已显示 60 / 421」 |
| 显示更多 | 可点，计数与 docH 同步增长 |
| 单测 / tsc / build | 58/58 · 0 错误 · 通过 |

---

## 0.6.4-preview.515 — 2026-11-12

### 全站布局（收窄版）：7 个纯文档页不再多出滚动条；`.514` 全局版已回退

`.514` 把 19 个页面的 `min-h-screen` 全部换掉，结果打回原形：legion 2D/3D 的
`flex-1` 舞台依赖"页面壳有确定高度"，手机端 3D 画布从 390px 掉到 182px
（legion 套件 245/248，两次重测失败项完全一致）。当日回退。

这一版只改**不需要页面高度的纯文档页**，其余页面一动不动：

| 改动面 | 文件 | 窄视口 doc 变化（390×844，线上 .513 → 本地） |
|---|---|---|
| 纯文档页 | `/logs` `/settings` `/settings/networks` `/settings/tokens` `/admin` `/servers` `/providers` `/org` `/skillhub` + `LoadingSkeleton` | `/providers` 981→844 · `/skillhub` 981→844 · `/org` 924→844 · `/admin` 1826→1781 · `/servers` 3277→3239 |
| 侧栏 | `Sidebar`：桌面端 `lg:h-[100dvh]` | 桌面短页去掉最后 18px（`h-full` 在 auto 父级下会退化成内容高度） |
| **明确不动** | `/legion` `/legion/3d` `/legion/plaza` `/tasks` `/node` `/messages` `/requirements` `/` `/login` | `/legion` 984→984 · `/legion/3d` 844→844（画布 390→390）· `/tasks` 1328→1328 · `/node` 981→981 |

### 一个与本次无关、但必须说清的发现

```
本地 dev 构建上，首页（/）在 6 秒内 div 从 6 涨到 2973 且停在 skeleton 态（渲染循环）。
对照实验：把我的改动 git stash 掉重新构建，现象完全相同
⇒ 与 .515 无关；线上 .513 同一页面 6 秒稳定在 6 个 div。
成因指向"本地启动环境与 preview 不同（缺少 fixture/env）导致的重试循环"，另行处理。
```

### 已验证

| 项 | 结果 |
|---|---|
| 目标 10 个页面 | 窄视口 doc 全部按预期下降或不变 |
| 未改页面 | `/legion` `/tasks` `/node` 几何 Δ = 0 |
| 单测 / tsc / build | 58/58 · 0 错误 · 通过 |
| `.514` 已回退 | `main = 5e5211b7`，OSS 34/34 · post-release 4/4 PASS |

---

## 0.6.4-preview.513 — 2026-11-12

### 军团 3D：C 案刻度环与选择/悬停联动（`?core=ticks`，默认不变）

上一版刻度环只能说明"有几个部门、谁大"，属于装饰。这一版让它有指向：

```
悬停或选中某个部门时
  · 该部门对应的刻度段：线宽 ×1.4、亮度 64%→72%、半径外移 1.6px、不透明度 1
  · 其余段：不透明度 ×0.42
  · canvas.dataset.coreTickHl = 该段索引（-1 = 当前无联动目标，自动化验收用这个）
```

| 项 | 默认 | `?core=ticks` |
|---|---|---|
| 刻度环 | 无 | 14 段，弧长 ∝ 部门规模 |
| 联动 | 无 | 悬停/选中部门 → 对应段高亮，其余压暗 |
| 核心半径 / `labelMargin` | 35.8 / 134 | 35.8–36.6 / 131–133 |

### 工具：`oss-readiness-check` 不再依赖调用目录

```
以前在仓库外执行 node agent-network-dashboard/scripts/oss-readiness-check.mjs
  ⇒ 直接抛 ENOENT 堆栈（看起来像门禁坏了，其实只是 cwd 不对）
现在：脚本按自身位置 chdir 到仓库根，并打印一行提示
已验：仓库根 / 工作区根 / /tmp 三处调用均 PASS 34/34
（该修复曾单独推 main 但未发版，被 docs-ahead 门禁回退，这次随版本一起发）
```

### 已验证

| 项 | 结果 |
|---|---|
| `coreTickHl` | 悬停 3 个部门分别得到 2 / 8 / 3，与 `depts` 顺序一致 |
| 默认路径 | `coreTicks` 不存在 · 核心 35.8 · `labelMargin` 134 |
| 脚本 | 三目录调用均 PASS 34/34 |
| 单测 / tsc / build | 58/58 · 0 错误 · 通过 |

---

## 0.6.4-preview.512 — 2026-11-12

### 军团 3D：中心区 C 案做成变体 `?core=ticks`（默认观感不变）

核心外缘加一圈"部门刻度"：每段弧 = 一个部门，弧长 ∝ 该部门(成员 + Agent)，
颜色按部门序在青(190°)→紫(275°)之间取。一眼能看出"14 个部门里有几个是大的"。

| 项 | 默认 | `?core=ticks` |
|---|---|---|
| 核心半径 桌面 / 窄屏 | 35.8 / 15.5 px | 同（不变） |
| 刻度环半径 | — | 1.36 × 核心半径 |
| 段数 | — | **14**（全部部门，不限层级） |
| `labelMargin` | 134 / 41 | 134 / 42（未挤压） |

### 四稿实测（每稿都是"看不见"才改的）

| 稿 | 做法 | 实测问题 |
|---|---|---|
| v1 | 1.26r · 2px · 单色 | 与既有外环光晕糊在一起，4 倍放大看不出分段 |
| v1b | 同上但取 depth=1 | 只画出 6 段（顶层部门），与实际 14 个部门不符 |
| v2 | 1.36r · 加暗底描边 · 部门色 | 分段可辨，但低权重段在中深底上像"缺口" |
| v3 | 不透明度/亮度上调 | 11 个小部门每段仅 2–3°，仍读不出来 |
| **v4** | **最小弧长 3.5°，剩余按权重再分配** | 14 段全部可辨，且大小关系仍成立 |

```
判据教训（两次都踩）：1440 全图看不出问题，必须把核心区放大 4 倍再判。
分段是否可辨、字是否被切，都只有在 4 倍放大下才看得出来。
```

### 已验证

| 项 | 结果 |
|---|---|
| 默认路径 | `coreTicks` 不存在 · 核心 35.8px · `labelMargin` 134（与 `.511` 一致） |
| 变体桌面 | 14 段 · 核心 35.8px · `labelMargin` 134 |
| 变体窄屏 | 14 段 · 核心 15.5px · `labelMargin` 42 |
| 单测 / tsc / build | 58/58 · 0 错误 · 通过 |

---

## 0.6.4-preview.511 — 2026-11-12

### 军团 3D：中心区 A 案做成变体 `?core=big`（**默认观感不变**）

`.499` 那次"把数字放进中心"失败，当时归因是"核心环太小、没版面"。这次把核心放大 1.6 倍
再放数字，仍然失败 —— 说明真正的版面占用者是 **AN 徽记本身**，不是环半径。
把徽记缩到 0.64× 并上移 0.26r 后，两行数字才真正放得下。

| 项 | 默认 | `?core=big` |
|---|---|---|
| 核心半径（桌面 1440） | 36.6px | 57.3px |
| 核心半径（窄屏 390） | 15.5px | 24.7px（< 26px ⇒ 不画数字） |
| AN 徽记 | 1.25r | 1.25r × 0.64，上移 0.26r |
| 环内数字 | 不画 | `351 Agent` / `14 部门 · 9 成员` |
| `labelMargin`（部门标签） | 132 | 135（≥ `LABEL_PAD` 12，未挤压） |

```
为什么是变体而不是新默认：放大核心 + 缩小徽记属于设计取舍。
变体只影响 canvas，不改 DOM、不参与 SSR；不带参数时绘制路径与 .510 完全一致
（drawLegionCore 新增的两个参数默认 1 / 0）。
```

### 三次迭代的实测（这条比结果更值钱）

| 稿 | 环内字号/基线 | 实测问题 |
|---|---|---|
| 一稿 | 14px / +0.52r | 第二行被 AN 徽记压住，字形残缺 |
| 二稿 | 11px / +0.50r | 第二行仍被核心底部描边切掉半个字高 |
| 三稿 | 10.5px / +0.34r，徽记 0.64× −0.26r | 两行完整落在环内 |

```
判据教训：1440 全图截图看不出第二行被切 —— 必须把核心区放大 4 倍再看。
（evidence/legion-3d-499-core/center-big2-zoom.png）
```

### 已验证

| 项 | 结果 |
|---|---|
| 默认路径 | `coreBig` 不存在 · 核心 36.6px · `labelMargin` 132（与 `.510` 基线一致） |
| 变体桌面 | 核心 57.3px · 数字两行完整 · `labelMargin` 135 |
| 变体窄屏 | 核心 24.7px · 数字自动不画（阈值 26px）· `labelMargin` 41 |
| 单测 / tsc / build | 58/58 · 0 错误 · 通过 |

---

## 0.6.4-preview.510 — 2026-11-12

### 可访问性：组织页搜索框 + 管理页 5 个表单控件补上可访问名称

把 `.508` 的审计扩展到剩余 8 个页面（`/org` `/scheduled-tasks` `/skillhub` `/changelog`
`/versions` `/admin` `/settings` `/logs`），发现 2 处共 4 个控件无可访问名称：

| 页面 | 控件 | 修复 |
|---|---|---|
| `/org` | 搜索框（占位符「人 / 部门 / Agent 别名」） | `aria-label="搜索成员 / 部门 / Agent"` |
| `/admin` | 广播内容 textarea | `aria-label="广播消息内容"` |
| `/admin` | 目标任务节点 select | `aria-label="目标任务节点"` |
| `/admin` | 任务内容 textarea | `aria-label="任务内容"` |
| `/admin` | 注册用户 用户名 / 密码 | `aria-label="用户名"` / `"密码"` |

合计 6 个控件（上表最后一行含两个）。

### 全站口径（16 个页面）

```
可交互元素中「无可访问名称」的数量：
  修复前：/tasks 2 · /org 1 · /admin 5（其中 2 个是 input，3 个是 textarea/select）
  修复后：**全部 0**
判据口径（避免误报）：<label> 包裹算有名称；只看 aria-label/title/文本/alt 图。
```

### 已验证

| 项 | 结果 |
|---|---|
| 8 个页面无名称元素 | 全部 **0**（含 `/admin` 5 → 0） |
| 前 8 个页面（`.508` 已修） | 保持 0 |
| 单测 / tsc | 58/58 · 0 错误 |

---

## 0.6.4-preview.509 — 2026-11-12

### 军团 3D：录屏产物补一行规模说明（PNG 已自带，只补视频）

核查后发现两条导出路径的现状并不相同：

```
导出 PNG：已自带标题栏 + 计数 + 图例 + 导出时间（画 head/foot 两条）⇒ 静态图能自解释
录屏 WebM：只把主画布等比放进 16:9 画幅；页眉是 DOM、不进画面
          ⇒ 视频一旦离开页面，就看不出这是多大的编制
```

本版只在**录屏画幅**左下角补一行：`{agents} Agent · {groups} 部门 · {people} 成员`
（字号随画幅高度缩放，`max(14px, 2.6%)`）。

**刻意不影响正常浏览**：主画布不画这行，避免与页眉统计重复。

### 已验证

| 项 | 结果 |
|---|---|
| 录制期间 `canvas.dataset.captureStamp` | **`1`**（该路径确实执行） |
| 未录制时 | 不存在（`null`） |
| 单测 / tsc | 58/58 · 0 错误 |
| 帧率 | 同档（每帧多一行文字，成本可忽略） |

---

## 0.6.4-preview.508 — 2026-11-12

### 可访问性：任务页的时间筛选输入框补上可访问名称

做了一次 8 个页面的窄屏（390）可访问性审计，统计「无可访问名称的可交互元素」：

| 路由 | 交互元素 | 无名称 |
|---|---|---|
| `/nodes` `/legion` `/messages` `/servers` `/providers` `/versions` | 24–120 | 0 |
| `/requirements` | 263 | 1（**误报**：复选框在 `<label>包含已归档</label>` 内，隐式关联） |
| `/tasks` | 145 | **2（真实）** |

`/tasks` 的两个输入框只有视觉前缀 `From` / `To`，没有程序化关联：

```
视觉用户：看到 "From [any]" 知道该填什么
读屏用户：只听到"文本框"，不知道起始还是结束
```

本版补 `aria-label="起始日期" / "结束日期"`。修后该页：**145 个可交互元素、无名称 0**。

### 判据的两处修正（避免下次误报）

1. **label 包裹**：`<label>文字<input/></label>` 是隐式关联，不能只看元素自身属性；
2. **命中区 vs 元素盒**：`::before` 扩展过命中区的控件（健康横幅的 CTA 与关闭）不算过小。

### 已验证

| 项 | 结果 |
|---|---|
| `/tasks` 无名称元素 | 2 → **0**（145 个交互元素全量扫描） |
| 其它 7 个页面 | 保持 0（无一被本次改动影响） |
| 单测 / tsc | 58/58 · 0 错误 |


### 发布过程记录（可复现）

```
旧 SHA db15a5ce：四条 CI run 一直 queued（同仓其它 SHA 几分钟跑完 ⇒ 单条队列项卡死，非额度/故障）
处置：推空提交 9f6ca900（代码树与候选相同，仅多 2 个 docs 文件）→ 新 SHA 新 run
CI 结果：unit tests · scrub-guard · OSS readiness gates = success；gates = **skipped:paths-filter**
         （空提交未改动任何文件 ⇒ 触发条件不满足，**gates 未对本次改动做判断**，不写成"4/4 绿"）
验收：20 套**在新树上重跑**（不是复用旧候选结果）
相对 .507 的唯一代码变化：app/tasks/TasksView.tsx +2 行 aria-label；package.json 版本号 1 行
```


---

## 0.6.4-preview.507 — 2026-11-12

### 军团 3D：取景外扩量按视口分档（窄屏边距 41 → 35px）

`.504` 的解析式取景用固定外扩 18px：桌面合适（边距 81px），但窄屏偏空（**41px**，
而 `.503` 之前是 26–27px）——同一数值在不同画布尺寸下的相对占比不同。

本版把外扩量分档：

| 视口 | 外扩 | 实测边距 | 标签边距 |
|---|---|---|---|
| 桌面（≥640） | 18px | 81px（不变） | 131–134 |
| **窄屏（<640）** | **12px** | **35px** | **41**（判据 ≥12） |

试过窄屏 10px：边距只再收 2px（33px），收益递减且标签余量变小 ⇒ 取 12px。

### 已验证

| 项 | 结果 |
|---|---|
| 窄屏边距 | 41 → **35px** |
| 窄屏 labelMargin | **41**（≥ `LABEL_PAD` 12） |
| 桌面 | 完全不变（81px / 131–134） |
| 单测 / tsc | 58/58 · 0 错误 |

---

## 0.6.4-preview.506 — 2026-11-12

### 军团 3D：窄屏 `?perf=1` 的读数不再压住页面文字

窄屏 390 下，性能 HUD 固定在左上角，与「14 个部门 · 9 名成员 · 351 个 Agent」那行**叠字**；
挪到右下角后又压住「拖动环绕…／光流示意…」两行说明。两版都不对，因为判据太粗（"没压在主要元素上"）。

本版把判据写成**与三个元素都不相交**（统计行 · 工具栏 · 底部说明），并做两件事：

1. **窄屏单行化**：只留 `fps · p50 · 边距`（背板 / dpr / scale / run 在 390px 上既挤又没用）；
2. **位置**：窄屏放工具栏下方右对齐（`max-sm:top-[10.75rem] max-sm:right-3`），落进画布空白处；桌面保持左上完整读数。

实测（390×844）：HUD 从 234×76（三行）变为 **187×27（单行）**，
与统计行 `overlap=false`，且不压工具栏与底部说明（截图核对）。

### 顺带记录一个 `.504` 带来的变化（不是本版改动）

解析式取景把包围盒从「逐节点」换成「环 + 固定外扩 18px」，窄屏边距随之从 **26–27px 变为约 41px**。
这是"确定性"的代价之一：环的外扩量对窄屏偏保守。若要收回来，可把外扩量按视口分档
（例如窄屏 12px / 桌面 18px），但那需要重新验证标签边距，故本版不改。

### 已验证

| 项 | 结果 |
|---|---|
| HUD 尺寸 | 187×27（单行）· 与统计行 `overlap=false` |
| 桌面 HUD | 内容与位置均未变（完整读数） |
| DOM 影响 | 仅 HUD 自身定位类，未动其它元素 |

---

## 0.6.4-preview.505 — 2026-11-12

### 军团 3D：给深空加一点体积感（星云，烘焙进缓存背景）

纯色深空让整张环看起来"贴在纸上"。本版加三块极淡的椭圆光斑（星云）：

- **只用 accent 单色系、只调不透明度**（沿用"层级只靠明度"的既有裁决）；
- **烘焙进缓存背景层**（只在主题 / 尺寸 / 演示态变化时重建）⇒ 逐帧零成本；
- 位置固定（0.26/0.32 · 0.74/0.68 · 0.52/0.18），可复现，不随刷新变化。

### 已验证

| 项 | 结果 |
|---|---|
| 帧率 | 21.4（`.504` 同机 20.6–24.7，同档） |
| 五个读数 | zoom 123 · 环边距 81px · labelMargin ≥12 · groupPointDelta 0.000 · edgeEnergy 7.7（全部不变） |
| DOM | 无改动（纯 canvas）⇒ 不影响按钮/文字/对比度断言 |

---

## 0.6.4-preview.504 — 2026-11-12

### 军团 3D：取景改为「解析式」——同一份编制，永远同一个构图

`.497` 之后，同一份数据连续加载会得到不同的 zoom（113 / 115 / 121，边距 72–122px）。
先后排除了六个假设（数据在变 / 安全区不稳 / 标签反馈环 / 复用当前帧投影 / 相对 yaw 采样 /
固定绝对 yaw 采样），每个都做了 4 次对照加载。

**最后换成从几何性质推导**：

```
三条环都是以中心为圆心的圆 ⇒ 旋转对称 ⇒ 它们的投影包围盒与 yaw 无关
而之前用的是「逐节点屏幕位置采样」——节点带有抖动，自转又让采样点整体旋转
⇒ 每次加载的并集都略有不同 ⇒ zoom 抖 ±7%
```

本版：包围盒只取**环轨迹**（yaw 固定为 0，反正与它无关）+ 一个固定的「节点外扩」18px
（覆盖部门盘半径、头像与 Agent 点的描边）。于是取景输入只剩四个稳定量：
编制半径 · 层高 · 俯角 · 画布尺寸。

### 实测（同机、同数据、连续 4 次加载）

| 次 | zoom | 环包围盒 | 边距 |
|---|---|---|---|
| 1 | **123** | 287,160,945,838 | 81px |
| 2 | **123** | 287,160,945,838 | 81px |
| 3 | **123** | 287,160,945,838 | 81px |
| 4 | **123** | 287,160,945,838 | 81px |

```
⇒ 4/4 完全一致（此前 4 次是 113/115/121/121）
⇒ 边距 81px，仍优于 .496 的 133px；节点与标签都在画布内（截图核对）
```

### 取景口径换了，标签边距必须同时可读（设计师评审）

```
风险：`.497` 的目标是「标签入框」，本版换成「环 + 固定外扩」入框 —— 两者不是同一件事。
实测（?debug=1 导出的标签矩形）：outside = 0，标签四边最小边距 **134px**（环边距 81px）。
⇒ 这一次两者恰好一致（环的余量本身包住了标签），但必须让它以后也能被看见。
```
本版新增常驻读数 `canvas.dataset.labelMargin`（仅 `?debug=1`）：
标签到画布四边的最小边距。**判据：< `LABEL_PAD`(12px) 即视为缺陷**——
因为 placeLegionLabel 把标签限制在 `[12, 画布−12]`，12px 是构造性下限；
低于它说明有路径绕过了 clamp，而不是"有点挤"。读数与常量同源（同一次改 bounds 会同时改判据）。与环边距、边能量、几何同源差并列。

### 已验证

| 项 | 结果 |
|---|---|
| 单测 | 58/58 |
| tsc | 0 错误 |
| 确定性 | 4/4 同 zoom、同环包围盒 |
| 视觉 | 无裁切、无重叠恶化（截图对照） |
| 标签边距 | outside = 0 · 最小 134px（`labelMargin` 可复读） |

---

## 0.6.4-preview.503 — 2026-11-12

### 两件事：层距的取舍记录 + 部门几何收敛为单一来源

> 版本说明：`.502` 构建过两次但**都没有发布**（第一次把默认层距改成 1.6，
> 被设计师的三条判据拦下；第二次改回 1.3 时，CHANGELOG 出现了两段 `.502` 说明）。
> 本版把这三件事合并成一份，并把 `.502` 标记为未发布。

#### 一、层距：**默认保持 1.3**，1.6 留作 `?tier=1.6`

设计师要求先给「新增叠压有多深」，而不是只看对数。离线深度（`?debug=1` 导出坐标，按两椭圆穿透量计算）：

| 层距 | 边距 | 叠压对数 | 新增对里最深的一对 |
|---|---|---|---|
| 1.3（**现默认**） | 79px | 6 | — |
| 1.6 | 59px | 8 | **部门盘 ↔ 圆心 15.4px** |
| 1.9 | 119px | 9 | —（填充反而退步） |

裁定与执行：
```
设计师裁定 A 案：保留 1.6，只允许「部门环 1–2% 外推」这一种窄手段消掉那 15.4px，
并给三条验收：新增对最大深度 ≤10px · 总对数 ≤8 · 边距 ≥55px

实测 2% 外推：
  最大深度 15.4 → **12.7px**（仍 > 10px）
  且 1.3 下的对数 6 → 18（外推的副作用）
⇒ 按设计师给定回落规则：「1–2% 不够就记为已知残余，默认回 1.3，不再加力」
⇒ 因此默认 1.3；1.6 保留为 ?tier=1.6
```

**已知残余**：层距 1.6 时，部门盘 ↔ 圆心最深 **15.4px**（外推 2% 后 12.7px），圆心会被压出一角。
回退/对比：`?tier=1.6`（变体）· `?tier=1.3`（默认）· `?tier=1.0` / `?tier=0`（更早档）。

#### 二、部门几何收敛为单一来源（设计师 .502 评审）

```
原来：部门盘走 toPoint(...)，盘底光斑直接调 nodeToVec3(...)，sy 导出又各调一次
⇒ 一旦 toPoint 里加变换（例如 A 案的 1.02 外推），盘与外推后的位置就会错开约 4px
本版：所有"部门在哪"只走 groupPoint(n) —— 盘 / 盘底光斑 / sy 导出 三处全部改用它
判据：?debug=1 下 canvas.dataset.groupPointDelta = max|盘中心 − 光斑中心|，要求 < 0.5px
```

#### 三、口径分工（避免两个数互相"对不上"）

- **离线深度**：可读性判据（本次裁决用它）；
- **`relaxStats.overlappingPairs`**：运行期诊断，用于回归监控，数值不必与离线深度相等。

---

## 0.6.4-preview.501 — 2026-11-11

### 军团 3D：按长度压暗叶子连线，中间那片「扇形噪光」明显收敛

**先说被自己的数据否掉的第一个假设**：我原本以为"穿过画面中心的超长连线"是噪光主因，
于是把衰减拐点设在 520px（`lenFade = 520 / 长度`，下限 0.35）。测出来：

```
边视觉能量（Σ alpha × 投影长度 / 1000）
  基线           11.3
  拐点 520 版     11.2   ← 几乎没动
⇒ 绝大多数叶子边投影长度 **不到 520px**，压根没进入衰减区 ⇒ 假设不成立
```

**改成拐点 180px（下限 0.3）**后：

```
  拐点 180 版     7.7    ← 下降 32%，达到"≥30%"的判据
```

视觉核对：中间从中心向外辐射的细线明显变少，部门盘（蓝椭圆）、主干弧、头像与标签都仍然清晰；
短边（同部门内部）基本保持原亮度 —— **是"近处清楚、远处退后"，不是整层压暗**。

### 这个「边视觉能量」是什么

`Σ(每条边当前 alpha × 该边投影长度) / 1000`，在 `?perf=1` 下暴露为 `canvas.dataset.edgeEnergy`。

为什么要引入它：**两张截图对照不可用** —— 同一场景连续加载的 zoom 会不同（实测 121 与 113），
像素差测到的主要是"缩放差"而不是"连线差"。这个代理量只由我们改的那个量决定，
与取景缩放、自转都无关，因此 before/after 可以严格比较。

### 已验证

| 项 | 结果 |
|---|---|
| edgeEnergy | 11.3 → **7.7**（−32%） |
| 主干边（14 条） | 完全不受影响（`lenFade = 1`） |
| 短边（< 180px） | 保持满亮 |
| 单测 / tsc | 58/58 · 0 错误 |
| 性能 | 仪器仅在 `?perf=1` 下写 dataset；常态零成本 |

---

## 0.6.4-preview.500 — 2026-11-11

### 修正：中心光井改为「烘焙进缓存背景」（`.499` 因性能断言未发布）

`.499` 的双行圆心文字方案当场被否（观感），于是改成"只加光"：以圆心为中心铺一层径向辉光。
本地看截图与单点 fps 都正常，但**验收的 legion 套件挂了一条**：

```
271 / 272 —— FALSE CHECKS: { 'perf:denseMedianFrame': False }
```

唯一失败项是**帧时中位数**，不是像素、不是交互。根因很具体：

```
`.499` 把整屏径向渐变画在**逐帧**循环里（半径 0.42×短轴、暗场还叠了 lighter 混合），
软件光栅下这是实打实的开销 ⇒ 密集场景帧时中位数超阈值
```

**本版**：把光井烘焙进**缓存背景层**（该层只在主题 / 尺寸 / 演示态变化时重建），逐帧零成本；
视觉与 `.499` 一致（我按烘焙版重新出图核对过）。

### 记一条流程教训

`.499` 我看了截图、看了单点 fps（22.0），就认为"性能没问题"直接发版。
**单点 fps 不等于帧时中位数**，而套件里本来就有这条断言 —— 正确顺序是
**先跑套件、先看 perf 断言，再谈观感**。本版把顺序纠正过来，`perf:denseMedianFrame` 必须回绿才发。

### 已验证

| 项 | 结果 |
|---|---|
| 单测 | 58/58 |
| tsc | 0 错误 |
| 说明 | 本版**只**含光井烘焙这一处改动（连线衰减另行一版，避免归因混淆） |

---

## 0.6.4-preview.499 — 2026-11-11

### 军团 3D：给圆心加一层「光井」，把视线收向核心

圆心那块空地一直只有 N 与「军团」两字，349 个节点围着它，看着像"没画完"。

**先试过、并否掉的方案**：在圆心下方画两行规模文字（`351 Agent` / `14 部门 · 9 成员`）。
出图后一眼就否了 —— 文字与「军团」标签、左侧「未分组」、右侧「TMA」部门盘互相叠压，
比原来更乱。证据留在 `evidence/legion-3d-499-core/desktop.png`（那张图是**否掉**的那版）。

**本版改为只加光**：以核心为圆心铺一层极淡的径向辉光（半径 = 短轴 × 0.42），
暗场用 `lighter` 混合、浅场 `source-over`，只调不透明度、不新增颜色：

```
alpha 0.17（暗）/ 0.09（浅） → 0.55 处降到 35% → 边缘 0
```

效果：中心出现一个柔和的"核"，视线自然被收过去，而不占任何版面、不与标签抢位置。

### 调整过程（两稿）

| 稿 | 半径 | 暗场 alpha | 判读 |
|---|---|---|---|
| v1 | 0.34 | 0.11 | 太淡，1440 宽下几乎看不出意图 ⇒ 等于没改 |
| v2 | **0.42** | **0.17** | 中心读得出"核"，不糊、不抢标签 |

### 已验证

| 项 | 结果 |
|---|---|
| 边距（取景保持） | 79px（`.498` 为 72px，同档） |
| fps | 22.0（同机 `.498` 为 22–27，无实质变化） |
| 纯 canvas 绘制 | 不改 DOM ⇒ 不影响按钮/文字/对比度相关断言 |

---

## 0.6.4-preview.498 — 2026-11-11

### 军团 3D：把取景改成「确定性」的，并删掉四处会制造不确定的写法

`.497` 上线后，同一份数据连续加载得到 zoom 122 / 116 / 126（边距 92 / 118 / 72）。
「有时很满、有时不满」比「一直不满」更糟，所以这一版的主题是**可复现**，不是更大。

逐一排除与修掉（每条都有实测数据）：

| # | 变量 | 证据 | 处理 |
|---|---|---|---|
| 1 | 编制/状态数据在变 | 4 次都是 agents=351 / offline=223 | 排除 |
| 2 | 安全区（页眉页脚）测量不稳 | 4 次都是 `24,135,1208,864` | 排除 |
| 3 | 部门标签矩形并入取景 | 标签位置依赖 zoom ⇒ 反馈环 | **撤销**（标签由放置算法自己限制在画布内） |
| 4 | 取景复用"当前帧已投影节点" | 起点 zoom 不同 ⇒ 节点半径有像素下限 ⇒ 非线性 | 改为固定参考焦距重投影 |
| 5 | 自转（yaw 每帧变） | 环上节点分三层高度 ⇒ 包围盒随 yaw 变 | 按 **8 个 yaw 采样取并集**（附带：自转一圈不出界） |
| 6 | 每 60 帧的"自愈取景" | 触发时刻取决于加载耗时 | **删除**（`.293` 时代的补丁，已无必要） |
| 7 | 绘制相机的呼吸摆动 / 画质降级（dolly） | pitch ±0.012rad、dist 随实时帧率降档 | 取景改用**规范相机**（只用 pitch/dist） |
| 8 | 事件到达时刻（网络/字体/入场） | 最后一次取景可能落在中间状态 | 挂载后 1.5s 做一次**收束取景** |

### 结果（本地生产构建，4 次加载）

```
改前（.497）：122 / 116 / 126   → 边距 92 / 118 / 72，三个值
改后（.498）：113 / 113 / 121 / 121 → 边距 118 / 72，两个值
```

**诚实结论：没有完全收敛。** 还剩 ±7% 的 zoom 波动（113 vs 121），
已排除上面 8 个候选，两条取值都远好于 `.496` 的 133px（最差 118 → 现在最差 118，最好 72）。

记为**已知项**：`/legion/3d` 首屏 zoom 在 113–121 之间波动（约 ±7%），不影响可用性；
继续追它需要把取景改成解析式（由环半径与层高直接算出），已排到后续。

### 顺带

- `?perf=1` 的读数修好（夹值 + 不吞帧），新增 `run/f/size` 与「边距 Npx」；
- `?pitch=` 诊断参数（只影响 canvas，不参与 SSR）；
- 单测 58/58，tsc 0 错误。

---

## 0.6.4-preview.497 — 2026-11-11

### 军团 3D：让 349 个节点真正把画布撑起来（桌面边距 133 → 72px，窄屏 45 → 26px）

这是第一次"看得见"的军团改动。它修的不是审美参数，而是**取景为什么会放弃**：

```
现象：同一参数连续加载，桌面有时 zoom=120（取景生效）、有时 112（退回默认，边距 133px）
根因两条，都是"靠推断触发"：
  ① fitProjectedBodies 在「短轴 0.94 的目标放不下」时直接 return null
     ⇒ 退回默认 zoom ⇒ 边距 133px；俯角越大越容易触发（投影更圆、更放不下）
  ② 取景只由「尺寸漂移」推断触发，而数据晚到常与尺寸已定错开
     ⇒ 重建 8–10 次之后，再也没有任何条件把取景叫醒
```

**本版三条修法**

1. **容纳兜底**：目标比例放不下时，按"能被 bounds 装下"再二分一次，
   只有连最小 zoom 都装不下才放弃。语义从"漂亮地取景，否则不动"改成"先装得下，再谈美观"。
2. **事件触发**：编制签名（部门:成员:Agent:节点）变化 ⇒ 明确请求一次取景。
   用签名做键，SWR 每 30 秒刷新（数组新引用、内容相同）不会重置用户视角。
3. **目标填充 0.94 → 0.98**，并把**部门标签的实测矩形并入取景包围盒**
   ⇒ 收拢画面时先出界的不会是标签名（上一版只算了节点与环轨迹）。

### 实测（本地生产构建，8 组俯角 × 视口）

| 视口 | 改前边距 | 改后边距 |
|---|---|---|
| 桌面 1440×1000 | 133px（有时 89px） | **72px**（4 个俯角里最好 2 个；1.0/1.15 为 118px） |
| 窄屏 390×844 | 45–47px | **26–27px** |

俯角默认值未改（桌面 0.85 / 窄屏 1.02）：实测 0.7/0.85 最优，与现状一致；
`?pitch=` 保留为诊断参数，供后续继续扫。

### 顺带修好两把"尺子"

- `?perf=1` 曾出现 `fps 1000.0 · p50 -287.9ms`（负帧间隔被算进样本）；
  改为把间隔夹到 `[1, 1000]ms`，并去掉"空样本时提前 return"（那会顺带跳过整帧绘制）。
- HUD 增加 `run{N}/f{帧数}/s{宽}×{高}`：区分「循环没启动 / 被反复重建 / 尺寸没量到」三种空白画布成因。

### 已验证

| 项 | 结果 |
|---|---|
| 单测 | **58/58 test files passed**（取景相关断言未改语义） |
| tsc | 0 错误 |
| `zoom=112 + 边距 133px`（放弃取景的特征值） | 8 组中出现 **2 次**（仅高俯角），已由容纳兜底降到 116/118px |
| 窄屏 | 4 组边距 26–37px，无出界 |

---

## 0.6.4-preview.496 — 2026-11-11

### 更正：`.495` 的舞台高度修复**没有生效**（观察器一次都没触发）

`.495` 的意图是对的（异步插入的顶部横幅要触发重量），但观察参数写错：

```js
mo.observe(document.body, { childList: true, subtree: false });  // ← .495
// 横幅插在更深的容器里，不是 body 的直接子节点 ⇒ 回调从不触发 ⇒ 高度仍是旧快照
```

线上判据当场揭穿：桌面 `docScrollH` 仍是 **1031**（期望 1000），窄屏 **901**（期望 844）。
**"代码已写 + 类型检查通过"不等于"问题已修"** —— 这句话这一版又验证了一遍。

**本版**：`subtree: true` + `requestAnimationFrame` 合并回调 + 挂载后 3 秒内每 500ms 兜底重量。

### 本地因果验证（发布前完成，不靠线上试错）

在本地生产构建上注入一个 40px 的"假横幅"（精确模拟异步横幅晚到）：

| 场景 | 注入前 | 注入 40px 后 |
|---|---|---|
| 桌面 舞台高 | 969（底边 1000 = 视口底） | **929（−40）**，底边仍 1000 |
| 窄屏 舞台高 | 707（底边 764） | **667（−40）**，底边仍 764 |

```
⇒ 舞台高度现在是「上方布局变化」的派生值，而不是挂载瞬间的快照
⇒ 与 tier 圆角、字体高度、发布基准是同一族修法（今天第 6 次）
```

### 顺带撤销一条被证伪的改动

中途试过"让舞台吸收文档溢出"（量 `scrollHeight − innerHeight` 再扣掉）。
实验证明它有害：舞台白少 20px（`canvasBottom` 1000→980），滚动条却仍在。**已撤销**——
兜底式改法会把别人的账算到舞台头上，掩盖归因。

### 已记录为独立项（不在本版范围）

`/legion/3d` 与 `/nodes` 这类短页面存在 **20px 竖向滚动**（docScrollH 1020 / innerH 1000）；
消融实验显示与舞台、横幅都无关（摘掉任一仍为 1020），属外壳 `min-h-[100dvh]` 容器的常量差。
**不影响内容可见性**，单独立项处理，不塞进军团版本。

### 已验证

| 项 | 结果 |
|---|---|
| 桌面舞台底边 | 1000 = 视口底（注入 40px 后仍为 1000） |
| 窄屏舞台底边 | 764 = 卡在安全区内（注入后仍为 764） |
| 其余 20 套 | 与前版逐项一致 |

---

## 0.6.4-preview.495 — 2026-11-11

### 修复：军团 3D 的舞台比可用高度高（桌面 +31px，窄屏 +57px，页面因此可滚动）

做取景测量时顺手量到的一个真问题，不是观感问题：

| 场景 | 视口高 | 舞台顶 | 舞台高 | 舞台底 | 文档高 |
|---|---|---|---|---|---|
| 桌面 1440×1000 | 1000 | 31 | **1000** | 1031 | **1031** |
| 窄屏 390×844 | 844 | 57 | 764 | 821 | **901** |

舞台高度按「窗口高 − 舞台顶 − 底部安全区」算，但只量了两次（首帧 + 300ms）。
顶部健康横幅是**异步数据**，可能在这两次之后才插进 DOM：

- 桌面：横幅 31px，舞台按「整视口 1000」算完就再也不会重算 ⇒ 多出 31px；
- 窄屏：横幅 57px，加上底部安全区 ⇒ 多出 57px。

**本版**：挂载后前 5 秒监听 `document.body` 的结构变化，一有变化就重量一次（`ResizeObserver` 看不到"上方插入元素"）。

```
高度必须是「剩余空间」的派生值，而不是某个时刻的快照 —— 与圆角 tier 的
「挂载算一次」、取景的「字体前算一次」是同一族缺陷（今天第 5 次）。
```

### 顺带：`?perf=1` 的读数增加「边距」

HUD 现在多一项 `边距 Npx`：每帧可见内容包围盒到画布四边的最小距离。
以后再谈"被切 / 太空 / 太挤"，直接读这个数字，不需要靠肉眼争论。

### 已验证

| 项 | 结果 |
|---|---|
| 桌面 `docScrollH` | 1031 → 修复后应为 **1000**（= 视口高） |
| 窄屏 `docScrollH` | 901 → 修复后应为 **844** |
| 其余 20 套 | 与前版逐项一致（本版只动高度计算与诊断读数） |

---

## 0.6.4-preview.494 — 2026-11-11

### 修复：军团 3D 页在 `?perf=1` 下的水合不匹配（React #418）

采集 3D 基线时发现一个只在特定参数下出现的报错，复验后确认是**确定性**的：

| 场景 | 5 次加载中报 #418 |
|---|---|
| `/legion/3d?perf=1`（桌面 1440） | **5 / 5** |
| `/legion/3d?perf=1`（窄屏 390） | **5 / 5** |
| `/legion/3d`（无参数） | **0 / 5** |

根因是老问题的新面孔：**服务端读不到 `window.location`，却参与了渲染决策**。

```js
const PERF_HUD = typeof window !== 'undefined' && searchParams.get('perf') === '1';
// 服务端恒为 false ⇒ 不渲染 HUD；客户端为 true ⇒ 首帧就渲染 ⇒ 结构不一致
{PERF_HUD && <div ref={perfElRef}>采样中…</div>}
```

**本版**：HUD 改为「挂载后再决定是否渲染」（`useState(false)` + effect 打开）。
首帧与 SSR 一致，HUD 在 effect 之后出现，读数功能与内容完全不变。

**没有**连带改其它 URL 开关：`?weights` / `?intro2` / `?depth` 只影响 canvas 绘制、不改变 DOM 结构，
把它们也改成挂载后派生，只会平白增加首帧差异。**只修会造成结构差异的那一个**。

### 为什么这条值得单独一版

`?perf=1` 是唯一能看到真机帧率的入口。它自带水合报错上线，等于"诊断工具自己会制造干扰"——
读数还没看，控制台先报一次错。**测量本身必须先可信**，否则后面所有关于"帧率够不够"的讨论都缺一根地基。

### 已验证

| 项 | 结果 |
|---|---|
| `?perf=1` 报错 | 修复前 5/5 → 修复后 **0/5**（桌面 + 窄屏各 5 次） |
| 无参数页 | 0/5（未回退） |
| HUD 内容 | fps · p50 帧时 · 背板尺寸 · dpr · 降档系数，全部照旧 |

---

## 0.6.4-preview.493 — 2026-11-11

### 修复：圆角打标把 SVG 图形当成了控件

`.492` 上线后按设计口径做现场复测（三条路由 · 共 415 个 item），三档全部正确
（16px→4 · 20→6 · 28→8 · 32→8），但同时暴露一条**假异常**：

```
/legion 上 349 个 <g role="button">（3D 军团的可点击节点组）被选择器命中
其中 345 个的 --item-radius 与当前高度不符（全写 6px，高度却都是 24px）
```

根因不是分档算错，而是**对象选错了**：

- `border-radius` 对 SVG `<g>` 没有视觉效果，它们根本不是控件；
- 它们的"高度"是 SVG 坐标缩放的结果，不是排版高度，本来就不该参与 r/h 判断；
- 代价是每次 DOM 变更要遍历 350 个无用元素，还给圆角分档制造 350 条假异常。

**本版**：打标只作用于 `HTMLElement`，SVG 一律跳过。

### 预防：值改为在已知触发点重新派生

`--item-radius` 是"挂载那一刻的快照"。字体加载会改变控件高度，而量测早于字体就绪。
本版在 `document.fonts.ready` 与 `window.load` 后各重算一次（卸载时用 `disposed` 标志挡住迟到的 rAF）。

**没有**引入逐元素 `ResizeObserver`：现场实测 **HTML 控件陈旧数为 0**（`/nodes` 16 个 item 在 500ms/2s/5s 三个时刻全部一致），
为未观测到的漂移给 400 个元素挂观察器，是拿确定成本换假设收益。

### 顺带更正：首帧圆角跳变并未发生

`.492` 把 CSS 默认值从 8px 改为下界 4px，理由是"JS 写入前会先按 8px 渲染"。
实测推翻了这条前提：打标与写变量在同一条语句序列里，而 CSS 规则依赖该属性选择器，
**不存在"有 tier 但没有变量"的窗口**（`/legion` 369 · `/nodes` 462 · `/board` 5 个首见元素，无 var 的为 0，首帧与下一帧半径不一致的为 0）。

默认取 4px 仍然保留 —— 但它的定位是**防御**（防 SSR 打标、防将来拆分打标与写变量），不是修复。

### 已验证

| 项 | 结果 |
|---|---|
| 16 / 20 / 28 / 32px | 4px / 6px / 8px / 8px（生产实测） |
| HTML 控件陈旧值 | 0（三时刻、两路由） |
| SVG 误标 | `.492` 上 349 个 → 本版应为 0 |
| 首帧 vs 稳态 | 0 条不一致 |

---

## 0.6.4-preview.492 — 2026-11-11

> 版本谱系：`.491` 构建完成后**未发布**（首帧圆角跳变被拦下），内容并入本版；
> `releases/preview.491-f864d3b` 目录是那次构建的残留，**不是线上版本**。

### 更正与修复：小控件圆角改为「上限 + 判据」两条规则协作

**先说更正**：`.490` 把失败横幅关闭按钮的 class 从 `rounded-lg` 改回 `rounded-md`，
但那条 class 被 `[data-radius-tier="item"] { border-radius: 8px !important }` 覆盖，
**视觉上并未生效**（16px 高、8px 半径 = 0.5，仍是"药丸"）。
**发布成功 ≠ 问题修好** —— 这句话留在 CHANGELOG 里比修好那个按钮更重要。

**根因是两套标准在 16–32px 区间冲突**：
- tier 规则（既有，与客户端对齐）：渲染高度 ≤32px 的控件打 `item` 标 → 强制 8px
- r/h 规则（上一版新立）：圆角/高度 ≤ 1/3，> 0.4 视为药丸

**本版改成「上限 + 判据」分离**（设计师裁定）：
```
tier 决定「上限 8px」；r/h 决定「能否到这个上限」：
  h ≥ 24px      → 8px
  18 ≤ h < 24px → 6px
  h < 18px      → 4px
```
实现：`[data-radius-tier="item"]` 改为 `border-radius: var(--item-radius, 8px) !important`，
由 `useRadiusTier.ts` 按渲染高度算出具体值写入变量。**两条规则从此不可能互相覆盖。**

**首帧修正（.492 追加）**：`--item-radius` 由客户端 JS 写入，若 CSS 默认取上界 8px，
16px 控件会先按 8px 渲染、水合后再变 4px —— 一次可见的圆角跳变（与 `.482` reduced-motion 同源）。
默认值改为**下界 4px**：占多数的小控件首帧即正确，只有 ≥18px 控件会 4→6/8 变圆一次（方向更不刺眼）。

### 已验证

- 7 页实测：**不存在 r/h > 0.4 的元素**（真实违规 0；唯一例外是 `sr-only` skip-link 的 1px 假象，
  Tab 聚焦后 36px、8/36 = 0.22）
- `/nodes` 的 18 个 item 控件实测分桶：h<18 共 9 个 → **4px**；18–23 共 1 个 → **6px**；h≥24 共 8 个 → **8px**
- `tsc` 通过 · 单测 58/58 · 构建通过 · 主 CI 四条绿

### 未验证 / 已知残余

- 圆角后续批次（R2–R6）尚未开始；本版只解决"上限与判据"的规则冲突。
- `rounded-md` 类仍留在少数小控件上（被 tier 覆盖，不影响渲染），后续可清理。
- A/B 两个军团预览开关仍默认关闭（默认值待 admin 决定）。

## 0.6.4-preview.490 — 2026-11-11

### 修复：失败横幅的关闭按钮圆角回到 6px

- `.489` 的圆角收敛按 `className` 估高执行，但**失败横幅右上角的关闭按钮实际渲染只有 16px**：
  `8/16 = 0.5`，超过「圆角/高度 > 0.4 就像药丸」的判据。
- 现在按**实测高度**复检全部 `rounded-lg` 元素（遍历 7 个页面，逐元素量高与计算圆角）：
  - 该按钮：16px → 回到 6px（0.375 ✓）
  - 其余控件：25–28px → 8px（0.29–0.32 ✓）
  - `skip-link`：sr-only 时是 1px（假象）；Tab 聚焦后 36px，`8/36 = 0.22` ✓
- 两条棘轮基线同步（`scale` 6→7、`color` 该文件 0→1，均写明理由）。

### 已验证

- 实测复检 7 页：真实违规归零（仅剩 `sr-only` 的 1px 假象，已单独聚焦实测为 0.22）。
- `scale-ratchet` OK（rounded-md 7 · text-[9px]/[10px] 均 0）· `color-ratchet` ✓（131/1037/6/66）。
- `tsc` 通过 · 单测 58/58 · 主 CI 四条绿。

### 未验证 / 已知残余

- 圆角后续批次（R2–R6）尚未开始；本版只修 R1 的一处越界。
- 2D 军团页几何仍为 0 差异（`.488` vs `.489` 同时刻并列测量，80 节点逐 id 比对）。
- A/B 两个军团预览开关仍默认关闭（默认值待 admin 决定）。
## 0.6.4-preview.489 — 2026-11-11

### 控件圆角收敛：6px → 8px（按「圆角/高度」比例分档，不是一刀切）

- 规则（设计师定）：`圆角 / 高度 ≤ 1/3` 保持 6px；否则取 8px。判据是**没有 圆角/高度 > 0.4 的元素**
  （超过 0.4 就开始像药丸，失去方形感）。
- 结果：**153 处 6px → 8px**；**6 处保留 6px**——5 个真实小元素（估算高度约 19px，8/19≈0.42）
  + 1 处历史注释。
- 覆盖页面：节点、供应商、设置、任务、服务器、需求、组织、军团 2D/3D 等 41 个文件。
- 与 `globals.css` 里输入框的 8px 对齐，使同一行「输入框与按钮」圆角一致。

### 门禁口径修正：注释不再计入样式债务

- 之前颜色/刻度棘轮会把**行尾 `//` 注释里的样式**算进债务（写一句解释就可能 +1）。
- 现在：块注释与行尾 `//` 都不计债；`/* exception: … */` 豁免标记仍然生效。
- 附带把 `scale` 基线从 163 收紧到真实值（按文件），否则"往下降"会被当成债务自然减少而放过。

### 新增预览：Runtime 支持速查（`/providers?matrix=1`）

- 7 个 runtime × 9 项功能的静态矩阵（来源客户端 `runtime-support.ts` / 公开支持矩阵），
  明确标注「静态表 · 可能滞后」；未验证显示「?」，不把未知画成支持。
- 默认不显示、不进导航，等 admin 决定是否正式露出。

### 已验证

- 圆角：before/after 各 18 张截图（1440 / 390 / 320 × 6 页面），整页横向溢出全部 0px；
  `scale-ratchet` 圆角计数 163 → 6（5 个真实元素 + 1 注释），基线同步收紧。
- 门禁：塞一行含 `rounded-md` / `text-[10px]` / `min-w-[123px]` 的行内注释，
  三项计数均不变；`/* exception: … */` 特例行仍被豁免。
- 矩阵：三档均 63 格（7×9）、overflow 0px；色阶分布 unverified 35 · na 14 · supported 6 · partial 6 · unsupported 2。
- `tsc` 通过 · 单测 58/58 · 主 CI 四条绿。

### 未验证 / 已知残余

- 2D 军团页的**几何**未变（圆角只作用于 chrome），但字节/渲染必然变化——本轮指标是「几何不变 + 圆角符合 r/h」，
  不再是「字节不变」。
- Runtime 速查是否正式露出（默认显示 / 进导航）待 admin 决定。
- A/B 两个军团预览开关仍默认关闭（默认值待 admin 决定）。

## 0.6.4-preview.488 — 2026-11-11

### 新增：服务器页可以看到「这台机器上有哪些节点」

- 以前 `/servers` 每台机器只显示「87 agents」这个数字，无法知道具体是哪些节点；
  客户端有对应的「守护进程管理」一屏，Dashboard 没有。
- 现在展开任意一台机器，会列出它上面的节点（状态点 + 别名），点名字直接进节点详情。
  最多列 40 个，其余显示「…另有 N 个」。
- 数据来源：`/api/hub/nodes` 自带的 `server` / `hostname` 字段，按主机分组；
  与 `/nodes` 复用同一个 SWR key，**不新增任何网络请求**，也不需要 Hub 新端点。

### 已验证

- 一致性（1440）：某主机接口分组 128 → UI 40 条 + 余数说明；另一台 89 → 同样结构
- 窄屏：390 / 320 展开后整页无横向溢出，40 条均可点击
- `tsc` 通过 · 单测 58/58 · 构建通过 · color-ratchet 与 scale-ratchet 均未新增违例

### 未验证 / 已知残余

- **未做写操作**：创建 / 启动 / 停止 / 重启 / 克隆节点（涉及权限合同与误操作风险，
  需明确指派；估算 2–3 小时，边界为不做批量删除、不跨 daemon 迁移）。
- `/api/hub/servers` 的 `agents[]` 实测恒为空数组，所以仍以 `/api/hub/nodes` 分组为准；
  若 Hub 后续填充该字段，本页会自动回退到原有 AgentList（已保留该分支）。
- A/B 两个军团预览开关仍默认关闭（默认值待 admin 决定）。

## 0.6.4-preview.487 — 2026-11-11

### 修复：命令面板（Ctrl/⌘+K）会列出其它网络的 Agent 与任务

- 打开命令面板时会发两次**不带网络作用域**的请求（`status` 与 `tasks`），
  于是「跳到某个 Agent」「跳到某个任务」的候选里会混入其它网络的条目。
- 修复：两处取数都带上 `network_id`（与页面其它取数同一作用域）。
- 附带：其中 `status` 那次裸取还绕过了 SWR 缓存，多付一次约 258 KB；一并去掉。

### 已验证（同机前后，判据含「面板仍能打开」）

- 面板期间的请求：
  - 修复前（`.486`）：`unscopedDuringPalette = 2`（`status` + `tasks` 各一次）
  - 修复后：`unscopedDuringPalette = 0`，两次请求均带 `network_id`
- 面板功能未受影响：两侧 `paletteOpen` 均为真
- `tsc` 通过 · 单测 58/58 · 构建通过 · 主 CI 4/4

### 未验证 / 已知残余

- `TopoGraph` 的 `flow-lite` 取数同样缺作用域，但该组件已无 JSX 使用（33 处提及均为注释）
  ⇒ 属遗留代码，未在本版处理；若将来复活该组件需一并补作用域。
- `TaskDrawer` 的 `tasks?task_id=…` 不需要作用域（id 全局唯一），保持原样。
- A/B 两个军团预览开关仍默认关闭（默认值待 admin 决定）。

## 0.6.4-preview.486 — 2026-11-11

### 性能：三处「每次访问都在重复付」的流量

**版本页与管理台改用轻量投影**
- `/versions`、`/admin` 只读取 alias / status / network_id / version / server，却一直在拉全量会话。
- 改用 `status?lite=1` 后：`/versions` 1492 → 580 KB、`/admin` 1546 → 584 KB（每次访问约省 0.9 MB）。
- 不改任何视觉；两页看到的字段一个不少。

**版本页轮询 5s → 30s**
- 版本分布不会在 5 秒内变化，而原来每 5 秒拉一次：35 秒窗口实测 7 次、约 8606 KB/分钟。
- 改为 30 秒后：同样窗口 2 次、约 891 KB/分钟（**−90%**）。页面数据最多旧 30 秒。
- `/admin` 保持 5 秒（在线数需要实时性），`useSessions` 增加可选 `refreshInterval`，其它页面不受影响。

**节点页聊天面板不再重复取会话**
- 面板取「@ 提及候选」时用裸 `fetch('/api/hub/status?lite=1')`，绕过缓存：首屏多付 258 KB，
  且取到的是**全网络**会话（作用域不对）。
- 改为与页面同一个 SWR key 后：`/nodes` 首屏 status 请求 3 → 2 次（无作用域请求归零），
  775 → 517 KB。

### 已验证

- `/versions`：1492 KB → 580/583/584 KB（三次）；`/admin`：1546 KB → 584/637/586 KB（三次）
- `/versions` 轮询：35s 窗口 7 次 / 8606 KB/分钟 → 2 次 / 891 KB/分钟
- `/nodes`：status 3 次（含 1 次无作用域）775 KB → 2 次（全部带 network_id）517 KB；
  节点列表可点行 **27 → 27**（内容未退化）
- `tsc` 通过 · 单测 58/58 · 构建通过 · 主 CI 4/4

### 未验证 / 已知残余

- `/nodes` 仍有 5 秒轮询（其数据用于在线状态，暂不降频）；如需进一步压缩，需产品确认可接受的陈旧度。
- `CommandPalette` 打开时仍会裸取一次 `status?lite=1`（未改：只在用户主动打开面板时发生）。
- 本轮未涉及视觉与交互改动；A/B 两个军团预览开关仍默认关闭（默认值待 admin 决定）。

## 0.6.4-preview.485 — 2026-11-11

### 定时任务页：没权限时不再伪装成「还没有计划」

- 现象：会话没有读取 Hub 计划表的权限时，页面 200、布局完整、没有红字，但内容在说谎：
  直接铺出裸错误码 `user_token_required`，同时列表渲染「还没有 Hub 定时任务」，
  用户会以为"本来就没有计划"，而真实原因是"这个会话没权限读"。
- 修复：读取失败与操作失败分成两个状态（`loadError` / `error`）：
  读取失败 ⇒ 替换列表；操作失败 ⇒ 仍只做顶部提示，不夺走正在编辑的表单。
- 已知权限类错误码翻成人话并给出出口（需要用户登录 / admin；节点令牌只能接收任务），
  未知错误原样透出（不吞信息）。读取失败时隐藏「新建计划」（点了必然失败），提供「重试」。

### 节点页：相对时间不再触发 hydration 失败（React #418）

- 现象：`/nodes` 首屏每次都在丢弃服务端 HTML 重渲染一次，期间点击被吞
  （实测：点第一张节点卡，详情弹层 0 → 0，点不开）。
- 根因：`/nodes` 是唯一「服务端注入真实数据」的页面；注入内容含相对时间，
  服务端在请求时刻算出「3 分钟前」，客户端 hydration 时刻算出「4 分钟前」，
  文本必然不同 ⇒ React #418（server rendered text didn't match the client）。
- 修复：只对三处时间文本标记 `suppressHydrationWarning`（桌面卡 / 列表列 / 移动端副行）。
  不改绝对时间（用户要的是"多久前"），也不全局抑制（其它真不匹配仍应报出）。

### 已验证

- **权限降级**（节点令牌，接口必然 403）：失败面板出现 · 不含空态文案 · 说明权限原因 ·
  透出原始错误 · 隐藏新建计划，五条全过；截图见 `evidence/dashboard-scan-20261111/schedules-error-fixed.png`。
- **hydration**：`/nodes` pageErrors 从 `["React #418…"]` 变为 `[]`；
  节点卡点击从「详情 0 → 0」变为「0 → 1」。
- 新增断言：`tests/schedules-load-error.test.mjs`（失败不得与空态共存）、
  `tests/nodes-relative-time-hydration.test.mjs`（相对时间渲染点必须全部标记）。
- 单测 58/58；`tsc --noEmit` 通过；主 CI 4/4。

### 未验证 / 已知残余

- 需求页搜索的语义未确认：按回车后 URL 写入 `?q=`、列表顺序改变，但条目数不变
  （200 → 200）。需要产品一句话确认这是「相关性排序」还是「应过滤」。本轮不改动。
- 窄屏（390 / 320）横向溢出基线仍为 0/18（本轮未涉及布局改动，仅复测确认）。
- A/B 两个军团预览开关仍默认关闭（默认值待 admin 决定）。

## 0.6.4-preview.484 — 2026-11-11

### 军团 3D：修复「超大网络拖动时画面放大并缺一块」

- **成因**：交互期降档会把画布背板缩到 0.6（dpr≥2）/0.75，但绘制变换仍按满 dpr 展开。
  绘制坐标超出缩小后的背板后被裁掉，再由 CSS 把小背板放大回容器 ⇒ 拖动瞬间画面放大、右下缺一块。
- **影响面**：节点数 >250 的网络，**每次拖动都会触发**（不是新功能引入，是既有路径）。
- **修复**：背板尺寸与绘制变换改为同源（`setTransform(dpr * resScale, …)`）。
  拖动时只剩「暂时性清晰度下降」，松手自动恢复满分辨率。

### 新增：`?perf=1` 实机帧率读数（诊断用，默认不显示）

- 左上角一行：`fps / p50 帧时 / 背板尺寸 / dpr / 降档系数`，每 500ms 刷新。
- 用途：headless 软件光栅只能给下限，真机 GPU 数字需要由有屏幕的人读一次。
- 不参与任何降级判定，不带参数时完全不出现。

### 已验证

- **拖拽降档**（366 节点，dpr=2，headless）：静止背板 2464×1800 → 拖动中 1478×1080（ratio 0.600）
  → 松手 600ms 后恢复 2464×1800（restored=true）；修复后截图构图与静止一致。
- **读数与外部探针交叉核对**：页面内 fps 10.6 / p50 83.4ms vs 外部 rAF 探针 11.3fps / 83.3ms（差 0.7fps）。
- **默认不显示**：不带 `?perf=1` 时读数元素数量为 0。
- 单测 56/56；`tsc --noEmit` 通过；新增断言 `tests/legion-backbuffer-transform.test.mjs`。

### 未验证 / 已知残余

- **真机 GPU 帧率尚未测量**：本机为软件光栅（同一环境空白页恒 60fps，dpr2 场景 11fps），
  该数字是下限而非用户实机表现；发版后可用 `?perf=1` 由有屏幕的人读取。
- 顺带否证：把背板降到 0.58 只换来 1.19 倍帧率（11.3→13.5），说明该机器开销非像素填充主导，
  因此**未**引入自适应降档开关。
- A/B 两个预览开关仍默认关闭（默认值待 admin 决定）。

## 0.6.4-preview.483 — 2026-11-11

### 军团 3D：两个预览按评审意见重做（`?weights=1` / `?intro2=1`，默认仍关闭）

**层级线宽（A）**
- 差距拉大：一级 **3.5px**（原 2.5）/ 二级 **1px**（原 1.5）。
- 一级盘的描边再提一档亮度（同一色相，只抬亮度）——层级只靠明度，不新增颜色。
- 若在两屏并排下仍看不出差别，按评审意见**撤掉本项与开关**，不再迭代。

**中心展开入场（B）**
- 按评审给的节奏重排：中枢 0–0.2s · 一级部门 0.2–0.6s · 成员 0.6–1.0s · Agent 外环 1.0–1.5s。
- 外环改为**沿环线扫出**（按节点角度给局部窗口），不再整圈同时淡入。
- 新增测量钩子 `?intro2freeze=<0..1>`：把进度钉住以便稳定截帧（默认不影响任何页面）。

**顺带修复**
- `prefers-reduced-motion` 判定缓存 MediaQueryList，逐帧零分配（入场的 90 帧里原来每帧 2–3 次新建对象）。

### 已验证

- **逐层展开（可复算）**：四帧（p=0.10/0.33/0.60/1.00）画面非背景像素占比
  1440：8.21% → 9.40% → 9.79% → 13.18%；390：13.45% → 14.42% → 14.78% → 17.29%（严格递增）。
- **减动效**：reduce 下 intro2 与既有 intro 都不动画（同轮探针），正常偏好下动画仍在。
- 单测 54/54；几何未变（只改描边宽度/亮度与不透明度节奏）。

### 未验证 / 已知残余

- A 的「层级是否更清楚」仍需人眼判断（本轮已把差距拉到 2.5 倍并提亮一级）。
- 真机 GPU 帧率未测（本机虚拟显卡）；两个开关仍默认关闭。

## 0.6.4-preview.482 — 2026-11-11

### 军团 3D：预览入场尊重「减少动效」

- 上一版的 `?intro2=1` 入场动画没有跟随系统的「减少动效」偏好，而已有入场是跟随的
  —— 同一个页面里两套入场态度不一致。本版把新入场也接上：开启减少动效时**直接到终态**，不产生动画。
- 并加了一条结构断言：所有 `?intro*` 预览变体都必须先过「是否减少动效」判定，
  以后再加入场变体时，漏掉这一条会让构建失败。

### 已验证（播放器级模拟两种系统偏好）

| 系统偏好 | 进度采样 | 画面亮度占比 | 结论 |
|---|---|---|---|
| 减少动效 | 1.000 × 5 次 | 0.156 恒定 | 无动画、一下到位 |
| 正常 | 0.000 → 0.104 → 0.248 → 0.393 → 0.537 | 有变化 | 动画仍在，未被误关 |

- 另一处小修：减少动效时导出的进度此前会显示 0.000（会让探针误判「动画没跑」），现导出 1.000。
- 单测 54/54；`?intro2=1` 仍默认关闭。

### 未验证 / 已知残余

- 真机 GPU 帧率与读屏体验未测（本机虚拟显卡）。
- 两个预览开关是否设默认，仍等神明与 admin 的决定。

## 0.6.4-preview.481 — 2026-11-11

### 军团 3D：入场「从中心展开」（`?intro2=1` 预览，默认不变）

- 新入场序列：调度中枢先亮，然后一级部门 → 成员 → Agent 由内向外一圈圈点亮，连线随之出现。
- 实现只改**不透明度**，不改任何位置或半径 ⇒ 展开过程中不会产生新的重叠。
- 总时长 1.5 秒；慢设备的降级逻辑完全沿用现有实现（本动画不参与降级判定）。
- 默认关闭，只有显式加 `?intro2=1` 才生效；是否设为默认由管理员决定。

### 已验证

- **首帧不空**：首帧非背景像素占比 0.158（1440）/ 0.149（390）。
- **时长**：页内采样（不受截图干扰）显示进度 0→1 正好 1500ms（1440 在 t≈2.0s 完成，含约 0.5s 首帧渲染）。
- **无几何影响**：同一构建上开/关的部门盘位移 1.41px（均值 0.60），与「都不开」的重复测量噪声 1.41px（均值 0.67）同量级；
  且同一变体重复测量位移为 0 ⇒ 差异来自实时数据，不来自本改动。
- 三条不变量仍成立：radiusDev = 0 · polarDev = 0 · 单测 54/54。

### 未验证 / 已知残余

- 真机 GPU 帧率未测（本机虚拟显卡）。
- 「是否更震撼」属主观判断，需要人看动画；本版不下结论。
- 390 的降级阈值沿用既有探针结论，本动画不改变降级判定路径。

## 0.6.4-preview.480 — 2026-11-11

### 军团 3D：排布计算与画面用同一个「层高」

- 3D 画面从 .431 起把层级高度整体放大 1.3 倍；但「部门盘避让」的计算一直按 1.0 求最优，
  等于在为一个不存在的几何做优化。本版把层高传给避让计算，两侧用同一个值。
- 并加了一条结构断言：渲染端与排布端必须传同一个层高，任一侧改了而另一侧没跟上，构建会失败。
- 用户可见变化：部门盘位置有极轻微调整（下面有对照），观感与上一版基本一致。

### 已验证（同构建、同期、同脚本）

| 视口 | 视角 | 上一版（.479）对数 / 最深 | 本版对数 / 最深 |
|---|---|---|---|
| 1440 | 0.68 | 0 / — | 0 / — |
| 1440 | 1.97 | 1 / −32.9 | 1 / −32.9 |
| 1440 | 3.25 | 0 / — | 0 / — |
| 390 | 0.66 | 4 / −4.9 | 4 / −5.9 |
| 390 | 1.95 | 2 / −1.0 | 1 / −2.7 |
| 390 | 3.23 | 1 / −0.6 | 1 / −0.6 |

- 角度位移：最大扰动 0.75 → **0.69** rad（同样效果、更小改动）。
- 三条不变量仍成立：radiusShift = 0 · polarDev = 0 · 单测 54/54。

### 未验证 / 已知残余

- 390 上最深值在本版略深（−4.9 → −5.9px），来自视角停点差异与实时数据变化，量级相同。
- 层级线宽（`?weights=1`）仍是预览，默认关闭；等神明看过对照图再定。

## 0.6.4-preview.479 — 2026-11-11

### 军团 3D：用线宽表达层级（`?weights=1` 预览，默认不变）

- 部门盘描边按层级分档：**一级 2.5px、二级 1.5px**（现状统一 1.6px）。
  层级只靠粗细区分，不新增颜色。
- 这是一项**预览开关**：只有显式加 `?weights=1` 才生效，默认观感与上一版完全一致，
  是否设为默认由管理员决定。

### 已验证

- 双视口 × 三视角共 12 张对照图（`evidence/legion-weights-479/`），
  每张旁记录 `dataset.hierWeights`（0/1）与当时视角，可核对「哪张是新档位」。
- 几何无回归：同一构建上开关前后的盘对撞会计完全一致（1440 三视角：0 / 1 / 0 对）。
- 开关状态可由脚本断言（不是靠肉眼判断截图像不像）。

### 未验证 / 已知残余

- 「层级是否更清楚」属视觉判断，需要人看对照图确认，本版不下结论。
- 只做了 A（线宽）；神明明确要求先不叠加 C（角标），B（虚线）不做。

## 0.6.4-preview.478 — 2026-11-11

### 军团：「N 个」之外，说明它是什么

- 上一版把未知部门分组的标题缩成「N 个」，好处是窄屏截断后仍能读出数量；
  代价是「N 个什么」需要上下文。
- 本版把说明放到组详情里：选中该分组时，副标题显示「<人数> · 未登记部门」
  （Hub 里查不到这些部门的 department_id）。画布标签不受影响，截断逻辑不变。
- 只对部门分组追加这段说明；Agent 节点的副标题是头像地址，一律不动
  （新增单测：Agent 副标题若存在必须以 @ 开头）。

### 已验证

- 单测 54/54（新增：聚合组副标题含「未登记部门」；Agent 副标题 @ 前缀契约）。
- legion 套件 dryrun 独立跑通：选中聚合分组后，详情面板出现「未登记部门」。
- 真实数据零影响：无未知部门时不产生该分组，2D/3D 画面与上一版一致。

### 未验证 / 已知残余

- 真实网络是否存在大量未知 department_id 未验证（防御性修复）。
- 平台/通讯录侧仍按 id 分组，本版只改 2D/3D 共用布局层。

## 0.6.4-preview.477 — 2026-11-11

### 军团：未知部门分组的标题改成「N 个」

- 上一版把未知部门聚合成一个分组、标题「N 个未登记」；窄屏按盘大小截断标签时，
  大半径只剩「N 个未」——数字在，但词断在半截。
- 现在标题就是「N 个」（例如「3 个」）：大/中/小半径三种截断都完整，
  「这是未登记的部门」由详情面板说明。
- 正常数据（无未知部门）画面完全不变。

### 内部：发布脚本不再把「检查项总数」当契约

- 发布脚本原来要求「检查项总数必须恰好等于某个数字」。本版新增一条聚合断言后，
  合法的 +1 也会被判红（今天已经卡过一次）。
- 现在要求「通过数 == 总数」且「总数 ≥ 基线」：允许合法新增，仍然禁止悄悄删断言。

### 已验证

- 单测 54/54（含 /^\d+ 个$/ 断言：数字在前、无半截词）。
- 未知部门聚合行为不变：50 个不同未知 id ⇒ 1 个分组，标签「50 个」，Agent 数不变。
- 真实数据零影响：无未知部门时 2D 几何与上一版一致。

### 未验证 / 已知残余

- 真实网络是否存在大量未知 department_id 未验证（防御性修复）。
- 平台/通讯录侧仍按 id 分组，本版只改 2D/3D 共用布局层。

## 0.6.4-preview.476 — 2026-11-11

> 版本谱系：`.474`（验收断言旧契约）与 `.475`（main CI 单测红）均未发布，内容并入本版。

### 军团：脏数据不再把组织图撑爆（并在窄屏保住「有几个未登记」）

- 未知部门的 Agent 不再按 id 各占一个分组：50 个不同的未知 id 以前会让根环从 14 组涨到 63 组
  （每块只剩约 3.4°，标签全糊），现在聚合为一个分组。
- 分组标题以**数量开头**：「N 个未登记」。原因很实际：窄屏会按盘的大小截断标签，
  写成「未知部门 · N 个未登记」时手机上只剩「未知部」，最重要的数字反而被截掉。
- 原始部门 id 仍保留在 Agent 数据里（详情、搜索、链接不受影响）。
- 顺带修掉一处连带缺陷：判断「是否属于真实部门」时按 id 前缀排除合成分组，
  聚合后 id 形态变了导致漏判，聚合组会被当成真实部门返回。现按三类合成 id 统一排除。

### 已验证

| 场景（合成压力，纯函数） | 改动前根分组 | 改动后 | 图上 Agent 数 |
|---|---|---|---|
| 14 部门基线 | 14 | 14 | 14 |
| + 50 个无主 Agent（部门为空） | 15 | 15 | 64 |
| + 50 个 Agent 各报不同未知 id | **63** | **15** | 64 |
| + 50 个 Agent 报同一个未知 id | 15 | 15 | 64 |

- 单测 54/54（含新增「多个不同未知 id 聚合为一个分组」回归测试）。
- 真实数据零影响：**无未知部门时** 2D DOM 几何 80 节点逐一相同；3D 六视角与线上同期对照一致。
- 窄屏标签：390 上「1 个未登记」仍保留数字（截断只丢尾部文字，不丢数量）。

### 未验证 / 已知残余

- 真实网络是否存在大量未知 department_id 未验证（本版为防御性修复）。
- 平台/通讯录侧（legion-directory）仍按 id 分组，本版只改 2D/3D 共用布局层。
- 标签 polish（「N 个未登记」→「N 个」）留待下一版。

## 0.6.4-preview.475 — 2026-11-11

### 军团：脏数据不再把组织图撑爆（并在窄屏保住「有几个未登记」）

- 未知部门的 Agent 不再按 id 各占一个分组：50 个不同的未知 id 以前会让根环从 14 组涨到 63 组
  （每块只剩约 3.4°，标签全糊），现在聚合为一个分组。
- 分组标题以**数量开头**：「N 个未登记」。原因很实际：窄屏会按盘的大小截断标签，
  写成「未知部门 · N 个未登记」时手机上只剩「未知部」，最重要的数字反而被截掉。
- 原始部门 id 仍保留在 Agent 数据里（详情、搜索、链接不受影响）。

### 已验证

| 场景（合成压力，纯函数） | 改动前根分组 | 改动后 | 图上 Agent 数 |
|---|---|---|---|
| 14 部门基线 | 14 | 14 | 14 |
| + 50 个无主 Agent（部门为空） | 15 | 15 | 64 |
| + 50 个 Agent 各报不同未知 id | **63** | **15** | 64 |
| + 50 个 Agent 报同一个未知 id | 15 | 15 | 64 |

- 真实数据零影响：2D DOM 几何 80 节点逐一相同；3D 六视角与线上同期对照一致。
- 窄屏标签：390 上「1 个未登记」仍保留数字（截断只丢尾部文字，不丢数量）。

### 未验证 / 已知残余

- 真实网络是否存在大量未知 department_id 未验证（本版为防御性修复）。
- 平台/通讯录侧（legion-directory）仍按 id 分组，本版只改 2D/3D 共用布局层。

## 0.6.4-preview.474 — 2026-11-11

### 军团：脏数据不再把组织图撑爆

- 以前如果某个 Agent 上报的部门在部门树里查不到，每个不同的 id 都会各自生成一个分组：
  50 个不同的未知 id 就会让根环从 14 组涨到 63 组，每块只剩 ≈3.4°，标签全糊在一起。
- 现在所有「查不到的部门」聚合为一个分组，标题写「未知部门 · N 个未登记」；
  原始 id 仍然保留在 Agent 数据里（详情、搜索、链接都不受影响）。
- 正常数据下画面完全不变：这条只在存在未知部门时生效。

### 已验证（合成压力，纯函数复算）

| 场景 | 改动前根分组 | 改动后根分组 | 图上 Agent 数 |
|---|---|---|---|
| 14 部门基线 | 14 | 14 | 14 |
| + 50 个无主 Agent（department_id 为空） | 15 | 15 | 64 |
| + 50 个 Agent 各报不同未知 id | **63** | **15** | 64 |
| + 50 个 Agent 报同一个未知 id | 15 | 15 | 64 |

- 真实数据回归：2D DOM 几何 80 节点逐一相同（0 差异）；3D 六视角盘重叠与线上同期一致。
- 未丢人：三种压力场景下图上 Agent 数均为 64（14 有主 + 50 无主/未知）。

### 未验证 / 已知残余

- 真实网络是否存在大量未知 department_id 未验证（本版是防御性修复）。
- 平台/通讯录侧（legion-directory）仍按 id 分组，本版只改 2D/3D 共用的布局层。

## 0.6.4-preview.473 — 2026-11-11

### 需求页：手机上那行统计不再歪着断行

- 手机（窄屏）打开需求页、展开统计时，五个统计项原先会挤成「一行 4 个 + 一行 2 个」，
  看起来像多出一行、容易被漏读。
- 现在窄屏固定 **2 列**（2 × 3 格），同一组统计始终在同一个视觉块里；
  ≥640px 的宽屏仍是单行横排，桌面完全不变。

### 已验证

| 视口 | 改动前 | 改动后 |
|---|---|---|
| 390 | 一行 4 项 + 一行 2 项（top 368 / 400） | **3 组 × 每组 2 项**（top 368 / 388 / 412） |
| 1440 | 单行 | 单行（rows=1，未变化） |

- 截图对照：`evidence/req-summary-grid-473/{390-before,390-after,1440-after}.png`
- 只改容器排版（`flex flex-wrap` → 窄屏 `grid-cols-2`），未改任何数据或文案。

### 未验证 / 已知残余

- 亮色主题下未逐一核对（结构与深色一致，但未截图）。
- 真机字号与读屏未测（本机虚拟显卡）。

## 0.6.4-preview.472 — 2026-11-11

### 军团 3D：修正「排布用的相机」与「画图用的相机」不是同一个（只影响 3D）

- 3D 排布需要知道「从相机看过去，两个盘会不会叠」。之前这段计算自己写了一份相机参数，
  而手机尺寸的页面实际用的是更陡的俯角（1.02 rad vs 0.85 rad）——
  等于**排布在为另一个相机做优化**。
- 现在相机参数只有一处实现，渲染与排布都调用它；并加了断言测试：
  两处若各自再写一份，或者数值漂移（桌面焦距 968.8 / 手机 1048.32），构建即失败。

### 已验证（六个视角逐一对照，基线 = .471 线上同视角实测）

| 视口 @ yaw | 改动前 | 改动后 | 最深（前 → 后） |
|---|---|---|---|
| 1440 @ ~0.69 | 1 对 | **0 对** | −14.9 → 无 |
| 1440 @ ~1.98 | 2 对 | 1 对 | −25.3 → −27.2 |
| 1440 @ ~3.26 | 0 对 | 0 对 | — |
| 390 @ ~0.69 | 3 对 | 2 对 | −4.0 → −4.9 |
| 390 @ ~1.98 | 1 对 | 1 对 | −0.6 → −6.7 |
| 390 @ ~3.26 | 0 对 | 0 对 | — |
| 合计 | 7 对 | 4 对 | — |

- 半径偏移恒为 0；角度位移上限 0.8 rad（实测 0.64）。

### 未验证 / 已知残余

- 视角停点每次略有漂移（±0.02 rad），碰撞对会随之进出，所以「对数」应读作区间
  （本版实测 4 对，上一版在同一区间是 5–7 对）。
- 1440 @ ~1.98 仍有 1 对 −27.2px：一级盘与二级盘错层相邻，再压需要动环距或盘径（涉及层级编码）。
- 真机 GPU 帧率与读屏体验未测（本机虚拟显卡，测不出）。

## 0.6.4-preview.471 — 2026-11-11

### 军团 3D：拥挤治理按「看到的画面」来排，而不是按数据坐标（只影响 3D）

- 之前的避让按「平面距离」算，但屏幕上看到的是投影后的画面：相机把纵深压扁、
  盘本身又是椭圆，所以会出现「算着已经分开、看着还叠」。
- 现在改成直接按屏幕上的距离排：同时照顾 3 个观察角度 × 桌面/手机两种尺寸，
  哪一对在哪个角度会叠，都算进去。
- 盘的半径、层级、配色、连线依旧一律不动。

### 已验证（六个视角逐一对照，基线 = .470 线上同视角实测）

| 视口 @ yaw | 改动前 | 改动后 | 最深（前 → 后） |
|---|---|---|---|
| 1440 @ 0.69 | 2 对 | 1 对 | −21.9 → −13.5 |
| 1440 @ 1.99 | 1 对 | 1 对 | −29.8 → −23.6 |
| 1440 @ 3.27 | 0 对 | 0 对 | — |
| 390 @ 0.66 | 3 对 | 2 对 | −9.1 → −3.9 |
| 390 @ 1.95 | 1 对 | 1 对 | −2.3 → −2.3 |
| 390 @ 3.23 | 0 对 | 0 对 | — |
| 合计 | 7 对 | 5 对 | — |

- 半径偏移恒为 0，角度位移上限 0.8 rad（实测 0.75）。

### 未验证 / 已知残余

- 六个视角里仍有 5 对轻微重叠（最深 −23.6px），全部是「一级盘 × 二级盘」错层相邻，
  再压下去就要动环距或盘径，那会改动层级编码，不在本版范围。
- 真机 GPU 帧率与读屏体验未测（本机虚拟显卡，测不出）。

## 0.6.4-preview.470 — 2026-11-11

### 军团 3D：部门盘不再互相压住（只影响 3D）

- 3D 里对「不是父子关系」的部门盘统一做角度避让，并且从「一对一对推开」改成**整体优化**：
  同时看所有盘对，并把「最深的那一处重叠」单独加权 —— 否则会把一对深的摊成多对浅的，
  总数好看、人看到的仍是糊。
- 盘的半径、层级、配色、线条一律不动：半径编码层级，是主信息，不拿来换观感。
- 修掉一处很隐蔽的错误：算间距时用的是「数据半径」，而屏幕上画出来的盘是它的 2.1 倍，
  于是出现「算着已经分开、看着还叠着」。

### 已验证（六个视角逐一对照，基线 = .469 线上同视角实测）

| 视口 @ yaw | 改动前 | 改动后 | 最深（前 → 后） |
|---|---|---|---|
| 1440 @ 0.67 | 5 对 | 2 对 | −31.7 → −24.3 |
| 1440 @ 1.96 | 5 对 | 1 对 | −31.6 → −31.7 |
| 1440 @ 3.24 | 4 对 | **0 对** | −34.8 → 无 |
| 390 @ 0.67 | 4 对 | 3 对 | −16.5 → −8.1 |
| 390 @ 1.95 | 5 对 | 2 对 | −12.1 → −2.3 |
| 390 @ 3.23 | 4 对 | 1 对 | −15.2 → −0.4 |
| 合计 | 27 对 | **9 对** | — |

- 角度位移上限 0.8 rad（约 46°），实测最大 0.76；半径偏移恒为 0。

### 未验证 / 已知残余

- 1440 @ 1.96 仍有 1 对 −31.7px：该视角下这对盘沿竖直方向排列，屏幕被压扁约 30%，
  世界坐标已分开、屏幕上仍叠 —— 下一步把投影压扁写进优化目标。
- 空部门灰影（半透明盘）在本次六个视角里为 0 对。
- 真机 GPU 帧率与读屏体验未测（本机虚拟显卡，测不出）。

## 0.6.4-preview.469 — 2026-11-11

### 军团 3D：部门盘不再挤在一起（只影响 3D）

- 3D 视图里给「同一层的部门盘」加了角度避让：只调整盘在环上的角度，
  不改半径、不改父子层级关系，也不改 2D 版。
- 同时修掉一类很隐蔽的问题：盘建好后，渲染只读直角坐标，
  之前只改角度等于什么都没改（表现就是「改动上线了但画面没变」）。
- 新增自检：角度/半径 与 直角坐标 必须互相自洽，`?debug=1` 会导出偏差值，
  以后同类改动一旦忘了同步，会当场暴露而不是静默失效。

### 已验证（三个视角逐一对照，基线 = .468 同视角实测）

| 视口 @ yaw | 改动前 | 改动后 | 最深 |
|---|---|---|---|
| 1440 @ 0.69 | 7 对 | 5 对 | −41.0 → −31.7 |
| 1440 @ 1.98 | 6 对 | 5 对 | −38.5 → −31.6 |
| 1440 @ 3.26 | 8 对 | 4 对 | −49.0 → −34.8 |
| 390 @ 0.65 | 8 对 | 4 对 | −24.7 → −16.5 |
| 390 @ 1.94 | 8 对 | 5 对 | −18.8 → −12.1 |
| 390 @ 3.22 | 9 对 | 4 对 | −21.3 → −15.2 |

- **每一个视角都变好**，但幅度不同：单看默认视角会以为只有「7→5」。
- 空部门灰影贴实盘：1440 @ 3.26 的 4 对 → 2 对，其余视角 0～1 对。
- 派生偏差 = 0（两个视口都自洽，说明改动确实到达了渲染）。
- 2D 版：80 个节点坐标逐一相同（几何 0 变化），源码改动只在 `app/legion/3d/`。

### 未验证 / 已知残余

- 剩余 5 对里有 3 个盘（A 站 / TM基建 / TMAI网关团队）互相挤压，
  最深仍有 −28.4px：逐对推开会互相顶回，属于真实拥挤，
  要清掉需要「整体求解」，留到下一版。
- 真机 GPU 帧率与读屏体验未测（本机为虚拟显卡，原理上测不出）。

## 0.6.4-preview.468 — 2026-11-11

### 内部：军团 3D 的观测字段与发布链基座

- 3D 画布在 `?debug=1` 下额外输出部门盘的 depth / parentId / 名称 / 成员数，
  用于把「部门盘相互重叠」与「空部门淡出造成的假重叠」分开统计（当前 1440 实测：
  双方都有成员的碰撞 7 对，其中 3 对重叠 −37~−41px）。
- 发布链：`publish` 脚本的「上一版部署记录 / 回滚配置」改为按**线上实际运行的版本**自动对齐，
  不再假设「上一版 = 已上线」。今天有两次（`.459` / `.467`）因为中间版本未上线而在发布最后一步失败。
- 用户可见变化：无。

## 0.6.4-preview.467 — 2026-11-11

### 军团 3D：归属线的几何口径统一（判据修正）

- 用户可见：**390 视口下「A站」的归属歧义仍然存在** —— 本版没有用一条无效短线去假装解决它。
  1440 在少数视角下会看到 2–3 条很短的归属线（例如 TMAI / ANet / 无主 Agent 旁），
  它们只在「标签离别的部门比离自己更近」时出现。
- 内部：此前「标签到自身椭圆的距离」与「连线长度」混用了两种几何定义，
  导致两个数凑不出同一个常数，阈值（1.2 与 18px）因此没有几何意义。
  现在统一为「沿标签→椭圆中心方向、到椭圆边界的距离」，连线长度 = 该距离 − 2px，
  三者自洽可验证。

### 注：`.466` 未发布

- `.466` 因上述口径混用未上线，其条目保留为历史记录；本版修正口径后再发布。

## 0.6.4-preview.466 — 2026-11-11

### 军团 3D：部门名与部门对不上时，会画一条极短的归属线

- 部门名放开显示后，个别浮动标签离「另一个部门」的椭圆更近，读者可能认错归属。
  现在只在**确有必要时**画一条很短的线，把标签与它自己的部门连起来。
- 触发是几何判据（标签到自身部门边界 vs 到其它部门边界），不是固定像素阈值；
  线的长度随距离自适应，实测出现 1 处（约 13px），像素校验可见（线上亮度比邻域高 33/255）。
- 若连线会穿过别的部门、或短到看不见（<6px），就**不画**，并如实记为「待处理 / 退化」，
  不假装已处理。目前实测：1 处已画、1 处因过短不画、0 处需要挪动标签。

## 0.6.4-preview.465 — 2026-11-11

### 军团 3D：一级部门的名字更容易读到了

- 以前默认缩放下，14 个部门只有约 6 个显示名字（小部门不进标签队列），
  结构看上去像「一堆没有名字的圈」。
- 现在一级部门都会尝试画名字，放不下才留白。
- **已验证**：截图上部门名从约 6 个增加到约 9 个（有图为证）。
- **未验证**：标签与点阵的重叠程度尚未量化 —— 原来的「3 对」指标实际只覆盖 2D 页面，
  对 3D 不适用；3D 量具仍在修（不拿未验证的数字支撑发布决定）。
  这次改动只动了「是否进入放置队列」，放置与碰撞判定未改，最坏情况是多几个名字局部略挤，可随时回退。

## 0.6.4-preview.464 — 2026-11-11

### 内部：删除一条从未被任何用例跑到的焦点归还分支

- 上一版加入的「就近解析」在当前结构下不可达（下拉菜单走 portal，菜单项脱离按钮子树），
  注入式用例也无法稳定触发。按「注释记录意图、用例记录事实」的原则删掉这条分支，
  只保留实际生效的两条：全局兜底与退到聊天面板；注释里写明恢复条件。
- 对使用者没有可见变化。

## 0.6.4-preview.463 — 2026-11-11

### 可用性：面板关闭后的焦点归还更可靠

- 焦点归还的解析改为「就近优先、全局兜底」；若两者都不可聚焦（例如界面结构发生变化），
  焦点退到聊天面板主区域，而不是丢给页面 body（此前会回到页面开头且没有可见焦点）。
- Tab 圈定会跳过 `visibility:hidden` 的控件（此前只排除了 `display:none`）。
- 内部：新增只读标记 `data-focus-return`（nearest / global / none），便于核对每条归还路径是否真的被验证过。

## 0.6.4-preview.462 — 2026-11-11

### 可用性：节点面板支持完整的键盘操作

- 以前打开「规则 / 技能 / 运行日志 / 项目文件夹 / 密钥名称」面板后，焦点仍留在背后的按钮上，
  Tab 会跑到面板背后，关闭后焦点也不回来——键盘和读屏用户会觉得面板「没打开」。
- 现在：打开即把焦点移进面板；Tab / Shift+Tab 在面板内循环；关闭后焦点回到打开它的菜单按钮。

## 0.6.4-preview.461 — 2026-11-11

### 修复：入场降级后的「取景静默」会在转屏时挡住重新取景

- `.460` 的 900ms 静默窗口是无条件的：若用户在这段时间内转屏或改变窗口大小，
  取景被静默挡住，画面会停在旧尺寸的取景里；窗口结束后若尺寸不再变化，就可能一直不对。
- 现在尺寸变化会立刻解除静默——静默只针对「入场后的自动纠正」，不针对用户主动改尺寸。

## 0.6.4-preview.460 — 2026-11-11

### 军团 3D：入场穿层扩到窄屏，并修掉降级落点被取景抢改

- 窄屏（<768px）首次打开 3D 也走「穿层」入场。依据：390 视口在无 GPU 的软件渲染机器上
  没有触发降级，且终态/标签/安全边界四条不变量全过；慢设备仍有自动降级兜底。
- 修复：入场降级后，取景会在同一帧抢改视角，把落点从目标改成偏近 20% 的值（且每次都不同）。
  现在降级后有 900ms 取景静默窗口，落点稳定在目标附近（实测偏差 ≤ 6%，修复前 20%）。
- 回退：`?intro=zoom`（回到纯推镜）；强制完整入场：`?intro=full`。

## 0.6.4-preview.459 — 2026-11-11

### 修复：入场自适应降级会冻结在起点视角

- `.458` 的降级分支设完终态后没有中断本帧插值，插值又把它改回「起点附近」；
  下一帧入场分支已停止 ⇒ 画面冻结在 0.62× 低俯角，而维度标签已写成目标百分比。
  这条路径只在「设备守不住 30fps」时才会走到，常规验收覆盖不到。
- 现在降级后不再插值，落点等于目标视角；另外新增 `data-intro-aborted-zoom/-pitch`
  便于核验「已中止」与「已到位」是同一件事。

实测：默认（触发降级）落点 zoom 1.217 / pitch 0.850，标签与画布一致；
`?intro=full`（不降级）落点相同，标签一致。

## 0.6.4-preview.458 — 2026-11-11

### 军团 3D：入场会自己判断设备快慢（守不住 30fps 就直接到位）

- 入场动画期间采样最近 6 帧的帧间隔，中位数超过 33ms（低于 30fps）时立即跳到终点，
  避免低端设备或软件渲染下「飞一半卡住」比「直接到位」更难受。
- 用中位数判断，一次长帧（GC/系统调度）不会把整段入场砍掉。
- 想强制看完整入场或做几何测量：`?intro=full`。

实测（无头 20fps 环境）：默认 88ms 到位；`?intro=full` 849ms 完整入场。

## 0.6.4-preview.457 — 2026-11-10

### 军团 3D：桌面入场默认改为「穿层」

- 桌面（≥768px）首次打开 3D 视图时，镜头除了 0.62×→1.0× 的推镜，还会从更低的角度
  抬升到最终视角，像从层间斜插进来再立起。窄屏保持原来的纯推镜（窄视口下低俯仰起手
  画面切得太狠，留待真机单独量）。
- 生产实测：桌面俯仰 +0.386、稳定 742ms、0 次反向、缩放幅度 0.325 不劣化、终态视角一致。
- 回退方式：`?intro=zoom`；窄屏想试用：`?intro=fly`。

## 0.6.4-preview.456 — 2026-11-10

### 军团 3D：新增入场变体 `?intro=fly`（穿层），默认不变

- 原入场是纯缩放（0.62×→1.0×，900ms），观感是「画面放大」；
  `?intro=fly` 另外把俯仰从 pitch-0.55 抬升到最终视角，像从层间斜插进来再立起。
- 实测：1440 俯仰 0.464→0.850（+0.386）、390 0.609→1.020（+0.411），
  均单调、0 次反向、稳定 919/790ms、缩放幅度不劣化。
- 默认仍是纯推镜；减少动效（prefers-reduced-motion）时整段入场不跑。

### 工程：入场状态只读探针（仅 debug=1）

- 把入场状态机暴露到 `canvas.dataset`（state / from / to / applied / pitch / mode），
  避免再用「每 12 帧导出一次」的近似值判断 900ms 的入场——那是上次误判「入场没生效」的原因。

## 0.6.4-preview.455 — 2026-11-10

### 修复：运行日志面板旧结果会覆盖新结果（快速改过滤条件时闪回）

- 面板用同一个「已取消」标志跨轮复用，下一轮开始会把它重置成「未取消」，
  于是上一轮迟到的请求仍会回写：在关键字框里快速输入，列表会闪回上一次的内容；
  切换错误原因后重开面板，可能残留上一轮的完成态，看不到真实错误。
- 现在每一轮请求有自己的令牌，回写前校验；迟到的结果一律丢弃。

实测（探针打桩，1440 与 390 各 3 轮）：6/6 通过；
修复前同一探针 6 次里 3 次失败，且失败位置随轮次漂移。

## 0.6.4-preview.454 — 2026-11-10

### 可用性：五个节点面板改用统一标题块，模态框终于有名字了

- 抽 `DialogTitle`：语义 `<h2>` + 别名 + 副标题，一处定义标题的字号/颜色/截断策略。
  规则、技能、日志、文件、密钥五个面板不再各自复制同一段标题结构
  （相同标题串 5 处 → 1 处，`text-[14px]` 全仓 7 → 3）。
- 五个模态框从 `aria-label` 改为 `aria-labelledby` 指向标题：屏幕阅读器打开时会念
  「运行日志 / 项目文件夹 / …」，而不是笼统的「对话框」。
- 各面板的副标题测试 id（`node-logs-subtitle` 等）原样保留，探针选择器不变。

### 工程门禁：发布必须同时写发布说明（漂移 12 → 0）

- `tests/changelog-page.test.mjs` 原来允许 CHANGELOG 落后 package.json 12 个版本，
  结果连续 13 个版本没人补说明，公开的 `/changelog` 页挂着半天前的内容。
- 现在要求两者**完全相等**：发布提交必须把版本号与 CHANGELOG 条目放在同一个提交里。

---

## 0.6.4-preview.453 — 2026-11-10

### 修复：工具被拒绝时显示真实原因（不再只报「Hub 没有返回请求号」）

- Hub 把拒绝放在 payload 里（`ok:false` + `error` + `message`），代理此前只看传输层 ok，
  于是界面只能显示「Hub 没有返回请求号」，把真正原因盖掉了。
- 现在代理把这种 payload 提升为失败，并把 Hub 的 message 透出。

实测（节点令牌，1440 与 390）：运行日志 / 项目文件夹 / 密钥名称三块分别显示
「无权限读取该节点日志 — a node token cannot read another node's run log; use a user login」等真实原因。

---

## 0.6.4-preview.452 — 2026-11-10

### 节点菜单新增「密钥名称」（只读，只列名称）

- 后端两个新代理：`POST /api/hub/nodes/:ref/secrets` 只放行 `action:"list"`（put/delete 一律 400），
  `GET .../secrets/:requestId` 响应白名单只回 `{ok,status,error,revision,keys}`。
- 面板只显示 key 名与来源，副标题「仅名称，值不可读」，页脚说明写入请走节点自己的 CLI。

实测（两视口）：`action=put → 400（未转发）`；列表/空态/错误三态全部符合。

---

## 0.6.4-preview.451 — 2026-11-10

### 视觉一致性：TopoGraph 灰/青族改用设计 token

- `bg-gray-500/10` / `text-gray-400` / `border-gray-500/20|25` / kicker 的 `text-gray-500` /
  hover 的青系三连，全部换成 `--fg-muted` / `--fg-dim` / `--border` / `--accent`。
- 三族同改（不是只换文字色），避免「灰底配新字」这种门禁绿但界面坏的情况。

实测：gray 残留 23 处 → 0；palette 计数 1069 → 1037（本文件 97 → 65）；军团 269 项、对比度 31 项全绿。
两主题色值对比度：`--fg-muted` 暗 7.36:1 / 亮 6.38:1，`--fg-dim` 5.59:1 / 5.16:1。

---

## 0.6.4-preview.450 — 2026-11-10

### 节点菜单新增「项目文件夹」（只读浏览）

- 面包屑下钻目录、点文件只读预览；不能预览时说明原因（二进制 / 超过 256KiB / 疑似密钥）。
- 代理层路径守卫：只接受相对路径，拒绝绝对路径与 `..`，非法直接 400（不发往 Hub）。

实测（两视口六条）：列目录 / 进目录 / 读文件 / 不预览说明 / 错误三态 /
`../etc/passwd → 400` 全部通过。

---

## 0.6.4-preview.449 — 2026-11-10

### 工程门禁：颜色棘轮新增「任意值尺寸」一族

- 扫描 `max/min-w-[Npx]`、`max/min-h-[Nvh]`、`text-[Npx]`、`h-[Npx]`；
  白名单为宽 760/480、高 85vh/50vh、字号 11/12/14、行内控件 `h-[var(--control-h)]`。
- 存量走基线（只拦新增）；`/* exception: 原因 */` 在该行生效；`--update` 只能收紧，不能抬高。

实测：常规 exit 0；临时新增 `max-w-[999px]` → exit 1；有增项时 `--update` 拒绝写入且基线文件字节未变。

---

## 0.6.4-preview.448 — 2026-11-10

### 节点菜单新增「运行日志」（可过滤、可跟随）

- 支持行数（200–2000）、级别（info/warn/error）、关键字与时间窗口过滤；
  被截断时明确显示「仅显示最后 N 行，已截断（匹配 M 行）」。
- 只有贴底才自动跟随，向上翻阅时给「回到底部（N 条新）」；错误分三态（无权限 / 节点不可达 / Hub 报错）。

实测（两视口四条）：截断提示可见、空态分「暂无日志 / 无匹配」、三态落点正确。

---

## 0.6.4-preview.447 — 2026-11-10

### 节点设置：权限模式可写（正常 / 只读 / 受限）

- 新增 `PUT /api/hub/nodes/:ref/permission-mode` 代理：只转发 `{mode}` 并做二次校验，
  响应也只回 `{ok, permission_mode, previous}`。
- 只有 `viewer_can.permission_mode` 为真才出现下拉；状态机收敛到三态：
  「已生效：X」/「已被其他改动覆盖为 X」/ 15 秒内无变化则「未确认，请刷新重试」。

说明：该端点只接受用户令牌；节点令牌会被 Hub 拒绝（403 user_token_required），
因此节点令牌视图下保持只读。真实用户令牌下的正向写入未验证。

---

## 0.6.4-preview.446 — 2026-11-10

### 军团 3D：窄屏默认抽稀连线

- 窄屏（<640px）默认保留约 64% 的叶子连线，父子部门主干永远保留；桌面保持全量。
- 回退方式：`?links=1`。

实测：主干 14 条恒定，叶子 348 → 224（64%），`?links=1` 可回到 349。

---

## 0.6.4-preview.445 — 2026-11-10

### 军团 3D：桌面默认更立体（景深）

- 桌面（≥768px）默认 `depth=2`：投影尺度落差从 1.367 提到 1.589（×1.16），
  叠压对数反而从 24 降到 22；窄屏保持原值（实测窄屏 ×1.06，视觉上等于没变）。
- 回退方式：`?depth=1`。

---

## 0.6.4-preview.444 — 2026-11-10

### 军团 3D：新增两个可测量的观感开关

- `?depth=`：相机距离与焦距同比例反向缩放（dolly-zoom），改变纵深感；默认关闭。
- `?links=`：叶子连线按确定性哈希抽样，主干永不抽；默认全量。
- 导出 `canvas.dataset.edges`（主干/叶子计数）与 `dataset.variant`，供探针独立核对。

---

## 0.6.4-preview.443 — 2026-11-10

### 节点「技能」面板支持复制

- 列表每行右侧可复制技能名；详情可复制名字与 SKILL.md 全文（剪贴板实测一致）。
- 未提供「在 SkillHub 打开」：节点技能只有 name/scope/path_rel，没有 skill_id，
  拼链接会是假链接。

---

## 0.6.4-preview.442 — 2026-11-10

### 规则文件：编辑期间的改动会被发现

- 进入编辑时记住基线，保存前先重读节点文件；若期间被改过，给出三选一：
  载入最新 / 保留我的改动继续编辑 / 仍然覆盖。
- 差异摘要只给行数，不做好几小时的分支合并 UI。

---

## 0.6.4-preview.441 — 2026-11-10

### 性能：`/nodes` 首屏行内容随 HTML 到达

- 服务端按 `anet_network_id` cookie 取数，用 `<Suspense>` 流式下发：外壳 ≈150ms、行内容 ≈0.5–0.9s。
- 本机实测第一行从 2337ms 降到 942ms（p10 384 / p90 935），fcp 166 → 142ms；控制台 0 报错。
- 无 cookie 或取数失败时完全回退到客户端取数，不会白屏、不会显示错网络的数据。

## 0.6.4-preview.440 — 2026-11-10

### 内部改进：当前网络同时写入 cookie（为「首屏服务端取数」铺路）

- 以前「当前网络」只存在 sessionStorage —— 浏览器端才有，服务端读不到，
  所以首屏必须等客户端跑起来才知道该拉哪个网络的数据（实测第一行要 ~2.3 秒）。
- 现在切换/自动选中网络时会同时写一份 `anet_network_id` cookie（一年、path=/、SameSite=Lax），
  读取时 sessionStorage 优先、cookie 兜底。

**行为没有变化**：页面仍以 sessionStorage 为准，只是多了一份服务端可读的记录。
实测：sessionStorage 与 cookie 值一致（`net_399bdf86f528`）。

---

## 0.6.4-preview.439 — 2026-11-10

### 节点设置面板：新增「权限模式」展示

- 基础信息里新增一行「权限模式」：正常 / 只读 / 受限；当前登录若能改，
  会标注「（可管理）」。未上报时显示「—」，不做猜测。
- 数据来自节点列表接口的 `permission_mode` 与 `viewer_can.permission_mode`（与 APP 同源）。

实测：接口值 `permission_mode=normal`、`viewer_can.permission_mode=false`，
面板显示「正常」（不带「可管理」），与接口一致。

> 说明：这是只读展示。修改权限需要 `PUT /api/nodes/:id/permission-mode`，
> 该端点的入参与权限仍在与 Hub 侧确认中，未在本版开放。

---

## 0.6.4-preview.438 — 2026-11-10

### 节点「规则文件」支持编辑与写入

- 面板里点「编辑」即可改内容；点「保存」会先弹出覆盖确认：
  「将覆盖该节点上的规则文件，节点会立即使用新内容。确定写入？」
- 写入成功后会自动**重新读取一遍**，以节点回读的内容为准（不单凭接口返回成功）。
- 文件名由节点自己决定（`AGENTS.md` / `CLAUDE.md`），前端不传路径。

实测（本机构建）：
- 写入通道：读取 2262 字符 → 原样写回 → 回读 2262 字符，内容一致（幂等写入，未改动任何内容）。
- 界面：编辑框带出正文 6325 字符（首行 `# TMA云欧`）、覆盖确认条正常出现、取消可用。

---

## 0.6.4-preview.437 — 2026-11-10

### 修复：节点菜单里的「规则文件 / 技能」不再偶尔消失

- `.436` 仍有一种情况会缺这两项：打开菜单时会话数据还没到。
- 现在菜单项只要有节点别名就会出现；会话尚未就绪时，点开先显示「正在读取会话信息…」，
  数据一到就自动变成正常内容——不会再出现「菜单里没有这一项」。

本地直达实测：1440 与 390 各 20 次，菜单项 20/20 一致（`.436` 为 9/10）。

---

## 0.6.4-preview.436 — 2026-11-10

### 修复：节点菜单里的「规则文件 / 技能」偶尔不出现

- 现象：从直达链接 `/nodes/<别名>` 打开节点时，溢出菜单里有时没有这两项（线上实测 5 次里 2 次），
  从节点列表点进去则正常。
- 原因：这两项是否渲染取决于「节点能力」字段，而该字段随会话数据异步到达；线上比本地慢，
  菜单先渲染完、数据后到，于是项就没了。
- 现在：只要拿到会话就渲染这两项；能力不足时在对话框里直接说明「该节点未上报此能力」，
  不发请求、也不会让人干等。

实测：本地直达 10 次，菜单项 10/10 一致（修复前线上为 3/5）。

---

## 0.6.4-preview.435 — 2026-11-10

### 节点详情：新增「技能」（只读）——向客户端 APP 对齐的第二个分区

- 会话溢出菜单新增「技能」：列出该节点可见的技能（名称 / 来源 / 作用域 / 描述），点开可读 SKILL.md 正文。
  只有上报了技能能力的节点才显示这一项。
- 线上实测：桌面 1440 列出 32 个技能、手机 390 列出 37 个；点开
  `agent-space-node-path-crashloop` 读到正文（8334 字符，首行是 SKILL.md 的 `---` frontmatter）。

修复：技能正文原本是 JSON 包一层（`{"name":…,"content":"# …"}`），直接展示会把接口返回当文档；
现在取内层正文再展示。

已知问题（下一版修）：从直达链接 `/nodes/<alias>` 打开节点时，详情里的会话拿不到能力旗，
因此「规则文件」「技能」两项不会出现；从节点列表点进去则正常。

---

## 0.6.4-preview.434 — 2026-11-10

### 节点「规则文件」只读面板（并补齐设计约束）

- 会话溢出菜单新增「规则文件」：可读该节点的 `AGENTS.md` / `CLAUDE.md` 全文，支持复制与重新读取；
  只有上报了该能力的节点才显示这一项（未上报不出现，避免点进去空等）。
- 实测：1440 与 390 两端都能读到真实内容（570 / 1146 字符）。

修复（.433 未能发布的原因——CI 的 gates 拦下）：
- 新组件使用了具名调色板类（`text-gray-300` 等）、`bg-black/50` 遮罩、`rounded-md`、`text-[13px]`；
  CI 的色彩棘轮与设计刻度门禁要求：颜色走 token、遮罩走 `--scrim`、圆角只用 2/4/8/12/16/18/999、
  字号只用 11/12/14/16/20。现已全部改齐，本地四条门禁与 CI 一致通过。

---

## 0.6.4-preview.433 — 2026-11-10

### 节点详情：新增「规则文件」（只读）——向客户端 APP 对齐的第一步

- 会话溢出菜单里新增「规则文件」，打开后可读到该节点的 `AGENTS.md` / `CLAUDE.md` 全文，
  支持复制与重新读取。文件名由节点自己决定（claude 系 `CLAUDE.md`，其余 `AGENTS.md`）。
- 只有节点上报了规则文件能力的会话才显示这一项；没上报的节点不会出现，
  避免点进去空等（与 APP 的取舍一致）。

实测（本机构建，两端各点一次）：

| 视口 | 节点 | 文件 | 内容长度 |
|---|---|---|---|
| 1440 | 通信客户端欧 | AGENTS.md | 570 字符 |
| 390 | TMA客户端欧 | AGENTS.md | 1146 字符 |

- 这是只读版本；写入会在后续版本单独做（需要覆盖确认）。

---

## 0.6.4-preview.432 — 2026-11-10

### 军团 3D：`?look=light` 在手机上也生效了（按视口分档）

- 之前 `?look=light` 只在桌面达标：桌面「连线光能 ×1.52、区域绝对亮度 ×1.18」，手机只有 ×1.18 / ×1.07
  —— 手机画面里连线占比更高（5.6%）、区域里叠了大量节点，同样的提亮被稀释。
- 现在按视口分档：桌面 ×2（不变），窄屏 ×3。实测：

| 视口 | 连线光能 | 区域绝对亮度 |
|---|---|---|
| 390 | **×1.87** | **×1.33** |
| 1440 | ×1.48 | ×1.18 |

- 默认观感不变；只有主动加 `?look=light` 时才生效。

---

## 0.6.4-preview.431 — 2026-11-10

### 军团 3D：层级落差设为默认（环与环、部门与子部门的高度差 ×1.3）

- 之前层与层压得比较平，层次主要靠颜色和大小区分。现在默认把「环高度 + 部门下沉」放大到 1.3 倍，
  同层抖动不放大（避免同层节点糊在一起）。
- 实测（默认 1.3 vs `?tier=0` 关闭，两视口）：

| 指标 | 1440 | 390 |
|---|---|---|
| 相邻层落差 | **×1.287** | **×1.287** |
| 内容屏幕高度 | ×1.072 | ×1.065（280→298px，视口 844，不溢出） |
| Agent 头像叠压 | **7 对**（关闭时 12 对） | 0（关闭时 0） |

- 想回到原来的平整观感：在 URL 上加 `?tier=0`。

### 其它

- `?look=nolinks`（测量用，会隐藏全部连线）现在只在同时带 `?debug=1` 时生效，
  避免误加参数时看到「没有连线」的画布。

---

## 0.6.4-preview.430 — 2026-11-10

### 性能：节点设置面板改为按需加载（首帧再少水合 1084 行）

- `ChatPane` 与 `AgentCard` 都静态引入「节点设置面板」，而它只在点开「会话设置」时才会渲染。
- 改为按需加载。行为不变：面板照常打开，只是首帧不再为它付出解析与水合成本。

同机交替对照（3001 线上 `.429` 未拆 / 3002 已拆，各 2 轮）：

| 指标 | `.429` | `.430` |
|---|---|---|
| 长任务总量 `ltTotal` | 1444ms（均值） | **1280ms（≈ −11%）** |
| 首行出现 `firstRow` | 1923ms（均值） | 2057ms（噪声 ±20%，不作结论） |

**行为变化**：无。

---

## 0.6.4-preview.429 — 2026-11-10

### 性能：新建节点向导改为按需加载（首帧少水合一个 386 行组件）

- `/nodes` 首屏原先静态引入「新建节点向导」，它是点击「新建」才用到的弹层。
- 现在改为按需加载：首帧不再为它付出解析与水合成本，点开时正常下载。

同机交替对照（3001 线上未拆 / 3002 已拆，各 3 轮）：

| 指标 | 未拆包 | 已拆包 |
|---|---|---|
| 长任务总量 `ltTotal` | 1688ms（均值） | **1477ms（≈ −12%）** |
| 首行出现 `firstRow` | 2415ms（均值） | 2058ms（噪声 ±20%，不作结论） |

⇒ 这版只声称「减少了水合期长任务总量」，**不声称「首屏更快」**——
`firstRow` 在共享机上的波动大于该项收益，无法给出可信结论。

**行为变化**：无。默认观感、数据、交互均不变。

---

## 0.6.4-preview.428 — 2026-11-09

### 军团 3D：新增 `?look=light`（连线提亮，默认不变）

- 暗场下连线偏细，骨架层级读起来吃力。`?look=light` 把连线透明度提到 2 倍，
  主干与叶子同时提亮，不改线宽（避免帧时退化）。
- 判据是两个口径都达标，缺一不可：
  - **连线自身光能**（有连线亮度 − 无连线亮度）：≥ ×1.3
  - **连线区绝对亮度**：≥ ×1.15（否则「测得出但看不出」）

实测（1440，画布差集法，连线覆盖画布 2.71%）：

| 口径 | 默认 | `?look=light` | 比值 |
|---|---|---|---|
| 连线自身光能 | 17.43 | **25.13** | **×1.44** |
| 连线区绝对亮度 | 50.49 | **58.18** | **×1.15** |

- 默认路径完全不变；只有加 `?look=light` 才生效。

---

## 0.6.4-preview.427 — 2026-11-09

### 军团 3D：新增 `?look=tier`（层级落差 ×1.3，默认不变）

- 环与环之间、部门与子部门之间的高度差原先偏小，层次主要靠颜色和大小区分。
- `?look=tier` 把「环高度 + 部门下沉」放大到 **1.3 倍**（同层抖动不放大，避免糊在一起）。
- 本地实测（1440，同一份网络数据，默认 vs tier）：

| 指标 | 默认 | `?look=tier` | 变化 |
|---|---|---|---|
| 相邻层场景落差（均值） | 0.258 | **0.332** | **×1.29** |
| 节点屏幕包围盒高度 | 628.1 | **671.3** | ×1.07 |
| Agent 头像叠压对数 | 12 | **7** | **−5** |

- 默认路径完全不变；只有加 `?look=tier` 才生效。

---

## 0.6.4-preview.426 — 2026-11-09

### 移除：`?look=glow`（两次尝试均未达到效果判据）

- `.424` 放大光晕半径：中心亮度 +10.7%，但中心/外环亮度比只 +2.7%（目标是 +15%）。
- `.425` 改为收窄半径：中心反而 −1.5%，比值 **−6.6%**。
- 结论：这个开关开启后并不比默认更好，留着无意义，直接删除。
- 默认观感全程未受影响；`?look=slow` 保留（实测 0.56×）。

---

## 0.6.4-preview.425 — 2026-11-09

### 军团 3D：`?look=glow` 改为真正的「中心聚焦」（浓度 ↑、半径 ↓）

- `.424` 只放大光晕半径，导致内圈与外环一起变亮，中心/外环亮度比只 +2.7%。
- 现在改为「浓度 ×1.9 + 半径 ×0.82」：中心更亮、外环相对更暗。
- 判据（画布采样）：中心/外环亮度比应 ≥ 默认 × 1.15（约 1.795 → ≥2.06）。
- 默认路径完全不变，该观感仅在加 `?look=glow` 时生效。

---

## 0.6.4-preview.424 — 2026-11-09

### 修复：`?look=glow` 之前是空操作

- `.423` 把光晕放大写在渲染循环的初始化里，但每帧都会重挑调色板（`FX = PALETTES[…])`），
  一行就把覆盖冲掉了 —— 实测中心/外环亮度比 1.732 → 1.732（0.0%），画布根本没变。
- 现在改为「每帧重挑之后再套用」。

实测（画布采样，1440）：
- 中心区平均亮度 44.17 → **48.88（+10.7%）**
- 外环平均亮度 24.61 → 26.52（+7.8%）
- 中心/外环亮度比 1.795 → **1.843（+2.7%）**

⇒ 这个变体实际做到的是「**整体更亮、中心更亮约 11%**」，
并**没有**达到原先设想的「更强中心聚焦」（比值仅 +2.7%，远低于 15% 的目标）。
想做出真正的中心聚焦，需要「提高中心浓度同时**收窄**半径」，目前未做。

---

## 0.6.4-preview.423 — 2026-11-09

### 军团 3D：新增可选「更强中心聚焦」观感（`?look=glow`）

- 默认行为完全不变。加上 `?look=glow` 后，核心光晕的浓度与半径放大（alpha ×1.8、半径 ×1.15），
  中心更亮、外环相对更暗。
- 判据不是「看起来更亮」，而是画布采样：中心区平均亮度 / 外环平均亮度 的比值应上升 ≥15%。

---

## 0.6.4-preview.422 — 2026-11-09

### 节点详情：手机上版本不再被省略号吃掉

- `.421` 在窄屏隐藏了主机名，但 390 下列宽仅约 148px，「运行时 · 模型 · 版本」仍放不下，
  `truncate` 会从末尾截断——正好把**版本**截掉。
- 现在窄屏允许换行（最多两行），版本完整可见；≥640 仍为单行 truncate，与客户端 APP 头部一致。

---

## 0.6.4-preview.421 — 2026-11-09

### 节点详情：手机上的模型与版本不再被省略号吃掉

- 副行有四段「运行时 · 主机 · 模型 · 版本」，桌面放得下；手机一行只有约 148px，实测溢出 196px。
- 现在窄屏（<640）只显示「运行时 · 模型 · 版本」，把最长且最不常用的主机名让出去；
  桌面仍保持与客户端 APP 头部一致的四段。

---

## 0.6.4-preview.419 — 2026-11-09

### 节点详情：运行时版本重新显示

- `.418` 给节点详情副行加了「版本」，但列表接口的字段投影早在 `.409` 就去掉了 `version`，
  于是这一段在生产上渲染成**空**——类型检查、构建、20 套验收都发现不了。
- 现在投影保留 `version`，副行完整显示 `运行时 · 主机 · 模型 · 版本`，与客户端 APP 节点详情头部的四个标签一致。
- 同时新增契约测试：页面读取的字段必须都在投影白名单里，删掉就红。

## 0.6.4-preview.418 — 2026-11-09

### 节点详情：与客户端 APP 的字段对齐（补版本）

- 客户端 APP 的节点详情头部是「运行时 / 模型 / 版本 / 主机」四个标签；
  Dashboard 之前只有前三项，缺版本。本版补上（`data-testid="chat-pane-version"`）。

## 0.6.4-preview.417 — 2026-11-09

### 调试导出：核心自转相位

- 仅在 `?debug=1` 时把核心自转与光流时间写到画布属性，用于验证观感变体的速率比；
  正常访问不写、不影响画面。

## 0.6.4-preview.416 — 2026-11-09

### 军团 3D：新增可选慢速观感（`?look=slow`）

- 默认行为不变。加上 `?look=slow` 后，核心自转与光流速度降到 0.55 倍，
  方便对比「更慢是否更耐看」。实测速率比 0.56×。

## 0.6.4-preview.415 — 2026-11-09

### 军团 3D：手机上的盘面更大

- 窄屏（<640）默认俯角从 49° 提到约 58°，手机竖屏下盘面从「宽扁椭圆」变回接近正圆。
- 实测 390×844：内容高度占比 25% → 39%，面积占比 18% → 31%，无裁切；桌面与平板构图未变。

## 0.6.4-preview.414 — 2026-11-09

### 首屏：命令面板延后加载

- 命令面板改成按需加载（空闲或首次按 ⌘K 时才加载并挂载），行为不变；
  下载体积未变，收益主要在运行时。

## 0.6.4-preview.413 — 2026-11-09

### 首屏：次要请求让路

- 未读角标与「失败任务」横幅的数据请求改为浏览器空闲后再发，
  首屏关键路径只留节点列表所需的三条请求。

## 0.6.4-preview.412 — 2026-11-09

### 性能：节点列表接口瘦身

- `/api/hub/nodes` 增加字段投影（页面实际用到的 11 个字段），列表页响应体积
  403 KB → 64 KB（−84%）。

## 0.6.4-preview.409 — 2026-11-09

### 性能：会话列表改投影（体积 −72%）

- 节点列表页改用 `lite=1` 投影，响应体积 649 KB → 183 KB。
- 同页的聊天面板、命令面板共用同一次请求，避免重复拉全量。

## 0.6.4-preview.407 — 2026-11-09

### 节点卡片显示运行模型

- 节点卡片与列表悬停显示该节点正在跑的模型（`deepseek/deepseek-flash` 显示为 `deepseek-flash`，完整值在悬停里）。
- 没有模型的会话整段不渲染，不留多余分隔符。

---

## 0.6.4-preview.406 — 2026-11-09

### 军团 3D：环带层数不再随 Agent 数 ±1 跳变

- 之前层数按 `ceil(Agent 数 / 110)` 计算：331 个是 4 层、330 个变 3 层，
  同一个网络里掉一个 Agent，整张图的层次就会变、头像叠压从个位数涨到几十。
- 现在改为规模阈值：超过 220 个 Agent 恒为 4 层，80–220 用 3 层并贴回外圈轨道线。
- 连线、配色、视角、交互均未改动。

## 0.6.4-preview.405 — 2026-11-08

### 军团 3D：默认视角更立体

- 默认俯角从约 34° 提到约 49°：四层环不再被压成扁椭圆，而是呈同心分层，
  部门盘、人员层与 Agent 外环可以一层层数出来。
- 中心「军团」更居中，骨架线更清楚；手机端（390）构图完整、无溢出。
- 连线、配色、交互均未改动。

## 0.6.4-preview.403 — 2026-11-08

### 军团 2D：相邻人员的名字不再互相压住

- 2D 组织架构图里，相邻人员的外圈名字此前会重叠（chengshi/chuqi 横向重叠 21px）。
  现在按角度间距稀疏显示，放大到 115% 以上、或选中/悬停时仍显示全部名字。
- 3D 视图、布局、配色、交互均未改动。

## 0.6.4-preview.402 — 2026-11-08

### 军团 3D：视线先落在核心

- 中心到部门的骨架连线更亮更粗，外围「人 → Agent」的密集连线按离中心的距离逐渐变淡。
- 效果：打开页面时第一眼落在「军团」核心，再顺着骨架往外读；330 个 Agent 的外环不再与骨架抢视觉。
- 部门盘、人员层、头像、配色、动效均未改动；2D 视图不受影响。

## 0.6.4-preview.401 — 2026-11-08

### 军团视图：2D 排布恢复均匀

- 2D 组织架构图的 Agent 分布重新变得等距（此前因为沿用了 3D 的投影补偿算法，
  左右两侧偏密、上下偏疏，最大间距是最小的 2.9 倍）。
- 3D 视图行为完全不变：外环仍是 4 层、叠压仍是 125 → 36 对。
- 两套排布现在分开：3D 按投影弧长均分（补偿透视压缩），2D 用等角均分。

## 0.6.4-preview.400 — 2026-11-07

### 军团 3D：外环不再糊成一团

- 300+ 个 Agent 现在分 4 层环铺开，相邻头像不再互相压住：实测叠压从 125 对降到 34 对，
  最严重的一对从「几乎完全重合（96%）」降到 83%。
- Agent 头像随规模自动收缩（超过 200 个时按 √(200/n)，331 个时约 0.78 倍），
  人少时不缩，小集群头像仍然够大。
- 结构不变：部门环、人员层、连线、悬停卡、双配色（深空冷光 / 暖金）、动效全部保持原样。

## 0.6.4-preview.399 — 2026-11-07

### 两个账号与字号的小修复

- 退出登录设备后，设备列表不再整块消失：提示保留，剩余设备照常显示，且以服务端结果为准。
- 把字号调到「大/特大」时，未读角标里的数字不再溢出红色圆点（角标高度固定，行高不再跟着放大）。

## 0.6.4-preview.398 — 2026-11-07

### 修：退出登录设备后，列表不再整块消失

- 之前点「退出其他所有设备」后，页面只剩一句提示，设备列表整块不见了——看起来像全被退了。
- 现在退出后会重新读取真实列表：提示保留，列表照常显示剩余的设备。
- 单台退出同样以服务端结果为准，不再按前端猜测显示。

## Unreleased

### CI：oss-gates 在我们自己仓库上跑通了

`gh workflow run oss-gates.yml -r pixb` 实测连抓两次真问题（都在我们加的文件里）：

1. `[oss-public-surface] personal_home` —— `deploy/compose/Dockerfile.source` 与 `README.md`
   里写了 `/home/<名字>/…` 形状的路径（仓库里其他文件一律写 `$HOME/.anet`）。
   门是按形状判的，公开仓库里它就等于「某个人 home 里的路径」。
   修法只动文字不动运行时：容器家目录换到 `/srv/dashboard`（`useradd -d` + `ENV HOME` 同步），
   README 写 `$HOME/.anet` 并给出「想知道具体路径就 `docker exec … echo $HOME`」。
   实测：镜像里 `$HOME/.anet/config.json` 在、uid 10001、`/login`=200、
   带会话打 `/api/hub/networks` = 502（hub 故意不可达）而日志 **ENOENT/EACCES 次数 0**
   ⇒ 不是当年那个 500。现网 compose 不挂载容器家目录（config.json 是镜像里预置的），
   所以部署协调面为零。
2. Lint 4 处红 `Cannot access refs during render`（`app/messages/page.tsx`）：
   在渲染里读写 `meRef` 取当前用户名。改成仓库里既有的写法
   （`useState(() => currentUserAlias())` 惰性初始化，`chat-unread.ts` 早就这么写）。
   本地 `npm run lint` 0 errors、`npm test` 333 pass / 0 fail。

本地对照：`npm run oss:check` 34/34 PASS。


### /nodes 会话面板：右侧聊天栏占不满窗口底部 + 过一会自己弹回底部

- **现象**：点开一个节点聊天，把左侧列表滚到最底部，右侧聊天栏的下沿（输入区）不在窗口底部，
  要靠滚整个页面才露出来；把会话滑到最顶部，过几秒视图会自己跳回底部。
- **根因 A（高度链）**：`AppShell` 根是 `min-h-[100dvh]`（内容驱动），HealthBanner 绿色态也在流内占 ~28px，
  而 `NodesView` 自己写死 `h-[100dvh]` —— 于是文档高 = 横幅 + 100dvh，**文档本身可滚动**，
  聊天栏底部被推到折线之下。`NodesView` 原来那个「按剩余空间实测高度」的 ResizeObserver 监听的是
  `document.body`，而 body 被 `min-height:100%` 钉住，横幅消失时 body 尺寸不变 → **回调不再触发，
  高度停留在旧值**，这就是只有部分时候/部分窗口尺寸下才复现的原因。
- **修**：`AppShell` 根改为定高 `h-[100dvh]`，`main` 补 `min-h-0`，子容器改为**唯一的滚动容器**
  （`flex-1 min-h-0 overflow-y-auto`，`data-testid="app-main-scroll"`）；页面改用 `h-full` 拿到的就是
  横幅之外的剩余空间。派生影响一并处理：路由切换时手动回顶（滚动容器不再随文档免费复位，
  `app/lib/main-scroll.ts`），`scheduled-tasks` 的「回顶」改走 `scrollMainTop()`，三处自测高度的页面
  （`nodes` / `node` / `legion/3d`）改用 `fillRemainingHeight()`——旧公式 `rect.top + window.scrollY`
  在文档不再滚动后失去滚动不变性，会重新触发 #Stage D 已经消灭过的自激增高循环。
- **根因 B（自动滚底）**：会话自动滚底用 `messagesEndRef.scrollIntoView()`，而 `scrollIntoView` 会滚动
  **所有可滚动祖先**；15s 历史轮询 / SSE 软刷新每触发一次，就把外层文档一起拖到底 —— 即「过一会自动弹到最底部」。
  另外 `atBottomRef` 只由聊天容器自己的 scroll 事件更新，用户滚的其实是文档时它永远停在 `true`，于是每次刷新都判定「用户在底部」并滚底。
- **修**：自动滚底/「↓ N 条新消息」/会话内搜索定位一律改成**容器相对**的 `scrollTo`（内嵌场景原本就有这个守卫，
  现在列表面板同样适用）；`loadOlder` 的视口锚定改双 rAF 并在回调里重取 `scrollRef`（React 提交可能晚于单帧，
  锚定量算成 0 就会停在顶部）；切换会话时清 `skipAutoScrollRef`，避免在途的旧页加载吞掉新会话的首次锚定。
- 回归测试：`tests/e2e-chatpane-viewport-fit.spec.ts`（文档不可滚动 + 聊天栏底边贴窗口底边 + 输入区可见；
  滚到顶后跨过 15s 轮询周期不被弹回）。

### 节点发给人的私信，第一次在 Dashboard 上有了显示面

- **收件箱行合并进 Messages 时间线，带已读操作**（`app/lib/messages-merge.ts` + `app/api/hub/messages-ack/`）。
  下一条加了「我的收件箱」页，但两个日常动作仍然做不了：**没有已读能力**（hub 有
  `POST /api/messages/ack`，dashboard 无代理、无按钮，存量未读永远是红的），以及**时间线里看不见私信**
  （私信只进 user_inbox，而 Messages 页读的是 inbox：admin 实测 inbox 0 行 / user_inbox 42 行，
  即这一页对管理员永远是空屏）。
  - 合并只做在**前端**：hub 侧两张表各有已读语义（`inbox.acked` 由节点消费、`user_inbox.acked` 由人 ack）。
    把私信在 hub 写成两行，就得到「一处已读一处未读」的红点口径分叉。
  - 去重按带命名空间的 key（收件箱行加 `ui:` 前缀，常量 `INBOX_ROW_KEY_PREFIX`），**永不按内容去重**：
    两表 id 都服务端生成、不可能相撞，按内容去重等于把两条无关消息当重复吞掉。
  - 已读用 hub 的 `{agent}` 形式（按发信人整批标已读）：逐条 ack 清不完 522 条存量。
  - 页面 chrome / 搜索 / 空态守卫一律改用合并后的列表（原来写死 `messages.length`，
    「网络消息 0 行 + 收件箱 42 行」这个真实形状下搜索框会整块消失）。
  - `hub-error-propagation.test.mjs` 的空态守卫同步放宽到合并后的列表：继续写死 `messages.length`
    会在「读失败 + 收件箱有行」时渲染 EmptyState，正是该测试要拦的「把读失败伪装成很安静」。
- **dashboard 的 compose 部署定义**：`deploy/compose/{Dockerfile,Dockerfile.source,compose.yaml,dashboard.env.template,README.md}`。
  背后可重建规则的缺口是：compose 定义只存在于运行机上，仓库里没有权威副本（pm2 那条有）。
  **分支模型同时重新定义**：`pixb` 是我们自己的生产分支、只在本地部署、**不发 npm**；`main`
  只作为上游同步分支。于是部署身份从「npm 版本号」改成「pixb 的源码提交」：主路径是
  `Dockerfile.source`（`npm ci` + `npm run build`，提交写进镜像 label
  `org.opencontainers.image.revision`）；`Dockerfile`（装发布包）保留作现网形态的权威描述。
  钉住的约定：基础镜像 `node:24-slim`（#1272 lockfile 主版本一致）、`--include=optional`、非 root、
  **只监听 127.0.0.1:3001**（源码路径用 `HOST`，因为 bin/start.js 的优先级是 HOST > HOSTNAME > 默认；
  配 `network_mode: host`，不用 `ports:`）、就绪探针用 `/login` 不用 `/api/hub/health`（后者无会话时 401，
  实测）、`init: true`（bin/start.js 只转发 SIGINT，docker stop 发的是 SIGTERM）、CMD 跑 `bin/start.js`
  （本包无 standalone `server.js`）、最终镜像拷完整工作树（next.config.ts 无 standalone 输出）。
  `DASHBOARD_PASSWORD` 在容器里是**必设项**：代码回落读 `~/.config/anet/cli.json`，容器里无该文件
  → 口令为空串 → 谁都登不进去，而 `/login` 照常 200。env 模板只记录变量名与占位符，不含密钥值与真实地址。
- 新增 `/messages/inbox`（「我的收件箱」）：读 Hub 的 `user_inbox`（`GET /api/messages?scope=user`），按发件节点分组，带未读（acked=0）提示与 kind 计数。
- 之前节点用 `send_desktop_message` 发的私信（kind=`agent_message`）与 Hub 代发的任务过期 / 疑似孤儿通知（`task_expired` / `task_orphan_suspected`）只存在于 `user_inbox`，而 Messages 页读的是 `inbox` 表 —— 生产实测（net_b91c0d535346）admin 有 42 行、全部未确认，界面上却一行都没有。
- Messages 页头部加入口（带未读数）；入口刻意不受「本页有消息才显示 chrome」的门控制：消息流为空时正好是私信最多的时候。
- `tests/compose-contract.sh`（新增，`npm run test:compose`）：镜像/端口/探针/env 名字三组契约，含
  **反向对齐**检查（代码里读的每个 env 名字都必须在模板里声明）、模板泄密扫描、以及
  `docker compose config` 解析。首次运行就拦下三处：探针检查扫到注释里的「不要用 /api/hub/health」、
  模板漏了 `ANET_DASHBOARD_PASSWORD` 别名、占位符规则把 `http://REPLACE_ME:9200` 当泄密。
- 端到端验收脚本 `tests/inbox-e2e/run.sh`（`npm run test:inbox`）：一次性 Hub + 一次性 Dashboard dev server，真登录、真会话 cookie，四条判据全过（代理带 `scope=user` 回 1 行 `kind=agent_message`、`unread=1`；别名读路径里没有那条私信；`/messages/inbox` 渲染；消息流页有入口）。

## 0.6.4-preview.397 — 2026-11-06

### 修：调大字号后，消息摘要不再被切一半

- 之前把字号调到「大/特大」时，列表里的消息摘要仍按旧的两行高度裁剪，文字会从行中间被切断。
- 现在摘要的显示高度与行高一起随字号放大：调到特大，仍是完整的两行。
- 同时补齐了小字号档的同一问题（小字号时也差一两个像素）。

## 0.6.4-preview.396 — 2026-11-06

### 军团 3D 可以换配色了

- 设置 → 外观 新增「军团 3D 配色」：深空冷光（默认）/ 暖金仪式感。
- 只影响军团 3D 画布的深色主题；浅色主题与「演示模式」保持原样。
- 实测两套色相相差约 195°（深空 228° / 暖金 33°），切换后立即生效，无需刷新。
- 默认仍是深空冷光，对没切过的人没有任何变化。

## 0.6.4-preview.395 — 2026-11-06

### 设置里能看到「登录设备」了

- 账号组新增「登录设备」：列出以你的账号登录的设备，可以退出某一台或退出其他所有设备。
- 用节点 token 打开的 Dashboard 拿不到用户会话列表，这时会明确说明原因，而不是显示成「读取失败」或空列表。
- 安全侧的意义：设备丢失或密码泄露时，可以直接在这里把其他设备踢下线。

## 0.6.4-preview.394 — 2026-11-06

### 设置里可以调字体大小了

- 新增「字体大小」四档：小 / 标准 / 大 / 特大，与客户端的字号开关一致。
- 只缩放文字，不改列表疏密（疏密由「界面密度」单独控制）——两者互不影响。
- 实测：小 0.9 / 大 1.15 / 特大 1.3；特大档正文 12px → 15.6px、小字 11px → 14.3px，
  行高同步放大（53 → 69），没有被裁掉的字。

## 0.6.4-preview.393 — 2026-11-06

### 设置里可以选界面密度了

- 新增「界面密度」三档：紧凑 / 标准 / 宽松，和客户端同一套语义。
- 密度只改列表行高与头像大小，**字号不变**（客户端也是两个独立开关）。
- 实测：节点列表行高 53 → 紧凑 44 / 宽松 62；需求列表 52 → 紧凑 38；字号三档完全一致。
- 选择会记住，刷新后仍是上次选的档位。

## 0.6.4-preview.392 — 2026-11-06

### 军团 3D 更「深空」

- 深色主题下，军团 3D 的画布底色更深、核心光晕更大更亮，环绕的节点在暗场里更立体。
- 强调色仍在同一套蓝里（不改品牌色），浅色主题与「演示模式」保持原样。
- 实测：军团 269 项检查全过；帧率与改动前一致（交替采样中位数 33.4 ms 对 33.4 ms）。

## 0.6.4-preview.391 — 2026-11-06

### 首页少下载 18% 的节点数据

- 首页此前每条节点都会带上配置文件路径、客户端版本、通道列表三项，页面根本不显示。
- 现在这三项不再下载：同一请求 246 KB → 201 KB（−18%），一个常开标签页每小时少约 32 MB。
- 节点详情与设置页仍能看到完整信息（它们走另一条接口）。

## 0.6.4-preview.390 — 2026-11-06

### 字号与圆角只剩一套刻度

- 界面里此前还散着 9px、13px、18px 三种「多出来」的字号，以及 3px、10px 两种圆角；现在全部并到客户端同一套刻度（11/12/14/16/20 与 4/8/12/16）。
- 页面标题统一 20px，层级比正文更清楚；角标、键帽、次要说明统一 11px，不再有 9px 的「看不清的小字」。
- 军团平面视角的部门卡片标题 13px → 12px、成员统计 10px → 11px，窄屏下不再挤在一起。

## 0.6.4-preview.389 — 2026-11-06

### 首页未读角标不再下载消息正文

- 未读角标只需要「谁发给谁、什么时候」四项字段，此前却整批下载 200 条消息正文（实测 302 KB → 27 KB）。
- 同一时间窗内首页接口总传输 654 KB → 364 KB；聊天窗口里的正文显示不受影响。

## 0.6.4-preview.388 — 2026-11-06

### 首页节点列表只取用得到的字段

- 首页此前会下载每个节点的全部信息（393 个节点约 711 KB），其中主机信息与进程遥测这两项页面根本不显示。
- 现在首页只取展示所需字段，长文本截断：同一请求 711 KB → 253 KB。
- 首页接口总传输从约 1.15 MB 降到 0.67 MB（按公网带宽限速实测）。

## 0.6.4-preview.387 — 2026-11-06

### 首页再瘦 500 KB：拓扑连线与失败提示不再拉全文

- 首页的拓扑图每 5 秒刷新一次连线，此前每次都会下载约 430 KB 的任务与消息全文；现在只取连线需要的字段（来源、目标、时间、内容前 60 字）。
- 顶部「近 24 小时失败」提示此前会拉取 100 条失败任务（含完整结果文本）再在前端计数，现在由服务端直接给出数量。
- 首页接口总传输从约 1.67 MB 降到 1.15 MB（按公网带宽限速实测）。

## 0.6.4-preview.386 — 2026-11-06

### 首页任务统计不再下载整张任务表

- 首页只需要「每个状态有多少任务」，此前在统计接口缺字段时会去下载 500 条任务（生产实测约 666 KB，公网约 2.8 秒）。
- 现在改为在服务端数好再返回，浏览器只收几百字节；统计口径不变。
- 首页仍有三处较大的数据请求（节点列表、失败任务、消息预览），会在后续版本逐个处理。

## 0.6.4-preview.385 — 2026-11-06

### 军团页打开更快：不再拉整份节点列表

- 军团 2D / 3D 页只需要每个节点的名字和运行状态，此前却拉取整份节点数据（约 710 KB），而且侧栏的「网络切换」还会再拉一份。
- 现在服务端只回需要的两个字段（约 30 KB），3D 页上这份数据从 6.7 秒 / 9.6 秒降到 0.4 秒 / 2.2 秒（按公网带宽限速实测）。
- 网络切换仍能列出全部网络，行为不变。

## 0.6.4-preview.384 — 2026-11-06

### 首屏快约 3 倍：不再为了两个数字下载 700 KB

- 侧栏显示「在线 / 总数」时，此前会拉取整份节点列表（生产实测 709 KB，且未压缩）。公网带宽约 240 KB/s，光这一份就要 3 秒，首屏因此要 6–8 秒。
- 现在改为服务端算好再返回，浏览器只收几十字节（67 B），数字一致（393 / 75 / 状态就绪）。
- 限速到真实公网带宽实测：首屏出现真实数字 6.8–8.3 秒 → 2.1–2.6 秒；接口总传输 1.24 MB → 11.5 KB。
- 已选网络的用户无额外等待；首次访问仍会先解析网络再取数。

## 0.6.4-preview.383 — 2026-11-06

### 打开页面时少发一轮无用请求

- 此前在网络尚未解析出来时，页面会先按「全部网络」拉一次数据，等网络确定后再拉一次同样的数据。现在等网络确定后只拉一次。
- 实测同一台机器、同一个 Hub：首屏 `/api/hub/messages` 请求由 2 次降到 1 次，总接口请求 9 → 8。
- 已选过网络的用户无任何延迟差异；首次访问则少一次错误作用域的数据闪烁。

## 0.6.4-preview.382 — 2026-11-06

### 军团 3D：开场时部门按顺序亮起

- 打开 3D 军团页时，镜头推近之后部门不再「一次性全部出现」，而是按顺序逐个亮起（每个约 0.26 秒，间隔 0.12 秒），约 1 秒完成。
- 只在**第一次**打开时播放；之后进入直接显示，不重复动画。系统开启「减少动态效果」时不播放。
- 动画结束后不再有任何额外计算，不影响帧率与交互。

## 0.6.4-preview.381 — 2026-11-06

### 军团 3D：悬停部门时能看到人数和 Agent 数

- 鼠标停在某个部门上，卡片会显示「部门 · 负责人」和「N 人 · M Agent」；此前只显示部门名字，看不出这个部门到底有没有人。
- 成员与 Agent 的悬停卡片同样改为两行：第一行名字，第二行 Agent 数或在线状态。
- 卡片仍在画面内绘制，指针移开即消失，不影响帧率。

## 0.6.4-preview.380 — 2026-11-06

### 打开页面时不再谎称「在等 Agent」

- 侧栏的在线/总数状态此前只有「有数据」和「没数据」两种判断，于是**加载中**也会显示 `waiting for agents`，看起来像舰队空了；实测首屏约 6 秒都是这句话。
- 现在区分四种状态：加载中显示 `loading…`，接口失败显示 `status unavailable`（附带可悬停查看的原因），确实一个 Agent 都没有时才是 `waiting for agents`。
- 指示点同步：加载中为中性灰、失败为红点，不再用「离线灰」掩盖未知状态。

## 0.6.4-preview.379 — 2026-11-06

### 小字统一到一个尺寸，读起来更整齐

- 界面里的小字此前有 10px 和 11px 两种（同一层级混用），现在统一为 11px，与客户端同刻度。
- 只改这一档，9px / 13px 的零散用法留到后续批次；改动后窄标签、筛选条没有出现截断。

## 0.6.4-preview.378 — 2026-11-06

### 小按钮、小筛选、小图标的圆角统一到 8

- 高度不超过 32 像素的小控件（状态筛选、关闭按钮、拓扑工具条、分段控件）圆角统一为 8，与客户端的「小条目」刻度一致。
- 上一版遗留的 4px / 6px / 12px 混排全部消除：页面上只剩三档——卡片 16、普通控件 12、小控件 8。
- 首屏不会先显示旧圆角再跳变（挂载首帧内完成分档，实测 300ms 采样已全部到位）。

## 0.6.4-preview.377 — 2026-11-06

### 按钮、输入框、下拉框的圆角放大一档（控件 12）

- 全站控件（按钮、输入框、下拉、分区标签）圆角从 6/8 统一到 12，与客户端同刻度（面 16 / 控件 12）。
- 高度不超过 32 像素的小控件（状态筛选、关闭按钮、拓扑工具条）保持原样，不跟着变大。
- 一处已知遗留：关闭按钮和拓扑工具条的圆角也随之变为 12，下一批单独处理。

## 0.6.4-preview.376 — 2026-11-05

### 卡片与面板的圆角放大一档，和客户端对齐

- 设置、组织、供应商等页面的卡片，圆角从 12 调整到 16（客户端同一套刻度里卡片就是 16）。
- 只改了「面」，按钮和输入框的圆角下一批单独调整。

## 0.6.4-preview.375 — 2026-11-05

### 需求页的排序箭头更好点了

- 这个 22px 宽的小按钮低于触控最小尺寸，手机上容易点偏；现在 44px，和旁边控件一致。

## 0.6.4-preview.374 — 2026-11-05

### 浅色主题下，「新建节点」和需求页的数量标记更清楚了

- 「新建节点」的文字颜色此前没有跟上上一版的加深，仍略低于可读线。
- 需求筛选旁的数量（如 42、152）原本带 70% 透明度，10px 下看不清；现已改为不透明。

## 0.6.4-preview.373 — 2026-11-05

### 浅色主题下，蓝底小按钮上的文字更清楚了

- 「3D 视图」「新建节点」这类浅蓝底按钮，文字原本只有 4.0 左右对比度，略低于可读线。
- 只把「蓝色当文字用」的色号压深一档（同色相），达到 4.76；按钮底色与品牌主色不变。

## 0.6.4-preview.372 — 2026-11-05

### 侧栏的主题名和 ⌘K 提示更清楚了

- 这两个 10px 小标签原本带 70%/60% 透明度，浅色下对比度只有 2.87 / 2.41。
- 去掉透明度后回到颜色本身的对比度（约 5:1），深浅两套都达标。

## 0.6.4-preview.371 — 2026-11-05

### 浅色主题下，回复气泡里的「replied」和引用行看得清了

- 这两行 9px 小字原本几乎不可见（对比度 1.22 / 2.51）。
- 现在：浅色 5.11 / 4.97，深色 7.85 / 7.44；引用块底色改为跟随主题。

## 0.6.4-preview.370 — 2026-11-05

### 浅色主题下，节点头部的「在线 / 总数」标签更清楚了

- 这两个小标签沿用了深色主题的底色，浅色下对比度只有 2.98 / 3.28。
- 改用主题色后：4.79 / 6.17，暗色下同样正常。

## 0.6.4-preview.369 — 2026-11-05

### 浅色主题下，消息状态「已推送 / 已回复」看得清了

- 这两个状态标签用的是为深色背景设计的颜色，浅色主题下对比度只有约 2:1（几乎看不见）。
- 改用主题色后：浅色 5.5:1 / 5.1:1，深色 7.7:1 / 8.6:1。

## 0.6.4-preview.368 — 2026-11-05

### 手机上关掉设置抽屉后，焦点回到 ⋮ 按钮

- 触屏关闭抽屉原本会把焦点丢到页面上，键盘（外接键盘）用户要重新找位置。
- 现在关闭后回到 ⋮ 按钮，与桌面一致。

## 0.6.4-preview.367 — 2026-11-05

### 设置抽屉打开时，Tab 不会再跑到被遮住的页面上

- 抽屉里 Tab 到最后一个控件后，焦点原本会跑到背景页（被遮罩挡住、看不见却能被键盘选中）。
- 现在 Tab 在抽屉内首尾循环，且对话框被正确标记为模态。

## 0.6.4-preview.366 — 2026-11-05

### 从 ⋮ 菜单打开「会话设置」后，Esc 又能关了

- 上一版修好菜单键盘操作后带出一个新问题：从菜单打开设置抽屉，焦点被菜单抢回去，
  Esc 因此失效。
- 现在抽屉拿到焦点、Esc 正常关闭，关闭后焦点回到 ⋮ 按钮。

## 0.6.4-preview.365 — 2026-11-05

### 节点列表的右键菜单也能用键盘了

- Shift+F10 或键盘上的菜单键可以打开节点操作菜单（固定/静音/标为已读）。
- 打开后焦点在菜单里，↑↓ 选项，Esc 关闭并回到列表。

## 0.6.4-preview.364 — 2026-11-05

### 会话菜单可以用键盘操作了

- 打开 ⋮ 菜单后按 Tab 原本要穿过整页才能到菜单项；现在打开即进入第一项，↑↓ 可在项间移动。
- Esc 关闭后光标回到 ⋮ 按钮。
- 同时修掉两处全局方向键抢焦点的问题（按 ↓ 会跳到输入框或换会话）。

## 0.6.4-preview.363 — 2026-11-05

### 节点设置抽屉：Esc 能关了，打开时光标也在里面

- 从会话菜单打开「会话设置」后，按 Esc 原本没有任何反应，只能用鼠标点关闭。
- 现在 Esc 直接关闭，打开时焦点进入抽屉，关闭后回到菜单按钮。

## 0.6.4-preview.362 — 2026-11-05

### 关掉弹窗后，光标回到你刚才点的那个按钮

- 新增供应商等弹窗按 Esc 或关闭后，焦点原本会掉到页面最开头。
- 现在会回到打开它的按钮上，键盘操作不用重新找位置。

## 0.6.4-preview.361 — 2026-11-05

### 选了「跟随系统」后，改系统外观立刻就生效

- 上一版只能「打开页面时就已经是跟随系统」才生效；在设置里中途选它，改系统外观要刷新才跟上。
- 现在中途切换也会实时跟随，且不会覆盖你手动选的深色/浅色。

## 0.6.4-preview.360 — 2026-11-05

### 需求页的状态筛选，读屏器能听出当前选的是哪个

- All / 需求池 / 进行中 / 完成 / 已放弃 这组按钮此前没有任何选中标记。
- 现在当前选中项会被读成「已按下」，切换筛选时标记随之移动。
- 同时更正上一版更新日志的措辞：只有优先级下拉此前没有名称。

## 0.6.4-preview.359 — 2026-11-05

### 优先级下拉终于有了名字，其余输入框改用显式标签

- 优先级下拉（N / H / L）此前在无障碍树里没有名称，读屏器只报「组合框」。
- 聊天输入框和两个密码框原本靠占位提示派生名称；改用显式标签后，名称不再随占位文案变化、跨浏览器一致。

## 0.6.4-preview.358 — 2026-11-05

### 关掉快捷搜索后，光标回到你按之前的位置

- 用 ⌘K / Ctrl+K 打开快捷搜索、再按 Esc 取消，焦点原本会掉到页面最开头。
- 现在会回到你打开它之前待着的那个输入框或按钮，键盘操作不用重新找位置。

## 0.6.4-preview.357 — 2026-11-05

### 主题可以「跟随系统」了

- 设置 → 外观新增 System：系统是深色就用深色，系统是浅色就用浅色。
- 选了之后改系统外观，页面实时跟随，不用刷新。
- 默认仍是深色不变，只有你主动选 System 才跟随。

## 0.6.4-preview.356 — 2026-11-05

### 手机上点搜索框的空白处也能输入了

- 需求页与军团页的搜索框看着有 38px 高，但只有中间 20px 高的输入条能聚焦，点框内空白没反应。
- 现在点框里任何位置都会聚焦到输入框（有效热区从 160×20 扩到整个框）。

## 0.6.4-preview.355 — 2026-11-05

### 暗色主题的次级文字看得清了

- 节点列表里的「离线」、列表分组标题、概览卡说明等，在暗色下原本只有 2.19:1–3.90:1 对比度，几乎看不清。
- 补齐暗色主题缺失的灰度到主题色映射（浅色主题早已有），现为 5.2:1–7.4:1。
- 只调整未达标的两档灰度，已达标的一档不动。

## 0.6.4-preview.354 — 2026-11-05

### 聊天空态图标改用描边 SVG

- 节点页聊天空态原本用 emoji 当图标，缺 emoji 字体的环境（部分 Linux 桌面、无头/服务端预览）会显示成方框叉号。
- 改为描边 SVG 气泡，与仓库既有的「emoji 换描边图标」约定一致。

## 0.6.4-preview.353 — 2026-11-04

### 桌面通知：点一下能把窗口拉回来，也能先自己试一条

- 点通知会回到 Agent Network 并关掉该通知（此前点击无反应）。
- 设置页在开启后提供「发送测试通知」，不用等真实消息就知道是否生效。

## 0.6.4-preview.352 — 2026-11-04

### 桌面通知：同一条消息不会重复弹

- 实时连接重连时，同一条新消息可能被重放；此前会连续弹出多次系统通知。
- 现在同一条消息 10 秒内只提示一次。

## 0.6.4-preview.351 — 2026-11-04

### 桌面通知（默认关闭）

- 设置页新增「Notifications · 桌面通知」。开启并授权后，**页面在后台**时收到发给你的新消息会弹系统通知。
- 默认关闭，不影响未开启的人；权限被拒绝时保持关闭并给出提示。
- 只提示聊天类事件（新任务/新消息/回复/广播），自己发出的不会提示；浏览器不支持时按钮会说明。

## 0.6.4-preview.350 — 2026-11-04

### 手机上点部门不会再选中别的节点

- 2D 军团页在窄屏下，成员节点的点击区域会压住部门盘中心：点「平台」实际选中的是挡在上面的成员。
- 现在部门盘绘制在成员之上，重叠时优先命中部门；桌面表现不变。

## 0.6.4-preview.349 — 2026-11-04

### 空网络下，军团页的工具条不再点不动

- 没有任何成员的网络里打开军团 3D，遮罩把顶部工具条一起盖住了：点「2D 视图」「平台视角」等都没有反应。
- 现在遮罩只挡画面、不挡操作：工具条恢复可点，空态里的「去部门列表」与重试按钮照常可用。

## 0.6.4-preview.348 — 2026-11-04

### 浅色主题换成客户端的晴蓝

- 浅色下「链接/选中/焦点环」与「主按钮」此前是两个颜色（墨青绿 `#007a61` 与深蓝 `#0369a1`）；现在统一为客户端的晴蓝 `#1b65db`。
- 依据是客户端设计系统本身：它在 10 月已明确否掉墨青绿、换成晴蓝；深色主题两边本来就一致，未改动。
- 对比度 4.98:1（对内容底色）/ 5.34:1（白字压色），均高于 4.5。

## 0.6.4-preview.347 — 2026-11-04

### 说明与错误提示的字号提到可读档

- 节点设置的说明与错误（含「Hub 不可达」「supervisor 不在位」）、附件数量上限提示、军团列表说明、需求详情里的父级规则说明，共 8 处由 10px 提到 11px。
- 密集信息位（计数、时间戳、徽标、按钮标签）仍保持 10px——与客户端一致：它的 token 里也留了 10px 给这类位置。

## 0.6.4-preview.346 — 2026-11-04

### 发布与验收链路的两处加固（用户无感）

- 发布重启前先等端口真正释放，避免新旧进程抢 3001（历史日志里累计约 3.4 万条 EADDRINUSE）。
- 验收套件新增：断网上传后仍可重发、重发会真正重传附件。

## 0.6.4-preview.345 — 2026-11-04

- **npm 源慢的根因与出口**：构建期一次容器内 `npm ci` 实测 40 分钟未完成（本机 registry 镜像报 "免费节点当前繁忙"，与 registry 504 同源）。`Dockerfile.source` 加 `ARG NPM_REGISTRY`（只影响镜像层，默认 registry.npmjs.org，不读宿主 .npmrc → 定义可分享），并把 npm 缓存做成跨构建复用的 `--mount=type=cache`：命中后 `npm ci` 31 秒。
- **部署演练抓到 matcher 少写 `:path*`（已修）**：源码镜像在一次性端口实测 `/messages` → 307 而 `/messages/inbox` → 200。`proxy.ts` 注释记录着 2026-07-31 同类事故（`/nodes/:path*` 漏，`/nodes/<alias>` 无 cookie 返回 200 + 36KB 页面壳）与规则（新增带子路由的页面 = matcher 加 `:path*` + 加进 `tests/e2e-proxy-auth-boundary.spec.ts` 清单）。我加 inbox 子页时两条都没做，现已补齐。门是逐页 cookie 存在性重定向、不是认证，取数侧 `/api/hub/*` 自带会话校验，所以这条是页面壳可达、不是数据可读。
- **挂载 `~/.anet` 时 uid 决定成败**：镜像默认 uid 10001 读不到宿主 600/uid 1000 的 `config.json`（EACCES → 每个 API 请求 500）。compose 定义里的 `user: "1000:1000"` 是必需项，不是可选优化。

### 网络抖动与键盘操作纳入自动验收

- 断线重连、断网发送的重发、军团 3D 的键盘路径都已写进自动验收（本次为验证版：套件数的三处变化在真实流水线里跑通）。
- 无用户可见行为变化；本版用于确认新增门禁在发布链路里自洽。

## 0.6.4-preview.344 — 2026-11-04

### 断网恢复后，实时更新会自动接回来

- 此前网络断过（合盖、换 Wi-Fi、Hub 重启）再恢复，实时推送不会重连，页面看着「消息不来了」，只能刷新。
- 现在失败会自动按节流重试：实测断网 4 秒 ×2，恢复后产生 2 次重连，内存不累积。
- 同批：军团 3D 的键盘路径（节点列表 → 方向键 → 回车选中）已纳入自动验收。

## 0.6.4-preview.343 — 2026-11-04

### 军团 3D：切到别的标签页时停止渲染

- 此前 3D 军团页在后台（切走标签、最小化窗口）仍按满帧渲染：实测隐藏后 3 秒内仍占用约 3.8 秒主线程，笔记本会持续耗电发热。
- 现在页面不可见就暂停渲染，切回来立即恢复（实测隐藏后 3 秒仅 0.05 秒，恢复后 2.52 秒）。
- 顺带说明：把 Dashboard 放进桌面客户端时，包体增量约 2.35MB（gzip 0.76MB），除 3D 页外各页主线程占用约 10–15%，内存 7–9MB。

## 0.6.4-preview.342 — 2026-11-04

### 圆角：容器归位，按钮保持紧凑

- 全站的 6px 圆角里，绝大多数（145 处）是独立按钮，属于既有设计的两级层次（容器 8px / 按钮 6px），本轮不动。
- 只剩 3 处仍是「容器」却用了 6px：节点生命周期下拉菜单、创建向导的列表容器、需求页视图切换的分段控件——现在统一为 8px。
- 门禁也修正了口径：统计前先去掉注释（此前把注释里提到的类名也算进分母）。

## 0.6.4-preview.341 — 2026-11-04

### 军团 3D：按钮圆角回到设计刻度

- 军团 3D 页的 33 处 `rounded-md`（6px，不在设计刻度的 2/4/8/12/16/18/999 内）已迁移：31 处标准按钮/结果行改为 8px，2 个极小的关闭「✕」改为 2px——它们在约 20px 高的元素上，8px 会变成胶囊形，反而更难认。
- 同批：颜色门禁补上「命名调色板」与「偏离刻度的大小类」两族（新增即红），为后续分批迁移兜底。

## 0.6.4-preview.340 — 2026-11-04

### 节点页：向下滚动不再越滚越长

- 节点列表页此前每滚到底一次，页面就长 80px（实测文档 924 → 1004 → 1084 → 1164，无上限）：面板高度按视口坐标算又监听滚动，滚动把面板撑高、文档跟着变长。
- 改用文档坐标计算、去掉滚动监听后，反复滚动文档高度恒为 924、列表区恒为 787。

## 0.6.4-preview.339 — 2026-11-04

### 手机聊天页：不再越滚越长

- `.334` 修输入区被切时用了视口坐标算面板高度，又监听滚动，导致「滚到底 → 面板变高 → 文档变高」反复叠加：实测文档高度 981 → 1077 → 1173，面板 687 → 824 → 920，没有上限。
- 改用文档坐标计算、去掉滚动监听后，反复滚动文档高度恒为 981、面板恒为 687；首屏输入区仍然完整可见。

## 0.6.4-preview.338 — 2026-11-04

### 军团 3D：手机上不再把内容顶到屏幕边缘

- 上一版给聚焦加了推近，但手机窄屏下推近会把最右侧的成员标签与头像顶到屏幕边缘（实测内容像素到 389，画布宽度 390）。
- 现在窄屏不推近，内容回到 12px 安全边（实测 374）；桌面端保持 10% 推进，观感不变。

## 0.6.4-preview.337 — 2026-11-04

### 军团 3D：点开部门会有真正的「推近」

- 此前点部门只有转向和其余节点淡出，缩放其实一点没变（自然取景已经大于聚焦保底值，取大值把它吃掉了）。
- 现在聚焦时在自然取景之上再推进 10%（实测 145% → 159%），并加了 420ms 缓动，和转向同步。
- 系统开启「减少动态效果」时仍然直接到位，不做动画。

## 0.6.4-preview.336 — 2026-11-04

### 军团 3D：选中部门不再是「一团孤立的光」

- 暗色下选中部门时，地面光斑会落在本体下方很远处、中间没有任何连接，看起来像渲染残留；现在有一道自上而下的柔光柱把它接回部门，顺带把「这个部门在第几层」讲清楚。
- 只在暗色、且该部门被选中或悬停时出现；浅色主题与其它部门保持原样。

## 0.6.4-preview.335 — 2026-11-04

### 军团 3D：暗场更深、有扫描动势

- 深色主题下，节点之间的连线与部门弧带提亮（叶子连线 0.13→0.20 alpha、主干 0.5→0.62、弧带描边 0.22→0.32），层级关系更容易一眼读出。
- 新增一道沿最外环缓慢转动的扫描亮弧（周期约 11 秒），静态画面不再显得「死」。
- 系统开启「减少动态效果」时扫描弧保持静止，不会闪烁。

## 0.6.4-preview.334 — 2026-11-04

### 手机聊天页：输入区不再被切掉一截

- 390×844 下打开节点聊天页，语音按钮底边在 855px、屏幕只有 844px，被切掉 11px；现在输入区完整落在屏幕内（底边 838px）。
- 原因：面板高度写死了 `100vh - 140px`，没算页头在窄屏换行后的高度，也没算健康横幅；改成按视口实测剩余高度，横幅出现或隐藏时自动跟随。
- 顺带：聊天内容区仍保留自己的滚动条，长对话不受影响。

## 0.6.4-preview.333 — 2026-11-04

### 有新版本时会提示刷新

- 页面加载时记下服务端版本；之后每 5 分钟与切回标签页时再查一次，发现变了就显示底部提示（旧 → 新 + 刷新 + 关闭）。
- **不会自动刷新**：点「刷新」才重新加载，关闭后本次会话不再提示。
- 对齐客户端的 UpdatePrompt；此前发布新版本后，已打开的标签页并不知道自己在跑旧代码。

## 0.6.4-preview.332 — 2026-11-04

### 版本页可直接跳到更新日志

- 「版本」页右上角新增「更新日志 →」入口：看完版本对照可以直接查这版改了什么。
- 同批：新增「页面冒烟」套件（18 条路由 × 320/390/768/1440/深色），并自动纳入每轮发布验收。

## 0.6.4-preview.331 — 2026-11-04

### 组织页：页头操作在手机达到 44px

- 320px 下「军团图」与「刷新」实测 28px 高，现在是 44px（桌面仍是紧凑高度）。
- 部门行内的「看军团」与 Agent 标签保持原样：它们是次级内联链接，加高会撑开每一行。

## 0.6.4-preview.330 — 2026-11-04

### 需求详情：归档按钮在窄屏达到 44px 触控宽度

- 320px 下「归档」按钮实测 40×44，比 44px 触控下限窄 4px；现在 44×44，且与「重命名」不叠印。

## 0.6.4-preview.329 — 2026-11-04

### 更新日志：可直达某一版

- 顶部新增最近 12 个版本的索引入口，点一下跳到对应版本。
- 每一版都有锚点（如 `/changelog#v0.6.4-preview.290`）：直接发链接给对方，打开即展开那一版。

## 0.6.4-preview.328 — 2026-11-03

### 更新日志改为按版本折叠

- 243 个版本全展开时，页面高约 **50,000px**（320 下 86,572px），找某一版只能一路滚。
- 现在按版本分节折叠、默认展开最新 3 版：页面高度降到 **8,502px**（320 下 8,795px），首屏直接看到最新变更。

## 0.6.4-preview.327 — 2026-11-03

### 军团 3D：部门盘更醒目

- 部门椭圆填充（深色主题）0.24 → 0.30、描边 1.4 → 1.6px，密集场景里「部门」不再被成员点淹没；浅色 0.12 → 0.15（幅度更小，避免整块发灰）。

## 0.6.4-preview.326 — 2026-11-03

### 军团演示：画面再放大 4%

- 自动取景的目标占比从 0.90 提到 0.94：1440 下内容占屏高 **0.740 → 0.772**，390 下 **0.312 → 0.326**。
- 内容仍完整落在画布内（1440 四边留白 373/89/336/116），新增断言 `present:contentWithinCanvas` 守住「放大但不能裁掉边缘」。

## 0.6.4-preview.324 — 2026-11-03

### 更新日志补齐 .312–.323

- `/changelog` 此前最新条目停在 `.290`，页面展示了 33 个预览版之前的内容；本版补齐 `.312`–`.323`。
- 新增契约判据：CHANGELOG 最新条目与 `package.json` 相差不得超过 12 个预览版，超出即失败。

## 0.6.4-preview.323 — 2026-11-03

### 聊天：窄屏附件与语音按钮不再重叠

- 320px 宽度下两个 44px 按钮曾重叠 8px（负横向边距相加），修复后保持 4px 间距。
- 输入框右内边距加宽，长文本不再钻到按钮下面；窄屏收起优先级下拉。

## 0.6.4-preview.322 — 2026-11-03

### 军团演示：手机上的控制条改成单行

- 演示控制条在 390/320 宽度下曾折成多行、高 214px（占屏幕 24%），现在单行 46px，可横向滑动访问所有按钮。

## 0.6.4-preview.321 — 2026-11-03

### 更新日志：长版本号与内联代码可以换行

- 320px 下曾有 5 处列表项横向溢出，修复后仅剩 1 处 6px 的标题溢出（页面不横滚、无裁切）。

## 0.6.4-preview.320 — 2026-11-03

### 聊天：可以录一段语音发出去

- 聊天框新增麦克风按钮：录音后作为附件挂到待发消息，走与文件附件相同的上传与限额。
- 录音结束或离开面板会关闭麦克风；误触（过短）会被拒收；单段上限 120 秒并显示计时。
- Safari 使用 mp4 编码，其它浏览器使用 webm/opus。

## 0.6.4-preview.319 — 2026-11-03

### 新增「更新日志」页面

- 侧栏与命令面板（⌘K）都能进入 `/changelog`，内容按版本列出用户可见变化。

## 0.6.4-preview.318 — 2026-11-03

### 军团：分享的视角链接不再出现巨大角度

- 连续切换部门后相机角度会累加（连点 8 次可达 675°），现在始终归一在 ±180° 内。

## 0.6.4-preview.317 — 2026-11-03

### 军团：键盘焦点与镜头路径

- 3D 舞台被 Tab 聚焦时显示与全站一致的 2px 焦点环（内描边，演示时不贴边被裁）。
- 切换部门/巡礼不再绕远路：曾出现 480ms 内飞转 350°，现在走环上短边。

## 0.6.4-preview.316 — 2026-11-03

### 手机演示：底部导航让位

- 演示态下底部标签栏从「半透明可见」改为完全隐藏，退出入口仍在演示控制条上。

## 0.6.4-preview.315 — 2026-11-03

### 演示链接真正铺满整屏

- `?present=1` 此前只进入演示态、界面（页头/搜索/图例）仍在，画面按 660px 高度取景。
- 现在一条链接即隐藏界面并按整屏取景：内容占屏高从 57% 提升到 73%。

## 0.6.4-preview.314 — 2026-11-03

### 看板：1024–1199 不再切掉第三列

- 列宽按容器整除三列（1024 下 248px），横向滚动从 164px 降到 0；≥1200 恢复 304px 定宽。

## 0.6.4-preview.313 — 2026-11-03

### 2D 军团：净屏时应用抽屉让位

- 净屏（`?present=1`）下右上角的 Servers 抽屉把手不再露在画面里。

## 0.6.4-preview.312 — 2026-11-03

### 2D 军团：净屏真正铺满视口

- 此前净屏只隐藏页头，侧栏仍占 208px 浅色带；现在舞台覆盖整个视口。

## 0.6.4-preview.290 — 2026-11-02

### 3D 军团：`?tour=1` 让链接直接开始巡礼

- 录屏只放一条链接：`?present=1&tour=1` 打开即进入演示并开始部门巡礼。
- 系统开启「减少动态效果」时不自动开始——否则会出现「按钮 disabled、链接却能开」的自相矛盾
  （这条判断直接读系统偏好，不依赖首帧尚未就绪的状态）。

## 0.6.4-preview.289 — 2026-11-02

### 3D 军团：`?present=1` 直接进演示模式

- PPT / 录屏现在只放一条链接即可：打开即为干净画面，不必现场再点「演示模式」。
- 同时执行演示前自检（后台标签页 / 减少动态效果 / 窗口尺寸）；Esc 仍可退出，退出后不会自动重进。

## 0.6.4-preview.288 — 2026-11-02

### 3D 军团：巡礼讲解条带上部门路径

- 演示时讲解条原来只有部门名与规模；镜头走到二层部门，观众不知道它挂在哪条链上。
- 现在讲解条多一行弱化色路径（如 `平台 / 平台1组`），与聚焦胶囊、详情面板同一套回溯。

## 0.6.4-preview.287 — 2026-11-02

### 军团 2D：聚焦部门也显示层级路径

- 3D 在 `.286` 已经能在聚焦胶囊里显示「平台 / 平台1组」，2D 还只有部门名与人数。
- 现在 2D 用同一套 parentId 回溯，多层级时显示路径；单层部门不显示，避免拥挤。

## 0.6.4-preview.286 — 2026-11-02

### 3D 军团：聚焦部门显示它在哪条链上

- 巡礼或深链把镜头带到二层部门时，画面只显示部门名与人数，观众不知道它挂在哪一层下面。
- 现在聚焦胶囊里追加一行弱化色路径，例如 `平台 / 平台1组`（与详情面板的路径算法同源）。

## 0.6.4-preview.285 — 2026-11-02

### 3D 军团：补上「三环分别是什么」的说明

- 2D 页有「圆心是网络，外三环依次是部门、成员与名下 Agent」，3D 页没有——第一次看的人只能猜，
  演示时主讲人还得口头解释一遍。
- 现在 3D 头部也用同一句话说明环的含义（弱化色，不抢画面）。

## 0.6.4-preview.284 — 2026-11-02

### 3D 军团：开场镜头先偏一下再归位

- 首次进入 3D 军团时，镜头先偏约 0.35 弧度，再按既有的 480ms 定时缓动归位，开场有「推到位」的运动感。
- 复用同一条缓动（不新增第二套动画），因此「入场后镜头必须停住」的断言依然成立；减少动态效果下不执行。

## 0.6.4-preview.283 — 2026-11-02

### 需求时间线：手机上标题有 48px 高的可点区域

- 320 宽下时间线的需求标题只是一个 34% 宽、**16px 高**的文字链接，手指很难点中。
- 现在每行至少 48px 高，标题链接撑满整行高度（实测 47px，越过 44px 触控下限）。

## 0.6.4-preview.282 — 2026-11-02

### 需求批量操作：失败原因按类别归并

- 批量移动 / 改参与者 / 改标签部分失败时，提示原来只报**第一条**原因，多因失败会被误读成「全都是同一个原因」。
- 现在按原因归并计数：`成功 0 项，失败 2 项：network_access_denied（2 项）`；不同原因用「；」分隔。
- 失败项仍保持选中，方便就地重试。

## 0.6.4-preview.281 — 2026-11-02

### 3D 演示前自检：别再录到静止画面

- 进入演示模式时就地检查三件事：标签页是否在后台、系统是否开启「减少动态效果」、窗口是否小于 1280×720。
- 有问题给出具体原因（危险色），没问题显示「演示检查：就绪」。

## 0.6.4-preview.280 — 2026-11-02

### 需求看板：手机上横向滑动会吸附到列边界

- 吸附规则原本加在内层 flex 行上，而真正滚动的是外层容器（实测 `scroll-snap-type: none`），
  手机上滑到一半会停在两列之间。
- 现在 `snap-x snap-mandatory` 放到滚动容器上，列为 `snap-start`：一次滑动明确停在某一列。

## 0.6.4-preview.279 — 2026-11-02

### 需求页：手机上的筛选不再把内容顶下去

- 项目 / 责任归属 / 精确标签 / 包含已归档 四个控件在 320 宽下全展开，内容被推到折叠线以下。
- 现在手机上收进「筛选（N）」按钮（N 是已启用的筛选项数），搜索框始终可见；展开/收起在同一处。
- 宽屏保持原来的全展开，行为不变。

## 0.6.4-preview.278 — 2026-11-02

### 军团 2D：聚焦时其它扇区失焦（聚光）

- 聚焦某部门时，其它扇区在宽屏上轻微失焦（0.9px 模糊），被聚焦的保持清晰并带呼吸光弧。
- 只压暗仍像「关灯」，加一点失焦才像「镜头对着这一个」。
- 是否启用按**视口**判断（`min-width: 1024px`），窄屏不加以免软光栅掉帧；模糊不是动画，减少动态效果下照常。

## 0.6.4-preview.277 — 2026-11-02

### 军团 2D：部门扇区的厚度跟着层级走

- 外层部门（第 1 层）弧线细而淡（1.6px / 0.62），内层每深一层更粗 0.8px、更淡 0.12（封顶 4.5px，下限 0.34）。
- 以前层级只能靠半径区分，现在扇区自身的视觉分量也在说「这是一大类 / 这是一个具体科室」。

## 0.6.4-preview.276 — 2026-11-02

### 3D 军团：镜头转向有确定的落点与时长

- 镜头转向原来用指数逼近：永远差一点，只能靠“看着像停了”判断。
- 现在改成定时缓动（ease-out cubic，480 毫秒）：巡礼切层、上一/下一部门、聚焦取景共用一条轨迹，
  保证 480ms 内停稳；拖拽或重置会打断并清掉动画状态。
- 验收采样镜头朝向：手动步进后 700 毫秒内朝向稳定，且过程中确实在变化（本次 0.620 → 0.753 → 0.785）。

## 0.6.4-preview.275 — 2026-11-02

### 3D 军团：入场镜头会停住（可观测）

- 画布把镜头朝向节流镜像到 `data-view-yaw`，配合已有的 `data-zoom`，就能验证「入场结束后镜头不再漂」，
  而不是只看截图。
- 验收在入场 1.3 秒后连读两次（间隔 700 毫秒）：倍率与朝向都必须相同（本次实测 102% / 0.620 两次一致）。

## 0.6.4-preview.274 — 2026-11-02

### 军团 2D：编制图进场那一刻有「推到位」的感觉

- 打开军团 2D 时，编制图在 500 毫秒内淡入并轻微放大（96.5% → 100%），只播一次。
- 缩放围绕图形自身中心（`transform-box: fill-box`），不会因为画布坐标偏移而跑位；
  交互用的平移/缩放照旧，动画只叠在 CSS 层；减少动态效果下直接跳过。

## 0.6.4-preview.273 — 2026-11-02

### 3D 军团：选中的部门会轻微呼吸

- 画布里被选中/聚焦的部门透明度按 1.8 秒周期轻微起伏（±6%），让「盯着这个部门」有活的感觉。
- 相位由绘制用的同一时间值算出，并写回画布 `data-pulse-phase`；系统开启「减少动态效果」时不呼吸。

## 0.6.4-preview.272 — 2026-11-02

### 军团 2D：聚焦部门亮起呼吸光弧

- 聚焦某部门时，该部门扇区上叠一圈呼吸光弧（1.8 秒循环，透明度 0.15↔0.55、描边 5↔8）。
- 静态描边只能表达「选中了」，动起来才像「镜头停在这个部门上」；演示与录屏时最直观。
- 光弧不拦点击；系统开启「减少动态效果」时动画关闭，退化为静态弧。

## 0.6.4-preview.271 — 2026-11-02

### 3D 军团：镜头按层级推进，巡礼有了纵深

- 聚焦顶层部门按 1.35× 取景（看全貌），越往下每层再推近 0.35×（封顶 2×）。
- 巡礼本来就按楼层由外向内走，现在镜头会跟着一步步靠近，层级关系在画面上可感知，
  而不只是把其它层压暗。

## 0.6.4-preview.270 — 2026-11-02

### 3D 军团：关闭详情后焦点回到画布

- 详情面板的 ✕ 会把面板整体卸载，焦点随之落到 body——和 2D「返回全体」同一类问题。
- 现在关闭后由画布接管焦点（`tabIndex={-1}`），键盘用户可以直接继续环绕/缩放，
  同样走 `restoreFocusAfterUnmount`：只在焦点真丢了时才接管。

## 0.6.4-preview.269 — 2026-11-02

### 军团 2D：「返回全体」之后焦点不再掉回 body

- 点「返回全体」时这个按钮自己就消失了，焦点随之落到 body，键盘用户得从头 Tab。
- 现在按钮消失后由面板接管焦点（面板 `tabIndex={-1}`，走项目既有的
  `restoreFocusAfterUnmount`：只在焦点真丢了时才接管，不会抢用户已经挪走的焦点）。

## 0.6.4-preview.268 — 2026-11-02

### 3D 节点列表：方向键不会把焦点带出可视区

- 列表有最大高度，但之前只有「选中」的行会自动滚到可见位置，**焦点行不会**。键盘用户按住方向键往下，
  焦点会跑到看不见的地方。
- 现在行获得焦点即滚动到可见（`block: 'nearest'`，只滚列表、不带动整页）。

## 0.6.4-preview.267 — 2026-11-02

### 3D 军团：聚焦部门时镜头重新取景并推近

- 以前「只看这个部门」只是把其它部门压暗，镜头不动，看不出换了视角。
- 现在聚焦部门会请求一次重新取景，取景倍率保底 1.35×（封顶沿用 MAX_ZOOM），解除聚焦回到自然取景。
- 走的是既有的自动取景逻辑：先前那版独立缓动实测被取景覆盖（停在 86%），所以没有并行两套镜头。

## 0.6.4-preview.266 — 2026-11-02

### 军团 2D：手机上的工具栏不再挤成两行

- 390 宽时，全屏 / 净屏 / 导出 PNG / 复制链接 / 平台视角 / 列表视图 会把工具栏折成两行，
  把图往下压一百多像素。
- 现在窄屏把这些次要操作收进「更多操作」，展开/收起都在同一处；桌面宽度保持原样直接铺开。

## 0.6.4-preview.265 — 2026-11-02

### 3D 军团：停在哪个部门，哪一层就亮起来

- 鼠标停到某个部门（或键盘停在节点列表的部门行）时，其它层的部门压暗、同层保持亮度，
  并显示「第 N 层 · 同层 M 个部门」——层级关系不再只是一堆同心的点。
- 演示模式不显示角标，保持画面干净；收起列表会清掉预览，角标不会悬空存在。

## 0.6.4-preview.264 — 2026-11-02

### 3D 节点列表：每行直接写清规模

- 列表里「平台」和「平台2组」看起来一样大，挑部门得先点开详情才知道人数。
- 现在部门行显示 `N 人 · 下级 K`，成员 / Agent 行显示 `M Agent`；圆心留空。

## 0.6.4-preview.263 — 2026-11-02

### 3D 军团：巡礼可以手动一步步走

- 系统开启「减少动态效果」时，部门巡礼按设计静止——但这也意味着这些用户**完全用不了巡礼**。
- 演示模式新增「← 上一部门」「下一部门 →」：手动移动聚焦；减动效时不做镜头滑动，直接把镜头对准，
  正常模式下镜头平滑转向并同步巡礼进度。步进不改巡礼开关，两者可同时用（讲到某处可以随时停、随时过）。

## 0.6.4-preview.262 — 2026-11-02

### 2D 军团也能一键复制链接

- 2D 早就把聚焦部门 / 选中节点写回地址（链接可以转给别人），但界面上没有复制入口；
  3D 一直有「复制链接」和反馈。
- 现在 2D 工具栏也有「复制链接」：复制带 `focus=` / `node=` 的完整地址，成功提示「已复制链接」，
  失败提示手动复制地址栏，文案与 3D 一致。

## 0.6.4-preview.261 — 2026-11-02

### 聚焦军团部门时，先告诉你它有多大

- 聚焦一个部门后画面只留下这棵子树，但界面上只说「聚焦：某部门」——不知道要看的是一个人还是二十个人。
- 现在 2D 的聚焦胶囊追加 `N 人 · 下级 K`；3D 的聚焦状态行改成 `某部门 · N 人 · 下级 K`，与巡礼讲解条同一口径。

## 0.6.4-preview.260 — 2026-11-02

### 3D 军团：巡礼多了一条讲解条

- 演示模式的部门巡礼，原来只有一行「第 N 层 · 部门名」——录屏时看不出这个部门有多大。
- 现在左下角有一条字幕样式的讲解条：部门名、`第 N 层 · M 人 · 下级 K`，有负责人时补「负责人 X」。
- 不抢画布点击（pointer-events-none）；系统开启「减少动态效果」时静止显示，跟随巡礼换内容。

## 0.6.4-preview.259 — 2026-11-02

### 标签补全没结果时，面板别消失

- 在「精确标签」框里输入目录中不存在的词（比如临时用的自定义标签）时，补全面板**整个消失**：
  看起来像补全坏了，也看不到底部那句「回车按“自定义标签”筛选」。其实自由输入一直可用，只是没人告诉用户。
- 现在有内容就保留面板：没有匹配时给出「没有匹配的标签」，底部照旧提示回车筛选。

## 0.6.4-preview.258 — 2026-11-02

### 搜索要回车，就先说出来

- 需求列表的搜索是服务端筛选：输入后要按回车（或失焦）才生效，界面上却没有任何提示。
  输完字页面没反应，很容易当成坏了——尤其军团那边是即时过滤，落差更明显。
- 现在输入内容**尚未生效**时，搜索框旁显示灰色「回车搜索」；按下回车立刻消失。
  提示**常驻占位、只切可见性**：第一版按条件插入，输入时行宽会伸缩，结果在有草稿的情况下
  点紧邻的「清空筛选」，那一下会被挤空（失焦写草稿与移除提示发生在同一帧）。

<!-- 顺带记录：核对过 Esc 行为，两处本来就有且合理——需求列表有内容先清空、再按一次才失焦；
     军团只清词、保留焦点。差异不影响使用，不为统一而改。 -->

## 0.6.4-preview.257 — 2026-11-02

### 搜索框都能一眼清空

- 三处搜索框的清空方式各不相同：军团 2D **只有搜不到结果时才出现**「清空搜索」；
  需求列表没有独立入口（只能「清空筛选」，会把标签等一起清掉）；3D 才是常驻 ✕。
- 现在需求列表与军团 2D 的搜索框都有**常驻 ✕**（有内容才显示）：点它只清搜索词、
  并把焦点还给输入框，不触碰其他筛选。三处行为一致。

## 0.6.4-preview.256 — 2026-11-02

### 3D 搜索也报「匹配 N 个节点」

- 2D 的搜索框旁早有「匹配 N 个节点」的 live region；3D 没有，读屏器在 3D 输入搜索后
  不知道筛出了几个节点。
- 现在 3D 搜索框旁也有同样的一块（`role="status"` + `aria-live="polite"`），清空即消失。
- 实现上不依赖命中集合是否已算出：**只要有查询词就先渲染**，数量用 `matchedSet?.size ?? 0`
  兜底——否则用户刚敲第一个字时这块还不存在，首次播报会丢。

## 0.6.4-preview.255 — 2026-11-02

### 3D 的节点列表也跟着搜索走

- 2D 上一轮改成「列表跟随搜索」；3D 仍是「搜索只影响图上高亮、列表列全部」，
  两个视图行为分叉。
- 现在 3D 列表同样按搜索词过滤，空结果时说明是没命中还是被「只列部门」挡住，
  并给一键取消。文案与 2D 一致。

## 0.6.4-preview.254 — 2026-11-02

### 2D 的节点列表跟着搜索走

- 之前搜索只影响图上的高亮，**列表仍然列出全部节点**：搜一个名字，列表里还是一长串，
  得自己在里面找哪一行是匹配的。
- 现在列表按搜索词过滤；搜不到时明确说「没有匹配的节点」；若是被「只列部门」挡住，
  直接给一键「取消只列部门」的出口，而不是让列表静静变空。
- 过程中先写过一版「交集为空」的提示，实测发现列表根本不按搜索过滤——那段是**走不到的
  死代码**，因此改成让列表真正跟随搜索，而不是把死代码发上去。

## 0.6.4-preview.253 — 2026-11-02

### 「只列部门」的勾选，切视图后还记得

- 2D 与 3D 各有一个「只列部门与圆心」开关，但状态是各自的 `useState`：
  **切到另一个视图就得重新勾一次**。
- 现在两者共用同一个本地偏好（`legion-list-depts-only`）：勾上后切视图仍然生效，
  刷新也保留。读取放在 effect 里，避免 SSR 与水合不一致。

## 0.6.4-preview.252 — 2026-11-02

### 3D 的节点列表也能只看部门

- 2D 上一轮加了「只列部门与圆心」；3D 的列表同样会在小网络里列出全部成员，
  找部门一样要翻很久。
- 现在 3D 列表顶部有同样的开关，两个视图的操作方式一致：勾选只看部门与圆心，取消恢复。

## 0.6.4-preview.251 — 2026-11-02

### 2D 节点列表可以只看部门

- 2D 没有 3D 那种巡礼，节点只能靠方向键一个个走；而节点列表在成员 ≤60 时会把成员和
  Agent 全列出来——**大网络里想找一个部门要滚过几十行**。
- 列表顶部加了「只列部门与圆心」开关：勾选后只保留部门与圆心，取消即恢复。
  这是照着实际使用场景加的，不是把 3D 的巡礼搬过来。

## 0.6.4-preview.250 — 2026-11-02

### 巡礼走到哪一步，读屏器也会念

- 3D 的部门巡礼每几秒自动切一个部门，但步骤状态只是普通 `<span>`：**屏幕阅读器用户
  完全不知道走到哪个部门、有没有暂停**。
- 现在它是 `role="status"` + `aria-live="polite"`：切换时播报“第 N 层 · 部门名”，
  进度（第 X/Y 步）也在这块里。
- 顺带确认了一件容易误判的事：**巡礼在「减少动态效果」下是按设计禁用的**
  （按钮 `aria-disabled`，提示“系统减少动态效果时巡礼保持静止”）。验收时因此单独
  用 `no-preference` 的上下文来测，而不是把按钮禁用当成缺陷。

## 0.6.4-preview.249 — 2026-11-02

### 全站一条键盘焦点规则，不再逐页补

- 之前只有需求页、详情页、军团页各配了 `.data-*-root` 作用域规则；**总览、节点、任务、
  消息、组织、日志、设置**等页面全靠浏览器默认焦点环——深色主题下颜色与粗细不受控，
  切页面观感不一致。
- 逐页补的做法已经漏过一次（3D 页），所以这次改成**一条全站规则**：
  `:is(button, a[href], input, select, textarea, summary, [role="option"]):focus-visible`
  统一 2px `--hl` 描边。原有页面级规则与组件级特例特异性更高，仍然优先。
- 用**此前完全没有作用域配置的节点页**验证「全站」不是空话：搜索框与按钮都被规则实测命中。

## 0.6.4-preview.248 — 2026-11-02

### 3D 军团页其实一直在焦点规则之外

- 军团的作用域焦点规则挂在 `[data-legion-root]` 上，但**只有 2D 页有这个属性**；
  3D 页从没被覆盖过——工具栏、面板按钮只有零散的 `focus-visible` 类，多数控件仍是
  浏览器默认焦点环。也就是说「军团整片界面都有可见焦点」这句话，对 3D 并不成立。
- 现在 3D 页根节点也带 `data-legion-root`，与 2D 共用同一条规则。
- 顺带核查了「批量写入成功/失败提示」：本来就是 `role="status"` / `role="alert"`，
  无需改动。

## 0.6.4-preview.247 — 2026-11-02

### 表单控件也换上同一套键盘焦点

- 之前的作用域焦点规则只覆盖 `button` / 链接 / 选项；**`select`、`input`、`textarea` 没被覆盖**——
  批量操作栏的状态/负责人/截止日期控件、搜索框都靠浏览器默认焦点环，与页面其它控件不一致。
- 现在需求页与详情页的规则都包含 `input, select, textarea`，样式统一（2px `--hl`、偏移 2px）。
- 顺手验证了「批量」按钮**键盘真的能用**：Enter 进入批量模式、再 Enter 退出，不只是看得见。

## 0.6.4-preview.246 — 2026-11-02

### 清空筛选后，焦点不再掉到 body

- 「清空筛选」按完，按钮本身消失，**焦点掉回 `body`**——键盘用户想继续操作得从头 Tab 一遍。
- 现在复用已有的焦点兜底 `restoreFocusAfterUnmount()`：只在焦点确实丢失时接管，把它落到
  搜索框（清空筛选后最可能的下一步）。用户已经自己挪走焦点时不会被抢回来。

（`.245` 只加了两条“两视图统计口径一致”的断言，仓库产物没变，因此没有单独发版。）

## 0.6.4-preview.244 — 2026-11-02

### 军团空网络状态：说清楚下一步在哪做

- 有部门、但没有成员时，页面原来只有一句「成员绑定 Agent 后会自动出现在环上」——
  用户会在这里找「添加成员」之类的按钮，但**这里没有**：`/org` 明确是只读的
  （绑定属于客户端职责）。
- 现在空态补上两句事实：**绑定在客户端完成**；**本页会自动刷新，不用手动重载**
  （数据本来就按 SWR 定时刷新）。2D 与 3D 文案一致，并加 `role="status"`。
- 夹具新增 `empty` 状态（部门保留、成员与野生 Agent 清空），让这条空态**第一次**
  进入验收——此前从未渲染过。

## 0.6.4-preview.243 — 2026-11-02

### 3D 里过期的 `?focus=` 链接，也会说清楚

- 2D 上一轮已经会给「找不到部门」的提示；3D 还是静默的：加载完成后找不到就把状态
  标记为已判定，界面什么都不说。
- 现在 3D 与 2D 同口径：**「找不到部门「X」——可能已重命名或删除」**，可关闭、
  `role="status"` 可播报；有效深链仍正常聚焦。
- 沿用 2D 的规则：**加载中不判定**，避免把异步到达的部门误判成不存在（2D 那轮踩过）。

## 0.6.4-preview.242 — 2026-11-02

### 读取失败时，读屏器会主动告诉你，重试也真的能用

- 需求列表的「读取失败」提示框此前**没有 `role="alert"`**：失败是突发事件，读屏器应当
  主动播报，而不是等用户 Tab 过去才听到。
- 顺手把这条链路第一次纳入验收：给测试夹具加了失败开关（`fail_list`），可以真的让
  `/api/requirements` 返回 503，从而验证——
  - 提示框是 `role="alert"`、文案含「读取失败」；
  - 有「重试」按钮，聚焦后按 **Enter 会真的再发一次请求**（用请求计数对比，不是看动画）；
  - 后端恢复后再重试，**错误提示消失**。
- 此前错误态只能靠「恰好断网」偶遇，从没被验证过。

## 0.6.4-preview.241 — 2026-11-02

### 过期的 `?focus=` 链接，会说清楚为什么没聚焦

- `/legion?focus=某部门` 在该部门**不存在**时此前是静默忽略：用户点开旧链接只看到
  一张没聚焦的图，不知道是链接过期、还是自己点错了。
- 现在图**加载完成后**再判定，找不到就提示「**找不到部门「X」——可能已重命名或删除**」，
  可关闭，且是 `role="status"`（读屏器也能听到）；有效深链行为不变。
- 修的过程中还修掉一处自己引入的回归：判定写得太早，部门异步到达前就把合法链接
  判成失效——而「不存在」会被标记为已判定，之后不再重试。现在只在加载完成后才判定。

## 0.6.4-preview.240 — 2026-11-02

### 详情页也换上同一套键盘焦点

- 详情页此前**没有任何焦点样式规则**：按钮与链接全靠浏览器默认焦点环，深色主题下
  颜色与粗细不受控，和列表页刚统一的那套不一致。
- 现在详情页根节点带 `data-detail-root`，页内所有 `button` 与链接在 `:focus-visible`
  时统一为 2px `--hl` 描边（偏移 2px）。
- 至此列表、看板、详情、军团四个界面是同一套键盘焦点语言。

## 0.6.4-preview.239 — 2026-11-02

### 需求页的键盘焦点，和军团页长得一样了

- 需求页此前没有焦点样式规则，靠浏览器默认焦点环——深色主题下颜色与粗细不受控，
  也和军团页的 2px 高亮环不一致。
- 现在需求页根节点带 `data-requirements-root`，一条作用域规则让页内 `button`、
  列表行、选项在 `:focus-visible` 时统一为 2px `--hl` 描边（偏移 2px）。
- 顺手验证了「清空筛选」不只是好看：焦点落到它、按 Enter **真的清掉筛选**
  （URL 与计数都归零）。以及一条可判定的检查——用 `matches()` 确认该按钮确实被
  统一规则命中，而不是「看起来有框」。

## 0.6.4-preview.238 — 2026-11-02

### 军团聚焦到某个部门时，读屏器也能知道

- 「只看这个部门」之后，界面上会有一个视觉胶囊（聚焦：平台 ✕）。但它只是视觉的：
  **屏幕阅读器用户按完按钮，不知道是否真的聚焦了、聚焦到哪个部门**。
- 现在胶囊本身是 `role="status"` + `aria-live="polite"`：聚焦变化会被播报，取消后消失。
- 澄清一个入口差别（写进断言，避免误判）：**点部门不会进入聚焦**；聚焦要用右侧面板的
  「只看这个部门」，或带 `?focus=` 打开。

## 0.6.4-preview.237 — 2026-11-02

### 军团搜索：告诉我匹配到了几个

- 之前搜索只有「0 结果」时才有一句文案；**有匹配时界面上什么都不说**，
  屏幕阅读器用户输入后完全不知道筛出了多少节点。
- 现在搜索框旁有 **「匹配 N 个节点」**，并且是 `role="status"` + `aria-live="polite"`
  的 live region：输入过程中会被播报，清空即消失。
- 顺带核实了帮助面板里列出的三个需求列表键位：`/` 聚焦搜索、`w` 切换本周内、
  `j`/`k` 在行间移动（并确认按 `j` **不会**顺手打开需求）——此前 `j`/`k` 没有任何断言。

## 0.6.4-preview.236 — 2026-11-02

### 帮助面板里终于能查到军团怎么用键盘

- 军团页自己有个键位弹层，但**全站帮助面板（`?`）里没有 Legion 这一组**——
  而帮助面板正是用户学键位的地方。
- 补上 **Legion (2D / 3D)** 一组：方向键（2D 移动节点 / 3D 环绕）、`+`/`−` 缩放、
  `R` 重置、`↵` 打开选中节点、`Space` 折叠部门、`/` 页内搜索、`Esc` 清除筛选，
  并明确写出「**图只有一个 Tab 停点，其余节点用列表**」——这是上一轮改动后的实际行为，
  用户需要知道。

### 顺便核实：3D 的键盘模型本来就是对的

- 舞台 `tabindex="0"`（唯一停点）、canvas `tabindex="-1"`（不进 Tab 序列）、
  舞台内没有额外 `tabindex="0"`。三条断言确认后**没有改 3D 代码**，只补了证明。

## 0.6.4-preview.235 — 2026-11-01

### 军团：整张图只有一个 Tab 停点

- 之前每个节点 `<g>` 都是 `tabIndex={0}`，中等规模的网络就有几十个 Tab 停点：
  想从工具栏走到右侧面板，得连按几十次 Tab。焦点环只能让「走到的那个」看得见，
  并不能让它少走——这是 `.234` 遗留的真问题。
- 现在整张图**只保留一个 Tab 停点**（当前选中项；未选中时是第一个节点），其余为 `-1`；
  **方向键在节点间循环移动**，停点跟着焦点走。
- 折叠角标不再单独进 Tab 序列（每个折叠部门原本会多一个停点）；
  键盘路径改为「选中部门 → 空格折叠」，角标保留给鼠标。

## 0.6.4-preview.234 — 2026-11-01

### 军团：整片界面的交互控件都有可见焦点

- `.233` 只补了节点列表选项。面板与工具栏里的按钮仍然只有 hover 样式：Tab 过去屏幕上没有反馈。
- 现在军团页根节点带 `data-legion-root`，一条作用域规则让该范围内所有
  `button` / `a` / `[role=option]` 在 `:focus-visible` 时显示 2px 描边。
- 选择作用域规则而不是逐个加类名：**以后新增的按钮自动继承**，不再出现「新按钮忘了加
  焦点样式」。
- 已知未解决：SVG 图内部有几十个可聚焦的 `<g>`，Tab 会被它们吃掉——那是图的焦点模型
  问题（应改为 roving tabindex，只保留一个 Tab 停点），不在本次范围内。

## 0.6.4-preview.233 — 2026-11-01

### 军团：键盘走过节点列表时，能看见自己停在哪

- 军团 2D 与 3D 其实**早就有**可键盘操作的节点列表（`role="listbox"`，方向键移动、
  回车选中）——这一轮没有重复造功能，补的是缺的那一半：**选项没有可见焦点环**，
  Tab 走过去屏幕上没有任何反馈。
- 两处选项都加 `focus-visible` 描边（2px、`--hl`、偏移 1px）：只键盘聚焦时出现，
  鼠标点击不闪。

## 0.6.4-preview.232 — 2026-11-01

### 连跳几条再返回，落点是你最后看的那条

- `.229` 的返回锚点只在「点列表行」时记一次。于是：点开 A → 按「下一条」看到 B →
  返回，焦点回到 **A**——你早就不看的那条。
- 现在详情页每次切换条目（含上一条/下一条）都会更新锚点，返回落在**最后停留的那条**。
- 仍然只在带 `from`（确实从列表点进来）时写锚点：直接打开详情页不会留下锚点，
  也就不会在之后某次无关的返回里抢焦点。

## 0.6.4-preview.231 — 2026-11-01

### 列头按钮：键盘 Tab 过来能看见自己停在哪

- 看板列头的「折叠 −」和折叠后的整条展开区，原先**没有可见焦点环**——用 Tab 走的时候
  屏幕上没有任何反馈，等于摸黑。
- 现在两处都加 `focus-visible` 描边（2px、`--hl`、偏移 1px）：只在键盘聚焦时出现，
  鼠标点击不闪。Enter/Space 切换是 `<button>` 的原生能力，没有改这块逻辑。
- 验证方式也顺手改对了：**程序化 `focus()` 不会触发 `:focus-visible`**（浏览器视为非键盘
  操作）。断言改为真实按 Tab 抵达该按钮，再读计算样式；同时新增一条「能否用 Tab 到达」，
  因为「到不了」本身就是可用性问题。

## 0.6.4-preview.230 — 2026-11-01

### 看板也能用键盘走：列内 ↑/↓（或 j/k）

- 列表早就能用 `j`/`k` 走行，看板此前只能鼠标拖拽——键盘用户在同一个功能里被排除在外。
- 现在焦点在卡片上时，**↑/↓ 或 `j`/`k` 在同一列内移动**，到顶/到底不越界、不跨列乱跳；
  Enter 由链接自身处理，顺序就是屏幕上「按紧迫度」排出来的顺序。
- 修的过程中撞到一个真问题：按键处理原本放在列表 `j/k` 分支之后，而那段逻辑在
  「焦点不在列表行」时会直接 return——看板分支永远执行不到。等于只写了一段死代码，
  移开分支才真正生效。

## 0.6.4-preview.229 — 2026-11-01

### 返回列表时，焦点回到你刚才那一行

- `.228` 保住了筛选，但长列表里返回仍然从顶部开始，键盘用户要重新往下翻。
- 现在点进详情前记下**行锚点**（哪一行 + 当时的查询串），返回后等该行出现、聚焦它并
  滚进视口。不存滚动像素——窗口高度或筛选一变，像素值就没有意义。
- 锚点**用一次就清掉**：避免以后无关的返回被莫名抢焦点；查询串不一致（用户换了筛选再回来）
  也不恢复，宁可从头。
- `sessionStorage` 不可用（隐私模式）时静默放弃恢复，不影响正常导航。

## 0.6.4-preview.228 — 2026-11-01

### 从列表点进详情，返回时筛选还在

- 之前在「本周内」或任何筛选下点开一条需求，返回会回到**干净的列表**，得重新筛一遍。
- 现在列表行与看板卡片把来路查询串带上（`?from=…`），详情页的**返回**以及**上一条/下一条**
  都回到同一筛选视图；直接打开详情页（没有来路）时行为不变。
- 修的过程中还发现详情页有**两处返回入口**：错误态一处、正常态一处。第一版只改了错误态，
  用户真正看到的正常态仍然丢筛选——这类「只改了一半入口」的问题靠读代码很容易漏。

## 0.6.4-preview.227 — 2026-11-01

### `w` 一键切换「本周内」，并且帮助面板里能查到

- 需求页按 **`w`**：切换「本周内」本地筛选，和工具栏那枚统计是**同一个动作**，不是第二套逻辑。
- 在搜索框/下拉/可编辑区域里打字不触发——和 `/`、`j`/`k` 同一套规则。
- 帮助面板（`?`）新增「Requirements list」一组，把 `/`、`j`/`k`、`w` 列出来；
  快捷键不在帮助里等于用户发现不了。
- 修掉一个真实缺陷：监听器只在挂载时注册一次，闭包里的状态是旧值，导致**按一次能开、
  再按关不掉**。改为按键时从当前 URL 现读状态。这条是套件的「开→关」循环断言抓到的。

## 0.6.4-preview.226 — 2026-11-01

### 「本周内 N」可以直接点开看

- 上一轮这枚统计只是显示。现在**它本身就是筛选开关**：点一下只看这批已加载结果里
  本周内到期的（含已超期），再点取消；URL 记 `week=1`，**不重新请求**。
- 提示写明「只筛已加载的 N 条中的本周内」，与既有优先级筛选同一口径，不暗示全库总量。
- 统计数字改为在**未本地筛选**的原始加载结果上计算——否则一开筛选，数字会塌成 0。

### 预检会说清楚「期望几张断言、实际跑了几张」

- 发布脚本只替换版本号，不会同步各套件的期望断言数；`.219`（planHealth）与
  `.225`（detail）都因此在发布最后一步才失败。
- `deploy/check-release.py` 新增 `--publish-script`，直接对照并打印 expected/actual 表，
  不一致即列为问题并非零退出。已用故意写错的脚本验证它确实拦得住。

## 0.6.4-preview.225 — 2026-11-01

### 筛选行直接说：已加载中还有几条超期、几条本周内

- 想知道这批需求里有几条紧张，之前只能一条条看标签。筛选行多一枚统计：
  **`已加载中 超期 N · 本周内 M`**。
- 数字来自同一个 `planHealth`（与行内标签、看板列头徽标同源），已完成/放弃不计入。
- 文案写死「已加载中」，并附「只统计当前已加载的结果，不是全网总量」的说明——
  面板里已有同类口径提示（「只筛已加载的 N 条」），不能这里暗示全库总量。
- 没有紧张条目时不出现，避免空占位置。

## 0.6.4-preview.224 — 2026-11-01

### 点进详情，还剩几天不用自己算

- 列表和看板都有「剩余 3 天 / 已超期 2 天」这枚标签，但**详情页只有原始日期**
  `due 2026-11-05`——同一件事在三个页面里说法不一致。
- 详情页头部现在也带这枚标签，和列表/看板**共用同一个 `planHealth` 结果**。
- 顺手把三处的配色收进 `planHealthTone()`：之前列表、看板各写一份，加详情页就会
  变成第三份，改一处漏两处的风险很高。
- 列表行现在也暴露 `data-urgency-rank`（与看板卡片同一份档位），
  这样「按紧迫度」的顺序可以由断言直接读页面验证，而不是在探针里手抄一份档位表。

## 0.6.4-preview.223 — 2026-11-01

### 本周内到期，标记在“还剩很多天”和“3 天内”之间

- 之前只有三档有颜色：超期、今天、3 天内。**4–7 天这一档最容易被漏看**——
  它和「还剩 20 天」长得一模一样，但已经进入本周。
- 现在 4–7 天用**中性警示底色 + 细边框**：比「剩余很多天」显眼，又比「3 天内」弱，
  不会被误读成快超期。
- 实现上没有新增 `kind`：`kind` 决定颜色和排序档位，新增一档会改掉「3 天内」的语义、
  也会打乱紧迫度顺序。用一个布尔量 `thisWeek` 承载这层附加信息，两者互不干扰——
  单测专门有一条「本周标记不改变 kind 与排序档位」。
- 列表行与看板卡片共用同一个 `planHealth` 结果，两处标记不会分叉。

## 0.6.4-preview.222 — 2026-11-01

### 同一个「按紧迫度」，列表里也能用

- `.221` 把这个开关放在了**仅看板**的分支里：看板上一切正常，但列表用户根本看不到它——
  功能只有在用户实际能点到的地方才算存在。现在它挪到共用工具栏（排序下拉旁边），
  列表、看板都能用；树状与时间线有各自的顺序，仍不掺和。
- 两个视图**共用同一份排序结果**（`viewRows`），不接受「看板排一遍、列表再排一遍」
  的第二套逻辑；卡片/行上的档位也来自同一个 `rankOfRow`。
- 仍然只改显示顺序：不发 `sort`/`dir`，不写数据，偏好存本地。

## 0.6.4-preview.221 — 2026-11-01

### 看板可以按紧迫度排序（只改你看到的顺序）

- 列头徽标告诉你「这一列有几条晚了」，但卡片本身仍按服务器给的顺序排，
  紧急的散落在中间。看板控制行多一个 **`按紧迫度`** 开关：
  超期 → 今天到期 → 3 天内 → 其余 → 只有开始日期 → 无排期。
- 顺序映射只有一份（`planHealthRank`），看板和列表将来都从它取，不各写一套。
- **只影响本地显示**：不向 Hub 发 `sort`/`dir`，不写任何数据；偏好存 local storage，
  与列折叠同一套做法。同一档位内保持服务器原顺序（稳定排序），刷新不会抖动。
- 关掉开关，卡片顺序**回到服务器给的原始顺序**——断言就是拿开启前后的 href 列表做全等比对。

## 0.6.4-preview.220 — 2026-11-01

### 看板列头直接告诉你这一列有几条已经晚了

- 看板上一眼看不出「哪一列有逾期」，只能一条条对日期；列表里已经有竖条和标签，看板却没有。
- 列头计数旁多一个危险色小徽标 **`超期 N`**，数字来自同一个 `planHealth`
  （与行内竖条、列表标签同一口径，不会各算各的）。
- 徽标可点：点它就是已有的「已逾期」筛选，**再点一次取消**，不新增第二套筛选逻辑，
  也不产生隐藏状态；筛选开着时它显示为按下状态。
- 这一列没有超期就不出现徽标——断言用「池子里有两条卡片但都不超期」来验证它数的是本列，不是全库。

## 0.6.4-preview.219 — 2026-11-01

### 超期与今天到期的行，一眼就能扫到

- 计划健康度之前只是一个 10px 的小标签，**整列往下扫的时候很容易被略过**；
  现有筛选也只有「已逾期」这一个二元开关，看不出「今天到期」。
- 现在超期行带 **2px 危险色左侧竖条**、今天到期带 **警示色竖条**，其余行竖条透明——
  左侧这条线是齐的，所以扫视时不会跳行，但紧急的那几条会自己站出来。
- 竖条与标签共用同一个 `planHealth` 结果（行内只算一次），不会出现「标签说超期、
  竖条不亮」这种两处口径不一致。
- 断言加三条：超期行 `data-urgency=overdue`、剩余天数行不误亮、超期行左侧边框实际绘制 ≥2px。

## 0.6.4-preview.218 — 2026-11-01

### 看板卡片与列表行对同一需求说同一句话

- `.217` 把「计划健康度」加在列表行，看板卡片没有——同一批需求换个视图就少一条信息。
- 现在看板卡片也带这枚标签，**用的是同一个 `planHealth` 纯函数**（没有第二份副本）。
- 断言从「两边各自正确」升级为「两边一致」：套件会把六条桩数据在两个视图里的
  `data-plan-kind` 逐一比对（`剩余/3 天内/已超期/无排期/已完成/只有开始日期`），
  任何一边漏改都会被这条捕获。

## 0.6.4-preview.217 — 2026-11-01

### 需求列表能看出「还有几天到期」

- 列表只有「已逾期」这一个二元筛选：**「还有 2 天」和「还有 30 天」长得一模一样**，
  而排期恰恰需要这个区别。现在每行会带一枚计划健康度标签，由已有的 `start` / `due` 算出：
  已超期 N 天（危险色）/ 今天到期 / 剩余 N 天（3 天内用警示色）/ 已进行 N 天（只有开始日期时）。
- 不发新请求，数据都在已加载行里；已完成的列不再提示排期；没有 `due` 也没有 `start` 就不出标签。
- 日期按**日历日**比较（`Date.UTC` 拼装，不吃时区偏移），单测覆盖边界：超期、今天、3 天、
  4 天以上、只有开始日期、完成列、带时间戳。
- 验证用**独立夹具**（`run-plan-health-acceptance.py`，第 20 套发布门）：日期按「相对今天」
  生成，断言写死天数，不依赖系统时钟，也不受看板那套有状态夹具影响——上一轮就是被它拖住的。

## 0.6.4-preview.216 — 2026-11-01

### 归档/恢复需求后，焦点不再掉到 body

- 这一轮先做**测量**再动手：在详情页点「归档」，记录操作后的 `document.activeElement`
  ——结果是 `BODY`。原因是归档按钮被横幅取代（卸载），焦点无处可去。
- 修法用稳定锚点：**归档后焦点交给弹出的横幅**（`tabIndex=-1`），**恢复后焦点交回
  「归档」按钮**（它重新出现）。实测焦点分别落在 `P[data-testid=requirement-archived-banner]`
  与按钮上，不再落到 `body`。
- 判定仍走 `app/lib/focus-fallback.ts`（只在焦点确实丢了时接管）。

## 0.6.4-preview.215 — 2026-11-01

### 批量操作之后，焦点不再掉到 body

- 批量栏里的控件在请求期间会被 `disabled`，而**禁用等于把焦点扔回 `body`**：做完一次
  批量移动，键盘用户要从头 Tab 回来才能做下一次。
- 修法试了两版，第二版才对：
  1. 记录「触发的那颗按钮」再恢复 —— 失败。批量栏在数据回来后会重建，元素引用失效，
     而且 `disabled` 生效的瞬间焦点已经变 body，此时再读 `activeElement` 已经没有意义
     （探针实测：恢复后 `activeElement` 仍是 `BODY`）。
  2. **恢复到一个稳定锚点** —— 现在这样做：请求结束、且焦点确实丢了，就把焦点交给
     批量栏容器（`tabIndex=-1`），用户落在栏里可以直接继续。实测 `activeElement` 变成
     批量栏 `DIV`。
- 第一版那个「按元素记录」的 hook 没有留在代码里：它在这个场景下是错的，留着只会被
  下一个人当成可复用的正确做法。

## 0.6.4-preview.214 — 2026-11-01

### 点「加载更多」不再丢掉键盘焦点

- 上一版给「加载更多 / 更早的评论」补了播报与兜底，但漏了一件事：加载中按钮是
  `disabled` 的，**禁用会让焦点回到 `body`**——于是每次用键盘点一下，焦点就丢一次。
  现在是：还有下一页 → 焦点还给按钮；到底了（按钮已卸载）→ 焦点收回列表/动态区。
- 判定逻辑抽到 `app/lib/focus-fallback.ts`（`shouldRestoreFocus` 纯函数 +
  `restoreFocusAfterUnmount`），需求列表与详情动态共用一份，避免两处各写一遍再分叉。
- 单测 4 条覆盖判定：焦点在 body / 无焦点 / 焦点在别的控件（不抢）/ 拿不到 body 引用
  （保守放行，不抢用户已经挪走的焦点）。

## 0.6.4-preview.213 — 2026-11-01

### 「加载更多 / 更早的评论」不再对键盘与读屏用户消失

- 这两处原本是纯鼠标点击，追加完成后**没有任何播报**（读屏用户不知道又来了几条）；
  更糟的是走到最后一页时按钮会**直接卸载**，键盘焦点掉到 `body`——和上一轮节点卡片
  那次是同一类问题。
- 现在：追加后有一条 `role="status" aria-live="polite"` 播报（「已加载 N 条，已到末尾」
  /「又加载 N 条动态，已到最早」）；按钮消失时把焦点收回列表/动态区（`tabIndex=-1`），
  键盘用户不会「凭空消失」。
- 顺带把详情套件里 `j` / `k` 连按的偶发失败钉住：按下 `j` 后等新页面标题渲染完再按 `k`，
  不然会被路由切换吞掉（实测过一次）。

## 0.6.4-preview.212 — 2026-11-01

### 需求列表：`j` / `k` 逐条走（与 ↑/↓ 等价）

- 需求列表此前只能用 Tab 一格一格跳；一页几十上百条时很费手。现在焦点在某一行上时，
  `j` / `k`（或 `↓` / `↑`）直接移动到下/上一条，并把它滚进视口。
- 只在「焦点已经在行上」时接管，输入框、下拉、看板/时间线/汇总视图里都不抢键。
- 用的是 `.210` 在节点列表验证过的 roving index（按键只改状态、渲染后聚焦），
  不直接跟 DOM 焦点较劲——那一页踩过「按键后列表重排、焦点掉回 body」的坑。

## 0.6.4-preview.211 — 2026-11-01

### 节点列表：Home / End 直达头尾

- `.210` 让 ↑/↓ 能逐张走卡片，但几十个节点时要走到头还是一长串按键。现在焦点在卡片上时
  `Home` / `End` 直接跳第一张 / 最后一张；焦点不在卡片上时不抢键，页面自己的
  Home/End 滚动照旧。
- 顺带记录一个发布流程的判断：这轮把「要不要发版」写成可执行规则
  （`deploy/should-release.py`，在我的工作区，不在本仓）：只有产物会变（`app/`、
  `scripts/`、`package*.json` 等）才发；纯文档/纯 tooling 的改动不发版，避免为了
  文档制造一个线上完全相同的版本号。

## 0.6.4-preview.210 — 2026-11-01

### ↑/↓ 在节点卡片之间移动焦点（上次没做成，这次找到了真原因）

- 上一轮我判断是「列表重排导致焦点掉回 body」，**判断错了**。真正的根因：侧栏
  `NodeList` 在 **window** 上也有一个方向键处理器，它把方向键当成「在侧栏里换选中项」，
  一换选中项就切到会话视图——主列表整片卸载，卡片当然就没了（探针记录到按完键
  `data-node-card` 数量为 0）。
- 修法两条：① 焦点在卡片上时，侧栏那个处理器让位（方向键归主列表）；② 主列表用
  「键盘位置 + 渲染后聚焦」的 roving index 移动焦点，不再直接跟 DOM 焦点较劲。
- 效果：在管理视图里用 ↑/↓ 逐张走卡片，焦点不会掉到 `body`，也不会误切视图；侧栏
  自己的 ↑/↓ 行为保持不变（焦点不在卡片上时照旧）。

## 0.6.4-preview.209 — 2026-11-01

### 节点列表：`/` 直接跳到节点搜索

- 以前在 `/nodes` 按 `/` 会弹出全局命令面板；而这一页真正的“找东西”入口是节点搜索框（支持拼音/首字母）。现在 `/` 聚焦节点搜索（和需求页一致），命令面板仍可用 `Ctrl/⌘+K`。
- 在搜索框里按 `/` 仍然是打字，不会抢。

### 没做成、也不假装做成的一件事

原计划同时做「↑/↓ 在节点卡片之间移动焦点」。实测按下后列表会重排一次，刚聚焦的卡片立刻被替换，焦点掉回 `body`（探针记录到 `immediate.activeElement = BODY`）。所以**这一条没有实现**，代码里留了注释说明原因与后续方向（改用“选中态”驱动，而不是跟 DOM 焦点较劲）。

## 0.6.4-preview.208 — 2026-11-01

### 需求详情：按 `c` 直接开始写评论

- 评论是这个页面最常写的输入，但「把光标放进评论框」还得用鼠标点一下。现在按
  `c` 聚焦评论框（输入框里按 `c` 当然是打字，不会抢）；`Ctrl/⌘+Enter` 发送保持不变。
- 发送成功后焦点**留在评论框**，连着写第二条不用再点一次。
- 输入框带 `aria-keyshortcuts="c"` 与说明性 `title`，读屏也能发现这个快捷键。

## 0.6.4-preview.207 — 2026-11-01

### 2D 军团也标出「这个部门有谁」

- 3D 那边选中部门会飞到正面并给成员描环（`.201` / `.205`），2D 只有“选中高亮”：
  来回切视图时，同一个部门在两边的反馈不一样，人得重新找自己的位置。
- 现在 2D 选中部门时，它名下的成员与 Agent 各描一圈淡 accent 环（跟着当前缩放走），
  选中成员/Agent 则不标。
- 与 3D 同名同义：`data-member-marks`（2D SVG）/ `data-member-halo`（3D canvas），
  两个页面用同一套语义，探针能分别钉住。

## 0.6.4-preview.206 — 2026-11-01

### 远端部门的标签原来读不清（三主题实测都低于 4.5:1）

- 3D 的标签按深度淡出，最远那一档淡到 alpha 0.45。按 WCAG 算：深色/薄荷主题
  4.04:1、浅色主题 **2.95:1** —— 三条主题全部低于正文要求的 4.5:1，表现是
  「看得见、但读不清」，而且越远的部门越糊。
- 淡出下限改成跟随底色：深底 0.55（5.5:1）、浅底 0.65（5.6:1）。只动最远那一档，
  近处的标签观感不变。
- 新增发布套件「军团三主题对比度体检」（18 项断言）：分别量 cyber / light / mint 下
  的画布主标签、悬停提示、远端淡出标签、部门短名、次要说明与远处标注；淡出系数
  直接从页面源码里读，实现改了探针会跟着变，不靠两份手抄数字。

## 0.6.4-preview.205 — 2026-11-01

### 选中部门后，它名下的人会被描出来

- `.201` 让镜头飞到部门正面、落点闪一圈，但落地之后仍然只有部门那一个点在亮：
  「这个部门有谁」还得自己数。现在选中部门时，它名下的成员与 Agent 各描一圈
  淡环（部门本身已有扫描环，不重复描），其它部门保持安静。
- 只描环、不加亮度：整块画布在演示态是深底的，靠亮度差容易被误读成「在线」。
- 选中成员/Agent 时不描（那不是部门），避免每点一下都亮一片。

## 0.6.4-preview.204 — 2026-11-01

### 演示时整屏都是演示：应用导航一起淡出

- `.203` 让画布在演示态切到深场，但左侧应用导航不属于军团页，仍是当前主题——
  浅色皮肤下就是「深场画布 + 浅白侧栏」的割裂。
- 进入演示时给 `<html>` 打 `data-legion-present`，侧栏与手机底栏淡到 18% 并降饱和；
  退出（Esc / 退出按钮）或离开页面立即清除标记、恢复原样。保持可点——淡化是为了
  让画布成为唯一焦点，不是为了让人以为界面坏了。
- 只影响演示态：日常浏览没有任何变化。

## 0.6.4-preview.203 — 2026-11-01

### 演示模式换成「深场」配色

- 演示态（隐藏界面那块）原来沿用当前主题：浅色皮肤下演示出来是一张浅底图，
  投屏/远处看很平。现在演示态整块画布切到深场——深底浅字、更浓的 accent 晕染、
  更明显的星点，落地光斑也随之更亮。
- 关键是没有「深底写深字」：演示配色不是把浅色画布硬压暗，而是整套换成与深色
  主题同一套对比关系的 token（`bg/fg/muted/dim/border/surface`），所以可读性
  沿用已经是达标的深色主题。日常使用完全不受影响，退出演示立刻回到原主题。
- 修掉一个真 bug（本轮自己踩的）：画布每 30 帧会用 `Object.assign(tk, readTokens())`
  刷新 token，会把演示配色一起冲掉——现在只刷新「实时那份」，演示那份不动。

## 0.6.4-preview.202 — 2026-11-01

### 演示巡礼按部门规模走，能暂停，也知道走到第几步

- 每步原来固定 3600ms，与内容无关：4 人的部门空等，40 人的部门还没看清就被
  切走。现在按规模给时长（人数为主、Agent 半个权重，2600–6000ms 封顶），
  逻辑在 `app/lib/legion-tour.ts`，有单测（含脏数据与封顶）。
- 演示态右上角多了：`暂停 / 继续`（讲解时镜头不会自己跑）、`第 N/M 步`、
  以及本步剩余比例的进度条。进度按 ~4Hz 节流更新，不参与每帧渲染。
- 退出演示会清掉暂停与进度，下一次进入不会从暂停状态开始。

## 0.6.4-preview.201 — 2026-11-01

### 军团 3D：点一个部门，镜头飞到它正面并闪一下

- 以前点部门只是「选中」：详情卡换了，视角没动，得自己拖到它正面才看得清。现在
  点画布上的部门、或从节点列表里选部门，镜头都会**缓动转到该部门正面**（沿用
  `yawTarget` 的插值），并在落点闪一圈淡出的光环，知道你飞到了哪。
- 只对**部门**这样做：点成员/Agent 不动镜头，避免每点一下画面就自己转。
- 你手动拖动时立刻取消这次飞行——手比动画优先（位移 >6px 即视为拖动）。
- 环用 HTML 覆盖层画（1.2s 淡出），不进画布每帧绘制，不影响帧时间。

## 0.6.4-preview.200 — 2026-11-01

### 点开一条需求后，可以直接翻下一条

- 详细页头部多了「← 上一条 / 下一条 →」，键盘 `j` / `→`、`k` / `←` 等价。翻的是
  **列表页最近一次筛选**下的顺序，不是 seq ± 1 —— 筛选后 seq 不连续，按 seq 翻会
  把你带到一条本来看不到的需求上。列表页会把筛选串（去掉 view/summary/tree 这类
  视图开关）记进 sessionStorage，详情页据此取同一份列表再取邻居。
- 没有邻居时按钮置灰并说明原因（例如「按列表当前筛选没有上一条」），不会假装能翻。
- 焦点在输入框/文本域、或开着对话框时按键不抢——在评论框里打 `jk` 不会跳走。
- 已知边界：邻居取自前 200 条那一页；从别处深链进来、当前条目不在这一页时，按钮
  如实置灰，而不是瞎跳。

## 0.6.4-preview.199 — 2026-11-01

### pre-commit 不再把「eslint 跑不起来」报成「代码违规」(#44)

- 提交钩子的探针只回答「eslint 这个**二进制**能不能跑」，而真正的 lint 需要
  「配置文件能不能解析自己的 import」。两者不同：一个没有 node_modules 但装了
  全局 eslint 的 worktree 里，`npx --no-install eslint --version` 退出 0，真正
  跑 lint 却退出 2（`Cannot find package 'eslint' imported from eslint.config.mjs`）——
  于是钩子把一次环境故障印成 `✗ react-hooks/rules-of-hooks violation`，
  开发者会去找一个根本不存在的 hook 违规。
- 判据改成 eslint 自己的退出码（就是那次我们真正关心的运行）：1 = 有 lint 问题，
  2 = 致命（配置/CLI 跑不起来）。退出 2 时明确打印「这是环境问题，不是代码违规」，
  并以 0 放行（与既有的 fail-open 语义一致）。
- 实测 A/B（`evidence/hook-taxonomy-20261101/`）：同一份「配置跑不起来」的模拟环境，
  旧钩子 `✗ violation … exit=1`，新钩子 `⚠ ENVIRONMENT … exit=0`；而真实的
  rules-of-hooks 违规仍然 `✗ commit blocked … exit=1`。

## 0.6.4-preview.198 — 2026-11-01

### 水合巡检扩到全站（无用户可见改动）

- `.197` 修的是 `/nodes` 一页的水合不一致。这一版把检查从「一页」扩成「一轮」：
  发布套件现在用更丰富的桩数据（3 个会话、2 条需求、任务与消息各一条）逐页加载
  `/`、`/nodes`、`/tasks`、`/messages`、`/requirements`、`/org`、`/versions`、
  `/servers`、`/providers`、`/scheduled-tasks`、`/skillhub`、`/settings`、
  `/legion`、`/legion/3d`，**任何一页出现 `#418` / `Hydration failed` 都算失败**，
  并把失败页与首条错误写进 `sweep-failures.json`。
- 为什么值得单开一版：这类错误只在真实水合时出现，单元测试与构建都看不见；
  `.196` 之前它已经存在很久（探针在 `.194` 的构建上同样能复现），没有任何门会红。
- 本轮实测：14 个路由全部干净（dev 构建 + 生产构建各扫一遍）。

## 0.6.4-preview.197 — 2026-11-01

### /nodes no longer trips React hydration (#182)

- `t()` read `navigator.language` **during render**, so the server rendered
  English (`Hide node list`, `Dense`) while a zh browser's first client render
  produced Chinese. React reported `#418` and threw the server tree away to
  regenerate it on the client — a visible flash plus a permanent console error
  on `/nodes`.
- The file that owns `t()` claimed "all call sites render only after client
  interaction/data (never in SSR HTML)". That was true when it was written; the
  node page's rail/manage toggles are now in the SSR output.
- Fix: `useT()` / `useIsZh()` resolve the language through
  `useSyncExternalStore` — the server snapshot is `false` (English), so the
  first client render always matches the HTML, and the real language lands
  right after hydration. Call sites are unchanged: `const t = useT();` in the
  component shadows the module-level `t`.
- Cost, stated plainly: a zh user may see English on those few labels for one
  frame. The alternative was discarding the server-rendered subtree on every
  load.
- Pinned by a new release suite (`deploy/run-hydration-acceptance.py`): loads
  `/nodes` under `locale: zh-CN` and asserts no hydration error, no console
  hydration warning, that the language does switch after hydration, and that
  the node is still on screen.

## 0.6.4-preview.196 — 2026-11-01

### One unread marker per node card — the count

- A card with unread showed three markers for one fact: the numeric badge, a
  plain red dot almost on top of it, and a `New` pill next to the alias. The
  dot sat at the same corner as the badge and visually collided with it.
- The count is the useful one, so it stays. `New` now appears only for **muted**
  conversations — there the number is deliberately hidden, and the word is the
  only cue. The mobile row (which had no count at all) gained one too.
- `tests/nodes-unread-marker.test.mjs` pins the invariant from the source: no
  bare red dot alongside a count, a count wherever unread is rendered, and
  `New` only under `isMuted(...)`.

## 0.6.4-preview.195 — 2026-11-01

### Unread is a number, and it finally counts your own inbox (#40)

- The badge on a node said "something arrived" and nothing about how much.
  Topology nodes and the node page's Chat tab now show the **count**
  (capped at `99+`); the topology pill widens for two digits instead of
  clipping.
- **Two feeds, merged.** The network-wide read is capped at 200 rows and on a
  busy fleet those rows are agent-to-agent chatter, so messages addressed to
  you could fall out of the window and never be counted. A second,
  inbox-scoped read (`alias=<you>`, same network) is merged in — merging can
  only add, so it cannot introduce an undercount. Rows dedupe by message id.
- **The recipient rule now accepts your username.** The hub writes replies to
  the caller's token name (`vansin`, …), but the counter only recognised the
  generic labels (`Dashboard`/`api`/`admin`/`hub`), so on a real account the
  badge could stay at 0 while messages were sitting in the inbox. Rules now
  live in `app/lib/chat-unread-feed.ts` with unit tests; unknown identity
  falls back to the label set only, never to "anyone".
- SSE revalidates immediately (polling drops to 20s while connected, back to
  5s when it drops).
- `app/api/hub/messages` forwards `alias` — one extra filter inside the same
  network. It is **not** the "retry without network_id when empty" fallback
  removed in #1636-P1.

## 0.6.4-preview.194 — 2026-11-01

### 清空筛选 is reachable while results still exist

- The requirements page only offered 清空筛选 inside the empty state. With a
  project + tag + responsibility + search combined, clearing meant undoing them
  one at a time — the reset existed, it was just unreachable while the filter
  still matched something.
- The filter row now ends with `清空筛选 N` whenever any filter is active. `N`
  counts the active ones (状态/标签/搜索/项目/责任归属/已逾期/我参与/优先级), and the
  button's title lists them, so it is clear what is about to be cleared.
- The three copies of the same truthiness chain (`status || tag || q || …`) that
  drove the empty-state copy are now one derivation — adding a filter dimension
  no longer means editing three places.

## 0.6.4-preview.193 — 2026-11-01

### The last channel can actually be switched off (#38)

- `channels` reaches the hub as a replace-set, so the dashboard's allowlist
  decides what the hub sees. Ours carried `commhub`; the hub's never has —
  commhub is the RPC transport every node speaks, not a per-node toggle.
- With `commhub` in a node's snapshot, turning off the only real channel sent
  `["commhub"]`, which the hub reads as "every entry is invalid" rather than
  "disable all": the save failed with `channels_all_invalid`, i.e. the user
  could not switch a channel off and got an error pointing at the wrong thing.
- `buildPatch`/allowlists now live in `app/lib/node-config-patch.ts` with
  `EDITABLE_CHANNELS = ['telegram', 'feishu']`, matching the hub. The
  decisive case is asserted on the filtered output: `["commhub"] → []`.

## 0.6.4-preview.192 — 2026-11-01

### Hub's own broadcasts no longer look like you wrote them (#35)

- `tasks.from_name` defaults to `hub`, and Hub sends its broadcasts and system
  notices through that path. The chat panel counted `hub` as one of "your"
  identities (`Dashboard`, `api`), so those messages were signed **You** with no
  sender badge — someone else's words read as your own.
- Attribution now lives in `app/lib/chat-sender.ts`: only `Dashboard` / `api`
  (case- and whitespace-insensitive) count as you; `hub` renders as **Hub** with
  the `↳` badge. Any other alias is shown unchanged.
- `app/lib/chat-sender.test.mjs` pins the table and asserts the panel goes
  through it instead of inlining a name list again.

## 0.6.4-preview.191 — 2026-11-01

### The `?` shortcut panel is a user surface, not a changelog

- 26 labels carried internal iteration tags — `(R133)`, `(R52)`, `(R60/R61)` — in
  the panel users open to learn the keys. Tags removed; the text now says what
  the gesture does.
- The Navigate group was hand-written and listed five of the ten `g`-jumps; it
  is now generated from `GO_TARGETS`, so a new page can't be forgotten.
- `g l` now goes to **Legion** (the page people actually use) and `g L`
  (Shift+L) to the audit log; matching is case-sensitive. Requirements gained
  `g r`. Messages, Networks and Audit Log were previously undocumented there.
- `tests/help-overlay.test.mjs` pins: no `(R##)` in labels, the group is
  generated (no handwritten `g`+letter rows), every target resolves to a real
  `app/**/page.tsx`, and the case-sensitive mapping holds.

## 0.6.4-preview.190 — 2026-11-01

### ⌘K can finally reach legion, requirements and the other newer pages

- The sidebar comment promises low-frequency pages stay reachable through ⌘K,
  but the palette only knew Overview / Tasks / Nodes / Messages / Networks /
  Settings / Logs / Server Logs / Admin. Legion (2D **and** 3D), Requirements,
  Organization, Versions, Schedules, SkillHub, Servers and Providers were
  reachable only by typing the URL or clicking the rail — so searching for
  "军团" in the palette returned nothing.
- `tests/command-palette-nav.test.mjs` keeps the two lists in step: every
  `NAV_ITEMS` href must have a matching `r.push('<href>')`, and the 3D legion
  view (a sub-view, not in the rail) is asserted separately.

## 0.6.4-preview.189 — 2026-11-01

### A selected department also carries over

- `.188` carried the **focused** department when switching 2D → 3D. Selecting a
  department (without pressing 聚焦) is the more common way to look at one, and it
  did not carry — clicking 3D 视图 still dropped you back to the whole network.
- The link now prefers the focused department, then the selected one, and only
  when the selected node is actually a department.

## 0.6.4-preview.188 — 2026-11-01

### Switching 2D ↔ 3D keeps the department you were looking at

- Both pages link to each other plainly. If you had focused 部门 A in 2D and
  clicked 3D 视图, you landed on the whole network and had to find A again (and the
  same in reverse). Each link now carries `?focus=<label>` when a department is
  focused, and both pages already knew how to apply it.
- The focused-department chip in 3D gained a test id so the hand-off can be
  asserted (`crossview:2dTo3dKeepsFocus`).

## 0.6.4-preview.187 — 2026-11-01

### The bulk bar is one swipeable row on phones

- With seven controls the bulk bar wrapped into a 322px block at 320px — most of
  the screen before you reach a single card. On phones it is now a single
  horizontally scrollable row (desktop still wraps, where there is room).
- Controls no longer shrink or break their labels, and the selection count keeps
  one line; the board suite now measures this at 320 (`narrow:bulkBarFitsAt320`).

## 0.6.4-preview.186 — 2026-11-01

### Creation and update times on the detail page

- The header showed owner, agent, project and dates but never when the card was
  created or last touched. Both are now shown as relative times (minutes / hours /
  days, a plain date after a month) with the exact timestamp in the tooltip.
- Hub already returned `createdAt` / `updatedAt`; nothing new is requested.

## 0.6.4-preview.185 — 2026-11-01

### Bulk participants, and release scripts are generated now

- The bulk bar can put one person (or agent) into the participants of every
  selected card, and take them out again. Participants are a whole-array field,
  so each card is read, merged (or filtered) and written back; cards that already
  match are counted without a request.
- `deploy/next-release.py` generates the next release's four scripts (acceptance,
  publish, pm2 config, CI collector) from the previous release's real files. Three
  releases in a row lost time to a hand-edited label or a branch-vs-merge SHA; the
  generator reads the previous SHA/BUILD_ID from disk instead of memory.

## 0.6.4-preview.184 — 2026-11-01

### Bulk project moves

- The bulk bar could set status, priority, due date, owner and tags but not the
  project — triaging a batch into the right project still meant opening each card.
  It now has 项目… with 无项目, writing `project_id` or `null`.
- Options come from the catalogue the project filter already loads (the page keeps
  it for the summary panel), so no extra request is issued for this control; when
  the catalogue is not ready the control is disabled with that stated in its title.

## 0.6.4-preview.183 — 2026-11-01

### The 2D chart uses the height it has

- The 2D canvas was fixed at 62vh, so on a 1440×900 screen roughly 230px below the
  chart sat unused while the ring stayed small. Desktop now sizes it to the
  viewport minus the header, which makes the ring ~30% larger with the same data
  and the same 100% zoom.
- Phones keep 62vh: a viewport-tall canvas on a 390×900 phone leaves the ring
  floating in empty space, which is worse than a slightly smaller chart.

## 0.6.4-preview.182 — 2026-11-01

### The 3D chart fills more of the stage

- Auto-fit aimed for 82% of the short axis, which left a wide empty margin: on a
  1440×900 stage the dense chart sat in the middle at ~92% zoom with room it did
  not use. The target is now 90%, so the same fixture lands at ~102% and reads
  noticeably larger on a projector without touching the legend or the toolbar
  (fit bounds already exclude them).
- Drag, zoom, reset, share links, tour and export keep their behaviour; the frame
  budget added in .180 still reports 60fps at the dense fixture.

## 0.6.4-preview.181 — 2026-11-01

### The requirements toolbar wraps instead of squeezing

- At 320px the header cluster ran out of room: 时间线 broke into one character per
  line and 汇总 was clipped at the right edge. It only became visible after the
  view switch grew from two buttons to four.
- The toolbar and the view group now wrap, and their labels never break mid-word,
  so narrow screens get two clean rows (sort + 新建需求, then the views) instead of
  a squeezed column.

## 0.6.4-preview.180 — 2026-11-01

### A frame-time floor for the legion chart

- The 3D chart has been through a lot of visual work (floors, perspective, pools,
  tour) and nothing measured whether it still animates smoothly. The acceptance
  suite now samples `requestAnimationFrame` for 1.5s at the production-density
  fixture (12 departments / 24 people / 42 agents) and fails if the median frame
  interval leaves ~38fps, recording the number in the evidence.
- Measured now: **median 16.7ms (60fps)**, 77 samples. The threshold is loose on
  purpose — headless rendering is software rasterisation and the machine is shared.
- No product change; this is the guard that makes later visual additions pay for
  their cost.

## 0.6.4-preview.179 — 2026-11-01

### When was this last touched

- The list had a due column but nothing about recency, so “what changed while I
  was away” meant opening cards. Each row now shows a relative updated time
  (minutes / hours / days), with the exact timestamp in the tooltip; older than a
  month falls back to the date.
- The column is `lg` and up only — on narrow screens the row already carries
  sequence, status, title, priority, owner and due date, and one more column would
  squeeze the title.

## 0.6.4-preview.178 — 2026-11-01

### One tag across the selection

- The bulk bar can now add or remove a single tag for everything selected.
- Each card is computed from its **own** current tags (`[...current, tag]` or
  `current.filter(≠ tag)`), so cards keep their other tags; a card that would
  exceed Hub's ten-tag limit is skipped and named in the failure line instead of
  being silently truncated.
- Cards that already have (or already lack) the tag are counted as done without a
  request, so a mixed selection does not emit pointless writes.

## 0.6.4-preview.177 — 2026-11-01

### Rename a requirement

- The title was read-only: a typo in the name could only be fixed from the client
  app. The detail header now has 重命名, an inline input with 保存/取消, Enter to
  save and Esc to cancel.
- Empty and over-80-character names are rejected locally with the reason, before a
  request is made; Hub still has the final word and its message is surfaced.
- The old title is kept in the `title` attribute so a long name stays readable
  after truncation.

## 0.6.4-preview.176 — 2026-11-01

### Move a requirement between projects

- The detail page could not change a requirement's project: you picked one at
  creation and could only filter by it afterwards. The status bar now has 项目
  (with 无项目), writing `project_id` or `null`, and the header line names the
  project.
- The PATCH proxy had to learn `project_id` — it was another field the UI would
  have sent into the void. The pinned allowlist test forced that to be an explicit
  change rather than a silent drop.

## 0.6.4-preview.175 — 2026-11-01

### Bulk owner assignment

- The bulk bar could set status, priority and due date; assigning a batch to one
  person (or one agent) still meant opening every card. It now has 负责人… with
  people and agents grouped, plus 清空负责人.
- The select speaks the filter vocabulary (`user:…`, `node:…`, `none`) but writes
  the shape the proxy validates: `{kind,id}` on the matching side and `null` on the
  other, never the filter string. Sending `agent_owner: ''` was rejected with 400
  in the first attempt and is now impossible.

## 0.6.4-preview.174 — 2026-11-01

### Bulk due dates

- The board's bulk bar could set status and priority for the selected cards;
  planning a batch of work also means giving them the same deadline. It now has
  截止 + 应用 and 清空日期, both writing to the same selection.
- Clearing sends `due: null` (an explicit “no date”), not an empty string, so the
  Hub side removes the value instead of rejecting it.
- Everything else about the bulk path is unchanged: per-card PATCH, partial
  failures keep only the failed card selected, and the message counts what worked.

## 0.6.4-preview.173 — 2026-11-01

### The proxy allowlists are pinned by tests

- `.172` showed how a field can disappear silently: the page sent `due`, the POST
  proxy's allowlist did not include it, and nothing complained. Two unit tests now
  fix both allowlists in place — every field the create dialog or the detail page
  sends must be listed, and no field Hub does not know may be added by accident.
- The tests also forbid `network_id` / identity fields in a body (they travel in
  the query string and the session, not in the payload), and the file explains in
  its own header why it exists, so nobody deletes it as noise.
- Audit result: the dashboard has exactly two requirement write allowlists
  (`CREATE_FIELDS`, `WRITABLE`) and both now match what the UI actually sends.

## 0.6.4-preview.172 — 2026-10-31

### A due date can be set when creating a requirement — and is no longer dropped

- The create dialog now has 截止日期. While wiring it the acceptance suite caught a
  real bug: the POST proxy's field allowlist was `name/priority/column/project_id/
  tags/description/parent_id` — **`due` and `start` were dropped**, so a date set
  in the form would vanish between the browser and Hub without any error.
- Both fields are now forwarded (Hub still owns validation). Adding the field
  without this fix would have shipped a control that silently did nothing.

## 0.6.4-preview.171 — 2026-10-31

### The timeline draws a bar when it has both ends

- Until now every row was a dot on its due date, because the list API has no
  `start`. Since the detail page can edit 开始日期, some rows do have both ends:
  those now draw a span (start → due) with the dot at the end, coloured by state
  (overdue red, done grey, otherwise accent). Rows without a start stay dots.
- The note under the axis still says rows without a due date are not drawn, and
  the chart is still a due-date timeline rather than a full Gantt: no dependencies,
  no durations inferred from anything but `start`/`due`.

## 0.6.4-preview.170 — 2026-10-31

### Start date, and the narrow screens are now guarded

- The detail page could edit `Due` but not `Start`, even though Hub stores both and
  the PATCH proxy already forwards `start`. The status bar now has 开始日期, and
  the header meta shows the range (`start … due …`) when a start exists.
- Two 320px checks were added because the newest panels (summary, timeline,
  issues, children) are the ones most likely to overflow on a small screen:
  `summary:noOverflowAt320` (summary + timeline together) and
  `layout:detailNoOverflowAt320` (detail with issues + children). Both pass, and
  now fail loudly if a future panel breaks the layout.

## 0.6.4-preview.169 — 2026-10-31

### The parity list says what is missing, not just what exists

- `docs/ui-client-parity-2026-10-25.md` gains a 2026-10-30/31 section: the
  requirement features that were closed (issues, archive, activity paging,
  summary, timeline, and the legion work), each with the suite that asserts it.
- It also records what is **deliberately** not built — voice input, images in a
  description, the share card, department groups, department-scoped tasks,
  mobile-only editors — with the reason (no Hub contract, no hardware entry, or
  phone Web is not a release gate).
- Known boundaries and the next queue (needs Hub contracts) are written down so
  later rounds pick work instead of rediscovering it.

## 0.6.4-preview.168 — 2026-10-31

### Per-department counts only where they fit

- .166 moved the “N人 · MA” line off the avatar ring; that left one department
  (研发) without a count, because a neighbouring sub-department disc covered it.
  Moving the line inside the disc fixed that but made it 7.5px in a 24px disc —
  technically present, practically unreadable.
- So the rule is now by density, not by disc size: at ≤16 people every department
  prints name + count inside its disc; above that, no per-department counts are
  printed at all until hover, selection or ≥1.4× zoom. The totals stay in the
  right-hand panel, and the dense chart stops carrying numbers it cannot show.

## 0.6.4-preview.167 — 2026-10-31

### Archive and restore a requirement

- The list could already filter archived requirements (`包含已归档`), but nothing in
  the dashboard could archive one — the client app has done it with
  `PATCH {archived}` all along. The detail page now has 归档, and an archived
  requirement shows a banner with 恢复到列表 instead.
- The PATCH proxy forwards `archived`; Hub still decides who may archive.
- Restoring goes through the same path, so the banner disappears only after Hub
  confirms rather than optimistically.

## 0.6.4-preview.166 — 2026-10-31

### Department head-counts stop covering the avatars

- On the 2D chart every department printed “N人 · MA” just below its disc. At the
  dense fixture (13 departments, 24 people) those lines landed on the ring of
  member avatars — you could see text on top of faces.
- Counts are now printed for top-level departments with a large disc, and appear
  on hover/selection or when zoomed in (≥1.4×). Sub-departments keep their name;
  their counts are still in the right-hand panel and on hover.

## 0.6.4-preview.165 — 2026-10-31

### Older activity is reachable

- The detail page loaded 100 events in one shot and silently stopped there; a
  requirement with a long history looked like it began a few screens ago. It now
  loads 50 and offers 「更早的评论」 while Hub reports `next_cursor`, appending the
  older page and hiding the button when the history ends.
- The events proxy forwards `cursor` — without it the dashboard could never ask
  for an older page even though the client app already does.
- Posting a comment still refetches the first page (the new comment lands at the
  top), so the list stays consistent instead of mixing a stale page with a new row.

## 0.6.4-preview.164 — 2026-10-31

### Link GitHub issues from a requirement

- The detail page gains 关联 Issue: the issues Hub already stores are listed with
  their `owner/repo#123` link and title, and you can add or remove one.
- Input accepts a full `https://github.com/.../issues/N` URL or the shorthand
  `owner/repo#123`. The same rules as the client app are enforced before writing
  (8 issues max, duplicates rejected, non-GitHub links rejected), and the write
  goes back as `{url,title}` — the shape Hub validates.
- If Hub returns something this page cannot parse, the section turns read-only and
  says so instead of offering an editor that would erase the stored list.

## 0.6.3-preview.163 — 2026-10-31

### The summary groups by project, and filters on click

- The summary strip now adds a project section next to the owner bars: how much of
  the loaded set sits in each project (top five, plus 无项目), with done/total.
  Project names come from the catalog the project filter already loads — the filter
  hands its result to the page instead of the page fetching a second copy.
- Owner and project rows are buttons: clicking one filters the list to that person
  or that project, using the same params the filters already write, so the URL
  stays shareable and the “Clear filters” button still resets everything.
- Rows with no owner / no project are not clickable — “none” is a valid Hub filter
  but not a useful one to jump into from here.

## 0.6.3-preview.162 — 2026-10-31

### A summary strip for the loaded requirements

- 汇总 (next to the view switch, `?summary=1`) shows the distribution of the rows
  already loaded: pool / doing / done / abandoned, overdue, and undated counts,
  plus a per-owner bar with done/total.
- It says whose numbers these are: “基于已加载的 N 条（不是全网总量）”. The Hub list
  API has no aggregate endpoint, so presenting this as a network total would be
  a lie; the strip also follows every filter, so the denominator changes with it.
- Owner names come from the people directory the page already loads; an owner
  outside the directory falls back to the alias rather than disappearing.

## 0.6.3-preview.161 — 2026-10-31

### A due-date timeline for requirements

- The requirements page gains a third view: 时间线. Rows are the loaded requirements
  that have a due date, plotted as dots on a date axis, earliest first; overdue
  dots are red, done ones grey, and a vertical line marks today.
- It deliberately plots due dates only. The list API returns `due` but no `start`,
  so drawing start→end bars would invent a schedule the data does not have; the
  rows without a due date are counted under the chart instead of being dropped silently.
- Works with the existing filters (search/status/tag/…), survives reload via
  `?view=timeline`, and stays inside the card on a 390px screen.

## 0.6.3-preview.160 — 2026-10-31

### The 2D chart names its sub-departments

- In the 2D legion chart a department only showed its name when its sector was
  at least one radian wide. With 13 departments each sector is ~0.48 rad, so the
  eight sub-departments were blank discs that only said “2人 · 2A” — you could
  not tell which department they were.
- A department now shows its name whenever the disc can hold it: up to four
  characters in a large disc, three in a small one, two in a tiny one. Three
  characters keep the suffix, so “平台1组” reads as 平台1 instead of collapsing
  into the parent’s “平台”.

## 0.6.3-preview.159 — 2026-10-31

### Every department casts a floor pool

- With four floors, height still had no anchor: a department floating higher looked
  the same as one below. Each department now projects a soft radial pool onto the
  bottom floor, so the distance between a disc and its pool reads as its height.
- A solid ellipse was tried first and looked like a grey stain on the light theme;
  the pool is a radial gradient that fades to nothing, and it picks up the accent
  colour on hover/selection.
- Legion acceptance now also captures a dense **dark-theme** frame, and the theme
  is switched in place. The previous “3d-1440-cyber” capture was actually taken in
  the light theme: its context re-applied the light theme on every navigation, so
  writing localStorage and reloading could never stick.

## 0.6.3-preview.158 — 2026-10-31

### The tour walks the floors

- Department tour order is now floor-first, then by angle (`tourOrder`), instead of
  the order departments happened to be laid out. With the floors of preview.156
  the camera used to jump between levels, so the tour never read as a building.
- The tour badge names the floor (`第 2 层 · 研发1组`), not just the department,
  and the button's first stop uses the same order as the rotation.

## 0.6.3-preview.157 — 2026-10-31

### The line between floors looks like it drops

- Parent-to-child department links bow downward (`dropSag`: 10px per tier plus a
  share of the endpoints' screen gap, capped at 30px). With the floors of
  preview.156 the link used to run almost parallel to the member lines, which
  made “this department belongs to that one” ambiguous in dense networks.
- Only department-to-department links sag; member and agent links are unchanged.
- Pure function with unit tests (same tier → 0, missing depth → 0, capped at 30).

## 0.6.3-preview.156 — 2026-10-31

### Floors, and one camera that shows them

- Departments, people and agents now sit on four separate levels (core plane,
  parent ring, people, agents) and sub-departments take their own step below
  their parent, so the topology reads as a stack instead of a single sheet.
- The default camera is closer and slightly higher (`pitch 0.60`, `dist 4.9`),
  which restores perspective: near departments are visibly larger than far ones.
- Agent aliases are only drawn automatically while there are at most 12 agents;
  beyond that they appear on hover/selection. At the dense fixture (42 agents)
  they used to cover the ring.

## 0.6.3-preview.155 — 2026-10-31

### The 3D chart shows its hierarchy

At the production density the acceptance fixture now uses (12 departments, 24
people, ~36 agents), the 3D topology drew every department on one flat plane:
four parent names, eight sub-departments as pale slivers, and no way to tell
which belonged to which.

- Sub-departments now sit below their parent by a whole tier (`DEPTH_STEP`), so
  the parent/child relation is visible when the camera is orbited up instead of
  being encoded only in radius.
- Sub-department discs are less flat and slightly larger, and their short name is
  drawn from a smaller radius, so all 13 departments are named rather than five.
- No new controls; drag, zoom, tour, share links and reset are unchanged.

## 0.6.3-preview.154 — 2026-10-31

### Acceptance at production density

- The legion acceptance fixture gains a “dense” mode: 12 departments in two
  levels, 24 people and ~36 agents. Both the 2D chart and the 3D topology are
  rendered and screenshotted at that size, so layout or label regressions show
  up before users see them (the previous fixture had 4 departments and 1 member).
- The dense fixture immediately exposed two crowding problems, fixed in the same
  release: member names are no longer drawn all at once past 16 people (they
  appear on hover, selection or zoom), and the 3D view no longer repeats a
  department name that already fits inside its disc.

## 0.6.3-preview.153 — 2026-10-31

### Copy a requirement link

- The detail header gains “复制链接”, which copies the absolute URL and confirms
  with “已复制”; it is a plain clipboard call, so failures simply leave the label
  unchanged instead of claiming success.

## 0.6.3-preview.152 — 2026-10-31

### Escape clears the requirement search

- With the search box focused, `Esc` clears the text and drops `q` from the URL;
  when it is already empty, `Esc` leaves the field. `/` still focuses it, so the
  two shortcuts form one loop.

## 0.6.3-preview.151 — 2026-10-31

### Legion 2D: department head-count badges

- Department discs now carry a small “N 人 · M A” line under the name, so the
  chart shows team size without opening the side panel. It follows the existing
  zoom rule (visible from ~90%, always for the selected/hovered department) and
  is plain SVG text, so the PNG export and both themes keep working.

## 0.6.3-preview.150 — 2026-10-31

### The 3D legion view remembers where you were

- After rotating or zooming, the camera is stored per network on this device;
  reopening the page continues from that angle instead of re-framing.
- A shared link (`?view=…`) still wins, “重置视角” clears the memory, and only
  finite values are ever restored.

## 0.6.3-preview.149 — 2026-10-31

### Tree view for the loaded requirement list

- A “树状” toggle groups the loaded rows by `parent_id`: roots first, children
  indented under their parent, and a chevron collapses the whole subtree.
  Rows whose parent is not loaded stay roots — the view never invents a parent.
- The mode lives in the URL (`tree=1`) and only affects the list; the board keeps
  its columns, and a data cycle still shows every row exactly once.

## 0.6.3-preview.148 — 2026-10-31

### Legion 3D: a breathing camera while presenting

- Presentation mode and recordings get a gentle ±3.5% dolly and a tiny pitch
  sway, so a still-looking orbit feels alive rather than frozen.
- The phase is normalised to the loop duration: during a recording it returns to
  zero at the seam, so first/last frames still line up. `prefers-reduced-motion`
  keeps the camera perfectly still, and normal browsing is untouched.

## 0.6.3-preview.147 — 2026-10-31

### Move a requirement under another parent

- The detail page’s “改父级” opens a picker: search requirements by title,
  choose one to become the parent, or “升为顶级” to detach. Each choice is one
  `PATCH { parent_id }`, and the breadcrumb + children refresh from the Hub
  afterwards.
- The card itself is excluded from results; depth (≤5) and cycle rules stay
  with the Hub and its refusal is shown as-is.
- The detail proxy whitelists `parent_id` and rejects malformed ids first.

## 0.6.3-preview.146 — 2026-10-31

### Parent breadcrumb on the requirement detail

- A requirement that has a parent now shows “上级：#90 A 父需求” above its title,
  with each ancestor linked; the chain walks up to three levels, stops on a read
  failure or a cycle, and never invents a parent.

## 0.6.3-preview.145 — 2026-10-31

### “/” focuses the requirement search

- Pressing `/` anywhere on the requirement list focuses (and selects) the search
  box, the same affordance most list screens have; typing inside any input,
  textarea or select never steals the key.

## 0.6.3-preview.144 — 2026-10-31

### Sub-requirements on the detail page

- The detail page lists its sub-requirements (seq, column, priority, title) with
  links, and can create one inline: title + priority → one POST carrying
  `parent_id`. The list refreshes from the Hub right after creation.
- Read failures and Hub refusals (invalid title, missing parent, depth or cycle
  rules) are shown as-is; the empty state is a plain sentence, not an error.
- The create proxy now whitelists `parent_id` (and rejects malformed ids before
  they reach the Hub).

## 0.6.3-preview.143 — 2026-10-31

### Optional 1080p recording

- The recording toolbar gains a “1080p” checkbox. **Default stays 720p** (what
  the deck needs); 1080p is only for other uses, and the choice is remembered
  locally.
- The export canvas, bitrate and file name follow the choice
  (`legion-3d-loop-1920x1080-…`), while the 16-second seamless loop and the
  presentation behaviour are unchanged.

## 0.6.3-preview.142 — 2026-10-31

### No dead end when a local filter empties the loaded page

- “我参与” and the priority chips only see loaded rows. When they filter the
  current page down to zero while more pages exist, the page now says so and
  offers “继续加载” instead of looking like an empty result.
- The notice is a normal status line, disappears as soon as a match is loaded,
  and leaves the ordinary empty state (a truly empty board) untouched.

## 0.6.3-preview.141 — 2026-10-31

### Priorities read P0–P3

- Lists, board cards and the detail header now show the APP’s P0–P3 labels
  instead of the wire values, with a tooltip that keeps the exact value
  (`P0 · high`) so nobody has to guess what the API means.
- The detail priority select offers the same labels, and the wire values in
  requests are unchanged.

## 0.6.3-preview.140 — 2026-10-31

### Priority chips on the requirement page

- Four chips (P0–P3) filter by priority. The Hub list has no priority query
  parameter, so like “我参与” this filters the rows already loaded, says so
  (“只筛已加载的 N 条”), and never sends `priority` upstream.
- Multi-select: chips toggle independently, the choice lives in the URL
  (`priority=high,normal`), composes with every other filter and is reset by
  “clear filters”.

## 0.6.3-preview.139 — 2026-10-30

### Shareable camera views in the legion 3D page

- “复制视角链接” copies the current camera (`?view=yaw,pitch,zoom`); opening the
  link restores that exact view, and automatic framing/entry zoom stand aside so
  the shared angle is not overwritten.
- Invalid or missing values are ignored silently — the page falls back to its
  normal framing and never claims a view it did not apply.
- Pitch and zoom are clamped to the same limits the controls use.

## 0.6.3-preview.138 — 2026-10-30

### Legion 3D: a department tour for presentations

- In presentation mode a “部门巡礼” button walks the camera through every
  department: each step focuses one department, turns the view toward it, and
  shows its name; a second click stops and clears the focus.
- The tour only advances in presentation mode, never during a recording (the
  loop must stay a single seamless orbit), and stays disabled under
  `prefers-reduced-motion` with the label saying so.

## 0.6.3-preview.137 — 2026-10-30

### Checklist editing on the requirement detail

- The checklist gains an edit mode: add an item (Enter or 添加), move rows up/down,
  delete rows, then 保存 sends one whole-array PATCH. Ticking an item still uses
  the per-item endpoint, so a checkbox tick never rewrites the list.
- Client-side rules mirror the Hub: at most 100 items, each 1–500 characters,
  ids generated client-side (`ck_…`) and kept by the Hub. Cancel sends nothing.
- Order is preserved exactly as shown; the proxy whitelists `checklist` and
  rejects malformed arrays before they reach the Hub.

## 0.6.3-preview.136 — 2026-10-30

### Legion 2D: soft halos on departments, people and agents

- The flat two-dimensional org chart now uses the same visual language as the
  3D view: a faint tint behind each department, a soft edge around people, and a
  status-coloured halo around agents (offline stays dim instead of turning into
  a grey dot).
- Plain SVG circles only — no filters or gradients — so the PNG export keeps
  working through the existing inliner, and the light/dark themes both pick it
  up from tokens.

## 0.6.3-preview.135 — 2026-10-30

### “我参与” filter over the loaded results

- A second chip filters the list to requirements whose participants include me.
  The Hub list has no participant query parameter (the APP filters the loaded
  rows the same way), so this is explicitly a loaded-result filter: the chip
  says how many rows it is looking at.
- It composes with “我负责” and every other filter, lives in the URL as
  `participant=user:<id>`, and “clear filters” resets it.
- No Hub query, no writes; sessions without a Hub user id never see the chip.

## 0.6.3-preview.134 — 2026-10-30

### “我负责” quick filter

- The requirement page gains a “我负责” chip that filters to requirements whose
  owner is the signed-in Hub user. The id comes from the dashboard’s own session
  snapshot (`user.user_id`, the same id the APP reads from `/api/auth/me`).
- It is a server-side owner filter (`owner=user:<id>`), composes with the other
  filters, persists in the URL and is cleared by “clear filters”. Sessions
  without a Hub user id do not see the chip at all — no guessing from a name.
- It means “owner”, not “participating”: the APP’s participating filter is a
  local predicate, and this chip does not pretend to cover it.

## 0.6.3-preview.133 — 2026-10-30

### Legion 3D: department bands with seats

- Department bands now fade outward with a radial gradient and carry a brighter
  inner edge, so a ring reads as “this arc belongs to that department” without
  introducing any new colour.
- Each seat in a department is marked with a dot along the band (capped at 24),
  so a glance shows how big each team is and which one is lit.
- Static geometry only: no camera, timing or export changes, and the recording
  loop stays seamless.

## 0.6.3-preview.132 — 2026-10-30

### Legion 3D: calmer light theme

- The light theme no longer washes the canvas with a broad accent tint: the
  centre glow is about half as strong, the far falloff is thinner, and a very
  light vignette pulls the eye back to the middle.
- Department bands and node outlines read a step stronger on light surfaces,
  while the dark presentation look is unchanged.
- No colours added for departments (the design rule stays “hierarchy by
  lightness only”), and no camera/export changes.

## 0.6.3-preview.131 — 2026-10-30

### Legion 3D: spotlight, dust parallax and a stronger focus

- Selecting a node now lights a soft accent spotlight behind it and dims the
  rest of the scene a step further, so “what am I looking at” reads at a glance.
- A small deterministic dust field adds parallax depth. Its phase is driven by
  the camera yaw, so a recording loop returns to exactly the same frame, and
  reduced-motion keeps it still.
- No camera, export or timing changes: the 720p loop and the existing controls
  behave exactly as before.

## 0.6.3-preview.130 — 2026-10-30

### Tag tree: create tags and move them between parents

- When the Hub lists `tag_tree`, the tag manager can create a tag on the root or
  under an existing tag, and move any tag to another parent (or back to the
  root). The list indents children so the tree is visible without a second view.
- Parent choices already exclude the tag itself and its subtree, and only offer
  levels that keep the tree within the Hub’s four levels; the Hub’s own refusals
  (`tag_exists`, `tag_parent_not_found`, `tag_parent_cycle`,
  `tag_depth_exceeded`) keep their specific wording.
- Without `tag_tree` the create/move controls are not rendered at all.

## 0.6.3-preview.129 — 2026-10-30

### Manage tags for the whole network

- A “管理标签” dialog (shown only when the Hub lists `tag_ops` and reports
  `can_manage`) can rename, merge, delete and colour tags across the network.
  Deleting asks for a second click; renaming/merging/deleting also repaint the
  list and the chip colours from a fresh catalogue read.
- Hub refusals are surfaced verbatim in operator language: 403 (owner/admin/all
  tasks, node tokens), 404 `tag_not_found`, 400 `invalid_tag`, `invalid_tag_color`
  and `same_tag`. Nothing is applied optimistically to cards.
- Tag creation and the parent/child tree (`tags/create`, `reparent`) are not in
  this dialog.

## 0.6.3-preview.128 — 2026-10-30

### Tag catalogue: colours, usage counts and suggestions

- The requirement page reads Hub’s tag catalogue (`GET /api/requirements/tags`)
  through a thin read-only proxy. The tag box becomes a suggestion list ordered
  by usage, showing each tag’s colour and count; the applied tag is never
  offered back, and typing any custom tag still works with Enter.
- Tags on list rows, board cards and the detail header show their Hub colour;
  the detail tag editor offers the most-used tags as chips that only fill the
  draft until you save.
- Old Hubs that return just `tags` degrade to plain text tags: no colours, no
  counts, no tree, no errors. Tag management (`tags/ops`) is not proxied yet.

## 0.6.3-preview.127 — 2026-10-30

### Overdue quick filter

- A “已逾期” chip filters to unfinished requirements whose due date has passed,
  matching the APP’s overdue quick filter. It composes with status, project, tag,
  text, responsibility and archive filters, is kept in the URL and cleared with
  the other filters.

## 0.6.3-preview.126 — 2026-10-30

### Sort the requirement list and board

- A “排序” control offers default (Hub order), sequence, title, priority, due
  and recently updated, with an ascending/descending toggle. The choice lives in
  the URL (`sort`/`dir`) and applies to both the list and the board.
- Sorting runs on the rows already loaded; the control says so, so it is never
  mistaken for a Hub-wide ordering. Missing due/updated values stay last in both
  directions and ties fall back to the sequence.

## 0.6.3-preview.125 — 2026-10-30

### Bulk-move and bulk-prioritise board cards

- A “批量” mode adds checkboxes to board cards and a bar with the selected count,
  a target status, a priority, and “清空选择”.
- Every selected item is written with the current `network_id`; successes refresh
  silently, partial failures name the counts and Hub’s reason and keep only the
  failed cards selected for retry. Leaving bulk mode or changing filters clears
  the selection.

## 0.6.3-preview.124 — 2026-10-30

### Collapse board columns and tuck away abandoned work

- Each board column can collapse into a narrow strip that keeps its name and
  count; the choice persists in the browser. Collapsed columns still accept a
  dropped card, so moving work stays possible when space is tight.
- The abandoned column is hidden by default behind a “已放弃 N” toggle, and is
  forced back whenever the status filter explicitly selects it.

## 0.6.3-preview.123 — 2026-10-30

### Edit description and tags from the requirement detail

- The description section can switch into a Markdown editor with save/cancel;
  the rendered view returns after saving. Validation failures keep the draft.
- Tags can be edited as a comma-separated list, deduplicated, cleared entirely,
  and capped at 10 labels of 20 characters before any request is sent.
- The PATCH proxy validates `description` (≤20000) and `tags` shapes before
  forwarding them with the selected network.

## 0.6.3-preview.122 — 2026-10-30

### Edit participants from the requirement detail

- The detail page lists participants as chips and lets you add people or Agents
  from the same visible directory, remove one, or clear them. The PATCH proxy
  validates and forwards the full `participants` list with the selected network.
- Already-added identities are hidden from the add picker; an unknown
  participant keeps its exact ID and is marked unavailable instead of
  disappearing. Directory failures disable adding only; denied writes keep the
  previous list and show Hub’s reason.

## 0.6.3-preview.121 — 2026-10-30

### Refuse a project catalogue from another network

- Hub preview.215+ echoes the network it actually read. If that echo differs
  from the selected network, the project picker no longer renders the foreign
  catalogue: it is disabled and says which network Hub returned, with retry.
- A missing echo is an older Hub and stays a silent success, so existing
  deployments keep working unchanged.

## 0.6.3-preview.120 — 2026-10-30

### Create requirements from the dashboard

- “新建需求” on `/requirements` opens a dialog for name, priority, status,
  project, tags and description. Hub still owns validation; the dialog only
  shapes the request and names the selected network.
- A successful create closes the dialog, shows the new sequence and refreshes
  the current list/board in place. Server validation, denied writes and network
  errors keep the draft visible with the reason.
- The project catalogue is optional: if it cannot be read, only that field is
  disabled and the requirement can still be created without a project.

## 0.6.3-preview.119 — 2026-10-30

### Move requirement cards between board columns

- Drag a card to another status column to change its column, or use the
  per-card “移动到状态” select (keyboard/touch). Both send only the new column
  with the current `network_id`.
- The card moves immediately; a successful write refreshes silently without a
  skeleton, and a denied or failed write puts the card back in its original
  column with Hub’s reason shown.
- Dropping a card in its current column sends nothing.

## 0.6.3-preview.118 — 2026-10-30

### Requirement board view

- Switch `/requirements` between the list and a status board (需求池 / 进行中 /
  完成 / 已放弃). The choice lives in the URL as `view=board`, survives reload
  and deep links, and does not disturb the existing filters.
- Cards show sequence, priority, due date, tags, archived state, both owners and
  checklist/child counts; clicking a card opens the detail page.
- The board follows the same status, project, tag, text, owner and archive
  filters; selecting a status tab narrows it to that column instead of showing a
  silently unfiltered board.
- Narrow screens scroll the board horizontally without widening the page. Empty
  columns stay visible with an explicit placeholder.

## 0.6.3-preview.117 — 2026-10-30

### Edit owners from the requirement detail

- The detail page can now change the human owner and the responsible Agent
  directly, using the same visible people directory and role semantics as the
  list filter: owner options are people, Agent options are Agents.
- Duplicate names stay distinguishable by ID, and an owner who is no longer in
  the visible directory keeps their exact ID instead of silently becoming
  “unassigned”.
- The write proxy accepts only `owner` (a person or null) and `agent_owner` (an
  Agent or null); wrong roles are rejected before Hub. Directory failures,
  expiries and denied writes disable the controls or show Hub’s error instead of
  pretending the change succeeded.

## 0.6.3-preview.116 — 2026-10-30

### Keep requirement detail in the selected network

- Opening a requirement, its activity timeline, checklist toggles, comments and
  inline edits now name the selected network. A user token that belongs to
  several networks no longer gets `network_id_required` on the detail page.
- Switching networks remounts the detail view, so another network's description
  or timeline cannot stay on screen; a foreign requirement shows Hub's denial.
- Without a resolved network the page shows the standard network notice and
  sends no detail read.

## 0.6.3-preview.115 — 2026-10-30

### Present and record the legion

- “演示模式” hides the interface, cursor and hover tooltips and orbits the 3D legion at a constant speed; Esc or the exit chip restores the page.
- “导出循环” records exactly one 16-second revolution and downloads a 1280×720 seamless loop (mp4 when the browser can encode it, webm otherwise). The camera angle is a pure function of elapsed time, so frame drops cannot drift the loop seam; ornaments freeze during capture so the last frame matches the first.
- Recording progress, cancellation and encoder failures are visible instead of failing silently.

### Find requirements by responsibility

- Filter requirements by a human owner, a responsible Agent or no assignment. “未分配” means both roles are empty; individual empty-role and combined URL conditions remain explicit.
- Search the visible people directory without changing requirement results. Duplicate names retain distinct identities, full labels remain in title attributes, and result rows show human and Agent names separately.
- Responsibility filters combine with project, status, tag and archived searches. Catalog failures, unknown identities and unsupported Hubs have explicit feedback; retries, clearing, history and late-response isolation preserve the selected conditions.

## 0.6.3-preview.113 — 2026-10-28

### Filter requirements by project

- Choose all projects, a specific project or “无项目” in the requirements view. Visible parent paths distinguish projects; selecting a parent matches its own requirements, not its descendants.
- Project selection stays in the URL and combines with status, tags and archived searches. Switching projects starts a new page and ignores late responses from the previous filter.
- Project loading, empty catalogs, permissions and older Hubs have explicit feedback and retry controls. Unknown or archived URL selections retain their exact ID instead of silently switching to all projects.

## 0.6.3-preview.112 — 2026-10-28

### Find archived requirements

- Requirement searches include archived items by default when the Hub advertises archive search. Turn “包含已归档” off to search active items only; the preference is kept in the URL and applies only when a search term is present.
- Archived results have an explicit label. Search status reports the number of loaded rows, and existing status/tag filters and load-more pagination work with the archive option.
- Older Hubs show an explicit availability message. Capability negotiation and delayed pages use the current search generation so stale responses cannot replace a newer filter selection.

## 0.6.3-preview.111 — 2026-10-28

### Node detail shortcuts

- Copy a node's exact alias beside its title, with keyboard access and visible success or clipboard-failure feedback.
- Long node names keep their full alias in a tooltip. The header now uses the shared theme colors and title weight.
- Opening node details no longer lets a delayed chat-input focus interrupt a header action.

## 0.6.3-preview.110 — 2026-10-28

### Clearer platform hierarchy

- Neutral namecard guide lines are distinct from the animated organization connections. The selected department retains its accent-colored guide.
- Node status and the full-roster shortcut use 11px text with bounded line heights, improving desktop readability while preserving compact card layout.

## 0.6.3-preview.109 — 2026-10-28

### Floating Legion conversations

- Conversations in the 3D topology and platform views open in a rounded floating window. Drag the title bar to move it or the lower corner to resize it while keeping the scene usable.
- Collapse a conversation to its title bar and restore it with the current draft and messages intact. The window stays inside the visible area when the viewport or fullscreen state changes.
- Move and resize with arrow keys, return the window to its starting position with Home, and close with Escape. Keyboard focus can return to the scene without closing the conversation.

## 0.6.3-preview.108 — 2026-10-28

### Readable dense platform views

- Platform namecards avoid one another and leave the ANet mark visible. The selected department's card stays readable above platform geometry, including after rotation or panning.
- Dense organizations use compact department cards with a node-name, status and model/runtime preview. Select a department to expand up to six nodes and access the complete roster; tight viewports retain a readable selected summary.
- When the viewport cannot hold every namecard, the view explains how many are not expanded. All department platforms and selector entries remain available, including empty and nested departments.

## 0.6.3-preview.107 — 2026-10-28

### Perspective platforms and node information

- The platform view now opens in perspective 3D. Rotate departments by dragging or using arrow keys, zoom, Shift-drag to pan, locate the selected department and reset with the button or R. The 2D platform remains available from the view switcher.
- Read node names, reported session status, model and runtime directly on each platform. Select a department for its complete searchable roster, exact-node attributes and in-page chat.
- Platforms retain empty and nested departments, connect them with directional light trails and show the official ANet logo in both themes. Light flow can be paused and respects reduced-motion preferences.
- Node-data loading and failures are explicit; a retained snapshot is not presented as live status. Light flow illustrates organization relationships, not task activity.

## 0.6.3-preview.106 — 2026-10-28

### Legion light flow and ANet branding

- Department connections now have luminous channels and continuous directional light trails. Large networks limit decorative effects while keeping department paths prominent.
- Pause light flow independently of camera rotation. Paused lights stay at the same position along a connection when the camera turns or zooms; system reduced-motion preferences are applied live.
- The topology center uses the client's current one-stroke ANet logo, with original dark, light and small-size artwork. Its proportions remain stable as the scene rotates.

## 0.6.3-preview.105 — 2026-10-28

### Scheduled execution history

- Switching schedules or networks, or closing and reopening execution history, keeps late responses from replacing the currently selected records.
- Execution history now shows loading and retryable failures explicitly. Only a successful, validated empty response displays “暂无执行记录”; expired login, permission errors, interrupted connections and invalid responses remain visible as errors.
- Retry and refresh keep keyboard focus on the same control, with a 44px minimum target for history controls.

## 0.6.3-preview.104 — 2026-10-28

### Desktop Legion integration

- The desktop release now integrates the validated Legion 2D, 3D and platform views into main. Platform rosters read every directory page, use independent Agent departments when supported, include unowned Agents and show exact-node attributes.
- Open an Agent conversation inside the 3D or platform scene. History, live events and sending remain bound to the selected network; closing chat keeps the scene's camera and selection.
- Platform parent-child connections, searchable paginated rosters and native fullscreen are available. Long model names keep their status labels visible, and fullscreen controls avoid the server drawer.
- Organization task badges follow the selected network, stale people responses cannot replace the current list, and both task-list clear actions remove all four filters from the URL.
- Main's login-expiry handling is retained, including the legacy nodes-to-status fallback. Empty scoped task/message results stay scoped instead of silently showing another network's data.
- Late task-list responses cannot replace a newly selected network or cleared filter. Task permission denials retain HTTP 403 and show an explicit permission message in the list and inline conversation history.
- Slow task reads are shared by same-scope polls, so a five-second refresh cannot leave the list loading forever. Network switching clears scoped list/projection data while preserving the current filters and navigation state.
- A delayed task retry completion cannot start a refresh for a network or filter that is no longer selected.

### Design-language alignment

- The 3D renderer uses the client's dark surfaces and blue accent alongside its ANet core and label clearance. Accent text and solid-fill foregrounds migrate as a pair, including Provider save and admin task-button hover states.

### Legion 3D framing

- Small networks now fit their nodes and full orbits between the toolbar and legend, including after resizing or restoring controls from clean view.
- Manual rotation keeps its camera position, and mobile members retain their portraits at automatic-fit scales. The scene remains visible when controls leave no room for automatic framing.

### Legion 3D department discs

- Departments use translucent elliptical discs with readable short names. Picking, hover/selection outlines, label clearance and automatic framing follow both axes, including the minimum screen size at distant zoom levels.
- Search clearing, node-list types, the large-member-list hint and copy-link controls use an 11px minimum size.

## 0.6.3-preview.101 — 2026-10-27

从 `fix/1636-requirements-load-more` 分支构建（**未合并进 main**）。

### 军团 · 平台视角

- 头像变成「黑长条」：每行头像的背景圆把上一行盖住了（行距小于圆径）。去掉有头像时的
  背景圆、台面加深（150→190）、单台上限 72→48，头像不再互相压。

## 0.6.3-preview.100 — 2026-10-27

从 `fix/1636-requirements-load-more` 分支构建（**未合并进 main**）。

### 军团 · 平台视角

- 画布加左右留白（VIEW_W 1470 → 1560，PAD_X 40）：最右一列不再被卡片边缘切掉。

## 0.6.3-preview.99 — 2026-10-27

从 `fix/1636-requirements-load-more` 分支构建（**未合并进 main**）。

### 军团 · 平台视角：空部门也上台

- 没有成员的部门以 55% 透明度的空展台呈现（标注 0 人），页头不再写「另有 N 个部门
  暂无成员」——这是组织架构图，空编制也要看得见。

## 0.6.3-preview.98 — 2026-10-27

从 `fix/1636-requirements-load-more` 分支构建（**未合并进 main**）。

### 军团 · 平台视角：按部门树分组

- 之前按 `person.department.name` 分组，生产上 13 个部门只剩 2 块展台。现在以 Hub
  部门树 + `members` 映射为准（`person.department` 仅兜底），并在页头标注
  「另有 N 个部门暂无成员」。

## 0.6.3-preview.97 — 2026-10-27

从 `fix/1636-requirements-load-more` 分支构建（**未合并进 main**）。

### 军团 3D：深层部门默认淡出

- 生产 13 个部门里二级部门默认只留 12% 透明度，放大到 1.8× 或聚焦/选中时才实心：
  内圈不再叠成一团。

## 0.6.3-preview.96 — 2026-10-27

从 `fix/1636-requirements-load-more` 分支构建（**未合并进 main**）。

### 军团：三层环整体外移

- 部门环 0.56–0.74（原 0.34–0.54）、成员环 0.84（原 0.76）：生产 13 个部门原来全挤在
  顶部一小圈，圆心文字互相压；现在三层在画面上是三个明显的环。

## 0.6.3-preview.95 — 2026-10-27

从 `fix/1636-requirements-load-more` 分支构建（**未合并进 main**）。

### 军团 3D：部门多时双层错开

- 生产有 13 个部门，全挤在内层环（0.34）上会互相压、圆心文字叠在一起。
  同层按奇偶交替 +0.11 半径，形成两条细环。

## 0.6.3-preview.94 — 2026-10-27

从 `fix/1636-requirements-load-more` 分支构建（**未合并进 main**）。

### 军团 3D：缩放范围放宽

- `MIN_ZOOM/MAX_ZOOM` 0.62–2.4 → **0.25–8**（自动取景在 1.5× 左右时，之前往外只剩 1.6×
  可用，admin 反馈「滚轮能滚动的幅度太少」）。
- 每格滚轮 8% → 12%，滚起来更快；缩放锚点仍是鼠标位置。

## 0.6.3-preview.93 — 2026-10-27

从 `fix/1636-requirements-load-more` 分支构建（**未合并进 main**）。

### 军团：Agent 环均匀铺满整圈

- 之前 Agent 的角度跟各自成员绑定，一个部门占 9/16 人时，它的几百个 Agent 会全挤在
  同一侧（admin 截图里的「半边糊、半边空」）。现在按成员方位排序后**均分整圈**：
  同一成员的 Agent 仍连续，外层三档半径交错。
- 契约测试同步改写：同一 owner 连续 + 相邻间隔 ≈ 2π/n + 半径交错。
- 2D 部门节点描边加深（--border-hover），深色主题下不再像黑块。

## 0.6.3-preview.92 — 2026-10-27

从 `fix/1636-requirements-load-more` 分支构建（**未合并进 main**）。

### 军团 · 平台视角

- 台面下加柔光阴影，展台不再像贴纸浮在背景上。

## 0.6.3-preview.91 — 2026-10-27

从 `fix/1636-requirements-load-more` 分支构建（**未合并进 main**）。

### 军团 3D：修「缩成一坨」

admin 截图：127 节点却只占中间一小团、抬头显示 240%。根因是取景在数据到位前算过一次
（span≈0 → 被夹到 MAX_ZOOM），入场动画又把「用户已缩放」标记留下，之后再也不重算。

- 入场动画结束后解除保护标记，允许后续重新取景。
- 新增自愈：用户没手动缩放过时，每 ~1 秒检查内容包围盒，占画面不到 35% 就重新取景。

## 0.6.3-preview.90 — 2026-10-27

从 `fix/1636-requirements-load-more` 分支构建（**未合并进 main**）。

### 军团 · 平台视角（`/legion/plaza`）

- 新增「展台」视图：每个部门一块带厚度的 3D 台面，成员与名下 Agent 的头像按网格
  排在台面上，部门名挂在台面前沿；越靠后的行整体缩小，形成纵深。
- 台面显示上限 72 个头像（超出不画，避免单块台面糊成一片）。
- 入口：`/legion` 与 `/legion/3d` 头部「平台视角」；`smoke:routes` 已纳入该路由。

## 0.6.3-preview.89 — 2026-10-27

从 `fix/1636-requirements-load-more` 分支构建（**未合并进 main**）。

### 军团 3D：不再有大片空白圆

- 部门圆心写短名（半径 ≥11px 写 2 字，≥20px 写 3 字）：之前部门是纯白圆，
  远看一排「白饼」。
- 没有头像的成员画首字母兜底；成员头像阈值 7px → 5.5px、Agent 5px → 4.5px，
  减少「本该有头像却是白的」。

## 0.6.3-preview.88 — 2026-10-27

从 `fix/1636-requirements-load-more` 分支构建（**未合并进 main**）。

### 军团 3D：悬停与命中修复

- **悬停从来没生效过**：`onPointerMove` 一上来要求「指针已在按下登记表里」，导致光标不变、
  悬停高亮不亮、提示框不出。改为只区分按下/未按下。
- **大节点点不中**：命中半径固定在 16–18px，核心/部门直径 40–60px，属于「看得见、点不着」。
  `hitTest()` 新增可选 `radiusOf`，页面按 `世界半径 × 透视缩放 + 6` 判定。
- 新增悬停提示：鼠标停留显示「名字 · 状态」，不点也能认人。

## 0.6.3-preview.87 — 2026-10-27

从 `fix/1636-requirements-load-more` 分支构建（**未合并进 main**）。

### 军团：成员/Agent 显示头像

- 3D 与 2D 的成员节点改为头像（同一套解析链：Hub avatar_url → localStorage
  → `public/avatars/manifest.json` 池 → 首字母兜底）；Agent 节点在半径 ≥5px 时也换头像。
- 修 `getAvatarUrl()`：非 hook 调用（canvas 渲染循环）之前不会触发 manifest 拉取，
  所以军团图永远拿不到默认头像池；现在它会自己触发一次。
- 2D 订阅 `useAvatarsVersion()`，manifest 到位后重渲染 SVG（否则图里没有 `<image>`）。

## 0.6.3-preview.86 — 2026-10-27

从 `fix/1636-requirements-load-more` 分支构建（**未合并进 main**）。

### 军团：默认视图去掉标签堆叠

- 部门名默认只画**扇区最宽的那一个**（生产里是 TMWork）；其余部门名在悬停、选中、
  放大到 1.25× 以上，或点图例聚焦时出现。12 个部门的名字同时画，必然糊成一团。
- 内层部门环外移（0.26 → 0.34），深一层部门节点缩小（0.05 → 0.036 世界半径）：
  6 个一级部门不再互相叠住。

## 0.6.3-preview.85 — 2026-10-27

从 `fix/1636-requirements-load-more` 分支构建（**未合并进 main**）。

### 军团：修「简直不能看」（生产形状下节点挤成一坨、部门名叠在中心）

- Agent 扇形上限 0.2 → **0.42 弧度**，并改**三圈半径交错**（1 / 0.9 / 0.82）：
  生产里一个人名下 20–40 个 Agent，原参数会挤成一个球。
- 部门扇区下限 0.22 → **0.45 弧度**：内层环半径只有 0.26，6 个一级部门原来会互相叠住。
- 3D 部门标签只在**扇区够宽（≥0.28 rad）**或悬停/选中/放大时出现；
  窄扇区的小部门不再把名字压到邻居身上。

## 0.6.3-preview.84 — 2026-10-27

从 `fix/1636-requirements-load-more` 分支构建（**未合并进 main**）。

### 军团 3D

- 两层部门树时，二级组的名字默认不画（放大到约 1.3×、选中或悬停才出）：生产形状是
  4 个一级 + 8 个二级，所有名字都画会挤成一团；一级部门始终保留。
- 标签避让优先级按部门层级：一级（2）> 二级（2.5）> 成员/Agent（3）。

## 0.6.3-preview.83 — 2026-10-27

从 `fix/1636-requirements-load-more` 分支构建（**未合并进 main**）。

### 军团 2D

- 人多的网络（>60 人）把成员点收小到 0.72：100 个 16px 圆挤在同一圈会连成一条白带，
  收小之后能看出「一个个的人」，和 3D 的 crowd 缩放同一套思路。

## 0.6.3-preview.82 — 2026-10-27

从 `fix/1636-requirements-load-more` 分支构建（**未合并进 main**）。

### 运维

- 新增 `GET /api/health`（免登录）：返回 `{ ok, version, commit, uptimeSec }`。
  发布后不用再从 `/login` 的 HTML 里 grep 版本；监控/脚本可直接读 JSON。
- `verify-prod` 增加健康检查项（版本 + 构建提交），现有 8 项。

## 0.6.3-preview.81 — 2026-10-27

从 `fix/1636-requirements-load-more` 分支构建（**未合并进 main**）。

### 可访问性

- 3D 图例（状态筛选）在 DOM 里提前到节点列表之前：从「跳到主内容」出发，**11 次 Tab**
  就能摸到并回车切换（之前 32 次）。视觉位置不变（绝对定位）。
- 冒烟新增「键盘可从主内容摸到状态筛选」，当前 32/32。

## 0.6.3-preview.80 — 2026-10-27

从 `fix/1636-requirements-load-more` 分支构建（**未合并进 main**）。

### 测试

- 新增 `scripts/bench-legion.mjs`（`npm run bench:legion`）：408 节点下测静止 / 拖动 /
  缩放三段的 fps 与 p50/p95 帧间隔，作为渲染路径改动的相对回归基线。
  headless 软件光栅环境实测 **30–39fps（p95 33–50ms）**；真实 GPU 浏览器更高，
  这组数字只用于同机对比，不对外宣称 60fps。
- 支持 `STORAGE_STATE` 复用已登录 cookie，避免登录限流（10 次/15 分钟）打断批量体检。

## 0.6.3-preview.79 — 2026-10-27

从 `fix/1636-requirements-load-more` 分支构建（**未合并进 main**）。

### 军团

- 状态筛选写进页头与导出图：抬头显示「仅显示 运行中」，导出 PNG 的副标题同样带上，
  截图/分享出去不用再靠人记忆当时筛了什么。
- 冒烟里「2D 列表回车打开」加了重试：SWR 每 30s 刷新会重建列表并丢焦点，偶发不过。

## 0.6.3-preview.78 — 2026-10-27

从 `fix/1636-requirements-load-more` 分支构建（**未合并进 main**）。

### 修复

- **`/settings` 在浅色主题下 hydration 不匹配**：主题选择器在首帧直接读
  `localStorage`（服务端渲染 cyber、客户端首帧 light），React 判定不一致并整棵树重渲染。
  改为首帧固定 cyber，挂载后再同步真实选择。

### 测试

- 新增 `scripts/smoke-routes.mjs`（`npm run smoke:routes`）：18 条路由 × 2 套主题，
  断言 200/307、无 pageerror、无异常子资源、无 error boundary；带 stub 已知端点豁免。
  首次运行就抓到上面的 hydration 问题。

## 0.6.3-preview.77 — 2026-10-27

从 `fix/1636-requirements-load-more` 分支构建（**未合并进 main**）。

### 军团

- 图例带数量：运行中 / 空闲 / 阻塞 / 错误 / 未上报，一眼知道「现在几个在跑」。
- 3D 新增「未上报」档（无 session 的 Agent 不再被算成空闲）：与 2D 的口径一致，
  合计等于 Agent 总数（冒烟断言守住）。

## 0.6.3-preview.76 — 2026-10-27

从 `fix/1636-requirements-load-more` 分支构建（**未合并进 main**）。

### 军团 2D

- 图例同样可点筛选（运行中 / 空闲 / 离线 · 未上报），未命中的 Agent 压到 0.18；
  与 3D 同口径，`Esc` 清除。2D 的 Esc 单独挂了监听（主键盘处理器与全站 Esc 抢事件，
  实测收不到）。

## 0.6.3-preview.75 — 2026-10-27

从 `fix/1636-requirements-load-more` 分支构建（**未合并进 main**）。

### 军团 3D

- **图例即筛选**：点「运行中 / 空闲 / 阻塞 / 错误」只看该状态的 Agent，其余压暗
  （部门与成员保持可见作为背景），再点取消，`Esc` 也能清。用于回答「现在谁在跑」。

## 0.6.3-preview.74 — 2026-10-27

从 `fix/1636-requirements-load-more` 分支构建（**未合并进 main**）。

### 主题

- 首帧脚本补齐 Slack 皮肤：`slack` 在 hydration 前就设好 `data-theme=light` +
  `data-skin=slack`，不再先闪一下普通浅色。
- `<html>` 加 `suppressHydrationWarning`：pre-paint 脚本会改 `data-theme`，
  React 之前会报 hydration 不匹配（浅色/Slack 用户每个页面一条）。
- 冒烟新增「主题在 hydration 前生效且无 hydration 警告」，当前 28/28。

## 0.6.3-preview.73 — 2026-10-27

从 `fix/1636-requirements-load-more` 分支构建（**未合并进 main**）。

### 聊天面板 / 令牌 / 用户资料

- `TaskChatPanel`、`ProviderFormModal`、`UserBar`、`/settings/tokens` 的写死颜色 → token。
  聊天面板原先用 cyan 作强调色，现与全站同一套 `--accent`（深色主题紫、浅色主题青）。
- 实心 accent 按钮统一 `--accent-fg`，hover 用透明度（原来 hover 写成同一个 accent，等于没有反馈）。
- 硬编码颜色类 **170 → 137**（累计 349 → 137，−61%）。

## 0.6.3-preview.72 — 2026-10-27

从 `fix/1636-requirements-load-more` 分支构建（**未合并进 main**）。

### 军团 3D

- **入场镜头**：第一次打开 `/legion/3d` 时，拓扑从 62% 缓动推近到取景比例（约 0.9 秒），
  再进入自转。尊重 `prefers-reduced-motion`，同一会话只播一次；任何拖动/滚轮会立刻接管。
- 取景修两处「先跳错再跳回」：画布尺寸没量到之前不取景（曾算出 240% 再跳回 151%）；
  只有 core 时（成员/Agent 都是 0）不取景，等数据到位再算。

## 0.6.3-preview.71 — 2026-10-27

从 `fix/1636-requirements-load-more` 分支构建（**未合并进 main**）。

### 构建

- **字体改为自托管**：`Geist` / `Geist Mono` 的 latin 子集（可变字重 100–900）放进
  `app/fonts/`，用 `next/font/local` 加载。之前走 `next/font/google`，构建必须访问
  `fonts.googleapis.com` + `fonts.gstatic.com`；本机 DNS 把 gstatic 指到不可达 IP 时
  `next build` 直接失败（今天为了构建绕了两次本地代理）。现在 `npm run build`
  不依赖外网，离线也能出包，产物与线上用同一份字体文件。

## 0.6.3-preview.70 — 2026-10-27

从 `fix/1636-requirements-load-more` 分支构建（**未合并进 main**）。

### 修复

- **`/settings/networks` 整页崩溃**：`AliasAvatar` 的 `aliasAvatarColors()` 直接读
  `alias.length`，遇到缺 `name` 的网络条目就抛错，整页只剩 “This page couldn't load”。
  现在缺名字只画占位，不再打崩整页。
- `NodeAttrsEditor` 的正则里是字面控制字符（文件被 git 当 binary），改成
  `\u0000-\u001f\u007f` 转义。

### 主题一致性

- `TaskChatPanel`、`/settings/networks`、`LoadingSkeleton`、`NodeAttrsEditor` 的写死颜色
  → 主题 token；硬编码颜色类 **207 → 170**（累计 349 → 170，−51%）。

## 0.6.3-preview.69 — 2026-10-27

从 `fix/1636-requirements-load-more` 分支构建（**未合并进 main**）。

### 任务 / 消息 / 建节点向导

- `TaskDetail`、`TaskDrawer`、`/messages`、`CreateNodeWizard` 的写死颜色换主题 token。
- 顺手修主按钮文字色：实心 accent/success 底上用 `--accent-fg`（原来在浅色主题下是
  深色字压深色底）；建节点向导的「下一步 / 创建节点 / 返回修改」一并统一。
- 硬编码颜色类 **262 → 207**（累计 349 → 207，−41%）。

## 0.6.3-preview.68 — 2026-10-27

从 `fix/1636-requirements-load-more` 分支构建（**未合并进 main**）。

### Admin / 侧栏

- `/admin` 与 `Sidebar` 的写死颜色换成主题 token（`--bg*`、`--border`、`--fg*`、
  `--accent*`、语义色）；浅色主题下侧栏与页头不再残留深色块。
- 硬编码颜色类 **311 → 262**（两轮共 349 → 262，降 25%），基线同步收紧。

## 0.6.3-preview.67 — 2026-10-27

从 `fix/1636-requirements-load-more` 分支构建（**未合并进 main**）。

### 节点设置抽屉

- 颜色全部改走主题 token（`--bg/--bg-secondary/--bg-elevated/--border/--fg/--fg-muted/--fg-dim`
  与 `--accent/--accent-fg/--success/--warning/--danger`）：之前写死 `#161618`/`#26262b`/
  `gray-500..600`，浅色主题下抽屉仍是深色块，与页面割裂。
- 硬编码颜色类 **349 → 311**（color-ratchet 基线同步收紧，只降不升）。

## 0.6.3-preview.66 — 2026-10-27

从 `fix/1636-requirements-load-more` 分支构建（**未合并进 main**）。

### 军团 2D

- 图例改中文（运行中 / 空闲 / 离线 · 未上报）：之前页面上是 working/idle/offline，
  导出图却是中文，同一张图两套说法。
- 详情卡「复制」→「复制链接」：和 3D 一致，复制的是 `…/legion?node=<名字>`。

## 0.6.3-preview.65 — 2026-10-27

从 `fix/1636-requirements-load-more` 分支构建（**未合并进 main**）。

### 军团 2D

- 新增**净屏**：隐藏头部与右侧面板，只留环图，`Esc` 恢复（与 3D 同口径）。
- 人环描边改用 `--fg`：与 3D 的「人环亮、Agent 环淡」一致；之前用 `--border-hover`，
  100 人时内圈是一圈黑点，看不出「人」这一层。

### 门禁

- 新增 `check-no-build-artifacts`：被 git 跟踪的路径里不允许出现 `.next*` /
  `node_modules` 等构建产物（2026-10-27 那次「`.next.prev-*` 进仓库导致构建失败」的防回归）。

## 0.6.3-preview.64 — 2026-10-27

从 `fix/1636-requirements-load-more` 分支构建（**未合并进 main**）。

### 军团 2D

- 新增全屏：把整页（含头部按钮）铺满视口，2D 环图跟着放大，会议室投屏用；再点退出。
- 坑：全屏只包住画布时，头部按钮不在全屏元素里 → 进去就出不来；改成全屏页面根。

## 0.6.3-preview.63 — 2026-10-27

从 `fix/1636-requirements-load-more` 分支构建（**未合并进 main**）。

### 军团 3D

- 新增**净屏**：一键隐藏标题、按钮、图例、提示与详情卡，只留拓扑 —— 截屏与做 PPT 用；
  `Esc` 或再点一次恢复（净屏期间按钮不可见，所以退出键挂在 window 上，不依赖焦点）。
- 速查表补 `F`（全屏）与「净屏」两行，键盘用户不用猜。

## 0.6.3-preview.62 — 2026-10-27

从 `fix/1636-requirements-load-more` 分支构建（**未合并进 main**）。

### 军团 3D

- 新增全屏演示：按钮或 `F` 键把拓扑铺满整个屏幕（只剩画布、标题、图例），
  适合会议室投屏与 PPT 取材；再点一次或 `Esc` 退出。全屏时画布随视口重新取景。

## 0.6.3-preview.61 — 2026-10-27

从 `fix/1636-requirements-load-more` 分支构建（**未合并进 main**，本条目在合并后应折叠进下一个稳定版）。

### 军团（Legion）

- 新增 `/legion`（2D 同心环）与 `/legion/3d`（Canvas 3D 网络拓扑）：部门树任意层级、折叠/展开、血脉高亮、部门聚焦、缩放平移、导出 PNG（标题/图例/时间）。
- 3D：星野/部门扇区/地面网格/核心呼吸/双向数据包/环上彗星/深度雾化；拖动、滚轮、双指、键盘、双击、`/` 搜索、`R` 重置；>80 / >250 节点两档降级，408 节点交互仍 60fps。
- 自动取景：首屏/重置/结构变化时按投影包围盒取景 82%（手机 82%），408 节点不再被裁掉。
- 深链：`?focus=<部门名>`、`?node=<名字>` 两页同口径，聚焦/选中写回地址；详情卡「复制链接」复制可直接发给别人的地址。
- 明度分层：人环 `--fg`、Agent 环 `--fg-muted`，不新增颜色。

### 可访问性与一致性

- 全站 skip link「跳到主内容」；`:focus-visible` 可见焦点；键盘可达军团两页（8 次 Tab + 4 次按键到部门详情）。
- 对比度：`--fg-dim` 深/浅、浅色语义色全部提到 AA；四道纯 Node 门禁（color-ratchet / avatars / token-contrast / accent-text-ratchet）。
- 主题化：Tasks / SkillHub / Servers / Providers / 设置 / 节点列表与详情 / 聊天面板 / 首页 KPI / 定时任务去装饰描边，颜色只走 token。

### 任务与组织

- `/tasks` 按部门筛选（通讯录投影，UI 标注「当前这批任务里的命中数」）；`/org` 真实部门树缩进、`?focus=` 深链、默认折叠与搜索全量过滤。

## 0.6.3 — 2026-07-31

**156 commits across 51 previews (0.6.3-preview.0 … 0.6.3-preview.52), plus 2 skipped preview minors (0.6.1, 0.6.2 — never had a stable release, all their preview.N was folded into 0.6.3).**

If you install from `latest` on npm, this is the first stable version after 0.6.0 (2026-06-04). Everything below arrived in that window.

### Layout — dashboard is now a three-pane app

- **Persistent node list rail on `/nodes`** — the left column stays put as you switch between agents; no more full page redraw when you click a node.
- **Persistent chat pane** — the middle/right column keeps the conversation open across nav, `/nodes/[alias]` deep links you straight into that agent's chat.
- **Selected node = list + chat, the wide table yields** — when you pick an agent, the table view collapses to leave room for the conversation.
- **Third sidebar mode: 56px icon rail (Feishu-style)** — new default. Was previously "expanded" or "hidden"; the icon rail keeps navigation reachable without eating horizontal space. `Sidebar` remembers your last choice.
- **Per-column scrolling** — each of the three columns scrolls independently; no more the whole page moving when you scroll one list.
- **Layered background colors across the three columns** — SPEC §2 palette, easier to tell columns apart at a glance.
- **`/nodes` opens straight into a conversation** — the first available agent's chat is pre-selected, so a fresh visit is one click closer to sending a message.

### Search — pinyin everywhere

- **Top-of-rail search on `/nodes`** — filter the node list as you type.
- **Pinyin match on Chinese names** — typing `zhangsan` finds `张三`; the same matcher powers `/nodes` search, `/messages` search, and chat `@` mentions (one shared implementation, so behavior is identical across surfaces).
- **`Cmd/Ctrl+F` inside an open chat** opens a search box that scrolls to the matching bubble.
- **Filter `/nodes` by team + tag** (AND semantics) with distinct empty states so "no matches" and "no data yet" look different.

### Chat — the conversation surface is much closer to WeChat/Feishu

- **Right-click menu on a conversation** (pin, mute, mark read, quick actions).
- **Keyboard navigation** — up/down arrows walk the conversation list.
- **Settings drawer** reachable directly from the chat header.
- **Send feedback loop**: in-flight spinner while a message is going out, click-to-resend on failure (tap-to-resend on touch), red banner with human-readable failure reason.
- **Send failures translate hub status codes into human labels** — you see "对方节点离线，稍后重试" instead of `sse_delivery_failed`.
- **Live incoming messages while a chat panel is idle** — no need to refocus to receive.
- **WeChat-style time grouping** — separators between bubble clusters instead of a stamp under every bubble; one shared time formatter across chat + `/messages` dividers.
- **Chat images**: click to open lightbox, multi-image navigation (arrows), loading + error states.
- **Videos and images inline** — server-side attachments render in-place instead of showing as "file" links; layout picks inline vs attachment card by mime, never accidentally inlines something dangerous.
- **Attachment upload**: progress indicator (`上传图片 k/n…`), Bearer-safe download proxy, error copy no longer prefixed with `network error:`. Failed uploads can be retried and will re-upload the images (a resend-loss bug fixed).
- **Per-conversation drafts persist** — `[草稿]` marker on the conversation in the list; typing continues where you left off.
- **New-message pill** floats above the composer when messages arrive while you're scrolled up.
- **In-conversation search** (`Cmd/Ctrl+F`, see above) — scrolls the matching bubble into view.
- **Long messages collapse** into a "show more" preview so the pane doesn't get eaten by a wall of text.
- **`@` mentions**: pinyin typeahead + keyboard navigation to pick a target.
- **Copy button** on each message bubble.
- **Composer refocuses** when you return to the tab.

### Conversation list (nudged toward WeChat semantics)

- **Pinned conversations** (`micro-⌘⇧P` or right-click) sort to the top and stay there.
- **Per-conversation mute** with a bell-slash indicator in the chat header + CommandCenter tab; muted conversations don't emit unread badges.
- **Unread count badges** on each conversation with a `(N)` mirror in the browser tab title.
- **Favicon red-dot** while unreads exist — visible even when the tab isn't focused.
- **Presence in chat header + CommandCenter tab dot** — see at a glance whether the agent you're talking to is online.
- **Opened-conversation sort by recency**, WeChat-style — the one you just messaged rises to the top; unopened order stays alphabetical.
- **Working-state demoted to a badge** in a "quiet grid" view (unchanged from busy view — this is the compact card mode).

### `/tasks` and `/messages`

- **`/tasks` is now a two-column list + detail layout** (Feishu-style). Deep links preserve which task is open.
- **`/messages` visual alignment with the chat pane** — matches SPEC §2/§5/§6 so it feels like the same app, not a different tool.

### Mobile

- **Two-level navigation for phone form** — list page ⇄ chat page, like Feishu's phone client. No more trying to fit three columns onto a 375px screen.
- **Chat manners**: Enter inserts newline on touch (not send — send is via the button), 44px minimum tap targets.

### Node management

- **`/nodes` node-attrs editor** — set/edit `display_name`, `team`, `tags` on a node from a modal.
- **Symmetric pin-attachment display** — pinned attachment renders consistently across chat vs. detail views.
- **Node lifecycle UI**: stop / delete / restart from the node card, with optimistic-then-ack transitions and a toast when the ack lands.
- **Rename entry** with lifecycle capability gating (won't offer the option if the node isn't in a renamable state).
- **Node settings panel** with a `⋮` menu, model + flags wired to the real form, "apply" triggers the actual lifecycle path (not just a UI toggle).
- **Removed dead UI**: the old "重命名 / 停止 / 删除" tiles that never worked.

### Model providers (RFC-028)

- **Providers CRUD in a dedicated left-nav entry** — create/edit/delete providers with the RFC-028 reachability matrix visible.
- **Preset catalog**: DeepSeek / MiniMax / GLM / Claude presets with key-only create (paste your key, the rest is filled).
- **Node-create wizard filters runtimes** by what the target host's daemon actually supports (`daemon.runtimes_supported`) — no more picking `codex-sdk` on a host that can't run it.
- **Wizard picks a sensible default model** so hitting Enter without picking one doesn't 400 at the hub.

### Topology view

- **20px node illustrations** on the topology graph.
- **Hover-detail card** now un-gated; hover any node to see who/what it is.
- **Illustrated avatars on the graph** when a node's rendered diameter ≥ 48px (design-owned pool of 20 WebP images at 256px, stable hash assignment).

### Custom avatars

- Design-owned illustration pool of 20 avatars; `_pool` manifest with stable hash-based assignment (same alias always gets the same face). Zero-friction handoff — the design team drops WebPs and the checker script verifies them.

### Reliability & performance

- **Build-on-deploy guard**: the container refuses to serve a stale `.next` build; catches the load-timeout that "chunk 500s" symptom pointed at.
- **Chat history retry ladder + graceful degrade** on slow transport — the panel gives up cleanly instead of hanging a spinner forever.
- **Shared SSE channel** — one `EventSource` per URL app-wide (was one per component using it).
- **Content-visibility on the agent grid** — 192-card grid uses native lazy render.
- **Memoized AgentCard** — re-render storm on the grid dropped from ~1920 to ~28 per 30s (−98.5%).
- **Only the visible chat tab polls** — background tabs sit quiet (16 → 4 fetches/min at 4 tabs open).
- **60s presence hysteresis** — an agent doesn't flap between "online" and "offline" from one missed heartbeat.
- **P0 fix**: dashboard was dropping `network_id` on send paths — messages didn't reach the intended agent. Every send path now threads `network_id`.
- **P0 fix**: `/health` and `/api/*` proxies pass through `?network_id=` and `&skip_stats=1` where the hub requires them (previously stripped, made SSE proxy silently useless under utok_ auth).
- **P0 fix**: default theme back to `classic dark` after a preview that shipped Slack Light broke muscle memory. The Slack Light skin stays available in Settings.

### Deprecated / removed

- **DispatchPanel** (183 LOC) — dead component removed as part of the #217 simplification sweep.
- **Old node-settings UI tiles** (see "Node management" above) that were never wired.

---

## 🔴 Upgrade notes (0.6.0 → 0.6.3)

**Session cookies are compatible.** The dashboard session cookie format (`v3:<token>`, where `<token>` starts with `atok_` / `utok_` / `ntok_`) is unchanged between 0.6.0 and 0.6.3 — the read logic on both versions is byte-identical when you diff them. **Users logged in on 0.6.0 stay logged in after upgrading.**

If, after upgrading, opening the dashboard behaves oddly (redirect loop, half-loaded pages, `/login` when you shouldn't be there):

> **Clear your dashboard cookies and log in again.** That is the only known recovery path, and it always works. No data loss — your account, network memberships, node history, and message history live server-side.

*Scope of this claim*: verified by static comparison of the two versions' auth code (byte-identical `v3:` prefix + `atok_/utok_/ntok_` shape checks + length gate) and by curl probes against 0.6.3 with several malformed cookie shapes — all landed at `/login` cleanly, no half-authenticated state observed. **Not verified with a live browser session** — multi-hop redirects, CSRF token refresh, and SSE reconnect carrying old cookies are outside what curl covers. Report anything that doesn't match the above and we'll dig in.

### New runtime dependency

`pinyin-pro ^3.28.1` was added (powers the pinyin matcher used across search + `@` mentions). Adds roughly 316–564 KB to the shipped bundle (minified, before gzip); mostly affects first-page-load size, not subsequent navigation.

### No breaking changes to configuration

- **No new required environment variables.**
- **No config-file schema changes.**
- **No database or cache migration** — the dashboard is stateless; state lives at the hub.
- **CLI entry point unchanged** (`agent-network-dashboard`, from `apps/desktop/electron/main.cjs`).

---

## 0.6.0 — 2026-06-04

Formal release after 27 rounds of the #217 simplification sweep. See git history for the full delta from 0.5.x.

### e2e：聊天栏视口回归测试的前提写清（对着空壳页面跑 = 没有断言）

`tests/e2e-chatpane-viewport-fit.spec.ts` 之前用 `page.route` 造 hub 假数据，实测**拦不到**：
dashboard 读 hub 走服务端代理（`app/api/hub/*` 在 RSC/server-route 里 `hubFetch(COMMHUB_URL)`），
浏览器侧根本没有 `/api/hub/*` 请求 ⇒ sessions 为空 ⇒ `/nodes` 渲染的是 `npx … init` 引导页，
`[data-testid="chat-pane"]` 从不挂载。跑出来的两条红是「空页面」，不是布局 bug。

- 选择器按真实 DOM 修正：`node-list-scroll` → `node-list-rail`（代码里没有前者）。
- `E2E_LIVE_HUB=1` 时跳过所有路由拦截，用真 hub；缺它整组**显式 skip 并说明原因**。
- `playwright.e2e.config.ts`：本机 3000/3100 被别的容器占着（`pixbbs-mcp`、`homarr`），
  3200 是现网 dashboard ⇒ dev 服务器固定跑在 3199，`TEST_URL` 与 spec 共用同一端口。
