"use client";

import { useRef, useState } from "react";
import { SendHorizontal } from "lucide-react";

export default function ChatInput({
  placeholder,
  onSend,
  disabled,
}: {
  placeholder: string;
  onSend: (text: string) => void;
  disabled?: boolean;
}) {
  const [text, setText] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);

  function submit() {
    const value = text.trim();
    if (!value || disabled) return;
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
      className="border-t border-line bg-panel/90 px-3 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] backdrop-blur md:px-6"
    >
      <div className="mx-auto flex max-w-3xl items-end gap-2">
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
        <button
          type="submit"
          disabled={!text.trim() || disabled}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-signal text-void transition hover:brightness-110 disabled:bg-panel-2 disabled:text-ink-faint"
          aria-label="전송"
        >
          <SendHorizontal className="h-4 w-4" />
        </button>
      </div>
    </form>
  );
}
