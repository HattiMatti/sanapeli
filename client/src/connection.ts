import { useCallback, useEffect, useRef, useState } from "react";
import type { ClientMessage, GameState, ServerMessage, SubmitResult } from "../../shared/protocol.ts";
import { DEFAULT_SETTINGS } from "../../shared/rules.ts";

const MAX_RETRY_MS = 4_000;

/** The build this page was loaded with, learned from the first state message. */
let loadedBuildId: string | undefined;

export interface Feedback {
  result: SubmitResult;
  id: number;
}

/** A WebSocket that reconnects on its own and re-sends `hello` every time it opens. */
export function useGame(hello: ClientMessage | null) {
  const [state, setState] = useState<GameState | null>(null);
  const [connected, setConnected] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [clockOffset, setClockOffset] = useState(0);
  /** Counts "kicked" messages, so every removal is a new value to react to. */
  const [kicked, setKicked] = useState(0);
  const socketRef = useRef<WebSocket | null>(null);
  const helloRef = useRef(hello);
  helloRef.current = hello;
  const enabled = hello !== null;

  const send = useCallback((message: ClientMessage) => {
    const socket = socketRef.current;
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
  }, []);

  useEffect(() => {
    if (!enabled) return;
    let stopped = false;
    let retries = 0;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;

    function connect() {
      clearTimeout(retryTimer);
      const protocol = location.protocol === "https:" ? "wss" : "ws";
      const socket = new WebSocket(`${protocol}://${location.host}/ws`);
      socketRef.current = socket;

      socket.onopen = () => {
        retries = 0;
        setConnected(true);
        if (helloRef.current) socket.send(JSON.stringify(helloRef.current));
      };
      socket.onmessage = (event) => {
        const message = JSON.parse(event.data) as ServerMessage;
        if (message.type === "state") {
          loadedBuildId ??= message.buildId;
          if (message.buildId !== loadedBuildId) {
            location.reload();
            return;
          }
          setClockOffset(message.serverNow - Date.now());
          setState({ ...message.state, settings: { ...DEFAULT_SETTINGS, ...message.state.settings } });
        } else if (message.type === "submitted") {
          setFeedback((previous) => ({ result: message.result, id: (previous?.id ?? 0) + 1 }));
        } else if (message.type === "kicked") {
          setKicked((count) => count + 1);
        }
      };
      socket.onclose = () => {
        if (socketRef.current !== socket) return;
        setConnected(false);
        if (!stopped) retryTimer = setTimeout(connect, Math.min(300 * 2 ** retries++, MAX_RETRY_MS));
      };
    }

    // Phones drop the socket when the screen locks; reconnect as soon as they wake up.
    function onVisible() {
      if (document.visibilityState !== "visible") return;
      const socket = socketRef.current;
      if (socket?.readyState === WebSocket.OPEN || socket?.readyState === WebSocket.CONNECTING) return;
      connect();
    }

    connect();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      clearTimeout(retryTimer);
      document.removeEventListener("visibilitychange", onVisible);
      const socket = socketRef.current;
      socketRef.current = null;
      socket?.close();
    };
  }, [enabled]);

  const helloKey = JSON.stringify(hello);
  useEffect(() => {
    if (helloRef.current) send(helloRef.current);
  }, [helloKey, send]);

  return { state, connected, feedback, clockOffset, kicked, send };
}

/** Whether server time is still before `at`; re-renders once when that changes. */
export function useBefore(at: number | null, clockOffset: number): boolean {
  const [, rerender] = useState(0);
  const remaining = at === null ? 0 : at - (Date.now() + clockOffset);
  useEffect(() => {
    if (remaining <= 0) return;
    const timer = setTimeout(() => rerender((count) => count + 1), remaining + 20);
    return () => clearTimeout(timer);
  }, [at, clockOffset, remaining > 0]);
  return remaining > 0;
}

/** Server time, re-rendering every `intervalMs` while `active`. */
export function useServerNow(clockOffset: number, active: boolean, intervalMs = 200): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [active, intervalMs]);
  return (active ? Date.now() : now) + clockOffset;
}
