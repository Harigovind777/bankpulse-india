export interface BrandConfig {
  name: string;
  shortName: string;
  tagline: string;
  description: string;
  disclaimerTitle: string;
  disclaimerText: string;
  methodologySummary: string;
  pollIntervalMs: number;
  probeIntervalMinutes: number;
  retentionDays: number;
  historyDays: number;
  reportRateLimitMinutes: number;
}

/**
 * Single source of truth for app branding.
 * Rename the application globally by editing this file.
 */
export const BRAND_CONFIG: BrandConfig = {
  name: 'BankPulse India',
  shortName: 'BankPulse',
  tagline: 'Independent Indian Bank & UPI Status Monitor',
  description:
    'Real-time operational telemetry and community incident tracking across major Indian banks and payment rails.',
  disclaimerTitle: 'Independent & Unofficial Status Monitor',
  disclaimerText:
    'BankPulse India is an independent, unofficial monitoring project and is NOT affiliated with, endorsed by, or connected to any listed bank, the National Payments Corporation of India (NPCI), or the Reserve Bank of India (RBI). All bank names are used purely for identification. Status indicators combine automated public endpoint checks with anonymized community reports and may not reflect internal banking core health.',
  methodologySummary:
    'Every 5 minutes, gentle HTTP probes measure reachability and latency on public bank landing pages while accounting for WAF/bot-protection challenges (HTTP 403/429). Automated metrics are weighted alongside rolling 7-day latency baselines and rate-limited community reports.',
  pollIntervalMs: 60_000,
  probeIntervalMinutes: 5,
  retentionDays: 7,
  historyDays: 90,
  reportRateLimitMinutes: 10,
};
