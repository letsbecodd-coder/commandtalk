"use client";

import { KEY_HEADER, type ChatRequest, type ChatStreamEvent } from "./chat-protocol";
import { estimateCostUsd } from "./models";
import { budgetBlock, recordUsage } from "./usage";
import { SEARCH_KEY_HEADER, type SearchRequest, type SearchResponse } from "./search-protocol";

/** /api/tools/search 호출 */
export async function searchWeb(
  body: SearchRequest,
  apiKey: string,
  signal: AbortSignal,
): Promise<SearchResponse> {
  const res = await fetch("/api/tools/search", {
    method: "POST",
    headers: { "content-type": "application/json", [SEARCH_KEY_HEADER]: apiKey },
    body: JSON.stringify(body),
    signal,
  });
  const data = (await res.json().catch(() => null)) as (SearchResponse & { error?: string }) | null;
  if (!res.ok || !data) throw new Error(data?.error ?? `검색 서버 오류 (${res.status})`);
  return data;
}

/** 답변에 [1] 같은 출처 번호나 URL이 있는지 */
export function hasCitations(text: string): boolean {
  return /\[\d+\]/.test(text) || /https?:\/\/\S+/.test(text);
}

/** /api/chat에 요청하고 NDJSON 이벤트를 하나씩 돌려줘요. */
export async function* streamChat(
  body: ChatRequest,
  apiKey: string,
  signal: AbortSignal,
): AsyncGenerator<ChatStreamEvent> {
  // 월 예산을 다 썼으면 호출하지 않아요
  const blocked = budgetBlock();
  if (blocked) throw new Error(blocked);
  for await (const event of readStream(body, apiKey, signal)) {
    // 비용 장부에 기록 (대화 기록을 지워도 남아요)
    if (event.type === "usage") recordUsage(body.unitId, estimateCostUsd(event.model, event));
    yield event;
  }
}

async function* readStream(
  body: ChatRequest,
  apiKey: string,
  signal: AbortSignal,
): AsyncGenerator<ChatStreamEvent> {
  const res = await fetch("/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json", [KEY_HEADER]: apiKey },
    body: JSON.stringify(body),
    signal,
  });

  if (!res.ok || !res.body) {
    const data = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(data?.error ?? `서버 오류 (${res.status})`);
  }

  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (line.trim()) yield JSON.parse(line) as ChatStreamEvent;
    }
  }
  if (buffer.trim()) yield JSON.parse(buffer) as ChatStreamEvent;
}
