/** 공병대 답변에서 뽑아낸 PR 제안 */
export interface PrProposal {
  title: string;
  branch: string;
  body: string;
  files: { path: string; content: string }[];
}

/** 브라우저 → /api/tools/github-pr. 토큰은 x-github-token 헤더로 보내요. */
export interface PrRequest extends PrProposal {
  repo: string;
  /** 있으면 새 PR 대신 이 브랜치(열린 PR)에 커밋을 추가 */
  updateBranch?: string;
}

export interface PrResult {
  url: string;
  number: number;
  branch: string;
  /** 기존 PR에 커밋을 추가했으면 true */
  updated: boolean;
}

export const GITHUB_TOKEN_HEADER = "x-github-token";

export const PR_LIMITS = {
  maxFiles: 20,
  maxTotalBytes: 500_000,
  titleChars: 200,
  bodyChars: 10_000,
} as const;

const REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const BRANCH_RE = /^[A-Za-z0-9._\-/]{1,100}$/;

export function isValidRepo(repo: string): boolean {
  return REPO_RE.test(repo) && !repo.includes("..");
}

export function isValidBranch(branch: string): boolean {
  return (
    BRANCH_RE.test(branch) &&
    !branch.startsWith("/") &&
    !branch.endsWith("/") &&
    !branch.endsWith(".lock") &&
    !branch.includes("..") &&
    !branch.includes("//")
  );
}

/** 저장소 루트 기준 상대 경로만. .git/·.github/ 같은 민감한 위치는 막아요. */
export function pathProblem(path: string): string | null {
  if (!path || path.length > 200) return "경로가 비었거나 너무 길어요";
  if (path.startsWith("/") || path.includes("\\")) return "상대 경로만 쓸 수 있어요";
  const parts = path.split("/");
  if (parts.some((p) => p === "" || p === "." || p === "..")) return "경로에 . 또는 ..을 쓸 수 없어요";
  const first = parts[0].toLowerCase();
  if (first === ".git" || first === ".github") return ".git/·.github/ 폴더는 수정할 수 없어요";
  return null;
}

/**
 * 공병대 답변에서 ```pr 블록과 ```file:경로 블록을 찾아요.
 * 형식이 없거나 파일이 하나도 없으면 null.
 */
export function parsePrProposal(text: string): PrProposal | null {
  const prMatch = /```pr[ \t]*\r?\n([\s\S]*?)\r?\n```/.exec(text);
  if (!prMatch) return null;

  const [head, ...rest] = prMatch[1].split(/\r?\n---\r?\n/);
  const field = (name: string) =>
    new RegExp(`^${name}:[ \\t]*(.+)$`, "m").exec(head)?.[1].trim() ?? "";
  const title = field("title");
  const branch = field("branch");

  const files: PrProposal["files"] = [];
  const fileRe = /```file:([^\r\n`]+)\r?\n([\s\S]*?)\r?\n```/g;
  for (const m of text.matchAll(fileRe)) {
    const path = m[1].trim();
    // 같은 경로가 두 번 나오면 마지막 것을 써요
    const existing = files.findIndex((f) => f.path === path);
    const file = { path, content: m[2] + "\n" };
    if (existing >= 0) files[existing] = file;
    else files.push(file);
  }

  if (!title || !branch || files.length === 0) return null;
  return { title, branch, body: rest.join("\n---\n").trim(), files };
}

/** 서버·브라우저 공통 검사. 문제가 있으면 메시지, 없으면 null. */
export function validateProposal(p: PrProposal): string | null {
  if (!p.title.trim()) return "PR 제목이 없어요.";
  if (!isValidBranch(p.branch)) return `브랜치 이름이 올바르지 않아요: ${p.branch}`;
  if (p.files.length === 0) return "제출할 파일이 없어요.";
  if (p.files.length > PR_LIMITS.maxFiles) return `파일은 최대 ${PR_LIMITS.maxFiles}개까지예요.`;
  for (const f of p.files) {
    const problem = pathProblem(f.path);
    if (problem) return `${f.path}: ${problem}`;
  }
  const total = p.files.reduce((s, f) => s + new TextEncoder().encode(f.content).length, 0);
  if (total > PR_LIMITS.maxTotalBytes) return "파일 크기 합계가 너무 커요 (500KB 초과).";
  return null;
}

const prBlockRe = () => /```pr[ \t]*\r?\n[\s\S]*?\r?\n```/g;
const fileBlockRe = () => /```file:([^\r\n`]+)\r?\n([\s\S]*?)\r?\n```/g;

/**
 * 채팅 화면용: 코드는 숨기고 파일 이름·줄 수만 보여줘요.
 * 스트리밍 중 아직 닫히지 않은 블록은 "작성 중"으로 표시해요.
 */
export function toDisplayText(text: string): string {
  let out = text
    .replace(prBlockRe(), "")
    .replace(fileBlockRe(), (_, path: string, body: string) => `📄 ${path.trim()} · ${body.split("\n").length}줄`);
  const open = /```(pr|file:([^\r\n`]*))/.exec(out);
  if (open) {
    out = out.slice(0, open.index) + (open[1] === "pr" ? "📋 PR 정리 중…" : `📄 ${open[2].trim()} 작성 중…`);
  }
  return out.replace(/\n{3,}/g, "\n\n").trim();
}

/** 다음 요청의 대화 기록용: 코드 본문을 빼서 토큰을 아껴요 (현재 코드는 저장소에서 따로 읽어요) */
export function toHistoryText(text: string): string {
  return text.replace(fileBlockRe(), (_, path: string) => `[파일 ${path.trim()} — 저장소에 제출, 내용 생략]`);
}
