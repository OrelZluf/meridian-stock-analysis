import { getServerEngine } from '@/lib/serverEngine';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 60;

export async function GET(request: Request) {
  // If an external backend gateway is explicitly configured, proxy its SSE stream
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

  // Self-contained Vercel-native SSE stream (gracefully closes at ~45s so EventSource auto-reconnects cleanly)
  const engine = getServerEngine();
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    start(controller) {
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
        clearInterval(tickTimer);
        clearTimeout(windowTimer);
        engine.incrementStreams(-1);
        try {
          controller.close();
        } catch {
          // Already closed
        }
      };

      send({ type: 'connected', telemetry: engine.getTelemetry() });

      const tickTimer = setInterval(() => {
        const { ticks, alerts } = engine.advanceTickBatch(5);
        for (const t of ticks) {
          send({ type: 'tick', payload: t });
        }
        for (const a of alerts) {
          send({ type: 'alert', payload: a });
        }
      }, 1000);

      // Cleanly end stream before Vercel 60s serverless limit; browser EventSource reconnects automatically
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
