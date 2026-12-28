import type {
  HealthStatus,
  IncidentSeverity,
  IncidentStatus,
  ProbeErrorType,
  ProbeResultType,
} from '../src/types/status';

export interface Env {
  DB: D1Database;
  ENVIRONMENT?: string;
  IP_HASH_SALT?: string;
  CORS_ORIGIN?: string;
}

export interface CheckRow {
  id: number;
  bank_id: string;
  service: string;
  status_code: number | null;
  latency_ms: number | null;
  result: ProbeResultType;
  error_type: ProbeErrorType;
  checked_at: string;
}

export interface DailyUptimeRow {
  bank_id: string;
  date: string;
  total_checks: number;
  successful_checks: number;
  avg_latency_ms: number | null;
  status: HealthStatus;
}

export interface IncidentRow {
  id: string;
  bank_id: string;
  service: string;
  title: string;
  severity: IncidentSeverity;
  status: IncidentStatus;
  started_at: string;
  resolved_at: string | null;
  updates_json: string;
}

export interface ReportAggregateRow {
  bank_id: string;
  service: string;
  count: number;
}
