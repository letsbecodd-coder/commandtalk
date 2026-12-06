"use client";

import { useState } from "react";
import { Check, Copy, RefreshCw } from "lucide-react";
import { SYNC_INSTALL_SQL } from "@/lib/sync-protocol";
import type { SyncStatus } from "@/lib/use-sync";

function label(s: SyncStatus): { text: string; tone: "ok" | "warn" | "off" } {
  switch (s.state) {
    case "checking":
      return { text: "확인 중…", tone: "off" };
    case "syncing":
      return { text: "동기화 중…", tone: "off" };
    case "ok":
      return {
        text: `켜짐 · ${new Date(s.at).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" })}에 맞춤`,
        tone: "ok",
      };
    case "lock-off":
      return { text: "꺼짐 · 앱 잠금(APP_PASSWORD)을 먼저 켜야 해요", tone: "off" };
    case "not-configured":
      return { text: "꺼짐 · Vercel에 SUPABASE_URL·SUPABASE_SECRET_KEY가 없어요", tone: "off" };
    case "needs-sql":
      return { text: "설치 SQL이 필요해요 (아래 순서대로)", tone: "warn" };
    case "error":
      return { text: s.message, tone: "warn" };
  }
}

/** ☁️ 서버 동기화 상태 (설정 화면) */
export default function SyncCard({ status, onSyncNow }: { status: SyncStatus; onSyncNow: () => void }) {
  const [copied, setCopied] = useState(false);
  const l = label(status);
  const busy = status.state === "syncing" || status.state === "checking";

  return (
    <section className="mt-6">
      <h3 className="text-sm font-semibold">☁️ 서버 동기화 (폰 ↔ PC)</h3>
      <p className="mt-1 text-xs text-ink-dim">
        대화 기록·회계·성과·프로젝트·신설 팀·지침·메모·비용을 대표님의 Supabase에 저장하고 기기끼리 맞춰요. API 키는
        올리지 않아요. 앱을 열 때, 1분마다, 앱을 내릴 때 자동으로 맞춰요.
      </p>
      <div className="mt-2 flex items-center gap-2">
        <span
          className={`min-w-0 flex-1 rounded-xl px-3 py-2 text-xs font-semibold ${
            l.tone === "ok" ? "bg-signal/15 text-signal" : l.tone === "warn" ? "bg-amber/15 text-amber" : "bg-panel-2 text-ink-dim"
          }`}
        >
          {l.text}
        </span>
        <button
          type="button"
          onClick={onSyncNow}
          disabled={busy}
          className="flex shrink-0 items-center gap-1 rounded-full bg-panel-2 px-3 py-2 text-xs font-semibold hover:text-signal disabled:opacity-40"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} /> 지금 맞추기
        </button>
      </div>
      {status.state === "ok" && status.skipped.length > 0 && (
        <p className="mt-1.5 text-[11px] text-amber">
          너무 커서 못 올린 항목: {status.skipped.join(", ")} (대화가 아주 길면 생겨요. 오래된 대화를 지우면 돼요)
        </p>
      )}
      {status.state === "needs-sql" && (
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-xs text-ink-dim">
          <li>
            <button
              type="button"
              onClick={async () => {
                await navigator.clipboard.writeText(SYNC_INSTALL_SQL).catch(() => window.prompt("복사해서 쓰세요", SYNC_INSTALL_SQL));
                setCopied(true);
              }}
              className="inline-flex items-center gap-1 rounded-full bg-signal px-3 py-1 font-bold text-on-signal"
            >
              {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />} 설치 SQL 복사
            </button>
          </li>
          <li>Supabase → 왼쪽 메뉴 SQL Editor → 빈 칸에 붙여 넣기 → Run</li>
          <li>&quot;Success&quot;가 나오면 위의 &quot;지금 맞추기&quot;</li>
        </ol>
      )}
    </section>
  );
}
