import { requireDashboardAuth } from '@/app/lib/dashboard-auth';
import { hubFetch } from '@/app/lib/hub';
import { buildTokenUsageHubPath } from '@/app/lib/token-usage';

/**
 * Proxy for CommHub read-only `GET /api/token-usage`.
 * Forwards user session token via `hubFetch`, enforces network & query allowlist,
 * and propagates upstream non-2xx errors without fabricating empty totals.
 */
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const authFailure = await requireDashboardAuth();
  if (authFailure) return authFailure;

  const { searchParams } = new URL(req.url);
  const hubPath = buildTokenUsageHubPath(searchParams);

  try {
    const res = await hubFetch(hubPath);
    const ct = res.headers.get('content-type') || '';
    if (!res.ok) {
      const detail = ct.includes('application/json')
        ? await res.json().catch(() => null)
        : null;
      return Response.json(
        {
          ok: false,
          unavailable: res.status === 404,
          error: detail?.error || detail?.message || `CommHub /api/token-usage ${res.status}`,
        },
        { status: res.status, headers: { 'Cache-Control': 'no-store' } },
      );
    }

    if (!ct.includes('application/json')) {
      return Response.json(
        { ok: false, error: 'CommHub /api/token-usage returned non-JSON response' },
        { status: 502, headers: { 'Cache-Control': 'no-store' } },
      );
    }

    const data = await res.json();
    return Response.json(data, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    return Response.json(
      { ok: false, error: err instanceof Error ? err.message : 'hub request failed' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
