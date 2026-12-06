"use client";

import { useState } from "react";
import { Eye, EyeOff, Lock } from "lucide-react";

/** 로그인 뒤 돌아갈 주소: 우리 사이트 안의 경로만 허용 (외부 주소로 튕기기 방지) */
function nextPath(): string {
  const next = new URLSearchParams(window.location.search).get("next");
  return next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "/";
}

export default function LoginForm() {
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!password || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        setError(data?.error ?? `오류가 났어요 (${res.status})`);
        setBusy(false);
        return;
      }
      window.location.replace(nextPath());
    } catch {
      setError("서버에 연결할 수 없어요. 인터넷 연결을 확인해 주세요.");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="animate-pop w-full max-w-sm rounded-[2rem] bg-panel p-6 shadow-puffy">
      <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-[1.4rem] bg-signal/15 text-3xl shadow-soft">
        💬
      </span>
      <h1 className="mt-4 text-center text-lg font-extrabold">CommandTalk</h1>
      <p className="mt-1 text-center text-sm text-ink-dim">앱 비밀번호를 입력해 주세요</p>

      <label className="mt-6 flex items-center gap-2 rounded-2xl border-2 border-transparent bg-void px-4 focus-within:border-signal/50">
        <Lock className="h-4 w-4 shrink-0 text-ink-faint" />
        <input
          type={show ? "text" : "password"}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoFocus
          autoComplete="current-password"
          placeholder="비밀번호"
          aria-label="앱 비밀번호"
          className="min-w-0 flex-1 bg-transparent py-3 text-base text-ink placeholder:text-ink-faint focus:outline-none"
        />
        <button
          type="button"
          onClick={() => setShow((v) => !v)}
          className="rounded-full p-1.5 text-ink-faint hover:text-ink"
          aria-label={show ? "비밀번호 숨기기" : "비밀번호 보기"}
        >
          {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </label>

      {error && <p className="mt-3 rounded-2xl bg-alert/10 px-3 py-2 text-xs font-semibold text-alert">{error}</p>}

      <button
        type="submit"
        disabled={!password || busy}
        className="mt-4 w-full rounded-full bg-signal py-3 text-sm font-bold text-on-signal shadow-soft hover:brightness-105 disabled:bg-panel-2 disabled:text-ink-faint disabled:shadow-none"
      >
        {busy ? "확인 중…" : "들어가기"}
      </button>
      <p className="mt-4 text-center text-[11px] leading-relaxed text-ink-faint">
        한 번 들어가면 이 기기에서는 30일 동안 다시 묻지 않아요.
      </p>
    </form>
  );
}
