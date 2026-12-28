import { useState } from 'react';
import { Shield } from 'lucide-react';
import type { LatencyHistoryPoint } from '../types/status';
import { formatIstTimestamp, formatLatency } from '../lib/format';

interface LatencyChartProps {
  points: LatencyHistoryPoint[];
  stats: {
    minMs: number | null;
    avgMs: number | null;
    p95Ms: number | null;
    maxMs: number | null;
    sampleCount: number;
    wafBlockedCount: number;
  };
  baselineMs: number | null;
}

export function LatencyChart({ points, stats, baselineMs }: LatencyChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const okPoints = points.filter((p) => p.result === 'ok' && p.latencyMs !== null);
  const allWaf = points.length > 0 && stats.wafBlockedCount === points.length;

  if (points.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-400">
        No probe latency samples recorded in the last 24 hours yet.
      </div>
    );
  }

  if (allWaf || okPoints.length === 0) {
    return (
      <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-4 dark:border-slate-800 dark:bg-slate-900/60">
        <div className="flex items-start gap-2.5">
          <Shield className="mt-0.5 h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" />
          <div className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            <p className="font-medium text-slate-800 dark:text-slate-200">
              WAF / Bot Protection Detected ({stats.wafBlockedCount} of {stats.sampleCount} probes)
            </p>
            <p className="mt-0.5 text-slate-500 dark:text-slate-400">
              This bank&apos;s public portal returned HTTP 403/429 challenges to automated datacenter
              probes. Per our methodology, WAF blocks are never marked as an outage — community
              reports continue to monitor live user impact.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const width = 640;
  const height = 150;
  const padX = 12;
  const padY = 16;

  const maxObserved = Math.max(
    ...okPoints.map((p) => p.latencyMs ?? 0),
    baselineMs ?? 0,
    250
  );
  const yMax = Math.ceil(maxObserved * 1.15);

  const coords = okPoints.map((pt, idx) => {
    const x =
      okPoints.length === 1
        ? width / 2
        : padX + (idx / (okPoints.length - 1)) * (width - padX * 2);
    const y =
      height - padY - ((pt.latencyMs ?? 0) / yMax) * (height - padY * 2);
    return { x, y, pt };
  });

  const linePath = coords
    .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(' ');

  const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(
    height - padY
  ).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(height - padY).toFixed(1)} Z`;

  const baselineY =
    baselineMs !== null
      ? height - padY - (Math.min(baselineMs, yMax) / yMax) * (height - padY * 2)
      : null;

  const activeCoord = hoveredIdx !== null ? coords[hoveredIdx] : null;

  return (
    <div className="rounded-lg border border-slate-200/90 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/70">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
            NetBanking Probe Latency (Last 24h)
          </h4>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {activeCoord
              ? `${formatLatency(activeCoord.pt.latencyMs)} at ${formatIstTimestamp(activeCoord.pt.checkedAt)}`
              : `Measured from automated probes${baselineMs ? ` · 7d baseline ${formatLatency(baselineMs)}` : ''}`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px]">
          <span className="text-slate-500 dark:text-slate-400">
            Min <strong className="text-slate-800 dark:text-slate-200">{formatLatency(stats.minMs)}</strong>
          </span>
          <span className="text-slate-500 dark:text-slate-400">
            Avg <strong className="text-slate-800 dark:text-slate-200">{formatLatency(stats.avgMs)}</strong>
          </span>
          <span className="text-slate-500 dark:text-slate-400">
            P95 <strong className="text-slate-800 dark:text-slate-200">{formatLatency(stats.p95Ms)}</strong>
          </span>
          <span className="text-slate-500 dark:text-slate-400">
            Max <strong className="text-slate-800 dark:text-slate-200">{formatLatency(stats.maxMs)}</strong>
          </span>
        </div>
      </div>

      <div
        className="relative"
        onMouseLeave={() => setHoveredIdx(null)}
      >
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-36 w-full overflow-visible"
          role="img"
          aria-label="24-hour latency chart"
        >
          <defs>
            <linearGradient id="latencyFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#10b981" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#10b981" stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {/* Horizontal guide lines */}
          {[0.25, 0.5, 0.75, 1].map((frac) => {
            const y = height - padY - frac * (height - padY * 2);
            return (
              <line
                key={frac}
                x1={padX}
                y1={y}
                x2={width - padX}
                y2={y}
                className="stroke-slate-100 dark:stroke-slate-800"
                strokeWidth="1"
              />
            );
          })}

          {/* 7-day rolling baseline line */}
          {baselineY !== null && (
            <line
              x1={padX}
              y1={baselineY}
              x2={width - padX}
              y2={baselineY}
              stroke="#64748b"
              strokeWidth="1"
              strokeDasharray="4 4"
              opacity="0.7"
            />
          )}

          {/* Area & Line */}
          <path d={areaPath} fill="url(#latencyFill)" />
          <path
            d={linePath}
            fill="none"
            stroke="#10b981"
            strokeWidth="2"
            strokeLinejoin="round"
            strokeLinecap="round"
          />

          {/* Interactive hit targets */}
          {coords.map((c, idx) => (
            <g key={c.pt.checkedAt}>
              <rect
                x={c.x - Math.max(4, (width - padX * 2) / Math.max(coords.length, 1) / 2)}
                y={0}
                width={Math.max(8, (width - padX * 2) / Math.max(coords.length, 1))}
                height={height}
                fill="transparent"
                onMouseEnter={() => setHoveredIdx(idx)}
              />
              {hoveredIdx === idx && (
                <>
                  <line
                    x1={c.x}
                    y1={padY}
                    x2={c.x}
                    y2={height - padY}
                    className="stroke-slate-300 dark:stroke-slate-600"
                    strokeWidth="1"
                  />
                  <circle
                    cx={c.x}
                    cy={c.y}
                    r="4"
                    className="fill-emerald-500 stroke-white dark:stroke-slate-900"
                    strokeWidth="2"
                  />
                </>
              )}
            </g>
          ))}
        </svg>

        <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400 dark:text-slate-500">
          <span>24 hours ago</span>
          <span>Now</span>
        </div>
      </div>
    </div>
  );
}
