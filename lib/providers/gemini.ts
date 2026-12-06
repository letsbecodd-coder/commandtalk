import "server-only";
import { GoogleGenAI } from "@google/genai";
import type { ProviderRequest, ProviderStream } from "./types";

export async function* streamGemini(req: ProviderRequest): ProviderStream {
  const ai = new GoogleGenAI({ apiKey: req.apiKey });

  const stream = await ai.models.generateContentStream({
    model: req.model,
    contents: req.messages.map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }],
    })),
    config: {
      systemInstruction: req.context ? `${req.system}\n\n${req.context}` : req.system,
      maxOutputTokens: req.maxTokens,
      abortSignal: req.signal,
    },
  });

  let usage: { prompt: number; output: number; cached: number } | null = null;

  for await (const chunk of stream) {
    const text = chunk.text;
    if (text) yield { type: "text", text };
    const meta = chunk.usageMetadata;
    if (meta) {
      usage = {
        prompt: meta.promptTokenCount ?? 0,
        output: (meta.candidatesTokenCount ?? 0) + (meta.thoughtsTokenCount ?? 0),
        cached: meta.cachedContentTokenCount ?? 0,
      };
    }
  }

  if (usage) {
    yield {
      type: "usage",
      model: req.model,
      inputTokens: usage.prompt - usage.cached,
      outputTokens: usage.output,
      cacheReadTokens: usage.cached,
      cacheWriteTokens: 0,
    };
  }
}
