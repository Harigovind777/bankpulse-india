import { describe, expect, it } from 'vitest';
import { classifyFetchError, classifyHttpResponse, executeProbe } from '../worker/prober';

describe('HTTP Probe & WAF Classifier', () => {
  it('treats expected 200/302 responses as ok', () => {
    const res200 = classifyHttpResponse(200, new Headers(), [200, 302]);
    expect(res200).toEqual({ ok: true, result: 'ok', errorType: 'none' });

    const res302 = classifyHttpResponse(302, new Headers(), [200, 302]);
    expect(res302).toEqual({ ok: true, result: 'ok', errorType: 'none' });
  });

  it('classifies HTTP 403 and 429 as waf_blocked rather than outage failures', () => {
    const res403 = classifyHttpResponse(403, new Headers(), [200, 302]);
    expect(res403).toEqual({ ok: false, result: 'waf_blocked', errorType: 'waf_403' });

    const res429 = classifyHttpResponse(429, new Headers(), [200, 302]);
    expect(res429).toEqual({ ok: false, result: 'waf_blocked', errorType: 'waf_429' });
  });

  it('classifies Cloudflare WAF 503 challenge as waf_blocked', () => {
    const headers = new Headers({ 'cf-mitigated': 'challenge' });
    const res = classifyHttpResponse(503, headers, [200]);
    expect(res).toEqual({ ok: false, result: 'waf_blocked', errorType: 'waf_403' });
  });

  it('classifies genuine HTTP 5xx responses as fail/http_5xx', () => {
    const res502 = classifyHttpResponse(502, new Headers(), [200, 302]);
    expect(res502).toEqual({ ok: false, result: 'fail', errorType: 'http_5xx' });

    const res504 = classifyHttpResponse(504, new Headers(), [200, 302]);
    expect(res504).toEqual({ ok: false, result: 'fail', errorType: 'http_5xx' });
  });

  it('classifies fetch errors accurately including nested error.cause codes', () => {
    expect(classifyFetchError(new Error('anything'), true)).toBe('timeout');
    expect(classifyFetchError(new Error('getaddrinfo ENOTFOUND example.in'), false)).toBe('dns');
    expect(
      classifyFetchError(
        Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } }),
        false
      )
    ).toBe('dns');
    expect(
      classifyFetchError(
        Object.assign(new TypeError('fetch failed'), {
          cause: { code: 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' },
        }),
        false
      )
    ).toBe('ssl');
    expect(classifyFetchError(new Error('TLS handshake certificate error'), false)).toBe('ssl');
    expect(classifyFetchError(new Error('socket hang up'), false)).toBe('network');
  });

  it('executes probe with browser-like headers and records latency & status', async () => {
    const mockFetch: typeof fetch = async (_input, init) => {
      const headers = new Headers(init?.headers);
      expect(headers.get('User-Agent')).toContain('Mozilla/5.0');
      return new Response('ok', { status: 200 });
    };

    const outcome = await executeProbe(
      {
        bankId: 'sbi',
        service: 'netbanking',
        url: 'https://retail.onlinesbi.sbi/retail/login.htm',
        method: 'GET',
        timeoutMs: 2000,
        expectedStatus: [200, 302],
      },
      mockFetch
    );

    expect(outcome.ok).toBe(true);
    expect(outcome.result).toBe('ok');
    expect(outcome.statusCode).toBe(200);
    expect(outcome.latencyMs).toBeGreaterThanOrEqual(1);
  });
});
