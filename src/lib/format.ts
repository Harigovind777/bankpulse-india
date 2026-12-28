import type { HealthStatus, IncidentSeverity, IncidentStatus } from '../types/status';

export const STATUS_META: Record<
  HealthStatus,
  {
    label: string;
    shortLabel: string;
    dotClass: string;
    pillClass: string;
    barClass: string;
    textClass: string;
  }
> = {
  operational: {
    label: 'Operational',
    shortLabel: 'Operational',
    dotClass: 'bg-emerald-500',
    pillClass:
      'bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-500/30',
    barClass: 'bg-emerald-500 hover:bg-emerald-400 dark:bg-emerald-500 dark:hover:bg-emerald-400',
    textClass: 'text-emerald-700 dark:text-emerald-400',
  },
  degraded: {
    label: 'Degraded',
    shortLabel: 'Degraded',
    dotClass: 'bg-amber-500',
    pillClass:
      'bg-amber-50 text-amber-800 ring-amber-600/25 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-500/30',
    barClass: 'bg-amber-400 hover:bg-amber-300 dark:bg-amber-500 dark:hover:bg-amber-400',
    textClass: 'text-amber-700 dark:text-amber-400',
  },
  outage: {
    label: 'Major Outage',
    shortLabel: 'Outage',
    dotClass: 'bg-rose-500',
    pillClass:
      'bg-rose-50 text-rose-700 ring-rose-600/25 dark:bg-rose-950/60 dark:text-rose-300 dark:ring-rose-500/30',
    barClass: 'bg-rose-500 hover:bg-rose-400 dark:bg-rose-500 dark:hover:bg-rose-400',
    textClass: 'text-rose-700 dark:text-rose-400',
  },
  unknown: {
    label: 'Unknown',
    shortLabel: 'No Data / WAF',
    dotClass: 'bg-slate-400 dark:bg-slate-500',
    pillClass:
      'bg-slate-100 text-slate-600 ring-slate-500/20 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-600/40',
    barClass: 'bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600',
    textClass: 'text-slate-600 dark:text-slate-400',
  },
};

export const SEVERITY_META: Record<
  IncidentSeverity,
  { label: string; badgeClass: string }
> = {
  minor: {
    label: 'Minor Degradation',
    badgeClass:
      'bg-amber-50 text-amber-800 ring-amber-600/25 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-500/30',
  },
  major: {
    label: 'Major Disruption',
    badgeClass:
      'bg-orange-50 text-orange-800 ring-orange-600/25 dark:bg-orange-950/60 dark:text-orange-300 dark:ring-orange-500/30',
  },
  critical: {
    label: 'Critical Outage',
    badgeClass:
      'bg-rose-50 text-rose-700 ring-rose-600/25 dark:bg-rose-950/60 dark:text-rose-300 dark:ring-rose-500/30',
  },
  maintenance: {
    label: 'Maintenance',
    badgeClass:
      'bg-sky-50 text-sky-700 ring-sky-600/25 dark:bg-sky-950/60 dark:text-sky-300 dark:ring-sky-500/30',
  },
};

export const INCIDENT_STATUS_LABEL: Record<IncidentStatus, string> = {
  investigating: 'Investigating',
  identified: 'Identified',
  monitoring: 'Monitoring',
  resolved: 'Resolved',
  scheduled: 'Scheduled',
};

export function formatRelativeTime(isoString: string | null, nowMs = Date.now()): string {
  if (!isoString) return 'Not yet probed';
  const then = new Date(isoString).getTime();
  if (Number.isNaN(then)) return 'Unknown';

  const diffSec = Math.round((nowMs - then) / 1000);
  if (diffSec < 0) {
    const absMin = Math.round(Math.abs(diffSec) / 60);
    if (absMin < 60) return `in ${absMin} min`;
    const absHrs = Math.round(absMin / 60);
    return `in ${absHrs} hr${absHrs === 1 ? '' : 's'}`;
  }
  if (diffSec < 45) return 'just now';
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `${diffMin} min ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr} hr${diffHr === 1 ? '' : 's'} ago`;
  const diffDay = Math.round(diffHr / 24);
  return `${diffDay} day${diffDay === 1 ? '' : 's'} ago`;
}

export function formatShortDate(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return isoDate;
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function formatIstTimestamp(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return (
    date.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
      timeZone: 'Asia/Kolkata',
    }) + ' IST'
  );
}

export function formatLatency(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return '—';
  if (ms >= 1000) return `${(ms / 1000).toFixed(2)}s`;
  return `${Math.round(ms)} ms`;
}

export function formatUptime(pct: number | null): string {
  if (pct === null || !Number.isFinite(pct)) return '—';
  return `${pct.toFixed(2)}%`;
}
