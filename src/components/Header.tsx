import { Activity, Flag, Moon, RefreshCw, Sun } from 'lucide-react';
import { BRAND_CONFIG } from '../config/brand';
import { formatRelativeTime } from '../lib/format';

interface HeaderProps {
  lastUpdatedAt: string | null;
  isRefreshing: boolean;
  onRefresh: () => void;
  onOpenReportModal: () => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  nowMs: number;
}

export function Header({
  lastUpdatedAt,
  isRefreshing,
  onRefresh,
  onOpenReportModal,
  darkMode,
  onToggleDarkMode,
  nowMs,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/85 backdrop-blur-md dark:border-slate-800/80 dark:bg-slate-950/85">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900 text-emerald-400 shadow-xs dark:bg-emerald-500/15 dark:ring-1 dark:ring-emerald-500/30">
            <Activity className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-semibold tracking-tight text-slate-900 dark:text-white">
                {BRAND_CONFIG.name}
              </h1>
              <span className="hidden rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 sm:inline-block dark:bg-slate-800 dark:text-slate-300">
                Unofficial
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {BRAND_CONFIG.tagline}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div
            className="hidden items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-600 md:flex dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
            title={lastUpdatedAt ? `Last synced at ${lastUpdatedAt}` : 'Waiting for initial sync'}
          >
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
            </span>
            <span>Updated {formatRelativeTime(lastUpdatedAt, nowMs)}</span>
          </div>

          <button
            type="button"
            onClick={onRefresh}
            disabled={isRefreshing}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 shadow-2xs transition hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            aria-label="Refresh status now"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span className="hidden sm:inline">Refresh</span>
          </button>

          <button
            type="button"
            onClick={onOpenReportModal}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white shadow-2xs transition hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
          >
            <Flag className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Report Issue</span>
          </button>

          <button
            type="button"
            onClick={onToggleDarkMode}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
            aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            title={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
          >
            {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </div>
    </header>
  );
}
