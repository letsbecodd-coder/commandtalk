"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { notifyExternalChange } from "./storage";
import { syncOnce, type SyncApi } from "./sync-engine";
import type { SyncPutResult, SyncRow, SyncStatusResponse } from "./sync-protocol";
import { USAGE_EVENT } from "./usage";

export type SyncStatus =
  | { state: "checking" }
  | { state: "lock-off" }
  | { state: "not-configured" }
  | { state: "needs-sql" }
  | { state: "syncing" }
  | { state: "ok"; at: number; skipped: string[] }
  | { state: "error"; message: string };

class HttpError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function call<T>(method: string, body?: unknown): Promise<T> {
  const res = await fetch("/api/sync", {
    method,
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
    // 응답이 없으면 25초 뒤 포기 ("확인 중…"에서 멈추지 않게)
    signal: AbortSignal.timeout(25_000),
  }).catch((err: unknown) => {
    throw new HttpError(
      err instanceof DOMException && err.name === "TimeoutError" ? "서버 응답이 없어요. 잠시 뒤 다시 눌러 주세요." : "인터넷 연결을 확인해 주세요.",
      0,
    );
  });
  const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (res.status === 401) throw new HttpError("로그인이 풀렸어요. 새로고침해서 다시 로그인해 주세요.", 401);
  if (!res.ok || !data) throw new HttpError(data?.error ?? `서버 오류 (${res.status})`, res.status);
  return data;
}

const INTERVAL_MS = 60_000;

/** 서버 동기화: 앱을 열 때, 1분마다(화면이 보일 때), 앱을 내릴 때 */
export function useSync() {
  const [status, setStatus] = useState<SyncStatus>({ state: "checking" });
  const running = useRef(false);
  const enabled = useRef(true);

  const run = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    try {
      const first = await call<SyncStatusResponse>("GET");
      if (first.state !== "ready") {
        enabled.current = false;
        setStatus({ state: first.state });
        return;
      }
      enabled.current = true;
      setStatus((s) => (s.state === "ok" ? s : { state: "syncing" }));
      let listed = true;
      const api: SyncApi = {
        // 처음 목록은 이미 받았으니 재사용
        list: async () => {
          if (listed) {
            listed = false;
            return first.rows;
          }
          const again = await call<SyncStatusResponse>("GET");
          return again.state === "ready" ? again.rows : [];
        },
        fetch: async (keys) => (await call<{ rows: SyncRow[] }>("POST", { keys })).rows,
        put: (key, data, baseRev) => call<SyncPutResult>("PUT", { key, data, baseRev }),
      };
      const result = await syncOnce(window.localStorage, api);
      notifyExternalChange(result.changedKeys);
      if (result.changedKeys.some((k) => k.startsWith("commandtalk:usage"))) {
        window.dispatchEvent(new Event(USAGE_EVENT));
      }
      setStatus({ state: "ok", at: Date.now(), skipped: result.skipped });
    } catch (err) {
      if (err instanceof HttpError && err.status === 503) setStatus({ state: "needs-sql" });
      else setStatus({ state: "error", message: err instanceof Error ? err.message : "동기화하지 못했어요." });
    } finally {
      running.current = false;
    }
  }, []);

  useEffect(() => {
    // 첫 동기화는 화면이 뜬 직후에 (렌더링 중 상태 변경을 피해서)
    const first = window.setTimeout(() => void run(), 0);
    const timer = window.setInterval(() => {
      if (enabled.current && document.visibilityState === "visible") void run();
    }, INTERVAL_MS);
    const onVisibility = () => {
      // 보이면 받아오고, 내리면(백그라운드) 바로 올려요
      if (document.visibilityState === "visible" || enabled.current) void run();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [run]);

  return { status, syncNow: run };
}
