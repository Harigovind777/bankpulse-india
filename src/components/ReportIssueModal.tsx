import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Flag, Lock, X } from 'lucide-react';
import {
  ISSUE_TYPE_OPTIONS,
  MONITORED_BANKS,
  SERVICE_RAIL_META,
} from '../config/banks';
import { BRAND_CONFIG } from '../config/brand';
import type { IssueType, ServiceRailId } from '../types/status';
import { ApiError, submitIssueReport } from '../lib/api';

interface ReportIssueModalProps {
  open: boolean;
  initialBankId?: string;
  initialService?: ServiceRailId;
  onClose: () => void;
  onSubmitted: () => void;
}

const SERVICE_OPTIONS: ServiceRailId[] = [
  'upi',
  'netbanking',
  'mobile_app',
  'imps_neft_rtgs',
  'otp_sms',
];

export function ReportIssueModal({
  open,
  initialBankId,
  initialService,
  onClose,
  onSubmitted,
}: ReportIssueModalProps) {
  const [bankId, setBankId] = useState(initialBankId || MONITORED_BANKS[0].bankId);
  const [service, setService] = useState<ServiceRailId>(initialService || 'upi');
  const [issueType, setIssueType] = useState<IssueType>('transaction_failed');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setBankId(initialBankId || MONITORED_BANKS[0].bankId);
      setService(initialService || 'upi');
      setIssueType(initialService === 'otp_sms' ? 'otp_delayed' : initialService === 'netbanking' ? 'login_error' : 'transaction_failed');
      setNote('');
      setError(null);
      setSuccessMsg(null);
    }
  }, [open, initialBankId, initialService]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const res = await submitIssueReport({
        bankId,
        service,
        issueType,
        note: note.trim() || undefined,
      });
      setSuccessMsg(res.message);
      onSubmitted();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Could not submit your report right now. Please try again shortly.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl sm:p-6 dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900 text-white dark:bg-emerald-600">
              <Flag className="h-4 w-4" />
            </div>
            <div>
              <h3
                id="report-modal-title"
                className="text-base font-semibold text-slate-900 dark:text-white"
              >
                Report a Banking Issue
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Help surface real-time outages across India
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {successMsg ? (
          <div className="mt-5 space-y-4">
            <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <p className="leading-relaxed">{successMsg}</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-full rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
            >
              Back to Dashboard
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="report-bank"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Bank
              </label>
              <select
                id="report-bank"
                value={bankId}
                onChange={(e) => setBankId(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:focus:border-emerald-500"
              >
                {MONITORED_BANKS.map((bank) => (
                  <option key={bank.bankId} value={bank.bankId}>
                    {bank.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="report-service"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Affected Service Rail
              </label>
              <select
                id="report-service"
                value={service}
                onChange={(e) => setService(e.target.value as ServiceRailId)}
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:focus:border-emerald-500"
              >
                {SERVICE_OPTIONS.map((railId) => (
                  <option key={railId} value={railId}>
                    {SERVICE_RAIL_META[railId].label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="report-issue-type"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                What are you seeing?
              </label>
              <select
                id="report-issue-type"
                value={issueType}
                onChange={(e) => setIssueType(e.target.value as IssueType)}
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:focus:border-emerald-500"
              >
                {ISSUE_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label
                  htmlFor="report-note"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Optional short note
                </label>
                <span className="text-[11px] text-slate-400">{note.length}/240</span>
              </div>
              <textarea
                id="report-note"
                rows={2}
                maxLength={240}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g., UPI PIN check timing out on GPay / PhonePe (never share account or phone numbers)"
                className="mt-1.5 w-full resize-none rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:focus:border-emerald-500"
              />
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex items-start gap-2 rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-500 dark:bg-slate-950/60 dark:text-slate-400">
              <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
              <span>
                Privacy-first: never include personal or account info. Your IP is one-way hashed
                solely to enforce a 1 report per bank per {BRAND_CONFIG.reportRateLimitMinutes} min limit.
              </span>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60 dark:bg-emerald-600 dark:hover:bg-emerald-500"
              >
                {submitting ? 'Submitting...' : 'Submit Report'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
