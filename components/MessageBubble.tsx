import { formatCostKrw, formatTime, formatTokens } from "@/lib/format";
import { getModel } from "@/lib/models";
import { toDisplayText } from "@/lib/pr-protocol";
import { hideUnitBlock } from "@/lib/custom-units";
import { hideIdeasBlock } from "@/lib/ideas";
import type { ChatMessage, Unit } from "@/lib/types";
import Markdown from "./Markdown";

export default function MessageBubble({
  message,
  unit,
  streaming = false,
  statusText,
  onRate,
  onVerify,
}: {
  message: ChatMessage;
  unit: Unit;
  streaming?: boolean;
  /** 스트리밍 전 상태 문구 (예: 검색 중) */
  statusText?: string;
  /** 👍👎 평가 (같은 버튼을 다시 누르면 취소) */
  onRate?: (rating: "up" | "down" | undefined) => void;
  /** 이 답변을 🔍 검증 톡방으로 넘기기 */
  onVerify?: () => void;
}) {
  if (message.role === "system") {
    return (
      <p className="animate-pop max-w-[90%] self-center rounded-full bg-panel-2/80 px-3.5 py-1.5 text-center text-[11px] font-semibold text-ink-dim">
        {message.content}
      </p>
    );
  }

  const mine = message.role === "user";
  const meta = message.meta;

  return (
    <div className={`animate-pop flex gap-2 ${mine ? "flex-row-reverse" : ""}`}>
      {!mine && (
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[0.9rem] bg-panel-2 text-lg shadow-soft">
          {unit.emoji}
        </span>
      )}
      <div className={`flex max-w-[85%] flex-col ${mine ? "items-end" : "items-start"}`}>
        {!mine && (
          <span className="mb-1 ml-1 text-[11px] font-semibold text-ink-dim">{unit.callsign}</span>
        )}
        <div className="flex items-end gap-1.5">
          <div
            className={`min-w-0 break-words rounded-[1.35rem] px-3.5 py-2.5 text-sm leading-relaxed shadow-soft ${
              mine
                ? "order-2 rounded-tr-md bg-signal text-on-signal"
                : "rounded-tl-md bg-panel text-ink"
            }`}
          >
            {streaming && !message.content ? (
              <span className="animate-pulse text-xs font-semibold text-ink-dim">
                {statusText ?? "작업 중…"}
              </span>
            ) : (
              <>
                {/* 개발팀: 코드는 접고 보고만 보여줘요 (코드는 PR 카드·저장소에) */}
                {mine ? (
                  <span className="whitespace-pre-wrap">{message.content}</span>
                ) : (
                  <Markdown
                    text={
                      unit.tools.includes("github")
                        ? toDisplayText(message.content)
                        : unit.id === "chief"
                          ? hideIdeasBlock(hideUnitBlock(message.content)) // 팀 설계안·아이디어는 카드로 보여줘요
                          : message.content
                    }
                  />
                )}
                {streaming && (
                  <span className="ml-1 inline-block h-2 w-2 animate-bounce rounded-full bg-signal align-middle" />
                )}
              </>
            )}
          </div>
          {!streaming && (
            <span className={`font-mono text-[10px] text-ink-faint ${mine ? "order-1" : ""}`}>
              {formatTime(message.createdAt)}
            </span>
          )}
        </div>
        {!mine && !streaming && (meta || unit.financeDisclaimer) && (
          <p className="ml-1 mt-1 flex flex-wrap gap-x-2 text-[10px] text-ink-faint">
            {unit.financeDisclaimer && <span className="text-amber/80">참고용</span>}
            {meta && <span>{getModel(meta.modelId)?.label ?? meta.modelId}</span>}
            {meta && meta.outputTokens > 0 && (
              <span>
                {formatTokens(meta.inputTokens)}→{formatTokens(meta.outputTokens)} tok
              </span>
            )}
            {meta?.costUsd != null && <span>{formatCostKrw(meta.costUsd)}</span>}
            {meta?.stopped && <span>중단됨</span>}
            {meta?.sourcesMissing && (
              <span className="text-alert">⚠ 출처 없음 · 반려 대상</span>
            )}
            {meta && onRate && (
              <span className="ml-1 inline-flex gap-0.5">
                {(["up", "down"] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => onRate(meta.rating === r ? undefined : r)}
                    aria-pressed={meta.rating === r}
                    aria-label={r === "up" ? "좋은 답변" : "아쉬운 답변"}
                    className={`rounded-full px-1 text-xs leading-none ${
                      meta.rating === r ? "bg-signal/15 opacity-100" : meta.rating ? "opacity-30" : "opacity-50 hover:opacity-100"
                    }`}
                  >
                    {r === "up" ? "👍" : "👎"}
                  </button>
                ))}
              </span>
            )}
            {onVerify && (
              <button
                type="button"
                onClick={onVerify}
                className="ml-1 rounded-full bg-panel-2 px-2 py-0.5 text-[10px] font-bold text-ink-dim hover:text-signal"
                title="이 답변을 검증 톡방에서 점검받아요 (AI 1회)"
              >
                🔍 검증 받기
              </button>
            )}
          </p>
        )}
        {!streaming && meta?.sources && meta.sources.length > 0 && (
          <details className="mt-1.5 w-full max-w-md rounded-2xl bg-panel/70 text-xs shadow-soft">
            <summary className="cursor-pointer select-none px-3.5 py-2 text-[11px] font-semibold text-ink-dim hover:text-ink">
              🔎 검색 출처 {meta.sources.length}건
            </summary>
            <ol className="space-y-1.5 px-3 pb-2.5">
              {meta.sources.map((src, i) => (
                <li key={src.url} className="flex gap-1.5">
                  <span className="font-mono text-signal">[{i + 1}]</span>
                  <a
                    href={src.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-w-0 flex-1 hover:underline"
                  >
                    <span className="block truncate text-ink">{src.title}</span>
                    <span className="block truncate font-mono text-[10px] text-ink-faint">
                      {hostname(src.url)}
                      {src.publishedDate ? ` · ${src.publishedDate}` : ""}
                    </span>
                  </a>
                </li>
              ))}
            </ol>
          </details>
        )}
      </div>
    </div>
  );
}

function hostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}
