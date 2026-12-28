import { describe, expect, it } from 'vitest';
import { BANK_BY_ID } from '../src/config/banks';
import {
  build90DayHistory,
  calculatePercentile,
  classifyDailyStatus,
  evaluateBankStatus,
  evaluateOverallStatus,
  evaluateServiceRail,
  type ProbeSample,
} from '../worker/statusEngine';

function makeProbe(overrides: Partial<ProbeSample> = {}): ProbeSample {
  return {
    statusCode: 200,
    latencyMs: 300,
    result: 'ok',
    errorType: 'none',
    checkedAt: new Date().toISOString(),
    ...overrides,
  };
}

describe('Weighted Status Engine', () => {
  const sbi = BANK_BY_ID.sbi;
  const netbankingRail = sbi.services.find((s) => s.id === 'netbanking')!;
  const upiRail = sbi.services.find((s) => s.id === 'upi')!;

  it('marks rail operational when probes succeed near baseline with low reports', () => {
    const res = evaluateServiceRail({
      rail: netbankingRail,
      recentProbes: [makeProbe({ latencyMs: 310 }), makeProbe({ latencyMs: 295 })],
      baselineLatencyMs: 300,
      recentReports30m: 1,
      activeIncidentSeverity: null,
    });
    expect(res.status).toBe('operational');
    expect(res.signalSource).toBe('http_probe');
  });

  it('marks rail degraded when latency exceeds 3x rolling baseline', () => {
    const res = evaluateServiceRail({
      rail: netbankingRail,
      recentProbes: [makeProbe({ latencyMs: 1100 }), makeProbe({ latencyMs: 1050 })],
      baselineLatencyMs: 300,
      recentReports30m: 0,
      activeIncidentSeverity: null,
    });
    expect(res.status).toBe('degraded');
    expect(res.statusReason).toContain('Elevated response latency');
  });

  it('marks rail outage on 3 consecutive 5xx/timeout failures', () => {
    const res = evaluateServiceRail({
      rail: netbankingRail,
      recentProbes: [
        makeProbe({ statusCode: 503, result: 'fail', errorType: 'http_5xx' }),
        makeProbe({ statusCode: null, result: 'fail', errorType: 'timeout' }),
        makeProbe({ statusCode: 502, result: 'fail', errorType: 'http_5xx' }),
      ],
      baselineLatencyMs: 300,
      recentReports30m: 0,
      activeIncidentSeverity: null,
    });
    expect(res.status).toBe('outage');
    expect(res.statusReason).toContain('3 consecutive');
  });

  it('never marks a WAF-blocked bank as down when user reports are low', () => {
    const res = evaluateServiceRail({
      rail: netbankingRail,
      recentProbes: [
        makeProbe({ statusCode: 403, result: 'waf_blocked', errorType: 'waf_403' }),
        makeProbe({ statusCode: 403, result: 'waf_blocked', errorType: 'waf_403' }),
      ],
      baselineLatencyMs: null,
      recentReports30m: 0,
      activeIncidentSeverity: null,
    });
    expect(res.status).toBe('unknown');
    expect(res.signalSource).toBe('waf_protected');
  });

  it('escalates WAF-blocked rail to degraded when community reports spike', () => {
    const res = evaluateServiceRail({
      rail: netbankingRail,
      recentProbes: [
        makeProbe({ statusCode: 403, result: 'waf_blocked', errorType: 'waf_403' }),
      ],
      baselineLatencyMs: null,
      recentReports30m: 7,
      activeIncidentSeverity: null,
    });
    expect(res.status).toBe('degraded');
    expect(res.signalSource).toBe('waf_protected');
  });

  it('escalates to outage on sustained high reports + degraded probe metrics', () => {
    const res = evaluateServiceRail({
      rail: netbankingRail,
      recentProbes: [
        makeProbe({ statusCode: 503, result: 'fail', errorType: 'http_5xx' }),
        makeProbe({ statusCode: 200, latencyMs: 310, result: 'ok' }),
      ],
      baselineLatencyMs: 300,
      recentReports30m: 15,
      activeIncidentSeverity: null,
    });
    expect(res.status).toBe('outage');
  });

  it('evaluates community-only rails (UPI) via report volume thresholds', () => {
    const ok = evaluateServiceRail({
      rail: upiRail,
      recentProbes: [],
      baselineLatencyMs: null,
      recentReports30m: 2,
      activeIncidentSeverity: null,
    });
    expect(ok.status).toBe('operational');

    const degraded = evaluateServiceRail({
      rail: upiRail,
      recentProbes: [],
      baselineLatencyMs: null,
      recentReports30m: 6,
      activeIncidentSeverity: null,
    });
    expect(degraded.status).toBe('degraded');
  });

  it('rolls up bank and overall ecosystem statuses cleanly', () => {
    const rails = sbi.services.map((rail) =>
      evaluateServiceRail({
        rail,
        recentProbes: rail.probeEnabled ? [makeProbe()] : [],
        baselineLatencyMs: 300,
        recentReports30m: rail.id === 'upi' ? 8 : 0,
        activeIncidentSeverity: null,
      })
    );

    const bankResult = evaluateBankStatus(sbi, rails, null);
    expect(bankResult.status).toBe('degraded');
    expect(bankResult.reason).toContain('UPI');

    expect(evaluateOverallStatus(['operational', 'operational']).overallStatus).toBe('operational');
    expect(evaluateOverallStatus(['operational', 'degraded']).overallStatus).toBe('degraded');
    expect(evaluateOverallStatus(['operational', 'outage']).overallStatus).toBe('outage');
  });

  it('builds 90-day history with missing days marked unknown and computes p95', () => {
    const ref = new Date('2026-12-28T12:00:00Z');
    const rows = new Map([
      [
        '2026-12-28',
        {
          totalChecks: 100,
          successfulChecks: 99,
          avgLatencyMs: 310,
          status: 'operational' as const,
        },
      ],
    ]);
    const notes = new Map([['2026-12-28', 'Brief maintenance']]);

    const { history, uptime90dPct } = build90DayHistory(rows, notes, 90, ref);
    expect(history).toHaveLength(90);
    expect(history[89].date).toBe('2026-12-28');
    expect(history[89].uptimePct).toBe(99);
    expect(history[89].incidentNote).toBe('Brief maintenance');
    expect(history[0].status).toBe('unknown');
    expect(uptime90dPct).toBe(99);

    expect(classifyDailyStatus(10, 0, 10, null)).toBe('unknown');
    expect(classifyDailyStatus(100, 99, 0, 320)).toBe('degraded');
    expect(classifyDailyStatus(100, 100, 0, 320)).toBe('operational');
    expect(calculatePercentile([100, 200, 300, 400, 500], 95)).toBe(500);
  });
});
