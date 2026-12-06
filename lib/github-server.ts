import "server-only";

const API = "https://api.github.com";

export class GitHubError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export type GitHubCall = <T>(method: string, path: string, body?: unknown) => Promise<T>;

/** 토큰은 이 요청 동안에만 쓰고, 저장하거나 로그로 남기지 않아요 */
export function github(token: string, signal: AbortSignal): GitHubCall {
  return async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await fetch(`${API}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        accept: "application/vnd.github+json",
        "x-github-api-version": "2026-03-10",
        ...(body ? { "content-type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal,
      cache: "no-store",
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => null)) as { message?: string } | null;
      throw new GitHubError(res.status, data?.message?.slice(0, 200) ?? res.statusText);
    }
    return (await res.json()) as T;
  };
}

export function repoPath(repo: string): string {
  const [owner, name] = repo.split("/");
  return `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;
}

/** 브랜치의 최신 커밋 sha와 그 트리 sha */
export async function branchHead(gh: GitHubCall, base: string, branch: string) {
  const ref = await gh<{ object: { sha: string } }>("GET", `${base}/git/ref/heads/${branch}`);
  const commit = await gh<{ tree: { sha: string } }>("GET", `${base}/git/commits/${ref.object.sha}`);
  return { commitSha: ref.object.sha, treeSha: commit.tree.sha };
}

export function friendlyGitHubError(err: GitHubError, repo: string): string {
  switch (err.status) {
    case 401:
      return "GitHub 토큰이 올바르지 않거나 만료됐어요. 설정에서 토큰을 확인하세요.";
    case 403:
      return `토큰에 ${repo} 권한이 부족해요. Contents·Pull requests를 Read and write로 설정했는지 확인하세요.`;
    case 404:
      return `저장소 ${repo}를 찾을 수 없거나 토큰이 접근할 수 없어요. 토큰의 Repository access에 이 저장소가 선택돼 있는지 확인하세요.`;
    case 409:
      return "저장소가 비어 있어요. GitHub에서 README 파일을 하나 만든 뒤 다시 시도하세요.";
    case 422:
      return `GitHub가 요청을 거부했어요: ${err.message}`;
    default:
      return `GitHub 오류 (${err.status}): ${err.message}`;
  }
}

export function jsonError(message: string, status: number) {
  return Response.json({ error: message }, { status, headers: { "cache-control": "no-store" } });
}
