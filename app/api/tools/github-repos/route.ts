import { requireSession } from "@/lib/auth";
import { jsonError } from "@/lib/github-server";
import { GITHUB_TOKEN_HEADER } from "@/lib/pr-protocol";
import { GITHUB_OWNER_RE, type GitHubRepoSummary } from "@/lib/works";

export const maxDuration = 30;

interface RawRepo {
  full_name: string;
  name: string;
  description: string | null;
  homepage: string | null;
  language: string | null;
  topics?: string[];
  archived: boolean;
  fork: boolean;
  private: boolean;
  pushed_at: string | null;
  html_url: string;
}

async function list(path: string, token: string | null, signal: AbortSignal): Promise<RawRepo[]> {
  const res = await fetch(`https://api.github.com${path}`, {
    headers: {
      accept: "application/vnd.github+json",
      "x-github-api-version": "2026-03-10",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    signal,
    cache: "no-store",
  });
  if (res.status === 404) throw new Error("그 GitHub 아이디를 찾지 못했어요.");
  if (res.status === 401) throw new Error("GitHub 토큰이 올바르지 않거나 만료됐어요. 설정에서 확인하세요.");
  if (res.status === 403 || res.status === 429) throw new Error("GitHub 요청 한도에 걸렸어요. 잠시 뒤 다시 해 주세요.");
  if (!res.ok) throw new Error(`GitHub 오류 (${res.status})`);
  const data = (await res.json()) as unknown;
  return Array.isArray(data) ? (data as RawRepo[]) : [];
}

/**
 * 빌더 콘솔: 대표님 저장소 목록 읽기 (읽기 전용).
 * - owner: 그 아이디의 공개 저장소 (토큰 없어도 돼요)
 * - 토큰이 있으면 토큰이 볼 수 있는 본인 저장소(비공개 포함)도 합쳐요. 토큰은 저장·로그하지 않아요.
 */
export async function POST(request: Request) {
  const locked = await requireSession(request);
  if (locked) return locked;

  const body = (await request.json().catch(() => null)) as { owner?: unknown } | null;
  const owner = typeof body?.owner === "string" ? body.owner.trim() : "";
  if (owner && !GITHUB_OWNER_RE.test(owner)) return jsonError("GitHub 아이디 형식이 올바르지 않아요.", 400);
  const token = request.headers.get(GITHUB_TOKEN_HEADER)?.trim() || null;
  if (!owner && !token) return jsonError("GitHub 아이디를 넣어 주세요.", 400);

  const signal = AbortSignal.timeout(20_000);
  try {
    const results = await Promise.allSettled([
      owner ? list(`/users/${encodeURIComponent(owner)}/repos?per_page=100&sort=pushed&type=owner`, token, signal) : Promise.resolve([]),
      token ? list("/user/repos?per_page=100&sort=pushed&affiliation=owner", token, signal) : Promise.resolve([]),
    ]);
    const ok = results.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
    if (!ok.length) {
      const failed = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
      if (failed) return jsonError(failed.reason instanceof Error ? failed.reason.message : "GitHub 오류", 502);
    }
    const map = new Map<string, GitHubRepoSummary>();
    for (const r of ok) {
      if (!r || typeof r.full_name !== "string") continue;
      map.set(r.full_name, {
        fullName: r.full_name,
        name: String(r.name ?? "").slice(0, 100),
        description: (r.description ?? "").slice(0, 300),
        homepage: (r.homepage ?? "").slice(0, 300),
        language: (r.language ?? "").slice(0, 40),
        topics: Array.isArray(r.topics) ? r.topics.slice(0, 10).map((t) => String(t).slice(0, 40)) : [],
        archived: Boolean(r.archived),
        fork: Boolean(r.fork),
        private: Boolean(r.private),
        pushedAt: r.pushed_at ?? "",
      });
    }
    const repos = [...map.values()].sort((a, b) => b.pushedAt.localeCompare(a.pushedAt));
    return Response.json({ repos }, { headers: { "cache-control": "no-store" } });
  } catch {
    return jsonError("GitHub에 연결하지 못했어요.", 502);
  }
}
