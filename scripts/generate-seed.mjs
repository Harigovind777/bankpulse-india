#!/usr/bin/env node
/**
 * Generates a fresh, deterministic `seed.sql` anchored to the current UTC time
 * so local D1 development immediately displays 90 days of uptime history,
 * 24 hours of latency telemetry, sample incidents, and WAF-handling examples.
 */
import fs from 'node:fs';
import path from 'node:path';

const BANKS = [
  { id: 'sbi', baseLatency: 340, profile: 'normal' },
  { id: 'hdfc', baseLatency: 260, profile: 'degraded_upi' },
  { id: 'icici', baseLatency: 290, profile: 'normal' },
  { id: 'axis', baseLatency: 315, profile: 'normal' },
  { id: 'kotak', baseLatency: 280, profile: 'waf_protected' },
  { id: 'pnb', baseLatency: 460, profile: 'normal' },
  { id: 'bob', baseLatency: 410, profile: 'normal' },
  { id: 'canara', baseLatency: 390, profile: 'normal' },
  { id: 'ubi', baseLatency: 430, profile: 'normal' },
  { id: 'idfc', baseLatency: 245, profile: 'normal' },
];

function seededRandom(seed) {
  let x = Math.sin(seed) * 10000;
  return x - Math.floor(x);
}

function sqlEscape(str) {
  return String(str).replace(/'/g, "''");
}

const now = new Date();
const lines = [
  '-- Auto-generated local development seed data for BankPulse India',
  '-- Generated at: ' + now.toISOString(),
  'DELETE FROM checks;',
  'DELETE FROM daily_uptime;',
  'DELETE FROM user_reports;',
  'DELETE FROM incidents;',
  '',
];

// 1. Seed 90 days of daily_uptime per bank
const baseUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
BANKS.forEach((bank, bIdx) => {
  for (let offset = 89; offset >= 0; offset -= 1) {
    const dayDate = new Date(baseUtc - offset * 86_400_000).toISOString().slice(0, 10);
    const r = seededRandom((bIdx + 1) * 1000 + offset * 17);

    if (bank.profile === 'waf_protected' && offset < 3) {
      // Simulate recent WAF challenge on datacenter probes (does not mark bank down)
      lines.push(
        `INSERT INTO daily_uptime (bank_id, date, total_checks, successful_checks, avg_latency_ms, status) VALUES ('${bank.id}', '${dayDate}', 0, 0, NULL, 'unknown');`
      );
      continue;
    }

    const totalChecks = offset === 0 ? 140 : 288;
    let successfulChecks = totalChecks;
    let avgLatency = Math.round(bank.baseLatency + (r - 0.5) * 90);
    let status = 'operational';

    // Sprinkle realistic historical hiccups across the 90-day window
    if (bank.id === 'sbi' && offset === 12) {
      successfulChecks = Math.round(totalChecks * 0.968);
      avgLatency = Math.round(bank.baseLatency * 2.1);
      status = 'degraded';
    } else if (bank.id === 'hdfc' && (offset === 0 || offset === 28)) {
      successfulChecks = Math.round(totalChecks * (offset === 0 ? 0.985 : 0.92));
      avgLatency = Math.round(bank.baseLatency * (offset === 0 ? 1.8 : 2.6));
      status = offset === 0 ? 'degraded' : 'outage';
    } else if (bank.id === 'pnb' && offset === 41) {
      successfulChecks = Math.round(totalChecks * 0.91);
      avgLatency = Math.round(bank.baseLatency * 2.4);
      status = 'outage';
    } else if (r > 0.965 && offset > 2) {
      successfulChecks = Math.round(totalChecks * 0.975);
      avgLatency = Math.round(bank.baseLatency * 1.9);
      status = 'degraded';
    }

    lines.push(
      `INSERT INTO daily_uptime (bank_id, date, total_checks, successful_checks, avg_latency_ms, status) VALUES ('${bank.id}', '${dayDate}', ${totalChecks}, ${successfulChecks}, ${avgLatency}, '${status}');`
    );
  }
});

lines.push('');

// 2. Seed 24h of 15-minute probe checks (96 points per bank) for realistic charts & baselines
BANKS.forEach((bank, bIdx) => {
  for (let step = 95; step >= 0; step -= 1) {
    const checkedAt = new Date(now.getTime() - step * 15 * 60_000).toISOString();
    const r = seededRandom((bIdx + 5) * 500 + step * 31);

    if (bank.profile === 'waf_protected') {
      lines.push(
        `INSERT INTO checks (bank_id, service, status_code, latency_ms, result, error_type, checked_at) VALUES ('${bank.id}', 'netbanking', 403, ${Math.round(110 + r * 60)}, 'waf_blocked', 'waf_403', '${checkedAt}');`
      );
      continue;
    }

    // Time-of-day load wave + gentle jitter
    const wave = Math.sin((step / 96) * Math.PI * 2) * 45;
    let latency = Math.max(85, Math.round(bank.baseLatency + wave + (r - 0.5) * 75));
    let statusCode = 200;
    let result = 'ok';
    let errorType = 'none';

    // Mild latency bump on HDFC in the last hour
    if (bank.profile === 'degraded_upi' && step < 4) {
      latency = Math.round(bank.baseLatency * 2.1 + r * 140);
    }

    lines.push(
      `INSERT INTO checks (bank_id, service, status_code, latency_ms, result, error_type, checked_at) VALUES ('${bank.id}', 'netbanking', ${statusCode}, ${latency}, '${result}', '${errorType}', '${checkedAt}');`
    );
  }
});

lines.push('');

// 3. Seed anonymized user reports in the last 30 minutes (triggers HDFC UPI degraded signal)
for (let i = 0; i < 6; i += 1) {
  const createdAt = new Date(now.getTime() - (i * 4 + 2) * 60_000).toISOString();
  const issueType = i % 2 === 0 ? 'upi_server_busy' : 'transaction_failed';
  lines.push(
    `INSERT INTO user_reports (bank_id, service, issue_type, note, ip_hash, created_at) VALUES ('hdfc', 'upi', '${issueType}', 'UPI payment timing out on merchant QR', 'seedhash-hdfc-${i}', '${createdAt}');`
  );
}
lines.push(
  `INSERT INTO user_reports (bank_id, service, issue_type, note, ip_hash, created_at) VALUES ('sbi', 'otp_sms', 'otp_delayed', 'SMS OTP took ~90s', 'seedhash-sbi-1', '${new Date(now.getTime() - 11 * 60_000).toISOString()}');`
);

lines.push('');

// 4. Seed realistic incidents (1 active minor degradation, 1 scheduled maintenance, 3 past resolved incidents)
const incidents = [
  {
    id: 'inc-seed-hdfc-upi-active',
    bank_id: 'hdfc',
    service: 'upi',
    title: 'Elevated UPI transaction timeouts reported by users',
    severity: 'minor',
    status: 'investigating',
    started_at: new Date(now.getTime() - 28 * 60_000).toISOString(),
    resolved_at: null,
    updates: [
      {
        timestamp: new Date(now.getTime() - 10 * 60_000).toISOString(),
        status: 'investigating',
        message:
          'Community reports continue to indicate intermittent UPI server busy responses on P2M and P2P transfers. NetBanking portal remains reachable.',
      },
      {
        timestamp: new Date(now.getTime() - 28 * 60_000).toISOString(),
        status: 'investigating',
        message:
          'Spike in anonymized community reports detected for HDFC Bank UPI rail.',
      },
    ],
  },
  {
    id: 'inc-seed-sbi-maint',
    bank_id: 'sbi',
    service: 'imps_neft_rtgs',
    title: 'Scheduled overnight IMPS / NEFT maintenance window',
    severity: 'maintenance',
    status: 'scheduled',
    started_at: new Date(now.getTime() + 18 * 3_600_000).toISOString(),
    resolved_at: null,
    updates: [
      {
        timestamp: new Date(now.getTime() - 3 * 3_600_000).toISOString(),
        status: 'scheduled',
        message:
          'Routine overnight maintenance window expected between 01:00 IST and 02:30 IST. Brief interruptions to IMPS and NetBanking login may occur.',
      },
    ],
  },
  {
    id: 'inc-seed-sbi-past-12d',
    bank_id: 'sbi',
    service: 'netbanking',
    title: 'Intermittent Retail NetBanking login latency',
    severity: 'minor',
    status: 'resolved',
    started_at: new Date(baseUtc - 12 * 86_400_000 + 6 * 3_600_000).toISOString(),
    resolved_at: new Date(baseUtc - 12 * 86_400_000 + 7.5 * 3_600_000).toISOString(),
    updates: [
      {
        timestamp: new Date(baseUtc - 12 * 86_400_000 + 7.5 * 3_600_000).toISOString(),
        status: 'resolved',
        message: 'Response times returned to rolling baseline (~340ms) across all probes.',
      },
      {
        timestamp: new Date(baseUtc - 12 * 86_400_000 + 6 * 3_600_000).toISOString(),
        status: 'investigating',
        message: 'Detected 3x latency elevation on public Retail NetBanking endpoint.',
      },
    ],
  },
  {
    id: 'inc-seed-hdfc-past-28d',
    bank_id: 'hdfc',
    service: 'all',
    title: 'Brief NetBanking & UPI gateway disruption',
    severity: 'major',
    status: 'resolved',
    started_at: new Date(baseUtc - 28 * 86_400_000 + 11 * 3_600_000).toISOString(),
    resolved_at: new Date(baseUtc - 28 * 86_400_000 + 12.2 * 3_600_000).toISOString(),
    updates: [
      {
        timestamp: new Date(baseUtc - 28 * 86_400_000 + 12.2 * 3_600_000).toISOString(),
        status: 'resolved',
        message: 'Connectivity and payment success rates fully recovered.',
      },
      {
        timestamp: new Date(baseUtc - 28 * 86_400_000 + 11.4 * 3_600_000).toISOString(),
        status: 'monitoring',
        message: 'Portal reachability stabilized; monitoring community UPI reports.',
      },
      {
        timestamp: new Date(baseUtc - 28 * 86_400_000 + 11 * 3_600_000).toISOString(),
        status: 'investigating',
        message: 'Multiple consecutive HTTP 503/timeout responses observed alongside user reports.',
      },
    ],
  },
  {
    id: 'inc-seed-pnb-past-41d',
    bank_id: 'pnb',
    service: 'netbanking',
    title: 'Internet Banking portal unreachable',
    severity: 'major',
    status: 'resolved',
    started_at: new Date(baseUtc - 41 * 86_400_000 + 15 * 3_600_000).toISOString(),
    resolved_at: new Date(baseUtc - 41 * 86_400_000 + 16.5 * 3_600_000).toISOString(),
    updates: [
      {
        timestamp: new Date(baseUtc - 41 * 86_400_000 + 16.5 * 3_600_000).toISOString(),
        status: 'resolved',
        message: 'Automated checks are passing consistently.',
      },
      {
        timestamp: new Date(baseUtc - 41 * 86_400_000 + 15 * 3_600_000).toISOString(),
        status: 'investigating',
        message: 'Connection timeouts observed on public NetBanking landing endpoint.',
      },
    ],
  },
];

for (const inc of incidents) {
  const resolvedVal = inc.resolved_at ? `'${inc.resolved_at}'` : 'NULL';
  lines.push(
    `INSERT INTO incidents (id, bank_id, service, title, severity, status, started_at, resolved_at, updates_json) VALUES ('${inc.id}', '${inc.bank_id}', '${inc.service}', '${sqlEscape(inc.title)}', '${inc.severity}', '${inc.status}', '${inc.started_at}', ${resolvedVal}, '${sqlEscape(JSON.stringify(inc.updates))}');`
  );
}

const outPath = path.resolve(process.cwd(), 'seed.sql');
fs.writeFileSync(outPath, lines.join('\n') + '\n', 'utf8');
console.log(`Generated ${outPath} with ${lines.length} lines.`);
