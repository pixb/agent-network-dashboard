import { requireDashboardAuth } from '@/app/lib/dashboard-auth';
import { hubFetch } from '@/app/lib/hub';
import {
  buildHubProviderQuery,
  isLegacyHubProviderEndpointResponse,
  sanitizeHubProviderKey,
  type HubProvider,
} from '@/app/lib/hub-providers';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

function tryParseJson(text: string): Record<string, unknown> | null {
  if (!text) return null;
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function mockHubProviders(): HubProvider[] {
  const now = Date.now();
  return [
    {
      id: 'openai',
      label: 'OpenAI',
      enabled: true,
      protocol: 'openai-responses',
      baseUrl: 'https://api.openai.com/v1',
      models: ['gpt-5.4', 'gpt-5.4-mini', 'gpt-4.1'],
      revision: 3,
      updated_at: now - 3600_000,
      source: 'hub',
      credential_present: true,
      verification: 'verified',
      verified_at: now - 120_000,
      verification_message: 'Verified via GET /models (HTTP 200)',
      verification_latency_ms: 142,
      compatible_runtimes: ['codex-tui'],
    },
    {
      id: 'openrouter',
      label: 'OpenRouter',
      enabled: true,
      protocol: 'openai-chat-completions',
      baseUrl: 'https://openrouter.ai/api/v1',
      models: ['anthropic/claude-sonnet-4-5', 'openai/gpt-4.1', 'deepseek/deepseek-chat'],
      revision: 2,
      updated_at: now - 1800_000,
      source: 'hub',
      credential_present: true,
      verification: 'not_checked',
      compatible_runtimes: [],
    },
    {
      id: 'anthropic',
      label: 'Anthropic',
      enabled: true,
      protocol: 'anthropic-messages',
      baseUrl: 'https://api.anthropic.com',
      models: ['claude-sonnet-4-5', 'claude-opus-4-1'],
      revision: 1,
      updated_at: now - 900_000,
      source: 'hub',
      credential_present: true,
      verification: 'failed',
      verified_at: now - 60_000,
      verification_message: 'Authentication failed on /v1/models (HTTP 401)',
      compatible_runtimes: [],
    },
  ];
}

export async function GET(req: Request) {
  const authFailure = await requireDashboardAuth();
  if (authFailure) return authFailure;

  const networkId = new URL(req.url).searchParams.get('network_id');
  if (process.env.MOCK_PROVIDERS === '1') {
    return Response.json(
      {
        ok: true,
        mock: true,
        network_id: networkId || 'net_mock',
        state: 'configured',
        providers: mockHubProviders(),
      },
      { headers: NO_STORE },
    );
  }

  try {
    const res = await hubFetch(`/api/providers${buildHubProviderQuery(networkId)}`);
    const ct = res.headers.get('content-type') || '';
    const text = await res.text().catch(() => '');
    const parsed = tryParseJson(text);

    if (isLegacyHubProviderEndpointResponse(res.status, ct, text, parsed)) {
      return Response.json(
        { ok: false, unsupported: true, providers: [], error: 'legacy_hub_unsupported' },
        { status: 200, headers: NO_STORE },
      );
    }

    if (!res.ok) {
      return Response.json(
        {
          ok: false,
          error:
            (typeof parsed?.error === 'string' && parsed.error) ||
            (typeof parsed?.message === 'string' && parsed.message) ||
            `hub ${res.status}`,
          providers: [],
        },
        { status: res.status, headers: NO_STORE },
      );
    }

    if (!parsed) {
      return Response.json(
        { ok: false, error: 'hub_not_json', providers: [] },
        { status: 502, headers: NO_STORE },
      );
    }

    return Response.json(parsed, { headers: NO_STORE });
  } catch (err) {
    return Response.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : 'hub_request_failed',
        providers: [],
      },
      { status: 502, headers: NO_STORE },
    );
  }
}

export async function PUT(req: Request) {
  const authFailure = await requireDashboardAuth();
  if (authFailure) return authFailure;

  const networkId = new URL(req.url).searchParams.get('network_id');

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return Response.json({ ok: false, error: 'invalid_json' }, { status: 400, headers: NO_STORE });
  }

  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    return Response.json({ ok: false, error: 'invalid_json' }, { status: 400, headers: NO_STORE });
  }
  const body = rawBody as Record<string, unknown>;
  const revision = body.revision;
  const rawProvider = body.provider;
  if (
    typeof revision !== 'number' ||
    !Number.isSafeInteger(revision) ||
    revision < 0 ||
    !rawProvider ||
    typeof rawProvider !== 'object' ||
    Array.isArray(rawProvider)
  ) {
    return Response.json(
      { ok: false, error: 'invalid_hub_provider' },
      { status: 400, headers: NO_STORE },
    );
  }

  const p = rawProvider as Record<string, unknown>;
  const cleanKey = typeof p.key === 'string' ? sanitizeHubProviderKey(p.key) : '';
  const cleanSecretRef = typeof p.secretKeyRef === 'string' ? p.secretKeyRef.trim() : '';

  const forwardedProvider: Record<string, unknown> = {
    id: typeof p.id === 'string' ? p.id.trim() : p.id,
    label: typeof p.label === 'string' ? p.label.trim() : p.label,
    enabled: p.enabled,
    protocol: p.protocol,
    baseUrl: typeof p.baseUrl === 'string' ? p.baseUrl.trim() : p.baseUrl,
    models: Array.isArray(p.models)
      ? p.models.map((m) => (typeof m === 'string' ? m.trim() : m))
      : p.models,
    ...(cleanKey ? { key: cleanKey } : {}),
    ...(cleanSecretRef ? { secretKeyRef: cleanSecretRef } : {}),
  };

  if (process.env.MOCK_PROVIDERS === '1') {
    return Response.json(
      {
        ok: true,
        mock: true,
        network_id: networkId || 'net_mock',
        provider: {
          ...forwardedProvider,
          key: undefined,
          revision: revision + 1,
          updated_at: Date.now(),
          source: 'hub',
          credential_present: true,
          verification: 'not_checked',
          compatible_runtimes:
            forwardedProvider.protocol === 'openai-responses' ? ['codex-tui'] : [],
        },
      },
      { headers: NO_STORE },
    );
  }

  try {
    const res = await hubFetch(`/api/providers${buildHubProviderQuery(networkId)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ revision, provider: forwardedProvider }),
    });
    const ct = res.headers.get('content-type') || '';
    const text = await res.text().catch(() => '');
    const parsed = tryParseJson(text);

    if (isLegacyHubProviderEndpointResponse(res.status, ct, text, parsed)) {
      return Response.json(
        { ok: false, unsupported: true, error: 'legacy_hub_unsupported' },
        { status: 200, headers: NO_STORE },
      );
    }

    if (!parsed) {
      return Response.json(
        { ok: false, error: res.ok ? 'hub_not_json' : `hub ${res.status}` },
        { status: res.ok ? 502 : res.status, headers: NO_STORE },
      );
    }

    return Response.json(parsed, { status: res.status, headers: NO_STORE });
  } catch (err) {
    return Response.json(
      { ok: false, error: err instanceof Error ? err.message : 'hub_request_failed' },
      { status: 502, headers: NO_STORE },
    );
  }
}
