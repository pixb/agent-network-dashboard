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
 * Proxy for Hub `GET /api/providers/:id/bindings` (`#6098`).
 * Gracefully reports `{ ok: false, unsupported: true }` on legacy Hubs (404/405/501/HTML).
 */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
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
        provider_revision: 3,
        provider_enabled: true,
        summary: { total: 3, in_sync: 1, outdated: 2, disabled_upstream: 0 },
        bindings: [
          {
            target_id: 'n_daemon_codex1',
            target_kind: 'daemon',
            runtime: 'codex-tui',
            alias: 'codex-host-1',
            online: true,
            provider_revision: 3,
            applied_revision: 3,
            applied_at: now - 300_000,
            status: 'succeeded',
            last_error: null,
            last_request_id: 'req_m1',
            last_attempted_at: now - 300_000,
            drift: 'in_sync',
          },
          {
            target_id: 'n_oc_worker1',
            target_kind: 'node',
            runtime: 'opencode-v2',
            alias: null,
            online: true,
            provider_revision: 3,
            applied_revision: 2,
            applied_at: now - 1200_000,
            status: 'succeeded',
            last_error: null,
            last_request_id: 'req_m2',
            last_attempted_at: now - 1200_000,
            drift: 'outdated',
          },
          {
            target_id: 'n_claude_worker1',
            target_kind: 'node',
            runtime: 'claude-agent-sdk',
            alias: 'claude-sdk-dev',
            online: true,
            provider_revision: 3,
            applied_revision: 1,
            applied_at: now - 2400_000,
            status: 'succeeded',
            last_error: null,
            last_request_id: 'req_m3',
            last_attempted_at: now - 2400_000,
            drift: 'outdated',
          },
        ],
      },
      { headers: NO_STORE },
    );
  }

  try {
    const res = await hubFetch(
      `/api/providers/${encodeURIComponent(id)}/bindings${buildHubProviderQuery(networkId)}`,
      { headers: { Accept: 'application/json' } },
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

    if (res.ok && !('bindings' in parsed)) {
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
