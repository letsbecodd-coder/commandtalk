/** 저장소 안의 프로젝트 (게임·툴 폴더 하나) */
export interface RepoProject {
  /** 예: games/jump */
  path: string;
  /** 이 폴더를 건드리는 열린 PR (있으면 업데이트는 이 PR에 커밋으로 추가) */
  openPr?: { number: number; url: string; branch: string; title: string };
}

export interface RepoListResponse {
  defaultBranch: string;
  projects: RepoProject[];
}

export interface RepoReadResponse {
  ref: string;
  files: { path: string; content: string }[];
  /** 너무 크거나 텍스트가 아니라서 빼놓은 파일 */
  skipped: string[];
}

export type RepoRequest =
  | { repo: string; action: "list" }
  | { repo: string; action: "read"; path: string; ref: string };

export const REPO_LIMITS = {
  maxFiles: 20,
  maxFileBytes: 60_000,
  maxTotalBytes: 120_000,
} as const;

/**
 * 파일 경로가 속한 프로젝트 폴더.
 * games/<이름>/…, tools/<이름>/… 는 두 단계, 그 밖은 최상위 폴더. 루트 파일은 null.
 */
export function projectOf(path: string): string | null {
  const parts = path.split("/");
  if ((parts[0] === "games" || parts[0] === "tools") && parts.length >= 3) {
    return parts.slice(0, 2).join("/");
  }
  if (parts.length >= 2 && !parts[0].startsWith(".")) return parts[0];
  return null;
}

/** 공병대에게 넘길 작업 대상 맥락 */
export function buildProjectContext(project: RepoProject, read: RepoReadResponse): string {
  const lines = [
    `[작업 대상 프로젝트] ${project.path}`,
    project.openPr
      ? `[작업 브랜치] ${project.openPr.branch} (PR #${project.openPr.number} 열림 — 수정하면 이 PR에 커밋이 추가돼요. pr 블록의 branch에 이 이름을 그대로 쓰세요)`
      : `[작업 브랜치] 새 브랜치 (기본 브랜치 ${read.ref}의 코드를 바탕으로 수정)`,
    "[현재 파일] 아래 파일을 바탕으로 수정하세요. 바뀐 파일만 file 블록으로 전체 내용을 다시 쓰세요.",
    ...read.files.map((f) => `\`\`\`file:${f.path}\n${f.content.replace(/\n$/, "")}\n\`\`\``),
  ];
  if (read.skipped.length) lines.push(`[읽지 않은 파일] ${read.skipped.join(", ")}`);
  return lines.join("\n\n");
}
