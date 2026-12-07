"use client";

import { MessageSquarePlus, Palette, Settings as SettingsIcon } from "lucide-react";
import { THEMES, type ThemeId } from "@/lib/theme";
import { toDisplayText } from "@/lib/pr-protocol";
import { hideUnitBlock } from "@/lib/custom-units";
import { getModel, resolveModelId } from "@/lib/models";
import { formatTime } from "@/lib/format";
import { useUsage } from "@/lib/use-usage";
import { formatUsd, summarize } from "@/lib/usage";
import type { ChatMessage, Settings, Unit } from "@/lib/types";

interface Props {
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
  /** 진행 중인 프로젝트 수 (프로젝트 보드 배지) */
  runningOps: number;
  theme: ThemeId;
  onThemeChange: (id: ThemeId) => void;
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
  theme,
  onThemeChange,
}: Props) {
  const usage = summarize(useUsage());
  const keyCount = Object.values(settings.keys).filter(Boolean).length;
  const themeIndex = Math.max(0, THEMES.findIndex((t) => t.id === theme));
  const nextTheme = THEMES[(themeIndex + 1) % THEMES.length];

  return (
    <div className="flex h-full min-h-0 flex-col bg-panel/85 backdrop-blur-xl">
      <header className="flex items-center justify-between px-4 pb-2 pt-[max(1rem,env(safe-area-inset-top))]">
        <div className="flex items-center gap-2.5">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-signal/15 text-xl shadow-soft">
            💬
          </span>
          <div>
            <h1 className="text-lg font-extrabold tracking-tight">CommandTalk</h1>
            <p className="text-[11px] text-ink-faint">말랑한 나만의 AI 회사</p>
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
            onClick={() => onThemeChange(nextTheme.id)}
            className="rounded-full p-2.5 text-ink-dim hover:bg-panel-2 hover:text-ink"
            aria-label={`테마 바꾸기 (다음: ${nextTheme.name})`}
            title={`${THEMES[themeIndex].emoji} ${THEMES[themeIndex].name} → ${nextTheme.emoji} ${nextTheme.name}`}
          >
            <Palette className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="relative rounded-full p-2.5 text-ink-dim hover:bg-panel-2 hover:text-ink"
            aria-label="설정"
          >
            <SettingsIcon className="h-5 w-5" />
            {keyCount === 0 && (
              <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-amber ring-2 ring-panel" />
            )}
          </button>
        </div>
      </header>

      <div className="flex items-center gap-1.5 px-4 pb-2 pt-1 text-[11px] font-semibold">
        <span className="rounded-full bg-panel-2 px-2.5 py-1 text-ink-dim">팀 {units.length}</span>
        <span
          className={`rounded-full px-2.5 py-1 ${
            keyCount ? "bg-signal/15 text-signal" : "bg-amber/15 text-amber"
          }`}
        >
          {keyCount ? `🔑 키 ${keyCount}/5` : "🔑 키를 넣어 주세요"}
        </span>
        <button
          type="button"
          onClick={onOpenCost}
          className={`rounded-full px-2.5 py-1 ${
            usage.ratio >= 1
              ? "bg-alert/15 text-alert"
              : usage.ratio >= 0.8
                ? "bg-amber/15 text-amber"
                : "bg-panel-2 text-ink-dim hover:text-ink"
          }`}
          aria-label="AI 비용 보기"
        >
          💸 이번 달 {formatUsd(usage.month)}
          {usage.budget > 0 && ` / ${formatUsd(usage.budget)}`}
        </button>
      </div>

      <ul className="thin-scroll min-h-0 flex-1 space-y-1 overflow-y-auto px-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <li>
          <button
            type="button"
            onClick={() => onSelect("ops")}
            className={`mb-1 flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left ${
              activeId === "ops" ? "bg-signal/15 shadow-soft" : "bg-signal/5 hover:bg-signal/10"
            }`}
          >
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[1.1rem] bg-signal/15 text-2xl shadow-soft">
              🗂️
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5 text-sm font-bold">
                프로젝트 보드
                {runningOps > 0 && (
                  <span className="animate-pulse rounded-full bg-signal px-1.5 py-0.5 text-[10px] text-on-signal">수행 중</span>
                )}
              </span>
              <span className="mt-0.5 block truncate text-xs text-ink-dim">목표 하나로 여러 팀 동시 투입 → 기획실장 종합 보고</span>
            </span>
          </button>
        </li>
        <li>
          <button
            type="button"
            onClick={() => onSelect("works")}
            className={`mb-1 flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left ${
              activeId === "works" ? "bg-signal/15 shadow-soft" : "bg-signal/5 hover:bg-signal/10"
            }`}
          >
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[1.1rem] bg-signal/15 text-2xl shadow-soft">
              🏗️
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-bold">빌더 콘솔</span>
              <span className="mt-0.5 block truncate text-xs text-ink-dim">내 작업물 모아 보기 → 더 키우기 → 개발 지시서</span>
            </span>
          </button>
        </li>
        <li>
          <button
            type="button"
            onClick={onOpenBrief}
            className="mb-1 flex w-full items-center gap-3 rounded-2xl px-3 py-2 text-left hover:bg-panel-2/70"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[1rem] bg-panel-2 text-xl shadow-soft">
              📋
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-bold">대표 브리프</span>
              <span className={`block truncate text-xs ${briefFilled ? "text-ink-dim" : "font-semibold text-amber"}`}>
                {briefFilled ? "모든 팀이 참고하는 대표님 소개·목표" : "아직 비어 있어요 — 한 번 적어 두면 모든 팀이 참고해요"}
              </span>
            </span>
          </button>
        </li>
        {units.map((unit) => {
          const history = histories[unit.id] ?? [];
          const last = history[history.length - 1];
          const model = getModel(resolveModelId(unit, settings));
          const active = unit.id === activeId;

          return (
            <li key={unit.id}>
              <button
                type="button"
                onClick={() => onSelect(unit.id)}
                className={`flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left ${
                  active ? "bg-signal/15 shadow-soft" : "hover:bg-panel-2/70"
                }`}
              >
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[1.1rem] bg-panel-2 text-2xl shadow-soft">
                  {unit.emoji}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-sm font-bold">
                      <span className="mr-1 text-signal">
                        #{unit.number}
                      </span>
                      {unit.name}
                      {unit.custom && (
                        <span className="ml-1.5 rounded-full bg-amber/15 px-1.5 py-0.5 text-[10px] text-amber">
                          신설
                        </span>
                      )}
                    </span>
                    {last && (
                      <span className="shrink-0 font-mono text-[10px] text-ink-faint">
                        {formatTime(last.createdAt)}
                      </span>
                    )}
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-ink-dim">
                    {last ? hideUnitBlock(toDisplayText(last.content)) : unit.role}
                  </span>
                  <span className="mt-0.5 block text-[10px] text-ink-faint">
                    {model?.label}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
