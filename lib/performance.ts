import type { MetricKey, PerformanceItem, PerformanceKind } from "./types";

export interface MetricDef {
  key: MetricKey;
  label: string;
  unit?: string;
}

/** 종류별로 입력받는 지표 */
export const METRICS: Record<PerformanceKind, MetricDef[]> = {
  content: [
    { key: "views", label: "조회수" },
    { key: "likes", label: "좋아요" },
    { key: "comments", label: "댓글" },
    { key: "shares", label: "저장·공유" },
    { key: "retention", label: "평균 시청 지속률", unit: "%" },
  ],
  game: [
    { key: "plays", label: "플레이 수" },
    { key: "avgMinutes", label: "평균 플레이", unit: "분" },
    { key: "returnRate", label: "재방문율", unit: "%" },
  ],
};

export const KIND_LABEL: Record<PerformanceKind, string> = {
  content: "콘텐츠",
  game: "게임·툴",
};

export const PLATFORM_PRESETS: Record<PerformanceKind, string[]> = {
  content: ["유튜브 쇼츠", "인스타 릴스", "스레드", "틱톡"],
  game: ["웹", "모바일", "PC"],
};

/** 반응률: (좋아요+댓글+저장·공유) / 조회수 */
export function engagementRate(item: PerformanceItem): number | null {
  const m = item.metrics;
  if (item.kind !== "content" || !m.views) return null;
  return (((m.likes ?? 0) + (m.comments ?? 0) + (m.shares ?? 0)) / m.views) * 100;
}

/** 성과분석팀에게 넘길 성과 데이터 (최근 40건) */
export function buildPerformanceContext(items: PerformanceItem[]): string {
  if (!items.length) {
    return "[성과 보드] 아직 입력된 데이터가 없어요. 대표님에게 어떤 지표를 입력하면 좋을지 안내하세요.";
  }
  const recent = [...items].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 40);
  const lines = recent.map((item) => {
    const metrics = METRICS[item.kind]
      .filter((d) => item.metrics[d.key] != null)
      .map((d) => `${d.label} ${item.metrics[d.key]}${d.unit ?? ""}`);
    const er = engagementRate(item);
    if (er != null) metrics.push(`반응률 ${er.toFixed(2)}%`);
    return `- [${KIND_LABEL[item.kind]}·${item.platform}] ${item.title} (${item.date || "날짜 없음"}): ${
      metrics.join(", ") || "지표 없음"
    }${item.memo ? ` / 메모: ${item.memo}` : ""}`;
  });
  return ["[성과 보드 — 대표님이 직접 입력한 데이터]", ...lines].join("\n");
}
