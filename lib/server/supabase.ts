import "server-only";

/**
 * 앱 서버 전용 Supabase 연결 (secret key는 Vercel 환경 변수에만 있어요).
 * - 브라우저로 키를 보내지 않아요. 로그에도 남기지 않아요 (에러 메시지에 키·응답 원문을 넣지 않음).
 * - 새 secret key(sb_secret_…)는 apikey 헤더로만 보내요. 예전 service_role(JWT) 키는 Authorization도 함께.
 */

export interface SupabaseConfig {
  url: string;
  key: string;
}

export function supabaseConfig(): SupabaseConfig | null {
  const url = process.env.SUPABASE_URL?.trim().replace(/\/+$/, "");
  const key = process.env.SUPABASE_SECRET_KEY?.trim();
  if (!url || !key) return null;
  try {
    const u = new URL(url);
    if (u.protocol !== "https:") return null;
  } catch {
    return null;
  }
  return { url, key };
}

export class SupabaseError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export async function supabaseFetch<T>(
  cfg: SupabaseConfig,
  path: string,
  init: { method?: string; body?: unknown; prefer?: string } = {},
): Promise<T> {
  const headers: Record<string, string> = {
    apikey: cfg.key,
    "content-type": "application/json",
    accept: "application/json",
  };
  if (!cfg.key.startsWith("sb_")) headers.authorization = `Bearer ${cfg.key}`;
  if (init.prefer) headers.prefer = init.prefer;

  let res: Response;
  try {
    res = await fetch(`${cfg.url}${path}`, {
      method: init.method ?? "GET",
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new SupabaseError("Supabase에 연결하지 못했어요.", 502);
  }
  if (!res.ok) {
    // 응답 원문은 돌려주지 않아요 (내부 정보 노출 방지). 흔한 경우만 안내해요.
    const body = (await res.json().catch(() => null)) as { code?: string } | null;
    if (res.status === 401 || res.status === 403) throw new SupabaseError("Supabase 키가 맞지 않아요.", 502);
    if (res.status === 404 || body?.code === "PGRST202" || body?.code === "42P01" || body?.code === "PGRST205") {
      throw new SupabaseError("Supabase에 동기화 설치 SQL을 아직 안 넣었어요.", 503);
    }
    throw new SupabaseError(`Supabase 오류 (${res.status})`, 502);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}
