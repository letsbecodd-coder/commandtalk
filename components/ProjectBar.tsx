"use client";

import { FolderGit2, RefreshCw } from "lucide-react";
import type { RepoProject } from "@/lib/repo-protocol";

/** 공병대 방: 어떤 프로젝트를 이어서 작업할지 고르는 줄 */
export default function ProjectBar({
  repo,
  projects,
  selected,
  loading,
  error,
  onSelect,
  onRefresh,
}: {
  repo: string;
  projects: RepoProject[];
  selected: string;
  loading: boolean;
  error: string | null;
  onSelect: (path: string) => void;
  onRefresh: () => void;
}) {
  if (!repo) {
    return (
      <div className="border-b border-line bg-panel/60 px-4 py-2 text-[11px] text-amber md:px-6">
        ⚙️ 설정에서 GitHub 저장소와 토큰을 입력하면, 저장소의 코드를 읽고 이어서 작업할 수 있어요.
      </div>
    );
  }

  const current = projects.find((p) => p.path === selected);

  return (
    <div className="border-b border-line bg-panel/60 px-3 py-2 md:px-6">
      <div className="mx-auto flex max-w-3xl items-center gap-2 text-xs">
        <FolderGit2 className="h-4 w-4 shrink-0 text-signal" />
        <span className="shrink-0 text-ink-dim">작업 대상</span>
        <select
          value={selected}
          onChange={(e) => onSelect(e.target.value)}
          disabled={loading}
          className="min-w-0 flex-1 rounded-md border border-line bg-void px-2 py-1 font-mono text-base text-ink focus:border-signal/60 focus:outline-none md:text-xs"
        >
          <option value="">＋ 새 프로젝트</option>
          {projects.map((p) => (
            <option key={p.path} value={p.path}>
              {p.path}
              {p.openPr ? ` · PR #${p.openPr.number} 진행 중` : ""}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="rounded-md p-1.5 text-ink-faint hover:text-ink disabled:opacity-40"
          aria-label="프로젝트 목록 새로고침"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
        </button>
      </div>
      <p className="mx-auto mt-1 max-w-3xl truncate font-mono text-[10px] text-ink-faint">
        {error
          ? `⚠ ${error}`
          : current
            ? current.openPr
              ? `저장소에서 현재 코드를 읽어 수정해요 · 승인하면 PR #${current.openPr.number}에 커밋이 추가돼요`
              : "저장소에서 현재 코드를 읽어 수정해요 · 승인하면 새 PR이 만들어져요"
            : `${repo} · 새 프로젝트를 만들어요`}
      </p>
    </div>
  );
}
