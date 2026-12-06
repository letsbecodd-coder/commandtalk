import "server-only";
import type { ChatStreamEvent } from "../chat-protocol";

export interface ProviderRequest {
  apiKey: string;
  model: string;
  system: string;
  context?: string;
  messages: { role: "user" | "assistant"; content: string }[];
  effort: "low" | "medium" | "high";
  maxTokens: number;
  signal: AbortSignal;
}

export type ProviderStream = AsyncGenerator<ChatStreamEvent, void, unknown>;
