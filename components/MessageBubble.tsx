import { formatTime } from "@/lib/format";
import type { ChatMessage, Unit } from "@/lib/types";

export default function MessageBubble({
  message,
  unit,
}: {
  message: ChatMessage;
  unit: Unit;
}) {
  if (message.role === "system") {
    return (
      <p className="self-center rounded border border-line bg-panel px-3 py-1.5 font-mono text-[11px] text-ink-dim">
        {message.content}
      </p>
    );
  }

  const mine = message.role === "user";

  return (
    <div className={`flex gap-2 ${mine ? "flex-row-reverse" : ""}`}>
      {!mine && (
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-line bg-panel-2 text-base">
          {unit.emoji}
        </span>
      )}
      <div className={`flex max-w-[80%] flex-col ${mine ? "items-end" : "items-start"}`}>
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
            {message.content}
          </div>
          <span className={`font-mono text-[10px] text-ink-faint ${mine ? "order-1" : ""}`}>
            {formatTime(message.createdAt)}
          </span>
        </div>
      </div>
    </div>
  );
}
