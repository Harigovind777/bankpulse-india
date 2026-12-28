import { useState } from 'react';
import type { DailyUptimePoint } from '../types/status';
import { STATUS_META, formatLatency, formatShortDate, formatUptime } from '../lib/format';

interface UptimeBarProps {
  history: DailyUptimePoint[];
  bankName: string;
}

export function UptimeBar({ history, bankName }: UptimeBarProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const activePoint = hoveredIdx !== null ? history[hoveredIdx] : null;

  // Keep tooltip horizontally clamped within container bounds
  const tooltipAlignClass =
    hoveredIdx === null
      ? ''
      : hoveredIdx < 16
        ? 'left-0 translate-x-0'
        : hoveredIdx > history.length - 17
          ? 'right-0 translate-x-0'
          : 'left-1/2 -translate-x-1/2';

  return (
    <div
      className="relative select-none"
      onClick={(e) => e.stopPropagation()}
      onMouseLeave={() => setHoveredIdx(null)}
    >
      <div
        className="flex h-7 items-end gap-[2px]"
        role="img"
        aria-label={`${bankName} 90-day uptime history`}
      >
        {history.map((day, idx) => {
          const meta = STATUS_META[day.status];
          const isHovered = hoveredIdx === idx;
          return (
            <button
              key={day.date}
              type="button"
              onMouseEnter={() => setHoveredIdx(idx)}
              onFocus={() => setHoveredIdx(idx)}
              onBlur={() => setHoveredIdx(null)}
              aria-label={`${formatShortDate(day.date)}: ${meta.label}${day.uptimePct !== null ? `, ${formatUptime(day.uptimePct)} uptime` : ''}`}
              className={`h-full flex-1 rounded-[2px] transition-all focus:outline-none focus:ring-2 focus:ring-slate-900 dark:focus:ring-white ${meta.barClass} ${
                isHovered ? 'scale-y-110 opacity-100 ring-1 ring-slate-900/20 dark:ring-white/30' : 'opacity-90'
              }`}
            />
          );
        })}
      </div>

      {activePoint && (
        <div
          role="tooltip"
          className={`pointer-events-none absolute bottom-full z-20 mb-2 w-60 rounded-lg border border-slate-200 bg-slate-900 p-3 text-xs text-white shadow-lg dark:border-slate-700 dark:bg-slate-800 ${tooltipAlignClass}`}
        >
          <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-1.5">
            <span className="font-semibold text-white">
              {formatShortDate(activePoint.date)}
            </span>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium">
              <span className={`h-2 w-2 rounded-full ${STATUS_META[activePoint.status].dotClass}`} />
              {STATUS_META[activePoint.status].shortLabel}
            </span>
          </div>

          <div className="mt-2 grid grid-cols-2 gap-y-1 text-[11px] text-slate-300">
            <span>Uptime</span>
            <span className="text-right font-medium text-white">
              {activePoint.uptimePct !== null ? formatUptime(activePoint.uptimePct) : 'No probe data'}
            </span>
            <span>Avg Latency</span>
            <span className="text-right font-medium text-white">
              {formatLatency(activePoint.avgLatencyMs)}
            </span>
            {activePoint.totalChecks > 0 && (
              <>
                <span>Successful Checks</span>
                <span className="text-right font-medium text-white">
                  {activePoint.successfulChecks}/{activePoint.totalChecks}
                </span>
              </>
            )}
          </div>

          {activePoint.incidentNote && (
            <div className="mt-2 rounded bg-white/10 px-2 py-1.5 text-[11px] leading-snug text-amber-200">
              <span className="font-semibold">Incident: </span>
              {activePoint.incidentNote}
            </div>
          )}
        </div>
      )}

      <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400 dark:text-slate-500">
        <span>90 days ago</span>
        <span className="hidden sm:inline">Hover bars for daily details</span>
        <span>Today</span>
      </div>
    </div>
  );
}
