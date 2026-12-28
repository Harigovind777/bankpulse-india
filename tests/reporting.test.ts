import { describe, expect, it } from 'vitest';
import { hashClientIp, submitUserReport } from '../worker/db';

/**
 * Minimal in-memory D1 mock for testing rate-limiting and report submission logic.
 */
function createMockD1() {
  const reports: Array<{
    id: number;
    bank_id: string;
    service: string;
    issue_type: string;
    note: string | null;
    ip_hash: string;
    created_at: string;
  }> = [];

  const db = {
    prepare(sql: string) {
      let args: unknown[] = [];
      const stmt = {
        bind(...params: unknown[]) {
          args = params;
          return stmt;
        },
        async first<T>() {
          if (sql.includes('FROM user_reports')) {
            const [ipHash, bankId, cutoff] = args as [string, string, string];
            const found = reports
              .filter(
                (r) =>
                  r.ip_hash === ipHash &&
                  r.bank_id === bankId &&
                  r.created_at >= cutoff
              )
              .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
            return (found ? { created_at: found.created_at } : null) as T | null;
          }
          return null;
        },
        async run() {
          if (sql.includes('INSERT INTO user_reports')) {
            const [bank_id, service, issue_type, note, ip_hash, created_at] = args as [
              string,
              string,
              string,
              string | null,
              string,
              string,
            ];
            const id = reports.length + 1;
            reports.push({ id, bank_id, service, issue_type, note, ip_hash, created_at });
            return { meta: { last_row_id: id, changes: 1 } };
          }
          return { meta: { changes: 0 } };
        },
      };
      return stmt;
    },
  };

  return { db: db as unknown as D1Database, reports };
}

describe('Crowdsourced Issue Reporting & Rate Limiting', () => {
  it('one-way hashes IP addresses deterministically with salt and never exposes raw IP', async () => {
    const hash1 = await hashClientIp('203.0.113.42', 'secret-salt');
    const hash2 = await hashClientIp('203.0.113.42', 'secret-salt');
    const hashDiffSalt = await hashClientIp('203.0.113.42', 'other-salt');

    expect(hash1).toBe(hash2);
    expect(hash1).not.toBe(hashDiffSalt);
    expect(hash1).not.toContain('203.0.113.42');
    expect(hash1).toHaveLength(64);
  });

  it('enforces 1 report per bank per 10 minutes per IP hash while allowing other banks', async () => {
    const { db, reports } = createMockD1();
    const ipHash = await hashClientIp('198.51.100.7', 'test-salt');

    const first = await submitUserReport(db, {
      bankId: 'hdfc',
      service: 'upi',
      issueType: 'upi_server_busy',
      note: '   UPI   PIN timed out   ',
      ipHash,
    });
    expect(first.ok).toBe(true);
    expect(first.status).toBe(201);
    expect(reports[0].note).toBe('UPI PIN timed out');

    // Duplicate for same bank within 10 minutes -> 429
    const duplicate = await submitUserReport(db, {
      bankId: 'hdfc',
      service: 'netbanking',
      issueType: 'login_error',
      ipHash,
    });
    expect(duplicate.ok).toBe(false);
    expect(duplicate.status).toBe(429);
    expect(duplicate.retryAfterSeconds).toBeGreaterThan(0);

    // Different bank from same IP hash -> allowed
    const otherBank = await submitUserReport(db, {
      bankId: 'sbi',
      service: 'upi',
      issueType: 'transaction_failed',
      ipHash,
    });
    expect(otherBank.ok).toBe(true);
    expect(otherBank.status).toBe(201);
  });
});
