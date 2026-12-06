import type { TokenUsage } from "./models";

/** 브라우저 → /api/chat 요청 본문. API 키는 본문이 아니라 x-provider-key 헤더로 보내요. */
export interface ChatRequest {
  unitId: string;
  modelId: string;
  messages: { role: "user" | "assistant"; content: string }[];
  /** 방별 추가 맥락 (예: 회계팀의 현재 잔고). 시스템 프롬프트 뒤에 붙어요. */
  context?: string;
  /** 기획실장이 신설한 팀: 서버 설정에 없으니 시스템 프롬프트를 함께 보내요 */
  customUnit?: { systemPrompt: string; tier: "light" | "standard" | "heavy" };
}

/** /api/chat 응답: 한 줄에 하나씩 JSON (NDJSON) */
export type ChatStreamEvent =
  | { type: "text"; text: string }
  | { type: "notice"; text: string }
  | ({ type: "usage"; model: string } & TokenUsage)
  | { type: "error"; message: string };

export const KEY_HEADER = "x-provider-key";

export const LIMITS = {
  /** 한 번에 보내는 대화 기록 수 (비용 상한) */
  historyMessages: 30,
  messageChars: 20_000,
  /** 잔고·검색 결과·개발팀 작업 코드(최대 120KB)를 담을 수 있는 크기 */
  contextChars: 160_000,
  maxOutputTokens: 16_000,
  customPromptChars: 6_000,
} as const;
