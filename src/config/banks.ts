import type { IssueType, ServiceRailId } from '../types/status';

export interface ServiceRailConfig {
  id: ServiceRailId;
  label: string;
  description: string;
  probeEnabled: boolean;
  probeUrl?: string;
  probeMethod?: 'GET' | 'HEAD';
  timeoutMs?: number;
  expectedStatus?: number[];
}

export interface EodWindowIst {
  /** Start minute of day in IST (0-1439), e.g., 23:30 = 1410 */
  startMinuteIst: number;
  /** End minute of day in IST (0-1439), e.g., 00:30 = 30 (wraps past midnight) */
  endMinuteIst: number;
  label: string;
}

export interface BankConfig {
  bankId: string;
  name: string;
  shortCode: string;
  category: 'Public Sector' | 'Private Sector';
  /** Publicly accessible landing/login page URL only (never authenticated APIs) */
  probeUrl: string;
  probeMethod: 'GET' | 'HEAD';
  timeoutMs: number;
  expectedStatus: number[];
  /** Optional informational advisory for typical overnight CBS/UPI End-of-Day reconciliation windows (IST) */
  typicalEodWindowIst?: EodWindowIst;
  services: ServiceRailConfig[];
}

export const SERVICE_RAIL_META: Record<
  ServiceRailId,
  { label: string; shortLabel: string; description: string }
> = {
  netbanking: {
    label: 'NetBanking',
    shortLabel: 'NetBanking',
    description: 'Retail & corporate internet banking web portal reachability',
  },
  mobile_app: {
    label: 'Mobile App / Gateway',
    shortLabel: 'Mobile App',
    description: 'Mobile banking app sign-in, session refresh, and API gateway',
  },
  upi: {
    label: 'UPI',
    shortLabel: 'UPI',
    description: 'Unified Payments Interface collects, P2P, merchant QR & balance checks',
  },
  imps_neft_rtgs: {
    label: 'IMPS / NEFT / RTGS',
    shortLabel: 'IMPS / NEFT',
    description: 'Interbank account-to-account fund transfers and settlement rails',
  },
  otp_sms: {
    label: 'OTP / SMS Alerts',
    shortLabel: 'OTP / SMS',
    description: 'One-time passwords for 3DS cards, logins, and transaction alerts',
  },
};

export const ISSUE_TYPE_OPTIONS: Array<{ value: IssueType; label: string }> = [
  { value: 'transaction_failed', label: 'Transaction Failed' },
  { value: 'slow_or_timeout', label: 'Slow Response / Timeout' },
  { value: 'upi_server_busy', label: 'UPI Bank Server Busy / PIN Error' },
  { value: 'login_error', label: 'Login / Session Error' },
  { value: 'otp_delayed', label: 'OTP Delayed or Not Received' },
  { value: 'app_crash', label: 'Mobile App Crashing / Blank Screen' },
  { value: 'other', label: 'Other Issue' },
];

function createStandardRails(
  netbankingProbeUrl: string,
  timeoutMs: number,
  expectedStatus: number[],
  mobileGatewayUrl?: string
): ServiceRailConfig[] {
  return [
    {
      id: 'netbanking',
      label: SERVICE_RAIL_META.netbanking.label,
      description: SERVICE_RAIL_META.netbanking.description,
      probeEnabled: true,
      probeUrl: netbankingProbeUrl,
      probeMethod: 'GET',
      timeoutMs,
      expectedStatus,
    },
    {
      id: 'mobile_app',
      label: SERVICE_RAIL_META.mobile_app.label,
      description: SERVICE_RAIL_META.mobile_app.description,
      probeEnabled: Boolean(mobileGatewayUrl),
      probeUrl: mobileGatewayUrl,
      probeMethod: 'HEAD',
      timeoutMs,
      expectedStatus,
    },
    {
      id: 'upi',
      label: SERVICE_RAIL_META.upi.label,
      description: SERVICE_RAIL_META.upi.description,
      probeEnabled: false,
    },
    {
      id: 'imps_neft_rtgs',
      label: SERVICE_RAIL_META.imps_neft_rtgs.label,
      description: SERVICE_RAIL_META.imps_neft_rtgs.description,
      probeEnabled: false,
    },
    {
      id: 'otp_sms',
      label: SERVICE_RAIL_META.otp_sms.label,
      description: SERVICE_RAIL_META.otp_sms.description,
      probeEnabled: false,
    },
  ];
}

const STANDARD_EXPECTED_STATUS = [200, 301, 302, 303, 307, 308];

/**
 * Monitored Indian Banks configuration.
 * Uses RBI-mandated `.bank.in` public landing/NetBanking URLs (verified live).
 * Only publicly accessible pages are probed lightly every 5 minutes.
 */
export const MONITORED_BANKS: BankConfig[] = [
  {
    bankId: 'sbi',
    name: 'State Bank of India (SBI)',
    shortCode: 'SBI',
    category: 'Public Sector',
    probeUrl: 'https://yonoretail.sbi.bank.in/registration/welcome',
    probeMethod: 'GET',
    timeoutMs: 8000,
    expectedStatus: STANDARD_EXPECTED_STATUS,
    typicalEodWindowIst: {
      startMinuteIst: 23 * 60 + 30,
      endMinuteIst: 30,
      label: 'Typical overnight CBS/UPI reconciliation window (23:30–00:30 IST); brief UPI balance/transfer failures are common.',
    },
    services: createStandardRails(
      'https://yonoretail.sbi.bank.in/registration/welcome',
      8000,
      STANDARD_EXPECTED_STATUS
    ),
  },
  {
    bankId: 'hdfc',
    name: 'HDFC Bank',
    shortCode: 'HDFC',
    category: 'Private Sector',
    probeUrl: 'https://now.hdfc.bank.in/',
    probeMethod: 'GET',
    timeoutMs: 8000,
    expectedStatus: STANDARD_EXPECTED_STATUS,
    typicalEodWindowIst: {
      startMinuteIst: 0,
      endMinuteIst: 30,
      label: 'Typical overnight batch window (00:00–00:30 IST); occasional brief UPI or NetBanking delays may occur.',
    },
    services: createStandardRails(
      'https://now.hdfc.bank.in/',
      8000,
      STANDARD_EXPECTED_STATUS
    ),
  },
  {
    bankId: 'icici',
    name: 'ICICI Bank',
    shortCode: 'ICICI',
    category: 'Private Sector',
    probeUrl: 'https://www.icici.bank.in/',
    probeMethod: 'GET',
    timeoutMs: 8000,
    expectedStatus: STANDARD_EXPECTED_STATUS,
    services: createStandardRails(
      'https://www.icici.bank.in/',
      8000,
      STANDARD_EXPECTED_STATUS
    ),
  },
  {
    bankId: 'axis',
    name: 'Axis Bank',
    shortCode: 'AXIS',
    category: 'Private Sector',
    probeUrl: 'https://omni.axis.bank.in/axisretailbanking/',
    probeMethod: 'GET',
    timeoutMs: 8000,
    expectedStatus: STANDARD_EXPECTED_STATUS,
    services: createStandardRails(
      'https://omni.axis.bank.in/axisretailbanking/',
      8000,
      STANDARD_EXPECTED_STATUS
    ),
  },
  {
    bankId: 'kotak',
    name: 'Kotak Mahindra Bank',
    shortCode: 'KOTAK',
    category: 'Private Sector',
    probeUrl: 'https://netbanking.kotak.bank.in/knb2/',
    probeMethod: 'GET',
    timeoutMs: 8000,
    expectedStatus: STANDARD_EXPECTED_STATUS,
    services: createStandardRails(
      'https://netbanking.kotak.bank.in/knb2/',
      8000,
      STANDARD_EXPECTED_STATUS
    ),
  },
  {
    bankId: 'pnb',
    name: 'Punjab National Bank (PNB)',
    shortCode: 'PNB',
    category: 'Public Sector',
    probeUrl: 'https://pnb.bank.in/',
    probeMethod: 'GET',
    timeoutMs: 8000,
    expectedStatus: STANDARD_EXPECTED_STATUS,
    typicalEodWindowIst: {
      startMinuteIst: 23 * 60 + 45,
      endMinuteIst: 30,
      label: 'Typical overnight CBS reconciliation window (23:45–00:30 IST); brief UPI/IMPS interruptions may occur.',
    },
    services: createStandardRails(
      'https://pnb.bank.in/',
      8000,
      STANDARD_EXPECTED_STATUS
    ),
  },
  {
    bankId: 'bob',
    name: 'Bank of Baroda',
    shortCode: 'BOB',
    category: 'Public Sector',
    probeUrl: 'https://bankofbaroda.bank.in/',
    probeMethod: 'GET',
    timeoutMs: 8000,
    expectedStatus: STANDARD_EXPECTED_STATUS,
    typicalEodWindowIst: {
      startMinuteIst: 23 * 60 + 45,
      endMinuteIst: 30,
      label: 'Typical overnight CBS reconciliation window (23:45–00:30 IST); brief UPI/IMPS interruptions may occur.',
    },
    services: createStandardRails(
      'https://bankofbaroda.bank.in/',
      8000,
      STANDARD_EXPECTED_STATUS
    ),
  },
  {
    bankId: 'canara',
    name: 'Canara Bank',
    shortCode: 'CANARA',
    category: 'Public Sector',
    probeUrl: 'https://online.canarabank.bank.in/',
    probeMethod: 'GET',
    timeoutMs: 8000,
    expectedStatus: STANDARD_EXPECTED_STATUS,
    typicalEodWindowIst: {
      startMinuteIst: 23 * 60 + 45,
      endMinuteIst: 30,
      label: 'Typical overnight CBS reconciliation window (23:45–00:30 IST); brief UPI/IMPS interruptions may occur.',
    },
    services: createStandardRails(
      'https://online.canarabank.bank.in/',
      8000,
      STANDARD_EXPECTED_STATUS
    ),
  },
  {
    bankId: 'ubi',
    name: 'Union Bank of India',
    shortCode: 'UBI',
    category: 'Public Sector',
    probeUrl: 'https://www.unionbankonline.bank.in/',
    probeMethod: 'GET',
    timeoutMs: 8000,
    expectedStatus: STANDARD_EXPECTED_STATUS,
    typicalEodWindowIst: {
      startMinuteIst: 23 * 60 + 45,
      endMinuteIst: 30,
      label: 'Typical overnight CBS reconciliation window (23:45–00:30 IST); brief UPI/IMPS interruptions may occur.',
    },
    services: createStandardRails(
      'https://www.unionbankonline.bank.in/',
      8000,
      STANDARD_EXPECTED_STATUS
    ),
  },
  {
    bankId: 'idfc',
    name: 'IDFC FIRST Bank',
    shortCode: 'IDFC',
    category: 'Private Sector',
    probeUrl: 'https://my.idfcfirst.bank.in/login',
    probeMethod: 'GET',
    timeoutMs: 8000,
    expectedStatus: STANDARD_EXPECTED_STATUS,
    services: createStandardRails(
      'https://my.idfcfirst.bank.in/login',
      8000,
      STANDARD_EXPECTED_STATUS
    ),
  },
];

export const BANK_BY_ID: Record<string, BankConfig> = Object.fromEntries(
  MONITORED_BANKS.map((bank) => [bank.bankId, bank])
);

export const VALID_SERVICE_RAIL_IDS = new Set<ServiceRailId>([
  'netbanking',
  'mobile_app',
  'upi',
  'imps_neft_rtgs',
  'otp_sms',
]);

export const VALID_ISSUE_TYPES = new Set<IssueType>(
  ISSUE_TYPE_OPTIONS.map((opt) => opt.value)
);
