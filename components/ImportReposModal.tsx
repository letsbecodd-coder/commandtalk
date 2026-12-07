"use client";

import { useState } from "react";
import Modal from "./ui/Modal";
import { GITHUB_TOKEN_HEADER } from "@/lib/pr-protocol";
import { GITHUB_OWNER_RE, WORK_LIMITS, workFromRepo, type GitHubRepoSummary, type Work } from "@/lib/works";
import type { Settings } from "@/lib/types";

/** GitHub 저장소 목록 → 고른 것만 작업물 카드로 (읽기 전용, AI 호출 없음) */
export default function ImportReposModal({
  settings,
  existing,
  onImport,
  onClose,
}: {
  settings: Settings;
  existing: Work[];
  onImport: (works: Work[]) => void;
  onClose: () => void;
}) {
  const [owner, setOwner] = useState(() => settings.githubRepo?.split("/")[0] ?? "");
  const [repos, setRepos] = useState<GitHubRepoSummary[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showForks, setShowForks] = useState(false);
  const have = new Set(existing.map((w) => w.repo.toLowerCase()).filter(Boolean));
  const token = settings.keys.github?.trim();
  const room = WORK_LIMITS.works - existing.length;

  const load = async () => {
    if (owner && !GITHUB_OWNER_RE.test(owner)) {
      setError("GitHub 아이디 형식이 올바르지 않아요.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/tools/github-repos", {
        method: "POST",
        headers: { "content-type": "application/json", ...(token ? { [GITHUB_TOKEN_HEADER]: token } : {}) },
        body: JSON.stringify({ owner }),
        signal: AbortSignal.timeout(30_000),
      });
      const data = (await res.json().catch(() => null)) as { repos?: GitHubRepoSummary[]; error?: string } | null;
      if (!res.ok || !data?.repos) throw new Error(data?.error ?? `서버 오류 (${res.status})`);
      setRepos(data.repos);
      setPicked(new Set(data.repos.filter((r) => !r.fork && !have.has(r.fullName.toLowerCase())).map((r) => r.fullName)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "불러오지 못했어요.");
    } finally {
      setBusy(false);
    }
  };

  const visible = (repos ?? []).filter((r) => showForks || !r.fork);
  const chosen = visible.filter((r) => picked.has(r.fullName) && !have.has(r.fullName.toLowerCase()));

  return (
    <Modal
      title="🐙 GitHub에서 가져오기"
      onClose={onClose}
      footer={
        repos ? (
          <div className="flex items-center justify-end gap-2">
            {chosen.length > room && <span className="mr-auto text-xs text-alert">최대 {room}개까지 더 넣을 수 있어요</span>}
            <button
              type="button"
              onClick={onClose}
              className="rounded-full bg-panel-2 px-5 py-2.5 text-sm font-semibold text-ink-dim hover:text-ink"
            >
              닫기
            </button>
            <button
              type="button"
              disabled={!chosen.length || chosen.length > room}
              onClick={() => {
                onImport(chosen.map(workFromRepo));
                onClose();
              }}
              className="rounded-full bg-signal px-6 py-2.5 text-sm font-bold text-on-signal shadow-soft disabled:opacity-40"
            >
              {chosen.length}개 가져오기
            </button>
          </div>
        ) : undefined
      }
    >
      <p className="text-xs text-ink-dim">
        저장소 목록만 읽어요 (AI 비용 0원, 저장소는 건드리지 않아요). 종류·상태는 추측이라 가져온 뒤 고치면 돼요.
        {token ? " 설정의 GitHub 토큰이 볼 수 있는 비공개 저장소도 함께 보여요." : " 토큰이 없어서 공개 저장소만 보여요."}
      </p>
      <div className="mt-3 flex gap-2">
        <input
          value={owner}
          onChange={(e) => setOwner(e.target.value.trim())}
          onKeyDown={(e) => e.key === "Enter" && !e.nativeEvent.isComposing && void load()}
          placeholder="GitHub 아이디 (예: letsbecodd-coder)"
          className="min-w-0 flex-1 rounded-xl bg-panel-2 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-signal/40"
        />
        <button
          type="button"
          onClick={() => void load()}
          disabled={busy || (!owner && !token)}
          className="shrink-0 rounded-xl bg-signal px-4 text-sm font-bold text-on-signal disabled:opacity-40"
        >
          {busy ? "불러오는 중…" : "불러오기"}
        </button>
      </div>
      {error && <p className="mt-2 text-xs text-alert">{error}</p>}

      {repos && (
        <>
          <div className="mt-4 flex items-center gap-3 text-xs">
            <span className="font-semibold text-ink-dim">저장소 {visible.length}개</span>
            <button type="button" onClick={() => setPicked(new Set(visible.map((r) => r.fullName)))} className="font-semibold text-signal">
              모두 선택
            </button>
            <button type="button" onClick={() => setPicked(new Set())} className="font-semibold text-ink-faint">
              모두 해제
            </button>
            <label className="ml-auto flex items-center gap-1 text-ink-faint">
              <input type="checkbox" checked={showForks} onChange={(e) => setShowForks(e.target.checked)} /> 포크 포함
            </label>
          </div>
          {visible.length === 0 ? (
            <p className="py-6 text-center text-xs text-ink-faint">보이는 저장소가 없어요.</p>
          ) : (
            <ul className="mt-2 space-y-1.5">
              {visible.map((r) => {
                const already = have.has(r.fullName.toLowerCase());
                return (
                  <li key={r.fullName}>
                    <label className={`flex items-start gap-2 rounded-xl bg-panel-2 p-2.5 ${already ? "opacity-50" : ""}`}>
                      <input
                        type="checkbox"
                        className="mt-1"
                        disabled={already}
                        checked={already || picked.has(r.fullName)}
                        onChange={(e) =>
                          setPicked((prev) => {
                            const next = new Set(prev);
                            if (e.target.checked) next.add(r.fullName);
                            else next.delete(r.fullName);
                            return next;
                          })
                        }
                      />
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-1.5 text-sm font-bold">
                          {r.name}
                          {r.private && <span className="rounded-full bg-panel px-1.5 text-[10px] text-ink-faint">비공개</span>}
                          {r.archived && <span className="rounded-full bg-panel px-1.5 text-[10px] text-ink-faint">보관됨</span>}
                          {r.fork && <span className="rounded-full bg-panel px-1.5 text-[10px] text-ink-faint">포크</span>}
                          {already && <span className="rounded-full bg-signal/15 px-1.5 text-[10px] text-signal">이미 있음</span>}
                        </span>
                        <span className="block truncate text-xs text-ink-dim">{r.description || "설명 없음"}</span>
                        <span className="block text-[10px] text-ink-faint">
                          {[r.language, r.pushedAt && `최근 ${new Date(r.pushedAt).toLocaleDateString("ko-KR")}`].filter(Boolean).join(" · ")}
                        </span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </Modal>
  );
}
