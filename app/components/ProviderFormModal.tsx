'use client';

import { useEffect, useMemo, useState, type ClipboardEvent } from 'react';
import { useReturnFocus } from '../lib/useReturnFocus';
import { useIsZh } from '../lib/ui-lang';
import {
  applyHubProviderPreset,
  buildHubProviderQuery,
  detectHubProviderPresetId,
  EMPTY_HUB_PROVIDER_FORM,
  HUB_PROVIDER_PRESETS,
  HUB_PROVIDER_PROTOCOLS,
  parseModelListText,
  sanitizeHubProviderKey,
  validateHubProviderForm,
  type HubProvider,
  type HubProviderForm,
  type HubProviderPresetId,
  type HubProviderProtocol,
} from '../lib/hub-providers';
import { tProvider, type ProviderLang } from '../lib/hub-providers-i18n';

/**
 * Create/edit modal for Hub Global Providers (`#6108`, aligned with Hub PR #4153).
 *
 * - 9 one-click provider presets (OpenAI, Anthropic, DeepSeek, OpenRouter,
 *   Alibaba DashScope, Kimi, MiniMax, Zhipu GLM, Custom)
 * - Supports all 3 Hub protocols (`openai-responses`, `openai-chat-completions`,
 *   `anthropic-messages`) and slash-namespaced `org/model` model IDs
 * - Write-only API key input with automatic edge whitespace/newline/invisible
 *   trimming on paste and submit (never echoes stored credentials)
 */

export type ProviderDraft = HubProvider;

type Phase = 'form' | 'saving' | 'done' | 'unsupported' | 'error';

const inputCls =
  'w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--fg)] focus:border-[var(--accent)] focus:outline-none';

function buildInitialForm(initial?: HubProvider | null, extraModels?: string[]): HubProviderForm {
  if (!initial) return { ...EMPTY_HUB_PROVIDER_FORM };
  const mergedModels = Array.from(new Set([...initial.models, ...(extraModels ?? [])]));
  return {
    id: initial.id,
    label: initial.label,
    enabled: initial.enabled,
    protocol: initial.protocol,
    baseUrl: initial.baseUrl,
    models: mergedModels.join(', '),
    key: '',
    revision: initial.revision,
    ...(initial.secret_key_ref ? { secretKeyRef: initial.secret_key_ref } : {}),
  };
}

export function ProviderFormModal({
  initial,
  extraModels,
  networkId,
  onClose,
  onSaved,
}: {
  initial?: HubProvider | null;
  extraModels?: string[];
  networkId?: string;
  onClose: () => void;
  onSaved?: (saved?: HubProvider) => void;
}) {
  useReturnFocus();
  const isZh = useIsZh();
  const lang: ProviderLang = isZh ? 'zh' : 'en';
  const editing = !!initial && initial.revision > 0;

  const [form, setForm] = useState<HubProviderForm>(() => buildInitialForm(initial, extraModels));
  const [selectedPreset, setSelectedPreset] = useState<HubProviderPresetId | null>(() =>
    initial ? detectHubProviderPresetId({ id: initial.id, baseUrl: initial.baseUrl }) : null,
  );
  const [keyTrimmedNotice, setKeyTrimmedNotice] = useState(false);
  const [phase, setPhase] = useState<Phase>('form');
  const [msg, setMsg] = useState('');

  const activePreset = useMemo(
    () =>
      selectedPreset
        ? HUB_PROVIDER_PRESETS.find((p) => p.presetId === selectedPreset) ?? null
        : null,
    [selectedPreset],
  );

  const currentModels = useMemo(() => parseModelListText(form.models), [form.models]);

  const validation = useMemo(() => validateHubProviderForm(form), [form]);
  const canSave = validation.ok && phase !== 'saving';

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && phase !== 'saving') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, phase]);

  function handleSelectPreset(presetId: HubProviderPresetId) {
    setSelectedPreset(presetId);
    setForm((prev) => applyHubProviderPreset(prev, presetId, lang));
    if (phase === 'error' || phase === 'unsupported') {
      setPhase('form');
      setMsg('');
    }
  }

  function togglePresetModel(modelId: string) {
    const list = parseModelListText(form.models);
    const next = list.includes(modelId)
      ? list.filter((m) => m !== modelId)
      : [...list, modelId];
    setForm((prev) => ({ ...prev, models: next.join(', ') }));
  }

  function handleKeyPaste(e: ClipboardEvent<HTMLInputElement>) {
    const pasted = e.clipboardData?.getData('text') ?? '';
    if (!pasted) return;
    const cleaned = sanitizeHubProviderKey(pasted);
    if (cleaned !== pasted) {
      e.preventDefault();
      setForm((prev) => ({ ...prev, key: cleaned }));
      setKeyTrimmedNotice(true);
    }
  }

  function handleKeyChange(raw: string) {
    const cleaned = sanitizeHubProviderKey(raw);
    if (cleaned !== raw) {
      setKeyTrimmedNotice(true);
    } else if (!raw) {
      setKeyTrimmedNotice(false);
    }
    setForm((prev) => ({ ...prev, key: cleaned }));
  }

  const validationHint = useMemo(() => {
    if (validation.ok) return null;
    if (!form.id && !form.label && !form.baseUrl && !form.models && !form.key) return null;
    switch (validation.error) {
      case 'invalid_id':
        return tProvider(lang, 'modalInvalidId');
      case 'invalid_url':
        return tProvider(lang, 'modalInvalidUrl');
      case 'invalid_models':
        return tProvider(lang, 'modalInvalidModels');
      case 'duplicate_models':
        return tProvider(lang, 'modalDuplicateModels');
      case 'invalid_key':
        return tProvider(lang, 'modalInvalidKey');
      case 'key_required':
        return tProvider(lang, 'modalKeyRequired');
      default:
        return null;
    }
  }, [validation, form, lang]);

  async function handleSave() {
    if (!validation.ok) return;
    setPhase('saving');
    setMsg('');
    try {
      const res = await fetch(`/api/hub/providers${buildHubProviderQuery(networkId)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(validation.payload),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        unsupported?: boolean;
        error?: string;
        message?: string;
        provider?: HubProvider;
      };
      if (data?.unsupported) {
        setPhase('unsupported');
        setMsg(tProvider(lang, 'legacyBannerSub'));
      } else if (res.ok && data?.ok) {
        setPhase('done');
        onSaved?.(data.provider);
        setTimeout(onClose, 300);
      } else {
        setPhase('error');
        const reason = data?.error || data?.message || `HTTP ${res.status}`;
        setMsg(`${tProvider(lang, 'modalSaveFailed')}: ${reason}`);
      }
    } catch (e) {
      setPhase('error');
      setMsg(
        `${tProvider(lang, 'modalSaveFailed')}: ${e instanceof Error ? e.message : 'network error'}`,
      );
    }
  }

  return (
    <>
      <div
        className="fixed inset-0 z-40 bg-[var(--scrim)]"
        onClick={() => phase !== 'saving' && onClose()}
        aria-hidden
      />
      <div
        role="dialog"
        aria-label={tProvider(lang, editing ? 'modalEditTitle' : 'modalCreateTitle')}
        className="fixed left-1/2 top-1/2 z-50 max-h-[92vh] w-[min(94vw,540px)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--bg-secondary)] shadow-2xl"
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[var(--border)] bg-[var(--bg-secondary)] px-4 py-3">
          <div className="text-sm font-semibold text-[var(--fg)]">
            {tProvider(lang, editing ? 'modalEditTitle' : 'modalCreateTitle')}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tProvider(lang, 'modalClose')}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--fg-muted)] hover:bg-[var(--hover-tint)] hover:text-[var(--fg)]"
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              aria-hidden
            >
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="space-y-3.5 px-4 py-4">
          {(phase === 'unsupported' || phase === 'error') && (
            <div
              className={`rounded-lg border px-3 py-2 text-xs ${
                phase === 'unsupported'
                  ? 'border-[var(--warning)]/30 bg-[var(--warning)]/10 text-[var(--warning)]'
                  : 'border-[var(--danger)]/30 bg-[var(--danger)]/10 text-[var(--danger)]'
              }`}
            >
              {msg}
            </div>
          )}

          {/* 9 major provider one-click presets */}
          <div className="space-y-1.5">
            <div className="text-xs font-medium text-[var(--fg-muted)]">
              {tProvider(lang, 'modalPresetsLabel')}
            </div>
            <div className="flex flex-wrap gap-1.5" data-testid="provider-preset-grid">
              {HUB_PROVIDER_PRESETS.map((preset) => {
                const active = selectedPreset === preset.presetId;
                return (
                  <button
                    key={preset.presetId}
                    type="button"
                    data-preset-id={preset.presetId}
                    onClick={() => handleSelectPreset(preset.presetId)}
                    className={`rounded-lg border px-2.5 py-1 text-xs transition-colors ${
                      active
                        ? 'border-[var(--accent)] bg-[var(--accent)]/15 font-medium text-[var(--accent-text)]'
                        : 'border-[var(--border)] bg-[var(--bg)] text-[var(--fg-muted)] hover:border-[var(--border-hover)] hover:text-[var(--fg)]'
                    }`}
                  >
                    {lang === 'zh' ? preset.labelZh : preset.labelEn}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-[var(--fg-dim)]">
              {tProvider(lang, 'modalPresetsHint')}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="text-xs text-[var(--fg-muted)]">
                {tProvider(lang, 'modalIdLabel')} <span className="text-[var(--danger)]">*</span>
              </span>
              <input
                value={form.id}
                disabled={editing}
                onChange={(e) => setForm((prev) => ({ ...prev, id: e.target.value }))}
                placeholder="openrouter"
                className={`${inputCls} font-mono ${editing ? 'cursor-not-allowed opacity-60' : ''}`}
              />
              <span className="block text-[11px] text-[var(--fg-dim)]">
                {tProvider(lang, 'modalIdHint')}
              </span>
            </label>

            <label className="block space-y-1">
              <span className="text-xs text-[var(--fg-muted)]">
                {tProvider(lang, 'modalLabelLabel')} <span className="text-[var(--danger)]">*</span>
              </span>
              <input
                autoFocus={!editing}
                value={form.label}
                onChange={(e) => setForm((prev) => ({ ...prev, label: e.target.value }))}
                placeholder="OpenRouter"
                className={inputCls}
              />
            </label>
          </div>

          <label className="block space-y-1">
            <span className="text-xs text-[var(--fg-muted)]">
              {tProvider(lang, 'modalProtocolLabel')} <span className="text-[var(--danger)]">*</span>
            </span>
            <select
              value={form.protocol}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, protocol: e.target.value as HubProviderProtocol }))
              }
              className={inputCls}
            >
              {HUB_PROVIDER_PROTOCOLS.map((proto) => (
                <option key={proto.id} value={proto.id}>
                  {lang === 'zh' ? proto.labelZh : proto.labelEn}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-xs text-[var(--fg-muted)]">
              {tProvider(lang, 'modalBaseUrlLabel')} <span className="text-[var(--danger)]">*</span>
            </span>
            <input
              value={form.baseUrl}
              onChange={(e) => {
                const nextUrl = e.target.value;
                setForm((prev) => ({ ...prev, baseUrl: nextUrl }));
                setSelectedPreset(detectHubProviderPresetId({ id: form.id, baseUrl: nextUrl }));
              }}
              placeholder="https://openrouter.ai/api/v1"
              className={`${inputCls} font-mono`}
            />
          </label>

          <div className="space-y-1.5">
            <span className="block text-xs text-[var(--fg-muted)]">
              {tProvider(lang, 'modalModelsLabel')} <span className="text-[var(--danger)]">*</span>
            </span>
            {activePreset && activePreset.models.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {activePreset.models.map((m) => {
                  const on = currentModels.includes(m);
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => togglePresetModel(m)}
                      className={`rounded-lg border px-2 py-1 font-mono text-[11px] transition-colors ${
                        on
                          ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent-text)]'
                          : 'border-[var(--border)] bg-[var(--bg)] text-[var(--fg-muted)] hover:border-[var(--border-hover)] hover:text-[var(--fg)]'
                      }`}
                    >
                      {on ? '✓ ' : '+ '}
                      {m}
                    </button>
                  );
                })}
              </div>
            )}
            <textarea
              rows={2}
              value={form.models}
              onChange={(e) => setForm((prev) => ({ ...prev, models: e.target.value }))}
              placeholder={
                activePreset && activePreset.models.length > 0
                  ? tProvider(lang, 'modalExtraModelsPlaceholder')
                  : 'anthropic/claude-sonnet-4-5, openai/gpt-4.1, deepseek/deepseek-chat'
              }
              className={`${inputCls} font-mono text-xs`}
            />
            <span className="block text-[11px] text-[var(--fg-dim)]">
              {tProvider(lang, 'modalModelsHint')}
            </span>
          </div>

          <label className="block space-y-1">
            <span className="text-xs text-[var(--fg-muted)]">
              {tProvider(lang, 'modalApiKeyLabel')}{' '}
              {!editing && <span className="text-[var(--danger)]">*</span>}
            </span>
            <input
              type="password"
              value={form.key}
              onPaste={handleKeyPaste}
              onChange={(e) => handleKeyChange(e.target.value)}
              placeholder={
                editing
                  ? '•••• configured'
                  : activePreset?.keyPlaceholder ?? 'sk-…'
              }
              autoComplete="off"
              spellCheck={false}
              className={`${inputCls} font-mono`}
            />
            <span className="block text-[11px] text-[var(--fg-dim)]">
              {tProvider(lang, editing ? 'modalApiKeyEditHint' : 'modalApiKeyCreateHint')}
            </span>
            {keyTrimmedNotice && (
              <span className="block text-[11px] text-[var(--success)]">
                {tProvider(lang, 'modalApiKeyTrimmedNotice')}
              </span>
            )}
          </label>

          <label className="flex items-center gap-2 pt-0.5">
            <input
              type="checkbox"
              checked={form.enabled}
              onChange={(e) => setForm((prev) => ({ ...prev, enabled: e.target.checked }))}
              className="accent-[var(--accent)]"
            />
            <span className="text-xs text-[var(--fg)]">
              {tProvider(lang, 'modalEnabledLabel')}
            </span>
          </label>

          {validationHint && (
            <div className="rounded-lg border border-[var(--warning)]/30 bg-[var(--warning)]/10 px-3 py-2 text-[11px] text-[var(--warning)]">
              {validationHint}
            </div>
          )}
        </div>

        <div className="sticky bottom-0 flex items-center justify-end gap-2 border-t border-[var(--border)] bg-[var(--bg-secondary)] px-4 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-3 py-1.5 text-sm text-[var(--fg-muted)] hover:text-[var(--fg)]"
          >
            {tProvider(lang, 'modalCancel')}
          </button>
          <button
            type="button"
            disabled={!canSave}
            onClick={handleSave}
            className={`rounded-lg px-4 py-1.5 text-sm font-medium transition-opacity ${
              canSave
                ? 'bg-[var(--accent)] text-[var(--accent-fg)] hover:opacity-90'
                : 'cursor-not-allowed bg-[var(--bg-elevated)] text-[var(--fg-dim)]'
            }`}
          >
            {phase === 'saving'
              ? tProvider(lang, 'modalSaving')
              : phase === 'done'
                ? tProvider(lang, 'modalSaved')
                : tProvider(lang, editing ? 'modalSave' : 'modalCreate')}
          </button>
        </div>
      </div>
    </>
  );
}
