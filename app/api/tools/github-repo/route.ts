import { requireSession } from "@/lib/auth";
import {
  GitHubError,
  branchHead,
  friendlyGitHubError,
  github,
  jsonError,
  repoPath,
  type GitHubCall,
} from "@/lib/github-server";
import { GITHUB_TOKEN_HEADER, isValidBranch, isValidRepo, pathProblem } from "@/lib/pr-protocol";
import {
  REPO_LIMITS,
  projectOf,
  type RepoListResponse,
  type RepoProject,
  type RepoReadResponse,
  type RepoRequest,
} from "@/lib/repo-protocol";

export const maxDuration = 30;

const TEXT_EXT = /\.(html?|css|m?js|jsx|tsx?|json|md|txt|svg|py|ya?ml|toml|csv|xml)$/i;

interface TreeEntry {
  path: string;
  type: "blob" | "tree" | "commit";
  sha: string;
  size?: number;
}

async function listTree(gh: GitHubCall, base: string, branch: string): Promise<TreeEntry[]> {
  const head = await branchHead(gh, base, branch);
  const tree = await gh<{ tree: TreeEntry[] }>("GET", `${base}/git/trees/${head.treeSha}?recursive=1`);
  return tree.tree.filter((e) => e.type === "blob");
}

async function list(gh: GitHubCall, base: string, repo: string): Promise<RepoListResponse> {
  const info = await gh<{ default_branch: string }>("GET", base);
  const projects = new Map<string, RepoProject>();

  for (const entry of await listTree(gh, base, info.default_branch)) {
    const p = projectOf(entry.path);
    if (p) projects.set(p, { path: p });
  }

  // 열린 PR이 건드리는 폴더: 아직 합치지 않은 프로젝트도 목록에 나와요
  const pulls = await gh<
    { number: number; html_url: string; title: string; head: { ref: string; repo: { full_name: string } | null } }[]
  >("GET", `${base}/pulls?state=open&per_page=20`);
  for (const pr of pulls) {
    if (pr.head.repo?.full_name.toLowerCase() !== repo.toLowerCase()) continue;
    const files = await gh<{ filename: string }[]>("GET", `${base}/pulls/${pr.number}/files?per_page=100`);
    for (const f of files) {
      const p = projectOf(f.filename);
      if (!p || projects.get(p)?.openPr) continue;
      projects.set(p, {
        path: p,
        openPr: { number: pr.number, url: pr.html_url, branch: pr.head.ref, title: pr.title },
      });
    }
  }

  return {
    defaultBranch: info.default_branch,
    projects: [...projects.values()].sort((a, b) => a.path.localeCompare(b.path)),
  };
}

async function read(gh: GitHubCall, base: string, path: string, ref: string): Promise<RepoReadResponse> {
  const entries = (await listTree(gh, base, ref)).filter((e) => e.path.startsWith(`${path}/`));
  const files: RepoReadResponse["files"] = [];
  const skipped: string[] = [];
  let total = 0;

  for (const e of entries) {
    const size = e.size ?? 0;
    if (
      !TEXT_EXT.test(e.path) ||
      size > REPO_LIMITS.maxFileBytes ||
      total + size > REPO_LIMITS.maxTotalBytes ||
      files.length >= REPO_LIMITS.maxFiles
    ) {
      skipped.push(e.path);
      continue;
    }
    const blob = await gh<{ content: string; encoding: string }>("GET", `${base}/git/blobs/${e.sha}`);
    const content =
      blob.encoding === "base64" ? Buffer.from(blob.content, "base64").toString("utf8") : blob.content;
    files.push({ path: e.path, content });
    total += size;
  }
  return { ref, files, skipped };
}

export async function POST(request: Request) {
  // 앱 잠금: proxy에 더해 여기서도 한 번 더 확인
  const locked = await requireSession(request);
  if (locked) return locked;

  const token = request.headers.get(GITHUB_TOKEN_HEADER)?.trim();
  if (!token) return jsonError("GitHub 토큰이 없어요. 설정에서 입력하세요.", 401);

  let body: Partial<RepoRequest> & { path?: unknown; ref?: unknown };
  try {
    body = await request.json();
  } catch {
    return jsonError("요청 형식이 올바르지 않아요.", 400);
  }
  const repo = typeof body.repo === "string" ? body.repo.trim() : "";
  if (!isValidRepo(repo)) return jsonError("저장소는 owner/repo 형식이어야 해요.", 400);

  const gh = github(token, AbortSignal.any([request.signal, AbortSignal.timeout(25_000)]));
  const base = repoPath(repo);

  try {
    if (body.action === "list") {
      return Response.json(await list(gh, base, repo), { headers: { "cache-control": "no-store" } });
    }
    if (body.action === "read") {
      const path = typeof body.path === "string" ? body.path : "";
      const ref = typeof body.ref === "string" ? body.ref : "";
      if (pathProblem(path) || !isValidBranch(ref)) return jsonError("읽을 경로나 브랜치가 올바르지 않아요.", 400);
      return Response.json(await read(gh, base, path, ref), { headers: { "cache-control": "no-store" } });
    }
    return jsonError("알 수 없는 요청이에요.", 400);
  } catch (err) {
    if (err instanceof GitHubError) return jsonError(friendlyGitHubError(err, repo), 502);
    return jsonError("GitHub에 연결하지 못했어요.", 502);
  }
}
