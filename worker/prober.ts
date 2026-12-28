import type { ProbeErrorType, ProbeResultType } from '../src/types/status';

export interface ProbeTarget {
  bankId: string;
  service: string;
  url: string;
  method: 'GET' | 'HEAD';
  timeoutMs: number;
  expectedStatus: number[];
}

export interface ProbeOutcome {
  bankId: string;
  service: string;
  statusCode: number | null;
  latencyMs: number | null;
  ok: boolean;
  result: ProbeResultType;
  errorType: ProbeErrorType;
  checkedAt: string;
}

const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36';

/**
 * Classify an HTTP response status + headers while protecting against WAF/bot false positives.
 * Datacenter IPs (like Cloudflare Workers) commonly receive HTTP 403/429 challenges from
 * Akamai, Imperva, or Cloudflare WAFs on Indian banking portals.
 */
export function classifyHttpResponse(
  status: number,
  headers: Headers,
  expectedStatus: number[]
): { ok: boolean; result: ProbeResultType; errorType: ProbeErrorType } {
  const cfMitigated = headers.get('cf-mitigated')?.toLowerCase() ?? '';
  const server = headers.get('server')?.toLowerCase() ?? '';
  const hasWafHeader =
    cfMitigated.includes('challenge') ||
    headers.has('x-akamai-transformed') ||
    headers.has('x-iinfo') ||
    headers.has('x-cdn') ||
    server.includes('akamaighost') ||
    server.includes('imperva') ||
    server.includes('incapsula');

  if (status === 403) {
    return {
      ok: false,
      result: 'waf_blocked',
      errorType: 'waf_403',
    };
  }

  if (status === 429) {
    return {
      ok: false,
      result: 'waf_blocked',
      errorType: 'waf_429',
    };
  }

  if (status === 503 && cfMitigated.includes('challenge')) {
    return {
      ok: false,
      result: 'waf_blocked',
      errorType: 'waf_403',
    };
  }

  if (expectedStatus.includes(status)) {
    return {
      ok: true,
      result: 'ok',
      errorType: 'none',
    };
  }

  if (status >= 500) {
    return {
      ok: false,
      result: 'fail',
      errorType: 'http_5xx',
    };
  }

  if (status >= 400 && status < 500) {
    // Some bank WAFs return 406/418/451 to datacenter probes
    if (hasWafHeader || status === 406 || status === 451) {
      return {
        ok: false,
        result: 'waf_blocked',
        errorType: 'waf_403',
      };
    }
    return {
      ok: false,
      result: 'fail',
      errorType: 'http_4xx',
    };
  }

  return {
    ok: false,
    result: 'fail',
    errorType: 'unexpected_status',
  };
}

/**
 * Classify fetch exceptions (including nested error.cause codes) into structured error types.
 */
export function classifyFetchError(error: unknown, timedOut: boolean): ProbeErrorType {
  if (timedOut) {
    return 'timeout';
  }
  const cause =
    error && typeof error === 'object' && 'cause' in error
      ? (error as { cause?: unknown }).cause
      : undefined;
  const causeCode =
    cause && typeof cause === 'object' && 'code' in cause
      ? String((cause as { code?: unknown }).code ?? '')
      : '';
  const causeMsg = cause instanceof Error ? `${cause.name} ${cause.message}` : String(cause ?? '');
  const baseMsg =
    error instanceof Error ? `${error.name} ${error.message}` : String(error);
  const message = `${baseMsg} ${causeCode} ${causeMsg}`.toLowerCase();

  if (message.includes('abort') || message.includes('timeout')) {
    return 'timeout';
  }
  if (
    message.includes('dns') ||
    message.includes('enotfound') ||
    message.includes('eai_again') ||
    message.includes('getaddrinfo') ||
    message.includes('name not resolved')
  ) {
    return 'dns';
  }
  if (
    message.includes('ssl') ||
    message.includes('tls') ||
    message.includes('cert') ||
    message.includes('leaf_signature') ||
    message.includes('handshake')
  ) {
    return 'ssl';
  }
  return 'network';
}

/**
 * Send a gentle, timeout-bounded HTTP probe to a bank's public endpoint.
 * Does not follow infinite redirects and cancels the response body immediately
 * to minimize bandwidth and impact on the target server.
 */
export async function executeProbe(
  target: ProbeTarget,
  fetchImpl: typeof fetch = fetch
): Promise<ProbeOutcome> {
  const checkedAt = new Date().toISOString();
  const controller = new AbortController();
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, target.timeoutMs);

  const startedAt = Date.now();

  try {
    const response = await fetchImpl(target.url, {
      method: target.method,
      redirect: 'manual',
      signal: controller.signal,
      headers: {
        'User-Agent': BROWSER_USER_AGENT,
        Accept:
          'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
        'Accept-Language': 'en-IN,en-GB;q=0.9,en-US;q=0.8,en;q=0.7',
        'Cache-Control': 'no-cache',
      },
    });

    const latencyMs = Math.max(1, Date.now() - startedAt);

    // Discard body cleanly to keep probes lightweight and avoid open stream leaks in Workers.
    try {
      await response.body?.cancel();
    } catch {
      // Ignore body cancel errors
    }

    const classification = classifyHttpResponse(
      response.status,
      response.headers,
      target.expectedStatus
    );

    return {
      bankId: target.bankId,
      service: target.service,
      statusCode: response.status,
      latencyMs,
      ok: classification.ok,
      result: classification.result,
      errorType: classification.errorType,
      checkedAt,
    };
  } catch (error) {
    const latencyMs = Math.max(1, Date.now() - startedAt);
    const errorType = classifyFetchError(error, timedOut);

    return {
      bankId: target.bankId,
      service: target.service,
      statusCode: null,
      latencyMs,
      ok: false,
      result: 'fail',
      errorType,
      checkedAt,
    };
  } finally {
    clearTimeout(timer);
  }
}
