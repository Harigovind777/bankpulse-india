import { BANK_BY_ID, VALID_ISSUE_TYPES, VALID_SERVICE_RAIL_IDS } from '../src/config/banks';
import { BRAND_CONFIG } from '../src/config/brand';
import type { IssueType, ReportIssuePayload, ServiceRailId } from '../src/types/status';
import {
  buildBankDetail,
  buildStatusOverview,
  hashClientIp,
  listIncidents,
  runScheduledProbes,
  submitUserReport,
} from './db';
import type { Env } from './types';

function corsHeaders(env: Env): HeadersInit {
  return {
    'Access-Control-Allow-Origin': env.CORS_ORIGIN || '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'X-Content-Type-Options': 'nosniff',
  };
}

function jsonResponse(
  data: unknown,
  env: Env,
  status = 200,
  extraHeaders: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...corsHeaders(env),
      ...extraHeaders,
    },
  });
}

function getClientIp(request: Request): string {
  const cfIp = request.headers.get('CF-Connecting-IP');
  if (cfIp) return cfIp.trim();
  const forwarded = request.headers.get('X-Forwarded-For');
  if (forwarded) return forwarded.split(',')[0].trim();
  return '127.0.0.1';
}

export async function handleApiRequest(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders(env) });
  }

  try {
    // GET /api/health
    if (request.method === 'GET' && path === '/api/health') {
      const dbCheck = await env.DB.prepare(
        `SELECT COUNT(*) AS checks_count, MAX(checked_at) AS last_check_at FROM checks`
      ).first<{ checks_count: number; last_check_at: string | null }>();

      return jsonResponse(
        {
          ok: true,
          service: BRAND_CONFIG.name,
          environment: env.ENVIRONMENT ?? 'production',
          timestamp: new Date().toISOString(),
          database: {
            connected: true,
            rawChecksStored: dbCheck?.checks_count ?? 0,
            lastCheckAt: dbCheck?.last_check_at ?? null,
          },
        },
        env,
        200,
        { 'Cache-Control': 'no-store' }
      );
    }

    // GET /api/status
    if (request.method === 'GET' && path === '/api/status') {
      const overview = await buildStatusOverview(env.DB);
      return jsonResponse(overview, env, 200, {
        'Cache-Control': 'public, max-age=30',
      });
    }

    // GET /api/banks/:bankId
    const bankMatch = path.match(/^\/api\/banks\/([a-z0-9_-]+)$/i);
    if (request.method === 'GET' && bankMatch) {
      const bankId = bankMatch[1].toLowerCase();
      if (!BANK_BY_ID[bankId]) {
        return jsonResponse(
          { error: 'Unknown bankId', bankId },
          env,
          404
        );
      }

      const detail = await buildBankDetail(env.DB, bankId);
      if (!detail) {
        return jsonResponse({ error: 'Bank details not found' }, env, 404);
      }

      return jsonResponse(detail, env, 200, {
        'Cache-Control': 'public, max-age=30',
      });
    }

    // GET /api/incidents
    if (request.method === 'GET' && path === '/api/incidents') {
      const bankId = url.searchParams.get('bankId')?.toLowerCase() ?? null;
      const status = url.searchParams.get('status')?.toLowerCase() ?? null;
      const incidents = await listIncidents(env.DB, { bankId, status });
      return jsonResponse(incidents, env, 200, {
        'Cache-Control': 'public, max-age=30',
      });
    }

    // POST /api/report
    if (request.method === 'POST' && path === '/api/report') {
      let body: Partial<ReportIssuePayload>;
      try {
        body = (await request.json()) as Partial<ReportIssuePayload>;
      } catch {
        return jsonResponse(
          { ok: false, message: 'Invalid JSON request body.' },
          env,
          400
        );
      }

      const bankId = typeof body.bankId === 'string' ? body.bankId.trim().toLowerCase() : '';
      const service = typeof body.service === 'string' ? (body.service.trim() as ServiceRailId) : ('' as ServiceRailId);
      const issueType = typeof body.issueType === 'string' ? (body.issueType.trim() as IssueType) : ('' as IssueType);
      const note = typeof body.note === 'string' ? body.note : undefined;

      if (!BANK_BY_ID[bankId]) {
        return jsonResponse(
          { ok: false, message: 'Please select a valid monitored bank.' },
          env,
          400
        );
      }
      if (!VALID_SERVICE_RAIL_IDS.has(service)) {
        return jsonResponse(
          { ok: false, message: 'Please select a valid banking service rail.' },
          env,
          400
        );
      }
      if (!VALID_ISSUE_TYPES.has(issueType)) {
        return jsonResponse(
          { ok: false, message: 'Please select a valid issue type.' },
          env,
          400
        );
      }

      const clientIp = getClientIp(request);
      const salt = env.IP_HASH_SALT || 'bankpulse-default-salt';
      const ipHash = await hashClientIp(clientIp, salt);

      const result = await submitUserReport(env.DB, {
        bankId,
        service,
        issueType,
        note,
        ipHash,
      });

      const extraHeaders: Record<string, string> = {};
      if (result.retryAfterSeconds) {
        extraHeaders['Retry-After'] = String(result.retryAfterSeconds);
      }

      return jsonResponse(
        {
          ok: result.ok,
          reportId: result.reportId,
          message: result.message,
          retryAfterSeconds: result.retryAfterSeconds,
        },
        env,
        result.status,
        extraHeaders
      );
    }

    // POST /api/dev/probe — local development convenience trigger
    if (
      request.method === 'POST' &&
      path === '/api/dev/probe' &&
      env.ENVIRONMENT === 'development'
    ) {
      const summary = await runScheduledProbes(env);
      return jsonResponse(
        {
          ok: true,
          probedCount: summary.probedCount,
          cleanedRows: summary.cleanedRows,
          outcomes: summary.outcomes,
        },
        env,
        200
      );
    }

    return jsonResponse(
      { error: 'Not Found', path },
      env,
      404
    );
  } catch (error) {
    console.error('[BankPulse API Error]', error);
    return jsonResponse(
      {
        error: 'Internal Server Error',
        message:
          env.ENVIRONMENT === 'development' && error instanceof Error
            ? error.message
            : 'An unexpected error occurred while processing the request.',
      },
      env,
      500
    );
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    return handleApiRequest(request, env);
  },

  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(
      runScheduledProbes(env).then((res) => {
        console.log(
          `[BankPulse Cron] Completed ${res.probedCount} probes; pruned ${res.cleanedRows} expired raw checks.`
        );
      })
    );
  },
};
