/**
 * 🚀 자동 제작 (F2): 앱 → 서버 → GitHub 이슈 + ct-build 라벨 → 그 저장소의 "AI 제작" 장치가 PR을 만들어요.
 * 쓰기 토큰은 서버(Vercel Production) 환경 변수에만 있어요. 브라우저로는 절대 안 와요.
 */

export const BUILD_LABEL = "ct-build";
/** 🔧 검사 실패 → AI가 고치기 */
export const FIX_LABEL = "ct-fix";

export const BUILD_LIMITS = {
  titleChars: 100,
  bodyChars: 8000,
  /** 하루(한국 시간) 최대 제작 횟수 — 허용 저장소 전체 합계 */
  perDay: 5,
  /** 제작 한 건당 🔧 고치기 최대 횟수 */
  fixesPerBuild: 2,
} as const;

/** 자동 제작에서 무조건 빼는 저장소 (이 앱 자체 — G단계 보류 결정) */
export const BLOCKED_REPOS = ["letsbecodd-coder/commandtalk"];

export const REPO_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9._-]{1,100}$/;

export function isBlockedRepo(repo: string): boolean {
  const r = repo.trim().toLowerCase();
  return BLOCKED_REPOS.includes(r) || r.endsWith("/commandtalk");
}

export type BuildStage =
  | "waiting" // 이슈를 만들었고 AI가 아직 시작 안 함
  | "working" // AI가 만드는 중
  | "checking" // PR이 생겼고 자동 검사 중
  | "ready" // 검사 통과 → 합치기 기다림
  | "check_failed" // 검사 실패
  | "failed" // AI 제작 실패
  | "merged" // 합쳐짐
  | "closed"; // 합치지 않고 닫힘

export const STAGE_LABEL: Record<BuildStage, string> = {
  waiting: "⏳ AI가 곧 시작해요",
  working: "🟡 AI가 만드는 중",
  checking: "🔵 PR 생김 · 자동 검사 중",
  ready: "🟢 검사 통과 · 합치기 기다림",
  check_failed: "🔴 자동 검사 실패",
  failed: "🔴 AI 제작 실패",
  merged: "🎉 합쳐졌어요",
  closed: "⚪ 합치지 않고 닫혔어요",
};

export const FINAL_STAGES: BuildStage[] = ["merged", "closed", "failed", "check_failed"];

/** 작업물 할 일에 붙는 제작 기록 */
export interface TaskBuild {
  repo: string;
  issue: number;
  issueUrl: string;
  startedAt: number;
  stage: BuildStage;
  /** ✨ 고급(Opus)으로 만들었는지 */
  pro?: boolean;
  prNumber?: number;
  prUrl?: string;
  runUrl?: string;
  /** Vercel 미리보기 주소 (저장소가 Vercel에 연결돼 있으면) */
  previewUrl?: string;
  /** 🔧 고치기 횟수 */
  fixes?: number;
  checkedAt?: number;
}

export interface BuildInfoResponse {
  /** 잠금 + 토큰 + 허용 목록이 다 있으면 true */
  configured: boolean;
  /** 왜 꺼져 있는지 (lock-off | no-token | no-repos | error) */
  reason?: string;
  /** reason=error일 때 대표님께 보여 줄 말 (토큰 만료 등) */
  message?: string;
  repos: string[];
  usedToday: number;
  perDay: number;
}

export interface BuildStartResponse {
  issue: number;
  issueUrl: string;
  usedToday: number;
}

export interface BuildStatusResponse {
  stage: BuildStage;
  prNumber?: number;
  prUrl?: string;
  runUrl?: string;
  previewUrl?: string;
  /** 🏭 도구 공장: 이 작업물이 들어간 폴더 (예: tools/cs-reply) */
  folder?: string;
  /** 합친 뒤 실제 주소 (저장소 site.json의 url + 폴더) */
  liveUrl?: string;
}

/** site.json의 url + 도구 폴더 → 실제 주소 (https만) */
export function liveUrlOf(siteUrl: unknown, folder: string | undefined): string | undefined {
  if (typeof siteUrl !== "string" || !folder || !TOOL_FOLDER_RE.test(folder)) return undefined;
  try {
    const u = new URL(siteUrl);
    if (u.protocol !== "https:" || u.username || u.password) return undefined;
    return `${u.origin}/${folder}/`;
  } catch {
    return undefined;
  }
}

/** 🏭 도구 공장 폴더 이름: tools/<영어 소문자-숫자-하이픈> */
export const TOOL_FOLDER_RE = /^tools\/[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** PR이 바꾼 파일들이 모두 한 도구 폴더 안이면 그 폴더 (아니면 없음) */
export function toolFolderOf(files: string[]): string | undefined {
  const folders = new Set(files.map((f) => f.split("/").slice(0, 2).join("/")));
  if (folders.size !== 1) return undefined;
  const [only] = folders;
  return files.every((f) => f.startsWith(`${only}/`)) && TOOL_FOLDER_RE.test(only) ? only : undefined;
}

/** 자동 제작이 만든 PR인지 (AI 브랜치 이름) — 다른 PR은 앱에서 합치지 않아요 */
export const BUILD_BRANCH_RE = /^(claude\/)?issue-\d+(-|$)/;

/** 이슈 본문: 대표가 승인한 개발 지시서 + 작업물 정보 */
/** 이슈 본문에 이 표시가 있으면 AI 제작 장치가 Opus로 만들어요 (없으면 Sonnet) */
export const PRO_MARKER = "<!-- ct:opus -->";

export function buildIssueBody(
  work: { name: string; summary: string; folder?: string },
  task: { text: string; devBrief?: string; why?: string },
  opts: { pro?: boolean } = {},
): string {
  return [
    ...(opts.pro ? [PRO_MARKER] : []),
    `> CommandTalk에서 대표가 승인한 자동 제작 요청이에요. 작업물: **${work.name}**`,
    work.summary ? `> ${work.summary.replace(/\n/g, " ").slice(0, 300)}` : "",
    "",
    ...(work.folder && TOOL_FOLDER_RE.test(work.folder) ? ["## 작업 폴더", `\`${work.folder}/\` 폴더에서만 작업해요 (main에 아직 없으면 이 이름으로 새로 만들어요).`, ""] : []),
    `## 할 일`,
    task.text,
    "",
    ...(task.why ? ["## 왜 만드나요 (승인 기준표)", task.why, ""] : []),
    "## 개발 지시서",
    task.devBrief ?? "(지시서 없음 — 할 일 내용대로 가장 작게 만들어 주세요)",
  ]
    .filter((l, i) => l !== "" || i > 1)
    .join("\n")
    .slice(0, BUILD_LIMITS.bodyChars);
}

/** 한국 시간 오늘 0시 (UTC ms) */
export function kstDayStart(now = Date.now()): number {
  const KST = 9 * 3600_000;
  return Math.floor((now + KST) / 86_400_000) * 86_400_000 - KST;
}

export interface VercelComment {
  user: { login: string; type: string } | null;
  body: string | null;
}

/** vercel.app 미리보기 주소만 (vercel.live/open-feedback/<주소> 형태도 풀어서) */
function vercelPreviewUrl(raw: string): string | undefined {
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:") return undefined;
    if (u.hostname.endsWith(".vercel.app")) return `https://${u.hostname}/`;
    const m = u.hostname === "vercel.live" && u.pathname.match(/^\/open-feedback\/([a-z0-9-]+\.vercel\.app)\/?$/i);
    return m ? `https://${m[1].toLowerCase()}/` : undefined;
  } catch {
    return undefined;
  }
}

/**
 * PR에 vercel[bot]이 단 댓글에서 [Preview](…) 주소 찾기.
 * 공개 저장소라 누구나 댓글을 달 수 있어서, vercel[bot]이 쓴 댓글의 vercel.app 주소만 믿어요.
 */
export function previewFromVercelComment(comments: VercelComment[]): string | undefined {
  for (const c of [...comments].reverse()) {
    if (c.user?.login !== "vercel[bot]" || c.user.type !== "Bot") continue;
    for (const m of (c.body ?? "").matchAll(/\[Preview\]\((https:\/\/[^)\s]+)\)/g)) {
      const url = vercelPreviewUrl(m[1]);
      if (url) return url;
    }
  }
  return undefined;
}
