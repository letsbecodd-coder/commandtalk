"use client";

import { useState } from "react";
import { ExternalLink, Menu, Send } from "lucide-react";
import { notifyExternalChange } from "@/lib/storage";
import type { Settings } from "@/lib/types";
import SignalPanel from "./SignalPanel";
import { WORKS_KEY } from "@/lib/works";
import {
  EFFORT_LABEL,
  IDEA_LIMITS,
  LIFESPAN_LABEL,
  VERDICT_LABEL,
  applyApproval,
  memoIdea,
  readWorks,
  type Idea,
  type IdeaStatus,
} from "@/lib/ideas";

function safeHref(url: string): string | undefined {
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : undefined;
  } catch {
    return undefined;
  }
}

const FILTERS: { id: IdeaStatus | "all"; label: string }[] = [
  { id: "new", label: "🆕 새 것" },
  { id: "approved", label: "✅ 만들기로 함" },
  { id: "held", label: "⏸ 보류" },
  { id: "rejected", label: "✕ 안 함" },
  { id: "all", label: "전체" },
];

const VERDICT_TONE = {
  go: "bg-signal/10 text-ink",
  fix: "bg-amber/15 text-ink",
  stop: "bg-alert/15 text-ink",
} as const;

interface Props {
  ideas: Idea[];
  onChange: (fn: (prev: Idea[]) => Idea[]) => void;
  /** 🔍 검증 중인 카드 id */
  verifying: string[];
  verifyError: string | null;
  onVerify: (ids: string[]) => void;
  /** 💡 기획 톡방에서 이 아이디어를 더 다듬기 */
  onDiscuss: (idea: Idea) => void;
  onOpenWork: (workId: string) => void;
  onOpenDrawer: () => void;
  /** 새 작업물을 연결할 기본 저장소 (설정의 GitHub 저장소 = 🏭 도구 공장) */
  defaultRepo: string;
  /** 📡 신호 모으기용 (네이버 키·기획 AI 키·관심사) */
  settings: Settings;
  onInterests: (list: string[]) => void;
  /** 새 아이디어를 보관함에 넣고 검증까지 */
  onAddIdeas: (ideas: Idea[]) => void;
}

/** 💡 아이디어 보관함: 기획이 가져온 아이디어 + 대표 메모. [만들어 줘]를 눌러야 작업물로 이어져요 */
export default function IdeaBox({ ideas, onChange, verifying, verifyError, onVerify, onDiscuss, onOpenWork, onOpenDrawer, defaultRepo, settings, onInterests, onAddIdeas }: Props) {
  const [filter, setFilter] = useState<IdeaStatus | "all">("new");
  const [tag, setTag] = useState<string | null>(null);
  const [memo, setMemo] = useState("");
  const list = Array.isArray(ideas) ? ideas : [];
  const tags = [...new Set(list.map((i) => i.interest).filter((t): t is string => Boolean(t)))];
  const shown = list.filter((i) => (filter === "all" || i.status === filter) && (!tag || i.interest === tag));
  const count = (s: IdeaStatus) => list.filter((i) => i.status === s).length;

  const patch = (id: string, p: Partial<Idea>) =>
    onChange((prev) => prev.map((i) => (i.id === id ? { ...i, ...p, updatedAt: Date.now() } : i)));

  const throwMemo = () => {
    if (!memo.trim()) return;
    onChange((prev) => [memoIdea(memo), ...prev].slice(0, IDEA_LIMITS.keep));
    setMemo("");
    setFilter("new");
  };

  const approve = (idea: Idea) => {
    const warn = [
      !idea.verdict && "아직 🔍 검증 전이에요.",
      idea.verdict?.level === "stop" && "🔍 검증에서 ⛔ 멈춤 의견이 나왔어요.",
      idea.money && "💰 돈 관련 아이디어는 참고용이고 자동 배포는 하지 않아요.",
    ].filter(Boolean);
    const target = idea.workName ? `"${idea.workName}" 작업물에 할 일로` : "새 작업물로";
    if (!window.confirm(`${warn.length ? `${warn.join("\n")}\n\n` : ""}"${idea.title}"\n${target} 넣을까요?`)) return;
    const { works, workId } = applyApproval(idea, readWorks(), defaultRepo);
    try {
      window.localStorage.setItem(WORKS_KEY, JSON.stringify(works));
    } catch {
      window.alert("저장 공간이 부족해서 작업물에 넣지 못했어요.");
      return;
    }
    notifyExternalChange([WORKS_KEY]);
    patch(idea.id, { status: "approved", approvedWorkId: workId });
  };

  const unverified = list.filter((i) => i.status === "new" && !i.verdict).map((i) => i.id);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex shrink-0 items-center gap-2.5 rounded-b-3xl bg-panel/85 px-3 pb-3 pt-[max(1rem,env(safe-area-inset-top))] shadow-[0_8px_24px_-16px_var(--color-shade)] backdrop-blur-xl md:px-4">
        <button
          type="button"
          onClick={onOpenDrawer}
          className="-ml-1 rounded-full p-2 text-ink-dim hover:bg-panel-2 hover:text-ink md:hidden"
          aria-label="팀 목록 열기"
        >
          <Menu className="h-5 w-5" />
        </button>
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[0.9rem] bg-signal/15 text-xl shadow-soft">💡</span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[15px] font-extrabold">아이디어 보관함</h2>
          <p className="text-[10px] font-semibold text-ink-faint">새 아이디어 {count("new")}개 · [만들어 줘]를 눌러야 작업물로 가요</p>
        </div>
      </header>

      <div className="thin-scroll min-h-0 flex-1 overflow-y-auto px-3 py-4 md:px-6">
        <div className="mx-auto max-w-2xl space-y-3">
          <SignalPanel
            settings={settings}
            onInterests={onInterests}
            onIdeas={(added) => {
              onAddIdeas(added);
              setFilter("new");
              setTag(null);
            }}
          />

          {/* 메모 던지기 */}
          <div className="rounded-2xl bg-panel p-2 shadow-soft">
            <div className="flex gap-2">
              <textarea
                value={memo}
                onChange={(e) => setMemo(e.target.value.slice(0, IDEA_LIMITS.memoChars))}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) throwMemo();
                }}
                rows={2}
                placeholder="떠오른 생각 던져 두기 (예: 동네 헬스장 빈자리 알려 주는 앱?)"
                className="min-w-0 flex-1 resize-none rounded-xl bg-panel-2 px-3 py-2 text-sm outline-none placeholder:text-ink-faint"
              />
              <button
                type="button"
                onClick={throwMemo}
                disabled={!memo.trim()}
                className="flex shrink-0 items-center gap-1 self-end rounded-xl bg-signal px-3 py-2 text-xs font-bold text-on-signal disabled:opacity-40"
              >
                <Send className="h-3.5 w-3.5" /> 던지기
              </button>
            </div>
            <p className="px-1 pt-1.5 text-[11px] text-ink-faint">메모는 AI를 부르지 않아요. 나중에 [💡 기획에게 다듬기]로 근거를 붙여요.</p>
          </div>

          <nav className="scrollbar-hide flex gap-1.5 overflow-x-auto text-xs font-bold" aria-label="상태">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={`shrink-0 rounded-full px-3 py-1.5 ${filter === f.id ? "bg-signal text-on-signal" : "bg-panel text-ink-dim shadow-soft hover:text-ink"}`}
              >
                {f.label}
                {f.id !== "all" && <span className="ml-1 opacity-70">{count(f.id)}</span>}
              </button>
            ))}
          </nav>

          {tags.length > 0 && (
            <nav className="scrollbar-hide flex gap-1.5 overflow-x-auto text-[11px] font-bold" aria-label="관심사">
              <button type="button" onClick={() => setTag(null)} className={`shrink-0 rounded-full px-2.5 py-1 ${!tag ? "bg-ink text-panel" : "bg-panel text-ink-dim shadow-soft"}`}>
                전체
              </button>
              {tags.map((t) => (
                <button key={t} type="button" onClick={() => setTag(tag === t ? null : t)} className={`shrink-0 rounded-full px-2.5 py-1 ${tag === t ? "bg-ink text-panel" : "bg-panel text-ink-dim shadow-soft"}`}>
                  ⭐ {t}
                </button>
              ))}
            </nav>
          )}

          {filter === "new" && unverified.length > 1 && verifying.length === 0 && (
            <button
              type="button"
              onClick={() => onVerify(unverified)}
              className="w-full rounded-2xl bg-panel px-3 py-2 text-xs font-bold text-ink-dim shadow-soft hover:text-ink"
            >
              🔍 검증 전 카드 {unverified.length}개 한 번에 검증 받기
            </button>
          )}
          {verifyError && <p className="rounded-2xl bg-alert/10 px-3 py-2 text-xs text-ink">⚠️ 검증 실패: {verifyError}</p>}

          {shown.length === 0 ? (
            <div className="rounded-2xl bg-panel px-4 py-8 text-center text-sm text-ink-dim shadow-soft">
              {filter === "new" ? (
                <>
                  아직 새 아이디어가 없어요.
                  <br />
                  위 ⭐ 관심사를 누르거나, 💡 기획 톡방에서 &ldquo;만들 만한 아이디어 3개&rdquo;를 물어보세요.
                </>
              ) : (
                "여기는 비어 있어요."
              )}
            </div>
          ) : (
            shown.map((idea) => (
              <IdeaCard
                key={idea.id}
                idea={idea}
                verifying={verifying.includes(idea.id)}
                onApprove={() => approve(idea)}
                onStatus={(status) => patch(idea.id, { status })}
                onDelete={() => {
                  if (window.confirm(`"${idea.title}" 카드를 지울까요?`)) onChange((prev) => prev.filter((i) => i.id !== idea.id));
                }}
                onVerify={() => onVerify([idea.id])}
                onDiscuss={() => onDiscuss(idea)}
                onOpenWork={onOpenWork}
              />
            ))
          )}
        </div>
      </div>
    </div>
  );
}

function IdeaCard({
  idea,
  verifying,
  onApprove,
  onStatus,
  onDelete,
  onVerify,
  onDiscuss,
  onOpenWork,
}: {
  idea: Idea;
  verifying: boolean;
  onApprove: () => void;
  onStatus: (s: IdeaStatus) => void;
  onDelete: () => void;
  onVerify: () => void;
  onDiscuss: () => void;
  onOpenWork: (workId: string) => void;
}) {
  const btn = "rounded-full px-3 py-1.5 text-xs font-bold";
  return (
    <article className="space-y-2 rounded-2xl bg-panel p-3.5 shadow-soft">
      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
        <span className="rounded-full bg-panel-2 px-2 py-0.5">{idea.workName ? `🔗 ${idea.workName}` : "🆕 새 작업물"}</span>
        <span className="rounded-full bg-panel-2 px-2 py-0.5">⏱ {EFFORT_LABEL[idea.effort]}</span>
        {idea.lifespan && <span className="rounded-full bg-panel-2 px-2 py-0.5">{LIFESPAN_LABEL[idea.lifespan]}</span>}
        {idea.money && <span className="rounded-full bg-amber/20 px-2 py-0.5">💰 돈 관련 · 참고용</span>}
        {idea.origin === "memo" && <span className="rounded-full bg-panel-2 px-2 py-0.5 text-ink-dim">📝 내 메모 · 근거 없음</span>}
        {idea.interest && <span className="rounded-full bg-signal/15 px-2 py-0.5">⭐ {idea.interest}</span>}
      </div>
      <h3 className="text-[15px] font-extrabold leading-snug">{idea.title}</h3>
      {idea.pain && <p className="text-sm text-ink-dim">😣 {idea.pain}</p>}
      {idea.summary && idea.summary !== idea.title && <p className="whitespace-pre-wrap text-sm">🛠️ {idea.summary}</p>}
      {idea.revenue && <p className="text-sm text-ink-dim">💵 {idea.revenue}</p>}
      {idea.alternatives && <p className="text-sm text-ink-dim">🆚 {idea.alternatives}</p>}

      {idea.sources.length > 0 && (
        <ul className="space-y-0.5 text-xs">
          {idea.sources.map((s) => {
            const href = safeHref(s.url);
            return (
              <li key={s.url} className="truncate">
                {href ? (
                  <a href={href} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 text-ink-dim underline hover:text-ink">
                    <ExternalLink className="h-3 w-3 shrink-0" />
                    {s.title || s.url}
                  </a>
                ) : (
                  s.title
                )}
              </li>
            );
          })}
        </ul>
      )}

      {verifying ? (
        <p className="animate-pulse rounded-xl bg-panel-2 px-3 py-2 text-xs text-ink-dim">🔍 검증 중…</p>
      ) : idea.verdict ? (
        <p className={`rounded-xl px-3 py-2 text-xs ${VERDICT_TONE[idea.verdict.level]}`}>
          <b>{VERDICT_LABEL[idea.verdict.level]}</b> · {idea.verdict.text}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-1.5 pt-1">
        {idea.status === "approved" ? (
          <>
            <span className="rounded-full bg-signal/15 px-3 py-1.5 text-xs font-bold">✅ 만들기로 했어요</span>
            {idea.approvedWorkId && (
              <button type="button" onClick={() => onOpenWork(idea.approvedWorkId!)} className={`${btn} bg-panel-2 hover:bg-line`}>
                🏗️ 작업물 보기
              </button>
            )}
          </>
        ) : (
          <>
            <button type="button" onClick={onApprove} className={`${btn} bg-signal text-on-signal`}>
              ✅ 만들어 줘
            </button>
            {idea.status !== "held" && (
              <button type="button" onClick={() => onStatus("held")} className={`${btn} bg-panel-2 hover:bg-line`}>
                ⏸ 보류
              </button>
            )}
            {idea.status !== "rejected" ? (
              <button type="button" onClick={() => onStatus("rejected")} className={`${btn} bg-panel-2 hover:bg-line`}>
                ✕ 안 함
              </button>
            ) : (
              <button type="button" onClick={onDelete} className={`${btn} bg-panel-2 hover:bg-line`}>
                🗑 지우기
              </button>
            )}
            {idea.status !== "new" && (
              <button type="button" onClick={() => onStatus("new")} className={`${btn} bg-panel-2 hover:bg-line`}>
                ↩ 다시 보기
              </button>
            )}
          </>
        )}
        <button type="button" onClick={onDiscuss} className={`${btn} bg-panel-2 hover:bg-line`}>
          💡 기획에게 {idea.origin === "memo" ? "다듬기" : "더 묻기"}
        </button>
        {!verifying && !idea.verdict && idea.status !== "approved" && (
          <button type="button" onClick={onVerify} className={`${btn} bg-panel-2 hover:bg-line`}>
            🔍 검증 받기
          </button>
        )}
      </div>
    </article>
  );
}
