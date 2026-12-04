import http from 'node:http';
import express from 'express';
import cors from 'cors';
import { WebSocketServer, WebSocket } from 'ws';
import {
  SEC_COMPLIANCE_DISCLAIMER,
  type AlertRule,
  type AlertRuleType,
  type DataMode,
  type ScreenerFilters,
  type Watchlist,
} from '@meridian/core';
import { loadConfig } from './config.js';
import { MeridianCache } from './storage/cache.js';
import { MeridianDatabase } from './storage/db.js';
import { MarketEngine } from './engines/marketEngine.js';

const config = loadConfig();
const db = new MeridianDatabase(config.sqlitePath);
const cache = new MeridianCache();
const engine = new MarketEngine(config, db, cache);

const app = express();
app.use(cors({ origin: config.corsOrigin === '*' ? true : config.corsOrigin }));
app.use(express.json());

// Request latency telemetry & SEC compliance header middleware
app.use((req, res, next) => {
  const start = performance.now();
  res.setHeader('X-Platform', 'Meridian-Edge-Gateway');
  res.setHeader('X-Compliance-Disclaimer', 'Non-Advisory Informational Research');
  const origJson = res.json.bind(res);
  res.json = (body: unknown) => {
    const elapsed = Number((performance.now() - start).toFixed(2));
    res.setHeader('X-Response-Time-Ms', String(elapsed));
    if (body && typeof body === 'object' && !Array.isArray(body)) {
      const obj = body as Record<string, unknown>;
      if (!('_disclaimer' in obj)) {
        obj._disclaimer = SEC_COMPLIANCE_DISCLAIMER;
      }
      return origJson(obj);
    }
    return origJson(body);
  };
  next();
});

// Health & System Telemetry
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: '@meridian/api',
    telemetry: engine.getTelemetry(getActiveClientCount()),
  });
});

app.get('/api/system/status', (_req, res) => {
  res.json({
    telemetry: engine.getTelemetry(getActiveClientCount()),
  });
});

app.post('/api/system/mode', (req, res) => {
  const mode = req.body?.mode as DataMode | undefined;
  if (mode !== 'live_ws' && mode !== 'rest_fallback' && mode !== 'delayed') {
    res.status(400).json({ error: 'Invalid mode. Expected live_ws, rest_fallback, or delayed.' });
    return;
  }
  const telemetry = engine.setDataMode(mode);
  res.json({
    telemetry: { ...telemetry, activeWsClients: getActiveClientCount() },
    data_mode: telemetry.dataMode,
    delay_seconds: telemetry.delaySeconds,
  });
});

// Equities & Detail Endpoints
app.get('/api/equities', (_req, res) => {
  const items = engine.listEquities();
  const telemetry = engine.getTelemetry(getActiveClientCount());
  res.json({
    equities: items,
    count: items.length,
    data_mode: telemetry.dataMode,
    delay_seconds: telemetry.delaySeconds,
  });
});

app.get('/api/equities/:symbol', (req, res) => {
  const detail = engine.getEquityDetail(req.params.symbol);
  if (!detail) {
    res.status(404).json({ error: `Equity symbol ${req.params.symbol} not found.` });
    return;
  }
  res.json({
    equity: detail,
    data_mode: detail.tick.dataMode,
    delay_seconds: detail.tick.delaySeconds,
  });
});

app.post('/api/equities/:symbol/synthesis/refresh', async (req, res) => {
  const synthesis = await engine.refreshSynthesis(req.params.symbol, true);
  if (!synthesis) {
    res.status(404).json({ error: `Equity symbol ${req.params.symbol} not found.` });
    return;
  }
  res.json({ synthesis });
});

// Multi-Factor Screener Endpoint
app.post('/api/screener', (req, res) => {
  const filters = (req.body ?? {}) as ScreenerFilters;
  const result = engine.runScreener(filters);
  const telemetry = engine.getTelemetry(getActiveClientCount());
  res.json({
    ...result,
    data_mode: telemetry.dataMode,
    delay_seconds: telemetry.delaySeconds,
  });
});

// Watchlists CRUD
app.get('/api/watchlists', (_req, res) => {
  res.json({ watchlists: db.listWatchlists() });
});

app.post('/api/watchlists', (req, res) => {
  const { name, category, symbols } = req.body as {
    name?: string;
    category?: Watchlist['category'];
    symbols?: string[];
  };
  if (!name || !name.trim()) {
    res.status(400).json({ error: 'Watchlist name is required.' });
    return;
  }
  const created = db.createWatchlist(
    name,
    category ?? 'Custom',
    Array.isArray(symbols) ? symbols : []
  );
  res.status(201).json({ watchlist: created });
});

app.patch('/api/watchlists/:id', (req, res) => {
  const updated = db.updateWatchlist(req.params.id, req.body ?? {});
  if (!updated) {
    res.status(404).json({ error: 'Watchlist not found.' });
    return;
  }
  res.json({ watchlist: updated });
});

app.delete('/api/watchlists/:id', (req, res) => {
  const ok = db.deleteWatchlist(req.params.id);
  if (!ok) {
    res.status(404).json({ error: 'Watchlist not found.' });
    return;
  }
  res.json({ deleted: true, id: req.params.id });
});

// Smart Alerts CRUD & Event Feed
app.get('/api/alerts', (_req, res) => {
  res.json({
    rules: db.listAlertRules(),
    events: db.listAlertEvents(50),
  });
});

app.post('/api/alerts', (req, res) => {
  const { symbol, ruleType, threshold, channels } = req.body as {
    symbol?: string;
    ruleType?: AlertRuleType;
    threshold?: number;
    channels?: AlertRule['channels'];
  };
  if (!symbol || !ruleType) {
    res.status(400).json({ error: 'symbol and ruleType are required.' });
    return;
  }
  const created = db.createAlertRule({
    symbol,
    ruleType,
    threshold: Number(threshold ?? 0),
    channels: Array.isArray(channels) ? channels : ['websocket'],
  });
  res.status(201).json({ rule: created });
});

app.patch('/api/alerts/:id', (req, res) => {
  const enabled = Boolean(req.body?.enabled);
  const updated = db.toggleAlertRule(req.params.id, enabled);
  if (!updated) {
    res.status(404).json({ error: 'Alert rule not found.' });
    return;
  }
  res.json({ rule: updated });
});

app.delete('/api/alerts/:id', (req, res) => {
  const ok = db.deleteAlertRule(req.params.id);
  if (!ok) {
    res.status(404).json({ error: 'Alert rule not found.' });
    return;
  }
  res.json({ deleted: true, id: req.params.id });
});

app.post('/api/alerts/events/mark-read', (_req, res) => {
  db.markAllAlertsRead();
  res.json({ ok: true });
});

// Immutable AI Compliance Audit Trail
app.get('/api/audit/synthesis', (req, res) => {
  const symbol = typeof req.query.symbol === 'string' ? req.query.symbol : undefined;
  res.json({
    audits: db.listSynthesisAudits(symbol, 50),
  });
});

// Real-Time Server-Sent Events (SSE) Edge Stream (works through single-port HTTP/HTTPS proxies)
const sseClients = new Set<express.Response>();

app.get('/api/stream', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  sseClients.add(res);

  const handshake = JSON.stringify({
    type: 'connected',
    telemetry: engine.getTelemetry(getActiveClientCount()),
  });
  res.write(`data: ${handshake}\n\n`);

  const keepAlive = setInterval(() => {
    if (!res.writableEnded) {
      res.write(`: heartbeat\n\n`);
    }
  }, 15_000);

  req.on('close', () => {
    clearInterval(keepAlive);
    sseClients.delete(res);
  });
});

// HTTP + WebSocket Edge Multiplexer
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

interface ClientMeta {
  subscriptions: Set<string>;
}

const clients = new Map<WebSocket, ClientMeta>();

function getActiveClientCount(): number {
  return wss.clients.size + sseClients.size;
}

wss.on('connection', (ws) => {
  clients.set(ws, { subscriptions: new Set(['sub:all']) });

  // Send immediate snapshot & telemetry handshake
  ws.send(
    JSON.stringify({
      type: 'connected',
      telemetry: engine.getTelemetry(getActiveClientCount()),
    })
  );

  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(raw.toString()) as {
        action?: 'subscribe' | 'unsubscribe';
        channels?: string[];
      };
      const meta = clients.get(ws);
      if (!meta || !Array.isArray(msg.channels)) return;

      if (msg.action === 'subscribe') {
        for (const ch of msg.channels) meta.subscriptions.add(ch);
      } else if (msg.action === 'unsubscribe') {
        for (const ch of msg.channels) meta.subscriptions.delete(ch);
      }
    } catch {
      // Ignore malformed client frames
    }
  });

  ws.on('close', () => {
    clients.delete(ws);
  });
});

function broadcast(channel: string, payload: unknown): void {
  const frame = JSON.stringify(payload);
  for (const [ws, meta] of clients.entries()) {
    if (ws.readyState !== WebSocket.OPEN) continue;
    if (meta.subscriptions.has('sub:all') || meta.subscriptions.has(channel)) {
      ws.send(frame);
    }
  }
  const sseFrame = `data: ${frame}\n\n`;
  for (const res of sseClients) {
    if (!res.writableEnded) {
      res.write(sseFrame);
    }
  }
}

engine.on('tick', (data: { symbol: string }) => {
  broadcast(`sub:ticker:${data.symbol}`, { type: 'tick', payload: data });
});

engine.on('alert', (event) => {
  broadcast('sub:all', { type: 'alert', payload: event });
});

engine.on('revision', (data: { symbol: string }) => {
  broadcast(`sub:ticker:${data.symbol}`, { type: 'revision', payload: data });
});

engine.on('system_status', (telemetry) => {
  broadcast('sub:all', { type: 'system_status', payload: telemetry });
});

engine.start();

server.listen(config.port, () => {
  console.log(
    `[Meridian API Gateway] Listening on http://localhost:${config.port} (WebSocket: ws://localhost:${config.port}/ws)`
  );
});

process.on('SIGINT', () => {
  engine.stop();
  server.close(() => process.exit(0));
});
