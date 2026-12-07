"use client";

import { DEFAULT_ASSETS, STORAGE_KEYS, readJSON } from "./storage";
import { formatWon, projectGoal } from "./format";
import { buildPerformanceContext } from "./performance";
import { buildRatingContext, buildTweakContext } from "./unit-tweaks";
import { briefContext, memoryContext } from "./memory";
import { buildWorksContext } from "./works";
import { buildIdeasContext } from "./ideas";
import type { AssetState, PerformanceItem, Settings, Unit } from "./types";

/** 방별 추가 맥락: 회계팀은 잔고, 성과분석팀은 성과 보드, 개발팀은 대상 저장소, 기획실장은 현재 조직도 */
export function buildContext(unit: Unit, settings: Settings, units: Unit[]): string | undefined {
  // 대표 브리프 → 팀 고유 맥락 → 장기 기억 → 대표님이 정한 추가 지침
  return (
    [briefContext(), baseContext(unit, settings, units), memoryContext(unit.id), buildTweakContext(unit.id)]
      .filter(Boolean)
      .join("\n\n") || undefined
  );
}

function baseContext(unit: Unit, settings: Settings, units: Unit[]): string | undefined {
  // 기획·개발·검증은 작업물 목록을 늘 알아요
  const works = unit.legacy || unit.custom ? undefined : buildWorksContext();
  // 💡 기획은 보관함도 알아요 (거절한 아이디어 다시 안 가져오기)
  const ideas = unit.id === "chief" ? buildIdeasContext() : undefined;
  return [legacyContext(unit, settings, units), works, ideas].filter(Boolean).join("\n\n") || undefined;
}

function legacyContext(unit: Unit, settings: Settings, units: Unit[]): string | undefined {
  if (unit.panel === "performance") {
    return [
      buildPerformanceContext(readJSON<PerformanceItem[]>(STORAGE_KEYS.performance, [])),
      buildRatingContext(units),
    ]
      .filter(Boolean)
      .join("\n\n");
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
    assets.monthlySaving
      ? `월 저축액: ${formatWon(assets.monthlySaving)} → ${projectGoal(Math.max(0, assets.target - total), assets.monthlySaving)?.label} (이자 제외 단순 계산)`
      : "월 저축액: 아직 입력 안 함",
  ].join("\n");
}
