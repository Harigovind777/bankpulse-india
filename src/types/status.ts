export type HealthStatus = 'operational' | 'degraded' | 'outage' | 'unknown';

export type OverallStatus = 'operational' | 'degraded' | 'outage';

export type ServiceRailId =
  | 'netbanking'
  | 'mobile_app'
  | 'upi'
  | 'imps_neft_rtgs'
  | 'otp_sms';

export type ProbeResultType = 'ok' | 'fail' | 'waf_blocked';

export type ProbeErrorType =
  | 'none'
  | 'timeout'
  | 'dns'
  | 'ssl'
  | 'network'
  | 'http_4xx'
  | 'http_5xx'
  | 'waf_403'
  | 'waf_429'
  | 'unexpected_status';

export type IssueType =
  | 'transaction_failed'
  | 'slow_or_timeout'
  | 'login_error'
  | 'otp_delayed'
  | 'upi_server_busy'
  | 'app_crash'
  | 'other';

export type IncidentSeverity = 'minor' | 'major' | 'critical' | 'maintenance';

export type IncidentStatus =
  | 'investigating'
  | 'identified'
  | 'monitoring'
  | 'resolved'
  | 'scheduled';

export interface IncidentUpdate {
  timestamp: string;
  status: IncidentStatus;
  message: string;
}

export interface IncidentRecord {
  id: string;
  bankId: string;
  bankName: string;
  service: ServiceRailId | 'all';
  serviceLabel: string;
  title: string;
  severity: IncidentSeverity;
  status: IncidentStatus;
  startedAt: string;
  resolvedAt: string | null;
  updates: IncidentUpdate[];
}

export interface DailyUptimePoint {
  date: string; // YYYY-MM-DD
  uptimePct: number | null;
  totalChecks: number;
  successfulChecks: number;
  avgLatencyMs: number | null;
  status: HealthStatus;
  incidentNote: string | null;
}

export interface ServiceRailStatus {
  id: ServiceRailId;
  label: string;
  description: string;
  status: HealthStatus;
  signalSource: 'http_probe' | 'community_telemetry' | 'waf_protected';
  latestLatencyMs: number | null;
  baselineLatencyMs: number | null;
  lastCheckedAt: string | null;
  lastResult: ProbeResultType | null;
  recentReports30m: number;
  statusReason: string;
}

export interface BankStatusSummary {
  bankId: string;
  name: string;
  shortCode: string;
  category: 'Public Sector' | 'Private Sector';
  status: HealthStatus;
  statusReason: string;
  latestLatencyMs: number | null;
  baselineLatencyMs: number | null;
  uptime90dPct: number | null;
  lastCheckedAt: string | null;
  wafBlocked: boolean;
  eodWindowAdvisory: string | null;
  recentReports30m: number;
  activeIncidentCount: number;
  services: ServiceRailStatus[];
  dailyHistory: DailyUptimePoint[];
}

export interface StatusOverviewResponse {
  generatedAt: string;
  lastProbeAt: string | null;
  overallStatus: OverallStatus;
  overallLabel: string;
  overallMessage: string;
  counts: {
    totalBanks: number;
    operational: number;
    degraded: number;
    outage: number;
    unknown: number;
    activeIncidents: number;
    reportsLast30m: number;
  };
  averageLatencyMs: number | null;
  banks: BankStatusSummary[];
  activeIncidents: IncidentRecord[];
}

export interface LatencyHistoryPoint {
  checkedAt: string;
  latencyMs: number | null;
  statusCode: number | null;
  result: ProbeResultType;
  errorType: ProbeErrorType;
}

export interface BankDetailResponse {
  generatedAt: string;
  bank: BankStatusSummary;
  latency24h: LatencyHistoryPoint[];
  latencyStats24h: {
    minMs: number | null;
    avgMs: number | null;
    p95Ms: number | null;
    maxMs: number | null;
    sampleCount: number;
    wafBlockedCount: number;
  };
  recentReportsByService: Array<{
    service: ServiceRailId;
    issueType: IssueType;
    count: number;
    latestAt: string;
  }>;
  incidents: IncidentRecord[];
}

export interface IncidentsResponse {
  generatedAt: string;
  active: IncidentRecord[];
  maintenance: IncidentRecord[];
  past: IncidentRecord[];
}

export interface ReportIssuePayload {
  bankId: string;
  service: ServiceRailId;
  issueType: IssueType;
  note?: string;
}

export interface ReportIssueResponse {
  ok: boolean;
  reportId?: number;
  message: string;
  retryAfterSeconds?: number;
}
