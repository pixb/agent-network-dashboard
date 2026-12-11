import { requireDashboardAuth } from '@/app/lib/dashboard-auth';
import { hubFetch } from '@/app/lib/hub';
import {
  buildHubProviderQuery,
  isLegacyHubProviderEndpointResponse,
  isValidHubProviderId,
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

/**
 * Proxy for Hub `POST /api/providers/:id/test` (`#6098`).
 * Never transmits or logs plaintext API keys; gracefully flags legacy Hubs (404/405/501/HTML)
 * with `{ ok: false, unsupported: true }` while preserving real `hub_provider_not_found` 404s.
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const authFailure = await requireDashboardAuth();
  if (authFailure) return authFailure;

  const { id } = await ctx.params;
  if (!isValidHubProviderId(id)) {
    return Response.json(
      { ok: false, error: 'invalid_hub_provider' },
      { status: 400, headers: NO_STORE },
    );
  }

  const networkId = new URL(req.url).searchParams.get('network_id');

  if (process.env.MOCK_PROVIDERS === '1') {
    const now = Date.now();
    return Response.json(
      {
        ok: true,
        mock: true,
        network_id: networkId || 'net_mock',
        provider_id: id,
        verification: 'verified',
        verified_at: now,
        verification_message: 'Verified via GET /models (HTTP 200)',
        verification_latency_ms: 118,
        probe: { reachable: true, endpoint: '/models', http_status: 200, reason: 'ok' },
        discovered_models: ['anthropic/claude-sonnet-4-5', 'openai/gpt-4.1', 'deepseek/deepseek-chat'],
        provider: null,
      },
      { headers: NO_STORE },
    );
  }

  try {
    const res = await hubFetch(
      `/api/providers/${encodeURIComponent(id)}/test${buildHubProviderQuery(networkId)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: '{}',
      },
    );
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

    if (res.ok && !('probe' in parsed)) {
      return Response.json(
        { ok: false, unsupported: true, error: 'legacy_hub_unsupported' },
        { status: 200, headers: NO_STORE },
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
