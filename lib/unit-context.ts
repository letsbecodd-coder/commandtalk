"use client";

import { buildRosterContext } from "./custom-units";
import { DEFAULT_ASSETS, STORAGE_KEYS, readJSON } from "./storage";
import { formatWon } from "./format";
import { buildPerformanceContext } from "./performance";
import type { AssetState, PerformanceItem, Settings, Unit } from "./types";

/** 방별 추가 맥락: 회계팀은 잔고, 성과분석팀은 성과 보드, 개발팀은 대상 저장소, 기획실장은 현재 조직도 */
export function buildContext(unit: Unit, settings: Settings, units: Unit[]): string | undefined {
  if (unit.id === "chief") return buildRosterContext(units);
  if (unit.panel === "performance") {
    return buildPerformanceContext(readJSON<PerformanceItem[]>(STORAGE_KEYS.performance, []));
  }
  if (unit.tools.includes("github")) {
    return settings.githubRepo
      ? `[PR 대상 저장소] ${settings.githubRepo}`
      : "[PR 대상 저장소] 아직 설정되지 않음. PR 형식으로 제안은 하되, 대표님에게 설정에서 저장소를 입력하라고 안내하세요.";
  }
  if (unit.panel !== "assets") return undefined;
  const assets = readJSON<AssetState>(STORAGE_KEYS.assets, DEFAULT_ASSETS);
  const total = assets.accounts.reduce((s, a) => s + a.balance, 0);
  const pct = assets.target > 0 ? ((total / assets.target) * 100).toFixed(1) : "0";
  const lines = assets.accounts.map((a) => `- ${a.name}: ${formatWon(a.balance)}`);
  return [
    "[대표님이 입력한 현재 잔고]",
    `목표: ${formatWon(assets.target)}`,
    ...lines,
    `합계: ${formatWon(total)} (달성률 ${pct}%)`,
  ].join("\n");
}
