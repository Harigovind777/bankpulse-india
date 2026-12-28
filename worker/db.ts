import {
  BANK_BY_ID,
  MONITORED_BANKS,
  SERVICE_RAIL_META,
  type EodWindowIst,
} from '../src/config/banks';
import { BRAND_CONFIG } from '../src/config/brand';
import type {
  BankDetailResponse,
  BankStatusSummary,
  IncidentRecord,
  IncidentSeverity,
  IncidentUpdate,
  IncidentsResponse,
  IssueType,
  ServiceRailId,
  StatusOverviewResponse,
} from '../src/types/status';
import { executeProbe, type ProbeOutcome } from './prober';
import {
  build90DayHistory,
  calculatePercentile,
  classifyDailyStatus,
  evaluateBankStatus,
  evaluateOverallStatus,
  evaluateServiceRail,
  type ProbeSample,
} from './statusEngine';
import type { CheckRow, DailyUptimeRow, Env, IncidentRow, ReportAggregateRow } from './types';

function parseIncidentUpdates(updatesJson: string): IncidentUpdate[] {
  try {
    const parsed = JSON.parse(updatesJson);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function mapIncidentRow(row: IncidentRow): IncidentRecord {
  const bank = BANK_BY_ID[row.bank_id];
  const serviceId = row.service as ServiceRailId | 'all';
  const serviceLabel =
    serviceId === 'all'
      ? 'All Services'
      : (SERVICE_RAIL_META[serviceId]?.label ?? row.service);

  return {
    id: row.id,
    bankId: row.bank_id,
    bankName: bank?.name ?? row.bank_id.toUpperCase(),
    service: serviceId,
    serviceLabel,
    title: row.title,
    severity: row.severity,
    status: row.status,
    startedAt: row.started_at,
    resolvedAt: row.resolved_at,
    updates: parseIncidentUpdates(row.updates_json),
  };
}

function getEodAdvisory(window: EodWindowIst | undefined, now: Date): string | null {
  if (!window) return null;
  // Convert UTC timestamp to IST (UTC+05:30)
  const istTotalMinutes = (now.getUTCHours() * 60 + now.getUTCMinutes() + 330) % 1440;
  const { startMinuteIst, endMinuteIst } = window;
  const inWindow =
    startMinuteIst <= endMinuteIst
      ? istTotalMinutes >= startMinuteIst && istTotalMinutes <= endMinuteIst
      : istTotalMinutes >= startMinuteIst || istTotalMinutes <= endMinuteIst;
  return inWindow ? window.label : null;
}

/**
 * One-way SHA-256 IP hash with a server-side salt. Raw IPs are never persisted.
 */
export async function hashClientIp(ip: string, salt: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${ip}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Run automated probes across all configured bank endpoints, persist results,
 * update auto-detected incidents, refresh today's daily rollup, and prune old raw pings.
 */
export async function runScheduledProbes(env: Env): Promise<{
  probedCount: number;
  outcomes: ProbeOutcome[];
  cleanedRows: number;
}> {
  const targets = MONITORED_BANKS.flatMap((bank) =>
    bank.services
      .filter((s) => s.probeEnabled && (s.probeUrl || bank.probeUrl))
      .map((s) => ({
        bankId: bank.bankId,
        service: s.id,
        url: s.probeUrl ?? bank.probeUrl,
        method: s.probeMethod ?? bank.probeMethod,
        timeoutMs: s.timeoutMs ?? bank.timeoutMs,
        expectedStatus: s.expectedStatus ?? bank.expectedStatus,
      }))
  );

  // Run probes concurrently with gentle timeouts
  const outcomes = await Promise.all(targets.map((target) => executeProbe(target)));

  if (outcomes.length > 0) {
    const insertStmt = env.DB.prepare(
      `INSERT INTO checks (bank_id, service, status_code, latency_ms, result, error_type, checked_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    await env.DB.batch(
      outcomes.map((o) =>
        insertStmt.bind(
          o.bankId,
          o.service,
          o.statusCode,
          o.latencyMs,
          o.result,
          o.errorType,
          o.checkedAt
        )
      )
    );
  }

  // Update daily rollups for today (and yesterday to cover midnight boundary)
  await rollupRecentDailyUptime(env.DB);

  // Reconcile automatic incidents based on fresh weighted statuses
  await reconcileAutoIncidents(env.DB);

  // Prune raw pings older than retentionDays (default 7 days) so D1 stays in free tier
  const cleanedRows = await cleanupExpiredData(env.DB, BRAND_CONFIG.retentionDays);

  return {
    probedCount: outcomes.length,
    outcomes,
    cleanedRows,
  };
}

/**
 * Roll up raw `checks` from the last 2 days into `daily_uptime` (ignoring waf_blocked
 * in uptime denominator so WAF challenges never skew uptime percentages).
 */
export async function rollupRecentDailyUptime(db: D1Database): Promise<void> {
  const sinceIso = new Date(Date.now() - 2 * 86_400_000).toISOString();

  const { results } = await db
    .prepare(
      `SELECT
         bank_id,
         substr(checked_at, 1, 10) AS date,
         COUNT(*) AS total_raw,
         SUM(CASE WHEN result = 'ok' THEN 1 ELSE 0 END) AS successful_checks,
         SUM(CASE WHEN result = 'waf_blocked' THEN 1 ELSE 0 END) AS waf_blocked_checks,
         AVG(CASE WHEN result = 'ok' AND latency_ms IS NOT NULL THEN latency_ms END) AS avg_latency_ms
       FROM checks
       WHERE checked_at >= ?
       GROUP BY bank_id, substr(checked_at, 1, 10)`
    )
    .bind(sinceIso)
    .all<{
      bank_id: string;
      date: string;
      total_raw: number;
      successful_checks: number;
      waf_blocked_checks: number;
      avg_latency_ms: number | null;
    }>();

  if (!results || results.length === 0) return;

  const upsertStmt = db.prepare(
    `INSERT INTO daily_uptime (bank_id, date, total_checks, successful_checks, avg_latency_ms, status)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(bank_id, date) DO UPDATE SET
       total_checks = excluded.total_checks,
       successful_checks = excluded.successful_checks,
       avg_latency_ms = excluded.avg_latency_ms,
       status = excluded.status`
  );

  await db.batch(
    results.map((r) => {
      const effectiveTotal = Math.max(0, r.total_raw - r.waf_blocked_checks);
      const avgLatency = r.avg_latency_ms !== null ? Math.round(r.avg_latency_ms) : null;
      const status = classifyDailyStatus(
        r.total_raw,
        r.successful_checks,
        r.waf_blocked_checks,
        avgLatency
      );
      return upsertStmt.bind(
        r.bank_id,
        r.date,
        effectiveTotal,
        r.successful_checks,
        avgLatency,
        status
      );
    })
  );
}

/**
 * Roll up any raw checks older than retentionDays (safety net) and delete raw checks
 * older than 7 days plus anonymized user reports older than 30 days.
 */
export async function cleanupExpiredData(
  db: D1Database,
  retentionDays = 7
): Promise<number> {
  const cutoffIso = new Date(Date.now() - retentionDays * 86_400_000).toISOString();
  const reportsCutoffIso = new Date(Date.now() - 30 * 86_400_000).toISOString();

  // Safety rollup of any unrolled historical rows before pruning
  const { results: oldGroups } = await db
    .prepare(
      `SELECT
         bank_id,
         substr(checked_at, 1, 10) AS date,
         COUNT(*) AS total_raw,
         SUM(CASE WHEN result = 'ok' THEN 1 ELSE 0 END) AS successful_checks,
         SUM(CASE WHEN result = 'waf_blocked' THEN 1 ELSE 0 END) AS waf_blocked_checks,
         AVG(CASE WHEN result = 'ok' AND latency_ms IS NOT NULL THEN latency_ms END) AS avg_latency_ms
       FROM checks
       WHERE checked_at < ?
       GROUP BY bank_id, substr(checked_at, 1, 10)`
    )
    .bind(cutoffIso)
    .all<{
      bank_id: string;
      date: string;
      total_raw: number;
      successful_checks: number;
      waf_blocked_checks: number;
      avg_latency_ms: number | null;
    }>();

  if (oldGroups && oldGroups.length > 0) {
    const upsertStmt = db.prepare(
      `INSERT INTO daily_uptime (bank_id, date, total_checks, successful_checks, avg_latency_ms, status)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(bank_id, date) DO UPDATE SET
         total_checks = MAX(daily_uptime.total_checks, excluded.total_checks),
         successful_checks = MAX(daily_uptime.successful_checks, excluded.successful_checks),
         avg_latency_ms = COALESCE(excluded.avg_latency_ms, daily_uptime.avg_latency_ms),
         status = excluded.status`
    );

    await db.batch(
      oldGroups.map((r) => {
        const effectiveTotal = Math.max(0, r.total_raw - r.waf_blocked_checks);
        const avgLatency = r.avg_latency_ms !== null ? Math.round(r.avg_latency_ms) : null;
        const status = classifyDailyStatus(
          r.total_raw,
          r.successful_checks,
          r.waf_blocked_checks,
          avgLatency
        );
        return upsertStmt.bind(
          r.bank_id,
          r.date,
          effectiveTotal,
          r.successful_checks,
          avgLatency,
          status
        );
      })
    );
  }

  const deleteChecksResult = await db
    .prepare(`DELETE FROM checks WHERE checked_at < ?`)
    .bind(cutoffIso)
    .run();

  await db
    .prepare(`DELETE FROM user_reports WHERE created_at < ?`)
    .bind(reportsCutoffIso)
    .run();

  // Keep daily_uptime pruned to 120 days max
  const dailyCutoff = new Date(Date.now() - 120 * 86_400_000).toISOString().slice(0, 10);
  await db.prepare(`DELETE FROM daily_uptime WHERE date < ?`).bind(dailyCutoff).run();

  return deleteChecksResult.meta?.changes ?? 0;
}

/**
 * Automatically open or resolve auto-detected incidents (`inc-auto-*`) when weighted status
 * transitions between operational and degraded/outage.
 */
async function reconcileAutoIncidents(db: D1Database): Promise<void> {
  const overview = await buildStatusOverview(db);
  const nowIso = new Date().toISOString();

  for (const bank of overview.banks) {
    for (const rail of bank.services) {
      const existingAuto = await db
        .prepare(
          `SELECT * FROM incidents
           WHERE id LIKE 'inc-auto-%'
             AND bank_id = ?
             AND service = ?
             AND status != 'resolved'
           ORDER BY started_at DESC
           LIMIT 1`
        )
        .bind(bank.bankId, rail.id)
        .first<IncidentRow>();

      if (rail.status === 'outage' || rail.status === 'degraded') {
        const severity: IncidentSeverity = rail.status === 'outage' ? 'critical' : 'minor';
        if (!existingAuto) {
          const id = `inc-auto-${bank.bankId}-${rail.id}-${Date.now()}`;
          const title =
            rail.status === 'outage'
              ? `${bank.shortCode} ${rail.label} Service Disruption`
              : `${bank.shortCode} ${rail.label} Degraded Performance`;
          const updates: IncidentUpdate[] = [
            {
              timestamp: nowIso,
              status: 'investigating',
              message: `Automated telemetry detected: ${rail.statusReason}.`,
            },
          ];

          await db
            .prepare(
              `INSERT INTO incidents (id, bank_id, service, title, severity, status, started_at, resolved_at, updates_json)
               VALUES (?, ?, ?, ?, ?, 'investigating', ?, NULL, ?)`
            )
            .bind(
              id,
              bank.bankId,
              rail.id,
              title,
              severity,
              nowIso,
              JSON.stringify(updates)
            )
            .run();
        }
      } else if (rail.status === 'operational' && existingAuto) {
        const updates = parseIncidentUpdates(existingAuto.updates_json);
        updates.unshift({
          timestamp: nowIso,
          status: 'resolved',
          message: `Automated telemetry confirms ${rail.label} has returned to normal operational levels.`,
        });

        await db
          .prepare(
            `UPDATE incidents
             SET status = 'resolved', resolved_at = ?, updates_json = ?
             WHERE id = ?`
          )
          .bind(nowIso, JSON.stringify(updates), existingAuto.id)
          .run();
      }
    }
  }
}

/**
 * Assemble the complete GET /api/status payload from D1.
 */
export async function buildStatusOverview(db: D1Database): Promise<StatusOverviewResponse> {
  const now = new Date();
  const generatedAt = now.toISOString();
  const thirtyMinsAgoIso = new Date(now.getTime() - 30 * 60_000).toISOString();
  const sevenDaysAgoIso = new Date(now.getTime() - 7 * 86_400_000).toISOString();
  const ninetyDaysAgoDate = new Date(now.getTime() - 90 * 86_400_000)
    .toISOString()
    .slice(0, 10);
  const recentChecksCutoffIso = new Date(now.getTime() - 4 * 3_600_000).toISOString();

  const [
    recentChecksRes,
    baselinesRes,
    dailyRowsRes,
    reportsRes,
    incidentsRes,
    lastProbeRes,
  ] = await Promise.all([
    db
      .prepare(
        `SELECT id, bank_id, service, status_code, latency_ms, result, error_type, checked_at
         FROM checks
         WHERE checked_at >= ?
         ORDER BY checked_at DESC
         LIMIT 600`
      )
      .bind(recentChecksCutoffIso)
      .all<CheckRow>(),
    db
      .prepare(
        `SELECT bank_id, service, AVG(latency_ms) AS baseline_ms
         FROM checks
         WHERE result = 'ok' AND latency_ms IS NOT NULL AND checked_at >= ?
         GROUP BY bank_id, service`
      )
      .bind(sevenDaysAgoIso)
      .all<{ bank_id: string; service: string; baseline_ms: number | null }>(),
    db
      .prepare(
        `SELECT bank_id, date, total_checks, successful_checks, avg_latency_ms, status
         FROM daily_uptime
         WHERE date >= ?
         ORDER BY date ASC`
      )
      .bind(ninetyDaysAgoDate)
      .all<DailyUptimeRow>(),
    db
      .prepare(
        `SELECT bank_id, service, COUNT(*) AS count
         FROM user_reports
         WHERE created_at >= ?
         GROUP BY bank_id, service`
      )
      .bind(thirtyMinsAgoIso)
      .all<ReportAggregateRow>(),
    db
      .prepare(
        `SELECT id, bank_id, service, title, severity, status, started_at, resolved_at, updates_json
         FROM incidents
         WHERE started_at >= ? OR status IN ('investigating', 'identified', 'monitoring', 'scheduled')
         ORDER BY started_at DESC`
      )
      .bind(new Date(now.getTime() - 90 * 86_400_000).toISOString())
      .all<IncidentRow>(),
    db
      .prepare(`SELECT MAX(checked_at) AS last_probe_at FROM checks`)
      .first<{ last_probe_at: string | null }>(),
  ]);

  // Index recent probes by bank_id:service (newest first)
  const checksByKey = new Map<string, ProbeSample[]>();
  for (const row of recentChecksRes.results ?? []) {
    const key = `${row.bank_id}:${row.service}`;
    const list = checksByKey.get(key) ?? [];
    if (list.length < 12) {
      list.push({
        statusCode: row.status_code,
        latencyMs: row.latency_ms,
        result: row.result,
        errorType: row.error_type,
        checkedAt: row.checked_at,
      });
      checksByKey.set(key, list);
    }
  }

  // Index baselines by bank_id:service
  const baselineByKey = new Map<string, number>();
  for (const row of baselinesRes.results ?? []) {
    if (row.baseline_ms !== null) {
      baselineByKey.set(`${row.bank_id}:${row.service}`, Math.round(row.baseline_ms));
    }
  }

  // Index daily uptime rows by bank_id -> date
  const dailyByBank = new Map<
    string,
    Map<
      string,
      {
        totalChecks: number;
        successfulChecks: number;
        avgLatencyMs: number | null;
        status: DailyUptimeRow['status'];
      }
    >
  >();
  for (const row of dailyRowsRes.results ?? []) {
    let bankMap = dailyByBank.get(row.bank_id);
    if (!bankMap) {
      bankMap = new Map();
      dailyByBank.set(row.bank_id, bankMap);
    }
    bankMap.set(row.date, {
      totalChecks: row.total_checks,
      successfulChecks: row.successful_checks,
      avgLatencyMs: row.avg_latency_ms,
      status: row.status,
    });
  }

  // Index user reports by bank_id:service
  const reportsByKey = new Map<string, number>();
  let totalReportsLast30m = 0;
  for (const row of reportsRes.results ?? []) {
    reportsByKey.set(`${row.bank_id}:${row.service}`, row.count);
    totalReportsLast30m += row.count;
  }

  // Map incidents & index by bank/date for tooltip notes and active severity overrides
  const allIncidents = (incidentsRes.results ?? []).map(mapIncidentRow);
  const activeIncidents = allIncidents.filter(
    (inc) =>
      inc.status === 'investigating' ||
      inc.status === 'identified' ||
      inc.status === 'monitoring'
  );

  const incidentNotesByBankDate = new Map<string, Map<string, string>>();
  for (const inc of allIncidents) {
    const dateKey = inc.startedAt.slice(0, 10);
    let dateMap = incidentNotesByBankDate.get(inc.bankId);
    if (!dateMap) {
      dateMap = new Map();
      incidentNotesByBankDate.set(inc.bankId, dateMap);
    }
    const existing = dateMap.get(dateKey);
    dateMap.set(dateKey, existing ? `${existing}; ${inc.title}` : inc.title);
  }

  const banks: BankStatusSummary[] = MONITORED_BANKS.map((bank) => {
    const bankActiveIncidents = activeIncidents.filter((i) => i.bankId === bank.bankId);

    const services = bank.services.map((rail) => {
      const key = `${bank.bankId}:${rail.id}`;
      const railIncident = bankActiveIncidents.find(
        (i) => i.service === rail.id || i.service === 'all'
      );

      return evaluateServiceRail({
        rail,
        recentProbes: checksByKey.get(key) ?? [],
        baselineLatencyMs: baselineByKey.get(key) ?? null,
        recentReports30m: reportsByKey.get(key) ?? 0,
        activeIncidentSeverity: railIncident?.severity ?? null,
      });
    });

    const highestIncidentSeverity =
      bankActiveIncidents.find((i) => i.severity === 'critical')?.severity ??
      bankActiveIncidents.find((i) => i.severity === 'major')?.severity ??
      bankActiveIncidents.find((i) => i.severity === 'minor')?.severity ??
      null;

    const evaluated = evaluateBankStatus(bank, services, highestIncidentSeverity);
    const primaryRail = services.find((s) => s.id === 'netbanking') ?? services[0];
    const bankReports30m = services.reduce((sum, s) => sum + s.recentReports30m, 0);

    const { history, uptime90dPct } = build90DayHistory(
      dailyByBank.get(bank.bankId) ?? new Map(),
      incidentNotesByBankDate.get(bank.bankId) ?? new Map(),
      BRAND_CONFIG.historyDays,
      now
    );

    return {
      bankId: bank.bankId,
      name: bank.name,
      shortCode: bank.shortCode,
      category: bank.category,
      status: evaluated.status,
      statusReason: evaluated.reason,
      latestLatencyMs: primaryRail?.latestLatencyMs ?? null,
      baselineLatencyMs: primaryRail?.baselineLatencyMs ?? null,
      uptime90dPct,
      lastCheckedAt: primaryRail?.lastCheckedAt ?? null,
      wafBlocked: evaluated.wafBlocked,
      eodWindowAdvisory: getEodAdvisory(bank.typicalEodWindowIst, now),
      recentReports30m: bankReports30m,
      activeIncidentCount: bankActiveIncidents.length,
      services,
      dailyHistory: history,
    };
  });

  const overall = evaluateOverallStatus(banks.map((b) => b.status));

  const validLatencies = banks
    .map((b) => b.latestLatencyMs)
    .filter((v): v is number => v !== null && v > 0);
  const averageLatencyMs =
    validLatencies.length > 0
      ? Math.round(validLatencies.reduce((a, b) => a + b, 0) / validLatencies.length)
      : null;

  return {
    generatedAt,
    lastProbeAt: lastProbeRes?.last_probe_at ?? null,
    overallStatus: overall.overallStatus,
    overallLabel: overall.overallLabel,
    overallMessage: overall.overallMessage,
    counts: {
      totalBanks: banks.length,
      operational: banks.filter((b) => b.status === 'operational').length,
      degraded: banks.filter((b) => b.status === 'degraded').length,
      outage: banks.filter((b) => b.status === 'outage').length,
      unknown: banks.filter((b) => b.status === 'unknown').length,
      activeIncidents: activeIncidents.length,
      reportsLast30m: totalReportsLast30m,
    },
    averageLatencyMs,
    banks,
    activeIncidents,
  };
}

/**
 * Assemble GET /api/banks/:bankId with 24h latency history, 90d bars, recent reports, and incidents.
 */
export async function buildBankDetail(
  db: D1Database,
  bankId: string
): Promise<BankDetailResponse | null> {
  if (!BANK_BY_ID[bankId]) return null;

  const overview = await buildStatusOverview(db);
  const bankSummary = overview.banks.find((b) => b.bankId === bankId);
  if (!bankSummary) return null;

  const twentyFourHoursAgo = new Date(Date.now() - 24 * 3_600_000).toISOString();
  const twoHoursAgo = new Date(Date.now() - 2 * 3_600_000).toISOString();

  const [latencyRes, reportsRes, incidentsRes] = await Promise.all([
    db
      .prepare(
        `SELECT checked_at, latency_ms, status_code, result, error_type
         FROM checks
         WHERE bank_id = ? AND service = 'netbanking' AND checked_at >= ?
         ORDER BY checked_at ASC
         LIMIT 320`
      )
      .bind(bankId, twentyFourHoursAgo)
      .all<Pick<CheckRow, 'checked_at' | 'latency_ms' | 'status_code' | 'result' | 'error_type'>>(),
    db
      .prepare(
        `SELECT service, issue_type, COUNT(*) AS count, MAX(created_at) AS latest_at
         FROM user_reports
         WHERE bank_id = ? AND created_at >= ?
         GROUP BY service, issue_type
         ORDER BY count DESC`
      )
      .bind(bankId, twoHoursAgo)
      .all<{ service: ServiceRailId; issue_type: IssueType; count: number; latest_at: string }>(),
    db
      .prepare(
        `SELECT id, bank_id, service, title, severity, status, started_at, resolved_at, updates_json
         FROM incidents
         WHERE bank_id = ?
         ORDER BY started_at DESC
         LIMIT 20`
      )
      .bind(bankId)
      .all<IncidentRow>(),
  ]);

  const latency24h = (latencyRes.results ?? []).map((row) => ({
    checkedAt: row.checked_at,
    latencyMs: row.latency_ms,
    statusCode: row.status_code,
    result: row.result,
    errorType: row.error_type,
  }));

  const okLatencies = latency24h
    .filter((p) => p.result === 'ok' && p.latencyMs !== null)
    .map((p) => p.latencyMs as number);

  const wafBlockedCount = latency24h.filter((p) => p.result === 'waf_blocked').length;

  return {
    generatedAt: new Date().toISOString(),
    bank: bankSummary,
    latency24h,
    latencyStats24h: {
      minMs: okLatencies.length > 0 ? Math.min(...okLatencies) : null,
      avgMs:
        okLatencies.length > 0
          ? Math.round(okLatencies.reduce((a, b) => a + b, 0) / okLatencies.length)
          : null,
      p95Ms: calculatePercentile(okLatencies, 95),
      maxMs: okLatencies.length > 0 ? Math.max(...okLatencies) : null,
      sampleCount: latency24h.length,
      wafBlockedCount,
    },
    recentReportsByService: (reportsRes.results ?? []).map((r) => ({
      service: r.service,
      issueType: r.issue_type,
      count: r.count,
      latestAt: r.latest_at,
    })),
    incidents: (incidentsRes.results ?? []).map(mapIncidentRow),
  };
}

/**
 * Assemble GET /api/incidents grouped into active, maintenance, and past incidents.
 */
export async function listIncidents(
  db: D1Database,
  filters?: { bankId?: string | null; status?: string | null }
): Promise<IncidentsResponse> {
  let sql = `SELECT id, bank_id, service, title, severity, status, started_at, resolved_at, updates_json
             FROM incidents`;
  const conditions: string[] = [];
  const binds: string[] = [];

  if (filters?.bankId && BANK_BY_ID[filters.bankId]) {
    conditions.push('bank_id = ?');
    binds.push(filters.bankId);
  }
  if (filters?.status) {
    conditions.push('status = ?');
    binds.push(filters.status);
  }

  if (conditions.length > 0) {
    sql += ` WHERE ${conditions.join(' AND ')}`;
  }
  sql += ` ORDER BY started_at DESC LIMIT 60`;

  const stmt = binds.length > 0 ? db.prepare(sql).bind(...binds) : db.prepare(sql);
  const { results } = await stmt.all<IncidentRow>();
  const mapped = (results ?? []).map(mapIncidentRow);

  return {
    generatedAt: new Date().toISOString(),
    active: mapped.filter(
      (i) =>
        i.severity !== 'maintenance' &&
        (i.status === 'investigating' || i.status === 'identified' || i.status === 'monitoring')
    ),
    maintenance: mapped.filter(
      (i) =>
        i.severity === 'maintenance' && i.status !== 'resolved'
    ),
    past: mapped.filter((i) => i.status === 'resolved'),
  };
}

/**
 * Submit a rate-limited crowdsourced issue report.
 * Rate limit: 1 report per bank per 10 minutes per IP hash.
 */
export async function submitUserReport(
  db: D1Database,
  params: {
    bankId: string;
    service: ServiceRailId;
    issueType: IssueType;
    note?: string;
    ipHash: string;
    rateLimitMinutes?: number;
  }
): Promise<{
  ok: boolean;
  status: number;
  reportId?: number;
  message: string;
  retryAfterSeconds?: number;
}> {
  const rateLimitMinutes = params.rateLimitMinutes ?? BRAND_CONFIG.reportRateLimitMinutes;
  const windowMs = rateLimitMinutes * 60_000;
  const cutoffIso = new Date(Date.now() - windowMs).toISOString();

  const existing = await db
    .prepare(
      `SELECT created_at
       FROM user_reports
       WHERE ip_hash = ? AND bank_id = ? AND created_at >= ?
       ORDER BY created_at DESC
       LIMIT 1`
    )
    .bind(params.ipHash, params.bankId, cutoffIso)
    .first<{ created_at: string }>();

  if (existing) {
    const elapsedMs = Date.now() - new Date(existing.created_at).getTime();
    const retryAfterSeconds = Math.max(1, Math.ceil((windowMs - elapsedMs) / 1000));
    const retryMins = Math.ceil(retryAfterSeconds / 60);
    return {
      ok: false,
      status: 429,
      retryAfterSeconds,
      message: `You already submitted a report for this bank recently. Please wait ~${retryMins} min before reporting again.`,
    };
  }

  const sanitizedNote = params.note
    ? params.note.replace(/\s+/g, ' ').trim().slice(0, 240)
    : null;
  const nowIso = new Date().toISOString();

  const insertResult = await db
    .prepare(
      `INSERT INTO user_reports (bank_id, service, issue_type, note, ip_hash, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .bind(
      params.bankId,
      params.service,
      params.issueType,
      sanitizedNote,
      params.ipHash,
      nowIso
    )
    .run();

  return {
    ok: true,
    status: 201,
    reportId: insertResult.meta?.last_row_id,
    message: 'Thank you — your anonymized report has been logged and factored into live status.',
  };
}
