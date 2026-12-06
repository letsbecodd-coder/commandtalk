"use client";

import { useMemo } from "react";
import { ExternalLink, FileCode2, GitPullRequest, Loader2 } from "lucide-react";
import {
  GITHUB_TOKEN_HEADER,
  parsePrProposal,
  validateProposal,
  type PrRequest,
  type PrResult,
} from "@/lib/pr-protocol";
import type { ChatMessage, PrState } from "@/lib/types";

async function createPr(req: PrRequest, token: string): Promise<PrResult> {
  const res = await fetch("/api/tools/github-pr", {
    method: "POST",
    headers: { "content-type": "application/json", [GITHUB_TOKEN_HEADER]: token },
    body: JSON.stringify(req),
  });
  const data = (await res.json().catch(() => null)) as (PrResult & { error?: string }) | null;
  if (!res.ok || !data?.url) throw new Error(data?.error ?? `서버 오류 (${res.status})`);
  return data;
}

export default function PrApprovalCard({
  message,
  repo,
  token,
  onUpdate,
  onCreated,
}: {
  message: ChatMessage;
  repo: string;
  token: string;
  onUpdate: (pr: PrState) => void;
  /** PR 생성·업데이트 후: 첫 파일 경로로 프로젝트 목록을 새로고침해요 */
  onCreated?: (firstPath: string) => void;
}) {
  const proposal = useMemo(() => parsePrProposal(message.content), [message.content]);
  const state = message.meta?.pr;
  const target = message.meta?.prTarget;
  if (!proposal || !state) return null;

  const problem =
    validateProposal(proposal) ??
    (!repo ? "설정에서 GitHub 저장소(owner/repo)를 입력하세요." : null) ??
    (!token ? "설정에서 GITHUB_TOKEN을 입력하세요." : null);

  async function approve() {
    if (!proposal) return;
    onUpdate({ status: "creating" });
    try {
      const result = await createPr({ ...proposal, repo, updateBranch: target?.branch }, token);
      onUpdate({ status: "created", ...result });
      onCreated?.(proposal.files[0].path);
    } catch (err) {
      onUpdate({ status: "failed", error: err instanceof Error ? err.message : "알 수 없는 오류" });
    }
  }

  const bytes = (s: string) => new TextEncoder().encode(s).length;

  return (
    <div className="ml-10 max-w-md rounded-lg border border-amber/40 bg-amber/5 p-3 text-xs">
      <p className="flex items-center gap-1.5 font-semibold text-amber">
        <GitPullRequest className="h-4 w-4" />
        {target ? `PR #${target.number} 업데이트 승인 요청` : "PR 제출 승인 요청"}
      </p>
      <dl className="mt-2 space-y-0.5 font-mono text-[11px] text-ink-dim">
        <div className="flex gap-2">
          <dt className="w-14 shrink-0 text-ink-faint">저장소</dt>
          <dd className="truncate text-ink">{repo || "미설정"}</dd>
        </div>
        <div className="flex gap-2">
          <dt className="w-14 shrink-0 text-ink-faint">브랜치</dt>
          <dd className="truncate text-ink">
            {state.status === "created" ? state.branch : (target?.branch ?? proposal.branch)}
          </dd>
        </div>
        <div className="flex gap-2">
          <dt className="w-14 shrink-0 text-ink-faint">제목</dt>
          <dd className="text-ink">{proposal.title}</dd>
        </div>
      </dl>
      <ul className="mt-2 space-y-0.5">
        {proposal.files.map((f) => (
          <li key={f.path} className="flex items-center gap-1.5 font-mono text-[11px] text-ink-dim">
            <FileCode2 className="h-3 w-3 shrink-0" />
            <span className="truncate">{f.path}</span>
            <span className="ml-auto shrink-0 text-ink-faint">{(bytes(f.content) / 1024).toFixed(1)}KB</span>
          </li>
        ))}
      </ul>

      {state.status === "created" ? (
        <a
          href={state.url}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-3 flex items-center justify-center gap-1.5 rounded-md border border-signal/50 py-1.5 font-semibold text-signal hover:bg-signal/10"
        >
          PR #{state.number} {state.updated ? "업데이트됨 · " : ""}열기 <ExternalLink className="h-3.5 w-3.5" />
        </a>
      ) : state.status === "dismissed" ? (
        <p className="mt-3 text-center text-ink-faint">보류함</p>
      ) : (
        <>
          {problem && <p className="mt-2 text-alert">⚠ {problem}</p>}
          {state.status === "failed" && <p className="mt-2 text-alert">⚠ {state.error}</p>}
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => onUpdate({ status: "dismissed" })}
              disabled={state.status === "creating"}
              className="flex-1 rounded-md border border-line py-1.5 text-ink-dim hover:text-ink disabled:opacity-40"
            >
              보류
            </button>
            <button
              type="button"
              onClick={approve}
              disabled={!!problem || state.status === "creating"}
              className="flex flex-[2] items-center justify-center gap-1.5 rounded-md bg-amber py-1.5 font-semibold text-on-signal hover:brightness-110 disabled:opacity-40"
            >
              {state.status === "creating" ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> 생성 중…
                </>
              ) : state.status === "failed" ? (
                "다시 시도"
              ) : (
                target ? `승인하고 PR #${target.number}에 반영` : "승인하고 PR 생성"
              )}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
