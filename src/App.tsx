import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, RefreshCw, Search, SlidersHorizontal } from 'lucide-react';
import { BRAND_CONFIG } from './config/brand';
import type {
  IncidentsResponse,
  ServiceRailId,
  StatusOverviewResponse,
} from './types/status';
import { fetchIncidents, fetchStatusOverview } from './lib/api';
import { Header } from './components/Header';
import { GlobalStatusBanner } from './components/GlobalStatusBanner';
import { BankStatusCard } from './components/BankStatusCard';
import { IncidentTimeline } from './components/IncidentTimeline';
import { ReportIssueModal } from './components/ReportIssueModal';
import { DisclaimerFooter } from './components/DisclaimerFooter';

type StatusFilter = 'all' | 'issues' | 'operational';

export function App() {
  const [overview, setOverview] = useState<StatusOverviewResponse | null>(null);
  const [incidents, setIncidents] = useState<IncidentsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [expandedBankIds, setExpandedBankIds] = useState<Set<string>>(() => new Set());

  const [reportModal, setReportModal] = useState<{
    open: boolean;
    bankId?: string;
    service?: ServiceRailId;
  }>({ open: false });

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    if (typeof document === 'undefined') return false;
    return document.documentElement.classList.contains('dark');
  });

  // Update relative timestamps smoothly every 30s
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  const toggleDarkMode = () => {
    setDarkMode((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle('dark', next);
      try {
        localStorage.setItem('bankpulse-theme', next ? 'dark' : 'light');
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const loadData = useCallback(async (isManual = false) => {
    if (isManual) setIsRefreshing(true);
    try {
      const [statusData, incidentsData] = await Promise.all([
        fetchStatusOverview(),
        fetchIncidents(),
      ]);
      setOverview(statusData);
      setIncidents(incidentsData);
      setError(null);
      setNowMs(Date.now());
      setRefreshTick((t) => t + 1);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to reach the status API. Make sure the Cloudflare Worker is running.'
      );
    } finally {
      setLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData(false);
    const interval = setInterval(() => {
      loadData(false);
    }, BRAND_CONFIG.pollIntervalMs);
    return () => clearInterval(interval);
  }, [loadData]);

  const filteredBanks = useMemo(() => {
    if (!overview) return [];
    const q = searchQuery.trim().toLowerCase();

    return overview.banks.filter((bank) => {
      const matchesQuery =
        !q ||
        bank.name.toLowerCase().includes(q) ||
        bank.shortCode.toLowerCase().includes(q) ||
        bank.bankId.toLowerCase().includes(q);

      if (!matchesQuery) return false;

      if (statusFilter === 'issues') {
        return bank.status === 'degraded' || bank.status === 'outage';
      }
      if (statusFilter === 'operational') {
        return bank.status === 'operational';
      }
      return true;
    });
  }, [overview, searchQuery, statusFilter]);

  const toggleBankExpand = (bankId: string) => {
    setExpandedBankIds((prev) => {
      const next = new Set(prev);
      if (next.has(bankId)) {
        next.delete(bankId);
      } else {
        next.add(bankId);
      }
      return next;
    });
  };

  const openReportFor = (bankId?: string, service?: ServiceRailId) => {
    setReportModal({ open: true, bankId, service });
  };

  const issuesCount = overview
    ? overview.counts.degraded + overview.counts.outage
    : 0;

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <Header
        lastUpdatedAt={overview?.generatedAt ?? null}
        isRefreshing={isRefreshing}
        onRefresh={() => loadData(true)}
        onOpenReportModal={() => openReportFor()}
        darkMode={darkMode}
        onToggleDarkMode={toggleDarkMode}
        nowMs={nowMs}
      />

      <main className="mx-auto w-full max-w-5xl flex-1 space-y-8 px-4 py-7 sm:px-6 sm:py-9">
        {error && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3.5 text-sm text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <p className="font-semibold">Unable to load live telemetry</p>
                <p className="text-xs opacity-90">{error}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => loadData(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-800"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry
            </button>
          </div>
        )}

        {loading && !overview ? (
          <div className="space-y-4">
            <div className="h-36 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
            <div className="h-12 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="h-28 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
              />
            ))}
          </div>
        ) : overview ? (
          <>
            <GlobalStatusBanner overview={overview} nowMs={nowMs} />

            {/* Search & filter controls */}
            <section aria-label="Monitored Indian banks" className="space-y-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="relative flex-1 sm:max-w-sm">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search bank (e.g., SBI, HDFC, ICICI)..."
                    aria-label="Search monitored banks"
                    className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 shadow-2xs placeholder:text-slate-400 focus:border-slate-900 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-white dark:focus:border-emerald-500"
                  />
                </div>

                <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white p-1 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
                  <SlidersHorizontal
                    className="ml-1.5 mr-1 h-3.5 w-3.5 text-slate-400"
                    aria-hidden="true"
                  />
                  {(
                    [
                      { id: 'all', label: `All (${overview.counts.totalBanks})` },
                      { id: 'issues', label: `Issues Only (${issuesCount})` },
                      {
                        id: 'operational',
                        label: `Operational (${overview.counts.operational})`,
                      },
                    ] as const
                  ).map((tab) => {
                    const active = statusFilter === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setStatusFilter(tab.id)}
                        className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                          active
                            ? 'bg-slate-900 text-white dark:bg-emerald-600'
                            : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Bank status rows */}
              {filteredBanks.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 bg-white px-6 py-10 text-center dark:border-slate-800 dark:bg-slate-900/50">
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                    No banks match your current filter.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setStatusFilter('all');
                    }}
                    className="mt-2 text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                  >
                    Clear search and filters
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredBanks.map((bank) => (
                    <BankStatusCard
                      key={bank.bankId}
                      bank={bank}
                      isExpanded={expandedBankIds.has(bank.bankId)}
                      onToggleExpand={() => toggleBankExpand(bank.bankId)}
                      onReportIssue={(bId, svc) => openReportFor(bId, svc)}
                      refreshTick={refreshTick}
                    />
                  ))}
                </div>
              )}
            </section>

            {/* Incident timeline & maintenance log */}
            <IncidentTimeline incidents={incidents} nowMs={nowMs} />
          </>
        ) : null}
      </main>

      <DisclaimerFooter />

      <ReportIssueModal
        open={reportModal.open}
        initialBankId={reportModal.bankId}
        initialService={reportModal.service}
        onClose={() => setReportModal({ open: false })}
        onSubmitted={() => loadData(true)}
      />
    </div>
  );
}

export default App;
