"use client";

import { useMemo } from "react";
import { Search, UserPlus } from "lucide-react";
import { createCustomUnit, parseUnitProposal } from "@/lib/custom-units";
import { TIER_LABEL } from "@/lib/models";
import type { ChatMessage, Unit } from "@/lib/types";

/** 참모장의 신규 부대 설계안 → 지휘관 승인 → 톡방 생성 */
export default function UnitCreationCard({
  message,
  units,
  onCreate,
  onDismiss,
  onOpen,
}: {
  message: ChatMessage;
  units: Unit[];
  onCreate: (unit: Unit) => void;
  onDismiss: () => void;
  onOpen: (unitId: string) => void;
}) {
  const proposal = useMemo(() => parseUnitProposal(message.content), [message.content]);
  const state = message.meta?.unitProposal;
  if (!proposal || !state) return null;

  const created = state.status === "created" ? units.find((u) => u.id === state.unitId) : undefined;
  const nextNumber = Math.max(0, ...units.map((u) => u.number)) + 1;

  return (
    <div className="ml-10 max-w-md rounded-lg border border-signal/40 bg-signal/5 p-3 text-xs">
      <p className="flex items-center gap-1.5 font-semibold text-signal">
        <UserPlus className="h-4 w-4" /> 신규 부대 창설 승인 요청
      </p>

      <div className="mt-2 flex items-center gap-2.5">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-line bg-panel-2 text-xl">
          {proposal.emoji}
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-ink">
            <span className="mr-1 font-mono text-signal">#{created?.number ?? nextNumber}</span>
            {proposal.name}
          </p>
          <p className="truncate text-ink-dim">{proposal.role}</p>
        </div>
      </div>

      <p className="mt-2 flex flex-wrap gap-x-3 font-mono text-[11px] text-ink-faint">
        <span>모델 {TIER_LABEL[proposal.tier]}</span>
        {proposal.search && (
          <span className="inline-flex items-center gap-0.5">
            <Search className="h-3 w-3" /> 웹 검색
          </span>
        )}
      </p>
      {proposal.quickActions.length > 0 && (
        <p className="mt-1.5 flex flex-wrap gap-1">
          {proposal.quickActions.map((a) => (
            <span key={a} className="rounded-full border border-line px-2 py-0.5 text-[11px] text-ink-dim">
              {a}
            </span>
          ))}
        </p>
      )}
      <details className="mt-2">
        <summary className="cursor-pointer select-none text-[11px] text-ink-faint hover:text-ink">
          부대 지침(시스템 프롬프트) 보기
        </summary>
        <p className="mt-1 whitespace-pre-wrap rounded border border-line bg-void/60 p-2 text-[11px] leading-relaxed text-ink-dim">
          {proposal.systemPrompt}
        </p>
      </details>

      {state.status === "created" ? (
        created ? (
          <button
            type="button"
            onClick={() => onOpen(created.id)}
            className="mt-3 w-full rounded-md border border-signal/50 py-1.5 font-semibold text-signal hover:bg-signal/10"
          >
            {created.emoji} 톡방 열기
          </button>
        ) : (
          <p className="mt-3 text-center text-ink-faint">해산된 부대예요.</p>
        )
      ) : state.status === "dismissed" ? (
        <p className="mt-3 text-center text-ink-faint">보류함</p>
      ) : (
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            onClick={onDismiss}
            className="flex-1 rounded-md border border-line py-1.5 text-ink-dim hover:text-ink"
          >
            보류
          </button>
          <button
            type="button"
            onClick={() => onCreate(createCustomUnit(proposal, units))}
            className="flex-[2] rounded-md bg-signal py-1.5 font-semibold text-on-signal hover:brightness-110"
          >
            창설 승인
          </button>
        </div>
      )}
    </div>
  );
}
