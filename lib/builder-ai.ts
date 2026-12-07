"use client";

import { streamChat } from "./chat-client";
import { LIMITS } from "./chat-protocol";
import { briefContext } from "./memory";
import { getModel, resolveModelId } from "./models";
import { BUILDER_UNIT } from "./works";
import type { Settings } from "./types";

/** 빌더 콘솔 도우미 1회 호출 → 전체 답변 (대표 브리프를 맥락으로 함께 보내요) */
export async function askBuilder(
  settings: Settings,
  prompt: string,
  signal: AbortSignal,
  onText?: (soFar: string) => void,
): Promise<string> {
  const model = getModel(resolveModelId(BUILDER_UNIT, settings));
  const apiKey = model && settings.keys[model.provider];
  if (!model || !apiKey) throw new Error("AI 키가 없어요. ⚙️ 설정에서 키를 넣어 주세요.");
  let out = "";
  let error: string | null = null;
  for await (const ev of streamChat(
    {
      unitId: BUILDER_UNIT.id,
      modelId: model.id,
      messages: [{ role: "user", content: prompt.slice(0, LIMITS.messageChars) }],
      context: briefContext(),
      customUnit: { systemPrompt: BUILDER_UNIT.systemPrompt, tier: BUILDER_UNIT.defaultTier },
    },
    apiKey,
    signal,
  )) {
    if (ev.type === "text") {
      out += ev.text;
      onText?.(out);
    } else if (ev.type === "error") error = ev.message;
  }
  if (error && !out) throw new Error(error);
  return out;
}
