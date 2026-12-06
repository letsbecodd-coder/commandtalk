"use client";

import { useState } from "react";
import { Check, Copy, Trash2 } from "lucide-react";
import Modal from "./ui/Modal";
import { FEEDBACK_LIMITS, feedbackToText, type FeedbackMemo } from "@/lib/feedback";

/** 불편 메모함: AI를 부르지 않아요 (0원). 모아서 Claude Code에 붙여 넣으면 고쳐 드려요. */
export default function FeedbackModal({
  memos,
  where,
  onChange,
  onClose,
}: {
  memos: FeedbackMemo[];
  /** 지금 보고 있는 화면 이름 */
  where: string;
  onChange: (next: FeedbackMemo[]) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState("");
  const [copied, setCopied] = useState(false);
  const open = memos.filter((m) => !m.done);

  const add = () => {
    const t = text.trim();
    if (!t) return;
    const memo: FeedbackMemo = { id: crypto.randomUUID(), text: t, where, createdAt: Date.now() };
    onChange([memo, ...memos].slice(0, FEEDBACK_LIMITS.keep));
    setText("");
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(feedbackToText(memos));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      window.prompt("복사해서 쓰세요", feedbackToText(memos));
    }
  };

  return (
    <Modal
      title="💬 불편 메모함"
      onClose={onClose}
      footer={
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={copy}
            disabled={open.length === 0}
            className="flex items-center gap-1.5 rounded-full bg-signal px-5 py-2.5 text-sm font-bold text-on-signal shadow-soft disabled:opacity-40"
          >
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            {copied ? "복사됨" : `남은 ${open.length}건 복사`}
          </button>
        </div>
      }
    >
      <p className="text-xs text-ink-dim">
        쓰다가 불편한 점을 적어 두세요. AI를 부르지 않아서 0원이에요. 나중에 <b>복사</b>해서 Claude Code에 붙여
        넣으면 한꺼번에 고쳐 드려요.
      </p>
      <div className="mt-3 flex gap-2">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value.slice(0, FEEDBACK_LIMITS.chars))}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              add();
            }
          }}
          rows={2}
          placeholder={`${where}에서 불편했던 점…`}
          className="min-w-0 flex-1 resize-none rounded-2xl bg-panel-2 p-3 text-sm outline-none focus:ring-2 focus:ring-signal/40"
        />
        <button
          type="button"
          onClick={add}
          disabled={!text.trim()}
          className="self-end rounded-full bg-signal px-4 py-2.5 text-sm font-bold text-on-signal disabled:opacity-40"
        >
          적기
        </button>
      </div>

      <ul className="mt-4 space-y-2">
        {memos.length === 0 && <li className="py-6 text-center text-xs text-ink-faint">아직 메모가 없어요 🙂</li>}
        {memos.map((m) => (
          <li key={m.id} className="flex items-start gap-2 rounded-2xl bg-panel-2 p-3">
            <button
              type="button"
              onClick={() => onChange(memos.map((x) => (x.id === m.id ? { ...x, done: !x.done } : x)))}
              className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                m.done ? "border-signal bg-signal text-on-signal" : "border-line"
              }`}
              aria-label={m.done ? "다시 열기" : "해결됨으로 표시"}
            >
              {m.done && <Check className="h-3 w-3" />}
            </button>
            <div className={`min-w-0 flex-1 ${m.done ? "opacity-50 line-through" : ""}`}>
              <p className="whitespace-pre-wrap break-words text-sm">{m.text}</p>
              <p className="mt-0.5 text-[10px] text-ink-faint">
                {new Date(m.createdAt).toLocaleDateString("ko-KR")} · {m.where}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onChange(memos.filter((x) => x.id !== m.id))}
              className="rounded-full p-1.5 text-ink-faint hover:text-alert"
              aria-label="삭제"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
