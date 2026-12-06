import type { ModelOption, ModelTier, Provider, Settings, Unit } from "./types";

/**
 * 선택 가능한 모델 목록 (2026-12 기준, 각 제공자 문서에서 확인).
 * price: 100만 토큰당 USD. Gemini는 문서에 가격이 없어 비워 뒀어요(토큰 수만 표시).
 */
export const MODELS: ModelOption[] = [
  { id: "claude-opus-5-5", label: "Claude Opus 5.5", provider: "anthropic", tier: "heavy", price: { input: 4, output: 20 } },
  { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5", provider: "anthropic", tier: "standard", price: { input: 2, output: 10 } },
  { id: "claude-haiku-5-5", label: "Claude Haiku 5.5", provider: "anthropic", tier: "light", price: { input: 0.1, output: 0.5 } },
  { id: "gpt-6.2-astra", label: "GPT-6.2 Astra", provider: "openai", tier: "heavy", price: { input: 8, output: 40 } },
  { id: "gpt-6.2-sol", label: "GPT-6.2 Sol", provider: "openai", tier: "standard", price: { input: 2, output: 10 } },
  { id: "gpt-6-luna", label: "GPT-6 Luna", provider: "openai", tier: "light", price: { input: 0.1, output: 0.5 } },
  { id: "gemini-4-carbon", label: "Gemini 4 Carbon", provider: "gemini", tier: "heavy" },
  { id: "gemini-4-hydrogen", label: "Gemini 4 Hydrogen", provider: "gemini", tier: "standard" },
  { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash-Lite", provider: "gemini", tier: "light" },
];

/** 등급별 기본 모델: 라우팅은 경량, 일반 팀은 표준, 기획실장·개발팀은 고성능 */
export const DEFAULT_MODEL_BY_TIER: Record<ModelTier, string> = {
  light: "claude-haiku-5-5",
  standard: "claude-sonnet-5-5",
  heavy: "claude-opus-5-5",
};

/** 등급별 추론 노력(Claude effort). 비용 설계: 라우팅은 가볍게, 나머지는 중간 */
export const EFFORT_BY_TIER: Record<ModelTier, "low" | "medium" | "high"> = {
  light: "low",
  standard: "medium",
  heavy: "medium",
};

export const PROVIDER_LABEL: Record<Provider, string> = {
  anthropic: "Anthropic",
  openai: "OpenAI",
  gemini: "Gemini",
};

export const TIER_LABEL: Record<ModelTier, string> = {
  light: "경량",
  standard: "표준",
  heavy: "고성능",
};

export function getModel(id: string): ModelOption | undefined {
  return MODELS.find((m) => m.id === id);
}

/** 대표님이 설정에서 고른 모델 (없으면 등급 기본값). 설정 화면에서 써요 */
export function chosenModelId(unit: Unit, settings: Settings): string {
  const chosen = settings.unitModels[unit.id];
  return chosen && getModel(chosen) ? chosen : DEFAULT_MODEL_BY_TIER[unit.defaultTier];
}

const PROVIDER_ORDER: Provider[] = ["anthropic", "openai", "gemini"];

/**
 * 실제로 쓸 모델: 고른 모델의 회사 키가 없으면, 키가 있는 회사의 같은 등급 모델로 자동 대체해요.
 * (키가 하나도 없으면 고른 모델 그대로 → 화면에서 "키 없음" 안내)
 */
export function resolveModelId(unit: Unit, settings: Settings): string {
  const chosen = chosenModelId(unit, settings);
  const model = getModel(chosen)!;
  if (settings.keys[model.provider]) return chosen;
  for (const provider of PROVIDER_ORDER) {
    if (!settings.keys[provider]) continue;
    const alt = MODELS.find((m) => m.provider === provider && m.tier === model.tier);
    if (alt) return alt.id;
  }
  return chosen;
}

/** 자동 대체됐는지 (화면 표시용) */
export function isModelFallback(unit: Unit, settings: Settings): boolean {
  return resolveModelId(unit, settings) !== chosenModelId(unit, settings);
}

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
}

/**
 * 예상 비용(USD). 가격을 모르는 모델은 null.
 * 캐시 읽기는 입력 단가의 0.1배, 캐시 쓰기는 1.25배로 계산해요(Claude 기준, 다른 제공자는 근사치).
 */
export function estimateCostUsd(modelId: string, u: TokenUsage): number | null {
  const price = getModel(modelId)?.price;
  if (!price) return null;
  const input =
    u.inputTokens + u.cacheReadTokens * 0.1 + u.cacheWriteTokens * 1.25;
  return (input * price.input + u.outputTokens * price.output) / 1_000_000;
}
