import { lockEnabled, requireSession } from "@/lib/auth";
import {
  BUILD_LIMITS,
  REPO_RE,
  isBlockedRepo,
  type BuildInfoResponse,
  type BuildStartResponse,
} from "@/lib/build-protocol";
import { BuildError, buildConfig, buildRepos, buildStatus, createBuildIssue, mergeBuild, startFix, usedToday } from "@/lib/server/build";

export const maxDuration = 30;

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });

function fail(err: unknown) {
  if (err instanceof BuildError) return json({ error: err.message }, err.status);
  return json({ error: "자동 제작 서버 오류가 발생했어요." }, 500);
}

/** 자동 제작은 잠금(로그인)이 켜져 있을 때만: 잠금 없이 켜면 주소를 아는 누구나 AI 제작을 돌릴 수 있어서 */
async function guard(request: Request) {
  const locked = await requireSession(request);
  if (locked) return { error: locked } as const;
  if (!lockEnabled()) return { off: "lock-off" } as const;
  const cfg = buildConfig();
  if (!cfg) return { off: process.env.GITHUB_BUILD_TOKEN ? "no-repos" : "no-token" } as const;
  return { cfg } as const;
}

/**
 * GET              → 켜져 있는지, 허용 저장소, 오늘 쓴 횟수
 * GET ?repo&issue  → 그 제작이 어디까지 왔는지
 */
export async function GET(request: Request) {
  const g = await guard(request);
  if ("error" in g) return g.error;
  const wantsStatus = new URL(request.url).searchParams.has("issue");
  if ("off" in g && wantsStatus) return json({ error: "자동 제작이 아직 설정되지 않았어요." }, 409);
  if ("off" in g) {
    return json({ configured: false, reason: g.off, repos: buildRepos(), usedToday: 0, perDay: BUILD_LIMITS.perDay } satisfies BuildInfoResponse);
  }
  const url = new URL(request.url);
  const repo = url.searchParams.get("repo")?.toLowerCase() ?? "";
  const issue = Number(url.searchParams.get("issue"));
  if (repo || url.searchParams.has("issue")) {
    if (!g.cfg.repos.includes(repo) || !Number.isInteger(issue) || issue < 1) return json({ error: "잘못된 요청이에요." }, 400);
    try {
      return json(await buildStatus(g.cfg, repo, issue));
    } catch (err) {
      return fail(err);
    }
  }
  try {
    return json({
      configured: true,
      repos: g.cfg.repos,
      usedToday: await usedToday(g.cfg),
      perDay: BUILD_LIMITS.perDay,
    } satisfies BuildInfoResponse);
  } catch (err) {
    // 토큰 만료 등: 화면에 이유를 보여 주려고 200으로 알려요
    return json({
      configured: false,
      reason: "error",
      message: err instanceof BuildError ? err.message : "자동 제작 서버 오류가 발생했어요.",
      repos: g.cfg.repos,
      usedToday: 0,
      perDay: BUILD_LIMITS.perDay,
    } satisfies BuildInfoResponse);
  }
}

/** { repo, title, body } → 이슈 만들고 ct-build 라벨 붙이기 (= AI 제작 시작) */
export async function POST(request: Request) {
  const g = await guard(request);
  if ("error" in g) return g.error;
  if ("off" in g) return json({ error: "자동 제작이 아직 설정되지 않았어요." }, 409);

  const body = (await request.json().catch(() => null)) as
    | { repo?: unknown; title?: unknown; body?: unknown; action?: unknown; issue?: unknown }
    | null;
  const repo = typeof body?.repo === "string" ? body.repo.trim().toLowerCase() : "";
  // 🔧 고치기: { action: "fix", repo, issue }
  if (body?.action === "fix") {
    const issue = Number(body.issue);
    if (!REPO_RE.test(repo) || isBlockedRepo(repo) || !g.cfg.repos.includes(repo)) {
      return json({ error: "자동 제작이 허용되지 않은 저장소예요." }, 403);
    }
    if (!Number.isInteger(issue) || issue < 1) return json({ error: "잘못된 요청이에요." }, 400);
    try {
      return json({ fixes: await startFix(g.cfg, repo, issue) });
    } catch (err) {
      return fail(err);
    }
  }
  const title = typeof body?.title === "string" ? body.title.replace(/\s+/g, " ").trim() : "";
  const text = typeof body?.body === "string" ? body.body.trim() : "";
  if (!REPO_RE.test(repo) || isBlockedRepo(repo) || !g.cfg.repos.includes(repo)) {
    return json({ error: "자동 제작이 허용되지 않은 저장소예요." }, 403);
  }
  if (!title || title.length > BUILD_LIMITS.titleChars || !text || text.length > BUILD_LIMITS.bodyChars) {
    return json({ error: "제목이나 지시서 길이가 올바르지 않아요." }, 400);
  }
  try {
    const used = await usedToday(g.cfg);
    if (used >= BUILD_LIMITS.perDay) {
      return json({ error: `오늘 자동 제작 ${BUILD_LIMITS.perDay}번을 다 썼어요. 내일 다시 해 주세요.` }, 429);
    }
    const issue = await createBuildIssue(g.cfg, repo, title, text);
    return json({ issue: issue.number, issueUrl: issue.html_url, usedToday: used + 1 } satisfies BuildStartResponse);
  } catch (err) {
    return fail(err);
  }
}

/** { repo, pr } → ✅ 합치기 승인 (대표가 앱에서 버튼을 눌렀을 때만) */
export async function PUT(request: Request) {
  const g = await guard(request);
  if ("error" in g) return g.error;
  if ("off" in g) return json({ error: "자동 제작이 아직 설정되지 않았어요." }, 409);
  const body = (await request.json().catch(() => null)) as { repo?: unknown; pr?: unknown } | null;
  const repo = typeof body?.repo === "string" ? body.repo.trim().toLowerCase() : "";
  const pr = Number(body?.pr);
  if (!REPO_RE.test(repo) || isBlockedRepo(repo) || !g.cfg.repos.includes(repo)) {
    return json({ error: "자동 제작이 허용되지 않은 저장소예요." }, 403);
  }
  if (!Number.isInteger(pr) || pr < 1) return json({ error: "잘못된 요청이에요." }, 400);
  try {
    await mergeBuild(g.cfg, repo, pr);
    return json({ merged: true });
  } catch (err) {
    return fail(err);
  }
}
