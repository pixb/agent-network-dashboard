'use client';

import { useCallback, useEffect, useState } from 'react';
import { EmptyState } from '../components/EmptyState';
import { ProviderBindingsPanel } from '../components/ProviderBindingsPanel';
import { ProviderFormModal } from '../components/ProviderFormModal';
import { RuntimeSupportMatrix } from '../components/RuntimeSupportMatrix';
import { useNetworkId } from '../lib/network-context';
import { useIsZh } from '../lib/ui-lang';
import {
  buildHubProviderQuery,
  formatProbeDiagnostic,
  hostOfBaseUrl,
  parseHubProviderCatalog,
  parseHubProviderTestResult,
  protocolShortLabel,
  verificationBadgeInfo,
  type HubProvider,
  type HubProviderTestResult,
} from '../lib/hub-providers';
import { tProvider, type ProviderLang } from '../lib/hub-providers-i18n';

/**
 * Global Hub Model Providers page (`/providers`, `#6108`).
 *
 * Aligned with Hub PR #4153 (`#6098`) and native client (`#1937` / `#1940` / `#6103`):
 * - 9 major provider presets, slash-namespaced `org/model` model IDs, write-only
 *   API keys with paste-whitespace trimming (via `ProviderFormModal`)
 * - Real connectivity probe (`POST /api/hub/providers/:id/test`) with `verified` /
 *   `failed` / `not_checked` badges, 15 bilingual human-readable `probe.reason`
 *   diagnostics (including `host_not_allowlisted`), optional `discovered_models[]`
 *   pills, and graceful degradation on legacy Hub 404
 * - Cross-runtime bindings (`GET /api/hub/providers/:id/bindings`, tolerating
 *   `alias: null` and supporting `codex` / `codex-tui` / `opencode-v2` /
 *   `claude-agent-sdk`) + one-click batch sync (`POST /api/hub/providers/:id/sync`),
 *   gracefully hidden on legacy Hub 404
 */

type TestRowState =
  | { status: 'testing' }
  | { status: 'result'; result: HubProviderTestResult }
  | { status: 'unsupported' }
  | { status: 'error'; message: string };

const INITIAL_DISCOVERED_CAP = 24;

export default function ProvidersPage() {
  const isZh = useIsZh();
  const lang: ProviderLang = isZh ? 'zh' : 'en';
  const { networkId, ready: networkReady } = useNetworkId();

  const [providers, setProviders] = useState<HubProvider[]>([]);
  const [catalogState, setCatalogState] = useState<'configured' | 'all_disabled' | 'unconfigured'>(
    'unconfigured',
  );
  const [showMatrix, setShowMatrix] = useState(false);
  useEffect(() => {
    setShowMatrix(new URLSearchParams(window.location.search).get('matrix') === '1');
  }, []);

  const [loading, setLoading] = useState(true);
  const [legacyHub, setLegacyHub] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [mock, setMock] = useState(false);

  const [editing, setEditing] = useState<HubProvider | null>(null);
  const [editExtraModels, setEditExtraModels] = useState<string[] | undefined>(undefined);
  const [showForm, setShowForm] = useState(false);
  const [toggleError, setToggleError] = useState<string | null>(null);

  const [testById, setTestById] = useState<Record<string, TestRowState>>({});
  const [expandedDiscovered, setExpandedDiscovered] = useState<Record<string, boolean>>({});
  const [expandedBindingsId, setExpandedBindingsId] = useState<string | null>(null);
  const [bindingsUnsupported, setBindingsUnsupported] = useState(false);

  const fetchProviders = useCallback(async () => {
    if (!networkReady) return;
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch(`/api/hub/providers${buildHubProviderQuery(networkId)}`, {
        cache: 'no-store',
      });
      const raw = (await res.json().catch(() => null)) as Record<string, unknown> | null;
      if (raw?.unsupported === true || (res.status === 404 && !raw?.ok)) {
        setLegacyHub(true);
        setProviders([]);
        setMock(false);
        return;
      }
      setLegacyHub(false);
      const parsed = parseHubProviderCatalog(raw);
      if (!res.ok || !parsed) {
        const errMsg =
          (typeof raw?.error === 'string' && raw.error) ||
          (typeof raw?.message === 'string' && raw.message) ||
          `HTTP ${res.status}`;
        setLoadError(errMsg);
        setProviders([]);
        return;
      }
      setProviders(parsed.providers);
      setCatalogState(parsed.state);
      setMock(parsed.mock === true);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'request failed');
    } finally {
      setLoading(false);
    }
  }, [networkId, networkReady]);

  useEffect(() => {
    setTestById({});
    setExpandedBindingsId(null);
    setBindingsUnsupported(false);
    fetchProviders();
  }, [fetchProviders]);

  const openCreate = () => {
    setEditing(null);
    setEditExtraModels(undefined);
    setShowForm(true);
  };

  const openEdit = (p: HubProvider, extraModels?: string[]) => {
    setEditing(p);
    setEditExtraModels(extraModels);
    setShowForm(true);
  };

  const toggleEnabled = async (p: HubProvider) => {
    const nextEnabled = !p.enabled;
    setProviders((prev) =>
      prev.map((x) => (x.id === p.id ? { ...x, enabled: nextEnabled } : x)),
    );
    setToggleError(null);
    try {
      const res = await fetch(`/api/hub/providers${buildHubProviderQuery(networkId)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          revision: p.revision,
          provider: {
            id: p.id,
            label: p.label,
            enabled: nextEnabled,
            protocol: p.protocol,
            baseUrl: p.baseUrl,
            models: p.models,
          },
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || data?.ok === false) {
        throw new Error(data?.error || `HTTP ${res.status}`);
      }
    } catch (e) {
      setToggleError(`${p.label}: ${e instanceof Error ? e.message : 'request failed'}`);
    }
    fetchProviders();
  };

  const runTest = async (p: HubProvider) => {
    setTestById((prev) => ({ ...prev, [p.id]: { status: 'testing' } }));
    try {
      const res = await fetch(
        `/api/hub/providers/${encodeURIComponent(p.id)}/test${buildHubProviderQuery(networkId)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{}',
        },
      );
      const raw = (await res.json().catch(() => null)) as Record<string, unknown> | null;
      if (raw?.unsupported === true || (res.status === 404 && raw?.error !== 'hub_provider_not_found')) {
        setTestById((prev) => ({ ...prev, [p.id]: { status: 'unsupported' } }));
        return;
      }
      if (res.status === 403) {
        setTestById((prev) => ({
          ...prev,
          [p.id]: { status: 'error', message: tProvider(lang, 'testForbidden') },
        }));
        return;
      }
      if (res.status === 404 && raw?.error === 'hub_provider_not_found') {
        setTestById((prev) => ({
          ...prev,
          [p.id]: { status: 'error', message: tProvider(lang, 'testNotFound') },
        }));
        return;
      }
      const parsed = parseHubProviderTestResult(raw, p.id);
      if (!parsed) {
        const msg =
          typeof raw?.error === 'string' && raw.error
            ? `${tProvider(lang, 'testError')} (${raw.error})`
            : tProvider(lang, 'testError');
        setTestById((prev) => ({ ...prev, [p.id]: { status: 'error', message: msg } }));
        return;
      }
      setTestById((prev) => ({ ...prev, [p.id]: { status: 'result', result: parsed } }));
      setProviders((prev) =>
        prev.map((row) => {
          if (row.id !== p.id) return row;
          if (parsed.provider) return parsed.provider;
          return {
            ...row,
            verification: parsed.verification,
            verified_at: parsed.verified_at,
            verification_message: parsed.verification_message,
            verification_latency_ms: parsed.verification_latency_ms,
          };
        }),
      );
    } catch {
      setTestById((prev) => ({
        ...prev,
        [p.id]: { status: 'error', message: tProvider(lang, 'testError') },
      }));
    }
  };

  const handleBindingsUnsupported = useCallback(() => {
    setBindingsUnsupported(true);
    setExpandedBindingsId(null);
  }, []);

  return (
    <div className="min-h-full bg-[var(--bg)] p-4 text-[var(--fg)] sm:p-6">
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <h1 className="ml-10 text-xl font-semibold text-[var(--fg)] lg:ml-0">
          {tProvider(lang, 'pageTitle')}
        </h1>
        {mock && (
          <span className="rounded-full border border-[var(--warning)]/30 bg-[var(--warning)]/10 px-2 py-0.5 text-[11px] text-[var(--warning)]">
            {tProvider(lang, 'mockBadge')}
          </span>
        )}
        <div className="ml-auto flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={fetchProviders}
            disabled={loading}
            className="rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] px-3 py-1.5 text-sm text-[var(--fg-muted)] hover:border-[var(--border-hover)] hover:text-[var(--fg)] disabled:opacity-50"
          >
            {tProvider(lang, 'refresh')}
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[var(--hl)] px-3 py-1.5 text-sm font-medium text-[var(--bg)] hover:opacity-90"
          >
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              aria-hidden
            >
              <path d="M12 5v14M5 12h14" />
            </svg>
            {tProvider(lang, 'addProvider')}
          </button>
        </div>
      </div>

      {toggleError && (
        <div
          data-testid="providers-toggle-error"
          className="mb-4 max-w-4xl rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--fg-muted)]"
        >
          <span className="text-[var(--fg)]">
            {tProvider(lang, 'toggleErrorPrefix')} ({toggleError})
          </span>
          <span className="ml-2 text-xs">{tProvider(lang, 'toggleErrorHint')}</span>
        </div>
      )}

      {showMatrix && (
        <div className="mb-4 max-w-5xl">
          <RuntimeSupportMatrix />
        </div>
      )}

      <div className="max-w-4xl space-y-4">
        <p className="text-sm text-[var(--fg-muted)]">{tProvider(lang, 'pageSubtitle')}</p>

        {legacyHub && (
          <div className="rounded-xl border border-[var(--warning)]/30 bg-[var(--warning)]/10 px-4 py-3 text-xs text-[var(--warning)]">
            <div className="font-medium">{tProvider(lang, 'legacyBannerTitle')}</div>
            <div className="mt-0.5 opacity-90">{tProvider(lang, 'legacyBannerSub')}</div>
          </div>
        )}

        {loadError && !legacyHub && (
          <div className="rounded-xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-4 py-3 text-xs text-[var(--danger)]">
            {tProvider(lang, 'loadFailed')}: {loadError}
          </div>
        )}

        {!loading && !legacyHub && catalogState === 'all_disabled' && providers.length > 0 && (
          <div className="rounded-xl border border-[var(--warning)]/30 bg-[var(--warning)]/10 px-4 py-3 text-xs text-[var(--warning)]">
            {tProvider(lang, 'allDisabledBanner', { count: providers.length })}
          </div>
        )}

        <section className="rounded-2xl bg-[var(--bg-secondary)] p-4 sm:p-5">
          {!networkReady || loading ? (
            <div className="animate-pulse space-y-2.5">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-16 rounded-xl bg-[var(--bg-elevated)]" />
              ))}
            </div>
          ) : providers.length === 0 ? (
            <EmptyState
              variant="generic"
              title={tProvider(lang, 'emptyTitle')}
              sub={tProvider(lang, 'emptySub')}
              cta={{ label: tProvider(lang, 'addProvider'), onClick: openCreate }}
            />
          ) : (
            <div className="space-y-3">
              {providers.map((p) => {
                const badge = verificationBadgeInfo(p);
                const testState = testById[p.id];
                const isTesting = testState?.status === 'testing';
                const bindingsOpen = !bindingsUnsupported && expandedBindingsId === p.id;
                const badgeCls =
                  badge.status === 'verified'
                    ? 'border-[var(--success)]/30 bg-[var(--success)]/10 text-[var(--success)]'
                    : badge.status === 'failed'
                      ? 'border-[var(--danger)]/30 bg-[var(--danger)]/10 text-[var(--danger)]'
                      : 'border-[var(--border)] bg-[var(--bg-elevated)] text-[var(--fg-muted)]';
                const badgeLabel =
                  badge.status === 'verified'
                    ? badge.latencyMs !== null
                      ? tProvider(lang, 'verificationVerifiedLatency', { ms: badge.latencyMs })
                      : tProvider(lang, 'verificationVerified')
                    : badge.status === 'failed'
                      ? tProvider(lang, 'verificationFailed')
                      : tProvider(lang, 'verificationNotChecked');

                return (
                  <div
                    key={p.id}
                    data-provider={p.id}
                    className={`overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--bg)] ${
                      p.enabled ? '' : 'opacity-70'
                    }`}
                  >
                    <div className="flex flex-col gap-2.5 px-3.5 py-3 sm:flex-row sm:items-start sm:gap-3">
                      <div className="flex min-w-0 flex-1 items-start gap-2.5">
                        <span
                          className={`mt-1.5 inline-block h-2 w-2 shrink-0 rounded-full ${
                            p.enabled ? 'bg-[var(--success)]' : 'bg-[var(--fg-dim)]'
                          }`}
                          title={p.enabled ? 'enabled' : 'disabled'}
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span className="truncate text-sm font-semibold text-[var(--fg)]">
                              {p.label}
                            </span>
                            <span className="rounded bg-[var(--bg-elevated)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--fg-muted)]">
                              {p.id}
                            </span>
                            <span
                              className="rounded border border-[var(--border)] px-1.5 py-0.5 text-[11px] text-[var(--fg-muted)]"
                              title={p.protocol}
                            >
                              {protocolShortLabel(p.protocol)}
                            </span>
                            <span
                              data-verification={badge.status}
                              title={badge.message ?? undefined}
                              className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${badgeCls}`}
                            >
                              {badgeLabel}
                            </span>
                            <span className="text-[11px] text-[var(--fg-dim)]">
                              {tProvider(lang, 'revisionTag', { rev: p.revision })}
                            </span>
                            <span
                              className={`text-[11px] ${
                                p.credential_present
                                  ? 'text-[var(--success)]'
                                  : 'text-[var(--warning)]'
                              }`}
                            >
                              {tProvider(
                                lang,
                                p.credential_present ? 'keyConfigured' : 'keyMissing',
                              )}
                            </span>
                          </div>
                          <div className="truncate text-[11px] text-[var(--fg-muted)]">
                            <span className="font-mono">{hostOfBaseUrl(p.baseUrl)}</span>
                            <span className="mx-1.5">·</span>
                            <span>{tProvider(lang, 'modelsCount', { count: p.models.length })}</span>
                          </div>
                          {p.models.length > 0 && (
                            <div className="flex flex-wrap gap-1 pt-0.5">
                              {p.models.slice(0, 6).map((m) => (
                                <span
                                  key={m}
                                  className="rounded bg-[var(--bg-secondary)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--fg-muted)]"
                                >
                                  {m}
                                </span>
                              ))}
                              {p.models.length > 6 && (
                                <span className="rounded bg-[var(--bg-secondary)] px-1.5 py-0.5 text-[11px] text-[var(--fg-dim)]">
                                  +{p.models.length - 6}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex w-full shrink-0 flex-wrap items-center justify-end gap-1.5 border-t border-[var(--border)] pt-2 sm:w-auto sm:justify-normal sm:border-t-0 sm:pt-0">
                        <button
                          type="button"
                          onClick={() => runTest(p)}
                          disabled={isTesting}
                          data-testid={`provider-test-btn-${p.id}`}
                          className="rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] px-2.5 py-1 text-[11px] font-medium text-[var(--fg)] hover:border-[var(--border-hover)] disabled:cursor-wait disabled:opacity-60"
                        >
                          {isTesting
                            ? tProvider(lang, 'actionTesting')
                            : tProvider(lang, 'actionTest')}
                        </button>
                        {!bindingsUnsupported && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedBindingsId(bindingsOpen ? null : p.id)
                            }
                            data-testid={`provider-bindings-btn-${p.id}`}
                            className={`rounded-lg px-2 py-1 text-[11px] transition-colors ${
                              bindingsOpen
                                ? 'bg-[var(--bg-elevated)] font-medium text-[var(--fg)]'
                                : 'text-[var(--fg-muted)] hover:bg-[var(--hover-tint)] hover:text-[var(--fg)]'
                            }`}
                          >
                            {tProvider(lang, 'actionBindings')}
                            {bindingsOpen ? ' ▾' : ''}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEdit(p)}
                          className="rounded-lg px-2 py-1 text-[11px] text-[var(--fg-muted)] hover:bg-[var(--hover-tint)] hover:text-[var(--fg)]"
                        >
                          {tProvider(lang, 'actionEdit')}
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleEnabled(p)}
                          className="rounded-lg px-2 py-1 text-[11px] text-[var(--fg-muted)] hover:bg-[var(--hover-tint)] hover:text-[var(--fg)]"
                        >
                          {tProvider(lang, p.enabled ? 'actionDisable' : 'actionEnable')}
                        </button>
                      </div>
                    </div>

                    {/* Connectivity probe diagnostic & discovered_models[] capsules */}
                    {testState && testState.status !== 'testing' && (
                      <div
                        data-testid={`provider-test-result-${p.id}`}
                        className="border-t border-[var(--border)] px-3.5 py-2.5 text-xs"
                      >
                        {testState.status === 'unsupported' ? (
                          <div className="rounded-lg border border-[var(--warning)]/30 bg-[var(--warning)]/10 px-3 py-2 text-[11px] text-[var(--warning)]">
                            {tProvider(lang, 'testUnsupported')}
                          </div>
                        ) : testState.status === 'error' ? (
                          <div className="rounded-lg border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-3 py-2 text-[11px] text-[var(--danger)]">
                            {testState.message}
                          </div>
                        ) : (
                          (() => {
                            const diag = formatProbeDiagnostic(testState.result, lang);
                            const boxCls =
                              diag.tone === 'ok'
                                ? 'border-[var(--success)]/30 bg-[var(--success)]/10 text-[var(--success)]'
                                : diag.tone === 'warn'
                                  ? 'border-[var(--warning)]/30 bg-[var(--warning)]/10 text-[var(--warning)]'
                                  : 'border-[var(--danger)]/30 bg-[var(--danger)]/10 text-[var(--danger)]';
                            const discovered = testState.result.discovered_models ?? [];
                            const showAll = !!expandedDiscovered[p.id];
                            const visibleDiscovered = showAll
                              ? discovered
                              : discovered.slice(0, INITIAL_DISCOVERED_CAP);

                            return (
                              <div className="space-y-2.5">
                                <div className={`rounded-lg border px-3 py-2 ${boxCls}`}>
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="font-medium">{diag.title}</span>
                                    {diag.meta && (
                                      <span className="font-mono text-[11px] opacity-85">
                                        {diag.meta}
                                      </span>
                                    )}
                                  </div>
                                  <p className="mt-1 text-[11px] leading-5 text-[var(--fg)]">
                                    {diag.advice}
                                  </p>
                                </div>

                                {discovered.length > 0 && (
                                  <div
                                    data-testid={`provider-discovered-${p.id}`}
                                    className="space-y-1.5"
                                  >
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <span className="text-[11px] font-medium text-[var(--fg-muted)]">
                                        {tProvider(lang, 'discoveredModelsTitle', {
                                          count: discovered.length,
                                        })}
                                      </span>
                                      <span className="text-[11px] text-[var(--fg-dim)]">
                                        {tProvider(lang, 'discoveredModelsHint')}
                                      </span>
                                    </div>
                                    <div className="flex flex-wrap gap-1.5">
                                      {visibleDiscovered.map((modelId) => {
                                        const configured = p.models.includes(modelId);
                                        return configured ? (
                                          <span
                                            key={modelId}
                                            className="inline-flex items-center gap-1 rounded-full border border-[var(--success)]/30 bg-[var(--success)]/10 px-2 py-0.5 font-mono text-[11px] text-[var(--success)]"
                                          >
                                            <span>✓</span>
                                            <span>{modelId}</span>
                                          </span>
                                        ) : (
                                          <button
                                            key={modelId}
                                            type="button"
                                            onClick={() => openEdit(p, [modelId])}
                                            className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--bg-secondary)] px-2 py-0.5 font-mono text-[11px] text-[var(--fg-muted)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent-text)]"
                                          >
                                            <span>+</span>
                                            <span>{modelId}</span>
                                          </button>
                                        );
                                      })}
                                    </div>
                                    {discovered.length > INITIAL_DISCOVERED_CAP && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setExpandedDiscovered((prev) => ({
                                            ...prev,
                                            [p.id]: !prev[p.id],
                                          }))
                                        }
                                        className="text-[11px] text-[var(--accent-text)] hover:underline"
                                      >
                                        {showAll
                                          ? tProvider(lang, 'discoveredCollapse')
                                          : tProvider(lang, 'discoveredShowAll', {
                                              count: discovered.length,
                                            })}
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })()
                        )}
                      </div>
                    )}

                    {/* Cross-runtime bindings & one-click batch sync */}
                    {bindingsOpen && (
                      <ProviderBindingsPanel
                        providerId={p.id}
                        providerEnabled={p.enabled}
                        networkId={networkId}
                        lang={lang}
                        onUnsupported={handleBindingsUnsupported}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <p className="text-[11px] text-[var(--fg-muted)]">{tProvider(lang, 'footerHint')}</p>
      </div>

      {showForm && (
        <ProviderFormModal
          initial={editing}
          extraModels={editExtraModels}
          networkId={networkId}
          onClose={() => {
            setShowForm(false);
            setEditExtraModels(undefined);
          }}
          onSaved={() => {
            fetchProviders();
          }}
        />
      )}
    </div>
  );
}
