import { Info, ShieldAlert } from 'lucide-react';
import { BRAND_CONFIG } from '../config/brand';

export function DisclaimerFooter() {
  return (
    <footer className="mt-12 border-t border-slate-200/80 bg-white/70 py-8 dark:border-slate-800 dark:bg-slate-950/60">
      <div className="mx-auto max-w-5xl space-y-5 px-4 sm:px-6">
        {/* Independent disclaimer banner */}
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-900/70">
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-slate-600 dark:text-slate-300" />
            <div className="space-y-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              <p className="font-semibold text-slate-900 dark:text-white">
                {BRAND_CONFIG.disclaimerTitle}
              </p>
              <p>{BRAND_CONFIG.disclaimerText}</p>
            </div>
          </div>
        </div>

        {/* Methodology note */}
        <div className="flex items-start gap-2.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
          <p>
            <strong className="font-medium text-slate-700 dark:text-slate-300">
              How status is calculated:{' '}
            </strong>
            {BRAND_CONFIG.methodologySummary}
          </p>
        </div>

        {/* Legend + footer bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/70 pt-4 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500" /> Operational
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-amber-400" /> Degraded / Elevated Latency
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-rose-500" /> Outage
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-slate-300 dark:bg-slate-700" /> No Data / WAF Protected
            </span>
          </div>
          <span>
            {BRAND_CONFIG.name} · Probes every {BRAND_CONFIG.probeIntervalMinutes} min · {BRAND_CONFIG.historyDays}-day history
          </span>
        </div>
      </div>
    </footer>
  );
}
