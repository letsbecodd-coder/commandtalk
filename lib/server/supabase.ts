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
  const raw = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SECRET_KEY?.trim();
  if (!raw || !key) return null;
  try {
    // "https://xxxx.supabase.co/rest/v1/"처럼 뒤에 경로가 붙어 있어도 앞부분(origin)만 써요
    const u = new URL(raw);
    if (u.protocol !== "https:") return null;
    return { url: u.origin, key };
  } catch {
    return null;
  }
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
    if (body?.code === "PGRST202" || body?.code === "42P01" || body?.code === "PGRST205") {
      throw new SupabaseError("Supabase에 동기화 설치 SQL을 아직 안 넣었어요.", 503);
    }
    if (res.status === 404) {
      throw new SupabaseError("Supabase 주소를 찾지 못했어요. Vercel의 SUPABASE_URL이 Project URL(https://….supabase.co)인지 확인해 주세요.", 502);
    }
    if (body?.code === "42501") {
      throw new SupabaseError("Supabase 권한 오류예요. 설치 SQL을 한 번 더 Run 해 주세요.", 502);
    }
    throw new SupabaseError(`Supabase 오류 (${res.status})`, 502);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}
