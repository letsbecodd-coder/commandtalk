"use client";

import { useState } from "react";
import { Check, Pencil, X } from "lucide-react";
import ProgressBar from "./ui/ProgressBar";
import { DEFAULT_ASSETS, STORAGE_KEYS, usePersistentState } from "@/lib/storage";
import { formatManWon, formatTime, formatWon, projectGoal } from "@/lib/format";
import type { AssetState } from "@/lib/types";

const ACCOUNT_COLORS = ["bg-signal", "bg-amber", "bg-sky-400", "bg-fuchsia-400"];
const ACCOUNT_DOTS = ["text-signal", "text-amber", "text-sky-400", "text-fuchsia-400"];

/** "1,234,000" → 1234000 */
function parseAmount(input: string): number {
  const n = Number(input.replace(/[^\d]/g, ""));
  return Number.isFinite(n) ? n : 0;
}

function withCommas(input: string): string {
  const digits = input.replace(/[^\d]/g, "");
  return digits ? Number(digits).toLocaleString("ko-KR") : "";
}

export default function AssetDashboard() {
  const [assets, setAssets] = usePersistentState<AssetState>(
    STORAGE_KEYS.assets,
    DEFAULT_ASSETS,
  );
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Record<string, string>>({});

  const total = assets.accounts.reduce((s, a) => s + a.balance, 0);
  const pct = assets.target > 0 ? (total / assets.target) * 100 : 0;
  const remaining = Math.max(0, assets.target - total);
  const projection = projectGoal(remaining, assets.monthlySaving);

  function startEdit() {
    setDraft({
      target: assets.target.toLocaleString("ko-KR"),
      monthly: assets.monthlySaving ? assets.monthlySaving.toLocaleString("ko-KR") : "",
      ...Object.fromEntries(
        assets.accounts.map((a) => [a.id, a.balance ? a.balance.toLocaleString("ko-KR") : ""]),
      ),
    });
    setEditing(true);
  }

  function save() {
    setAssets({
      target: parseAmount(draft.target ?? "") || DEFAULT_ASSETS.target,
      accounts: assets.accounts.map((a) => ({
        ...a,
        balance: parseAmount(draft[a.id] ?? ""),
      })),
      updatedAt: Date.now(),
      monthlySaving: parseAmount(draft.monthly ?? "") || undefined,
    });
    setEditing(false);
  }

  return (
    <section className="border-b border-line bg-panel/70 px-4 py-4 md:px-6">
      <div className="mx-auto max-w-3xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="font-mono text-[10px] text-ink-faint">
              ASSET STATUS · 목표 {formatManWon(assets.target)}
            </p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-ink">
              {formatWon(total)}
            </p>
            <p className="mt-0.5 text-xs text-ink-dim">
              달성률{" "}
              <span className="font-mono font-semibold text-signal">
                {pct.toFixed(1)}%
              </span>
              {" · "}남은 금액 {formatManWon(remaining)}
            </p>
            <p className="mt-1 text-xs font-semibold text-ink-dim">
              {projection
                ? `📅 ${projection.label}`
                : "📅 월 저축액을 넣으면 달성 예상 시점을 알려 드려요"}
              {assets.monthlySaving ? (
                <span className="font-normal text-ink-faint"> · 매달 {formatManWon(assets.monthlySaving)}</span>
              ) : null}
            </p>
          </div>
          {editing ? (
            <div className="flex gap-1">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="rounded-md p-2 text-ink-dim hover:bg-panel-2"
                aria-label="취소"
              >
                <X className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={save}
                className="rounded-md bg-signal p-2 text-on-signal hover:brightness-110"
                aria-label="저장"
              >
                <Check className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={startEdit}
              className="flex items-center gap-1 rounded-md border border-line px-2.5 py-1.5 text-xs text-ink-dim hover:border-line-strong hover:text-ink"
            >
              <Pencil className="h-3.5 w-3.5" /> 잔고 수정
            </button>
          )}
        </div>

        <div className="mt-3">
          <ProgressBar
            max={assets.target}
            segments={assets.accounts.map((a, i) => ({
              value: a.balance,
              label: a.name,
              className: ACCOUNT_COLORS[i % ACCOUNT_COLORS.length],
            }))}
          />
        </div>

        <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
          {assets.accounts.map((a, i) => (
            <li key={a.id} className="rounded-lg border border-line bg-void/60 px-3 py-2">
              <p className="flex items-center gap-1.5 text-xs text-ink-dim">
                <span className={ACCOUNT_DOTS[i % ACCOUNT_DOTS.length]}>●</span>
                {a.name}
              </p>
              {editing ? (
                <AmountInput
                  value={draft[a.id] ?? ""}
                  onChange={(v) => setDraft((d) => ({ ...d, [a.id]: v }))}
                  label={`${a.name} 잔고`}
                />
              ) : (
                <p className="mt-0.5 font-mono text-sm tabular-nums">{formatWon(a.balance)}</p>
              )}
            </li>
          ))}
        </ul>

        {editing && (
          <label className="mt-2 flex items-center gap-2 text-xs text-ink-dim">
            월 저축액
            <AmountInput
              value={draft.monthly ?? ""}
              onChange={(v) => setDraft((d) => ({ ...d, monthly: v }))}
              label="월 저축액"
            />
          </label>
        )}

        {editing && (
          <label className="mt-2 flex items-center gap-2 text-xs text-ink-dim">
            목표 금액
            <AmountInput
              value={draft.target ?? ""}
              onChange={(v) => setDraft((d) => ({ ...d, target: v }))}
              label="목표 금액"
            />
          </label>
        )}

        <p className="mt-2 text-[11px] text-ink-faint">
          {assets.updatedAt
            ? `마지막 수정 ${formatTime(assets.updatedAt)} · `
            : "잔고를 입력하면 이 브라우저에만 저장돼요 · "}
          참고용 화면이며 실제 결정은 대표님이 합니다.
        </p>
      </div>
    </section>
  );
}

function AmountInput({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
}) {
  return (
    <span className="mt-1 flex items-center gap-1">
      <input
        type="text"
        inputMode="numeric"
        aria-label={label}
        value={value}
        onChange={(e) => onChange(withCommas(e.target.value))}
        placeholder="0"
        className="w-full min-w-0 rounded border border-line bg-void px-2 py-1 text-right font-mono text-base tabular-nums text-ink focus:border-signal/60 focus:outline-none md:text-sm"
      />
      <span className="text-xs text-ink-faint">원</span>
    </span>
  );
}
