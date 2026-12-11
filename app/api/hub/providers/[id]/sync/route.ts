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
 * Proxy for Hub `POST /api/providers/:id/sync` (`#6098`).
 * Allowlists `{ targetIds?, force?, waitMs? }` and gracefully handles legacy Hub 404/405/501.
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

  const payload: Record<string, unknown> = {};
  const rawText = await req.text().catch(() => '');
  if (rawText.trim()) {
    const parsedBody = tryParseJson(rawText);
    if (!parsedBody) {
      return Response.json({ ok: false, error: 'invalid_json' }, { status: 400, headers: NO_STORE });
    }
    if (Array.isArray(parsedBody.targetIds)) {
      const ids = parsedBody.targetIds.filter(
        (t): t is string => typeof t === 'string' && t.trim().length > 0,
      );
      if (ids.length > 0) payload.targetIds = ids;
    }
    if (parsedBody.force === true) payload.force = true;
    if (
      typeof parsedBody.waitMs === 'number' &&
      Number.isFinite(parsedBody.waitMs) &&
      parsedBody.waitMs > 0
    ) {
      payload.waitMs = Math.round(parsedBody.waitMs);
    }
  }

  if (process.env.MOCK_PROVIDERS === '1') {
    const ids = Array.isArray(payload.targetIds) ? (payload.targetIds as string[]) : ['n_oc_worker1'];
    return Response.json(
      {
        ok: true,
        mock: true,
        network_id: networkId || 'net_mock',
        provider_id: id,
        provider_revision: 3,
        summary: { requested: ids.length, succeeded: ids.length, queued: 0, failed: 0 },
        results: ids.map((targetId) => ({
          ok: true,
          targetId,
          targetKind: 'node',
          runtime: 'opencode-v2',
          status: 'succeeded',
          appliedRevision: 3,
        })),
      },
      { headers: NO_STORE },
    );
  }

  try {
    const res = await hubFetch(
      `/api/providers/${encodeURIComponent(id)}/sync${buildHubProviderQuery(networkId)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(payload),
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

    if (res.ok && !('results' in parsed)) {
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
