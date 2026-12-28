-- BankPulse India — Cloudflare D1 (SQLite) Schema
-- Apply locally:  npm run db:init:local
-- Apply remotely: npm run db:init:remote

PRAGMA foreign_keys = ON;

-- 1. Raw probe results (retained for 7 days, rolled up daily into daily_uptime)
CREATE TABLE IF NOT EXISTS checks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  bank_id TEXT NOT NULL,
  service TEXT NOT NULL,
  status_code INTEGER,
  latency_ms INTEGER,
  result TEXT NOT NULL CHECK (result IN ('ok', 'fail', 'waf_blocked')),
  error_type TEXT NOT NULL DEFAULT 'none',
  checked_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_checks_bank_id ON checks (bank_id);
CREATE INDEX IF NOT EXISTS idx_checks_checked_at ON checks (checked_at);
CREATE INDEX IF NOT EXISTS idx_checks_bank_service_time ON checks (bank_id, service, checked_at DESC);

-- 2. Aggregated 90-day daily uptime history
CREATE TABLE IF NOT EXISTS daily_uptime (
  bank_id TEXT NOT NULL,
  date TEXT NOT NULL, -- YYYY-MM-DD (UTC)
  total_checks INTEGER NOT NULL DEFAULT 0,
  successful_checks INTEGER NOT NULL DEFAULT 0,
  avg_latency_ms INTEGER,
  status TEXT NOT NULL CHECK (status IN ('operational', 'degraded', 'outage', 'unknown')),
  PRIMARY KEY (bank_id, date)
);

CREATE INDEX IF NOT EXISTS idx_daily_uptime_bank_id ON daily_uptime (bank_id);
CREATE INDEX IF NOT EXISTS idx_daily_uptime_date ON daily_uptime (date);

-- 3. Anonymized crowdsourced issue reports (never store raw IP addresses)
CREATE TABLE IF NOT EXISTS user_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  bank_id TEXT NOT NULL,
  service TEXT NOT NULL,
  issue_type TEXT NOT NULL,
  note TEXT,
  ip_hash TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_user_reports_bank_id ON user_reports (bank_id);
CREATE INDEX IF NOT EXISTS idx_user_reports_ip_hash ON user_reports (ip_hash);
CREATE INDEX IF NOT EXISTS idx_user_reports_rate_limit ON user_reports (ip_hash, bank_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_user_reports_bank_time ON user_reports (bank_id, service, created_at DESC);

-- 4. Detected or manual incidents & scheduled maintenance
CREATE TABLE IF NOT EXISTS incidents (
  id TEXT PRIMARY KEY,
  bank_id TEXT NOT NULL,
  service TEXT NOT NULL,
  title TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('minor', 'major', 'critical', 'maintenance')),
  status TEXT NOT NULL CHECK (status IN ('investigating', 'identified', 'monitoring', 'resolved', 'scheduled')),
  started_at TEXT NOT NULL,
  resolved_at TEXT,
  updates_json TEXT NOT NULL DEFAULT '[]'
);

CREATE INDEX IF NOT EXISTS idx_incidents_bank_id ON incidents (bank_id);
CREATE INDEX IF NOT EXISTS idx_incidents_status ON incidents (status);
CREATE INDEX IF NOT EXISTS idx_incidents_started_at ON incidents (started_at DESC);
