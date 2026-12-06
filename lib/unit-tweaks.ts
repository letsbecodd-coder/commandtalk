"use client";

import { readJSON, STORAGE_KEYS } from "./storage";
import type { ChatMessage, Unit } from "./types";

/**
 * 팀 지침 조정: 대표님이 정한 "추가 지침"을 팀의 기본 지침 뒤에 덧붙여요.
 * 기본 지침(서버)은 건드리지 않아서 언제든 비우면 원래대로 돌아가요.
 */
export interface UnitTweak {
  current: string;
  /** 되돌리기용 이전 버전 (최근 5개) */
  history: string[];
  updatedAt: number;
}

export const TWEAK_LIMITS = { chars: 1500, history: 5, complaintChars: 500 } as const;

export function readTweaks(): Record<string, UnitTweak> {
  const v = readJSON<Record<string, UnitTweak>>(STORAGE_KEYS.unitTweaks, {});
  return v && typeof v === "object" ? v : {};
}

export function buildTweakContext(unitId: string): string | undefined {
  const t = readTweaks()[unitId]?.current?.trim();
  if (!t) return undefined;
  return `[대표님이 정한 추가 지침 — 기본 지침과 부딪히면 이쪽을 따르세요. 단, 출처·안전 규칙은 그대로 지켜요]\n${t.slice(0, TWEAK_LIMITS.chars)}`;
}

/** 지침 다듬기 전용 가벼운 도우미 (서버에는 신설 팀처럼 전달돼요) */
export const TUNER_UNIT: Unit = {
  id: "custom-tuner",
  number: 0,
  emoji: "🎛️",
  name: "지침 조정 도우미",
  callsign: "지침 도우미",
  role: "팀 추가 지침 다듬기",
  systemPrompt: [
    "당신은 AI 팀의 '추가 지침'을 다듬는 도우미예요.",
    "대표님의 불만이나 요청을 읽고, 그 팀이 앞으로 지킬 추가 지침을 짧고 구체적인 문장 목록(3~8줄)으로 고쳐 쓰세요.",
    "기존 추가 지침 중 여전히 유효한 내용은 살리고, 충돌하는 내용은 새 요청 기준으로 바꾸세요.",
    "출처 표시, 투자 참고용 표시, 안전 규칙을 없애는 지침은 만들지 마세요.",
    "답변은 한두 줄 설명 뒤에 아래 형식만 쓰세요.",
    "```tweak",
    "(새 추가 지침 전체)",
    "```",
  ].join("\n"),
  defaultTier: "light",
  tools: [],
  custom: true,
};

export function tunerPrompt(unit: Unit, current: string, complaint: string): string {
  return [
    `[팀] ${unit.emoji} ${unit.name} — ${unit.role}`,
    "[지금 추가 지침]",
    current.trim() || "(없음)",
    "",
    "[대표님 요청]",
    complaint.slice(0, TWEAK_LIMITS.complaintChars),
  ].join("\n");
}

export function parseTweak(text: string): string | null {
  const m = text.match(/```tweak[^\n]*\n([\s\S]*?)```/);
  const body = m?.[1].trim();
  return body ? body.slice(0, TWEAK_LIMITS.chars) : null;
}

/** 성과분석팀에게 줄 👍👎 요약 (팀별 개수 + 최근 👎 답변 앞부분) */
export function buildRatingContext(units: Unit[]): string | undefined {
  const histories = readJSON<Record<string, ChatMessage[]>>(STORAGE_KEYS.histories, {});
  const rows: string[] = [];
  const downs: { at: number; line: string }[] = [];
  for (const u of units) {
    const rated = (histories[u.id] ?? []).filter((m) => m.meta?.rating);
    if (!rated.length) continue;
    const up = rated.filter((m) => m.meta?.rating === "up").length;
    rows.push(`- ${u.callsign}: 👍 ${up} · 👎 ${rated.length - up}`);
    for (const m of rated) {
      if (m.meta?.rating === "down") {
        downs.push({ at: m.createdAt, line: `- ${u.callsign}: "${m.content.replace(/\s+/g, " ").slice(0, 120)}…"` });
      }
    }
  }
  if (!rows.length) return undefined;
  const recent = downs.sort((a, b) => b.at - a.at).slice(0, 5).map((d) => d.line);
  return [
    "[대표님의 답변 평가]",
    ...rows,
    ...(recent.length ? ["최근 👎 받은 답변 (앞부분):", ...recent] : []),
    "평가가 쌓인 팀에는 '지침 조정' 제안을 해 주세요 (예: 어떤 추가 지침을 넣으면 좋을지).",
  ].join("\n");
}
