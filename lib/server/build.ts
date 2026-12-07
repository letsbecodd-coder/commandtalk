import "server-only";
import { BUILD_BRANCH_RE, BUILD_LABEL, REPO_RE, previewFromVercelComment, type VercelComment, isBlockedRepo, kstDayStart, type BuildStage, type BuildStatusResponse } from "@/lib/build-protocol";

/**
 * 자동 제작용 GitHub 쓰기 토큰 (Vercel Production 환경 변수에만).
 * - GITHUB_BUILD_TOKEN: 세밀한 토큰, 허용 저장소만 / Issues 읽기·쓰기, Pull requests·Actions·Metadata 읽기
 * - BUILD_REPOS: 허용 저장소 목록 (쉼표로 구분, 예: letsbecodd-coder/ct-sandbox)
 * 토큰은 로그에 남기지 않고 응답에도 넣지 않아요.
 */
export interface BuildConfig {
  token: string;
  repos: string[];
}

export function buildRepos(): string[] {
  return (process.env.BUILD_REPOS ?? "")
    .split(",")
    .map((r) => r.trim().toLowerCase())
    .filter((r) => REPO_RE.test(r) && !isBlockedRepo(r));
}

export function buildConfig(): BuildConfig | null {
  const token = process.env.GITHUB_BUILD_TOKEN?.trim();
  const repos = buildRepos();
  if (!token || !repos.length) return null;
  return { token, repos };
}

export class BuildError extends Error {
  constructor(
    message: string,
    public status = 502,
  ) {
    super(message);
  }
}

export async function gh<T>(cfg: BuildConfig, path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const res = await fetch(`https://api.github.com${path}`, {
    method: init?.method ?? "GET",
    headers: {
      accept: "application/vnd.github+json",
      "x-github-api-version": "2026-03-10",
      ...(cfg.token ? { authorization: `Bearer ${cfg.token}` } : {}),
      ...(init?.body ? { "content-type": "application/json" } : {}),
    },
    body: init?.body ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(20_000),
    cache: "no-store",
  });
  if (res.status === 401) throw new BuildError("자동 제작 토큰이 올바르지 않거나 만료됐어요. Vercel의 GITHUB_BUILD_TOKEN을 확인해 주세요.");
  if (res.status === 403 || res.status === 404)
    throw new BuildError("자동 제작 토큰이 이 저장소에 권한이 없어요. 토큰의 저장소 선택과 권한(Issues 쓰기)을 확인해 주세요.");
  if (res.status === 429) throw new BuildError("GitHub 요청 한도에 걸렸어요. 잠시 뒤 다시 해 주세요.");
  if (res.status === 405) throw new BuildError("아직 합칠 수 없어요. 자동 검사가 끝났는지, main 잠금 조건을 통과했는지 확인해 주세요.", 409);
  if (res.status === 409) throw new BuildError("그사이 PR에 새 커밋이 올라왔어요. 🔄 확인을 누른 뒤 다시 해 주세요.", 409);
  if (!res.ok) throw new BuildError(`GitHub 오류 (${res.status})`);
  return (await res.json()) as T;
}

interface RawIssue {
  number: number;
  html_url: string;
  created_at: string;
  state: "open" | "closed";
  pull_request?: unknown;
}

/** 오늘(한국 시간) 허용 저장소들에 만든 제작 이슈 수 */
export async function usedToday(cfg: BuildConfig): Promise<number> {
  const since = kstDayStart();
  const counts = await Promise.all(
    cfg.repos.map(async (repo) => {
      const list = await gh<RawIssue[]>(
        cfg,
        `/repos/${repo}/issues?labels=${BUILD_LABEL}&state=all&sort=created&direction=desc&per_page=50`,
      );
      return list.filter((i) => !i.pull_request && Date.parse(i.created_at) >= since).length;
    }),
  );
  return counts.reduce((a, b) => a + b, 0);
}

export async function createBuildIssue(cfg: BuildConfig, repo: string, title: string, body: string) {
  const issue = await gh<RawIssue>(cfg, `/repos/${repo}/issues`, { method: "POST", body: { title, body } });
  // 라벨은 따로 붙여요: "라벨이 붙는 순간"이 AI 제작 장치의 시작 신호
  await gh(cfg, `/repos/${repo}/issues/${issue.number}/labels`, { method: "POST", body: { labels: [BUILD_LABEL] } });
  return issue;
}

interface RawPull {
  number: number;
  title: string;
  base: { ref: string };
  html_url: string;
  state: "open" | "closed";
  merged_at: string | null;
  body: string | null;
  head: { ref: string; sha: string };
}

interface RawRun {
  html_url: string;
  status: string;
  conclusion: string | null;
  created_at: string;
  name: string;
  event: string;
}

interface RawCheckRuns {
  check_runs: { name: string; status: string; conclusion: string | null }[];
}

/** 이슈 번호 → 지금 어디까지 왔는지 */
export async function buildStatus(cfg: BuildConfig, repo: string, issueNo: number): Promise<BuildStatusResponse> {
  const issue = await gh<RawIssue>(cfg, `/repos/${repo}/issues/${issueNo}`);
  const pulls = await gh<RawPull[]>(cfg, `/repos/${repo}/pulls?state=all&sort=created&direction=desc&per_page=30`);
  const branchRe = new RegExp(`^(claude/)?issue-${issueNo}(-|$)`);
  const closesRe = new RegExp(`(close[sd]?|fix(e[sd])?|resolve[sd]?) #${issueNo}\\b`, "i");
  const pr = pulls.find((p) => branchRe.test(p.head.ref) || closesRe.test(p.body ?? ""));

  if (pr) {
    const base = { prNumber: pr.number, prUrl: pr.html_url };
    if (pr.merged_at) return { stage: "merged", ...base };
    if (pr.state === "closed") return { stage: "closed", ...base };
    const [stage, previewUrl] = await Promise.all([checkStage(cfg, repo, pr.head.sha), previewOf(cfg, repo, pr.head.sha, pr.number)]);
    return { stage, ...base, ...(previewUrl ? { previewUrl } : {}) };
  }

  if (issue.state === "closed") return { stage: "closed" };

  // 아직 PR이 없으면: 이슈를 만든 뒤 시작된 "AI 제작" 실행을 봐요
  const runs = await gh<{ workflow_runs: RawRun[] }>(cfg, `/repos/${repo}/actions/runs?event=issues&per_page=20`);
  const created = Date.parse(issue.created_at);
  const run = runs.workflow_runs
    .filter((r) => r.name === "AI 제작" && Date.parse(r.created_at) >= created - 5_000)
    .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))
    .find((r) => r.conclusion !== "skipped");
  if (!run) return { stage: "waiting" };
  if (run.status !== "completed") return { stage: "working", runUrl: run.html_url };
  if (run.conclusion === "success") return { stage: "checking", runUrl: run.html_url };
  return { stage: "failed", runUrl: run.html_url };
}

/** 그 커밋의 자동 검사 "검사" 결과 */
async function checkStage(cfg: BuildConfig, repo: string, sha: string): Promise<BuildStage> {
  const checks = await gh<RawCheckRuns>(cfg, `/repos/${repo}/commits/${sha}/check-runs?per_page=50`);
  const mine = checks.check_runs.filter((c) => c.name === "검사");
  if (mine.some((c) => c.status === "completed" && c.conclusion === "success")) return "ready";
  if (mine.length && mine.every((c) => c.status === "completed" && c.conclusion !== "success")) return "check_failed";
  return "checking";
}

interface RawDeployment {
  id: number;
}
interface RawDeploymentStatus {
  state: string;
  environment_url?: string;
  target_url?: string;
}

async function previewOf(cfg: BuildConfig, repo: string, sha: string, prNo: number): Promise<string | undefined> {
  try {
    const comments = await gh<VercelComment[]>(cfg, `/repos/${repo}/issues/${prNo}/comments?per_page=50`);
    const fromComment = previewFromVercelComment(comments);
    if (fromComment) return fromComment;
  } catch {
    // 아래 배포 기록으로
  }
  try {
    const deps = await gh<RawDeployment[]>(cfg, `/repos/${repo}/deployments?sha=${sha}&per_page=5`);
    for (const d of deps) {
      const statuses = await gh<RawDeploymentStatus[]>(cfg, `/repos/${repo}/deployments/${d.id}/statuses?per_page=5`);
      const ok = statuses.find((x) => x.state === "success");
      const url = ok?.environment_url || ok?.target_url;
      if (url && /^https:\/\//.test(url)) return url;
    }
  } catch {
    // 미리보기는 있으면 좋은 것: 실패해도 넘어가요
  }
  return undefined;
}

/**
 * ✅ 합치기 승인: 대표가 앱에서 누를 때만.
 * AI 제작 브랜치의 PR이고, main으로 가고, 자동 검사를 통과했을 때만 합쳐요 (GitHub main 잠금이 한 번 더 막아요).
 */
export async function mergeBuild(cfg: BuildConfig, repo: string, prNo: number): Promise<void> {
  const pr = await gh<RawPull>(cfg, `/repos/${repo}/pulls/${prNo}`);
  if (pr.merged_at) return;
  if (pr.state !== "open") throw new BuildError("이미 닫힌 PR이에요.", 409);
  if (!BUILD_BRANCH_RE.test(pr.head.ref) || pr.base.ref !== "main") throw new BuildError("자동 제작으로 만든 PR만 앱에서 합칠 수 있어요.", 403);
  if ((await checkStage(cfg, repo, pr.head.sha)) !== "ready") throw new BuildError("자동 검사를 아직 통과하지 않았어요.", 409);
  await gh(cfg, `/repos/${repo}/pulls/${prNo}/merge`, {
    method: "PUT",
    body: { merge_method: "squash", sha: pr.head.sha, commit_title: `${pr.title.slice(0, 200)} (#${prNo})` },
  });
}
