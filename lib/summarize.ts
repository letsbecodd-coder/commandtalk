"use client";

import { streamChat } from "./chat-client";
import { MEMORIES_KEY, MEMORY_UNIT, chunkToSummarize, parseMemory, readMemory, summarizerPrompt, writeMemory } from "./memory";
import { getModel, resolveModelId } from "./models";
import { notifyExternalChange } from "./storage";
import type { ChatMessage, Settings, Unit } from "./types";

/**
 * 오래된 대화를 장기 기억으로 요약 (가벼운 모델 1회).
 * 요약할 게 없거나, 키가 없거나, 예산을 다 썼으면 조용히 건너뛰어요.
 * 반환: 요약했으면 true
 */
export async function summarizeIfNeeded(unit: Unit, settings: Settings, messages: ChatMessage[]): Promise<boolean> {
  const memory = readMemory(unit.id);
  const chunk = chunkToSummarize(messages, memory);
  if (!chunk) return false;
  const model = getModel(resolveModelId(MEMORY_UNIT, settings));
  const apiKey = model && settings.keys[model.provider];
  if (!model || !apiKey) return false;

  let reply = "";
  const events = streamChat(
    {
      unitId: MEMORY_UNIT.id,
      modelId: model.id,
      messages: [{ role: "user", content: summarizerPrompt(unit, memory?.summary ?? "", chunk) }],
      customUnit: { systemPrompt: MEMORY_UNIT.systemPrompt, tier: "light" },
    },
    apiKey,
    AbortSignal.timeout(90_000),
  );
  for await (const ev of events) {
    if (ev.type === "text") reply += ev.text;
    else if (ev.type === "error") throw new Error(ev.message);
  }
  const summary = parseMemory(reply);
  if (!summary) throw new Error("기억 요약 형식을 읽지 못했어요.");

  // 그 사이 다른 기기·대표님이 기억을 고쳤으면 덮지 않아요
  const latest = readMemory(unit.id);
  if ((latest?.updatedAt ?? 0) !== (memory?.updatedAt ?? 0)) return false;
  writeMemory(unit.id, { summary, upTo: chunk[chunk.length - 1].createdAt, updatedAt: Date.now() });
  notifyExternalChange([MEMORIES_KEY]);
  return true;
}
