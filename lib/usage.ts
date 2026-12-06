/**
 * 비용 장부: 대화 기록을 지워도 남도록 따로 저장해요 (날짜별·팀별 USD 합계).
 * 모든 AI 호출은 streamChat을 거치므로 거기서 기록하고, 월 예산도 거기서 확인해요.
 */

export const USAGE_KEY = "commandtalk:usage";
export const USAGE_EVENT = "commandtalk:usage";
/** 동기화로 받은 다른 기기들의 장부 { 기기 id: 장부 } */
export const USAGE_REMOTE_KEY = "commandtalk:usage-remote";
/** 원화 환산은 대략적인 표시용이에요 (실제 청구는 제공자 사이트 기준) */
export const KRW_PER_USD = 1450;
const KEEP_DAYS = 400;

export interface UsageLedger {
  /** "YYYY-MM-DD" → 팀 id → USD */
  days: Record<string, Record<string, number>>;
  /** 월 예산 (USD). 0이면 상한 없음 */
  monthlyBudgetUsd: number;
  /** 예산을 바꾼 시각 (여러 기기 중 가장 최근 설정을 써요) */
  budgetSetAt?: number;
}

export const EMPTY_LEDGER: UsageLedger = { days: {}, monthlyBudgetUsd: 0 };

export function dayKey(d: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function hasStorage(): boolean {
  return typeof window !== "undefined" && Boolean(window.localStorage);
}

export function readLedger(): UsageLedger {
  if (!hasStorage()) return EMPTY_LEDGER;
  try {
    const v = JSON.parse(window.localStorage.getItem(USAGE_KEY) ?? "null") as Partial<UsageLedger> | null;
    return {
      days: v?.days && typeof v.days === "object" ? v.days : {},
      monthlyBudgetUsd: Number(v?.monthlyBudgetUsd) > 0 ? Number(v?.monthlyBudgetUsd) : 0,
      budgetSetAt: Number(v?.budgetSetAt) || 0,
    };
  } catch {
    return EMPTY_LEDGER;
  }
}

/** 이 기기 + 다른 기기 장부를 합친 것 (보기·예산 확인용, 저장하지 않아요) */
export function combineLedgers(own: UsageLedger, others: unknown): UsageLedger {
  let out: UsageLedger = { ...own, days: { ...own.days } };
  if (!others || typeof others !== "object") return out;
  for (const l of Object.values(others as Record<string, Partial<UsageLedger>>)) {
    if (!l || typeof l.days !== "object" || !l.days) continue;
    for (const [day, rows] of Object.entries(l.days)) {
      for (const [bucket, usd] of Object.entries(rows ?? {})) {
        if (typeof usd === "number") out = addUsageRaw(out, day, bucket, usd);
      }
    }
    if ((Number(l.budgetSetAt) || 0) > (out.budgetSetAt ?? 0)) {
      out = { ...out, monthlyBudgetUsd: Number(l.monthlyBudgetUsd) || 0, budgetSetAt: Number(l.budgetSetAt) };
    }
  }
  return out;
}

function addUsageRaw(l: UsageLedger, day: string, bucket: string, usd: number): UsageLedger {
  const row = { ...(l.days[day] ?? {}) };
  row[bucket] = (row[bucket] ?? 0) + usd;
  return { ...l, days: { ...l.days, [day]: row } };
}

export function readCombinedLedger(): UsageLedger {
  if (!hasStorage()) return EMPTY_LEDGER;
  let others: unknown = null;
  try {
    others = JSON.parse(window.localStorage.getItem(USAGE_REMOTE_KEY) ?? "null");
  } catch {
    // 무시
  }
  return combineLedgers(readLedger(), others);
}

export function writeLedger(ledger: UsageLedger) {
  if (!hasStorage()) return;
  try {
    window.localStorage.setItem(USAGE_KEY, JSON.stringify(ledger));
    window.dispatchEvent(new Event(USAGE_EVENT));
  } catch {
    // 저장 공간이 가득 차도 앱은 계속 동작해요
  }
}

export function addUsage(ledger: UsageLedger, bucket: string, usd: number, now = new Date()): UsageLedger {
  if (!(usd > 0)) return ledger;
  const key = dayKey(now);
  const day = { ...(ledger.days[key] ?? {}) };
  day[bucket] = (day[bucket] ?? 0) + usd;
  // 오래된 날짜는 KEEP_DAYS개만 남겨요
  const kept = Object.keys({ ...ledger.days, [key]: day })
    .sort()
    .slice(-KEEP_DAYS);
  const days: UsageLedger["days"] = {};
  for (const k of kept) days[k] = k === key ? day : ledger.days[k];
  return { ...ledger, days };
}

export function recordUsage(bucket: string, usd: number | null) {
  if (!usd || !hasStorage()) return;
  writeLedger(addUsage(readLedger(), bucket, usd));
}

export interface UsageSummary {
  today: number;
  month: number;
  /** 이번 달 팀별 (큰 순) */
  byBucket: { bucket: string; usd: number }[];
  /** 최근 14일 (오래된 순) */
  recent: { day: string; usd: number }[];
  budget: number;
  /** 예산 대비 비율 (예산 없으면 0) */
  ratio: number;
}

const sum = (r: Record<string, number> | undefined) => Object.values(r ?? {}).reduce((a, b) => a + b, 0);

export function summarize(ledger: UsageLedger, now = new Date()): UsageSummary {
  const monthPrefix = dayKey(now).slice(0, 8);
  const buckets: Record<string, number> = {};
  let month = 0;
  for (const [day, rows] of Object.entries(ledger.days)) {
    if (!day.startsWith(monthPrefix)) continue;
    for (const [b, usd] of Object.entries(rows)) {
      buckets[b] = (buckets[b] ?? 0) + usd;
      month += usd;
    }
  }
  const recent = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 13 + i);
    const key = dayKey(d);
    return { day: key, usd: sum(ledger.days[key]) };
  });
  return {
    today: sum(ledger.days[dayKey(now)]),
    month,
    byBucket: Object.entries(buckets)
      .map(([bucket, usd]) => ({ bucket, usd }))
      .sort((a, b) => b.usd - a.usd),
    recent,
    budget: ledger.monthlyBudgetUsd,
    ratio: ledger.monthlyBudgetUsd > 0 ? month / ledger.monthlyBudgetUsd : 0,
  };
}

/** 이번 달 예산을 다 썼으면 안내 문구, 아니면 null */
export function budgetBlock(ledger: UsageLedger = readCombinedLedger(), now = new Date()): string | null {
  const s = summarize(ledger, now);
  if (!s.budget || s.month < s.budget) return null;
  return `이번 달 AI 예산(${formatUsd(s.budget)})을 다 썼어요. 팀 목록의 💸 비용 화면에서 예산을 올리거나 다음 달까지 기다려 주세요.`;
}

export function formatUsd(usd: number): string {
  if (usd === 0) return "$0";
  if (usd < 0.01) return "<$0.01";
  return `$${usd < 10 ? usd.toFixed(2) : usd.toFixed(1)}`;
}

export function formatKrwApprox(usd: number): string {
  return `약 ${Math.round(usd * KRW_PER_USD).toLocaleString("ko-KR")}원`;
}
