"use client";

import { useState } from "react";
import { Gamepad2, Pencil, Plus, Trash2, Video, X } from "lucide-react";
import { STORAGE_KEYS, usePersistentState } from "@/lib/storage";
import {
  KIND_LABEL,
  METRICS,
  PLATFORM_PRESETS,
  engagementRate,
} from "@/lib/performance";
import type { MetricKey, PerformanceItem, PerformanceKind } from "@/lib/types";

const compact = new Intl.NumberFormat("ko-KR", {
  notation: "compact",
  maximumFractionDigits: 1,
});

type Draft = {
  id: string | null;
  kind: PerformanceKind;
  title: string;
  platform: string;
  date: string;
  metrics: Partial<Record<MetricKey, string>>;
  memo: string;
};

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function emptyDraft(kind: PerformanceKind): Draft {
  return {
    id: null,
    kind,
    title: "",
    platform: PLATFORM_PRESETS[kind][0],
    date: today(),
    metrics: {},
    memo: "",
  };
}

export default function PerformanceBoard() {
  const [items, setItems] = usePersistentState<PerformanceItem[]>(
    STORAGE_KEYS.performance,
    [],
  );
  const [filter, setFilter] = useState<PerformanceKind | "all">("all");
  const [draft, setDraft] = useState<Draft | null>(null);
  // 평소엔 한 줄로 접어 둬요 (톡방을 넓게)
  const [expanded, setExpanded] = useState(false);

  const shown = items
    .filter((i) => filter === "all" || i.kind === filter)
    .sort((a, b) => b.date.localeCompare(a.date));

  function save() {
    if (!draft || !draft.title.trim()) return;
    const metrics: Partial<Record<MetricKey, number>> = {};
    for (const def of METRICS[draft.kind]) {
      const raw = draft.metrics[def.key]?.replace(/,/g, "").trim();
      if (raw && Number.isFinite(Number(raw))) metrics[def.key] = Number(raw);
    }
    const item: PerformanceItem = {
      id: draft.id ?? crypto.randomUUID(),
      kind: draft.kind,
      title: draft.title.trim().slice(0, 120),
      platform: draft.platform.trim().slice(0, 30),
      date: draft.date,
      metrics,
      memo: draft.memo.trim().slice(0, 300),
      updatedAt: Date.now(),
    };
    setItems((prev) =>
      draft.id
        ? prev.map((p) => (p.id === draft.id ? item : p))
        : [item, ...prev],
    );
    setDraft(null);
  }

  function edit(item: PerformanceItem) {
    setDraft({
      id: item.id,
      kind: item.kind,
      title: item.title,
      platform: item.platform,
      date: item.date,
      metrics: Object.fromEntries(
        Object.entries(item.metrics).map(([k, v]) => [k, String(v)]),
      ),
      memo: item.memo,
    });
  }

  function remove(item: PerformanceItem) {
    if (window.confirm(`"${item.title}" 기록을 삭제할까요?`)) {
      setItems((prev) => prev.filter((p) => p.id !== item.id));
    }
  }

  return (
    <section
      className={`border-b border-line bg-panel/70 px-4 md:px-6 ${expanded ? "py-4" : "py-2"}`}
    >
      <div className="mx-auto max-w-3xl">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="text-xs font-bold text-ink-dim hover:text-ink"
            aria-expanded={expanded}
          >
            📊 성과 기록 {items.length}건 {expanded ? "▴ 접기" : "▾ 펼치기"}
          </button>
          {expanded && (
            <div className="flex gap-1">
              <button
                type="button"
                onClick={() => setDraft(emptyDraft("content"))}
                className="flex items-center gap-1 rounded-md border border-line px-2 py-1.5 text-xs text-ink-dim hover:border-line-strong hover:text-ink"
              >
                <Plus className="h-3.5 w-3.5" /> 콘텐츠
              </button>
              <button
                type="button"
                onClick={() => setDraft(emptyDraft("game"))}
                className="flex items-center gap-1 rounded-md border border-line px-2 py-1.5 text-xs text-ink-dim hover:border-line-strong hover:text-ink"
              >
                <Plus className="h-3.5 w-3.5" /> 게임·툴
              </button>
            </div>
          )}
        </div>

        {expanded && (
          <>
            {draft && (
              <DraftForm draft={draft} setDraft={setDraft} onSave={save} />
            )}

            {items.length > 0 && (
              <div className="mt-3 flex gap-1 text-[11px]">
                {(["all", "content", "game"] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setFilter(f)}
                    className={`rounded-full border px-2.5 py-0.5 ${
                      filter === f
                        ? "border-signal/60 text-signal"
                        : "border-line text-ink-faint hover:text-ink"
                    }`}
                  >
                    {f === "all" ? "전체" : KIND_LABEL[f]}
                  </button>
                ))}
              </div>
            )}

            {shown.length > 0 ? (
              <ul className="thin-scroll mt-2 max-h-64 space-y-1.5 overflow-y-auto pr-1">
                {shown.map((item) => {
                  const er = engagementRate(item);
                  return (
                    <li
                      key={item.id}
                      className="group rounded-lg border border-line bg-void/60 px-3 py-2"
                    >
                      <div className="flex items-start gap-2">
                        {item.kind === "content" ? (
                          <Video className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber" />
                        ) : (
                          <Gamepad2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-400" />
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm">{item.title}</p>
                          <p className="font-mono text-[10px] text-ink-faint">
                            {item.platform} · {item.date}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => edit(item)}
                          className="p-1 text-ink-faint hover:text-ink"
                          aria-label="수정"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => remove(item)}
                          className="p-1 text-ink-faint hover:text-alert"
                          aria-label="삭제"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <p className="mt-1 flex flex-wrap gap-x-3 font-mono text-[11px] text-ink-dim">
                        {METRICS[item.kind]
                          .filter((d) => item.metrics[d.key] != null)
                          .map((d) => (
                            <span key={d.key}>
                              {d.label}{" "}
                              <span className="text-ink">
                                {d.unit
                                  ? item.metrics[d.key]
                                  : compact.format(item.metrics[d.key]!)}
                                {d.unit}
                              </span>
                            </span>
                          ))}
                        {er != null && (
                          <span>
                            반응률{" "}
                            <span className="text-signal">
                              {er.toFixed(1)}%
                            </span>
                          </span>
                        )}
                      </p>
                      {item.memo && (
                        <p className="mt-0.5 truncate text-[11px] text-ink-faint">
                          {item.memo}
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : (
              !draft && (
                <p className="mt-3 text-xs text-ink-faint">
                  올린 콘텐츠나 게임의 반응 숫자를 입력하면, 검증이 잘된 것과
                  안된 것을 비교해 다음 방향을 제안해요. 🏗️ 작업물에 연결하면
                  개선안의 근거로도 써요.
                </p>
              )
            )}
            <p className="mt-2 text-[11px] text-ink-faint">
              폰·PC에 같이 저장돼요 (서버 동기화).
            </p>
          </>
        )}
      </div>
    </section>
  );
}

function DraftForm({
  draft,
  setDraft,
  onSave,
}: {
  draft: Draft;
  setDraft: (d: Draft | null) => void;
  onSave: () => void;
}) {
  const input =
    "w-full min-w-0 rounded border border-line bg-void px-2 py-1 text-base text-ink focus:border-signal/60 focus:outline-none md:text-sm";
  const set = (patch: Partial<Draft>) => setDraft({ ...draft, ...patch });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSave();
      }}
      className="mt-3 space-y-2 rounded-lg border border-signal/30 bg-void/70 p-3"
    >
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold text-signal">
          {draft.id ? "기록 수정" : `${KIND_LABEL[draft.kind]} 기록 추가`}
        </p>
        <button
          type="button"
          onClick={() => setDraft(null)}
          className="p-1 text-ink-faint hover:text-ink"
          aria-label="닫기"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <input
        className={input}
        placeholder={
          draft.kind === "content"
            ? "제목 (예: 자취생 5분 아침 메뉴)"
            : "게임·툴 이름"
        }
        value={draft.title}
        onChange={(e) => set({ title: e.target.value })}
        required
      />
      <div className="grid grid-cols-2 gap-2">
        <input
          className={input}
          list={`platforms-${draft.kind}`}
          placeholder="플랫폼"
          value={draft.platform}
          onChange={(e) => set({ platform: e.target.value })}
        />
        <datalist id={`platforms-${draft.kind}`}>
          {PLATFORM_PRESETS[draft.kind].map((p) => (
            <option key={p} value={p} />
          ))}
        </datalist>
        <input
          className={input}
          type="date"
          value={draft.date}
          onChange={(e) => set({ date: e.target.value })}
        />
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {METRICS[draft.kind].map((def) => (
          <label key={def.key} className="text-[11px] text-ink-dim">
            {def.label}
            {def.unit && ` (${def.unit})`}
            <input
              className={`${input} mt-0.5 text-right font-mono`}
              inputMode="decimal"
              placeholder="-"
              value={draft.metrics[def.key] ?? ""}
              onChange={(e) =>
                set({
                  metrics: { ...draft.metrics, [def.key]: e.target.value },
                })
              }
            />
          </label>
        ))}
      </div>
      <input
        className={input}
        placeholder="메모 (예: 훅을 질문형으로 바꿈, 저녁 9시 게시)"
        value={draft.memo}
        onChange={(e) => set({ memo: e.target.value })}
      />
      <button
        type="submit"
        disabled={!draft.title.trim()}
        className="w-full rounded-md bg-signal py-1.5 text-sm font-semibold text-on-signal hover:brightness-110 disabled:opacity-40"
      >
        저장
      </button>
    </form>
  );
}
