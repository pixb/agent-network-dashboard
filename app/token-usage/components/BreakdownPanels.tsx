'use client';

import {
  formatSharePct,
  formatTokensCompact,
  formatTokensExact,
  formatUsd,
  type TokenUsageDepartmentRow,
  type TokenUsageModelRow,
} from '@/app/lib/token-usage';
import { shortModel } from '@/app/lib/node-format';
import { useT } from '@/app/lib/ui-lang';

interface BreakdownPanelsProps {
  byModel: TokenUsageModelRow[] | null;
  byDepartment: TokenUsageDepartmentRow[] | null;
  hasModelBreakdown: boolean;
  hasDepartmentBreakdown: boolean;
}

export function BreakdownPanels({
  byModel,
  byDepartment,
  hasModelBreakdown,
  hasDepartmentBreakdown,
}: BreakdownPanelsProps) {
  const t = useT();

  const models = byModel ?? [];
  const departments = byDepartment ?? [];
  const modelTotal = models.reduce((sum, r) => sum + r.total_tokens, 0);
  const modelMax = models.reduce((m, r) => (r.total_tokens > m ? r.total_tokens : m), 0);
  const deptTotal = departments.reduce((sum, r) => sum + r.total_tokens, 0);
  const deptMax = departments.reduce((m, r) => (r.total_tokens > m ? r.total_tokens : m), 0);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {/* Model distribution */}
      <section
        aria-label={t('按模型分布', 'Usage by Model')}
        data-testid="token-usage-models-card"
        className="tok-card rounded-2xl p-5"
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold tracking-tight text-[var(--fg)]">
              {t('按模型分布', 'By Model')}
            </h2>
            <p className="mt-0.5 text-xs text-[var(--fg-dim)]">
              {t('按总消耗（Input + Output）降序占比', 'Ranked by Input + Output tokens')}
            </p>
          </div>
          {hasModelBreakdown && models.length > 0 && (
            <span className="rounded-full bg-[var(--bg-elevated)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--fg-muted)]">
              {models.length} {t('个模型', 'models')}
            </span>
          )}
        </div>

        {!hasModelBreakdown ? (
          <div
            data-testid="models-upgrade-notice"
            className="mt-4 rounded-xl border border-dashed border-[var(--border)] bg-[var(--bg)] px-4 py-6 text-center text-xs text-[var(--fg-muted)]"
          >
            {t('待 Hub 升级后启用按模型分布统计', 'Model breakdown activates after Hub upgrade')}
          </div>
        ) : models.length === 0 ? (
          <div className="mt-4 rounded-xl bg-[var(--bg)] px-4 py-6 text-center text-xs text-[var(--fg-muted)]">
            {t('当前窗口暂无模型上报记录', 'No model usage in this window')}
          </div>
        ) : (
          <ul className="mt-4 space-y-3.5">
            {models.slice(0, 10).map((row) => {
              const widthPct = modelMax > 0
                ? Math.max(row.total_tokens > 0 ? 3 : 0, Math.round((row.total_tokens / modelMax) * 100))
                : 0;
              const label = shortModel(row.model) || row.model;
              return (
                <li key={row.model} className="space-y-1.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className="truncate font-mono font-medium text-[var(--fg)]"
                        title={row.model}
                      >
                        {label}
                      </span>
                      <span className="shrink-0 rounded bg-[var(--bg-elevated)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--fg-dim)]">
                        {row.node_count} {t('节点', 'nodes')}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-baseline gap-2 font-mono tabular-nums">
                      <span
                        className="font-semibold text-[var(--fg)]"
                        title={`${formatTokensExact(row.total_tokens)} tokens`}
                      >
                        {formatTokensCompact(row.total_tokens)}
                      </span>
                      <span className="w-11 text-right text-[11px] text-[var(--fg-dim)]">
                        {formatSharePct(row.total_tokens, modelTotal)}
                      </span>
                    </div>
                  </div>
                  <div className="tok-bar-track h-1.5 w-full overflow-hidden rounded-full">
                    <div
                      className="tok-bar-fill h-full rounded-full transition-all duration-300"
                      style={{ width: `${widthPct}%` }}
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] tabular-nums text-[var(--fg-dim)]">
                    <span>
                      {t('输入', 'In')} {formatTokensCompact(row.input_tokens)} · {t('输出', 'Out')} {formatTokensCompact(row.output_tokens)}
                    </span>
                    <span className="flex items-center gap-2">
                      {row.cache_read_tokens > 0 && (
                        <span>
                          {t('缓存', 'Cache')} {formatTokensCompact(row.cache_read_tokens)}
                        </span>
                      )}
                      {row.cost_usd > 0 && <span>{formatUsd(row.cost_usd)}</span>}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Department / Team breakdown */}
      <section
        aria-label={t('按部门汇总', 'Usage by Department')}
        data-testid="token-usage-departments-card"
        className="tok-card rounded-2xl p-5"
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold tracking-tight text-[var(--fg)]">
              {t('按部门 / 团队汇总', 'By Department / Team')}
            </h2>
            <p className="mt-0.5 text-xs text-[var(--fg-dim)]">
              {t('未归属节点自动汇总至「未分组」', 'Unassigned nodes are grouped under Unassigned')}
            </p>
          </div>
          {hasDepartmentBreakdown && departments.length > 0 && (
            <span className="rounded-full bg-[var(--bg-elevated)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--fg-muted)]">
              {departments.length} {t('个分组', 'groups')}
            </span>
          )}
        </div>

        {!hasDepartmentBreakdown ? (
          <div
            data-testid="departments-upgrade-notice"
            className="mt-4 rounded-xl border border-dashed border-[var(--border)] bg-[var(--bg)] px-4 py-6 text-center text-xs text-[var(--fg-muted)]"
          >
            {t('待 Hub 升级后启用按部门归因汇总', 'Department breakdown activates after Hub upgrade')}
          </div>
        ) : departments.length === 0 ? (
          <div className="mt-4 rounded-xl bg-[var(--bg)] px-4 py-6 text-center text-xs text-[var(--fg-muted)]">
            {t('当前窗口暂无部门消耗记录', 'No department usage in this window')}
          </div>
        ) : (
          <ul className="mt-4 space-y-3.5">
            {departments.slice(0, 10).map((row) => {
              const key = row.department_id ?? '__unassigned__';
              const name = row.department_name || t('未分组', 'Unassigned');
              const widthPct = deptMax > 0
                ? Math.max(row.total_tokens > 0 ? 3 : 0, Math.round((row.total_tokens / deptMax) * 100))
                : 0;
              return (
                <li key={key} className="space-y-1.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="truncate font-medium text-[var(--fg)]" title={name}>
                        {name}
                      </span>
                      <span className="shrink-0 rounded bg-[var(--bg-elevated)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--fg-dim)]">
                        {row.node_count} {t('节点', 'nodes')}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-baseline gap-2 font-mono tabular-nums">
                      <span
                        className="font-semibold text-[var(--fg)]"
                        title={`${formatTokensExact(row.total_tokens)} tokens`}
                      >
                        {formatTokensCompact(row.total_tokens)}
                      </span>
                      <span className="w-11 text-right text-[11px] text-[var(--fg-dim)]">
                        {formatSharePct(row.total_tokens, deptTotal)}
                      </span>
                    </div>
                  </div>
                  <div className="tok-bar-track h-1.5 w-full overflow-hidden rounded-full">
                    <div
                      className="tok-bar-fill-dept h-full rounded-full transition-all duration-300"
                      style={{ width: `${widthPct}%` }}
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] tabular-nums text-[var(--fg-dim)]">
                    <span>
                      {t('输入', 'In')} {formatTokensCompact(row.input_tokens)} · {t('输出', 'Out')} {formatTokensCompact(row.output_tokens)}
                    </span>
                    <span className="flex items-center gap-2">
                      {row.cache_read_tokens > 0 && (
                        <span>
                          {t('缓存', 'Cache')} {formatTokensCompact(row.cache_read_tokens)}
                        </span>
                      )}
                      {row.cost_usd > 0 && <span>{formatUsd(row.cost_usd)}</span>}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
