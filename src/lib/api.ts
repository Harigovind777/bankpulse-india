import type {
  BankDetailResponse,
  IncidentsResponse,
  ReportIssuePayload,
  ReportIssueResponse,
  StatusOverviewResponse,
} from '../types/status';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');

function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}

export class ApiError extends Error {
  status: number;
  retryAfterSeconds?: number;

  constructor(message: string, status: number, retryAfterSeconds?: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

async function parseJsonOrThrow<T>(response: Response): Promise<T> {
  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    if (!response.ok) {
      throw new ApiError(`Request failed (${response.status})`, response.status);
    }
  }

  if (!response.ok) {
    const msg =
      payload && typeof payload === 'object' && 'message' in payload && typeof (payload as { message: unknown }).message === 'string'
        ? (payload as { message: string }).message
        : payload && typeof payload === 'object' && 'error' in payload && typeof (payload as { error: unknown }).error === 'string'
          ? (payload as { error: string }).error
          : `Request failed with status ${response.status}`;

    const retryAfter =
      payload && typeof payload === 'object' && 'retryAfterSeconds' in payload
        ? Number((payload as { retryAfterSeconds: unknown }).retryAfterSeconds)
        : undefined;

    throw new ApiError(msg, response.status, Number.isFinite(retryAfter) ? retryAfter : undefined);
  }

  return payload as T;
}

export async function fetchStatusOverview(signal?: AbortSignal): Promise<StatusOverviewResponse> {
  const res = await fetch(apiUrl('/api/status'), {
    signal,
    headers: { Accept: 'application/json' },
  });
  return parseJsonOrThrow<StatusOverviewResponse>(res);
}

export async function fetchBankDetail(
  bankId: string,
  signal?: AbortSignal
): Promise<BankDetailResponse> {
  const res = await fetch(apiUrl(`/api/banks/${encodeURIComponent(bankId)}`), {
    signal,
    headers: { Accept: 'application/json' },
  });
  return parseJsonOrThrow<BankDetailResponse>(res);
}

export async function fetchIncidents(signal?: AbortSignal): Promise<IncidentsResponse> {
  const res = await fetch(apiUrl('/api/incidents'), {
    signal,
    headers: { Accept: 'application/json' },
  });
  return parseJsonOrThrow<IncidentsResponse>(res);
}

export async function submitIssueReport(
  payload: ReportIssuePayload
): Promise<ReportIssueResponse> {
  const res = await fetch(apiUrl('/api/report'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<ReportIssueResponse>(res);
}
