/**
 * Pure domain logic for Dashboard `/providers` aligned with Hub Global Providers
 * (`#6098` / PR `#4153`) and native client (`#6100` / `#6103`):
 * - 9 major provider presets
 * - Slash-namespaced `org/model` validation (exact parity with Hub `isValidHubProviderModelId`)
 * - API key paste trimming (leading/trailing spaces, CR/LF, BOM/ZWSP/bidi invisibles)
 * - Strict-yet-forgiving response parsers for catalog, `/test` (incl. `not_checked` &
 *   optional `discovered_models[]`), `/bindings` (tolerating `alias: null` and supporting
 *   `codex` / `codex-tui` / `opencode-v2` / `claude-agent-sdk`), and `/sync`
 * - Legacy Hub 404/405/501/HTML graceful degradation detection
 */

import {
  HUB_PROVIDER_PROBE_REASONS,
  tProbeReason,
  tProvider,
  type HubProviderProbeReason,
  type ProviderLang,
} from './hub-providers-i18n';

export { HUB_PROVIDER_PROBE_REASONS, type HubProviderProbeReason, type ProviderLang };

export type HubProviderProtocol =
  | 'openai-responses'
  | 'openai-chat-completions'
  | 'anthropic-messages';

export type HubProviderVerification = 'verified' | 'failed' | 'not_checked';

export interface HubProvider {
  id: string;
  label: string;
  enabled: boolean;
  protocol: HubProviderProtocol;
  baseUrl: string;
  models: string[];
  revision: number;
  updated_at: number;
  source: 'hub';
  credential_present: boolean;
  verification: HubProviderVerification;
  verified_at?: number;
  verification_message?: string;
  verification_latency_ms?: number;
  compatible_runtimes: string[];
  secret_key_ref?: string;
}

export interface HubProviderForm {
  id: string;
  label: string;
  enabled: boolean;
  protocol: HubProviderProtocol;
  baseUrl: string;
  models: string;
  key: string;
  revision: number;
  secretKeyRef?: string;
}

export const EMPTY_HUB_PROVIDER_FORM: HubProviderForm = {
  id: '',
  label: '',
  enabled: true,
  protocol: 'openai-responses',
  baseUrl: '',
  models: '',
  key: '',
  revision: 0,
};

export type HubProviderPresetId =
  | 'openai'
  | 'anthropic'
  | 'deepseek'
  | 'openrouter'
  | 'dashscope'
  | 'kimi'
  | 'minimax'
  | 'zhipu'
  | 'custom';

export interface HubProviderPreset {
  presetId: HubProviderPresetId;
  id: string;
  labelZh: string;
  labelEn: string;
  protocol: HubProviderProtocol;
  baseUrl: string;
  models: readonly string[];
  keyPlaceholder: string;
}

export const HUB_PROVIDER_PRESETS: readonly HubProviderPreset[] = [
  {
    presetId: 'openai',
    id: 'openai',
    labelZh: 'OpenAI',
    labelEn: 'OpenAI',
    protocol: 'openai-responses',
    baseUrl: 'https://api.openai.com/v1',
    models: ['gpt-5.4', 'gpt-5.4-mini', 'gpt-4.1', 'o4-mini'],
    keyPlaceholder: 'sk-…',
  },
  {
    presetId: 'anthropic',
    id: 'anthropic',
    labelZh: 'Anthropic',
    labelEn: 'Anthropic',
    protocol: 'anthropic-messages',
    baseUrl: 'https://api.anthropic.com',
    models: ['claude-sonnet-4-5', 'claude-opus-4-1', 'claude-haiku-4-5'],
    keyPlaceholder: 'sk-ant-…',
  },
  {
    presetId: 'deepseek',
    id: 'deepseek',
    labelZh: 'DeepSeek',
    labelEn: 'DeepSeek',
    protocol: 'openai-chat-completions',
    baseUrl: 'https://api.deepseek.com/v1',
    models: ['deepseek-chat', 'deepseek-reasoner'],
    keyPlaceholder: 'sk-…',
  },
  {
    presetId: 'openrouter',
    id: 'openrouter',
    labelZh: 'OpenRouter',
    labelEn: 'OpenRouter',
    protocol: 'openai-chat-completions',
    baseUrl: 'https://openrouter.ai/api/v1',
    models: ['anthropic/claude-sonnet-4-5', 'openai/gpt-4.1', 'deepseek/deepseek-chat'],
    keyPlaceholder: 'sk-or-…',
  },
  {
    presetId: 'dashscope',
    id: 'dashscope',
    labelZh: '阿里云百炼 (DashScope)',
    labelEn: 'Alibaba DashScope',
    protocol: 'openai-chat-completions',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    models: ['qwen3-coder-plus', 'qwen-plus', 'qwen-max'],
    keyPlaceholder: 'sk-…',
  },
  {
    presetId: 'kimi',
    id: 'kimi',
    labelZh: 'Kimi (Moonshot)',
    labelEn: 'Kimi (Moonshot)',
    protocol: 'openai-chat-completions',
    baseUrl: 'https://api.moonshot.cn/v1',
    models: ['kimi-k2-0905-preview', 'moonshot-v1-128k'],
    keyPlaceholder: 'sk-…',
  },
  {
    presetId: 'minimax',
    id: 'minimax',
    labelZh: 'MiniMax',
    labelEn: 'MiniMax',
    protocol: 'anthropic-messages',
    baseUrl: 'https://api.minimaxi.com/anthropic',
    models: ['MiniMax-M1', 'MiniMax-Text-01'],
    keyPlaceholder: 'MiniMax API key',
  },
  {
    presetId: 'zhipu',
    id: 'zhipu',
    labelZh: '智谱 GLM',
    labelEn: 'Zhipu GLM',
    protocol: 'openai-chat-completions',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    models: ['glm-4.5', 'glm-4.5-air', 'glm-4-plus'],
    keyPlaceholder: '{id}.{secret}',
  },
  {
    presetId: 'custom',
    id: '',
    labelZh: '自定义',
    labelEn: 'Custom',
    protocol: 'openai-chat-completions',
    baseUrl: '',
    models: [],
    keyPlaceholder: 'API key',
  },
];

export const HUB_PROVIDER_PROTOCOLS: ReadonlyArray<{
  id: HubProviderProtocol;
  labelZh: string;
  labelEn: string;
  shortLabel: string;
}> = [
  {
    id: 'openai-responses',
    labelZh: 'OpenAI Responses（Codex / OpenCode V2）',
    labelEn: 'OpenAI Responses (Codex / OpenCode V2)',
    shortLabel: 'OpenAI Responses',
  },
  {
    id: 'openai-chat-completions',
    labelZh: 'OpenAI Chat Completions（OpenAI 兼容 / 中转站）',
    labelEn: 'OpenAI Chat Completions (OpenAI-compatible)',
    shortLabel: 'OpenAI Chat',
  },
  {
    id: 'anthropic-messages',
    labelZh: 'Anthropic Messages（Claude / Claude Agent SDK / OpenCode V2）',
    labelEn: 'Anthropic Messages (Claude / Claude Agent SDK / OpenCode V2)',
    shortLabel: 'Anthropic',
  },
];

export function protocolShortLabel(protocol: string): string {
  const hit = HUB_PROVIDER_PROTOCOLS.find((p) => p.id === protocol);
  return hit ? hit.shortLabel : protocol;
}

const INVISIBLE_EDGE_RE =
  /^[\s\u200B-\u200F\u202A-\u202E\u2060\uFEFF]+|[\s\u200B-\u200F\u202A-\u202E\u2060\uFEFF]+$/g;

/**
 * Strip leading/trailing whitespace, newlines, tabs, BOM and invisible paste artifacts
 * without modifying interior characters.
 */
export function sanitizeHubProviderKey(raw: string): string {
  return typeof raw === 'string' ? raw.replace(INVISIBLE_EDGE_RE, '') : '';
}

const MAX_MODEL_ID_LEN = 128;
const MAX_MODEL_SEGMENTS = 4;
const MODEL_CHARS_RE = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/;
const PROVIDER_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const SECRET_REF_RE = /^[A-Z][A-Z0-9_]{0,63}$/;

/**
 * Validate a Hub Provider model ID.
 * Mirrors Hub `isValidHubProviderModelId`: allows slash-namespaced IDs like
 * `anthropic/claude-sonnet-4-5`, `deepseek/deepseek-chat`, `accounts/fireworks/models/deepseek-v3`
 * while rejecting leading/trailing `/`, `//`, `..`, whitespace, control chars, >4 segments, >128 chars.
 */
export function isValidHubProviderModelId(raw: unknown): raw is string {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > MAX_MODEL_ID_LEN) return false;
  if (!MODEL_CHARS_RE.test(raw)) return false;
  if (raw.endsWith('/') || raw.includes('//') || raw.includes('..')) return false;
  const segments = raw.split('/');
  if (segments.length > MAX_MODEL_SEGMENTS) return false;
  return segments.every((seg) => seg.length > 0 && /^[A-Za-z0-9]/.test(seg));
}

export function isValidHubProviderId(raw: unknown): raw is string {
  return typeof raw === 'string' && PROVIDER_ID_RE.test(raw);
}

export function isValidHubProviderBaseUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return false;
  try {
    const u = new URL(trimmed);
    return (
      (u.protocol === 'https:' || u.protocol === 'http:') &&
      !u.username &&
      !u.password &&
      !u.search &&
      !u.hash
    );
  } catch {
    return false;
  }
}

export function parseModelListText(raw: string): string[] {
  return raw
    .split(/[,，\n]/)
    .map((m) => m.trim())
    .filter(Boolean);
}

function normalizeUrl(url: string): string {
  return url.trim().replace(/\/+$/, '').toLowerCase();
}

export function applyHubProviderPreset(
  currentForm: HubProviderForm,
  presetId: HubProviderPresetId,
  lang: ProviderLang = 'zh',
): HubProviderForm {
  const preset = HUB_PROVIDER_PRESETS.find((p) => p.presetId === presetId);
  if (!preset) return currentForm;
  const isEditing = currentForm.revision > 0;
  if (preset.presetId === 'custom') {
    if (isEditing) return { ...currentForm };
    return {
      ...currentForm,
      id: '',
      label: '',
      protocol: preset.protocol,
      baseUrl: '',
      models: '',
    };
  }
  return {
    ...currentForm,
    id: isEditing ? currentForm.id : preset.id,
    label: lang === 'zh' ? preset.labelZh : preset.labelEn,
    protocol: preset.protocol,
    baseUrl: preset.baseUrl,
    models: preset.models.join(', '),
  };
}

export function detectHubProviderPresetId(
  form: Pick<HubProviderForm, 'id' | 'baseUrl'>,
): HubProviderPresetId | null {
  const normUrl = normalizeUrl(form.baseUrl);
  const normId = form.id.trim().toLowerCase();
  if (!normUrl && !normId) return null;
  for (const preset of HUB_PROVIDER_PRESETS) {
    if (preset.presetId === 'custom') continue;
    if (normUrl && normalizeUrl(preset.baseUrl) === normUrl) return preset.presetId;
  }
  for (const preset of HUB_PROVIDER_PRESETS) {
    if (preset.presetId === 'custom') continue;
    if (normId && preset.id === normId && !normUrl) return preset.presetId;
  }
  return 'custom';
}

export interface HubProviderPutPayload {
  revision: number;
  provider: {
    id: string;
    label: string;
    enabled: boolean;
    protocol: HubProviderProtocol;
    baseUrl: string;
    models: string[];
    key?: string;
    secretKeyRef?: string;
  };
}

export type HubProviderFormError =
  | 'invalid_id'
  | 'invalid_label'
  | 'invalid_url'
  | 'invalid_models'
  | 'duplicate_models'
  | 'key_required'
  | 'invalid_key';

export function validateHubProviderForm(
  form: HubProviderForm,
  modelsOverride?: string[],
): { ok: true; payload: HubProviderPutPayload } | { ok: false; error: HubProviderFormError } {
  const id = form.id.trim();
  const label = form.label.trim();
  const baseUrl = form.baseUrl.trim();
  const models = modelsOverride ?? parseModelListText(form.models);
  const cleanKey = sanitizeHubProviderKey(form.key);

  if (!isValidHubProviderId(id)) return { ok: false, error: 'invalid_id' };
  if (!label || label.length > 100 || /[\x00-\x1f\x7f]/.test(label)) {
    return { ok: false, error: 'invalid_label' };
  }
  if (!isValidHubProviderBaseUrl(baseUrl)) return { ok: false, error: 'invalid_url' };
  if (models.length === 0 || models.length > 200 || models.some((m) => !isValidHubProviderModelId(m))) {
    return { ok: false, error: 'invalid_models' };
  }
  if (new Set(models).size !== models.length) {
    return { ok: false, error: 'duplicate_models' };
  }
  if (!Number.isSafeInteger(form.revision) || form.revision < 0) {
    return { ok: false, error: 'invalid_id' };
  }
  const secretKeyRef = form.secretKeyRef?.trim() || undefined;
  if (form.revision === 0 && !cleanKey && !secretKeyRef) {
    return { ok: false, error: 'key_required' };
  }
  if (cleanKey && (cleanKey.length > 8192 || /[\s\x00-\x1f\x7f]/.test(cleanKey))) {
    return { ok: false, error: 'invalid_key' };
  }
  if (secretKeyRef && (!SECRET_REF_RE.test(secretKeyRef) || cleanKey)) {
    return { ok: false, error: 'invalid_key' };
  }

  return {
    ok: true,
    payload: {
      revision: form.revision,
      provider: {
        id,
        label,
        enabled: form.enabled,
        protocol: form.protocol,
        baseUrl,
        models,
        ...(cleanKey ? { key: cleanKey } : {}),
        ...(secretKeyRef ? { secretKeyRef } : {}),
      },
    },
  };
}

// ── Parsers & Diagnostics ───────────────────────────────────────────────────

function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

export function normalizeVerification(raw: unknown): HubProviderVerification {
  if (raw === 'verified' || raw === 'failed' || raw === 'not_checked') return raw;
  return 'not_checked';
}

export function parseHubProvider(value: unknown): HubProvider | null {
  if (!isRecord(value)) return null;
  const id = typeof value.id === 'string' ? value.id : '';
  const label = typeof value.label === 'string' ? value.label : '';
  const baseUrl = typeof value.baseUrl === 'string' ? value.baseUrl : '';
  const protocol = value.protocol;
  if (
    !id ||
    !label ||
    !baseUrl ||
    (protocol !== 'openai-responses' &&
      protocol !== 'openai-chat-completions' &&
      protocol !== 'anthropic-messages') ||
    typeof value.enabled !== 'boolean' ||
    typeof value.revision !== 'number' ||
    !Number.isSafeInteger(value.revision) ||
    value.revision < 1 ||
    !Array.isArray(value.models)
  ) {
    return null;
  }
  const models = value.models.filter((m): m is string => typeof m === 'string' && m.length > 0);
  const verifiedAt =
    typeof value.verified_at === 'number' && Number.isFinite(value.verified_at)
      ? value.verified_at
      : undefined;
  const verificationMessage =
    typeof value.verification_message === 'string' && value.verification_message.trim()
      ? value.verification_message.trim()
      : undefined;
  const verificationLatencyMs =
    typeof value.verification_latency_ms === 'number' &&
    Number.isFinite(value.verification_latency_ms) &&
    value.verification_latency_ms >= 0
      ? Math.round(value.verification_latency_ms)
      : undefined;
  const compatibleRuntimes = Array.isArray(value.compatible_runtimes)
    ? value.compatible_runtimes.filter((r): r is string => typeof r === 'string')
    : [];

  return {
    id,
    label,
    enabled: value.enabled,
    protocol,
    baseUrl,
    models,
    revision: value.revision,
    updated_at:
      typeof value.updated_at === 'number' && Number.isFinite(value.updated_at)
        ? value.updated_at
        : 0,
    source: 'hub',
    credential_present: value.credential_present !== false,
    verification: normalizeVerification(value.verification),
    ...(verifiedAt !== undefined ? { verified_at: verifiedAt } : {}),
    ...(verificationMessage !== undefined ? { verification_message: verificationMessage } : {}),
    ...(verificationLatencyMs !== undefined
      ? { verification_latency_ms: verificationLatencyMs }
      : {}),
    compatible_runtimes: compatibleRuntimes,
    ...(typeof value.secret_key_ref === 'string' && SECRET_REF_RE.test(value.secret_key_ref)
      ? { secret_key_ref: value.secret_key_ref }
      : {}),
  };
}

export interface HubProviderCatalogResponse {
  ok: true;
  network_id: string;
  state: 'configured' | 'all_disabled' | 'unconfigured';
  providers: HubProvider[];
  mock?: boolean;
}

export function parseHubProviderCatalog(value: unknown): HubProviderCatalogResponse | null {
  if (!isRecord(value) || value.ok !== true || !Array.isArray(value.providers)) return null;
  const providers: HubProvider[] = [];
  for (const item of value.providers) {
    const p = parseHubProvider(item);
    if (p) providers.push(p);
  }
  const enabledCount = providers.filter((p) => p.enabled).length;
  const state: HubProviderCatalogResponse['state'] =
    value.state === 'configured' || value.state === 'all_disabled' || value.state === 'unconfigured'
      ? value.state
      : providers.length === 0
        ? 'unconfigured'
        : enabledCount === 0
          ? 'all_disabled'
          : 'configured';
  return {
    ok: true,
    network_id: typeof value.network_id === 'string' ? value.network_id : '',
    state,
    providers,
    ...(value.mock === true ? { mock: true } : {}),
  };
}

export interface HubProviderTestProbe {
  reachable: boolean;
  endpoint: string;
  http_status: number | null;
  reason: HubProviderProbeReason | string;
}

export interface HubProviderTestResult {
  ok: boolean;
  network_id: string;
  provider_id: string;
  verification: HubProviderVerification;
  verified_at: number;
  verification_message: string;
  verification_latency_ms: number;
  probe: HubProviderTestProbe;
  discovered_models?: string[];
  provider: HubProvider | null;
}

export function parseHubProviderTestResult(
  value: unknown,
  expectedProviderId?: string,
): HubProviderTestResult | null {
  if (
    !isRecord(value) ||
    typeof value.ok !== 'boolean' ||
    typeof value.provider_id !== 'string' ||
    (expectedProviderId && value.provider_id !== expectedProviderId) ||
    (value.verification !== 'verified' &&
      value.verification !== 'failed' &&
      value.verification !== 'not_checked') ||
    typeof value.verified_at !== 'number' ||
    !Number.isFinite(value.verified_at) ||
    typeof value.verification_message !== 'string' ||
    typeof value.verification_latency_ms !== 'number' ||
    !Number.isFinite(value.verification_latency_ms) ||
    !isRecord(value.probe) ||
    typeof value.probe.reachable !== 'boolean' ||
    typeof value.probe.endpoint !== 'string' ||
    (value.probe.http_status !== null &&
      (typeof value.probe.http_status !== 'number' || !Number.isFinite(value.probe.http_status))) ||
    typeof value.probe.reason !== 'string'
  ) {
    return null;
  }

  let discoveredModels: string[] | undefined;
  if (Array.isArray(value.discovered_models)) {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const item of value.discovered_models) {
      if (typeof item !== 'string') continue;
      const trimmed = item.trim();
      if (!isValidHubProviderModelId(trimmed) || seen.has(trimmed)) continue;
      seen.add(trimmed);
      list.push(trimmed);
    }
    discoveredModels = list;
  }

  const provider =
    value.provider !== undefined && value.provider !== null
      ? parseHubProvider(value.provider)
      : null;

  return {
    ok: value.ok,
    network_id: typeof value.network_id === 'string' ? value.network_id : '',
    provider_id: value.provider_id,
    verification: value.verification,
    verified_at: value.verified_at,
    verification_message: value.verification_message,
    verification_latency_ms: Math.max(0, Math.round(value.verification_latency_ms)),
    probe: {
      reachable: value.probe.reachable,
      endpoint: value.probe.endpoint,
      http_status: value.probe.http_status,
      reason: value.probe.reason,
    },
    ...(discoveredModels !== undefined ? { discovered_models: discoveredModels } : {}),
    provider,
  };
}

export interface ProbeDiagnosticDisplay {
  tone: 'ok' | 'warn' | 'failed';
  title: string;
  advice: string;
  meta: string;
}

export function formatProbeDiagnostic(
  result: Pick<HubProviderTestResult, 'probe' | 'verification' | 'verification_latency_ms' | 'verification_message'>,
  lang: ProviderLang,
): ProbeDiagnosticDisplay {
  const reason = typeof result.probe.reason === 'string' ? result.probe.reason.trim() : '';
  const isOk =
    result.verification === 'verified' ||
    result.probe.reachable === true ||
    reason === 'ok' ||
    reason === 'ok_fallback';
  const isWarn =
    !isOk &&
    (reason === 'rate_limit' ||
      reason === 'timeout' ||
      reason === 'host_not_allowlisted' ||
      result.verification === 'not_checked');
  const tone: 'ok' | 'warn' | 'failed' = isOk ? 'ok' : isWarn ? 'warn' : 'failed';

  const advice = tProbeReason(lang, reason, {
    endpoint: result.probe.endpoint || '/',
    status: result.probe.http_status ?? '—',
  });

  const latencyMs =
    typeof result.verification_latency_ms === 'number' &&
    Number.isFinite(result.verification_latency_ms) &&
    result.verification_latency_ms >= 0
      ? Math.round(result.verification_latency_ms)
      : null;

  const title = isOk
    ? latencyMs !== null
      ? tProvider(lang, 'verificationVerifiedLatency', { ms: latencyMs })
      : tProvider(lang, 'verificationVerified')
    : result.verification === 'not_checked'
      ? tProvider(lang, 'verificationNotChecked')
      : tProvider(lang, 'verificationFailed');

  const metaParts: string[] = [];
  if (typeof result.probe.http_status === 'number' && Number.isFinite(result.probe.http_status)) {
    metaParts.push(`HTTP ${result.probe.http_status}`);
  }
  if (result.probe.endpoint?.trim()) {
    metaParts.push(result.probe.endpoint.trim());
  }
  if (latencyMs !== null) {
    metaParts.push(`${latencyMs}ms`);
  }

  return { tone, title, advice, meta: metaParts.join(' · ') };
}

export function verificationBadgeInfo(
  provider: Pick<
    HubProvider,
    'verification' | 'verification_latency_ms' | 'verified_at' | 'verification_message'
  >,
): { status: HubProviderVerification; latencyMs: number | null; message: string | null } {
  const status = normalizeVerification(provider.verification);
  const latencyMs =
    status === 'verified' &&
    typeof provider.verification_latency_ms === 'number' &&
    Number.isFinite(provider.verification_latency_ms) &&
    provider.verification_latency_ms >= 0
      ? Math.round(provider.verification_latency_ms)
      : null;
  const message =
    typeof provider.verification_message === 'string' && provider.verification_message.trim()
      ? provider.verification_message.trim()
      : null;
  return { status, latencyMs, message };
}

// ── Cross-runtime Bindings & Batch Sync ─────────────────────────────────────

export type HubProviderDriftState = 'in_sync' | 'outdated' | 'disabled_upstream';

export interface HubProviderBindingRow {
  target_id: string;
  target_kind: 'daemon' | 'node';
  runtime: string;
  alias: string | null;
  display_name: string;
  online: boolean;
  provider_revision: number;
  applied_revision: number | null;
  applied_at: number | null;
  status: string;
  last_error: string | null;
  last_request_id: string | null;
  last_attempted_at: number | null;
  drift: HubProviderDriftState;
}

export interface HubProviderBindingsSummary {
  total: number;
  in_sync: number;
  outdated: number;
  disabled_upstream: number;
}

export interface HubProviderBindingsResponse {
  ok: true;
  network_id: string;
  provider_id: string;
  provider_revision: number;
  provider_enabled: boolean;
  summary: HubProviderBindingsSummary;
  bindings: HubProviderBindingRow[];
}

export function formatBindingRuntimeLabel(runtime: string, targetKind: 'daemon' | 'node'): string {
  const normalized = (runtime || '').trim().toLowerCase();
  if (normalized === 'codex-tui') return 'Codex TUI';
  if (normalized === 'codex') return 'Codex';
  if (normalized === 'opencode-v2' || normalized === 'opencode-cli' || normalized === 'opencode') {
    return 'OpenCode V2';
  }
  if (
    normalized === 'claude-agent-sdk' ||
    normalized === 'claude-sdk' ||
    normalized === 'claude' ||
    normalized === 'agent-sdk'
  ) {
    return 'Claude Agent SDK';
  }
  if (runtime.trim()) return runtime.trim();
  return targetKind === 'daemon' ? 'Codex Daemon' : 'Node';
}

export function summarizeProviderBindings(
  bindings: readonly Pick<HubProviderBindingRow, 'drift'>[],
): HubProviderBindingsSummary {
  let in_sync = 0;
  let outdated = 0;
  let disabled_upstream = 0;
  for (const row of bindings) {
    if (row.drift === 'in_sync') in_sync += 1;
    else if (row.drift === 'outdated') outdated += 1;
    else if (row.drift === 'disabled_upstream') disabled_upstream += 1;
  }
  return { total: bindings.length, in_sync, outdated, disabled_upstream };
}

export function outdatedBindingTargetIds(
  bindings: readonly Pick<HubProviderBindingRow, 'target_id' | 'drift'>[],
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const b of bindings) {
    if (b.drift === 'outdated' && b.target_id && !seen.has(b.target_id)) {
      seen.add(b.target_id);
      out.push(b.target_id);
    }
  }
  return out;
}

export function parseHubProviderBindings(
  value: unknown,
  expectedProviderId?: string,
): HubProviderBindingsResponse | null {
  if (
    !isRecord(value) ||
    value.ok !== true ||
    typeof value.provider_id !== 'string' ||
    (expectedProviderId && value.provider_id !== expectedProviderId) ||
    typeof value.provider_revision !== 'number' ||
    !Number.isSafeInteger(value.provider_revision) ||
    typeof value.provider_enabled !== 'boolean' ||
    !Array.isArray(value.bindings)
  ) {
    return null;
  }

  const bindings: HubProviderBindingRow[] = [];
  for (const raw of value.bindings) {
    if (
      !isRecord(raw) ||
      typeof raw.target_id !== 'string' ||
      !raw.target_id ||
      (raw.target_kind !== 'daemon' && raw.target_kind !== 'node') ||
      typeof raw.runtime !== 'string' ||
      (raw.alias !== null && raw.alias !== undefined && typeof raw.alias !== 'string') ||
      typeof raw.online !== 'boolean' ||
      typeof raw.provider_revision !== 'number' ||
      !Number.isSafeInteger(raw.provider_revision) ||
      (raw.applied_revision !== null &&
        raw.applied_revision !== undefined &&
        (typeof raw.applied_revision !== 'number' || !Number.isSafeInteger(raw.applied_revision))) ||
      (raw.drift !== 'in_sync' && raw.drift !== 'outdated' && raw.drift !== 'disabled_upstream')
    ) {
      return null;
    }

    const alias = typeof raw.alias === 'string' && raw.alias.trim() ? raw.alias.trim() : null;
    bindings.push({
      target_id: raw.target_id,
      target_kind: raw.target_kind,
      runtime: raw.runtime,
      alias,
      display_name: alias ?? raw.target_id,
      online: raw.online,
      provider_revision: raw.provider_revision,
      applied_revision: typeof raw.applied_revision === 'number' ? raw.applied_revision : null,
      applied_at:
        typeof raw.applied_at === 'number' && Number.isFinite(raw.applied_at)
          ? raw.applied_at
          : null,
      status: typeof raw.status === 'string' ? raw.status : 'unknown',
      last_error:
        typeof raw.last_error === 'string' && raw.last_error.trim() ? raw.last_error.trim() : null,
      last_request_id: typeof raw.last_request_id === 'string' ? raw.last_request_id : null,
      last_attempted_at:
        typeof raw.last_attempted_at === 'number' && Number.isFinite(raw.last_attempted_at)
          ? raw.last_attempted_at
          : null,
      drift: raw.drift,
    });
  }

  const computed = summarizeProviderBindings(bindings);
  const rawSummary = isRecord(value.summary) ? value.summary : null;
  const summary: HubProviderBindingsSummary =
    rawSummary &&
    typeof rawSummary.total === 'number' &&
    Number.isSafeInteger(rawSummary.total) &&
    typeof rawSummary.in_sync === 'number' &&
    Number.isSafeInteger(rawSummary.in_sync) &&
    typeof rawSummary.outdated === 'number' &&
    Number.isSafeInteger(rawSummary.outdated) &&
    typeof rawSummary.disabled_upstream === 'number' &&
    Number.isSafeInteger(rawSummary.disabled_upstream)
      ? {
          total: rawSummary.total,
          in_sync: rawSummary.in_sync,
          outdated: rawSummary.outdated,
          disabled_upstream: rawSummary.disabled_upstream,
        }
      : computed;

  return {
    ok: true,
    network_id: typeof value.network_id === 'string' ? value.network_id : '',
    provider_id: value.provider_id,
    provider_revision: value.provider_revision,
    provider_enabled: value.provider_enabled,
    summary,
    bindings,
  };
}

export interface HubProviderSyncItemResult {
  ok: boolean;
  targetId: string;
  targetKind: 'daemon' | 'node' | string;
  runtime: string;
  status?: string;
  requestId?: string;
  appliedRevision?: number;
  error?: string;
}

export interface HubProviderSyncSummary {
  requested: number;
  succeeded: number;
  queued: number;
  failed: number;
}

export interface HubProviderSyncResponse {
  ok: boolean;
  network_id: string;
  provider_id: string;
  provider_revision: number;
  summary: HubProviderSyncSummary;
  results: HubProviderSyncItemResult[];
}

export function parseHubProviderSyncResult(
  value: unknown,
  expectedProviderId?: string,
): HubProviderSyncResponse | null {
  if (
    !isRecord(value) ||
    typeof value.ok !== 'boolean' ||
    typeof value.provider_id !== 'string' ||
    (expectedProviderId && value.provider_id !== expectedProviderId) ||
    typeof value.provider_revision !== 'number' ||
    !Number.isSafeInteger(value.provider_revision) ||
    !isRecord(value.summary) ||
    !Array.isArray(value.results)
  ) {
    return null;
  }

  const results: HubProviderSyncItemResult[] = [];
  for (const raw of value.results) {
    if (
      !isRecord(raw) ||
      typeof raw.ok !== 'boolean' ||
      typeof raw.targetId !== 'string' ||
      !raw.targetId
    ) {
      return null;
    }
    results.push({
      ok: raw.ok,
      targetId: raw.targetId,
      targetKind: typeof raw.targetKind === 'string' ? raw.targetKind : 'node',
      runtime: typeof raw.runtime === 'string' ? raw.runtime : '',
      ...(typeof raw.status === 'string' ? { status: raw.status } : {}),
      ...(typeof raw.requestId === 'string' ? { requestId: raw.requestId } : {}),
      ...(typeof raw.appliedRevision === 'number' && Number.isSafeInteger(raw.appliedRevision)
        ? { appliedRevision: raw.appliedRevision }
        : {}),
      ...(typeof raw.error === 'string' && raw.error.trim() ? { error: raw.error.trim() } : {}),
    });
  }

  const s = value.summary;
  return {
    ok: value.ok,
    network_id: typeof value.network_id === 'string' ? value.network_id : '',
    provider_id: value.provider_id,
    provider_revision: value.provider_revision,
    summary: {
      requested:
        typeof s.requested === 'number' && Number.isSafeInteger(s.requested)
          ? s.requested
          : results.length,
      succeeded:
        typeof s.succeeded === 'number' && Number.isSafeInteger(s.succeeded)
          ? s.succeeded
          : results.filter((r) => r.ok && r.status !== 'queued' && r.status !== 'pending').length,
      queued:
        typeof s.queued === 'number' && Number.isSafeInteger(s.queued)
          ? s.queued
          : results.filter((r) => r.ok && (r.status === 'queued' || r.status === 'pending')).length,
      failed:
        typeof s.failed === 'number' && Number.isSafeInteger(s.failed)
          ? s.failed
          : results.filter((r) => !r.ok).length,
    },
    results,
  };
}

/**
 * Detect whether an upstream Hub response represents a legacy Hub lacking `#6098`
 * endpoints (404 without `hub_provider_not_found`, 405, 501, or HTML fallback page).
 */
export function isLegacyHubProviderEndpointResponse(
  status: number,
  contentType: string,
  text: string,
  parsed: Record<string, unknown> | null,
): boolean {
  if (status === 405 || status === 501) return true;
  if (contentType.toLowerCase().includes('text/html') || text.trim().startsWith('<')) return true;
  if (status === 404) {
    const err = typeof parsed?.error === 'string' ? parsed.error : '';
    if (err === 'hub_provider_not_found' || err === 'provider_not_found') return false;
    return true;
  }
  return false;
}

export function buildHubProviderQuery(networkId?: string | null): string {
  const trimmed = typeof networkId === 'string' ? networkId.trim() : '';
  return trimmed ? `?network_id=${encodeURIComponent(trimmed)}` : '';
}

export function hostOfBaseUrl(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}
