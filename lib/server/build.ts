import "server-only";
import { BUILD_BRANCH_RE, BUILD_LABEL, liveUrlOf, toolFolderOf, BUILD_LIMITS, FIX_LABEL, REPO_RE, previewFromVercelComment, type VercelComment, isBlockedRepo, kstDayStart, type BuildStage, type BuildStatusResponse } from "@/lib/build-protocol";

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
  title: string;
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
  display_title: string;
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

  // AI가 이 이슈로 지금 일하는 중이면 (처음 제작이든 🔧 고치기든) "만드는 중"
  const runs = await gh<{ workflow_runs: RawRun[] }>(cfg, `/repos/${repo}/actions/runs?event=issues&per_page=20`);
  const created = Date.parse(issue.created_at);
  const mine = runs.workflow_runs
    .filter((r) => r.name === "AI 제작" && r.display_title === issue.title && Date.parse(r.created_at) >= created - 5_000)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  const busy = mine.find((r) => r.status !== "completed");
  if (busy) return { stage: "working", runUrl: busy.html_url, ...(pr && pr.state === "open" ? { prNumber: pr.number, prUrl: pr.html_url } : {}) };

  if (pr) {
    const base = { prNumber: pr.number, prUrl: pr.html_url };
    if (pr.merged_at) {
      const folder = await folderOf(cfg, repo, pr.number);
      const liveUrl = folder ? liveUrlOf(await siteUrlOf(cfg, repo), folder) : undefined;
      return { stage: "merged", ...base, ...(folder ? { folder } : {}), ...(liveUrl ? { liveUrl } : {}) };
    }
    if (pr.state === "closed") return { stage: "closed", ...base };
    const [stage, previewUrl, folder] = await Promise.all([
      checkStage(cfg, repo, pr.head.sha),
      previewOf(cfg, repo, pr.head.sha, pr.number),
      folderOf(cfg, repo, pr.number),
    ]);
    // 도구 공장이면 미리보기는 그 도구 폴더로 바로
    const preview = previewUrl && folder ? `${previewUrl.replace(/\/+$/, "")}/${folder}/` : previewUrl;
    return { stage, ...base, ...(preview ? { previewUrl: preview } : {}), ...(folder ? { folder } : {}) };
  }

  if (issue.state === "closed") return { stage: "closed" };

  // 아직 PR이 없으면: 이 이슈의 가장 최근 "AI 제작" 실행 결과
  const run = mine.find((r) => r.conclusion !== "skipped");
  if (!run) return { stage: "waiting" };
  if (run.conclusion === "success") return { stage: "checking", runUrl: run.html_url };
  return { stage: "failed", runUrl: run.html_url };
}

/** 🏭 저장소 맨 위 site.json의 배포 주소 (없으면 없음) */
async function siteUrlOf(cfg: BuildConfig, repo: string): Promise<string | undefined> {
  try {
    const file = await gh<{ content?: string; encoding?: string; size?: number }>(cfg, `/repos/${repo}/contents/site.json?ref=main`);
    if (file.encoding !== "base64" || !file.content || (file.size ?? 0) > 4000) return undefined;
    const json = JSON.parse(Buffer.from(file.content, "base64").toString("utf8")) as { url?: unknown };
    return typeof json.url === "string" ? json.url : undefined;
  } catch {
    return undefined;
  }
}

/** 🏭 PR이 한 도구 폴더(tools/<이름>)만 바꿨으면 그 폴더 */
async function folderOf(cfg: BuildConfig, repo: string, prNo: number): Promise<string | undefined> {
  try {
    const files = await gh<{ filename: string }[]>(cfg, `/repos/${repo}/pulls/${prNo}/files?per_page=100`);
    return toolFolderOf(files.map((f) => f.filename));
  } catch {
    return undefined;
  }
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

interface RawEvent {
  event: string;
  label?: { name: string };
}

/**
 * 🔧 고치기: 이슈에 ct-fix 라벨 → 그 저장소의 AI 제작 장치가 실패 기록을 보고 고친 새 PR을 만들어요.
 * 이슈당 최대 횟수는 GitHub 기록(라벨 붙인 횟수)으로 서버가 셉니다.
 */
export async function startFix(cfg: BuildConfig, repo: string, issueNo: number): Promise<number> {
  const status = await buildStatus(cfg, repo, issueNo);
  if (status.stage !== "check_failed" && status.stage !== "failed") throw new BuildError("검사에 실패한 제작만 고칠 수 있어요.", 409);
  const events = await gh<RawEvent[]>(cfg, `/repos/${repo}/issues/${issueNo}/events?per_page=100`);
  const used = events.filter((e) => e.event === "labeled" && e.label?.name === FIX_LABEL).length;
  if (used >= BUILD_LIMITS.fixesPerBuild) {
    throw new BuildError(`이 제작은 이미 ${BUILD_LIMITS.fixesPerBuild}번 고쳤어요. 지시서를 고쳐서 새로 만들어 보세요.`, 429);
  }
  // 라벨이 없으면 만들기 (이미 있으면 GitHub가 422 → 무시)
  await gh(cfg, `/repos/${repo}/labels`, { method: "POST", body: { name: FIX_LABEL, color: "f9a825", description: "CommandTalk: 검사 실패를 AI가 고치기" } }).catch(
    () => undefined,
  );
  // 혹시 남아 있으면 떼고 다시 붙여야 "붙는 순간" 신호가 가요
  await gh(cfg, `/repos/${repo}/issues/${issueNo}/labels/${FIX_LABEL}`, { method: "DELETE" }).catch(() => undefined);
  await gh(cfg, `/repos/${repo}/issues/${issueNo}/labels`, { method: "POST", body: { labels: [FIX_LABEL] } });
  return used + 1;
}
