"use client";

import { streamChat } from "./chat-client";
import { LIMITS } from "./chat-protocol";
import { getModel, resolveModelId } from "./models";
import { buildContext } from "./unit-context";
import { getUnit, UNITS } from "./units";
import { parseIdeas, readWorks, type Idea } from "./ideas";
import {
  NAVER_ID_HEADER,
  NAVER_SECRET_HEADER,
  signalIdeasPrompt,
  signalsAsSources,
  type Signal,
  type SignalResponse,
  type SignalSource,
} from "./signal-protocol";
import type { Settings } from "./types";

/** 📡 네이버 블로그·카페에서 불편 신호 모으기 (키는 헤더로만) */
export async function fetchSignals(settings: Settings, query: string, sources: SignalSource[], signal?: AbortSignal): Promise<SignalResponse> {
  const id = settings.keys.naverId?.trim();
  const secret = settings.keys.naverSecret?.trim();
  if (!id || !secret) throw new Error("네이버 검색 키가 없어요. ⚙️ 설정에서 Client ID와 Secret을 넣어 주세요.");
  const res = await fetch("/api/tools/signals", {
    method: "POST",
    headers: { "content-type": "application/json", [NAVER_ID_HEADER]: id, [NAVER_SECRET_HEADER]: secret },
    body: JSON.stringify({ query, sources }),
    signal,
  });
  const data = (await res.json().catch(() => null)) as (SignalResponse & { error?: string }) | null;
  if (!res.ok || !data || !Array.isArray(data.signals)) throw new Error(data?.error ?? "신호를 모으지 못했어요.");
  return data;
}

export interface SignalIdeasResult {
  ideas: Idea[];
  dropped: string[];
  /** AI가 정리한 불편 요약 (```ideas 블록 앞부분) */
  summary: string;
}

/** 💡 기획 AI로 신호 → 아이디어 카드 (대화 기록에는 안 남아요) */
export async function ideasFromSignals(
  settings: Settings,
  query: string,
  signals: Signal[],
  interest: string | undefined,
  signal: AbortSignal,
  onText?: (soFar: string) => void,
): Promise<SignalIdeasResult> {
  const unit = getUnit("chief");
  if (!unit || !signals.length) return { ideas: [], dropped: [], summary: "" };
  const model = getModel(resolveModelId(unit, settings));
  const apiKey = model && settings.keys[model.provider];
  if (!model || !apiKey) throw new Error("💡 기획 AI 키가 없어요. ⚙️ 설정에서 넣어 주세요.");
  let out = "";
  let error: string | null = null;
  for await (const ev of streamChat(
    {
      unitId: unit.id,
      modelId: model.id,
      messages: [{ role: "user", content: signalIdeasPrompt(query, signals, interest).slice(0, LIMITS.messageChars) }],
      context: buildContext(unit, settings, UNITS),
    },
    apiKey,
    signal,
  )) {
    if (ev.type === "text") {
      out += ev.text;
      onText?.(out);
    } else if (ev.type === "error") error = ev.message;
  }
  // 어느 AI의 키 문제인지 바로 알 수 있게 모델 이름을 붙여요
  if (error && !out) throw new Error(`💡 기획 AI(${model.label}): ${error}`);
  const parsed = parseIdeas(out, signalsAsSources(signals), readWorks());
  if (!parsed) throw new Error("아이디어 카드를 읽지 못했어요. 한 번 더 해 주세요.");
  const summary = out.replace(/```ideas[\s\S]*$/, "").trim();
  return {
    ideas: parsed.ideas.map((i) => (interest ? { ...i, interest } : i)),
    dropped: parsed.dropped,
    summary,
  };
}
