import "server-only";
import OpenAI from "openai";
import type { ProviderRequest, ProviderStream } from "./types";

export async function* streamOpenAI(req: ProviderRequest): ProviderStream {
  const client = new OpenAI({ apiKey: req.apiKey, maxRetries: 1 });

  const stream = await client.responses.create(
    {
      model: req.model,
      instructions: req.context ? `${req.system}\n\n${req.context}` : req.system,
      input: req.messages.map((m) => ({ role: m.role, content: m.content })),
      max_output_tokens: req.maxTokens,
      stream: true,
      // 대화 내용을 OpenAI 쪽에 저장하지 않아요
      store: false,
    },
    { signal: req.signal },
  );

  for await (const event of stream) {
    switch (event.type) {
      case "response.output_text.delta":
        yield { type: "text", text: event.delta };
        break;
      case "response.incomplete":
        yield { type: "notice", text: "응답이 최대 길이에 도달해 잘렸어요." };
        break;
      case "response.completed": {
        const usage = event.response.usage;
        if (usage) {
          const cached = usage.input_tokens_details?.cached_tokens ?? 0;
          yield {
            type: "usage",
            model: req.model,
            inputTokens: usage.input_tokens - cached,
            outputTokens: usage.output_tokens,
            cacheReadTokens: cached,
            cacheWriteTokens: 0,
          };
        }
        break;
      }
      case "response.failed":
        throw new Error("OpenAI 응답 생성에 실패했어요.");
    }
  }
}
