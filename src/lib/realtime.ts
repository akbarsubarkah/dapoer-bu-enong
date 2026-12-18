import { EventEmitter } from "node:events";

export type RealtimeEvent = { type: string; data: unknown; at: string };

const g = globalThis as unknown as { __dbeBus?: EventEmitter };

function bus(): EventEmitter {
  if (!g.__dbeBus) {
    const emitter = new EventEmitter();
    emitter.setMaxListeners(200);
    g.__dbeBus = emitter;
  }
  return g.__dbeBus;
}

export function publish(type: string, data: unknown = {}): void {
  try {
    const evt: RealtimeEvent = { type, data, at: new Date().toISOString() };
    bus().emit("event", evt);
  } catch (e) {
    console.error("[realtime] publish failed", e);
  }
}

export function subscribe(fn: (evt: RealtimeEvent) => void): () => void {
  const emitter = bus();
  emitter.on("event", fn);
  return () => emitter.off("event", fn);
}

export function sseResponse(req: Request): Response {
  const encoder = new TextEncoder();
  let cleanup: (() => void) | null = null;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      const send = (chunk: string) => {
        if (closed) return;
        try { controller.enqueue(encoder.encode(chunk)); } catch { closed = true; }
      };
      send(`retry: 3000\n\n`);
      send(`event: connected\ndata: ${JSON.stringify({ at: new Date().toISOString() })}\n\n`);

      const unsubscribe = subscribe((evt) => {
        send(`event: message\ndata: ${JSON.stringify(evt)}\n\n`);
      });
      const heartbeat = setInterval(() => send(`: ping ${Date.now()}\n\n`), 25000);

      cleanup = () => {
        if (closed) return;
        closed = true;
        clearInterval(heartbeat);
        unsubscribe();
        try { controller.close(); } catch { /* sudah tertutup */ }
      };
      req.signal.addEventListener("abort", () => cleanup?.());
    },
    cancel() {
      cleanup?.();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "Connection": "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
