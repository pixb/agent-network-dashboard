import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDashboardTokenUsageUrl,
  buildHeatmapGrid,
  buildSmoothAreaGeometry,
  buildTokenUsageHubPath,
  computeHeatmapLevel,
  formatHourBucketDisplay,
  formatSharePct,
  formatTokensCompact,
  formatTokensExact,
  formatUsd,
  normalizeTokenUsageResponse,
  parseUtcHourBucket,
  strictTotalTokens,
  type TokenUsageDailyBucket,
} from './token-usage';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const readRepoFile = (rel: string) => readFileSync(join(ROOT, rel), 'utf8');

describe('buildTokenUsageHubPath (proxy query sanitizer)', () => {
  test('forwards allowlisted params and drops unknown keys', () => {
    const qs = new URLSearchParams({
      network_id: 'net_alpha',
      since_hours: '168',
      include_windows: '1',
      include_series: 'true',
      include_breakdown: '1',
      series_days: '30',
      node_id: 'node_1',
      token: 'secret_should_drop',
      evil: '1',
    });
    const path = buildTokenUsageHubPath(qs);
    assert.equal(
      path,
      '/api/token-usage?network_id=net_alpha&since_hours=168&include_windows=1&include_series=1&include_breakdown=1&series_days=30&node_id=node_1',
    );
  });

  test('omits network_id when "all" and clamps since_hours / series_days', () => {
    const qs = new URLSearchParams({
      network_id: 'all',
      since_hours: '999999',
      series_days: '999',
    });
    const path = buildTokenUsageHubPath(qs);
    assert.equal(path, '/api/token-usage?since_hours=2160&series_days=90');
  });

  test('defaults since_hours to 24 and clamps floor to 1', () => {
    assert.equal(buildTokenUsageHubPath(new URLSearchParams()), '/api/token-usage?since_hours=24');
    assert.equal(
      buildTokenUsageHubPath(new URLSearchParams({ since_hours: '0' })),
      '/api/token-usage?since_hours=1',
    );
  });
});

describe('buildDashboardTokenUsageUrl', () => {
  test('maps 24h / 7d / 30d presets to expected query strings', () => {
    const u24 = buildDashboardTokenUsageUrl('net_1', '24h');
    const u7 = buildDashboardTokenUsageUrl('net_1', '7d');
    const u30 = buildDashboardTokenUsageUrl('net_1', '30d');
    assert.ok(u24.includes('network_id=net_1'));
    assert.ok(u24.includes('since_hours=24'));
    assert.ok(u7.includes('since_hours=168'));
    assert.ok(u30.includes('since_hours=720'));
    assert.ok(u30.includes('include_windows=1'));
    assert.ok(u30.includes('include_series=1'));
    assert.ok(u30.includes('include_breakdown=1'));
  });
});

describe('normalizeTokenUsageResponse (strict accounting + legacy Hub fallback)', () => {
  test('never folds cache_read_tokens into total_tokens', () => {
    assert.equal(strictTotalTokens(1200, 300), 1500);
    const out = normalizeTokenUsageResponse({
      ok: true,
      network_id: 'net_main',
      since_hours: 24,
      totals: {
        input_tokens: 1000,
        output_tokens: 250,
        cache_read_tokens: 900_000,
        // Even if an upstream mistakenly summed cache into total_tokens, client enforces input + output.
        total_tokens: 901_250,
        cost_usd: 0.42,
      },
      nodes: [
        {
          node_id: 'n_1',
          alias: 'alpha',
          input_tokens: 1000,
          output_tokens: 250,
          total_tokens: 901_250,
          cache_read_tokens: 900_000,
          turns: 12,
          cost_usd: 0.42,
          models: 2,
          first_hour: '2026-12-09T01',
          last_hour: '2026-12-09T13',
        },
      ],
    });
    assert.equal(out.totals.total_tokens, 1250);
    assert.equal(out.totals.cache_read_tokens, 900_000);
    assert.equal(out.nodes[0].total_tokens, 1250);
    assert.equal(out.nodes[0].cache_read_tokens, 900_000);
    assert.equal(out.totalTurns, 12);
  });

  test('gracefully degrades on legacy Hub response missing series and breakdown fields', () => {
    const out = normalizeTokenUsageResponse({
      ok: true,
      network_id: 'net_legacy',
      since_hours: 24,
      nodes: [
        {
          node_id: 'n_b',
          alias: 'beta',
          input_tokens: 200,
          output_tokens: 100,
          cache_read_tokens: 500,
          turns: 3,
          cost_usd: 0.01,
          models: 1,
        },
        {
          node_id: 'n_a',
          alias: 'alpha',
          input_tokens: 800,
          output_tokens: 400,
          cache_read_tokens: 1000,
          turns: 8,
          cost_usd: 0.05,
          models: 2,
        },
      ],
      coverage: {
        reporting_nodes: 2,
        capable_nodes: 10,
        sessions_with_version: 15,
        sessions_without_known_version: 4,
      },
    });

    assert.equal(out.hasHourlySeries, false);
    assert.equal(out.hasDailySeries, false);
    assert.equal(out.hasModelBreakdown, false);
    assert.equal(out.hasDepartmentBreakdown, false);
    assert.equal(out.hourly24h, null);
    assert.equal(out.daily30d, null);
    assert.equal(out.byModel, null);
    assert.equal(out.byDepartment, null);

    // Nodes sorted by total_tokens DESC; totals aggregated from nodes when totals omitted
    assert.deepEqual(out.nodes.map((n) => n.alias), ['alpha', 'beta']);
    assert.deepEqual(out.totals, {
      input_tokens: 1000,
      output_tokens: 500,
      cache_read_tokens: 1500,
      total_tokens: 1500,
      cost_usd: 0.06,
    });
    assert.equal(out.coverage?.capable_nodes, 10);
  });

  test('parses full #6053 Hub response including null department buckets', () => {
    const out = normalizeTokenUsageResponse({
      ok: true,
      network_id: 'net_new',
      since_hours: 24,
      hourly_24h: [
        { hour: '2026-12-09T12', input_tokens: 500, output_tokens: 100, total_tokens: 600, cache_read_tokens: 2000, cost_usd: 0.01 },
        { hour: '2026-12-09T13', input_tokens: 1200, output_tokens: 300, total_tokens: 1500, cache_read_tokens: 4000, cost_usd: 0.02 },
      ],
      daily_30d: [
        { date: '2026-12-08', input_tokens: 0, output_tokens: 0, total_tokens: 0, cache_read_tokens: 0, cost_usd: 0, active_nodes: 0 },
        { date: '2026-12-09', input_tokens: 1700, output_tokens: 400, total_tokens: 2100, cache_read_tokens: 6000, cost_usd: 0.03, active_nodes: 2 },
      ],
      by_model: [
        { model: 'anthropic/claude-sonnet-4-6', node_count: 2, input_tokens: 1700, output_tokens: 400, total_tokens: 2100, cache_read_tokens: 6000, cost_usd: 0.03 },
      ],
      by_department: [
        { department_id: null, department_name: null, node_count: 1, input_tokens: 200, output_tokens: 100, total_tokens: 300, cache_read_tokens: 1000, cost_usd: 0.002 },
        { department_id: 'dept_rd', department_name: '研发部', node_count: 1, input_tokens: 1500, output_tokens: 300, total_tokens: 1800, cache_read_tokens: 5000, cost_usd: 0.028 },
      ],
    });

    assert.equal(out.hasHourlySeries, true);
    assert.equal(out.hasDailySeries, true);
    assert.equal(out.hasModelBreakdown, true);
    assert.equal(out.hasDepartmentBreakdown, true);
    assert.equal(out.hourly24h?.length, 2);
    assert.equal(out.daily30d?.length, 2);
    // byDepartment sorted DESC
    assert.equal(out.byDepartment?.[0].department_name, '研发部');
    assert.equal(out.byDepartment?.[1].department_id, null);
    assert.equal(out.byDepartment?.[1].department_name, null);
  });
});

describe('formatting and UTC hour conversion', () => {
  test('formats compact tokens, exact tokens, USD, and shares', () => {
    assert.equal(formatTokensCompact(0), '0');
    assert.equal(formatTokensCompact(842), '842');
    assert.equal(formatTokensCompact(12_400), '12.4K');
    assert.equal(formatTokensCompact(1_520_000), '1.52M');
    assert.equal(formatTokensCompact(2_340_000_000), '2.34B');
    assert.equal(formatTokensExact(1_234_567), '1,234,567');
    assert.equal(formatUsd(0), '$0.00');
    assert.equal(formatUsd(0.004), '<$0.01');
    assert.equal(formatUsd(12.345), '$12.35');
    assert.equal(formatSharePct(25, 100), '25%');
    assert.equal(formatSharePct(1, 2000), '<0.1%');
    assert.equal(formatSharePct(0, 100), '0%');
  });

  test('parses UTC hour bucket strictly as UTC and shifts to target offset', () => {
    const ts = parseUtcHourBucket('2026-12-09T13');
    assert.equal(ts, Date.UTC(2026, 11, 9, 13, 0, 0));
    assert.equal(parseUtcHourBucket('bad'), null);

    const utc8 = formatHourBucketDisplay('2026-12-09T13', 480);
    assert.equal(utc8.shortTime, '21:00');
    assert.equal(utc8.fullLabel, '12-09 21:00–21:59');

    const crossDay = formatHourBucketDisplay('2026-12-09T20', 480);
    assert.equal(crossDay.fullLabel, '12-10 04:00–04:59');
  });
});

describe('30-day GitHub contribution heatmap grid', () => {
  test('maps 5 intensity tiers accurately with 0 strictly reserved for zero usage', () => {
    assert.equal(computeHeatmapLevel(0, 1000), 0);
    assert.equal(computeHeatmapLevel(1, 1000), 1);
    assert.equal(computeHeatmapLevel(200, 1000), 1);
    assert.equal(computeHeatmapLevel(350, 1000), 2);
    assert.equal(computeHeatmapLevel(600, 1000), 3);
    assert.equal(computeHeatmapLevel(1000, 1000), 4);
  });

  test('arranges 30 continuous days into Mon..Sun week columns without dropping any day', () => {
    const daily: TokenUsageDailyBucket[] = [];
    const start = Date.UTC(2026, 10, 10); // 2026-11-10 (Tuesday)
    for (let i = 0; i < 30; i++) {
      const d = new Date(start + i * 86_400_000);
      const iso = d.toISOString().slice(0, 10);
      const val = i % 5 === 0 ? 0 : (i + 1) * 1000;
      daily.push({
        date: iso,
        input_tokens: Math.round(val * 0.8),
        output_tokens: Math.round(val * 0.2),
        total_tokens: val,
        cache_read_tokens: val * 2,
        cost_usd: 0.01,
        active_nodes: val > 0 ? 3 : 0,
      });
    }

    const grid = buildHeatmapGrid(daily);
    const nonNullCells = grid.columns.flat().filter(Boolean);
    assert.equal(nonNullCells.length, 30);
    // 2026-11-10 is Tuesday -> weekday index 1 (Mon=0)
    assert.equal(grid.columns[0][0], null);
    assert.equal(grid.columns[0][1]?.date, '2026-11-10');
    assert.equal(grid.activeDays, 24);
    assert.equal(grid.peakDay?.date, daily[29].date);
    assert.equal(grid.maxTokens, 30_000);
  });
});

describe('24h smooth monotone area geometry', () => {
  test('produces non-overshooting cubic Bezier paths bounded within plot area', () => {
    const padding = { top: 18, right: 16, bottom: 30, left: 46 };
    const values = [0, 0, 5000, 0, 12000, 11800, 0, 0, 200, 9000];
    const geom = buildSmoothAreaGeometry(values, 640, 216, padding);

    assert.equal(geom.points.length, values.length);
    assert.ok(geom.linePath.startsWith('M '));
    assert.ok(geom.areaPath.endsWith(' Z'));
    // Verify no point or control-point Y dips below baselineY (186) or above top (18)
    for (const pt of geom.points) {
      assert.ok(pt.y >= padding.top && pt.y <= geom.baselineY);
    }
    const cubicMatches = [
      ...geom.linePath.matchAll(/C\s+([\d.-]+)\s+([\d.-]+),\s+([\d.-]+)\s+([\d.-]+),\s+([\d.-]+)\s+([\d.-]+)/g),
    ];
    assert.equal(cubicMatches.length, values.length - 1);
    for (const m of cubicMatches) {
      for (const yIdx of [2, 4, 6]) {
        const y = Number(m[yIdx]);
        assert.ok(y >= padding.top && y <= geom.baselineY, `control point y=${y} out of bounds`);
      }
    }
  });

  test('handles all-zero and empty series gracefully', () => {
    const empty = buildSmoothAreaGeometry([], 640, 216, { top: 18, right: 16, bottom: 30, left: 46 });
    assert.equal(empty.points.length, 0);
    assert.equal(empty.linePath, '');

    const zeros = buildSmoothAreaGeometry([0, 0, 0, 0], 640, 216, { top: 18, right: 16, bottom: 30, left: 46 });
    assert.equal(zeros.points.length, 4);
    assert.ok(zeros.points.every((p) => p.y === zeros.baselineY));
  });
});

describe('token-usage proxy and page contracts', () => {
  test('proxy enforces dashboard auth and propagates non-2xx upstream errors', () => {
    const proxySrc = readRepoFile('app/api/hub/token-usage/route.ts');
    assert.ok(proxySrc.includes('requireDashboardAuth'));
    assert.ok(proxySrc.includes('if (!res.ok)'));
    assert.ok(proxySrc.includes('status: res.status'));
    assert.ok(!proxySrc.includes('nodes: []'));
  });

  test('page wiring exposes 24h/7d/30d controls, error alert, and legacy Hub notices', () => {
    const viewSrc = readRepoFile('app/token-usage/TokenUsageView.tsx');
    assert.ok(viewSrc.includes('role="alert"'));
    assert.ok(viewSrc.includes('NetworkRequiredNotice'));
    assert.ok(viewSrc.includes('TOKEN_USAGE_WINDOWS'));

    const hourlySrc = readRepoFile('app/token-usage/components/HourlyAreaChart.tsx');
    assert.ok(hourlySrc.includes('待 Hub 升级后启用趋势图'));

    const heatSrc = readRepoFile('app/token-usage/components/DailyHeatmapWall.tsx');
    assert.ok(heatSrc.includes('待 Hub 升级后启用趋势图'));

    const sidebarSrc = readRepoFile('app/components/Sidebar.tsx');
    const paletteSrc = readRepoFile('app/components/CommandPalette.tsx');
    const proxyGateSrc = readRepoFile('proxy.ts');
    assert.ok(sidebarSrc.includes("href: '/token-usage'"));
    assert.ok(paletteSrc.includes("r.push('/token-usage')"));
    assert.ok(proxyGateSrc.includes("'/token-usage'"));
  });
});
