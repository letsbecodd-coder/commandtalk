"use client";

import { useState } from "react";
import { ArrowLeft, Cloud, CloudOff, Flag, Menu, RefreshCw, Square, Trash2 } from "lucide-react";
import { formatCostKrw, formatTime } from "@/lib/format";
import { getModel, PROVIDER_LABEL, resolveModelId } from "@/lib/models";
import {
  isActive,
  OP_LIMITS,
  OP_STATUS_LABEL,
  TASK_STATUS_LABEL,
  type Operation,
  type OpTask,
  type TaskStatus,
} from "@/lib/operations";
import type { BoardStatus } from "@/lib/use-operations";
import Markdown from "./Markdown";
import type { Settings, Unit } from "@/lib/types";

const EXAMPLES = [
  "이번 주 AI 트렌드 조사해서 쇼츠 대본 3개까지 만들어줘",
  "요즘 금리·환율 흐름 보고 내 저축 계획 점검해줘",
  "새 숏폼 아이디어 하나 정하고 약점까지 검토해줘",
];

/** 공유 보드에서 온 데이터일 수 있으니 http(s) 링크만 */
function safeHref(url: string): string | undefined {
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : undefined;
  } catch {
    return undefined;
  }
}

const TASK_CHIP: Record<TaskStatus, string> = {
  pending: "bg-panel-2 text-ink-faint",
  working: "bg-signal/15 text-signal animate-pulse",
  reported: "bg-accent/20 text-ink",
  approved: "bg-signal/20 text-signal",
  rejected: "bg-amber/20 text-amber",
  failed: "bg-alert/15 text-alert",
};

interface Props {
  units: Unit[];
  settings: Settings;
  operations: Operation[];
  runningId: string | null;
  boardStatus: BoardStatus;
  boardConfigured: boolean;
  onStart: (objective: string) => string | null;
  onStop: () => void;
  onRemove: (id: string) => void;
  onRefresh: () => void;
  onOpenDrawer: () => void;
  onOpenSettings: () => void;
}

export default function OperationBoard(props: Props) {
  const { operations, runningId, onOpenDrawer } = props;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = operations.find((o) => o.id === selectedId) ?? null;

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
        {selected && (
          <button
            type="button"
            onClick={() => setSelectedId(null)}
            className="rounded-full p-2 text-ink-dim hover:bg-panel-2 hover:text-ink"
            aria-label="프로젝트 목록으로"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
        )}
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[0.9rem] bg-signal/15 text-xl shadow-soft">
          🗂️
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[15px] font-extrabold">{selected ? selected.title : "프로젝트 보드"}</h2>
          <BoardLine {...props} />
        </div>
        {props.boardConfigured && (
          <button
            type="button"
            onClick={props.onRefresh}
            className="rounded-full p-2.5 text-ink-faint hover:bg-panel-2 hover:text-ink"
            aria-label="공유 보드 새로고침"
          >
            <RefreshCw className={`h-4 w-4 ${props.boardStatus.state === "loading" ? "animate-spin" : ""}`} />
          </button>
        )}
      </header>

      <div className="thin-scroll min-h-0 flex-1 overflow-y-auto pb-4 md:pb-[max(1rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto flex max-w-3xl flex-col gap-3 px-3 py-4 md:px-6">
          {selected ? (
            <OperationDetail
              op={selected}
              running={selected.id === runningId}
              onStop={props.onStop}
              onRemove={() => {
                if (window.confirm(`'${selected.title}' 프로젝트 기록을 삭제할까요?`)) {
                  props.onRemove(selected.id);
                  setSelectedId(null);
                }
              }}
            />
          ) : (
            <>
              <Composer {...props} onStarted={setSelectedId} />
              {operations.length > 0 && (
                <h3 className="ml-1 mt-2 text-xs font-bold text-ink-dim">지난 프로젝트 {operations.length}건</h3>
              )}
              {operations.map((op) => (
                <OperationCard key={op.id} op={op} onOpen={() => setSelectedId(op.id)} />
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function BoardLine({ boardStatus, boardConfigured }: Props) {
  if (!boardConfigured) {
    return (
      <p className="flex items-center gap-1 text-[10px] font-semibold text-ink-faint">
        <CloudOff className="h-3 w-3" /> 이 브라우저에만 저장 · 설정에서 공유 보드 연결
      </p>
    );
  }
  if (boardStatus.state === "error") {
    return <p className="truncate text-[10px] font-semibold text-alert">⚠ {boardStatus.message}</p>;
  }
  return (
    <p className="flex items-center gap-1 text-[10px] font-semibold text-signal">
      <Cloud className="h-3 w-3" /> 공유 보드 연결됨
      {boardStatus.state === "ok" && <span className="text-ink-faint">· {formatTime(boardStatus.at)} 동기화</span>}
    </p>
  );
}

function Composer({
  units,
  settings,
  runningId,
  onStart,
  onStarted,
  onOpenSettings,
}: Props & { onStarted: (id: string) => void }) {
  const [text, setText] = useState("");
  const missing = ["router", "chief"]
    .map((id) => units.find((u) => u.id === id))
    .filter((u): u is Unit => Boolean(u))
    .map((u) => ({ unit: u, model: getModel(resolveModelId(u, settings)) }))
    .filter(({ model }) => model && !settings.keys[model.provider]);

  function submit(objective: string) {
    const value = objective.trim();
    if (!value || runningId) return;
    const id = onStart(value);
    if (id) {
      setText("");
      onStarted(id);
    }
  }

  return (
    <section className="animate-pop rounded-3xl bg-panel p-4 shadow-soft">
      <h3 className="text-base font-extrabold">🗂️ 새 프로젝트</h3>
      <p className="mt-1 text-xs leading-relaxed text-ink-dim">
        목표만 적으면 📨 비서실이 팀을 배정하고, 팀들이 동시에 일한 뒤 👔 기획실장이 검토(피드백 최대{" "}
        {OP_LIMITS.maxFeedbackRounds}회)해서 종합 보고를 올려요.
      </p>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={3}
        maxLength={OP_LIMITS.objectiveChars}
        placeholder="예: 이번 주 AI 트렌드 조사해서 쇼츠 대본 3개까지 만들어줘"
        className="mt-3 w-full resize-none rounded-2xl border-2 border-transparent bg-void px-4 py-3 text-base text-ink placeholder:text-ink-faint focus:border-signal/50 focus:outline-none md:text-sm"
      />
      <div className="scrollbar-hide -mx-4 mt-2 flex gap-1.5 overflow-x-auto px-4">
        {EXAMPLES.map((ex) => (
          <button
            key={ex}
            type="button"
            onClick={() => setText(ex)}
            className="shrink-0 whitespace-nowrap rounded-full bg-panel-2 px-3 py-1.5 text-[11px] font-semibold text-ink-dim hover:text-ink"
          >
            {ex}
          </button>
        ))}
      </div>
      {missing.length > 0 && (
        <p className="mt-3 rounded-2xl bg-amber/15 px-3 py-2 text-xs font-semibold text-amber">
          🔑 {missing.map(({ unit, model }) => `${unit.callsign}(${PROVIDER_LABEL[model!.provider]})`).join(", ")} 키가
          없어요.{" "}
          <button type="button" onClick={onOpenSettings} className="underline">
            설정 열기
          </button>
        </p>
      )}
      <div className="mt-3 flex items-center justify-between gap-2">
        <span className="text-[11px] text-ink-faint">호출 상한 {settings.opCallLimit || 20}회 (모델 + 검색)</span>
        <button
          type="button"
          onClick={() => submit(text)}
          disabled={!text.trim() || Boolean(runningId)}
          className="flex items-center gap-1.5 rounded-full bg-signal px-5 py-2.5 text-sm font-bold text-on-signal shadow-soft hover:brightness-105 disabled:bg-panel-2 disabled:text-ink-faint disabled:shadow-none"
        >
          <Flag className="h-4 w-4" />
          {runningId ? "다른 프로젝트 수행 중" : "프로젝트 시작"}
        </button>
      </div>
    </section>
  );
}

function StatusChip({ op }: { op: Operation }) {
  const tone =
    op.status === "done"
      ? "bg-signal/20 text-signal"
      : op.status === "failed"
        ? "bg-alert/15 text-alert"
        : op.status === "stopped"
          ? "bg-panel-2 text-ink-faint"
          : "bg-accent/20 text-ink animate-pulse";
  return <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold ${tone}`}>{OP_STATUS_LABEL[op.status]}</span>;
}

function OperationCard({ op, onOpen }: { op: Operation; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="animate-pop flex w-full flex-col gap-2 rounded-3xl bg-panel/80 p-4 text-left shadow-soft hover:bg-panel"
    >
      <span className="flex w-full items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-sm font-extrabold">{op.title}</span>
        <StatusChip op={op} />
      </span>
      <span className="line-clamp-2 text-xs text-ink-dim">{op.finalReport?.split("\n").find((l) => l.trim()) ?? op.objective}</span>
      <span className="flex flex-wrap items-center gap-1 text-[10px] text-ink-faint">
        {op.tasks.map((t) => (
          <span key={t.unitId} className="rounded-full bg-panel-2 px-2 py-0.5">
            {t.emoji} {t.unitLabel}
          </span>
        ))}
        <span className="ml-auto">
          {formatTime(op.createdAt)} · 호출 {op.calls}/{op.callLimit}
          {op.costUsd > 0 ? ` · ${formatCostKrw(op.costUsd)}` : ""}
        </span>
      </span>
    </button>
  );
}

function OperationDetail({
  op,
  running,
  onStop,
  onRemove,
}: {
  op: Operation;
  running: boolean;
  onStop: () => void;
  onRemove: () => void;
}) {
  return (
    <>
      <section className="animate-pop rounded-3xl bg-panel p-4 shadow-soft">
        <div className="flex items-center gap-2">
          <StatusChip op={op} />
          <span className="text-[11px] text-ink-faint">
            호출 {op.calls}/{op.callLimit} · 검토 {op.reviewRounds}회
            {op.costUsd > 0 ? ` · ${formatCostKrw(op.costUsd)}` : ""}
          </span>
          <span className="ml-auto flex gap-1">
            {running ? (
              <button
                type="button"
                onClick={onStop}
                className="flex items-center gap-1 rounded-full bg-alert/15 px-3 py-1.5 text-xs font-bold text-alert hover:bg-alert/25"
              >
                <Square className="h-3 w-3" fill="currentColor" /> 중단
              </button>
            ) : (
              !isActive(op) && (
                <button
                  type="button"
                  onClick={onRemove}
                  className="rounded-full p-2 text-ink-faint hover:bg-alert/10 hover:text-alert"
                  aria-label="프로젝트 기록 삭제"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )
            )}
          </span>
        </div>
        <p className="mt-3 whitespace-pre-wrap text-sm text-ink-dim">
          <span className="font-bold text-ink">목표 </span>
          {op.objective}
        </p>
        {op.error && <p className="mt-2 rounded-2xl bg-alert/10 px-3 py-2 text-xs font-semibold text-alert">{op.error}</p>}
      </section>

      {op.finalReport !== undefined && (
        <section className="animate-pop rounded-3xl bg-signal/10 p-4 shadow-soft ring-2 ring-signal/30">
          <h3 className="text-sm font-extrabold">👔 기획실장 종합 보고</h3>
          <div className="mt-2 text-sm leading-relaxed">
            {op.finalReport ? <Markdown text={op.finalReport} /> : <span className="animate-pulse text-xs text-ink-dim">작성 중…</span>}
            {op.status === "reporting" && op.finalReport && (
              <span className="ml-1 inline-block h-2 w-2 animate-bounce rounded-full bg-signal align-middle" />
            )}
          </div>
        </section>
      )}

      {op.tasks.map((t) => (
        <TaskCard key={t.unitId} task={t} />
      ))}

      {op.log.length > 0 && (
        <details className="rounded-3xl bg-panel/60 px-4 py-3 text-xs" open={isActive(op)}>
          <summary className="cursor-pointer select-none font-bold text-ink-dim">프로젝트 기록 {op.log.length}</summary>
          <ol className="mt-2 space-y-1">
            {op.log.map((l, i) => (
              <li key={i} className="flex gap-2">
                <span className="shrink-0 text-ink-faint">{formatTime(l.at)}</span>
                <span className="text-ink-dim">{l.text}</span>
              </li>
            ))}
          </ol>
        </details>
      )}
    </>
  );
}

function TaskCard({ task }: { task: OpTask }) {
  return (
    <section className="animate-pop rounded-3xl bg-panel/80 p-4 shadow-soft">
      <div className="flex items-center gap-2.5">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[0.9rem] bg-panel-2 text-xl">
          {task.emoji}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-extrabold">{task.unitLabel}</p>
          <p className="text-xs text-ink-dim">{task.task}</p>
        </div>
        <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold ${TASK_CHIP[task.status]}`}>
          {TASK_STATUS_LABEL[task.status]}
        </span>
      </div>

      <div className="mt-3 space-y-2">
        {task.attempts.map((a, i) => {
          const last = i === task.attempts.length - 1;
          return (
            <div key={i} className="space-y-1.5">
              <details open={last} className="rounded-2xl bg-void/60 text-sm">
                <summary className="cursor-pointer select-none px-3 py-2 text-[11px] font-bold text-ink-dim">
                  {a.round === 0 ? "📄 첫 보고" : `📝 ${a.round}차 수정본`}
                  {a.sources?.length ? ` · 🔎 출처 ${a.sources.length}건` : ""}
                  {a.sourcesMissing && <span className="text-alert"> · ⚠ 출처 없음</span>}
                </summary>
                <div className="px-3 pb-3 leading-relaxed">
                  {a.report ? <Markdown text={a.report} /> : a.error ? null : <span className="animate-pulse text-xs text-ink-dim">작성 중…</span>}
                  {a.error && <span className="text-xs font-semibold text-alert">⚠ {a.error}</span>}
                  {a.sources && a.sources.length > 0 && (
                    <ol className="mt-2 space-y-0.5 text-[11px]">
                      {a.sources.map((s, n) => (
                        <li key={s.url} className="truncate">
                          <span className="text-signal">[{n + 1}]</span>{" "}
                          <a href={safeHref(s.url)} target="_blank" rel="noopener noreferrer" className="text-ink-dim hover:underline">
                            {s.title}
                          </a>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              </details>
              {a.verdict && (
                <p
                  className={`ml-4 rounded-2xl rounded-tl-md px-3 py-2 text-xs font-semibold ${
                    a.verdict === "approve" ? "bg-signal/10 text-signal" : "bg-amber/15 text-amber"
                  }`}
                >
                  👔 {a.verdict === "approve" ? "승인" : "반려"}
                  {a.feedback ? ` — ${a.feedback}` : ""}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
