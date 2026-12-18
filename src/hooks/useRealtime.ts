"use client";

import { useEffect, useRef } from "react";

export type RealtimeMessage = { type: string; data: Record<string, unknown>; at: string };

/** Berlangganan SSE /api/v1/realtime dengan reconnect otomatis. */
export function useRealtime(onEvent: (evt: RealtimeMessage) => void, enabled = true) {
  const handlerRef = useRef(onEvent);
  handlerRef.current = onEvent;

  useEffect(() => {
    if (!enabled || typeof window === "undefined" || typeof EventSource === "undefined") return;
    let es: EventSource | null = null;
    let closed = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      if (closed) return;
      try {
        es = new EventSource("/api/v1/realtime");
        es.onmessage = (e) => {
          try {
            const parsed = JSON.parse(e.data) as RealtimeMessage;
            if (parsed && typeof parsed.type === "string") handlerRef.current(parsed);
          } catch { /* abaikan */ }
        };
        es.onerror = () => {
          es?.close();
          if (!closed) retryTimer = setTimeout(connect, 6000);
        };
      } catch {
        if (!closed) retryTimer = setTimeout(connect, 6000);
      }
    };
    connect();
    return () => {
      closed = true;
      if (retryTimer) clearTimeout(retryTimer);
      es?.close();
    };
  }, [enabled]);
}
