/**
 * Token Usage Inventory — types, proxy URL builder, normalization (with legacy Hub
 * fallback), strict accounting (total = input + output, cache_read kept strictly
 * separate), formatting, 24h smooth area spline geometry, and 30d GitHub-style
 * contribution heatmap grid math.
 */

export type TokenUsageWindowKey = '24h' | '7d' | '30d';

export interface TokenUsageWindowOption {
  key: TokenUsageWindowKey;
  sinceHours: number;
  labelZh: string;
  labelEn: string;
}

export const TOKEN_USAGE_WINDOWS: readonly TokenUsageWindowOption[] = [
  { key: '24h', sinceHours: 24, labelZh: '24 小时', labelEn: '24h' },
  { key: '7d', sinceHours: 24 * 7, labelZh: '7 天', labelEn: '7d' },
  { key: '30d', sinceHours: 24 * 30, labelZh: '30 天', labelEn: '30d' },
] as const;

export interface TokenUsageNodeRow {
  node_id: string;
  alias: string | null;
  input_tokens: number;
  output_tokens: number;
  /** Strictly input + output (never includes cache_read_tokens). */
  total_tokens: number;
  /** Kept strictly separate from total_tokens. */
  cache_read_tokens: number;
  turns: number;
  cost_usd: number;
  models: number;
  first_hour: string | null;
  last_hour: string | null;
}

export interface TokenUsageTotals {
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens: number;
  /** Strictly input_tokens + output_tokens. */
  total_tokens: number;
  cost_usd: number;
}

export interface TokenUsageCoverage {
  reporting_nodes: number;
  capable_nodes: number;
  sessions_with_version: number;
  sessions_without_known_version: number;
}

export interface TokenUsageHourlyBucket {
  hour: string;
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
  cache_read_tokens: number;
  cost_usd: number;
}

export interface TokenUsageDailyBucket {
  date: string;
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
  cache_read_tokens: number;
  cost_usd: number;
  active_nodes: number;
}

export interface TokenUsageModelRow {
  model: string;
  node_count: number;
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
  cache_read_tokens: number;
  cost_usd: number;
}

export interface TokenUsageDepartmentRow {
  department_id: string | null;
  department_name: string | null;
  node_count: number;
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
  cache_read_tokens: number;
  cost_usd: number;
}

export interface RawTokenUsageResponse {
  ok?: boolean;
  network_id?: string;
  since_hours?: number;
  note?: string;
  nodes?: unknown;
  totals?: unknown;
  coverage?: unknown;
  hourly_24h?: unknown;
  daily_30d?: unknown;
  by_model?: unknown;
  by_department?: unknown;
  windows?: unknown;
}

export interface NormalizedTokenUsage {
  networkId: string | null;
  sinceHours: number;
  note: string | null;
  nodes: TokenUsageNodeRow[];
  totals: TokenUsageTotals;
  totalTurns: number;
  coverage: TokenUsageCoverage | null;
  hourly24h: TokenUsageHourlyBucket[] | null;
  daily30d: TokenUsageDailyBucket[] | null;
  byModel: TokenUsageModelRow[] | null;
  byDepartment: TokenUsageDepartmentRow[] | null;
  hasHourlySeries: boolean;
  hasDailySeries: boolean;
  hasModelBreakdown: boolean;
  hasDepartmentBreakdown: boolean;
}

export const TOKEN_USAGE_PROXY_ALLOWLIST = [
  'network_id',
  'since_hours',
  'include_windows',
  'include_series',
  'include_breakdown',
  'series_days',
  'node_id',
] as const;

const MAX_SINCE_HOURS = 24 * 90;
const MAX_SERIES_DAYS = 90;

/**
 * Build the upstream CommHub `/api/token-usage?...` path from incoming proxy
 * searchParams, forwarding only allowlisted read-only query keys.
 */
export function buildTokenUsageHubPath(searchParams: URLSearchParams): string {
  const out = new URLSearchParams();

  const networkId = (searchParams.get('network_id') || '').trim();
  if (networkId && networkId !== 'all') {
    out.set('network_id', networkId);
  }

  const rawHours = searchParams.get('since_hours');
  if (rawHours !== null && rawHours.trim() !== '') {
    const n = Number(rawHours);
    if (Number.isFinite(n)) {
      const clamped = Math.max(1, Math.min(MAX_SINCE_HOURS, Math.floor(n)));
      out.set('since_hours', String(clamped));
    }
  } else {
    out.set('since_hours', '24');
  }

  for (const flag of ['include_windows', 'include_series', 'include_breakdown'] as const) {
    const v = (searchParams.get(flag) || '').trim().toLowerCase();
    if (v === '1' || v === 'true') {
      out.set(flag, '1');
    }
  }

  const rawDays = searchParams.get('series_days');
  if (rawDays !== null && rawDays.trim() !== '') {
    const d = Number(rawDays);
    if (Number.isFinite(d)) {
      out.set('series_days', String(Math.max(1, Math.min(MAX_SERIES_DAYS, Math.floor(d)))));
    }
  }

  const nodeId = (searchParams.get('node_id') || '').trim();
  if (nodeId) {
    out.set('node_id', nodeId);
  }

  const qs = out.toString();
  return qs ? `/api/token-usage?${qs}` : '/api/token-usage';
}

/** Build the Dashboard-side API URL for a given network & time window. */
export function buildDashboardTokenUsageUrl(
  networkId: string,
  windowKey: TokenUsageWindowKey,
): string {
  const opt = TOKEN_USAGE_WINDOWS.find((w) => w.key === windowKey) ?? TOKEN_USAGE_WINDOWS[0];
  const qs = new URLSearchParams({
    network_id: networkId,
    since_hours: String(opt.sinceHours),
    include_windows: '1',
    include_series: '1',
    include_breakdown: '1',
    series_days: '30',
  });
  return `/api/hub/token-usage?${qs.toString()}`;
}

function nonNegNum(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function nonNegInt(value: unknown): number {
  return Math.floor(nonNegNum(value));
}

function roundUsd(value: number): number {
  return Number(nonNegNum(value).toFixed(6));
}

/**
 * Strict total invariant: total_tokens is ALWAYS input_tokens + output_tokens.
 * cache_read_tokens is never folded into total_tokens.
 */
export function strictTotalTokens(inputTokens: unknown, outputTokens: unknown): number {
  return nonNegInt(inputTokens) + nonNegInt(outputTokens);
}

function normalizeNodeRow(raw: unknown): TokenUsageNodeRow | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const nodeId = typeof r.node_id === 'string' && r.node_id.trim() ? r.node_id.trim() : '';
  if (!nodeId) return null;
  const input = nonNegInt(r.input_tokens);
  const output = nonNegInt(r.output_tokens);
  return {
    node_id: nodeId,
    alias: typeof r.alias === 'string' && r.alias.trim() ? r.alias.trim() : null,
    input_tokens: input,
    output_tokens: output,
    total_tokens: input + output,
    cache_read_tokens: nonNegInt(r.cache_read_tokens),
    turns: nonNegInt(r.turns),
    cost_usd: roundUsd(nonNegNum(r.cost_usd)),
    models: nonNegInt(r.models),
    first_hour: typeof r.first_hour === 'string' ? r.first_hour : null,
    last_hour: typeof r.last_hour === 'string' ? r.last_hour : null,
  };
}

function normalizeHourlyBucket(raw: unknown): TokenUsageHourlyBucket | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const hour = typeof r.hour === 'string' && r.hour.trim() ? r.hour.trim() : '';
  if (!hour) return null;
  const input = nonNegInt(r.input_tokens);
  const output = nonNegInt(r.output_tokens);
  return {
    hour,
    input_tokens: input,
    output_tokens: output,
    total_tokens: input + output,
    cache_read_tokens: nonNegInt(r.cache_read_tokens),
    cost_usd: roundUsd(nonNegNum(r.cost_usd)),
  };
}

function normalizeDailyBucket(raw: unknown): TokenUsageDailyBucket | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const date = typeof r.date === 'string' && r.date.trim() ? r.date.trim() : '';
  if (!date) return null;
  const input = nonNegInt(r.input_tokens);
  const output = nonNegInt(r.output_tokens);
  return {
    date,
    input_tokens: input,
    output_tokens: output,
    total_tokens: input + output,
    cache_read_tokens: nonNegInt(r.cache_read_tokens),
    cost_usd: roundUsd(nonNegNum(r.cost_usd)),
    active_nodes: nonNegInt(r.active_nodes),
  };
}

function normalizeModelRow(raw: unknown): TokenUsageModelRow | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const model = typeof r.model === 'string' && r.model.trim() ? r.model.trim() : '(unknown)';
  const input = nonNegInt(r.input_tokens);
  const output = nonNegInt(r.output_tokens);
  return {
    model,
    node_count: nonNegInt(r.node_count),
    input_tokens: input,
    output_tokens: output,
    total_tokens: input + output,
    cache_read_tokens: nonNegInt(r.cache_read_tokens),
    cost_usd: roundUsd(nonNegNum(r.cost_usd)),
  };
}

function normalizeDepartmentRow(raw: unknown): TokenUsageDepartmentRow | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const input = nonNegInt(r.input_tokens);
  const output = nonNegInt(r.output_tokens);
  return {
    department_id: typeof r.department_id === 'string' && r.department_id.trim() ? r.department_id.trim() : null,
    department_name: typeof r.department_name === 'string' && r.department_name.trim() ? r.department_name.trim() : null,
    node_count: nonNegInt(r.node_count),
    input_tokens: input,
    output_tokens: output,
    total_tokens: input + output,
    cache_read_tokens: nonNegInt(r.cache_read_tokens),
    cost_usd: roundUsd(nonNegNum(r.cost_usd)),
  };
}

/**
 * Normalize a Hub `/api/token-usage` response.
 * Supports both new Hub (#6053) with series/breakdown fields and legacy Hub
 * returning only `nodes` / `totals` / `coverage`.
 */
export function normalizeTokenUsageResponse(raw: RawTokenUsageResponse | null | undefined): NormalizedTokenUsage {
  const safe = raw && typeof raw === 'object' ? raw : {};

  const nodes = (Array.isArray(safe.nodes) ? safe.nodes : [])
    .map(normalizeNodeRow)
    .filter((x): x is TokenUsageNodeRow => x !== null)
    .sort((a, b) => b.total_tokens - a.total_tokens || b.cache_read_tokens - a.cache_read_tokens);

  const aggregated = nodes.reduce<TokenUsageTotals>(
    (acc, n) => ({
      input_tokens: acc.input_tokens + n.input_tokens,
      output_tokens: acc.output_tokens + n.output_tokens,
      cache_read_tokens: acc.cache_read_tokens + n.cache_read_tokens,
      total_tokens: acc.total_tokens + n.input_tokens + n.output_tokens,
      cost_usd: roundUsd(acc.cost_usd + n.cost_usd),
    }),
    { input_tokens: 0, output_tokens: 0, cache_read_tokens: 0, total_tokens: 0, cost_usd: 0 },
  );

  let totals: TokenUsageTotals = aggregated;
  if (safe.totals && typeof safe.totals === 'object') {
    const t = safe.totals as Record<string, unknown>;
    const input = nonNegInt(t.input_tokens);
    const output = nonNegInt(t.output_tokens);
    totals = {
      input_tokens: input,
      output_tokens: output,
      cache_read_tokens: nonNegInt(t.cache_read_tokens),
      total_tokens: input + output,
      cost_usd: roundUsd(nonNegNum(t.cost_usd)),
    };
  }

  let coverage: TokenUsageCoverage | null = null;
  if (safe.coverage && typeof safe.coverage === 'object') {
    const c = safe.coverage as Record<string, unknown>;
    coverage = {
      reporting_nodes: nonNegInt(c.reporting_nodes),
      capable_nodes: nonNegInt(c.capable_nodes),
      sessions_with_version: nonNegInt(c.sessions_with_version),
      sessions_without_known_version: nonNegInt(c.sessions_without_known_version),
    };
  }

  const hasHourlySeries = Array.isArray(safe.hourly_24h);
  const hourly24h = hasHourlySeries
    ? (safe.hourly_24h as unknown[])
      .map(normalizeHourlyBucket)
      .filter((x): x is TokenUsageHourlyBucket => x !== null)
    : null;

  const hasDailySeries = Array.isArray(safe.daily_30d);
  const daily30d = hasDailySeries
    ? (safe.daily_30d as unknown[])
      .map(normalizeDailyBucket)
      .filter((x): x is TokenUsageDailyBucket => x !== null)
    : null;

  const hasModelBreakdown = Array.isArray(safe.by_model);
  const byModel = hasModelBreakdown
    ? (safe.by_model as unknown[])
      .map(normalizeModelRow)
      .filter((x): x is TokenUsageModelRow => x !== null)
      .sort((a, b) => b.total_tokens - a.total_tokens)
    : null;

  const hasDepartmentBreakdown = Array.isArray(safe.by_department);
  const byDepartment = hasDepartmentBreakdown
    ? (safe.by_department as unknown[])
      .map(normalizeDepartmentRow)
      .filter((x): x is TokenUsageDepartmentRow => x !== null)
      .sort((a, b) => b.total_tokens - a.total_tokens)
    : null;

  const totalTurns = nodes.reduce((sum, n) => sum + n.turns, 0);

  return {
    networkId: typeof safe.network_id === 'string' ? safe.network_id : null,
    sinceHours: typeof safe.since_hours === 'number' && Number.isFinite(safe.since_hours) ? safe.since_hours : 24,
    note: typeof safe.note === 'string' && safe.note.trim() ? safe.note.trim() : null,
    nodes,
    totals,
    totalTurns,
    coverage,
    hourly24h,
    daily30d,
    byModel,
    byDepartment,
    hasHourlySeries,
    hasDailySeries,
    hasModelBreakdown,
    hasDepartmentBreakdown,
  };
}

// ── Formatting helpers ──────────────────────────────────────────────

export function formatTokensCompact(value: number): string {
  const n = nonNegNum(value);
  if (n === 0) return '0';
  if (n < 1_000) return String(Math.round(n));
  if (n < 1_000_000) {
    const v = n / 1_000;
    return `${v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2).replace(/\.?0+$/, '')}K`;
  }
  if (n < 1_000_000_000) {
    const v = n / 1_000_000;
    return `${v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2).replace(/\.?0+$/, '')}M`;
  }
  const v = n / 1_000_000_000;
  return `${v >= 100 ? v.toFixed(0) : v.toFixed(2).replace(/\.?0+$/, '')}B`;
}

export function formatTokensExact(value: number): string {
  return Math.round(nonNegNum(value)).toLocaleString('en-US');
}

export function formatUsd(value: number): string {
  const n = nonNegNum(value);
  if (n === 0) return '$0.00';
  if (n < 0.01) return '<$0.01';
  if (n < 100) return `$${n.toFixed(2)}`;
  return `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatSharePct(part: number, whole: number): string {
  if (whole <= 0 || part <= 0) return '0%';
  const pct = (part / whole) * 100;
  if (pct < 0.1) return '<0.1%';
  if (pct >= 10) return `${Math.round(pct)}%`;
  return `${pct.toFixed(1)}%`;
}

/**
 * Parse a Hub UTC hour bucket `'YYYY-MM-DDTHH'` as a UTC timestamp (ms).
 * Returns null for malformed strings.
 */
export function parseUtcHourBucket(hour: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2})$/.exec((hour || '').trim());
  if (!m) return null;
  const ts = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), 0, 0);
  return Number.isFinite(ts) ? ts : null;
}

/**
 * Format a UTC hour bucket `'YYYY-MM-DDTHH'` for local display.
 * Accepts optional timezone offset (minutes ahead of UTC, e.g. 480 for UTC+8)
 * for deterministic tests; defaults to local runtime timezone.
 */
export function formatHourBucketDisplay(
  hour: string,
  offsetMinutes?: number,
): { shortTime: string; fullLabel: string } {
  const ts = parseUtcHourBucket(hour);
  if (ts === null) return { shortTime: hour, fullLabel: hour };
  const pad = (n: number) => String(n).padStart(2, '0');
  let mm: number;
  let dd: number;
  let hh: number;
  if (typeof offsetMinutes === 'number') {
    const shifted = new Date(ts + offsetMinutes * 60_000);
    mm = shifted.getUTCMonth() + 1;
    dd = shifted.getUTCDate();
    hh = shifted.getUTCHours();
  } else {
    const d = new Date(ts);
    mm = d.getMonth() + 1;
    dd = d.getDate();
    hh = d.getHours();
  }
  const shortTime = `${pad(hh)}:00`;
  const fullLabel = `${pad(mm)}-${pad(dd)} ${pad(hh)}:00–${pad(hh)}:59`;
  return { shortTime, fullLabel };
}

// ── 5-level GitHub Contribution Heatmap Math ────────────────────────

export type HeatmapLevel = 0 | 1 | 2 | 3 | 4;

/**
 * Map a daily total_tokens value to a 5-tier GitHub-style intensity level (0..4).
 * Level 0 is strictly reserved for 0 usage; non-zero usage maps across 1..4.
 */
export function computeHeatmapLevel(totalTokens: number, maxTokens: number): HeatmapLevel {
  if (!Number.isFinite(totalTokens) || totalTokens <= 0) return 0;
  if (!Number.isFinite(maxTokens) || maxTokens <= 0) return 1;
  const ratio = totalTokens / maxTokens;
  if (ratio <= 0.2) return 1;
  if (ratio <= 0.45) return 2;
  if (ratio <= 0.75) return 3;
  return 4;
}

export interface HeatmapCell {
  date: string;
  weekday: number; // 0 = Mon .. 6 = Sun
  bucket: TokenUsageDailyBucket;
  level: HeatmapLevel;
}

export interface HeatmapGrid {
  /** Array of week columns, each column has 7 rows (0=Mon .. 6=Sun), null for padding. */
  columns: Array<Array<HeatmapCell | null>>;
  maxTokens: number;
  totalTokens: number;
  activeDays: number;
  peakDay: TokenUsageDailyBucket | null;
}

function parseUtcDateWeekdayMon0(dateStr: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!m) return 0;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  // JS getUTCDay(): 0=Sun..6=Sat -> map to 0=Mon..6=Sun
  return (d.getUTCDay() + 6) % 7;
}

/**
 * Arrange daily buckets (oldest -> newest) into a GitHub Contribution-style
 * week-column × 7-row (Mon..Sun) matrix with intensity levels 0..4.
 */
export function buildHeatmapGrid(daily: readonly TokenUsageDailyBucket[]): HeatmapGrid {
  if (!daily.length) {
    return { columns: [], maxTokens: 0, totalTokens: 0, activeDays: 0, peakDay: null };
  }

  let maxTokens = 0;
  let totalTokens = 0;
  let activeDays = 0;
  let peakDay: TokenUsageDailyBucket | null = null;

  for (const b of daily) {
    totalTokens += b.total_tokens;
    if (b.total_tokens > 0) activeDays += 1;
    if (b.total_tokens > maxTokens) {
      maxTokens = b.total_tokens;
      peakDay = b;
    }
  }

  const columns: Array<Array<HeatmapCell | null>> = [];
  let currentCol: Array<HeatmapCell | null> = Array(7).fill(null);
  let hasStarted = false;

  for (const bucket of daily) {
    const wd = parseUtcDateWeekdayMon0(bucket.date);
    if (hasStarted && wd === 0) {
      columns.push(currentCol);
      currentCol = Array(7).fill(null);
    }
    hasStarted = true;
    currentCol[wd] = {
      date: bucket.date,
      weekday: wd,
      bucket,
      level: computeHeatmapLevel(bucket.total_tokens, maxTokens),
    };
  }
  if (hasStarted) {
    columns.push(currentCol);
  }

  return { columns, maxTokens, totalTokens, activeDays, peakDay };
}

// ── 24h Smooth Monotone Cubic Area Chart Geometry ───────────────────

export interface ChartPoint {
  x: number;
  y: number;
  value: number;
  index: number;
}

export interface SmoothAreaGeometry {
  points: ChartPoint[];
  linePath: string;
  areaPath: string;
  maxValue: number;
  baselineY: number;
  yTicks: Array<{ value: number; y: number }>;
}

/**
 * Build a Fritsch-Carlson monotone cubic Bezier SVG path for smooth,
 * non-overshooting Apple-style area curves.
 */
export function buildSmoothAreaGeometry(
  values: readonly number[],
  width: number,
  height: number,
  padding: { top: number; right: number; bottom: number; left: number },
): SmoothAreaGeometry {
  const plotW = Math.max(1, width - padding.left - padding.right);
  const plotH = Math.max(1, height - padding.top - padding.bottom);
  const baselineY = padding.top + plotH;

  if (!values.length) {
    return { points: [], linePath: '', areaPath: '', maxValue: 0, baselineY, yTicks: [] };
  }

  const rawMax = values.reduce((m, v) => (v > m ? v : m), 0);
  // Give 12% visual headroom above peak when non-zero; keep clean 1-unit scale when all 0
  const maxValue = rawMax > 0 ? rawMax * 1.12 : 1;

  const stepX = values.length > 1 ? plotW / (values.length - 1) : 0;
  const points: ChartPoint[] = values.map((v, i) => {
    const clamped = nonNegNum(v);
    const x = values.length > 1 ? padding.left + i * stepX : padding.left + plotW / 2;
    const y = rawMax > 0 ? baselineY - (clamped / maxValue) * plotH : baselineY;
    return { x: Number(x.toFixed(2)), y: Number(y.toFixed(2)), value: clamped, index: i };
  });

  // Fritsch-Carlson monotone slopes so curves never dip below baselineY
  const n = points.length;
  const tangents = new Array<number>(n).fill(0);
  if (n >= 2) {
    const secants: number[] = [];
    for (let i = 0; i < n - 1; i++) {
      const dx = points[i + 1].x - points[i].x;
      secants.push(dx !== 0 ? (points[i + 1].y - points[i].y) / dx : 0);
    }
    tangents[0] = secants[0];
    tangents[n - 1] = secants[n - 2];
    for (let i = 1; i < n - 1; i++) {
      if (secants[i - 1] * secants[i] <= 0) {
        tangents[i] = 0;
      } else {
        tangents[i] = (secants[i - 1] + secants[i]) / 2;
      }
    }
    for (let i = 0; i < n - 1; i++) {
      const s = secants[i];
      if (s === 0) {
        tangents[i] = 0;
        tangents[i + 1] = 0;
      } else {
        const a = tangents[i] / s;
        const b = tangents[i + 1] / s;
        const mag = a * a + b * b;
        if (mag > 9) {
          const tau = 3 / Math.sqrt(mag);
          tangents[i] = tau * a * s;
          tangents[i + 1] = tau * b * s;
        }
      }
    }
  }

  let linePath = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < n - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const dx = (p1.x - p0.x) / 3;
    const cp1x = Number((p0.x + dx).toFixed(2));
    const cp1y = Number(Math.min(baselineY, Math.max(padding.top, p0.y + tangents[i] * dx)).toFixed(2));
    const cp2x = Number((p1.x - dx).toFixed(2));
    const cp2y = Number(Math.min(baselineY, Math.max(padding.top, p1.y - tangents[i + 1] * dx)).toFixed(2));
    linePath += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${p1.x} ${p1.y}`;
  }

  const last = points[n - 1];
  const areaPath = `${linePath} L ${last.x} ${baselineY} L ${points[0].x} ${baselineY} Z`;

  const yTicks = rawMax > 0
    ? [0, 0.5, 1].map((frac) => ({
      value: Math.round(rawMax * frac),
      y: Number((baselineY - ((rawMax * frac) / maxValue) * plotH).toFixed(2)),
    }))
    : [{ value: 0, y: baselineY }];

  return { points, linePath, areaPath, maxValue: rawMax, baselineY, yTicks };
}
