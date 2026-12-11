'use client';

import { useMemo, useState } from 'react';
import {
  buildHeatmapGrid,
  formatTokensCompact,
  formatTokensExact,
  formatUsd,
  type HeatmapCell,
  type TokenUsageDailyBucket,
} from '@/app/lib/token-usage';
import { useT } from '@/app/lib/ui-lang';

interface DailyHeatmapWallProps {
  daily30d: TokenUsageDailyBucket[] | null;
  hasDailySeries: boolean;
}

const WEEKDAY_LABELS_ZH = ['一', '', '三', '', '五', '', '日'] as const;
const WEEKDAY_LABELS_EN = ['M', '', 'W', '', 'F', '', 'S'] as const;
const HEAT_LEVELS = [0, 1, 2, 3, 4] as const;

export function DailyHeatmapWall({ daily30d, hasDailySeries }: DailyHeatmapWallProps) {
  const t = useT();
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  const buckets = useMemo(() => daily30d ?? [], [daily30d]);
  const grid = useMemo(() => buildHeatmapGrid(buckets), [buckets]);

  const activeCell: HeatmapCell | null = useMemo(() => {
    if (!selectedDate) return null;
    for (const col of grid.columns) {
      for (const cell of col) {
        if (cell && cell.date === selectedDate) return cell;
      }
    }
    return null;
  }, [grid.columns, selectedDate]);

  const dateRange = useMemo(() => {
    if (!buckets.length) return '';
    const first = buckets[0].date.slice(5);
    const last = buckets[buckets.length - 1].date.slice(5);
    return `${first} — ${last}`;
  }, [buckets]);

  const weekdays = t('zh', 'en') === 'zh' ? WEEKDAY_LABELS_ZH : WEEKDAY_LABELS_EN;

  return (
    <section
      aria-label={t('30 天用量热力墙', '30-Day Usage Heatmap')}
      data-testid="token-usage-heatmap-card"
      className="tok-card flex flex-col justify-between rounded-2xl p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold tracking-tight text-[var(--fg)]">
              {t('30 天热力格子墙', '30-Day Activity Wall')}
            </h2>
            {hasDailySeries && dateRange && (
              <span className="font-mono text-[11px] text-[var(--fg-dim)]">
                {dateRange}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-[var(--fg-dim)]">
            {t('每日全网消耗强度与活跃上报节点数', 'Daily network token intensity and active nodes')}
          </p>
        </div>

        {/* 5-tier legend */}
        {hasDailySeries && (
          <div
            className="flex items-center gap-1 text-[11px] text-[var(--fg-dim)]"
            aria-label={t('热力图五档图例', 'Heatmap 5-level legend')}
          >
            <span>{t('少', 'Less')}</span>
            {HEAT_LEVELS.map((lvl) => (
              <span
                key={lvl}
                className={`inline-block h-3 w-3 rounded-sm tok-heat-${lvl}`}
                aria-hidden="true"
              />
            ))}
            <span>{t('多', 'More')}</span>
          </div>
        )}
      </div>

      {!hasDailySeries ? (
        <div
          data-testid="heatmap-upgrade-notice"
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
              d="M4 5h4v4H4V5zm6 0h4v4h-4V5zm6 0h4v4h-4V5zM4 11h4v4H4v-4zm6 0h4v4h-4v-4zm6 0h4v4h-4v-4z"
            />
          </svg>
          <p className="mt-2.5 text-sm font-medium text-[var(--fg)]">
            {t('待 Hub 升级后启用趋势图', 'Heatmap available after Hub upgrade')}
          </p>
          <p className="mt-1 max-w-xs text-xs text-[var(--fg-muted)]">
            {t(
              '当前 Hub 尚未返回 daily_30d 日序列，升级后将自动呈现 30 天薄荷绿热力墙。',
              'This Hub does not return daily_30d yet. The 30-day wall activates automatically once upgraded.',
            )}
          </p>
        </div>
      ) : grid.columns.length === 0 ? (
        <div className="mt-4 flex min-h-48 items-center justify-center rounded-xl bg-[var(--bg)] px-4 py-8 text-xs text-[var(--fg-muted)]">
          {t('暂无 30 天按日数据', 'No 30-day daily buckets available')}
        </div>
      ) : (
        <div className="mt-4 flex flex-col gap-3">
          {/* GitHub-style weekday × week matrix */}
          <div className="flex items-start gap-2.5">
            <div
              className="grid shrink-0 grid-rows-7 gap-1.5 pt-0.5 text-[11px] leading-none text-[var(--fg-dim)]"
              aria-hidden="true"
            >
              {weekdays.map((label, i) => (
                <span key={i} className="flex h-5 items-center justify-end pr-0.5">
                  {label}
                </span>
              ))}
            </div>

            <div
              className="grid flex-1 gap-1.5"
              style={{ gridTemplateColumns: `repeat(${grid.columns.length}, minmax(0, 1fr))` }}
              onMouseLeave={() => setSelectedDate(null)}
            >
              {grid.columns.map((col, colIdx) => (
                <div key={colIdx} className="grid grid-rows-7 gap-1.5">
                  {col.map((cell, rowIdx) => {
                    if (!cell) {
                      return (
                        <div
                          key={`pad-${colIdx}-${rowIdx}`}
                          className="aspect-square w-full"
                          aria-hidden="true"
                        />
                      );
                    }
                    const isActive = selectedDate === cell.date;
                    return (
                      <button
                        key={cell.date}
                        type="button"
                        data-testid={`heatmap-cell-${cell.date}`}
                        data-level={cell.level}
                        data-active={isActive ? 'true' : undefined}
                        className={`tok-heat-cell tok-heat-${cell.level} cursor-pointer border-0 p-0`}
                        aria-label={`${cell.date}: ${formatTokensExact(cell.bucket.total_tokens)} tokens, ${cell.bucket.active_nodes} ${t('活跃节点', 'active nodes')}`}
                        onMouseEnter={() => setSelectedDate(cell.date)}
                        onFocus={() => setSelectedDate(cell.date)}
                        onClick={() => setSelectedDate((prev) => (prev === cell.date ? null : cell.date))}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          </div>

          {/* Interactive detail readout / 30d summary footer */}
          <div className="rounded-xl bg-[var(--bg)] px-3.5 py-2.5 text-xs">
            {activeCell ? (
              <div className="flex flex-col gap-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-[var(--fg)]">
                    {activeCell.date}
                  </span>
                  <span className="rounded-full bg-[var(--tok-mint-soft)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--tok-mint-text)]">
                    {activeCell.bucket.active_nodes} {t('活跃节点', 'active nodes')}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 font-mono tabular-nums text-[var(--fg-muted)]">
                  <span>
                    {t('总量', 'Total')}{' '}
                    <strong className="text-[var(--fg)]">
                      {formatTokensExact(activeCell.bucket.total_tokens)}
                    </strong>
                  </span>
                  <span>
                    {t('输入', 'In')} {formatTokensCompact(activeCell.bucket.input_tokens)}
                  </span>
                  <span>
                    {t('输出', 'Out')} {formatTokensCompact(activeCell.bucket.output_tokens)}
                  </span>
                  <span>
                    {t('缓存', 'Cache')}{' '}
                    <span className="text-[var(--tok-mint-text)]">
                      {formatTokensCompact(activeCell.bucket.cache_read_tokens)}
                    </span>
                  </span>
                  {activeCell.bucket.cost_usd > 0 && (
                    <span>{formatUsd(activeCell.bucket.cost_usd)}</span>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 text-[var(--fg-muted)]">
                <span>
                  {t('30 天活跃', 'Active')}{' '}
                  <strong className="font-mono text-[var(--fg)]">
                    {grid.activeDays}/{buckets.length}
                  </strong>{' '}
                  {t('天', 'days')}
                </span>
                <span className="font-mono tabular-nums">
                  {t('30d 合计', '30d Total')}{' '}
                  <strong className="text-[var(--fg)]">
                    {formatTokensCompact(grid.totalTokens)}
                  </strong>
                  {grid.peakDay && grid.peakDay.total_tokens > 0 && (
                    <span className="ml-2 text-[var(--fg-dim)]">
                      · {t('峰值', 'Peak')} {grid.peakDay.date.slice(5)}
                    </span>
                  )}
                </span>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
