const won = new Intl.NumberFormat("ko-KR");

export function formatWon(value: number): string {
  return `${won.format(Math.round(value))}원`;
}

/** 70,000,000 → "7,000만 원" */
export function formatManWon(value: number): string {
  const man = value / 10_000;
  return `${won.format(Math.round(man * 10) / 10)}만 원`;
}

/** 비용 표시용 대략적인 환율 */
export const KRW_PER_USD = 1400;

export function formatCostKrw(usd: number): string {
  const krw = usd * KRW_PER_USD;
  return krw < 1 ? "≈₩1 미만" : `≈₩${won.format(Math.round(krw))}`;
}

/** 1234 → "1.2k" */
export function formatTokens(n: number): string {
  return n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n);
}

export function formatTime(ts: number): string {
  const d = new Date(ts);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  return sameDay
    ? d.toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", hour12: false })
    : d.toLocaleDateString("ko-KR", { month: "numeric", day: "numeric" });
}
