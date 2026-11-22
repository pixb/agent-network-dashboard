'use client';

/**
 * 军团 · 3D 网络拓扑（owner 2026-10-26、与神明共同打磨视觉）。
 *
 * 和 `/legion` 同一份数据、同一套布局（legion-layout.ts），区别只在渲染：
 * 2D 是平铺的同心环，这里是把每层环抬到不同高度的「轨道塔」，用透视投影
 * 画在 Canvas 上 —— 斜着看是一叠错开的轨道，转起来有纵深。
 *
 * 三条硬约束（沿用 2D 页）：
 *   1. 坐标全部来自纯函数（legion-layout.ts + legion-3d.ts），组件不自己
 *      算角度/投影；3D 的旋转矩阵、深度排序、命中测试都有单测钉住。
 *   2. 颜色只读 globals.css 的 token（--accent / --success / --warning /
 *      --danger / --fg-*），深色、浅色、薄荷主题各自成立，不新增硬编码色。
 *   3. 空 / 加载 / 401 / 500 各有独立状态，绝不用「军团没人」掩盖故障。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import useSWR from 'swr';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLegionPalette, type LegionPalette } from '../../lib/legion-palette';
import { buildLegionLayout, nearestDept, deptWorldRadius, tourOrder, type LegionNode } from '../../lib/legion-layout';
import { getLastRelaxStats, polarMaxDeviation, relaxDepartmentAngles } from './relax-dept-angles';
import { tourStepMs } from '../../lib/legion-tour';
import { restoreFocusAfterUnmount } from '../../lib/focus-fallback';
import { useFocusTrap } from '../../lib/focus-trap';
import { LEGION_HEAVY_NODES, LEGION_HUGE_NODES, LEGION_LABEL_AGENTS, LEGION_LABEL_PEOPLE } from '../../lib/legion-view-constants';
import { legionFetcher, deptFetcher, legionReadError, scopedUrl, type PeopleResponse, type DepartmentsResponse, type StatusResponse } from '../../lib/legion-data';
import { useNetworkId } from '../../lib/network-context';
import { NetworkRequiredNotice } from '../../components/NetworkRequiredNotice';
import { buildLegionCamera, departmentDisc, dropSag, fitProjectedBodies, hitTest, nodeToVec3, projectPoint, projectScene, ringPath, RING_HEIGHT, type SceneNode } from '../../lib/legion-3d';
import { legionCircleBudget, legionCircleName, legionLabelLeader, placeLegionLabel, wrapLegionLabel, type LabelEllipse, type LabelRect } from '../../lib/legion-labels';
import { drawLegionCore } from '../../lib/legion-core';
import { EXPORT_FPS, LOOP_DURATION_MS, containRect, exportDimensions, loopProgress, loopYaw, pickRecordingMime, recordingFileName } from '../../lib/legion-recording';
import { EmptyState } from '../../components/EmptyState';
import { getAvatarUrl } from '../../lib/avatars';
import { LegionChat } from '../LegionChat';
import { fillRemainingHeight, getMainScroll } from '../../lib/main-scroll';
import { buildDemoData } from './demo-data';

// 镜头参数（2026-11-14 校准，改之前先读完这段，别把注释当唯一依据）：
//   · 原始设计意图（PPT 首页图，admin 认可）：俯仰 25–30°、柔和透视、自转 0.02–0.03 rad/s
//   · **实际定稿值**：桌面 pitch = 0.85 rad（≈49°）· 窄屏 1.02 rad（≈58°）· 自转 0.027 rad/s
//     —— 部门分三层之后，25–30° 看不见层级落差，逐步抬到 0.85 并被定为定稿值（见 NARROW_PITCH 注释）
//   · 柔和透视靠 dist 固定 4.9 实现；滚轮只改 zoom，不同时改变透视
// ⚠️ 不要因为"设计意图写 25–30°"就把 pitch 调回去：那是原始参数，已按分层需要正式上抬。
const DEFAULT_VIEW = { yaw: 0.62, pitch: 0.85, dist: 4.9, zoom: 1.12, panX: 0, panY: 0 };
/** 窄屏（< 640）的默认俯角。390 视口下盘面被压成宽扁椭圆：fill.mjs 实测
 *  内容只占屏高 25%（宽 70%），竖向空间大量浪费。抬到 1.02 rad（≈58°）让盘更接近
 *  正圆，把高度用起来；桌面端保持 0.85（49° 的分层视角是定稿值，不再动）。
 *  只影响「首次进入 / 重置视角」，不覆盖用户已保存的视角。 */
const NARROW_PITCH = 1.02;
/**
 * 俯角诊断参数（`.497`）：`?pitch=0.85`。只影响 canvas 绘制、不改变 DOM 结构，
 * 所以不会引入水合差异（对比 `.494` 修的 ?perf=1）。存在的理由是量测：
 * 画面"不够满"的根因是投影椭圆与画布长宽比不匹配，靠一次构建扫多个角度最省时间。
 */
const PITCH_PARAM = (() => {
  if (typeof window === 'undefined') return null;
  const raw = new URLSearchParams(window.location.search).get('pitch');
  if (raw === null) return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0.2 && n <= 1.45 ? n : null;
})();
const pitchDefault = (narrow: boolean) => PITCH_PARAM ?? (narrow ? NARROW_PITCH : DEFAULT_VIEW.pitch);

/** 观感变体（默认关闭，只由 URL 参数 ?look= 打开）。
 *  为什么做成参数而不是直接改默认值：3D 的观感选择属于产品判断，需要有具体的可比较对象，
 *  而不是我在参数空间里猜。?look=slow 会把核心自转与光流速度降到 0.55 倍，
 *  方便和默认版并排看「更慢是否更耐看」；默认行为完全不变。 */
const LOOK_PARAM = typeof window !== 'undefined'
  ? new URLSearchParams(window.location.search).get('look') || ''
  : '';
const LOOK_SPEED = LOOK_PARAM === 'slow' ? 0.55 : 1;
// 层级落差：环高度 + 部门下沉统一放大 1.3 倍（`.431` 起为默认）。
// 依据（两端实测）：相邻层场景 Y 距 ×1.287；桌面叠压 13→6 对、手机 0→0；手机内容 280→298px（视口 844，不溢出）。
// 关闭方式：`?tier=0`（保留原值 1.0），用于 A/B 对照与快速回滚判断。
const TIER_PARAM = typeof window !== 'undefined'
  ? new URLSearchParams(window.location.search).get('tier')
  : null;
// `?tier=1.6`：层高/层距诊断参数（.502）。只影响 canvas 绘制与几何，不参与 SSR。
// 用来量"层距拉开后叠压是变好还是变坏"，而不必每次重建。
const TIER_NUM = (() => {
  if (typeof window === 'undefined') return null;
  const raw = new URLSearchParams(window.location.search).get('tier');
  if (raw === null) return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0.6 && n <= 2.2 ? n : null;
})();
const LOOK_TIER = TIER_NUM ?? (TIER_PARAM === '0' ? 1 : 1.3);
// 标签安全边距（像素）：placeLegionLabel 把标签限制在 [LABEL_PAD, 画布 − LABEL_PAD] 内。
// ⇒ 这是构造性下限：只要 clamp 生效，标签边距必然 ≥ LABEL_PAD。
// ⇒ 因此 `?debug=1` 暴露的 labelMargin **< LABEL_PAD 就说明有路径绕过了 clamp**（是缺陷，不是"有点挤"）。
// 判据与实现共用这个常量，改 bounds 时判据自动跟着变（设计师 2026-11-12 评审）。
const LABEL_PAD = 12;
// `?core=big`（`.511`）：中心区 A 案变体 —— 核心环放大 1.6×，规模数字进环内。
// 默认关闭（默认观感不变），供设计师并排比较。
// 只影响 canvas 绘制与命中半径，不参与 SSR。

// 中心区 C 案（`.522`）：全部部门压成核心外缘一圈刻度弧，弧长 ∝ 成员 + Agent。
// `.512` 起先是 `?core=ticks` 变体；三个对象（默认 / A / C）并排在线两周后，
// 这里改为**默认开启**（.522），理由：不改核心尺寸、无帧成本代价、桌面才画（<24px 不画）、
// 且有三条联动入口（悬停 / 深链 focus / 列表选择）已验证。
// 回退：`?core=off` 恢复 `.512` 之前的干净核心；`?core=ticks` 仍等价于默认。
const CORE_PARAM = typeof window !== 'undefined'
  ? new URLSearchParams(window.location.search).get('core')
  : 'off';

// `.632`（可选，默认关闭）：取景松紧。军团页要不要"多留白"是审美取向，由负责人拍板；
// 先给一条可对比的链接（`?fit=loose`），比在文字里争论"少推 7% 好不好看"有效。
// 只乘最终 zoom 一个标量，不碰取景求解器（`.498`/`.504` 那些确定性约束原样保留）。
const FIT_PARAM = typeof window !== 'undefined'
  ? new URLSearchParams(window.location.search).get('fit')
  : null;
// `?fit=auto`（分档）：笔电/平板（宽 < 2000）多留白，超宽屏（≥2000）保持满幅 ——
// 依据：1440 下 ×0.93 更像"一张构图"，而 3440 下缩小会让底部发空、少了大屏气势
//（`evidence/fit-compare-20261120/` 六张实图 + 119/110/125 与 133/124/141 读数）。

const fitScaleFor = (width: number): number => {
  if (FIT_PARAM === 'loose') return 0.93;
  if (FIT_PARAM === 'tighter') return 1.06;
  if (FIT_PARAM === 'auto') return width < 2000 ? 0.93 : 1;
  return 1;
};
// `?core=big`（`.511`）：中心区 A 案 —— 核心环放大 1.6×，规模数字进环内。默认关闭。
// `.535`：`?core=both` —— 混合变体：大核心（规模数字在环内）+ 部门刻度环。
// 几何上互不冲突：数字画在核心内部，刻度环在 1.36r（核心 1.6× 之后更外）。
// 新增为**第 4 个可选变体**，默认仍是 C 案；按钮循环 环 → 大 → 混合 → 无。
// `.538`：默认（无参数）从「环」改为「混合」。依据是两项**可区分**指标：
//   canvas 文字对比度：混合 8.75 vs 环 5.95（1440）
//   320 标签落地：两者同为 6/7
// ⇒ 混合在唯一能区分变体的两项上不弱于环，且同时保留"规模数字 + 部门刻度"两层信息。
// 冷启动与帧率经复测证明不可用于区分（同一变体 2.7–8.4s / ±6% 噪声）。
// `?core=ticks` 仍可回到 C 案，`?core=big` / `?core=off` 不变。
const CORE_BOTH = CORE_PARAM === 'both' || CORE_PARAM === null;
const CORE_BIG = CORE_PARAM === 'big' || CORE_BOTH;
const CORE_TICKS = CORE_PARAM === null || CORE_PARAM === 'ticks' || CORE_BOTH;
const CORE_SCALE = CORE_BIG ? 1.6 : 1;
// `?assemble=1`（`.596`）：首屏「正在编队 · 接入节点中…」衔接态。
// 背景（`.595` 实测，1440）：编制数据到达前约 1.1s（+414ms…+1546ms）画面只有核心。
// 现在核心已显示「读取中…」，但这行小字在深色星空里很轻；加上一句说明能让
// "正在接入"这件事读得更明确。**默认关闭** —— 这属审美取舍，等 owner 决定后再改默认。
//
// `.597`：不能在模块顶层读 location.search —— SSR 时是 false、客户端首帧是 true，
// 而它决定的是一个 DOM 节点，于是水合不一致（React #418，实测 Hub 502 时 4/4 复现）。
// 改法：挂在 state 里，mount 之后再读；SSR 与客户端首帧完全一致（都不渲染），随后出现。
// `?look=light`：连线（主干 + 叶子 + 流动光点）整体提亮，让骨架在暗场里读得出来。
// `?look=nolinks`：**只用于测量**，关掉全部连线（节点/标签照常），
// 这样「连线可见像素」可以由两张截图的差集精确得到，而不是靠肉眼估。
// 判据见 deploy/legion-metrics/link-light.mjs：差集像素的平均亮度应 ≥ 默认 ×1.3。
// `?look=light` 的提亮系数按视口分档：桌面 ×2 实测「连线光能 ×1.52 / 区域绝对亮度 ×1.18」达标；
// 手机同样 ×2 只有 ×1.18 / ×1.07（连线像素占比 5.64%，区域里叠了大量节点，提亮被稀释），
// 因此窄屏提到 ×3 再测。判据同 deploy/legion-metrics/link-light.mjs（能量 ≥1.3 且绝对 ≥1.15）。
// `.652`：桌面从 ×2 提到 ×3。依据（`.651` 上线后首次用项目指标复核，生产 1440）：
//   连线像素 21538（覆盖 1.50%），连线自身光能 29.38 → 35.76 = ×1.217，
//   判据要求 ≥1.3 且绝对亮度 ≥1.15 —— 未通过。系数是被用户看见的开关，必须真的有效。
//   这里只调系数、不动判据；若 ×3 仍不过，下一步改线宽/混合方式而不是继续加系数（避免过曝）。
const NARROW_LINK_BOOST = 3;
/** `.651`：提亮从「只能靠链接参数」变成可点开关。
 *  渲染循环每帧读这个模块级绑定，所以切换立刻生效、不需要重挂组件。
 *  默认值不变：没参数、没存过偏好时仍然是 1（不提亮）。 */
let LINK_BOOST = LOOK_PARAM === 'light' ? NARROW_LINK_BOOST : 1;
// 测量开关只在 `?debug=1` 下生效，避免误加参数时线上出现「没有连线」的画布。
const DEBUG_PROJ = typeof window !== 'undefined'
  && new URLSearchParams(window.location.search).get('debug') === '1';
const LINKS_OFF = LOOK_PARAM === 'nolinks' && DEBUG_PROJ;
// `?depth=`（.444）：景深 / 透视强度。相机是自研投影（dist + focal），
// 让两者同比例反向缩放 = dolly-zoom：画面尺寸几乎不变，近大远小的落差变大。
// 默认 1（等于现状）。实测（deploy/legion-metrics/depth.mjs，桌面 1440）：
//   ?depth=1.5 → 尺度落差 ×1.07（不足）、?depth=2.0 → ×1.13（过阈值）、?depth=3.0 → ×1.24（形变风险高）
// 因此取值域 0.4–2.2，推荐 2.0；是否设默认留给产品判断（纵深感是主观偏好），不在此处擅自改默认。
const DEPTH_RAW = typeof window !== 'undefined'
  ? Number(new URLSearchParams(window.location.search).get('depth') || '')
  : NaN;
// `.445` 起：**桌面默认 2.0**（实测投影尺度落差 ×1.13，叠压反而少 1 对）；
// 窄屏保持 1.0（同样 2.0 在 390 只有 ×1.06，视觉上等于没变）。
// 想回到旧观感：`?depth=1`；想更强：最大 2.2（再大会明显形变）。
const DEPTH_DEFAULT = typeof window !== 'undefined' && window.innerWidth >= 768 ? 2 : 1;
// A 案（神明 2026-11-11 决定）：层级用**线宽档位**表达——一级部门盘描边 2.5px，二级 1.5px。
// 默认关闭，`?weights=1` 打开；量到数字后再由 admin 决定是否设默认（与既有 ?depth= 同一套路）。
const HIER_WEIGHTS = typeof window !== 'undefined'
  && new URLSearchParams(window.location.search).get('weights') === '1';
const DEPT_STROKE = { primary: 3.5, secondary: 1, base: 1.6 };

// 实机帧率读数（`?perf=1`，2026-11-11）：headless 只能给出软件光栅的**下限**，
// 真机 GPU 的数字只能由有屏幕的人读。这个开关把「fps / p50 帧时 / 背板尺寸 / dpr / 降档系数」
// 显示出来，纯诊断：默认不显示，不参与任何判定，也不进测试基线。
const PERF_HUD = typeof window !== 'undefined'
  && new URLSearchParams(window.location.search).get('perf') === '1';



// B 案（神明 2026-11-11 决定）：「从中心展开」入场——中枢先亮，再按层由内向外点亮，连线随之长出。
// · 只改**不透明度**，不改几何 ⇒ 展开过程中不可能引入新的重叠；
// · 总时长 1500ms（神明上限），慢设备沿用既有降级（本改动不参与降级判定）；
// · 默认关闭，`?intro2=1` 打开；是否设默认由 admin 决定。
const INTRO2 = typeof window !== 'undefined'
  && new URLSearchParams(window.location.search).get('intro2') === '1';
const INTRO2_MS = 1500;
// 每一层的点亮窗口（占总时长的比例）：枢纽 → 一级部门 → 成员 → Agent
// 神明复看后的节奏（总 1.5s）：中枢 0–0.2s · 一级 0.2–0.6s · 成员 0.6–1.0s · Agent 1.0–1.5s
const INTRO2_WINDOWS: Array<[number, number]> = [[0, 0.133], [0.133, 0.40], [0.40, 0.667], [0.667, 1.0]];
// 外环沿环线扫出：整圈用窗口后 55% 扫完
const INTRO2_SWEEP = 0.45;
// 测量钩子：`?intro2freeze=0.33` 把进度钉在指定值，用于稳定截帧。
// 截图本身要 0.3–0.9s，靠墙钟时间截不到「500ms 那一帧」——上一轮就是这么丢的。
const INTRO2_FREEZE = (() => {
  if (typeof window === 'undefined') return null;
  const raw = new URLSearchParams(window.location.search).get('intro2freeze');
  if (raw === null) return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 && n <= 1 ? n : null;
})();


/**
 * 此刻是否要求「减少动效」。
 * 直接读 matchMedia（不用 state）：state 首帧默认 false，会把动画闪一下才开始尊重。
 * 所有 ?intro* 变体都必须走这个判定（.482 起，见页面内注释与测试断言）。
 */
/**
 * 同色相提亮：只抬高亮度，不改色相/饱和度（神明：层级只靠明度）。
 */
// 实验：把浅色主题的底色压暗一点（A 案）。仅本地验证，不提交。
function tintHex(hex: string, amount: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex).trim());
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const k = Math.max(0, Math.min(1, 1 - amount));
  return `rgb(${Math.round(r * k)}, ${Math.round(g * k)}, ${Math.round(b * k)})`;
}
function lightenHex(hex: string, amount: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex).trim());
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 510;
  const nl = Math.min(1, l + amount);
  const scale = l > 0 ? nl / l : 1;
  const to = (v: number) => Math.max(0, Math.min(255, Math.round(v * scale)));
  return `rgb(${to(r)}, ${to(g)}, ${to(b)})`;
}

const REDUCE_MQL = typeof window !== 'undefined'
  ? window.matchMedia?.('(prefers-reduced-motion: reduce)') ?? null
  : null;

function reduceMotionNow(): boolean {
  // 缓存 MQL：它是活的（系统偏好变化自动反映），逐帧路径上不该每次新建对象。
  return !!REDUCE_MQL?.matches;
}

/**
 * @param ring 0=中枢 1=一级部门 2=成员 3=Agent
 * @param p    总进度 0..1
 * @param af   节点在环上的角度占比（仅 ring=3：沿环线扫出）
 */
function intro2Reveal(ring: number, p: number, af = 0): number {
  const w = INTRO2_WINDOWS[Math.min(3, Math.max(0, ring))] ?? [0, 1];
  if (ring === 3) {
    const span = w[1] - w[0];
    const width = span * (1 - INTRO2_SWEEP);
    const start = w[0] + span * INTRO2_SWEEP * (af % 1);
    const end = start + width;
    if (p <= start) return 0;
    if (p >= end) return 1;
    return (p - start) / Math.max(1e-6, end - start);
  }
  if (p <= w[0]) return 0;
  if (p >= w[1]) return 1;
  return (p - w[0]) / Math.max(1e-6, w[1] - w[0]);
}

const LOOK_DEPTH = Number.isFinite(DEPTH_RAW) && DEPTH_RAW >= 0.4 && DEPTH_RAW <= 2.2 ? DEPTH_RAW : DEPTH_DEFAULT;
// `?links=`（.444）：连线密度。按**确定性哈希**抽样 leaf 边，主干（父子部门）永远保留，
// 保证层级骨架可读。默认 1（全画）；判定见 deploy/legion-metrics/links.mjs。
// 不用随机数：同一张图每次必抽同一批，否则刷新后拓扑变样会被当成网络在抖。
const LINKS_RAW = typeof window !== 'undefined'
  ? Number(new URLSearchParams(window.location.search).get('links') || '')
  : NaN;
// `.446` 起：**窄屏默认 0.6**（叶子连线保留 64%，主干 14 条全留）。
// 依据：390 视口上连线像素占比高、节点本来就密，抽掉 36% 叶子边后骨架更读得出来；
// 桌面保持全量（信息优先）。回退：`?links=1`。
const LINK_DEFAULT = typeof window !== 'undefined' && window.innerWidth < 640 ? 0.6 : 1;
const LINK_KEEP = Number.isFinite(LINKS_RAW) && LINKS_RAW > 0 && LINKS_RAW <= 1 ? LINKS_RAW : LINK_DEFAULT;
// `?intro=fly`（.457 变体）：入场的「穿层」版本 —— 除了 0.62×→1.0× 的推镜，
// 镜头还从更低的角度（pitch 小 0.55 rad）抬升到最终视角，像从层间斜插进来再立起。
// 为什么值得试：现有入场是纯缩放，观感是「放大」；加俯仰变化后是「换了个观察位置」，
// 这属于视角层面的改变（不是某个元素变亮），失败也不会影响信息可读性。
// 默认仍是 `zoom`（纯推镜），只有 `?intro=fly` 才启用；判据见 deploy/legion-metrics/intro-fly.mjs：
//   pitch 单调抬升、终点等于目标视角（不残留偏差）、稳定耗时 ≤ 3200ms、反向 0、zoom 幅度不劣化。
// `.457` 起：**桌面默认 fly**（≥768px），窄屏保持纯推镜。
// 依据（§78.5pre，生产实测）：1440 俯仰 +0.386、稳定 742ms、0 反向、缩放幅度 0.325 不劣化；
// 窄屏虽然也达标（+0.437 / 791ms），但 390 视口视野窄，低俯仰起手时画面切得更狠，
// 需要在真机上单独量一轮再决定 —— 与 `.445` 的 depth 默认分档同一处理方式。
// 回退：`?intro=zoom`（桌面回到纯推镜）；强制：窄屏加 `?intro=fly`。
const INTRO_PARAM = typeof window !== 'undefined'
  ? new URLSearchParams(window.location.search).get('intro')
  : null;
// `.460` 起：**全宽默认 fly**（含窄屏）。依据（§78.5quater）：390 视口 + fly 在
// 「无 GPU 的软件渲染」机器上没有触发降级，且终态/标签/边界四条不变量全过。
// 兜底仍在：守不住 30fps 会自动秒到位；回退：`?intro=zoom`；强制完整：`?intro=full`。
const INTRO_MODE: 'fly' | 'zoom' = INTRO_PARAM === 'zoom' ? 'zoom' : 'fly';
// `.458` 自适应降级：入场期间如果这台设备连 30fps 都守不住，就别硬飞完 900ms ——
// 低端机/软件渲染上「卡着飞一半」比「直接到位」更难受。判据：最近 6 帧的中位帧间隔 > 33ms。
// 关闭方式：`?intro=full`（测量几何、或想强制看完整入场时用）。
const INTRO_ADAPTIVE = INTRO_PARAM !== 'full';
// `?labels=legacy`：回到「一级部门也必须 span≥1/放大才画名字」的旧行为。
// 用途：同一个构建内做 A/B（否则改前产物没有坐标探针，两组数根本不可比 —— 2026-11-11 踩过）。
const LABELS_MODE = typeof window !== 'undefined'
  ? (new URLSearchParams(window.location.search).get('labels') === 'legacy' ? 'legacy' : 'all')
  : 'all';
const INTRO_PITCH_DELTA = 0.55;

function keepEdge(from: string, to: string): boolean {
  if (LINK_KEEP >= 1) return true;
  const key = `${from}|${to}`;
  let h = 5381;
  for (let i = 0; i < key.length; i += 1) h = ((h << 5) + h + key.charCodeAt(i)) >>> 0;
  return (h % 1000) < LINK_KEEP * 1000;
}
// 缩放范围：之前 0.62–2.4 太窄（自动取景后就剩 1.6× 可用），
// admin 反馈「滚轮能滚动的幅度太少」。放到 0.25–8，并让每格滚轮快一点。
const MIN_ZOOM = 0.25;
const MAX_ZOOM = 8;
// 聚焦部门时的取景保底倍率：低于它就看不出「只看这个部门」的实感。
const FOCUS_ZOOM = 1.35;
// 镜头转向的固定时长：巡礼切层/跳转都在这个时间内停稳，可被测。
const YAW_ANIM_MS = 480;
// 越往下的层级，镜头推得越近：顶层部门先看全貌，子部门再凑近看细节。
// 巡礼因此有了「由外向内」的层次感，而不是每一步都同倍率。
const FOCUS_ZOOM_BY_DEPTH = (depth: number) => Math.min(2, FOCUS_ZOOM + 0.35 * (Math.max(1, depth) - 1));
const SPIN_RAD_PER_SEC = 0.027;
const IDLE_BEFORE_SPIN = 3000;

const KIND_LABEL: Record<LegionNode['kind'], string> = {
  core: '网络',
  group: '部门',
  person: '成员',
  agent: 'Agent',
};

/** 世界坐标里的节点半径（屏幕半径 = 世界半径 × 透视缩放）。 */
const WORLD_R: Record<LegionNode['kind'], number> = {
  core: 0.085,
  group: 0.052,
  person: 0.033,
  agent: 0.021,
};

function nodeBody({ item, projected: p }: SceneNode<LegionNode>, people: number, agents = 0) {
  const crowd = item.kind === 'person' && people > LEGION_LABEL_PEOPLE ? 0.78 : 1;
  // Agent 头像随规模收缩：331 个时环上相邻点实测只有 ~9.5px 间距，而头像直径 12.4px，
  // 必然对叠成一团（2026-11-07 实测 124 对）。用 sqrt(200/n) 收缩到 0.78，
  // 让「每像素多少个点」保持稳定；200 个以下不缩，小规模时头像仍然够大。
  const agentShrink = item.kind === 'agent' && agents > 200
    ? Math.max(0.62, Math.sqrt(200 / agents))
    : 1;
  const worldR = item.kind === 'group' ? deptWorldRadius(item.depth ?? 1) : WORLD_R[item.kind];
  const coreScale = item.kind === 'core' ? CORE_SCALE : 1;
  const radius = Math.max(1.4, worldR * p.scale * crowd * agentShrink * coreScale);
  return { radius, ...(item.kind === 'group' ? departmentDisc(radius) : { rx: radius, ry: radius }) };
}

function readTokens() {
  const cs = getComputedStyle(document.documentElement);
  const v = (name: string, fallback: string) => cs.getPropertyValue(name).trim() || fallback;
  return {
    bg: v('--bg', '#0b0b0d'),
    fg: v('--fg', '#e5e7eb'),
    muted: v('--fg-muted', '#9ca3af'),
    dim: v('--fg-dim', '#6b7280'),
    border: v('--border', '#26262b'),
    surface: v('--bg-secondary', '#161618'),
    accent: v('--accent', '#8b5cf6'),
    accentFg: v('--accent-fg', '#ffffff'),
    success: v('--success', '#10b981'),
    warning: v('--warning', '#f59e0b'),
    danger: v('--danger', '#ef4444'),
    info: v('--info', '#3b82f6'),
  };
}

type Tokens = ReturnType<typeof readTokens>;

/** 底色是不是深色。浅底上「辉光」会变成一圈脏灰，必须换画法：
 *  深底靠 shadowBlur 发光，浅底靠实心 + 描边。 */
function isDarkBg(hex: string): boolean {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return true;
  const h = m[1].length === 3 ? m[1].split('').map(c => c + c).join('') : m[1];
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 128;
}

/** token 颜色 → 带 alpha 的 rgba（Canvas 渐变要 alpha 停靠点）。
 *  token 目前都是 #rrggbb；万一主题换成 rgb()/oklch，退回一个中性紫，
 *  不让一个颜色格式把整张图搞成透明。 */
function hexToRgba(color: string, alpha: number): string {
  const hex = color.trim();
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex);
  if (m) {
    const h = m[1].length === 3 ? m[1].split('').map(c => c + c).join('') : m[1];
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    return `rgba(${r},${g},${b},${alpha})`;
  }
  const rgb = /^rgba?\(([^)]+)\)$/i.exec(hex);
  if (rgb) {
    const [r, g, b] = rgb[1].split(',').map(v => parseFloat(v));
    return `rgba(${r},${g},${b},${alpha})`;
  }
  return `rgba(139,92,246,${alpha})`;
}

function statusColor(status: string | undefined, tk: Tokens): string {
  if (status === 'working') return tk.success;
  if (status === 'blocked') return tk.warning;
  if (status === 'error') return tk.danger;
  // 神明：深底上灰色会「消失」，离线/空闲不要换成灰，改用主色降透明度。
  if (status === 'idle') return tk.fg;
  return tk.fg;
}

function nodeColor(node: LegionNode, tk: Tokens, statusByAlias: Map<string, string>): string {
  if (node.kind === 'core') return tk.accent;
  if (node.kind === 'group') return tk.info;
  // 神明 2026-10-27：层次只靠明度 —— 人环 --fg，Agent 环 --fg-muted，
  // 不新增颜色。有状态的 Agent 仍然按成功/阻塞/错误上色。
  if (node.kind === 'agent') {
    const st = statusByAlias.get(node.label);
    if (!st || st === 'idle') return tk.muted;
    return statusColor(st, tk);
  }
  // 成员：有任意 Agent 在跑就跟着亮；否则用正文色（比 Agent 环亮一档）。
  const working = node.agentCount > 0 && statusByAlias.get(node.label) === 'working';
  return working ? tk.success : tk.fg;
}

/** 光晕精灵缓存：一个颜色一张 128×128 的径向渐变贴图，按需缩放。
 *  逐帧 shadowBlur 在软件光栅下开销极大（headless 实测 30fps），
 *  预先画好再 drawImage 是同类效果里最便宜的做法。 */
/** 头像图片缓存：同一个 URL 只 new 一次 Image，加载完由渲染循环自动画出来
 *  （循环每帧都在跑，不需要额外的 re-render）。 */
const AVATAR_IMAGES = new Map<string, HTMLImageElement>();
function avatarImage(url: string): HTMLImageElement | null {
  if (!url) return null;
  let img = AVATAR_IMAGES.get(url);
  if (!img) {
    img = new Image();
    img.decoding = 'async';
    img.src = url;
    AVATAR_IMAGES.set(url, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

const HALO_CACHE = new Map<string, HTMLCanvasElement>();
function haloFor(color: string): HTMLCanvasElement {
  const hit = HALO_CACHE.get(color);
  if (hit) return hit;
  const S = 128;
  const cv = document.createElement('canvas');
  cv.width = S;
  cv.height = S;
  const g = cv.getContext('2d');
  if (g) {
    const grad = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    grad.addColorStop(0, hexToRgba(color, 0.55));
    grad.addColorStop(0.45, hexToRgba(color, 0.22));
    grad.addColorStop(1, hexToRgba(color, 0));
    g.fillStyle = grad;
    g.fillRect(0, 0, S, S);
  }
  HALO_CACHE.set(color, cv);
  return cv;
}

/** 深空微尘：相位只跟 yaw 走，录屏绕一圈回到原点时微尘也回到原位，
 *  所以无缝循环不会被它破坏；减少动态效果时相位固定为 0。 */
function makeDust(count: number) {
  let seed = 20261031;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  return Array.from({ length: count }, () => ({
    x: rand(),
    y: rand(),
    r: 0.5 + rand() * 0.8,
    a: 0.04 + rand() * 0.12,
    par: 1 + Math.floor(rand() * 3), // 整数圈数，yaw+2π 时回到原位
    amp: 6 + rand() * 20,
    phase: rand() * Math.PI * 2,
    tint: rand() < 0.22 ? 'accent' : 'fg',
  }));
}

const DUST = typeof window === 'undefined' ? [] : makeDust(64);



/** 确定性星空（同一块画布每次刷新星位一致，不会「闪」成噪点）。 */
function makeStars(count: number) {
  let seed = 20261026;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  return Array.from({ length: count }, () => ({
    x: rand(),
    y: rand(),
    r: 0.4 + rand() * 1.1,
    a: 0.08 + rand() * 0.32,
    speed: 0.3 + rand() * 1.4,
  }));
}

export default function Legion3DPage() {
  // #1636-P1 —— 当前选中网络拼进 SWR key（切网即换 key，避免串网）。
  const { networkId, ready: networkReady } = useNetworkId();
  const router = useRouter();
  const [selected, setSelected] = useState<string | null>(null);
  const [chatAlias, setChatAlias] = useState<string | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  // 大网络提示条：一次会话里关掉就不再弹（sessionStorage）。
  const [hintDismissed, setHintDismissed] = useState(false);
  // 键盘/读屏入口：canvas 本身没法被 Tab 遍历，给一个可滚动的节点列表。
  const [listOpen, setListOpen] = useState(false);
  // 缩放倍率是给用户看的数字：view.zoom 在 ref 里（每帧读），单独镜像一份 state。
  const [zoomPct, setZoomPct] = useState(Math.round(DEFAULT_VIEW.zoom * 100));
  // 全屏演示：给会议室/PPT 用 —— 把整张拓扑铺满屏幕，只剩画布与图例。
  const [isFullscreen, setIsFullscreen] = useState(false);
  // 净屏：把标题/按钮/图例/提示全隐掉，只留拓扑 —— 截屏、做 PPT 用。
  const [cleanView, setCleanView] = useState(false);
  // 图例即筛选：点「运行中」只看在跑的 Agent，再看部门/人环做背景。
  const [statusOnly, setStatusOnly] = useState<'working' | 'idle' | 'blocked' | 'error' | 'offline' | null>(null);
  const [copied, setCopied] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const helpRef = useRef<HTMLDivElement | null>(null);
  const [toolsOpen, setToolsOpen] = useState(false);
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const toolsToggleRef = useRef<HTMLButtonElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const [spin, setSpin] = useState(true);
  const [flow, setFlow] = useState(true);
  const [reducedMotion, setReducedMotion] = useState(false);
  // `.531`：中心区三方案的站内切换入口。
  // 背景：`?core=` 三个变体（环 / 大 / 无）此前只能手改 URL 才能比较，
  // 而"选哪一个"正是军团视觉上唯一悬着的主张。给一个能点的入口，
  // 让"看军团的人"自己在页面上翻三遍再拍板，而不是看我给的静态截图。
  // 实现注意：几何在模块加载时按常量构建（CORE_TICKS / CORE_BIG），
  // 所以切换必须整页导航 —— 这里不做客户端热切换的假动作。
  const [coreMode, setCoreMode] = useState<'ticks' | 'big' | 'both' | 'off' | null>(null);
  useEffect(() => {
    const VALID = ['ticks', 'big', 'both', 'off'] as const;
    type Mode = typeof VALID[number];
    const p = new URLSearchParams(window.location.search).get('core');
    const stored = (() => { try { return localStorage.getItem('legion-core-mode'); } catch { return null; } })();
    // `.537`：显式 URL 参数优先，并记住用户的选择；没参数但有记忆值时，
    // 本次会话内定向一次（几何按模块常量构建，必须靠 URL 才能生效）。
    if (p && (VALID as readonly string[]).includes(p)) {
      try { localStorage.setItem('legion-core-mode', p); } catch {}
      setCoreMode(p as Mode);
      return;
    }
    if (stored && (VALID as readonly string[]).includes(stored)) {
      let redirected = false;
      try { redirected = sessionStorage.getItem('legion-core-redirect') === '1'; } catch {}
      if (!redirected) {
        try { sessionStorage.setItem('legion-core-redirect', '1'); } catch {}
        const url = new URL(window.location.href);
        if (stored === 'ticks') url.searchParams.delete('core');
        else url.searchParams.set('core', stored);
        window.location.replace(url.toString());
        return;
      }
      setCoreMode(stored as Mode);
      return;
    }
    setCoreMode('both');
  }, []);
  const cycleCoreMode = useCallback(() => {
    if (!coreMode) return;
    const next = coreMode === 'both' ? 'off' : coreMode === 'off' ? 'ticks' : coreMode === 'ticks' ? 'big' : 'both';
    const url = new URL(window.location.href);
    // `.537`：即使是「环」也显式写 ?core=ticks —— 否则"删掉参数"与"从未选择"无法区分，
    // 记忆值会与几何不一致（探针实测：按钮显示混合、画布还是环）。
    url.searchParams.set('core', next);
    window.location.assign(url.toString());
  }, [coreMode]);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  // 演示/录屏模式：隐藏鼠标与悬浮提示、匀速环绕，并可直接导出 16 秒循环。
  const [presenting, setPresenting] = useState(false);
  // 演示前自检：后台标签页/减动效/窗口过小都会让录屏白拍，进入演示时就地说明。
  const [presentChecks, setPresentChecks] = useState<string[] | null>(null);
  const runPresentChecks = useCallback(() => {
    const issues: string[] = [];
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
      issues.push('标签页在后台，录到的会是静止帧');
    }
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      issues.push('系统开启「减少动态效果」，巡礼不会自动推进');
    }
    if (typeof window !== 'undefined' && (window.innerWidth < 1280 || window.innerHeight < 720)) {
      issues.push('窗口小于 1280×720，导出会缩放');
    }
    setPresentChecks(issues);
  }, []);
  // 与 2D 对齐：大网络里列表很长，可只看部门与圆心。
  const [listDeptsOnly, setListDeptsOnly] = useState(false);
  // 与 2D 共用同一个本地偏好：切视图后不用重新勾一次。
  useEffect(() => {
    setListDeptsOnly(window.localStorage.getItem('legion-list-depts-only') === '1');
  }, []);
  const toggleDeptsOnly = (next: boolean) => {
    setListDeptsOnly(next);
    window.localStorage.setItem('legion-list-depts-only', next ? '1' : '0');
  };
  const [tour, setTour] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [captureProgress, setCaptureProgress] = useState(0);
  const [captureError, setCaptureError] = useState('');
  const [captureInfo, setCaptureInfo] = useState('');
  const [size, setSize] = useState({ width: 0, height: 0 });
  // 舞台高度按「窗口底 − 舞台顶 − 父级底部安全区」算：顶部有 HealthBanner、
  // 手机底部有 5rem 安全区，写死 100vh 一定会多出一条滚动条。
  const [stageHeight, setStageHeight] = useState<number | null>(null);

  const wrapRef = useRef<HTMLDivElement | null>(null);
  const headerRef = useRef<HTMLDivElement | null>(null);
  const footerRef = useRef<HTMLDivElement | null>(null);
  // `.525`：320×568 下页脚 chrome 高 183px（超过画布一半），把取景安全区挤到 72px，
  // fit 无解后内容溢出 10px。这里在极小高度下压缩 chrome：图例单行横向滚动、
  // 隐藏两句长说明（读屏文案 #legion-3d-hint 仍在）。判据见 evidence/legion-perf-524。
  const [tightHeight, setTightHeight] = useState(false);
  useEffect(() => {
    const read = () => setTightHeight(window.innerHeight < 620);
    read();
    window.addEventListener('resize', read);
    return () => window.removeEventListener('resize', read);
  }, []);
  const fitBoundsRef = useRef<LabelRect | null>(null);
  const visBoundsAcc = useRef({ minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity, count: 0 });
  const labelUiRectsRef = useRef<LabelRect[]>([]);
  const corePhaseRef = useRef(0);
  const flowTimeRef = useRef(0);
  const flowRef = useRef(true);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  // `?perf=1` 的读数节点：按 500ms 直接写 textContent（不 setState），避免诊断本身制造重渲染。
  const perfElRef = useRef<HTMLDivElement | null>(null);
  // `?perf=1` 的 HUD 不能参与服务端渲染（2026-11-11）：服务端读不到 window.location，
  // PERF_HUD 在服务端恒为 false、客户端为 true ⇒ 结构不一致 ⇒ React #418（实测 5/5 复现）。
  // 改成「挂载后再决定是否渲染」：首帧与 SSR 一致，HUD 在 effect 之后出现。
  // 其余 URL 开关（?weights/?intro2/?depth）只影响 canvas 绘制、不影响 DOM 结构，故无需处理。
  const [perfHudOn, setPerfHudOn] = useState(false);
  useEffect(() => {
    if (PERF_HUD) setPerfHudOn(true);
  }, []);
  const viewRef = useRef({ ...DEFAULT_VIEW, pitch: pitchDefault(typeof window !== 'undefined' && window.innerWidth < 640) });
  const spinRef = useRef(true);
  const selectedRef = useRef<string | null>(null);
  const lastInteract = useRef(0);
  const yawTarget = useRef<number | null>(null);
  // 部门切换的「抬升-落位」：大角度转场时镜头在中段略微拉远再落回，
  // 不再从画面中心一眼糊过去。纯装饰，减少动态效果下不跑（peak 恒为 0）。
  const camArcRef = useRef<{ t0: number; peak: number }>({ t0: 0, peak: 0 });
  const presentingRef = useRef(false);
  // 军团配色（默认深空；设置里可切暖金）。用 ref 让绘制循环每帧读到最新值。
  const legionPalette = useLegionPalette();
  const paletteRef = useRef<LegionPalette>(legionPalette);
  paletteRef.current = legionPalette;
  const [shareInfo, setShareInfo] = useState('');
  const [exportHigh, setExportHigh] = useState(false);
  const sharedView = useRef<{ yaw: number; pitch: number; zoom: number } | null>(null);
  // 分享视角生效后先锁住自动取景：尺寸观察器晚一帧回调时也会触发 fit，
  // 不锁就会把链接里的角度立刻覆盖掉。"重置视角"会解锁。
  const sharedLock = useRef(false);
  const tourRef = useRef(false);
  const tourAt = useRef(0);
  // 演示/录屏的镜头呼吸相位（只在 0–1 之间循环，录屏首尾自然对齐）。
  const breathRef = useRef(0);
  const tourIndex = useRef(-1);
  // 巡礼可以暂停：讲解时不会被动跟着镜头跑。
  const tourPausedRef = useRef(false);
  const [tourPaused, setTourPaused] = useState(false);
  // 演示时控制条 4 秒不动就淡出：投屏/讲解画面更干净；动鼠标或按键立刻恢复。
  // 只淡出、不移除，也不改 pointer-events —— 套件里有大量点击演示控件的用例。
  const [chromeIdle, setChromeIdle] = useState(false);
  // 进度条（第 N/M 步 + 本步剩余比例）。每帧 setState 会把画布拖垮，
  // 所以节流到 ~4Hz。
  const [tourProgress, setTourProgress] = useState<{ index: number; total: number; frac: number } | null>(null);
  const tourProgressAt = useRef(0);
  const captureRef = useRef<null | {
    startedAt: number; startYaw: number; durationMs: number; mime: string; width: number; height: number;
    out: HTMLCanvasElement; octx: CanvasRenderingContext2D;
    recorder: MediaRecorder; stream: MediaStream; chunks: Blob[]; finished: boolean; cancelled: boolean; timer: number | null; safety: number | null;
  }>(null);
  // 交互中（拖动/缩放）先降特效，停手 180ms 后恢复 —— 大网络里保证跟手。
  const interactingUntil = useRef(0);
  // 首屏 / 重置视角后自动取景（见渲染循环里的 fitPending 分支）。
  const fitPending = useRef(true);
  // `.558` 安全区纪元：每次 `measure()` 判定"边界变了"就 +1；取景成功时把当时的纪元记下来。
  // 为什么要多这一个数：`fitPending` 只是**一次性事件**，一旦被判据的某一帧消费掉就没了；
  // 而实测（2026-11-14，延迟 `/api/hub/session-status` 可 100% 复现）图例晚出现 ⇒ 安全区 760→729，
  // 若这次变化落在取景被挡的窗口里，画面就永久停在按 760 算出来的 zoom 1.240（内容 764px，越出 35px）。
  // 纪元的意思是"取景必须用当前这份边界算过一次"，被挡也不会丢：不匹配就下一帧再来。
  const boundsEpochRef = useRef(0);
  const fittedEpochRef = useRef(-1);
  const lastFitSize = useRef<{ w: number; h: number } | null>(null);
  // 用户自己缩放过就尊重他的视角；只有「还没动过」时，尺寸变化（首帧
  // 布局落定、窗口缩放）才重新取景。
  const userAdjusted = useRef(false);
  // 首次进入的「镜头推近」：从 0.62× 缓动到取景比例，约 0.9 秒。
  // 只在第一次打开时跑一次（sessionStorage 记住），并尊重 prefers-reduced-motion。
  const introRef = useRef<{ t0: number; from: number; to: number; pitchFrom: number; pitchTo: number } | null>(null);
  const intro2T0Ref = useRef<number | null>(null);
  // 入场自适应降级用的最近帧间隔（毫秒）。只保留 6 个样本，稳态零开销。
  const frameGapsRef = useRef<number[]>([]);
  // 降级发生次数。结构上 introRef=null 后不会再进分支，但显式计数才可断言「一次入场只降级一次」
  // （评审 2026-11-11：怕将来有人把 abort 挪到别处，变成每帧都降级）。
  const introAbortCountRef = useRef(0);
  // 本帧已放置的标签矩形（仅 debug 导出用）。用 ref 是因为导出点在绘制之前、
  // 标签块在之后；ref 让「导出上一帧的快照」在稳态下等价（1 帧延迟肉眼无差）。
  const labelRectsRef = useRef<Array<{ text: string; kind: string; depth: number | null; x: number; y: number; w: number; h: number; ownerId: string; ownX: number; ownY: number }>>([]);
  // 标签三计数（attempted / placed / dropped）+ 「进入队列的一级部门数」。
  // 评审 2026-11-11：只报「画了几个」无法定位「少给的那几个」发生在哪一步，
  // 三个数一出就能区分「过滤阶段 / 放置阶段 / 导出阶段」。
  // 条件引线计数（.466）：用于断言「引线数 == 歧义数」，避免引线数量悄悄漂移。
  const leaderCountRef = useRef(0);
  // 「需挪标签而不是画线」的计数（引线会穿过误认对象的椭圆时）
  const movePendingRef = useRef(0);
  // 以及「线太短等于没画」的退化情形
  const degenerateRef = useRef(0);
  // 引线几何快照（仅 debug）：让「线是否指向自己的椭圆」可被坐标校验，而不是只数条数。
  const leaderRectsRef = useRef<Array<{ text: string; fromX: number; fromY: number; toX: number; toY: number; ownX: number; ownY: number; ownRx: number; ownRy: number; dOwnB: number; dOtherB: number; labelEdgeFromCenter: number; len: number; crossesOther: boolean; prescription: 'leader-line' | 'move-label-pending' | 'degenerate' }>>([]);
  const labelStatsRef = useRef<{ attempted: number; placed: number; dropped: number; wantedDepth1: number }>({ attempted: 0, placed: 0, dropped: 0, wantedDepth1: 0 });
  // 降级后的「取景静默窗口」：实测降级那一帧之后，fit 会立刻启动一次 zoomAnim，
  // 把落点从 a.to 改成 1.28–1.36（且每次不同，取决于当时 content 比例）。
  // 静默到「入场本该结束的时刻」，让降级路径的终态稳定且不近于完整入场。
  const abortQuietUntilRef = useRef(0);
  const yawAnimRef = useRef<{ t0: number; from: number; to: number } | null>(null);
  const introDone = useRef(false);
  // 入场第二段：部门环依次点亮。跟 intro 同时启动，但比镜头缓动（480ms）活得久，
  // 所以单独一个时间基准；结束后置 null，稳态每帧零开销。
  const revealT0 = useRef<number | null>(null);
  const revealOrderRef = useRef<{ nodes: unknown; order: Map<string, number> }>({ nodes: null, order: new Map() });
  const dragRef = useRef<{ x: number; y: number; yaw: number; pitch: number; moved: number } | null>(null);
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const pinchRef = useRef<{ span: number; dist: number } | null>(null);
  const screenRef = useRef<Array<SceneNode<LegionNode>>>([]);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const hoverRef = useRef<string | null>(null);
  // 呼吸相位：-1 = 当前没有聚焦/选中的部门（不呼吸），0..1 = 绘制实际使用的相位。
  const breathePhaseRef = useRef(-1);
  const lastViewExpose = useRef(0);
  // 节点实体在屏幕上的包围盒（含描边/呼吸余量）。窄屏取景到底有没有把图装进去，
  // 不能靠看截图判断——把实测数字写到画布上，断言才有依据。
  const lastFitExpose = useRef(0);
  // 聚焦部门时请求一次重新取景：镜头会重新框住画面，并保底 1.35×，
  // 让「只看这个部门」在画面上也有换视角的实感。走的是既有取景逻辑，
  // 不另起一套动画——之前那版独立缓动就是被取景覆盖掉的（实测停在 86%）。
  const focusZoomRef = useRef(0);
  // 聚焦/解除聚焦时的缩放缓动；没有它，镜头会一帧内跳到位（偏航是缓动的，缩放却在跳）。
  const zoomAnimRef = useRef<{ t0: number; from: number; to: number } | null>(null);
  // 层级预览：鼠标停在某部门（或键盘停在列表某行）时，其它层压暗、同层保持，
  // 并在画面上标明「第 N 层 · 同层 M 个部门」。渲染读 ref，DOM 角标读 state。
  const depthPreviewRef = useRef<number | null>(null);
  const [depthPreview, setDepthPreview] = useState<number | null>(null);
  const applyDepthPreview = useCallback((depth: number | null) => {
    if (depthPreviewRef.current === depth) return;
    depthPreviewRef.current = depth;
    setDepthPreview(depth);
  }, []);
  // 悬停提示需要指针位置（canvas 坐标），只存在 ref 里，避免每帧 setState。
  const hoverPos = useRef<{ x: number; y: number } | null>(null);
  const starsRef = useRef(makeStars(160));
  // 布局取证用：?debug=1 时把每帧投影结果（屏幕坐标 + 半径）挂到 window，
  // 供叠压/中心空洞/盘面遮挡这类**构图指标**量化。只读导出，不参与渲染。
  const debugProjRef = useRef(typeof window !== 'undefined' && window.location.search.includes('debug=1'));
  // 点部门：镜头转到它正面（沿用 yawTarget 的缓动），并在落点闪一圈，
  // 让人知道「我飞到这里了」。闪圈用 HTML 覆盖层，不写进画布的每帧绘制。
  const [flyFlash, setFlyFlash] = useState<{ x: number; y: number; r: number; label: string } | null>(null);
  const flyTimer = useRef<number | null>(null);

  // 换数据 key 不会重置本地状态；旧节点 id 会让新网络所有节点落进淡出分支。
  // 只在网络身份改变时清理，同网络轮询/重新验证保留当前选择。
  const [viewNetworkId, setViewNetworkId] = useState(networkId);
  if (viewNetworkId !== networkId) {
    setViewNetworkId(networkId);
    setSelected(null);
    setChatAlias(null);
    setFocus(null);
    setZoomPct(Math.round(DEFAULT_VIEW.zoom * 100));
  }
  // 分享链接：`?view=yaw,pitch,zoom` 在首帧前写进 ref，等网络就绪后再应用，
  // 免得被“换网络重置视角”覆盖。非法数值直接忽略，不报错也不假装生效。
  useEffect(() => {
    const raw = new URLSearchParams(window.location.search).get('view');
    if (!raw) return;
    const [yaw, pitch, zoom] = raw.split(',').map(Number);
    if (![yaw, pitch, zoom].every(Number.isFinite)) return;
    sharedView.current = {
      yaw,
      pitch: Math.min(1.1, Math.max(-1.1, pitch)),
      zoom: Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom)),
    };
  }, []);

  useEffect(() => {
    hoverRef.current = null;
    hoverPos.current = null;
    yawTarget.current = null;
    yawAnimRef.current = null;
    introRef.current = null;
    // `.559`：俯角必须由 pitchDefault 决定 —— 之前这里直接写 `{ ...DEFAULT_VIEW }`，
    // 桌面端（无保存视角、无分享链接）就永远停在 DEFAULT_VIEW.pitch，
    // `?pitch=` 只在"窄屏"和"有保存视角"两条支路里被读过。
    // 实测（evidence/probes/legion-pitch-param.mjs）：?pitch=0.20 / 0.85 / 1.40 的
    // Agent 环投影高宽比都是 0.927–0.929（sin 俯角），完全一样；而 ?view= 通道 0.711 / 0.968 正常。
    const narrowInit = typeof window !== 'undefined' && window.innerWidth < 640;
    viewRef.current = { ...DEFAULT_VIEW, pitch: pitchDefault(narrowInit) };
    fitPending.current = true;
    userAdjusted.current = false;
    lastFitSize.current = null;
    const shared = sharedView.current;
    if (shared) {
      viewRef.current = { ...DEFAULT_VIEW, ...shared };
      if (PITCH_PARAM !== null) viewRef.current.pitch = PITCH_PARAM; // `.559` 诊断参数优先
      else {
        // `.582` 用户记住的俯角预设（直接读存储，避免把 pitchMode 拉进首屏 effect 的依赖）
        try { if (localStorage.getItem('anet-legion-pitch') === 'readable') viewRef.current.pitch = 0.75; } catch { /* ignore */ }
      }
      setZoomPct(Math.round(shared.zoom * 100));
      userAdjusted.current = true;
      introDone.current = true;
      introRef.current = null;
      fitPending.current = false;
      sharedLock.current = true;
      return;
    }
    // 没有分享链接时，恢复本机记住的视角（只认有限数值）。
    let saved: { yaw?: number; pitch?: number; zoom?: number } | null = null;
    try { saved = JSON.parse(localStorage.getItem(`legion3d-view:${networkId}`) || 'null'); } catch { saved = null; }
    if (saved && [saved.yaw, saved.pitch, saved.zoom].every(value => typeof value === 'number' && Number.isFinite(value))) {
      viewRef.current = {
        ...DEFAULT_VIEW,
        yaw: saved.yaw as number,
        pitch: Math.min(1.1, Math.max(-1.1, saved.pitch as number)),
        zoom: Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, saved.zoom as number)),
      };
      if (PITCH_PARAM !== null) viewRef.current.pitch = PITCH_PARAM;
      setZoomPct(Math.round(viewRef.current.zoom * 100));
      sharedLock.current = true;
      return;
    }
    // 没有保存过视角：俯角统一收口（窄屏更陡，桌面定稿，`?pitch=` 覆盖）。
    // 只改 pitch，不重置 yaw/zoom —— 否则会把上面已经算好的视角打回默认值。
    if (typeof window !== 'undefined') {
      viewRef.current = { ...viewRef.current, pitch: pitchDefault(window.innerWidth < 640) };
    }
  }, [networkId]);

  // `.605`：`?demo=1` —— 官网/README 用的示例数据模式。
  // 开关必须在 mount 后读（模块顶层读会让 SSR 与首帧不一致，见 `.597` 的 #418 教训）。
  // 打开后三个 SWR 的 key 全为 null ⇒ **一个 /api/hub 请求都不发**，只用本地夹具。
  const [demoOn, setDemoOn] = useState(false);
  const demoRef = useRef(false);
  const demoFramed = useRef(false);
  useEffect(() => { demoRef.current = demoOn; }, [demoOn]);
  useEffect(() => {
    try { setDemoOn(new URLSearchParams(window.location.search).get('demo') === '1'); } catch { /* 忽略 */ }
  }, []);
  const demo = useMemo(() => (demoOn ? buildDemoData() : null), [demoOn]);

  const people = useSWR<PeopleResponse>(!demo && networkReady && networkId ? scopedUrl('/api/hub/people?limit=200&offset=0', networkId) : null, legionFetcher, {
    refreshInterval: 30000,
    shouldRetryOnError: false,
  });
  const hierarchy = useSWR<DepartmentsResponse | null>(!demo && networkReady && networkId ? scopedUrl('/api/hub/departments', networkId) : null, deptFetcher, {
    refreshInterval: 60000,
    shouldRetryOnError: false,
  });
  const status = useSWR<StatusResponse>(!demo && networkReady && networkId ? scopedUrl('/api/hub/session-status', networkId) : null, legionFetcher, {
    refreshInterval: 15000,
    shouldRetryOnError: false,
  });

  // `.638`：`?flow=live` 的开关必须**挂载后**再决定 —— 直接在模块级读 window
  // 会让 SSR(false) 与首帧(true) 不一致，实测线上触发 React #418（文本 hydration 不匹配）。
  const [flowLive, setFlowLive] = useState(false);
  useEffect(() => {
    setFlowLive(new URLSearchParams(window.location.search).get('flow') === 'live');
  }, []);
  const flowLiveRef = useRef(false);
  flowLiveRef.current = flowLive;

  // `.638`：仅在 ?flow=live 时拉任务流，默认路径完全不发这个请求。
  type FlowTask = { from_node_id?: string | null; to_node_id?: string | null; from_name?: string | null; created_at?: string | null };
  const flowTasks = useSWR<{ ok?: boolean; tasks?: FlowTask[] }>(
    flowLive && !demo && networkReady && networkId ? scopedUrl('/api/hub/tasks?limit=200', networkId) : null,
    legionFetcher,
    { refreshInterval: 30000, shouldRetryOnError: false },
  );
  const taskFlow = useMemo(() => {
    const list = flowTasks.data?.tasks ?? [];
    const truncated = list.length >= 200;
    const ts = list
      .map((t) => (t.created_at ? Date.parse(String(t.created_at).replace(' ', 'T')) : NaN))
      .filter((n) => Number.isFinite(n));
    const newest = ts.length ? Math.max(...ts) : 0;
    const cut = newest - 10 * 60 * 1000;
    const pairs = new Map<string, { from: string | null; to: string; count: number }>();
    for (const t of list) {
      const at = t.created_at ? Date.parse(String(t.created_at).replace(' ', 'T')) : NaN;
      if (!Number.isFinite(at) || at < cut) continue;
      const toId = t.to_node_id ? `agent:${t.to_node_id}` : null;
      if (!toId) continue;
      const fromId = !t.from_node_id || t.from_name === 'scheduler' ? null : `agent:${t.from_node_id}`;
      if (fromId === toId) continue;
      const key = `${fromId ?? 'core'}|${toId}`;
      const cur = pairs.get(key);
      if (cur) cur.count += 1;
      else pairs.set(key, { from: fromId, to: toId, count: 1 });
    }
    return { edges: [...pairs.values()], truncated, total: list.length };
  }, [flowTasks.data]);
  const taskFlowRef = useRef(taskFlow);
  taskFlowRef.current = taskFlow;

  const peopleList = demo ? demo.people : (people.data?.people ?? []);
  const orphans = demo ? demo.orphans : (people.data?.agents_without_owner ?? []);
  const layout = useMemo(() => {
    const built = buildLegionLayout({
      people: peopleList,
      orphans,
      departments: demo ? demo.departments : hierarchy.data?.departments,
      members: demo ? demo.members : hierarchy.data?.members,
    }, { projected: true, groupRadius: demo ? 0.72 : undefined });
    // 3D 专用：同深度、跨父部门的盘做角度松弛（§89：三对深碰撞全是 d2↔d2）。
    // 只改 angle，不动 radius/ring；2D 页面完全不经过这里（共享布局未改）。
    return { ...built, nodes: relaxDepartmentAngles(built.nodes, LOOK_TIER) };
  }, [peopleList, orphans, hierarchy.data, demo]);

  // 只在「结构变了」（人数/部门数/节点数）时重新取景；30s 轮询刷新同一批人
  // 不能把用户拖好的视角弹回去。
  const layoutSig = `${layout.nodes.length}:${layout.rings.length}:${layout.stats.people}`;
  useEffect(() => { fitPending.current = true; }, [layoutSig]);

  // /legion/3d?focus=<部门名>：和 2D、/org 的深链口径一致（按部门名匹配，
  // 不用 id —— id 是布局内部生成的，换一次数据就变了，链接会失效）。
  // 注意：URL 里的 focus 没应用完之前，不要往回写 URL —— StrictMode 会重跑
  // effect，一次性 guard 拦不住，会把 ?focus= 抹掉（踩过）。
  // ?present=1：直接进演示模式（PPT/录屏可以只放一条链接，不必现场点按钮）。
  // 只读一次 URL，不在退出后回写——用户按 Esc 退出就该退出。
  const presentDeeplinkSettled = useRef(false);
  const [tourPending, setTourPending] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || presentDeeplinkSettled.current) return;
    presentDeeplinkSettled.current = true;
    const params = new URLSearchParams(window.location.search);
    if (params.get('present') !== '1') return;
    presentingRef.current = true;
    setPresenting(true);
    // 深链必须和工具栏「演示模式」按钮做同一件事：只设 presenting 会让搜索框、
    // 工具栏、图例都留在画面里，取景也按「有页头页脚」算（实测画布 900 只按 660 取景，
    // 内容占屏高 57%）。一条链接投屏就该是干净的。
    setCleanView(true);
    runPresentChecks();
    // ?tour=1 连巡礼一起开：录屏只放一条链接就能直接开始讲。
    // 减少动态效果时不自动开（与按钮的 aria-disabled 一致，避免「链接能开、按钮不能」的矛盾）。
    // 直接读系统偏好：reducedMotion 是 state，首帧还是默认 false，
    // 用它判断会让「减动效下链接也自动开巡礼」，与按钮的 disabled 自相矛盾。
    const prefersReduce = typeof window !== 'undefined'
      && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (params.get('tour') === '1' && !prefersReduce) setTourPending(true);
  }, [runPresentChecks]);

  // 巡礼深链要等布局真的有部门（首帧只有圆心），所以单独等一次。
  useEffect(() => {
    if (!tourPending) return;
    const depts = tourOrder(layout.nodes);
    if (!depts.length) return;
    setTourPending(false);
    setTour(true);
    tourIndex.current = 0;
    setFocus(depts[0].id);
    yawTarget.current = depts[0].angle;
  }, [tourPending, layout.nodes]);

  const urlFocusSettled = useRef(false);
  // 深链指向的部门不存在时给明确提示（与 2D 同口径），而不是静默给一张没聚焦的图。
  const [focusMissing, setFocusMissing] = useState<string | null>(null);
  useEffect(() => {
    if (typeof window === 'undefined' || urlFocusSettled.current) return;
    const want = new URLSearchParams(window.location.search).get('focus');
    if (!want) { urlFocusSettled.current = true; return; }
    const node = layout.nodes.find(n => n.kind === 'group' && n.label === want);
    // 首帧布局里只有 core（nodes.length 1），不能据此判定「部门不存在」，
    // 否则一上来就把 ?focus= 判死、参数被清掉。
    const loaded = layout.stats.people + layout.stats.agents > 0;
    if (!node) {
      if (loaded) { urlFocusSettled.current = true; setFocusMissing(want); }
      return;
    }
    urlFocusSettled.current = true;
    setFocus(node.id);
    setSelected(node.id);
    let delta = node.angle - viewRef.current.yaw;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    yawTarget.current = viewRef.current.yaw + delta;
  }, [layout.nodes]);

  // /legion/3d?node=<名字>：从节点页/通知点进来时直接选中那个 Agent 或成员，
  // 并把镜头转到它所在的扇区。名字口径与节点页一致（Agent 用 alias）。
  const urlNodeSettled = useRef(false);
  useEffect(() => {
    if (typeof window === 'undefined' || urlNodeSettled.current) return;
    const want = new URLSearchParams(window.location.search).get('node');
    if (!want) { urlNodeSettled.current = true; return; }
    const node = layout.nodes.find(n => n.label === want && n.kind !== 'group');
    const loaded = layout.stats.people + layout.stats.agents > 0;
    if (!node) {
      // 数据到位还找不到 → 节点没了/拼错了，别把死参数一直挂在地址上。
      if (loaded) urlNodeSettled.current = true;
      return;
    }
    urlNodeSettled.current = true;
    setSelected(node.id);
    setFocus(null);
    let delta = node.angle - viewRef.current.yaw;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    yawTarget.current = viewRef.current.yaw + delta;
  }, [layout.nodes]);

  // 选中节点写回 URL（?node=），这样「这个 Agent 在军团里」的地址也能直接发人。
  useEffect(() => {
    if (typeof window === 'undefined' || !urlNodeSettled.current) return;
    const params = new URLSearchParams(window.location.search);
    const picked = selected ? layout.nodes.find(n => n.id === selected) : null;
    // 部门走 ?focus=，这里只写成员/Agent —— 否则写出来的 ?node=部门 读回时
    // 会被「节点深链不认部门」的规则忽略，变成坏链接。
    if (picked && picked.kind !== 'group' && picked.kind !== 'core') params.set('node', picked.label);
    else params.delete('node');
    const qs = params.toString();
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${qs ? `?${qs}` : ''}`);
  }, [selected, layout.nodes]);

  // 聚焦状态写回 URL，复制地址就能把同一个部门视角发给别人。
  useEffect(() => {
    if (typeof window === 'undefined' || !urlFocusSettled.current) return;
    const params = new URLSearchParams(window.location.search);
    const label = focus ? layout.nodes.find(n => n.id === focus)?.label : null;
    if (label) params.set('focus', label);
    else params.delete('focus');
    const qs = params.toString();
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${qs ? `?${qs}` : ''}`);
  }, [focus, layout.nodes]);

  const statusByAlias = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of (demo ? demo.sessions : (status.data?.sessions ?? []))) map.set(s.alias, s.status);
    return map;
  }, [status.data, demo]);

  // 图例带数量：一眼知道「现在有几个在跑」，不用逐个看。
  const statusCounts = useMemo(() => {
    const counts = { working: 0, idle: 0, blocked: 0, error: 0, offline: 0 };
    for (const n of layout.nodes) {
      if (n.kind !== 'agent') continue;
      const st = statusByAlias.get(n.label);
      if (!st) counts.offline += 1;
      else if (st === 'working' || st === 'blocked' || st === 'error') counts[st] += 1;
      else counts.idle += 1;
    }
    return counts;
  }, [layout.nodes, statusByAlias]);

  // `.549`：数据未到 ≠ 全零。加载那 3–5 秒里图例显示「运行中 0 · 空闲 0 · 错误 0」，
  // 会被读成"全部归零/全挂"。没有 Agent 节点时显示占位符，等数据到了再出数字。
  const agentsKnown = useMemo(() => layout.nodes.some(n => n.kind === 'agent'), [layout.nodes]);

  const selectedNode = useMemo(
    () => (selected ? layout.nodes.find(n => n.id === selected) ?? null : null),
    [layout.nodes, selected],
  );

  /** 选中节点的「血脉」：向上到圆心、向下到子孙，与 2D 页高亮口径一致。 */
  const related = useMemo(() => {
    if (!selected) return null;
    const children = new Map<string, string[]>();
    const parent = new Map<string, string>();
    for (const e of layout.edges) {
      const arr = children.get(e.from) ?? [];
      arr.push(e.to);
      children.set(e.from, arr);
      parent.set(e.to, e.from);
    }
    const set = new Set<string>([selected]);
    for (let cur = parent.get(selected); cur && !set.has(cur); cur = parent.get(cur)) set.add(cur);
    const stack = [selected];
    while (stack.length) {
      const cur = stack.pop()!;
      for (const child of children.get(cur) ?? []) {
        if (!set.has(child)) { set.add(child); stack.push(child); }
      }
    }
    return set;
  }, [layout.edges, selected]);

  /** 部门聚焦：只保留该部门子树（含自身），其余淡出。2D 页同款语义。 */
  const focusSet = useMemo(() => {
    if (!focus) return null;
    const children = new Map<string, string[]>();
    for (const e of layout.edges) {
      const arr = children.get(e.from) ?? [];
      arr.push(e.to);
      children.set(e.from, arr);
    }
    const set = new Set<string>([focus]);
    const stack = [focus];
    while (stack.length) {
      const cur = stack.pop()!;
      for (const child of children.get(cur) ?? []) {
        if (!set.has(child)) { set.add(child); stack.push(child); }
      }
    }
    return set;
  }, [focus, layout.edges]);

  /** 搜索命中：先按名字/子标题命中，再把命中节点的子孙一起点亮 ——
   *  搜「平台」只亮一个部门点没有意义，要看见这个部门的人和 Agent。 */
  const matchedSet = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return null;
    const hit = new Set<string>();
    for (const node of layout.nodes) {
      if (`${node.label} ${node.sublabel ?? ''}`.toLowerCase().includes(q)) hit.add(node.id);
    }
    if (hit.size === 0) return hit;
    const children = new Map<string, string[]>();
    for (const e of layout.edges) {
      const arr = children.get(e.from) ?? [];
      arr.push(e.to);
      children.set(e.from, arr);
    }
    const stack = [...hit];
    while (stack.length) {
      const cur = stack.pop()!;
      for (const child of children.get(cur) ?? []) {
        if (!hit.has(child)) { hit.add(child); stack.push(child); }
      }
    }
    return hit;
  }, [query, layout.edges, layout.nodes]);

  // 搜索优先于聚焦/选中：正在找东西时，别让其它高亮盖掉命中结果。
  const activeSet = matchedSet ?? related ?? focusSet;
  // 选中部门时，画布会把它名下的成员/Agent 各描一圈淡环；这里把人数同步成
  // 一个属性，探针才能证明「这条路径真的走到了」，而不是只靠肉眼看截图。
  const memberHaloCount = useMemo(() => {
    const sel = layout.nodes.find(n => n.id === selected);
    if (!sel || sel.kind !== 'group' || !related) return 0;
    return layout.nodes.filter(n => (n.kind === 'person' || n.kind === 'agent') && related.has(n.id)).length;
  }, [layout.nodes, selected, related]);
  // 只做部门聚焦（没有选中/搜索）时，把其余部门扇区再压低一档。
  const focusingDept = !!focusSet && !related && !matchedSet;
  const noMatch = matchedSet !== null && matchedSet.size === 0;

  const ringRadii = useMemo(() => layout.rings.map(r => ({ ring: r.ring, radius: r.radius })), [layout.rings]);

  useEffect(() => {
    try {
      if (sessionStorage.getItem('legion3d-hint-dismissed') === '1') setHintDismissed(true);
    } catch { /* 隐私模式下读不到就每次都提示，无害 */ }
  }, []);

  useEffect(() => { spinRef.current = spin; }, [spin]);
  // 注意：不要用 effect 让 ref 跟随 state。深链那一帧 render 里 presenting 还是 false，
  // 这个 effect 会把「刚在深链里设成 true 的 ref」覆盖回 false，直到下一次 render 才恢复。
  // 那一个窗口里按 Esc 会被忽略（.295 实测偶发失败）。ref 只在真正改动演示状态处显式写。
  // 演示是「整屏」的事：侧栏/手机导航在应用壳里，读不到这个页面的状态，
  // 所以用一个 html 级标记让它们一起淡出；退出或卸载时清掉。
  useEffect(() => {
    const root = document.documentElement;
    if (presenting) root.setAttribute('data-legion-present', '1');
    else root.removeAttribute('data-legion-present');
    return () => { root.removeAttribute('data-legion-present'); };
  }, [presenting]);
  useEffect(() => { tourRef.current = tour; }, [tour]);

  // 演示态下 4 秒无鼠标/键盘动作就把控制条淡出；任何输入立即恢复。
  useEffect(() => {
    if (!presenting) { setChromeIdle(false); return; }
    let timer = 0;
    const wake = () => {
      setChromeIdle(false);
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => setChromeIdle(true), 4000);
    };
    wake();
    window.addEventListener('mousemove', wake);
    window.addEventListener('keydown', wake);
    window.addEventListener('touchstart', wake);
    return () => {
      if (timer) window.clearTimeout(timer);
      window.removeEventListener('mousemove', wake);
      window.removeEventListener('keydown', wake);
      window.removeEventListener('touchstart', wake);
    };
  }, [presenting]);
  useEffect(() => {
    try { setExportHigh(localStorage.getItem('legion3d-export-1080') === '1'); } catch { /* ignore */ }
  }, []);
  useEffect(() => {
    try { localStorage.setItem('legion3d-export-1080', exportHigh ? '1' : '0'); } catch { /* ignore */ }
  }, [exportHigh]);
  // 退出演示就结束巡礼，别让下一次进入从一半开始。
  useEffect(() => {
    if (presenting) return;
    setTour(false);
    tourIndex.current = -1;
    tourAt.current = 0;
    tourPausedRef.current = false;
    setTourPaused(false);
    setTourProgress(null);
  }, [presenting]);
  useEffect(() => { flowRef.current = flow; }, [flow]);
  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReducedMotion(preference.matches);
    update();
    preference.addEventListener('change', update);
    return () => preference.removeEventListener('change', update);
  }, []);
  useEffect(() => { selectedRef.current = selected; }, [selected]);

  useEffect(() => {
    if (!toolsOpen) return;
    const onOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !toolbarRef.current?.contains(event.target)) setToolsOpen(false);
    };
    document.addEventListener('pointerdown', onOutside);
    return () => document.removeEventListener('pointerdown', onOutside);
  }, [toolsOpen]);

  useEffect(() => {
    const wide = window.matchMedia('(min-width: 640px)');
    const onBreakpoint = () => {
      const active = document.activeElement;
      if (wide.matches && active === toolsToggleRef.current) {
        toolbarRef.current?.querySelector<HTMLButtonElement>('[data-testid="legion-3d-spin"]')?.focus();
      } else if (!wide.matches && active?.closest('#legion-3d-more-tools')) {
        toolsToggleRef.current?.focus();
      }
      setToolsOpen(false);
    };
    wide.addEventListener('change', onBreakpoint);
    return () => wide.removeEventListener('change', onBreakpoint);
  }, []);

  // `.628`：帮助弹窗是 `aria-modal="true"`，但原来只在舞台的 onKeyDown 里兜 Tab ——
  // 焦点一旦不在舞台子树（点过遮罩、从导航进来），Tab 就会跑到背后的按钮上。
  // 统一交给 useFocusTrap：打开即入内、Tab 循环、关闭还原焦点（无原位则回舞台）。
  useFocusTrap(helpOpen, helpRef, wrapRef);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const fit = () => {
      // 容器可见底边 − 舞台顶边（减去滚动容器的底部留白）。旧写法用
      // rect.top + window.scrollY：AppShell 定高后文档不再滚动，window.scrollY
      // 永远是 0，公式失去滚动不变性 → 滚动把舞台撑高 → 自激增长。
      // 地板沿用上游 `.589`/`.601` 的 120（不是 480）：矮屏（320×568 / 844×330）
      // 上 480/240 的地板会把舞台顶回地板之上、反而多滚，"剩余空间为准"才对。
      setStageHeight(fillRemainingHeight(el, 120));
    };
    // 首帧时 HealthBanner / 侧栏可能还没定高，直接读 top 会读到 0；
    // 放到下一帧再量，并补一次 300ms 后的校正（字体/横幅落位）。
    const raf = requestAnimationFrame(fit);
    const t = setTimeout(fit, 300);
    // 横幅（Health/Update）挂载、折叠、被关掉都会改变舞台上方占用：
    // 直接观察外壳的滚动容器，它的高度就是这些变化的直接函数。
    const ro = new ResizeObserver(fit);
    const scrollHost = el.closest('[data-testid="app-main-scroll"]') ?? getMainScroll();
    if (scrollHost) ro.observe(scrollHost);
    // 上游 `.495` 的兜底：横幅可能**晚于**首帧才异步插入 DOM，滚动容器尺寸
    // 未必随之变化（插入点更深时），所以前 5 秒再带 subtree 监听 body 结构 +
    // 每 500ms 的兜底量测。两条路并存，宁可多量几次，也不要漏掉一次横幅落位。
    let mo: MutationObserver | null = null;
    let moRaf = 0;
    const scheduleFit = () => {
      if (moRaf) return;
      moRaf = requestAnimationFrame(() => { moRaf = 0; fit(); });
    };
    if (typeof MutationObserver !== 'undefined') {
      mo = new MutationObserver(scheduleFit);
      mo.observe(document.body, { childList: true, subtree: true });
      setTimeout(() => { mo?.disconnect(); mo = null; }, 5000);
    }
    const poll = [500, 1000, 1500, 2000, 2500, 3000].map(ms => setTimeout(fit, ms));
    window.addEventListener('resize', fit);
    window.addEventListener('orientationchange', fit);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      clearTimeout(t);
      if (moRaf) cancelAnimationFrame(moRaf);
      poll.forEach(clearTimeout);
      mo?.disconnect();
      window.removeEventListener('resize', fit);
      window.removeEventListener('orientationchange', fit);
    };
  }, []);

  // 数据就绪 / 编制变化是**明确事件**，直接在那一刻请求一次取景（`.497`）。
  // 之前只靠「尺寸漂移」这一条件推断"该重新取景了"，而数据晚到与尺寸已定常常错开：
  // 实测同一参数连续加载，桌面有时 zoom=120（取景生效）、有时 112（退回默认，边距 133px）。
  // 用编制签名做键，避免 SWR 每次刷新（数组新引用但内容相同）都把用户视角重置。
  // `.498` 定稿：挂载后 1.5s 做一次**收束取景**。
  // 之前的触发都是"事件驱动"，但事件到达时刻取决于网络/字体/入场动画，
  // 于是最后一次取景可能发生在某个中间状态上 ⇒ 实测 121 / 113 / 121 / 121。
  // 收束取景发生在"数据、字体、尺寸、入场动画全部结束"之后，输入唯一 ⇒ 结果唯一。
  // 用户一旦手动调过视角（userAdjusted），就不覆盖。
  useEffect(() => {
    const t = setTimeout(() => {
      if (!userAdjusted.current) fitPending.current = true;
    }, 1500);
    return () => clearTimeout(t);
  }, []);

  // `.560` 首屏优先信号：编制就绪后置位，`useLegionGate()` 据此把未读角标的
  // 200 条 messages 请求排到 people 之后（实测 people 1404ms → 722ms，首屏 4296 → 3477ms）。
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (layout.nodes.length > 100) document.documentElement.dataset.legionDataReady = '1';
  }, [layout.nodes.length]);

  // `.649`：与 2D 同一套页内打点，让 3D 与 2D 的「客户端段」可直接比较。
  useEffect(() => {
    if (typeof performance === 'undefined') return;
    if (layout.nodes.length <= 100) return;
    try {
      if (!performance.getEntriesByName('legion:3d:data-ready').length) performance.mark('legion:3d:data-ready');
      requestAnimationFrame(() => {
        try {
          if (!performance.getEntriesByName('legion:3d:first-frame').length) performance.mark('legion:3d:first-frame');
        } catch { /* ignore */ }
      });
    } catch { /* ignore */ }
  }, [layout.nodes.length]);

  const layoutKeyRef = useRef<string>('');
  useEffect(() => {
    const key = `${layout.stats.groups}:${layout.stats.people}:${layout.stats.agents}:${layout.nodes.length}`;
    if (layoutKeyRef.current === key) return;
    layoutKeyRef.current = key;
    if (key === '0:0:0:0') return; // 空编制不取景
    fitPending.current = true;
    userAdjusted.current = false;
  }, [layout]);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const ro = new ResizeObserver(entries => {
      const box = entries[0]?.contentRect;
      if (!box) return;
      setSize({ width: Math.max(1, Math.round(box.width)), height: Math.max(1, Math.round(box.height)) });
    });
    ro.observe(wrap);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const header = headerRef.current;
    const wrap = wrapRef.current;
    if (!header || !wrap) return;
    // 进入/退出演示是一次有意的整体重取景。安全区在演示态是「变大」的（页头页脚让出），
    // 而下面只有「变小」才置 fitPending——于是演示时画面一直停在按普通布局算出来的尺寸：
    // 实测 1440×900 画布可用高度 852px，内容只占 512px（60%），投屏时图明显偏小。
    // 用户手动调过机位就不抢（与原有的「扩大不移动手动机位」一致）。
    if (!userAdjusted.current) fitPending.current = true;
    const measure = () => {
      const stage = wrap.getBoundingClientRect();
      const rect = (el: HTMLElement) => {
        const box = el.getBoundingClientRect();
        return { x1: box.left - stage.left - 4, y1: box.top - stage.top - 4,
          x2: box.right - stage.left + 4, y2: box.bottom - stage.top + 4 };
      };
      const top = rect(header);
      wrap.style.setProperty('--legion-list-top', `${top.y2 + 8}px`);
      const footer = footerRef.current;
      const bottom = footer && footer.offsetHeight > 0 ? rect(footer) : null;
      // 演示（presenting）和净屏一样会把页头/页脚收起来，取景安全区必须一起放开：
      // 之前只认 cleanView，演示态仍按普通布局留出页头页脚 → 画布 1440×900 只按 660px 取景，
      // 内容占屏高 57%，投屏时白白空掉四成（实测 safe=[24,135,1392,660]）。
      const uiHidden = cleanView || presenting;
      labelUiRectsRef.current = uiHidden ? [] : [top, ...(bottom ? [bottom] : [])];
      const previous = fitBoundsRef.current;
      const bounds = {
        x1: 24, x2: stage.width - 24,
        y1: uiHidden ? 24 : top.y2 + 16,
        y2: uiHidden ? stage.height - 24 : (bottom?.y1 ?? stage.height - 24) - 24,
      };
      fitBoundsRef.current = bounds;
      // 取景安全区镜像到 DOM：演示态到底按哪块区域取景，要能读到数字而不是推算。
      wrap.dataset.safeBounds = `${Math.round(bounds.x1)},${Math.round(bounds.y1)},${Math.round(bounds.x2)},${Math.round(bounds.y2)}`;
      // Restoring controls can shrink the safe area without resizing the canvas.
      // Expanding it alone must not move a manually positioned camera.
      if (!previous && !userAdjusted.current) {
        // `.498`：第一次量到真实安全区 —— 之前若已经用"默认 24px 四边"取过景，
        // 那次结果是错的（可用高度按 1000 算而不是 135..864）。必须重取一次。
        fitPending.current = true;
      }
      if (previous && !userAdjusted.current && (
        bounds.x1 > previous.x1 + 1 || bounds.y1 > previous.y1 + 1
        || bounds.x2 < previous.x2 - 1 || bounds.y2 < previous.y2 - 1
        || previous.x2 <= previous.x1 || previous.y2 <= previous.y1
      )) { fitPending.current = true; boundsEpochRef.current += 1; }
      // `.545`：安全区**变大**时也要重取景（仅当用户没手动调过机位）。
      // 之前只处理"变小"：任务失败横幅消失、页脚提示少一行之后，边界变大了，
      // 但画面仍停在按旧边界算出来的尺寸上 —— 实测隐藏页头描述第二行 + 页脚第二行，
      // safeBounds 从 135..864 变成 116..880（+35px），zoom 仍是 1.231（应到 1.295）。
      // 阈值 8px：横幅/字体落位会有 1–2px 抖动，按 1px 触发会让画面反复呼吸。
      if (previous && !userAdjusted.current && (
        previous.x1 - bounds.x1 > 8 || previous.y1 - bounds.y1 > 8
        || bounds.x2 - previous.x2 > 8 || bounds.y2 - previous.y2 > 8
      )) { fitPending.current = true; boundsEpochRef.current += 1; }
    };
    // Responsive controls are measured on resize, never during Canvas frames.
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    if (footerRef.current) observer.observe(footerRef.current);
    observer.observe(wrap);
    measure();
    return () => observer.disconnect();
  }, [cleanView, presenting]);

  /* ── 渲染循环 ───────────────────────────────────────────────────── */

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || size.width < 2 || size.height < 2) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    // 交互期间的背板缩放：低 DPI 屏降太多会明显糊，按 dpr 分档
    const RES_LOW = dpr >= 2 ? 0.6 : 0.75;
    let resScale = 0; // 0 = 还没设过背板尺寸，保证首次 applyResolution(1) 真的执行
    // `?perf=1` 的采样缓冲（不启用时只是一个空数组，零成本）
    const hudGaps: number[] = [];
    let hudWrittenAt = 0;
    const applyResolution = (scale: number) => {
      if (scale === resScale) return;
      resScale = scale;
      canvas.width = Math.round(size.width * dpr * scale);
      canvas.height = Math.round(size.height * dpr * scale);
    };
    applyResolution(1);
    const tkLive = readTokens();
    // 演示模式用「深场」配色：整块画布（底色/文字/连线）切到深底浅字，
    // 与真实深色主题同一套对比关系，所以不是临时凑的颜色——浅色皮肤下
    // 演示时也不会出现「深底上写着深字」。
    const presentingInk = {
      ...tkLive,
      bg: '#070b12',
      surface: '#0d1420',
      fg: '#e9eef5',
      muted: '#a8b3c1',
      dim: '#7f8b99',
      border: '#2a3140',
    };
    // 每帧按「是否在演示」挑一份 token：进入/退出演示是运行时状态，
    // 只在 effect 里选一次的话，切换后画布不会跟着换配色（踩过）。
    // 深空冷光（2026-11-06 视觉方案 A）：只改深色画布的配色与光晕，
    // 强调色仍在客户端 accent 的蓝 family 内（#5e9bff → #6f86ff），不引入新品牌色。
    // 两套取向（设置里可切，默认深空）。门闩仍是「深色 且 非演示」。
    const PALETTES = {
      deep: { bg: '#05070f', accent: '#6f86ff', info: '#5b8cff', haloRadius: 0.38, haloAlpha: 0.22, starBoost: 1.3 },
      warm: { bg: '#0f0b08', accent: '#d99a3c', info: '#c08a45', haloRadius: 0.30, haloAlpha: 0.20, starBoost: 0.9 },
    } as const;
    type Fx = { bg: string; accent: string; info?: string; haloRadius: number; haloAlpha: number; starBoost: number };
    let FX: Fx = PALETTES[paletteRef.current] as Fx;
    let tk = presentingRef.current ? presentingInk : tkLive;
    const fxOn = () => Boolean(FX) && isDarkBg(tk.bg) && !presentingRef.current;
    if (FX?.accent && fxOn()) tk = { ...tk, accent: FX.accent, info: FX.info ?? tk.info };
    let dark = isDarkBg(tk.bg);
    let raf = 0;
    let stopped = false;
    const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const labelMetrics = new Map<string, { lines: string[]; width: number; height: number; lineHeight: number }>();
    let lastFrame = performance.now();

    let frame = 0;
    // 诊断（?perf=1）：绘制循环被重建几次、这一轮画了多少帧、拿到的 size。
    // 空白画布那次排查需要区分「没启动」「被反复重建」「size 为 0」三种情况。
    const runId = (window as unknown as { __legion3dRun?: number }).__legion3dRun = ((window as unknown as { __legion3dRun?: number }).__legion3dRun ?? 0) + 1;
    let bgLayer: HTMLCanvasElement | null = null;
    let coreGlow: HTMLCanvasElement | null = null;
    let coreGlowKey = '';
    let bgKey = '';
    const buildBackdrop = () => {
      const cv = document.createElement('canvas');
      cv.width = Math.round(size.width * dpr);
      cv.height = Math.round(size.height * dpr);
      const g2 = cv.getContext('2d');
      if (!g2) return null;
      g2.setTransform(dpr, 0, 0, dpr, 0, 0);
      const fxBg = fxOn() ? FX?.bg : null;
      g2.fillStyle = fxBg ?? (dark ? tk.bg : tintHex(tk.bg, 0.09));
      g2.fillRect(0, 0, size.width, size.height);
      const grad = g2.createRadialGradient(
        size.width / 2, size.height * 0.5, 0,
        size.width / 2, size.height * 0.5, Math.max(size.width, size.height) * 0.7,
      );
      // 浅底上大面积的 accent 晕染会把整张图洗成一片绿；白天只留很薄一层，
      // 深底保持原来的呼吸感。
      const present = presentingRef.current;
      const bgAccent = (fxOn() ? FX?.accent : null) ?? tk.accent;
      grad.addColorStop(0, hexToRgba(bgAccent, present ? 0.16 : dark ? (fxOn() ? 0.15 : 0.11) : 0.032));
      grad.addColorStop(0.55, hexToRgba(bgAccent, present ? 0.055 : dark ? (fxOn() ? 0.05 : 0.035) : 0.012));
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      g2.fillStyle = grad;
      g2.fillRect(0, 0, size.width, size.height);
      // 中心光井（`.499` / `.500` 修正）：圆心那块空地需要一点"核"的光，把视线收过去。
      // `.499` 第一版是**逐帧**画这层径向渐变，结果 legion 的 perf:denseMedianFrame 断言掉档
      // （271/272）——整屏渐变在软件光栅上并不便宜。
      // 改为烘焙进这层缓存背景（重建只发生在主题/尺寸/演示态变化时）⇒ 逐帧零成本。
      {
        const wellR = Math.min(size.width, size.height) * 0.42;
        const well = g2.createRadialGradient(size.width / 2, size.height * 0.5, wellR * 0.12,
          size.width / 2, size.height * 0.5, wellR);
        const a0 = present ? 0.20 : dark ? 0.17 : 0.09;
        well.addColorStop(0, hexToRgba(bgAccent, a0));
        well.addColorStop(0.55, hexToRgba(bgAccent, a0 * 0.35));
        well.addColorStop(1, hexToRgba(bgAccent, 0));
        g2.save();
        if (dark) g2.globalCompositeOperation = 'lighter';
        g2.fillStyle = well;
        g2.beginPath();
        g2.arc(size.width / 2, size.height * 0.5, wellR, 0, Math.PI * 2);
        g2.fill();
        g2.restore();
      }
      // 背景星云（`.505`）：两张极淡的椭圆光斑，**烘焙进这层缓存背景**（逐帧零成本）。
      // 目的：给深空一点体积感，避免整片纯色底让环看起来"贴在纸上"。
      // 约束（沿用既有裁决）：只用 accent 单色系、只调不透明度；位置由固定种子决定（可复现）。
      if (dark) {
        const blobs = [
          { x: 0.26, y: 0.32, r: 0.55, a: 0.055, sx: 1.25 },
          { x: 0.74, y: 0.68, r: 0.62, a: 0.045, sx: 0.9 },
          { x: 0.52, y: 0.18, r: 0.4, a: 0.035, sx: 1.1 },
        ];
        for (const bl of blobs) {
          const cx = size.width * bl.x;
          const cy = size.height * bl.y;
          const r = Math.max(size.width, size.height) * bl.r;
          g2.save();
          g2.translate(cx, cy);
          g2.scale(bl.sx, 1);
          const ng = g2.createRadialGradient(0, 0, 0, 0, 0, r);
          ng.addColorStop(0, hexToRgba(bgAccent, bl.a));
          ng.addColorStop(0.55, hexToRgba(bgAccent, bl.a * 0.4));
          ng.addColorStop(1, hexToRgba(bgAccent, 0));
          g2.globalCompositeOperation = 'lighter';
          g2.fillStyle = ng;
          g2.beginPath();
          g2.arc(0, 0, r, 0, Math.PI * 2);
          g2.fill();
          g2.restore();
        }
      }
      g2.fillStyle = tk.fg;
      for (const st of starsRef.current) {
        g2.globalAlpha = Math.min(1, st.a * (fxOn() ? FX.starBoost : 1));
        g2.beginPath();
        g2.arc(st.x * size.width, st.y * size.height, st.r, 0, Math.PI * 2);
        g2.fill();
      }
      g2.globalAlpha = 1;
      if (!dark) {
        // 浅底没有暗部兜住画面，四周会散开；一层极轻的暗角把视线收回中心。
        const vig = g2.createRadialGradient(
          size.width / 2, size.height * 0.5, Math.min(size.width, size.height) * 0.28,
          size.width / 2, size.height * 0.5, Math.max(size.width, size.height) * 0.78,
        );
        vig.addColorStop(0, hexToRgba(tk.fg, 0));
        vig.addColorStop(1, hexToRgba(tk.fg, 0.055));
        g2.fillStyle = vig;
        g2.fillRect(0, 0, size.width, size.height);
      }
      return cv;
    };
    const draw = (now: number) => {
      if (stopped) return;
      // 每 30 帧重读一次 token 就够跟手（主题切换不是逐帧事件）。
      // 注意只能改写「实时那份」：演示配色是另一个对象，别被这行一起冲掉。
      if (frame++ % 30 === 0) Object.assign(tkLive, readTokens());
      const view = viewRef.current;
      // 原始帧间隔必须先存下来：lastFrame 下一行就被覆盖了，
      // 之后再用 (now - lastFrame) 永远是 0 —— 入场自适应降级第一版就是这么「永不触发」的（实测 aborted=false）。
      const frameMsRaw = now - lastFrame;
      // `?perf=1`：只读采样，不改变任何绘制路径
      if (PERF_HUD && perfElRef.current) {
        // `.497`：帧间隔必须是**正数**才进样本。切后台 / 双 rAF / 首帧时 `now` 可能早于
        // 上一帧的 `lastFrame`，塞进负值会让均值被拉低、fps 顶到 1000.0、p50 变成 -287.9ms（实测）。
        // 尺子坏了，后面所有"帧率没退化"的结论都不成立。
        // 不丢弃异常样本，改为夹到合理区间：丢弃会让样本长期为空（实测出现「fps —（采样中）」），
        // 而夹值既保留"这一帧很慢"的信息，又不会污染成 1000fps 的假读数。
        if (Number.isFinite(frameMsRaw)) hudGaps.push(Math.min(1000, Math.max(1, frameMsRaw)));
        if (hudGaps.length > 60) hudGaps.shift();
        if (now - hudWrittenAt > 500) {
          hudWrittenAt = now;
          const s2 = [...hudGaps].sort((a, b) => a - b);
          const p50 = s2[Math.floor(s2.length / 2)] ?? 0;
          const avg = s2.reduce((a, b) => a + b, 0) / Math.max(1, s2.length);
          const vb = visBoundsAcc.current;
          const margin = vb.count > 0
            ? Math.round(Math.min(vb.minX, vb.minY, canvas.width - vb.maxX, canvas.height - vb.maxY))
            : null;
          // 样本为空时给占位；注意这里**不能 return** —— 绘制循环必须照常往下走。
          if (s2.length === 0) {
            perfElRef.current.textContent = 'fps —（采样中）';
          } else {
            const fpsTxt = `fps ${Math.min(240, 1000 / Math.max(1, avg)).toFixed(1)}`;
            if (size.width < 640) {
              // 窄屏单行（`.506`）：只留 fps / p50 / 边距。
              // 背板 · dpr · scale · run/f/s 在 390px 上既挤又没用，换行后还会压住页面文字。
              perfElRef.current.textContent = `${fpsTxt} · ${p50.toFixed(0)}ms`
                + (margin !== null ? ` · 边距 ${margin}` : '');
            } else {
              perfElRef.current.textContent = `${fpsTxt} · p50 ${p50.toFixed(1)}ms`
                + ` · 背板 ${canvas.width}×${canvas.height} · dpr ${dpr.toFixed(2)} · scale ${resScale.toFixed(2)}`
                + (margin !== null ? ` · 边距 ${margin}px` : '')
                + ` · run${runId}/f${frame}/s${size.width}×${size.height}`;
            }
          }
        }
      }
      const dt = Math.min(0.05, frameMsRaw / 1000);
      lastFrame = now;
      tk = presentingRef.current ? presentingInk : tkLive;
      FX = PALETTES[paletteRef.current];
      // 每帧都会重挑 token，FX 的强调色必须在这里再套一次，否则只有背景换色、
      // 边线与扇区仍是原色（2026-11-06 实测：棕底蓝线）。
      if (FX?.accent && fxOn()) tk = { ...tk, accent: FX.accent, info: FX.info ?? tk.info };
      dark = isDarkBg(tk.bg);
      const capture = captureRef.current;
      if (capture) {
        // 录屏时 yaw 只由「已录时长」决定：一圈固定 2π，接缝不会因掉帧漂移。
        view.yaw = loopYaw(capture.startYaw, now - capture.startedAt, capture.durationMs);
      }
      if (capture) {
        // 已由循环函数接管
      } else if (yawTarget.current !== null) {
        // 定时缓动（ease-out cubic，480ms）：与指数逼近不同，这里保证「一定在 0.48s 内停稳」，
        // 巡礼切层因此可以断言「多久之后镜头不再动」，而不是只能看着像停了。
        if (!yawAnimRef.current) {
          // 差角取环上的最短距离：从 6.2 rad 转到 0.1 rad 是 0.18，不是 6.1。
          const raw = Math.abs(yawTarget.current - view.yaw) % (Math.PI * 2);
          const delta = Math.min(raw, Math.PI * 2 - raw);
          // 存进 tween 的必须是「回到 from 附近」的目标角：之前存原始角度，
          // 差角按最短算（0.18 rad，弧线峰值 0）、实际却走 6.1 rad，
          // 于是镜头在 480ms 内飞转 350°。atan2 天然跨界，点部门与巡礼切层都会走到。
          let shortTo = (yawTarget.current - view.yaw) % (Math.PI * 2);
          if (shortTo > Math.PI) shortTo -= Math.PI * 2;
          if (shortTo < -Math.PI) shortTo += Math.PI * 2;
          camArcRef.current = {
            t0: now,
            peak: !motionPreference.matches && delta >= 0.35 ? 0.2 : 0,
          };
          yawAnimRef.current = { t0: now, from: view.yaw, to: view.yaw + shortTo };
          // 把「这次 tween 实际要转多少」镜像到 DOM：view-yaw 是 200ms 节流写入的，
          // 用逐帧差值判断是否绕远路会被节流本身骗到（实测读到 1.3 rad 的假跳变）。
          if (canvasRef.current) canvasRef.current.dataset.yawAnim = shortTo.toFixed(3);
        }
        const anim = yawAnimRef.current;
        const progress = Math.min(1, (now - anim.t0) / YAW_ANIM_MS);
        const ease = 1 - Math.pow(1 - progress, 3);
        view.yaw = anim.from + (anim.to - anim.from) * ease;
        if (progress >= 1) {
          // 角度归一化到 [-π, π)：巡礼/点部门每次都只转短边，但 yaw 会一直累加
          // （实测连点 8 次「下一部门」后是 11.785 rad = 675°），于是「复制视角链接」
          // 会写出 ?view=11.785,…。渲染不受影响（三角函数周期），归一化只是让
          // 链接与观测值回到正常区间。此刻 yawTarget 已清空，不会触发重跑。
          view.yaw = ((anim.to + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
          yawTarget.current = null;
          yawAnimRef.current = null;
        }
      } else if (!capture && !motionPreference.matches && spinRef.current && now - lastInteract.current > IDLE_BEFORE_SPIN) {
        // 空闲自转同样会无界累加：同样归一化，避免长时间挂机后链接里出现巨大角度。
        view.yaw = ((view.yaw + SPIN_RAD_PER_SEC * dt + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
      }
      // 小屏用更长的焦距把图放大：375 宽时 min(w,h) 只有 375，
      // 按桌面系数算整张图只有硬币大，留白像坏了。
      if (zoomAnimRef.current && !introRef.current) {
        if (debugProjRef.current && canvasRef.current) canvasRef.current.dataset.zoomWriter = 'zoomAnim';
        const a = zoomAnimRef.current;
        const t = Math.min(1, (now - a.t0) / 420);
        const ease = 1 - Math.pow(1 - t, 3);
        view.zoom = a.from + (a.to - a.from) * ease;
        if (t >= 1) {
          view.zoom = a.to;
          zoomAnimRef.current = null;
          setZoomPct(Math.round(a.to * 100));
        }
      }
      if (introRef.current) {
        if (debugProjRef.current && canvasRef.current) canvasRef.current.dataset.zoomWriter = 'intro';
        const a = introRef.current;
        // 自适应降级：把最近帧间隔塞进环形缓冲，入场期间若中位数 > 33ms 就直接到位。
        // 用「中位数」不用「平均」：一次 GC 长帧不该把入场砍掉。
        const gaps = frameGapsRef.current;
        gaps.push(frameMsRaw);
        if (gaps.length > 6) gaps.shift();
        if (INTRO_ADAPTIVE && gaps.length >= 6) {
          const sorted = [...gaps].sort((x, y) => x - y);
          const median = (sorted[2] + sorted[3]) / 2;
          if (median > 33) {
            view.zoom = a.to;
            view.pitch = a.pitchTo;
            introRef.current = null;
            userAdjusted.current = false;
            abortQuietUntilRef.current = now + 900;
            if (debugProjRef.current && canvasRef.current) canvasRef.current.dataset.zoomWriter = 'abort';
            if (canvasRef.current) {
              // 语义是「已中止并且已到位」：把落点也写出来，避免只看到「aborted=1」
              // 却不知道它落在哪（评审指出的：aborted 不等于 landed）。
              introAbortCountRef.current += 1;
              canvasRef.current.dataset.introAborted = '1';
              canvasRef.current.dataset.introAbortCount = String(introAbortCountRef.current);
              canvasRef.current.dataset.introAbortedZoom = view.zoom.toFixed(3);
              canvasRef.current.dataset.introAbortedPitch = view.pitch.toFixed(3);
            }
            setZoomPct(Math.round(a.to * 100));
          }
        }
        // 降级命中后本帧必须停止插值：否则下面几行会用「起点附近」的值覆盖刚刚设好的终态，
        // 而下一帧 introRef 已是 null、入场分支不再运行 ⇒ 画面冻结在 0.62× 低俯角，
        // 而维度标签已经写成 100%（评审 2026-11-11 读码发现，实测路径确实只有慢设备才会走到）。
        if (introRef.current) {
        const t = Math.min(1, (now - a.t0) / 900);
        const ease = 1 - Math.pow(1 - t, 3);
        view.zoom = a.from + (a.to - a.from) * ease;
        // `?intro=fly` 的俯仰段：与缩放同一条缓动曲线，终点精确落在目标视角上（不留偏差）。
        if (a.pitchFrom !== a.pitchTo) view.pitch = a.pitchFrom + (a.pitchTo - a.pitchFrom) * ease;
        // 只读取证（§77）：入场分支到底有没有把 zoom 写进去。
        // 若这里在变、而 __legionProjected.zoom 不变，说明写进去之后又被覆盖了。
        if (canvasRef.current) {
          canvasRef.current.dataset.introApplied = view.zoom.toFixed(3);
          canvasRef.current.dataset.introT2 = String(Math.round(now - a.t0));
          canvasRef.current.dataset.introPitch = view.pitch.toFixed(3);
          canvasRef.current.dataset.introMode = INTRO_MODE;
        }
        if (t >= 1) {
          view.zoom = a.to;
          view.pitch = a.pitchTo;
          introRef.current = null;
          setZoomPct(Math.round(a.to * 100));
          // 动画结束就把「保护标记」放下：之后尺寸/结构变化可以正常重新取景。
          userAdjusted.current = false;
        }
        }
      }

      const narrow = size.width < 640;
      // 演示模式的部门巡礼：按顺序逐个聚焦，镜头同时转向该部门。
      // 录屏与减少动态效果时不自动推进（录屏必须保持一条无缝轨道）。
      if (presentingRef.current && tourRef.current && !capture && !motionPreference.matches) {
        // 按楼层排序巡礼：浅层先走，深层后走（见 tourOrder 的注释）。
        const depts = tourOrder(layout.nodes);
        if (depts.length > 1) {
          if (tourAt.current === 0) tourAt.current = now;
          const current = depts[Math.max(0, tourIndex.current % depts.length)];
          const stepMs = tourStepMs(current?.memberCount ?? 0, current?.agentCount ?? 0);
          if (!tourPausedRef.current && now - tourAt.current >= stepMs) {
            tourAt.current = now;
            tourIndex.current = (tourIndex.current + 1) % depts.length;
            const next = depts[tourIndex.current];
            setFocus(next.id);
            yawTarget.current = next.angle;
          }
          if (now - tourProgressAt.current > 250) {
            tourProgressAt.current = now;
            const idx = ((tourIndex.current % depts.length) + depts.length) % depts.length;
            setTourProgress({ index: idx + 1, total: depts.length, frac: Math.min(1, (now - tourAt.current) / stepMs) });
          }
        }
      }

      // 演示与录屏时给镜头一点“呼吸”：±3.5% 推拉 + 极小俯仰摆动。
      // 相位按循环时长归一化，录屏一圈正好回到原点，首尾帧仍能对上。
      if (capture) {
        breathRef.current = loopProgress(now - capture.startedAt, capture.durationMs);
      } else if (presentingRef.current && !motionPreference.matches) {
        breathRef.current = (breathRef.current + dt / (LOOP_DURATION_MS / 1000)) % 1;
      } else {
        breathRef.current = 0;
      }
      const breathe = (capture || (presentingRef.current && !motionPreference.matches)) ? breathRef.current : 0;
      const dolly = 1 + Math.sin(breathe * Math.PI * 2) * 0.035;
      // 转场弧线：与 yaw 缓动同一时基（480ms），中途拉远 20%，两端归零，
      // 所以「停下」时画面上不会有残留的推拉。
      const arcAnim = camArcRef.current;
      let camArc = 0;
      if (arcAnim.peak > 0) {
        const p = Math.min(1, (now - arcAnim.t0) / YAW_ANIM_MS);
        camArc = Math.sin(Math.PI * p) * arcAnim.peak;
        if (p >= 1) camArcRef.current = { t0: 0, peak: 0 };
      }
      if (canvasRef.current) canvasRef.current.dataset.camArc = camArc.toFixed(3);
      // 相机参数只有一处来源（lib）：既保证渲染端自洽，也保证排布优化端算的是同一个相机。
      const cam = buildLegionCamera(
        {
          ...view,
          pitch: view.pitch + (breathe ? Math.sin(breathe * Math.PI * 2 + Math.PI / 2) * 0.012 : 0),
          dist: view.dist * dolly * (1 + camArc),
        },
        size,
        LOOK_DEPTH,
      );

      // 大网络降级：200 个节点的网络里，逐节点 shadowBlur + 逐边光晕会把
      // 帧率打到个位数。装饰性开销按规模递减，结构和信息一律不减。
      const heavy = layout.nodes.length > LEGION_HEAVY_NODES;
      // 400 级别（100 人 / 300 Agent）再降一档：只留结构和一档动效。
      const huge = layout.nodes.length > LEGION_HUGE_NODES;
      // 交互中：大网络先不画标签与数据包，停手后自动恢复（跟手优先）。
      const interacting = huge && now < interactingUntil.current;
      // Pause also freezes the new core ornament; reduced-motion is read live.
      if (!capture && !motionPreference.matches && spinRef.current && !interacting) corePhaseRef.current += dt * 0.24 * LOOK_SPEED;
      // A local clock freezes every relationship/ring ornament together. Using
      // wall time here would jump the streaks when resuming or switching tabs.
      if (!capture && !motionPreference.matches && flowRef.current && !interacting) flowTimeRef.current += dt * LOOK_SPEED;
      const flowTime = flowTimeRef.current;
      applyResolution(interacting ? RES_LOW : 1);

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const key = `${Math.round(size.width)}x${Math.round(size.height)}:${tk.bg}:${tk.accent}:${dark}`;
      if (!bgLayer || key !== bgKey) {
        bgLayer = buildBackdrop();
        bgKey = key;
      }
      if (bgLayer) ctx.drawImage(bgLayer, 0, 0, canvas.width, canvas.height);
      else {
        ctx.fillStyle = tk.bg;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      // 背板可能被降档（交互期 RES_LOW / `?dynres=1` 的自适应档位），
      // 变换必须跟着 resScale 一起缩：否则绘制仍按满 dpr 展开，
      // 超出缩小后的背板会被裁掉、再被 CSS 放大——表现为「画面只剩左上角且变大」。
      // 2026-11-11 实测：dpr=2 + 0.58 档时背板 1429×1044 而绘制覆盖 2464×1800 的区域。
      ctx.setTransform(dpr * resScale, 0, 0, dpr * resScale, 0, 0);

      // 极少量视差微尘：给纯色底一点空间深度，不参与命中或语义。
      if (!interacting && DUST.length) {
        const phase = motionPreference.matches ? 0 : view.yaw;
        const tintAlpha = dark ? 1 : 0.55;
        for (const speck of DUST) {
          const x = speck.x * size.width + Math.sin(phase * speck.par + speck.phase) * speck.amp;
          const y = speck.y * size.height + Math.cos(phase * speck.par + speck.phase) * speck.amp * 0.6;
          ctx.globalAlpha = speck.a * tintAlpha;
          ctx.fillStyle = speck.tint === 'accent' ? tk.accent : tk.fg;
          ctx.beginPath();
          ctx.arc(x, y, speck.r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }

      // 部门几何的**单一来源**（`.503`，设计师 .502 评审）：部门盘、盘底光斑、sy 导出
      // 必须由同一个函数产出 —— 之前盘走 toPoint、光斑直接调 nodeToVec3，
      // 一旦 toPoint 里加入任何变换（例如 A 案的 1.02 外推），两层就会错开约 4px。
      const groupPoint = (n: LegionNode) => nodeToVec3({ ...n }, 1, LOOK_TIER);
      const toPoint = (n: LegionNode) => groupPoint(n);
      let nodes = projectScene(layout.nodes, toPoint, cam, size);

      // 布局取证导出（?debug=1）：每 12 帧写一次，量「头像叠压对数 / 中心空洞比 /
      // 部门盘被压面积」。放在投影之后、绘制之前，不影响任何渲染结果。
      if (debugProjRef.current && frame % 12 === 0) {
        (window as unknown as { __legionProjected?: unknown }).__legionProjected = {
          frame,
          width: size.width,
          height: size.height,
          zoom: view.zoom,
          nodes: nodes.map((sn) => {
            const body = nodeBody(sn, layout.stats.people, layout.stats.agents);
            return {
              id: sn.item.id,
              kind: sn.item.kind,
              label: sn.item.label,
              depth: sn.item.depth ?? null,
              wr: Math.round(sn.item.radius * 1000) / 1000,
              ang: Math.round(sn.item.angle * 1000) / 1000,
              x: Math.round(sn.projected.x * 10) / 10,
              y: Math.round(sn.projected.y * 10) / 10,
              rx: Math.round((body.rx ?? body.radius) * 10) / 10,
              ry: Math.round((body.ry ?? body.radius) * 10) / 10,
              // 场景 Y（层高）也导出：`tier.mjs` 要直接量「相邻层落差」，不靠猜。
              sy: Math.round(groupPoint(sn.item).y * 1000) / 1000,
            };
          }),
        };
      }

      // 自动取景：默认 zoom=1.12 时整张图只占画布 40% 左右，剩下大半是空的。
      // 首屏和「重置视角」后按节点实体包围盒取景，留出实测标题/工具栏和图例。
      // 只在结构/尺寸变化时做，不跟用户的拖动/缩放抢。
      const sizeDrift = !lastFitSize.current
        || Math.abs(size.width - lastFitSize.current.w) > 8
        || Math.abs(size.height - lastFitSize.current.h) > 8;
      // 「静默窗口」只静默「入场后的自动纠正」，不静默「用户主动改尺寸」：
      // 转屏/改窗口时立刻解除静默，否则慢设备上会停在旧尺寸的取景里等窗口结束。
      // （属 §79 的「条件组合」类缺陷：只在 慢设备 + 900ms 内转屏 时出现，验收覆盖不到。）
      if (sizeDrift && abortQuietUntilRef.current !== 0) abortQuietUntilRef.current = 0;
      const fitBounds = fitBoundsRef.current ?? { x1: 24, y1: 24, x2: size.width - 24, y2: size.height - 24 };
      const initialZoom = view.zoom;
      // `.498` 决定性（第五处，真正的最后一个变量）：取景必须用**规范相机**。
      // 绘制用的 cam 里含两个随时间变化的量：
      //   · breathe：pitch 上叠加 ±0.012rad 的呼吸摆动
      //   · dolly：按实时帧率做的画质降级系数（无头/慢机与快机不同）
      // 二者都会改投影包围盒 ⇒ 同一份数据得到 113 与 121 两个 zoom（实测）。
      // 取景只用 view 里的稳定量（pitch/dist），不含 breathe/dolly/camArc。
      const fitCam = buildLegionCamera({ ...view, zoom: 1, pitch: view.pitch, dist: view.dist }, size, LOOK_DEPTH);
      const framingBodies = (zoom: number) => {
        // `.498` 决定性：一律用固定的参考焦距重新投影，**不复用当前帧的 nodes**。
        // 复用会带来两个不动点：起点 zoom 不同 ⇒ 节点半径存在像素下限（+6px / 实体最小半径）
        // ⇒ 包围盒与 zoom 不是严格线性 ⇒ 二分收敛到不同的解。
        // 实测同样数据连续加载得到 116 与 126 两个值交替出现（边距 118 / 72）。
        const fittingCam = { ...fitCam, focal: fitCam.focal * zoom };
        // `.498` 决定性（真正的根因）：画面默认在**自转**，取景发生在任意 yaw 上，
        // 而环上节点分布在不同层高 ⇒ 投影包围盒随 yaw 变化 ⇒ 同一份数据算出不同 zoom
        // （实测 116 / 126 交替，边距 118 / 72）。
        // 修法：取景按 8 个 yaw 采样的**并集**计算 —— 既让结果确定，也保证自转一整圈都不会出界。
        // `.504` 解析式取景：只用「环几何」算包围盒，不再采样每个节点的屏幕位置。
        // 理由（前 6 个假设都被数据否掉后的结论）：
        //   · 环是**旋转对称**的圆 ⇒ 它的投影包围盒与 yaw 无关，天然确定；
        //   · 节点散布在环上（带抖动）+ 自转 ⇒ 逐节点采样得到的并集每次都略有不同
        //     ⇒ 同一份数据算出 113/115/121（实测 4 次）。
        // 做法：环轨迹采样 + 一个固定的"节点外扩"量（覆盖头像/Agent 点/部门盘描边），
        //       于是取景输入只由「编制半径 + 层高 + 俯角 + 画布尺寸」决定。
        // 外扩量按视口分档（`.507`）：桌面 18px 足够；窄屏内容整体更小，
        // 18px 相对占比更大 ⇒ 画面被压得偏空（实测窄屏边距 41px，而 .503 前是 26–27px）。
        // 窄屏取 12px：既覆盖部门盘半径与描边，又把边距收回到 30px 以内。
        const NODE_BULGE = size.width < 640 ? 12 : 18;
        const bodies: Array<{ x: number; y: number; rx: number; ry: number }> = [];
        // `.557` 单一来源（实测缺陷，2026-11-14 drift-clip 探针）：
        // 取景原本直接用 RING_HEIGHT（未乘 LOOK_TIER、也没算部门下沉），
        // 而**绘制**走的是 nodeToVec3(..., LOOK_TIER) —— 层高被放大 1.3 倍、再叠部门下沉。
        // 于是解析模型比真实场景"矮"：1440 视口实测 19 个 Agent 实体越出安全区底部 27–35px，
        // 也就是画在最下层的 Agent 点压到了图例行上；而 390/320 因为俯角与留白不同恰好没越界。
        // 修法：层高仍取**每圈的极值**（min/max），但值来自绘制同一个函数 nodeToVec3。
        //   取极值而不是逐节点投影：逐节点依赖 yaw（`.504` 已经证明会得到 113/115/121 三种 zoom），
        //   而 y 只与 ring/depth 有关、与角度无关 —— 所以"每圈最低/最高的那个高度"是确定的。
        //   两条轨迹取并集：只取最低会把画面顶部算矮，只取最高会把底部算矮。
        const ringYExtent = new Map<number, { min: number; max: number }>();
        for (const n of layout.nodes) {
          const y = nodeToVec3({ ...n }, 1, LOOK_TIER).y;
          const cur = ringYExtent.get(n.ring);
          if (!cur) ringYExtent.set(n.ring, { min: y, max: y });
          else { if (y < cur.min) cur.min = y; if (y > cur.max) cur.max = y; }
        }
        for (const ring of ringRadii) {
          const ext = ringYExtent.get(ring.ring);
          const heights = ext ? (ext.max - ext.min > 1e-6 ? [ext.min, ext.max] : [ext.min]) : [(RING_HEIGHT[ring.ring] ?? 0) * LOOK_TIER];
          for (const h of heights) {
            for (const p of ringPath(ring.radius, h, { ...fittingCam, yaw: 0 }, size, 64)) {
              bodies.push({ x: p.x, y: p.y, rx: NODE_BULGE, ry: NODE_BULGE });
            }
          }
        }
        // 不把标签矩形并入取景（`.498` 撤销 `.497` 的这一条）：
        // 标签位置本身依赖 zoom（放置算法按当前投影算），并入后会形成反馈环 —
        // 实测同样参数连续加载得到 zoom 122 / 116 / 126（边距 92 / 118 / 72），不可复现。
        // 标签不会跑出画布：placeLegionLabel 的 bounds 已把标签限制在 [12, 尺寸-12] 内。
        return bodies;
      };
      // 入场动画期间不要重新取景：动画会让 view.zoom 每一帧都变，
      // 再按当前 zoom 算包围盒会滚雪球（实测直接顶到 MAX_ZOOM）。
      // 画布还没量到真实尺寸时不要取景：首帧 stage 只有几十像素，
      // 按那个尺寸算出来会被 MAX_ZOOM 夹到 240%，随后再跳回正常值（实测）。
      // `.498` 删除「每 60 帧自愈检查」：它是唯一一个**按帧号周期触发**的取景来源，
      // 触发时刻取决于加载耗时 ⇒ 同一份数据得到 121 / 113 / 115 三种 zoom（实测）。
      // 它原本是为了救 `.293` 那次"内容缩成一小坨"；现在有了「编制签名事件触发 + 容纳兜底」，
      // 内容不会再缩成一小坨，这条周期性检查只剩下"制造不确定性"的作用。
      // `.600`：高度门槛 300 → 140。原阈值挡的是"首帧 stage 只有几十像素"，
      // 但它同时把手机横屏挡在门外（844×390 画布 279、667×375 画布 264），
      // 实测调试导出：844×390 一度 sizeReady=false 而其余条件全真 ⇒ 取景与入场合成都未执行，
      // 50–143 个节点落在画布外。140 仍远高于"几十像素"，宽度门槛保留，MIN_ZOOM 兜底手动缩放。
      const sizeReady = size.width > 240 && size.height > 140;
      // 只有 core 时不取景；仅有部门的编制也有真实实体和轨道，需要避让展开控件。
      const dataReady = layout.stats.groups + layout.stats.people + layout.stats.agents > 0;
      // `.558`：边界纪元不匹配也要取景 —— 这样"安全区变了但当时取景被挡"不会永久丢失。
      const boundsStale = fittedEpochRef.current !== boundsEpochRef.current;
      if (sizeReady && dataReady && fitBoundsRef.current !== null && !sharedLock.current && (fitPending.current || boundsStale || (sizeDrift && !userAdjusted.current)) && !introRef.current && nodes.length > 0) {
        // `.600`：短画布（手机横屏）允许取景低于 MIN_ZOOM 的 0.25。
        //   页头折叠后 844×390 的可用区约 94px，25% 仍装不下（需要 ≈16%）⇒ contain 搜索落空
        //   ⇒ 取景与入场都不执行，50 个节点出界。这里只放宽"取景"的下限；
        //   用户手动缩放的下限（MIN_ZOOM）不变。
        const fitMin = size.height < 320 ? Math.min(MIN_ZOOM, 0.15) : MIN_ZOOM;
        const fit = fitProjectedBodies(framingBodies, view, size, fitBounds, { min: fitMin, max: MAX_ZOOM });
        // If controls exhaust the usable area, keep drawing the current scene.
        // A later valid bounds measurement will request another fit.
        if (fit) {
          // 聚焦时在「自然取景」之上再推进 10%：FOCUS_ZOOM 只是保底值，
          // 实测 1440 宽下 fit（145%）本来就大于保底（135%），max() 让它从不生效，
          // 于是「聚焦」只有转向和淡出、没有任何推进感。
          // 窄屏不推近：390 宽实测推 10% 后画面最右内容像素到 389（画布 390），
          // 标签/头像贴到屏幕边缘；不推时最右 378，正好是 12px 安全边。
          const boost = focusZoomRef.current > 0 && size.width >= 640 ? 1.1 : 1;
          const want = Math.min(MAX_ZOOM, Math.max(fit.zoom, focusZoomRef.current) * boost);
          const prevZoom = view.zoom;
          if (debugProjRef.current && canvasRef.current) canvasRef.current.dataset.zoomWriter = 'fit';
          // `.606`：demo（官网 hero）取景规格 —— 核心直径 ≈ 0.22H、核心中心落在 0.45H。
          // 实测默认 fit 下核心只有约 0.13H 且偏上（负责人反馈"头重脚轻"）。
          // 必须作用在 `want` 本身：入场推镜的 to 值就取自 want，事后改 view.zoom 会被推镜覆盖。
          // `.632`：`?fit=loose` 只把最终取景乘一个标量（默认 1，行为完全不变）
          const wantFinal = (demoRef.current ? want * 1.7 : want) * fitScaleFor(size.width);
          Object.assign(view, { ...fit, zoom: wantFinal, panY: (fit.panY ?? 0) + (demoRef.current ? size.height * 0.30 : 0) });
          const reduceMotion = typeof window !== 'undefined'
            && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
          const quiet = now < abortQuietUntilRef.current;
          if (Math.abs(wantFinal - prevZoom) > 0.005 && !reduceMotion && !introRef.current && !quiet) {
            view.zoom = prevZoom;
            zoomAnimRef.current = { t0: now, from: prevZoom, to: wantFinal };
          } else {
            setZoomPct(Math.round(wantFinal * 100));
          }
          // 首次进入：先落在 62% 处，再缓动到目标（镜头推近的感觉）。
          // `.524`：节点数太少时不开演。生产实测出现过「入场结束时只有 1 个节点（核心）」，
          // 观感是镜头围着一颗核心飞完，随后数据到达画面才长出来。
          // stats>0 不足以代表实体就位，这里按实体节点数设下限 8。
          if (!introDone.current && nodes.length >= 8) {
            introDone.current = true;
            const reduce = typeof window !== 'undefined'
              && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
            let seen = false;
            try { seen = sessionStorage.getItem('legion3d-intro') === '1'; } catch {}
            if (!reduce && !seen) {
              // 入场时镜头先偏一点，再靠定时缓动转回正位：开场有「推到位」的运动感，
              // 且因为缓动是定时的（480ms），不会影响「入场后镜头必须停住」的断言。
              view.yaw -= 0.35;
              yawTarget.current = view.yaw + 0.35;
              view.zoom = wantFinal * 0.62;
              // `?intro=fly`：从更低的角度进场，再抬升到最终视角（默认仍是纯推镜）。
              const pitchTo = view.pitch;
              const pitchFrom = INTRO_MODE === 'fly'
                ? Math.max(-1.1, pitchTo - INTRO_PITCH_DELTA)
                : pitchTo;
              view.pitch = pitchFrom;
              // 动画期间也别让「尺寸漂移」触发重算。
              userAdjusted.current = true;
              introRef.current = { t0: now, from: wantFinal * 0.62, to: wantFinal, pitchFrom, pitchTo };
              // 镜头推进之外，部门环再按顺序亮起（第二段入场）。
              revealT0.current = now;
              try { sessionStorage.setItem('legion3d-intro', '1'); } catch {}
            }
          }
          userAdjusted.current = false;
        }
        fitPending.current = false;
        // 只有"真的算出了取景"才算这一版边界已被消费；否则下一帧还会再来（不会静默丢）。
        if (fit) fittedEpochRef.current = boundsEpochRef.current;
        lastFitSize.current = { w: size.width, h: size.height };
        // Render and hit-test the final zoom in this frame, not the pre-fit scene.
        cam.focal *= view.zoom / initialZoom;
        cam.cx = size.width / 2 + view.panX;
        cam.cy = size.height / 2 + view.panY;
        nodes = projectScene(layout.nodes, toPoint, cam, size);
      }
      screenRef.current = nodes;
      const byId = new Map(nodes.map(n => [n.item.id, n]));

      // `.638`（opt-in）：`?flow=live` 的近 10 分钟派活心跳流。
      // 从核心（无 from / scheduler）射向节点的是主体；真正的人→人只占少数，
      // 所以线宽/亮度按 count 分级，别让"定时器心跳"看起来像"密集协作"。
      if (flowLiveRef.current && taskFlowRef.current.edges.length) {
        const tf = taskFlowRef.current;
        const tsec = now / 1000;
        // 活流虚线原本一直在流动。`.638` 加它时漏了减动效偏好 —— 系统开了「减少动态效果」的用户
        // 仍会看到持续流动的线（WCAG 2.3.3）。尊重偏好：线照常画，但不流动。
        const reduceMotionForFlow = typeof window !== 'undefined'
          && (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
        for (const fe of tf.edges) {
          const target = byId.get(fe.to);
          if (!target) continue;
          const src = fe.from ? byId.get(fe.from) : null;
          const ax = src ? src.projected.x : size.width / 2;
          const ay = src ? src.projected.y : size.height / 2;
          const bx = target.projected.x;
          const by = target.projected.y;
          const cx = (ax + bx) / 2 + (size.width / 2 - (ax + bx) / 2) * 0.12;
          const cy = (ay + by) / 2 + (size.height / 2 - (ay + by) / 2) * 0.12;
          const strength = Math.min(1, 0.3 + Math.log2(1 + fe.count) * 0.25);
          ctx.save();
          ctx.globalAlpha = 0.16 + strength * 0.34;
          ctx.strokeStyle = src ? tk.fg : tk.success;
          ctx.lineWidth = 0.7 + strength * 1.3;
          ctx.setLineDash([7, 9]);
          ctx.lineDashOffset = reduceMotionForFlow ? 0 : -((tsec * 30) % 16);
          ctx.beginPath();
          ctx.moveTo(ax, ay);
          ctx.quadraticCurveTo(cx, cy, bx, by);
          ctx.stroke();
          ctx.restore();
        }
        ctx.save();
        ctx.globalAlpha = 1;
        ctx.restore();
        if (canvasRef.current) {
          canvasRef.current.dataset.flowLive = String(tf.edges.length);
          canvasRef.current.dataset.flowTruncated = tf.truncated ? '1' : '0';
        }
      }
      const core = byId.get('core');
      const byIdProbe = () => (core ? { x: core.projected.x, y: core.projected.y } : null);

      const near = Math.max(0.2, cam.dist - 1.1);
      const far = cam.dist + 1.6;

      // 楼层阴影：每个部门在最底下一层「地面」上投一片柔光斑。
      // 高度差越大，光斑离本体越远——不转镜头也能读出这家部门在几层。
      // 用径向渐变而不是实心椭圆：实心在浅色主题上像一块脏印（试过）。
      {
        const GROUND_Y = (RING_HEIGHT[3] ?? 0) * LOOK_TIER - 0.12;
        for (const node of layout.nodes) {
          if (node.kind !== 'group') continue;
          const sn = byId.get(node.id);
          if (!sn) continue;
          const v = groupPoint(node);
          const hit = projectPoint({ x: v.x, y: GROUND_Y, z: v.z }, cam, size);
          if (!hit) continue;
          const { rx: bodyRx } = nodeBody(sn, layout.stats.people, layout.stats.agents);
          const nearness = Math.max(0.3, Math.min(1, hit.scale / (cam.focal / Math.max(0.6, cam.dist))));
          const lit = selectedRef.current === node.id || hoverRef.current === node.id;
          const strength = (lit ? 0.3 : dark ? 0.2 : 0.13) * nearness;
          const radius = bodyRx * 1.7;
          ctx.save();
          // 选中部门的光斑落在本体下方两三百像素，暗场里孤零零一团青绿，
          // 看着像渲染残留而不是「在地上的影子」。补一道自上而下的柔光柱
          // 把本体和光斑连起来，层高这件事才读得出来。
          if (lit && dark) {
            const shaft = ctx.createLinearGradient(sn.projected.x, sn.projected.y, hit.x, hit.y);
            shaft.addColorStop(0, 'rgba(46, 196, 182, 0.16)');
            shaft.addColorStop(1, 'rgba(46, 196, 182, 0.03)');
            ctx.strokeStyle = shaft;
            ctx.lineWidth = Math.max(6, bodyRx * 0.5);
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(sn.projected.x, sn.projected.y);
            ctx.lineTo(hit.x, hit.y);
            ctx.stroke();
          }
          ctx.translate(hit.x, hit.y);
          ctx.scale(1, 0.42);
          const pool = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
          pool.addColorStop(0, lit ? `rgba(46, 196, 182, ${strength})` : `rgba(15, 23, 42, ${strength})`);
          pool.addColorStop(0.55, lit ? `rgba(46, 196, 182, ${strength * 0.35})` : `rgba(15, 23, 42, ${strength * 0.3})`);
          pool.addColorStop(1, 'rgba(15, 23, 42, 0)');
          ctx.fillStyle = pool;
          ctx.beginPath();
          ctx.arc(0, 0, radius, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      // 部门扇区：把每个部门在环上占的弧度画成一段半透明弧带。
      // 只有一层环没有层级感；有了扇区，一眼能看出「这块是哪个部门」。
      for (const node of layout.nodes) {
        if (node.kind !== 'group' || !node.span || node.span < 0.22) continue;
        const rOuter = node.radius;
        const rInner = Math.max(0.08, node.radius - 0.042);
        const y = RING_HEIGHT[1] ?? 0;
        const steps = Math.max(6, Math.round(node.span * 18));
        const outer: Array<{ x: number; y: number }> = [];
        const inner: Array<{ x: number; y: number }> = [];
        for (let i = 0; i <= steps; i++) {
          const a = (node.spanStart ?? 0) + node.span * (i / steps);
          const po = projectPoint({ x: Math.sin(a) * rOuter, y, z: Math.cos(a) * rOuter }, cam, size);
          const pi = projectPoint({ x: Math.sin(a) * rInner, y, z: Math.cos(a) * rInner }, cam, size);
          if (po) outer.push({ x: po.x, y: po.y });
          if (pi) inner.push({ x: pi.x, y: pi.y });
        }
        if (outer.length < 2 || inner.length < 2) continue;
        const lit = activeSet?.has(node.id) ?? false;
        const bandColor = lit ? tk.accent : tk.info;
        const fillAlpha = activeSet
          ? (lit ? (focusingDept ? 0.26 : 0.22) : (focusingDept ? 0.015 : 0.04))
          : (dark ? 0.10 : 0.11);
        const edgeAlpha = activeSet
          ? (lit ? (focusingDept ? 0.55 : 0.5) : (focusingDept ? 0.03 : 0.08))
          : (dark ? 0.32 : 0.3);

        // 编制带：外侧渐隐的径向渐变 + 内侧高光，一眼看出「这块属于哪个部门」，
        // 同时不新增颜色（仍用 accent/info 单色系）。
        ctx.beginPath();
        outer.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
        for (let i = inner.length - 1; i >= 0; i--) ctx.lineTo(inner[i].x, inner[i].y);
        ctx.closePath();
        const midAngle = (node.spanStart ?? 0) + node.span / 2;
        const outerMid = projectPoint({ x: Math.sin(midAngle) * rOuter, y, z: Math.cos(midAngle) * rOuter }, cam, size);
        const innerMid = projectPoint({ x: Math.sin(midAngle) * rInner, y, z: Math.cos(midAngle) * rInner }, cam, size);
        if (outerMid && innerMid) {
          const band = ctx.createLinearGradient(innerMid.x, innerMid.y, outerMid.x, outerMid.y);
          band.addColorStop(0, hexToRgba(bandColor, fillAlpha));
          band.addColorStop(1, hexToRgba(bandColor, 0));
          ctx.fillStyle = band;
        } else {
          ctx.fillStyle = hexToRgba(bandColor, fillAlpha);
        }
        ctx.globalAlpha = 1;
        ctx.fill();

        // 内侧高光：把带子的内缘勾出来，和轨道线区分开。
        ctx.globalAlpha = edgeAlpha;
        ctx.strokeStyle = bandColor;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        inner.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
        ctx.stroke();

        // 编制刻度：每位成员一个点，沿带子中线分布；人数多的部门不铺满，
        // 上限 24 个，仍然能看出规模差。
        const seats = Math.min(node.memberCount ?? 0, 24);
        if (seats > 0) {
          const seatRadius = rInner + (rOuter - rInner) * 0.55;
          ctx.globalAlpha = activeSet ? (lit ? 0.7 : 0.06) : (dark ? 0.5 : 0.42);
          ctx.fillStyle = lit ? tk.accent : tk.fg;
          for (let s = 0; s < seats; s++) {
            const a = (node.spanStart ?? 0) + node.span * ((s + 0.5) / seats);
            const pt = projectPoint({ x: Math.sin(a) * seatRadius, y, z: Math.cos(a) * seatRadius }, cam, size);
            if (!pt) continue;
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, 1.6, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.globalAlpha = 1;
      }
      ctx.globalAlpha = 1;

      // 雷达扫掠：一道亮弧沿着最外环缓慢转过，让静态图有「正在扫描」的动势。
      // 只画在暗场、非交互、未聚焦时；flowTime 在「减少动态效果」下不前进，
      // 所以它会自然静止而不是变成闪烁。
      if (dark && !interacting && !activeSet) {
        const ringR = layout.nodes.reduce((max, n) => (n.kind === 'group' && n.radius ? Math.max(max, n.radius) : max), 0);
        if (ringR > 0) {
          const head = (flowTime * 0.55) % (Math.PI * 2);
          const span = 0.75;
          const segs = 24;
          const yRing = RING_HEIGHT[1] ?? 0;
          ctx.save();
          ctx.lineCap = 'round';
          ctx.strokeStyle = tk.accent;
          for (let s = 0; s < segs; s++) {
            const a1 = head - span * (s / segs);
            const a2 = head - span * ((s + 1) / segs);
            const p1 = projectPoint({ x: Math.sin(a1) * ringR, y: yRing, z: Math.cos(a1) * ringR }, cam, size);
            const p2 = projectPoint({ x: Math.sin(a2) * ringR, y: yRing, z: Math.cos(a2) * ringR }, cam, size);
            if (!p1 || !p2) continue;
            ctx.globalAlpha = 0.42 * Math.pow(1 - s / segs, 1.6);
            ctx.lineWidth = 2.4 - 1.4 * (s / segs);
            ctx.beginPath();
            ctx.moveTo(p2.x, p2.y);
            ctx.lineTo(p1.x, p1.y);
            ctx.stroke();
          }
          ctx.restore();
        }
      }

      // 圆心光晕：给整张图一个视觉重心，不然四周的环会散掉。
      const coreCenter = byIdProbe();
      if (coreCenter) {
        const radius = Math.min(size.width, size.height) * (fxOn() ? FX.haloRadius : 0.34);
        const haloInk = (fxOn() ? FX?.accent : null) ?? tk.accent;
        const alpha = dark ? (fxOn() ? FX.haloAlpha : 0.16) : 0.035;
        const middle = dark ? (fxOn() ? 0.07 : 0.05) : 0.012;
        const key = `${radius}:${haloInk}:${alpha}:${middle}`;
        const half = Math.ceil(radius) + 1;
        if (coreGlowKey !== key) {
          coreGlow ??= document.createElement('canvas');
          coreGlow.width = coreGlow.height = half * 2;
          const g = coreGlow.getContext('2d');
          if (g) {
            const halo = g.createRadialGradient(half, half, 0, half, half, radius);
            halo.addColorStop(0, hexToRgba(haloInk, alpha));
            halo.addColorStop(0.45, hexToRgba(haloInk, middle));
            halo.addColorStop(1, hexToRgba(haloInk, 0));
            g.fillStyle = halo;
            g.fillRect(0, 0, half * 2, half * 2);
            coreGlowKey = key;
          }
        }
        if (coreGlow) ctx.drawImage(coreGlow, coreCenter.x - half, coreCenter.y - half);
      }

      // 选中节点的聚光：把视线钉在被选中的那一个上，周围再按 activeSet 压暗。
      const selectedNode = selectedRef.current ? byId.get(selectedRef.current) : null;
      if (selectedNode && !interacting) {
        const { rx, ry } = nodeBody(selectedNode, layout.stats.people, layout.stats.agents);
        const halo = haloFor(tk.accent);
        // 半径跟着节点走，但别把部门大的椭圆放大成一片背景光；
        // 浅底上更要收，否则整块画布都被染绿。
        const hr = Math.max(104, (rx + ry) * 3.2);
        ctx.globalAlpha = dark ? 0.42 : 0.18;
        ctx.drawImage(halo, selectedNode.projected.x - hr / 2, selectedNode.projected.y - hr / 2, hr, hr);
        ctx.globalAlpha = 1;
      }

      // Structural light channels stay visible in a dense scene. Moving streaks
      // illustrate parent-to-child relationships, not live task traffic.
      const curveOf = (ax: number, ay: number, bx: number, by: number, i: number) => {
        const dx = bx - ax;
        const dy = by - ay;
        const d = Math.hypot(dx, dy) || 1;
        const off = Math.min(56, d * 0.16) * (i % 2 ? -1 : 1);
        return { cx: (ax + bx) / 2 - (dy / d) * off, cy: (ay + by) / 2 + (dx / d) * off };
      };
      const quadAt = (ax: number, ay: number, cx: number, cy: number, bx: number, by: number, t: number) => {
        const u = 1 - t;
        return [u * u * ax + 2 * u * t * cx + t * t * bx, u * u * ay + 2 * u * t * cy + t * t * by];
      };
      type EdgeDraw = { a: SceneNode<LegionNode>; b: SceneNode<LegionNode>; cx: number; cy: number; lit: boolean; trunk: boolean };
      const edgeDraws: EdgeDraw[] = [];
      layout.edges.forEach((edge, i) => {
        const a = byId.get(edge.from);
        const b = byId.get(edge.to);
        if (!a || !b) return;
        const lit = !activeSet || (activeSet.has(edge.from) && activeSet.has(edge.to));
        const { cx, cy } = curveOf(a.projected.x, a.projected.y, b.projected.x, b.projected.y, i);
        // 父子部门之间的连线向下垂一层，读得出「这条线是往下走的」。
        const sag = dropSag(
          a.item.kind === 'group' ? a.item.depth ?? 1 : undefined,
          b.item.kind === 'group' ? b.item.depth ?? 1 : undefined,
          b.projected.y - a.projected.y,
        );
        // ?links= 抽样：只抽叶子边；主干（b 是 group = 父子部门）永远画，层级骨架不动。
        if (b.item.kind !== 'group' && !keepEdge(edge.from, edge.to)) return;
        edgeDraws.push({ a, b, cx, cy: cy + sag, lit, trunk: b.item.kind === 'group' });
      });

      // 连线计数导出（?links= 的判据用）：主干（父子部门）与叶子分开数，
      // 因为抽样策略承诺「主干永不抽」，这条必须可被探针独立核验。
      if (canvasRef.current) {
        const trunkN = edgeDraws.reduce((n, e) => n + (e.trunk ? 1 : 0), 0);
        canvasRef.current.dataset.edges = `${trunkN}/${edgeDraws.length - trunkN}`;
      }
      // 测量开关：只关连线，保留节点/标签/地面光斑，便于画布差集量「连线可见像素」。
      if (LINKS_OFF) edgeDraws.length = 0;

      // Broad bloom is reserved for the hierarchy spine or an explicit selection.
      // No per-edge blur; bounded strokes keep large networks responsive.
      // B 案（神明 2026-11-11 复看）：连线必须与**它所连的那一层同时出现**。
      // 之前只有主描边乘了 reveal，光晕/流光两遍没乘 ⇒ p=0.10 时中枢到部门的线已经全亮，
      // 部门盘却还没出来，看上去像"线连到空处"。这里统一成一个取值，三遍绘制共用。
      const intro2FrameP = !INTRO2
        ? 1
        : (INTRO2_FREEZE ?? (reduceMotionNow()
          ? 1
          : Math.min(1, Math.max(0, (performance.now() - (intro2T0Ref.current ?? performance.now())) / INTRO2_MS))));
      const edgeRevealOf = (e: { b: { item: { ring?: number; angle?: number } } }) => {
        if (!INTRO2) return 1;
        const af = typeof e.b.item.angle === 'number' ? (e.b.item.angle / (Math.PI * 2)) % 1 : 0;
        return intro2Reveal(e.b.item.ring ?? 3, intro2FrameP, af);
      };

      const glowBudget = huge ? 24 : heavy ? 40 : 64;
      let glowDrawn = 0;
      if (dark && !interacting) {
        ctx.save();
        ctx.strokeStyle = tk.accent;
        for (const e of edgeDraws) {
          if (!e.lit || (!e.trunk && !activeSet)) continue;
          if (++glowDrawn > glowBudget) break;
          ctx.beginPath();
          ctx.moveTo(e.a.projected.x, e.a.projected.y);
          ctx.quadraticCurveTo(e.cx, e.cy, e.b.projected.x, e.b.projected.y);
          const glowReveal = edgeRevealOf(e);
          if (glowReveal <= 0) continue;
          ctx.lineWidth = 9;
          ctx.globalAlpha = (e.trunk ? 0.055 : 0.035) * glowReveal;
          ctx.stroke();
          ctx.lineWidth = 4;
          ctx.globalAlpha = (e.trunk ? 0.15 : 0.09) * glowReveal;
          ctx.stroke();
        }
        ctx.restore();
      }
      let edgeEnergy = 0;
      for (const e of edgeDraws) {
        ctx.beginPath();
        ctx.moveTo(e.a.projected.x, e.a.projected.y);
        ctx.quadraticCurveTo(e.cx, e.cy, e.b.projected.x, e.b.projected.y);
        ctx.strokeStyle = e.lit && (activeSet || e.trunk) ? tk.accent : tk.info;
        // 暗场实测：叶子连线 0.13/0.8px 在深底上几乎读不出来，整张图看着像散点。
        // 只提暗场（浅底 0.2 已经足够），并把主干提高到 0.62——层级关系要一眼看见。
        // 中心聚焦（2026-11-08）：主干更亮更粗，外围细线按「离中心多远」再压一档，
        // 让视线先落在军团核心、再顺骨架往外读；不再是一整片等亮的发丝。
        // depthFade：部门(radius≈0.5)≈0.84，Agent 环(0.86–1.04)≈0.68。
        const depthFade = 1 - 0.5 * Math.min(1, e.b.item.radius ?? 1);
        // 长度衰减（.501）：穿过画面中心的超长叶子连线是"扇形噪光"的主要来源。
        // 短边（同部门内部）保持清晰，越长的边越淡；主干（部门父子关系）不受影响。
        const chordLen = Math.hypot(e.b.projected.x - e.a.projected.x, e.b.projected.y - e.a.projected.y);
        const lenFade = e.trunk ? 1 : Math.max(0.3, Math.min(1, 180 / Math.max(90, chordLen)));
        const baseAlpha = e.lit
          ? (activeSet ? 0.65 : e.trunk ? (dark ? 0.72 : 0.62) : (dark ? 0.2 * depthFade : 0.2 * depthFade))
          : 0.045;
        // B 案：连线跟随目标所在层点亮（与光晕/流光共用同一取值）
        const edgeReveal = edgeRevealOf(e);
        if (edgeReveal <= 0) continue;
        ctx.globalAlpha = Math.min(1, baseAlpha * LINK_BOOST * edgeReveal * lenFade);
        ctx.lineWidth = e.trunk ? 1.8 : huge ? 0.7 : e.lit && activeSet ? 1.4 : dark ? 0.75 : 0.8;
        ctx.stroke();
        edgeEnergy += ctx.globalAlpha * chordLen;
      }
      if (PERF_HUD && canvasRef.current && frame % 30 === 0) {
        canvasRef.current.dataset.edgeEnergy = (edgeEnergy / 1000).toFixed(1);
      }
      // Continuous tapered trails read as light flow rather than scattered dots.
      // Prefer department links; sample leaf links and cap total decorations.
      const cometStride = huge ? 14 : heavy ? 5 : 1;
      const flowBudget = huge ? 32 : heavy ? 48 : 64;
      let flowDrawn = 0;
      ctx.save();
      ctx.lineCap = 'round';
      edgeDraws.map((edge, index) => ({ edge, index })).sort((a, b) => Number(b.edge.trunk) - Number(a.edge.trunk)).forEach(({ edge: e, index: i }) => {
        if (interacting || !e.lit || (!e.trunk && i % cometStride !== 0) || flowDrawn >= flowBudget) return;
        const ax = e.a.projected.x, ay = e.a.projected.y, bx = e.b.projected.x, by = e.b.projected.y;
        const length = Math.hypot(e.cx - ax, e.cy - ay) + Math.hypot(bx - e.cx, by - e.cy);
        if (length < 24) return;
        flowDrawn++;
        // Phase belongs to the world-space edge. Projected length changes when
        // the camera moves, which must not move paused light along that edge.
        const worldLength = Math.hypot(e.b.point.x - e.a.point.x, e.b.point.y - e.a.point.y, e.b.point.z - e.a.point.z);
        const t = (flowTime * 0.18 / Math.max(0.35, worldLength) + i * 0.173) % 1;
        const trail = Math.min(0.3, (e.trunk ? 48 : 32) / length);
        // Fade near endpoints so light enters/leaves a node instead of teleporting.
        const envelope = Math.min(1, t * 12, (1 - t) * 12);
        for (let k = 6; k >= 1; k--) {
          const tail = Math.max(0, t - trail * k / 6);
          const tip = Math.max(0, t - trail * (k - 1) / 6);
          const [x1, y1] = quadAt(ax, ay, e.cx, e.cy, bx, by, tail);
          const [x2, y2] = quadAt(ax, ay, e.cx, e.cy, bx, by, tip);
          ctx.strokeStyle = dark && k === 1 ? tk.fg : tk.accent;
          ctx.globalAlpha = envelope * (1 - k / 7) * (e.trunk ? 0.9 : 0.64) * edgeRevealOf(e);
          ctx.lineWidth = e.trunk ? 2.6 : 1.7;
          ctx.beginPath();
          ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
          ctx.stroke();
        }
        const [hx, hy] = quadAt(ax, ay, e.cx, e.cy, bx, by, t);
        if (dark && e.trunk) {
          ctx.globalAlpha = envelope * 0.7;
          ctx.drawImage(haloFor(tk.accent), hx - 10, hy - 10, 20, 20);
        }
        ctx.globalAlpha = envelope * 0.95;
        ctx.fillStyle = dark ? tk.fg : tk.accent;
        ctx.beginPath(); ctx.arc(hx, hy, e.trunk ? 1.8 : 1.3, 0, Math.PI * 2); ctx.fill();
      });
      ctx.restore();
      ctx.globalAlpha = 1;

      // 部门内部短弧线（神明 phalanx18 的 pr 弧）：同部门相邻成员之间一条
      if (!LINKS_OFF)
      // 朝圆心收的二次曲线 —— 细彩线打底 + 白色短划，比部门间连线细一档。
      {
        const kids = new Map<string, LegionNode[]>();
        for (const edge of layout.edges) {
          const to = byId.get(edge.to);
          if (!to || to.item.kind !== 'person') continue;
          const arr = kids.get(edge.from) ?? [];
          arr.push(to.item);
          kids.set(edge.from, arr);
        }
        for (const [groupId, members] of kids) {
          if (members.length < 2) continue;
          for (let i = 0; i < members.length - 1; i++) {
            const a = byId.get(members[i].id);
            const b = byId.get(members[i + 1].id);
            if (!a || !b) continue;
            const lit = !activeSet || (activeSet.has(groupId) && activeSet.has(a.item.id) && activeSet.has(b.item.id));
            if (!lit) continue;
            const mx = (a.projected.x + b.projected.x) / 2;
            const my = (a.projected.y + b.projected.y) / 2;
            const cx = mx + (size.width / 2 - mx) * 0.12;
            const cy = my + (size.height / 2 - my) * 0.12;
            ctx.globalAlpha = activeSet ? 0.34 : 0.18;
            ctx.strokeStyle = tk.accent;
            ctx.lineWidth = 0.9;
            ctx.beginPath();
            ctx.moveTo(a.projected.x, a.projected.y);
            ctx.quadraticCurveTo(cx, cy, b.projected.x, b.projected.y);
            ctx.stroke();
            ctx.globalAlpha = activeSet ? 0.45 : 0.22;
            ctx.strokeStyle = tk.fg;
            ctx.lineWidth = 1.1;
            ctx.setLineDash([1.5, 11]);
            ctx.beginPath();
            ctx.moveTo(a.projected.x, a.projected.y);
            ctx.quadraticCurveTo(cx, cy, b.projected.x, b.projected.y);
            ctx.stroke();
            ctx.setLineDash([]);
          }
        }
        ctx.globalAlpha = 1;
      }

      // 节点：远→近（projectScene 已排序），近的盖住远的。
      // 选中的是不是部门：是的话要给「它名下的人」描一圈，飞过去之后一眼看出
      // 这个部门有谁。每帧算一次，别在每个节点里 linear find。
      const selectedIsGroup = !!selectedRef.current
        && layout.nodes.some(n => n.id === selectedRef.current && n.kind === 'group');
      const labelQueue: Array<{ node: LegionNode; text: string; anchor: LabelEllipse; alpha: number; dim: boolean; priority: number }> = [];
      // 本帧「节点文字」实际用过的最低透明度。窄屏/密集网络里淡出的子部门如果
      // 还画字，就会出现能看见却读不清的幽灵标签（实拍）。用数字断言，不靠眼。
      let nodeTextAlphaMin = 1;
      const labelBodies: LabelEllipse[] = [];
      // 可见实体包围盒（alpha≥0.25）：跨帧累计，暴露点读上一帧的完整结果。
      // 深部/离线/空部门会淡到 0.12–0.42，却照样参与取景包围盒——先量出来再决定要不要改规则。
      const visBoundsRef = visBoundsAcc.current;
      visBoundsAcc.current = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity, count: 0 };
      const thisFrameVis = visBoundsAcc.current;
      let wantDepth1 = 0;
      for (const sn of nodes) {
        const node = sn.item;
        const p = sn.projected;
        // 人多的时候成员环会连成一条「白香肠」：100 个人挤在一圈上，半径再大
        // 就互相吃掉轮廓。>60 人时把成员点收小一档，让环重新变成一颗颗。
        const { radius: r, rx, ry } = nodeBody(sn, layout.stats.people, layout.stats.agents);
        const depthT = Math.min(1, Math.max(0, (p.depth - near) / (far - near)));
        const st = node.kind === 'agent' ? (statusByAlias.get(node.label) ?? 'offline') : null;
        const statusMiss = statusOnly !== null && node.kind === 'agent' && st !== statusOnly;
        const dim = (activeSet && !activeSet.has(node.id)) || statusMiss;
        // 聚焦/选中的部门轻微呼吸：相位由同一次 now 算出，并写回画布 DOM，
        // 让断言读到的就是绘制用的那个数（不另造一份给测试用）。
        const breatheTarget = !motionPreference.matches && node.kind === 'group'
          && (selectedRef.current === node.id || activeSet?.has(node.id));
        if (breatheTarget) {
          const phase = ((now % 1800) / 1800);
          breathePhaseRef.current = phase;
          const canvasEl = canvasRef.current;
          if (canvasEl) canvasEl.dataset.pulsePhase = phase.toFixed(3);
        }
        // 调试导出（仅 ?debug=1）：把核心自转相位与光流时间镜像到 canvas DOM。
        // 为什么需要：`data-pulse-phase` 只反映「被选中部门的呼吸」，与核心自转不是同一个量，
        // 用它去验证 ?look=slow 会得出「两版都测不到」（2026-11-09 实际踩过）。
        if (debugProjRef.current) {
          const canvasEl = canvasRef.current;
          if (canvasEl) {
            canvasEl.dataset.corePhase = corePhaseRef.current.toFixed(4);
            canvasEl.dataset.flowTime = flowTimeRef.current.toFixed(4);
          }
        }
        // 镜头朝向也镜像到画布上（节流 200ms）：入场/巡礼结束是否真的停住，
        // 需要能读到「当前 yaw」而不是靠截图猜。
        // 节点包围盒实测（含描边余量）：窄屏是否把整张图装进画布，用数字说话。
        if (now - lastFitExpose.current > 400) {
          lastFitExpose.current = now;
          const canvasEl = canvasRef.current;
          if (canvasEl) {
            let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
            for (const sn of nodes) {
              const { rx, ry } = nodeBody(sn, layout.stats.people, layout.stats.agents);
              minX = Math.min(minX, sn.projected.x - rx);
              minY = Math.min(minY, sn.projected.y - ry);
              maxX = Math.max(maxX, sn.projected.x + rx);
              maxY = Math.max(maxY, sn.projected.y + ry);
            }
            if (Number.isFinite(minX)) {
              canvasEl.dataset.fitBounds = `${Math.round(minX)},${Math.round(minY)},${Math.round(maxX)},${Math.round(maxY)}`;
              canvasEl.dataset.fitView = `${Math.round(size.width)}x${Math.round(size.height)}`;
              const prevVis = visBoundsRef;
              if (prevVis && Number.isFinite(prevVis.minX)) {
                canvasEl.dataset.visBounds = `${Math.round(prevVis.minX)},${Math.round(prevVis.minY)},${Math.round(prevVis.maxX)},${Math.round(prevVis.maxY)}`;
                canvasEl.dataset.visCount = `${prevVis.count}/${nodes.length}`;
              } else {
                delete canvasEl.dataset.visBounds;
                canvasEl.dataset.visCount = `0/${nodes.length}`;
              }
              // 轨道采样点的包围盒：它们参与取景但几乎没有可见面积。
              if (ringRadii.length) {
                let rx1 = Infinity, ry1 = Infinity, rx2 = -Infinity, ry2 = -Infinity;
                for (const ring of ringRadii) {
                  for (const p of ringPath(ring.radius, RING_HEIGHT[ring.ring] ?? 0, cam, size, 64)) {
                    if (p.x < rx1) rx1 = p.x; if (p.x > rx2) rx2 = p.x;
                    if (p.y < ry1) ry1 = p.y; if (p.y > ry2) ry2 = p.y;
                  }
                }
                if (Number.isFinite(rx1)) canvasEl.dataset.ringBounds = `${Math.round(rx1)},${Math.round(ry1)},${Math.round(rx2)},${Math.round(ry2)}`;
                // `.503` 判据：同一部门「盘中心」与「盘底光斑中心」的屏幕差应 < 0.5px。
                {
                  let maxDelta = 0;
                  for (const gn of nodes) {
                    if (gn.item.kind !== 'group') continue;
                    const gp = projectPoint(groupPoint(gn.item), cam, size);
                    if (!gp) continue;
                    maxDelta = Math.max(maxDelta, Math.hypot(gp.x - gn.projected.x, gp.y - gn.projected.y));
                  }
                  canvasEl.dataset.groupPointDelta = maxDelta.toFixed(3);
                }
                // `.504` 判据（设计师）：标签必须完整落在画布内。
                // 取景口径从"内容包围盒"换成"环包围盒"后，标签可能成为最先贴边的元素 ——
                // 把"标签到画布四边的最小边距"做成常驻读数，任何改动把它压到 8px 以下都会被看见。
                {
                  let m = Infinity;
                  for (const r of labelRectsRef.current) {
                    if (!Number.isFinite(r.x)) continue;
                    m = Math.min(m, r.x, r.y, size.width - (r.x + r.w), size.height - (r.y + r.h));
                  }
                  // 判据：labelMargin < LABEL_PAD ⇒ 有路径绕过 clamp（缺陷）。读数与常量同源。
                  canvasEl.dataset.labelMargin = Number.isFinite(m) ? Math.round(m).toString() : 'none';
                  canvasEl.dataset.labelPad = String(LABEL_PAD);
                }
              }
              // 选中节点的屏幕坐标：手机上的详情卡会不会挡住焦点，用坐标判断。
              const focusedSn = nodes.find(sn => sn.item.id === selectedRef.current);
              if (focusedSn) {
                canvasEl.dataset.focusAt = `${Math.round(focusedSn.projected.x)},${Math.round(focusedSn.projected.y)}`;
              } else {
                delete canvasEl.dataset.focusAt;
              }
            }
            // 噪点基线：多少个 Agent 圆点、其中多少离线/未上报、实体占画面比例。
            // 「看起来乱」必须先变成数字，否则改动只能靠猜。
            {
              let agents = 0, offlineAgents = 0, area = 0;
              for (const sn of nodes) {
                const { rx, ry } = nodeBody(sn, layout.stats.people, layout.stats.agents);
                area += Math.PI * rx * ry;
                if (sn.item.kind === 'agent') {
                  agents += 1;
                  const st = statusByAlias.get(sn.item.label);
                  if (!st || st === 'offline') offlineAgents += 1;
                }
              }
              const cover = size.width > 0 && size.height > 0 ? area / (size.width * size.height) : 0;
              canvasEl.dataset.noise = `agents=${agents},offline=${offlineAgents},cover=${cover.toFixed(3)}`;
            }
          }
        }
        if (now - lastViewExpose.current > 200) {
          lastViewExpose.current = now;
          const canvasEl = canvasRef.current;
          if (canvasEl) canvasEl.dataset.viewYaw = view.yaw.toFixed(3);
          if (canvasEl) canvasEl.dataset.variant = `depth=${LOOK_DEPTH},links=${LINK_KEEP}`;
          if (canvasEl) {
            // 3D 标签/节点的坐标快照（仅 debug）：让「标签压没压到点阵」可以被外部按坐标算，
            // 而不是靠肉眼或拿 2D 的 svg 量具冒充（2026-11-11 踩过：量具名通用、对象是 2D）。
            canvasEl.dataset.labelRects = JSON.stringify(labelRectsRef.current);
            canvasEl.dataset.labelStats = JSON.stringify(labelStatsRef.current);
            canvasEl.dataset.leaderCount = String(leaderCountRef.current);
            canvasEl.dataset.leaderRects = JSON.stringify(leaderRectsRef.current);
            canvasEl.dataset.movePending = String(movePendingRef.current);
            canvasEl.dataset.degenerateLeaders = String(degenerateRef.current);
            canvasEl.dataset.nodeRects = JSON.stringify(nodes.map((sn) => {
              const body = nodeBody(sn, layout.stats.people, layout.stats.agents);
              return {
                kind: sn.item.kind,
                // 部门需要 depth / parentId 才能把「父子嵌套」和「同层碰撞」分开统计
                // （2026-11-11：14 对相交可能全是嵌套，不能直接当「过密」）。
                depth: (sn.item as { depth?: number }).depth ?? null,
                parentId: (sn.item as { parentId?: string | null }).parentId ?? null,
                // 判定「最差对」是否为空部门淡出（alpha×0.3）造成的假碰撞
                label: (sn.item as { label?: string }).label ?? null,
                memberCount: (sn.item as { memberCount?: number }).memberCount ?? null,
                agentCount: (sn.item as { agentCount?: number }).agentCount ?? null,
                x: Math.round(sn.projected.x), y: Math.round(sn.projected.y),
                rx: Math.round(body.rx ?? body.radius), ry: Math.round(body.ry ?? body.radius),
              };
            }));
            // 不变量导出（§89 教训）：angle/radius 与 x/y 的派生偏差。
            // 分辨「机制没生效」与「机制生效但效果不足」——前者这一项会很大。
            canvasEl.dataset.polarDev = String(polarMaxDeviation(layout.nodes));
            canvasEl.dataset.hierWeights = HIER_WEIGHTS ? '1' : '0';
            canvasEl.dataset.intro2 = INTRO2 ? '1' : '0';
            canvasEl.dataset.intro2Reduced = reduceMotionNow() ? '1' : '0';
            if (INTRO2) {
              // 减动效时没有动画：进度恒为 1（「一下到位」），导出值必须反映这一点，
              // 否则探针会读到 0.000 而误判「动画没跑起来」。
              const t0 = intro2T0Ref.current ?? performance.now();
              canvasEl.dataset.intro2P = (INTRO2_FREEZE ?? (reduceMotionNow()
                ? 1
                : Math.min(1, Math.max(0, (performance.now() - t0) / INTRO2_MS)))).toFixed(3);
            }
            // 三条不变量的数值证据（§90）：半径偏移必须为 0，角度位移必须在上限内。
            const st = getLastRelaxStats();
            canvasEl.dataset.relaxStats = JSON.stringify({
              radiusShift: Number(st.radiusShift.toFixed(6)),
              maxAngleDelta: Number(st.maxAngleDelta.toFixed(4)),
              overlapBefore: Number(st.overlapBefore.toFixed(6)),
              overlapAfter: Number(st.overlapAfter.toFixed(6)),
              overlappingPairs: st.overlappingPairs,
              deepest: Number(st.deepest.toFixed(4)),
            });
          }
          // 入场推镜的只读探针（§77）：入场到底是「没跑」还是「跑了但测量口径错」，
          // 光看 zoom 分辨不出来 —— 把状态机本身暴露出来，外部一眼定性。
          if (canvasEl) {
            const a = introRef.current;
            canvasEl.dataset.introState = a ? 'running' : introDone.current ? 'done' : 'idle';
            if (a) {
              // 入场结束后保留「最近一次」的起止值：判断 a）目标被夹 还是 b）从未跑，
              // 靠的是「from/to 是否留下过、比值多大」，所以不能在结束时删掉。
              canvasEl.dataset.introFrom = a.from.toFixed(3);
              canvasEl.dataset.introTo = a.to.toFixed(3);
              canvasEl.dataset.introT = String(Math.round(now - a.t0));
            }
          }
        }
        const offline = node.kind === 'agent' && !statusByAlias.get(node.label);
        // 深一层部门在默认缩放下淡出：13 个部门全画会在内圈叠成一团，放大
        // （≥1.8×）或聚焦/选中时才实心显示。
        // 空部门（没有人也没有 Agent）同样淡出：生产 13 个部门只有 1 个有人，
        // 全实心会让画面全是空泡泡。放大/聚焦/选中时才回到实心。
        // 「无主 Agent」这类只有 Agent 的分组不算空，否则它一出现就是灰的。
        const emptyDept = node.kind === 'group' && (node.memberCount ?? 0) + (node.agentCount ?? 0) === 0
          && selectedRef.current !== node.id && !activeSet?.has(node.id) && view.zoom < 1.8;
        const deepDept = node.kind === 'group' && (node.depth ?? 1) > 1
          && view.zoom < 1.8 && selectedRef.current !== node.id && !activeSet?.has(node.id);
        // 深度淡出：最远的标签会淡到 1-0.55=0.45，实测那是 4.04:1（浅色只有 2.95:1），
        // 都低于 4.5 —— 远端标签「看得见但读不清」。底色深浅决定能淡多少：
        // 深底 0.55、浅底 0.65，最差情况分别是 5.5:1 与 5.6:1。
        const depthFade = dark ? 0.45 : 0.35;
        // 层级预览：停在某部门时，其它层的部门退到背景（成员/Agent 不动，
        // 否则会连「这个部门有谁」一起看不清）。
        const previewDepth = depthPreviewRef.current;
        const offLayer = previewDepth !== null && node.kind === 'group' && Math.max(1, node.depth ?? 1) !== previewDepth;
        const breathe = breatheTarget && breathePhaseRef.current >= 0
          ? 1 - Math.abs(0.5 - breathePhaseRef.current) * 0.12
          : 1;
        // —— 入场第二段：部门环依次点亮 ——
        // 目标：开场镜头推进（480ms）之后，部门按顺序逐个亮起，而不是整片同时出现。
        // 约束：只在首访的那一秒多里生效；稳态 reveal 恒为 1，不影响任何交互与帧率。
        let reveal = 1;
        if (revealT0.current !== null && node.kind === 'group') {
          const elapsed = now - revealT0.current;
          if (revealOrderRef.current.nodes !== nodes) {
            const groups = nodes.filter(n => n.item.kind === 'group')
              .slice()
              .sort((a, b) => (a.item.order ?? 0) - (b.item.order ?? 0));
            revealOrderRef.current = { nodes, order: new Map(groups.map((n, i) => [n.item.id, i])) };
          }
          const idx = revealOrderRef.current.order.get(node.id) ?? 0;
          const REVEAL_STEP = 120;   // 每个部门之间的间隔
          const REVEAL_DUR = 260;    // 单个部门淡入时长
          reveal = Math.min(1, Math.max(0, (elapsed - idx * REVEAL_STEP) / REVEAL_DUR));
          reveal = reveal * reveal * (3 - 2 * reveal); // smoothstep，避免线性淡入的突兀
        }
        let alpha = (1 - depthT * depthFade) * (dim ? (selectedRef.current ? 0.14 : 0.22) : 1) * (offline ? 0.42 : 1) * reveal
          * (emptyDept ? 0.3 : deepDept ? 0.12 : 1)
          * (offLayer ? 0.34 : 1) * breathe;
        if (node.kind === 'core') alpha = Math.min(1, alpha + 0.15);
        const color = nodeColor(node, tk, statusByAlias);
        // Stable core size keeps the logo crisp and its labels still.
        const radiusPx = r;
        // This same object must reach bodies, labelQueue and the leader: the
        // leader router excludes its own body by reference, not by coordinates.
        const anchor = { x: p.x, y: p.y, rx: rx + 2, ry: ry + 2 };
        if (alpha >= 0.25) {
          const acc = thisFrameVis;
          acc.count += 1;
          if (anchor.x - anchor.rx < acc.minX) acc.minX = anchor.x - anchor.rx;
          if (anchor.y - anchor.ry < acc.minY) acc.minY = anchor.y - anchor.ry;
          if (anchor.x + anchor.rx > acc.maxX) acc.maxX = anchor.x + anchor.rx;
          if (anchor.y + anchor.ry > acc.maxY) acc.maxY = anchor.y + anchor.ry;
        }
        // Compact/expanded mobile framing can bring Agent dots beside the core
        // label. Every painted body participates, even when it has no label.
        // `.606`：核心的实际可读范围比 body 大 —— 外圈还有刻度环(1.36r)与光晕，
        // 实测部门标签会压在「军团」与环上（负责人截图反馈）。把核心的避让椭圆放大 1.8×。
        labelBodies.push(node.kind === 'core'
          ? { ...anchor, rx: anchor.rx * 1.8, ry: anchor.ry * 1.8 }
          : anchor);

        // B 案：入场「由内向外点亮」——只乘不透明度，不改几何。
        // 减动效（prefers-reduced-motion）必须被尊重：直接到终态，不产生动画。
        // 与既有入场（.456 的 if (!reduce && !seen)）保持同一条规范。
        const intro2P = !INTRO2
          ? 1
          : (INTRO2_FREEZE ?? (reduceMotionNow()
            ? 1
            : Math.min(1, Math.max(0, ((intro2T0Ref.current ?? (intro2T0Ref.current = performance.now())) , (performance.now() - (intro2T0Ref.current ?? 0)) / INTRO2_MS)))));
        // 与既有「部门依次点亮」相乘：两者都只影响不透明度，互不覆盖
        const intro2Rev = INTRO2
          ? intro2Reveal(node.ring ?? 3, intro2P, typeof node.angle === 'number' ? (node.angle / (Math.PI * 2)) % 1 : 0)
          : 1;
        ctx.globalAlpha = alpha * reveal * intro2Rev;
        const ring = Math.max(1.4, Math.min(3.5, radiusPx * 0.34));

        // 头像：成员用 display_name、Agent 用 alias 取头像（和列表页同一套解析链）。
        // 半径太小时照片必然糊成噪点，所以 Agent 只在近处（>5px）才换头像。
        // `.606`：demo 模式不取头像 —— 官网 hero 不能被误认成真实员工。
        // avatarUrl 为空时走「纯色点 + 描边」分支（本来就有，给 Agent 用的那套）。
        const avatarUrl = demoRef.current
          ? ''
          : node.kind === 'person'
            ? getAvatarUrl(node.sublabel?.replace(/^@/, '') || node.label)
            : node.kind === 'agent'
              ? getAvatarUrl(node.label)
              : '';
        const face = avatarUrl && radiusPx >= 4.5 ? avatarImage(avatarUrl) : null;
        if (node.kind === 'core') {
          drawLegionCore(ctx, p.x, p.y, radiusPx, { ...tk, isDark: dark }, corePhaseRef.current, !interacting,
            CORE_BIG ? 0.64 : 1, CORE_BIG ? -radiusPx * 0.26 : 0);
          // C 案变体（?core=ticks）v2。v1 实测失败：画在 1.26r、2px 单色，与外环光晕糊在一起，
          // 4 倍放大仍看不出"一段弧 = 一个部门"；且只取了顶层 6 个部门（实际 14 个）。
          // v2：外移到 1.36r、每段加暗底描边把刻度"拔"出来、青(190°)→紫(275°)按部门序取色。
          // 阈值 24px：窄屏核心只有 15.5px，刻度环外径 ~21px、14 段每段 ~9px，
          // 实测（390 截图）糊成一圈噪点，读不出"分段"——宁可画不出来，也不要画出噪声。
          // 窄屏（`.523`）：核心 15.5px 时 14 段会糊成噪点，改为「按规模取前 6 个部门 + 等分」。
          // 判据：6 段在 1.36r（≈21px）上每段约 22px、线宽 2.5px，390 截图可辨。
          // `.535`：阈值要按**未放大的核心半径**判断。混合变体的核心被 CORE_SCALE 放大 1.6×，
          // 直接用 radiusPx 会让 390 从"6 段"跳回"14 段"←`.523` 已判定那是噪点。
          const narrowTicks = radiusPx / (CORE_BIG ? 1.6 : 1) < 24;
          if (CORE_TICKS && radiusPx >= 12) {
            let depts = layout.nodes.filter(n => n.kind === 'group');
            const wOf = (d: { memberCount?: number | null; agentCount?: number | null }) =>
              Math.max(1, (d.memberCount ?? 0) + (d.agentCount ?? 0));
            if (narrowTicks) {
              depts = [...depts].sort((a, b) => wOf(b) - wOf(a)).slice(0, 6);
            }
            if (depts.length > 0) {
              const weights = narrowTicks ? depts.map(() => 1) : depts.map(wOf);
              const total = weights.reduce((a, b) => a + b, 0) || 1;
              const maxW = Math.max(...weights);
              const rOuter = radiusPx * 1.36;
              const gap = depts.length > 1
                ? Math.min(0.10, (Math.PI * 2) / depts.length * 0.26)
                : 0;
              const usable = Math.PI * 2 - gap * depts.length;
              const tickW = narrowTicks
                ? Math.max(2.5, Math.min(3.2, radiusPx * 0.16))
                : Math.max(3.2, Math.min(6, radiusPx * 0.11));
              // v4：14 个部门里 11 个是小部门，纯按比例分弧长 ⇒ 每段只有 2–3°，
              // 在 4 倍放大下仍然读不出来（v3 实测）。给每段一个最小弧长（≈3.5°），
              // 剩余弧长再按权重分给大部门 —— 既能看出"有几个部门"，也能看出"谁大"。
              const raw = weights.map(w => usable * (w / total));
              const floorSpan = depts.length > 4 ? Math.min(0.07, (usable / depts.length) * 0.65) : 0;
              let fixedSum = 0;
              let flexSum = 0;
              for (const r of raw) {
                if (r <= floorSpan) fixedSum += floorSpan;
                else flexSum += r;
              }
              const flexScale = flexSum > 0 ? (usable - fixedSum) / flexSum : 1;
              const spans = raw.map(r => (r <= floorSpan ? floorSpan : r * flexScale));
              // 与选择/悬停联动：指向某个部门时，它的刻度段加粗提亮、其余压暗。
              // 没有这个联动，刻度环只是装饰；有了它，刻度环才是"部门索引"。
              const hlId = hoverRef.current ?? selectedRef.current;
              const hlIdx = hlId ? depts.findIndex(d => d.id === hlId) : -1;
              ctx.save();
              ctx.lineCap = 'butt';
              let a0 = -Math.PI / 2;
              for (let i = 0; i < depts.length; i += 1) {
                const span = spans[i];
                const isHl = i === hlIdx;
                const dimmed = hlIdx >= 0 && !isHl;
                const hue = 190 + (depts.length > 1 ? (i / (depts.length - 1)) * 85 : 0);
                ctx.globalAlpha = 0.55;
                ctx.strokeStyle = tk.bg;
                ctx.lineWidth = tickW + 2.4;
                ctx.beginPath();
                ctx.arc(p.x, p.y, rOuter, a0, a0 + span);
                ctx.stroke();
                // 下限 0.5：v2 初版用 0.55 但低权重段在中深色底上几乎是黑块，
                // 看起来像"缺口"而不是"小部门"；提高下限后最小的段也能读出来。
                const baseAlpha = 0.62 + 0.33 * (weights[i] / maxW);
                ctx.globalAlpha = isHl ? 1 : baseAlpha * (dimmed ? 0.42 : 1);
                ctx.strokeStyle = `hsl(${hue.toFixed(0)} 88% ${isHl ? 72 : 64}%)`;
                ctx.lineWidth = isHl ? tickW * 1.4 : tickW;
                ctx.beginPath();
                ctx.arc(p.x, p.y, isHl ? rOuter + 1.6 : rOuter, a0, a0 + span);
                ctx.stroke();
                a0 += span + gap;
              }
              ctx.restore();
              if (canvasRef.current) {
                canvasRef.current.dataset.coreTicks = String(depts.length);
                canvasRef.current.dataset.coreTickHl = String(hlIdx);
              }
            }
          }
          // A 案变体（?core=big）：核心已放大到 1.6×，环内放得下两行规模数字。
          // 默认不画 —— 这是给设计师并排比较用的变体，不是新默认。
          if (CORE_BIG && radiusPx >= 26) {
            // 字号/基线按半径算，并且刻意留出「AN 徽记下方 ~1/3 半径」的净空：
            // 上一稿用 radius*0.30 且上限 14px，实测第二行被 AN 徽记压住、字形残缺。
            const fs1 = Math.max(9, Math.min(10.5, radiusPx * 0.19));
            // 0.34r 起、行距 1.20fs：上一稿 0.44r 时第二行被核心底部描边切掉半个字高
            // （放大 4 倍看图才看得出来，1440 截图上看不出）。
            const yBase = p.y + radiusPx * 0.34;
            ctx.save();
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            // `.595`：编制还没到时不要画「0 Agent · 0 部门 · 0 成员」——
            // 那三个 0 是把「未知」当成了「0」（与顶部「正在读取编制…」也自相矛盾）。
            const pending = loadingRef.current;
            if (pending) {
              ctx.font = `400 ${Math.max(9, fs1 * 0.9)}px system-ui, -apple-system, "Noto Sans SC", sans-serif`;
              ctx.fillStyle = tk.dim;
              ctx.globalAlpha = dark ? 0.85 : 0.78;
              ctx.fillText('读取中…', p.x, yBase);
            } else {
              ctx.font = `600 ${fs1}px system-ui, -apple-system, "Noto Sans SC", sans-serif`;
              ctx.fillStyle = tk.fg;
              ctx.globalAlpha = dark ? 0.96 : 0.9;
              ctx.fillText(`${layout.stats.agents} Agent`, p.x, yBase);
              ctx.font = `400 ${Math.max(9, fs1 * 0.8)}px system-ui, -apple-system, "Noto Sans SC", sans-serif`;
              ctx.fillStyle = tk.dim;
              ctx.globalAlpha = dark ? 0.8 : 0.72;
              ctx.fillText(`${layout.stats.groups} 部门 · ${layout.stats.people} 成员`, p.x, yBase + fs1 * 1.20);
            }
            ctx.restore();
            if (canvasRef.current) canvasRef.current.dataset.coreBig = '1';
          }
        } else if (node.kind === 'group') {
          ctx.beginPath();
          ctx.ellipse(p.x, p.y, rx, ry, 0, 0, Math.PI * 2);
          // 部门盘是这张图的主角：深色 0.24 → 0.30，避免密集场景被成员点淹没；
          // 浅色只从 0.12 提到 0.15——浅底再厚会整块发灰，文字对比度会掉。
          ctx.fillStyle = hexToRgba(color, dark ? 0.30 : 0.15);
          ctx.fill();
          // 线宽档位（?weights=1）：一级更粗更亮、二级更细，层级不靠新增颜色
          const isPrimary = (node.depth ?? 1) <= 1;
          ctx.strokeStyle = HIER_WEIGHTS && isPrimary ? lightenHex(color, 0.12) : color;
          ctx.lineWidth = HIER_WEIGHTS
            ? (isPrimary ? DEPT_STROKE.primary : DEPT_STROKE.secondary)
            : DEPT_STROKE.base;
          ctx.stroke();
        } else if (face) {
          if (dark) {
            const halo = haloFor(color);
            const hr = radiusPx * 3.4;
            ctx.drawImage(halo, p.x - hr / 2, p.y - hr / 2, hr, hr);
          }
          ctx.save();
          ctx.beginPath();
          ctx.arc(p.x, p.y, radiusPx, 0, Math.PI * 2);
          ctx.clip();
          ctx.drawImage(face, p.x - radiusPx, p.y - radiusPx, radiusPx * 2, radiusPx * 2);
          ctx.restore();
          ctx.beginPath();
          ctx.arc(p.x, p.y, radiusPx, 0, Math.PI * 2);
          ctx.strokeStyle = color;
          ctx.lineWidth = ring;
          ctx.stroke();
        } else if ((huge && node.kind === 'agent') || interacting) {
          // 300 个 Agent 时每个都画「白芯 + 描边」纯属浪费：一个色点足够，
          // 状态色仍然可读，鼠标悬停/命中半径不变。
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(1.6, radiusPx * 0.82), 0, Math.PI * 2);
          ctx.fill();
        } else if (dark) {
          // 深底（神明 cover14 的节点画法）：彩色外晕 → 白芯 → 彩色描边。
          // 只画实心色块时深底上是一团糊光；白芯给每个节点一个硬边。
          const wantHalo = !heavy || activeSet?.has(node.id);
          if (wantHalo) {
            const halo = haloFor(color);
            const hr = radiusPx * 3.4;
            ctx.drawImage(halo, p.x - hr / 2, p.y - hr / 2, hr, hr);
          }
          ctx.fillStyle = tk.fg;
          ctx.beginPath();
          ctx.arc(p.x, p.y, radiusPx, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = color;
          ctx.lineWidth = ring;
          ctx.stroke();
        } else {
          // 浅底（神明 phalanx18 的参数）：7px 彩色 .18 外圈 + 白芯 + 3.5px 描边。
          // 浅底不要辉光，靠描边定轮廓。
          ctx.fillStyle = hexToRgba(color, 0.14);
          ctx.beginPath();
          ctx.arc(p.x, p.y, radiusPx + 7, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = tk.surface;
          ctx.beginPath();
          ctx.arc(p.x, p.y, radiusPx, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = color;
          ctx.lineWidth = Math.max(1.6, Math.min(3.5, radiusPx * 0.5));
          ctx.stroke();
        }

        // 圆心短名：绘制与「外层标签去重」两处共用一份，预算按圆的像素宽度算
        // （旧写法硬编码 3/2 字，1366 下把「未分组」切成「未分」）。
        // `.654`：圆点内短名的可读门槛从 9px 提到 16px。9px 圆点里画 11–13px 的字，
        // 既是"读不出来的白饼"，又会与相邻圆点的内字互相压住（label-overlap 判据 18 对）。
        let circleShort = node.kind === 'group' && radiusPx >= 16
          ? legionCircleName(node.label, legionCircleBudget(rx, Math.min(13, Math.max(11, ry * 1.25))))
          : '';
        const drawGroupNameInside = !dim && alpha >= 0.5 && circleShort.length > 0;

        // 圆心内容：部门写短名、没有头像的成员写首字母 —— 否则大圆点就是一片空白，
        // 远看全是「白饼」（admin 截图里最扎眼的就是这个）。
        if (!dim) {
          const textColor = dark ? tk.bg : tk.fg;
          // alpha < 0.5 的实体是「故意淡出」的（深一层部门/空部门）：这时画字
          // 只会留下读不清的残影。要么清楚，要么不画。
          if (drawGroupNameInside) {
            const short = circleShort;
            if (short) {
              nodeTextAlphaMin = Math.min(nodeTextAlphaMin, alpha);
              const fs = Math.min(13, Math.max(11, ry * 1.25));
              ctx.font = `600 ${fs}px system-ui, -apple-system, "Noto Sans SC", sans-serif`;
              // A mixed-script full name may fit even when a character-count budget truncates it.
              if ((node.depth ?? 1) <= 1 && short !== node.label && !/[*+]/.test(node.label)) {
                const fitsAt = (px: number) => ctx.measureText(node.label).width + 8 <= 2 * rx * Math.sqrt(Math.max(0, 1 - ((px + 2) / (2 * ry)) ** 2));
                if (fitsAt(fs)) circleShort = node.label;
                else if (fs > 12) {
                  ctx.font = '600 12px system-ui, -apple-system, "Noto Sans SC", sans-serif';
                  if (fitsAt(12)) circleShort = node.label;
                  else ctx.font = `600 ${fs}px system-ui, -apple-system, "Noto Sans SC", sans-serif`;
                }
              }
              ctx.fillStyle = tk.fg;
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(circleShort, p.x, p.y + 0.5);
            }
          } else if (alpha >= 0.5 && node.kind === 'person' && !face && radiusPx >= 8) {
            nodeTextAlphaMin = Math.min(nodeTextAlphaMin, alpha);
            const initial = (node.label || '?').trim().slice(0, 1).toUpperCase();
            ctx.font = `600 ${Math.min(radiusPx * 0.9, 12)}px system-ui, -apple-system, "Noto Sans SC", sans-serif`;
            ctx.fillStyle = textColor;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(initial, p.x, p.y + 0.5);
          }
        }

        // 悬停：鼠标下的节点描一圈细线，来得及看清「我点的是哪一个」。
        if (hoverRef.current === node.id && selectedRef.current !== node.id) {
          ctx.globalAlpha = 0.55;
          ctx.strokeStyle = tk.accent;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.ellipse(p.x, p.y, rx + 5, ry + 5, 0, 0, Math.PI * 2);
          ctx.stroke();
        }

        // 选中部门时：它名下的成员与 Agent 各描一圈淡环。
        // 部门本身已经有扫描环，这里只标「这个部门有谁」，别的部门不描。
        if (selectedIsGroup && selectedRef.current !== node.id && activeSet?.has(node.id)
            && node.kind !== 'group' && node.kind !== 'core') {
          ctx.globalAlpha = 0.45;
          ctx.strokeStyle = tk.accent;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.ellipse(p.x, p.y, rx + 3.5, ry + 3.5, 0, 0, Math.PI * 2);
          ctx.stroke();
        }

        // 选中/高亮节点加一圈描边，别只靠亮度差（截图上容易看不出来）。
        if (selectedRef.current === node.id) {
          ctx.globalAlpha = 0.9;
          ctx.strokeStyle = tk.fg;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.ellipse(p.x, p.y, rx + 4, ry + 4, 0, 0, Math.PI * 2);
          ctx.stroke();
          // 缓慢转动的虚线扫描环：一眼认出「现在聚焦的是这个」。
          // 相位按 yaw 归一化到整数个图案周期，录屏绕一圈首尾仍对齐。
          const scan = Math.max(rx, ry) + 10;
          const pattern = 4 + 7;
          const turns = 4;
          ctx.globalAlpha = 0.6;
          ctx.strokeStyle = tk.accent;
          ctx.lineWidth = 1.5;
          ctx.setLineDash([4, 7]);
          ctx.lineDashOffset = -((view.yaw / (Math.PI * 2)) % 1) * pattern * turns;
          ctx.beginPath();
          ctx.arc(p.x, p.y, scan, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }

        // 标签：Agent 太多，只有近处或高亮时才画，避免糊成一片。
        // 部门的短名已经写在圆点里；名字短到圆心能写全时，外面再画一个一样的
        // 名字只是重复（密集网络里尤其明显），只有悬停/选中才补。
        // `.654`：`shortInside` 表示"短名能写在圆点里"。361 节点规模下圆点投影常只有几像素，
        // 字写进去读不出来，而它又抑制了外侧标签 —— 于是 20 个部门只剩约 5 个名字可读。
        // 只有在圆点真的够大（投影半径 ≥16px）时，才允许用"写在圆点里"代替外侧标签。
        const depthOfNode = node.depth ?? 1;
        const readableInside = depthOfNode <= 1 ? Math.max(rx, ry) >= 16 : true;
        const shortInside = drawGroupNameInside && readableInside && (circleShort === node.label || circleShort === node.label.replace(/[*+\s]/g, ''));
        // 一级部门是「结构骨架」：即使占位面积小也要尝试画名字（放在最低优先级之后排，
        // 由 placeLegionLabel 决定能不能放下），否则 14 个部门里只有 6 个看得到名字。
        const groupWanted = node.kind === 'group'
          && ((node.span ?? 0) >= 1.0 || selectedRef.current === node.id || hoverRef.current === node.id
            || p.scale > cam.focal * 0.55 || (LABELS_MODE === 'all' && (node.depth ?? 1) <= 1));
        const showLabel =
          node.kind === 'core' ||
          (groupWanted && !shortInside) ||
          (groupWanted && (selectedRef.current === node.id || hoverRef.current === node.id)) ||
          (!heavy && node.kind === 'person' && layout.stats.people <= LEGION_LABEL_PEOPLE
            && (p.scale > cam.focal * 0.16 || activeSet?.has(node.id))) ||
          (heavy && !huge && activeSet?.has(node.id)) ||
          // Agent 名字在密集网络里是噪声：42 个运行时，标签会把环压满（实拍）。
          // 少于 12 个 Agent 时仍按近处自动显示，其余靠悬停/选中。
          (node.kind === 'agent' && (selectedRef.current === node.id || hoverRef.current === node.id
            || (layout.stats.agents <= LEGION_LABEL_AGENTS && p.scale > cam.focal * 0.2))) ||
          hoverRef.current === node.id;
        // 状态筛选开着时，不匹配的 Agent 不要标签（否则压暗了还在喊自己）。
        const filteredOut = statusOnly !== null && node.kind === 'agent'
          && (statusByAlias.get(node.label ?? '') ?? 'offline') !== statusOnly;
        if (showLabel && !interacting && !filteredOut) {
          if (node.kind === 'group' && (node.depth ?? 1) <= 1) wantDepth1 += 1;
          labelQueue.push({
            node,
            text: node.kind !== 'group' && node.label.length > 12 ? `${node.label.slice(0, 11)}…` : node.label,
            anchor,
            // 标签的深度淡出比节点保守，并且有下限 0.8：11px 文字掉到 0.45 时
            // 对底色的有效对比度会跌破 4.5:1（实测深底 3.67、浅底 3.14）。
            // 被主动淡出的节点（dim）保持 0.35，那是「这不属于当前筛选」的语义。
            alpha: dim ? 0.35 : Math.max(0.8, 1 - depthT * 0.35),
            dim: !!dim,
            // 一级部门优先占位：两层部门树时，二级组的标签会把一级部门挤开、看起来更乱。
            priority: node.kind === 'core' ? 0 : (hoverRef.current === node.id || selectedRef.current === node.id) ? 1 : node.kind === 'group' ? ((node.depth ?? 1) <= 1 ? 2 : 2.5) : 3,
          });
        }
        ctx.globalAlpha = 1;
      }

      // 保留现有可见性/优先级；文字避开实体、已有标签和控件。
      // 部门全文换行，没有可读位置时留白，详情里仍可读完整名称。
      {
        labelRectsRef.current = [];
        leaderCountRef.current = 0;
        movePendingRef.current = 0;
        degenerateRef.current = 0;
        leaderRectsRef.current = [];
        labelQueue.sort((a, b) => a.priority - b.priority);
        const placed: LabelRect[] = [...labelUiRectsRef.current];
        const leaders: Array<{ anchor: LabelEllipse; rect: LabelRect; alpha: number }> = [];
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        // 最多画 N 个标签：搜索命中会一次性点亮几百个节点，逐个 measureText +
        // roundRect 会把帧率拖回 30fps。少画几个名字不影响「找到它」。
        const labelBudget = huge ? 16 : heavy ? 40 : Number.POSITIVE_INFINITY;
        const attemptBudget = labelBudget * 2;
        let drawnLabels = 0;
        let attemptedLabels = 0;
        for (const item of labelQueue) {
          if (drawnLabels >= labelBudget || attemptedLabels >= attemptBudget) break;
          attemptedLabels++;
          const big = item.node.kind === 'core';
          ctx.font = `${big ? 600 : 400} ${big ? 14 : 12}px system-ui, -apple-system, "Noto Sans SC", sans-serif`;
          // Circular nodes have tighter gaps than the wide department discs.
          // At 12px this caps each line at about 15 CJK characters.
          const maxTextWidth = Math.min(180, Math.max(120, (size.width - 32) / 2));
          const metricKey = `${ctx.font}:${maxTextWidth}:${item.text}`;
          let metric = labelMetrics.get(metricKey);
          if (!metric) {
            const lines = item.node.kind === 'group' ? wrapLegionLabel(item.text, maxTextWidth, text => ctx.measureText(text).width) : [item.text];
            const lineHeight = big ? 16 : 14;
            metric = { lines, width: Math.max(0, ...lines.map(text => ctx.measureText(text).width)) + 8, height: lines.length * lineHeight + 6, lineHeight };
            labelMetrics.set(metricKey, metric);
          }
          const spot = placeLegionLabel({ anchor: item.anchor, width: metric.width, height: metric.height,
            bounds: { x1: LABEL_PAD, y1: LABEL_PAD, x2: size.width - LABEL_PAD, y2: size.height - LABEL_PAD }, occupied: placed, bodies: labelBodies });
          if (!spot) continue;
          placed.push(spot);
          if (debugProjRef.current) {
            labelRectsRef.current.push({
              text: item.text,
              kind: item.node.kind,
              depth: item.node.depth ?? null,
              x: Math.round(spot.x1), y: Math.round(spot.y1),
              w: Math.round(spot.x2 - spot.x1), h: Math.round(spot.y2 - spot.y1),
              // 归属判据需要「这个标签标的是哪个椭圆」：导出它自己的锚点（中心 + 半径）。
              // 记的是 id 而不是文字，避免同名部门被误配（评审 2026-11-11 的归属歧义判据）。
              ownerId: item.node.id,
              ownX: Math.round(item.anchor.x ?? 0),
              ownY: Math.round(item.anchor.y ?? 0),
            });
          }
          drawnLabels++;
          if (item.node.kind === 'group') leaders.push({ anchor: item.anchor, rect: spot, alpha: item.alpha });
          // 条件引线（.466）：只有当「标签离别的椭圆比离自己的更近」时才画一条 8px 短线。
          // 视觉元素的数量由证据决定（评审 2026-11-11 选定方案 C）：
          // 触发条件 d_own × 1.2 > d_other —— 与 label-ownership.mjs 的判据同一套几何。
          if (item.node.kind === 'group' && item.anchor) {
            const ownA = item.anchor;
            const cxL = spot.x1 + (spot.x2 - spot.x1) / 2;
            const cyL = spot.y1 + (spot.y2 - spot.y1) / 2;
            const eDist = (px: number, py: number, ex: number, ey: number, rx: number, ry: number) => {
              const dx = (px - ex) / Math.max(1, rx);
              const dy = (py - ey) / Math.max(1, ry);
              return Math.abs(Math.hypot(dx, dy) - 1) * Math.min(rx, ry);
            };
            // 统一口径（评审 2026-11-11）：dOwnB / dOtherB / 触发都用「到椭圆边界的最短距离」。
            // 之前 dOwn 与 len 混用了不同定义，导致 21.3 vs 13px 这种对不上的数。
            // 单一几何定义：沿「标签中心 → 目标椭圆中心」方向，量到该椭圆边界的距离，
            // 再减去标签自身在该方向上的半宽（tEdge），得到「标签边缘到该椭圆边界」的距离。
            // dOwnB / dOtherB / len 都由这一个定义导出 ⇒ 三个数天然互洽，
            // 不会出现 2026-11-11 那种「21.3 vs 13px 凑不出同一个常数」。
            const tAlong = (ex: number, ey: number, rx: number, ry: number) => {
              const dx2 = ex - cxL;
              const dy2 = ey - cyL;
              const l2 = Math.max(1, Math.hypot(dx2, dy2));
              const ux2 = dx2 / l2;
              const uy2 = dy2 / l2;
              const tb = 1 / Math.max(0.001, Math.hypot(ux2 / Math.max(1, rx), uy2 / Math.max(1, ry)));
              return { t: tb, ux: ux2, uy: uy2 };
            };
            const halfW0 = (spot.x2 - spot.x1) / 2 + 1;
            const halfH0 = (spot.y2 - spot.y1) / 2 + 1;
            const ownT0 = tAlong(ownA.x, ownA.y, ownA.rx, ownA.ry);
            const tEdge0 = Math.min(halfW0 / Math.max(0.001, Math.abs(ownT0.ux)), halfH0 / Math.max(0.001, Math.abs(ownT0.uy)));
            const tEdge = tEdge0;
            const ownT = ownT0;
            const dOwnB = Math.max(0, ownT.t - tEdge);
            let dOtherB = Number.POSITIVE_INFINITY;
            for (const gn of nodes) {
              if (gn.item.kind !== 'group' || gn.item.id === item.node.id) continue;
              const gA = departmentDisc(nodeBody(gn, layout.stats.people, layout.stats.agents).radius);
              const o = tAlong(gn.projected.x, gn.projected.y, gA.rx, gA.ry);
              const d = Math.max(0, o.t - tEdge);
              if (d < dOtherB) dOtherB = d;
            }
            const dOther = dOtherB;
            if (Number.isFinite(dOther) && dOwnB * 1.2 > dOther) {
              // 线长自适应：一直连到【自身椭圆边界】（距边界留 2px），
              // 因为歧义现场标签与椭圆相距 30–40px，8px 的短线只能停在半空（评审 2026-11-11）。
              const ux = ownT.ux;
              const uy = ownT.uy;
              // 起点：标签矩形在 (ux,uy) 方向上的边界点
              const halfW = (spot.x2 - spot.x1) / 2 + 1;
              const halfH = (spot.y2 - spot.y1) / 2 + 1;
              const tEdge = Math.min(halfW / Math.max(0.001, Math.abs(ux)), halfH / Math.max(0.001, Math.abs(uy)));
              const sx = cxL + ux * tEdge;
              const sy = cyL + uy * tEdge;
              // 终点：沿同一方向到自身椭圆边界的距离（椭圆参数解），再回退 2px
              const tBoundary = ownT.t;
              const inner = Math.max(tEdge + 2, tBoundary - 2);
              const ex = cxL + ux * inner;
              const ey = cyL + uy * inner;
              // 「线是否穿过别的椭圆」：歧义意味着标签离别人的盘更近，
              // 那么连线很可能从那个盘里穿出来——视觉上反而把两者连在一起（评审 2026-11-11）。
              // 穿过 ⇒ 这条线的处方错了，应改为「挪标签」，不能画。
              const segLen = Math.hypot(ex - sx, ey - sy);
              let crossesOther = false;
              const steps = Math.max(2, Math.ceil(segLen / 2));
              for (let k = 1; k < steps; k += 1) {
                const px = sx + ((ex - sx) * k) / steps;
                const py = sy + ((ey - sy) * k) / steps;
                for (const gn of nodes) {
                  if (gn.item.kind !== 'group' || gn.item.id === item.node.id) continue;
                  const gA = departmentDisc(nodeBody(gn, layout.stats.people, layout.stats.agents).radius);
                  const nx = (px - gn.projected.x) / Math.max(1, gA.rx);
                  const ny = (py - gn.projected.y) / Math.max(1, gA.ry);
                  if (nx * nx + ny * ny < 1) { crossesOther = true; break; }
                }
                if (crossesOther) break;
              }
              if (crossesOther) {
                // 处方是「挪标签」，但本版**没有实现挪**（评审 2026-11-11：处方写出来 ≠ 被执行）。
                // 因此如实记为 pending，并单独计数，绝不写成 handled。
                movePendingRef.current += 1;
                degenerateRef.current += 1;
              } else if (segLen < 6) {
                // 线太短（390 实测有一条 len=2）看起来等于没画，记为 degenerate，不画也不假装处理
                degenerateRef.current += 1;
              } else {
                ctx.globalAlpha = 0.55 * item.alpha;
                ctx.strokeStyle = tk.info;
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.moveTo(sx, sy);
                ctx.lineTo(ex, ey);
                ctx.stroke();
                leaderCountRef.current += 1;
              }
              if (debugProjRef.current) {
                leaderRectsRef.current.push({
                  text: item.text,
                  fromX: Math.round(sx), fromY: Math.round(sy),
                  toX: Math.round(ex), toY: Math.round(ey),
                  ownX: Math.round(ownA.x), ownY: Math.round(ownA.y),
                  ownRx: Math.round(ownA.rx), ownRy: Math.round(ownA.ry),
                  dOwnB: Number(dOwnB.toFixed(1)), dOtherB: Number(dOther.toFixed(1)),
                  labelEdgeFromCenter: Math.round(tEdge),
                  len: Math.round(Math.hypot(ex - sx, ey - sy)),
                  crossesOther,
                  prescription: crossesOther ? 'move-label-pending' : (segLen < 6 ? 'degenerate' : 'leader-line'),
                });
              }
            }
          }
          if (heavy || item.node.kind === 'group') {
            ctx.globalAlpha = 0.42 * item.alpha;
            ctx.fillStyle = tk.bg;
            ctx.beginPath();
            ctx.roundRect(spot.x1, spot.y1, metric.width, metric.height, 4);
            ctx.fill();
          }
          ctx.globalAlpha = item.alpha;
          nodeTextAlphaMin = Math.min(nodeTextAlphaMin, item.alpha);
          ctx.fillStyle = tk.fg;
          for (const [index, line] of metric.lines.entries()) {
            ctx.fillText(line, (spot.x1 + spot.x2) / 2, spot.y1 + 3 + metric.lineHeight * (index + 0.5));
          }
        }
        // `.536`：把本帧的标签计数落到 ref —— 此前 `labelStatsRef` 只有声明没有写入，
        // `dataset.labelStats` 永远输出 {0,0,0,0}（一个"看起来在测、其实没测"的假指标）。
        // 现在记录本帧真实值：attempted/placed/dropped + 队列里的一级部门数。
        labelStatsRef.current = {
          attempted: attemptedLabels,
          placed: drawnLabels,
          dropped: Math.max(0, attemptedLabels - drawnLabels),
          wantedDepth1: labelQueue.filter(i => (i.node.depth ?? 1) <= 1).length,
        };

        // Check the route only after every label has its final position.
        for (const item of leaders) {
          const leader = legionLabelLeader(item.anchor, item.rect, placed, labelBodies);
          if (!leader) continue;
          ctx.globalAlpha = 0.45 * item.alpha;
          ctx.strokeStyle = tk.dim;
          ctx.lineWidth = 0.75;
          ctx.beginPath();
          ctx.moveTo(leader.from.x, leader.from.y);
          ctx.lineTo(leader.to.x, leader.to.y);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
        // 整帧画完再记：此时 nodeTextAlphaMin 已经覆盖本帧所有节点文字。
        if (canvasRef.current) canvasRef.current.dataset.nodeTextAlpha = nodeTextAlphaMin.toFixed(2);
        // 入场揭示进度：既是「结束后停掉」的开关，也是验收断言的数据源
        //（画布亮度肉眼看不准，进度是确定的）。
        if (revealT0.current !== null) {
          const groups = nodes.filter(n => n.item.kind === 'group').length;
          const total = groups * 120 + 260 + 200;
          const elapsed = now - revealT0.current;
          if (elapsed > total) {
            revealT0.current = null;
            if (canvasRef.current?.dataset.deptReveal) delete canvasRef.current.dataset.deptReveal;
          } else if (canvasRef.current) {
            const order = revealOrderRef.current.order;
            const vals = nodes.filter(n => n.item.kind === 'group')
              .slice(0, 12)
              .map(n => {
                const idx = order.get(n.item.id) ?? 0;
                const v = Math.min(1, Math.max(0, (elapsed - idx * 120) / 260));
                return `${n.item.id}:${v.toFixed(2)}`;
              });
            canvasRef.current.dataset.deptReveal = vals.join(',');
          }
        }

        // 悬停提示：不点也能知道「这是谁、什么状态」。
        // 选中时不画（右侧详情卡已经有完整信息）。
        const hv = hoverRef.current;
        const hp = hoverPos.current;
        // 没有悬停时清掉钩子，避免探针读到上一次的残留文本。
        if ((!hv || !hp) && canvasRef.current?.dataset.hoverCard) delete canvasRef.current.dataset.hoverCard;
        if (hv && hp && !selectedRef.current && !interacting) {
          const hitNode = nodes.find(n => n.item.id === hv);
          if (hitNode) {
            const nd = hitNode.item;
            // 两行：第一行「是什么」，第二行「有多少」。
            // 部门节点此前只显示名字，看不出这个部门到底有没有人 —— 军团图最该回答的
            // 恰恰是「这个部门多少人、多少 Agent」。
            const line1 = nd.kind === 'group' && nd.leader ? `${nd.label} · ${nd.leader}` : nd.label;
            const line2 = nd.kind === 'group'
              ? `${nd.memberCount} 人 · ${nd.agentCount} Agent`
              : nd.kind === 'person'
                ? `${nd.agentCount} 个 Agent`
                : nd.kind === 'agent'
                  ? `${statusByAlias.get(nd.label) ?? '未上报'}`
                  : '';
            const lines = line2 ? [line1, line2] : [line1];
            ctx.font = '400 11px system-ui, -apple-system, "Noto Sans SC", sans-serif';
            const padX = 9;
            const lineH = 16;
            const boxH = lines.length === 2 ? 40 : 22;
            const boxW = Math.max(...lines.map(l => ctx.measureText(l).width)) + padX * 2;
            const x = Math.max(6, Math.min(size.width - boxW - 6, hp.x + 14));
            const y = Math.max(6, hp.y - boxH - 12);
            ctx.globalAlpha = 0.97;
            ctx.fillStyle = tk.surface;
            ctx.beginPath();
            ctx.roundRect(x, y, boxW, boxH, 6);
            ctx.fill();
            ctx.strokeStyle = tk.border;
            ctx.lineWidth = 1;
            ctx.stroke();
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            lines.forEach((line, i) => {
              const cy = lines.length === 2 ? y + 13 + i * lineH : y + boxH / 2;
              // 第二行降一级：名字是主信息，数量是补充。
              ctx.fillStyle = i === 0 ? tk.fg : tk.dim;
              ctx.globalAlpha = i === 0 ? 0.94 : 0.8;
              ctx.fillText(line, x + padX, cy);
            });
            ctx.globalAlpha = 1;
            // 可断言钩子：画布上的文字 DOM 探针读不到，这里按帧暴露一份，
            // 让「悬停卡片到底显示了什么」有据可查（沿用 dataset.nodeTextAlpha 的做法）。
            if (canvasRef.current) canvasRef.current.dataset.hoverCard = lines.join(' | ');
          }
        }
      }

      // 环上彗星：头亮、尾巴 6 段渐隐，双向各一颗（神明参数：比虚线更有「通信」感）。
      for (const ring of ringRadii) {
        const y = RING_HEIGHT[ring.ring] ?? 0;
        for (let k = 0; k < 2; k++) {
          const dir = k === 0 ? 1 : -1;
          const head = flowTime * 0.28 * dir + ring.ring * 1.7 + k * Math.PI;
          for (let seg = 6; seg >= 0; seg--) {
            const a = head - dir * seg * 0.05;
            const pt = projectPoint({ x: Math.sin(a) * ring.radius, y, z: Math.cos(a) * ring.radius }, cam, size);
            if (!pt) continue;
            const t = 1 - seg / 7;
            ctx.globalAlpha = (dark ? 0.45 : 0.28) * t * t;
            ctx.fillStyle = seg === 0 ? tk.fg : tk.accent;
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, 2.1 * t + 0.5, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
      ctx.globalAlpha = 1;

      if (capture) {
        // 等比放进导出画幅（默认 1280×720）：竖屏/宽屏都留主题底色，不把圆环拉成椭圆。
        const rect = containRect(size.width, size.height, capture.width, capture.height);
        capture.octx.fillStyle = tk.bg;
        capture.octx.fillRect(0, 0, capture.width, capture.height);
        capture.octx.drawImage(canvas, rect.x, rect.y, rect.width, rect.height);
        // `.509`：录屏产物里补一行规模说明。导出 PNG 已经带标题/计数/图例，
        // 但录屏只把主画布等比放进画幅，页眉是 DOM、不进画面 ⇒ 视频离开页面就读不出规模。
        // 只画在导出画幅上，**不影响正常浏览**（主画布不画）。
        {
          const fs = Math.max(14, Math.round(capture.height * 0.026));
          capture.octx.save();
          capture.octx.font = `500 ${fs}px system-ui, -apple-system, "Noto Sans SC", sans-serif`;
          capture.octx.fillStyle = tk.fg;
          capture.octx.globalAlpha = 0.88;
          capture.octx.textBaseline = 'alphabetic';
          capture.octx.fillText(
            `${layout.stats.agents} Agent · ${layout.stats.groups} 部门 · ${layout.stats.people} 成员`,
            Math.round(capture.width * 0.03),
            capture.height - Math.round(capture.height * 0.05),
          );
          capture.octx.restore();
          if (canvasRef.current) canvasRef.current.dataset.captureStamp = '1';
        }
        if (!capture.finished && loopProgress(now - capture.startedAt, capture.durationMs) >= 1) {
          capture.finished = true;
          try { if (capture.recorder.state !== 'inactive') capture.recorder.stop(); } catch { /* stopped already */ }
        }
      }

      raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    // 页面不可见时暂停渲染。实测该页在后台标签里仍占满一个核（4 秒内 3.81s），
    // 放进客户端后「军团页开着切到别处」会持续耗电发热。恢复时重置 lastFrame，
    // 避免把隐藏时长算进第一帧的 dt（dt 本身也有 0.05s 上限兜底）。
    const onVisibility = () => {
      if (stopped) return;
      if (document.visibilityState === 'hidden') {
        cancelAnimationFrame(raf);
        raf = 0;
      } else if (!raf) {
        lastFrame = performance.now();
        raf = requestAnimationFrame(draw);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', onVisibility);
      cancelAnimationFrame(raf);
    };
  }, [layout, ringRadii, size, statusByAlias, activeSet]);

  /* ── 交互 ───────────────────────────────────────────────────────── */

  /** 选中节点最近的祖先部门（Agent/成员 → 其所属部门）。 */
  const ancestorDept = useMemo(
    () => (selectedNode ? nearestDept(selectedNode.id, layout.nodes) : null),
    [layout.nodes, selectedNode],
  );

  /** Agent 在当前场景对话；列表、回车、画布双击走同一入口。 */
  const openNode = useCallback((node: LegionNode) => {
    if (node.kind === 'agent') {
      setCleanView(false);
      setHelpOpen(false);
      setToolsOpen(false);
      setChatAlias(node.label);
      yawTarget.current = null;
    yawAnimRef.current = null;
      lastInteract.current = performance.now();
    }
    else if (node.kind === 'person' || node.kind === 'group') router.push('/org');
  }, [router]);

  /** 从列表里选一个节点：和点击画布等价，另外把镜头转过去。 */
  const pickNode = useCallback((node: LegionNode) => {
    setSelected(node.id);
    // 手机上列表与详情卡会互相压：选完就收起列表，按钮状态也跟着一致。
    if (typeof window !== 'undefined' && window.innerWidth < 640) setListOpen(false);
    setFocus(null);
    if (node.kind !== 'core') {
      let delta = node.angle - viewRef.current.yaw;
      while (delta > Math.PI) delta -= Math.PI * 2;
      while (delta < -Math.PI) delta += Math.PI * 2;
      yawTarget.current = viewRef.current.yaw + delta;
    }
    // 从列表选部门时也闪一圈：和点画布是同一件事（相机已经转过去了，
    // 但列表选项离画布很远，没有落点提示就不知道飞到了哪）。
    if (node.kind === 'group') {
      const onScene = screenRef.current.find(n => n.item.id === node.id);
      if (onScene) {
        setFlyFlash({ x: onScene.projected.x, y: onScene.projected.y, r: Math.max(26, (onScene.projected.scale || 1) * 34), label: node.label });
        if (flyTimer.current) window.clearTimeout(flyTimer.current);
        flyTimer.current = window.setTimeout(() => setFlyFlash(null), 1300);
      }
    }
    lastInteract.current = performance.now();
  }, []);

  // 手动步进部门：巡礼在「减少动态效果」下按设计静止，但讲解需要能一个部门一个部门地过。
  // 步进不改巡礼开关，只移动聚焦；减动效时干脆不做镜头滑动（否则等于变相动画）。
  // 聚焦部门 → 请求一次重新取景（倍率按层级保底）；解除聚焦 → 回到自然取景。
  useEffect(() => {
    const node = focus ? layout.nodes.find(n => n.id === focus) : null;
    focusZoomRef.current = node && node.kind === 'group' ? FOCUS_ZOOM_BY_DEPTH(node.depth ?? 1) : 0;
    fitPending.current = true;
  }, [focus, layout.nodes]);

  const stepDept = useCallback((dir: 1 | -1) => {
    const depts = tourOrder(layout.nodes);
    if (!depts.length) return;
    const current = depts.findIndex(d => d.id === focus);
    const nextIndex = current < 0 ? 0 : (current + dir + depts.length) % depts.length;
    const target = depts[nextIndex];
    // Manual stepping is an interaction: give the new department the same
    // reading pause as a drag before idle rotation resumes.
    lastInteract.current = performance.now();
    setFocus(target.id);
    tourIndex.current = nextIndex;
    tourAt.current = 0;
    if (reducedMotion) {
      viewRef.current.yaw = target.angle;
      yawTarget.current = null;
    } else {
      yawTarget.current = target.angle;
    }
    if (tourRef.current) setTourProgress({ index: nextIndex + 1, total: depts.length, frac: 0 });
  }, [layout.nodes, focus, reducedMotion]);

  const copyViewLink = useCallback(async () => {
    const view = viewRef.current;
    const params = new URLSearchParams({
      view: `${view.yaw.toFixed(3)},${view.pitch.toFixed(3)},${view.zoom.toFixed(3)}`,
    });
    const url = `${window.location.origin}${window.location.pathname}?${params.toString()}`;
    try {
      await navigator.clipboard.writeText(url);
      setShareInfo('已复制视角链接');
    } catch {
      setShareInfo('复制失败，请手动复制地址栏');
    }
    window.setTimeout(() => setShareInfo(''), 2500);
  }, []);

  // 视角记忆：拖拽/缩放后把当前相机存到本机，下次打开同一网络接着看。
  // 分享链接（?view=）优先级更高，不会被记忆覆盖。
  const persistTimer = useRef<number | null>(null);
  const persistView = useCallback(() => {
    if (typeof window === 'undefined' || !networkId) return;
    if (persistTimer.current !== null) window.clearTimeout(persistTimer.current);
    persistTimer.current = window.setTimeout(() => {
      const v = viewRef.current;
      try {
        localStorage.setItem(`legion3d-view:${networkId}`, JSON.stringify({ yaw: v.yaw, pitch: v.pitch, zoom: v.zoom }));
      } catch { /* 隐私模式写不进去就只影响记忆，不影响画面 */ }
    }, 300);
  }, [networkId]);

  // 滚轮必须在非 passive 监听里 preventDefault，否则页面会跟着滚，控制台还会报
  // “Unable to preventDefault inside passive event listener”。React 的 onWheel 是 passive。
  useEffect(() => {
    // 用 document 级监听：舞台可能是后挂载的（先显示“正在确认网络”），
    // 绑在 ref 上会错过挂载时机；这里按事件目标判断是否在舞台上。
    const onWheelNative = (event: WheelEvent) => {
      const el = (event.target as Element | null)?.closest?.('[data-testid="legion-3d-stage"]');
      if (!el || presentingRef.current) return;
      event.preventDefault();
      lastInteract.current = performance.now();
      interactingUntil.current = performance.now() + 180;
      introRef.current = null;
      const v = viewRef.current;
      const factor = event.deltaY > 0 ? 1 / 1.12 : 1.12;
      const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, v.zoom * factor));
      const rect = (el as HTMLElement).getBoundingClientRect();
      const cx = rect.width / 2;
      const cy = rect.height / 2;
      const mx = event.clientX - rect.left - cx;
      const my = event.clientY - rect.top - cy;
      const k = next / v.zoom;
      v.panX = mx - k * (mx - v.panX);
      v.panY = my - k * (my - v.panY);
      v.zoom = next;
      userAdjusted.current = true;
      fitPending.current = false;
      setZoomPct(Math.round(next * 100));
      persistView();
    };
    document.addEventListener('wheel', onWheelNative, { passive: false });
    return () => document.removeEventListener('wheel', onWheelNative);
  }, [persistView]);

  // `.582`：俯角预设可切换（默认仍是 49° 纵深版）。
  // 背景：49° 更立体但环被压扁、越界余量只有 2.3px；43° 更清楚、余量 8.7px。
  // 这属于观感偏好，所以不做"替用户决定默认值"，而是给一个可记住的开关。
  const applyPitchPreset = useCallback((mode: 'deep' | 'readable') => {
    try { localStorage.setItem('anet-legion-pitch', mode); } catch { /* ignore */ }
    setPitchMode(mode);
    const target = mode === 'readable' ? 0.75 : DEFAULT_VIEW.pitch;
    viewRef.current = { ...viewRef.current, pitch: target };
    fitPending.current = true;          // 换俯角后重新取景，避免沿用旧 zoom
    userAdjusted.current = false;
    lastInteract.current = performance.now();
  }, []);

  // `.591`：#418（hydration 文本不一致）。原实现在 useState 初始化里读 localStorage：
  //   服务端没有 storage ⇒ SSR 渲染「俯角：49°」；客户端读到 readable ⇒ 首帧渲染「43°」
  //   ⇒ 两边文本不一致 ⇒ React #418（实测：readable 模式下 1440/390 各报 1 次，deep 模式 0）
  // 修法：首帧一律用默认值（与服务端一致），挂载后再按存储同步。
  //   相机俯角本身仍由上方 effect 里的 viewRef.current.pitch 0.75 决定，不受这里影响。
  const [pitchMode, setPitchMode] = useState<'deep' | 'readable'>('deep');
  useEffect(() => {
    try {
      if (localStorage.getItem('anet-legion-pitch') === 'readable') setPitchMode('readable');
    } catch { /* ignore */ }
  }, []);

  const resetView = useCallback(() => {
    sharedLock.current = false;
    try { localStorage.removeItem(`legion3d-view:${networkId}`); } catch { /* ignore */ }
    yawTarget.current = null;
    const narrow = typeof window !== 'undefined' && window.innerWidth < 640;
    viewRef.current = { ...DEFAULT_VIEW, pitch: pitchDefault(narrow) };
    setZoomPct(Math.round(DEFAULT_VIEW.zoom * 100));
    fitPending.current = true;
    userAdjusted.current = false;
    lastInteract.current = performance.now();
  }, []);

  const toggleFullscreen = useCallback(async () => {
    const el = wrapRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await el.requestFullscreen();
    } catch {
      // 浏览器拒绝（iframe / 权限策略）时保持原样，不做假动作
    }
  }, []);

  // 净屏后按钮是 invisible，焦点会掉回 body，stage 的 onKeyDown 收不到 Esc；
  // 所以净屏期间单独挂一个 window 级的退出键。
  useEffect(() => {
    if (!cleanView) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Nonmodal chat can coexist with clean view. Its focused window (or
      // nested image dialog) owns Escape before the background scene.
      if (e.target instanceof Element && e.target.closest('[data-testid="legion-chat"]')) return;
      e.preventDefault();
      e.stopPropagation();
      // Capture runs before the stage handler; dismiss the topmost layer first.
      if (helpOpen) setHelpOpen(false);
      else setCleanView(false);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [cleanView, helpOpen]);

  // `.625`：F（全屏演示）此前只挂在舞台元素的 onKeyDown 上 ——
  // 打开页面直接按 F 没有任何反应（实测：fsEl=null），必须先用鼠标点一下画布。
  // 帮助里写的是「F 全屏演示」，用户第一次用多半就是直接按。
  // 这里补一条 window 级监听（捕获阶段），并在"事件已由舞台处理"时跳过，避免双重切换。
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      const k = e.key.toLowerCase();
      const tag = t?.tagName?.toLowerCase();
      const inField = tag === 'input' || tag === 'textarea' || tag === 'select' || !!t?.isContentEditable;
      // `.627`：与 2D 军团页对齐 —— 军团页上 `/` 应当是"搜军团成员"，
      // `?` 应当是本页速查表。两者在捕获阶段拦下（与 app/legion/page.tsx 同一做法），
      // 全局面板仍可用 ⌘K。输入框内不拦（那里它们是普通字符）。
      if (!inField && (e.key === '/' || e.key === '?')) {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (e.key === '/') searchRef.current?.focus();
        else setHelpOpen(v => !v);
        return;
      }
      if (k !== 'f' && k !== 'r') return;
      // 正在输入时不抢键（搜索框/评论框）
      if (inField) return;
      // 舞台自己会处理（点过画布后焦点在 stage 内），交给它，避免双重切换
      if (t && wrapRef.current?.contains(t)) return;
      e.preventDefault();
      if (k === 'f') void toggleFullscreen();
      else resetView();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [toggleFullscreen, resetView, setHelpOpen]);

  useEffect(() => {
    const onFs = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const hitBody = (sn: SceneNode<LegionNode>) => {
    const { rx, ry } = nodeBody(sn, layout.stats.people, layout.stats.agents);
    return { rx: rx + 6, ry: ry + 6 };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (presentingRef.current) return; // 演示/录屏：画面只做匀速环绕，不接受交互
    introRef.current = null; // 手动交互优先，别跟用户的拖动抢
    const target = e.currentTarget as HTMLElement;
    yawTarget.current = null; // 手动拖动优先，打断自动对准
    target.setPointerCapture?.(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    lastInteract.current = performance.now();
    if (pointersRef.current.size === 2) {
      const [a, b] = [...pointersRef.current.values()];
      pinchRef.current = { span: Math.hypot(a.x - b.x, a.y - b.y), dist: viewRef.current.zoom };
      dragRef.current = null;
      return;
    }
    dragRef.current = {
      x: e.clientX,
      y: e.clientY,
      yaw: viewRef.current.yaw,
      pitch: viewRef.current.pitch,
      moved: 0,
    };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (presentingRef.current) return; // 演示/录屏：不产生 hover 提示，避免镜头里出现浮框
    // 之前这里一上来就要求「指针已在 map 里」（按下时才登记），导致**悬停永远不会触发**：
    // 光标不变、悬停高亮不亮、提示框也不出。现在只区分「按下」与「未按下」。
    const down = pointersRef.current.has(e.pointerId);
    if (down) pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    lastInteract.current = performance.now();

    if (down && pointersRef.current.size === 2 && pinchRef.current) {
      const [a, b] = [...pointersRef.current.values()];
      const span = Math.hypot(a.x - b.x, a.y - b.y);
      if (span > 4 && pinchRef.current.span > 4) {
        interactingUntil.current = performance.now() + 180;
        const ratio = span / pinchRef.current.span;
        viewRef.current.zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, pinchRef.current.dist * ratio));
        userAdjusted.current = true;
        fitPending.current = false;
        setZoomPct(Math.round(viewRef.current.zoom * 100));
      }
      return;
    }

    if (!dragRef.current) {
      // 没按下的移动 = 悬停：只更新 ref，不触发 React 重渲染。
      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
      const hit = hitTest(screenRef.current, e.clientX - rect.left, e.clientY - rect.top, 18, hitBody);
      const next = hit ? hit.item.id : null;
      hoverPos.current = next ? { x: e.clientX - rect.left, y: e.clientY - rect.top } : null;
      if (next !== hoverRef.current) {
        hoverRef.current = next;
        // 与画布 hover 同一处更新：同一条规则驱动渲染与角标，不另造一份判断。
        const hoverNode = next ? layout.nodes.find(n => n.id === next) : null;
        applyDepthPreview(hoverNode && hoverNode.kind === 'group' ? Math.max(1, hoverNode.depth ?? 1) : null);
        (e.currentTarget as HTMLElement).style.cursor = next ? 'pointer' : 'grab';
      }
      return;
    }

    const drag = dragRef.current;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    drag.moved = Math.max(drag.moved, Math.hypot(dx, dy));
    if (dx !== 0 || dy !== 0) {
      userAdjusted.current = true;
      fitPending.current = false;
    }
    interactingUntil.current = performance.now() + 180;
    viewRef.current.yaw = drag.yaw + dx * 0.008;
    viewRef.current.pitch = Math.min(1.45, Math.max(0.12, drag.pitch + dy * 0.005));
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) pinchRef.current = null;
    lastInteract.current = performance.now();
    if (drag && drag.moved > 6) yawTarget.current = null;
    if (drag && drag.moved > 0) persistView();
    if (!drag) return;
    dragRef.current = null;
    if (drag.moved > 6) return; // 拖动不是点击

    // 触屏没有 Esc：净屏后轻点画布恢复，拖动仍用于旋转。
    // 这次轻点只退出净屏，不顺带选择背后的节点。
    if (cleanView) { setCleanView(false); return; }

    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const hit = hitTest(screenRef.current, e.clientX - rect.left, e.clientY - rect.top, 16, hitBody);
    setSelected(hit ? hit.item.id : null);
    // 点部门：镜头转到它正面，并在落点闪一圈（成员/Agent 不做，避免每次点都动）。
    const picked = hit ? screenRef.current.find(n => n.item.id === hit.item.id) : null;
    if (hit && picked && hit.item.kind === 'group') {
      let delta = picked.item.angle - viewRef.current.yaw;
      while (delta > Math.PI) delta -= Math.PI * 2;
      while (delta < -Math.PI) delta += Math.PI * 2;
      yawTarget.current = viewRef.current.yaw + delta;
      setFlyFlash({ x: picked.projected.x, y: picked.projected.y, r: Math.max(26, (picked.projected.scale || 1) * 34), label: hit.item.label });
      if (flyTimer.current) window.clearTimeout(flyTimer.current);
      flyTimer.current = window.setTimeout(() => setFlyFlash(null), 1300);
    }
  };

  const onDoubleClick = (e: React.MouseEvent) => {
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const hit = hitTest(screenRef.current, e.clientX - rect.left, e.clientY - rect.top, 18, hitBody);
    if (!hit) {
      // 双击空白 = 复位视角（含缩放锚点），省得再去右上角点按钮。
      resetView();
      return;
    }
    openNode(hit.item);
  };

  const onPointerLeave = () => {
    hoverRef.current = null;
    hoverPos.current = null;
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    // The help dialog owns keyboard input above the disclosure and canvas.
    if (helpOpen) {
      e.stopPropagation();
      // Tab 由 useFocusTrap 在 document 捕获阶段循环，这里不再拦（否则会双重 preventDefault）
      if (e.key === 'Escape' || e.key === '?') {
        e.preventDefault();
        setHelpOpen(false);
      }
      return;
    }
    if (e.key === 'Escape' && toolsOpen) {
      e.preventDefault();
      e.stopPropagation();
      setToolsOpen(false);
      toolsToggleRef.current?.focus();
      return;
    }
    // 在输入框里打字时，方向键/加减号归输入框，不能拿去转镜头。
    // 唯一例外是 Esc：清掉搜索词，但保持焦点（用户接着改词）。
    const target = e.target as HTMLElement | null;
    if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) {
      if (e.key === 'Escape' && query) {
        e.preventDefault();
        setQuery('');
      }
      return;
    }
    lastInteract.current = performance.now();
    yawTarget.current = null;
    const v = viewRef.current;
    // 键盘找节点：/ 直接进本页搜索。整站 Quick search 也绑了 `/`，
    // 这里 stopPropagation 把它拦在舞台内（全局面板仍可用 ⌘K）。
    if (e.key === '/') {
      e.preventDefault();
      e.stopPropagation();
      searchRef.current?.focus();
      return;
    }
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', '+', '=', '-'].includes(e.key)) {
      introRef.current = null;
      userAdjusted.current = true;
      fitPending.current = false;
    }
    switch (e.key) {
      case 'ArrowLeft': e.preventDefault(); v.yaw -= 0.12; userAdjusted.current = true; break;
      case 'ArrowRight': e.preventDefault(); v.yaw += 0.12; userAdjusted.current = true; break;
      case 'ArrowUp': e.preventDefault(); v.pitch = Math.min(1.45, v.pitch + 0.08); userAdjusted.current = true; break;
      case 'ArrowDown': e.preventDefault(); v.pitch = Math.max(0.12, v.pitch - 0.08); userAdjusted.current = true; break;
      case '+': case '=': e.preventDefault(); v.zoom = Math.min(MAX_ZOOM, v.zoom * 1.1); userAdjusted.current = true; setZoomPct(Math.round(v.zoom * 100)); persistView(); break;
      case '-': e.preventDefault(); v.zoom = Math.max(MIN_ZOOM, v.zoom / 1.1); userAdjusted.current = true; setZoomPct(Math.round(v.zoom * 100)); persistView(); break;
      case 'Enter': {
        // 焦点还在节点列表里时，回车只负责「选中」（按钮自身行为），
        // 不要在列表里按一下就跳走；再按一次才打开（见列表项的 onClick）。
        if (document.activeElement?.closest('[role="listbox"]')) break;
        // 选中节点后回车 = 页内对话（成员/部门仍去 /org）。
        // 省掉「Tab 到详情卡里的链接再回车」这一步。
        const sel = selectedRef.current;
        if (sel) {
          const node = layout.nodes.find(n => n.id === sel);
          if (node) { e.preventDefault(); openNode(node); }
        }
        break;
      }
      case '?':
        // 全站 HelpOverlay 也绑了 `?`（window keydown）。在军团页上让本页速查表
        // 优先，否则弹出来的是全局英文快捷键表。
        e.preventDefault();
        e.stopPropagation();
        setToolsOpen(false);
        setHelpOpen(v => !v);
        break;
      case 'r': case 'R': resetView(); break;
      case 'f': case 'F': e.preventDefault(); void toggleFullscreen(); break;
      case 'Escape':
        e.preventDefault();
        // 演示/录屏先退出（并丢弃未完成的录制），再退回净屏。
        if (presentingRef.current) { exitPresenting(); break; }
        // 净屏优先退出，也可轻点画布恢复。
        if (cleanView) { setCleanView(false); break; }
        // 状态筛选次之，然后才是搜索/选中。
        if (statusOnly) { setStatusOnly(null); break; }
        // 先退搜索，再退选中：一次 Esc 只做一件事。
        if (query) setQuery('');
        else setSelected(null);
        break;
      default: break;
    }
  };

  /* ── 演示 / 录屏模式 ─────────────────────────────────────────────── */

  const endCapture = useCallback((cancelled: boolean) => {
    const capture = captureRef.current;
    if (!capture) return;
    capture.cancelled = cancelled;
    if (cancelled) {
      // 取消反馈立即给：不依赖 MediaRecorder 的 onstop 在什么时机到达。
      setCaptureInfo('已取消录屏，未生成文件。');
      setCaptureProgress(0);
    }
    try { if (capture.recorder.state !== 'inactive') capture.recorder.stop(); } catch { /* already stopped */ }
  }, []);

  const exitPresenting = useCallback(() => {
    presentingRef.current = false;
    endCapture(true);
    setPresenting(false);
    setCleanView(false);
    setCaptureProgress(0);
  }, [endCapture]);

  const togglePresenting = useCallback(() => {
    if (presentingRef.current) { exitPresenting(); return; }
    presentingRef.current = true;
    setPresenting(true);
    runPresentChecks();
    setCleanView(true);
    setCaptureError('');
    setCaptureInfo('');
    setSpin(true);
    spinRef.current = true;
    hoverRef.current = null;
    hoverPos.current = null;
    yawTarget.current = null;
  }, [exitPresenting]);

  // 演示/录屏时焦点可能落在 body（点了工具栏按钮后按钮重渲染），舞台的
  // onKeyDown 收不到事件；Esc 必须在任何焦点下都能退出，并丢弃未完成录制。
  // 常驻监听，不跟着 presenting 一起挂/卸：深链进入演示的那一刻，effect 还没跑完，
  // 此时按 Esc 会丢——`?present=1` 的暗场里最容易发生。判断放在监听器内部。
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !presentingRef.current) return;
      event.preventDefault();
      exitPresenting();
    };
    // 捕获阶段：别的组件（帮助浮层、命令面板）在冒泡里 stopPropagation 也拦不住出口。
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [exitPresenting]);

  const startCapture = useCallback(() => {
    if (captureRef.current) return;
    setCaptureError('');
    setCaptureInfo('');
    if (typeof MediaRecorder === 'undefined') {
      setCaptureError('当前浏览器不支持 MediaRecorder，无法导出循环视频');
      return;
    }
    const mime = pickRecordingMime(type => MediaRecorder.isTypeSupported(type));
    if (!mime) {
      setCaptureError('当前浏览器没有可用的视频编码器（mp4 / webm 均不支持）');
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) { setCaptureError('画布尚未就绪'); return; }
    const dims = exportDimensions(exportHigh);
    const out = document.createElement('canvas');
    out.width = dims.width;
    out.height = dims.height;
    const octx = out.getContext('2d');
    if (!octx) { setCaptureError('浏览器不支持 canvas'); return; }
    const tk = readTokens();
    octx.fillStyle = tk.bg;
    octx.fillRect(0, 0, dims.width, dims.height);
    const rect = containRect(size.width, size.height, dims.width, dims.height);
    octx.drawImage(canvas, rect.x, rect.y, rect.width, rect.height);

    let stream: MediaStream;
    try { stream = out.captureStream(EXPORT_FPS); } catch { setCaptureError('无法捕获画布，无法导出视频'); return; }
    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: exportHigh ? 14_000_000 : 8_000_000 });
    } catch {
      setCaptureError('视频编码器启动失败，请换一个浏览器再试');
      return;
    }
    const chunks: Blob[] = [];
    recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
    recorder.onstop = () => {
      const capture = captureRef.current;
      if (!capture) return;
      if (capture.timer !== null) window.clearInterval(capture.timer);
      if (capture.safety !== null) window.clearTimeout(capture.safety);
      for (const track of capture.stream.getTracks()) track.stop();
      captureRef.current = null;
      setCapturing(false);
      setCaptureProgress(0);
      if (capture.cancelled) { setCaptureInfo('已取消录屏，未生成文件。'); return; }
      const blob = new Blob(chunks, { type: mime });
      if (!blob.size) { setCaptureError('录屏没有产生数据，请重试'); return; }
      const name = recordingFileName(mime, new Date(), dims.width, dims.height);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setCaptureInfo(`已导出 ${name}（${(blob.size / 1024 / 1024).toFixed(1)} MB · ${LOOP_DURATION_MS / 1000} 秒无缝循环）`);
    };

    const startYaw = ((viewRef.current.yaw % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    // 后台标签页会停掉 rAF：循环内永远等不到收尾。兜底定时器保证一定会停，
    // 即使那一次录出来的帧数不完整，也不会占着 MediaRecorder 不放。
    const safety = window.setTimeout(() => {
      const current = captureRef.current;
      if (!current || current.finished) return;
      current.finished = true;
      try { if (current.recorder.state !== 'inactive') current.recorder.stop(); } catch { /* already stopped */ }
    }, LOOP_DURATION_MS + 2000);
    recorder.start(250);
    captureRef.current = {
      startedAt: performance.now(), startYaw, durationMs: LOOP_DURATION_MS, mime, width: dims.width, height: dims.height, out, octx,
      recorder, stream, chunks, finished: false, cancelled: false,
      timer: window.setInterval(() => {
        const current = captureRef.current;
        if (current) setCaptureProgress(loopProgress(performance.now() - current.startedAt, current.durationMs));
      }, 200),
      safety,
    };
    presentingRef.current = true;
    setPresenting(true);
    runPresentChecks();
    setCleanView(true);
    setCapturing(true);
    setSpin(true);
    spinRef.current = true;
    hoverRef.current = null;
    hoverPos.current = null;
    yawTarget.current = null;
    wrapRef.current?.focus();
  }, [size.width, size.height, exportHigh]);

  /* ── 导出 ───────────────────────────────────────────────────────── */

  const exportPng = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setExporting(true);
    setExportError('');
    try {
      // `.550`：导出前等头像解码完成。头像缓存是"加载完才画"，加载中导出会把成员
      // 全画成通用人形图标 —— 而导出的图正是拿去传播的那张（实测 2.5s 导出全是人形，
      // 9s 导出才显示真实头像）。上限 2.5s，超时就用现有缓存继续，不阻塞导出。
      {
        const urls = new Set<string>();
        for (const n of layout.nodes) {
          if (n.kind === 'person') {
            const u = getAvatarUrl(n.sublabel?.replace(/^@/, '') || n.label);
            if (u) urls.add(u);
          }
        }
        const pending = [...urls].map(u => new Promise<void>(resolve => {
          let img = AVATAR_IMAGES.get(u);
          if (!img) {
            img = new Image();
            img.decoding = 'async';
            img.src = u;
            AVATAR_IMAGES.set(u, img);
          }
          if (img.complete) return resolve();
          img.addEventListener('load', () => resolve(), { once: true });
          img.addEventListener('error', () => resolve(), { once: true });
        }));
        if (pending.length) {
          await Promise.race([
            Promise.all(pending),
            new Promise<void>(resolve => setTimeout(resolve, 2500)),
          ]);
        }
      }

      // 交互期背板可能还是 0.6×：导出前先让绘制循环回到全分辨率，
      // 否则会把降采样的糊图导出去（画质没法事后补救）。
      interactingUntil.current = 0;
      await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

      // 和 2D 页一样，导出图自带标题栏、计数、图例与导出时间 ——
      // 一张裸图存到相册里过几天就说不清是谁的编制。
      const tk2 = readTokens();
      const scale = canvas.width / Math.max(1, canvas.clientWidth);
      const head = Math.round(58 * scale);
      const foot = Math.round(32 * scale);
      const out = document.createElement('canvas');
      out.width = canvas.width;
      out.height = canvas.height + head + foot;
      const g = out.getContext('2d');
      if (!g) throw new Error('浏览器不支持 canvas');
      g.fillStyle = tk2.bg;
      g.fillRect(0, 0, out.width, out.height);
      g.drawImage(canvas, 0, head);
      const font = 'system-ui, -apple-system, "Segoe UI", "Noto Sans SC", sans-serif';
      const px = (n: number) => Math.round(n * scale);
      g.textBaseline = 'middle';
      g.textAlign = 'left';
      g.fillStyle = tk2.fg;
      g.font = `600 ${px(18)}px ${font}`;
      g.fillText('军团 · 3D 网络拓扑', px(16), px(24));
      g.fillStyle = tk2.muted;
      g.font = `${px(12)}px ${font}`;
      const filterLabel = statusOnly ? ({ working: '运行中', idle: '空闲', blocked: '阻塞', error: '错误', offline: '未上报' } as const)[statusOnly] : null;
      g.fillText(
        `${layout.stats.groups} 个部门 · ${layout.stats.people} 名成员 · ${layout.stats.agents} 个 Agent`
          + (filterLabel ? ` · 仅显示 ${filterLabel}` : ''),
        px(16), px(44),
      );
      g.textAlign = 'right';
      g.font = `${px(11)}px ${font}`;
      g.fillText(`导出 ${new Date().toLocaleString('zh-CN', { hour12: false })}`, out.width - px(16), px(24));

      // 底部图例：颜色语义与页面一致（深底是发光圆点，浅底是描边圆）。
      const legend: Array<[string, string]> = [
        [tk2.success, '运行中'],
        [tk2.muted, '空闲'],
        [tk2.warning, '阻塞'],
        [tk2.danger, '错误'],
      ];
      let lx = px(20);
      const ly = out.height - foot / 2;
      g.textAlign = 'left';
      for (const [color, label] of legend) {
        g.beginPath();
        g.arc(lx, ly, px(4), 0, Math.PI * 2);
        g.fillStyle = color;
        g.fill();
        g.fillStyle = tk2.muted;
        g.font = `${px(11)}px ${font}`;
        g.fillText(label, lx + px(10), ly);
        lx += px(10 + 11 * label.length + 22);
      }
      g.textAlign = 'right';
      g.fillText('ANet · Legion 3D', out.width - px(16), ly);

      const blob = await new Promise<Blob | null>(resolve => out.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('PNG 编码失败');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `legion-3d-${new Date().toISOString().slice(0, 10)}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 0);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : '导出失败');
    } finally {
      setExporting(false);
    }
  }, [layout.stats]);

  /* ── 页面 ───────────────────────────────────────────────────────── */

  // 网络未确定 ⇒ 也算 loading（null key 时 SWR 的 isLoading 是 false，会把等待误判成「空」）
  const loading = demo ? false : (!networkReady || people.isLoading || hierarchy.isLoading || status.isLoading);
  // `.595`：画布里的核心也会画「N Agent / N 部门 · N 成员」。数据没到的那 1 秒里
  // 它画的是三个 0 —— 与标题行「正在读取编制…」自相矛盾，也违反「未知 ≠ 0」。
  // 渲染循环是独立 effect，用 ref 把 loading 喂进去（不把它加进依赖，避免重启动画）。
  const loadingRef = useRef(loading);
  useEffect(() => { loadingRef.current = loading; }, [loading]);
  // `.597`：`?assemble=1` 的开关必须在 mount 后读（见文件顶部注释：模块顶层读会让
  // SSR 与客户端首帧不一致，实测 React #418 4/4）。默认 false ⇒ 默认路径完全不变。
  // `.651`：骨架提亮开关（?look=light）。URL 优先，其次用户上次的选择；默认仍关闭。
  const [lookLight, setLookLight] = useState(false);
  useEffect(() => {
    try {
      const param = new URLSearchParams(window.location.search).get('look');
      const on = param === 'light' ? true
        : param ? false
        : window.localStorage.getItem('legion3d-look-light') === '1';
      setLookLight(on);
      LINK_BOOST = on ? NARROW_LINK_BOOST : 1;
    } catch { /* ignore */ }
  }, []);
  const [assembleOn, setAssembleOn] = useState(false);
  useEffect(() => {
    try {
      const param = new URLSearchParams(window.location.search).get('assemble');
      if (param === '1') { setAssembleOn(true); return; }
      if (param === '0') { setAssembleOn(false); return; }
      // `.649`：URL 没表态时读用户上次在「更多操作」里的选择。
      // 默认值仍然是关闭 —— 这里只是把开关交到用户手里，不改默认观感。
      if (window.localStorage.getItem('legion3d-assemble') === '1') setAssembleOn(true);
    } catch { /* 无法读 search/localStorage 时保持关闭 */ }
  }, []);
  const readError = demo ? null : legionReadError(people.error, hierarchy.error);
  // #73 —— 不再维护 needsLogin 这个「只置位不清零」的 state：SWR 成功后 error 会自己清掉，
  // 直接派生就能「登录恢复后立刻收起过期提示」。no-network 分支是 #72 的网络就绪判定。
  const fatal = readError?.status === 401 ? 'login'
    : networkReady && !networkId ? 'no-network'
    : readError ? 'error' : null;
  const isEmpty = !loading && !fatal && people.data != null && layout.nodes.length <= 1;

  const path = useMemo(() => {
    if (!selectedNode) return [] as string[];
    const byId = new Map(layout.nodes.map(n => [n.id, n]));
    const out: string[] = [];
    for (let cur: LegionNode | undefined = selectedNode; cur && cur.parentId; cur = byId.get(cur.parentId)) {
      const parent = byId.get(cur.parentId);
      if (!parent || parent.kind === 'core') break; // 圆心是网络本身，不写进部门路径
      out.unshift(parent.label);
    }
    return out;
  }, [layout.nodes, selectedNode]);

  const detailHref = selectedNode?.kind === 'agent'
    ? `/nodes/${encodeURIComponent(selectedNode.label)}`
    : selectedNode?.kind === 'group'
      ? `/org?focus=${encodeURIComponent(selectedNode.label)}`
      : '/org';

  // 演示是整屏的事：应用侧栏虽然淡到 0.18，仍占着左边一条浅色，投屏/录屏时会割裂
  // 画面。演示态把舞台铺满视口（盖住侧栏）；出口是舞台里的「退出演示（Esc）」按钮，
  // 所以不会出现「进了演示找不回来」。
  return (
    <div
      ref={wrapRef}
      data-legion-root
      tabIndex={0}
      onKeyDown={onKeyDown}
      data-legion-stage="3d"
      // `.587`：高度是"剩余空间"的派生值，但 JS 只能按"量测那一刻"算 ——
      // HealthBanner 的数据走 useIdle，实测可能晚于观察窗口（5s）才插进 DOM，
      // 于是舞台按"无横幅"算好后不再重算，文档永久高出 31px（site-scroll 门在 .586 抓到，
      // 门等的是"稳定"，所以这次不是瞬间抖动，是真的稳定溢出）。
      // 这里用 maxHeight 把"上界"交给 CSS：横幅高度已由 HealthBanner 镜像成 --health-banner-h，
      // 无论 JS 量到的是什么、横幅什么时候到，渲染高度都不可能超过视口减横幅。
      style={{
        height: presenting || isFullscreen ? '100dvh' : (stageHeight ?? 'calc(100dvh - 7.5rem)'),
        // `.588`：演示态/全屏时舞台必须铺满视口（present:stageCoversViewport 断言），
        // 而横幅在演示态被盖住、CSS 变量仍是 31px —— 上界只能作用于非演示态，
        // 否则演示态底下会留 31px 缝（.587 验收就是这么红的）。
        maxHeight: presenting || isFullscreen ? undefined : 'calc(100dvh - var(--health-banner-h, 0px))',
      }}
      // position 必须二选一：`relative` 与 `fixed` 同在一条 class 里时，胜负由样式表
      // 顺序决定（实测 relative 赢），元素留在文档流里只被拉大成 100vw，量出来是
      // 「从侧栏右边开始的一大块」——.293 第一版就这么错了。
      className={`${presenting ? 'fixed inset-0 z-40' : 'relative w-full'} overflow-hidden bg-[var(--bg)] outline-none`}
      aria-label="军团 3D 网络拓扑"
      data-testid="legion-3d-stage"
      data-hover-depth={depthPreview ?? ''}
      data-zoom={zoomPct}
      data-fly-target={flyFlash?.label || ''}
      data-present-ink={presenting ? 'dark' : ''}
      data-member-halo={memberHaloCount}
    >
      <style>{`@keyframes legion-fly-flash {
        from { opacity: .9; transform: scale(.7); }
        to   { opacity: 0;  transform: scale(1.25); }
      }`}</style>
      {/* 点部门后镜头飞过去，落点闪一圈：只闪，不拦截指针。 */}
      {flyFlash && (
        <span
          data-testid="legion-3d-fly-ring"
          aria-hidden
          className="pointer-events-none absolute rounded-full border-2 border-[var(--accent)]/70"
          style={{
            left: `${flyFlash.x - flyFlash.r}px`,
            top: `${flyFlash.y - flyFlash.r}px`,
            width: `${flyFlash.r * 2}px`,
            height: `${flyFlash.r * 2}px`,
            animation: 'legion-fly-flash 1.2s ease-out forwards',
          }}
        />
      )}
      <p id="legion-3d-hint" className="sr-only">可拖动旋转、滚轮或双指缩放；点击节点查看详情，双击 Agent 在页内对话，双击成员或部门进入组织列表；按 ⌘K 打开全局搜索（本页搜索框可直接输入），R 重置视角。</p>
      {perfHudOn && (
        <div
          ref={perfElRef}
          data-testid="legion-3d-perf-hud"
          // 窄屏放右下角（`.506`）：左上角与「14 个部门 · 9 名成员 · 351 个 Agent」统计行重叠，
          // 实测两组文字叠在一起（`?perf=1` 时），读数反而不可读。
          // 桌面保持左上（那里是空的）；窄屏挪到右下，与底部图例错开。
          className="pointer-events-none absolute left-3 top-3 z-30 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)]/85 px-2 py-1 font-mono text-[11px] text-[var(--fg-muted)] backdrop-blur max-sm:left-auto max-sm:right-3 max-sm:top-[10.75rem] max-sm:max-w-[58vw] max-sm:whitespace-nowrap"
        >
          采样中…
        </div>
      )}
      <canvas
        ref={canvasRef}
        className={`block h-full w-full touch-none ${presenting ? 'cursor-none' : 'cursor-grab active:cursor-grabbing'}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={onPointerLeave}
        onDoubleClick={onDoubleClick}
        role="img"
        aria-label="军团三维拓扑图"
        aria-describedby="legion-3d-hint"
        tabIndex={-1}
      />

      {/* `?assemble=1`（`.596`，默认关闭）：编制到达前的「正在编队」衔接态。
          只在 loading 时出现，数据一到立即消失；不拦截指针，不改画布内容。 */}
      {assembleOn && loading && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center" data-testid="legion-3d-assemble">
          <p
            role="status"
            aria-live="polite"
            className="inline-flex translate-y-[74px] items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--bg-secondary)]/80 px-3 py-1 text-[11px] text-[var(--fg-muted)] backdrop-blur sm:translate-y-[92px] sm:text-xs"
          >
            <span className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--accent)]" aria-hidden />
            正在编队 · 接入节点中…
          </p>
        </div>
      )}

      {!presenting && depthPreview !== null && (
        <span
          role="status"
          data-testid="legion-3d-depth-chip"
          className="pointer-events-none absolute bottom-3 left-3 z-20 rounded-lg bg-[var(--bg-secondary)]/92 px-2 py-1 text-[11px] text-[var(--fg-muted)] backdrop-blur"
        >
          第 {depthPreview} 层 · 同层 {layout.nodes.filter(n => n.kind === 'group' && Math.max(1, n.depth ?? 1) === depthPreview).length} 个部门
        </span>
      )}
      {presenting && (
        // 演示控制条放右下角：右上角是工具栏（导出循环、复制视角…），
        // 放在同一角会直接盖住那些按钮——鼠标点不到，实测导出按钮被拦截。
        <div
          data-testid="legion-3d-present-bar"
          data-idle={chromeIdle ? '1' : '0'}
          // 窄屏单行横向滚动：原来 max-w-[70vw] + flex-wrap 在 390px 下按钮折成多行，
          // 实测控制条高 214px（屏幕的 24%），压在全屏画布上挡住画面；
          // 320px 同样 214px。桌面保持原来的换行布局不变。
          className={`pointer-events-auto absolute bottom-3 right-3 z-20 flex max-w-[calc(100vw-1.5rem)] flex-nowrap items-center justify-end gap-2 overflow-x-auto whitespace-nowrap pb-0.5 transition-opacity duration-500 sm:max-w-[70vw] sm:flex-wrap sm:overflow-visible sm:pb-0 ${chromeIdle ? 'opacity-0' : 'opacity-100'}`}
        >
          <button
            type="button"
            data-testid="legion-3d-step-prev"
            onClick={() => stepDept(-1)}
            aria-label="上一个部门"
            title="上一个部门（减少动态效果时也可用）"
            className="rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)]/90 px-2.5 py-1.5 text-xs text-[var(--fg-muted)] backdrop-blur hover:text-[var(--fg)]"
          >
            ← 上一部门
          </button>
          <button
            type="button"
            data-testid="legion-3d-step-next"
            onClick={() => stepDept(1)}
            aria-label="下一个部门"
            title="下一个部门（减少动态效果时也可用）"
            className="rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)]/90 px-2.5 py-1.5 text-xs text-[var(--fg-muted)] backdrop-blur hover:text-[var(--fg)]"
          >
            下一部门 →
          </button>
          <button
            type="button"
            data-testid="legion-3d-tour"
            aria-pressed={tour}
            aria-disabled={reducedMotion}
            title={reducedMotion ? '系统减少动态效果时巡礼保持静止' : '按顺序逐个聚焦部门，镜头跟着转'}
            onClick={() => {
              if (reducedMotion) return;
              const next = !tour;
              setTour(next);
              tourAt.current = 0;
              if (!next) { setFocus(null); tourIndex.current = -1; return; }
              const depts = tourOrder(layout.nodes);
              tourIndex.current = depts.length ? 0 : -1;
              if (depts[0]) { setFocus(depts[0].id); yawTarget.current = depts[0].angle; }
            }}
            className={`rounded-lg border px-2.5 py-1.5 text-xs backdrop-blur transition-colors ${tour ? 'border-[var(--accent)] bg-[var(--bg-secondary)]/90 text-[var(--accent-text)]' : 'border-[var(--border)] bg-[var(--bg-secondary)]/90 text-[var(--fg-muted)] hover:text-[var(--fg)]'} ${reducedMotion ? 'opacity-50' : ''}`}
          >
            部门巡礼{reducedMotion ? '（静止）' : ''}
          </button>
          {tour && (
            <button
              type="button"
              data-testid="legion-3d-tour-pause"
              aria-pressed={tourPaused}
              title={tourPaused ? '继续巡礼' : '暂停巡礼（讲解时用）'}
              onClick={() => {
                const next = !tourPaused;
                setTourPaused(next);
                tourPausedRef.current = next;
                // 恢复时把本步的计时起点往后挪，避免一恢复就立刻跳到下一步。
                if (!next) tourAt.current = 0;
              }}
              className={`rounded-lg border px-2.5 py-1.5 text-xs backdrop-blur transition-colors ${tourPaused ? 'border-[var(--accent)] bg-[var(--bg-secondary)]/90 text-[var(--accent-text)]' : 'border-[var(--border)] bg-[var(--bg-secondary)]/90 text-[var(--fg-muted)] hover:text-[var(--fg)]'}`}
            >
              {tourPaused ? '继续' : '暂停'}
            </button>
          )}
          {tour && (
            <span role="status" aria-live="polite" data-testid="legion-3d-tour-status"
              className="rounded-lg bg-[var(--bg-secondary)]/90 px-2 py-1 text-[11px] text-[var(--fg-muted)] backdrop-blur">
              {(() => {
                const node = layout.nodes.find(n => n.id === focus);
                if (!node) return '巡礼中';
                // 分层之后光报部门名看不出「现在在第几层」，把层号一起报出来。
                return `第 ${Math.max(1, node.depth ?? 1)} 层 · ${node.label}`;
              })()}
              {tourProgress && (
                <span data-testid="legion-3d-tour-step" className="ml-2 tabular-nums text-[var(--fg-dim)]">
                  {tourProgress.index}/{tourProgress.total}
                </span>
              )}
            </span>
          )}
          {tour && tourProgress && (
            // 本步进度：讲解时知道「还有多久切下一个」，而不是突然切走。
            <span
              data-testid="legion-3d-tour-progress"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(tourProgress.frac * 100)}
              className="h-1 w-16 overflow-hidden rounded-full bg-[var(--border)]/60 backdrop-blur"
            >
              <span className="block h-full rounded-full bg-[var(--accent)]/70 transition-[width] duration-200" style={{ width: `${Math.round(tourProgress.frac * 100)}%` }} />
            </span>
          )}
          {presentChecks && (
            <span
              role="status"
              data-testid="legion-3d-present-checks"
              className={`max-w-[60vw] rounded-lg px-2 py-1 text-[11px] backdrop-blur ${presentChecks.length ? 'bg-[var(--danger)]/15 text-[var(--danger)]' : 'bg-[var(--bg-secondary)]/90 text-[var(--fg-muted)]'}`}
            >
              演示检查：{presentChecks.length ? presentChecks.join(' · ') : '就绪'}
            </span>
          )}
          <button
            type="button"
            data-testid="legion-3d-present-exit"
            onClick={exitPresenting}
            className="rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)]/90 px-2.5 py-1.5 text-xs text-[var(--fg-muted)] backdrop-blur transition-colors hover:text-[var(--fg)]"
          >
            退出演示（Esc）
          </button>
        </div>
      )}
      {/* 巡礼讲解条（左下角，像电视的 lower-third）：镜头转到哪个部门，就把它的层级、
          人数和直属下级一起报出来——原来只有一行「第 N 层 · 名字」，录屏时观众看不出规模。
          pointer-events-none：演示中点击仍归画布，不会误触。 */}
      {presenting && tour && (() => {
        const node = layout.nodes.find(n => n.id === focus && n.kind === 'group');
        if (!node) return null;
        const children = layout.nodes.filter(n => n.parentId === node.id && n.kind === 'group').length;
        return (
          <div
            data-testid="legion-3d-caption"
            className="pointer-events-none absolute bottom-5 left-4 z-20 max-w-[76vw] rounded-lg bg-[var(--bg-secondary)]/90 px-3 py-2 backdrop-blur sm:left-6"
          >
            <p data-testid="legion-3d-caption-title" className="text-base font-medium text-[var(--fg)] sm:text-lg">{node.label}</p>
            <p data-testid="legion-3d-caption-meta" className="mt-0.5 text-[11px] text-[var(--fg-muted)]">
              第 {Math.max(1, node.depth ?? 1)} 层 · {node.memberCount} 人 · 下级 {children}
              {node.leader ? ` · 负责人 ${node.leader}` : ''}
            </p>
            {/* 讲解条也带上路径：演示时观众一直知道当前讲的是哪条链上的部门。 */}
            <p data-testid="legion-3d-caption-path" className="mt-0.5 text-[11px] text-[var(--fg-dim)]">
              {(() => {
                const byId = new Map(layout.nodes.map(n => [n.id, n]));
                const chain: string[] = [];
                for (let cur = node.parentId ? byId.get(node.parentId) : undefined; cur && cur.kind !== 'core'; cur = cur.parentId ? byId.get(cur.parentId) : undefined) {
                  chain.unshift(cur.label);
                }
                chain.push(node.label);
                return chain.join(' / ');
              })()}
            </p>
          </div>
        );
      })()}
      {capturing && (
        <div role="status" data-testid="legion-3d-capture-status" className="pointer-events-auto absolute bottom-4 left-1/2 z-20 flex -translate-x-1/2 items-center gap-3 rounded-lg bg-[var(--bg-secondary)]/92 px-3 py-1 text-xs text-[var(--fg-muted)] backdrop-blur">
          <span>录屏中 {Math.round(captureProgress * 100)}% · {LOOP_DURATION_MS / 1000} 秒无缝循环</span>
          <button
            type="button"
            data-testid="legion-3d-capture-cancel"
            onClick={() => endCapture(true)}
            className="rounded px-1.5 py-0.5 text-[var(--fg)] underline underline-offset-2 hover:text-[var(--fg-muted)]"
          >
            取消
          </button>
        </div>
      )}
      {captureInfo && !capturing && (
        <p role="status" data-testid="legion-3d-capture-info" className="pointer-events-none absolute bottom-4 left-1/2 z-20 max-w-[92vw] -translate-x-1/2 rounded-lg bg-[var(--bg-secondary)]/92 px-3 py-1 text-center text-xs text-[var(--fg-muted)] backdrop-blur">
          {captureInfo}
        </p>
      )}
      {captureError && (
        <p role="alert" data-testid="legion-3d-capture-error" className="pointer-events-none absolute bottom-4 left-1/2 z-20 max-w-[92vw] -translate-x-1/2 rounded-lg border border-red-500/30 bg-[var(--bg-secondary)]/95 px-3 py-1 text-center text-xs text-red-300 backdrop-blur">
          {captureError}
        </p>
      )}

      {/* 顶部信息区：手机上「标题 → 搜索 → 按钮」竖排，桌面上标题在左、按钮在右。
          之前按钮绝对定位在 top-16，加了搜索框后正好压住输入框。 */}
      <div ref={headerRef} data-testid="legion-3d-header" className={`pointer-events-none absolute inset-x-3 top-3 flex flex-col gap-2 transition-opacity duration-300 sm:inset-x-4 sm:top-4 sm:flex-row sm:items-start sm:justify-between ${cleanView ? 'invisible' : 'visible'}`}>
      <div className="pointer-events-none min-w-0 max-w-full sm:max-w-sm">
        <div className="flex min-h-11 items-center gap-2 pr-20 sm:min-h-0 sm:items-baseline sm:pr-0">
          <h1 className="text-xl font-semibold text-[var(--fg)]">军团 · 3D</h1>
          <span className="hidden text-[11px] text-[var(--fg-dim)] sm:inline">军团拓扑</span>
        </div>
        <p className="mt-1 text-xs text-[var(--fg-muted)]">
          {loading
            ? '正在读取编制…'
            : `${layout.stats.groups} 个部门 · ${layout.stats.people} 名成员 · ${layout.stats.agents} 个 Agent`
              + (statusOnly ? ` · 仅显示 ${({ working: '运行中', idle: '空闲', blocked: '阻塞', error: '错误', offline: '未上报' } as const)[statusOnly]}` : '')}
        </p>
        {/* 读屏播报：图例筛选只改 canvas —— 视力用户立刻看到，读屏用户此前只听到
            aria-pressed 变化，不知道"筛完剩几个"。这里把状态接到 live region，
            内容只在 statusOnly 变化时改变，所以不会因数据刷新反复播报。
            计数未知时用「—」，不报 0（unknown ≠ 0）。 */}
        <p role="status" aria-live="polite" className="sr-only" data-testid="legion-3d-filter-status">
          {statusOnly
            ? `已筛选：仅显示${({ working: '运行中', idle: '空闲', blocked: '阻塞', error: '错误', offline: '未上报' } as const)[statusOnly]}，${agentsKnown ? statusCounts[statusOnly] : '—'} 个 Agent`
            : '已取消筛选，显示全部 Agent'}
        </p>
        {/* 第一次看 3D 的人不知道三环各是什么；2D 页有这行说明，这里补上（演示时更不用口头解释）。
            `.600`：短画布（手机横屏，高度 < 420）隐藏图例行与搜索框，把画布还给图形。
            实测 844×390：页头 178px / 画布 279px ⇒ 取景可用区仅约 61px ⇒ fit 返回 null、整圈出界。 */}
        <p className="mt-0.5 hidden text-[11px] text-[var(--fg-dim)] sm:block [@media(max-height:420px)]:hidden" data-testid="legion-3d-legend">
          圆心是网络；外三环：部门 / 成员 / Agent。
        </p>
        <div className="pointer-events-auto mt-2 flex items-center gap-2 [@media(max-height:420px)]:hidden">
          <input
            ref={searchRef}
            value={query}
            onChange={e => {
              const next = e.target.value;
              setQuery(next);
              // 搜索和部门聚焦是两种「缩小范围」，同时开会互相打架：
              // 镜头还对着旧部门，亮的却是搜索结果。开始搜索就退掉聚焦。
              if (next && focus) {
                setFocus(null);
                yawTarget.current = null;
              }
            }}
            placeholder="搜索成员 / 部门 / Agent"
            aria-label="搜索军团成员"
            data-testid="legion-3d-search"
            className="w-44 rounded-lg bg-[var(--bg-secondary)]/85 px-2.5 py-1 text-xs text-[var(--fg)] placeholder:text-[var(--fg-dim)] focus:outline-none focus:ring-1 focus:ring-[var(--accent)] sm:w-56"
          />
          {query.trim() !== '' && (
            // 与 2D 同口径：搜索要有数量反馈，读屏器才知道筛出了几个节点。
            // 不依赖 matchedSet 是否已算出：有查询词就先给出这一块，避免瞬时为空。
            <span role="status" aria-live="polite" data-testid="legion-3d-search-status"
              className="text-[11px] text-[var(--fg-muted)]">
              匹配 {matchedSet?.size ?? 0} 个节点
            </span>
          )}
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="清空搜索"
              className="rounded px-1.5 py-0.5 text-[11px] text-[var(--fg-dim)] hover:bg-[var(--hover-tint)] hover:text-[var(--fg)]"
            >
              ✕
            </button>
          )}
        </div>
        {noMatch && (
          <p className="mt-1 flex items-center gap-2 text-[11px] text-[var(--fg-muted)]">
            没有匹配的成员或部门
            <button
              type="button"
              onClick={() => setQuery('')}
              className="rounded px-1.5 py-0.5 text-[11px] text-[var(--accent-text)] hover:bg-[var(--hover-tint)]"
            >
              清空搜索
            </button>
          </p>
        )}
        {focus && (
          <button
            type="button"
            onClick={() => { setFocus(null); yawTarget.current = null; }}
            className="pointer-events-auto mt-2 inline-flex items-center gap-2 rounded-full bg-[var(--accent)]/12 px-3 py-1 text-[11px] text-[var(--fg)]"
          >
            <span data-testid="legion-3d-focus">聚焦：{(() => {
              const node = layout.nodes.find(n => n.id === focus);
              if (!node) return '部门';
              // 与 2D 同口径：聚焦/演示时一并报出人数与直属下级。
              const children = layout.nodes.filter(n => n.parentId === node.id && n.kind === 'group').length;
              return `${node.label} · ${node.memberCount} 人 · 下级 ${children}`;
            })()}</span>
            {/* 聚焦路径：深链/巡礼走到下一层部门时，观众需要知道它挂在哪条链上。 */}
            <span data-testid="legion-3d-focus-path" className="text-[11px] text-[var(--fg-dim)]">
              {(() => {
                const node = layout.nodes.find(n => n.id === focus);
                if (!node || node.kind !== 'group') return '';
                const byId = new Map(layout.nodes.map(n => [n.id, n]));
                const chain: string[] = [];
                for (let cur = node.parentId ? byId.get(node.parentId) : undefined; cur && cur.kind !== 'core'; cur = cur.parentId ? byId.get(cur.parentId) : undefined) {
                  chain.unshift(cur.label);
                }
                // 顶层部门没有上级：路径就是它自己，和胶囊开头的名字重复
                // （实拍显示成「聚焦：平台 · 1人 · 下级 0 · 平台」）。
                if (!chain.length) return '';
                chain.push(node.label);
                return chain.join(' / ');
              })()}
            </span>
            <span aria-hidden>✕</span>
          </button>
        )}
        {focusMissing && (
          <p role="status" data-testid="legion-3d-focus-missing"
            className="pointer-events-auto mt-2 inline-flex items-center gap-2 rounded-full bg-[var(--danger)]/10 px-3 py-1 text-[11px] text-[var(--danger)]">
            找不到部门「{focusMissing}」——可能已重命名或删除
            <button type="button" onClick={() => setFocusMissing(null)} aria-label="忽略聚焦提示"
              className="text-[var(--fg-muted)] hover:text-[var(--fg)]">✕</button>
          </p>
        )}
        {!loading && layout.stats.people === 0 && layout.stats.groups > 0 && (
          <p role="status" className="mt-1 text-[11px] text-[var(--fg-muted)]" data-testid="legion-3d-empty-members">
            已有 {layout.stats.groups} 个部门，还没有成员加入 —— 成员绑定 Agent 后会自动出现在环上。
            <span className="text-[var(--fg-dim)]">绑定在客户端完成；本页会自动刷新，不用手动重载。</span>
          </p>
        )}
        {hierarchy.data === null && (
          <p className="mt-1 text-[11px] text-[var(--fg-muted)]">
            当前 Hub 没有部门树接口，按部门名扁平分组（升级 Hub 后自动分层次）。
          </p>
        )}
      </div>

      <div
        ref={toolbarRef}
        data-testid="legion-3d-toolbar"
        // 窄屏单行横向滚动：两行工具条会占掉约 90px 高度（实测 390 下顶部合计 ~300px，
        // 视口的 35%），收成一行可以多给画布 ~50px，且不隐藏任何功能。
        // flex 子项默认会收缩：只写 nowrap 会把按钮压到 48px、标签折成两行（实拍）。
        // 用 [&>*]:shrink-0 保持自然宽度，整行横向滚动。
        className="pointer-events-auto flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-0.5 [&>*]:shrink-0 sm:flex-wrap sm:justify-end sm:gap-1 sm:overflow-visible sm:pb-0"
        onKeyDown={e => {
          // Enter activates the focused control, even when a node is selected.
          if (e.key === 'Enter') e.stopPropagation();
        }}
      >
        <button
          type="button"
          onClick={() => { if (!reducedMotion) setSpin(v => !v); }}
          aria-pressed={spin && !reducedMotion}
          aria-disabled={reducedMotion}
          data-testid="legion-3d-spin"
          className={`max-sm:order-last rounded-lg px-2.5 py-1.5 text-xs transition-colors ${spin && !reducedMotion ? 'bg-[var(--accent)]/15 text-[var(--accent-text)]' : 'text-[var(--fg-muted)] hover:bg-[var(--hover-tint)] hover:text-[var(--fg)]'}`}
        >
          {reducedMotion ? '自转静止' : spin ? '自转中' : '自转已停'}
        </button>
        <button
          type="button"
          onClick={() => { if (!reducedMotion) setFlow(v => !v); }}
          aria-pressed={flow && !reducedMotion}
          aria-disabled={reducedMotion}
          title="光流仅示意组织连接，不表示节点在线或任务运行；系统减少动态效果时保持静止"
          data-testid="legion-3d-flow"
          className={`min-h-11 rounded-lg px-2.5 py-1.5 text-xs transition-colors sm:min-h-0 ${flow && !reducedMotion ? 'bg-[var(--accent)]/15 text-[var(--accent-text)]' : 'text-[var(--fg-muted)] hover:bg-[var(--hover-tint)]'} focus-visible:outline-2 focus-visible:outline-[var(--accent-text)] max-sm:order-last`}
        >
          {reducedMotion ? '光流静止' : flow ? '光流开启' : '光流暂停'}
        </button>
        <button
          type="button"
          onClick={resetView}
          className="max-sm:order-last rounded-lg px-2.5 py-1.5 text-xs text-[var(--fg-muted)] hover:bg-[var(--hover-tint)] hover:text-[var(--fg)]"
        >
          重置视角
        </button>
        <button
          type="button"
          data-testid="legion-3d-pitch-preset"
          onClick={() => applyPitchPreset(pitchMode === 'deep' ? 'readable' : 'deep')}
          title="俯角预设：49°（更立体、环略压扁）/ 43°（更清楚、标签更宽松）。选择会记住在本机"
          className="max-sm:order-last rounded-lg px-2.5 py-1.5 text-xs text-[var(--fg-muted)] hover:bg-[var(--hover-tint)] hover:text-[var(--fg)]"
        >
          俯角：{pitchMode === 'deep' ? '49°' : '43°'}
        </button>
        {coreMode && (
          <button
            type="button"
            data-testid="legion-3d-core-mode"
            onClick={cycleCoreMode}
            title="中心区四方案：环（部门刻度环，默认）/ 大（核心放大 1.6× + 规模数字）/ 混合（大核心 + 刻度环）/ 无（干净核心）。切换会重载场景，视角参数保留在 URL 上"
            className="max-sm:order-last rounded-lg px-2.5 py-1.5 text-xs text-[var(--fg-muted)] hover:bg-[var(--hover-tint)] hover:text-[var(--fg)]"
          >
            核心：{coreMode === 'ticks' ? '环' : coreMode === 'big' ? '大' : coreMode === 'both' ? '混合' : '无'}
          </button>
        )}
        <button
          type="button"
          data-testid="legion-3d-copy-view"
          onClick={() => void copyViewLink()}
          className="max-sm:order-last rounded-lg px-2.5 py-1.5 text-xs text-[var(--fg-muted)] hover:bg-[var(--hover-tint)] hover:text-[var(--fg)]"
        >
          复制视角链接
        </button>
        {shareInfo && (
          <span role="status" data-testid="legion-3d-share-info" className="text-[11px] text-[var(--fg-muted)]">{shareInfo}</span>
        )}
        <button
          type="button"
          onClick={togglePresenting}
          aria-pressed={presenting}
          title="隐藏界面、鼠标与悬浮提示，匀速环绕；按 Esc 退出"
          data-testid="legion-3d-present"
          className={`rounded-lg px-2.5 py-1.5 text-xs transition-colors sm:px-2 ${presenting ? 'bg-[var(--accent)]/15 text-[var(--accent-text)]' : 'text-[var(--fg-muted)] hover:bg-[var(--hover-tint)] hover:text-[var(--fg)]'}`}
        >
          演示模式
        </button>
        <button
          type="button"
          onClick={() => {
            setToolsOpen(false);
            setListOpen(v => {
              const next = !v;
              // 收起列表时清掉层级预览：角标不能留在屏幕上却没有对应来源。
              if (!next) applyDepthPreview(null);
              if (next) requestAnimationFrame(() => listRef.current?.querySelector<HTMLElement>('[role="option"]')?.focus());
              return next;
            });
          }}
          aria-expanded={listOpen}
          aria-controls="legion-3d-node-list"
          data-testid="legion-3d-list-toggle"
          className="rounded-lg px-2.5 py-1.5 text-xs text-[var(--fg-muted)] hover:bg-[var(--hover-tint)] hover:text-[var(--fg)]"
        >
          {listOpen ? '收起列表' : '节点列表'}
        </button>
        <button
          ref={toolsToggleRef}
          type="button"
          onClick={() => { setToolsOpen(v => !v); setListOpen(false); }}
          aria-expanded={toolsOpen}
          aria-controls="legion-3d-more-tools"
          data-testid="legion-3d-tools-toggle"
          className="rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)]/85 px-2.5 py-1.5 text-xs text-[var(--fg)] hover:bg-[var(--hover-tint)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] min-[1600px]:hidden"
        >
          {toolsOpen ? '收起操作' : '更多操作'}
        </button>
        <div
          id="legion-3d-more-tools"
          role="group"
          aria-label="更多军团操作"
          data-testid="legion-3d-more-tools"
          className={`${toolsOpen ? 'grid' : 'hidden'} basis-full grid-cols-3 gap-1.5 rounded-2xl border border-[var(--border)] bg-[var(--bg-secondary)]/95 p-1.5 min-[1600px]:contents`}
        >
        <button
          type="button"
          onClick={toggleFullscreen}
          aria-pressed={isFullscreen}
          aria-label={isFullscreen ? '退出全屏' : '全屏查看'}
          data-testid="legion-3d-fullscreen"
          className={`rounded-lg px-2.5 py-1.5 text-xs transition-colors sm:px-2 ${isFullscreen ? 'bg-[var(--accent)]/15 text-[var(--accent-text)]' : 'text-[var(--fg-muted)] hover:bg-[var(--hover-tint)] hover:text-[var(--fg)]'}`}
        >
          {isFullscreen ? '退出全屏' : '全屏'}
        </button>
        <button
          type="button"
          onClick={() => { setToolsOpen(false); setCleanView(true); wrapRef.current?.focus(); }}
          aria-pressed={cleanView}
          aria-label={cleanView ? '恢复界面' : '净屏（隐藏界面）'}
          data-testid="legion-3d-clean"
          className={`rounded-lg px-2.5 py-1.5 text-xs transition-colors sm:px-2 ${cleanView ? 'bg-[var(--accent)]/15 text-[var(--accent-text)]' : 'text-[var(--fg-muted)] hover:bg-[var(--hover-tint)] hover:text-[var(--fg)]'}`}
        >
          {cleanView ? '恢复界面' : '净屏'}
        </button>
        {/* `.649`：`?assemble=1` 从"只有链接才知道"变成可点开关。默认仍是关闭，
            用户的显式选择存 localStorage，下次进入沿用（链接参数优先）。 */}
        <button
          type="button"
          onClick={() => {
            setLookLight(next => {
              const on = !next;
              LINK_BOOST = on ? NARROW_LINK_BOOST : 1;
              try { window.localStorage.setItem('legion3d-look-light', on ? '1' : '0'); } catch { /* ignore */ }
              return on;
            });
          }}
          aria-pressed={lookLight}
          aria-label={lookLight ? '关闭骨架提亮' : '开启骨架提亮（连线更亮，暗场里更容易读出层级）'}
          data-testid="legion-3d-looklight-toggle"
          className={`rounded-lg px-2.5 py-1.5 text-xs transition-colors sm:px-2 ${lookLight ? 'bg-[var(--accent)]/15 text-[var(--accent-text)]' : 'text-[var(--fg-muted)] hover:bg-[var(--hover-tint)] hover:text-[var(--fg)]'}`}
        >
          {lookLight ? '骨架提亮开' : '骨架提亮关'}
        </button>
        <button
          type="button"
          onClick={() => {
            setAssembleOn(next => {
              try { window.localStorage.setItem('legion3d-assemble', next ? '0' : '1'); } catch { /* ignore */ }
              return !next;
            });
          }}
          aria-pressed={assembleOn}
          aria-label={assembleOn ? '关闭编队衔接态' : '开启编队衔接态（数据到达前的「正在编队」提示）'}
          data-testid="legion-3d-assemble-toggle"
          className={`rounded-lg px-2.5 py-1.5 text-xs transition-colors sm:px-2 ${assembleOn ? 'bg-[var(--accent)]/15 text-[var(--accent-text)]' : 'text-[var(--fg-muted)] hover:bg-[var(--hover-tint)] hover:text-[var(--fg)]'}`}
        >
          {assembleOn ? '编队衔接开' : '编队衔接关'}
        </button>
        <button
          type="button"
          onClick={startCapture}
          disabled={capturing}
          title={`录制一圈 16 秒，导出 ${exportHigh ? '1920×1080' : '1280×720'} 无缝循环视频`}
          data-testid="legion-3d-record"
          className="rounded-lg px-2.5 py-1.5 text-xs text-[var(--fg-muted)] transition-colors hover:bg-[var(--hover-tint)] hover:text-[var(--fg)] disabled:opacity-60 sm:px-2"
        >
          {capturing ? `录屏 ${Math.round(captureProgress * 100)}%` : '导出循环'}
        </button>
        <label
          title="默认 720p（PPT 最稳）；1080p 仅用于其他场合"
          className="flex items-center gap-1 rounded-lg px-1.5 py-1.5 text-[11px] text-[var(--fg-muted)]"
        >
          <input
            type="checkbox"
            checked={exportHigh}
            disabled={capturing}
            onChange={event => setExportHigh(event.target.checked)}
            data-testid="legion-3d-export-1080"
            aria-label="导出 1080p（默认 720p）"
            className="h-3.5 w-3.5 accent-[var(--hl)]"
          />
          <span className="min-[1600px]:hidden">1080p</span>
        </label>
        <button
          type="button"
          onClick={exportPng}
          disabled={exporting}
          data-testid="legion-3d-export"
          className="rounded-lg bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs text-[var(--fg)] hover:bg-[var(--hover-tint)] disabled:opacity-50 sm:px-2"
        >
          {exporting ? '导出中…' : '导出 PNG'}
        </button>
        <Link
          href="/legion/plaza"
          className="flex min-h-11 items-center justify-center rounded-lg px-2.5 py-1.5 text-xs text-[var(--fg-muted)] hover:bg-[var(--hover-tint)] hover:text-[var(--fg)] sm:min-h-0"
        >
          平台视角
        </Link>
        <p className="col-span-3 px-2 py-1 text-[11px] text-[var(--fg-muted)] min-[1600px]:hidden">净屏后轻点画布恢复，也可按 Esc。</p>
        </div>
        <Link
          href={focus ? `/legion?focus=${encodeURIComponent(layout.nodes.find(n => n.id === focus)?.label || '')}` : '/legion'}
          data-testid="legion-3d-2d"
          // `.544`：桌面端 1440/1280/1024 下工具栏放不下 13 个控件会换行，
          // 2D 视图作为最后一个子项会单独掉到第二行、贴在最右边 —— 实拍看起来像一个孤立的浮动胶囊
          // （`.543` 截图误读为"被裁切"，实际几何 right=1424 < 1440，没裁，是真换行）。
          // 用 xl:order-first（≥1280）让它排到同一换行流最左端，不再单独成行；
          // 1024 保持行尾 —— 那里本来就要两行，硬前置会把一个控件挤到第三行（实测 [8,5,1]）。
          className="absolute right-0 top-0 flex min-h-11 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)]/85 px-2.5 py-1.5 text-xs text-[var(--fg-muted)] hover:bg-[var(--hover-tint)] hover:text-[var(--fg)] sm:static sm:min-h-0 xl:order-first sm:border-0 sm:bg-transparent"
        >
          2D 视图
        </Link>
      </div>
      </div>

      {helpOpen && (
        <div
          ref={helpRef}
          role="dialog"
          aria-modal="true"
          aria-label="键盘快捷键"
          data-testid="legion-3d-help"
          tabIndex={-1}
          className="absolute inset-0 z-20 flex items-center justify-center bg-[var(--bg)]/70 p-4"
          onClick={() => setHelpOpen(false)}
        >
          <div className="w-full max-w-sm rounded-2xl bg-[var(--bg-secondary)] p-4 text-sm text-[var(--fg)]" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">键盘快捷键</h2>
              <button type="button" onClick={() => setHelpOpen(false)} aria-label="关闭" className="rounded px-1.5 py-0.5 text-xs text-[var(--fg-muted)] hover:bg-[var(--hover-tint)] relative before:absolute before:inset-y-[-10px] before:inset-x-[-8px] before:content-['']">✕</button>
            </div>
            <dl className="mt-3 space-y-1.5 text-xs text-[var(--fg-muted)]">
              {[
                ['/ 或 Ctrl/⌘+K', '搜索军团成员'],
                ['拖动 / 方向键', '旋转视角'],
                ['滚轮 / 双指 / + -', '缩放'],
                ['点节点', '看详情'],
                ['双击节点 / 回车', 'Agent 页内对话，成员/部门进入列表'],
                ['列表内 ↑ ↓', '移动选中项；回车只选中'],
                ['双击空白', '复位视角'],
                ['? ', '打开/关闭这张表'],
                ['Esc', '先清搜索，再取消选中'],
                ['R', '重置视角'],
                ['F', '全屏演示（再按退出）'],
                ['净屏', '隐藏全部界面（轻点画布或 Esc 恢复）'],
              ].map(([k, v]) => (
                <div key={k} className="flex gap-3">
                  <dt className="w-32 shrink-0 font-mono text-[var(--fg)]">{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      )}

      {exportError && (
        <div className="absolute left-1/2 top-16 -translate-x-1/2 rounded-lg bg-[var(--danger)]/12 px-3 py-1.5 text-xs text-[var(--danger)]">
          导出失败：{exportError}
        </div>
      )}

      {/* 底部左：图例与操作提示 */}
      <div ref={footerRef} className={`pointer-events-none absolute bottom-4 left-4 space-y-1 text-[11px] text-[var(--fg-dim)] ${cleanView ? 'invisible' : 'visible'} ${selectedNode ? 'hidden sm:block' : ''} [@media(max-height:420px)]:hidden`}>
        <div className={tightHeight ? "flex flex-nowrap items-center gap-x-2 overflow-x-auto" : "flex flex-wrap items-center gap-x-3 gap-y-1"}>
          {/* 图例即筛选：点一下只看这个状态，再点取消（Esc 也能清）。 */}
          {([
            ['working', '运行中', 'var(--success)'],
            ['idle', '空闲', 'var(--fg-muted)'],
            ['blocked', '阻塞', 'var(--warning)'],
            ['error', '错误', 'var(--danger)'],
            ['offline', '未上报', 'var(--fg-dim)'],
          ] as const).map(([key, label, color]) => {
            const active = statusOnly === key;
            return (
              /* 触控命中区：外观只有 21px 高（底部图例要紧凑），但手机拇指点不准。
                 用与 HealthBanner 相同的做法 —— 透明 ::before 撑开 ±4px/±3px，
                 命中高度 21 → 29px（越过 WCAG 2.2 SC 2.5.8 的 24px），像素外观不变。
                 水平只扩 3px：相邻药丸间距 12px，不会互相吞掉点击。 */
              <button
                key={key}
                type="button"
                onClick={() => setStatusOnly(active ? null : key)}
                aria-pressed={active}
                data-testid={`legion-3d-filter-${key}`}
                className={`pointer-events-auto inline-flex relative items-center gap-1.5 rounded px-1 py-0.5 transition-colors before:absolute before:inset-y-[-4px] before:inset-x-[-3px] before:content-[''] ${active ? 'bg-[var(--accent)]/15 text-[var(--fg)]' : 'hover:bg-[var(--hover-tint)] hover:text-[var(--fg)]'}`}
              >
                <span aria-hidden className="h-1.5 w-1.5 rounded-full" style={{ background: color }} />
                {label}
                <span className="tabular-nums text-[var(--fg-dim)]">{agentsKnown ? statusCounts[key] : '—'}</span>
              </button>
            );
          })}
        </div>
        {tightHeight ? (
          <p className="truncate">缩放 {zoomPct}% · 双击 Agent 对话</p>
        ) : (
          <>
            {/* 桌面：完整两段提示 */}
            <p className="max-sm:hidden">拖动环绕 · 滚轮或双指缩放（当前 {zoomPct}%）· 双击 Agent 对话 · ⌘K 全局搜索 · 回车打开选中 · R 重置</p>
          {flowLive && (
            <p data-testid="legion-3d-flow-live-note" className="max-sm:hidden text-[var(--fg-muted)]">
              活流：近 10 分钟 {taskFlow.edges.length} 对派活
              {taskFlow.truncated ? ` · ≥${taskFlow.total} 条（单次上限 200，可能不全）` : ` · ${taskFlow.total} 条任务`}
              {taskFlow.edges.some(e => !e.from) ? ' · 核心→X = 定时/系统派活' : ''}
            </p>
          )}
            <p className="max-sm:hidden text-[var(--fg-muted)]">
              光流示意组织连接，节点状态以图例为准。
              部门名在静息时可能留白（避免挤在一起），<strong>悬停该部门或选中它会立即显示名字</strong> —— 看不到名字不代表没有这个部门。
            </p>
            {/* `.584` 手机：默认只留一行提示，说明收进「更多说明」，把画布高度还给 3D 图
                （390×844 实测提示区占 ~150px；折叠后画布约多 90px） */}
            <details className="sm:hidden">
              <summary className="cursor-pointer truncate text-[var(--fg-muted)]">
                拖动环绕 · 双指缩放（当前 {zoomPct}%）· 双击对话 —— 更多说明
              </summary>
              <p className="mt-1">滚轮或双指缩放 · ⌘K 全局搜索 · 回车打开选中 · R 重置</p>
              <p className="mt-1 text-[var(--fg-muted)]">
                光流示意组织连接，节点状态以图例为准；部门名在静息时可能留白，点按该部门会立即显示名字。
              </p>
            </details>
          </>
        )}
      </div>

      {/* 键盘/读屏的节点列表：canvas 不可 Tab，靠这张列表选节点 */}
      {listOpen && (
        <div
          ref={listRef}
          id="legion-3d-node-list"
          role="listbox"
          aria-label="军团节点（方向键/Tab 浏览，回车选中）"
          onKeyDown={(e) => {
            // 列表内方向键移动焦点（标准 listbox 行为），避免几十次 Tab。
            if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
            const items = [...(e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('[role="option"]')];
            const i = items.indexOf(document.activeElement as HTMLElement);
            const next = items[Math.min(items.length - 1, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1)))];
            if (next) { e.preventDefault(); next.focus(); }
          }}
          data-testid="legion-3d-node-list"
          style={{ maxHeight: 'min(52vh, calc(100% - var(--legion-list-top, 11rem) - 12px))' }}
          className={`absolute left-3 top-[var(--legion-list-top,11rem)] z-10 w-64 overflow-y-auto rounded-2xl bg-[var(--bg-secondary)]/96 p-1.5 text-xs shadow-lg backdrop-blur sm:block ${cleanView ? 'invisible' : 'visible'} ${listOpen ? 'block' : 'hidden'}`}
        >
          <label className="mb-1 flex items-center gap-1.5 rounded px-1.5 py-1 text-[11px] text-[var(--fg-muted)]">
            <input
              type="checkbox"
              data-testid="legion-3d-list-depts-only"
              checked={listDeptsOnly}
              onChange={e => toggleDeptsOnly(e.target.checked)}
              className="h-3 w-3"
            />
            只列部门与圆心
          </label>
          {(() => {
            const baseAll = layout.nodes
              // 小网络里把 Agent 也列出来：键盘用户才可以直接走到 Agent 详情页。
              .filter(n => n.kind === 'core' || n.kind === 'group' || layout.stats.people <= LEGION_LABEL_PEOPLE)
              .filter(n => !listDeptsOnly || n.kind === 'core' || n.kind === 'group');
            const qAll = query.trim().toLowerCase();
            const shownAll = qAll ? baseAll.filter(n => (n.label || '').toLowerCase().includes(qAll)) : baseAll;
            if (shownAll.length > 0) return null;
            // 与 2D 同口径：空列表要说清是搜索没命中，还是被「只列部门」挡住了。
            return (
              <p data-testid="legion-3d-list-empty-hint" className="px-2 py-2 text-[11px] leading-relaxed text-[var(--fg-muted)]">
                {listDeptsOnly ? '当前只列部门，可能被这个筛选挡住了。' : '没有匹配的节点。'}
                {listDeptsOnly && (
                  <button type="button" onClick={() => toggleDeptsOnly(false)} className="ml-1 underline hover:text-[var(--fg)]">
                    取消只列部门
                  </button>
                )}
              </p>
            );
          })()}
          {(() => {
            const base = layout.nodes
              .filter(n => n.kind === 'core' || n.kind === 'group' || layout.stats.people <= LEGION_LABEL_PEOPLE)
              .filter(n => !listDeptsOnly || n.kind === 'core' || n.kind === 'group');
            const q = query.trim().toLowerCase();
            return q ? base.filter(n => (n.label || '').toLowerCase().includes(q)) : base;
          })().map(n => (
              <button
                key={n.id}
                type="button"
                role="option"
                aria-selected={selected === n.id}
                data-selected={selected === n.id ? 'true' : undefined}
                onFocus={e => {
                  applyDepthPreview(n.kind === 'group' ? Math.max(1, n.depth ?? 1) : null);
                  // 列表有最大高度：方向键往下走时，焦点会跑到看不见的地方。
                  // 滚动到可见（nearest 不会把整页带动）。
                  e.currentTarget.scrollIntoView({ block: 'nearest' });
                }}
                onMouseEnter={() => applyDepthPreview(n.kind === 'group' ? Math.max(1, n.depth ?? 1) : null)}
                onBlur={() => applyDepthPreview(null)}
                ref={el => { if (selected === n.id && el) el.scrollIntoView({ block: 'nearest' }); }}
                onClick={() => {
                  // 已经选中过 → 再点一次就是打开（与「回车两次」一致）
                  if (selected === n.id) openNode(n);
                  else pickNode(n);
                }}
                className={`flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--hl)] focus-visible:outline-offset-1 ${
                  selected === n.id
                    ? 'bg-[var(--accent)]/15 text-[var(--accent-text)]'
                    : 'text-[var(--fg-muted)] hover:bg-[var(--hover-tint)] hover:text-[var(--fg)]'
                }`}
              >
                <span className="w-8 shrink-0 text-[11px] text-[var(--fg-dim)]">{KIND_LABEL[n.kind]}</span>
                <span className="truncate">{n.label}</span>
                {/* 列表里直接给规模：挑部门时不必先点开看详情，也免得「平台」和「平台2组」看起来一样大。 */}
                <span className="ml-auto shrink-0 tabular-nums text-[11px] text-[var(--fg-dim)]" data-testid={`legion-3d-list-facts-${n.id}`}>
                  {n.kind === 'group'
                    ? `${n.memberCount} 人 · ${layout.nodes.filter(x => x.parentId === n.id && x.kind === 'group').length} 下级`
                    : n.kind === 'core'
                      ? ''
                      : `${n.agentCount} Agent`}
                </span>
              </button>
            ))}
          {layout.stats.people > LEGION_LABEL_PEOPLE && (
            <p className="px-2 py-1 text-[11px] text-[var(--fg-dim)]">成员超过 60，列表只列部门与核心（避免上百个 Tab 停点）；找成员请用搜索或点画布。</p>
          )}
        </div>
      )}

      {/* 大网络提示：节点多时给一条可关掉的建议，不挡图 */}
      {!hintDismissed && layout.nodes.length > 120 && (
        <div className={`pointer-events-auto absolute bottom-16 left-1/2 max-w-[94vw] -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-lg bg-[var(--bg-secondary)]/92 px-3 py-0 text-[11px] sm:py-1 text-[var(--fg-muted)] backdrop-blur sm:bottom-24 ${selectedNode || cleanView ? 'hidden' : 'hidden sm:flex'} [@media(max-height:420px)]:hidden`} data-testid="legion-3d-scale-hint">
          <span>规模较大 · {layout.nodes.length} 节点 · 试试搜索或部门聚焦</span>
          <button
            type="button"
            onClick={() => {
              setHintDismissed(true);
              try { sessionStorage.setItem('legion3d-hint-dismissed', '1'); } catch {}
            }}
            aria-label="关闭提示"
            className="shrink-0 rounded px-1 text-[var(--fg-dim)] hover:bg-[var(--hover-tint)] hover:text-[var(--fg)] relative before:absolute before:inset-y-[-10px] before:inset-x-[-8px] before:content-['']"
          >
            ✕
          </button>
        </div>
      )}

      {/* 选中节点详情 */}
      {selectedNode && (
        <div
          data-testid="legion-3d-detail"
          // 详情面板暴露"当前选中了谁"：探针此前只能靠标题文本比对，遇到同名节点/面包屑就会误判
          // （实测 3D 点选准确率因此量不出来：4%→8% 都是识别错误，不是命中错误）。
          data-node-id={selected ?? ''}
          role="status"
          aria-live="polite"
          className={`absolute inset-x-3 bottom-3 rounded-2xl bg-[var(--bg-secondary)]/95 p-3 backdrop-blur sm:inset-x-auto sm:right-4 sm:bottom-4 sm:w-72 ${cleanView ? 'invisible' : 'visible'} ${listOpen || toolsOpen ? 'hidden sm:block' : 'block'}`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] text-[var(--fg-dim)]">{KIND_LABEL[selectedNode.kind]}{path.length > 0 ? ` · ${path.join(' / ')}` : ''}</p>
              <div className="mt-0.5 flex items-start gap-2">
                <p className="min-w-0 flex-1 [overflow-wrap:anywhere] text-sm font-semibold text-[var(--fg)]">{selectedNode.label}</p>
                <button
                  type="button"
                  onClick={() => {
                    // 复制的是「能直接发人的地址」，不是光秃秃一个名字 ——
                    // 收到链接的人打开就落在同一个节点上（?node= 由本页读取）。
                    const params = new URLSearchParams(window.location.search);
                    params.set('node', selectedNode.label);
                    const share = `${window.location.origin}${window.location.pathname}?${params.toString()}`;
                    void navigator.clipboard?.writeText(share).then(() => {
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1200);
                    }).catch(() => {});
                  }}
                  className="shrink-0 rounded px-1.5 py-0.5 text-[11px] text-[var(--fg-muted)] hover:bg-[var(--hover-tint)] hover:text-[var(--fg)]"
                  aria-label={`复制 ${selectedNode.label} 的分享链接`}
                  data-testid="legion-3d-copy"
                >
                  {copied ? '已复制' : '复制链接'}
                </button>
              </div>
              {selectedNode.kind === 'group' && (
                <p className="mt-1 text-[11px] text-[var(--fg-muted)]">
                  {selectedNode.leader ? `负责人 ${selectedNode.leader} · ` : '未设负责人 · '}
                  {selectedNode.memberCount} 人（含下级） · {selectedNode.agentCount} Agent · 第 {selectedNode.depth} 层
                </p>
              )}
              {selectedNode.kind === 'person' && (
                <p className="mt-1 text-[11px] text-[var(--fg-muted)]">名下 {selectedNode.agentCount} 个 Agent</p>
              )}
              {selectedNode.kind === 'agent' && (
                <p className="mt-1 text-[11px] text-[var(--fg-muted)]">
                  {statusByAlias.get(selectedNode.label) ?? '未上报状态'}
                </p>
              )}
              {selectedNode.kind === 'core' && (
                <p className="mt-1 text-[11px] text-[var(--fg-muted)]">
                  {layout.stats.people} 名成员 · {layout.stats.agents} 个 Agent
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                // 详情面板会整体卸载；不接管焦点就掉回 body，键盘用户凭空消失。
                // 回到画布（tabIndex=-1，键盘仍可继续环绕/缩放）。
                restoreFocusAfterUnmount(() => canvasRef.current);
                setSelected(null);
              }}
              aria-label="关闭详情"
              className="shrink-0 rounded px-1.5 py-0.5 text-xs text-[var(--fg-dim)] hover:bg-[var(--hover-tint)] hover:text-[var(--fg)] relative before:absolute before:inset-y-[-10px] before:inset-x-[-8px] before:content-['']"
            >
              ✕
            </button>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
            {selectedNode.kind !== 'group' && ancestorDept && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setFocus(ancestorDept.id);
                  if (ancestorDept.kind !== 'core') {
                    let delta = ancestorDept.angle - viewRef.current.yaw;
                    while (delta > Math.PI) delta -= Math.PI * 2;
                    while (delta < -Math.PI) delta += Math.PI * 2;
                    yawTarget.current = viewRef.current.yaw + delta;
                  }
                }}
                className="rounded-lg px-2 py-1 text-xs text-[var(--fg-muted)] hover:bg-[var(--hover-tint)] hover:text-[var(--fg)]"
              >
                聚焦所在部门
              </button>
            )}
          {selectedNode.kind === 'group' && (
            <button
              type="button"
              onClick={() => {
                const next = focus === selectedNode.id ? null : selectedNode.id;
                if (next && query) setQuery('');
                setFocus(next);
                // 聚焦时把镜头转到该部门所在的扇区（yaw = 节点角度，最短路径）。
                if (next) {
                  const target = selectedNode.angle;
                  let delta = target - viewRef.current.yaw;
                  while (delta > Math.PI) delta -= Math.PI * 2;
                  while (delta < -Math.PI) delta += Math.PI * 2;
                  yawTarget.current = viewRef.current.yaw + delta;
                } else {
                  yawTarget.current = null;
                }
              }}
              className="mt-2 mr-3 rounded-lg px-2 py-1 text-xs text-[var(--fg-muted)] hover:bg-[var(--hover-tint)] hover:text-[var(--fg)]"
            >
              {focus === selectedNode.id ? '取消聚焦' : '聚焦此部门'}
            </button>
          )}
            {selectedNode.kind === 'agent' && (
              <button type="button" onClick={() => openNode(selectedNode)} data-testid="legion-3d-chat"
                onKeyDown={e => e.stopPropagation()}
                className="min-h-11 rounded-lg px-3 text-xs text-[var(--accent-text)] hover:bg-[var(--hover-tint)]">开始对话</button>
            )}
            {(selectedNode.kind === 'person' || selectedNode.kind === 'group') && (
              <Link
                href={detailHref}
                className="inline-flex items-center gap-1 text-xs text-[var(--accent-text)] hover:underline"
              >
                在部门列表里看 →
              </Link>
            )}
          </div>
        </div>
      )}

      {chatAlias && networkReady && networkId && !fatal && (
        <LegionChat key={`${networkId}:${chatAlias}`} alias={chatAlias} networkId={networkId}
          onClose={() => { setChatAlias(null); lastInteract.current = performance.now(); }} />
      )}

      {/* 三态：只在真·空/真·错时覆盖画布，不用空态掩盖故障 */}
      {fatal === 'no-network' && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[var(--bg)]/92 px-6">
          <NetworkRequiredNotice className="pointer-events-auto max-w-md" />
        </div>
      )}
      {fatal === 'login' && (
        <div role="alert" className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[var(--bg)]/92 px-6 text-center">
          <p className="pointer-events-auto text-sm text-[var(--warning)]">
            会话已过期，<Link href="/login" className="underline">重新登录</Link> 后再看军团。
          </p>
        </div>
      )}
      {fatal === 'error' && (
        <div role="alert" className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[var(--bg)]/92 px-6">
          <div className="pointer-events-auto max-w-sm text-center">
            <p className="text-sm text-[var(--danger)]">读取军团编制失败：{readError?.message ?? '未知错误'}</p>
            <button
              type="button"
              onClick={() => { void people.mutate(); void hierarchy.mutate(); void status.mutate(); }}
              className="mt-3 rounded-lg bg-[var(--bg-elevated)] px-3 py-1.5 text-xs text-[var(--fg)] hover:bg-[var(--hover-tint)]"
            >
              重试
            </button>
          </div>
        </div>
      )}
      {isEmpty && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[var(--bg)]/92 px-6">
          <div className="pointer-events-auto"><EmptyState
            variant="nodes"
            title="军团还没有成员"
            sub="成员加入网络并绑定 Agent 后，这里会自动长出三维编制。"
            cta={{ label: '去部门列表', href: '/org' }}
          /></div>
        </div>
      )}
    </div>
  );
}
