import {
  GITHUB_TOKEN_HEADER,
  PR_LIMITS,
  isValidRepo,
  validateProposal,
  type PrRequest,
  type PrResult,
} from "@/lib/pr-protocol";

export const maxDuration = 60;

const API = "https://api.github.com";

class GitHubError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

function fail(message: string, status: number) {
  return Response.json({ error: message }, { status, headers: { "cache-control": "no-store" } });
}

/** 토큰은 이 요청 동안에만 쓰고, 저장하거나 로그로 남기지 않아요 */
function github(token: string, signal: AbortSignal) {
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

function friendly(err: GitHubError, repo: string): string {
  switch (err.status) {
    case 401:
      return "GitHub 토큰이 올바르지 않거나 만료됐어요. 설정에서 토큰을 확인하세요.";
    case 403:
      return `토큰에 ${repo} 쓰기 권한이 없어요. Contents·Pull requests를 Read and write로 설정했는지 확인하세요.`;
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

export async function POST(request: Request) {
  const token = request.headers.get(GITHUB_TOKEN_HEADER)?.trim();
  if (!token) return fail("GitHub 토큰이 없어요. 설정에서 입력하세요.", 401);

  let body: Partial<PrRequest>;
  try {
    body = (await request.json()) as Partial<PrRequest>;
  } catch {
    return fail("요청 형식이 올바르지 않아요.", 400);
  }

  const repo = typeof body.repo === "string" ? body.repo.trim() : "";
  if (!isValidRepo(repo)) return fail("저장소는 owner/repo 형식이어야 해요. 설정에서 확인하세요.", 400);

  const files = Array.isArray(body.files)
    ? body.files.filter(
        (f): f is { path: string; content: string } =>
          !!f && typeof f.path === "string" && typeof f.content === "string",
      )
    : [];
  const proposal = {
    title: String(body.title ?? "").slice(0, PR_LIMITS.titleChars),
    branch: String(body.branch ?? ""),
    body: String(body.body ?? "").slice(0, PR_LIMITS.bodyChars),
    files,
  };
  const problem = validateProposal(proposal);
  if (problem) return fail(problem, 400);

  const gh = github(token, AbortSignal.any([request.signal, AbortSignal.timeout(50_000)]));
  const enc = encodeURIComponent;
  const [owner, name] = repo.split("/");
  const base = `/repos/${enc(owner)}/${enc(name)}`;

  let step = "저장소 조회";
  try {
    // 1) 기본 브랜치와 최신 커밋
    const info = await gh<{ default_branch: string }>("GET", base);
    const baseBranch = info.default_branch;
    const baseRef = await gh<{ object: { sha: string } }>("GET", `${base}/git/ref/heads/${baseBranch}`);
    const baseCommit = await gh<{ tree: { sha: string } }>("GET", `${base}/git/commits/${baseRef.object.sha}`);

    step = "브랜치 확인";
    // 2) 브랜치 이름이 이미 있으면 뒤에 짧은 꼬리를 붙여요
    let branch = proposal.branch;
    try {
      await gh("GET", `${base}/git/ref/heads/${branch}`);
      branch = `${branch}-${Date.now().toString(36)}`;
    } catch (err) {
      if (!(err instanceof GitHubError && err.status === 404)) throw err;
    }

    step = "커밋 생성";
    // 3) 파일 전체를 한 커밋으로
    const tree = await gh<{ sha: string }>("POST", `${base}/git/trees`, {
      base_tree: baseCommit.tree.sha,
      tree: proposal.files.map((f) => ({ path: f.path, mode: "100644", type: "blob", content: f.content })),
    });
    const commit = await gh<{ sha: string }>("POST", `${base}/git/commits`, {
      message: proposal.title,
      tree: tree.sha,
      parents: [baseRef.object.sha],
    });
    step = "브랜치 생성";
    await gh("POST", `${base}/git/refs`, { ref: `refs/heads/${branch}`, sha: commit.sha });

    step = "PR 생성";
    // 4) PR 생성
    const pr = await gh<{ html_url: string; number: number }>("POST", `${base}/pulls`, {
      title: proposal.title,
      head: branch,
      base: baseBranch,
      body: `${proposal.body}\n\n---\n🛠️ CommandTalk 공병대가 작성하고 지휘관이 승인해 생성한 PR입니다.`,
    });

    const result: PrResult = { url: pr.html_url, number: pr.number, branch };
    return Response.json(result, { headers: { "cache-control": "no-store" } });
  } catch (err) {
    if (err instanceof GitHubError) return fail(`[${step} 단계] ${friendly(err, repo)}`, 502);
    return fail("GitHub에 연결하지 못했어요. 잠시 후 다시 시도하세요.", 502);
  }
}
