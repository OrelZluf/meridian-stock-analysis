# Meridian — Stock Price vs. Analyst Target & Real-Time Analysis Platform

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FOrelZluf%2Fmeridian-stock-analysis&root-directory=apps%2Fweb&project-name=meridian-stock-analysis)

Full-stack TypeScript monorepo implementing a real-time **Stock Price vs. Wall Street Analyst Target & Analysis Platform** with bilingual **ENG / HEB (RTL)** support.

## Deploy to Vercel (1 Click)

1. Click the **Deploy with Vercel** button above (or go to [Vercel New Project](https://vercel.com/new) and import `OrelZluf/meridian-stock-analysis`).
2. Ensure **Root Directory** is set to `apps/web` (pre-filled automatically via the button above).
3. Click **Deploy** — `apps/web` automatically compiles `@meridian/core`, runs `next build`, and serves all 14 API endpoints plus live Server-Sent Events (`/api/stream`) natively as Vercel Serverless Functions.

### Optional Vercel Environment Variables
Add any of these in **Vercel Project → Settings → Environment Variables**:
- `AI_SYNTHESIS_PROVIDER=openai` + `OPENAI_API_KEY=...` (or `gemini` + `GEMINI_API_KEY=...`) — upgrades deterministic summaries to live LLM synthesis with 3s failover and compliance guardrails.
- `INTERNAL_API_URL=https://your-api-host` — optional external Express/WebSocket gateway URL if you host `services/api` separately.

## Architecture Overview

```text
stock-analysis-app/
├── packages/core/       # Shared domain types, Spread (%), RSI(14), MACD(12,26,9), SMA/EMA,
│                        # Bollinger(20,2), 30d Classical/Fibonacci Pivots, RVOL,
│                        # Deterministic + LLM AI Synthesis (SHA-256 fingerprint & guardrails)
├── apps/web/            # Next.js App Router Institutional Dark Terminal (ENG/HEB + RTL)
│                        # Includes standalone Vercel Serverless /api/* route handlers & /api/stream
├── services/api/        # Optional dedicated Express + WebSocket + SQLite backend (:4000)
│                        # with pluggable Finnhub & Polygon.io market data adapters
├── db/init/             # TimescaleDB hypertables, time_bucket views, covering screener indexes,
│                        # PostgreSQL Row-Level Security (RLS), and JSONB AI audit trail schema
└── docker-compose.yml   # Production TimescaleDB (PostgreSQL 16) + Redis 7 stack
```

## Local Development

```bash
npm install
npm run build --workspace=@meridian/core
npm run dev:web          # Standalone Next.js + built-in serverless API on :3000
# Or run both Express/WS gateway (:4000) + Web (:3000):
npm run dev
```

## Tests & Build

```bash
npm test
npm run build
```
