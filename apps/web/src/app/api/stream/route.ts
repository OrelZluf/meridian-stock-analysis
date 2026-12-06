import { getServerEngine } from '@/lib/serverEngine';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 60;

/**
 * Real-Time Market Sync SSE Endpoint (1m / 5m real quote refresh — NO fake 1-second random ticks).
 * Emits connected telemetry + real market quote snapshots on connection and keeps stream alive
 * cleanly for 45s per serverless invocation.
 */
export async function GET(request: Request) {
  const externalApi = process.env.INTERNAL_API_URL;
  if (externalApi) {
    const upstream = await fetch(`${externalApi}/api/stream`, {
      headers: { Accept: 'text/event-stream' },
      signal: request.signal,
      cache: 'no-store',
    });
    if (upstream.ok && upstream.body) {
      return new Response(upstream.body, {
        headers: {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
          'X-Accel-Buffering': 'no',
        },
      });
    }
  }

  const engine = getServerEngine();
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      engine.incrementStreams(1);
      let closed = false;

      const send = (payload: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
        } catch {
          cleanup();
        }
      };

      const cleanup = () => {
        if (closed) return;
        closed = true;
        clearInterval(heartbeatTimer);
        clearTimeout(windowTimer);
        engine.incrementStreams(-1);
        try {
          controller.close();
        } catch {
          // Already closed
        }
      };

      // Fetch real quotes if 60s TTL expired and push real update frames
      const { ticks, alerts } = await engine.ensureFreshQuotes(false);
      send({ type: 'connected', telemetry: engine.getTelemetry() });
      for (const t of ticks) {
        send({ type: 'tick', payload: t });
      }
      for (const a of alerts) {
        send({ type: 'alert', payload: a });
      }

      const heartbeatTimer = setInterval(() => {
        if (!closed) {
          try {
            controller.enqueue(encoder.encode(`: keep-alive\n\n`));
          } catch {
            cleanup();
          }
        }
      }, 15_000);

      const windowTimer = setTimeout(cleanup, 45_000);
      request.signal.addEventListener('abort', cleanup);
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
