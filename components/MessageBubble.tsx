import { formatCostKrw, formatTime, formatTokens } from "@/lib/format";
import { getModel } from "@/lib/models";
import type { ChatMessage, Unit } from "@/lib/types";

export default function MessageBubble({
  message,
  unit,
  streaming = false,
}: {
  message: ChatMessage;
  unit: Unit;
  streaming?: boolean;
}) {
  if (message.role === "system") {
    return (
      <p className="max-w-[90%] self-center rounded border border-line bg-panel px-3 py-1.5 text-center font-mono text-[11px] text-ink-dim">
        {message.content}
      </p>
    );
  }

  const mine = message.role === "user";
  const meta = message.meta;

  return (
    <div className={`flex gap-2 ${mine ? "flex-row-reverse" : ""}`}>
      {!mine && (
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-line bg-panel-2 text-base">
          {unit.emoji}
        </span>
      )}
      <div className={`flex max-w-[85%] flex-col ${mine ? "items-end" : "items-start"}`}>
        {!mine && (
          <span className="mb-1 text-[11px] text-ink-dim">{unit.callsign}</span>
        )}
        <div className="flex items-end gap-1.5">
          <div
            className={`whitespace-pre-wrap break-words rounded-xl px-3 py-2 text-sm leading-relaxed ${
              mine
                ? "order-2 rounded-tr-sm bg-signal text-void"
                : "rounded-tl-sm border border-line bg-panel-2 text-ink"
            }`}
          >
            {streaming && !message.content ? (
              <span className="animate-pulse font-mono text-xs text-ink-dim">작전 수행 중…</span>
            ) : (
              <>
                {message.content}
                {streaming && (
                  <span className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse bg-signal align-middle" />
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
          <p className="mt-1 flex flex-wrap gap-x-2 font-mono text-[10px] text-ink-faint">
            {unit.financeDisclaimer && <span className="text-amber/80">참고용</span>}
            {meta && <span>{getModel(meta.modelId)?.label ?? meta.modelId}</span>}
            {meta && meta.outputTokens > 0 && (
              <span>
                {formatTokens(meta.inputTokens)}→{formatTokens(meta.outputTokens)} tok
              </span>
            )}
            {meta?.costUsd != null && <span>{formatCostKrw(meta.costUsd)}</span>}
            {meta?.stopped && <span>중단됨</span>}
          </p>
        )}
      </div>
    </div>
  );
}
