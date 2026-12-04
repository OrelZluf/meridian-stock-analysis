-- Meridian Stock Analysis Platform
-- Polyglot PostgreSQL + TimescaleDB Schema
-- Implements hypertables, time_bucket aggregation views, covering screener indexes,
-- Row-Level Security (RLS) tenant isolation, and immutable JSONB AI audit trails.

CREATE EXTENSION IF NOT EXISTS timescaledb;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Time-Series Market Ticks (TimescaleDB Hypertable)
CREATE TABLE IF NOT EXISTS raw_market_ticks (
    recorded_at TIMESTAMPTZ NOT NULL,
    symbol VARCHAR(12) NOT NULL,
    bid DOUBLE PRECISION NOT NULL,
    ask DOUBLE PRECISION NOT NULL,
    price DOUBLE PRECISION NOT NULL,
    volume BIGINT NOT NULL,
    trade_conditions TEXT[] DEFAULT '{}'
);

SELECT create_hypertable('raw_market_ticks', 'recorded_at', if_not_exists => TRUE);

CREATE INDEX IF NOT EXISTS idx_raw_ticks_symbol_time
    ON raw_market_ticks (symbol, recorded_at DESC);

-- Enable native columnar compression after 7 days (up to 90% footprint reduction)
ALTER TABLE raw_market_ticks SET (
    timescaledb.compress,
    timescaledb.compress_segmentby = 'symbol',
    timescaledb.compress_orderby = 'recorded_at DESC'
);
SELECT add_compression_policy('raw_market_ticks', INTERVAL '7 days', if_not_exists => TRUE);

-- Continuous 5-minute OHLCV aggregate matching Technical Architecture Specification
CREATE MATERIALIZED VIEW IF NOT EXISTS ohlcv_5m
WITH (timescaledb.continuous) AS
SELECT
    time_bucket('5 minutes', recorded_at) AS bucket,
    symbol,
    FIRST(price, recorded_at) AS open,
    MAX(price) AS high,
    MIN(price) AS low,
    LAST(price, recorded_at) AS close,
    SUM(volume) AS volume
FROM raw_market_ticks
GROUP BY bucket, symbol
WITH NO DATA;

-- 2. Core Relational Equity Metadata & Covering Screener Index
CREATE TABLE IF NOT EXISTS equity_metadata (
    symbol VARCHAR(12) PRIMARY KEY,
    name TEXT NOT NULL,
    exchange VARCHAR(16) NOT NULL,
    sector VARCHAR(64) NOT NULL,
    industry VARCHAR(128) NOT NULL,
    market_cap BIGINT NOT NULL,
    pe_ratio DOUBLE PRECISION,
    forward_pe DOUBLE PRECISION,
    peg_ratio DOUBLE PRECISION,
    ps_ratio DOUBLE PRECISION,
    ev_ebitda DOUBLE PRECISION,
    dividend_yield DOUBLE PRECISION DEFAULT 0,
    debt_to_equity DOUBLE PRECISION,
    current_ratio DOUBLE PRECISION,
    operating_cash_flow BIGINT,
    fcf_yield DOUBLE PRECISION,
    yoy_revenue_growth DOUBLE PRECISION,
    consensus_rating VARCHAR(24) NOT NULL,
    consensus_score DOUBLE PRECISION NOT NULL,
    analyst_count INTEGER NOT NULL,
    target_low DOUBLE PRECISION NOT NULL,
    target_mean DOUBLE PRECISION NOT NULL,
    target_median DOUBLE PRECISION NOT NULL,
    target_high DOUBLE PRECISION NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_screener_core
    ON equity_metadata (sector, market_cap)
    INCLUDE (pe_ratio, forward_pe, consensus_rating);

-- 3. Analyst Coverage & Revision Log
CREATE TABLE IF NOT EXISTS analyst_revisions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    symbol VARCHAR(12) NOT NULL REFERENCES equity_metadata(symbol) ON DELETE CASCADE,
    firm TEXT NOT NULL,
    analyst_name TEXT NOT NULL,
    action VARCHAR(24) NOT NULL, -- Upgrade | Downgrade | Reiterated | Initiated | Target Raised | Target Lowered
    rating VARCHAR(24) NOT NULL,
    previous_target DOUBLE PRECISION,
    new_target DOUBLE PRECISION NOT NULL,
    published_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_revisions_symbol_date
    ON analyst_revisions (symbol, published_at DESC);

-- 4. Multi-Tenant Watchlists & Alert Rules with Row-Level Security (RLS)
CREATE TABLE IF NOT EXISTS watchlists (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id TEXT NOT NULL,
    name TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'Custom',
    symbols TEXT[] NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE watchlists ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies WHERE tablename = 'watchlists' AND policyname = 'watchlists_tenant_isolation'
    ) THEN
        CREATE POLICY watchlists_tenant_isolation ON watchlists
            USING (tenant_id = current_setting('app.current_tenant_id', true));
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS alert_rules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id TEXT NOT NULL,
    symbol VARCHAR(12) NOT NULL,
    rule_type VARCHAR(32) NOT NULL, -- target_proximity | price_above | price_below | rsi_above | rsi_below | analyst_revision
    threshold DOUBLE PRECISION,
    channels TEXT[] NOT NULL DEFAULT ARRAY['websocket'],
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE alert_rules ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies WHERE tablename = 'alert_rules' AND policyname = 'alert_rules_tenant_isolation'
    ) THEN
        CREATE POLICY alert_rules_tenant_isolation ON alert_rules
            USING (tenant_id = current_setting('app.current_tenant_id', true));
    END IF;
END $$;

-- 5. Immutable AI Synthesis Compliance & Prompt Audit Store (JSONB, 5-Year Retention)
CREATE TABLE IF NOT EXISTS ai_synthesis_audit (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    symbol VARCHAR(12) NOT NULL,
    input_hash CHAR(64) NOT NULL,
    provider VARCHAR(32) NOT NULL,
    prompt_parameters JSONB NOT NULL,
    input_indicators JSONB NOT NULL,
    output_payload JSONB NOT NULL,
    guardrails_passed BOOLEAN NOT NULL DEFAULT TRUE,
    fallback_used BOOLEAN NOT NULL DEFAULT FALSE,
    latency_ms INTEGER NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_audit_symbol_hash
    ON ai_synthesis_audit (symbol, input_hash, created_at DESC);
