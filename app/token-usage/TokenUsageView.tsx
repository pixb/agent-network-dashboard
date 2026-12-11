'use client';

import { useMemo, useState } from 'react';
import useSWR from 'swr';
import { useNetworkId } from '@/app/lib/network-context';
import { NetworkRequiredNotice } from '@/app/components/NetworkRequiredNotice';
import { useT } from '@/app/lib/ui-lang';
import {
  buildDashboardTokenUsageUrl,
  formatTokensCompact,
  formatTokensExact,
  formatUsd,
  normalizeTokenUsageResponse,
  TOKEN_USAGE_WINDOWS,
  type RawTokenUsageResponse,
  type TokenUsageWindowKey,
} from '@/app/lib/token-usage';
import { HourlyAreaChart } from './components/HourlyAreaChart';
import { DailyHeatmapWall } from './components/DailyHeatmapWall';
import { BreakdownPanels } from './components/BreakdownPanels';
import { TopNodesTable } from './components/TopNodesTable';

interface FetchError extends Error {
  status?: number;
  unavailable?: boolean;
}

const tokenUsageFetcher = async (url: string): Promise<RawTokenUsageResponse> => {
  const res = await fetch(url, { cache: 'no-store' });
  if (res.status === 401) {
    window.location.assign('/login');
    throw new Error('unauthorized');
  }
  if (!res.ok) {
    const detail = await res.json().catch(() => null);
    const err: FetchError = Object.assign(
      new Error(detail?.error || detail?.message || `HTTP ${res.status}`),
      { status: res.status, unavailable: Boolean(detail?.unavailable || res.status === 404) },
    );
    throw err;
  }
  return res.json();
};

export function TokenUsageView() {
  const t = useT();
  const { networkId, ready } = useNetworkId();
  const [windowKey, setWindowKey] = useState<TokenUsageWindowKey>('24h');

  const swrKey = ready && networkId
    ? buildDashboardTokenUsageUrl(networkId, windowKey)
    : null;

  const { data, error, isLoading, isValidating, mutate } = useSWR<RawTokenUsageResponse, FetchError>(
    swrKey,
    tokenUsageFetcher,
    {
      refreshInterval: 60_000,
      dedupingInterval: 5_000,
      revalidateOnFocus: false,
      keepPreviousData: true,
    },
  );

  const usage = useMemo(
    () => (data ? normalizeTokenUsageResponse(data) : null),
    [data],
  );

  const activeWindowMeta = useMemo(
    () => TOKEN_USAGE_WINDOWS.find((w) => w.key === windowKey) ?? TOKEN_USAGE_WINDOWS[0],
    [windowKey],
  );

  const coverageStats = useMemo(() => {
    if (!usage) return null;
    if (!usage.coverage) {
      return {
        reporting: usage.nodes.length,
        capable: null as number | null,
        legacyOlder: 0,
        unknownVersion: 0,
        ratePct: null as number | null,
      };
    }
    const {
      reporting_nodes,
      capable_nodes,
      sessions_with_version,
      sessions_without_known_version,
    } = usage.coverage;
    const legacyOlder = Math.max(0, sessions_with_version - capable_nodes);
    const ratePct = capable_nodes > 0
      ? Math.min(100, Math.round((reporting_nodes / capable_nodes) * 100))
      : null;
    return {
      reporting: reporting_nodes,
      capable: capable_nodes,
      legacyOlder,
      unknownVersion: sessions_without_known_version,
      ratePct,
    };
  }, [usage]);

  const showSkeleton = !ready || (Boolean(swrKey) && isLoading && !usage && !error);
  const showError = Boolean(error) && !usage;

  return (
    <main
      data-testid="token-usage-page"
      className="mx-auto w-full max-w-7xl px-4 py-6 pb-20 text-[var(--fg)] sm:px-6 lg:pb-8"
    >
      {/* Header & time-window switcher */}
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight text-[var(--fg)]">
              {t('Token 盘点', 'Token Inventory')}
            </h1>
            <span className="rounded-full border border-[var(--border)] bg-[var(--bg-secondary)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--fg-muted)]">
              {t('只读', 'Read-only')}
            </span>
          </div>
          <p className="mt-1 text-sm text-[var(--fg-muted)]">
            {t(
              '全网 LLM Token 消耗与活跃趋势总览 · 总消耗仅含 Input + Output，缓存命中单列展示。',
              'Network-wide LLM token overview · Total counts Input + Output only; cache reads are shown separately.',
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Apple / Linear segmented control: 24h / 7d / 30d */}
          <div
            role="tablist"
            aria-label={t('统计时间窗口', 'Time window')}
            data-testid="token-usage-window-tabs"
            className="inline-flex items-center rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] p-1"
          >
            {TOKEN_USAGE_WINDOWS.map((opt) => {
              const selected = opt.key === windowKey;
              return (
                <button
                  key={opt.key}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  data-testid={`window-tab-${opt.key}`}
                  onClick={() => setWindowKey(opt.key)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-all ${
                    selected
                      ? 'bg-[var(--bg-secondary)] text-[var(--fg)] shadow-sm'
                      : 'text-[var(--fg-muted)] hover:text-[var(--fg)]'
                  }`}
                >
                  {t(opt.labelZh, opt.labelEn)}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => mutate()}
            disabled={!swrKey || isValidating}
            aria-label={t('刷新数据', 'Refresh data')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] px-3 py-2 text-xs font-medium text-[var(--fg-muted)] transition-colors hover:border-[var(--border-hover)] hover:text-[var(--fg)] disabled:opacity-50"
          >
            <svg
              className={`h-3.5 w-3.5 ${isValidating ? 'animate-spin' : ''}`}
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={1.75}
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
              />
            </svg>
            <span className="hidden sm:inline">{t('刷新', 'Refresh')}</span>
          </button>
        </div>
      </header>

      {/* Network not resolved / not selected */}
      {ready && !networkId && (
        <div className="mt-6">
          <NetworkRequiredNotice />
        </div>
      )}

      {/* Upstream error — never fabricate zeroes */}
      {showError && error && (
        <div
          role="alert"
          data-testid="token-usage-error"
          className="tok-card mt-6 rounded-2xl p-6 text-sm"
        >
          <p className="font-semibold text-[var(--danger)]">
            {error.unavailable
              ? t('当前 Hub 尚未提供 Token 盘点接口', 'Token usage endpoint is not available on this Hub')
              : t('无法读取全网 Token 用量', 'Failed to load token usage')}
          </p>
          <p className="mt-1.5 text-xs text-[var(--fg-muted)]">
            {error.message}
          </p>
          <p className="mt-1 text-xs text-[var(--fg-dim)]">
            {error.unavailable
              ? t(
                '请将 CommHub 升级至支持 GET /api/token-usage 的版本后重试。',
                'Upgrade CommHub to a version exposing GET /api/token-usage and retry.',
              )
              : t(
                '为避免误读，读取失败时页面不展示 0 值。',
                'Zeroes are intentionally not shown when upstream reads fail.',
              )}
          </p>
          <button
            type="button"
            onClick={() => mutate()}
            className="mt-4 rounded-lg bg-[var(--bg-elevated)] px-3.5 py-2 text-xs font-medium text-[var(--fg)] transition-colors hover:bg-[var(--hover-tint-strong)]"
          >
            {t('重试', 'Retry')}
          </button>
        </div>
      )}

      {/* Initial loading skeleton */}
      {showSkeleton && (
        <div data-testid="token-usage-skeleton" className="mt-6 space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="tok-card h-28 animate-pulse rounded-2xl p-5" />
            ))}
          </div>
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
            <div className="tok-card h-72 animate-pulse rounded-2xl p-5 xl:col-span-7" />
            <div className="tok-card h-72 animate-pulse rounded-2xl p-5 xl:col-span-5" />
          </div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="tok-card h-56 animate-pulse rounded-2xl p-5" />
            <div className="tok-card h-56 animate-pulse rounded-2xl p-5" />
          </div>
        </div>
      )}

      {/* Main data view */}
      {usage && (
        <div className="mt-6 space-y-5">
          {/* Background refresh error banner if stale data is visible */}
          {error && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] px-4 py-2.5 text-xs text-[var(--danger)]"
            >
              <span>
                {t('刷新失败，当前展示为上次缓存快照：', 'Refresh failed, showing previous snapshot: ')}{error.message}
              </span>
              <button
                type="button"
                onClick={() => mutate()}
                className="font-medium underline underline-offset-2"
              >
                {t('重试', 'Retry')}
              </button>
            </div>
          )}

          {/* Hub note banner (e.g. empty window clarification) */}
          {usage.note && (
            <div
              role="status"
              className="rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] px-4 py-2.5 text-xs text-[var(--fg-muted)]"
            >
              {usage.note}
            </div>
          )}

          {/* ① Top KPI Strip */}
          <section
            aria-label={t('核心指标总览', 'Key Metrics')}
            data-testid="token-usage-kpis"
            className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
          >
            {/* KPI 1: Network Total (Strict Input + Output) */}
            <div className="tok-card rounded-2xl p-5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[var(--fg-muted)]">
                  {t('全网总消耗', 'Network Total')}
                </span>
                <span className="rounded-full bg-[var(--tok-mint-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--tok-mint-text)]">
                  {t(activeWindowMeta.labelZh, activeWindowMeta.labelEn)}
                </span>
              </div>
              <div
                data-testid="kpi-total-tokens"
                className="mt-3 font-mono text-3xl font-semibold tracking-tight tabular-nums text-[var(--fg)]"
                title={`${formatTokensExact(usage.totals.total_tokens)} tokens (Input + Output)`}
              >
                {formatTokensCompact(usage.totals.total_tokens)}
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-xs tabular-nums text-[var(--fg-dim)]">
                <span>
                  {t('输入', 'In')} <strong className="font-medium text-[var(--fg-muted)]">{formatTokensCompact(usage.totals.input_tokens)}</strong>
                </span>
                <span>
                  {t('输出', 'Out')} <strong className="font-medium text-[var(--fg-muted)]">{formatTokensCompact(usage.totals.output_tokens)}</strong>
                </span>
              </div>
            </div>

            {/* KPI 2: Cache Read (Strictly Separate) */}
            <div className="tok-card rounded-2xl p-5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[var(--fg-muted)]">
                  {t('缓存命中（单列）', 'Cache Read (Separate)')}
                </span>
                <span className="rounded-full bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px] text-[var(--fg-dim)]">
                  {t('不计入总数', 'Excl. Total')}
                </span>
              </div>
              <div
                data-testid="kpi-cache-tokens"
                className="mt-3 font-mono text-3xl font-semibold tracking-tight tabular-nums text-[var(--tok-mint-text)]"
                title={`${formatTokensExact(usage.totals.cache_read_tokens)} cache_read tokens`}
              >
                {formatTokensCompact(usage.totals.cache_read_tokens)}
              </div>
              <div className="mt-2 text-xs text-[var(--fg-dim)]">
                {usage.totals.input_tokens > 0 && usage.totals.cache_read_tokens > 0
                  ? t(
                    `约为净输入的 ${(usage.totals.cache_read_tokens / usage.totals.input_tokens).toFixed(1)}×`,
                    `${(usage.totals.cache_read_tokens / usage.totals.input_tokens).toFixed(1)}× net input tokens`,
                  )
                  : t('Prompt Cache 读取量独立口径', 'Prompt cache reads tracked independently')}
              </div>
            </div>

            {/* KPI 3: Active Reporting Nodes & Coverage Denominator */}
            <div className="tok-card rounded-2xl p-5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[var(--fg-muted)]">
                  {t('活跃上报节点 / 覆盖率', 'Reporting Nodes & Coverage')}
                </span>
                {coverageStats?.ratePct !== null && coverageStats && (
                  <span className="rounded-full bg-[var(--bg-elevated)] px-2 py-0.5 font-mono text-[11px] text-[var(--fg-muted)]">
                    {coverageStats.ratePct}%
                  </span>
                )}
              </div>
              <div
                data-testid="kpi-coverage"
                className="mt-3 flex items-baseline gap-1.5 font-mono tabular-nums"
              >
                <span className="text-3xl font-semibold tracking-tight text-[var(--fg)]">
                  {coverageStats?.reporting ?? 0}
                </span>
                {coverageStats?.capable !== null && coverageStats && (
                  <span className="text-base text-[var(--fg-dim)]">
                    / {coverageStats.capable}
                  </span>
                )}
              </div>
              <div className="mt-2 text-xs text-[var(--fg-dim)]">
                {coverageStats?.capable !== null && coverageStats ? (
                  <span>
                    {t('可上报', 'Capable')} {coverageStats.capable}
                    {coverageStats.legacyOlder > 0 && (
                      <> · {t('旧版未上报', 'Legacy')} {coverageStats.legacyOlder}</>
                    )}
                    {coverageStats.unknownVersion > 0 && (
                      <> · {t('版本未知', 'Unknown ver')} {coverageStats.unknownVersion}</>
                    )}
                  </span>
                ) : (
                  <span>
                    {t('当前窗口有上报记录的活跃节点数', 'Active reporting nodes in selected window')}
                  </span>
                )}
              </div>
            </div>

            {/* KPI 4: Estimated Cost & Turns */}
            <div className="tok-card rounded-2xl p-5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[var(--fg-muted)]">
                  {t('估算成本 / 轮次', 'Est. Cost & Turns')}
                </span>
                <span className="font-mono text-[11px] text-[var(--fg-dim)]">USD</span>
              </div>
              <div
                data-testid="kpi-cost"
                className="mt-3 font-mono text-3xl font-semibold tracking-tight tabular-nums text-[var(--fg)]"
              >
                {formatUsd(usage.totals.cost_usd)}
              </div>
              <div className="mt-2 font-mono text-xs tabular-nums text-[var(--fg-dim)]">
                {usage.totalTurns.toLocaleString('en-US')} {t('次模型调用轮次', 'reported turns')}
              </div>
            </div>
          </section>

          {/* ② Dual Core Visual Charts: 24h Smooth Curve + 30d GitHub Heatmap Wall */}
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
            <div className="xl:col-span-7">
              <HourlyAreaChart
                hourly24h={usage.hourly24h}
                hasHourlySeries={usage.hasHourlySeries}
              />
            </div>
            <div className="xl:col-span-5">
              <DailyHeatmapWall
                daily30d={usage.daily30d}
                hasDailySeries={usage.hasDailySeries}
              />
            </div>
          </div>

          {/* ③ Attribution: By Model + By Department */}
          <BreakdownPanels
            byModel={usage.byModel}
            byDepartment={usage.byDepartment}
            hasModelBreakdown={usage.hasModelBreakdown}
            hasDepartmentBreakdown={usage.hasDepartmentBreakdown}
          />

          {/* ④ Top Consuming Nodes Ranking Table */}
          <TopNodesTable
            nodes={usage.nodes}
            networkTotalTokens={usage.totals.total_tokens}
          />
        </div>
      )}
    </main>
  );
}
