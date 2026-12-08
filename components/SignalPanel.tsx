"use client";

import { useEffect, useRef, useState } from "react";
import { ExternalLink } from "lucide-react";
import type { Idea } from "@/lib/ideas";
import { fetchSignals, ideasFromSignals } from "@/lib/signal-ai";
import { cleanInterests, SIGNAL_LIMITS, SIGNAL_SOURCE_LABEL, type Signal, type SignalSource } from "@/lib/signal-protocol";
import type { Settings } from "@/lib/types";

type Phase = "idle" | "collecting" | "picking" | "thinking";

function safeHref(url: string): string | undefined {
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : undefined;
  } catch {
    return undefined;
  }
}

/**
 * 📡 불편 신호 → 💡 아이디어
 * - 주제를 넣고 [모으기] → 글 목록에서 쓸 글만 골라 [아이디어 만들기]
 * - ⭐ 내 관심사 칩을 누르면 모으기 + 아이디어 만들기를 한 번에
 */
export default function SignalPanel({
  settings,
  onInterests,
  onIdeas,
}: {
  settings: Settings;
  onInterests: (list: string[]) => void;
  onIdeas: (ideas: Idea[]) => void;
}) {
  const interests = cleanInterests(settings.interests);
  const hasNaver = Boolean(settings.keys.naverId?.trim() && settings.keys.naverSecret?.trim());
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [sources, setSources] = useState<Record<SignalSource, boolean>>({ blog: true, cafe: true });
  const [phase, setPhase] = useState<Phase>("idle");
  const [signals, setSignals] = useState<Signal[]>([]);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [topic, setTopic] = useState<{ query: string; interest?: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [newInterest, setNewInterest] = useState("");
  const abortRef = useRef<AbortController | null>(null);
  useEffect(() => () => abortRef.current?.abort(), []);

  const busy = phase === "collecting" || phase === "thinking";
  const chosen = signals.filter((s) => picked.has(s.url));

  const generate = async (q: string, list: Signal[], interest?: string) => {
    if (!list.length) return;
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    setPhase("thinking");
    setError(null);
    setNotice(null);
    try {
      const res = await ideasFromSignals(settings, q, list, interest, ac.signal);
      if (res.ideas.length) onIdeas(res.ideas);
      setNotice(
        res.ideas.length
          ? `💡 ${interest ? `"${interest}" 맞춤 ` : ""}아이디어 ${res.ideas.length}개를 보관함에 넣었어요. 🔍 검증 의견이 곧 붙어요.`
          : "이번 글들로는 근거가 확실한 아이디어가 안 나왔어요. 다른 주제로 해 볼까요?",
      );
      setSignals([]);
      setPicked(new Set());
      setPhase("idle");
    } catch (err) {
      if (ac.signal.aborted) return;
      setError(err instanceof Error ? err.message : "아이디어를 만들지 못했어요.");
      setPhase(list.length ? "picking" : "idle");
    }
  };

  const collect = async (q: string, interest?: string, auto = false) => {
    const text = q.replace(/\s+/g, " ").trim().slice(0, SIGNAL_LIMITS.queryChars);
    if (!text || busy) return;
    const which = (Object.keys(sources) as SignalSource[]).filter((s) => sources[s]);
    if (!which.length) {
      setError("블로그·카페 중 하나 이상 골라 주세요.");
      return;
    }
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    setOpen(true);
    setPhase("collecting");
    setError(null);
    setNotice(null);
    setTopic({ query: text, interest });
    try {
      const res = await fetchSignals(settings, text, which, ac.signal);
      if (!res.signals.length) {
        setSignals([]);
        setPhase("idle");
        setNotice(`"${text}"로는 불편 글이 안 보였어요. 조금 더 넓은 말로 해 보세요.`);
        return;
      }
      setSignals(res.signals);
      const all = new Set(res.signals.map((s) => s.url));
      setPicked(all);
      if (auto) await generate(text, res.signals.slice(0, SIGNAL_LIMITS.toAi), interest);
      else setPhase("picking");
    } catch (err) {
      if (ac.signal.aborted) return;
      setError(err instanceof Error ? err.message : "신호를 모으지 못했어요.");
      setPhase("idle");
    }
  };

  const stop = () => {
    abortRef.current?.abort();
    setPhase(signals.length ? "picking" : "idle");
  };

  const addInterest = () => {
    const next = cleanInterests([...interests, newInterest]);
    if (next.length === interests.length) {
      setError(interests.length >= SIGNAL_LIMITS.interests ? `관심사는 ${SIGNAL_LIMITS.interests}개까지예요.` : "이미 있는 관심사예요.");
      return;
    }
    onInterests(next);
    setNewInterest("");
    setError(null);
  };

  const chip = "shrink-0 rounded-full px-3 py-1.5 text-xs font-bold";

  return (
    <section className="space-y-2.5 rounded-2xl bg-panel p-3 shadow-soft">
      <div className="flex items-center gap-2">
        <h3 className="flex-1 text-sm font-extrabold">📡 불편 신호로 아이디어 찾기</h3>
        <button type="button" onClick={() => setOpen(!open)} className="rounded-full bg-panel-2 px-2.5 py-1 text-[11px] font-bold text-ink-dim hover:text-ink">
          {open ? "접기" : "직접 검색"}
        </button>
      </div>

      {!hasNaver && (
        <p className="rounded-xl bg-panel-2 px-3 py-2 text-xs text-ink-dim">
          네이버 검색 키가 필요해요. 네이버 클라우드 <b>NAVER API HUB</b>에서 받은 Client ID·Secret을 ⚙️ 설정에 넣어 주세요 (이 기기에만 저장).
        </p>
      )}

      {/* ⭐ 내 관심사: 누르면 모으기 + 아이디어 만들기 한 번에 */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold text-ink-dim">⭐ 내 관심사 — 누르면 맞춤 아이디어 3개</span>
          <button type="button" onClick={() => setEditing(!editing)} className="text-[11px] font-semibold text-ink-faint hover:text-ink">
            {editing ? "완료" : "편집"}
          </button>
        </div>
        <div className="scrollbar-hide flex flex-wrap gap-1.5">
          {interests.map((it) => (
            <span key={it} className="inline-flex">
              <button
                type="button"
                disabled={busy || !hasNaver || editing}
                onClick={() => void collect(it, it, true)}
                className={`${chip} ${topic?.interest === it && busy ? "bg-signal text-on-signal" : "bg-panel-2 text-ink hover:bg-line"} disabled:opacity-60`}
              >
                {it}
              </button>
              {editing && (
                <button
                  type="button"
                  onClick={() => onInterests(interests.filter((x) => x !== it))}
                  className="-ml-1 rounded-full bg-alert/15 px-1.5 text-[11px] font-bold text-ink"
                  aria-label={`${it} 빼기`}
                >
                  ✕
                </button>
              )}
            </span>
          ))}
          {interests.length === 0 && !editing && <span className="text-xs text-ink-faint">아직 없어요. [편집]으로 추가해 보세요 (예: 스마트스토어 셀러, 러닝)</span>}
        </div>
        {editing && (
          <div className="flex gap-1.5">
            <input
              value={newInterest}
              onChange={(e) => setNewInterest(e.target.value.slice(0, SIGNAL_LIMITS.interestChars))}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing) addInterest();
              }}
              placeholder="관심사 추가 (예: 캠핑)"
              className="min-w-0 flex-1 rounded-xl bg-panel-2 px-3 py-2 text-sm outline-none placeholder:text-ink-faint"
            />
            <button type="button" onClick={addInterest} disabled={!newInterest.trim()} className="rounded-xl bg-signal px-3 text-xs font-bold text-on-signal disabled:opacity-40">
              추가
            </button>
          </div>
        )}
      </div>

      {/* 직접 검색 */}
      {open && (
        <div className="space-y-2 border-t border-line pt-2.5">
          <div className="flex gap-1.5">
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value.slice(0, SIGNAL_LIMITS.queryChars))}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing) void collect(query);
              }}
              placeholder="주제 (예: 엑셀 정산, 중고거래, 육아휴직)"
              className="min-w-0 flex-1 rounded-xl bg-panel-2 px-3 py-2 text-sm outline-none placeholder:text-ink-faint"
            />
            <button
              type="button"
              onClick={() => void collect(query)}
              disabled={!query.trim() || busy || !hasNaver}
              className="shrink-0 rounded-xl bg-signal px-3 text-xs font-bold text-on-signal disabled:opacity-40"
            >
              📡 모으기
            </button>
          </div>
          <div className="flex items-center gap-1.5 text-[11px]">
            {(Object.keys(SIGNAL_SOURCE_LABEL) as SignalSource[]).map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={sources[s]}
                onClick={() => setSources({ ...sources, [s]: !sources[s] })}
                className={`${chip} ${sources[s] ? "bg-signal/15 text-ink" : "bg-panel-2 text-ink-faint"}`}
              >
                {sources[s] ? "✓ " : ""}네이버 {SIGNAL_SOURCE_LABEL[s]}
              </button>
            ))}
            <span className="text-ink-faint">“불편·없나요·귀찮·추천 좀”을 붙여 찾아요</span>
          </div>
        </div>
      )}

      {busy && (
        <div className="flex items-center gap-2 rounded-xl bg-panel-2 px-3 py-2 text-xs text-ink-dim">
          <span className="flex-1 animate-pulse">
            {phase === "collecting" ? `📡 "${topic?.query}" 불편 글 모으는 중…` : `💡 기획 AI가 ${topic?.interest ? `"${topic.interest}" 맞춤 ` : ""}아이디어 만드는 중… (AI 1회)`}
          </span>
          <button type="button" onClick={stop} className="font-bold hover:text-ink">
            멈추기
          </button>
        </div>
      )}
      {error && <p className="rounded-xl bg-alert/10 px-3 py-2 text-xs text-ink">⚠️ {error}</p>}
      {notice && <p className="rounded-xl bg-signal/10 px-3 py-2 text-xs text-ink">{notice}</p>}

      {/* 모은 글 고르기 */}
      {phase === "picking" && signals.length > 0 && (
        <div className="space-y-2 border-t border-line pt-2.5">
          <div className="flex items-center gap-2 text-[11px]">
            <span className="flex-1 font-bold text-ink-dim">
              &ldquo;{topic?.query}&rdquo; 글 {signals.length}개 · {chosen.length}개 선택
            </span>
            <button type="button" onClick={() => setPicked(new Set(signals.map((s) => s.url)))} className="font-semibold text-ink-faint hover:text-ink">
              모두
            </button>
            <button type="button" onClick={() => setPicked(new Set())} className="font-semibold text-ink-faint hover:text-ink">
              비우기
            </button>
          </div>
          <ul className="thin-scroll max-h-80 space-y-1 overflow-y-auto">
            {signals.map((s) => {
              const on = picked.has(s.url);
              const href = safeHref(s.url);
              return (
                <li key={s.url} className={`flex gap-2 rounded-xl px-2.5 py-2 ${on ? "bg-panel-2" : "opacity-50"}`}>
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={() => {
                      const next = new Set(picked);
                      if (on) next.delete(s.url);
                      else next.add(s.url);
                      setPicked(next);
                    }}
                    className="mt-1 h-4 w-4 shrink-0 accent-[var(--color-signal)]"
                    aria-label={`${s.title} 고르기`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1 text-[10px] font-bold text-ink-faint">
                      <span>{SIGNAL_SOURCE_LABEL[s.source]}</span>
                      {s.date && <span>· {s.date}</span>}
                      <span>· “{s.phrase}”</span>
                    </div>
                    <p className="text-[13px] font-bold leading-snug">{s.title}</p>
                    {s.snippet && <p className="line-clamp-2 text-xs text-ink-dim">{s.snippet}</p>}
                    {href && (
                      <a href={href} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 text-[11px] text-ink-faint underline hover:text-ink">
                        <ExternalLink className="h-3 w-3" /> 원문
                      </a>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          <button
            type="button"
            onClick={() => topic && void generate(topic.query, chosen.slice(0, SIGNAL_LIMITS.toAi), topic.interest)}
            disabled={!chosen.length}
            className="w-full rounded-xl bg-signal py-2.5 text-sm font-extrabold text-on-signal disabled:opacity-40"
          >
            💡 고른 글 {Math.min(chosen.length, SIGNAL_LIMITS.toAi)}개로 아이디어 만들기 (AI 1회)
          </button>
          {chosen.length > SIGNAL_LIMITS.toAi && <p className="text-center text-[11px] text-ink-faint">AI에게는 앞의 {SIGNAL_LIMITS.toAi}개만 보내요.</p>}
        </div>
      )}
    </section>
  );
}
