"use client";

import { streamChat } from "./chat-client";
import { LIMITS } from "./chat-protocol";
import { getModel, resolveModelId } from "./models";
import { buildContext } from "./unit-context";
import { getUnit, UNITS } from "./units";
import { parseVerdicts, verifyPrompt, type Idea, type IdeaVerdict } from "./ideas";
import type { Settings } from "./types";

/** 🔍 검증 톡방의 AI로 아이디어 카드들을 한 번에 검증 (대화 기록에는 안 남아요) */
export async function verifyIdeas(settings: Settings, ideas: Idea[], signal: AbortSignal): Promise<Record<string, IdeaVerdict>> {
  const unit = getUnit("redteam");
  if (!unit || !ideas.length) return {};
  const model = getModel(resolveModelId(unit, settings));
  const apiKey = model && settings.keys[model.provider];
  if (!model || !apiKey) throw new Error("검증 AI 키가 없어요.");
  let out = "";
  let error: string | null = null;
  for await (const ev of streamChat(
    {
      unitId: unit.id,
      modelId: model.id,
      messages: [{ role: "user", content: verifyPrompt(ideas).slice(0, LIMITS.messageChars) }],
      context: buildContext(unit, settings, UNITS),
    },
    apiKey,
    signal,
  )) {
    if (ev.type === "text") out += ev.text;
    else if (ev.type === "error") error = ev.message;
  }
  if (error && !out) throw new Error(error);
  const verdicts = parseVerdicts(out, ideas);
  if (!Object.keys(verdicts).length) throw new Error("검증 결과를 읽지 못했어요.");
  return verdicts;
}
