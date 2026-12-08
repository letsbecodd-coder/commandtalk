import { requireSession } from "@/lib/auth";
import {
  NAVER_ID_HEADER,
  NAVER_SECRET_HEADER,
  PAIN_PHRASES,
  SIGNAL_LIMITS,
  naverDate,
  stripNaver,
  type Signal,
  type SignalRequest,
  type SignalResponse,
  type SignalSource,
} from "@/lib/signal-protocol";

export const maxDuration = 30;

const ENDPOINT: Record<SignalSource, string> = {
  blog: "https://openapi.naver.com/v1/search/blog.json",
  cafe: "https://openapi.naver.com/v1/search/cafearticle.json",
};

interface NaverItem {
  title?: string;
  link?: string;
  description?: string;
  postdate?: string;
}

class NaverError extends Error {
  constructor(public status: number) {
    super(String(status));
  }
}

function fail(message: string, status: number) {
  return Response.json({ error: message }, { status, headers: { "cache-control": "no-store" } });
}

function safeUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  try {
    const u = new URL(raw);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

function naverMessage(status: number): string {
  if (status === 401) return "네이버 키가 올바르지 않아요. 설정의 Client ID·Secret을 확인해 주세요.";
  if (status === 403) return "네이버 앱에 '검색' API 사용 권한이 없어요. 네이버 개발자센터에서 검색 API를 추가해 주세요.";
  if (status === 429) return "네이버 검색 하루 한도를 넘었어요. 내일 다시 해 주세요.";
  return "네이버 검색 서버 오류예요. 잠시 뒤 다시 해 주세요.";
}

export async function POST(request: Request) {
  const locked = await requireSession(request);
  if (locked) return locked;

  // 키는 이 요청 동안에만 쓰고, 저장하거나 로그로 남기지 않아요
  const id = request.headers.get(NAVER_ID_HEADER)?.trim();
  const secret = request.headers.get(NAVER_SECRET_HEADER)?.trim();
  if (!id || !secret) return fail("네이버 검색 키가 없어요. 설정에서 Client ID와 Secret을 넣어 주세요.", 401);

  let body: Partial<SignalRequest>;
  try {
    body = (await request.json()) as Partial<SignalRequest>;
  } catch {
    return fail("요청 형식이 올바르지 않아요.", 400);
  }
  const query = typeof body.query === "string" ? body.query.replace(/\s+/g, " ").trim().slice(0, SIGNAL_LIMITS.queryChars) : "";
  if (!query) return fail("주제(검색어)를 넣어 주세요.", 400);
  const sources = (Array.isArray(body.sources) ? body.sources : ["blog", "cafe"]).filter((s): s is SignalSource => s === "blog" || s === "cafe");
  if (!sources.length) return fail("모을 곳(블로그·카페)을 하나 이상 골라 주세요.", 400);

  const jobs = sources.flatMap((source) => PAIN_PHRASES.map((phrase) => ({ source, phrase })));
  let results: { source: SignalSource; phrase: string; items: NaverItem[] }[];
  try {
    results = await Promise.all(
      jobs.map(async ({ source, phrase }) => {
        const url = `${ENDPOINT[source]}?query=${encodeURIComponent(`${query} ${phrase}`)}&display=${SIGNAL_LIMITS.perCall}&sort=sim`;
        const res = await fetch(url, {
          headers: { "X-Naver-Client-Id": id, "X-Naver-Client-Secret": secret },
          signal: AbortSignal.any([request.signal, AbortSignal.timeout(15_000)]),
          cache: "no-store",
        });
        if (!res.ok) throw new NaverError(res.status);
        const data = (await res.json().catch(() => null)) as { items?: NaverItem[] } | null;
        return { source, phrase, items: Array.isArray(data?.items) ? data.items : [] };
      }),
    );
  } catch (err) {
    if (err instanceof NaverError) return fail(naverMessage(err.status), err.status === 401 || err.status === 403 ? 401 : 502);
    return fail("네이버 검색 서버에 연결하지 못했어요.", 502);
  }

  // 불편 말마다 번갈아 가며 담아서 한쪽으로 쏠리지 않게, 같은 글은 한 번만
  const seen = new Set<string>();
  const signals: Signal[] = [];
  const maxLen = Math.max(...results.map((r) => r.items.length), 0);
  for (let i = 0; i < maxLen && signals.length < SIGNAL_LIMITS.maxSignals; i++) {
    for (const r of results) {
      const item = r.items[i];
      if (!item || signals.length >= SIGNAL_LIMITS.maxSignals) continue;
      const url = safeUrl(item.link);
      const title = stripNaver(item.title, SIGNAL_LIMITS.titleChars);
      if (!url || !title) continue;
      const key = url.replace(/[?#].*$/, "").replace(/\/$/, "");
      if (seen.has(key)) continue;
      seen.add(key);
      // 블로거 이름·카페 이름 같은 글쓴이 정보는 담지 않아요
      signals.push({
        title,
        snippet: stripNaver(item.description, SIGNAL_LIMITS.snippetChars),
        url,
        source: r.source,
        phrase: r.phrase,
        ...(naverDate(item.postdate) ? { date: naverDate(item.postdate) } : {}),
      });
    }
  }

  const payload: SignalResponse = { query, signals };
  return Response.json(payload, { headers: { "cache-control": "no-store" } });
}
