import type { SearchSource } from "./search-protocol";

export type Provider = "anthropic" | "openai" | "gemini";

/** 모델 등급: 비용 설계의 기준 (light = 라우팅, standard = 일반 팀, heavy = 기획실장·개발팀) */
export type ModelTier = "light" | "standard" | "heavy";

export type UnitTool = "search" | "github";

export interface Unit {
  id: string;
  number: number;
  emoji: string;
  /** 방 이름 (예: 콘텐츠팀) */
  name: string;
  /** 짧은 직함 (예: 콘텐츠팀) */
  callsign: string;
  /** 목록에 보이는 한 줄 설명 */
  role: string;
  /** 2단계에서 /api/chat에 전달할 시스템 프롬프트 */
  systemPrompt: string;
  defaultTier: ModelTier;
  tools: UnitTool[];
  /** 보고에 출처 필수 (없으면 기획실장이 반려) */
  requiresSources?: boolean;
  /** 투자·자산 관련: "참고용" 표시 */
  financeDisclaimer?: boolean;
  /** 방 상단에 띄울 특수 패널 */
  panel?: "assets" | "performance";
  /** 입력창 위 원클릭 프로젝트 명령 */
  quickActions?: string[];
  /** 기획실장이 신설한 팀 (이 브라우저에 저장, 해체 가능) */
  custom?: boolean;
  /** 예전 9개 팀 구조의 팀: "옛날 팀 모드"에서만 보여요 (기록 보존) */
  legacy?: boolean;
}

export interface ModelOption {
  id: string;
  label: string;
  provider: Provider;
  tier: ModelTier;
  /** 100만 토큰당 USD (입력/출력). 비용 표시용 */
  price?: { input: number; output: number };
}

export interface ApiKeys {
  openai: string;
  gemini: string;
  anthropic: string;
  github: string;
  search: string;
  /** 📡 네이버 검색 API (불편 신호 모으기) */
  naverId?: string;
  naverSecret?: string;
}

export interface Settings {
  keys: ApiKeys;
  /** 팀 id → 모델 id. 없으면 팀 기본 등급의 기본 모델 사용 */
  unitModels: Record<string, string>;
  /** 개발팀이 PR을 올릴 저장소 (owner/repo). 테스트용 저장소를 권장 */
  githubRepo: string;
  /** ⭐ 내 관심사 (아이디어 상자의 맞춤 추천 칩) */
  interests?: string[];
  /** 공유 프로젝트 보드 (Supabase). 비어 있으면 이 브라우저에만 저장 */
  board: BoardSettings;
  /** 프로젝트 1건당 API 호출 상한 (모델 + 검색) */
  opCallLimit: number;
  /** 옛날 팀(9개 팀·신설 팀·프로젝트 보드)도 보기 */
  showLegacy?: boolean;
}

export interface BoardSettings {
  /** https://xxxx.supabase.co */
  url: string;
  /** publishable(또는 legacy anon) 키 */
  key: string;
  /** 보드 비밀키: 설치 SQL에 해시로만 저장돼요. 다른 기기에도 같은 값을 넣어요 */
  secret: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  createdAt: number;
  /** 응답 메타데이터: 사용 모델, 토큰, 예상 비용 */
  meta?: {
    modelId: string;
    inputTokens: number;
    outputTokens: number;
    costUsd: number | null;
    stopped?: boolean;
    /** 답변 근거로 쓴 웹 검색 결과 */
    sources?: SearchSource[];
    /** 출처가 필요한 팀인데 답변에 출처 표시가 없음 (기획실장 반려 대상) */
    sourcesMissing?: boolean;
    /** 대표님 평가 👍👎 */
    rating?: "up" | "down";
    /** 개발팀 PR 제안의 승인 상태 */
    pr?: PrState;
    /** 열린 PR을 업데이트하는 제안이면 그 PR (없으면 새 PR) */
    prTarget?: { branch: string; number: number };
    /** 기획실장의 신규 팀 설계안 승인 상태 */
    unitProposal?: { status: "pending" | "dismissed" } | { status: "created"; unitId: string };
  };
}

export type PrState =
  | { status: "pending" }
  | { status: "creating" }
  | { status: "created"; url: string; number: number; branch: string; updated?: boolean }
  | { status: "failed"; error: string }
  | { status: "dismissed" };

export interface AssetAccount {
  id: string;
  name: string;
  balance: number;
}

export interface AssetState {
  target: number;
  accounts: AssetAccount[];
  updatedAt: number | null;
  /** 한 달에 모으는 금액 (달성 예상 시점 계산용) */
  monthlySaving?: number;
}

/** #9 성과분석팀 성과 보드 항목 (대표님이 직접 입력) */
export type PerformanceKind = "content" | "game";

export interface PerformanceItem {
  id: string;
  kind: PerformanceKind;
  title: string;
  /** 콘텐츠: 쇼츠·릴스·스레드 등 / 게임: 웹·모바일 등 */
  platform: string;
  /** 게시·출시일 (YYYY-MM-DD) */
  date: string;
  /** 콘텐츠: 조회수, 좋아요, 댓글, 저장·공유, 평균 시청 지속률(%) / 게임: 플레이 수, 평균 플레이(분), 재방문율(%) */
  metrics: Partial<Record<MetricKey, number>>;
  memo: string;
  updatedAt: number;
}

export type MetricKey =
  | "views"
  | "likes"
  | "comments"
  | "shares"
  | "retention"
  | "plays"
  | "avgMinutes"
  | "returnRate";
