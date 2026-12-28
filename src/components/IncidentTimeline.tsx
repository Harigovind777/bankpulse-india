import { useState } from 'react';
import { CalendarClock, CheckCircle2, ChevronDown, Flame, History } from 'lucide-react';
import type { IncidentRecord, IncidentsResponse } from '../types/status';
import {
  INCIDENT_STATUS_LABEL,
  SEVERITY_META,
  formatIstTimestamp,
  formatRelativeTime,
} from '../lib/format';

interface IncidentTimelineProps {
  incidents: IncidentsResponse | null;
  nowMs: number;
}

function IncidentItem({
  incident,
  defaultOpen = false,
  nowMs,
}: {
  incident: IncidentRecord;
  defaultOpen?: boolean;
  nowMs: number;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const sev = SEVERITY_META[incident.severity];

  return (
    <div className="rounded-xl border border-slate-200/90 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900/75">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-start justify-between gap-3 p-4 text-left"
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${sev.badgeClass}`}
            >
              {sev.label}
            </span>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
              {incident.bankName}
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {incident.serviceLabel}
            </span>
          </div>

          <h4 className="mt-2 text-sm font-semibold text-slate-900 dark:text-white">
            {incident.title}
          </h4>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {incident.status === 'scheduled' ? 'Scheduled for ' : 'Started '}
            {formatIstTimestamp(incident.startedAt)} ({formatRelativeTime(incident.startedAt, nowMs)})
            {incident.resolvedAt && ` · Resolved ${formatIstTimestamp(incident.resolvedAt)}`}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <span className="rounded-md bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
            {INCIDENT_STATUS_LABEL[incident.status]}
          </span>
          <ChevronDown
            className={`h-4 w-4 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`}
          />
        </div>
      </button>

      {open && incident.updates.length > 0 && (
        <div className="border-t border-slate-100 px-4 py-3.5 dark:border-slate-800">
          <ol className="relative ml-2 space-y-3 border-l border-slate-200 pl-4 dark:border-slate-700">
            {incident.updates.map((upd, idx) => (
              <li key={`${upd.timestamp}-${idx}`} className="relative">
                <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-slate-400 dark:border-slate-900 dark:bg-slate-500" />
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {INCIDENT_STATUS_LABEL[upd.status]}
                  </span>
                  <span className="text-[11px] text-slate-400 dark:text-slate-500">
                    {formatIstTimestamp(upd.timestamp)}
                  </span>
                </div>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {upd.message}
                </p>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}

export function IncidentTimeline({ incidents, nowMs }: IncidentTimelineProps) {
  if (!incidents) return null;

  const hasActive = incidents.active.length > 0;
  const hasMaintenance = incidents.maintenance.length > 0;
  const hasPast = incidents.past.length > 0;

  return (
    <section id="incidents" aria-label="Incidents and Maintenance Log" className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-white">
            Incident Timeline &amp; Maintenance Log
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Real-time automated detections, scheduled bank windows, and historical resolutions (all times IST).
          </p>
        </div>
      </div>

      {/* Active Incidents */}
      <div className="space-y-3">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          <Flame className="h-3.5 w-3.5 text-amber-500" />
          <span>Active Incidents ({incidents.active.length})</span>
        </div>

        {hasActive ? (
          <div className="space-y-3">
            {incidents.active.map((inc) => (
              <IncidentItem key={inc.id} incident={inc} defaultOpen nowMs={nowMs} />
            ))}
          </div>
        ) : (
          <div className="flex items-center gap-2.5 rounded-xl border border-slate-200/80 bg-white px-4 py-3.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300">
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
            <span>No active banking or payment rail incidents right now.</span>
          </div>
        )}
      </div>

      {/* Scheduled Maintenance */}
      {hasMaintenance && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <CalendarClock className="h-3.5 w-3.5 text-sky-500" />
            <span>Scheduled Maintenance ({incidents.maintenance.length})</span>
          </div>
          <div className="space-y-3">
            {incidents.maintenance.map((inc) => (
              <IncidentItem key={inc.id} incident={inc} defaultOpen nowMs={nowMs} />
            ))}
          </div>
        </div>
      )}

      {/* Past Resolved Incidents */}
      <div className="space-y-3">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          <History className="h-3.5 w-3.5 text-slate-400" />
          <span>Past Incidents ({incidents.past.length})</span>
        </div>

        {hasPast ? (
          <div className="space-y-2.5">
            {incidents.past.map((inc) => (
              <IncidentItem key={inc.id} incident={inc} nowMs={nowMs} />
            ))}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-slate-200 px-4 py-4 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            No resolved incidents recorded in the last 90 days.
          </div>
        )}
      </div>
    </section>
  );
}
