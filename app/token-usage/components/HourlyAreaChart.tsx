'use client';

import { useId, useMemo, useState } from 'react';
import {
  buildSmoothAreaGeometry,
  formatHourBucketDisplay,
  formatTokensCompact,
  formatTokensExact,
  formatUsd,
  type TokenUsageHourlyBucket,
} from '@/app/lib/token-usage';
import { useT } from '@/app/lib/ui-lang';

interface HourlyAreaChartProps {
  hourly24h: TokenUsageHourlyBucket[] | null;
  hasHourlySeries: boolean;
}

const CHART_WIDTH = 640;
const CHART_HEIGHT = 216;
const CHART_PADDING = { top: 18, right: 16, bottom: 30, left: 46 };

export function HourlyAreaChart({ hourly24h, hasHourlySeries }: HourlyAreaChartProps) {
  const t = useT();
  const gradId = useId();
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const buckets = useMemo(() => hourly24h ?? [], [hourly24h]);
  const values = useMemo(() => buckets.map((b) => b.total_tokens), [buckets]);

  const geom = useMemo(
    () => buildSmoothAreaGeometry(values, CHART_WIDTH, CHART_HEIGHT, CHART_PADDING),
    [values],
  );

  const summary = useMemo(() => {
    let total = 0;
    let peakIdx = -1;
    let peakVal = -1;
    for (let i = 0; i < buckets.length; i++) {
      total += buckets[i].total_tokens;
      if (buckets[i].total_tokens > peakVal) {
        peakVal = buckets[i].total_tokens;
        peakIdx = i;
      }
    }
    return {
      total,
      peakIdx,
      peakBucket: peakIdx >= 0 ? buckets[peakIdx] : null,
    };
  }, [buckets]);

  const activeIdx =
    hoveredIdx !== null && hoveredIdx >= 0 && hoveredIdx < buckets.length
      ? hoveredIdx
      : null;
  const activeBucket = activeIdx !== null ? buckets[activeIdx] : null;
  const activePoint = activeIdx !== null ? geom.points[activeIdx] : null;
  const activeDisplay = activeBucket ? formatHourBucketDisplay(activeBucket.hour) : null;

  const xTickIndices = useMemo(() => {
    if (buckets.length <= 1) return buckets.length === 1 ? [0] : [];
    const last = buckets.length - 1;
    const step = Math.max(1, Math.round(last / 4));
    const set = new Set<number>([0, last]);
    for (let i = step; i < last; i += step) {
      if (last - i >= Math.ceil(step / 2)) set.add(i);
    }
    return [...set].sort((a, b) => a - b);
  }, [buckets.length]);

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!geom.points.length) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const svgX = ((e.clientX - rect.left) / rect.width) * CHART_WIDTH;
    let nearest = 0;
    let bestDist = Infinity;
    for (let i = 0; i < geom.points.length; i++) {
      const d = Math.abs(geom.points[i].x - svgX);
      if (d < bestDist) {
        bestDist = d;
        nearest = i;
      }
    }
    setHoveredIdx(nearest);
  };

  return (
    <section
      aria-label={t('24 小时用量趋势', '24h Token Trend')}
      data-testid="token-usage-hourly-card"
      className="tok-card flex flex-col justify-between rounded-2xl p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold tracking-tight text-[var(--fg)]">
              {t('24 小时用量曲线', '24h Usage Curve')}
            </h2>
            <span className="rounded-full bg-[var(--tok-mint-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--tok-mint-text)]">
              {t('按小时', 'Hourly')}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-[var(--fg-dim)]">
            {t('每小时 Input + Output 消耗趋势（已转为本地时间）', 'Hourly Input + Output trend in local time')}
          </p>
        </div>

        {hasHourlySeries && buckets.length > 0 && (
          <div className="text-right">
            <div className="text-xs text-[var(--fg-dim)]">
              {activeDisplay
                ? activeDisplay.fullLabel
                : t('近 24 小时合计', 'Last 24h Total')}
            </div>
            <div className="mt-0.5 font-mono text-base font-semibold tabular-nums text-[var(--fg)]">
              {activeBucket
                ? formatTokensCompact(activeBucket.total_tokens)
                : formatTokensCompact(summary.total)}
              <span className="ml-1.5 text-xs font-normal text-[var(--fg-muted)]">
                tokens
              </span>
            </div>
          </div>
        )}
      </div>

      {!hasHourlySeries ? (
        <div
          data-testid="hourly-upgrade-notice"
          className="mt-4 flex min-h-48 flex-col items-center justify-center rounded-xl border border-dashed border-[var(--border)] bg-[var(--bg)] px-4 py-8 text-center"
        >
          <svg
            className="h-7 w-7 text-[var(--fg-dim)]"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={1.5}
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M3 17l5-5 4 3 6-7 3 2M3 20h18"
            />
          </svg>
          <p className="mt-2.5 text-sm font-medium text-[var(--fg)]">
            {t('待 Hub 升级后启用趋势图', 'Trend chart available after Hub upgrade')}
          </p>
          <p className="mt-1 max-w-sm text-xs text-[var(--fg-muted)]">
            {t(
              '当前 Hub 尚未返回 hourly_24h 小时序列，上方总览与下方节点排行已自动基于现有数据展示。',
              'This Hub does not return hourly_24h yet. Summary KPIs and node rankings remain available.',
            )}
          </p>
        </div>
      ) : buckets.length === 0 ? (
        <div className="mt-4 flex min-h-48 items-center justify-center rounded-xl bg-[var(--bg)] px-4 py-8 text-xs text-[var(--fg-muted)]">
          {t('暂无 24 小时分时数据', 'No 24h hourly buckets available')}
        </div>
      ) : (
        <div className="mt-3">
          <div className="relative w-full overflow-hidden">
            <svg
              viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
              className="h-auto w-full select-none overflow-visible"
              role="img"
              aria-label={t('近 24 小时 Token 用量平滑面积曲线图', '24-hour smooth area chart of token usage')}
              onPointerMove={handlePointerMove}
              onPointerLeave={() => setHoveredIdx(null)}
            >
              <defs>
                <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--tok-area-top)" />
                  <stop offset="100%" stopColor="var(--tok-area-bottom)" />
                </linearGradient>
              </defs>

              {/* Subtle horizontal gridlines & Y ticks */}
              {geom.yTicks.map((tick, i) => (
                <g key={i}>
                  <line
                    x1={CHART_PADDING.left}
                    x2={CHART_WIDTH - CHART_PADDING.right}
                    y1={tick.y}
                    y2={tick.y}
                    stroke="var(--tok-grid)"
                    strokeWidth={1}
                    strokeDasharray={i === 0 ? undefined : '3 3'}
                  />
                  <text
                    x={CHART_PADDING.left - 8}
                    y={tick.y + 3.5}
                    textAnchor="end"
                    fill="var(--fg-dim)"
                    fontSize={10.5}
                    className="font-mono"
                  >
                    {formatTokensCompact(tick.value)}
                  </text>
                </g>
              ))}

              {/* Smooth area fill */}
              {geom.areaPath && (
                <path d={geom.areaPath} fill={`url(#${gradId})`} />
              )}

              {/* Smooth mint stroke */}
              {geom.linePath && (
                <path
                  d={geom.linePath}
                  fill="none"
                  stroke="var(--tok-mint)"
                  strokeWidth={2.25}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}

              {/* Active vertical hairline & focus dot */}
              {activePoint && (
                <g>
                  <line
                    x1={activePoint.x}
                    x2={activePoint.x}
                    y1={CHART_PADDING.top}
                    y2={geom.baselineY}
                    stroke="var(--tok-mint)"
                    strokeOpacity={0.45}
                    strokeWidth={1}
                    strokeDasharray="3 3"
                  />
                  <circle
                    cx={activePoint.x}
                    cy={activePoint.y}
                    r={6.5}
                    fill="var(--tok-mint)"
                    fillOpacity={0.18}
                  />
                  <circle
                    cx={activePoint.x}
                    cy={activePoint.y}
                    r={3.5}
                    fill="var(--tok-mint)"
                    stroke="var(--bg-secondary)"
                    strokeWidth={1.75}
                  />
                </g>
              )}

              {/* X-axis local hour labels */}
              {xTickIndices.map((idx) => {
                const pt = geom.points[idx];
                if (!pt) return null;
                const { shortTime } = formatHourBucketDisplay(buckets[idx].hour);
                return (
                  <text
                    key={idx}
                    x={pt.x}
                    y={CHART_HEIGHT - 8}
                    textAnchor={idx === 0 ? 'start' : idx === buckets.length - 1 ? 'end' : 'middle'}
                    fill="var(--fg-dim)"
                    fontSize={10.5}
                    className="font-mono"
                  >
                    {shortTime}
                  </text>
                );
              })}

              {/* Accessible keyboard/click focus targets per bucket */}
              {geom.points.map((pt, idx) => {
                const b = buckets[idx];
                const { fullLabel } = formatHourBucketDisplay(b.hour);
                const colW = buckets.length > 1
                  ? (CHART_WIDTH - CHART_PADDING.left - CHART_PADDING.right) / (buckets.length - 1)
                  : 24;
                return (
                  <rect
                    key={b.hour}
                    x={Math.max(CHART_PADDING.left, pt.x - colW / 2)}
                    y={CHART_PADDING.top}
                    width={Math.max(10, colW)}
                    height={geom.baselineY - CHART_PADDING.top}
                    fill="transparent"
                    tabIndex={0}
                    role="button"
                    aria-label={`${fullLabel}: ${formatTokensExact(b.total_tokens)} tokens`}
                    onFocus={() => setHoveredIdx(idx)}
                    onBlur={() => setHoveredIdx((curr) => (curr === idx ? null : curr))}
                  />
                );
              })}
            </svg>
          </div>

          {/* Interactive detail readout bar */}
          <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 rounded-xl bg-[var(--bg)] px-3.5 py-2 text-xs">
            {activeBucket && activeDisplay ? (
              <>
                <span className="font-mono font-medium text-[var(--fg)]">
                  {activeDisplay.fullLabel}
                </span>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono tabular-nums text-[var(--fg-muted)]">
                  <span>
                    {t('输入', 'In')} <strong className="text-[var(--fg)]">{formatTokensCompact(activeBucket.input_tokens)}</strong>
                  </span>
                  <span>
                    {t('输出', 'Out')} <strong className="text-[var(--fg)]">{formatTokensCompact(activeBucket.output_tokens)}</strong>
                  </span>
                  <span>
                    {t('缓存命中', 'Cache')} <strong className="text-[var(--tok-mint-text)]">{formatTokensCompact(activeBucket.cache_read_tokens)}</strong>
                  </span>
                  {activeBucket.cost_usd > 0 && (
                    <span>{formatUsd(activeBucket.cost_usd)}</span>
                  )}
                </div>
              </>
            ) : (
              <>
                <span className="text-[var(--fg-dim)]">
                  {t('悬停曲线查看每小时输入 / 输出 / 缓存明细', 'Hover or focus curve points for hourly breakdown')}
                </span>
                {summary.peakBucket && summary.peakBucket.total_tokens > 0 && (
                  <span className="font-mono tabular-nums text-[var(--fg-muted)]">
                    {t('峰值', 'Peak')}{' '}
                    <strong className="text-[var(--tok-mint-text)]">
                      {formatTokensCompact(summary.peakBucket.total_tokens)}
                    </strong>{' '}
                    ({formatHourBucketDisplay(summary.peakBucket.hour).shortTime})
                  </span>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
