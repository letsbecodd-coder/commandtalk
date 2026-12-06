import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { ProviderRequest, ProviderStream } from "./types";

/** 안전 정책으로 거절되면 같은 요청을 다른 모델로 이어서 처리하는 서버 측 대체 기능 */
const FALLBACK_MODELS = new Set(["claude-opus-5-5", "claude-sonnet-5-5"]);

export async function* streamAnthropic(req: ProviderRequest): ProviderStream {
  const client = new Anthropic({ apiKey: req.apiKey, maxRetries: 1 });
  const useFallback = FALLBACK_MODELS.has(req.model);

  const stream = client.beta.messages.stream(
    {
      model: req.model,
      max_tokens: req.maxTokens,
      system: [
        { type: "text", text: req.system },
        ...(req.context ? [{ type: "text" as const, text: req.context }] : []),
      ],
      messages: req.messages,
      // 대화가 길어질수록 앞부분을 캐시해서 반복 입력 비용을 줄여요
      cache_control: { type: "ephemeral" },
      output_config: { effort: req.effort },
      ...(useFallback
        ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const }
        : {}),
    },
    { signal: req.signal },
  );

  for await (const event of stream) {
    if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
      yield { type: "text", text: event.delta.text };
    }
  }

  const final = await stream.finalMessage();

  if (final.stop_reason === "refusal") {
    yield { type: "notice", text: "모델이 안전 정책에 따라 이 요청에 응답하지 않았어요." };
  } else if (final.stop_reason === "max_tokens") {
    yield { type: "notice", text: "응답이 최대 길이에 도달해 잘렸어요." };
  }

  yield {
    type: "usage",
    model: final.model,
    inputTokens: final.usage.input_tokens,
    outputTokens: final.usage.output_tokens,
    cacheReadTokens: final.usage.cache_read_input_tokens ?? 0,
    cacheWriteTokens: final.usage.cache_creation_input_tokens ?? 0,
  };
}
