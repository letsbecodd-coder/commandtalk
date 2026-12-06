"use client";

import { Settings as SettingsIcon, Shield } from "lucide-react";
import { toDisplayText } from "@/lib/pr-protocol";
import { hideUnitBlock } from "@/lib/custom-units";
import { getModel, resolveModelId } from "@/lib/models";
import { formatTime } from "@/lib/format";
import type { ChatMessage, Settings, Unit } from "@/lib/types";

interface Props {
  units: Unit[];
  activeId: string | null;
  histories: Record<string, ChatMessage[]>;
  settings: Settings;
  onSelect: (id: string) => void;
  onOpenSettings: () => void;
}

export default function UnitList({
  units,
  activeId,
  histories,
  settings,
  onSelect,
  onOpenSettings,
}: Props) {
  const keyCount = Object.values(settings.keys).filter(Boolean).length;

  return (
    <div className="flex h-full min-h-0 flex-col bg-panel/80 backdrop-blur">
      <header className="flex items-center justify-between border-b border-line px-4 pb-3 pt-[max(1rem,env(safe-area-inset-top))]">
        <div className="flex items-center gap-2.5">
          <Shield className="h-5 w-5 text-signal" strokeWidth={2} />
          <div>
            <h1 className="text-base font-semibold tracking-tight">
              CommandTalk
            </h1>
            <p className="font-mono text-[10px] tracking-[0.25em] text-ink-faint">
              AI 부대 지휘 본부
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenSettings}
          className="relative rounded-md p-2 text-ink-dim transition hover:bg-panel-2 hover:text-ink"
          aria-label="설정"
        >
          <SettingsIcon className="h-5 w-5" />
          {keyCount === 0 && (
            <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-amber" />
          )}
        </button>
      </header>

      <div className="flex items-center justify-between px-4 py-2 font-mono text-[10px] tracking-widest text-ink-faint">
        <span>편제 부대 {units.length}</span>
        <span className={keyCount ? "text-signal" : "text-amber"}>
          ● API 키 {keyCount}/5
        </span>
      </div>

      <ul className="thin-scroll min-h-0 flex-1 overflow-y-auto pb-[env(safe-area-inset-bottom)]">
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
                className={`flex w-full items-center gap-3 border-l-2 px-4 py-3 text-left transition ${
                  active
                    ? "border-signal bg-signal/10"
                    : "border-transparent hover:bg-panel-2"
                }`}
              >
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-line bg-panel-2 text-xl">
                  {unit.emoji}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-sm font-medium">
                      <span className="mr-1 font-mono text-signal">
                        #{unit.number}
                      </span>
                      {unit.name}
                      {unit.custom && (
                        <span className="ml-1.5 rounded border border-amber/40 px-1 font-mono text-[9px] text-amber">
                          창설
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
                  <span className="mt-1 block font-mono text-[10px] text-ink-faint">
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
