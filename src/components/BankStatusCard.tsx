import { useEffect, useState } from 'react';
import {
  ChevronDown,
  Clock,
  Flag,
  Globe,
  Loader2,
  MessageSquareWarning,
  Shield,
  Smartphone,
  ArrowLeftRight,
  MessageCircle,
  Zap,
} from 'lucide-react';
import type { BankDetailResponse, BankStatusSummary, ServiceRailId } from '../types/status';
import { fetchBankDetail } from '../lib/api';
import {
  INCIDENT_STATUS_LABEL,
  SEVERITY_META,
  STATUS_META,
  formatIstTimestamp,
  formatLatency,
  formatUptime,
} from '../lib/format';
import { UptimeBar } from './UptimeBar';
import { LatencyChart } from './LatencyChart';

interface BankStatusCardProps {
  bank: BankStatusSummary;
  isExpanded: boolean;
  onToggleExpand: () => void;
  onReportIssue: (bankId: string, service: ServiceRailId) => void;
  refreshTick: number;
}

const RAIL_ICONS: Record<ServiceRailId, typeof Globe> = {
  netbanking: Globe,
  mobile_app: Smartphone,
  upi: Zap,
  imps_neft_rtgs: ArrowLeftRight,
  otp_sms: MessageCircle,
};

export function BankStatusCard({
  bank,
  isExpanded,
  onToggleExpand,
  onReportIssue,
  refreshTick,
}: BankStatusCardProps) {
  const [detail, setDetail] = useState<BankDetailResponse | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  useEffect(() => {
    if (!isExpanded) return;

    const controller = new AbortController();
    setLoadingDetail(true);
    setDetailError(null);

    fetchBankDetail(bank.bankId, controller.signal)
      .then((res) => {
        setDetail(res);
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setDetailError(err instanceof Error ? err.message : 'Unable to load bank details');
      })
      .finally(() => {
        setLoadingDetail(false);
      });

    return () => controller.abort();
  }, [isExpanded, bank.bankId, refreshTick]);

  const statusMeta = STATUS_META[bank.status];

  return (
    <article className="overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-2xs transition hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/75 dark:hover:border-slate-700">
      {/* Main clickable bank summary row */}
      <div
        role="button"
        tabIndex={0}
        aria-expanded={isExpanded}
        onClick={onToggleExpand}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onToggleExpand();
          }
        }}
        className="w-full cursor-pointer p-4 text-left sm:p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Bank identity */}
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-12 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-xs font-bold tracking-wider text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
              {bank.shortCode}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-slate-900 sm:text-base dark:text-white">
                  {bank.name}
                </h3>
                <span className="hidden rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 sm:inline-block dark:bg-slate-800 dark:text-slate-400">
                  {bank.category}
                </span>
                {bank.wafBlocked && (
                  <span
                    className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                    title="Datacenter HTTP probes received WAF challenge (403/429); not counted as downtime"
                  >
                    <Shield className="h-2.5 w-2.5" />
                    WAF Protected
                  </span>
                )}
                {bank.eodWindowAdvisory && (
                  <span
                    className="inline-flex items-center gap-1 rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-medium text-sky-700 ring-1 ring-sky-600/20 dark:bg-sky-950/50 dark:text-sky-300 dark:ring-sky-500/30"
                    title={bank.eodWindowAdvisory}
                  >
                    <Clock className="h-2.5 w-2.5" />
                    Overnight EOD Window
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {bank.statusReason}
              </p>
            </div>
          </div>

          {/* Right metrics + status pill */}
          <div className="flex flex-wrap items-center gap-3 sm:gap-4">
            {bank.recentReports30m > 0 && (
              <span
                className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 ring-1 ring-amber-600/20 dark:bg-amber-950/50 dark:text-amber-300 dark:ring-amber-500/30"
                title="Anonymized community issue reports in the last 30 minutes"
              >
                <MessageSquareWarning className="h-3 w-3" />
                {bank.recentReports30m} report{bank.recentReports30m === 1 ? '' : 's'}
              </span>
            )}

            <div className="hidden text-right sm:block">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">
                Latency
              </div>
              <div className="text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                {formatLatency(bank.latestLatencyMs)}
              </div>
            </div>

            <div className="text-right">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">
                90d Uptime
              </div>
              <div className="text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                {formatUptime(bank.uptime90dPct)}
              </div>
            </div>

            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${statusMeta.pillClass}`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`} />
              {statusMeta.shortLabel}
            </span>

            <ChevronDown
              className={`h-4 w-4 text-slate-400 transition-transform duration-200 ${
                isExpanded ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </div>
        </div>

        {/* 90-day uptime bar strip */}
        <div className="mt-4">
          <UptimeBar history={bank.dailyHistory} bankName={bank.name} />
        </div>
      </div>

      {/* Expandable detail panel */}
      {isExpanded && (
        <div className="border-t border-slate-200/80 bg-slate-50/70 p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-950/40">
          {bank.eodWindowAdvisory && (
            <div className="mb-4 flex items-start gap-2 rounded-lg border border-sky-200/80 bg-sky-50/80 px-3 py-2.5 text-xs text-sky-900 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-200">
              <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-600 dark:text-sky-400" />
              <span>{bank.eodWindowAdvisory}</span>
            </div>
          )}

          {/* Individual service rails */}
          <div>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Service Rails Breakdown
              </h4>
              <span className="text-[11px] text-slate-400 dark:text-slate-500">
                UPI, IMPS &amp; OTP switches are private (NPCI/CBS) and rely on community reports — report issues you see
              </span>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {bank.services.map((rail) => {
                const railMeta = STATUS_META[rail.status];
                const RailIcon = RAIL_ICONS[rail.id] ?? Globe;
                return (
                  <div
                    key={rail.id}
                    className="flex flex-col justify-between rounded-lg border border-slate-200/90 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <RailIcon
                            className="h-4 w-4 text-slate-500 dark:text-slate-400"
                            aria-hidden="true"
                          />
                          <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {rail.label}
                          </span>
                        </div>
                        <span
                          className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${railMeta.pillClass}`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${railMeta.dotClass}`} />
                          {railMeta.shortLabel}
                        </span>
                      </div>

                      <p className="mt-2 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                        {rail.statusReason}
                      </p>
                    </div>

                    <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 dark:border-slate-800">
                      <span className="text-[10px] font-medium text-slate-400 dark:text-slate-500">
                        {rail.signalSource === 'http_probe'
                          ? `HTTP Probe${rail.latestLatencyMs ? ` · ${formatLatency(rail.latestLatencyMs)}` : ''}`
                          : rail.signalSource === 'waf_protected'
                            ? 'WAF Protected'
                            : `Community · ${rail.recentReports30m} in 30m`}
                      </span>
                      <button
                        type="button"
                        onClick={() => onReportIssue(bank.bankId, rail.id)}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                      >
                        <Flag className="h-3 w-3" />
                        Report
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 24h Latency Chart & Recent Bank Incidents */}
          <div className="mt-4">
            {loadingDetail && !detail ? (
              <div className="flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white py-8 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading 24-hour latency telemetry...
              </div>
            ) : detailError ? (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-300">
                {detailError}
              </div>
            ) : detail ? (
              <div className="space-y-4">
                <LatencyChart
                  points={detail.latency24h}
                  stats={detail.latencyStats24h}
                  baselineMs={bank.baselineLatencyMs}
                />

                {detail.incidents.length > 0 && (
                  <div className="rounded-lg border border-slate-200/90 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/70">
                    <h4 className="mb-2.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Recent {bank.shortCode} Incidents &amp; Maintenance
                    </h4>
                    <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                      {detail.incidents.slice(0, 4).map((inc) => (
                        <li key={inc.id} className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
                          <div className="min-w-0">
                            <p className="truncate text-xs font-medium text-slate-800 dark:text-slate-200">
                              {inc.title}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {inc.serviceLabel} · Started {formatIstTimestamp(inc.startedAt)}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ring-inset ${SEVERITY_META[inc.severity].badgeClass}`}
                            >
                              {SEVERITY_META[inc.severity].label}
                            </span>
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                              {INCIDENT_STATUS_LABEL[inc.status]}
                            </span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            ) : null}
          </div>
        </div>
      )}
    </article>
  );
}
