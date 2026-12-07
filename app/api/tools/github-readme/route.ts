import { requireSession } from "@/lib/auth";
import { jsonError } from "@/lib/github-server";
import { REPO_RE } from "@/lib/build-protocol";
import { GITHUB_TOKEN_HEADER } from "@/lib/pr-protocol";
import { cleanReadme } from "@/lib/works";

export const maxDuration = 20;

/**
 * 빌더 콘솔: 저장소 README 앞부분 읽기 (읽기 전용).
 * README는 외부 글이라 숨은 주석·이미지를 빼고 짧게 잘라서 "자료"로만 써요. 토큰은 저장·로그하지 않아요.
 */
export async function POST(request: Request) {
  const locked = await requireSession(request);
  if (locked) return locked;
  const body = (await request.json().catch(() => null)) as { repo?: unknown } | null;
  const repo = typeof body?.repo === "string" ? body.repo.trim() : "";
  if (!REPO_RE.test(repo)) return jsonError("owner/repo 형식이 아니에요.", 400);
  const token = request.headers.get(GITHUB_TOKEN_HEADER)?.trim() || null;

  const res = await fetch(`https://api.github.com/repos/${repo}/readme`, {
    headers: {
      accept: "application/vnd.github.raw+json",
      "x-github-api-version": "2026-03-10",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    signal: AbortSignal.timeout(15_000),
    cache: "no-store",
  });
  if (res.status === 404) return jsonError("README가 없거나 저장소를 볼 권한이 없어요.", 404);
  if (res.status === 401) return jsonError("GitHub 토큰이 올바르지 않거나 만료됐어요. 설정에서 확인하세요.", 401);
  if (res.status === 403 || res.status === 429) return jsonError("GitHub 요청 한도에 걸렸어요. 잠시 뒤 다시 해 주세요.", 429);
  if (!res.ok) return jsonError(`GitHub 오류 (${res.status})`, 502);
  const raw = (await res.text()).slice(0, 50_000);
  return Response.json({ text: cleanReadme(raw) }, { headers: { "cache-control": "no-store" } });
}
