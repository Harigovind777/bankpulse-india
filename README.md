# BankPulse India — Independent Indian Bank & UPI Status Monitor

An independent, real-time status dashboard monitoring major Indian banks and payment rails (**NetBanking**, **Mobile App / Gateway**, **UPI**, **IMPS / NEFT / RTGS**, and **OTP / SMS Alerts**), built on a free-tier-friendly Cloudflare stack.

> **Disclaimer:** BankPulse India is an independent, unofficial monitoring tool and is **not affiliated with, endorsed by, or connected to any listed bank, NPCI, or the Reserve Bank of India (RBI)**.

---

## Features

- **Overall Ecosystem Status Banner** — Live aggregate state (*All Systems Operational*, *Partial Degradation*, or *Major Outage*) with average latency, active incidents, and 30-minute community report counts.
- **10 Monitored Indian Banks (Configurable)** — SBI, HDFC Bank, ICICI Bank, Axis Bank, Kotak Mahindra Bank, PNB, Bank of Baroda, Canara Bank, Union Bank of India, and IDFC FIRST Bank, all configured cleanly in [`src/config/banks.ts`](./src/config/banks.ts).
- **Easy Rebranding** — Rename the app, tagline, disclaimer, and polling intervals from a single file: [`src/config/brand.ts`](./src/config/brand.ts).
- **WAF-Aware Automated Probing (`*/5 * * * *`)** — Lightweight `GET`/`HEAD` probes with 8s timeout and browser-like User-Agent. HTTP `403` / `429` or WAF challenge responses are recorded separately as `waf_blocked` and **never** falsely mark a bank as down.
- **Weighted Status Engine** — Combines consecutive hard failures (`5xx`/timeout/DNS/SSL), 7-day rolling latency baseline spikes (>3× baseline), and rate-limited crowdsourced user reports.
- **90-Day Interactive Uptime History & 24-Hour Latency Charts** — Color-coded daily segments with hover tooltips (date, uptime %, avg latency, checks, incident notes) and expandable per-bank 24h latency charts with min/avg/p95/max stats.
- **Privacy-First Crowdsourced Reporting** — Per-bank and per-rail *Report an Issue* modal, rate-limited to 1 report per bank per 10 minutes per salted SHA-256 IP hash (raw IPs are never stored).
- **Free-Tier D1 Data Retention** — Cron automatically rolls up raw probes into `daily_uptime` and prunes raw `checks` older than 7 days.
- **Light & Dark Mode** — Crisp light mode default with persisted dark mode toggle.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, TypeScript, Vite, Tailwind CSS v4, Lucide Icons |
| Backend API & Cron | Cloudflare Workers (TypeScript) |
| Database | Cloudflare D1 (SQLite) |
| Hosting | Cloudflare Pages (frontend) + Cloudflare Workers (API + Cron Triggers) |

---

## Quick Start (Local Development)

### 1. Install dependencies
```bash
npm install
```

### 2. Initialize & seed local Cloudflare D1
```bash
npm run db:setup:local
```
This applies [`schema.sql`](./schema.sql) and generates fresh 90-day uptime bars, 24h latency curves, and sample incidents in your local Wrangler D1 database.

> To start with an empty database instead, run `npm run db:init:local`.

### 3. Start both the Worker API and Vite frontend
```bash
npm run dev
```
- Frontend: `http://localhost:5173` (proxies `/api/*` to the local Worker)
- Worker API: `http://127.0.0.1:8787`

### 4. Trigger a live probe cycle locally (optional)
```bash
curl -X POST http://127.0.0.1:8787/api/dev/probe
```
Or trigger Wrangler's scheduled handler directly:
```bash
curl "http://127.0.0.1:8787/__scheduled?cron=*/5+*+*+*+*"
```

---

## API Reference

| Endpoint | Method | Description |
| --- | --- | --- |
| `/api/status` | `GET` | Global status, per-bank status, service rail breakdown, latest latency, and 90-day daily uptime summaries |
| `/api/banks/:bankId` | `GET` | Detailed 24h latency history, min/avg/p95/max stats, 90-day bars, recent user reports, and bank incidents |
| `/api/incidents` | `GET` | Active incidents, scheduled maintenance, and resolved past incidents (`?bankId=` and `?status=` supported) |
| `/api/report` | `POST` | Submit an anonymized crowdsourced issue report (`bankId`, `service`, `issueType`, optional `note`) |
| `/api/health` | `GET` | Worker health and D1 connectivity check |

---

## Deploying to Cloudflare (Free Tier)

1. **Authenticate with Cloudflare:**
   ```bash
   npx wrangler login
   ```
2. **Create the production D1 database:**
   ```bash
   npx wrangler d1 create bankpulse-db
   ```
   Copy the returned `database_id` into [`wrangler.toml`](./wrangler.toml).
3. **Apply the schema to remote D1:**
   ```bash
   npm run db:init:remote
   ```
4. **Set a strong production IP hash salt:**
   ```bash
   npx wrangler secret put IP_HASH_SALT
   ```
5. **Deploy the Worker API & 5-minute Cron Trigger:**
   ```bash
   npm run deploy:worker
   ```
6. **Build & deploy the frontend to Cloudflare Pages:**
   If deploying Pages on a separate hostname from the Worker, set `VITE_API_BASE_URL=https://bankpulse-india-api.<your-subdomain>.workers.dev` (or route `/api/*` to your Worker on the same custom domain).
   ```bash
   npm run deploy:pages
   ```

---

## Scripts & Verification

```bash
npm run typecheck   # TypeScript check for both frontend and Worker
npm test            # Run Vitest unit tests (WAF handling, weighted status engine, rate limiting)
npm run build       # Production Vite bundle
npm run build:worker # Verify Worker bundle compiles cleanly with Wrangler
```
