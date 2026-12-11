'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  buildHubProviderQuery,
  formatBindingRuntimeLabel,
  outdatedBindingTargetIds,
  parseHubProviderBindings,
  parseHubProviderSyncResult,
  type HubProviderBindingsResponse,
  type HubProviderSyncResponse,
} from '../lib/hub-providers';
import { tProvider, type ProviderLang } from '../lib/hub-providers-i18n';

/**
 * Cross-runtime bindings & batch drift-sync panel (`#6108`).
 * Connects to `GET /api/hub/providers/:id/bindings` and `POST /api/hub/providers/:id/sync`.
 * Tolerates `alias: null`, supports `codex` / `codex-tui` / `opencode-v2` / `claude-agent-sdk`,
 * and notifies parent to gracefully hide on legacy Hub 404 (`unsupported: true`).
 */
export function ProviderBindingsPanel({
  providerId,
  providerEnabled,
  networkId,
  lang,
  onUnsupported,
}: {
  providerId: string;
  providerEnabled: boolean;
  networkId?: string;
  lang: ProviderLang;
  onUnsupported?: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<HubProviderBindingsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncReceipt, setSyncReceipt] = useState<HubProviderSyncResponse | null>(null);

  const loadBindings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/hub/providers/${encodeURIComponent(providerId)}/bindings${buildHubProviderQuery(networkId)}`,
        { cache: 'no-store' },
      );
      const raw = (await res.json().catch(() => null)) as Record<string, unknown> | null;
      if (raw?.unsupported === true || (res.status === 404 && raw?.error !== 'hub_provider_not_found')) {
        onUnsupported?.();
        return;
      }
      if (res.status === 403) {
        setError(tProvider(lang, 'bindingsForbidden'));
        setData(null);
        return;
      }
      const parsed = parseHubProviderBindings(raw, providerId);
      if (!res.ok || !parsed) {
        setError(tProvider(lang, 'bindingsError'));
        setData(null);
        return;
      }
      setData(parsed);
      setSelectedIds((prev) =>
        prev.filter((id) => parsed.bindings.some((b) => b.target_id === id)),
      );
    } catch {
      setError(tProvider(lang, 'bindingsError'));
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [providerId, networkId, lang, onUnsupported]);

  useEffect(() => {
    loadBindings();
  }, [loadBindings]);

  const outdatedIds = useMemo(
    () => (data ? outdatedBindingTargetIds(data.bindings) : []),
    [data],
  );

  const receiptByTarget = useMemo(() => {
    const map = new Map<string, HubProviderSyncResponse['results'][number]>();
    if (syncReceipt) {
      for (const item of syncReceipt.results) {
        map.set(item.targetId, item);
      }
    }
    return map;
  }, [syncReceipt]);

  const toggleTarget = (targetId: string) => {
    setSelectedIds((prev) =>
      prev.includes(targetId) ? prev.filter((id) => id !== targetId) : [...prev, targetId],
    );
  };

  const handleSync = async (targetIds: string[]) => {
    if (!providerEnabled || syncing || targetIds.length === 0) return;
    setSyncing(true);
    setSyncError(null);
    setSyncReceipt(null);
    try {
      const res = await fetch(
        `/api/hub/providers/${encodeURIComponent(providerId)}/sync${buildHubProviderQuery(networkId)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ targetIds }),
        },
      );
      const raw = (await res.json().catch(() => null)) as Record<string, unknown> | null;
      if (raw?.unsupported === true || (res.status === 404 && raw?.error !== 'hub_provider_not_found')) {
        onUnsupported?.();
        return;
      }
      if (res.status === 409 && raw?.error === 'hub_provider_disabled') {
        setSyncError(tProvider(lang, 'syncDisabledHint'));
        return;
      }
      if (res.status === 403) {
        setSyncError(tProvider(lang, 'syncForbidden'));
        return;
      }
      const parsed = parseHubProviderSyncResult(raw, providerId);
      if (!parsed) {
        setSyncError(
          typeof raw?.error === 'string' && raw.error
            ? `${tProvider(lang, 'syncError')} (${raw.error})`
            : tProvider(lang, 'syncError'),
        );
        return;
      }
      setSyncReceipt(parsed);
      setSelectedIds([]);
      await loadBindings();
    } catch {
      setSyncError(tProvider(lang, 'syncError'));
    } finally {
      setSyncing(false);
    }
  };

  const effectiveTargets = selectedIds.length > 0 ? selectedIds : outdatedIds;
  const canSync = providerEnabled && !syncing && effectiveTargets.length > 0;

  return (
    <div
      data-testid={`provider-bindings-${providerId}`}
      className="border-t border-[var(--border)] bg-[var(--bg-secondary)]/60 px-3 py-3 text-xs"
    >
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <div className="font-medium text-[var(--fg)]">{tProvider(lang, 'bindingsTitle')}</div>
          {data && (
            <div className="text-[11px] text-[var(--fg-muted)]">
              {data.summary.disabled_upstream > 0
                ? tProvider(lang, 'bindingsSummaryDisabled', {
                    total: data.summary.total,
                    inSync: data.summary.in_sync,
                    outdated: data.summary.outdated,
                    disabled: data.summary.disabled_upstream,
                  })
                : tProvider(lang, 'bindingsSummary', {
                    total: data.summary.total,
                    inSync: data.summary.in_sync,
                    outdated: data.summary.outdated,
                  })}
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {data && outdatedIds.length > 0 && providerEnabled && (
            <>
              <button
                type="button"
                onClick={() => setSelectedIds(outdatedIds)}
                className="rounded border border-[var(--border)] px-2 py-1 text-[11px] text-[var(--fg-muted)] hover:border-[var(--border-hover)] hover:text-[var(--fg)]"
              >
                {tProvider(lang, 'selectOutdatedBtn')}
              </button>
              {selectedIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="rounded border border-[var(--border)] px-2 py-1 text-[11px] text-[var(--fg-muted)] hover:border-[var(--border-hover)] hover:text-[var(--fg)]"
                >
                  {tProvider(lang, 'clearSelectionBtn')}
                </button>
              )}
            </>
          )}
          <button
            type="button"
            onClick={loadBindings}
            disabled={loading || syncing}
            className="rounded border border-[var(--border)] px-2 py-1 text-[11px] text-[var(--fg-muted)] hover:border-[var(--border-hover)] hover:text-[var(--fg)] disabled:opacity-50"
          >
            {tProvider(lang, 'refresh')}
          </button>
          {data && data.bindings.length > 0 && (
            <button
              type="button"
              disabled={!canSync}
              onClick={() => handleSync(effectiveTargets)}
              data-testid={`provider-sync-btn-${providerId}`}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition-opacity ${
                canSync
                  ? 'bg-[var(--accent)] text-[var(--accent-fg)] hover:opacity-90'
                  : 'cursor-not-allowed bg-[var(--bg-elevated)] text-[var(--fg-dim)]'
              }`}
            >
              {syncing
                ? tProvider(lang, 'syncingBtn')
                : selectedIds.length > 0
                  ? tProvider(lang, 'syncSelectedBtn', { count: selectedIds.length })
                  : outdatedIds.length > 0
                    ? tProvider(lang, 'syncOutdatedBtn', { count: outdatedIds.length })
                    : tProvider(lang, 'syncAllUpToDate')}
            </button>
          )}
        </div>
      </div>

      {!providerEnabled && (
        <div className="mb-2 rounded-lg border border-[var(--warning)]/30 bg-[var(--warning)]/10 px-2.5 py-1.5 text-[11px] text-[var(--warning)]">
          {tProvider(lang, 'syncDisabledHint')}
        </div>
      )}

      {syncError && (
        <div className="mb-2 rounded-lg border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-2.5 py-1.5 text-[11px] text-[var(--danger)]">
          {syncError}
        </div>
      )}

      {syncReceipt && (
        <div
          data-testid={`provider-sync-summary-${providerId}`}
          className={`mb-2 rounded-lg border px-2.5 py-1.5 text-[11px] ${
            syncReceipt.summary.failed > 0
              ? 'border-[var(--warning)]/30 bg-[var(--warning)]/10 text-[var(--warning)]'
              : 'border-[var(--success)]/30 bg-[var(--success)]/10 text-[var(--success)]'
          }`}
        >
          {tProvider(lang, 'syncSummary', {
            succeeded: syncReceipt.summary.succeeded,
            queued: syncReceipt.summary.queued,
            failed: syncReceipt.summary.failed,
          })}
        </div>
      )}

      {loading ? (
        <div className="py-2 text-[11px] text-[var(--fg-muted)]">
          {tProvider(lang, 'bindingsLoading')}
        </div>
      ) : error ? (
        <div className="rounded-lg border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-2.5 py-2 text-[11px] text-[var(--danger)]">
          {error}
        </div>
      ) : !data || data.bindings.length === 0 ? (
        <div className="py-1 text-[11px] text-[var(--fg-muted)]">
          {tProvider(lang, 'bindingsEmpty')}
        </div>
      ) : (
        <div className="space-y-1.5">
          {data.bindings.map((row) => {
            const checked = selectedIds.includes(row.target_id);
            const receipt = receiptByTarget.get(row.target_id);
            const runtimeLabel = formatBindingRuntimeLabel(row.runtime, row.target_kind);
            const driftBadge =
              row.drift === 'in_sync'
                ? {
                    label: tProvider(lang, 'driftInSync'),
                    cls: 'border-[var(--success)]/30 bg-[var(--success)]/10 text-[var(--success)]',
                  }
                : row.drift === 'disabled_upstream'
                  ? {
                      label: tProvider(lang, 'driftDisabledUpstream'),
                      cls: 'border-[var(--border)] bg-[var(--bg-elevated)] text-[var(--fg-muted)]',
                    }
                  : {
                      label: tProvider(lang, 'driftOutdated'),
                      cls: 'border-[var(--warning)]/30 bg-[var(--warning)]/10 text-[var(--warning)]',
                    };

            return (
              <div
                key={`${row.target_kind}:${row.target_id}:${row.runtime}`}
                className="flex flex-col gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-2 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 items-start gap-2">
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={!providerEnabled || syncing}
                    onChange={() => toggleTarget(row.target_id)}
                    aria-label={row.display_name}
                    className="mt-0.5 accent-[var(--accent)]"
                  />
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${
                          row.online ? 'bg-[var(--success)]' : 'bg-[var(--fg-dim)]'
                        }`}
                        title={tProvider(lang, row.online ? 'onlineLabel' : 'offlineLabel')}
                      />
                      <span className="truncate font-medium text-[var(--fg)]">
                        {row.alias ?? row.target_id}
                      </span>
                      {row.alias === null && (
                        <span className="text-[11px] text-[var(--fg-dim)]">
                          ({tProvider(lang, 'unnamedTarget')})
                        </span>
                      )}
                      <span className="rounded border border-[var(--border)] bg-[var(--bg-elevated)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--fg-muted)]">
                        {runtimeLabel}
                      </span>
                      <span className={`rounded-full border px-1.5 py-0.5 text-[11px] ${driftBadge.cls}`}>
                        {driftBadge.label}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[var(--fg-muted)]">
                      <span className="font-mono">{row.target_id}</span>
                      <span>·</span>
                      <span>
                        {row.applied_revision !== null
                          ? tProvider(lang, 'revisionProgress', {
                              applied: row.applied_revision,
                              current: row.provider_revision,
                            })
                          : tProvider(lang, 'revisionUnapplied', {
                              current: row.provider_revision,
                            })}
                      </span>
                    </div>
                    {row.last_error && (
                      <div className="text-[11px] text-[var(--danger)]">{row.last_error}</div>
                    )}
                    {receipt && (
                      <div
                        className={`text-[11px] ${
                          !receipt.ok
                            ? 'text-[var(--danger)]'
                            : receipt.status === 'succeeded'
                              ? 'text-[var(--success)]'
                              : 'text-[var(--info)]'
                        }`}
                      >
                        {!receipt.ok
                          ? tProvider(lang, 'syncReceiptFailed', {
                              error: receipt.error || 'sync_failed',
                            })
                          : receipt.status === 'succeeded'
                            ? tProvider(lang, 'syncReceiptSucceeded', {
                                rev: receipt.appliedRevision ?? row.provider_revision,
                              })
                            : tProvider(lang, 'syncReceiptQueued')}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
