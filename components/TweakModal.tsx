"use client";

import { useRef, useState } from "react";
import { RotateCcw, Sparkles } from "lucide-react";
import Modal from "./ui/Modal";
import { streamChat } from "@/lib/chat-client";
import { getModel, resolveModelId } from "@/lib/models";
import { notifyExternalChange, STORAGE_KEYS, usePersistentState } from "@/lib/storage";
import { MEMORIES_KEY, MEMORY_LIMITS, readMemory, writeMemory } from "@/lib/memory";
import { parseTweak, TUNER_UNIT, TWEAK_LIMITS, tunerPrompt, type UnitTweak } from "@/lib/unit-tweaks";
import type { Settings, Unit } from "@/lib/types";

/** 팀 지침 조정: 직접 쓰면 0원, "AI에게 다듬기"는 가벼운 모델 1회 호출 */
export default function TweakModal({
  unit,
  settings,
  onClose,
}: {
  unit: Unit;
  settings: Settings;
  onClose: () => void;
}) {
  const [tweaks, setTweaks] = usePersistentState<Record<string, UnitTweak>>(STORAGE_KEYS.unitTweaks, {});
  const saved = tweaks[unit.id];
  const [text, setText] = useState(saved?.current ?? "");
  const [complaint, setComplaint] = useState("");
  const [proposal, setProposal] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [memory, setMemory] = useState(() => readMemory(unit.id));
  const [memoryText, setMemoryText] = useState(memory?.summary ?? "");
  const saveMemory = (summary: string | null) => {
    const next = summary?.trim()
      ? { summary: summary.trim().slice(0, MEMORY_LIMITS.summaryChars), upTo: memory?.upTo ?? 0, updatedAt: Date.now() }
      : null;
    writeMemory(unit.id, next);
    notifyExternalChange([MEMORIES_KEY]);
    setMemory(next ?? undefined);
    setMemoryText(next?.summary ?? "");
  };

  const save = (next: string) => {
    const value = next.trim().slice(0, TWEAK_LIMITS.chars);
    setTweaks((prev) => {
      const cur = prev[unit.id];
      if ((cur?.current ?? "") === value) return prev;
      const history = cur?.current ? [cur.current, ...cur.history].slice(0, TWEAK_LIMITS.history) : (cur?.history ?? []);
      return { ...prev, [unit.id]: { current: value, history, updatedAt: Date.now() } };
    });
    setText(value);
  };

  const undo = () => {
    if (!saved?.history.length) return;
    const [prevText, ...rest] = saved.history;
    setTweaks((prev) => ({ ...prev, [unit.id]: { current: prevText, history: rest, updatedAt: Date.now() } }));
    setText(prevText);
  };

  const askAi = async () => {
    const model = getModel(resolveModelId(TUNER_UNIT, settings));
    const apiKey = model && settings.keys[model.provider];
    if (!model || !apiKey) {
      setError("AI 키가 없어요. 설정에서 키를 넣거나, 위 칸에 직접 써 주세요.");
      return;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    setError(null);
    setProposal(null);
    let reply = "";
    try {
      const events = streamChat(
        {
          unitId: TUNER_UNIT.id,
          modelId: model.id,
          messages: [{ role: "user", content: tunerPrompt(unit, text, complaint) }],
          customUnit: { systemPrompt: TUNER_UNIT.systemPrompt, tier: "light" },
        },
        apiKey,
        controller.signal,
      );
      for await (const ev of events) {
        if (ev.type === "text") reply += ev.text;
        else if (ev.type === "error") throw new Error(ev.message);
      }
      const parsed = parseTweak(reply);
      if (!parsed) throw new Error("제안을 읽지 못했어요. 한 번 더 눌러 주세요.");
      setProposal(parsed);
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "알 수 없는 오류");
    } finally {
      setBusy(false);
      abortRef.current = null;
    }
  };

  const close = () => {
    abortRef.current?.abort();
    onClose();
  };

  const dirty = text.trim() !== (saved?.current ?? "");

  return (
    <Modal
      title={`${unit.emoji} ${unit.name} 지침·기억`}
      onClose={close}
      footer={
        <div className="flex items-center justify-end gap-2">
          {saved?.history.length ? (
            <button
              type="button"
              onClick={undo}
              className="mr-auto flex items-center gap-1 rounded-full px-3 py-2.5 text-xs font-semibold text-ink-faint hover:text-ink"
            >
              <RotateCcw className="h-3.5 w-3.5" /> 이전으로 되돌리기
            </button>
          ) : null}
          <button
            type="button"
            onClick={close}
            className="rounded-full bg-panel-2 px-5 py-2.5 text-sm font-semibold text-ink-dim hover:text-ink"
          >
            닫기
          </button>
          <button
            type="button"
            onClick={() => save(text)}
            disabled={!dirty}
            className="rounded-full bg-signal px-6 py-2.5 text-sm font-bold text-on-signal shadow-soft hover:brightness-105 disabled:opacity-40"
          >
            저장
          </button>
        </div>
      }
    >
      <p className="text-xs text-ink-dim">
        이 팀이 앞으로 지킬 <b>추가 지침</b>이에요. 기본 지침 뒤에 붙고, 비우면 원래대로 돌아가요. 직접 쓰면 비용
        0원이에요.
      </p>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value.slice(0, TWEAK_LIMITS.chars))}
        rows={6}
        placeholder={"예)\n- 답변은 5줄 이내로 짧게\n- 결론부터 말하기\n- 표가 필요하면 표로 정리"}
        className="mt-3 w-full resize-y rounded-2xl bg-panel-2 p-3 text-sm outline-none focus:ring-2 focus:ring-signal/40"
      />
      <p className="text-right text-[10px] text-ink-faint">
        {text.length}/{TWEAK_LIMITS.chars}
      </p>

      <section className="mt-4 rounded-2xl border border-line p-3">
        <h3 className="flex items-center gap-1.5 text-sm font-bold">
          <Sparkles className="h-4 w-4 text-signal" /> AI에게 다듬기 (가벼운 모델 1회)
        </h3>
        <p className="mt-1 text-xs text-ink-dim">불편한 점을 말하면 추가 지침 문장으로 바꿔 줘요. 적용 전에 먼저 보여드려요.</p>
        <textarea
          value={complaint}
          onChange={(e) => setComplaint(e.target.value.slice(0, TWEAK_LIMITS.complaintChars))}
          rows={2}
          placeholder="예) 답이 너무 길고 결론이 늦게 나와요"
          className="mt-2 w-full resize-y rounded-2xl bg-panel-2 p-3 text-sm outline-none focus:ring-2 focus:ring-signal/40"
        />
        <button
          type="button"
          onClick={askAi}
          disabled={busy || !complaint.trim()}
          className="mt-2 rounded-full bg-signal/15 px-4 py-2 text-xs font-bold text-signal hover:bg-signal/25 disabled:opacity-40"
        >
          {busy ? "다듬는 중…" : "다듬어 줘"}
        </button>
        {error && <p className="mt-2 text-xs text-alert">{error}</p>}
        {proposal && (
          <div className="mt-3 space-y-2">
            <p className="text-[11px] font-semibold text-ink-faint">제안된 새 추가 지침</p>
            <pre className="whitespace-pre-wrap rounded-2xl bg-signal/10 p-3 font-sans text-sm">{proposal}</pre>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  save(proposal);
                  setProposal(null);
                  setComplaint("");
                }}
                className="rounded-full bg-signal px-4 py-2 text-xs font-bold text-on-signal"
              >
                적용
              </button>
              <button
                type="button"
                onClick={() => setProposal(null)}
                className="rounded-full bg-panel-2 px-4 py-2 text-xs font-semibold text-ink-dim"
              >
                버리기
              </button>
            </div>
          </div>
        )}
      </section>

      <section className="mt-4 rounded-2xl border border-line p-3">
        <h3 className="text-sm font-bold">🧠 이 팀의 장기 기억</h3>
        <p className="mt-1 text-xs text-ink-dim">
          대화가 길어지면 오래된 부분을 자동으로 요약해 둬요 (가벼운 모델, 아주 저렴). 틀린 내용은 고치거나 지울 수 있어요.
          대화 기록을 지워도 기억은 남아요.
        </p>
        {memory ? (
          <>
            <textarea
              value={memoryText}
              onChange={(e) => setMemoryText(e.target.value.slice(0, MEMORY_LIMITS.summaryChars))}
              rows={6}
              className="mt-2 w-full resize-y rounded-2xl bg-panel-2 p-3 text-sm outline-none focus:ring-2 focus:ring-signal/40"
            />
            <div className="mt-1 flex items-center gap-2">
              <span className="mr-auto text-[10px] text-ink-faint">
                {new Date(memory.updatedAt).toLocaleString("ko-KR")}에 정리
              </span>
              <button
                type="button"
                onClick={() => {
                  if (window.confirm("이 팀의 기억을 지울까요? (대화 기록은 그대로예요)")) saveMemory(null);
                }}
                className="rounded-full px-3 py-1.5 text-xs font-semibold text-ink-faint hover:text-alert"
              >
                기억 지우기
              </button>
              <button
                type="button"
                disabled={memoryText.trim() === memory.summary.trim()}
                onClick={() => saveMemory(memoryText)}
                className="rounded-full bg-signal px-4 py-1.5 text-xs font-bold text-on-signal disabled:opacity-40"
              >
                기억 저장
              </button>
            </div>
          </>
        ) : (
          <p className="mt-2 rounded-2xl bg-panel-2 p-3 text-xs text-ink-faint">
            아직 기억이 없어요. 대화가 {MEMORY_LIMITS.trigger}개를 넘으면 자동으로 생겨요.
          </p>
        )}
      </section>
    </Modal>
  );
}
