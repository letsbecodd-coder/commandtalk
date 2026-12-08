"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, Copy, ExternalLink, Menu, Plus, Sparkles, Trash2 } from "lucide-react";
import Markdown from "./Markdown";
import ImportReposModal from "./ImportReposModal";
import { askBuilder } from "@/lib/builder-ai";
import { buildInfo, buildStatus, fetchReadme, fixBuild, mergeBuild, startBuild } from "@/lib/build-client";
import { TOOL_FOLDER_RE,
  BUILD_LIMITS,
  FINAL_STAGES,
  STAGE_LABEL,
  buildIssueBody,
  isBlockedRepo,
  type BuildInfoResponse,
  type TaskBuild,
} from "@/lib/build-protocol";
import { isValidRepo } from "@/lib/pr-protocol";
import { STORAGE_KEYS, usePersistentState } from "@/lib/storage";
import {
  WORKS_KEY,
  WORK_KINDS,
  WORK_LIMITS,
  WORK_STATUSES,
  devBriefPrompt,
  growPrompt,
  kindOf,
  newId,
  newTask,
  newWork,
  parseDevBrief,
  parseSuggestions,
  statusOf,
  touch,
  type Work,
  type WorkKind,
  type WorkStatus,
  type WorkTask,
} from "@/lib/works";
import type { PerformanceItem, Settings } from "@/lib/types";

function safeHref(url: string): string | undefined {
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : undefined;
  } catch {
    return undefined;
  }
}

const STATUS_ORDER: WorkStatus[] = ["improving", "building", "launched", "idea", "paused"];
const EFFORT_LABEL = { S: "하루 안", M: "며칠", L: "1주+" } as const;
const TASK_NEXT = { todo: "doing", doing: "done", done: "todo" } as const;
const TASK_LABEL = { todo: "할 일", doing: "하는 중", done: "완료" } as const;

/** 🏗️ 빌더 콘솔: 작업물 보관함 + 더 키우기 + 할 일 + 개발 지시서 */
/** 지금 시각 (이벤트 처리 안에서만 불러요) */
const nowMs = () => Date.now();

export default function BuilderConsole({
  settings,
  onOpenDrawer,
  initialWorkId,
}: {
  settings: Settings;
  onOpenDrawer: () => void;
  /** 아이디어 보관함에서 넘어오면 그 작업물을 바로 열어요 */
  initialWorkId?: string | null;
}) {
  const [works, setWorks] = usePersistentState<Work[]>(WORKS_KEY, []);
  const [performance] = usePersistentState<PerformanceItem[]>(STORAGE_KEYS.performance, []);
  const [selectedId, setSelectedId] = useState<string | null>(initialWorkId ?? null);
  const [newName, setNewName] = useState("");
  const [newKind, setNewKind] = useState<WorkKind>("webapp");
  const [importOpen, setImportOpen] = useState(false);
  const list = Array.isArray(works) ? works : [];
  const selected = list.find((w) => w.id === selectedId) ?? null;

  const update = (id: string, fn: (w: Work) => Work) => setWorks((prev) => prev.map((w) => (w.id === id ? fn(w) : w)));

  const add = () => {
    const name = newName.trim();
    if (!name || list.length >= WORK_LIMITS.works) return;
    const w = newWork(name, newKind);
    setWorks((prev) => [w, ...prev]);
    setNewName("");
    setSelectedId(w.id);
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      {importOpen && (
        <ImportReposModal
          settings={settings}
          existing={list}
          onImport={(added) => {
            setWorks((prev) => [...added, ...prev].slice(0, WORK_LIMITS.works));
            // 가져온 저장소의 README 앞부분도 같이 (실패하면 조용히 넘어가요)
            const token = settings.keys.github?.trim() || undefined;
            for (const w of added.slice(0, 20)) {
              fetchReadme(w.repo, token)
                .then((readme) => setWorks((prev) => prev.map((x) => (x.id === w.id ? { ...x, readme } : x))))
                .catch(() => undefined);
            }
          }}
          onClose={() => setImportOpen(false)}
        />
      )}
      <header className="flex shrink-0 items-center gap-2.5 rounded-b-3xl bg-panel/85 px-3 pb-3 pt-[max(1rem,env(safe-area-inset-top))] shadow-[0_8px_24px_-16px_var(--color-shade)] backdrop-blur-xl md:px-4">
        <button
          type="button"
          onClick={onOpenDrawer}
          className="-ml-1 rounded-full p-2 text-ink-dim hover:bg-panel-2 hover:text-ink md:hidden"
          aria-label="팀 목록 열기"
        >
          <Menu className="h-5 w-5" />
        </button>
        {selected && (
          <button
            type="button"
            onClick={() => setSelectedId(null)}
            className="rounded-full p-2 text-ink-dim hover:bg-panel-2 hover:text-ink"
            aria-label="작업물 목록으로"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
        )}
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[0.9rem] bg-signal/15 text-xl shadow-soft">
          🏗️
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[15px] font-extrabold">{selected ? selected.name : "빌더 콘솔"}</h2>
          <p className="text-[10px] font-semibold text-ink-faint">
            {selected ? `${kindOf(selected.kind).label} · ${statusOf(selected.status).emoji} ${statusOf(selected.status).label}` : `작업물 ${list.length}개 · 승인한 것만 진행해요`}
          </p>
        </div>
      </header>

      <div className="thin-scroll min-h-0 flex-1 overflow-y-auto px-3 py-4 md:px-6">
        {selected ? (
          <WorkDetail
            key={selected.id}
            work={selected}
            performance={Array.isArray(performance) ? performance : []}
            settings={settings}
            onChange={(fn) => update(selected.id, fn)}
            onDelete={() => {
              if (!window.confirm(`"${selected.name}" 작업물을 지울까요? (저장소는 그대로예요)`)) return;
              setWorks((prev) => prev.filter((w) => w.id !== selected.id));
              setSelectedId(null);
            }}
          />
        ) : (
          <div className="mx-auto max-w-2xl">
            <div className="flex gap-2 rounded-2xl bg-panel p-2 shadow-soft">
              <select
                value={newKind}
                onChange={(e) => setNewKind(e.target.value as WorkKind)}
                className="rounded-xl bg-panel-2 px-2 text-sm outline-none"
                aria-label="종류"
              >
                {WORK_KINDS.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.emoji} {k.label}
                  </option>
                ))}
              </select>
              <input
                value={newName}
                onChange={(e) => setNewName(e.target.value.slice(0, WORK_LIMITS.nameChars))}
                onKeyDown={(e) => e.key === "Enter" && !e.nativeEvent.isComposing && add()}
                placeholder="새 작업물 이름 (예: 요리 리뷰 앱)"
                className="min-w-0 flex-1 rounded-xl bg-panel-2 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-signal/40"
              />
              <button
                type="button"
                onClick={add}
                disabled={!newName.trim()}
                className="flex items-center gap-1 rounded-xl bg-signal px-3 text-sm font-bold text-on-signal disabled:opacity-40"
              >
                <Plus className="h-4 w-4" /> 추가
              </button>
            </div>

            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="mt-2 w-full rounded-2xl border border-dashed border-line py-2.5 text-sm font-semibold text-ink-dim hover:border-signal hover:text-signal"
            >
              🐙 GitHub 저장소에서 한 번에 가져오기
            </button>

            {list.length === 0 ? (
              <div className="mt-10 text-center text-sm text-ink-dim">
                <p className="text-4xl">🏗️</p>
                <p className="mt-3 font-bold">아직 작업물이 없어요</p>
                <p className="mt-1 text-xs">
                  만든 것·만들고 있는 것·만들 것을 위에서 하나씩 등록하세요.
                  <br />
                  저장소(owner/repo)를 연결하면 개발 지시서에 자동으로 들어가요.
                </p>
              </div>
            ) : (
              STATUS_ORDER.map((status) => {
                const group = list.filter((w) => w.status === status);
                if (!group.length) return null;
                const s = statusOf(status);
                return (
                  <section key={status} className="mt-5">
                    <h3 className="px-1 text-xs font-bold text-ink-faint">
                      {s.emoji} {s.label} {group.length}
                    </h3>
                    <ul className="mt-2 grid gap-2 md:grid-cols-2">
                      {group.map((w) => {
                        const open = w.tasks.filter((t) => t.status !== "done").length;
                        const pending = w.suggestions.filter((x) => x.status === "pending").length;
                        return (
                          <li key={w.id}>
                            <button
                              type="button"
                              onClick={() => setSelectedId(w.id)}
                              className="w-full rounded-2xl bg-panel p-3 text-left shadow-soft hover:ring-2 hover:ring-signal/30"
                            >
                              <div className="flex items-center gap-2">
                                <span className="text-xl">{kindOf(w.kind).emoji}</span>
                                <span className="min-w-0 flex-1 truncate font-bold">{w.name}</span>
                                {w.money && (
                                  <span className="rounded-full bg-amber/15 px-1.5 py-0.5 text-[10px] font-bold text-amber">💰 돈</span>
                                )}
                              </div>
                              <p className="mt-1 line-clamp-2 text-xs text-ink-dim">{w.summary || "설명 없음"}</p>
                              <p className="mt-2 flex gap-2 text-[10px] font-semibold text-ink-faint">
                                <span>할 일 {open}</span>
                                {pending > 0 && <span className="text-signal">새 개선안 {pending}</span>}
                                {w.repo && <span className="truncate">{w.repo}</span>}
                              </p>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                );
              })
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function WorkDetail({
  work,
  performance,
  settings,
  onChange,
  onDelete,
}: {
  work: Work;
  performance: PerformanceItem[];
  settings: Settings;
  onChange: (fn: (w: Work) => Work) => void;
  onDelete: () => void;
}) {
  const [editing, setEditing] = useState(!work.summary && !work.repo);
  const [draft, setDraft] = useState(() => ({ ...work }));
  const [wish, setWish] = useState("");
  const [taskText, setTaskText] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [openBrief, setOpenBrief] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  /** ✨ 고급(Opus)으로 만들 할 일 (기본은 Sonnet — 비용 절반) */
  const [proTasks, setProTasks] = useState<Set<string>>(new Set());
  const abortRef = useRef<AbortController | null>(null);
  useEffect(() => () => abortRef.current?.abort(), []);

  // 🚀 자동 제작 (서버에 토큰·허용 목록이 있을 때만)
  const [buildCfg, setBuildCfg] = useState<BuildInfoResponse | null>(null);
  useEffect(() => {
    let alive = true;
    buildInfo()
      .then((info) => alive && setBuildCfg(info))
      .catch(() => alive && setBuildCfg(null));
    return () => {
      alive = false;
    };
  }, []);
  const repoKey = work.repo.trim().toLowerCase();
  const buildBlock = !work.repo
    ? null
    : work.money
      ? "💰 돈 관련 작업물은 자동 제작에서 빠져요."
      : isBlockedRepo(work.repo)
        ? "이 앱(CommandTalk) 자체는 자동 제작에서 빠져요."
        : !buildCfg
          ? null
          : !buildCfg.configured
            ? buildCfg.reason === "error"
              ? `⚠️ 자동 제작: ${buildCfg.message ?? "확인이 필요해요."}`
              : buildCfg.reason === "lock-off"
                ? "🚀 자동 제작은 앱 잠금(비밀번호)이 켜져 있을 때만 돼요."
                : "🚀 자동 제작은 아직 설정 전이에요 (Vercel에 제작 토큰 필요)."
            : !buildCfg.repos.includes(repoKey)
              ? "이 저장소는 자동 제작 허용 목록에 없어요 (Vercel의 BUILD_REPOS)."
              : null;
  const canBuild = Boolean(buildCfg?.configured && buildCfg.repos.includes(repoKey) && !buildBlock);

  const setBuild = (taskId: string, patch: Partial<TaskBuild>, extra?: Partial<WorkTask>, logText?: string) =>
    onChange((w) =>
      touch(
        w,
        {
          tasks: w.tasks.map((t) =>
            t.id === taskId && (t.build || patch.issue) ? { ...t, ...extra, build: { ...(t.build as TaskBuild), ...patch }, updatedAt: Date.now() } : t,
          ),
        },
        logText,
      ),
    );

  const loadReadme = async () => {
    setBusy("readme");
    setError(null);
    try {
      const text = await fetchReadme(work.repo, settings.keys.github?.trim() || undefined);
      onChange((w) => touch(w, { readme: text }, "README 읽어 옴"));
    } catch (err) {
      setError(err instanceof Error ? err.message : "README를 읽지 못했어요.");
    } finally {
      setBusy(null);
    }
  };

  const launch = async (task: WorkTask, pro: boolean) => {
    if (!canBuild || !buildCfg) return;
    const left = buildCfg.perDay - buildCfg.usedToday;
    const cost = pro ? "✨ 고급(Opus): 품질 더 좋음 · 한 번에 약 1,000원" : "기본(Sonnet): 한 번에 약 400~500원";
    if (!window.confirm(`🚀 ${work.repo}에 AI 제작을 시작할까요?\n\n"${task.text.slice(0, 80)}"\n\n${cost} (추정)\nAI가 새 브랜치에 만들고 PR을 올려요. main에는 대표님이 합쳐야 들어가요.\n오늘 남은 횟수: ${left}/${buildCfg.perDay}`)) return;
    setBusy(`build:${task.id}`);
    setError(null);
    try {
      const res = await startBuild(work.repo, task.text.slice(0, 100), buildIssueBody(work, task, { pro }));
      setBuildCfg({ ...buildCfg, usedToday: res.usedToday });
      setBuild(
        task.id,
        // 다시 만들 때 예전 PR·미리보기·고치기 횟수는 비워요
        { repo: repoKey, issue: res.issue, issueUrl: res.issueUrl, startedAt: nowMs(), stage: "waiting", pro, prNumber: undefined, prUrl: undefined, runUrl: undefined, previewUrl: undefined, fixes: undefined, checkedAt: undefined },
        { status: "doing" },
        `🚀 AI 제작 시작: ${task.text.slice(0, 30)}`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "자동 제작을 시작하지 못했어요.");
    } finally {
      setBusy(null);
    }
  };

  const refresh = async (task: WorkTask) => {
    if (!task.build) return;
    try {
      const st = await buildStatus(task.build.repo, task.build.issue);
      if (!(st.stage in STAGE_LABEL)) return;
      // 🏭 도구 공장: 첫 제작 PR이 만든 폴더를 작업물에 기억 (다음 할 일도 같은 폴더에서)
      if (st.folder && TOOL_FOLDER_RE.test(st.folder) && task.build.repo === repoKey) {
        const folder = st.folder;
        onChange((w) => (w.folder ? w : touch(w, { folder }, `🏭 폴더: ${folder}`)));
      }
      // 합쳐졌으면 실제 주소를 작업물에 (비어 있을 때만)
      if (st.stage === "merged" && st.liveUrl && task.build.repo === repoKey) {
        const url = st.liveUrl;
        onChange((w) => (w.url ? w : touch(w, { url, status: w.status === "idea" || w.status === "building" ? "launched" : w.status }, `🌐 실제 주소: ${url}`)));
      }
      if (st.stage === task.build.stage && st.prUrl === task.build.prUrl && st.previewUrl === task.build.previewUrl) {
        setBuild(task.id, { checkedAt: Date.now() });
        return;
      }
      setBuild(
        task.id,
        {
          stage: st.stage,
          prNumber: st.prNumber,
          prUrl: st.prUrl,
          runUrl: st.runUrl ?? task.build.runUrl,
          previewUrl: st.previewUrl ?? task.build.previewUrl,
          checkedAt: Date.now(),
        },
        st.stage === "merged" ? { status: "done" } : undefined,
        `🚀 ${STAGE_LABEL[st.stage]}: ${task.text.slice(0, 30)}`,
      );
    } catch {
      // 다음 확인 때 다시 시도
    }
  };

  // 🔧 검사 실패 → AI에게 고치게 하기 (대표가 누를 때만, 제작 한 건당 최대 2번)
  const askFix = async (task: WorkTask) => {
    const b = task.build;
    if (!b || (b.stage !== "check_failed" && b.stage !== "failed")) return;
    const left = BUILD_LIMITS.fixesPerBuild - (b.fixes ?? 0);
    if (!window.confirm(`🔧 AI가 실패 기록을 보고 고친 새 PR을 만들어요. (AI 1회 비용)\n남은 고치기: ${left}/${BUILD_LIMITS.fixesPerBuild}번\n\n시작할까요?`)) return;
    setBusy(`fix:${task.id}`);
    setError(null);
    try {
      const res = await fixBuild(b.repo, b.issue);
      setBuild(task.id, { stage: "working", fixes: res.fixes, checkedAt: Date.now() }, undefined, `🔧 고치기 ${res.fixes}번째: ${task.text.slice(0, 30)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "고치기를 시작하지 못했어요.");
    } finally {
      setBusy(null);
    }
  };

  // ✅ 합치기 승인 (대표가 누를 때만)
  const approveMerge = async (task: WorkTask) => {
    const b = task.build;
    if (!b?.prNumber || b.stage !== "ready") return;
    const seen = b.previewUrl ? "미리보기로 화면을 확인하셨나요?\n\n" : "";
    if (!window.confirm(`${seen}✅ PR #${b.prNumber}을 main에 합칠까요?\n"${task.text.slice(0, 80)}"\n\n합치면 실제 배포에 반영돼요.`)) return;
    setBusy(`merge:${task.id}`);
    setError(null);
    try {
      await mergeBuild(b.repo, b.prNumber);
      setBuild(task.id, { stage: "merged", checkedAt: Date.now() }, { status: "done" }, `✅ 합치기 승인: ${task.text.slice(0, 30)}`);
      void refresh({ ...task, build: { ...b, stage: "ready" } }); // 실제 주소 받아 오기
    } catch (err) {
      setError(err instanceof Error ? err.message : "합치지 못했어요.");
      void refresh(task);
    } finally {
      setBusy(null);
    }
  };

  // 진행 중인 제작은 20초마다 확인 (화면을 보고 있을 때만)
  const refreshRef = useRef(refresh);
  useEffect(() => {
    refreshRef.current = refresh;
  });
  const activeBuilds = work.tasks.filter((t) => t.build && !FINAL_STAGES.includes(t.build.stage));
  const activeKey = activeBuilds.map((t) => t.id).join(",");
  const activeBuildsRef = useRef(activeBuilds);
  useEffect(() => {
    activeBuildsRef.current = activeBuilds;
  });
  useEffect(() => {
    if (!activeKey) return;
    const tick = () => {
      if (document.visibilityState !== "visible") return;
      for (const t of activeBuildsRef.current) void refreshRef.current(t);
    };
    tick();
    const id = window.setInterval(tick, 20_000);
    return () => window.clearInterval(id);
  }, [activeKey]);

  const repoProblem = draft.repo && !isValidRepo(draft.repo) ? "owner/repo 형식으로 써 주세요 (예: myname/cooking-app)" : null;
  const urlProblem = draft.url && !safeHref(draft.url) ? "https://로 시작하는 주소만 돼요" : null;

  const saveInfo = () => {
    if (repoProblem || urlProblem || !draft.name.trim()) return;
    const changes: string[] = [];
    if (draft.status !== work.status) changes.push(`상태 → ${statusOf(draft.status).label}`);
    if (draft.repo !== work.repo) changes.push("저장소 연결");
    onChange((w) =>
      touch(
        w,
        {
          name: draft.name.trim().slice(0, WORK_LIMITS.nameChars),
          kind: draft.kind,
          status: draft.status,
          summary: draft.summary.trim().slice(0, WORK_LIMITS.summaryChars),
          repo: draft.repo.trim(),
          url: draft.url.trim(),
          money: draft.money,
          performanceIds: draft.performanceIds,
        },
        changes.length ? changes.join(", ") : "정보 수정",
      ),
    );
    setEditing(false);
  };

  const run = async (label: string, prompt: string): Promise<string | null> => {
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(label);
    setProgress("");
    setError(null);
    try {
      return await askBuilder(settings, prompt, controller.signal, (soFar) => setProgress(soFar));
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "알 수 없는 오류");
      return null;
    } finally {
      setBusy(null);
      abortRef.current = null;
    }
  };

  const grow = async () => {
    const reply = await run("grow", growPrompt(work, performance, wish));
    if (reply === null) return;
    const items = parseSuggestions(reply);
    if (!items) {
      setError("개선안을 읽지 못했어요. 한 번 더 눌러 주세요.");
      return;
    }
    const now = Date.now();
    onChange((w) =>
      touch(
        w,
        {
          suggestions: [
            ...items.map((x) => ({ ...x, id: newId("sg"), status: "pending" as const, createdAt: now })),
            ...w.suggestions,
          ].slice(0, WORK_LIMITS.suggestions),
        },
        `개선안 ${items.length}개 받음`,
      ),
    );
    setWish("");
  };

  const addTask = (text: string, source: WorkTask["source"]) => {
    const task = newTask(text, source);
    onChange((w) => touch(w, { tasks: [task, ...w.tasks].slice(0, WORK_LIMITS.tasks) }));
  };

  const makeBrief = async (task: WorkTask) => {
    const reply = await run(`brief:${task.id}`, devBriefPrompt(work, task, performance));
    if (reply === null) return;
    const brief = parseDevBrief(reply);
    if (!brief) {
      setError("지시서를 읽지 못했어요. 한 번 더 눌러 주세요.");
      return;
    }
    onChange((w) =>
      touch(
        w,
        { tasks: w.tasks.map((t) => (t.id === task.id ? { ...t, devBrief: brief, updatedAt: Date.now() } : t)) },
        `개발 지시서 작성: ${task.text.slice(0, 30)}`,
      ),
    );
    setOpenBrief(task.id);
  };

  const copy = async (id: string, text: string) => {
    await navigator.clipboard.writeText(text).catch(() => window.prompt("복사해서 쓰세요", text));
    setCopied(id);
    setTimeout(() => setCopied(null), 1500);
  };

  const pending = work.suggestions.filter((s) => s.status === "pending");
  const linkedPerf = performance.filter((p) => work.performanceIds.includes(p.id));
  const repoHref = work.repo && isValidRepo(work.repo) ? `https://github.com/${work.repo}` : undefined;

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      {/* 정보 */}
      <section className="rounded-2xl bg-panel p-4 shadow-soft">
        {editing ? (
          <div className="space-y-2 text-sm">
            <input
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value.slice(0, WORK_LIMITS.nameChars) })}
              placeholder="이름"
              className="w-full rounded-xl bg-panel-2 px-3 py-2 font-bold outline-none focus:ring-2 focus:ring-signal/40"
            />
            <div className="flex gap-2">
              <select
                value={draft.kind}
                onChange={(e) => setDraft({ ...draft, kind: e.target.value as WorkKind })}
                className="flex-1 rounded-xl bg-panel-2 px-2 py-2 outline-none"
                aria-label="종류"
              >
                {WORK_KINDS.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.emoji} {k.label}
                  </option>
                ))}
              </select>
              <select
                value={draft.status}
                onChange={(e) => setDraft({ ...draft, status: e.target.value as WorkStatus })}
                className="flex-1 rounded-xl bg-panel-2 px-2 py-2 outline-none"
                aria-label="상태"
              >
                {WORK_STATUSES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.emoji} {s.label}
                  </option>
                ))}
              </select>
            </div>
            <textarea
              value={draft.summary}
              onChange={(e) => setDraft({ ...draft, summary: e.target.value.slice(0, WORK_LIMITS.summaryChars) })}
              rows={3}
              placeholder="한두 줄 설명 (누구를 위한 무엇인지)"
              className="w-full resize-y rounded-xl bg-panel-2 px-3 py-2 outline-none focus:ring-2 focus:ring-signal/40"
            />
            <input
              value={draft.repo}
              onChange={(e) => setDraft({ ...draft, repo: e.target.value.trim() })}
              placeholder="GitHub 저장소 (예: myname/cooking-app)"
              className="w-full rounded-xl bg-panel-2 px-3 py-2 outline-none focus:ring-2 focus:ring-signal/40"
            />
            {repoProblem && <p className="text-xs text-alert">{repoProblem}</p>}
            <input
              value={draft.url}
              onChange={(e) => setDraft({ ...draft, url: e.target.value.trim() })}
              placeholder="배포 주소 (있으면, https://…)"
              className="w-full rounded-xl bg-panel-2 px-3 py-2 outline-none focus:ring-2 focus:ring-signal/40"
            />
            {urlProblem && <p className="text-xs text-alert">{urlProblem}</p>}
            <label className="flex items-center gap-2 rounded-xl bg-panel-2 px-3 py-2">
              <input type="checkbox" checked={draft.money} onChange={(e) => setDraft({ ...draft, money: e.target.checked })} />
              <span>💰 돈이 걸린 작업물 (자동매매 등) — 자동 배포에서 빼요</span>
            </label>
            {performance.length > 0 && (
              <div className="rounded-xl bg-panel-2 px-3 py-2">
                <p className="text-xs font-semibold text-ink-dim">성과 기록 연결 (성과분석팀 보드)</p>
                <div className="mt-1 max-h-32 space-y-1 overflow-y-auto">
                  {performance.map((p) => (
                    <label key={p.id} className="flex items-center gap-2 text-xs">
                      <input
                        type="checkbox"
                        checked={draft.performanceIds.includes(p.id)}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            performanceIds: e.target.checked
                              ? [...draft.performanceIds, p.id]
                              : draft.performanceIds.filter((x) => x !== p.id),
                          })
                        }
                      />
                      <span className="truncate">
                        {p.title} · {p.platform} · {p.date}
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            )}
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setDraft({ ...work });
                  setEditing(false);
                }}
                className="rounded-full bg-panel-2 px-4 py-2 text-xs font-semibold text-ink-dim"
              >
                취소
              </button>
              <button
                type="button"
                onClick={saveInfo}
                disabled={Boolean(repoProblem || urlProblem || !draft.name.trim())}
                className="rounded-full bg-signal px-5 py-2 text-xs font-bold text-on-signal disabled:opacity-40"
              >
                저장
              </button>
            </div>
          </div>
        ) : (
          <div>
            <div className="flex items-start gap-2">
              <p className="min-w-0 flex-1 whitespace-pre-wrap text-sm">{work.summary || "설명이 없어요."}</p>
              <button
                type="button"
                onClick={() => {
                  setDraft({ ...work });
                  setEditing(true);
                }}
                className="shrink-0 rounded-full bg-panel-2 px-3 py-1.5 text-xs font-semibold text-ink-dim hover:text-ink"
              >
                정보 수정
              </button>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] font-semibold">
              {repoHref && (
                <a href={repoHref} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-full bg-panel-2 px-2.5 py-1 text-ink-dim hover:text-signal">
                  <ExternalLink className="h-3 w-3" /> {work.repo}
                </a>
              )}
              {repoHref && work.folder && TOOL_FOLDER_RE.test(work.folder) && (
                <a href={`${repoHref}/tree/main/${work.folder}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-full bg-panel-2 px-2.5 py-1 text-ink-dim hover:text-signal">
                  🏭 {work.folder}
                </a>
              )}
              {work.url && safeHref(work.url) && (
                <a href={safeHref(work.url)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-full bg-panel-2 px-2.5 py-1 text-ink-dim hover:text-signal">
                  <ExternalLink className="h-3 w-3" /> 배포 주소
                </a>
              )}
              {work.money && <span className="rounded-full bg-amber/15 px-2.5 py-1 text-amber">💰 자동 배포 제외</span>}
              {repoHref && (
                <button
                  type="button"
                  onClick={() => void loadReadme()}
                  disabled={Boolean(busy)}
                  className="rounded-full bg-panel-2 px-2.5 py-1 text-ink-dim hover:text-signal disabled:opacity-40"
                  title="README 앞부분을 저장해 두면 AI가 이 작업물을 더 정확히 이해해요"
                >
                  {busy === "readme" ? "읽는 중…" : work.readme ? "📖 README 다시 읽기" : "📖 README 읽어 오기"}
                </button>
              )}
              {linkedPerf.map((p) => (
                <span key={p.id} className="rounded-full bg-signal/10 px-2.5 py-1 text-signal">
                  📊 {p.title}
                </span>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* 더 키우기 */}
      <section className="rounded-2xl bg-panel p-4 shadow-soft">
        <h3 className="flex items-center gap-1.5 text-sm font-bold">
          <Sparkles className="h-4 w-4 text-signal" /> 이거 더 키우기
        </h3>
        <p className="mt-1 text-xs text-ink-dim">
          기획·리스크·성과 세 관점으로 개선안을 받아요 (AI 1회). ✅ 누른 것만 할 일에 들어가요.
        </p>
        <div className="mt-2 flex gap-2">
          <input
            value={wish}
            onChange={(e) => setWish(e.target.value.slice(0, 500))}
            placeholder="바라는 점 (선택, 예: 재방문을 늘리고 싶어)"
            className="min-w-0 flex-1 rounded-xl bg-panel-2 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-signal/40"
          />
          <button
            type="button"
            onClick={grow}
            disabled={Boolean(busy)}
            className="shrink-0 rounded-xl bg-signal px-4 text-sm font-bold text-on-signal disabled:opacity-40"
          >
            {busy === "grow" ? "회의 중…" : "개선안 받기"}
          </button>
        </div>
        {busy === "grow" && progress && (
          <p className="mt-2 line-clamp-3 text-xs text-ink-faint">{progress.replace(/```[\s\S]*/, "")}</p>
        )}
        {error && <p className="mt-2 text-xs text-alert">{error}</p>}
        {pending.length > 0 && (
          <ul className="mt-3 space-y-2">
            {pending.map((s) => (
              <li key={s.id} className="rounded-xl bg-panel-2 p-3">
                <div className="flex items-start gap-2">
                  <p className="min-w-0 flex-1 text-sm font-bold">{s.title}</p>
                  <span className="shrink-0 rounded-full bg-panel px-2 py-0.5 text-[10px] font-semibold text-ink-dim">
                    {EFFORT_LABEL[s.effort]}
                  </span>
                </div>
                {s.why && <p className="mt-1 text-xs text-ink-dim">👍 {s.why}</p>}
                {s.risk && <p className="mt-0.5 text-xs text-ink-dim">😈 {s.risk}</p>}
                <div className="mt-2 flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      addTask(s.title, "ai");
                      onChange((w) =>
                        touch(
                          w,
                          { suggestions: w.suggestions.map((x) => (x.id === s.id ? { ...x, status: "accepted" as const } : x)) },
                          `개선안 승인: ${s.title.slice(0, 30)}`,
                        ),
                      );
                    }}
                    className="rounded-full bg-signal px-3 py-1.5 text-xs font-bold text-on-signal"
                  >
                    ✅ 할 일로
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onChange((w) =>
                        touch(w, { suggestions: w.suggestions.map((x) => (x.id === s.id ? { ...x, status: "dismissed" as const } : x)) }),
                      )
                    }
                    className="rounded-full bg-panel px-3 py-1.5 text-xs font-semibold text-ink-dim"
                  >
                    안 할래요
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* 할 일 */}
      <section className="rounded-2xl bg-panel p-4 shadow-soft">
        <h3 className="text-sm font-bold">✅ 할 일</h3>
        <div className="mt-2 flex gap-2">
          <input
            value={taskText}
            onChange={(e) => setTaskText(e.target.value.slice(0, WORK_LIMITS.taskChars))}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing && taskText.trim()) {
                addTask(taskText, "manual");
                setTaskText("");
              }
            }}
            placeholder="직접 추가 (예: 로그인 버튼 크게)"
            className="min-w-0 flex-1 rounded-xl bg-panel-2 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-signal/40"
          />
          <button
            type="button"
            disabled={!taskText.trim()}
            onClick={() => {
              addTask(taskText, "manual");
              setTaskText("");
            }}
            className="shrink-0 rounded-xl bg-panel-2 px-3 text-sm font-bold disabled:opacity-40"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>
        {work.tasks.length === 0 ? (
          <p className="mt-3 text-center text-xs text-ink-faint">할 일이 없어요. 위에서 개선안을 받아 보세요.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {work.tasks.map((t) => (
              <li key={t.id} className="rounded-xl bg-panel-2 p-3">
                <div className="flex items-start gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onChange((w) =>
                        touch(
                          w,
                          { tasks: w.tasks.map((x) => (x.id === t.id ? { ...x, status: TASK_NEXT[x.status], updatedAt: Date.now() } : x)) },
                          TASK_NEXT[t.status] === "done" ? `완료: ${t.text.slice(0, 30)}` : undefined,
                        ),
                      )
                    }
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      t.status === "done" ? "bg-signal text-on-signal" : t.status === "doing" ? "bg-amber/20 text-amber" : "bg-panel text-ink-dim"
                    }`}
                    title="눌러서 상태 바꾸기"
                  >
                    {TASK_LABEL[t.status]}
                  </button>
                  <p className={`min-w-0 flex-1 text-sm ${t.status === "done" ? "text-ink-faint line-through" : ""}`}>
                    {t.source === "ai" && <span className="mr-1">✨</span>}
                    {t.text}
                  </p>
                  <button
                    type="button"
                    onClick={() => onChange((w) => touch(w, { tasks: w.tasks.filter((x) => x.id !== t.id) }))}
                    className="shrink-0 p-1 text-ink-faint hover:text-alert"
                    aria-label="할 일 삭제"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                {t.status !== "done" && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => (t.devBrief ? setOpenBrief(openBrief === t.id ? null : t.id) : void makeBrief(t))}
                      disabled={Boolean(busy)}
                      className="rounded-full bg-panel px-3 py-1 text-[11px] font-semibold text-ink-dim hover:text-signal disabled:opacity-40"
                    >
                      {busy === `brief:${t.id}` ? "지시서 쓰는 중…" : t.devBrief ? (openBrief === t.id ? "지시서 접기" : "📝 지시서 보기") : "📝 개발 지시서 만들기 (AI 1회)"}
                    </button>
                    {t.devBrief && canBuild && (!t.build || t.build.stage === "failed" || t.build.stage === "closed") && (
                      <>
                        <button
                          type="button"
                          onClick={() => void launch(t, proTasks.has(t.id))}
                          disabled={Boolean(busy)}
                          className="rounded-full bg-signal px-3 py-1 text-[11px] font-bold text-on-signal disabled:opacity-40"
                        >
                          {busy === `build:${t.id}` ? "시작하는 중…" : t.build ? "🚀 다시 만들게 하기" : "🚀 AI에게 만들게 하기"}
                        </button>
                        <label className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-panel px-2.5 py-1 text-[11px] font-semibold text-ink-dim">
                          <input
                            type="checkbox"
                            checked={proTasks.has(t.id)}
                            onChange={(e) => {
                              const next = new Set(proTasks);
                              if (e.target.checked) next.add(t.id);
                              else next.delete(t.id);
                              setProTasks(next);
                            }}
                            className="h-3.5 w-3.5 accent-[var(--color-signal)]"
                          />
                          ✨ 고급(Opus)
                        </label>
                      </>
                    )}
                    {t.devBrief && (
                      <button
                        type="button"
                        onClick={() => copy(t.id, t.devBrief!)}
                        className="inline-flex items-center gap-1 rounded-full bg-signal/15 px-3 py-1 text-[11px] font-bold text-signal"
                      >
                        {copied === t.id ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                        {copied === t.id ? "복사됨" : "Claude Code용 복사"}
                      </button>
                    )}
                  </div>
                )}
                {t.build && (
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-panel px-3 py-2 text-[11px]">
                    <b className="text-ink">{STAGE_LABEL[t.build.stage]}</b>
                    <a href={t.build.issueUrl} target="_blank" rel="noopener noreferrer" className="text-ink-dim underline hover:text-ink">
                      이슈 #{t.build.issue}
                    </a>
                    {t.build.prUrl && (
                      <a href={t.build.prUrl} target="_blank" rel="noopener noreferrer" className="font-bold text-signal underline">
                        PR #{t.build.prNumber} 보기
                      </a>
                    )}
                    {t.build.previewUrl && t.build.stage !== "merged" && t.build.stage !== "closed" && (
                      <a href={t.build.previewUrl} target="_blank" rel="noopener noreferrer" className="font-bold text-signal underline">
                        👀 미리보기
                      </a>
                    )}
                    {t.build.stage === "ready" && t.build.prNumber && (
                      <button
                        type="button"
                        onClick={() => void approveMerge(t)}
                        disabled={Boolean(busy)}
                        className="rounded-full bg-signal px-3 py-1 font-bold text-on-signal disabled:opacity-40"
                      >
                        {busy === `merge:${t.id}` ? "합치는 중…" : "✅ 합치기 승인"}
                      </button>
                    )}
                    {(t.build.stage === "check_failed" || t.build.stage === "failed") && (t.build.fixes ?? 0) < BUILD_LIMITS.fixesPerBuild && (
                      <button
                        type="button"
                        onClick={() => void askFix(t)}
                        disabled={Boolean(busy)}
                        className="rounded-full bg-amber/20 px-3 py-1 font-bold text-amber disabled:opacity-40"
                      >
                        {busy === `fix:${t.id}` ? "부탁하는 중…" : `🔧 AI에게 고치게 하기${t.build.fixes ? ` (${t.build.fixes}/${BUILD_LIMITS.fixesPerBuild})` : ""}`}
                      </button>
                    )}
                    {t.build.runUrl && (t.build.stage === "failed" || t.build.stage === "working") && (
                      <a href={t.build.runUrl} target="_blank" rel="noopener noreferrer" className="text-ink-dim underline hover:text-ink">
                        실행 기록
                      </a>
                    )}
                    <button type="button" onClick={() => void refresh(t)} className="text-ink-faint hover:text-ink">
                      🔄 확인
                    </button>
                  </div>
                )}
                {t.why && t.status !== "done" && (
                  <details className="mt-2 rounded-xl bg-panel px-3 py-2 text-[11px] text-ink-dim">
                    <summary className="cursor-pointer font-semibold">📋 왜 만드나요 (승인 기준표)</summary>
                    <p className="mt-1 whitespace-pre-wrap">{t.why}</p>
                  </details>
                )}
                {openBrief === t.id && t.devBrief && (
                  <div className="mt-2 rounded-xl bg-panel p-3 text-sm">
                    <Markdown text={t.devBrief} />
                    {(!t.build || t.build.stage === "failed" || t.build.stage === "closed") && (
                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm("지금 기준으로 개발 지시서를 다시 쓸까요? (AI 1회)")) void makeBrief(t);
                        }}
                        disabled={Boolean(busy)}
                        className="mt-2 rounded-full bg-panel-2 px-3 py-1 text-[11px] font-semibold text-ink-dim hover:text-signal disabled:opacity-40"
                      >
                        {busy === `brief:${t.id}` ? "다시 쓰는 중…" : "🔁 지시서 다시 쓰기"}
                      </button>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-[11px] text-ink-faint">
          {canBuild
            ? `🚀 지시서가 있는 할 일은 [AI에게 만들게 하기]로 바로 맡길 수 있어요. 오늘 ${buildCfg!.usedToday}/${buildCfg!.perDay}번 사용.`
            : !work.repo
              ? "🔗 위 [정보 수정]에서 GitHub 저장소를 연결하면 🚀 AI 자동 제작을 쓸 수 있어요."
              : (buildBlock ?? "지시서를 복사해서 Claude Code에 붙여 넣으면 그 저장소에서 작업해요.")}
        </p>
      </section>

      {/* 이력 */}
      <section className="rounded-2xl bg-panel p-4 shadow-soft">
        <h3 className="text-sm font-bold">🕘 이력</h3>
        <ul className="mt-2 space-y-1 text-xs text-ink-dim">
          {work.log.slice(0, 12).map((l, i) => (
            <li key={`${l.at}-${i}`}>
              <span className="text-ink-faint">{new Date(l.at).toLocaleDateString("ko-KR")}</span> {l.text}
            </li>
          ))}
        </ul>
        <button type="button" onClick={onDelete} className="mt-3 text-xs font-semibold text-ink-faint hover:text-alert">
          작업물 지우기
        </button>
      </section>
    </div>
  );
}
