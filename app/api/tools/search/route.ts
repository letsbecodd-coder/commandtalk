import { requireSession } from "@/lib/auth";
import {
  SEARCH_KEY_HEADER,
  SEARCH_LIMITS,
  type SearchRequest,
  type SearchResponse,
  type SearchSource,
} from "@/lib/search-protocol";

export const maxDuration = 30;

const TAVILY_URL = "https://api.tavily.com/search";
const TOPICS = new Set(["general", "news", "finance"]);

interface TavilyResult {
  title?: string;
  url?: string;
  content?: string;
  published_date?: string | null;
}

function fail(message: string, status: number) {
  return Response.json({ error: message }, { status, headers: { "cache-control": "no-store" } });
}

/** http(s) 주소만 통과시켜요 (javascript: 같은 링크 차단) */
function safeUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  try {
    const u = new URL(raw);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

function tavilyErrorMessage(status: number): string {
  switch (status) {
    case 401:
      return "검색 API 키가 올바르지 않아요. 설정에서 키를 확인하세요.";
    case 429:
      return "검색 요청이 너무 잦아요. 잠시 후 다시 시도하세요.";
    case 432:
    case 433:
      return "검색 API 사용 한도를 넘었어요. Tavily 대시보드에서 사용량을 확인하세요.";
    case 400:
    case 422:
      return "검색 요청 형식이 올바르지 않아요.";
    default:
      return "검색 서버 오류가 발생했어요. 잠시 후 다시 시도하세요.";
  }
}

export async function POST(request: Request) {
  // 앱 잠금: proxy에 더해 여기서도 한 번 더 확인
  const locked = await requireSession(request);
  if (locked) return locked;

  // 키는 이 요청을 처리하는 동안에만 쓰고, 저장하거나 로그로 남기지 않아요
  const apiKey = request.headers.get(SEARCH_KEY_HEADER)?.trim();
  if (!apiKey) return fail("검색 API 키가 없어요. 설정에서 입력하세요.", 401);

  let body: Partial<SearchRequest>;
  try {
    body = (await request.json()) as Partial<SearchRequest>;
  } catch {
    return fail("요청 형식이 올바르지 않아요.", 400);
  }
  const query = typeof body.query === "string" ? body.query.trim().slice(0, SEARCH_LIMITS.queryChars) : "";
  if (!query) return fail("검색어가 없어요.", 400);
  const topic = body.topic && TOPICS.has(body.topic) ? body.topic : "general";

  let res: Response;
  try {
    res = await fetch(TAVILY_URL, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        query,
        topic,
        search_depth: "basic", // 1크레딧
        max_results: SEARCH_LIMITS.maxResults,
        chunks_per_source: 2,
        include_published_date: true,
        include_answer: false,
      }),
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(20_000)]),
      cache: "no-store",
    });
  } catch {
    return fail("검색 서버에 연결하지 못했어요.", 502);
  }

  if (!res.ok) return fail(tavilyErrorMessage(res.status), res.status === 401 ? 401 : 502);

  const data = (await res.json().catch(() => null)) as { results?: TavilyResult[] } | null;
  const sources: SearchSource[] = (data?.results ?? []).flatMap((r) => {
    const url = safeUrl(r.url);
    if (!url) return [];
    return [
      {
        title: (r.title || new URL(url).hostname).slice(0, 200),
        url,
        snippet: (r.content ?? "").replace(/\s+/g, " ").trim().slice(0, SEARCH_LIMITS.snippetChars),
        ...(r.published_date ? { publishedDate: r.published_date.slice(0, 10) } : {}),
      },
    ];
  });

  const payload: SearchResponse = { query, sources };
  return Response.json(payload, { headers: { "cache-control": "no-store" } });
}
