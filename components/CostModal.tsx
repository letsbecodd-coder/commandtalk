"use client";

import { useState } from "react";
import Modal from "./ui/Modal";
import { useUsage } from "@/lib/use-usage";
import { formatKrwApprox, formatUsd, readLedger, summarize, writeLedger } from "@/lib/usage";
import type { Unit } from "@/lib/types";

const EXTRA_NAMES: Record<string, string> = { "custom-tuner": "🎛️ 지침 다듬기", "custom-memory": "🧠 기억 정리", "custom-builder": "🏗️ 빌더 콘솔" };

/** 💸 비용 대시보드: 오늘·이번 달·팀별·최근 14일 + 월 예산 상한 */
export default function CostModal({ units, onClose }: { units: Unit[]; onClose: () => void }) {
  const ledger = useUsage();
  const s = summarize(ledger);
  const [budgetText, setBudgetText] = useState(ledger.monthlyBudgetUsd ? String(ledger.monthlyBudgetUsd) : "");
  const [active, setActive] = useState<number | null>(null);

  const nameOf = (id: string) => {
    const u = units.find((x) => x.id === id);
    return u ? `${u.emoji} ${u.name}` : (EXTRA_NAMES[id] ?? "🗃️ 해체된 팀");
  };
  const maxDay = Math.max(...s.recent.map((d) => d.usd), 0.0001);
  const maxBucket = Math.max(...s.byBucket.map((b) => b.usd), 0.0001);
  const budgetValue = Number(budgetText);
  const budgetValid = budgetText === "" || (Number.isFinite(budgetValue) && budgetValue >= 0 && budgetValue <= 10000);
  const budgetDirty = (budgetText === "" ? 0 : budgetValue) !== ledger.monthlyBudgetUsd;
  const pct = Math.min(100, Math.round(s.ratio * 100));
  const hovered = active === null ? null : s.recent[active];

  return (
    <Modal title="💸 AI 비용" onClose={onClose}>
      <div className="grid grid-cols-2 gap-2">
        <Tile label="오늘" usd={s.today} />
        <Tile label="이번 달" usd={s.month} />
      </div>

      <section className="mt-4 rounded-2xl bg-panel-2 p-3">
        <div className="flex items-baseline justify-between">
          <h3 className="text-sm font-bold">월 예산</h3>
          <span className="text-xs text-ink-dim">
            {s.budget ? `${formatUsd(s.month)} / ${formatUsd(s.budget)} (${pct}%)` : "상한 없음"}
          </span>
        </div>
        {s.budget > 0 && (
          <div
            className="mt-2 h-2.5 overflow-hidden rounded-full bg-panel"
            role="meter"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
            aria-label="월 예산 사용률"
          >
            <div
              className={`h-full rounded-full ${s.ratio >= 1 ? "bg-alert" : s.ratio >= 0.8 ? "bg-amber" : "bg-signal"}`}
              style={{ width: `${Math.max(pct, 2)}%` }}
            />
          </div>
        )}
        {s.ratio >= 1 && <p className="mt-2 text-xs font-semibold text-alert">⛔ 예산을 다 써서 AI 호출이 멈췄어요.</p>}
        {s.ratio >= 0.8 && s.ratio < 1 && (
          <p className="mt-2 text-xs font-semibold text-amber">⚠️ 예산의 80%를 넘었어요.</p>
        )}
        <div className="mt-3 flex items-center gap-2">
          <span className="text-sm text-ink-dim">$</span>
          <input
            inputMode="decimal"
            value={budgetText}
            onChange={(e) => setBudgetText(e.target.value.replace(/[^0-9.]/g, "").slice(0, 8))}
            placeholder="예: 10 (비우면 상한 없음)"
            className="min-w-0 flex-1 rounded-xl bg-panel px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-signal/40"
          />
          <button
            type="button"
            disabled={!budgetValid || !budgetDirty}
            onClick={() =>
              writeLedger({
                ...readLedger(),
                monthlyBudgetUsd: budgetText === "" ? 0 : budgetValue,
                budgetSetAt: Date.now(),
              })
            }
            className="rounded-full bg-signal px-4 py-2 text-xs font-bold text-on-signal disabled:opacity-40"
          >
            저장
          </button>
        </div>
        <p className="mt-1.5 text-[11px] text-ink-faint">
          예산에 닿으면 이 기기에서 AI 호출을 막아요. 제공자 사이트의 사용 한도도 함께 걸어 두면 더 안전해요.
        </p>
      </section>

      <section className="mt-4">
        <h3 className="text-sm font-bold">최근 14일</h3>
        <p className="mt-0.5 h-4 text-[11px] text-ink-dim" aria-live="polite">
          {hovered ? `${hovered.day.slice(5).replace("-", "/")} · ${formatUsd(hovered.usd)}` : "막대를 누르면 금액이 보여요"}
        </p>
        <div className="mt-2 flex h-28 items-end gap-[2px] border-b border-line" onMouseLeave={() => setActive(null)}>
          {s.recent.map((d, i) => (
            <button
              key={d.day}
              type="button"
              onMouseEnter={() => setActive(i)}
              onFocus={() => setActive(i)}
              onClick={() => setActive(i)}
              className="flex h-full flex-1 items-end"
              aria-label={`${d.day} ${formatUsd(d.usd)}`}
            >
              <span
                className={`w-full rounded-t-[4px] ${active === i ? "bg-signal" : "bg-signal/60"}`}
                style={{ height: d.usd > 0 ? `${Math.max(4, (d.usd / maxDay) * 100)}%` : "0" }}
              />
            </button>
          ))}
        </div>
        <div className="mt-1 flex justify-between text-[10px] text-ink-faint">
          <span>{s.recent[0].day.slice(5).replace("-", "/")}</span>
          <span>오늘</span>
        </div>
      </section>

      <section className="mt-4">
        <h3 className="text-sm font-bold">이번 달 팀별</h3>
        {s.byBucket.length === 0 ? (
          <p className="py-4 text-center text-xs text-ink-faint">아직 기록이 없어요. 이제부터 쓰는 비용이 쌓여요.</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {s.byBucket.map((b) => (
              <li key={b.bucket} className="text-xs">
                <div className="flex justify-between">
                  <span className="truncate">{nameOf(b.bucket)}</span>
                  <span className="shrink-0 font-semibold tabular-nums">{formatUsd(b.usd)}</span>
                </div>
                <div className="mt-1 h-1.5 rounded-full bg-panel-2">
                  <div
                    className="h-full rounded-full bg-signal/70"
                    style={{ width: `${Math.max(2, (b.usd / maxBucket) * 100)}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="mt-4 text-[11px] text-ink-faint">
        토큰 수로 계산한 예상 금액이에요. 실제 청구는 각 제공자 사이트 기준이고, 웹 검색(Tavily) 비용은 빠져 있어요.
        원화는 1달러 1,450원으로 대략 계산했어요.
      </p>
    </Modal>
  );
}

function Tile({ label, usd }: { label: string; usd: number }) {
  return (
    <div className="rounded-2xl bg-panel-2 p-3">
      <p className="text-[11px] font-semibold text-ink-faint">{label}</p>
      <p className="text-2xl font-extrabold tabular-nums">{formatUsd(usd)}</p>
      <p className="text-[11px] text-ink-dim">{formatKrwApprox(usd)}</p>
    </div>
  );
}
