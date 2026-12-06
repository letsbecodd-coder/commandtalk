"use client";

import { useRef, useState } from "react";
import { Search, SendHorizontal, Square } from "lucide-react";

export default function ChatInput({
  placeholder,
  onSend,
  busy = false,
  onStop,
  searchToggle,
  quickActions,
}: {
  placeholder: string;
  onSend: (text: string) => void;
  /** 응답 수신 중: 전송 대신 중단 버튼 표시 */
  busy?: boolean;
  onStop?: () => void;
  /** 검색 부대: 메시지마다 웹 검색할지 */
  searchToggle?: { on: boolean; onToggle: () => void };
  /** 원클릭 작전 명령: 누르면 바로 전송 */
  quickActions?: string[];
}) {
  const [text, setText] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);

  function submit() {
    const value = text.trim();
    if (!value || busy) return;
    onSend(value);
    setText("");
    ref.current?.focus();
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="shrink-0 border-t border-line bg-panel/90 px-3 pt-2.5 pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur md:px-6 md:pb-4"
    >
      {quickActions && quickActions.length > 0 && (
        // 가로로 스와이프하는 원클릭 작전 버튼
        <div className="scrollbar-hide -mx-3 mb-2 flex snap-x gap-1.5 overflow-x-auto overscroll-x-contain px-3 md:mx-auto md:max-w-3xl md:px-0">
          {quickActions.map((action) => (
            <button
              key={action}
              type="button"
              disabled={busy}
              onClick={() => onSend(action)}
              className="shrink-0 snap-start whitespace-nowrap rounded-full border border-line bg-void/60 px-3 py-1.5 text-xs text-ink-dim transition hover:border-signal/50 hover:text-signal active:scale-95 disabled:opacity-40"
            >
              ⚡ {action}
            </button>
          ))}
        </div>
      )}
      <div className="mx-auto flex max-w-3xl items-end gap-2">
        {searchToggle && (
          <button
            type="button"
            onClick={searchToggle.onToggle}
            aria-pressed={searchToggle.on}
            title={searchToggle.on ? "웹 검색 켜짐 (메시지마다 1회)" : "웹 검색 꺼짐"}
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border transition ${
              searchToggle.on
                ? "border-signal/60 bg-signal/10 text-signal"
                : "border-line text-ink-faint hover:text-ink"
            }`}
            aria-label="웹 검색 켜기/끄기"
          >
            <Search className="h-4 w-4" />
          </button>
        )}
        <textarea
          ref={ref}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            // PC: Enter 전송, Shift+Enter 줄바꿈. 한글 조합 중에는 전송하지 않음
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submit();
            }
          }}
          rows={1}
          placeholder={placeholder}
          className="field-sizing-content max-h-40 min-h-10 flex-1 resize-none rounded-lg border border-line bg-void px-3 py-2 text-base text-ink placeholder:text-ink-faint focus:border-signal/60 focus:outline-none md:text-sm"
        />
        {busy ? (
          <button
            type="button"
            onClick={onStop}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-alert/50 text-alert transition hover:bg-alert/10"
            aria-label="응답 중단"
          >
            <Square className="h-4 w-4" fill="currentColor" />
          </button>
        ) : (
          <button
            type="submit"
            disabled={!text.trim()}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-signal text-void transition hover:brightness-110 disabled:bg-panel-2 disabled:text-ink-faint"
            aria-label="전송"
          >
            <SendHorizontal className="h-4 w-4" />
          </button>
        )}
      </div>
    </form>
  );
}
