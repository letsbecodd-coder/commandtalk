"use client";

import { useEffect, useRef } from "react";
import { ArrowLeft, GitPullRequest, Search, Trash2 } from "lucide-react";
import MessageBubble from "./MessageBubble";
import ChatInput from "./ChatInput";
import AssetDashboard from "./AssetDashboard";
import { getModel, PROVIDER_LABEL, resolveModelId } from "@/lib/models";
import type { ChatMessage, Settings, Unit } from "@/lib/types";

interface Props {
  unit: Unit;
  messages: ChatMessage[];
  settings: Settings;
  onBack: () => void;
  onSend: (message: ChatMessage) => void;
  onClear: () => void;
}

export default function ChatRoom({
  unit,
  messages,
  settings,
  onBack,
  onSend,
  onClear,
}: Props) {
  const model = getModel(resolveModelId(unit, settings));
  const hasKey = model ? Boolean(settings.keys[model.provider]) : false;
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [messages.length]);

  function handleSend(text: string) {
    onSend({
      id: crypto.randomUUID(),
      role: "user",
      content: text,
      createdAt: Date.now(),
    });
    // 1단계: API 연동 전이라 수신 확인만 표시해요. 2단계에서 /api/chat 스트리밍으로 교체.
    onSend({
      id: crypto.randomUUID(),
      role: "system",
      content: `📡 ${unit.callsign} 수신 확인. 응답 기능은 2단계(API 연동)에서 활성화됩니다.`,
      createdAt: Date.now(),
    });
  }

  function handleClear() {
    if (window.confirm(`${unit.callsign} 대화 기록을 모두 삭제할까요?`)) {
      onClear();
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex items-center gap-2 border-b border-line bg-panel/90 px-2 pb-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] backdrop-blur md:px-4">
        <button
          type="button"
          onClick={onBack}
          className="rounded-md p-2 text-ink-dim transition hover:bg-panel-2 hover:text-ink md:hidden"
          aria-label="부대 목록으로"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <span className="text-2xl leading-none">{unit.emoji}</span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm font-semibold">
            <span className="mr-1 font-mono text-signal">#{unit.number}</span>
            {unit.name}
          </h2>
          <p className="flex flex-wrap items-center gap-x-2 font-mono text-[10px] text-ink-faint">
            <span>
              {model ? `${PROVIDER_LABEL[model.provider]} · ${model.label}` : "모델 미지정"}
            </span>
            {!hasKey && <span className="text-amber">● 키 없음</span>}
            {unit.tools.includes("search") && (
              <span className="inline-flex items-center gap-0.5">
                <Search className="h-3 w-3" /> 검색
              </span>
            )}
            {unit.tools.includes("github") && (
              <span className="inline-flex items-center gap-0.5">
                <GitPullRequest className="h-3 w-3" /> GitHub
              </span>
            )}
            {unit.requiresSources && <span>출처 필수</span>}
          </p>
        </div>
        <button
          type="button"
          onClick={handleClear}
          disabled={messages.length === 0}
          className="rounded-md p-2 text-ink-faint transition hover:bg-panel-2 hover:text-alert disabled:pointer-events-none disabled:opacity-30"
          aria-label="대화 기록 삭제"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </header>

      <div className="thin-scroll min-h-0 flex-1 overflow-y-auto">
        {unit.panel === "assets" && <AssetDashboard />}

        <div className="mx-auto flex max-w-3xl flex-col gap-3 px-3 py-4 md:px-6">
          {unit.financeDisclaimer && (
            <p className="self-center rounded-full border border-amber/30 bg-amber/5 px-3 py-1 text-[11px] text-amber">
              투자·자산 관련 답변은 참고용이에요. 최종 결정은 지휘관이 합니다.
            </p>
          )}
          {messages.length === 0 ? (
            <p className="py-10 text-center text-sm text-ink-faint">
              {unit.role}
              <br />
              <span className="text-xs">첫 명령을 하달하세요.</span>
            </p>
          ) : (
            messages.map((m) => <MessageBubble key={m.id} message={m} unit={unit} />)
          )}
          <div ref={bottomRef} />
        </div>
      </div>

      <ChatInput placeholder={`${unit.callsign}에 명령 하달…`} onSend={handleSend} />
    </div>
  );
}
