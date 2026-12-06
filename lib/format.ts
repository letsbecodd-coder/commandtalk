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

/**
 * 남은 금액을 월 저축액으로 나눠 달성 예상 시점을 계산해요 (이자·수익률은 넣지 않은 단순 계산).
 * 이미 달성했으면 months = 0, 저축액이 없으면 null.
 */
export function projectGoal(remaining: number, monthly: number | undefined, from = new Date()) {
  if (remaining <= 0) return { months: 0, label: "목표 달성 🎉" };
  if (!monthly || monthly <= 0) return null;
  const months = Math.ceil(remaining / monthly);
  const d = new Date(from.getFullYear(), from.getMonth() + months, 1);
  const years = Math.floor(months / 12);
  const rest = months % 12;
  const span = years ? `${years}년${rest ? ` ${rest}개월` : ""}` : `${rest}개월`;
  return { months, label: `${d.getFullYear()}년 ${d.getMonth() + 1}월 달성 예상 (${span} 뒤)` };
}

export function formatTime(ts: number): string {
  const d = new Date(ts);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  return sameDay
    ? d.toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", hour12: false })
    : d.toLocaleDateString("ko-KR", { month: "numeric", day: "numeric" });
}
