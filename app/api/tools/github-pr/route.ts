import { requireSession } from "@/lib/auth";
import {
  GitHubError,
  branchHead,
  friendlyGitHubError,
  github,
  jsonError,
  repoPath,
} from "@/lib/github-server";
import {
  GITHUB_TOKEN_HEADER,
  PR_LIMITS,
  isValidBranch,
  isValidRepo,
  validateProposal,
  type PrRequest,
  type PrResult,
} from "@/lib/pr-protocol";

export const maxDuration = 60;

const PR_FOOTER = "\n\n---\n🛠️ CommandTalk 공병대가 작성하고 지휘관이 승인해 생성한 PR입니다.";

export async function POST(request: Request) {
  // 앱 잠금: proxy에 더해 여기서도 한 번 더 확인
  const locked = await requireSession(request);
  if (locked) return locked;

  const token = request.headers.get(GITHUB_TOKEN_HEADER)?.trim();
  if (!token) return jsonError("GitHub 토큰이 없어요. 설정에서 입력하세요.", 401);

  let body: Partial<PrRequest>;
  try {
    body = (await request.json()) as Partial<PrRequest>;
  } catch {
    return jsonError("요청 형식이 올바르지 않아요.", 400);
  }

  const repo = typeof body.repo === "string" ? body.repo.trim() : "";
  if (!isValidRepo(repo)) return jsonError("저장소는 owner/repo 형식이어야 해요. 설정에서 확인하세요.", 400);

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
  if (problem) return jsonError(problem, 400);

  // 업데이트 모드: 이미 열린 PR의 브랜치에 커밋을 추가해요
  const updateBranch = typeof body.updateBranch === "string" ? body.updateBranch : undefined;
  if (updateBranch !== undefined && !isValidBranch(updateBranch)) {
    return jsonError("업데이트할 브랜치 이름이 올바르지 않아요.", 400);
  }

  const gh = github(token, AbortSignal.any([request.signal, AbortSignal.timeout(50_000)]));
  const base = repoPath(repo);
  const owner = repo.split("/")[0];

  let step = "저장소 조회";
  try {
    const info = await gh<{ default_branch: string }>("GET", base);
    const baseBranch = info.default_branch;

    // 1) 커밋을 얹을 위치: 업데이트면 PR 브랜치, 아니면 기본 브랜치
    step = "브랜치 확인";
    let branch = updateBranch ?? proposal.branch;
    const parent = await branchHead(gh, base, updateBranch ?? baseBranch);

    if (!updateBranch) {
      // 새 브랜치 이름이 이미 있으면 뒤에 짧은 꼬리를 붙여요
      try {
        await gh("GET", `${base}/git/ref/heads/${branch}`);
        branch = `${branch}-${Date.now().toString(36)}`;
      } catch (err) {
        if (!(err instanceof GitHubError && err.status === 404)) throw err;
      }
    }

    // 2) 바뀐 파일 전체를 한 커밋으로
    step = "커밋 생성";
    const tree = await gh<{ sha: string }>("POST", `${base}/git/trees`, {
      base_tree: parent.treeSha,
      tree: proposal.files.map((f) => ({ path: f.path, mode: "100644", type: "blob", content: f.content })),
    });
    const commit = await gh<{ sha: string }>("POST", `${base}/git/commits`, {
      message: proposal.title,
      tree: tree.sha,
      parents: [parent.commitSha],
    });

    step = "브랜치 반영";
    if (updateBranch) {
      await gh("PATCH", `${base}/git/refs/heads/${branch}`, { sha: commit.sha, force: false });
    } else {
      await gh("POST", `${base}/git/refs`, { ref: `refs/heads/${branch}`, sha: commit.sha });
    }

    // 3) PR: 업데이트면 기존 PR을 찾고, 없으면 새로 만들어요
    step = "PR 생성";
    if (updateBranch) {
      const open = await gh<{ html_url: string; number: number }[]>(
        "GET",
        `${base}/pulls?state=open&head=${encodeURIComponent(`${owner}:${branch}`)}`,
      );
      if (open[0]) {
        const result: PrResult = { url: open[0].html_url, number: open[0].number, branch, updated: true };
        return Response.json(result, { headers: { "cache-control": "no-store" } });
      }
    }
    const pr = await gh<{ html_url: string; number: number }>("POST", `${base}/pulls`, {
      title: proposal.title,
      head: branch,
      base: baseBranch,
      body: `${proposal.body}${PR_FOOTER}`,
    });
    const result: PrResult = { url: pr.html_url, number: pr.number, branch, updated: false };
    return Response.json(result, { headers: { "cache-control": "no-store" } });
  } catch (err) {
    if (err instanceof GitHubError) return jsonError(`[${step} 단계] ${friendlyGitHubError(err, repo)}`, 502);
    return jsonError("GitHub에 연결하지 못했어요. 잠시 후 다시 시도하세요.", 502);
  }
}
