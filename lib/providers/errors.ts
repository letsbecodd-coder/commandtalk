import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import { ApiError as GeminiApiError } from "@google/genai";

/** 키처럼 보이는 문자열을 지워요 (일부 제공자는 401 메시지에 키 일부를 넣어요) */
function redact(text: string): string {
  return text
    .replace(/sk-[A-Za-z0-9_\-*]{6,}/g, "[가림]")
    .replace(/AIza[A-Za-z0-9_\-]{10,}/g, "[가림]")
    .replace(/tvly-[A-Za-z0-9_\-]{6,}/g, "[가림]")
    .replace(/(gh[pousr]_|github_pat_)[A-Za-z0-9_]{10,}/g, "[가림]")
    .slice(0, 300);
}

function statusOf(err: unknown): number | undefined {
  if (err instanceof Anthropic.APIError) return err.status;
  if (err instanceof OpenAI.APIError) return err.status;
  if (err instanceof GeminiApiError) return err.status;
  return undefined;
}

/** 사용자에게 보여줄 안전한 에러 메시지. 원본 에러는 로그로 남기지 않아요. */
export function toSafeErrorMessage(err: unknown): string {
  if (err instanceof Error && err.name === "AbortError") return "요청이 취소됐어요.";

  const status = statusOf(err);
  // Gemini는 잘못된 키를 400 + API_KEY_INVALID로 돌려줘요
  if (err instanceof Error && /API_KEY_INVALID|API key not valid/i.test(err.message)) {
    return "API 키가 올바르지 않거나 권한이 없어요. 설정에서 키를 확인하세요.";
  }
  switch (status) {
    case 401:
    case 403:
      return "API 키가 올바르지 않거나 권한이 없어요. 설정에서 키를 확인하세요.";
    case 404:
      return "모델을 찾을 수 없어요. 설정에서 다른 모델을 골라 보세요.";
    case 429:
      return "요청 한도를 넘었거나 잔액이 부족해요. 잠시 후 다시 시도하세요.";
    case 529:
    case 503:
      return "제공자 서버가 혼잡해요. 잠시 후 다시 시도하세요.";
  }
  if (status && err instanceof Error) {
    return `요청이 거부됐어요 (${status}): ${redact(err.message)}`;
  }
  return "응답 중 오류가 발생했어요. 잠시 후 다시 시도하세요.";
}
