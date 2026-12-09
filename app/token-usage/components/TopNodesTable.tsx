'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import {
  formatSharePct,
  formatTokensCompact,
  formatTokensExact,
  formatUsd,
  type TokenUsageNodeRow,
} from '@/app/lib/token-usage';
import { useT } from '@/app/lib/ui-lang';

interface TopNodesTableProps {
  nodes: TokenUsageNodeRow[];
  networkTotalTokens: number;
}

type SortKey = 'total' | 'cache' | 'turns';

export function TopNodesTable({ nodes, networkTotalTokens }: TopNodesTableProps) {
  const t = useT();
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('total');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? nodes.filter((n) => {
        const alias = (n.alias || '').toLowerCase();
        const id = n.node_id.toLowerCase();
        return alias.includes(q) || id.includes(q);
      })
      : [...nodes];

    list.sort((a, b) => {
      if (sortBy === 'cache') return b.cache_read_tokens - a.cache_read_tokens || b.total_tokens - a.total_tokens;
      if (sortBy === 'turns') return b.turns - a.turns || b.total_tokens - a.total_tokens;
      return b.total_tokens - a.total_tokens || b.cache_read_tokens - a.cache_read_tokens;
    });
    return list;
  }, [nodes, query, sortBy]);

  const maxTotal = useMemo(
    () => nodes.reduce((m, n) => (n.total_tokens > m ? n.total_tokens : m), 0),
    [nodes],
  );

  return (
    <section
      aria-label={t('Top 消耗节点排行', 'Top Consuming Nodes')}
      data-testid="token-usage-nodes-card"
      className="tok-card rounded-2xl p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold tracking-tight text-[var(--fg)]">
              {t('Top 消耗节点排行', 'Top Consuming Nodes')}
            </h2>
            <span className="rounded-full bg-[var(--bg-elevated)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--fg-muted)]">
              {nodes.length}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-[var(--fg-dim)]">
            {t(
              '点击节点进入详情；缓存命中单列展示，不混入总消耗。',
              'Click a node to open details; cache reads are shown separately and excluded from totals.',
            )}
          </p>
        </div>

        {nodes.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            {nodes.length > 5 && (
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('筛选节点…', 'Filter nodes…')}
                aria-label={t('筛选节点', 'Filter nodes')}
                className="w-40 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--fg)] placeholder:text-[var(--fg-dim)] focus:border-[var(--border-hover)] focus:outline-none"
              />
            )}

            <div
              role="group"
              aria-label={t('排序方式', 'Sort by')}
              className="inline-flex rounded-lg border border-[var(--border)] bg-[var(--bg)] p-0.5 text-[11px]"
            >
              {(
                [
                  { key: 'total', zh: '总消耗', en: 'Total' },
                  { key: 'cache', zh: '缓存', en: 'Cache' },
                  { key: 'turns', zh: '轮次', en: 'Turns' },
                ] as const
              ).map((item) => {
                const active = sortBy === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setSortBy(item.key)}
                    aria-pressed={active}
                    className={`rounded px-2 py-1 font-medium transition-colors ${
                      active
                        ? 'bg-[var(--bg-elevated)] text-[var(--fg)]'
                        : 'text-[var(--fg-muted)] hover:text-[var(--fg)]'
                    }`}
                  >
                    {t(item.zh, item.en)}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {nodes.length === 0 ? (
        <div className="mt-4 rounded-xl bg-[var(--bg)] px-4 py-8 text-center text-xs text-[var(--fg-muted)]">
          {t(
            '当前时间窗口内暂无节点上报 Token 用量。',
            'No nodes reported token usage in the selected window.',
          )}
        </div>
      ) : filtered.length === 0 ? (
        <div className="mt-4 rounded-xl bg-[var(--bg)] px-4 py-6 text-center text-xs text-[var(--fg-muted)]">
          {t('没有匹配的节点', 'No matching nodes')}
        </div>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--border)] text-[11px] font-medium text-[var(--fg-dim)]">
                <th className="w-10 py-2.5 pr-2 font-medium">#</th>
                <th className="py-2.5 pr-4 font-medium">{t('节点', 'Node')}</th>
                <th className="py-2.5 pr-4 text-right font-medium">
                  {t('总消耗 (In+Out)', 'Total (In+Out)')}
                </th>
                <th className="hidden py-2.5 pr-4 text-right font-medium sm:table-cell">
                  {t('输入', 'Input')}
                </th>
                <th className="hidden py-2.5 pr-4 text-right font-medium sm:table-cell">
                  {t('输出', 'Output')}
                </th>
                <th className="py-2.5 pr-4 text-right font-medium">
                  {t('缓存命中（单列）', 'Cache Read')}
                </th>
                <th className="hidden py-2.5 pr-4 text-right font-medium md:table-cell">
                  {t('轮次', 'Turns')}
                </th>
                <th className="hidden py-2.5 text-right font-medium lg:table-cell">
                  {t('估算成本', 'Est. Cost')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {filtered.map((row, index) => {
                const rank = index + 1;
                const displayName = row.alias || row.node_id;
                const sharePct = formatSharePct(row.total_tokens, networkTotalTokens);
                const barWidth = maxTotal > 0
                  ? Math.max(row.total_tokens > 0 ? 4 : 0, Math.round((row.total_tokens / maxTotal) * 100))
                  : 0;
                const href = row.alias
                  ? `/node?alias=${encodeURIComponent(row.alias)}`
                  : null;

                return (
                  <tr
                    key={row.node_id}
                    className="group transition-colors hover:bg-[var(--hover-tint)]"
                  >
                    <td className="py-3 pr-2 font-mono text-[11px] tabular-nums text-[var(--fg-dim)]">
                      {rank}
                    </td>

                    <td className="py-3 pr-4">
                      <div className="flex flex-col gap-0.5">
                        {href ? (
                          <Link
                            href={href}
                            className="inline-flex items-center gap-1.5 font-medium text-[var(--fg)] transition-colors hover:text-[var(--accent-text)]"
                          >
                            <span className="truncate">{displayName}</span>
                            <svg
                              className="h-3.5 w-3.5 shrink-0 text-[var(--fg-dim)] opacity-0 transition-opacity group-hover:opacity-100"
                              fill="none"
                              viewBox="0 0 24 24"
                              stroke="currentColor"
                              strokeWidth={1.75}
                              aria-hidden="true"
                            >
                              <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                            </svg>
                          </Link>
                        ) : (
                          <span className="font-mono font-medium text-[var(--fg)]">{displayName}</span>
                        )}
                        <span className="font-mono text-[11px] text-[var(--fg-dim)]">
                          {row.models > 0
                            ? `${row.models} ${t('模型', 'models')}`
                            : row.node_id}
                          <span className="sm:hidden">
                            {' · '}
                            {t('入', 'In')} {formatTokensCompact(row.input_tokens)} / {t('出', 'Out')} {formatTokensCompact(row.output_tokens)}
                          </span>
                        </span>
                      </div>
                    </td>

                    <td className="py-3 pr-4 text-right font-mono tabular-nums">
                      <div className="flex flex-col items-end gap-1">
                        <div className="flex items-baseline gap-1.5">
                          <span
                            className="font-semibold text-[var(--fg)]"
                            title={`${formatTokensExact(row.total_tokens)} tokens`}
                          >
                            {formatTokensCompact(row.total_tokens)}
                          </span>
                          <span className="text-[11px] text-[var(--fg-dim)]">{sharePct}</span>
                        </div>
                        <div className="tok-bar-track h-1 w-20 overflow-hidden rounded-full">
                          <div
                            className="tok-bar-fill h-full rounded-full"
                            style={{ width: `${barWidth}%` }}
                          />
                        </div>
                      </div>
                    </td>

                    <td
                      className="hidden py-3 pr-4 text-right font-mono tabular-nums text-[var(--fg-muted)] sm:table-cell"
                      title={formatTokensExact(row.input_tokens)}
                    >
                      {formatTokensCompact(row.input_tokens)}
                    </td>

                    <td
                      className="hidden py-3 pr-4 text-right font-mono tabular-nums text-[var(--fg-muted)] sm:table-cell"
                      title={formatTokensExact(row.output_tokens)}
                    >
                      {formatTokensCompact(row.output_tokens)}
                    </td>

                    <td
                      className="py-3 pr-4 text-right font-mono tabular-nums"
                      title={`${formatTokensExact(row.cache_read_tokens)} cache_read tokens`}
                    >
                      <span
                        className={
                          row.cache_read_tokens > 0
                            ? 'rounded bg-[var(--tok-mint-soft)] px-1.5 py-0.5 text-[var(--tok-mint-text)]'
                            : 'text-[var(--fg-dim)]'
                        }
                      >
                        {formatTokensCompact(row.cache_read_tokens)}
                      </span>
                    </td>

                    <td className="hidden py-3 pr-4 text-right font-mono tabular-nums text-[var(--fg-muted)] md:table-cell">
                      {row.turns.toLocaleString('en-US')}
                    </td>

                    <td className="hidden py-3 text-right font-mono tabular-nums text-[var(--fg-muted)] lg:table-cell">
                      {formatUsd(row.cost_usd)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
