import type { ModelOption, ModelTier, Provider, Settings, Unit } from "./types";

/**
 * 선택 가능한 모델 목록.
 * OpenAI·Gemini 모델 id는 2단계 연동 때 각 제공자 문서로 다시 확인할 예정이에요.
 */
export const MODELS: ModelOption[] = [
  { id: "claude-opus-5-5", label: "Claude Opus 5.5", provider: "anthropic", tier: "heavy", price: { input: 4, output: 20 } },
  { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5", provider: "anthropic", tier: "standard", price: { input: 2, output: 10 } },
  { id: "claude-haiku-5-5", label: "Claude Haiku 5.5", provider: "anthropic", tier: "light", price: { input: 0.1, output: 0.5 } },
  { id: "gpt-5", label: "GPT-5", provider: "openai", tier: "heavy" },
  { id: "gpt-5-mini", label: "GPT-5 mini", provider: "openai", tier: "light" },
  { id: "gemini-2.5-pro", label: "Gemini 2.5 Pro", provider: "gemini", tier: "heavy" },
  { id: "gemini-2.5-flash", label: "Gemini 2.5 Flash", provider: "gemini", tier: "light" },
];

/** 등급별 기본 모델: 라우팅은 경량, 일반 부대는 표준, 참모장·공병대는 고성능 */
export const DEFAULT_MODEL_BY_TIER: Record<ModelTier, string> = {
  light: "claude-haiku-5-5",
  standard: "claude-sonnet-5-5",
  heavy: "claude-opus-5-5",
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

export function resolveModelId(unit: Unit, settings: Settings): string {
  const chosen = settings.unitModels[unit.id];
  return chosen && getModel(chosen) ? chosen : DEFAULT_MODEL_BY_TIER[unit.defaultTier];
}
