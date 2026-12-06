"use client";

import { useEffect } from "react";

type Sentinel = { release: () => Promise<void> };

/**
 * active인 동안 휴대폰 화면이 자동으로 꺼지지 않게 해요 (답변·프로젝트 진행 중).
 * 지원하지 않는 브라우저나 http 접속에서는 조용히 아무것도 안 해요.
 * 다른 앱으로 넘어가면 브라우저가 풀어 버리므로, 앱으로 돌아오면 다시 걸어요.
 */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const nav = navigator as Navigator & { wakeLock?: { request: (type: "screen") => Promise<Sentinel> } };
    if (!nav.wakeLock) return;
    let sentinel: Sentinel | null = null;
    let cancelled = false;

    const acquire = () => {
      if (document.visibilityState !== "visible") return;
      nav.wakeLock!
        .request("screen")
        .then((s) => {
          if (cancelled) void s.release().catch(() => undefined);
          else sentinel = s;
        })
        .catch(() => undefined);
    };
    acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", acquire);
      void sentinel?.release().catch(() => undefined);
    };
  }, [active]);
}
