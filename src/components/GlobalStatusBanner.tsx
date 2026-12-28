import { AlertTriangle, CheckCircle2, Clock, ShieldAlert, Users, XOctagon } from 'lucide-react';
import type { StatusOverviewResponse } from '../types/status';
import { formatLatency, formatRelativeTime } from '../lib/format';

interface GlobalStatusBannerProps {
  overview: StatusOverviewResponse;
  nowMs: number;
}

const BANNER_STYLES = {
  operational: {
    container:
      'border-emerald-200 bg-emerald-50/80 dark:border-emerald-900/60 dark:bg-emerald-950/35',
    iconWrap: 'bg-emerald-600 text-white dark:bg-emerald-500',
    title: 'text-emerald-950 dark:text-emerald-100',
    subtitle: 'text-emerald-800/90 dark:text-emerald-300/90',
    Icon: CheckCircle2,
  },
  degraded: {
    container:
      'border-amber-200 bg-amber-50/85 dark:border-amber-900/60 dark:bg-amber-950/35',
    iconWrap: 'bg-amber-500 text-white',
    title: 'text-amber-950 dark:text-amber-100',
    subtitle: 'text-amber-900/85 dark:text-amber-300/90',
    Icon: AlertTriangle,
  },
  outage: {
    container:
      'border-rose-200 bg-rose-50/85 dark:border-rose-900/60 dark:bg-rose-950/35',
    iconWrap: 'bg-rose-600 text-white',
    title: 'text-rose-950 dark:text-rose-100',
    subtitle: 'text-rose-900/85 dark:text-rose-300/90',
    Icon: XOctagon,
  },
} as const;

export function GlobalStatusBanner({ overview, nowMs }: GlobalStatusBannerProps) {
  const style = BANNER_STYLES[overview.overallStatus];
  const Icon = style.Icon;

  return (
    <section
      aria-label="Overall system status"
      className={`rounded-xl border p-5 shadow-2xs transition-colors sm:p-6 ${style.container}`}
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3.5">
          <div className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${style.iconWrap}`}>
            <Icon className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className={`text-xl font-semibold tracking-tight sm:text-2xl ${style.title}`}>
              {overview.overallLabel}
            </h2>
            <p className={`mt-1 text-sm ${style.subtitle}`}>{overview.overallMessage}</p>
          </div>
        </div>

        {overview.counts.activeIncidents > 0 && (
          <a
            href="#incidents"
            className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-lg border border-current/20 bg-white/75 px-3 py-1.5 text-xs font-semibold text-slate-900 transition hover:bg-white sm:self-center dark:bg-slate-900/70 dark:text-slate-100 dark:hover:bg-slate-900"
          >
            <ShieldAlert className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
            <span>
              {overview.counts.activeIncidents} Active Incident
              {overview.counts.activeIncidents === 1 ? '' : 's'}
            </span>
          </a>
        )}
      </div>

      <div className="mt-5 grid grid-cols-2 gap-2.5 border-t border-black/5 pt-4 sm:grid-cols-4 dark:border-white/10">
        <div className="rounded-lg bg-white/75 px-3 py-2.5 dark:bg-slate-900/60">
          <div className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Monitored Banks
          </div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-lg font-semibold text-slate-900 dark:text-white">
              {overview.counts.operational}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              / {overview.counts.totalBanks} operational
            </span>
          </div>
        </div>

        <div className="rounded-lg bg-white/75 px-3 py-2.5 dark:bg-slate-900/60">
          <div className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Avg Portal Latency
          </div>
          <div className="mt-1 flex items-center gap-1.5">
            <Clock className="h-4 w-4 text-slate-400" aria-hidden="true" />
            <span className="text-lg font-semibold text-slate-900 dark:text-white">
              {formatLatency(overview.averageLatencyMs)}
            </span>
          </div>
        </div>

        <div className="rounded-lg bg-white/75 px-3 py-2.5 dark:bg-slate-900/60">
          <div className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Community Reports (30m)
          </div>
          <div className="mt-1 flex items-center gap-1.5">
            <Users className="h-4 w-4 text-slate-400" aria-hidden="true" />
            <span className="text-lg font-semibold text-slate-900 dark:text-white">
              {overview.counts.reportsLast30m}
            </span>
          </div>
        </div>

        <div className="rounded-lg bg-white/75 px-3 py-2.5 dark:bg-slate-900/60">
          <div className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Last Automated Probe
          </div>
          <div className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
            {formatRelativeTime(overview.lastProbeAt, nowMs)}
          </div>
        </div>
      </div>
    </section>
  );
}
