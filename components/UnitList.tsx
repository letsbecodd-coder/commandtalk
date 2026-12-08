"use client";

import type { ReactNode } from "react";
import { MessageSquarePlus, Settings as SettingsIcon } from "lucide-react";
import { toDisplayText } from "@/lib/pr-protocol";
import { hideUnitBlock } from "@/lib/custom-units";
import { hideIdeasBlock } from "@/lib/ideas";
import { formatTime } from "@/lib/format";
import { useUsage } from "@/lib/use-usage";
import { formatUsd, summarize } from "@/lib/usage";
import type { ChatMessage, Settings, Unit } from "@/lib/types";

interface Props {
  /** 보여 줄 톡방 (옛날 팀 모드가 꺼져 있으면 기획·개발·검증 3개) */
  units: Unit[];
  activeId: string | null;
  histories: Record<string, ChatMessage[]>;
  settings: Settings;
  onSelect: (id: string) => void;
  onOpenSettings: () => void;
  /** 불편 메모함 열기 + 아직 안 고친 메모 수 */
  onOpenFeedback: () => void;
  openFeedback: number;
  onOpenCost: () => void;
  onOpenBrief: () => void;
  /** 대표 브리프를 썼는지 */
  briefFilled: boolean;
  /** 진행 중인 프로젝트 수 (옛날 팀 모드의 프로젝트 보드) */
  runningOps: number;
  /** 아이디어 보관함의 새 카드 수 */
  newIdeas: number;
}

export default function UnitList({
  units,
  activeId,
  histories,
  settings,
  onSelect,
  onOpenSettings,
  onOpenFeedback,
  openFeedback,
  onOpenCost,
  onOpenBrief,
  briefFilled,
  runningOps,
  newIdeas,
}: Props) {
  const usage = summarize(useUsage());
  const noKeys = !["anthropic", "openai", "gemini"].some((p) => settings.keys[p as keyof Settings["keys"]]);
  const main = units.filter((u) => !u.legacy && !u.custom);
  const legacy = units.filter((u) => u.legacy || u.custom);

  return (
    <div className="flex h-full min-h-0 flex-col bg-panel/85 backdrop-blur-xl">
      <header className="flex items-center justify-between px-4 pb-2 pt-[max(1rem,env(safe-area-inset-top))]">
        <div className="flex items-center gap-2.5">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-signal/15 text-xl shadow-soft">💬</span>
          <div>
            <h1 className="text-lg font-extrabold tracking-tight">CommandTalk</h1>
            <p className="text-[11px] text-ink-faint">기획 · 개발 · 검증</p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onOpenFeedback}
            className="relative rounded-full p-2.5 text-ink-dim hover:bg-panel-2 hover:text-ink"
            aria-label={`불편 메모함${openFeedback ? ` (${openFeedback}건)` : ""}`}
            title="불편 메모함 (0원)"
          >
            <MessageSquarePlus className="h-5 w-5" />
            {openFeedback > 0 && (
              <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-signal px-1 text-[9px] font-bold text-on-signal">
                {openFeedback > 9 ? "9+" : openFeedback}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="relative rounded-full p-2.5 text-ink-dim hover:bg-panel-2 hover:text-ink"
            aria-label="설정"
          >
            <SettingsIcon className="h-5 w-5" />
            {noKeys && <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-amber ring-2 ring-panel" />}
          </button>
        </div>
      </header>

      {/* 작은 버튼 한 줄 */}
      <nav className="scrollbar-hide flex gap-1.5 overflow-x-auto px-4 pb-3 pt-1 text-xs font-bold" aria-label="바로가기">
        <Chip active={activeId === "ideas"} onClick={() => onSelect("ideas")}>
          💡 아이디어{newIdeas > 0 && <span className="ml-0.5 rounded-full bg-signal px-1.5 text-[10px] text-on-signal">{newIdeas}</span>}
        </Chip>
        <Chip active={activeId === "works"} onClick={() => onSelect("works")}>
          🏗️ 작업물
        </Chip>
        <Chip onClick={onOpenBrief} warn={!briefFilled}>
          📋 브리프{!briefFilled && " ·"}
        </Chip>
        <Chip onClick={onOpenCost} warn={usage.ratio >= 0.8} alert={usage.ratio >= 1}>
          💸 {formatUsd(usage.month)}
          {usage.budget > 0 && <span className="font-semibold opacity-70">/{formatUsd(usage.budget)}</span>}
        </Chip>
        {noKeys && (
          <Chip onClick={onOpenSettings} warn>
            🔑 키 넣기
          </Chip>
        )}
        {settings.showLegacy && (
          <Chip active={activeId === "ops"} onClick={() => onSelect("ops")}>
            🗂️ 프로젝트 보드{runningOps > 0 && " ●"}
          </Chip>
        )}
      </nav>

      <ul className="thin-scroll min-h-0 flex-1 space-y-1 overflow-y-auto px-2 pb-3 md:pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {main.map((unit) => (
          <Row key={unit.id} unit={unit} history={histories[unit.id] ?? []} active={unit.id === activeId} onSelect={onSelect} big />
        ))}
        {legacy.length > 0 && (
          <li className="px-3 pb-1 pt-4 text-[11px] font-bold text-ink-faint">옛날 팀 (기록 보관용)</li>
        )}
        {legacy.map((unit) => (
          <Row key={unit.id} unit={unit} history={histories[unit.id] ?? []} active={unit.id === activeId} onSelect={onSelect} />
        ))}
      </ul>
    </div>
  );
}

function Chip({
  children,
  onClick,
  active,
  warn,
  alert,
}: {
  children: ReactNode;
  onClick: () => void;
  active?: boolean;
  warn?: boolean;
  alert?: boolean;
}) {
  const tone = alert
    ? "bg-alert/15 text-alert"
    : active
      ? "bg-signal text-on-signal shadow-soft"
      : warn
        ? "bg-amber/15 text-amber"
        : "bg-panel-2 text-ink-dim hover:text-ink";
  return (
    <button type="button" onClick={onClick} className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 ${tone}`}>
      {children}
    </button>
  );
}

function Row({
  unit,
  history,
  active,
  onSelect,
  big,
}: {
  unit: Unit;
  history: ChatMessage[];
  active: boolean;
  onSelect: (id: string) => void;
  big?: boolean;
}) {
  const last = history[history.length - 1];
  return (
    <li>
      <button
        type="button"
        onClick={() => onSelect(unit.id)}
        className={`flex w-full items-center gap-3 rounded-2xl px-3 text-left ${big ? "py-3" : "py-2 opacity-80"} ${
          active ? "bg-signal/15 shadow-soft" : "hover:bg-panel-2/70"
        }`}
      >
        <span
          className={`flex shrink-0 items-center justify-center bg-panel-2 shadow-soft ${
            big ? "h-12 w-12 rounded-[1.1rem] text-2xl" : "h-9 w-9 rounded-xl text-lg"
          }`}
        >
          {unit.emoji}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2">
            <span className={`truncate font-bold ${big ? "text-[15px]" : "text-sm"}`}>
              {unit.name}
              {unit.custom && (
                <span className="ml-1.5 rounded-full bg-amber/15 px-1.5 py-0.5 text-[10px] text-amber">신설</span>
              )}
            </span>
            {last && <span className="shrink-0 font-mono text-[10px] text-ink-faint">{formatTime(last.createdAt)}</span>}
          </span>
          <span className="mt-0.5 block truncate text-xs text-ink-dim">
            {last ? hideIdeasBlock(hideUnitBlock(toDisplayText(last.content))) : unit.role}
          </span>
        </span>
      </button>
    </li>
  );
}
