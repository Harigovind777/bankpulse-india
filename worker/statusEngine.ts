import type {
  DailyUptimePoint,
  HealthStatus,
  OverallStatus,
  ProbeErrorType,
  ProbeResultType,
  ServiceRailId,
  ServiceRailStatus,
} from '../src/types/status';
import { SERVICE_RAIL_META, type BankConfig, type ServiceRailConfig } from '../src/config/banks';

export interface ProbeSample {
  statusCode: number | null;
  latencyMs: number | null;
  result: ProbeResultType;
  errorType: ProbeErrorType;
  checkedAt: string;
}

export interface RailEvaluationInput {
  rail: ServiceRailConfig;
  /** Recent probe samples sorted newest-first */
  recentProbes: ProbeSample[];
  /** Rolling 7-day average latency in ms for successful probes */
  baselineLatencyMs: number | null;
  /** Crowdsourced user reports for this bank + service in the last 30 minutes */
  recentReports30m: number;
  /** Whether there is an active manually/auto-tracked incident for this rail */
  activeIncidentSeverity: 'minor' | 'major' | 'critical' | 'maintenance' | null;
}

export interface StatusThresholds {
  consecutiveFailuresForOutage: number;
  latencySpikeMultiplier: number;
  minBaselineForMultiplierMs: number;
  absoluteHighLatencyMs: number;
  reportsDegradedThreshold: number;
  reportsOutageWithProbeIssueThreshold: number;
  reportsSevereOutageThreshold: number;
}

export const DEFAULT_THRESHOLDS: StatusThresholds = {
  consecutiveFailuresForOutage: 3,
  latencySpikeMultiplier: 3,
  minBaselineForMultiplierMs: 200,
  absoluteHighLatencyMs: 3800,
  reportsDegradedThreshold: 5,
  reportsOutageWithProbeIssueThreshold: 12,
  reportsSevereOutageThreshold: 25,
};

const STATUS_SEVERITY_RANK: Record<HealthStatus, number> = {
  unknown: 0,
  operational: 1,
  degraded: 2,
  outage: 3,
};

export function countConsecutiveFailures(samples: ProbeSample[]): number {
  let count = 0;
  for (const sample of samples) {
    if (sample.result === 'fail') {
      count += 1;
    } else {
      break;
    }
  }
  return count;
}

export function isHardFailure(sample: ProbeSample): boolean {
  return (
    sample.result === 'fail' &&
    (sample.errorType === 'http_5xx' ||
      sample.errorType === 'timeout' ||
      sample.errorType === 'dns' ||
      sample.errorType === 'ssl' ||
      sample.errorType === 'network')
  );
}

/**
 * Weighted status calculation for a single bank service rail.
 * Combines automated HTTP probes, WAF-block awareness, latency baselines,
 * crowdsourced user report spikes, and active incident records.
 */
export function evaluateServiceRail(
  input: RailEvaluationInput,
  thresholds: StatusThresholds = DEFAULT_THRESHOLDS
): ServiceRailStatus {
  const { rail, recentProbes, baselineLatencyMs, recentReports30m, activeIncidentSeverity } =
    input;

  const latest = recentProbes[0] ?? null;
  const recentWindow = recentProbes.slice(0, 6);
  const okSamples = recentWindow.filter((s) => s.result === 'ok' && s.latencyMs !== null);
  const latestOkSample = recentProbes.find((s) => s.result === 'ok' && s.latencyMs !== null);
  const latestLatencyMs =
    latest?.result === 'ok'
      ? latest.latencyMs
      : (latestOkSample?.latencyMs ?? latest?.latencyMs ?? null);

  let status: HealthStatus = 'operational';
  let signalSource: ServiceRailStatus['signalSource'] = rail.probeEnabled
    ? 'http_probe'
    : 'community_telemetry';
  let statusReason = rail.probeEnabled
    ? 'Probes succeeding within normal latency range'
    : 'No elevated community incident reports';

  // Case 1: Actively probed service rail (e.g., NetBanking)
  if (rail.probeEnabled) {
    if (recentWindow.length === 0) {
      if (recentReports30m >= thresholds.reportsSevereOutageThreshold) {
        status = 'outage';
        statusReason = `High community report volume (${recentReports30m} reports in 30m)`;
      } else if (recentReports30m >= thresholds.reportsDegradedThreshold) {
        status = 'degraded';
        statusReason = `Elevated community reports (${recentReports30m} in 30m); awaiting probe data`;
      } else {
        status = 'unknown';
        statusReason = 'Awaiting initial automated probe data';
      }
    } else {
      const wafOnly = recentWindow.every((s) => s.result === 'waf_blocked');
      const latestIsWaf = latest?.result === 'waf_blocked';

      if (wafOnly || (latestIsWaf && okSamples.length === 0 && countConsecutiveFailures(recentWindow) === 0)) {
        // Crucial WAF handling: never mark a bank down solely because a WAF returned 403/429
        signalSource = 'waf_protected';
        if (recentReports30m >= thresholds.reportsSevereOutageThreshold) {
          status = 'outage';
          statusReason = `WAF-protected probe; severe community report spike (${recentReports30m} in 30m)`;
        } else if (recentReports30m >= thresholds.reportsDegradedThreshold) {
          status = 'degraded';
          statusReason = `WAF-protected probe; elevated community reports (${recentReports30m} in 30m)`;
        } else {
          status = 'unknown';
          statusReason = 'Automated probe challenged by bank WAF (HTTP 403/429); no user outage reports';
        }
      } else {
        const consecutiveFails = countConsecutiveFailures(recentWindow);
        const consecutiveHardFails = recentWindow
          .slice(0, consecutiveFails)
          .filter(isHardFailure).length;
        const failCountInWindow = recentWindow.filter((s) => s.result === 'fail').length;

        const effectiveBaseline = Math.max(
          baselineLatencyMs ?? 0,
          thresholds.minBaselineForMultiplierMs
        );
        const recentAvgLatency =
          okSamples.length > 0
            ? Math.round(
                okSamples.reduce((sum, s) => sum + (s.latencyMs ?? 0), 0) / okSamples.length
              )
            : null;

        const isLatencySpike =
          recentAvgLatency !== null &&
          ((baselineLatencyMs !== null &&
            recentAvgLatency > effectiveBaseline * thresholds.latencySpikeMultiplier) ||
            recentAvgLatency > thresholds.absoluteHighLatencyMs);

        if (consecutiveHardFails >= thresholds.consecutiveFailuresForOutage) {
          status = 'outage';
          statusReason = `${consecutiveHardFails} consecutive ${latest?.errorType ?? 'probe'} failures detected`;
        } else if (
          recentReports30m >= thresholds.reportsOutageWithProbeIssueThreshold &&
          (failCountInWindow >= 1 || isLatencySpike)
        ) {
          status = 'outage';
          statusReason = `Sustained user reports (${recentReports30m} in 30m) corroborated by degraded probe metrics`;
        } else if (recentReports30m >= thresholds.reportsSevereOutageThreshold) {
          status = 'outage';
          statusReason = `Severe surge in community issue reports (${recentReports30m} in 30m)`;
        } else if (failCountInWindow >= 2 || (consecutiveFails >= 1 && failCountInWindow >= 1)) {
          status = 'degraded';
          statusReason = `Intermittent probe failures (${failCountInWindow}/${recentWindow.length} recent checks)`;
        } else if (isLatencySpike) {
          status = 'degraded';
          const multiplierText =
            baselineLatencyMs && baselineLatencyMs > 0
              ? ` (${(recentAvgLatency! / baselineLatencyMs).toFixed(1)}x baseline)`
              : '';
          statusReason = `Elevated response latency: ${recentAvgLatency}ms${multiplierText}`;
        } else if (recentReports30m >= thresholds.reportsDegradedThreshold) {
          status = 'degraded';
          statusReason = `Spike in community issue reports (${recentReports30m} in 30m)`;
        } else {
          status = 'operational';
          statusReason =
            latestLatencyMs !== null
              ? `Probes healthy (${latestLatencyMs}ms response time)`
              : 'Probes succeeding normally';
        }
      }
    }
  } else {
    // Case 2: Community-telemetry rails (UPI, IMPS/NEFT/RTGS, OTP/SMS, Mobile App)
    signalSource = 'community_telemetry';
    if (recentReports30m >= thresholds.reportsSevereOutageThreshold) {
      status = 'outage';
      statusReason = `High surge in user reports (${recentReports30m} in 30m)`;
    } else if (recentReports30m >= thresholds.reportsDegradedThreshold) {
      status = 'degraded';
      statusReason = `Elevated user issue reports (${recentReports30m} in 30m)`;
    } else {
      status = 'operational';
      statusReason =
        recentReports30m > 0
          ? `Low report volume (${recentReports30m} in 30m)`
          : 'Operating normally based on community telemetry';
    }
  }

  // Respect active confirmed incident overrides
  if (activeIncidentSeverity === 'critical' && STATUS_SEVERITY_RANK[status] < STATUS_SEVERITY_RANK.outage) {
    status = 'outage';
    statusReason = 'Active major outage incident in progress';
  } else if (
    (activeIncidentSeverity === 'major' || activeIncidentSeverity === 'minor') &&
    STATUS_SEVERITY_RANK[status] < STATUS_SEVERITY_RANK.degraded
  ) {
    status = 'degraded';
    statusReason = 'Active service degradation incident in progress';
  }

  return {
    id: rail.id,
    label: rail.label,
    description: rail.description,
    status,
    signalSource,
    latestLatencyMs,
    baselineLatencyMs,
    lastCheckedAt: latest?.checkedAt ?? null,
    lastResult: latest?.result ?? null,
    recentReports30m,
    statusReason,
  };
}

/**
 * Roll up individual service rail statuses into an overall bank status.
 */
export function evaluateBankStatus(
  bank: BankConfig,
  rails: ServiceRailStatus[],
  activeBankIncidentSeverity: 'minor' | 'major' | 'critical' | 'maintenance' | null
): { status: HealthStatus; reason: string; wafBlocked: boolean } {
  const netbanking = rails.find((r) => r.id === 'netbanking');
  const wafBlocked = netbanking?.signalSource === 'waf_protected';

  const outageRails = rails.filter((r) => r.status === 'outage');
  const degradedRails = rails.filter((r) => r.status === 'degraded');

  if (outageRails.length > 0 || activeBankIncidentSeverity === 'critical') {
    const names = outageRails.map((r) => SERVICE_RAIL_META[r.id as ServiceRailId]?.shortLabel ?? r.label);
    return {
      status: 'outage',
      reason:
        names.length > 0
          ? `Disruption on ${names.join(', ')}`
          : 'Active major outage reported',
      wafBlocked,
    };
  }

  if (
    degradedRails.length > 0 ||
    activeBankIncidentSeverity === 'major' ||
    activeBankIncidentSeverity === 'minor'
  ) {
    const names = degradedRails.map(
      (r) => SERVICE_RAIL_META[r.id as ServiceRailId]?.shortLabel ?? r.label
    );
    return {
      status: 'degraded',
      reason:
        names.length > 0
          ? `Degraded performance on ${names.join(', ')}`
          : 'Partial service degradation',
      wafBlocked,
    };
  }

  // If the primary probed rail is unknown (e.g. WAF-blocked or no probe yet) and no community incidents exist
  if (netbanking?.status === 'unknown') {
    return {
      status: 'unknown',
      reason: netbanking.statusReason,
      wafBlocked,
    };
  }

  return {
    status: 'operational',
    reason: `${bank.shortCode} services operating normally`,
    wafBlocked,
  };
}

/**
 * Aggregate all bank statuses into the global banner state.
 */
export function evaluateOverallStatus(bankStatuses: HealthStatus[]): {
  overallStatus: OverallStatus;
  overallLabel: string;
  overallMessage: string;
} {
  const outageCount = bankStatuses.filter((s) => s === 'outage').length;
  const degradedCount = bankStatuses.filter((s) => s === 'degraded').length;
  const unknownCount = bankStatuses.filter((s) => s === 'unknown').length;

  if (outageCount >= 2) {
    return {
      overallStatus: 'outage',
      overallLabel: 'Major Outage',
      overallMessage: `${outageCount} banks are currently experiencing major service disruptions.`,
    };
  }

  if (outageCount === 1) {
    return {
      overallStatus: 'outage',
      overallLabel: 'Major Outage',
      overallMessage:
        degradedCount > 0
          ? `1 bank experiencing an outage and ${degradedCount} experiencing degraded performance.`
          : '1 monitored bank is currently experiencing an active outage.',
    };
  }

  if (degradedCount > 0) {
    return {
      overallStatus: 'degraded',
      overallLabel: 'Partial Degradation',
      overallMessage: `${degradedCount} ${degradedCount === 1 ? 'bank is' : 'banks are'} reporting elevated latency or community issue spikes.`,
    };
  }

  if (unknownCount === bankStatuses.length && bankStatuses.length > 0) {
    return {
      overallStatus: 'operational',
      overallLabel: 'All Systems Operational',
      overallMessage:
        'No active outages detected. Some bank portals challenge automated datacenter probes via WAF.',
    };
  }

  return {
    overallStatus: 'operational',
    overallLabel: 'All Systems Operational',
    overallMessage:
      unknownCount > 0
        ? `Monitored banks are operating normally (${unknownCount} portal${unknownCount === 1 ? '' : 's'} WAF-protected).`
        : 'All monitored Indian bank portals and payment rails are operating normally.',
  };
}

/**
 * Compute daily status from rollup counts for daily_uptime.
 */
export function classifyDailyStatus(
  totalChecks: number,
  successfulChecks: number,
  wafBlockedChecks: number,
  avgLatencyMs: number | null
): HealthStatus {
  const effectiveChecks = totalChecks - wafBlockedChecks;
  if (effectiveChecks <= 0) {
    return 'unknown';
  }
  const uptimeRatio = successfulChecks / effectiveChecks;
  if (uptimeRatio < 0.95) {
    return 'outage';
  }
  if (uptimeRatio < 0.992 || (avgLatencyMs !== null && avgLatencyMs > 3000)) {
    return 'degraded';
  }
  return 'operational';
}

/**
 * Build a full 90-day sequence (oldest -> newest) filling missing dates with 'unknown'.
 */
export function build90DayHistory(
  rowsByDate: Map<string, { totalChecks: number; successfulChecks: number; avgLatencyMs: number | null; status: HealthStatus }>,
  incidentsByDate: Map<string, string>,
  days = 90,
  referenceDate = new Date()
): { history: DailyUptimePoint[]; uptime90dPct: number | null } {
  const history: DailyUptimePoint[] = [];
  let sumTotal = 0;
  let sumSuccess = 0;

  const baseUtc = Date.UTC(
    referenceDate.getUTCFullYear(),
    referenceDate.getUTCMonth(),
    referenceDate.getUTCDate()
  );

  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const dayDate = new Date(baseUtc - offset * 86_400_000);
    const isoDate = dayDate.toISOString().slice(0, 10);
    const row = rowsByDate.get(isoDate);
    const incidentNote = incidentsByDate.get(isoDate) ?? null;

    if (!row || row.totalChecks === 0) {
      history.push({
        date: isoDate,
        uptimePct: null,
        totalChecks: 0,
        successfulChecks: 0,
        avgLatencyMs: null,
        status: 'unknown',
        incidentNote,
      });
    } else {
      const pct = Number(((row.successfulChecks / row.totalChecks) * 100).toFixed(2));
      sumTotal += row.totalChecks;
      sumSuccess += row.successfulChecks;
      history.push({
        date: isoDate,
        uptimePct: pct,
        totalChecks: row.totalChecks,
        successfulChecks: row.successfulChecks,
        avgLatencyMs: row.avgLatencyMs,
        status: row.status,
        incidentNote,
      });
    }
  }

  const uptime90dPct =
    sumTotal > 0 ? Number(((sumSuccess / sumTotal) * 100).toFixed(2)) : null;

  return { history, uptime90dPct };
}

export function calculatePercentile(values: number[], percentile: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((percentile / 100) * sorted.length) - 1)
  );
  return Math.round(sorted[idx]);
}
