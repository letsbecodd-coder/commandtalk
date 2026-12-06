"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, GitPullRequest, Search, Trash2 } from "lucide-react";
import MessageBubble from "./MessageBubble";
import ChatInput from "./ChatInput";
import AssetDashboard from "./AssetDashboard";
import PerformanceBoard from "./PerformanceBoard";
import PrApprovalCard from "./PrApprovalCard";
import { estimateCostUsd, getModel, PROVIDER_LABEL, resolveModelId } from "@/lib/models";
import { hasCitations, searchWeb, streamChat } from "@/lib/chat-client";
import { LIMITS, type ChatStreamEvent } from "@/lib/chat-protocol";
import { buildSearchContext, type SearchSource } from "@/lib/search-protocol";
import { DEFAULT_ASSETS, STORAGE_KEYS, readJSON } from "@/lib/storage";
import { formatWon } from "@/lib/format";
import { buildPerformanceContext } from "@/lib/performance";
import { parsePrProposal } from "@/lib/pr-protocol";
import type { AssetState, ChatMessage, PerformanceItem, Settings, Unit } from "@/lib/types";

function systemMessage(content: string): ChatMessage {
  return { id: crypto.randomUUID(), role: "system", content, createdAt: Date.now() };
}

/** 방별 추가 맥락: 재무관은 잔고, 분석관은 성과 보드, 공병대는 대상 저장소 */
function buildContext(unit: Unit, settings: Settings): string | undefined {
  if (unit.panel === "performance") {
    return buildPerformanceContext(readJSON<PerformanceItem[]>(STORAGE_KEYS.performance, []));
  }
  if (unit.tools.includes("github")) {
    return settings.githubRepo
      ? `[PR 대상 저장소] ${settings.githubRepo}`
      : "[PR 대상 저장소] 아직 설정되지 않음. PR 형식으로 제안은 하되, 지휘관에게 설정에서 저장소를 입력하라고 안내하세요.";
  }
  if (unit.panel !== "assets") return undefined;
  const assets = readJSON<AssetState>(STORAGE_KEYS.assets, DEFAULT_ASSETS);
  const total = assets.accounts.reduce((s, a) => s + a.balance, 0);
  const pct = assets.target > 0 ? ((total / assets.target) * 100).toFixed(1) : "0";
  const lines = assets.accounts.map((a) => `- ${a.name}: ${formatWon(a.balance)}`);
  return [
    "[지휘관이 입력한 현재 잔고]",
    `목표: ${formatWon(assets.target)}`,
    ...lines,
    `합계: ${formatWon(total)} (달성률 ${pct}%)`,
  ].join("\n");
}

interface Props {
  unit: Unit;
  messages: ChatMessage[];
  settings: Settings;
  onBack: () => void;
  onSend: (message: ChatMessage) => void;
  onUpdate: (messageId: string, patch: (m: ChatMessage) => ChatMessage) => void;
  onClear: () => void;
}

export default function ChatRoom({
  unit,
  messages,
  settings,
  onBack,
  onSend,
  onUpdate,
  onClear,
}: Props) {
  const model = getModel(resolveModelId(unit, settings));
  const hasKey = model ? Boolean(settings.keys[model.provider]) : false;
  const bottomRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [streaming, setStreaming] = useState<{
    text: string;
    startedAt: number;
    status?: string;
  } | null>(null);
  const canSearch = unit.tools.includes("search");
  const [searchOn, setSearchOn] = useState(canSearch);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [messages.length, streaming?.text]);

  // 방을 떠나면 진행 중인 응답을 중단 (받은 부분까지는 저장돼요)
  useEffect(() => () => abortRef.current?.abort(), []);

  async function handleSend(text: string) {
    const userMessage: ChatMessage = {
      id: crypto.randomUUID(),
      role: "user",
      content: text,
      createdAt: Date.now(),
    };
    onSend(userMessage);

    if (!model) return;
    const apiKey = settings.keys[model.provider];
    if (!apiKey) {
      onSend(systemMessage(`🔑 ${PROVIDER_LABEL[model.provider]} API 키가 없어요. ⚙️ 설정에서 입력하세요.`));
      return;
    }

    const history = [...messages, userMessage]
      .filter((m) => m.role !== "system")
      .slice(-LIMITS.historyMessages)
      .map((m) => ({ role: m.role as "user" | "assistant", content: m.content }));

    const controller = new AbortController();
    abortRef.current = controller;
    const startedAt = Date.now();

    // 1) 검색 부대: 먼저 웹을 검색해서 근거 자료를 모아요
    let sources: SearchSource[] | undefined;
    let searchContext: string | undefined;
    if (canSearch && searchOn) {
      const searchKey = settings.keys.search;
      if (!searchKey) {
        onSend(systemMessage("🔍 검색 API 키가 없어 검색 없이 답변해요. ⚙️ 설정에서 입력하세요."));
      } else {
        setStreaming({ text: "", startedAt, status: `🔍 검색 중: ${text.slice(0, 40)}` });
        try {
          const result = await searchWeb({ query: text }, searchKey, controller.signal);
          if (result.sources.length) {
            sources = result.sources;
            searchContext = buildSearchContext(result);
          } else {
            onSend(systemMessage("🔍 검색 결과가 없어 검색 없이 답변해요."));
          }
        } catch (err) {
          if (controller.signal.aborted) {
            if (abortRef.current === controller) abortRef.current = null;
            setStreaming(null);
            onSend(systemMessage("⏹ 응답을 중단했어요."));
            return;
          }
          onSend(systemMessage(`⚠️ 검색 실패: ${err instanceof Error ? err.message : "알 수 없는 오류"} — 검색 없이 답변해요.`));
        }
      }
    }

    // 2) 모델 응답 스트리밍
    setStreaming({ text: "", startedAt });
    const context = [buildContext(unit, settings), searchContext].filter(Boolean).join("\n\n") || undefined;

    let reply = "";
    let usage: Extract<ChatStreamEvent, { type: "usage" }> | null = null;
    const notices: string[] = [];
    let error: string | null = null;

    try {
      const events = streamChat(
        { unitId: unit.id, modelId: model.id, messages: history, context },
        apiKey,
        controller.signal,
      );
      for await (const event of events) {
        if (event.type === "text") {
          reply += event.text;
          setStreaming({ text: reply, startedAt });
        } else if (event.type === "usage") usage = event;
        else if (event.type === "notice") notices.push(event.text);
        else if (event.type === "error") error = event.message;
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        error = err instanceof Error ? err.message : "알 수 없는 오류가 발생했어요.";
      }
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setStreaming(null);
    }

    const stopped = controller.signal.aborted;
    const sourceMeta = {
      sources,
      sourcesMissing: unit.requiresSources && !stopped ? !hasCitations(reply) : undefined,
      // 공병대가 PR 형식으로 답하면 승인 대기 카드를 띄워요
      pr:
        unit.tools.includes("github") && !stopped && parsePrProposal(reply)
          ? ({ status: "pending" } as const)
          : undefined,
    };
    if (reply) {
      onSend({
        id: crypto.randomUUID(),
        role: "assistant",
        content: reply,
        createdAt: startedAt,
        meta: usage
          ? {
              modelId: usage.model,
              inputTokens: usage.inputTokens + usage.cacheReadTokens + usage.cacheWriteTokens,
              outputTokens: usage.outputTokens,
              costUsd: estimateCostUsd(usage.model, usage),
              stopped,
              ...sourceMeta,
            }
          : { modelId: model.id, inputTokens: 0, outputTokens: 0, costUsd: null, stopped, ...sourceMeta },
      });
    }
    for (const notice of notices) onSend(systemMessage(`ℹ️ ${notice}`));
    if (stopped) onSend(systemMessage("⏹ 응답을 중단했어요."));
    if (error) onSend(systemMessage(`⚠️ ${error}`));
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
        {unit.panel === "performance" && <PerformanceBoard />}

        <div className="mx-auto flex max-w-3xl flex-col gap-3 px-3 py-4 md:px-6">
          {unit.financeDisclaimer && (
            <p className="self-center rounded-full border border-amber/30 bg-amber/5 px-3 py-1 text-[11px] text-amber">
              투자·자산 관련 답변은 참고용이에요. 최종 결정은 지휘관이 합니다.
            </p>
          )}
          {messages.length === 0 && !streaming ? (
            <p className="py-10 text-center text-sm text-ink-faint">
              {unit.role}
              <br />
              <span className="text-xs">첫 명령을 하달하세요.</span>
            </p>
          ) : (
            messages.map((m) => (
              <div key={m.id} className="flex flex-col gap-2">
                <MessageBubble message={m} unit={unit} />
                {m.meta?.pr && (
                  <PrApprovalCard
                    message={m}
                    repo={settings.githubRepo}
                    token={settings.keys.github}
                    onUpdate={(pr) =>
                      onUpdate(m.id, (prev) => ({
                        ...prev,
                        meta: prev.meta ? { ...prev.meta, pr } : prev.meta,
                      }))
                    }
                  />
                )}
              </div>
            ))
          )}
          {streaming && (
            <MessageBubble
              unit={unit}
              streaming
              message={{
                id: "streaming",
                role: "assistant",
                content: streaming.text,
                createdAt: streaming.startedAt,
              }}
              statusText={streaming.status}
            />
          )}
          <div ref={bottomRef} />
        </div>
      </div>

      <ChatInput
        placeholder={`${unit.callsign}에 명령 하달…`}
        onSend={handleSend}
        busy={streaming !== null}
        onStop={() => abortRef.current?.abort()}
        searchToggle={canSearch ? { on: searchOn, onToggle: () => setSearchOn((v) => !v) } : undefined}
      />
    </div>
  );
}
